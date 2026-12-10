// Tests for F7/F8 parts and quality, F6 bottleneck, F14/F15 line simulation, F17 service record, F18 risk score.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, traceParts, partsAtRisk, qualityLink, renderParts } from './parts.mjs';
import { stationProfile, bottleneck, simulate, whatIf, planCell, tryBeforeYouBuy } from './line.mjs';
import { serviceRecord, renderServiceRecord } from './service-record.mjs';
import { features, riskScore, calibrate, fitWeights } from './risk.mjs';
import { hour } from './test-helpers.mjs';

const T0 = Date.UTC(2027, 0, 12, 8) / 1000;

test('CSV reader handles quotes, commas and blank lines', () => {
  assert.deepEqual(parseCsv('Part_ID,Reason\r\nA1,"scratch, deep"\n\nA2,"said ""ok"""\n'),
    [{ part_id: 'A1', reason: 'scratch, deep' }, { part_id: 'A2', reason: 'said "ok"' }]);
});

test('parts are traced to the cycles and findings when they were made, and rejects linked to a signal', () => {
  const hours = [0, 1].map(k => ({ ...hour(T0 + k * 3600, 1, 30), robot: { serial: '2019' },
    findings: k ? [{ check: 'Shoulder joint current', level: 'act', detail: '' }] : [] }));
  hours[1].periodTo = hours[1].periodFrom.replace('T09', 'T10');
  hours[0].periodTo = hours[1].periodFrom;
  const rows = Array.from({ length: 120 }, (_, i) => ({ part_id: `P${i}`, cell: 'Cell 2',
    start: new Date((T0 + i * 60) * 1000).toISOString(), end: new Date((T0 + i * 60 + 59) * 1000).toISOString() }));
  const recs = traceParts(rows, hours);
  assert.equal(recs[0].cycles, 2);
  assert.equal(recs[0].robot, '2019');
  const risk = partsAtRisk(recs);
  assert.equal(risk[0].check, 'Shoulder joint current');
  assert.equal(risk[0].parts.length, 60);                 // the second hour's parts only
  assert.throws(() => traceParts([{ part_id: 'X', start: 'soon', end: 'later' }], hours), /isn't a date/);

  // Rejects cluster in the second hour, when cycles were slower.
  for (const c of hours[1].summary.cycles) c[1] = 34;
  const recs2 = traceParts(rows, hours);
  const q = qualityLink(recs2, rows.map((r, i) => ({ part_id: r.part_id, result: i >= 60 && i % 6 === 0 ? 'fail' : 'pass', reason: 'burr' })));
  assert.equal(q.fails, 10);
  assert.match(q.flagged[0].text, /Rejects are 16\.7% when cycle time is at or above 32\.0 s/);
  assert.match(renderParts(recs2, q), /Shoulder joint current: 60 parts/);
});

const station = (name, seconds, busyShare) => ({ name, cycles: Array.from({ length: 40 }, (_, k) => seconds * (0.97 + 0.06 * k / 39)), busyShare, stopsPerHour: 0, stopSeconds: 60 });

test('the slowest station holds up the line, and the simulation agrees', () => {
  const line = [station('Load', 20, 0.6), station('Machine', 30, 0.95), station('Pack', 15, 0.5)];
  const b = bottleneck(line, { partsPerWeek: 4000, eurPerPart: 2 });
  assert.equal(b.station, 'Machine');
  assert.ok(b.eurPerWeek > 0);
  const sim = simulate(line, { hours: 8 });
  assert.ok(Math.abs(sim.partsPerHour - 120) < 6, `parts an hour ${sim.partsPerHour}`);   // 3600 / 30
  assert.ok(sim.stations[1].busy > 0.9 && sim.stations[0].blocked > 0.2 && sim.stations[2].starved > 0.4);
  // Profile from real summaries.
  const p = stationProfile('Cell', [hour(T0), hour(T0 + 3600)]);
  assert.equal(p.cycleSeconds, 30); assert.equal(p.busyShare, 1);
});

test('what-if: a second robot on the bottleneck, and a planned cell', () => {
  const line = [station('Load', 20), station('Machine', 30), station('Pack', 15)];
  const w = whatIf(line, { station: 'Machine', parallel: 2 }, { hoursPerWeek: 8, eurPerPart: 1.5 });
  assert.ok(w.change > 0.25, `change ${w.change}`);           // now limited by Load at 20 s: +50% at best
  assert.ok(w.eurPerWeek > 0);
  assert.ok(whatIf(line, { hoursPerWeek: 16 }, { hoursPerWeek: 8 }).change > 0.9);

  const plan = planCell('UR10e', [{ name: 'pick', x: 600, y: 200, z: 0 }, { name: 'machine', x: 400, y: -700, z: 300 }], { payloadKg: 8 });
  assert.equal(plan.payloadOk, true);
  assert.deepEqual(plan.unreachable, []);
  assert.ok(plan.cycleSeconds > 3 && plan.cycleSeconds < 8, `cycle ${plan.cycleSeconds}`);
  assert.deepEqual(planCell('UR3e', [{ name: 'far', x: 700, y: 0, z: 0 }, { name: 'near', x: 100, y: 0 }]).unreachable, ['far']);
  const t = tryBeforeYouBuy(line, { model: 'UR10e', cycleSeconds: 18 }, { replace: 'Machine', hoursPerWeek: 8 });
  assert.ok(t.change > 0.3, `change ${t.change}`);
});

test('service record: month by month, repairs and a fingerprint that changes if the data does', () => {
  const hours = [hour(T0), hour(T0 + 3600)].map(h => ({ ...h, periodTo: h.periodFrom, robot: { model: 'UR10e', serial: '2019' },
    findings: [{ check: 'Joint temperature', level: 'watch' }] }));
  const r = serviceRecord(hours, [{}, {}], [{ date: '2027-01-20', what: 'Gripper fingers replaced', by: 'Integrator' }]);
  assert.equal(r.months[0].cycles, 120);
  assert.deepEqual(r.months[0].watch, ['Joint temperature']);
  const html = renderServiceRecord(r, { issued: '2027-02-01' });
  assert.match(html, /Gripper fingers replaced/);
  assert.match(html, /serial 2019/);
  const r2 = serviceRecord(hours, [{}], r.repairs);
  assert.notEqual(r.fingerprint, r2.fingerprint);
});

test('risk score rises with wear and stops, and can be checked and refitted', () => {
  const calm = features({ trend: { joints: [] }, now: { poweredMinutes: 600, stops: [], maxTemperature: [35] }, ageYears: 2 });
  const worn = features({ trend: { joints: [{ weeksLeft: 2, riseNow: 0.25 }] }, now: { poweredMinutes: 600, stops: Array(20), maxTemperature: [62] }, ageYears: 8 });
  const a = riskScore(calm), b = riskScore(worn);
  assert.equal(a.band, 'low');
  assert.equal(b.band, 'high');
  assert.equal(b.drivers[0], 'wear');
  const history = Array.from({ length: 100 }, (_, i) => ({ features: i % 5 ? calm : worn, stopped: i % 5 === 0 }));
  const c = calibrate(history);
  assert.ok(c.brier < c.brierIfConstant);
  assert.equal(c.highBandHitRate, 1);
  assert.equal(fitWeights(history.slice(0, 10)), null);
  assert.ok(calibrate(history, fitWeights(history)).brier <= c.brier);
});

test('the service record lists each stop with the cause the site noted', async () => {
  const { serviceRecord, renderServiceRecord } = await import('./service-record.mjs');
  const { demoSite } = await import('./demo-site.mjs');
  const d = demoSite(), r = d.hours.filter(h => h.robot.serial === '20225300417'), ev = d.events.filter(e => e.robot?.serial === '20225300417');
  const withIds = ev.map((e, i) => ({ ...e, id: `x${i}` }));
  const plain = serviceRecord(r, withIds, []);
  const rec = serviceRecord(r, withIds, [], { x0: { text: 'Flap <caught> gripper', at: 1 } });
  assert.notEqual(rec.fingerprint, plain.fingerprint);
  assert.equal(rec.stopLog.length, ev.length);
  const html = renderServiceRecord(rec);
  assert.match(html, new RegExp(`noted a cause for 1 of ${ev.length} stops`));
  assert.match(html, /Flap &lt;caught&gt; gripper/);
});
