import test from 'node:test';
import assert from 'node:assert/strict';
import { understand, reply, opening, unknown, questionOn, starters, closest, tidy, spell, whichAsset, sayName, stray, QUESTIONS, STARTERS } from './george.mjs';
import { PHRASES } from './george-phrases.mjs';
import { KIND_LABEL, weekWords } from './ask.mjs';
import { anomalies } from './anomaly.mjs';
import { economics, weakest, scenario } from './economics.mjs';
import { costs } from './costs.mjs';
import { whatChanged } from './explain.mjs';
import { bottleneck, tryChange } from './line.mjs';
import { ledger, keptOpen } from './ledger.mjs';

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
Which production process has the best automation ROI? | weakest - best
which robot has the best return | weakest - best
which one pays back fastest | weakest - best
what's our highest ROI | weakest - best
where does automation pay off the most | weakest - best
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
how many did we make last Monday | made - monday
Do we have enough materials to fulfil next week's orders? | materials
have we enough steel | materials
Which equipment needs maintenance? | maintenance
Where should we allocate available robots? | allocate
which robots have spare time | allocate
Which machines are underutilised? | underused
are any robots under-used | underused
which machine is used the least | underused
which robots are not being used enough | underused
what is sitting idle | underused
which cells are least busy | underused
is cell 2 underused | underused ${C2}
what caused the increase in downtime? | downtime - rise
why has downtime gone up | downtime - rise
is downtime going up | downtime - rise
why is there more downtime this week | downtime - rise
what is causing our downtime | downtime - cause
main causes of downtime | downtime - cause
why so much downtime | downtime - cause
why are we losing so much time | downtime - cause
what caused the downtime at cell 2 | downtime 20235300102 cause
why is cell 2 losing so much time | downtime 20235300102 cause
why did production fall yesterday? | output - yesterday
why did we make fewer parts yesterday | output - yesterday
what happened yesterday | output - yesterday
what went wrong yesterday | output - yesterday
why was yesterday so bad | output - yesterday
why is output down today | output - today
why was production down on tuesday | output - tuesday
why was output lower on Monday | output - monday
why did output drop on 15 December | output - 15-dec
why did production fall on tuesday december 15th | output - 15-dec
why did cell 2 make less yesterday | output 20235300102 yesterday
why is output down this week | output
why did cell 3 stop yesterday | stops 20225300417
how many did we make on Tuesday | made - tuesday
Which production lines are most profitable? | profit
which orders earn the most | profit
What changes would increase factory profitability? | improve
how can we save money | improve
How do I give someone the job? | task
What does that mean? | define
When did it start? | since
What would happen if we added another robot to this production line? | invest - effect
what if we add another robot | invest - effect
what if we had one more robot | invest - effect
what happens when we put in a second arm | invest - effect
how much more would we make with another robot | invest - effect
how many extra parts would a second robot give us | invest - effect
if we bought another arm would we make more parts | invest - effect
would a second robot help | invest - effect
would another robot pay for itself | invest - effect
is another robot worth it | invest - effect
what would another robot cost | invest - effect
what difference would an extra cobot make | invest - effect
simulate adding a robot | invest - effect
what happens if we add a robot at cell 2 | invest ${C2} effect
what if cell 2 had two robots | invest ${C2} effect
what would a second robot at cell 3 add | invest ${C3} effect
what if we add a robot at the lathe | invest m:lathe effect
do we need another robot | invest
should we buy another robot | invest
where would a second robot help most | invest
What's our target today? | target
what is the target | target
whats todays target | target
what is our production target today? | target
how far off target are we | target
what is our target this week | target
are we behind target | target`.trim().split('\n').map(l => { const [q, want] = l.split(' | '), [id, a, about] = want.split(' '); return { q, id, assetId: a && a !== '-' ? a : null, about }; });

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

test('the questions George offers are ones it understands', () => {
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
  assert.match(neckBad, /Cell 3 sets the pace: it is busy 86% of its time, more than any other robot arm, and the gripper is slow to close\./); assert.doesNotMatch(say(first('target', { ...plan, neck: { ...NECK, station: rows.find(r => r.id === C3).name } })), /other robot arm, and/);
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

test('extra hours are not offered for an order that cannot start before its date', () => {
  const o = (name, noHours) => ({ name, left: 300, due: NOW + DAY, end: NOW + 3 * DAY, late: true, noHours }), ask = rows => say(reply({ id: 'orders' }, { ...full, orders: { rows, extraHours: rows.every(r => r.noHours) ? 0 : 6 } }));
  assert.doesNotMatch(ask([o('A', true)]), /extra hour/);
  assert.match(ask([o('A', true), o('B', false)]), /6 extra hours of running would bring one of them in on time/);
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
const TALKS = ['hello', 'thanks', 'who', 'help', 'reads', 'cannot', 'task', 'send', 'define', 'materials', 'records'], ASKS = Object.keys(QUESTIONS).filter(id => !TALKS.includes(id));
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

test('what the inbox holds beside the robots\' problems is said, so nothing is never claimed over a list that has something', () => {
  const ctx = trial(21), one = { ...ctx, others: [{ title: 'Readings missing', name: 'Cell 9' }] }, two = { ...ctx, others: [...one.others, { title: 'Spring lids is costing more than its price', name: '' }] };
  assert.equal(say(at('first', one)), 'Every check on Cell 3 is at its normal. One other thing needs someone: Readings missing, Cell 9.');
  assert.match(say(at('first', two)), /Two other things need someone\. The first is: Readings missing, Cell 9\./);
  const [bad] = [{ ...ctx, issues: [{ id: 'R1:Safety stops', subject: 'R1', name: 'Cell 3', sev: 'crit', title: 'Safety stops', says: 'It keeps stopping', fact: '4 stops' }], others: two.others }];
  assert.match(say(at('first', bad)), /^Start with .*Two other things need someone/); assert.doesNotMatch(say(at('first', two)), /Nothing needs/);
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

test('the best return is ranked by what each robot gives back for what it cost, with the job it does', () => {
  const rank = [...econ.per].sort((a, b) => b.roi - a.roi), a = first('weakest', full, { about: 'best' }), t = say(a);
  assert.equal(a.q, 'Which robot has the best return?');
  assert.match(a.blocks[0].text, new RegExp(`^Cell 1 \\(lathe tending\\) has the best return: about €[\\d,]+ a year on the €43,700 it cost to buy and install, or ${Math.round(rank[0].roi * 100)}%\\. It pays for itself in about \\d+ months\\.$`));
  assert.match(t, /It leads because it ran more: 66\.7 hours in the last 7 days, against 61\.7 for Cell 2\./);
  assert.match(t, /typical/); assert.match(t, /I rank the robots by the job each does\. I can't rank your products/);
  assert.deepEqual(a.chart.rows.map(r => r.label), rank.map(x => x.row.name)); assert.equal(a.chart.unit, '% a year'); assert.equal(a.chart.rows[0].value, Math.round(rank[0].roi * 100));
  // Where the leader ran no longer than the next, what it cost to put in is the reason.
  const dear = economics(robots.map(r => ({ ...r, work: 4000 })), { days: 7, figs: { [C2]: { price: 60000 }, [C3]: { price: 60000 } } });
  assert.match(say(first('weakest', { ...full, econ: dear, weak: weakest(dear) }, { about: 'best' })), /It leads because it cost less to put in: €43,700, against €46,200 for AMR-008\./);
  // One that costs more than it saves is named, and nothing is called best when none pays.
  const poor = economics(robots.map((r, i) => ({ ...r, work: i ? 100 : 4000 })), { days: 7 }), none = economics(robots.map(r => ({ ...r, work: 100 })), { days: 7 });
  assert.match(say(first('weakest', { ...full, econ: poor, weak: weakest(poor) }, { about: 'best' })), /The other 4 cost more a year than they save\./);
  assert.match(say(first('weakest', { ...full, econ: none, weak: weakest(none) }, { about: 'best' })), /^None of them pays yet: every robot costs more a year than it saves\. .* comes closest\./);
  // On a site with one robot it is that robot's own answer.
  assert.match(say(at('weakest', trial(21), { about: 'best' })), /^There is only one robot here/);
});

test('under-used robots: the ones standing idle for more than a fifth of their plan, with the machines beside them', () => {
  const list = robots.map((r, k) => ({ ...r, work: k === 3 ? 3000 : 4300, idle: k === 3 ? 1200 : 300, availability: k === 3 ? 0.625 : 0.9, utilisation: k === 3 ? 0.3 : 0.44 })), ran = [0.87, 0.92, 0.79, 0.69, 0.75], M = machines.map((m, k) => ({ ...m, ran: ran[k] }));
  const a = first('underused', { ...plan, rows: list, machines: M }), t = texts(a);
  assert.equal(a.q, 'Which robots and machines are under-used?');
  assert.equal(t[0], 'H-014 is under-used: it worked 63% of its planned time and stood idle for 20 hours of it.'); assert.equal(a.subject, 'H-014');
  assert.ok(t.includes('The others worked 90% of theirs.')); assert.ok(t.includes('Of the machines, the end-of-line palletiser ran the least: 69% of the time it was on.'));
  assert.ok(t.includes('Counting nights and weekends, no robot ran for more than 44% of the week. Another shift would use that time, if there is work for it.'));
  assert.match(say(a), /None of the robots with spare time does the same kind of work as Cell 2, which sets the pace\./);
  assert.deepEqual(a.chart.rows[0], { label: 'H-014', value: 63, href: '#/x/H-014' }); assert.equal(a.chart.unit, '% of planned time');
  // The one with time to spare that does the same work as the busiest is where the work can go.
  const arm3 = list.map(r => r.id === C3 ? { ...r, work: 3000, idle: 1100, availability: 0.62 } : r);
  assert.match(say(first('underused', { ...plan, rows: arm3, machines: M, issues: [] })), /^Two robots are under-used: Cell 3 worked 62% of its planned time and stood idle for 18 hours, and H-014 63% and 20 hours\. .*Try moving some work from Cell 2 to Cell 3\./);
  // Three or more: the figures only, and the rest are in the chart.
  const many = list.map((r, k) => ({ ...r, work: 3000 + k * 100, idle: 1400, availability: 0.6 + k / 100 }));
  assert.match(say(first('underused', { ...plan, rows: many, machines: M })), /^Five robots are under-used: Cell 1 worked 60% of its planned time, Cell 2 61%, Cell 3 62% and 2 more are in the chart\./);
  assert.match(say(first('underused', { ...plan, rows: many.slice(0, 3), machines: M })), /^Three robots are under-used: Cell 1 worked 60% of its planned time, Cell 2 61% and Cell 3 62%\./);
  // Nobody idle: said plainly, with the one that has the most room.
  const busy = list.map((r, k) => ({ ...r, work: 4300, idle: 200 + k * 60, availability: 0.9 - k / 100 }));
  assert.match(say(first('underused', { ...plan, rows: busy, machines: M })), /^No robot is under-used\. AMR-008 has the most room: it stood idle for 9% of its planned time, 7 hours\./);
  // One robot by name, and one machine by name.
  const c2 = first('underused', { ...plan, rows: list, machines: M }, { assetId: C2 }); assert.equal(c2.q, 'Is Cell 2 under-used?'); assert.match(say(c2), /^No\. Cell 2 worked 90% of its planned time and stood idle for 5 hours of it\./);
  assert.match(say(first('underused', { ...plan, rows: list, machines: M }, { assetId: 'm:pal' })), /^The end-of-line palletiser ran 69% of the time it was on\./);
  assert.match(say(first('underused', { ...plan, rows: list, machines: M }, { assetId: 'H-014' })), /^Yes\. H-014 worked 63% of its planned time/);
});
test('on a site with one robot, under-used is a question about that robot, after a full week', () => {
  assert.equal(at('underused', trial(3)).enough, false); assert.match(say(at('underused', trial(3))), /too early to say\. I judge how busy a robot is over one full week/);
  const a = at('underused', trial(21, [bot(21, { utilisation: 0.45 })])); assert.equal(a.q, 'Is Cell 3 under-used?'); assert.match(say(a), /^No\. Cell 3 worked 90% of its planned time and stood idle for 7 hours of it\. Counting nights and weekends, it ran for 45% of the week\./);
  assert.doesNotMatch(say(a), /The others|no robot ran/);
});

// Hours from 08:00 to 16:00 on weekdays, for the 14 days up to `end`. lose(week, hour) gives the minutes lost in one hour of the
// week before (0) and of this week (1).
const feedOf = (r, lose, { end = Date.parse('2027-01-18T00:00:00Z') / 1000, days = 14 } = {}) => ({ asset: r, hours: Array.from({ length: days * 24 }, (_, k) => { const t = end - days * DAY + k * HOUR, d = new Date(t * 1000), h = d.getUTCHours(), on = ![0, 6].includes(d.getUTCDay()) && h >= 8 && h < 16, x = on ? lose(t >= end - 7 * DAY ? 1 : 0, h) : {}, wait = x.wait || 0, fault = x.fault || 0;
  return { t, planned: on ? 60 : 0, work: on ? 60 - wait - fault : 0, units: on ? 60 - wait - fault : 0, wait, fault, charge: 0, maint: 0, off: on ? 0 : 60 }; }) });
const LOST = Date.parse('2027-01-18T00:00:00Z') / 1000, REST = { label: 'Program not running for other reasons', kind: 'other', stops: 0, seconds: 1e6 };
const lostSite = (mins, o = {}) => ({ ...full, now: LOST, feeds: robots.map((r, k) => feedOf(r, w => mins[k][w] || {})), downOf: () => ({ rows: [REST] }), machines: machines.map(m => ({ ...m, alarms: { n: 0 } })), ...o });

test('lost time that went up: by how much, at which robot, on what, and what would tell more', () => {
  // Cell 2 loses 12 minutes an hour where it lost 3; H-014 waits 6 and has 3 of faults, as before.
  const M = [[{ wait: 3 }, { wait: 3 }], [{ wait: 3 }, { wait: 12 }], [{ wait: 3 }, { wait: 3 }], [{ wait: 6, fault: 3 }, { wait: 6, fault: 3 }], [{}, {}]];
  const down = (id, from) => ({ rows: id === C2 && from === LOST - 7 * DAY ? [{ label: 'Elbow current jump', kind: 'stop', stops: 2, seconds: 240 }, { label: 'Changeover', kind: 'reason', stops: 0, seconds: 3600 }, REST] : [REST] });
  const a = first('downtime', lostSite(M, { downOf: down }), { about: 'rise' }), t = texts(a);
  assert.equal(a.q, 'Why did downtime go up?');
  assert.equal(t[0], 'It went up by 6 hours: 18 of 200 planned hours were lost in the last 7 days, against 12 the week before.');
  assert.equal(t[1], 'All of the rise comes from Cell 2: 8 hours, against 2.');
  assert.equal(t[2], 'Nobody gave a reason for most of the rise: 4.9 of 6 hours when a program was not running.');
  assert.equal(t[3], 'After that: changeovers, 1 hour.');
  assert.equal(t[4], 'Two safety stops cost 4 minutes.');
  const r = a.blocks.find(b => b.kind === 'recommendation'); assert.equal(r.text, 'Give a reason at the cell each time a program stops, and I can tell you what the rest went on.'); assert.equal(r.href, '#/why');
  assert.deepEqual(a.chart, { unit: 'hours', decimals: 1, rows: [{ label: 'No reason given', value: 10.9, href: '#/why' }, { label: 'Waiting for work', value: 4, href: '#/intelligence' }, { label: 'Faults', value: 2, href: '#/intelligence' }, { label: 'Changeover', value: 1, href: '#/why' }, { label: 'Safety stops', value: 0.1, href: '#/safety' }] });
});

test('lost time that did not go up is said first, with any robot that went the other way', () => {
  const M = [[{ wait: 12 }, { wait: 3 }], [{ wait: 12 }, { wait: 3 }], [{ wait: 12 }, { wait: 3 }], [{ wait: 6 }, { wait: 9 }], [{}, {}]];
  const a = first('downtime', lostSite(M), { about: 'rise' }), t = texts(a);
  assert.equal(t[0], 'It didn\'t go up: 12 of 200 planned hours were lost in the last 7 days, against 28 the week before.');
  assert.equal(t[1], 'H-014 lost the most: 6 hours, up from 4.');
  // Asked what causes it, the cause comes first and the comparison after.
  const b = first('downtime', lostSite(M), { about: 'cause' }), c = texts(b); assert.equal(b.q, 'What causes our lost time?');
  assert.equal(c[0], '12 of 200 planned hours were lost in the last 7 days. The week before it was 28.'); assert.equal(c[1], 'Nobody gave a reason for half of it: 6 of 12 hours when a program was not running.'); assert.equal(c[2], 'After that: H-014 waiting for work, 6 hours.');
  // Down over all, while two robots lost more than before: they are named. A tie is never called the longest.
  const d = texts(first('downtime', lostSite([[{ wait: 24 }, { wait: 9 }], [{}, {}], [{}, {}], [{ wait: 3 }, { wait: 6 }], [{ wait: 3 }, { wait: 6 }]]), { about: 'rise' }));
  assert.equal(d[1], 'Cell 1 lost the most: 6 hours, down from 16.'); assert.equal(d[2], 'Against that, H-014 and AMR-008 lost more: 4 hours against 2, and 4 against 2.');
  assert.equal(d[3], 'Most of it, 8 of 14 hours, went on the humanoids and mobile robots waiting for work.'); assert.ok(d.includes('Look at what they wait for, or give them a second job.'), d.join('\n'));
  // The robot that lost the most is not named twice.
  const e = texts(first('downtime', lostSite([[{ wait: 24 }, { wait: 3 }], [{}, {}], [{}, {}], [{ wait: 9 }, { wait: 12 }], [{}, { wait: 3 }]]), { about: 'rise' }));
  assert.equal(e[1], 'H-014 lost the most: 8 hours, up from 6.'); assert.equal(e[2], 'Against that, AMR-008 lost more too: 2 hours, against none.'); assert.ok(e.includes('Look at what H-014 waits for, or give it a second job.'), e.join('\n'));
  // Level within a twentieth, or half an hour, is level.
  assert.match(say(first('downtime', lostSite([[{ wait: 12 }, { wait: 12 }], [{}, {}], [{}, {}], [{}, {}], [{}, {}]]), { about: 'rise' })), /^It stayed level: 8 of 200 planned hours were lost in the last 7 days, the same as the week before\. Cell 1 lost all of it\./);
});

test('what the reasons given at the cell say about lost time, and the machines that may explain the rest', () => {
  const M = [[{ wait: 6 }, { wait: 6 }], [{ wait: 6 }, { wait: 6 }], [{ wait: 6 }, { wait: 6 }], [{}, {}], [{}, {}]], given = () => ({ rows: [{ label: 'Waiting for parts', kind: 'reason', stops: 0, seconds: 13500 }, REST] });
  const t = texts(first('downtime', lostSite(M, { downOf: given, machines: machines.map((m, k) => ({ ...m, alarms: k === 1 ? { n: 6, top: 'Coolant low', topN: 4 } : { n: k === 2 ? 1 : 0 } })) }), { about: 'cause' }));
  assert.equal(t[0], '12 of 200 planned hours were lost in the last 7 days. It was the same the week before.');
  assert.equal(t[1], 'Nearly all of it, 11.3 of 12 hours, went on waiting for parts, the reason given at the cell.');
  assert.ok(t.includes('Machine alarms may explain some of it: the CNC mill at Cell 2 had 6, most often "Coolant low".'), t.join('\n'));
  assert.ok(!t.some(x => /Give a reason at the cell/.test(x))); assert.ok(t.includes('Look at what brings parts to the cells: they waited 11.3 hours for them.'), t.join('\n'));
});

test('one robot\'s lost time, by name or because it is the only one, and none lost at all', () => {
  const M = [[{ wait: 3 }, { wait: 3 }], [{ wait: 12 }, { wait: 6 }], [{}, {}], [{}, {}], [{}, {}]];
  const a = first('downtime', lostSite(M), { about: 'cause', assetId: C2 }); assert.equal(a.q, 'What causes Cell 2\'s lost time?'); assert.equal(a.subject, C2);
  assert.match(say(a), /^Cell 2 lost 4 of its 40 planned hours in the last 7 days\. The week before it was 8\. Nobody gave a reason for any of it: its program was not running\./);
  assert.doesNotMatch(say(a), /lost the most|Cell 1/);
  assert.match(say(first('downtime', lostSite(M), { about: 'cause', assetId: C3 })), /^Cell 3 lost none of its 40 planned hours in the last 7 days\./);
  const one = first('downtime', { ...lostSite(M), rows: [robots[1]], machines: [], feeds: [feedOf(robots[1], w => ({ wait: w ? 12 : 6 }))] }, { about: 'rise' });
  assert.equal(one.q, 'Why did downtime go up?'); assert.match(say(one), /^It went up by 4 hours: Cell 2 lost 8 of its 40 planned hours in the last 7 days, against 4 the week before\. Nobody gave a reason for any of it/);
});

test('lost time before there are two weeks to compare, and where the hours are missing', () => {
  const r = { ...robots[1], since: LOST - 5 * DAY }, a = first('downtime', { ...full, now: LOST, since: LOST - 5 * DAY, period: 'since Wednesday 13 January', rows: [r], machines: [], downOf: () => null, feeds: [feedOf(r, () => ({ wait: 6 }), { days: 5 })] }, { about: 'rise' });
  assert.match(say(a), /^I can't compare it yet: that needs two full weeks\. Cell 2 lost 2\.4 of its 24 planned hours since Wednesday 13 January\./);
  assert.match(say(first('downtime', full, { about: 'cause' })), /units' worth of time/);
});

// Three weeks up to noon on Wednesday 20 January 2027. lose(back, hour) gives an hour's lost minutes and pace, back = days before today.
const daysOf = (r, lose = () => ({}), { now = NOW, days = 21 } = {}) => { const today = Math.floor(now / DAY) * DAY; return { asset: r, hours: Array.from({ length: Math.round((now - today) / HOUR) + days * 24 }, (_, k) => { const t = today - days * DAY + k * HOUR, d = new Date(t * 1000), h = d.getUTCHours(), on = ![0, 6].includes(d.getUTCDay()) && h >= 8 && h < 16, x = on ? lose(Math.round((today - Math.floor(t / DAY) * DAY) / DAY), h) || {} : {}, wait = x.wait || 0, fault = x.fault || 0, off = x.off || 0, work = on ? 60 - wait - fault - off : 0;
  return { t, planned: on ? 60 : 0, work, units: work * (x.pace || 1), wait, fault, charge: 0, maint: 0, off: on ? off : 60 }; }) }; };
const daySite = (lose = {}, o = {}) => ({ ...full, findings: [], feeds: robots.map(r => daysOf(r, lose[r.id])), downOf: () => ({ rows: [REST] }), stopsOf: () => [], alarmsIn: () => [], made: { ...full.made, id: C3, eurPerPart: 3.5 }, ...o });
const on = (about, ctx, o = {}) => first('output', ctx, { about, ...o });

test('a day that fell: by how much, against which days, on what and when', () => {
  const a = on('yesterday', daySite({ [C3]: (b, h) => b === 1 && h >= 10 && h < 13 ? { wait: 60 } : null }, { stopsOf: id => id === C3 ? [{ at: NOW - DAY - 2 * HOUR, kind: 'Protective stop', seconds: 90, signs: [] }, { at: NOW - 5 * DAY, kind: 'Protective stop', seconds: 90, signs: [] }] : [] })), t = texts(a);
  assert.equal(a.q, 'Why did production fall yesterday?'); assert.equal(a.subject, C3);
  assert.equal(t[0], 'Production fell yesterday: 300 parts on Tuesday 19 January, 180 fewer (38%) than the Tuesday before and 180 fewer than Monday.');
  assert.equal(t[1], 'All of it came from time when Cell 3 was not running its program: 3 hours, against none.');
  assert.equal(t[2], 'All of that was between 10:00 and 13:00.');
  assert.ok(t.includes('Cell 3 had one safety stop that day, 90 seconds.'), t.join('\n'));
  assert.ok(t.includes('Nobody gave a reason at the cell, so I can see that it stopped but not why.'));
  assert.ok(t.includes('At €3.50 a part, that is about €630 less.'));
  const r = a.blocks.find(b => b.kind === 'recommendation'); assert.equal(r.text, 'Ask who was there what happened between 10:00 and 13:00, and give the reason at the cell.'); assert.equal(r.href, `#/why/${C3}`);
  assert.equal(a.chart.unit, 'parts'); assert.deepEqual(a.chart.rows.at(-1), { label: 'Tue 19 Jan', value: 300 }); assert.equal(a.chart.rows.length, 7);
});

