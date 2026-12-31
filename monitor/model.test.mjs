// The unified model's reconciliation rules (docs/platform/08-foundation.md): records drive every figure, and a line or
// site figure is its assets' records added up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { byRobot } from './analyse.mjs';
import { siteSettings } from './shifts.mjs';
import { tally, fleetTally, headline } from './scorecard.mjs';
import { buildModel, sumsOf, factsOf, historyOf, maintenanceSpend, MAIN_LINE } from './model.mjs';
import { METRIC_DEFS, derive, addSums } from './metrics.mjs';

const NOW = Date.UTC(2026, 11, 14, 12) / 1000, DAY = 86400;
function modelFor(factory) {
  const d = demoSite({ now: NOW, factory });
  const data = { id: `demo-${factory}`, name: d.name, demo: true, settings: { ...d.settings, fixes: d.fixes }, hours: d.hours, events: d.events, machines: d.machines, fleet: d.fleet, repairs: d.repairs };
  const site = siteSettings(data.settings);
  return { M: buildModel({ data, robots: byRobot(d.hours, d.events), site }), d, site };
}
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), `${a} vs ${b}`);

test('every asset has one id, and every event points to a known asset', () => {
  for (const f of ['shop', 'packing', 'welding', 'mixed']) {
    const { M } = modelFor(f), ids = M.assets.map(a => a.id);
    assert.equal(new Set(ids).size, ids.length, f);
    for (const e of M.events) { assert.ok(ids.includes(e.asset), `${f}: ${e.asset}`); assert.ok(e.t && e.type && e.source && e.unit && e.quality, f); }
    assert.ok(M.assets.every(a => a.source === 'simulated'));
  }
});

test('1. downtime lowers availability', () => {
  const { M } = modelFor('mixed'), a = M.assets.find(x => x.kind === 'amr'), end = M.site.end, period = { from: end - 7 * DAY, to: end };
  const before = factsOf(M, { asset: a.id }, period).availability;
  const h = a.raw.hours.find(x => x.from >= period.from && x.work > 30);
  h.work -= 30; h.fault += 30;                       // a 30-minute fault in one planned hour
  const after = factsOf(M, { asset: a.id }, period);
  assert.ok(after.availability < before, `${after.availability} < ${before}`);
  close(before - after.availability, 0.5 / after.sums.plannedHours);
});

test('2. production records add up: asset hours to line output to site output', () => {
  for (const f of ['shop', 'packing', 'mixed']) {
    const { M } = modelFor(f), end = M.site.end, period = { from: end - 7 * DAY, to: end };
    let siteVol = 0;
    for (const L of M.lines.filter(x => x.last)) {
      const lf = factsOf(M, { line: L.id }, period), last = factsOf(M, { asset: L.last }, period);
      const fromHours = M.hours.get(L.last).filter(h => h.t >= period.from && h.t < period.to).reduce((n, h) => n + h.units, 0);
      assert.equal(lf.volume, last.volume, `${f} ${L.id}`);
      assert.equal(last.volume, fromHours, `${f} ${L.id} hours`);
      siteVol += lf.volume;
    }
    assert.equal(factsOf(M, {}, period).volume, siteVol, f);
  }
});

test('3. maintenance events appear in the asset history', () => {
  const { M } = modelFor('mixed'), a = M.assets.find(x => x.kind === 'humanoid');
  const maint = historyOf(M, a.id, { types: ['maintenance'] });
  const fromHours = a.raw.hours.filter(h => h.maint > 0);
  assert.ok(maint.length >= 5);
  assert.equal(maint.length, fromHours.length);
  assert.ok(maint.every((e, i) => i === 0 || maint[i - 1].t >= e.t), 'newest first');
  const shop = modelFor('shop').M, fix = historyOf(shop, '20235300101', { types: ['maintenance'] });
  assert.ok(fix.some(e => /Replaced/.test(e.kind) && e.partsEur === 165), 'the recorded repair is in the arm\'s history');
});

