// Minimal client for Universal Robots' RTDE interface (port 30004), protocol version 2. Read-only: it subscribes
// to the robot's output data and never sends inputs, so it can't move or change the robot. No dependencies.
// Reference: Universal Robots' "Real-Time Data Exchange (RTDE) Guide" (support article 22229).
import net from 'node:net';
import { EventEmitter } from 'node:events';

const CMD = { VERSION: 86, URCONTROL_VERSION: 118, TEXT: 77, DATA: 85, SETUP_OUTPUTS: 79, START: 83, PAUSE: 80 };
// The only commands this client may send. Setting up inputs ('I', 73) and sending a data package ('U', 85) are how
// RTDE writes to a robot, and neither is here; #request refuses anything not in this list.
export const SENDABLE = Object.freeze([CMD.VERSION, CMD.URCONTROL_VERSION, CMD.SETUP_OUTPUTS, CMD.START, CMD.PAUSE]);

// Byte size and reader for every RTDE data type. All values are big-endian.
const TYPES = {
  BOOL: [1, (b, o) => b.readUInt8(o) !== 0],
  UINT8: [1, (b, o) => b.readUInt8(o)],
  UINT32: [4, (b, o) => b.readUInt32BE(o)],
  INT32: [4, (b, o) => b.readInt32BE(o)],
  UINT64: [8, (b, o) => Number(b.readBigUInt64BE(o))],
  DOUBLE: [8, (b, o) => b.readDoubleBE(o)],
  VECTOR3D: [24, (b, o) => [0, 1, 2].map(i => b.readDoubleBE(o + 8 * i))],
  VECTOR6D: [48, (b, o) => [0, 1, 2, 3, 4, 5].map(i => b.readDoubleBE(o + 8 * i))],
  VECTOR6INT32: [24, (b, o) => [0, 1, 2, 3, 4, 5].map(i => b.readInt32BE(o + 4 * i))],
  VECTOR6UINT32: [24, (b, o) => [0, 1, 2, 3, 4, 5].map(i => b.readUInt32BE(o + 4 * i))],
};

// What Halberd records by default. Every one of these is a standard RTDE output on e-Series and CB3 (software 3.4+/5.x).
export const DEFAULT_FIELDS = [
  'timestamp', 'robot_mode', 'safety_mode', 'runtime_state', 'speed_scaling', 'payload',
  'actual_q', 'actual_qd', 'actual_current', 'joint_temperatures', 'joint_mode',
  'actual_TCP_pose', 'actual_main_voltage', 'actual_robot_voltage', 'actual_robot_current',
  'actual_digital_input_bits', 'actual_digital_output_bits', 'standard_analog_input0', 'standard_analog_input1', 'tool_analog_input0',
];

function packet(cmd, payload = Buffer.alloc(0)) {
  const head = Buffer.alloc(3);
  head.writeUInt16BE(payload.length + 3, 0);
  head.writeUInt8(cmd, 2);
  return Buffer.concat([head, payload]);
}

export class RtdeClient extends EventEmitter {
  constructor(host, { port = 30004, timeoutMs = 5000 } = {}) {
    super();
    Object.assign(this, { host, port, timeoutMs, buf: Buffer.alloc(0), waiters: [], recipe: null });
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.sock = net.createConnection({ host: this.host, port: this.port }, resolve);
      this.sock.setNoDelay(true);
      this.sock.once('error', reject);
      this.sock.on('error', e => this.emit('error', e));
      this.sock.on('close', () => this.emit('close'));
      this.sock.on('data', d => this.#onData(d));
    });
  }

  #onData(d) {
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 3) {
      const size = this.buf.readUInt16BE(0);
      if (size < 3 || this.buf.length < size) break;
      const cmd = this.buf.readUInt8(2), body = this.buf.subarray(3, size);
      this.buf = this.buf.subarray(size);
      if (cmd === CMD.DATA && this.recipe) this.emit('data', this.#decode(body));
      else if (cmd === CMD.TEXT) this.emit('message', body.toString('latin1'));
      else {
        const i = this.waiters.findIndex(w => w.cmd === cmd);
        if (i >= 0) this.waiters.splice(i, 1)[0].resolve(body);
      }
    }
  }

  #request(cmd, payload) {
    return new Promise((resolve, reject) => {
      if (!SENDABLE.includes(cmd)) return reject(new Error(`RTDE: command ${cmd} would write to the robot, so it is not sent`));
      const t = setTimeout(() => reject(new Error(`RTDE: no reply to command ${String.fromCharCode(cmd)}`)), this.timeoutMs);
      this.waiters.push({ cmd, resolve: b => { clearTimeout(t); resolve(b); } });
      this.sock.write(packet(cmd, payload));
    });
  }

  async negotiate() {
    const v = Buffer.alloc(2); v.writeUInt16BE(2);
    if ((await this.#request(CMD.VERSION, v)).readUInt8(0) !== 1) throw new Error('RTDE: robot refused protocol version 2');
    const c = await this.#request(CMD.URCONTROL_VERSION);
    return { major: c.readUInt32BE(0), minor: c.readUInt32BE(4), bugfix: c.readUInt32BE(8), build: c.readUInt32BE(12) };
  }

  // Ask for the fields at the given rate. Fields this controller doesn't know are dropped and reported, not fatal.
  async setupOutputs(fields = DEFAULT_FIELDS, hz = 10) {
    const setup = async names => {
      const freq = Buffer.alloc(8); freq.writeDoubleBE(hz);
      const r = await this.#request(CMD.SETUP_OUTPUTS, Buffer.concat([freq, Buffer.from(names.join(','), 'latin1')]));
      return { id: r.readUInt8(0), types: r.subarray(1).toString('latin1').split(',') };
    };
    let { id, types } = await setup(fields);
    const missing = fields.filter((_, i) => types[i] === 'NOT_FOUND');
    if (missing.length) {
      fields = fields.filter(f => !missing.includes(f));
      ({ id, types } = await setup(fields));
    }
    if (types.some(t => !TYPES[t])) throw new Error(`RTDE: unexpected types ${types.join(',')}`);
    this.recipe = { id, fields, types };
    return { fields, missing };
  }

  async start() {
    if ((await this.#request(CMD.START)).readUInt8(0) !== 1) throw new Error('RTDE: robot refused to start streaming');
  }

  #decode(body) {
    const out = {};
    let o = 1; // byte 0 is the recipe id
    this.recipe.fields.forEach((f, i) => {
      const [size, read] = TYPES[this.recipe.types[i]];
      out[f] = read(body, o);
      o += size;
    });
    return out;
  }

  async close() {
    try { await this.#request(CMD.PAUSE); } catch { /* closing anyway */ }
    this.sock?.end();
  }
}
