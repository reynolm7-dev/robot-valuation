import test from 'node:test';
import assert from 'node:assert/strict';
import { understand, reply, opening, unknown, questionOn, starters, closest, tidy, spell, whichAsset, sayName, stray, QUESTIONS, STARTERS } from './george.mjs';
import { PHRASES } from './george-phrases.mjs';
import { KIND_LABEL, weekWords } from './ask.mjs';
import { anomalies } from './anomaly.mjs';
import { economics, weakest, scenario } from './economics.mjs';
import { costs } from './costs.mjs';
import { whatChanged } from './explain.mjs';
import { ledger } from './ledger.mjs';

const bots = [['20235300101', 'Cell 1: lathe tending', 'arm'], ['20235300102', 'Cell 2: mill tending', 'arm'], ['20225300417', 'Cell 3: deburr and pack', 'arm'], ['H-014', 'H-014', 'humanoid'], ['AMR-008', 'AMR-008', 'amr']];
const rows = [...bots.map(([id, name, kind]) => ({ id, name, kind, href: `#/x/${id}` })),
  ...[['m:lathe', 'Cell 1: CNC lathe'], ['m:mill', 'Cell 2: CNC mill'], ['m:conv', 'Outfeed conveyor'], ['m:pal', 'End-of-line palletiser'], ['m:wrap', 'Line A: stretch wrapper']].map(([id, name]) => ({ id, name, kind: 'machine', href: `#/machine/${id}` }))];
const orders = ['Flange order 2214', 'Pump housing'];
const C1 = '20235300101', C2 = '20235300102', C3 = '20225300417';
const u = (text, o = {}) => understand(text, { rows, orders, ...o });

// What people type, and the question it is. An asset's id after the question; a figure or a time after that.
const CORPUS = `
hi | hello
Good morning George | hello
hey george! | hello
how are you today? | hello
thanks | thanks
Cheers George | thanks
ok thank you | thanks
Who are you? | who
what's your name | who
are you a robot | who
are you chatgpt | who
are you an AI? | who
why are you called George? | who
is there a language model behind this | who
What can you do? | help
what can I ask you | help
help | help
how does this work? | help
Where do your answers come from? | reads
where does this data come from | reads
can I trust these numbers | reads
is this data real | reads
how do you know that? | reads
stop cell 3 | cannot ${C3}
Can you restart the lathe? | cannot m:lathe
please pause all robots | cannot
turn off cell 2 | cannot ${C2}
slow down cell 1 | cannot ${C1}
can you control the robots | cannot
move the arm to home | cannot
What should I do first? | first
what needs my attention | first
whats most urgent | first
anything urgent? | first
what should we fix first | first
where should I start | first
what do I need to do today | first
is there anything I should know | first
what should I look at this morning | first
What have you found? | found
any problems? | found
show me the open findings | found
what issues are there | found
is anything wrong | found
how many findings are open | found
What is wrong with Cell 3? | problem ${C3}
whats up with cell 3 | problem ${C3}
why is cell 2 slow | problem ${C2}
is there a problem with the conveyor? | problem m:conv
what's the matter with H-014 | problem H-014
why is the palletiser red | problem m:pal
Did the last repair work? | repair
did the fix hold | repair
was the repair on cell 1 worth it | repair ${C1}
how much did the last fix save us | repair
what did the new regulator give back | repair
How is Cell 3 doing? | asset ${C3}
cell 3 | asset ${C3}
tell me about amr 8 | asset AMR-008
H14 | asset H-014
how's the lathe | asset m:lathe
is cell 2 ok | asset ${C2}
What stopped this week? | stops
any safety stops? | stops
how many emergency stops did we have | stops
why did cell 3 stop | stops ${C3}
why does the palletiser keep stopping | stops m:pal
is the floor safe | stops
Will the orders go out on time? | orders
are any orders late | orders
when will the pump housing be finished | orders
will flange order 2214 be ready on time | orders
is anything going to be late for a customer | orders
Which spare parts should we order? | spares
do we need any spares | spares
what should I order | spares
does cell 3 need a new joint | spares ${C3}
How many parts did we make today? | made - today
how many parts have we made | made
how many did we make yesterday | made - yesterday
output this week | made - week
are we on track | made - plan
are we hitting target | made
how much did cell 1 make | made ${C1}
Which robots are working? | fleet
is everything running | fleet
which robots are offline | fleet
how many robots do we have | fleet
is anything down | fleet
How much energy do the robots use? | power
electricity use this week | power
how much power does cell 1 use | power ${C1}
How good is our quality? | quality
how much scrap did we have | quality
what's our reject rate | quality
How did the last shift go? | shift
what happened on the night shift | shift
give me the handover | shift
When is the next service? | due
when is cell 1 due a service | due ${C1}
is any robot overdue for service | due
What does OEE mean? | define - oee
what is our OEE | define - oee
what's cell 1's uptime | define ${C1} oee?
how do you work out utilisation | define - utilisation
what is uptime | define - availability
What does "Act now" mean? | define - actnow
what is a protective stop | define - protective
what does verified mean | define - verified
What's happening in the factory today? | today
how are we doing | today
give me a summary | today
how was the week | today
What changed against last week? | changed
what's different from last week | changed
compare this week with last week | changed
Why is output down? | output
why has production dropped | output
why are we behind target | output
why are we making fewer parts | output
What is our cost per unit? | unitcost
how much does each part cost us | unitcost
Which robot costs us the most? | cost
what's the most expensive robot | cost
Which assets are not paying back? | weakest
what is the payback on our robots | weakest
How much output did we lose to downtime? | downtime
how much money are we losing to stops | downtime
how long were the robots waiting | downtime
Which assets have the most faults? | faults
which robot fails the most | faults
Is anything unusual? | unusual
anything strange this week? | unusual
What maintenance comes first? | maintenance
what maintenance is needed | maintenance
What if utilisation went up 10%? | util10
Which line is doing worst? | line
which line is furthest behind | line
Where should we add a robot? | invest
where is the bottleneck | invest
should we buy another robot | invest
What is stopping us from meeting today's production target? | target
why are we going to miss the target | target
Which machines are costing us the most money? | cost
What should we manufacture tomorrow? | tomorrow
what do we run on Monday | tomorrow
what's the plan for tomorrow | tomorrow
how many did we make last Monday | made
Do we have enough materials to fulfil next week's orders? | materials
have we enough steel | materials
Which equipment needs maintenance? | maintenance
Where should we allocate available robots? | allocate
which robots have spare time | allocate
Which production lines are most profitable? | profit
which orders earn the most | profit
What changes would increase factory profitability? | improve
how can we save money | improve
How do I give someone the job? | task
What does that mean? | define
When did it start? | since`.trim().split('\n').map(l => { const [q, want] = l.split(' | '), [id, a, about] = want.split(' '); return { q, id, assetId: a && a !== '-' ? a : null, about }; });

test('what people type finds the question they mean', () => {
  const wrong = CORPUS.filter(c => c.about !== 'oee?').map(c => ({ c, t: u(c.q) })).filter(({ c, t }) => !t || t.id !== c.id || (t.assetId || null) !== c.assetId || (c.about && t.about !== c.about));
  assert.deepEqual(wrong.map(({ c, t }) => `${c.q} → ${t ? `${t.id} ${t.assetId || ''} ${t.about || ''}` : 'nothing'} (wanted ${c.id} ${c.assetId || ''} ${c.about || ''})`), []);
});

test('phrasings written without looking at the patterns get an answer that fits', () => {
  const got = t => t === null ? 'null' : t.go ? 'go' : t.id;
  assert.deepEqual(PHRASES.filter(p => !p.ids.includes(got(u(p.text)))).map(p => `${p.text} → ${got(u(p.text))} (wanted ${p.ids})`), []);
  assert.ok(PHRASES.length > 420);
});

test('follow-ups take their subject from the answer before', () => {
  const last = { id: 'problem', assetId: C3, subject: C3, finding: 'f1' };
  assert.deepEqual(u('why?', { last }), { id: 'problem', assetId: C3, about: 'why' });
  assert.equal(u('what should we do about it?', { last }).id, 'todo');
  assert.equal(u('what should we do about it?', { last }).assetId, C3);
  assert.deepEqual(u('and Cell 2?', { last }), { id: 'problem', assetId: C2 });
  assert.deepEqual(u('and yesterday?', { last: { id: 'made', assetId: null, subject: null } }), { id: 'made', assetId: null, about: 'yesterday' });
  assert.equal(u('open it', { last }).go, '#/finding/f1');
  assert.equal(u('open it', { last: { ...last, finding: null } }).go, `#/x/${C3}`);
  // With nothing before it, "it" is the page's robot; with neither, the question is about the whole floor.
  assert.deepEqual(u('what is wrong with it?', { here: { assetId: C1 } }), { id: 'problem', assetId: C1 });
  assert.equal(u('what is wrong with it?').id, 'found');
  assert.equal(u('why?'), null);
});

