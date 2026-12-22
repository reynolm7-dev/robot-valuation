import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { understand, reply, opening, unknown, closest, tidy, spell, whichAsset, QUESTIONS } from './george.mjs';
import { KIND_LABEL } from './ask.mjs';
import { economics, weakest, scenario } from './economics.mjs';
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
should we buy another robot | invest`.trim().split('\n').map(l => { const [q, want] = l.split(' | '), [id, a, about] = want.split(' '); return { q, id, assetId: a && a !== '-' ? a : null, about }; });

test('what people type finds the question they mean', () => {
  const wrong = CORPUS.filter(c => c.about !== 'oee?').map(c => ({ c, t: u(c.q) })).filter(({ c, t }) => !t || t.id !== c.id || (t.assetId || null) !== c.assetId || (c.about && t.about !== c.about));
  assert.deepEqual(wrong.map(({ c, t }) => `${c.q} → ${t ? `${t.id} ${t.assetId || ''} ${t.about || ''}` : 'nothing'} (wanted ${c.id} ${c.assetId || ''} ${c.about || ''})`), []);
});

const PHRASES = readFileSync(new URL('./george-phrases.txt', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split(' | '));
test('phrasings written without looking at the patterns get an answer that fits', () => {
  const got = t => t === null ? 'null' : t.go ? 'go' : t.id;
  const wrong = PHRASES.filter(([q, want]) => !want.split(',').includes(got(u(q))));
  assert.deepEqual(wrong.map(([q, want]) => `${q} → ${got(u(q))} (wanted ${want})`), []);
  assert.ok(PHRASES.length > 330);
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
const full = { site: { name: 'Demo', demo: true }, tz: 'UTC', now: NOW, rows: robots, machines, lines: [], tasks: { reasons: [], repeated: [] }, period: 'in the last 7 days', econ, weak: weakest(econ), changed, util10: scenario(robots, 'util', 10, { days: 7 }), anom: { list: [], learning: [] },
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
  assert.match(say(unknown(full, 'something about spare bearings')), /Did you mean/);
});
