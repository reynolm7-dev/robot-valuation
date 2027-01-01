import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoSite } from './demo-site.mjs';
import { demoParts } from './demo-parts.mjs';

test('every demo order has a part by its name, routed over stations the factory has', () => {
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const data = demoSite({ factory, now: Date.parse('2026-12-24T10:00:00Z') / 1000 }), parts = demoParts(data);
    const stations = new Set([...data.hours.map(h => h.robot.serial), ...data.machines.map(m => m.machine.id)]);
    for (const job of data.settings.jobs) {
      const p = parts.find(x => x.name === job.name);
      assert.ok(p, `${factory}: ${job.name}`);
      assert.ok(p.route.some(s => s.station === job.robot), `${factory}: ${job.name} passes the robot that counts it`);
      for (const s of p.route) { assert.ok(stations.has(s.station), `${factory}: ${s.station}`); assert.ok(s.minutes > 0); for (const a of s.also || []) assert.ok(stations.has(a)); }
    }
  }
});

import { forecast, shiftNow, weekOf, linkPairs, waiting, shiftsBack, moment, momentText, partFor, linksOf, attention, headline, robotSeries, machineSeries } from './flow.mjs';
import { checkInstruction, checkPart } from './part-form.mjs';
import { siteSettings } from './shifts.mjs';

const H = 3600, DAY = 86400;
const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '16:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
const mon = Date.parse('2026-12-07T00:00:00Z') / 1000;      // a Monday
// A station that made f(hour number) in every planned hour from `from` to `to`.
const series = (f, from, to, id = 'a') => { const m = new Map(); let k = 0; for (let t = from; t < to; t += H) { const d = new Date(t * 1000), h = d.getUTCHours(); if (d.getUTCDay() % 6 && h >= 8 && h < 16) { const n = f(k++); if (n != null) m.set(t, { n, share: 0.9, stops: [] }); } } return { id, name: id.toUpperCase(), hours: m }; };

test('the shift now running, or the next one, and the week it falls in', () => {
  const at = mon + 2 * DAY + 11 * H, s = shiftNow(at, cfg);
  assert.deepEqual([s.from, s.to, s.running, s.name], [mon + 2 * DAY + 8 * H, mon + 2 * DAY + 16 * H, true, 'Day']);
  const n = shiftNow(mon + 4 * DAY + 18 * H, cfg);
  assert.deepEqual([n.from, n.running], [mon + 7 * DAY + 8 * H, false]);
  assert.deepEqual(weekOf(at, 'UTC'), { from: mon, to: mon + 7 * DAY });
});

test('a steady robot is forecast at its pace with no spread', () => {
  const now = mon + 14 * DAY + 11 * H, s = series(() => 10, mon, now);
  const f = forecast(s, { now, span: shiftNow(now, cfg), cfg });
  assert.deepEqual([f.made, f.left, f.expected, f.low, f.high], [30, 5, 80, 80, 80]);
});

test('uneven hours give a range round the forecast, and too little history gives none', () => {
  const now = mon + 14 * DAY + 11 * H, s = series(k => [4, 16, 10, 10, 2, 18, 10, 10, 10, 10][k % 10], mon, now);
  const f = forecast(s, { now, span: shiftNow(now, cfg), cfg });
  assert.ok(f.low < f.expected && f.expected < f.high, JSON.stringify(f));
  const young = forecast(series(() => 10, mon + 7 * DAY + 8 * H, mon + 7 * DAY + 11 * H), { now: mon + 7 * DAY + 11 * H, span: shiftNow(mon + 7 * DAY + 11 * H, cfg), cfg });
  assert.equal(young.expected, null); assert.match(young.why, /two days/);
});

const part = (name, ...stations) => ({ id: name, name, route: stations.map(station => ({ station, minutes: 1 })) });

test('what waits is counted only where one station feeds one other', () => {
  assert.deepEqual(linkPairs([part('p', 'a', 'b', 'c')]).map(x => [x.from, x.to, x.split]), [['a', 'b', null], ['b', 'c', null]]);
  const merged = linkPairs([part('p', 'a', 'c'), part('q', 'b', 'c')]);
  assert.ok(merged.every(x => x.split));
  assert.ok(linkPairs([part('p', 'a', 'b'), part('q', 'b')])[0].split, 'a part that starts at b also feeds it');
});