test('spelling is forgiven, real words are left alone', () => {
  const names = new Set(['palletiser', 'conveyor']);
  assert.equal(spell('any problms with the paletiser', names), 'any problems with the palletiser');
  assert.equal(spell('what changed', names), 'what changed');
  assert.equal(spell('change the difference', names), 'change the difference');
  assert.equal(u('how is cell 03 doing').assetId, C3);
  assert.equal(u('is the deburring robot ok').assetId, C3);
  assert.equal(whichAsset(tidy('what about cell 9'), rows).row, null);
});

test('George never takes a command to move a machine', () => {
  for (const q of ['stop cell 3', 'can you restart the palletiser?', 'please slow down cell 1', 'turn off the conveyor', 'put cell 2 in manual', 'make the robots go faster']) assert.equal(u(q)?.id, 'cannot', q);
  const a = reply({ id: 'cannot', assetId: C3 }, { rows });
  assert.match(a.blocks[0].text, /can't start, stop or change a machine/); assert.match(a.blocks[0].text, /emergency stop/);
  // Asking why it stopped is a question, not a command.
  assert.equal(u('why did cell 3 stop').id, 'stops');
});

// ---- Answers -------------------------------------------------------------------------------------------------------------------
const NOW = Date.parse('2027-01-20T12:00:00Z') / 1000, HOUR = 3600, DAY = 86400, iso = at => new Date(at * 1000).toISOString();
// Cell 1's own hours: normal, then slow, then repaired and quick again, so its record is a full one.
function hours(serial, plan) {
  let i = 0; const total = plan.reduce((n, [k]) => n + k, 0), t0 = NOW - total * HOUR;
  return plan.flatMap(([n, level, cycle]) => Array.from({ length: n }, () => { const from = t0 + i++ * HOUR, k = Math.floor(3240 / cycle);
    return { periodFrom: iso(from), periodTo: iso(from + HOUR), robot: { serial }, findings: [{ check: 'Grip time', level, detail: level === 'ok' ? 'normal' : 'Grips take 0.31 s (+55%).' }],
      summary: { v: 1, from, to: from + HOUR, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: 0.9, stops: [], programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1, grips: Array(k).fill(0.2), cycles: Array.from({ length: k }, (_, j) => [from + j * cycle, cycle, 1, 5, 3, 1, 0.3, 0.2]) } }; }));
}
const arm = (id, name, plan) => ({ id, name, hours: hours(id, plan), events: [], weekly: [], base: { cycleSeconds: 60 } });
const FIX = { serial: C1, checks: ['Grip time'], l: 'act', what: 'Replaced a part', note: 'New regulator', by: 'Maintenance', at: NOW - 60 * HOUR };
const findings = ledger({ arms: [arm(C1, 'Cell 1: lathe tending', [[72, 'ok', 60], [30, 'act', 66], [60, 'ok', 60]]), arm(C3, 'Cell 3: deburr and pack', [[72, 'ok', 60], [30, 'act', 66]])], fixes: [FIX], now: NOW, eurPerPart: 10 });
const work = (r, k) => ({ ...r, sched: 4800, work: 4000 - k * 300, idle: 800, fault: 60, done: 4000, failed: 0, wh: 40000, home: 'Line', availability: 0.8 - k / 20, oee: 0.7 - k / 20, status: k === 1 ? 'Idle' : 'Working', findings: [], service: { days: 12 + k, hours: 90, overdue: false } });
const robots = rows.filter(r => r.kind !== 'machine').map(work), machines = rows.filter(r => r.kind === 'machine').map((r, k) => ({ ...r, level: k === 3 ? 'act' : 'ok', findings: [] }));
const W = 7 * DAY, econ = economics(robots, { days: 7, lines: [], marginPerPart: 3 });
const changed = whatChanged(robots.map((r, i) => ({ asset: r, hours: [{ t: 10, planned: 60, work: 50, units: 100 }, { t: W + 10, planned: 60, work: 50, units: i === 1 ? 60 : 100 }] })), { from: W, to: 2 * W }, { from: 0, to: W });
const full = { site: { name: 'Demo', demo: true }, tz: 'UTC', now: NOW, rows: robots, machines, lines: [], tasks: { reasons: [], repeated: [] }, period: 'in the last 7 days', cost: costs(robots, { days: 7 }), econ, weak: weakest(econ), changed, util10: scenario(robots, 'util', 10, { days: 7 }), anom: { list: [], learning: [] },
  findings, issues: [{ id: `${C3}:Grip time`, subject: C3, name: 'Cell 3', title: 'Grip time', fact: 'Slow' }], waiting: [{ title: 'x' }],
  made: { today: { parts: 612, last: 590, day: 'Wednesday' }, yesterday: { parts: 1200, last: 1180 }, week: 8100, before: 7900, unit: 'part', eurPerPart: 3.5 },
  orders: { rows: [{ name: 'Pump housing', left: 300, due: NOW + 2 * DAY, end: NOW + 3 * DAY, late: true }, { name: 'Flange order 2214', left: 90, due: NOW + 6 * DAY, end: NOW + 4 * DAY, late: false }], extraHours: 6 },
  spares: [{ id: C2, name: 'Cell 2: mill tending', href: `#/x/${C2}`, joint: 'Shoulder', part: 'Shoulder joint', weeksLeft: 14, leadTimeWeeks: 3, orderInWeeks: 11, urgent: false, priceEur: 2400 }],
  safety: [{ at: NOW - 3 * HOUR, id: C3, name: 'Cell 3', type: 'guard', what: 'Protective stop' }], stopsOf: id => id === C3 ? [{ at: NOW - 3 * HOUR, kind: 'Protective stop', seconds: 90, signs: [{ kind: 'current', joint: 'Elbow', text: 'Elbow current jumped to 4.1 A' }] }] : [],
  power: [{ id: C1, name: 'Cell 1: lathe tending', href: `#/x/${C1}`, kwh: 21, eur: 6, perPartWh: 5.4, basePerPartWh: 5, unit: 'part' }], quality: { good: 980, scrap: 20, days: 5 },
  shift: { name: 'Early', from: NOW - 10 * HOUR, to: NOW - 2 * HOUR, parts: 480, unit: 'part', good: 470, scrap: 10, by: 'Cell lead' }, goalActual: () => 0.71 };
const ONE = ['asset', 'problem', 'todo', 'since', 'sure', 'person', 'worth', 'repair', 'stops', 'made', 'due', 'power', 'spares', 'task', 'define', 'cannot'];
const say = a => a.blocks.map(b => b.text).join(' ');

test('every question has an answer in typed lines, on a full site and on an empty one', () => {
  const kinds = new Set([...Object.keys(KIND_LABEL), 'say']);
  const turns = [...Object.keys(QUESTIONS).map(id => ({ id, assetId: null, ...(id === 'define' && { about: 'oee' }) })), ...ONE.flatMap(id => [C1, C2, C3, 'm:pal'].map(assetId => ({ id, assetId, ...(id === 'define' && { about: 'oee' }) })))];
  for (const [name, ctx] of [['full', full], ['empty', {}], ['rows only', { rows: robots, machines }]]) for (const t of turns) {
    const a = reply(t, ctx), at = `${name}: ${t.id} ${t.assetId || ''}`;
    assert.ok(a.blocks.length, at);
    for (const b of a.blocks) { assert.ok(kinds.has(b.kind), `${at}: kind ${b.kind}`); assert.ok(b.text.trim(), at); assert.doesNotMatch(b.text, /undefined|NaN|null|\[object/, at); assert.doesNotMatch(b.text, /\.\.|\s\.|\s{2}|: \./, at); }
    assert.doesNotMatch(a.q, /undefined|null/, at);
    for (const f of a.follow || []) { assert.ok(f.q && f.id, at); assert.doesNotMatch(f.q, /undefined|null/, at); }
    for (const n of a.next || []) assert.ok(n.text && n.href, at);
  }
});

test('the questions George offers are ones he understands', () => {
  for (const id of Object.keys(QUESTIONS)) { const a = reply({ id, assetId: null, ...(id === 'define' && { about: 'oee' }) }, full);
    for (const f of a.follow || []) { const t = u(f.q, { last: { id, assetId: null, subject: a.subject, finding: a.finding } }); assert.ok(t, `${id} offers "${f.q}"`); } }
});

test('a problem says what was read, since when, what to do and where it stands', () => {
  const a = reply({ id: 'problem', assetId: C3 }, full), text = say(a);
  assert.match(a.blocks[0].text, /The gripper is slow to close/); assert.match(text, /It began on /); assert.match(text, /air pressure/); assert.match(text, /Nobody has confirmed it yet/);
  assert.equal(a.finding, findings.find(f => f.subject === C3).id);
  assert.match(say(reply({ id: 'problem', assetId: C2 }, full)), /Nothing I can see/);
});

test('a repair is reported with what was read after it, never from the approval alone', () => {
  const a = reply({ id: 'repair', assetId: null }, full), text = say(a);
  assert.match(text, /Yes, it held/); assert.match(text, /Maintenance replaced a part on Cell 1/); assert.match(text, /gave back about 240 parts, worth €2,400,/);
  assert.match(say(reply({ id: 'repair', assetId: C3 }, full)), /No repair is recorded on Cell 3/);
});

test('an estimate and a verified figure are never added up', () => {
  const a = reply({ id: 'worth', assetId: C1 }, full);
  const kinds = a.blocks.map(b => b.kind); assert.ok(kinds.includes('calculated') && kinds.includes('estimate'));
  assert.match(say(a), /€2,400/); assert.match(say(a), /€1,470/); assert.doesNotMatch(say(a), /€3,870/);
});

test('orders, today and the last shift read as sentences', () => {
  assert.match(say(reply({ id: 'orders' }, full)), /1 of 2 open orders would finish late at this pace/);
  assert.match(say(reply({ id: 'orders', order: 'Pump housing' }, full)), /No, at this pace it finishes late/);
  assert.match(say(reply({ id: 'made', about: 'today' }, full)), /612 parts so far today, worth €2,142\. That is 4% more than the same time last Wednesday/);
  assert.match(say(reply({ id: 'shift' }, full)), /The early shift made 480 parts\. One safety event happened in it\. Cell lead signed it off/);
});

test('the opening fits the page, and an unknown question is met with the closest ones', () => {
  const o = opening(full); assert.match(o.text, /612 parts so far today/); assert.match(o.text, /One thing on the floor needs someone/); assert.equal(o.ask.length, 3);
  const p = opening(full, { assetId: C3 }); assert.match(p.text, /You're looking at Cell 3\. The gripper is slow to close/); assert.equal(p.ask[0].assetId, C3);
  assert.equal(u('tell me a joke'), null);
  const n = unknown(full, 'tell me a joke'); assert.equal(n.enough, false); assert.match(say(n), /can't answer that from this site's data/); assert.equal(n.follow.length, 3);
  assert.ok(closest('something about spare bearings').includes('spares'));
  assert.deepEqual(closest('tell me a joke'), []); assert.deepEqual(closest('who won the match'), []);
  assert.match(say(unknown(full, 'something about spare bearings')), /Did you mean/);
});

// ---- Names on a floor where they repeat ------------------------------------------------------------------------------------
const named = (kind, list) => list.map(([id, name]) => ({ id, name, kind, href: `#/x/${id}` }));
const packing = [...named('arm', [['P1', 'Line A: case packer'], ['P2', 'Line A: palletiser'], ['P3', 'Line B: case packer']]), ...named('machine', [['m:a', 'Line A: infeed conveyor'], ['m:b', 'Line B: infeed conveyor'], ['m:p', 'Line B: layer palletiser']])];
const shared = [...named('arm', [['M1', 'Machining: lathe tending'], ['M2', 'Machining: mill tending'], ['D1', 'Dispatch: palletiser']]), ...named('machine', [['m:l', 'Machining: CNC lathe'], ['m:m', 'Machining: CNC mill'], ['m:d', 'Dispatch: outfeed conveyor']])];

test('several that share a short name are told apart by the words beside it', () => {
  const of = (list, q) => whichAsset(tidy(q), list).row?.id || null, shop = q => of(rows, q);
  assert.equal(shop('what is wrong with the CNC mill at Cell 2'), 'm:mill'); assert.equal(shop('is the mill at cell 2 ok'), 'm:mill'); assert.equal(shop('is cell 2 ok'), C2);
  assert.equal(of(packing, 'how is the infeed conveyor on line B'), 'm:b'); assert.equal(of(packing, 'line a conveyor'), 'm:a'); assert.equal(of(packing, 'the case packer on Line A'), 'P1'); assert.equal(of(packing, 'line B: layer palletiser'), 'm:p');
  assert.equal(of(packing, 'how is line a doing'), null, 'the line itself is not one robot');
  assert.equal(of(shared, 'the lathe tending robot in Machining'), 'M1'); assert.equal(of(shared, 'the lathe in machining'), 'm:l'); assert.equal(of(shared, 'the palletiser in dispatch'), 'D1');
});

test('every name George says is one George understands', () => {
  const unnamed = [['20225300417', 'UR5e 20225300417'], ['20235300102', 'UR10e 20235300102'], ['20235300901', 'UR20 20235300901'], ['20225300418', 'UR16e 20225300418'], ['20225300419', 'UR16e 20225300419']].map(([id, name]) => ({ id, name, kind: 'arm', href: '#/x' }));
  for (const list of [rows, packing, shared, unnamed, unnamed.slice(0, 1)]) for (const r of list) { const n = sayName(r, list), t = understand(`What is wrong with ${n}?`, { rows: list });
    assert.equal(t?.assetId, r.id, `${n} → ${t?.assetId}`); }
});

// ---- The questions a factory manager asks ----------------------------------------------------------------------------------
const texts = a => a.blocks.map(b => b.text), first = (id, ctx = full, o = {}) => reply({ id, assetId: null, ...o }, ctx);
const NECK = { station: 'Cell 2: mill tending', busyShare: 0.86, next: 'Cell 1: lathe tending', nextBusyShare: 0.7, gain: 0.23, extraPartsPerWeek: 1800, eurPerWeek: 6300 };
const plan = { ...full, neck: NECK, made: { ...full.made, today: { ...full.made.today, lastDay: 1180 } },
  orders: { ...full.orders, rate: 40, need: 52, tight: 'Pump housing', next: { at: NOW + DAY, rows: [{ name: 'Pump housing', parts: 300, due: NOW + 2 * DAY, end: NOW + 3 * DAY, late: true }, { name: 'Flange order 2214', parts: 20, due: NOW + 6 * DAY, end: NOW + 4 * DAY, late: false }] } } };

test('today\'s target: where today will end, what the orders need, what sets the pace and what to look at', () => {
  const a = first('target', plan), t = say(a);
  assert.match(a.blocks[0].text, /612 parts so far today/);
  assert.match(t, /If the rest of the day goes like last Wednesday, today ends at about 1,202 parts\./);   // 612, and the 590 last Wednesday made after this time
  assert.match(t, /The open orders need about 52 parts an hour to go out on time, because of Pump housing\. The line makes about 40, so it is behind\./);
  assert.match(t, /Cell 2 sets the pace: it is busy 86% of its time/); assert.match(t, /Look at Cell 3 first: the gripper is slow to close\./);
  assert.match(t, /No daily target is set here, so I measure against what the open orders need\./);
  const onPace = say(first('target', { ...plan, orders: { ...plan.orders, need: 30 } })); assert.match(onPace, /The line makes about 40, so it is on pace\./);
  // A problem open on the robot that sets the pace is said with it, unless it is the one to look at first anyway.
  const neckBad = say(first('target', { ...plan, neck: { ...NECK, station: rows.find(r => r.id === C3).name }, issues: [{ id: 'm:pal:Alarms', subject: 'm:pal', name: 'End-of-line palletiser', sev: 'crit', title: 'Alarms', fact: '6 alarms a day.' }, ...full.issues] }));
  assert.match(neckBad, /Cell 3 sets the pace: it is busy 86% of its time, more than any other robot, and the gripper is slow to close\./); assert.doesNotMatch(say(first('target', { ...plan, neck: { ...NECK, station: rows.find(r => r.id === C3).name } })), /other robot, and/);
  // A line target of its own comes first, and then nothing says there is no target.
  const L = say(first('target', { ...plan, lines: [{ id: 'Assembly 2', done: 800, target: 1000, share: 0.8 }] }));
  assert.match(L, /Assembly 2 made 800 of 1,000 units in the last 7 days, 80% of its target\./); assert.doesNotMatch(L, /No daily target/);
  assert.equal(first('target', {}).enough, false);
});

test('tomorrow: what to make in which order, why, and what George can\'t know', () => {
  const t = say(first('tomorrow', plan));
  assert.match(t, /^On Thursday 21 January: 300 Pump housing, then 20 Flange order 2214\./);
  assert.match(t, /Pump housing: due Fri 22 Jan, finishes Sat 23 Jan, which is late at this pace\./); assert.match(t, /earliest due date/); assert.match(t, /don't know your material or your changeover times/);
  assert.match(say(first('tomorrow', { ...full, orders: { rows: [] } })), /No orders are entered/);
  assert.match(say(first('tomorrow', { ...full, orders: { rows: [], uncounted: 3 } })), /No robot is counting parts yet/);
});

test('materials: George says it can\'t tell, what is still to make and what it would need', () => {
  const a = first('materials', plan), t = say(a);
  assert.equal(a.enough, false); assert.match(t, /^I can't tell: no material or stock is recorded in Halberd\./); assert.match(t, /Still to make: 300 Pump housing and 90 Flange order 2214\./); assert.match(t, /what each part is made from/);
});

test('robots with spare time: never the one that sets the pace, never one that needs a look', () => {
  const t = say(first('allocate', plan));
  assert.match(t, /Cell 2: it sets the pace, busy 86% of its time/); assert.match(t, /No healthy robot has much spare time/);
  const crit = say(first('allocate', { ...plan, rows: robots.map(r => ({ ...r, idle: 2000 })), issues: [{ id: `${C3}:Grip time`, subject: C3, name: 'Cell 3', sev: 'crit', title: 'Grip time', fact: 'Slow' }] }));
  assert.match(crit, /Spare time: Cell 1 33 hours \(42% of its plan\)/); assert.doesNotMatch(/Spare time: ([^.]*)\./.exec(crit)[1], /Cell 3|Cell 2/);
  assert.match(crit, /Try moving some work from Cell 2 to Cell 1\./); assert.match(crit, /check the reach, the gripper and the guarding/);
  // Work moves between robots of one kind only: a mobile robot can't take a robot arm's cycle.
  const only = say(first('allocate', { ...plan, rows: robots.map(r => ({ ...r, idle: r.kind === 'amr' ? 2000 : 100 })) }));
  assert.match(only, /Spare time: AMR-008 33 hours/); assert.doesNotMatch(only, /Try moving/); assert.match(only, /None of those does the same kind of work as Cell 2/);
});

test('profit by line: George says why it can\'t rank them, then gives the closest it has', () => {
  const a = first('profit', plan), t = say(a);
  assert.equal(a.enough, false); assert.match(t, /^I can't rank lines by profit: no selling price, material cost or labour is recorded/);
  assert.match(t, /the site made 8,100 parts worth about €28,350, at €3\.50 each/); assert.match(t, /returns the most/); assert.doesNotMatch(t, /is most profitable/);
});

test('what would earn more: priced changes, largest first, never added up', () => {
  const a = first('improve', plan), t = say(a), sums = a.blocks.filter(b => b.kind === 'estimate').map(b => +/about €([\d,]+) a week/.exec(b.text)[1].replace(/,/g, ''));
  assert.ok(sums.length >= 2 && sums.length <= 3); assert.deepEqual(sums, [...sums].sort((x, y) => y - x));
  assert.match(t, /Speed up Cell 2, which sets the pace: about €6,300 a week\./); assert.match(t, /They overlap, so don't add them up/); assert.match(t, /none counts the cost of making the change/);
  assert.match(say(first('improve', { rows: robots, issues: full.issues })), /I can't price a change yet/);
});

test('the costliest robot comes with the time it lost, and says no machine has a cost', () => {
  const t = say(first('cost')); assert.match(t, /lost the most time to faults and waiting: [\d.]+ hours/); assert.match(t, /Those are the robots\. No costs are recorded for the machines beside them\./);
});

// ---- Answers that agree with each other --------------------------------------------------------------------------------------
const ISS = [{ id: `${C3}:Grip time`, subject: C3, name: 'Cell 3', sev: 'crit', title: 'Grip time', fact: 'Slow' }, { id: 'm:pal:Alarms', subject: 'm:pal', name: 'End-of-line palletiser', sev: 'warn', title: 'Alarms', fact: '6 alarms a day, 3 more than normal.' }, { id: 'AMR-008:service', subject: 'AMR-008', name: 'AMR-008', sev: 'attn', title: 'Service due', fact: 'Service due in 40 running hours' }];

test('what to do first and what maintenance comes first name the same job', () => {
  const ctx = { ...full, issues: ISS }, one = first('first', ctx), two = first('maintenance', ctx);
  assert.match(one.blocks[0].text, /^Start with Cell 3: the gripper is slow to close\.$/); assert.equal(two.blocks[0].text, one.blocks[0].text); assert.equal(two.subject, one.subject);
  assert.match(say(one), /Then the end-of-line palletiser: alarms\./); assert.match(say(two), /Next services: /);
  assert.equal((say(two).match(/AMR-008/g) || []).length, 1, 'a service is said once');
});

test('what waits for the machine beside it needs no maintenance, and is said apart from what does', () => {
  const wait = { id: 'm:mill:Blocked by the next machine', subject: 'm:mill', name: 'Cell 2: CNC mill', sev: 'crit', title: 'Blocked by the next machine', fact: 'Blocked' }, ctx = { ...full, issues: [wait, ...ISS] };
  const lines = first('maintenance', ctx).blocks.map(b => b.text); assert.match(lines[0], /^Start with Cell 3: the gripper is slow to close\.$/);
  assert.ok(lines.includes('Not a repair: the CNC mill at Cell 2 waits for the next machine.'), lines.join(' / ')); assert.match(first('first', ctx).blocks[0].text, /^Start with the CNC mill at Cell 2/);
  assert.match(say(first('maintenance', { ...full, issues: [wait] })), /^Nothing needs repair now/);
});

test('a note that bears on the answer comes after it, not before', () => {
  const note = { id: 'n1', at: NOW - 3 * DAY, by: 'Cell lead', kind: 'problem', status: 'open', subject: `robot:${C3}`, text: 'The gripper closes slowly when the pads are cold' }, a = first('maintenance', { ...full, issues: ISS, facts: [note] });
  const lines = a.blocks.map(b => b.text), k = a.blocks.findIndex(b => b.kind === 'note');
  assert.match(lines[0], /^Start with Cell 3/); assert.ok(k > 0, `the note is line ${k}`); assert.ok(k < lines.findIndex(x => /^Then /.test(x)), 'and before the next job');
});

test('today is a short briefing: parts, robots, what needs someone, orders and a repair that held', () => {
  const a = first('today', { ...full, issues: ISS }); assert.ok(a.blocks.length <= 6, `${a.blocks.length} lines`);
  const t = say(a); assert.match(t, /612 parts so far today/); assert.match(t, /4 of 5 robots are working/); assert.match(t, /Three things need someone\. Start with Cell 3: the gripper is slow to close\./);
  assert.match(t, /1 of 2 open orders would finish late/); assert.match(t, /The repair on Cell 1 has held, and gave back about 240 parts \(€2,400\) so far\./);
});

test('one bad day for the whole floor is told once, and a drop is not told again as fewer parts', () => {
  const D = Date.parse('2027-01-17T00:00:00Z') / 1000, A = robots.slice(0, 3), an = (r, metric, observed, expected, o = {}) => ({ asset: { id: r.id, name: r.name, href: r.href, kind: r.kind }, metric, label: metric, day: D, from: D, until: D + DAY, days: 1, observed, expected, level: 'act', means: 'Asset: look at waiting, faults and charging that day.', text: '', ...o });
  const list = [...A.map(r => an(r, 'util', 0.4, 0.8)), ...A.map(r => an(r, 'output', 40, 80)), an(robots[0], 'cycle', 66, 60, { days: 3, from: D - 2 * DAY })];
  const t = texts(first('unusual', { ...full, rows: A, anom: { list, learning: [] } }));
  assert.match(t[0], /^On Sunday 17 January all 3 robots worked less of their planned time than usual: Cell 1 40% against 80%, Cell 2 40% against 80% and Cell 3 40% against 80%\.$/); assert.match(t[1], /look outside them/);
  assert.match(t[2], /^Cell 1 took 66\.0 s for each cycle, against 60\.0 s usually, 3 days in a row from Friday 15 January\.$/); assert.equal(t.filter(x => /planned hour/.test(x)).length, 0);
  assert.equal(first('unusual').blocks.length, 1, 'nothing unusual is one line');
});

test('this week against last week starts from finished parts, and says what a unit is', () => {
  const a = first('changed'), t = texts(a); assert.match(t[0], /^8,100 parts in the last 7 days, 3% more than the 7 days before \(7,900\)\.$/); assert.match(t[1], /a unit is one cycle or task, so a part that passes through two robots counts twice/);
  const down = texts(first('output', { ...full, made: { ...full.made, week: 7000, before: 7900 } })); assert.match(down[0], /^Output is down 11%: 7,000 parts in the last 7 days, 900 fewer than the 7 days before\.$/); assert.match(down[1], /^Cell 2 fell the most: 40 fewer cycles than the week before\.$/);
  assert.match(texts(first('output'))[0], /^Output isn't down: 8,100 parts in the last 7 days, 200 more than the 7 days before\.$/);
});

test('robots level with each other have no worst one', () => {
  const near = { ...full, rows: robots.map((r, i) => ({ ...r, oee: 0.7 + i * 0.004 })) };
  assert.match(say(first('compare', near)), /They are level: every robot is within 2 points, from 70% to 72%/); assert.doesNotMatch(say(first('compare', near)), /worst/);
  assert.match(say(first('compare')), /did worst/);
});

test('who is on it, spares, stops, quality and orders say each thing once, in plain words', () => {
  const many = Array.from({ length: 6 }, (_, i) => ({ ...findings.find(f => f.subject === C3), id: `x${i}` }));
  assert.doesNotMatch(say(first('found', { ...full, findings: many }, { about: 'person' })), /And \d+ more/); assert.match(say(first('found', { ...full, findings: many })), /And 2 more\./);
  assert.equal(texts(first('spares'))[0], 'Cell 2: its shoulder joint is on course to reach its limit in about 14 weeks.'); assert.match(texts(first('spares'))[1], /^Order the spare in about 11 weeks: Shoulder joint\. It takes 3 weeks to arrive and costs about €2,400\.$/);
  const noSigns = { ...full, stopsOf: () => [{ at: NOW - HOUR, kind: 'Protective stop', seconds: 9, signs: [] }], findings: [] }; assert.doesNotMatch(say(reply({ id: 'stops', assetId: C3 }, noSigns)), /No one sign/);
  assert.doesNotMatch(say(first('quality')), /mobile robots/); assert.match(say(first('orders', { ...full, orders: { rows: [], uncounted: 2 } })), /No robot is counting parts yet, so I can't say when an order will finish\./);
});

test('answers read as sentences on a floor where names repeat', () => {
  const pr = packing.map((r, i) => r.kind === 'machine' ? { ...r, level: i === 3 ? 'act' : 'ok', findings: [] } : { ...work(r, i), oee: 0.7 - i / 20 }), arms = pr.filter(r => r.kind !== 'machine');
  const list = ledger({ arms: [arm('P1', 'Line A: case packer', [[72, 'ok', 60], [30, 'act', 66]]), arm('P3', 'Line B: case packer', [[72, 'ok', 60], [30, 'act', 66]])], fixes: [], now: NOW, eurPerPart: 10 }), e = economics(arms, { days: 7, lines: [], marginPerPart: 3 });
  const moved = whatChanged(arms.map((r, i) => ({ asset: r, hours: [{ t: 10, planned: 60, work: 50, units: 100 }, { t: W + 10, planned: 60, work: 50, units: i === 0 ? 60 : 100 }] })), { from: W, to: 2 * W }, { from: 0, to: W });
  const pack = { ...plan, rows: arms, changed: moved, machines: pr.filter(r => r.kind === 'machine'), findings: list, econ: e, weak: weakest(e), util10: scenario(arms, 'util', 10, { days: 7 }), neck: { ...NECK, station: 'Line A: palletiser' },
    issues: [{ id: 'P1:Grip time', subject: 'P1', name: 'Line A: case packer', sev: 'crit', title: 'Grip time', fact: 'Slow' }, { id: 'm:a:Alarms', subject: 'm:a', name: 'Line A: infeed conveyor', sev: 'warn', title: 'Alarms', fact: '6 alarms a day.' }],
    safety: [{ at: NOW - 3 * HOUR, id: 'P2', name: 'Line A: palletiser', type: 'guard', what: 'Protective stop' }], spares: [{ ...full.spares[0], id: 'P2', name: 'Line A: palletiser' }], power: [{ ...full.power[0], id: 'P1', name: 'Line A: case packer' }] };
  const ask1 = id => ({ id, assetId: null, ...(id === 'define' && { about: 'oee' }) });
  for (const [where, ctx, some] of [['shop', plan, [C1, C2, C3, 'm:pal', 'm:mill']], ['packing', pack, ['P1', 'P2', 'P3', 'm:a']]])
    for (const t of [...Object.keys(QUESTIONS).map(ask1), ...ONE.flatMap(id => some.map(assetId => ({ ...ask1(id), assetId })))]) {
      const a = reply(t, ctx), at = `${where}: ${t.id} ${t.assetId || ''}`, lines = texts(a);
      assert.equal(new Set(lines).size, lines.length, `${at} says a line twice: ${lines.join(' / ')}`);
      for (const x of [...lines, a.q, ...(a.follow || []).map(f => f.q), ...(a.next || []).map(n => n.text)]) {
        assert.doesNotMatch(x, /(?:^|[.!?] )[a-z]/, `${at}: "${x}"`); assert.doesNotMatch(x, /: (?:lathe|mill|deburr|case|palletiser|infeed|layer|CNC)/, `${at}: "${x}"`);
        assert.doesNotMatch(x, /(?:Line [AB]|Cell \d|Machining|Dispatch|palletiser|conveyor)'s/, `${at}: "${x}"`); assert.doesNotMatch(x, /€-|[^\w]-\d/, `${at}: "${x}"`);
      }
    }
});

test('a question with nothing to be about offers what George can say', () => {
  const which = first('since'); assert.equal(which.enough, false); assert.ok(which.follow.some(f => /Cell 3/.test(f.q)), 'the open findings by name');
  assert.match(say(first('define')), /Which word or figure do you mean\?/); assert.match(say(reply({ id: 'define', assetId: null, about: 'nothing' }, full)), /Which word or figure do you mean\?/);
  assert.deepEqual(u('What does that mean?', { last: { id: 'problem', assetId: C3, subject: C3, finding: 'f1' } }), { id: 'problem', assetId: C3, about: 'why' });
  // "This week" is a time, not this robot.
  assert.equal(u('What stopped this week?', { last: { id: 'problem', assetId: C1, subject: C1, finding: 'f1' } }).assetId, null);
  assert.ok(!unknown(full, 'What should I do first').follow.some(f => /^What should I do first/.test(f.q)), 'not the question that was just asked');
});

// Wordings kept out of george-phrases.mjs on purpose, so this says how the suggestions do on words they haven't seen.
test('a wording George doesn\'t know is offered the question it meant, more often than not', () => {
  const UNSEEN = [['will the bar last until Friday', 'materials'], ['who can take the extra work', 'allocate'], ['which robot has the most free time', 'allocate'], ['is any robot standing around', 'fleet,allocate'], ["what's the best investment", 'invest,improve'],
    ['which machines need looking after', 'maintenance,first'], ['are we short on the day', 'target,made'], ['how much did we earn this week', 'profit,made']];
  const fits = UNSEEN.filter(([q, want]) => { const t = u(q), ids = t ? [t.id] : closest(q); return ids.some(id => want.split(',').includes(id)); });
  assert.ok(fits.length >= 6, `${fits.length} of ${UNSEEN.length}: ${UNSEEN.filter(x => !fits.includes(x)).map(([q]) => `${q} → ${u(q)?.id || closest(q)}`).join('; ')}`);
  for (const [q] of UNSEEN) for (const k of closest(q)) assert.ok(QUESTIONS[k], k);
});

test('spare time on a robot that needs a look is said, but no work is offered to it', () => {
  const lazy = robots.map(r => r.id === C3 ? { ...r, idle: r.sched * 0.4, level: 'act' } : { ...r, idle: r.sched * 0.05 }), t = say(first('allocate', { ...plan, rows: lazy, issues: ISS }));
  assert.match(t, /Cell 3 has spare time, but look at it first: the gripper is slow to close\./); assert.doesNotMatch(t, /Try moving some work from Cell 2 to Cell 3/);
});

test('a change worth almost nothing beside the best one is left out', () => {
  const tiny = findings.map(f => f.open && f.value.estimated ? { ...f, value: { ...f.value, estimated: { ...f.value.estimated, eur: 3 / 7 * Math.max(1, (f.last - f.from) / DAY) } } } : f), t = say(first('improve', { ...plan, findings: tiny }));
  assert.match(t, /about €[\d,]+ a week/); assert.doesNotMatch(t, /about €\d a week/);
});

test('where to add a robot uses the same busy figure as the rest, and names the line when it means one line', () => {
  const top = [...econ.per].filter(x => x.util != null).sort((a, b) => b.util - a.util)[0].row, line = ctx => texts(first('invest', ctx))[0];
  assert.match(line({ ...plan, neck: { ...NECK, station: top.name } }), / has the least spare time: it is busy 86% of its time, more than any other robot\.$/);
  assert.match(line({ ...plan, neck: null }), / has the least spare time: used \d+% of planned time, more than any other robot\.$/);
  const lines = [{ id: 'Assembly 2', done: 91, target: 100, share: 0.91 }], e = economics(robots.map(r => r.id === 'H-014' ? { ...r, home: 'Assembly 2' } : r), { days: 7, lines, marginPerPart: 3 });
  assert.match(line({ ...plan, lines, econ: e }), /^H-014 sets the pace of Assembly 2, which is short of its target\. It is used \d+% of planned time, the most of any robot there\.$/);
});

test('a spare with no delivery time says what to find out, and a person in the safety field is said as one', () => {
  const none = texts(first('spares', { ...full, spares: [{ ...full.spares[0], leadTimeWeeks: null, orderInWeeks: null }] }));
  assert.equal(none[1], 'No delivery time is recorded for that spare. Ask the supplier, then add it under Spare parts in Settings, and I can say when to order.');
  const zone = say(reply({ id: 'stops' }, { ...full, safety: [{ at: NOW - 3 * HOUR, id: 'AMR-008', name: 'AMR-008', type: 'zone', what: 'Zone entry: a person inside the safety field' }] }));
  assert.match(zone, /^One safety event on AMR-008\. It was a person inside the safety field of AMR-008, /); assert.doesNotMatch(zone, /zone entry/i);
});

test('the questions offered on its page are ones it answers, once each', () => {
  const ids = STARTERS.flatMap(g => g.ids);
  assert.equal(new Set(ids).size, ids.length); assert.ok(STARTERS.every(g => g.title && g.ids.length === 3));
  for (const id of ids) { const a = reply({ id }, full); assert.ok(QUESTIONS[id], id); assert.ok(a.blocks[0]?.text, id); assert.doesNotMatch(a.blocks[0].text, /can't tell|don't know|not sure/i, id); }
});

test('on a robot\'s own page "it" is that robot, in questions that would otherwise mean the whole site', () => {
  const here = { assetId: C2 };
  for (const t of ['how is it doing?', "how's it getting on", 'how is it running today?', 'how is it going?']) assert.deepEqual(u(t, { here }), { id: 'asset', assetId: C2 }, t);
  assert.deepEqual(u('any problems with it?', { here }), { id: 'problem', assetId: C2 });
  assert.deepEqual(u('does it need any maintenance?', { here }), { id: 'problem', assetId: C2 });
  assert.deepEqual(u('what does it cost us?', { here }), { id: 'asset', assetId: C2, about: 'cost' });
  // Without a robot to be "it", and where the words name the site, the question is about the site.
  assert.equal(u('how is it going?').id, 'today'); assert.equal(u('how is it going in the factory?', { here }).id, 'today'); assert.equal(u('what does it cost to run the whole floor?', { here }).assetId, null);
  assert.equal(u('how are we doing this week?', { here }).assetId, null); assert.equal(u('what should I do first?', { here }).id, 'first');
});

test('with the line stopped, orders say so instead of quoting a pace', () => {
  const due = NOW + 2 * DAY, rows = [{ name: 'Pump housing', left: 300, due, end: null, late: true }, { name: 'Flange order 2214', left: 90, due, end: null, late: true }];
  const a = say(reply({ id: 'orders' }, { ...full, orders: { rows, rate: 0, extraHours: null } }));
  assert.match(a, /^No: nothing is being made, so no open order has a finish date\./); assert.doesNotMatch(a, /three weeks|at this pace/); assert.match(a, /Pump housing: due/); assert.match(a, /300 still to make/);
  assert.match(say(reply({ id: 'orders', order: 'Pump housing' }, { ...full, orders: { rows, rate: 0, extraHours: null } })), /^Nothing is being made, so it has no finish date\. Pump housing: due/);
  assert.match(say(reply({ id: 'orders' }, { ...full, orders: { rows: [{ ...rows[0] }], rate: 40, extraHours: null } })), /Pump housing: no finish date at this pace, due/);
});

test('"what stopped this week" counts the machines\' alarms beside the robots\' safety stops', () => {
  const machinesA = full.machines.map((m, i) => i === 3 ? { ...m, alarms: { n: 6, top: 'Layer misaligned', topN: 6 } } : i === 0 ? { ...m, alarms: { n: 2, top: 'Door open', topN: 2 } } : m), who = full.machines[3].name.toLowerCase();
  const none = say(reply({ id: 'stops' }, { ...full, safety: [], machines: machinesA }));
  assert.match(none, /^No safety stops/); assert.match(none.toLowerCase(), new RegExp(`${who} raised six alarms, all "layer misaligned"\\. two more came from another machine\\.`));
  const both = say(reply({ id: 'stops' }, { ...full, machines: machinesA })); assert.match(both, /^One safety event/); assert.match(both, /raised six alarms/);
  const one = alarms => say(reply({ id: 'stops' }, { ...full, safety: [], machines: full.machines.map((m, i) => i === 3 ? { ...m, alarms } : m) }));
  assert.match(one({ n: 1, top: 'Door open', topN: 1 }), /raised one alarm: "Door open"\.$/); assert.match(one({ n: 5, top: 'Door open', topN: 3 }), /raised five alarms, most often "Door open"\.$/);
  assert.doesNotMatch(say(reply({ id: 'stops' }, full)), /alarm/);
});

// ---- A customer's first weeks: no robot yet, the first day, one robot and nothing set ------------------------------------------
const T0 = Date.parse('2026-12-21T13:00:00Z') / 1000;   // a Monday
const bot = (days, o = {}) => ({ id: 'R1', name: 'Cell 3: deburr and pack', kind: 'arm', href: '#/x/R1', status: 'Working', sched: 4300, work: 3900, idle: 440, fault: 0, done: 6200, failed: 0, estop: 4, wh: 13000, home: 'Line', availability: 0.9, oee: days < 3 ? null : 0.81,
  since: T0, level: days < 3 ? 'learning' : 'ok', learnUntil: T0 + 3 * DAY, findings: [], ...o });
// A trial site `days` after its first robot was connected. Every hour is planned, and each week makes a little more than the last.
function trial(days, list = [bot(days)], o = {}) {
  const now = T0 + days * DAY, opts = { days: 7, now }, econ = economics(list, opts), since = list.length ? Math.min(...list.map(r => r.since)) : null;
  const feed = list.map(r => ({ asset: r, hours: Array.from({ length: Math.round((now - r.since) / HOUR) }, (_, k) => ({ t: r.since + k * HOUR, planned: 60, work: 50, wait: 10, units: 80 + 4 * Math.floor(k / 168) })) }));
  return { site: { name: 'Trial site', demo: false }, tz: 'UTC', now, since, noShifts: true, period: weekWords(since, now, 'UTC'), rows: list, machines: [], lines: [], tasks: null, findings: [], issues: [], waiting: [], orders: { rows: [], uncounted: !list.length, done: 0, extraHours: 0 },
    made: list.length ? { today: { parts: 500, last: null, lastDay: null, day: 'Tuesday' }, yesterday: { parts: 900, last: null }, week: 1400, before: days >= 14 ? 1300 : null, unit: 'part', eurPerPart: null, id: 'R1' } : null,
    econ, weak: weakest(econ), changed: whatChanged(feed, { from: now - 7 * DAY, to: now }, { from: now - 14 * DAY, to: now - 7 * DAY }), anom: anomalies(feed, t => Math.floor(t / DAY) * DAY), util10: scenario(list, 'util', 10, opts), neck: null, goalActual: g => list.length && g.metric !== 'quality' ? 0.9 : null,
    spares: [], wear: list.map(r => ({ id: r.id, name: r.name, ready: days >= 28, steady: true })), safety: list.length ? [{ at: now - HOUR, id: 'R1', name: list[0].name, what: 'protective stop' }] : [], power: list.map(r => ({ id: r.id, name: r.name, href: r.href, kwh: 13, eur: null })), quality: { good: 0, scrap: 0, days: 7 },
    shift: list.length ? { name: null, from: now - 2 * DAY + 11 * HOUR, to: now - DAY + 11 * HOUR, parts: 1254, unit: 'part', good: null, scrap: null } : null, stopsOf: () => [], ...o };
}
const TALKS = ['hello', 'thanks', 'who', 'help', 'reads', 'cannot', 'task', 'send', 'define', 'materials'], ASKS = Object.keys(QUESTIONS).filter(id => !TALKS.includes(id));
const at = (id, ctx, o = {}) => reply({ id, assetId: null, ...o }, ctx);

test('with no robot connected George says so, and how long after connecting one it could answer', () => {
  const none = trial(0, []);
  for (const id of ASKS) {
    const a = at(id, none);
    assert.equal(a.enough, false, id);
    assert.match(say(a), /^No robot is connected yet, so I have nothing to read\. Connect one and I can answer this (?:from its first hour|after its first (?:3 days|full week|two full weeks|4 weeks))\.$/, id);
    assert.deepEqual(a.next, [{ text: 'Connect a robot', href: '#/connect' }], id);
    assert.ok(a.follow.length && a.follow.every(f => TALKS.includes(f.id)), id);
  }
  const say1 = id => say(at(id, none));
  assert.match(say1('made'), /from its first hour/); assert.match(say1('found'), /after its first 3 days/); assert.match(say1('cost'), /after its first full week/); assert.match(say1('changed'), /two full weeks/); assert.match(say1('spares'), /4 weeks/);
  const o = opening(none, null);
  assert.match(o.text, /^No robot is connected yet\./);
  assert.ok(o.ask.every(q => TALKS.includes(q.id)));
});

test('while a robot\'s normal is being learned George says so and when findings start, never that all is well', () => {
  const ctx = trial(1.25), well = /at its normal|at their normal|[Nn]othing (?:needs|on the floor|I can see|is open|has started)|no check is flagged|nobody needs/, learning = /still learning what normal looks like for Cell 3.*Thursday 24 December/;
  for (const id of ['first', 'found', 'maintenance', 'today', 'hello']) { const t = say(at(id, ctx)); assert.doesNotMatch(t, well, id); assert.match(t, learning, id); }
  for (const id of ['asset', 'problem', 'todo', 'since', 'person', 'worth']) { const t = say(at(id, ctx, { assetId: 'R1' })); assert.doesNotMatch(t, well, id); assert.match(t, learning, id); }
  assert.match(say(at('found', ctx, { about: 'person' })), learning);
  assert.match(opening(ctx, null).text, learning); assert.match(opening(ctx, { assetId: 'R1' }).text, learning);
  // Beside robots that are known, only the new one is said to be learned.
  const two = trial(21, [bot(21), bot(1, { id: 'R2', name: 'Cell 4: packing', since: T0 + 20 * DAY, learnUntil: T0 + 23 * DAY })]);
  assert.equal(say(at('first', two)), 'Nothing needs anyone: every check on Cell 3 is at its normal. I\'m still learning what normal looks like for Cell 4. Findings on it start on Wednesday 13 January.');
});

test('a question that needs more history than there is says why, and when to ask again', () => {
  const early = (id, days) => { const a = at(id, trial(days)); return a.enough ? '' : say(a); };
  for (const id of ['cost', 'unitcost', 'util10', 'improve', 'invest', 'allocate', 'unusual']) { assert.match(early(id, 1.25), /^It is too early to say\. .*Ask me again from Monday 28 December\.$/, id); assert.doesNotMatch(early(id, 8), /too early/, id); }
  for (const id of ['changed', 'output']) { for (const d of [1.25, 8]) assert.match(early(id, d), /^It is too early to say\. I compare one full week with the week before it\..*Ask me again from Monday 4 January\.$/, `${id} ${d}`); assert.equal(early(id, 15), '', id); }
  assert.match(early('spares', 21), /^It is too early to say\. .*4 weeks.*Ask me again from Monday 18 January\.$/);
  for (const id of ['made', 'fleet', 'power', 'downtime', 'stops', 'shift']) assert.equal(early(id, 1.25), '', id);
  assert.match(say(at('downtime', trial(1.25))), /since Monday 21 December/);
  assert.doesNotMatch(ASKS.map(id => say(at(id, trial(1.25)))).join(' '), /in the last 7 days|a year/);
});

test('with one robot nothing is ranked, shared out or added up', () => {
  const odd = /\b1 robots\b|\ball 1\b|of 1 robot|1 robot and machine|every (?:asset|robot)|across (?:the site|every)|the most\b|the least\b|highest|any other robot|than the week before\. .*accounts for|accounts for|the others|passes through two|robot by robot|the robots with|robots and machines|: \d+ on Cell/i;
  for (const days of [1.25, 21]) { const ctx = trial(days); for (const id of Object.keys(QUESTIONS)) for (const assetId of [null, 'R1']) { const a = reply({ id, assetId }, ctx); assert.doesNotMatch(say(a), odd, `${id} ${assetId} ${days}`); assert.doesNotMatch(a.follow.map(f => f.q).join(' '), /undefined|which (?:robot|line)/i, id); } }
  const ctx = trial(21);
  assert.equal(say(at('fleet', ctx)), 'Cell 3 is working.');
  assert.match(say(at('first', ctx)), /^Nothing needs anyone: every check on Cell 3 is at its normal\./);
  assert.match(say(at('compare', ctx)), /^There is only one robot here, so there is nothing to compare it with\./);
  assert.match(say(at('weakest', ctx)), /^There is only one robot here, so there is none to rank it against\./);
  assert.match(say(at('stops', ctx)), /^One safety event on Cell 3\./);
});

test('questions are worded for the site: with one robot they name it', () => {
  const one = [bot(21)], ctx = trial(21);
  assert.equal(questionOn('fleet', one), 'Is Cell 3 working?'); assert.equal(questionOn('weakest', one), 'Is Cell 3 paying back?'); assert.equal(questionOn('made', one), QUESTIONS.made);
  assert.equal(questionOn('fleet', [bot(21), bot(21, { id: 'R2', name: 'Cell 4: packing' })]), QUESTIONS.fleet);
  assert.equal(at('fleet', ctx).q, 'Is Cell 3 working?');
  assert.ok(at('first', ctx).follow.every(f => f.q)); assert.ok(at('cannot', ctx).follow.some(f => f.q === 'Is Cell 3 working?'));
  // What George offers there, George understands there.
  for (const id of ['fleet', 'cost', 'weakest', 'faults', 'allocate', 'invest', 'power']) { const t = understand(questionOn(id, one), { rows: one }); assert.ok(t?.id, id); }
});

test('with one robot "it" is that robot before anything has been asked, and the site\'s questions stay the site\'s', () => {
  const one = [{ id: 'R1', name: 'Cell 3: deburr and pack', kind: 'arm', href: '#/x/R1' }], v = t => understand(t, { rows: one });
  for (const [t, id] of [['What is wrong with it?', 'problem'], ['When did it start?', 'since'], ['Who is on it?', 'person'], ['What is it costing us?', 'worth'], ['What should we do about it?', 'todo'], ['How long will it last?', 'spares']]) assert.deepEqual([v(t)?.id, v(t)?.assetId], [id, 'R1'], t);
  for (const t of ['How many parts did we make?', 'What have you found?', 'What should I do first?', 'Will the orders go out on time?']) assert.equal(v(t).assetId, null, t);
});

test('with nothing open, each question about it gets its own plain answer', () => {
  const ctx = trial(21), about = id => say(at(id, ctx, { assetId: 'R1' }));
  assert.match(about('problem'), /^Nothing I can see: every check is at its normal\./);
  assert.match(about('todo'), /^Nothing needs doing on Cell 3: every check is at its normal\./);
  assert.match(about('since'), /^Nothing is open on Cell 3: every check is at its normal\./);
  assert.match(about('person'), /^Nothing is open on Cell 3, so there is no job for anyone\./);
  assert.match(about('worth'), /^Nothing is open on Cell 3, so there is no problem to price\. It lost 7\.3 h to faults and waiting in the last 7 days\./);
  assert.equal(at('sure', ctx, { assetId: 'R1' }).id, 'reads');
  assert.equal(say(at('found', ctx, { about: 'person' })), 'Nothing is open: every check is at its normal. So there is no job for anyone.');
});

test('with no shifts set the last shift is told as a day, and planned time says what it means', () => {
  const ctx = trial(21), s = at('shift', ctx);
  assert.match(say(s), /^No shifts are set, so I can only tell you about the day\. Cell 3 made 1,254 parts\./);
  assert.doesNotMatch(say(s), /shift made|sign/i);
  assert.ok(s.next.some(n => n.href === '#/settings'));
  const NOTE = /No shifts are set, so its planned time is the hours it usually runs\./;
  for (const [id, o] of [['asset', { assetId: 'R1' }], ['downtime', {}], ['invest', {}], ['allocate', {}], ['define', { about: 'oee' }], ['define', { about: 'availability' }]]) {
    const a = at(id, ctx, o); assert.match(say(a), NOTE, id); assert.equal(say(a).match(/No shifts are set/g).length, 1, id); assert.ok(a.next.some(n => n.text === 'Set your shifts' && n.href === '#/settings'), id);
    assert.doesNotMatch(say(at(id, { ...ctx, noShifts: false }, o)), /No shifts/, id);
  }
  for (const id of ['made', 'fleet', 'who', 'power', 'found']) assert.doesNotMatch(say(at(id, ctx)), /No shifts/, id);
});

test('on a bigger site a robot in its first week is left out of the yearly figures, and that is said', () => {
  const ctx = trial(21, [bot(21), bot(21, { id: 'R2', name: 'Cell 4: packing', work: 3000, idle: 1300 }), bot(1, { id: 'R3', name: 'Cell 5: sorting', since: T0 + 20 * DAY, learnUntil: T0 + 23 * DAY })]);
  for (const id of ['cost', 'unitcost', 'weakest', 'util10', 'improve', 'invest', 'allocate', 'compare']) { const t = say(at(id, ctx)); assert.match(t, /Cell 5 isn't in this yet: it was connected on Sunday 10 January, and I need a full week\./, id); assert.doesNotMatch(t.replace(/Cell 5 isn't in this yet.*$/, ''), /Cell 5/, id); }
  assert.match(say(at('changed', ctx)), /Cell 5 was connected during these two weeks, so it is left out\./);
});

test('spare parts: a job that keeps changing hides wear, and George says so', () => {
  const ctx = trial(40, [bot(40)], { wear: [{ id: 'R1', name: 'Cell 3: deburr and pack', ready: false, steady: false }] });
  assert.match(say(at('spares', ctx)), /^I can't tell: a joint's wear only shows while the job stays the same, and Cell 3's cycle time has moved by more than 10%\./);
  assert.match(say(at('spares', trial(40))), /^Nothing to order/);
});

test('energy is told from the first hour, before a robot\'s normal is known', () => {
  const day1 = at('power', trial(1.25, [bot(1.25, { wh: 2600 })], { power: [] }));
  assert.match(say(day1), /^Cell 3 used 3 kWh\. That is the robot only\./); assert.equal(day1.enough, true); assert.equal(day1.period, 'since Monday 21 December');
  assert.match(say(at('power', trial(1.25, [bot(1.25, { wh: 0 })], { power: [] }))), /^No robot here reports its energy\./);
});

test('what is unusual on one robot is told in plain words, and a day once', () => {
  const d = T0 - 13 * HOUR + 15 * DAY, odd = (metric, observed, expected, day = d) => ({ asset: { id: 'R1', name: 'Cell 3: deburr and pack', kind: 'arm' }, metric, label: metric, day, from: day, until: day, days: 1, observed, expected, z: 9.2, level: 'watch', means: 'Fewer minutes worked: look at waiting and stops that day.', text: 'Utilisation of planned time was 63% against an expected 90% (−28 pts), 9.2 times its usual spread' });
  const a = at('problem', trial(21, undefined, { anom: { list: [odd('util', 0.63, 0.9), odd('output', 53.8, 77.8), odd('energy', 2.5, 2.1), odd('energy', 2.6, 2.1, d + 2 * DAY)], learning: [], checked: 1 } }), { assetId: 'R1' }), t = texts(a);
  assert.ok(t.includes('On Tuesday 5 January it worked 63% of its planned time, against 90% usually.'), t.join(' | '));
  // With less work the same idle power is shared by fewer units, so that day's energy a unit says nothing new. Another day's does.
  assert.ok(t.includes('On Thursday 7 January it used 2.6 Wh for each unit, against 2.1 Wh usually.'), t.join(' | ')); assert.doesNotMatch(say(a), /2\.5 Wh/);
  assert.doesNotMatch(say(a), /spread|pts|expected|planned hour/);
});

test('one open finding on one robot is not counted twice', () => {
  const f = { ...full.findings.find(x => x.open), subject: 'R1' };
  assert.match(say(at('found', trial(21, undefined, { findings: [f] }))), /^One finding is open\. Cell 3: /);
});

test('the first questions offered are ones the site can answer now, in words that fit it', () => {
  const ids = c => starters(c).flatMap(g => g.asks.map(a => a.id)), qs = c => starters(c).flatMap(g => g.asks.map(a => a.q));
  // A site with orders, a target and several robots gets its three groups of three.
  assert.deepEqual(starters(plan).map(g => [g.title, g.asks.map(a => a.id)]), STARTERS.map(g => [g.title, g.ids.slice(0, 3)]));
  // Nothing connected: what George is, what it reads and what it can do, and nothing it would have to refuse.
  const none = { ...full, rows: [], machines: [], orders: null, findings: [], issues: [], made: null, econ: null };
  assert.deepEqual(ids(none), ['help', 'reads', 'who']);
  // The first day and three weeks in, with one robot and no orders: every question offered gets an answer.
  for (const [days, about] of [[1.2, 'the first day'], [21, 'three weeks in']]) {
    const c = trial(days), all = ids(c);
    assert.ok(all.length >= 5, `${about}: ${all}`); assert.equal(new Set(all).size, all.length);
    for (const g of starters(c)) { assert.ok(g.asks.length, g.title); for (const a of g.asks) assert.equal(reply({ id: a.id, assetId: a.assetId || null }, c).enough, true, `${about}: ${a.q}`); }
    assert.ok(!qs(c).some(q => /which robot|which lines/i.test(q)), `one robot: ${qs(c).join(' ')}`);
  }
});

test('what the robots save is the figure Financials shows, with what an hour counts as', () => {
  const cost = full.cost, a = reply({ id: 'saved', assetId: null }, full), text = say(a), net = Math.round(cost.labourEur) - Math.round(cost.cost), eu = v => `€${Math.round(v).toLocaleString('en-IE')}`;
  assert.equal(a.q, 'What do the robots save us?'); assert.equal(a.enough, true);
  assert.ok(text.includes(`about ${eu(net)}: ${eu(cost.labourEur)} of labour, less ${eu(cost.cost)} to own and run them.`), text);
  assert.match(text, /An hour a robot runs counts as half an hour of a person's work, until you enter your own figure on Money\./);
  assert.match(text, /\. [CHA][\w -]+ saved the most, about €[\d,]+, and \S+ the least, about −?€[\d,]+\./);
  assert.ok(a.next.some(n => n.href === '#/financials'));
  // One robot, and a robot that costs more than it saves.
  const one = costs(robots.slice(0, 1), { days: 7 }), o = reply({ id: 'saved', assetId: null }, { ...full, rows: robots.slice(0, 1), machines: [], cost: one });
  assert.equal(o.q, 'What does Cell 1 save us?'); assert.match(say(o), /^Cell 1 saved about €[\d,]+: €[\d,]+ of labour, less €[\d,]+ to own and run it\./); assert.doesNotMatch(say(o), /the most|the least/);
  const idle = costs([{ ...robots[0], work: 60 }], { days: 7 }), z = say(reply({ id: 'saved', assetId: null }, { ...full, rows: robots.slice(0, 1), machines: [], cost: idle }));
  assert.match(z, /^Cell 1 cost about €[\d,]+ more than it saved: €[\d,]+ to own and run it, against €[\d,]+ of labour\./);
  assert.equal(reply({ id: 'saved', assetId: null }, { ...full, cost: null }).enough, false);
});

test('a robot\'s money answer says what its hours count as, and never that a person would do every one of them', () => {
  for (const t of [{ id: 'asset', assetId: C1 }, { id: 'asset', assetId: C1, about: 'cost' }, { id: 'weakest', assetId: null }]) assert.doesNotMatch(say(reply(t, full)), /every running hour/);
  assert.match(say(reply({ id: 'asset', assetId: C1, about: 'cost' }, full)), /About €[\d,]+ a year to own and run\. It saves about €[\d,]+ a year in labour, counting each hour it runs as half an hour of a person's work, so its annual return is €[\d,]+ and it pays back in about [\d.]+ (?:months|years)\./);
});

test('prices are called typical only where they are', () => {
  const at = figs => { const e = economics(robots, { days: 7, figs }); return { ...full, econ: e, weak: weakest(e) }; }, every = Object.fromEntries(robots.map(r => [r.id, { price: 58000, people: 0.5 }]));
  assert.match(say(reply({ id: 'cost', assetId: null }, at({}))), /Prices are typical for each kind of robot until you enter your own on Money\./);
  assert.match(say(reply({ id: 'cost', assetId: null }, at({ [C1]: { price: 58000 } }))), /Some prices are typical for the kind of robot, until you enter your own on Money\./);
  for (const id of ['cost', 'weakest']) assert.doesNotMatch(say(reply({ id, assetId: null }, at(every))), /typical/, id);
});

test('a cell, line or robot this site doesn\'t have is said to be missing, not answered about something else', () => {
  assert.equal(stray('What does Cell 9 cost us?', full), 'Cell 9'); assert.equal(stray('how is h-099 doing', full), 'H-099'); assert.equal(stray('Is line 4 on target?', full), 'Line 4');
  for (const t of ['What does Cell 3 cost us?', 'Is H-014 working?', 'Which robot costs us the most?', 'What if we ran the robots 10% more?', 'Is Flange order 2214 late?', 'Can one robot 8 hours a day do it?', 'What stopped this week?']) assert.equal(stray(t, full), null, t);
  assert.equal(stray('Is line 4 on target?', { ...full, lines: [{ id: 'Line 4', target: 10, done: 9 }] }), null);
  const at = (text, c = full) => { const t = u(text); return say(t ? reply({ ...t, text }, c) : unknown(c, text)); };
  assert.match(at('What does Cell 9 cost us?'), /^There is no Cell 9 on this site, so this is about all of its robots\. \S/);
  assert.match(at('Is Cell 9 alright?'), /^There is no Cell 9 on this site(?:, so this is about all of its robots)?\. /);
  const lone = { ...full, rows: robots.slice(0, 1).map(r => ({ ...r, name: 'UR5e 20225300417', model: 'UR5e' })), machines: [], findings: [], issues: [] };
  assert.match(at('What does Cell 9 cost us?', lone), /^There is no Cell 9 on this site, so this is about the UR5e\. /);
  const n = unknown(full, 'cell 9 flange thing'); assert.match(say(n), /^There is no Cell 9 on this site\. Its robots are Cell 1, Cell 2, Cell 3, H-014 and AMR-008\.$/); assert.equal(n.follow.length, 3); assert.ok(n.follow.every(f => f.id === 'asset' && f.assetId));
  assert.match(say(unknown(lone, 'cell 9 flange thing')), /^There is no Cell 9 on this site\. Its one robot is the UR5e\. Give it the name you use in Settings and I will know it by that\.$/);
  assert.match(say(unknown({ ...lone, rows: robots.slice(0, 1) }, 'cell 9 flange thing')), /^There is no Cell 9 on this site\. Its one robot is Cell 1\.$/);
  assert.doesNotMatch(at('Who are you, robot 9?'), /There is no/);
});

test('a question about what one robot saves is its money answer', () => {
  assert.deepEqual(u('What does Cell 2 save us?'), { id: 'asset', assetId: C2, about: 'cost' });
  assert.deepEqual(u('how much did cell 2 save this week'), { id: 'asset', assetId: C2, about: 'cost' });
});
