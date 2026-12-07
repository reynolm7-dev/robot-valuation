// Records a robot's RTDE data to a JSON Lines file, one sample per line.
// Usage: node monitor/record.mjs --host 192.168.0.10 --minutes 60 --out monitor/runs/cell-3.jsonl [--hz 10]
// Read-only: it can't move or change the robot.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { RtdeClient } from './rtde.mjs';
import { identify } from './dashboard.mjs';

const round = v => Array.isArray(v) ? v.map(round) : typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v;

export async function record({ host = '127.0.0.1', minutes = 1, hz = 10, out, tag = () => null, onSample }) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const file = fs.createWriteStream(out);
  file.write(JSON.stringify({ meta: { host, hz, startedAt: new Date().toISOString(), robot: await identify(host) } }) + '\n');
  const r = new RtdeClient(host);
  await r.connect();
  const controller = await r.negotiate();
  const { missing } = await r.setupOutputs(undefined, hz);
  if (missing.length) console.warn('this controller has no', missing.join(', '));
  let n = 0;
  r.on('data', d => {
    const s = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, round(v)]));
    const t = tag(); if (t) s.phase = t;
    file.write(JSON.stringify(s) + '\n'); n++;
    onSample?.(s);
  });
  await r.start();
  await new Promise(res => setTimeout(res, minutes * 60_000));
  await r.close();
  await new Promise(res => file.end(res));
  return { samples: n, controller };
}

export function load(file) {
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  return { meta: lines[0].meta, samples: lines.slice(1) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values: a } = parseArgs({ options: { host: { type: 'string', default: '127.0.0.1' },
    minutes: { type: 'string', default: '1' }, hz: { type: 'string', default: '10' }, out: { type: 'string' } } });
  const out = a.out || `monitor/runs/${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`;
  const res = await record({ host: a.host, minutes: +a.minutes, hz: +a.hz, out });
  console.log(`${res.samples} samples written to ${out}`);
}