test('waiting is what went in and did not come out since the shift started', () => {
  const now = mon + 14 * DAY + 11 * H;
  const a = series(k => k >= 80 ? 12 : 10, mon, now, 'a'), b = series(() => 10, mon, now, 'b');
  const [w] = waiting({ parts: [part('p', 'a', 'b')], stations: [a, b], now, cfg });
  assert.equal(w.pile, 6); assert.equal(w.sure, 'fairly'); assert.ok(Math.abs(w.hours - 0.6) < 0.01);
  const cells = waiting({ parts: [part('p', 'a', 'b')], stations: [a, b], now, cfg, flow: 'cells' });
  assert.match(cells[0].why, /separate cells/); assert.equal(cells[0].pile, null);
});

test('waiting is not known when counts differ too much, or an hour has no reading', () => {
  const now = mon + 14 * DAY + 11 * H, parts = [part('p', 'a', 'b')];
  const a = series(() => 10, mon, now, 'a');
  assert.match(waiting({ parts, stations: [a, series(() => 5, mon, now, 'b')], now, cfg })[0].why, /can't be told from the counts/);
  const gap = series(() => 10, mon, now, 'b'); gap.hours.delete(mon + 14 * DAY + 9 * H);
  assert.match(waiting({ parts, stations: [a, gap], now, cfg })[0].why, /No reading from B for 1 hour of this shift/);
  assert.match(waiting({ parts, stations: [a, { id: 'b', name: 'B', hours: new Map() }], now, cfg })[0].why, /no counts/);
});

test('past shifts are listed newest first, and an hour is told in words', () => {
  const now = mon + 2 * DAY + 11 * H, a = series(() => 10, mon, now, 'a');
  a.hours.get(mon + 2 * DAY + 9 * H).stops.push({ at: mon + 2 * DAY + 9 * H + 1440, kind: 'Protective stop' });
  const list = shiftsBack([a], { now, cfg });
  assert.deepEqual(list.map(s => s.from), [mon + 2 * DAY + 8 * H, mon + DAY + 8 * H, mon + 8 * H]);
  assert.equal(list[0].to, now, 'a running shift ends where the data does');
  const b = { id: 'b', name: 'B', hours: new Map() }, m = moment([a, b], mon + 2 * DAY + 9 * H);
  assert.deepEqual(m.map(x => x.state), ['stopped', 'none']);
  const text = momentText(m, mon + 2 * DAY + 9 * H, 'UTC');
  assert.match(text, /09:00 to 10:00/); assert.match(text, /A made 10/); assert.match(text, /09:24/); assert.match(text, /No reading from B/);
});

test('an instruction takes words or an https link and nothing else', () => {
  assert.deepEqual(checkInstruction({ about: 'station:a', title: 'Change the cups', text: 'Stop the cell first.' }).errors, []);
  assert.equal(checkInstruction({ about: 'part:p', title: 'Drawing', link: 'https://example.com/d' }).rec.link, 'https://example.com/d');
  for (const link of ['http://example.com', 'javascript:alert(1)', 'https://user:pw@example.com', 'not a link']) assert.ok(checkInstruction({ about: 'station:a', title: 'x', link }).errors.length, link);
  assert.ok(checkInstruction({ about: 'station:a', title: 'x' }).errors.length);
  assert.ok(checkInstruction({ about: 'somewhere', title: '', text: 'x' }).errors.length >= 2);
});

test('a part needs a name, a step with minutes, and keeps the shape others read', () => {
  const ok = checkPart({ name: ' Brackets ', price: '', route: [{ station: 'a', minutes: '1.5', note: '' }, { station: '', minutes: '' }], material: [{ item: 'i', qty: '2' }, { item: '', qty: '' }] });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.rec, { name: 'Brackets', route: [{ station: 'a', minutes: 1.5, note: '' }], material: [{ item: 'i', qty: 2 }], price: null });
  assert.ok(checkPart({ name: '', route: [] }).errors.length >= 2);
  assert.ok(checkPart({ name: 'x', price: '-1', route: [{ station: 'a', minutes: '0' }] }).errors.length >= 2);
  assert.match(checkPart({ name: 'brackets', route: [{ station: 'a', minutes: 1 }] }, { parts: [{ id: '1', name: 'Brackets' }] }).errors[0], /already/);
  assert.equal(partFor({ part: 'p2', name: 'x' }, [{ id: 'p2', name: 'y' }]).name, 'y');
  assert.equal(partFor({ name: 'brackets ' }, [{ id: '1', name: 'Brackets' }]).id, '1');
});

