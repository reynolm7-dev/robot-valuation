// app engine
// The demo factories' quality records: examples, simulated like the rest of the demo, against each factory's own orders and
// counted back from the end of its data. The machine shop's running order is checked from the demo's own inspection files,
// so it agrees with the Parts page.
import { parseCsv } from './parts.mjs';
import { readResults, inspectionsFrom, fileKey } from './quality.mjs';

const DAY = 86400, HOUR = 3600;
const SIZES = {
  shop: [{ name: 'Bore diameter', aim: 32, low: 31.95, high: 32.05, unit: 'mm' }, { name: 'Flange thickness', aim: 8, low: 7.9, high: 8.1, unit: 'mm' }],
  packing: [{ name: 'Packed case weight', aim: 12, low: 11.8, high: 12.2, unit: 'kg' }, { name: 'Case height', aim: 240, low: 236, high: 244, unit: 'mm' }],
  welding: [{ name: 'Weld leg length', aim: 6, low: 5, high: 7, unit: 'mm' }, { name: 'Hole spacing', aim: 120, low: 119.5, high: 120.5, unit: 'mm' }],
  mixed: [{ name: 'Hole position', aim: 0.1, low: 0, high: 0.2, unit: 'mm' }, { name: 'Assembled height', aim: 85, low: 84.6, high: 85.4, unit: 'mm' }],
};
const FAULTS = { shop: ['Burr on edge', 'Scratch'], packing: ['Crushed corner', 'Label askew'], welding: ['Porosity', 'Spatter'], mixed: ['Burr on edge', 'Loose fastener'] };
const CERTS = {
  shop: [['Bore gauge calibration', 'Gauge G-2, inspection bench', 19], ['Forklift licence', 'Stores operator', 150], ['Quality system certificate', 'The machine shop', 310]],
  packing: [['Checkweigher calibration', 'Checkweigher, end of line', 12], ['Food contact declaration', 'Case liners', 96], ['Forklift licence', 'Dispatch operator', 240]],
  welding: [['Welder qualification', 'Welder on the late shift', 23], ['Gas flow meter calibration', 'Weld cell 2', 130], ['Welding procedure approval', 'Bracket welds', 290]],
  mixed: [['Torque driver calibration', 'Assembly 1 drivers', 8], ['Position gauge calibration', 'Inspection bench', 175], ['Quality system certificate', 'The factory', 330]],
};

export function demoRecords({ factory = 'shop', jobs = [], hours = [], partsCsv = null, qualityCsv = null, end }) {
  // The demo's own two orders by id, not by place: an order a person adds goes first in the list, and would take their checks.
  const f = SIZES[factory] ? factory : 'shop', [done, running] = ['j1', 'j2'].map(id => jobs.find(j => j.id === id)), out = { inspection: [], hold: [], certificate: [], 'inspection-plan': [], measure: [] };
  const rec = (kind, id, by, at, body) => out[kind].push({ ...body, id: `demo-q-${id}`, by, at: Math.floor(at), rev: 1, demo: true });
  const day = n => new Date((end + n * DAY) * 1000).toISOString().slice(0, 10), [fault, other] = FAULTS[f];
  CERTS[f].forEach(([name, covers, days], i) => rec('certificate', `cert${i}`, 'Quality lead', end - (340 - days) * DAY, { name, covers, until: day(days) }));
  if (!done || !running) return out;
  const part = j => j.part || j.name, check = (id, job, ago, body) => rec('inspection', id, 'Quality lead', end - ago, { order: job.id, part: part(job), at: Math.floor(end - ago), rework: 0, mended: 0, ...body });
  const batches = ['Lot 2284', 'Lot 2291'];
  check('done1', done, 6 * DAY, { good: 46, scrap: 1, rework: 0, mended: 1, reasons: [{ why: other, n: 1 }], batch: batches[0] });
  check('done2', done, 5 * DAY, { good: 12, scrap: 1, reasons: [{ why: fault, n: 1 }], batch: batches[1] });
  // The machine shop's parts log, from the running order's start.
  let fromFiles = false;
  if (f === 'shop' && partsCsv && qualityCsv) {
    const since = Date.parse(`${running.start}Z`), log = parseCsv(partsCsv).filter(p => Date.parse(p.start) >= since), ids = new Set(log.map(p => p.part_id));
    const results = parseCsv(qualityCsv).filter(q => ids.has(q.part_id));
    if (results.length) {
      const text = rows => [Object.keys(rows[0]).join(','), ...rows.map(r => Object.values(r).map(v => /[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v).join(','))].join('\n');
      const read = readResults(text(results), { partsText: text(log), hours: hours.filter(h => h.robot.serial === running.robot) });
      inspectionsFrom(read, { jobs, order: running.id, batch: batches[1], at: Math.floor(end), key: fileKey(qualityCsv) }).records.forEach((r, i) => rec('inspection', `run${i}`, 'Quality lead', r.at, { mended: 0, ...r }));
      fromFiles = true;
    }
  }
  if (!fromFiles) check('run0', running, 5 * HOUR, { good: 57, scrap: 2, rework: 2, reasons: [{ why: fault, n: 3 }, { why: other, n: 1 }], batch: batches[1] });
  rec('hold', 'hold1', 'Cell lead', end - 4 * HOUR, { about: f === 'welding' ? `batch:${batches[1]}` : `order:${running.id}`, why: `${fault} on the last tray checked. Look before it goes out.`, open: true, clearedBy: null, heldBy: 'Cell lead', heldAt: Math.floor(end - 4 * HOUR) });
  rec('hold', 'hold0', 'Quality lead', end - 4 * DAY, { about: `order:${done.id}`, why: `${other} seen on two parts.`, open: false, clearedBy: 'Quality lead', clearedWhy: 'The rest of the tray was checked and passed.', clearedAt: Math.floor(end - 4 * DAY), heldBy: 'Cell lead', heldAt: Math.floor(end - 5 * DAY) });
  // Two checks: one creeping towards its upper limit, one holding steady.
  SIZES[f].forEach((s, i) => {
    const job = i ? done : running, id = `plan${i}`, half = (s.high - s.low) / 2, places = s.aim >= 100 ? 1 : 3, wobble = [0, 3, -2, 1, -3, 2, -1, 3, -2, 0, 2, -3, 1, -1];
    rec('inspection-plan', id, 'Quality lead', end - 30 * DAY, { ...s, part: part(job), every: 25, ahead: 100 });
    const readings = wobble.map((w, k) => ({ at: Math.floor(end - (wobble.length - 1 - k) * 4 * HOUR - HOUR), value: +(s.aim + half * (w * 0.02 + (i ? 0 : Math.max(0, k - 3) * 0.074))).toFixed(places) }));
    rec('measure', `m${i}`, 'Quality lead', end - HOUR, { plan: `demo-q-${id}`, order: job.id, readings });
  });
  return out;
}
