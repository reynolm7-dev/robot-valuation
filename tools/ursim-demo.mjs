// Demo on Universal Robots' free simulator (URSim): runs a pick-and-place loop, records it, stops it for a while,
// then runs it again with a heavier payload, and writes the health report. The stop and the heavier payload are
// faults introduced on purpose, so the report has something to find.
//
//   docker run -d --name ursim -p 29999:29999 -p 30001-30004:30001-30004 -p 6080:6080 universalrobots/ursim_e-series
//   node tools/ursim-demo.mjs        (about 7 minutes; --quick for about 2)
//
// This sends motion programs and Dashboard control commands. It only talks to localhost, the simulator, and must never
// point at a real robot. It lives in tools/, not monitor/, so it is never part of what a factory copies, and the
// monitor's own Dashboard helper refuses control commands.
import net from 'node:net';
import { parseArgs } from 'node:util';
import { record } from '../monitor/record.mjs';
import { writeReport } from '../monitor/report.mjs';

const HOST = '127.0.0.1';
const { values: a } = parseArgs({ options: { quick: { type: 'boolean' }, out: { type: 'string', default: 'monitor/runs/demo.jsonl' } } });
const [baseMin, stopSec, faultMin] = a.quick ? [0.75, 10, 0.75] : [3, 30, 3];

const program = kg => `def assay_demo():
  set_payload(${kg}, [0, 0, 0.05])
  home = [0, -1.57, 1.57, -1.57, -1.57, 0]
  pick = [0.6, -1.2, 1.6, -1.97, -1.57, 0.6]
  place = [-0.6, -1.2, 1.6, -1.97, -1.57, -0.6]
  while True:
    movej(home, a=1.4, v=1.05)
    sleep(0.5)
    movej(pick, a=1.4, v=1.05)
    sleep(0.3)
    movej(place, a=1.4, v=1.05)
    sleep(0.3)
  end
end
`;

const send = script => new Promise((res, rej) => {
  const s = net.createConnection({ host: HOST, port: 30002 }, () => s.end(script, res));
  s.on('error', rej);
});
// Simulator-only Dashboard Server client (port 29999): sends any command, so it stays here and never in monitor/.
const dashboard = (host, cmd) => new Promise((resolve, reject) => {
  if (host !== '127.0.0.1') return reject(new Error('ursim-demo: simulator on localhost only'));
  const s = net.createConnection({ host, port: 29999 });
  let buf = '', greeted = false;
  const t = setTimeout(() => { s.destroy(); reject(new Error(`dashboard: no reply to "${cmd}"`)); }, 5000);
  s.on('data', d => {
    buf += d.toString('latin1');
    if (!buf.includes('\n')) return;
    if (!greeted) { greeted = true; buf = ''; s.write(cmd + '\n'); return; }
    clearTimeout(t); s.end(); resolve(buf.trim());
  });
  s.on('error', e => { clearTimeout(t); reject(e); });
});
const wait = ms => new Promise(r => setTimeout(r, ms));

const model = await dashboard(HOST, 'get robot model');
console.log('simulator:', model, await dashboard(HOST, 'PolyscopeVersion'));
if (!/RUNNING/.test(await dashboard(HOST, 'robotmode'))) {
  await dashboard(HOST, 'power on'); await wait(3000); await dashboard(HOST, 'brake release'); await wait(4000);
}

let phase = 'baseline';
const total = baseMin + stopSec / 60 + faultMin;
const recording = record({ host: HOST, minutes: total, out: a.out, tag: () => phase });

await send(program(1.0));
console.log(`baseline: 1.0 kg payload for ${baseMin} min`);
await wait(baseMin * 60_000);
phase = 'stopped';
await dashboard(HOST, 'stop');
console.log(`stopped for ${stopSec} s`);
await wait(stopSec * 1000);
phase = 'heavier payload';
await send(program(3.0));
console.log(`heavier payload: 3.0 kg for ${faultMin} min`);
const { samples } = await recording;
await dashboard(HOST, 'stop');
console.log(`${samples} samples in ${a.out}`);
const html = writeReport(a.out, a.out.replace(/\.jsonl$/, '.html'), { simulated: true });
console.log('report:', html);