test('the links of a robot: its gripper, machine, line, neighbours, parts and orders', () => {
  const names = { r1: 'Cell 1: lathe tending', m1: 'Cell 1: CNC lathe', r2: 'Cell 2: mill tending', c: 'Outfeed conveyor' };
  const L = linksOf({ id: 'r1', names, machines: ['m1', 'c'], line: ['r1', 'r2'], parts: [part('Shaft', 'r1', 'c')], jobs: [{ id: 'j', name: 'Shaft', robot: 'r2' }], hours: [{ summary: { grips: [0.2] } }] });
  assert.equal(L.gripper, 'Gripper with fingers'); assert.deepEqual(L.machines, ['m1']); assert.deepEqual(L.line, ['r1', 'r2']);
  assert.deepEqual(L.next, ['c']); assert.deepEqual(L.parts.map(p => p.name), ['Shaft']); assert.deepEqual(L.orders.map(o => o.id), ['j']);
});

test('the demo shows what waits in three factories and says why not in the welding shop', () => {
  const now = Date.parse('2026-12-23T11:00:00Z') / 1000;
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const data = demoSite({ factory, now }), c = siteSettings(data.settings), by = new Map();
    for (const h of data.hours) by.set(h.robot.serial, [...(by.get(h.robot.serial) || []), h]);
    const stations = [...[...by].map(([id, hs]) => robotSeries(id, id, hs)), ...data.machines.reduce((m, h) => m.set(h.machine.id, [...(m.get(h.machine.id) || []), h]), new Map())].map(x => Array.isArray(x) ? machineSeries(x[0], x[0], x[1]) : x);
    const list = waiting({ parts: demoParts(data), stations, now, cfg: c }), known = list.filter(x => x.pile != null);
    if (factory === 'welding') { assert.equal(known.length, 0); assert.ok(list.every(x => x.why)); }
    else assert.ok(known.length >= 1, `${factory}: ${list.map(x => x.why)}`);
  }
});

test('what needs a person: an hour of work or more waiting, and a route step with no station', () => {
  const items = attention({ waiting: [{ from: 'a', to: 'b', fromName: 'A', toName: 'B', pile: 90, hours: 1.5, sure: 'rough' }, { from: 'b', to: 'c', pile: 2, hours: 0.1 }], parts: [part('p', 'gone')], stations: [{ id: 'a' }] });
  assert.deepEqual(items.map(i => [i.id, i.source, i.sev]), [['flow:wait:a:b', 'flow', 'warn'], ['flow:route:p', 'flow', 'warn']]);
  assert.ok(items.every(i => i.title && i.fact && i.next && i.href.startsWith('#/flow')));
});

import { lineRoute } from './flow.mjs';
import { demoInstructions } from './demo-parts.mjs';

test('with no parts the order in Settings is the route, one for each line', () => {
  assert.deepEqual(lineRoute({ line: ['a', 'b', 'c'], lineOf: { a: 'A', b: 'A', c: 'B' } }).map(p => [p.name, p.route.map(s => s.station)]), [['A', ['a', 'b']]]);
  assert.deepEqual(lineRoute({}), []);
});

test('the demo instructions are valid and point at things the factory has', () => {
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const data = demoSite({ factory, now: Date.parse('2026-12-23T11:00:00Z') / 1000 });
    const ids = new Set([...data.hours.map(h => `station:${h.robot.serial}`), ...data.machines.map(m => `station:${m.machine.id}`), ...demoParts(data).map(p => `part:${p.id}`)]);
    for (const x of demoInstructions(data, 1e9)) { assert.ok(ids.has(x.about), `${factory}: ${x.about}`); assert.deepEqual(checkInstruction(x).errors, []); }
  }
});

import { ownShifts } from './flow.mjs';

test('a robot that does not work an unattended shift is forecast for its own next shift', () => {
  const c = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '16:00' }, { name: 'Night', from: '22:00', to: '06:00' }], unattended: ['Night'] });
  const hours = Array.from({ length: 48 }, (_, k) => mon + k * H).filter(t => new Date(t * 1000).getUTCHours() >= 8 && new Date(t * 1000).getUTCHours() < 16)
    .map(t => ({ periodFrom: new Date(t * 1000).toISOString(), summary: { samples: 1, productiveShare: 0.9, poweredMinutes: 60, cycles: [[t, 1]] } }));
  const own = ownShifts(robotSeries('a', 'A', hours), c), next = shiftNow(mon + 2 * DAY + 23 * H, own);
  assert.deepEqual([next.name, next.running], ['Day', false]);
});

test('what waits is read from the last shift both stations ran, not a night neither worked', () => {
  const c = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '16:00' }, { name: 'Night', from: '22:00', to: '06:00' }] });
  const now = mon + 14 * DAY + 23 * H, a = series(() => 10, mon, now, 'a'), b = series(() => 10, mon, now, 'b');
  const [w] = waiting({ parts: [part('p', 'a', 'b')], stations: [a, b], now, cfg: c });
  assert.equal(w.pile, 0); assert.equal(w.since, mon + 14 * DAY + 8 * H);
});

