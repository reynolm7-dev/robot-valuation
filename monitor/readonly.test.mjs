// Proves the robot connections are read-only (PRD SAF-1 and SAF-3): the RTDE client only sends the commands that set
// up and start an output stream, the Dashboard helper refuses control commands before opening a connection, and no
// file in the monitor folder sends motion programs. The MTConnect reader for CNC machines sends GET requests only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RtdeClient, SENDABLE } from './rtde.mjs';
import { dashboard, READ_COMMANDS } from './dashboard.mjs';
import { MtConnectConnector } from './connectors/mtconnect.mjs';
import { simulatedAgent } from './connectors/mtconnect-sim.mjs';

const listen = srv => new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv.address().port)));
const frame = (cmd, body = Buffer.alloc(0)) => {
  const h = Buffer.alloc(3); h.writeUInt16BE(body.length + 3, 0); h.writeUInt8(cmd, 2); return Buffer.concat([h, body]);
};

// A stand-in RTDE server: answers the handshake, then streams one data package. It records every command byte it gets.
function fakeRobot() {
  const got = [];
  const srv = net.createServer(sock => {
    let buf = Buffer.alloc(0);
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 3 && buf.length >= buf.readUInt16BE(0)) {
        const size = buf.readUInt16BE(0), cmd = buf.readUInt8(2), body = buf.subarray(3, size);
        buf = buf.subarray(size);
        got.push(cmd);
        if (cmd === 86) sock.write(frame(86, Buffer.from([1])));
        else if (cmd === 118) { const v = Buffer.alloc(16); v.writeUInt32BE(5, 0); v.writeUInt32BE(26, 4); sock.write(frame(118, v)); }
        else if (cmd === 79) {
          const names = body.subarray(8).toString('latin1').split(',');
          const types = names.map(n => ({ timestamp: 'DOUBLE', robot_mode: 'INT32', actual_q: 'VECTOR6D' })[n] || 'NOT_FOUND');
          sock.write(frame(79, Buffer.concat([Buffer.from([1]), Buffer.from(types.join(','), 'latin1')])));
        } else if (cmd === 83) {
          sock.write(frame(83, Buffer.from([1])));
          const d = Buffer.alloc(1 + 8 + 4 + 48); d.writeUInt8(1, 0); d.writeDoubleBE(12.5, 1); d.writeInt32BE(7, 9);
          [0, -1.57, 1.57, -1.57, -1.57, 0].forEach((q, i) => d.writeDoubleBE(q, 13 + 8 * i));
          sock.write(frame(85, d));
        } else if (cmd === 80) sock.write(frame(80, Buffer.from([1])));
      }
    });
  });
  return { srv, got };
}

test('the RTDE client sends only stream set-up commands and decodes what it gets', async () => {
  const { srv, got } = fakeRobot(), port = await listen(srv);
  const c = new RtdeClient('127.0.0.1', { port });
  await c.connect();
  assert.equal((await c.negotiate()).minor, 26);
  const { fields, missing } = await c.setupOutputs(['timestamp', 'robot_mode', 'actual_q', 'not_a_field'], 10);
  assert.deepEqual(missing, ['not_a_field']);
  assert.deepEqual(fields, ['timestamp', 'robot_mode', 'actual_q']);
  const sample = new Promise(r => c.once('data', r));
  await c.start();
  const s = await sample;
  assert.equal(s.timestamp, 12.5);
  assert.equal(s.robot_mode, 7);
  assert.deepEqual(s.actual_q, [0, -1.57, 1.57, -1.57, -1.57, 0]);
  await c.close();
  srv.close();
  assert.ok(got.length >= 6);
  for (const cmd of got) assert.ok(SENDABLE.includes(cmd), `sent command ${cmd}`);
  assert.ok(!got.includes(73) && !got.includes(85), 'never sets up inputs or sends a data package');
});

test('the RTDE client has no way to send inputs', () => {
  assert.ok(!SENDABLE.includes(73) && !SENDABLE.includes(85));
  const names = Object.getOwnPropertyNames(RtdeClient.prototype);
  assert.ok(!names.some(n => /input|send|write|move|command/i.test(n)), names.join(','));
});

test('the Dashboard helper refuses control commands without connecting', async () => {
  let connections = 0;
  const srv = net.createServer(sock => { connections++; sock.write('Connected: Universal Robots Dashboard Server\n');
    sock.on('data', d => sock.write(`reply to ${d.toString().trim()}\n`)); });
  const port = await listen(srv);
  for (const cmd of ['power on', 'brake release', 'play', 'stop', 'pause', 'load /programs/x.urp', 'shutdown', 'unlock protective stop',
    'close safety popup', 'set operational mode manual', 'get serial number; power on']) {
    await assert.rejects(dashboard('127.0.0.1', cmd, { port }), /not a read command/);
  }
  assert.equal(connections, 0);
  assert.equal(await dashboard('127.0.0.1', 'get serial number', { port }), 'reply to get serial number');
  assert.equal(connections, 1);
  srv.close();
  for (const cmd of READ_COMMANDS) assert.ok(/^(get |is |PolyscopeVersion|robotmode|safety|programState|running|version)/.test(cmd), cmd);
});

test('the MTConnect reader only ever asks: GET of probe, current and sample', async () => {
  const agent = await simulatedAgent({ bufferSize: 8 }), c = new MtConnectConnector({ id: 'mill', url: agent.url }, { log: () => {} });
  await c.poll();
  for (let i = 0; i < 20; i++) agent.add('PartCount', String(i));
  await c.poll();   // sequences lost
  agent.restart();
  await c.poll();   // agent restarted
  await c.close(); await agent.close();
  assert.ok(agent.requests.length >= 4);
  for (const r of agent.requests) assert.match(r, /^GET \/(probe|current|sample\?from=\d+&count=\d+)$/);
  const src = fs.readFileSync(new URL('./connectors/mtconnect.mjs', import.meta.url), 'utf8');
  assert.equal(src.match(/\bfetch\(/g).length, 1, 'one way out');
  assert.doesNotMatch(src, /method:\s*['"`](?!GET\b)|\b(POST|PUT|PATCH|DELETE)\b|node:(net|http|https|dgram|child_process)/);
});

test('nothing in the monitor folder sends motion programs or control commands', () => {
  const root = path.dirname(fileURLToPath(import.meta.url)), bad = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!['node_modules', 'runs'].includes(e.name)) walk(p); continue; }
      if (!/\.mjs$/.test(e.name) || /\.test\.mjs$/.test(e.name)) continue;
      const code = fs.readFileSync(p, 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
      if (/\b3000[23]\b|\bmovej\(|\bmovel\(|'power on'|'brake release'|setInputs|SETUP_INPUTS/.test(code)) bad.push(path.relative(root, p));
    }
  };
  walk(root);
  assert.deepEqual(bad, []);
});