test('4. maintenance spend equals its events: labour hours times the rate, plus parts', () => {
  const { M } = modelFor('shop'), s = maintenanceSpend(M, { asset: '20235300101' }, {}, { labour: 40 });
  assert.equal(s.priced, 1); close(s.total, 1.5 * 40 + 165);
  const mx = modelFor('mixed').M, all = maintenanceSpend(mx, {}, {}, { labour: 32 });
  const byAsset = mx.assets.reduce((n, a) => n + maintenanceSpend(mx, { asset: a.id }, {}, { labour: 32 }).total, 0);
  close(all.total, byAsset);
  const minutes = mx.events.filter(e => e.type === 'maintenance' && e.labourH != null).reduce((n, e) => n + e.dur, 0);
  close(all.labourEur, minutes / 60 * 32);
});

test('5. line and site figures come from added-up records, not averages of shares', () => {
  const { M } = modelFor('mixed'), end = M.site.end, period = { from: end - 7 * DAY, to: end };
  const parts = M.assets.filter(a => a.feed !== 'machine').map(a => sumsOf(M, { asset: a.id }, period));
  const site = sumsOf(M, {}, period), summed = addSums(parts);
  for (const k of ['plannedHours', 'runningHours', 'runningPlannedHours', 'faultMin', 'maintMin', 'failures']) close(site[k], summed[k]);
  close(factsOf(M, {}, period).availability, Math.min(1, summed.runningPlannedHours / summed.plannedHours));
  for (const L of M.lines) {
    const ls = sumsOf(M, { line: L.id }, period), ps = addSums(L.assets.filter(id => M.assets.find(a => a.id === id).feed !== 'machine').map(id => sumsOf(M, { asset: id }, period)));
    close(ls.runningHours, ps.runningHours);
  }
});

test('6. each demo factory gives its own assets and lines', () => {
  const ids = f => modelFor(f).M.assets.map(a => a.id).sort().join();
  const all = ['shop', 'packing', 'welding', 'mixed'].map(ids);
  assert.equal(new Set(all).size, 4);
  const p = modelFor('packing').M;
  assert.deepEqual(p.lines.map(L => L.id).sort(), ['Line A', 'Line B']);
  assert.equal(p.lines.find(L => L.id === 'Line A').last, '20245300512');
  const mx = modelFor('mixed').M;
  assert.ok(mx.lines.some(L => L.id === 'Assembly 1' && L.last === 'H-012'));
  assert.ok(modelFor('shop').M.lines.every(L => L.id === MAIN_LINE));
});

test('7. the model agrees with the scorecard for the same period', () => {
  for (const f of ['shop', 'mixed']) {
    const { M, site } = modelFor(f), end = M.site.end, period = { from: end - 14 * DAY, to: end };
    for (const a of M.assets.filter(x => x.feed !== 'machine')) {
      const x = a.feed === 'arm' ? tally([a.raw], { ...period, cfg: site, partsPerCycle: site.partsPerCycle || 1 }) : fleetTally([a.raw], { ...period, cfg: site }), h = headline(x);
      const m = factsOf(M, { asset: a.id }, period);
      assert.equal(m.availability, h.uptime, `${f} ${a.id} uptime`);
      assert.equal(m.utilisation, h.utilisation, `${f} ${a.id} utilisation`);
      close(m.runtime, x.runningHours);
      // The hours fed to anomaly checks carry the same running time.
      const run = M.hours.get(a.id).filter(r => r.t >= period.from && r.t < period.to).reduce((n, r) => n + r.work, 0) / 60;
      close(run, x.runningHours, 1e-6);
    }
  }
});

test('MTBF and MTTR come from failures and their known lengths', () => {
  const { M } = modelFor('mixed'), a = M.assets.find(x => x.kind === 'amr'), end = M.site.end, period = { from: end - 28 * DAY, to: end };
  const f = factsOf(M, { asset: a.id }, period), faults = historyOf(M, a.id, { types: ['fault'], ...period });
  assert.ok(f.failures >= faults.length && faults.length > 0);
  close(f.mtbf, f.runtime / f.failures);
  close(f.mttr, faults.reduce((n, e) => n + e.dur, 0) / faults.length);
});