// The fix round.
const nowAt = mon + 14 * DAY + 12 * H;
const stoppedB = () => series(k => k >= 80 ? 0 : 10, mon, nowAt, 'b');

test('a station that made nothing this shift has work waiting with no hours, and it needs a person', () => {
  const [w] = waiting({ parts: [part('p', 'a', 'b')], stations: [series(() => 10, mon, nowAt, 'a'), stoppedB()], now: nowAt, cfg });
  assert.deepEqual([w.pile, w.hours, w.stalled], [40, null, true], w.why);
  const [item] = attention({ waiting: [w], stations: [] });
  assert.match(item.fact, /About 40 .*by the counts.*made nothing this shift/);
  assert.doesNotMatch(item.fact, /at least|hours of work/i);
});

test('a step repeated on one station does not stop the count', () => {
  assert.deepEqual(linkPairs([part('p', 'a', 'a', 'b', 'b')]).map(x => [x.from, x.to, x.split]), [['a', 'b', null]]);
});

test('a step another station can also do is not counted as one station feeding one other', () => {
  const p = { name: 'p', route: [{ station: 'a' }, { station: 'b', also: ['c'] }] };
  assert.ok(linkPairs([p])[0].split);
});

test('a shift with gaps says how many hours sent no reading, and none at all is no reading, not nothing made', () => {
  const s = series(() => 10, mon, nowAt), span = shiftNow(nowAt, cfg);
  s.hours.delete(mon + 14 * DAY + 9 * H);
  const some = forecast(s, { now: nowAt, span, cfg });
  assert.deepEqual([some.made, some.gaps, some.readings], [30, 1, 3]);
  for (let t = span.from; t < nowAt; t += H) s.hours.delete(t);
  const none = forecast(s, { now: nowAt, span, cfg });
  assert.deepEqual([none.made, none.gaps, none.expected], [null, 4, null]); assert.match(none.why, /No reading/);
  assert.equal(forecast({ id: 'x', hours: new Map() }, { now: nowAt, span, cfg }).made, null);
});

test('waiting says which station sent nothing, and counts the hours neither sent', () => {
  const parts = [part('p', 'a', 'b')], a = series(() => 10, mon, nowAt, 'a'), b = series(() => 10, mon, nowAt, 'b');
  for (const s of [a, b]) s.hours.delete(mon + 14 * DAY + 9 * H);
  assert.equal(waiting({ parts, stations: [a, b], now: nowAt, cfg })[0].gaps, 1);
  for (let t = mon + 14 * DAY + 8 * H; t < nowAt; t += H) b.hours.delete(t);
  const [w] = waiting({ parts, stations: [a, b], now: nowAt, cfg });
  assert.equal(w.pile, null); assert.match(w.why, /No reading from B in this shift/);
});

test('each demo part uses the Stock page\'s item and quantity', () => {
  const want = { shop: [['st-housing', 1], ['st-valve', 1], ['st-bar', 0.04], ['st-flange', 1]], packing: [['st-c1', 1], ['st-c2', 1], ['st-c3', 0.1], ['st-c4', 0.25]],
    welding: [['st-w1', 1], ['st-w2', 1], ['st-tube', 0.08], ['st-plate', 1]] };
  want.mixed = want.shop;
  for (const [factory, list] of Object.entries(want)) assert.deepEqual(demoParts({ factory }).map(p => p.material.map(m => [m.item, m.qty])), list.map(x => [x]), factory);
});

// Fix round 2: a long stop must never drop out.
const wed = mon + 16 * DAY + 12 * H, P = [part('p', 'a', 'b')];
const at = (days, h = 8) => mon + days * DAY + h * H;
const both = (fb, now, id) => [series(() => 10, mon, now, 'a'), (() => { const s = series(() => 10, mon, now, 'b'); for (const [t, h] of s.hours) h.n = fb(t); return s; })()];
const judge = (stations, now = wed, c = cfg) => { const [w] = waiting({ parts: P, stations, now, cfg: c }); return [w, attention({ waiting: [w], stations: [] })]; };

test('a stop of two full days and today is counted from where it began', () => {
  const [w, list] = judge(both(t => t >= at(14) ? 0 : 10, wed));
  assert.deepEqual([w.pile, w.stalled, w.since, w.stopped?.since], [200, true, at(14), at(14)], w.why);
  assert.match(w.stopped.said, /21 Dec.*08:00/);
  assert.match(list[0].fact, /About 200 .*made nothing since .*21 Dec.*already waiting.*counter/);
});

