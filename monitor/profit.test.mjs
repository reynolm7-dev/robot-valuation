import test from 'node:test';
import assert from 'node:assert/strict';
import { siteSettings } from './shifts.mjs';
import { partFor, costOrders, byProduct, byLine, floorPrice, monthBefore, monthSpend, agreementNow, weeklyRun, nextRobot, caseResult, setupSettings, demoCosting, attention, shareParts, monthHours, newMonth, monthRecord, partsLead, planSpan, leftOut } from './profit.mjs';

const H = 3600, DAY = 86400, iso = t => new Date(t * 1000).toISOString();
const T0 = Date.parse('2026-12-07T00:00:00Z') / 1000;   // a Monday
const cfg = siteSettings({ timezone: 'UTC', shifts: [{ name: 'Day', from: '08:00', to: '16:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] }] });
// Hourly summaries: 8 planned hours a day, running half of each.
const hoursOf = (days, share = 0.5, wh = 100) => Array.from({ length: days }, (_, d) => Array.from({ length: 8 }, (_, h) => {
  const a = T0 + d * DAY + (8 + h) * H; return { periodFrom: iso(a), periodTo: iso(a + H), summary: { productiveShare: share, poweredMinutes: 60, energyWh: wh, cycles: [] } }; })).flat();
const robots = [{ serial: 'a', name: 'Cell 1', hours: hoursOf(5), cfg, line: 'Line A' }, { serial: 'b', name: 'Cell 2', hours: hoursOf(5), cfg, line: 'Line A' }];
const job = { id: 'j1', name: 'Pump housings', qty: 100, robot: 'b' };
const order = { job, made: 100, status: 'done', from: T0 + 8 * H, to: T0 + DAY + 12 * H };   // Mon 08:00 to Tue 12:00: 12 planned hours
const rates = { a: { perHour: 3, typical: true }, b: { perHour: 2, typical: false } };
const part = { id: 'p1', name: 'pump housings', price: 5, route: [{ station: 'a', minutes: 1 }, { station: 'b', minutes: 1 }], material: [{ item: 'i1', qty: 2 }] };
const items = [{ id: 'i1', name: 'Blank', cost: 0.5 }];
const months = [{ month: '2026-11', wages: 1000, rent: 200, outside: 50, other: 50, materials: 999, share: 50 }];
const ctx = over => ({ robots, rates, parts: [part], items, moves: [], months, cellHoursAMonth: 100, eurPerPart: null, ...over });

test('a part is matched by its id, or else by name without regard to case', () => {
  assert.equal(partFor({ name: 'x', part: 'p1' }, [part]), part);
  assert.equal(partFor(job, [part]), part);
  assert.equal(partFor({ name: 'Other' }, [part]), null);
});

test('an order costs the hours its cells were on it, its material and its share of the month', () => {
  const [o] = costOrders([order], ctx());
  assert.equal(o.planned, 24);                       // two cells, 12 planned hours each
  assert.equal(o.running, 12);
  const by = Object.fromEntries(o.lines.map(l => [l.key, l]));
  assert.equal(by['robot:a'].eur, 36); assert.equal(by['robot:b'].eur, 24);
  assert.equal(by.material.eur, 100);                // 100 made x 2 x €0.50
  assert.equal(by.factory.eur, 156);                 // 24 cell hours x (€1,300 x 50% / 100 h)
  assert.match(by.factory.working, /November/);      // December's aren't in, so the last month entered is used and named
  assert.equal(o.cost, 316); assert.equal(o.price, 5); assert.equal(o.revenue, 500); assert.equal(o.left, 184);
  assert.equal(o.perPart, 3.16); assert.deepEqual(o.missing, []);
});

test('what is not entered is named as not counted, never taken as nothing', () => {
  const [o] = costOrders([order], ctx({ parts: [{ ...part, material: [], route: [...part.route, { station: 'm-lathe', minutes: 2 }] }], months: [] }));
  assert.equal(o.cost, 60);
  assert.equal(o.missing.length, 3);
  assert.match(o.missing.join('|'), /material/i); assert.match(o.missing.join('|'), /wages/i); assert.match(o.missing.join('|'), /machine/i);
  const [n] = costOrders([order], ctx({ items: [{ id: 'i1', name: 'Blank' }] }));
  assert.match(n.missing.join(), /Blank/);
  assert.ok(!n.lines.some(l => l.key === 'material'));
});

test('profit shows only where there is a price: the part\'s, or else the value of a part in Settings', () => {
  const [o] = costOrders([order], ctx({ parts: [{ ...part, price: null }] }));
  assert.equal(o.revenue, null); assert.equal(o.left, null);
  const [s] = costOrders([order], ctx({ parts: [{ ...part, price: null }], eurPerPart: 4 }));
  assert.equal(s.revenue, 400); assert.equal(s.priceFrom, 'setting');
});

test('an order from a quote has the price on that quote, and no other when it can\'t be seen', () => {
  const quoted = { ...order, job: { ...job, quote: { id: 'q', number: 1, version: 1, each: 99900 } } }, quotes = [{ id: 'q', versions: [{ version: 1, body: { each: 700 } }] }], of = more => costOrders([quoted], ctx({ eurPerPart: 4, ...more }))[0];
  const o = of({ quotes }); assert.deepEqual([o.price, o.priceFrom, o.revenue, o.noPrice], [7, 'quote', 700, null]);
  for (const [more, why] of [[{ quotes: null }, 'unread'], [{}, 'unread'], [{ quotes, seesPrices: false }, 'role']]) {
    const x = of(more); assert.deepEqual([x.price, x.priceFrom, x.revenue, x.left, x.noPrice], [null, null, null, null, why]); assert.ok(x.cost > 0, 'its cost is still known');
    assert.equal(byProduct([x])[0].noPrice, why); assert.deepEqual(attention({ orders: [x], now: 0 }).filter(n => /order:/.test(n.id)), []);
    const said = partsLead(byProduct([x])); assert.match(said, why === 'role' ? /owner or a manager/ : /could not be read/); assert.doesNotMatch(said, /no price|No part has/, 'a price that is not shown is not called none');
  }
  assert.equal(costOrders([order], ctx({ seesPrices: false }))[0].noPrice, null, 'an order with no quote is as ever');
});

test('material recorded as used replaces only what it names, and waste adds to the use', () => {
  const [o] = costOrders([order], ctx({ moves: [{ order: 'j1', item: 'i1', qty: 300, why: 'used' }, { order: 'j1', item: 'i1', qty: 10, why: 'waste' }, { order: 'j1', item: 'i1', qty: 1000, why: 'received' }] }));
  const m = o.lines.find(l => l.key === 'material'); assert.equal(m.eur, 155); assert.match(m.working, /recorded/);
  const big = { ...part, material: [{ item: 'i1', qty: 2 }, { item: 'i2', qty: 1 }] }, two = [{ ...items[0], cost: 5 }, { id: 'i2', name: 'Seal', cost: 1 }];
  const line = moves => costOrders([order], ctx({ parts: [big], items: two, moves })).find(Boolean).lines.find(l => l.key === 'material');
  assert.equal(line([{ order: 'j1', item: 'i1', qty: 3, why: 'waste' }]).eur, 1115);   // 200 x 5 + 100 x 1 of the recipe, and the 3 wasted
  assert.match(line([{ order: 'j1', item: 'i1', qty: 3, why: 'waste' }]).working, /3 recorded as waste/);
  assert.equal(line([{ order: 'j1', item: 'i1', qty: 150, why: 'used' }]).eur, 850);    // the blanks as used, the seals still from the part
});

test('orders that share a cell for an hour share its cost, so no hour is charged twice', () => {
  const two = [order, { ...order, job: { ...job, id: 'j2' } }];
  const out = costOrders(two, ctx({ months: [] }));
  assert.equal(out[0].planned, 12); assert.equal(out[1].planned, 12);
});

test('an order that began before the readings, or has not started, is not costed, and says why', () => {
  const [early] = costOrders([{ ...order, from: T0 - 5 * DAY }], ctx());
  assert.equal(early.cost, null); assert.match(early.why, /before/i); assert.equal(early.left, null);
  const [w] = costOrders([{ ...order, made: 0, status: 'waiting', from: null }], ctx());
  assert.equal(w.cost, null); assert.match(w.why, /not started/i);
});

test('products and lines add up their orders; the floor price is the counted cost a part', () => {
  const out = costOrders([order, { ...order, job: { ...job, id: 'j2' }, from: T0 + 2 * DAY + 8 * H, to: T0 + 3 * DAY + 12 * H }], ctx());
  const [p] = byProduct(out);
  assert.equal(p.name, 'Pump housings'); assert.equal(p.orders, 2); assert.equal(p.made, 200); assert.equal(p.cost, 632); assert.equal(p.revenue, 1000); assert.equal(p.left, 368);
  assert.equal(floorPrice(p), 3.16);
  assert.deepEqual(byLine(out, ['Line A']).map(l => [l.name, l.orders]), [['Line A', 2]]);
});

test('a month of factory costs: what was typed, what the robot cells carry', () => {
  assert.deepEqual(monthSpend(months[0]), { total: 2299, shared: 650, share: 50 });
  assert.equal(monthSpend({ wages: 10, rent: '' }).shared, 10);
  assert.equal(monthBefore(months, '2026-12').month, '2026-11');
  assert.equal(monthBefore(months, '2026-10'), null);
});

test('a loan\'s monthly payment is worked out from the contract; a lease\'s is typed', () => {
  const now = Date.parse('2026-12-10T00:00:00Z') / 1000;
  const l = agreementNow({ kind: 'loan', amount: 12000, ratePct: 0, months: 12, first: '2026-10-01' }, now);
  assert.equal(l.monthly, 1000); assert.equal(l.worked, true); assert.equal(l.paidN, 3); assert.equal(l.paid, 3000); assert.equal(l.left, 9000); assert.equal(l.leftN, 9); assert.equal(l.endsAt, '2027-10-01');
  const r = agreementNow({ kind: 'loan', amount: 10000, ratePct: 6, months: 24, first: '2027-01-05' }, now);
  assert.equal(Math.round(r.monthly), 443); assert.equal(r.paidN, 0); assert.equal(Math.round(r.interest), 637);
  const k = agreementNow({ kind: 'lease', monthly: 500, months: 12, first: '2026-02-15', deposit: 1000, final: 2000 }, now);
  assert.equal(k.worked, false); assert.equal(k.paidN, 10); assert.equal(k.total, 9000); assert.equal(k.paid, 6000); assert.equal(k.left, 3000); assert.equal(k.endsAt, '2027-02-15'); assert.equal(k.daysLeft, 67);
  assert.equal(agreementNow({ kind: 'lease', months: 12 }, now), null);
});

test('the next robot: a low, middle and high case from the hours the present ones ran', () => {
  const weeks = (name, share) => ({ serial: name, name, hours: hoursOf(14, share), cfg });
  const run = weeklyRun([weeks('Cell 1', 0.5), weeks('Cell 2', 0.5), weeks('Cell 3', 0.75)]);
  assert.deepEqual(run.map(x => Math.round(x.hoursWeek)), [29, 29, 43]);   // to the last reading, part way through the fourteenth day
  const n = nextRobot(run, { price: 20000, people: 0.5, rate: 30, runEurPerMonth: 100, eurPerKwh: 0.3 });
  assert.equal(n.mid.hoursWeek, run[1].hoursWeek); assert.equal(n.low.from, 'Cell 1'); assert.equal(n.high.from, 'Cell 3');
  const h = n.high.hoursYear, kwhAnHour = run.reduce((t, x) => t + x.kwh, 0) / run.reduce((t, x) => t + x.runHours, 0);
  assert.ok(Math.abs(n.high.cash - (h * 15 - h * kwhAnHour * 0.3 - 1200)) < 0.01);
  assert.ok(Math.abs(n.high.payback - 20000 / n.high.cash) < 1e-9);
  assert.equal(nextRobot([], { price: 1 }), null);
  assert.equal(nextRobot(run, { price: 20000, people: 0.5, rate: 30, runEurPerMonth: 100000, eurPerKwh: 0.3 }).mid.payback, null);
});

test('plan against result uses the same sum as the Money page', () => {
  const r = caseResult({ low: 100, mid: 200, high: 300 }, { net: 30, perYear: 250, runHours: 20 });
  assert.equal(r.against, 'between the middle and high case');
  assert.equal(caseResult({ low: 100, mid: 200, high: 300 }, { perYear: 50 }).against, 'below the low case');
  assert.equal(caseResult({ low: 100, mid: 200, high: 300 }, { perYear: 400 }).against, 'above the high case');
  assert.equal(caseResult({}, { perYear: null }), null);
});

test('the setup form fills its settings and keeps every one it does not show', () => {
  const raw = { timezone: 'UTC', eurPerPart: 3, hooks: { chat: 'x' }, unattended: ['Night'], shifts: [{ name: 'Day', from: '08:00', to: '16:00' }, { name: 'Night', from: '22:00', to: '06:00' }],
    money: { note: 1, robots: { a: { price: 5, since: '2026-01-01' } } }, costs: { arm: { price: 1 } } };
  const out = setupSettings(raw, { shifts: [{ was: 'Day', name: 'Early', from: '06:00', to: '14:00', days: ['Mon'] }, { was: 'Night', name: 'Night', from: '22:00', to: '06:00', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] }],
    eurPerStoppedHour: 90, labourEurPerHour: 31, people: { a: 1, b: null } }, { robots: { b: { price: 7, people: 0.5 } } });
  assert.deepEqual(out.shifts, [{ name: 'Early', from: '06:00', to: '14:00', days: ['Mon'] }, { name: 'Night', from: '22:00', to: '06:00' }]);
  assert.deepEqual(out.unattended, ['Night']);
  assert.equal(out.eurPerStoppedHour, 90); assert.equal(out.labourEurPerHour, 31);
  assert.deepEqual(out.money.robots, { b: { price: 7 }, a: { people: 1 } });   // figs are what the pages use now; a cleared share goes back to typical
  assert.equal(out.eurPerPart, 3); assert.deepEqual(out.hooks, raw.hooks); assert.deepEqual(out.costs, raw.costs);
  const bare = setupSettings({}, { shifts: [], eurPerStoppedHour: null, people: {} }, { robots: {} });
  assert.deepEqual(bare, {});
  assert.throws(() => setupSettings({}, { shifts: [{ name: 'A', from: '', to: '14:00', days: ['Mon'] }], people: {} }, { robots: {} }), /A starts and ends/);
  assert.throws(() => setupSettings({}, { shifts: [{ name: 'A', from: '06:00', to: '14:00', days: [] }], people: {} }, { robots: {} }), /working day/);
});

test('the demo brings its own costs, agreements and plans, for its own robots', () => {
  const d = demoCosting({ factory: 'shop', end: Date.parse('2026-12-24T12:00:00Z') / 1000, robots: [{ serial: 'a', cycle: 60 }, { serial: 'b', cycle: 30 }] });
  assert.deepEqual(d.cost.map(c => c.month), ['2026-11', '2026-10']);
  assert.equal(d.agreement.length, 2); assert.equal(d.case.length, 2); assert.equal(d.case.filter(c => c.robot === 'b').length, 1);
});

test('what needs a person: an order below cost, an agreement near its end, costs not entered', () => {
  const orders = [{ id: 'j1', name: 'Bearing caps', left: -40, made: 10, status: 'done' }];
  const out = attention({ orders, agreements: [{ id: 'g', name: 'Cell 1 lease', kind: 'lease', monthly: 100, months: 12, first: '2026-02-01' }], months: [{ month: '2026-09', wages: 1 }], now: Date.parse('2026-12-10T00:00:00Z') / 1000 });
  assert.deepEqual(out.map(x => x.id), ['profit:order:j1', 'profit:agreement:g', 'profit:month:2026-11']);
  assert.deepEqual(out.map(x => x.next).slice(0, 2), ['Look at the price.', 'Look at the lease.']);
  assert.ok(out.every(x => x.source === 'profit' && x.sev === 'warn' && x.title && x.fact && x.next && x.href.startsWith('#/profit')));
  assert.deepEqual(attention({ orders: [], agreements: [], months: [{ month: '2026-11' }], now: Date.parse('2026-12-10T00:00:00Z') / 1000 }), []);
});

test('an order older than the readings says so, even where no part of it is left in them', () => {
  const [o] = costOrders([{ ...order, made: 0, from: T0 - 60 * DAY }], ctx());
  assert.equal(o.cost, null); assert.match(o.why, /before Halberd's readings/);
});

test('two orders counted at one robot at the same time never count the same part twice', () => {
  const cycles = hoursOf(2).map((h, k) => ({ ...h, summary: { ...h.summary, cycles: [[Date.parse(h.periodFrom) / 1000 + 60, 30], [Date.parse(h.periodFrom) / 1000 + 120, 30]] } }));   // 2 parts an hour, 32 in all
  const two = [{ job: { id: 'x', name: 'A', qty: 10, robot: 'b' }, made: 10, status: 'done', from: T0, to: T0 + 12 * H }, { job: { id: 'y', name: 'B', qty: 40, robot: 'b' }, made: 32, status: 'ontime', from: T0 + 1, to: T0 + 3 * DAY }];
  const [x, y] = shareParts(two, [{ serial: 'b', name: 'Cell 2', hours: cycles }], 1, T0 + 3 * DAY);
  assert.equal(x.made, 10); assert.equal(y.made, 22);
  assert.deepEqual(x.shared, ['B']); assert.deepEqual(y.shared, ['A']);
  // One that was moved here with 5 made elsewhere keeps those, and takes only what it still needs from this robot.
  const [m, n] = shareParts([{ ...two[0], carried: 5 }, two[1]], [{ serial: 'b', name: 'Cell 2', hours: cycles }], 1, T0 + 3 * DAY);
  assert.deepEqual([m.made, m.status, n.made], [10, 'done', 27]);
  const apart = [two[0], { ...two[1], from: T0 + DAY }];
  assert.deepEqual(shareParts(apart, [{ serial: 'b', hours: cycles }], 1, T0 + 3 * DAY), apart);
});

test('a running order on a robot that has gone silent is costed to its last reading, and says so', () => {
  const [o] = costOrders([{ ...order, status: 'ontime', to: T0 + 20 * DAY }], ctx());
  assert.equal(o.planned, 2 * 5 * 8 - 0);      // to the last reading on Friday 16:00, not to today
  assert.match(o.missing.join(), /No reading from Cell 2 since/);
});

test('the cells\' hours in a month come from their shifts, however few readings there are', () => {
  const days1 = robots.map(r => ({ ...r, hours: hoursOf(1) }));
  assert.equal(Math.round(monthHours(days1, T0 + DAY)), Math.round(2 * 40 * 52 / 12));
});

test('a silent robot\'s week is what it ran while it was sending, not nothing since', () => {
  const [r] = weeklyRun([{ ...robots[0], hours: hoursOf(10) }]);
  assert.ok(r.hoursWeek > 27, String(r.hoursWeek));
});

test('a new month starts at the first one not entered yet', () => {
  const now = Date.parse('2026-12-24T12:00:00Z') / 1000, m = (...l) => l.map(month => ({ month }));
  assert.equal(newMonth([], now), '2026-11');
  assert.equal(newMonth(m('2026-11', '2026-10'), now), '2026-12');
  assert.equal(newMonth(m('2026-09', '2026-11'), now), '2026-10');
  assert.equal(newMonth(m('2026-11', '2026-12'), now), '2027-01');
});

test('saving a month never drops a kept figure the person did not clear', () => {
  const was = { id: 'cost-2026-11', month: '2026-11', wages: 1000, rent: 200, share: 50, rev: 3 };
  // The blank form, saved for a month that exists: only what was typed changes.
  const blank = { wages: '', rent: '', materials: '', outside: '', other: '', share: '100' };
  assert.deepEqual(monthRecord(was, '2026-11', { ...blank, other: '70' }, blank), { ...was, other: 70 });
  // The month's own figures in the form, one cleared and one changed there.
  const shown = { ...blank, wages: '1000', rent: '200', share: '50' };
  assert.deepEqual(monthRecord(was, '2026-11', { ...shown, rent: '', wages: '1100', outside: '0' }, shown), { id: was.id, month: '2026-11', wages: 1100, outside: 0, share: 50, rev: 3 });
  assert.deepEqual(monthRecord(undefined, '2026-12', { ...blank, rent: '10' }, blank), { id: 'cost-2026-12', month: '2026-12', rent: 10 });
});

test('a blank field in an entered month is named as not counted', () => {
  const [o] = costOrders([order], ctx({ months: [{ month: '2026-11', rent: 200 }] }));
  assert.match(o.missing.join('|'), /Wages, outside work and other: not entered for November 2026/);
  const [z] = costOrders([order], ctx({ months: [{ month: '2026-11', wages: 100, rent: 0, outside: 0, other: 0 }] }));
  assert.deepEqual(z.missing, []);
  const [none] = costOrders([order], ctx({ months: [{ month: '2026-11', materials: 50 }] }));
  assert.ok(!none.lines.some(l => l.key === 'factory'));
  assert.match(none.missing.join(), /not entered for November 2026/);
});

test('an order older than the first month entered says which months would count', () => {
  const [o] = costOrders([order], ctx({ months: [{ month: '2027-01', wages: 1 }] }));
  assert.match(o.missing.join(), /no month entered for December 2026 or earlier/);
});

test('a cell on the route that has stopped sending is named', () => {
  const quiet = [{ ...robots[0], hours: hoursOf(1) }, { ...robots[1], hours: hoursOf(20) }];
  const [o] = costOrders([{ ...order, to: T0 + 12 * DAY }], ctx({ robots: quiet }));
  assert.match(o.missing.join(), /No reading from Cell 1 since/);
});

test('a part with no price is never said to be priced at or above its cost', () => {
  const p = (name, left) => ({ name, left });
  assert.match(partsLead([p('A', null)]), /no price to compare/);
  assert.doesNotMatch(partsLead([p('A', null), p('B', 5)]), /Every part|at or above/);
  assert.match(partsLead([p('A', null), p('B', 5)]), /no price to compare/);
  assert.match(partsLead([p('A', -1), p('B', 5)]), /^A is priced below/);
  assert.match(partsLead([p('B', 5)]), /Every part made so far is priced at or above/);
  assert.match(partsLead([]), /Nothing has been made/);
});

test('the next robot waits for a full week of readings, as Financials does', () => {
  // Days with no reading never make up the week, however far off today is (Financials measures to the last reading).
  const round = days => Array.from({ length: days * 24 }, (_, k) => ({ periodFrom: iso(T0 + k * H), summary: { productiveShare: 0.5, poweredMinutes: 60 } }));
  assert.deepEqual(weeklyRun([{ ...robots[0], hours: round(4) }]), []);       // then almost three days silent
  assert.deepEqual(weeklyRun([robots[0]]), []);                               // five weekdays, then almost three silent
  assert.equal(weeklyRun([{ ...robots[0], hours: hoursOf(8) }]).length, 1);
  assert.equal(weeklyRun([{ ...robots[0], hours: round(7) }])[0].days, 7);
  // Among several, the week is measured to the site's last reading; one that fell silent needs a week of its own.
  const long = { ...robots[0], serial: 'l', hours: round(14) };
  assert.deepEqual(weeklyRun([long, { ...robots[1], hours: round(2) }]).map(x => x.serial), ['l']);
});

test('a robot left out of the next robot\'s cases is named, with why', () => {
  const list = [{ ...robots[0], hours: hoursOf(14) }, { serial: 'n', name: 'Cell 9', hours: hoursOf(14).slice(-16) }, { serial: 'z', name: 'Cell 0', hours: [] }];
  assert.deepEqual(leftOut(list), [{ name: 'Cell 9', why: 'less than a full week of readings' }, { name: 'Cell 0', why: 'no reading from it yet' }]);
});

test('one robot under three weeks gives one case, not three of the same', () => {
  const short = nextRobot(weeklyRun([{ ...robots[0], hours: hoursOf(14) }]), { price: 1000, people: 1, rate: 30 });
  assert.equal(short.single, true);
  assert.equal(short.low.hoursWeek, short.high.hoursWeek);
  const long = nextRobot(weeklyRun([{ ...robots[0], hours: hoursOf(22) }]), { price: 1000, people: 1, rate: 30 });
  assert.equal(long.single, false);
  assert.equal(caseResult({ low: 5, mid: 5, high: 5 }, { perYear: 5 }).against, 'at the case');
});

test('plan against result ends where Money ends', () => {
  const late = [{ serial: 'a', hours: hoursOf(5) }, { serial: 'b', hours: hoursOf(14) }];
  const a = planSpan(late, 'a'), b = planSpan(late, 'b');
  assert.equal(a.to, T0 + 13 * DAY + 16 * H); assert.equal(a.to, b.to);
  assert.equal(a.quiet, T0 + 4 * DAY + 16 * H); assert.equal(b.quiet, null);
  assert.equal(a.enough, false); assert.equal(b.enough, true);
  assert.equal(b.whole, true); assert.equal(b.from, T0 + 8 * H);
});

test('setup keeps the older labour rate, and every setting it does not show', () => {
  const raw = { money: { labourEurPerHour: 40, note: 1 }, shifts: [{ name: 'Day', from: '08:00', to: '16:00', crew: 4, days: ['Mon'] }] };
  const same = { was: 'Day', name: 'Day', from: '08:00', to: '16:00', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] };
  const kept = setupSettings(raw, { shifts: [same], people: {} }, { robots: {} });   // the rate's field untouched: not answered
  assert.equal(kept.labourEurPerHour, 40); assert.deepEqual(kept.money, { note: 1 });
  assert.deepEqual(kept.shifts, [{ name: 'Day', from: '08:00', to: '16:00', crew: 4 }]);
  const cleared = setupSettings(raw, { shifts: [same], people: {}, labourEurPerHour: '' }, { robots: {} });
  assert.equal(cleared.labourEurPerHour, undefined); assert.deepEqual(cleared.money, { note: 1 });
});

test('a share saved in a demo leaves the other made-up money figures marked as made up', () => {
  const figs = { robots: { a: { price: 58000, people: 0.5 } } }, ans = { shifts: [], people: { a: 1 }, demo: true };
  const out = setupSettings({}, ans, figs);
  assert.equal(out.money.madeUp, true);
  assert.equal(setupSettings(out, { ...ans, people: { a: 0.75 } }, out.money).money.madeUp, true);
  assert.equal(setupSettings({ money: { robots: {} } }, ans, figs).money.madeUp, undefined);   // their own figures are saved already
  assert.equal(setupSettings({}, { ...ans, demo: false }, figs).money.madeUp, undefined);
});
test('hours by name: only approved ones are costed, what waits is said, and a typed total is not added to them', () => {
  const at = (step, hours) => ({ job: 'j1', step, n: 1, began: 1, hours }), t = (id, step, hours, state = 'approved', instead = null) => ({ id, job: 'j1', step, hours, state, instead, person: 'p' }), labour = { perHour: 20, typical: false };
  const cost = (work, times) => { const [o] = costOrders([order], ctx({ work, times, labour })); return { eur: o.lines.find(l => l.key === 'labour')?.eur ?? null, missing: o.missing.filter(m => m.startsWith('Labour')) }; };
  assert.deepEqual(cost([at(1, 5), at(2, 3)], [t('a', 1, 2), t('b', 1, 1.5, 'sent')]), { eur: 100, missing: ['Labour: 1.5 h wait to be approved and are not counted'] });
  assert.deepEqual(cost([at(1, 5)], [t('a', 1, 2), t('b', 1, 1, 'approved', 'a')]), { eur: 20, missing: [] }, 'a correction takes the place of what it corrects');
  assert.deepEqual(cost([at(1, null)], [t('a', 1, 4, 'sent')]), { eur: null, missing: ['Labour: 4 h wait to be approved and are not counted'] }); assert.deepEqual(cost([at(1, 5)], [t('a', 1, 4, 'back')]), { eur: 100, missing: [] });
});