test('a day that did not fall says so first, with the robot that did', () => {
  const a = on('yesterday', daySite({ [C3]: b => b === 8 ? { wait: 15 } : null, [C1]: b => b === 1 ? { wait: 12 } : null })), t = texts(a);
  assert.equal(t[0], 'Production didn\'t fall yesterday: 480 parts on Tuesday 19 January, 120 more than the Tuesday before and level with Monday.');
  assert.equal(t[1], 'Cell 1 did make less: 384 cycles, 96 fewer than the Tuesday before.'); assert.deepEqual(t.slice(2), ['The last day well down on the others was Tuesday 12 January: 360 parts.']);
  // A named day, and today up to the same time of day.
  assert.match(say(on('monday', daySite())), /^Production didn't fall on Monday 18 January: 480 parts, level with the Monday before and Friday\./);
  assert.match(say(on('today', daySite({ [C3]: b => b === 0 ? { wait: 30 } : null }))), /^Production is down today: 120 parts so far, 120 fewer \(50%\) than by the same time last Wednesday and 120 fewer than yesterday\./);
  assert.match(say(on('today', daySite())), /^Production isn't down today: 240 parts so far, level with the same time last Wednesday and yesterday\./);
});

test('a day that only fell against the day before, and one that ran slower', () => {
  const a = texts(on('yesterday', daySite({ [C3]: b => b === 1 ? { pace: 0.8 } : b === 8 ? { wait: 24 } : null })));
  assert.equal(a[0], 'Production fell yesterday: 384 parts on Tuesday 19 January, 96 fewer (20%) than Monday, though 96 more than the Tuesday before.');
  assert.equal(a[1], 'All of it came from Cell 3 running slower: 75 seconds a part, against 60.'); assert.ok(!a.some(x => /Nobody gave|between/.test(x)));
  // Two causes: the larger first. A loss spread over the day is not one stop.
  const b = texts(on('yesterday', daySite({ [C3]: b => b === 1 ? { pace: 0.9, wait: 15 } : null })));
  assert.equal(b[1], 'Most of it, 120 of 156 parts, came from time when Cell 3 was not running its program: 2 hours, against none.'); assert.equal(b[2], 'The rest came from running slower: 67 seconds a part, against 60.');
  assert.equal(b[3], 'It was spread over the day, not one long stop.');
});

test('what was said at the cell, an open problem, the machines and the other robots on that day', () => {
  const f = findings.find(x => x.open && x.subject === C3), A = [{ id: 'm:pal', what: 'Pallet dispenser empty', at: NOW - DAY - HOUR, min: 40 }, { id: 'm:pal', what: 'Pallet dispenser empty', at: NOW - DAY, min: 25 }, { id: 'm:mill', what: 'Tool life reached', at: NOW - DAY, min: 3 }];
  const t = texts(on('yesterday', daySite({ [C3]: (b, h) => b === 1 && h >= 10 && h < 13 ? { wait: 60 } : null, [C2]: b => b === 1 ? { wait: 12 } : null }, { findings: [{ ...f, found: NOW - 3 * DAY }], alarmsIn: () => A,
    downOf: (id, from, to) => { assert.equal(to - from, DAY); return { rows: [{ label: 'Waiting for parts', kind: 'reason', stops: 0, seconds: 7200 }, REST] }; } })));
  assert.ok(t.includes('The reason given at the cell: waiting for parts (2 hours).'), t.join('\n')); assert.ok(!t.some(x => /Nobody gave/.test(x)));
  assert.ok(t.includes('The end-of-line palletiser stopped twice that day on "Pallet dispenser empty", 65 minutes in all.')); assert.ok(!t.some(x => /Tool life/.test(x)));
  assert.ok(t.includes('Cell 2 made less too: 384 cycles, 96 fewer than the Tuesday before.'));
  assert.ok(t.some(x => /^Already open on Cell 3 that day: the gripper is slow to close\.$/.test(x)), t.join('\n'));
});

test('one robot on one day, by its own cycles or tasks', () => {
  const a = on('yesterday', daySite({ [C2]: b => b === 1 ? { off: 30 } : null }), { assetId: C2 }); assert.equal(a.q, 'Why did Cell 2 make less yesterday?'); assert.equal(a.subject, C2);
  assert.match(say(a), /^Cell 2 made less yesterday: 240 cycles on Tuesday 19 January, 240 fewer \(50%\) than the Tuesday before and 240 fewer than Monday\. All of it came from time when Cell 2 was switched off: 4 hours, against none\./);
  assert.doesNotMatch(say(a), /€|made less too/);
  assert.match(say(on('yesterday', daySite({ 'AMR-008': b => b === 1 ? { fault: 15 } : null }), { assetId: 'AMR-008' })), /240|All of it came from faults on AMR-008: 2 hours, against none\./);
  assert.match(say(on('yesterday', daySite(), { assetId: C2 })), /^Cell 2 didn't make less yesterday: 480 cycles on Tuesday 19 January, level with the Tuesday before and Monday\./);
});

test('a day with nothing planned, one before the robots were connected, and a first day', () => {
  const s = on('sunday', daySite()), t = texts(s); assert.equal(t[0], 'Nothing was planned on Sunday 17 January, and nothing was made.'); assert.equal(t[1], 'The last working day before it was Friday 15 January: 480 parts.');
  assert.deepEqual(s.follow[0], { id: 'output', assetId: null, about: '15-jan', q: 'Did production fall on Friday 15 January?' });
  assert.equal(on('1-dec', daySite()).blocks[0].text, 'I have no hours for Tuesday 1 December: they start on Wednesday 30 December.');
  const young = [daysOf(robots[2], () => ({}), { days: 1 })];
  assert.match(say(on('yesterday', { ...daySite(), feeds: young, since: NOW - 1.5 * DAY })), /^480 parts on Tuesday 19 January\. There is no earlier day to compare it with yet\./);
  // Without the hours there is only the week to compare.
  assert.match(say(on('yesterday', full)), /^Output isn't down/);
});

test('parts on a named day', () => {
  const a = first('made', daySite({ [C3]: b => b === 8 ? { wait: 30 } : null }), { about: 'tuesday' }); assert.equal(a.q, 'How many parts did we make on Tuesday 19 January?');
  assert.match(say(a), /^480 parts on Tuesday 19 January, worth €1,680\. The Tuesday before made 240\./);
  assert.equal(say(first('made', daySite(), { about: 'sunday' })), 'None: nothing was planned on Sunday 17 January.');
});

test('several reasons given on one day read as one list, longest first', () => {
  const t = texts(on('yesterday', daySite({ [C3]: b => b === 1 ? { wait: 25 } : null }, { downOf: () => ({ rows: [{ label: 'Changeover', kind: 'reason', stops: 0, seconds: 3600 }, { label: 'Waiting for parts', kind: 'reason', stops: 0, seconds: 7560 }, { label: 'Fault or jam', kind: 'reason', stops: 0, seconds: 1800 }, REST] }) })));
  assert.ok(t.includes('The reasons given at the cell: waiting for parts (2.1 hours), changeovers (1 hour) and faults and jams (30 minutes).'), t.join('\n'));
});

test('a day that did not fall points at the last one that did', () => {
  const a = on('yesterday', daySite({ [C3]: b => b === 5 ? { wait: 20 } : null }));
  assert.equal(texts(a)[1], 'The last day well down on the others was Friday 15 January: 320 parts.');
  assert.deepEqual(a.follow[0], { id: 'output', assetId: null, about: '15-jan', q: 'Why did production fall on Friday 15 January?' });
  // Days as level as these have none to point at; nor does a day with only one or two beside it.
  assert.ok(!texts(on('yesterday', daySite())).some(x => /well down/.test(x)));
  assert.ok(!texts(on('monday', { ...daySite(), feeds: [daysOf(robots[2], b => b === 5 ? { wait: 30 } : null, { days: 6 })] })).some(x => /well down/.test(x)));
});

test('parts on a day before the robots were connected', () => {
  const a = first('made', { ...daySite(), feeds: [daysOf(robots[2], () => ({}), { days: 3 })] }, { about: 'friday' });
  assert.equal(a.q, 'How many parts did we make on Friday 15 January?'); assert.equal(say(a), 'I have no hours for Friday 15 January: they start on Sunday 17 January.');
});

test('a cell answers to the end of its name when no other robot could be meant', () => {
  const weld = [{ id: 'w1', name: 'Weld cell 1', kind: 'arm' }, { id: 'w2', name: 'Weld cell 2', kind: 'arm' }, { id: 'p1', name: 'Paint cell 1', kind: 'arm' }, { id: 'm:s2', name: 'Power source: weld cell 2', kind: 'machine' }], of = q => whichAsset(tidy(q), weld);
  assert.equal(of('How is cell 2 doing?').row.id, 'w2'); assert.equal(of('How is cell 2 doing?').rest, 'how is @asset doing?'); assert.equal(of('why did cell 1 stop').row, null); assert.equal(of('what about cell 3').row, null); assert.equal(of('is cell 22 ok').row, null);
});

// ---- What another robot would add ---------------------------------------------------------------------------------------------
// The site's three arms as one line or as separate cells (line.mjs). real: cycles in 7 days, seconds a cycle, share of its time on that it ran.
const lineWith = (one, real, o = {}) => ({ one, said: false, partsPerCycle: 1, weeks: 2, profiles: real.map(([did, sec, busy], i) => ({ name: robots[i].name, week: did, cycles: Array(did * 2).fill(sec), cycleSeconds: sec, onHours: 160, busyShare: busy, stopsPerHour: 1, stopSeconds: 60, producingHours: 160 * busy })), ...o });
const CELLS = lineWith(false, [[6086, 40, 0.84], [2989, 88, 0.86], [6240, 41, 0.84]]), LINE = lineWith(true, [[4000, 40, 0.6], [4000, 55, 0.84], [4000, 45, 0.7]]);
const busyRows = robots.map(r => r.id === C2 ? { ...r, work: 4400, idle: 340, fault: 60, availability: 0.92 } : { ...r, work: 4320, idle: 420, fault: 60, availability: 0.9 }), busyEcon = economics(busyRows, { days: 7 });
const lostC2 = busyRows.map(r => feedOf(r, w => r.id === C2 && w ? { wait: 9 } : {}));   // 9 minutes of each of its 40 planned hours: 6 hours
const site = (line, o = {}) => ({ ...plan, rows: busyRows, econ: busyEcon, now: LOST, feeds: lostC2, downOf: () => ({ rows: [REST] }), line, neck: line && { ...bottleneck(line.profiles, { one: line.one }) }, made: { ...plan.made, id: C3, eurPerPart: 3.5 }, ...o });
const grow = (ctx, o = {}) => first('invest', ctx, { about: 'effect', ...o }), N0 = v => Math.round(v).toLocaleString('en-IE'), PC = v => `${Math.round(v * 100)}%`;

test('another robot on one line: the parts it adds, who sets the pace after it, what they are worth and what it costs', () => {
  const a = grow(site(LINE)), t = texts(a), w = tryChange(LINE, { station: robots[1].name, parallel: 2 }, { eurPerPart: 3.5 }), c = busyEcon.per.find(x => x.row.id === C2).capital;
  assert.equal(a.q, 'What would another robot add?'); assert.equal(a.subject, C2); assert.equal(a.blocks[0].kind, 'prediction'); assert.ok(w.share > 0.1);
  assert.equal(t[0], `Beside Cell 2, which sets the pace, it would add about ${N0(w.extra)} parts a week: ${PC(w.share)} more than the 4,000 the line made in the last 7 days.`);
  assert.equal(t[1], 'After that Cell 3 sets the pace.');
  assert.ok(t.some(x => /^Beside (?:the others it would add less: at most [\d,]+ parts? a week, at Cell [13]|any other robot it would add almost nothing)\.$/.test(x)), t.join('\n'));
  assert.ok(t.includes(`At €3.50 a part that is about €${N0(w.eurPerWeek)} a week, if the extra parts sell.`), t.join('\n'));
  assert.ok(t.some(x => x.startsWith(`A robot like it costs about €${N0(c)} with installation, which those parts would cover in about `) && x.endsWith(', before material and running costs.')), t.join('\n'));
  assert.ok(t.includes('First win back the 6 planned hours Cell 2 lost in the last 7 days. That needs no new robot.'), t.join('\n'));
  assert.ok(a.next.some(n => n.href === '#/line')); assert.ok(!t.some(x => /separate cells/.test(x)));
});

test('one line: a robot asked for by name that doesn\'t set the pace, and no value for a part', () => {
  const a = grow(site(LINE, { made: { ...plan.made, id: C3, eurPerPart: null } }), { assetId: C1 }), t = texts(a);
  assert.equal(a.q, 'What would a second robot at Cell 1 add?'); assert.equal(a.subject, C1);
  assert.match(t[0], /^Beside Cell 1 it would add almost nothing, because Cell 2 sets the pace\.$|^Beside Cell 1 it would add about [\d,]+ parts a week: [1-5]% more than the 4,000 the line made in the last 7 days, because Cell 2 sets the pace\.$/);
  assert.match(t[1], /^It would add the most beside Cell 2: about [\d,]+ parts a week\.$/); assert.ok(!t.some(x => /€3|a part that is/.test(x)));
});

test('separate cells: a second robot counts at its own job, and only if there is work for it', () => {
  const a = grow(site(CELLS)), t = texts(a);
  assert.equal(t[0], 'These robots work as separate cells: they did 6,086, 2,989 and 6,240 cycles in the last 7 days. So a second robot adds only to the job beside it.');
  assert.equal(t[1], 'Cell 2 has the least spare time. A second robot beside it could do up to 2,989 more cycles a week, as many as Cell 2 does now, if there is work for it.');
  assert.match(t[2], /^A robot like it costs about €[\d,]+ with installation\. As busy as Cell 2, it would pay for itself in about [\d.]+ (?:years|months)\.$/);
  assert.equal(t[3], 'First win back the 6 planned hours Cell 2 lost in the last 7 days. That needs no new robot.');
  assert.equal(t[4], 'If every part does pass through all of them, say so in Settings and I can work it out for the whole line.'); assert.ok(a.next.some(n => n.href === '#/settings/setOutput'));
  assert.ok(!t.some(x => /a part that is|sets the pace/.test(x)));
  // What Settings says is said as that, and the robot that counts the finished parts gets their value.
  const said = texts(grow(site({ ...CELLS, said: true }), { assetId: C3 }));
  assert.equal(said[0], 'Settings says that these robots work as separate cells, so a second robot adds only to the job beside it.'); assert.equal(said[1], 'A second robot beside Cell 3 could do up to 6,240 more parts a week, as many as Cell 3 does now, if there is work for it.');
  assert.ok(said.includes('At €3.50 a part that is up to €21,840 a week, if the extra parts sell.')); assert.ok(!said.some(x => /say so in Settings/.test(x)));
});

test('a robot with time to spare gets more work before it gets help', () => {
  const idle = busyRows.map(r => r.id === C3 ? { ...r, work: 3000, idle: 1740, availability: 0.63 } : r), t = texts(grow(site(CELLS, { rows: idle, econ: economics(idle, { days: 7 }) }), { assetId: C3 }));
  assert.ok(t.includes('Cell 3 stood idle for 36% of its planned time in the last 7 days, so a second robot there would find little to do. Give it more work first.'), t.join('\n'));
  assert.ok(t.includes('Cell 2 has the least spare time, so another robot would help there first.')); assert.ok(!t.some(x => /up to|pay for itself/.test(x)));
});

test('another robot where there is only one', () => {
  const r = { ...busyRows[0], done: 6086 }, c = { ...site(null), rows: [r], machines: [], econ: economics([r], { days: 7 }), feeds: [feedOf(r, () => ({}))], made: { ...plan.made, week: 6086, id: C1, eurPerPart: null } }, t = texts(grow(c));
  assert.equal(t[0], 'A second robot beside Cell 1 could do up to 6,086 more parts a week, as many as Cell 1 does now, if there is work for it.'); assert.ok(!t.some(x => /separate cells|win back/.test(x)));
});

test('another robot on a line that misses its target', () => {
  const on2 = busyRows.map(r => r.id === 'H-014' ? { ...r, home: 'Assembly 2', idle: 60, work: 4680 } : r), lines = [{ id: 'Assembly 2', last: 'H-014', done: 4000, target: 4800, share: 4000 / 4800 }], a = grow(site(CELLS, { rows: on2, lines, econ: economics(on2, { days: 7, lines }) })), t = texts(a);
  assert.equal(a.subject, 'H-014'); assert.equal(t[0], 'Assembly 2 made 4,000 of 4,800 units in the last 7 days, 800 short of its target, and H-014 sets its pace.');
  assert.equal(t[1], 'To close that gap a second robot like H-014 would have to do 20% of what H-014 does now, as long as the rest of the line keeps up.'); assert.match(t[2], /^A robot like it costs about €/);
  const far = texts(grow(site(CELLS, { rows: on2, lines: [{ ...lines[0], target: 9000 }], econ: economics(on2, { days: 7, lines: [{ ...lines[0], target: 9000 }] }) })));
  assert.equal(far[1], 'One more robot is not enough to close that gap: the line would have to make 2.3 times as much.');
});

test('a machine named instead of its robot, and the question asked again about another cell', () => {
  assert.equal(grow(site(CELLS), { assetId: 'm:mill' }).subject, C2);
  assert.deepEqual(u('and at cell 3?', { last: { id: 'invest', about: 'effect', assetId: C2, subject: C2 } }), { id: 'invest', assetId: C3, about: 'effect' });
  assert.deepEqual(u('what if we added a robot here', { here: { assetId: C2 } }), { id: 'invest', assetId: C2, about: 'effect' });
  assert.deepEqual(u('what would happen if we added another robot to this production line?', { here: { assetId: C2 } }), { id: 'invest', assetId: null, about: 'effect' });
  assert.ok(first('invest', site(CELLS)).follow.some(f => f.id === 'invest' && f.about === 'effect'));
});

test('robots that are separate cells have least spare time, and none sets the pace for the others', () => {
  const arms = busyRows.filter(r => r.kind === 'arm'), c = site(CELLS, { rows: arms, econ: economics(arms, { days: 7 }) });
  assert.match(say(first('target', c)), /Cell 2 has the least spare time: it is busy 86% of its time, more than any other robot\./);
  assert.match(say(first('allocate', c)), /Help would show first at Cell 2: it has the least spare time, busy 86% of its time\./);
  assert.match(say(first('invest', c)), /^Cell 2 has the least spare time: it is busy 86% of its time, more than any other robot\. A second robot beside Cell 2 would add only to that job, because these robots work as separate cells\./);
  for (const id of ['target', 'allocate', 'underused', 'improve', 'invest']) assert.doesNotMatch(say(first(id, c)), /sets the pace/, id);
  assert.match(say(first('invest', site(LINE, { rows: arms, econ: economics(arms, { days: 7 }) }))), /A second robot beside Cell 2, or moving work off it, is where added capacity would show in output first\./);
});

test('where to add a robot and what it would add name the same one', () => {
  // The arms' busy share says nothing of the other kinds, so beside them the busiest is the one that used most of its planned time.
  const top = busyRows.map(r => r.id === 'AMR-008' ? { ...r, availability: 0.97, work: 4650, idle: 100 } : r), e = economics(top, { days: 7 });
  for (const [line, id] of [[CELLS, 'AMR-008'], [LINE, C2]]) { const c = site(line, { rows: top, econ: e }); assert.equal(grow(c).subject, id); assert.match(say(first('invest', c)), new RegExp(id === C2 ? 'Cell 2' : id)); }
  assert.match(say(grow(site(CELLS, { rows: top, econ: e }))), /^AMR-008 has the least spare time\. A second robot like it could do up to 4,000 more tasks a week, as many as AMR-008 does now, if there is work for it\./);
  assert.match(say(first('target', site(CELLS, { rows: top, econ: e }))), /it is busy 86% of its time, more than any other robot arm\./);
});

test('a site too new to judge is asked back in the words of the question', () => {
  const r = { ...robots[0], since: NOW - 2 * DAY }, a = reply({ id: 'invest', assetId: null, about: 'effect' }, { ...full, rows: [r], machines: [], since: NOW - 2 * DAY });
  assert.equal(a.q, 'What would another robot add?'); assert.match(say(a), /^It is too early to say\. I judge how busy a robot is over one full week\./);
  assert.equal(reply({ id: 'invest', assetId: null, about: 'effect' }, {}).q, 'What would another robot add?');
});

test('spare robots are sent where a new one would go: first to a line short of its target', () => {
  // Assembly 2 misses its target and H-014 sets its pace; H-021, a humanoid like it, stands idle for a quarter of its plan.
  const h = busyRows.find(r => r.id === 'H-014'), rows = [...busyRows.map(r => r.id === 'H-014' ? { ...r, home: 'Assembly 2', idle: 60, work: 4680 } : r), { ...h, id: 'H-021', name: 'H-021', home: 'Stores', idle: 1200, work: 3540, availability: 0.74, href: '#/fleet/H-021' }];
  const lines = [{ id: 'Assembly 2', last: 'H-014', done: 4000, target: 4800, share: 4000 / 4800 }], c = site(CELLS, { rows, lines, econ: economics(rows, { days: 7, lines }) }), t = say(first('allocate', c));
  assert.match(t, /^Help would show first at H-014: it sets the pace of Assembly 2, which is short of its target\./); assert.match(t, /Try moving some work from H-014 to H-021\./);
  assert.match(say(first('underused', c)), /Try moving some work from H-014 to H-021\./);
  assert.equal(grow(c).subject, 'H-014');
});

test('a robot known by its model keeps its small "the" in the middle of a sentence', () => {
  const r = { ...busyRows[0], name: 'UR5e 20225300417' }, c = { ...site(null), rows: [r], machines: [], econ: economics([r], { days: 7 }), feeds: [feedOf(r, w => w ? { wait: 9 } : {})] }, t = say(first('downtime', c, { about: 'rise' }));
  assert.match(t, /the week before/); assert.doesNotMatch(t, /: The UR5e/); assert.match(t, /: the UR5e lost /);
});

// NOW is Wednesday 20 January 2027; daysOf gives each robot its hours from 30 December, 480 parts a working day.
test('lost time this month is added up over the month, not the last seven days', () => {
  const site = daySite({ [C2]: b => b === 12 ? { wait: 60 } : null }), a = first('downtime', site, { about: 'cause', text: 'What caused most of our lost time this month?' }), t = texts(a);
  assert.equal(a.q, 'What caused our lost time this month?');
  assert.match(t[0], /^8 of [\d,.]+ planned hours were lost so far this month\.$/); assert.ok(t.includes('Cell 2 lost all of it.'), t.join('\n')); assert.doesNotMatch(say(a), /last 7 days|week before/);
  assert.equal(texts(first('downtime', site, { about: 'cause' }))[0].includes('in the last 7 days'), true);
});

test('parts made in a month, and what George says when its hours do not go back that far', () => {
  const site = daySite(), a = first('made', site, { about: 'month', text: 'How many parts did we make this month?' });
  assert.equal(a.q, 'How many parts did we make this month?'); assert.match(texts(a)[0], /^[\d,]+ parts so far this month, worth €[\d,]+\.$/);
  assert.match(say(first('made', site, { about: 'lastmonth' })), /^960 parts last month, counting from Wednesday 30 December, worth €3,360\./);
  assert.match(say(first('made', site, { about: 'nov' })), /^I have no hours for November: the hours I read start on Wednesday 30 December\.$/);
});

test('a longer time than an answer covers is said, never swapped for a week', () => {
  const t = q => { const m = u(q); return texts(reply({ ...m, text: q }, daySite()))[0]; };
  assert.equal(t('How much energy did we use this month?'), 'I can\'t work that out for a whole month yet, so this is the last 7 days.');
  assert.equal(t('How many parts did we make this year?'), 'I can\'t work that out for a whole year yet, so this is the last 7 days.');
  assert.doesNotMatch(t('How many parts did we make this month?'), /can't work that out/); assert.doesNotMatch(t('How many parts did we make this week?'), /can't work that out/); assert.doesNotMatch(t('What do the robots save us a month?'), /can't work that out/);
  assert.equal(u('How many parts did we make this month?').about, 'month'); assert.equal(u('and last month?', { last: { id: 'made', assetId: null, subject: null } }).about, 'lastmonth');
});

test('which robot stopped most is about its stops, and which are stopped is about now', () => {
  for (const q of ['Which robot stopped most this week?', 'Which robot stopped the most?', 'Which robot has stopped most often?', 'Which robot stops the most?']) assert.equal(u(q)?.id, 'stops', q);
  for (const q of ['Which robots are stopped?', 'Are any robots stopped?', 'Which robots are working?']) assert.equal(u(q)?.id, 'fleet', q);
});

test('how to give someone the job names the button the finding shows at that moment', () => {
  const f = findings.find(x => x.subject === C3 && x.open); assert.equal(f.state, 'new');
  const at = (state, steps = {}) => say(first('task', { ...full, findings: [{ ...f, state, steps: { ...f.steps, ...steps } }] }, { assetId: C3 }));
  assert.match(at('new'), /say it is a real problem and press Save the answer\. Then press Approve the repair: it becomes a task/);
  assert.match(at('confirmed'), /^Open the finding "[^"]+" and press Approve the repair: it becomes a task/); assert.match(at('still'), /the last repair did not hold.* press Approve the repair/i);
  assert.match(at('approved', { approved: { at: NOW - DAY, by: 'Ana', owner: 'Maintenance' } }), /^It is a task already: .*Maintenance has it.* press Record the repair/); assert.doesNotMatch(at('approved', { approved: { at: NOW - DAY, by: 'Ana' } }), /Approve the repair/);
  assert.match(at('checking'), /^The repair is done/); assert.doesNotMatch(at('checking'), /Approve the repair/);
});

test('a service that cannot be dated: George says the interval is set and names the robots, never that none is set', () => {
  const lost = { days: null, hours: null, every: null, overdue: false, unknown: true, says: 'The last service is not known, so the 6-month interval cannot be dated. Enter the last service' };
  const at = list => robots.map((r, k) => ({ ...r, service: list(k) })), asks = (ctx, id, assetId = null) => reply({ id, assetId }, ctx);
  const all = { rows: at(() => lost), machines, now: NOW, tz: 'UTC' };
  for (const a of [asks(all, 'due'), asks(all, 'due', C1)]) {
    assert.match(say(a), /6-month interval cannot be dated/);
    assert.doesNotMatch(say(a), /No service interval is set|working day/);
  }
  assert.match(say(asks(all, 'due')), /Cell 1, Cell 2, .*AMR-008: The last service is not known/);
  assert.match(say(asks(all, 'due', C1)), /^Cell 1: The last service is not known/);
  // Some dated, some not: the dated ones are answered and the others named beside them.
  const some = { ...all, rows: at(k => k ? lost : { days: 12, hours: 90, every: 300, overdue: false }) };
  const a = say(asks(some, 'due'));
  assert.match(a, /Cell 1: in about 12 days/); assert.match(a, /Cell 2, .*cannot be dated/);
  // An hours result that stands, with the months beside it unknown.
  const beside = { ...all, rows: at(() => ({ days: 12, hours: 90, every: 300, overdue: false, note: lost.says })) };
  assert.match(say(asks(beside, 'due')), /6-month interval cannot be dated/);
  // Asked about one robot, and about maintenance.
  assert.match(say(asks(all, 'asset', C1)), /cannot be dated/);
  const m = say(asks({ ...all, issues: [] }, 'maintenance'));
  assert.match(m, /cannot be dated/); assert.doesNotMatch(m, /Nothing needs maintenance now/);
  const plain = say(asks({ ...all, issues: undefined }, 'maintenance'));
  assert.match(plain, /cannot be dated/); assert.doesNotMatch(plain, /Nothing needs maintenance now|working day/);
});

test('an hours interval and a robot that has not run for 14 days: George says so, never that no interval is set', async () => {
  const { serviceDue, serviceRow } = await import('./insights.mjs');
  const t0 = NOW - 40 * DAY, hours = Array.from({ length: 200 }, (_, k) => ({ periodFrom: new Date((t0 + k * HOUR) * 1000).toISOString(), summary: { poweredMinutes: 60 } }));
  const idle = serviceRow(serviceDue({ hours, everyHours: 1000, now: NOW }));
  assert.deepEqual(idle, { hours: 800, days: null, every: 1000, overdue: false });
  const at = list => ({ rows: robots.map((r, k) => ({ ...r, service: list(k) })), machines, now: NOW, tz: 'UTC' }), due = (ctx, id = null) => reply({ id: 'due', assetId: id }, ctx);
  for (const a of [due(at(() => idle)), due(at(() => idle), C1)]) {
    assert.match(say(a), /every 1,000 hours/); assert.match(say(a), /not run in the last 14 days, so no date can be worked out/);
    assert.doesNotMatch(say(a), /No service interval is set/);
  }
  assert.match(say(due(at(() => idle), C1)), /^Cell 1: /);
  const some = say(due(at(k => k ? idle : { days: 12, hours: 90, every: 1000, overdue: false })));
  assert.match(some, /Cell 1: in about 12 days/); assert.match(some, /Cell 2, .*not run in the last 14 days/);
  assert.match(say(due(at(() => null))), /No service interval is set/);
});

test('a cycles interval on a robot that has stood still: George gives the cycles left, never that no interval is set', () => {
  const still = { days: null, hours: null, every: null, overdue: false, says: '99,568 cycles left of 100,000 between services' };
  const at = list => ({ rows: robots.map((r, k) => ({ ...r, service: list(k) })), machines, now: NOW, tz: 'UTC' }), due = (ctx, id = null) => reply({ id: 'due', assetId: id }, ctx);
  for (const a of [due(at(() => still)), due(at(() => still), C1)]) { assert.match(say(a), /Cell 1: 99,568 cycles left/); assert.doesNotMatch(say(a), /No service interval is set/); }
  const some = say(due(at(k => k ? still : { days: 12, hours: 90, every: 1000, overdue: false })));
  assert.match(some, /Cell 1: in about 12 days/); assert.match(some, /Cell 2: 99,568 cycles left/);
});

test('asked for a report, George offers the pages that make one and writes nothing', () => {
  for (const q of ['make me a report', 'can we get the trial report', 'weekly note please', 'what was normal?']) assert.equal(u(q).id, 'report', q);
  assert.notEqual(u('I want to report a near miss')?.id, 'report');
  const now = Date.parse('2027-01-04T09:00:00Z') / 1000, hrefs = since => reply({ id: 'report', assetId: null }, { rows, now, since }).next.map(n => n.href);
  assert.equal(hrefs(now - 28 * 86400)[0], '#/dashboards/pilot');
  assert.equal(hrefs(now - 90 * 86400)[0], '#/dashboards/note');
  assert.equal(reply({ id: 'report', assetId: null }, {}).enough, false);
});

test('George says of a repair and of an old finding only what the record knows', () => {
  const f = findings.find(x => x.subject === C1 && x.steps.done), at = (id, over, o = {}) => say(first(id, { ...full, findings: [{ ...f, ...over }], issues: [], ...o }, { assetId: C1 }));
  assert.match(at('repair', { state: 'fixed', open: false, returned: null, result: { status: 'fixed', ran: 48, need: 0 } }), /^Yes, it held: grip time was back to normal in the 48 running hours/);
  assert.match(at('repair', { state: 'fixed', open: false, returned: null, result: { status: 'fixed', ran: null, need: 0 } }), /back to normal in the running hours I checked after it/);
  const back = { state: 'back', open: false, returned: { at: NOW - HOUR }, result: { status: 'fixed', ran: 48, need: 0 }, value: { ...f.value, verified: null } };
  assert.match(at('repair', back), /^No, it didn't last: grip time was back to normal in the 48 running hours I checked after it, then the problem came back\./); assert.doesNotMatch(at('repair', back), /Yes|gave back/);
  // Repeated stops with no sign known: nothing is said of a sign, nor that they came back or held.
  const stops = { check: 'Safety stops', cause: null, returned: null, result: { status: 'fixed', ran: 48, need: 0 } }, unsure = { ...stops, state: 'still', open: true, unsure: { at: null, why: 'sign' } };
  assert.match(at('repair', { ...stops, state: 'fixed', open: false }), /^Yes, it held: the robot stopped no more than normal in the 48 running hours/);
  for (const id of ['repair', 'problem']) { assert.match(at(id, unsure), /can't say whether it is the same problem or whether the repair held/, id); assert.doesNotMatch(at(id, unsure), /came back|Yes, it held|that sign|did not hold/, id); }
  assert.match(at('todo', back), /repaired and came back later/); assert.doesNotMatch(at('problem', back), /back to normal/);
  assert.match(at('repair', { state: 'checking', open: true, returned: null, result: { status: 'checking', ran: 0, need: null } }), /^Too early to say\. I need readings from after it/);
  assert.match(at('todo', { state: 'left', open: false, left: { why: 'x', by: 'Ann', at: NOW } }), /Ann decided to leave it as it is/);
  // Confirmed long ago, never repaired, and not enough read since: still named, with why.
  const kept = { state: 'confirmed', open: true, old: true, returned: null, result: null, waits: { held: false, again: false, need: 13 }, steps: { found: f.steps.found, confirmed: { at: NOW - 20 * DAY, by: 'Ann', note: '' } } };
  for (const id of ['problem', 'todo', 'asset']) assert.match(at(id, kept), /no longer held\. Halberd needs about 13 more running hours/, id);
  assert.match(say(first('found', { ...full, findings: [{ ...f, ...kept }] })), /^One finding is open\. .*no longer held/);
  const list = [{ ...f, ...kept }], issues = keptOpen(list, () => 'x');
  const go = say(first('first', { ...full, findings: list, issues })); assert.match(go, /^Start with Cell 1/); assert.match(go, /no longer held/); assert.match(go, /Ann confirmed it/);
});

test('where the site can keep stock and prices, George points to their pages and never says there is no place for them', () => {
  const site = { ...(plan.site || {}), keeps: true }, stock = first('materials', { ...plan, site }), profit = first('profit', { ...plan, site });
  assert.match(say(stock), /^I don't read the stock records yet\. The Stock page shows/); assert.doesNotMatch(say(stock), /no material or stock is recorded/); assert.ok(stock.next.some(n => n.href === '#/stock'));
  assert.match(say(profit), /^I can't rank lines by profit: I don't read each part's price and material cost yet\./); assert.doesNotMatch(say(profit), /no place for|no selling price/); assert.ok(profit.next.some(n => n.href === '#/profit/parts'));
});

// Hours no reading came for: the same hours, with nothing in them.
const quiet = (f, gone) => ({ ...f, hours: f.hours.map(h => h.planned && gone(h.t) ? { ...h, work: 0, units: 0, wait: 0, fault: 0, off: 0, silent: true } : h) });

test('hours with no readings are said as that, never as time lost', () => {
  const d = daySite(), today = Math.floor(NOW / DAY) * DAY, yest = t => t >= today - DAY && t < today;
  // Part of the day missing: the fall came with it.
  const part = say(on('yesterday', { ...d, feeds: d.feeds.map(f => f.asset.id === C3 ? quiet(f, t => yest(t) && new Date(t * 1000).getUTCHours() < 12) : f) }));
  assert.match(part, /All of it came from hours with no readings from Cell 3: 4 hours, against none\. What was made then is not known\./); assert.doesNotMatch(part, /Nobody gave a reason|spread over/);
  // All of it missing: how it went is not known, and it is not a day of no parts.
  const C = { ...d, feeds: d.feeds.map(f => f.asset.id === C3 ? quiet(f, yest) : f) }, all = on('yesterday', C);
  assert.equal(all.enough, false); assert.match(say(all), /^No readings came from Cell 3 on Tuesday 19 January, so what it made then is not known\./);
  assert.match(say(first('made', C, { about: 'tuesday' })), /^No readings came from Cell 3 on Tuesday 19 January, so what it made then is not known\./);
  // Lost time over the week leaves them out and says so.
  const W = lostSite([[{ wait: 6 }, { wait: 6 }], [{}, {}], [{}, {}], [{}, {}], [{}, {}]]), gap = first('downtime', { ...W, feeds: W.feeds.map((f, k) => k ? f : quiet(f, t => t >= LOST - 4 * DAY && t < LOST - 3 * DAY)) }, { about: 'cause' });
  assert.match(say(gap), /No readings came for \d+ planned hours?, so they are not counted here\./); assert.doesNotMatch(say(gap), /switched off/);
});

test('records he does not read: he says so and names the page, and invents nothing', () => {
  for (const [about, href] of [['hold', '#/quality'], ['quote', '#/orders/quotes'], ['drawing', '#/flow/parts'], ['training', '#/people'], ['customer', '#/customers'], ['step', '#/orders']]) {
    const a = reply({ id: 'records', assetId: null, about }, { rows, site: { keeps: true } });
    assert.equal(a.enough, false); assert.equal(a.next[0].href, href); assert.match(a.blocks[0].text, /I don't read/);
    const b = reply({ id: 'records', assetId: null, about }, { rows, site: { keeps: false } });
    assert.deepEqual(b.next, []); assert.match(b.blocks[0].text, /isn't recorded/);
  }
});