test('a stop of a week is counted from where it began', () => {
  const [w, list] = judge(both(t => t >= at(9) ? 0 : 10, wed));
  assert.deepEqual([w.pile, w.since, w.stopped?.since], [440, at(9), at(9)], w.why);
  assert.equal(list.length, 1);
});

test('round-the-clock shifts: a three day stop is counted', () => {
  const c = siteSettings({ timezone: 'UTC', shifts: ['06:00', '14:00', '22:00'].map((from, k, all) => ({ name: `S${k}`, from, to: all[(k + 1) % 3] })) });
  const now = at(14, 12), line = (f, id) => { const m = new Map(); for (let t = mon; t < now; t += H) m.set(t, { n: f(t), share: 0.9, stops: [] }); return { id, name: id.toUpperCase(), hours: m }; };
  const [w, list] = judge([line(() => 10, 'a'), line(t => t >= at(11, 12) ? 0 : 10, 'b')], now, c);
  assert.deepEqual([w.pile, w.since], [720, at(11, 12)], w.why);
  assert.equal(list.length, 1);
});

test('two stations that do not pass the same parts still say so, and a long stop is still shown', () => {
  const [w, list] = judge(both(t => t >= at(14) ? 0 : 5, wed));
  assert.equal(w.pile, null); assert.match(w.why, /made nothing since .*21 Dec.*can't be told from the counts/);
  assert.match(list[0]?.fact || '', /B has made nothing since .*21 Dec/);
});

test('a stop that leaves too few days to match them says so and still warns', () => {
  for (const from of [at(1), mon]) {
    const [w, list] = judge(both(t => t >= from ? 0 : 10, wed));
    assert.equal(w.pile, null); assert.match(w.why, /made nothing since .*too few/i);
    assert.equal(list.length, 1, w.why);
  }
});

test('a step another station can also do names it sensibly when that is the station before', () => {
  const p = { name: 'p', route: [{ station: 'a' }, { station: 'b', also: ['a'] }] };
  const [w] = waiting({ parts: [p], stations: both(() => 10, wed), now: wed, cfg });
  assert.doesNotMatch(w.why, /A also passes parts to A/); assert.match(w.why, /can also do the step after/);
});

// Fix round 3: a station that has started again, a stray part, and what the stop is said from.
const stations = (fa, fb, end, round = false) => ['a', 'b'].map((id, k) => { const f = k ? fb : fa, m = new Map(); for (let t = mon; t < end; t += H) { const d = new Date(t * 1000), h = d.getUTCHours();
  if (round || d.getUTCDay() % 6 && h >= 8 && h < 16) { const n = f(t); if (n != null) m.set(t, { n, share: 0.9, stops: [] }); } } return { id, name: id.toUpperCase(), hours: m }; });
const rtc = siteSettings({ timezone: 'UTC', shifts: ['06:00', '14:00', '22:00'].map((from, k, all) => ({ name: `S${k}`, from, to: all[(k + 1) % 3] })) });
const ten = () => 10, down = (from, to, other = 10) => t => t >= from && t < to ? 0 : other;

test('after a stop of 1, 2 or 7 days the parts it held up are still waiting once the station runs again', () => {
  for (const [days, back] of [[1, at(15)], [2, at(16)], [7, at(21)]]) for (const later of [2 * H, DAY, 4 * DAY, 9 * DAY]) {
    let now = back + later; if (new Date(now * 1000).getUTCDay() % 6 === 0) now += 2 * DAY;
    const [w, list] = judge(stations(ten, down(at(14), back), now), now);
    const pile = (days === 7 ? 5 : days) * 80;
    assert.deepEqual([w.pile, w.since, w.stalled, w.stopped], [pile, at(14), false, null], `${days} days, ${later / H} h: ${w.why}`);
    assert.match(list[0].fact, new RegExp(`About ${pile} .*since .*21 Dec`));
  }
});

test('round the clock too', () => {
  for (const days of [1, 2, 7]) for (const later of [2 * H, DAY, 5 * DAY]) {
    const back = at(14 + days), now = back + later, [w] = judge(stations(ten, down(at(14), back), now, true), now, rtc);
    assert.deepEqual([w.pile, w.since], [days * 240, at(14)], `${days} days, ${later / H} h: ${w.why}`);
  }
});

test('once the station has made the parts up, the count is from the shift again', () => {
  const now = at(18, 12), [w, list] = judge(stations(ten, t => t >= at(14) && t < at(15) ? 0 : t >= at(15) && t < at(18) ? 14 : 10, now), now);
  assert.deepEqual([w.pile, w.since, list.length], [0, at(18), 0], w.why);
});

test('one test part in a long stop does not hide it', () => {
  for (const [stray, now] of [[at(16, 10), at(18, 12)], [at(18, 9), at(18, 14)]]) {
    const [w, list] = judge(stations(ten, t => t === stray ? 1 : t >= at(14) ? 0 : 10, now), now);
    assert.deepEqual([w.since, w.stopped?.since, w.stalled], [at(14), at(14), true], w.why);
    assert.match(list[0]?.fact || '', /made next to nothing since .*21 Dec/);
  }
});

test('stations that pass different parts are still found out, however often the second stands still', () => {
  const now = at(18, 12), idle = share => t => (t / H % 10) < share ? 0 : 5;
  assert.match(judge(stations(ten, idle(4), now), now)[0].why, /can't be told from the counts/);
  const [w] = judge(stations(ten, t => (t / H % 10) < 8 ? 0 : 10, now), now);
  assert.equal(w.pile, null); assert.match(w.why, /can't be counted yet.*made nothing in \d+ of the \d+ hours/);
});

test('a station that mostly sent nothing is not said to have made nothing', () => {
  const now = at(16, 12), [w, list] = judge(stations(ten, t => t === at(14, 15) ? 0 : t >= at(14, 15) ? null : 10, now), now);
  assert.match(w.stopped.phrase, /sent no reading in most hours since .*21 Dec/);
  assert.equal(list[0].title, 'No reading from B');
  assert.doesNotMatch(`${list[0].fact} ${list[0].title} ${w.why}`, /made (next to )?nothing/);
});

test('with two stopped moves the longest is the one named first', () => {
  const short = { pile: 200, stalled: true, stopped: { since: at(15) } }, longest = { pile: null, stopped: { since: at(9) } };
  assert.equal(headline([{ pile: 900, hours: 90 }, short, longest]), longest);
  assert.equal(headline([{ pile: 90, hours: 1.5 }, { pile: 900, hours: 9 }]).pile, 900);
  assert.equal(headline([{ pile: 1, hours: 0.1 }]), undefined);
});

// Fix round 4: how sure the figure is, scrap, catching up alone, paces that differ, and a stop that drops out.
const sat = t => { const d = new Date(t * 1000), h = d.getUTCHours(); return d.getUTCDay() === 6 && h >= 8 && h < 16; };
const alone = (station, from, to, n) => { for (let t = from; t < to; t += H) if (sat(t)) station.hours.set(t, { n, share: 0.9, stops: [] }); return station; };

test('fairly sure only with every hour counted: hours left out are said, with the reason, and the count is rough', () => {
  const now = at(18, 12), [w, list] = judge(stations(ten, down(at(14), at(16)), now), now);
  assert.deepEqual([w.pile, w.sure], [160, 'rough'], w.why);
  assert.match(w.basis, /agreed within 5% .*Left out of the comparison: 16 hours B stood still/);
  assert.match(list[0].fact, /by a rough count/);
  const idle = judge(stations(ten, t => new Date(t * 1000).getUTCHours() < 12 ? 0 : 10, at(18, 15)), at(18, 15))[0];
  assert.equal(idle.sure, 'rough'); assert.match(idle.basis, /Left out of the comparison: \d+ hours B stood still/);
  const whole = judge(stations(ten, ten, now), now)[0];
  assert.equal(whole.sure, 'fairly'); assert.doesNotMatch(whole.basis, /left out|no reading/i);
});

test('an hour either station sent nothing for makes the count rough, in the 14 days as in the shift', () => {
  const now = at(18, 12), hole = t => t === at(15, 10) ? null : 10;
  const [one] = judge(stations(ten, hole, now), now), [two] = judge(stations(hole, hole, now), now);
  assert.equal(one.sure, 'rough'); assert.match(one.basis, /Left out of the comparison: 1 hour with no reading from B/);
  assert.equal(two.sure, 'rough'); assert.match(two.basis, /Neither sent a reading in 1 planned hour/);
});

test('with more hours left out than kept no count is claimed', () => {
  const now = at(18, 12), [w] = judge(stations(ten, t => t >= at(9) && t < at(17) && new Date(t * 1000).getUTCHours() > 8 ? null : 10, now).map(s => { for (const t of s.hours.keys()) if (t < at(7)) s.hours.delete(t); return s; }), now);
  assert.equal(w.pile, null); assert.match(w.why, /can't be counted yet.*42 hours with no reading from B.*more hours would be left out than kept/);
  // One idle hour, then silence: what the silent hours held can't be known, so the ten parts of that hour aren't the figure.
  const [s] = judge(stations(ten, t => t === at(14, 15) ? 0 : t >= at(14, 15) ? null : 10, at(16, 12)), at(16, 12));
  assert.equal(s.pile, null); assert.match(s.why, /sent no reading in most hours since .*21 Dec/);
});

test('what ordinary scrap could explain raises no alert, and the alert says scrap still shows as waiting', () => {
  let q = 0, acc = 0; const made = new Map();
  for (let t = mon; t < at(26); t += H) { const d = new Date(t * 1000), h = d.getUTCHours(); if (!(d.getUTCDay() % 6 && h >= 8 && h < 16)) continue;
    acc += 0.5; const bad = Math.floor(acc); acc -= bad; q += 10 - bad; const n = t >= at(14) && t < at(14, 12) ? 0 : Math.min(12, q); q -= n; made.set(t, n); }
  for (const day of [18, 22, 25]) {
    const now = at(day, 12), [w, list] = judge(stations(ten, t => made.get(t), now), now);
    assert.ok(w.pile > 10, `${day}: ${w.pile} ${w.why}`); assert.deepEqual([w.scrap, list.length], [true, 0], `${day}: ${w.pile} of ${w.passed}`);
  }
  const now = at(15, 12), [, list] = judge(stations(ten, down(at(14), at(15)), now), now);
  assert.match(list[0].fact, /Scrapped or hand-moved parts still show as waiting/);
  assert.doesNotMatch(list[0].fact, /[Ss]crap.*aren't in it/);
});

test('parts the second station makes while the first is off or silent come off the figure', () => {
  const now = at(21, 12), line = (from, to) => stations(ten, down(at(17), at(18)), now).map(s => s.id === 'b' ? alone(s, from, to, 10) : s);
  const [w, list] = judge(line(at(19), at(20)), now);
  assert.deepEqual([w.pile, w.since, list.length], [0, at(21), 0], w.why);
  const [half] = judge(line(at(19), at(19, 12)), now);
  assert.deepEqual([half.pile, half.since, half.sure], [40, at(17), 'rough'], half.why); assert.match(half.basis, /A sent nothing in 4 hours outside its planned hours/);
  // Silent in its planned hours, while the other goes on.
  const [quiet] = judge(stations(t => t >= at(17) && t < at(18) ? null : 10, down(at(16), at(17)), at(18, 12)), at(18, 12));
  assert.deepEqual([quiet.pile, quiet.since], [0, at(18)], quiet.why);
});

test('a slower second station, or a first one that stopped, is not said to pass other parts', () => {
  const now = at(18, 12), slow = judge(stations(ten, () => 6, now), now), buffer = judge(stations(down(at(9), at(14)), ten, now), now);
  for (const [w, list] of [slow, buffer]) { assert.equal(w.pile, null); assert.doesNotMatch(w.why, /same parts/); assert.match(w.why, /can't be told from the counts/); assert.equal(list.length, 0); }
  assert.match(slow[0].why, /paces differ.*piling up before B/); assert.match(buffer[0].why, /B may be working through parts that were already there/);
  // Only an order of stations, no route anybody entered: there it stays possible.
  const [w] = waiting({ parts: lineRoute({ line: ['a', 'b'] }), stations: stations(ten, () => 6, now), now, cfg });
  assert.match(w.why, /may not pass the same parts/);
});

test('when a stop drops out after 14 days the row says the count starts again', () => {
  const b = down(at(7), at(8)), before = judge(stations(ten, b, at(21, 12)), at(21, 12))[0], after = judge(stations(ten, b, at(22, 12)), at(22, 12))[0];
  assert.deepEqual([before.pile, before.dropped], [80, null], before.why);
  assert.equal(after.pile, 0); assert.match(after.dropped, /stop of Mon,? 14 Dec at 08:00 .*over 14 days.*no longer counted.*starts again from Tue,? 29 Dec at 08:00/);
  const made = judge(stations(ten, t => t >= at(8) && t < at(10) ? 15 : b(t), at(23, 12)), at(23, 12))[0];
  assert.deepEqual([made.pile, made.dropped], [0, null]);
});

test('a test part does not move the start of a stop at a slow station, and no sentence counts 0 of 0 hours', () => {
  for (const rate of [4, 8, 12]) {
    const now = at(18, 12), [w] = judge(stations(() => rate, t => t === at(16, 10) ? 1 : t >= at(14) ? 0 : rate, now), now);
    assert.deepEqual([w.stopped?.since, w.since], [at(14), at(14)], `${rate}: ${w.why}`);
  }
  assert.equal(judge(stations(() => 4, () => 1, at(18, 12)), at(18, 12))[0].stopped, null, 'slow all the time is not a stop');
  const now = at(1, 12), [w] = judge(stations(ten, t => t >= at(0, 13) ? 0 : 5, now), now);
  assert.doesNotMatch(w.why, /\b0 (of|hours)/); assert.match(w.why, /too few/);
});

// Fix round 5: a stop that was made up brings no line, and what the missing hours do to the comparison and to the figure.
// The second station works through what reaches it, at 12 an hour at most, with `scrap` of the first one's parts lost on the way.
const chased = (scrap, off) => { let q = 0, acc = 0; const made = new Map(); for (let t = mon; t < at(35); t += H) { const d = new Date(t * 1000), h = d.getUTCHours(); if (!(d.getUTCDay() % 6 && h >= 8 && h < 16)) continue;
  acc += 10 * scrap; const bad = Math.floor(acc + 1e-9); acc -= bad; q += 10 - bad; const n = off(t) ? 0 : Math.min(12, q); q -= n; made.set(t, n); } return t => made.get(t); };

test('a stop that was made up brings no line when it is 14 days old, scrap or not', () => {
  const half = t => t >= at(7) && t < at(7, 12), later = t => half(t) || (t >= at(16) && t < at(17));
  for (const scrap of [0, 0.02, 0.05]) for (const [off, days] of [[half, [21, 22, 25, 30, 34]], [later, [21, 22, 25, 29]]]) for (const day of days) {
    const now = at(day, 12), [w] = judge(stations(ten, chased(scrap, off), now), now);
    assert.equal(w.dropped, null, `${scrap} day ${day}`);
  }
});

test('the line names the stop that was never made up, not an earlier one that was', () => {
  const off = t => t >= at(1) && t < at(1, 12), f = chased(0.02, off), now = at(23, 12);
  const [w] = judge(stations(ten, t => t >= at(8) && t < at(9) ? 0 : t >= at(9) ? 10 : f(t), now), now);
  assert.match(w.dropped || '', /^The stop of Tue,? 15 Dec at 08:00/);
});

test('hours with no reading are left out of the comparison, and what the next station made in them is said to come off', () => {
  const now = at(18, 12), quiet = (from, to) => t => t >= from && t < to ? null : 10;
  const [w] = judge(stations(quiet(at(17), at(17, 12)), down(at(16), at(17)), now), now);
  assert.equal(w.pile, 40, w.why);
  assert.match(w.basis, /Left out of the comparison: .*4 hours with no reading from A\. What B made in hours with no reading from A is still taken off what waits: 40 parts/);
  const [all] = judge(stations(quiet(at(17), at(18)), down(at(16), at(17)), now), now);
  assert.equal(all.pile, 0); assert.match(all.basis, /still taken off what waits: 80 parts/);
  // Before the count began they took nothing off.
  const [early] = judge(stations(quiet(at(15), at(15, 12)), ten, now), now);
  assert.match(early.basis, /Left out of the comparison: 4 hours with no reading from A/); assert.doesNotMatch(early.basis, /taken off/);
});

test('a planned shift one station never sends a reading in is no reason to say the paces differ', () => {
  const c = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Early', from: '06:00', to: '14:00' }, { name: 'Late', from: '14:00', to: '22:00' }] }), now = at(17, 18);
  const line = (id, f) => { const m = new Map(); for (let t = mon; t < now; t += H) { const h = new Date(t * 1000).getUTCHours(), n = h < 6 || h >= 22 ? null : f(h); if (n != null) m.set(t, { n, share: 0.9, stops: [] }); } return { id, name: id.toUpperCase(), hours: m }; };
  const [w] = judge([line('a', h => h < 14 ? 10 : null), line('b', () => 5)], now, c);
  assert.equal(w.pile, null); assert.match(w.why, /A never sent a reading in the Late shift, so how many wait can't be told from the counts/);
  assert.doesNotMatch(w.why, /paces|piling|already there/);
  // Working both, the slower one is still said to be slower.
  assert.match(judge([line('a', () => 10), line('b', () => 5)], now, c)[0].why, /paces differ/);
});

test('a step keeps its set-up and whether it waits for the whole order, and a wrong set-up is said', () => {
  const part = route => checkPart({ name: 'Bracket', route });
  const r = part([{ station: 'saw', minutes: '1', setup: '30', whole: true }, { station: 'cnc', minutes: '2', setup: '', whole: true }]);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.rec.route, [{ station: 'saw', minutes: 1, note: '', setup: 30 }, { station: 'cnc', minutes: 2, note: '', whole: true }]);
  assert.match(part([{ station: 'saw', minutes: '1', setup: '-5' }]).errors.join(), /set-up is in minutes/);
});
