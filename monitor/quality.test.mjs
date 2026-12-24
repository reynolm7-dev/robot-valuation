import test from 'node:test';
import assert from 'node:assert/strict';
import { readResults, inspectionsFrom, record, passText, mend, certState, newHold, clearHold, drift, seriesOf, readSizes, traceBatches, attention, sizeChart } from './quality.mjs';

const jobs = [{ id: 'j1', name: 'Pump housings', customer: 'Order 1038' }, { id: 'j2', name: 'Valve bodies', customer: 'Order 1042' }];
const csv = 'part_id,result,reason,batch,order\nA,pass,,AL-1,1042\nB,FAIL,Burr,AL-1,\nC,rework,Scratch,AL-2,Valve bodies\nD,maybe,,,\n,pass,,,\nE,pass,,AL-1,Order 999\nA,fail,Burr,AL-1,1042\n';

test('results are read with a message for each row that cannot be, and a repeated part counts once, at its last result', () => {
  const r = readResults(csv);
  assert.deepEqual(r.rows.map(x => [x.part_id, x.result]), [['A', 'fail'], ['B', 'fail'], ['C', 'rework'], ['E', 'pass']]);
  assert.equal(r.problems.length, 3);
  assert.match(r.problems[0], /^Row 5: "maybe" isn't pass, fail or rework/);
  assert.match(r.problems[1], /^Row 6: no part_id/);
  assert.match(r.problems[2], /A is in the file twice/);
  assert.throws(() => readResults('a,b\n1,2\n'), /part_id and result/);
  assert.throws(() => readResults('part_id,result\n'), /no results/);
});
test('rows are kept by order and batch; one naming no order takes the chosen one, one naming an unknown order is left out', () => {
  const out = inspectionsFrom(readResults(csv), { jobs, order: 'j2', at: 100, key: 'k' });
  assert.deepEqual(out.records, [
    { order: 'j2', part: 'Valve bodies', at: 100, good: 0, scrap: 2, rework: 0, reasons: [{ why: 'Burr', n: 2 }], batch: 'AL-1', key: 'k' },
    { order: 'j2', part: 'Valve bodies', at: 100, good: 0, scrap: 0, rework: 1, reasons: [{ why: 'Scratch', n: 1 }], batch: 'AL-2', key: 'k' }]);
  assert.match(out.problems.join(), /E: no order "Order 999"/);
  assert.match(inspectionsFrom(readResults('part_id,result\nA,pass\n'), { jobs, at: 1 }).problems[0], /A: no order/);
});
test('a parts log matches results to the readings, and a link is said with counts as something to look at', () => {
  const hour = 3600, t0 = Date.parse('2026-12-01T00:00:00Z') / 1000, parts = ['part_id,cell,start,end'], quality = ['part_id,result'], cycles = [];
  for (let i = 0; i < 30; i++) { const s = t0 + i * 100, slow = i >= 15; parts.push(`P${i},c,${new Date(s * 1000).toISOString()},${new Date((s + 60) * 1000).toISOString()}`);
    quality.push(`P${i},${slow && i < 21 ? 'fail' : 'pass'}`); cycles.push([s, slow ? 50 : 40, 1, 1, 1, 1, 1, 1]); }
  parts.push('Q,c,nonsense,nonsense');
  const hours = [{ periodFrom: new Date(t0 * 1000).toISOString(), periodTo: new Date((t0 + hour) * 1000).toISOString(), robot: { serial: 'R' }, summary: { v: 1, from: t0, to: t0 + hour - 0.1, samples: 10, maxTemperature: [30, 30, 30, 30, 30, 30], stops: [], cycles } }];
  const r = readResults(quality.join('\n'), { partsText: parts.join('\n'), hours });
  assert.equal(r.matched, 30);
  assert.match(r.problems[0], /Parts log row 32/);
  assert.match(r.links[0], /^6 of 15 rejected when cycle time was at or above 45\.0 s, against 0 of 15 otherwise\.$/);
  assert.equal(inspectionsFrom(r, { jobs, order: 'j1', at: 5 }).records[0].at, Math.floor(t0 + 29 * 100 + 60));
});
test('an order\'s record adds up its checks, and a rate is only a percentage from 20 checked', () => {
  const list = [{ order: 'j1', good: 10, scrap: 1, rework: 2, reasons: [{ why: 'Burr', n: 3 }], batch: 'AL-1', at: 1 },
    { order: 'j1', good: 5, scrap: 1, mended: 1, reasons: [{ why: 'Scratch', n: 2 }], batch: '', at: 2 }, { order: 'j2', good: 1, scrap: 0, reasons: [], at: 3 }];
  const r = record(list, 'j1');
  assert.deepEqual([r.good, r.scrap, r.rework, r.mended, r.checked], [15, 2, 2, 1, 19]);
  assert.deepEqual(r.reasons, [{ why: 'Burr', n: 3 }, { why: 'Scratch', n: 2 }]);
  assert.deepEqual(r.batches, ['AL-1']);
  assert.equal(passText(r, 400), '15 good of 19 checked, of 400 made');
  assert.equal(passText({ good: 199, checked: 200 }, 400), '99% good: 199 of 200 checked, of 400 made');
  assert.equal(passText({ good: 0, checked: 0 }, 400), 'None checked of 400 made');
  assert.equal(passText({ good: 3, checked: 3 }, null), '3 good of 3 checked');
  assert.equal(passText({ good: 0, checked: 0 }, 0), 'None made yet');
});
test('rework comes back as good or as scrap, never more than was waiting', () => {
  const r = mend({ good: 5, scrap: 1, rework: 3 }, { good: 2, scrap: 1 });
  assert.deepEqual([r.good, r.scrap, r.rework, r.mended], [7, 2, 0, 2]);
  assert.throws(() => mend({ good: 0, scrap: 0, rework: 1 }, { good: 1, scrap: 1 }), /only 1 /i);
  assert.throws(() => mend({ rework: 1 }, { good: 0, scrap: 0 }), /how many/i);
});
test('a certificate warns from one calendar month before it runs out', () => {
  assert.equal(certState({ until: '2027-01-25' }, '2026-12-24').state, 'ok');
  assert.deepEqual(certState({ until: '2027-01-24' }, '2026-12-24'), { state: 'soon', days: 31 });
  assert.equal(certState({ until: '2026-12-24' }, '2026-12-24').state, 'soon');
  assert.equal(certState({ until: '2026-12-23' }, '2026-12-24').state, 'expired');
  assert.equal(certState({ until: '2027-03-31' }, '2027-02-28').state, 'soon');
});
test('a hold needs a reason to be put on and to be cleared, and keeps who did both', () => {
  const h = newHold({ about: 'batch:AL-1', why: ' Cracks ', by: 'aoife', at: 5 });
  assert.deepEqual(h, { about: 'batch:AL-1', why: 'Cracks', open: true, clearedBy: null, heldBy: 'aoife', heldAt: 5 });
  assert.throws(() => newHold({ about: 'batch:x', why: ' ' }), /why/i);
  assert.throws(() => clearHold(h, { why: '', by: 'x', at: 1 }), /why/i);
  const c = clearHold(h, { why: 'Checked all 40', by: 'sam', at: 9 });
  assert.deepEqual([c.open, c.clearedBy, c.clearedWhy, c.clearedAt, c.heldBy], [false, 'sam', 'Checked all 40', 9, 'aoife']);
});
test('drift warns when the line through the last measurements reaches a limit within the parts ahead', () => {
  const plan = { low: 9.9, high: 10.1, every: 10 }, rise = [10.00, 10.01, 10.02, 10.03, 10.04, 10.05];
  assert.deepEqual(drift(rise, plan), { state: 'heading', limit: 'upper', parts: 50, slope: 0.01, last: 10.05, fit: 10.05, used: 6 });
  assert.equal(drift(rise.map(v => 20 - v), plan).limit, 'lower');
  assert.equal(drift(rise, { ...plan, ahead: 40 }).state, 'steady');
  assert.equal(drift([10, 10.02, 9.98, 10.01, 9.99, 10.03], plan).state, 'steady', 'scatter is not a trend');
  assert.equal(drift([...rise, 10.11], plan).state, 'out');
  assert.equal(drift(rise.slice(0, 5), plan).state, 'few');
  assert.equal(drift([], plan).state, 'none');
  assert.equal(drift(rise, { high: null, low: 9.9, every: 10 }).state, 'steady', 'moving away from the only limit');
  assert.equal(drift([9, 9, 9, 9, 9, 9, 9, ...rise, 10.06, 10.07, 10.08, 10.09], plan).used, 10, 'only the last ten');
});
test('sizes are read from a file and put in time order', () => {
  const r = readSizes('value,at\n10.01,2026-12-02T10:00:00Z\nabc,\n10.00,2026-12-01T10:00:00Z\n', { at: 7 });
  assert.deepEqual(r.readings.map(x => x.value), [10, 10.01]);
  assert.match(r.problems[0], /Row 3/);
  assert.deepEqual(readSizes('value\n1,\n', { at: 7 }).readings, [{ at: 7, value: 1 }]);
  assert.throws(() => readSizes('size\n1\n'), /value/);
  assert.deepEqual(seriesOf([{ plan: 'p', readings: [{ at: 3, value: 3 }] }, { plan: 'q', readings: [{ at: 1, value: 9 }] }, { plan: 'p', readings: [{ at: 2, value: 2 }] }], 'p').map(x => x.value), [2, 3]);
});
test('a batch is traced only through what was recorded, and what is missing is said', () => {
  const t = traceBatches({ jobs: [...jobs, { id: 'j3', name: 'Caps' }], holds: [{ about: 'batch:AL-1', open: true }], inspections: [
    { order: 'j1', batch: 'AL-1', good: 5, scrap: 1 }, { order: 'j3', batch: 'AL-1', good: 2, scrap: 0 }, { order: 'gone', batch: 'AL-1', good: 1, scrap: 0 },
    { order: null, batch: 'AL-2', good: 1, scrap: 0 }, { order: 'j2', batch: '', good: 3, scrap: 0 }] });
  assert.deepEqual(t.batches.map(b => [b.name, b.held, b.orders.map(o => [o.name, o.customer, o.checked])]), [
    ['AL-1', true, [['Pump housings', 'Order 1038', 6], ['Caps', null, 2], [null, null, 1]]], ['AL-2', false, [[null, null, 1]]]]);
  assert.deepEqual(t.untraced.map(o => [o.name, o.checked]), [['Valve bodies', 3]]);
});
test('what needs a person: sizes out or heading out, open holds and certificates running out', () => {
  const plans = [{ id: 'p', name: 'Bore', part: 'Valve bodies', low: 9.9, high: 10.1, every: 10, unit: 'mm' }];
  const measures = [{ plan: 'p', readings: [10, 10.01, 10.02, 10.03, 10.04, 10.05].map((value, at) => ({ at, value })) }];
  const items = attention({ plans, measures, jobs, today: '2026-12-24', holds: [{ id: 'h', about: 'order:j2', why: 'Cracks', open: true }, { id: 'i', about: 'batch:x', open: false }],
    certificates: [{ id: 'c', name: 'Gauge', covers: 'Bench', until: '2027-01-10' }, { id: 'd', name: 'Old', covers: 'x', until: '2026-12-01' }, { id: 'e', name: 'Fine', until: '2028-01-01' }] });
  assert.deepEqual(items.map(i => [i.id, i.sev]), [['quality:cert:d', 'crit'], ['quality:hold:h', 'warn'], ['quality:size:p', 'warn'], ['quality:cert:c', 'warn']]);
  assert.match(items[2].fact, /upper limit of 10\.1 mm in about 50 parts/);
  for (const i of items) assert.ok(i.source === 'quality' && i.name && i.title && i.fact && i.next && i.href.startsWith('#/quality'));
  assert.deepEqual(attention({ today: '2026-12-24' }), []);
});
test('the size chart draws the limits with words and keeps every value in a table', () => {
  const readings = [10, 10.01, 10.02, 10.03, 10.04, 10.12].map((value, i) => ({ at: i * 86400, value }));
  const c = sizeChart(readings, { name: '<Bore>', low: 9.9, high: 10.1, aim: 10, unit: 'mm', every: 10 }, { width: 600 });
  assert.match(c.svg, /Upper limit<\/tspan> 10\.1 mm/); assert.match(c.svg, /Lower limit<\/tspan> 9\.9 mm/); assert.ok(!c.svg.includes('<Bore>'));
  assert.equal(c.table.match(/<tr>/g).length, 7); assert.match(c.table, /Outside/);
  assert.equal(c.svg.match(/class="ql-out"/g).length, 1);
});
