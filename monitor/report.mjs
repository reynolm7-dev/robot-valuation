// Builds a one-page health report (HTML, prints to A4) from a recording.
// Usage: node monitor/report.mjs monitor/runs/cell-3.jsonl [--baseline-minutes 10]
// The baseline is the samples tagged "baseline" (demo runs), or else the first N minutes of the recording.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { load } from './record.mjs';
import { summarise, JOINTS } from './rules.mjs';
import { chart, risingJoint, renderReport } from './render.mjs';

export { chart, risingJoint, renderReport };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function buildReport(file, { baselineMinutes = 10, simulated = false } = {}) {
  const { meta, samples } = load(file);
  const tagged = samples.some(s => s.phase);
  const t0 = samples[0].timestamp;
  const isBase = s => tagged ? s.phase === 'baseline' : s.timestamp - t0 < baselineMinutes * 60;
  const base = summarise(samples.filter(isBase));
  const now = summarise(samples.filter(s => !isBase(s)), samples.filter(isBase).at(-1));
  const all = summarise(samples);
  const baseEnd = samples.filter(isBase).at(-1)?.timestamp;
  const j = risingJoint(base, now);
  return renderReport({
    robot: meta.robot, base, now,
    recorded: `Recorded ${esc(meta.startedAt?.slice(0, 16).replace('T', ' '))} UTC for ${all.minutes.toFixed(1)} minutes at ${meta.hz} readings a second.`,
    note: simulated ? `<b>Simulated robot.</b> This run used Universal Robots' free simulator (URSim). The program stop and the heavier payload after the baseline were introduced on purpose to show what the report finds. The simulator reports fixed joint temperatures.` : '',
    charts: [
      chart('Cycle time, seconds', 's', all.cycles.map(c => ({ x: c.start, y: c.seconds })), baseEnd, { fromZero: true }),
      chart(`${JOINTS[j]} joint, mean current while moving, amps`, 'A', all.cycles.map(c => ({ x: c.start, y: c.meanCurrent[j] })), baseEnd),
    ],
    nowLabel: 'After',
  });
}

export function writeReport(file, out, opts) {
  fs.writeFileSync(out, buildReport(file, opts));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { values: a, positionals: [file] } = parseArgs({ allowPositionals: true,
    options: { 'baseline-minutes': { type: 'string', default: '10' }, simulated: { type: 'boolean' } } });
  console.log(writeReport(file, file.replace(/\.jsonl$/, '.html'), { baselineMinutes: +a['baseline-minutes'], simulated: a.simulated }));
}
