import test from 'node:test';
import assert from 'node:assert/strict';
import { readResults, inspectionsFrom, record, passText, mend, certState, drift, seriesOf, readSizes, traceBatches, attention, sizeChart, certificateFrom, measureRecords, missingFrom, madeSince, mendAll, fileKey } from './quality.mjs';
import { newHold, clearHold, holdsOf } from './holds.mjs';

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
  assert.deepEqual(out.records.map(({ id, ...x }) => x), [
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
  const [rec] = inspectionsFrom(r, { jobs, order: 'j1', at: 5 }).records;
  assert.match(rec.links[0], /^6 of 15 rejected when cycle time was at or above 45\.0 s, against 0 of 15 otherwise\.$/);
  assert.deepEqual([rec.matched, rec.at], [30, Math.floor(t0 + 29 * 100 + 60)]);
});

// 40 parts, the second 20 slower, 8 of those rejected. cells: each part is logged once for each.
function logged({ cells = ['c'], orderOf = () => '' } = {}) {
  const hour = 3600, t0 = Date.parse('2026-12-01T00:00:00Z') / 1000, parts = ['part_id,cell,start,end'], quality = ['part_id,result,order'], cycles = [], iso = t => new Date(t * 1000).toISOString();
  for (let i = 0; i < 40; i++) { const s = t0 + i * 80, slow = i >= 20; for (const c of cells) parts.push(`P${i},${c},${iso(s)},${iso(s + 60)}`);
    quality.push(`P${i},${slow && i < 28 ? 'fail' : 'pass'},${orderOf(i)}`); cycles.push([s, slow ? 50 : 40, 1, 1, 1, 1, 1, 1]); }
  const hours = [{ periodFrom: iso(t0), periodTo: iso(t0 + hour), robot: { serial: 'R' }, summary: { v: 1, from: t0, to: t0 + hour - 0.1, samples: 10, maxTemperature: [30, 30, 30, 30, 30, 30], stops: [], cycles } }];
  return { qualityText: quality.join('\n'), partsText: parts.join('\n'), hours };
}
test('a part logged on two cells counts once, by the robot\'s own cell, and is left out when the cell can\'t be told', () => {
  const f = logged({ cells: ['Cell 1', 'Cell 10'] });
  const r = readResults(f.qualityText, { ...f, robot: 'Cell 1: lathe' });
  assert.deepEqual([r.rows.length, r.matched, r.untold], [40, 40, 0]);
  assert.match(inspectionsFrom(r, { jobs, order: 'j1', at: 5 }).records[0].links[0], /^40% \(8 of 20\) rejected .* against 0% \(0 of 20\) otherwise/);
  const u = readResults(f.qualityText, { ...f, robot: 'Deburr' });
  assert.deepEqual([u.matched, u.untold], [0, 40]);
  assert.match(u.problems.at(-1), /^40 parts are logged on more than one cell/);
});
test('a link is worked out for each order from its own parts, and left out with the reason when it has none', () => {
  const f = logged({ orderOf: i => i < 20 ? '1038' : '1042' }), out = inspectionsFrom(readResults(f.qualityText, f), { jobs, at: 5 });
  assert.deepEqual(out.records.map(x => [x.order, x.matched, x.links]), [['j1', 20, undefined], ['j2', 20, undefined]]);
  assert.match(out.records[0].noLink, /fewer than 5/);
  assert.match(out.records[1].noLink, /no reading differs/);
  const few = logged({ orderOf: i => i < 5 ? '1038' : '1042' });
  assert.match(inspectionsFrom(readResults(few.qualityText, few), { jobs, at: 5 }).records[0].noLink, /only 5 .* 20/);
});
test('the same file gives the same records, so keeping again saves only what is missing', () => {
  const read = readResults(csv), key = fileKey(csv), make = () => inspectionsFrom(read, { jobs, order: 'j2', at: Math.random(), key }).records;
  const a = make(), b = make();
  assert.deepEqual(a.map(x => x.id), b.map(x => x.id));
  assert.equal(new Set(a.map(x => x.id)).size, 2);
  for (const x of a) assert.match(x.id, /^[A-Za-z0-9._:-]{1,80}$/);
  assert.deepEqual(missingFrom(b, [a[0]]).map(x => x.id), [a[1].id]);
});
test('a long list of reasons is cut to what one record can hold', () => {
  const lines = ['part_id,result,reason'];
  for (let i = 0; i < 300; i++) lines.push(`P${i},fail,${'é'.repeat(200)}${i}x`, `Q${i},fail,why ${i}`);
  const [x] = inspectionsFrom(readResults(lines.join('\n')), { jobs, order: 'j1', at: 1 }).records;
  assert.ok(new TextEncoder().encode(JSON.stringify(x, null, 1)).length < 16000);
  assert.equal(x.reasons.reduce((n, r) => n + r.n, 0), x.scrap);
  assert.equal(x.reasons.at(-1).why, 'Other reasons');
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
test('a changed certificate is the kept record passed on whole, with its version', () => {
  const was = { id: 'c1', name: 'Gauge', covers: 'Bench', until: '2027-01-01', rev: 3, by: 'aoife', at: 9 };
  assert.deepEqual(certificateFrom({ name: ' Gauge ', covers: 'Bench 2', until: '2028-01-01' }, was), { ...was, covers: 'Bench 2', until: '2028-01-01' });
  assert.throws(() => certificateFrom({ name: '', until: '2028-01-01' }), /name/);
  assert.throws(() => certificateFrom({ name: 'x', until: '' }), /date/);
});
test('rework across several checks changes each kept record whole, oldest first', () => {
  const list = [{ id: 'b', rev: 2, at: 2, good: 0, scrap: 0, rework: 2 }, { id: 'a', rev: 1, at: 1, good: 1, scrap: 0, rework: 1 }];
  assert.deepEqual(mendAll(list, { good: 2, scrap: 0 }).map(x => [x.id, x.rev, x.good, x.rework]), [['a', 1, 2, 0], ['b', 2, 1, 1]]);
  assert.throws(() => mendAll(list, { good: 4 }), /only 3/i);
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
  const c = clearHold(h, { why: 'Checked all 40', evidence: 'Dye test', by: 'sam', at: 9 });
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
test('a long file of measurements is split into records the database takes, and read back as one', () => {
  const readings = Array.from({ length: 1234 }, (_, i) => ({ at: 1766000000, value: -123456.123456 - i }));
  const out = measureRecords(readings, { plan: 'demo-q-plan0', order: 'j2', key: '999999-abcdef' });
  assert.equal(out.length, 7);
  for (const r of out) { assert.match(r.id, /^[A-Za-z0-9._:-]{1,80}$/); assert.ok(new TextEncoder().encode(JSON.stringify(r, null, 1)).length < 16000); }
  assert.deepEqual(measureRecords(readings, { plan: 'demo-q-plan0', key: '999999-abcdef' }).map(r => r.id), out.map(r => r.id));
  assert.deepEqual(seriesOf([...out].reverse(), 'demo-q-plan0').map(x => x.value), readings.map(x => x.value));
  const typed = { plan: 'demo-q-plan0', readings: [{ at: 1766000000, value: 7 }] };
  assert.equal(seriesOf([typed, ...out], 'demo-q-plan0').at(-1).value, 7, 'typed in the same second as a file was read: it is the later one');
});
test('a decimal comma or a time that is no date is said, never read as something else', () => {
  const r = readSizes('value\n10,01\n10.02\n', { at: 1 });
  assert.deepEqual(r.readings.map(x => x.value), [10.02]); assert.match(r.problems[0], /Row 2.*10\.01, not 10,01/);
  assert.match(readSizes('value,at\n10,01\n', { at: 1 }).problems[0], /Row 2.*date and time/);
});
test('made since counts only that part\'s orders inside their dates, or says it cannot', () => {
  const t0 = Date.parse('2026-12-01T00:00:00Z') / 1000, iso = t => new Date(t * 1000).toISOString(), D = 86400;
  // One part an hour from the 1st to the 11th.
  const run = serial => Array.from({ length: 240 }, (_, i) => ({ periodFrom: iso(t0 + i * 3600), periodTo: iso(t0 + (i + 1) * 3600), robot: { serial }, summary: { v: 1, from: t0 + i * 3600, to: t0 + (i + 1) * 3600, samples: 1, cycles: [[t0 + i * 3600 + 10, 40, 1, 1, 1, 1, 1, 1]], stops: [] } }));
  const job = (id, name, start, due, qty = 10000, robot = 'R') => ({ id, name, qty, robot, start: iso(t0 + start * D).slice(0, 16), due: iso(t0 + due * D).slice(0, 10) });
  const hours = { R: run('R'), S: run('S') }, at = { hoursOf: s => hours[s], now: t0 + 10 * D }, since = t0 + 2 * D;
  assert.equal(madeSince('Valve', since, { ...at, jobs: [job('a', 'Valve', 0, 20)] }), 192);
  assert.equal(madeSince('Valve', since, { ...at, jobs: [job('a', 'Valve', 0, 20), job('b', 'Caps', 4, 20)] }), 48, 'the robot moved on to another part');
  assert.equal(madeSince('Valve', since, { ...at, jobs: [job('a', 'Valve', 0, 20, 60)] }), 12, 'finished: nothing after its last part');
  assert.equal(madeSince('Valve', since, { ...at, jobs: [job('a', 'Valve', 0, 20), job('c', 'Valve', 0, 20, 10000, 'S')] }), 384, 'two robots');
  assert.equal(madeSince('Valve', since, { ...at, jobs: [job('a', 'Valve', 0, 5)] }), null, 'past its date and not finished');
  assert.equal(madeSince('Valve', since, { ...at, jobs: [job('a', 'Valve', 0, 20, 100000, 'gone')] }), null);
  assert.equal(madeSince('Valve', since, { ...at, jobs: [] }), null);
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

test('the holds of an order are its own and those on a batch any of its checks named, open ones first', () => {
  const inspections = [{ order: 'a', at: 1, batch: 'M-1' }, { order: 'a', at: 2, batch: 'M-2' }, { order: 'b', at: 2, batch: 'M-3' }];
  const holds = [{ id: 1, about: 'order:a', open: false }, { id: 2, about: 'batch:M-2', open: true }, { id: 3, about: 'batch:M-3', open: true }, { id: 4, about: 'order:b', open: true }];
  assert.deepEqual(holdsOf(holds, inspections, 'a').map(h => h.id), [2, 1]); assert.deepEqual(holdsOf(holds, [], 'c'), []);
});

test('the batch trace lists a batch that came in and is not checked yet, and one batch typed two ways once', () => {
  const t = traceBatches({ inspections: [{ order: 'a', batch: 'Lot 7', good: 1 }, { order: 'a', batch: ' lot 7', good: 2 }], moves: [{ item: 'bar', why: 'received', qty: 5, batch: 'LOT 7' }, { item: 'bar', why: 'received', qty: 5, batch: 'Lot 9' }, { item: 'bar', why: 'used', qty: 1, batch: 'x' }], holds: [{ id: 1, about: 'batch:lot 7', open: true }], jobs: [{ id: 'a', name: 'A' }] });
  assert.deepEqual(t.batches.map(b => [b.name, b.held, b.orders.map(o => o.checked)]), [['Lot 7', true, [3]], ['Lot 9', false, []]]);
});