test('every metric has a definition with unit, calculation, source, levels and basis', () => {
  for (const [k, d] of Object.entries(METRIC_DEFS)) for (const f of ['name', 'unit', 'how', 'what', 'source', 'basis', 'group']) assert.ok(d[f], `${k}.${f}`);
  for (const k of Object.keys(derive({ plannedHours: 1, clockHours: 1, runningHours: 1, runningPlannedHours: 1, cycles: 1, parts: 1, idealSeconds: 1, safetyStops: 0, faultMin: 0, maintMin: 0, failures: 0, repairSec: 0, repairsKnown: 0, good: 0, scrap: 0, zone: 0, energyKwh: null, restarts: [] })))
    if (k !== 'mtbfAtLeast') assert.ok(METRIC_DEFS[k], `derive().${k} has a definition`);
});

test('machines are assets with their own hours and alarm events, and stay out of the robots\' line and site sums unless asked', () => {
  const { M, d } = modelFor('shop'), end = M.site.end, period = { from: end - 7 * DAY, to: end };
  const ms = M.assets.filter(a => a.feed === 'machine');
  assert.ok(ms.length > 0);
  for (const a of ms) {
    const src = d.machines.filter(h => `m:${h.machine.id}` === a.id && Date.parse(h.periodFrom) / 1000 >= period.from && Date.parse(h.periodFrom) / 1000 < period.to);
    const run = src.reduce((n, h) => n + (h.summary.states.running || 0), 0) / 60, cyc = src.reduce((n, h) => n + (h.summary.cycles || 0), 0);
    const f = factsOf(M, { asset: a.id }, period);
    close(f.runtime, run, 1e-6);
    assert.equal(f.volume, cyc);
    assert.equal(f.quality, null, 'machines report no scrap, so quality is unknown');
    const alarms = src.flatMap(h => h.summary.alarms || []);
    assert.equal(f.failures, alarms.length);
    assert.equal(historyOf(M, a.id, { types: ['fault'], ...period }).length, alarms.length);
  }
  const robots = sumsOf(M, {}, period), withMachines = sumsOf(M, { machines: true }, period);
  const mSum = addSums(ms.map(a => sumsOf(M, { asset: a.id }, period)));
  close(withMachines.runningHours, robots.runningHours + mSum.runningHours, 1e-9);
});

test('day-by-day figures add up to the week, and a day cut short by the end of the data counts only to that end', () => {
  const { M } = modelFor('mixed'), end = M.site.end;
  for (const a of M.assets) {
    const wk = sumsOf(M, { asset: a.id }, { from: end - 7 * DAY, to: end });
    let run = 0, planned = 0;
    for (let k = 0; k < 7; k++) { const from = end - (k + 1) * DAY, s = sumsOf(M, { asset: a.id }, { from, to: Math.min(from + DAY, end) }); run += s.runningHours; planned += s.plannedHours; }
    close(run, wk.runningHours, 1e-9); close(planned, wk.plannedHours, 1e-9);
  }
});

test('planned hours with no reading are left out of an asset\'s figures, a file that read nothing included', () => {
  const { M, d, site } = modelFor('shop'), id = '20225300417', end = M.site.end, period = { from: end - 7 * DAY, to: end }, was = factsOf(M, { asset: id }, period);
  const own = d.hours.filter(h => h.robot?.serial === id || h.robotSerial === id || h.serial === id || h.robot === id), t = h => Date.parse(h.periodFrom) / 1000;
  const week = own.filter(h => t(h) >= period.from), gone = new Set(week.slice(0, 5)), blank = new Set(week.slice(5, 8));
  assert.ok(week.length > 20);
  const hours = d.hours.filter(h => !gone.has(h)).map(h => blank.has(h) ? { ...h, summary: null } : h);
  const data = { id: 'gaps', name: 'Gaps', demo: true, settings: { ...d.settings, fixes: d.fixes }, hours, events: d.events, machines: [], fleet: null, repairs: d.repairs };
  const G = buildModel({ data, robots: byRobot(hours, d.events), site }), f = factsOf(G, { asset: id }, period);
  assert.equal(f.sums.unreadHours, 8); assert.equal(f.sums.plannedHours, was.sums.plannedHours - 8); assert.equal(G.hours.get(id).filter(h => h.silent && h.planned && h.t >= period.from).length, 8);
  close(f.downtime, f.sums.plannedHours - f.sums.runningPlannedHours);
  // Nothing read at all in a period: its downtime is not known, which is not none.
  const none = derive(addSums([{ plannedHours: 0, unreadHours: 40, clockHours: 100 }])); assert.equal(none.downtime, null); assert.equal(none.availability, null);
});
