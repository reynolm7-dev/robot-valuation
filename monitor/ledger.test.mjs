import test from 'node:test';
import assert from 'node:assert/strict';
import { ledger, totals, trialCount, ledgerRows, findFinding, findingId, answerFinding, leaveFinding, reopenFinding, worthFinding, creditFinding, sameFinding, dailyProblems, sureness, nextOf, waitsLine, keptOpen, repairCameBack, STATES, STEPS, FINDINGS_MAX } from './ledger.mjs';
import { textFor } from './steps.mjs';
import { addTask, closeTask } from './work.mjs';
import { currentWork } from './inbox.mjs';

// One robot, hours in a row: 'normal' cycles of 60 s, slow ones of 66 s. The check's own level is set by hand, so each
// test says exactly what was flagged and how fast the robot ran.
const T0 = Date.parse('2027-01-04T06:00:00Z') / 1000, HOUR = 3600, DAY = 86400;
const iso = at => new Date(at * 1000).toISOString();
function hour(i, { level = 'ok', cycle = 60, share = 0.9, check = 'Grip time' } = {}) {
  const from = T0 + i * HOUR, n = Math.floor(HOUR * share / cycle);
  const cycles = Array.from({ length: n }, (_, k) => [from + k * cycle, cycle, 1, 5, 3, 1, 0.3, 0.2]);
  return { periodFrom: iso(from), periodTo: iso(from + HOUR), robot: { serial: 'R1' }, findings: [{ check, level, detail: level === 'ok' ? 'normal' : `${level} at hour ${i} (+${i}%)` }],
    summary: { v: 1, from, to: from + HOUR, minutes: 60, samples: 36000, poweredMinutes: 60, productiveShare: share, stops: [], programStops: [], maxTemperature: [30, 30, 30, 30, 30, 30], payloadKg: 1,
      grips: cycles.map(() => (level === 'ok' ? 0.2 : level === 'watch' ? 0.26 : 0.32)), cycles } };
}
const span = (n, o, from = 0) => Array.from({ length: n }, (_, i) => hour(from + i, o));
// 72 normal hours, 30 slow ones flagged, then 60 at normal pace.
const story = () => [...span(72), ...span(30, { level: 'act', cycle: 66 }, 72), ...span(60, {}, 102)];
const repairAt = T0 + 102 * HOUR;
const arm = (hours, o = {}) => ({ id: 'R1', name: 'Cell 1', hours, events: [], weekly: [], base: { cycleSeconds: 60 }, ...o });
const end = hours => T0 + hours.length * HOUR;
const one = (hours, o = {}, a = {}) => ledger({ arms: [arm(hours, a)], now: end(hours), eurPerPart: 10, ...o })[0];
const fix = { serial: 'R1', checks: ['Grip time'], l: 'act', what: 'Replaced a part', note: 'New regulator', by: 'Maintenance', at: repairAt };
const by = { by: 'Cell lead', now: T0 + 80 * HOUR };

test('a new finding is found by Halberd and nothing else is claimed', () => {
  const f = one(story().slice(0, 102));
  assert.equal(f.state, 'new'); assert.equal(f.open, true); assert.equal(f.steps.found.by, 'Halberd');
  for (const s of STEPS.slice(1)) assert.equal(f.steps[s], null, s);
  assert.equal(f.sure, 'clear'); assert.equal(f.evidence, 'Flagged in 30 of 30 running hours');
  assert.ok(f.why && f.next && f.title);
});

test('estimated is the parts slower cycles cost while it was flagged; ordinary scatter costs nothing', () => {
  const f = one(story().slice(0, 102));
  // 30 hours of 49 cycles at 66 s instead of 60: 49 x 0.1 x 30 = 147 cycles short
  assert.equal(f.value.estimated.parts, 147); assert.equal(f.value.estimated.eur, 1470);
  assert.ok(Math.abs(f.value.estimated.slower - 0.1) < 1e-9);
  const same = one([...span(72), ...span(30, { level: 'watch', cycle: 60.3 }, 72)]);
  assert.equal(same.value.estimated.parts, 0, '0.5% slower is not a loss');
  assert.equal(f.value.verified, null); assert.equal(f.value.confirmed, null); assert.equal(f.value.credited, null);
});

test('approving is not doing, and doing is not checking', () => {
  const hs = story().slice(0, 102), issue = 'R1:Grip time';
  const work = addTask([], { title: 'Check the gripper', owner: 'Maintenance', issue }, by);
  const a = one(hs, { work });
  assert.equal(a.state, 'approved'); assert.equal(a.steps.approved.by, 'Cell lead'); assert.equal(a.steps.done, null); assert.equal(a.steps.checked, null);
  assert.match(STATES.approved.says, /Nobody has recorded that it was done/);
  const closed = closeTask(work, work[0].id, { by: 'Maintenance', now: T0 + 101 * HOUR }), d = one(hs, { work: closed });
  assert.equal(d.state, 'checking'); assert.equal(d.steps.done.by, 'Maintenance'); assert.equal(d.steps.checked, null); assert.equal(d.value.verified, null);
});

test('a repair that holds is fixed and checked, with the pace it gave back', () => {
  const f = one(story(), { fixes: [fix] });
  assert.equal(f.state, 'fixed'); assert.equal(f.open, false); assert.equal(f.steps.checked.status, 'fixed');
  assert.equal(f.steps.done.what, 'Replaced a part');
  // 48 hours at 54 an hour against 49 before it, each at 90% producing: 5 x 48 = 240 parts
  assert.equal(f.value.verified.parts, 240); assert.equal(f.value.verified.eur, 2400); assert.equal(f.value.verified.hours, 48);
  assert.equal(f.value.credited, null, 'nothing is credited until the factory agrees a share');
});

test('a repair that does not hold stays open and is worth nothing', () => {
  const hs = [...span(72), ...span(30, { level: 'act', cycle: 66 }, 72), ...span(60, { level: 'act', cycle: 66 }, 102)];
  const f = one(hs, { fixes: [fix] });
  assert.equal(f.state, 'still'); assert.equal(f.open, true); assert.equal(f.value.verified, null);
});

test('a reading that comes back after the checked hours reopens the finding', () => {
  const hs = [...story().slice(0, 102 + 50), ...span(10, { level: 'act', cycle: 66 }, 152)];
  // Flagged again within a day of normal running? No: 50 normal hours close the first, so it is a second finding.
  const list = ledger({ arms: [arm(hs)], now: end(hs), fixes: [fix], eurPerPart: 10 });
  // The repair didn't last: the first record says so, and its gain is not counted as one from a repair that held.
  assert.deepEqual(list.map(f => f.state), ['new', 'back']);
  assert.equal(list[0].before, list[1].id); assert.equal(list[1].after, list[0].id);
  assert.deepEqual(list[1].returned, { at: T0 + 152 * HOUR }); assert.equal(list[1].open, false); assert.equal(list[1].value.verified, null); assert.equal(nextOf(list[1]), null);
  const T = totals(list); assert.deepEqual([T.fixed, T.verified.n, T.verified.parts], [0, 0, 0]);
  assert.equal(ledgerRows(list)[2][ledgerRows(list)[0].indexOf('Result')], 'Came back');
  // Called no problem the second time: then the repair did hold.
  const no = ledger({ arms: [arm(hs)], now: end(hs), fixes: [fix], eurPerPart: 10, stored: answerFinding([], list[0], { answer: 'wrong', cause: 'Heavier part', ...by }) });
  assert.deepEqual(no.map(f => f.state).sort(), ['fixed', 'wrong']); assert.equal(totals(no).fixed, 1);
});

test('back to normal with nothing recorded is not called fixed', () => {
  const f = one(story());
  assert.equal(f.state, 'gone'); assert.equal(f.value.verified, null); assert.equal(f.steps.done, null);
});

test('what this week flags always has a record, even before the hours add up to one', () => {
  const hs = [...span(72), ...span(2, { level: 'watch' }, 72)], weekly = [{ check: 'Grip time', level: 'watch', detail: 'slower this week' }];
  assert.equal(one(hs), undefined);
  const f = one(hs, {}, { weekly });
  assert.equal(f.state, 'new'); assert.equal(f.level, 'watch'); assert.equal(f.sure, 'early'); assert.equal(f.from, T0 + 72 * HOUR);
});

test('the answers people give: real, partly, not a problem, left as it is, and back again', () => {
  const hs = story().slice(0, 102), f = one(hs);
  let stored = answerFinding([], f, { answer: 'right', cause: 'Air fitting by the valve is loose', ...by });
  const c = one(hs, { stored });
  assert.equal(c.state, 'confirmed'); assert.equal(c.steps.confirmed.note, 'Air fitting by the valve is loose');
  assert.throws(() => answerFinding([], f, { answer: 'wrong', ...by }), /Say why/);
  stored = answerFinding(stored, c, { answer: 'wrong', cause: 'New fingers, slower on purpose', ...by });
  assert.equal(stored.length, 1);
  const w = one(hs, { stored }); assert.equal(w.state, 'wrong'); assert.equal(w.open, false); assert.equal(w.wrong.why, 'New fingers, slower on purpose');
  assert.equal(one(hs, { stored: reopenFinding(stored, w) }).state, 'new');
  assert.throws(() => leaveFinding([], f, { why: ' ', ...by }), /Say why/);
  const l = one(hs, { stored: leaveFinding([], f, { why: 'The cell stops in March', ...by }) });
  assert.equal(l.state, 'left'); assert.equal(l.left.by, 'Cell lead');
});

test('the four figures stay apart, and only a checked result can be credited', () => {
  const hs = story(), f = one(hs, { fixes: [fix] });
  assert.throws(() => creditFinding([], one(hs.slice(0, 102)), { share: 1, ...by }), /Only a checked result/);
  assert.throws(() => worthFinding([], f, { eur: 'lots', how: 'x', ...by }), /in euro/);
  assert.throws(() => worthFinding([], f, { eur: 900, how: '', ...by }), /how you know/);
  let stored = worthFinding([], f, { eur: 900, how: 'Six hours of overtime not worked', ...by });
  stored = creditFinding(stored, one(hs, { fixes: [fix], stored }), { share: 0.5, ...by });
  const g = one(hs, { fixes: [fix], stored }), t = totals([g]);
  assert.deepEqual([g.value.estimated.eur, g.value.confirmed.eur, g.value.verified.eur, g.value.credited.eur], [1470, 900, 2400, 1200]);
  assert.deepEqual([t.estimated.eur, t.confirmed.eur, t.verified.eur, t.credited.eur], [1470, 900, 2400, 1200]);
  assert.ok(!Object.keys(t).some(k => /total|sum|all/i.test(k)), 'nothing adds them up');
});

test('a record outlives the hourly data it came from', () => {
  const hs = story(), f = one(hs, { fixes: [fix] }), stored = answerFinding([], f, { answer: 'right', cause: 'Regulator', ...by });
  const later = span(100, {}, 2000);
  const [old] = ledger({ arms: [arm(later)], now: T0 + 2100 * HOUR, stored, eurPerPart: 10 });
  assert.equal(old.old, true); assert.equal(old.state, 'fixed'); assert.equal(old.value.verified.parts, 240); assert.equal(old.steps.done.what, 'Replaced a part'); assert.equal(old.steps.confirmed.note, 'Regulator');
  assert.ok(JSON.stringify(stored[0]).length < 1100, `${JSON.stringify(stored[0]).length} characters`);
});

test('a finding whose first hours have dropped off keeps its answer', () => {
  const hs = story().slice(0, 102), stored = answerFinding([], one(hs), { answer: 'right', ...by });
  const cut = hs.slice(76);   // the first flagged hours are gone, so it seems to begin later
  const f = one(cut.map(h => h), { stored, now: end(hs) });
  assert.equal(f.state, 'confirmed'); assert.equal(f.cut, true);
});

test('repeated stops: one finding, judged by whether the same sign comes back', () => {
  const s = (h, joint = 'Elbow') => ({ at: T0 + h * HOUR + 600, kind: 'Protective stop', seconds: 30, signs: [{ kind: 'current', joint }], id: h });
  const hs = span(200), stories = [s(80), s(90), s(100)];
  const [f] = ledger({ arms: [arm(hs.slice(0, 104), { stories })], now: T0 + 104 * HOUR, eurPerPart: 10 });
  assert.equal(f.check, 'Safety stops'); assert.equal(f.evidence, '3 stops with the same sign'); assert.match(f.title, /current jump on the elbow/); assert.match(f.next, /elbow meets/);
  assert.equal(f.value.estimated.seconds, 90); assert.equal(f.value.estimated.parts, 2, '90 s is a cycle and a half');
  const [d] = ledger({ arms: [arm(hs, { stories })], now: T0 + 200 * HOUR, fixes: [{ serial: 'R1', checks: ['Safety stops'], l: 'act', at: T0 + 104 * HOUR, what: 'Moved the fixture', by: 'Cell lead' }] });
  assert.equal(d.state, 'fixed'); assert.equal(d.value.verified, null, 'stops that end are not turned into parts');
});

test('a link finds its record by id, by the floor\'s name for the issue, or by the nearest one', () => {
  const list = ledger({ arms: [arm(story().slice(0, 102))], now: end(story().slice(0, 102)) }), id = findingId('R1', 'Grip time', T0 + 72 * HOUR);
  assert.equal(list[0].id, id); assert.equal(id, 'R1:grip-time:20270107');
  assert.equal(findFinding(list, id), list[0]);
  assert.equal(findFinding(list, 'R1:Grip time'), list[0]);
  assert.equal(findFinding(list, 'R1:grip-time:20270101'), list[0]);
  assert.equal(findFinding(list, 'R2:Grip time'), null);
  // It came back on the 10th: a link to the first one opens the first one, even when its start has moved a day or two.
  const hs = [...story().slice(0, 152), ...span(10, { level: 'act', cycle: 66 }, 152)], two = ledger({ arms: [arm(hs)], now: end(hs), fixes: [fix] }), first = two.find(f => !f.open), again = two.find(f => f.open);
  assert.equal(two.length, 2); assert.equal(first.id, id); assert.equal(findFinding(two, 'R1:grip-time:20270108'), first, 'a day while it lasted');
  assert.equal(findFinding(two, 'R1:grip-time:20270106'), first, 'the day before it began');
  assert.equal(findFinding(two, 'R1:grip-time:20270201'), again); assert.equal(findFinding(two, 'R1:Grip time'), again);
});

test('machines are judged day by day and are not priced', () => {
  const day = (i, level) => ({ at: T0 + i * DAY, findings: [{ check: 'Alarms', level, detail: 'Pallet dispenser empty (5)' }, { check: 'Service', level: 'watch', detail: 'due' }] });
  const days = ['ok', 'watch', 'watch', 'ok', 'ok', 'ok', 'act'].map((l, i) => day(i, l));
  const p = dailyProblems(days, T0 + 6.5 * DAY);
  assert.equal(p.length, 2, 'service coming due is upkeep, not a finding'); assert.equal(p[0].open, false); assert.equal(p[0].days, 2); assert.equal(p[1].last, T0 + 6.5 * DAY);
  const [f] = ledger({ others: [{ id: 'm:pal', name: 'Palletiser', kind: 'machine', days }], now: T0 + 6.5 * DAY, eurPerPart: 10 });
  assert.equal(f.value.estimated, null); assert.equal(f.sure, 'early');
  assert.match(textFor('Drive motor current', { detail: '3.46 A against 2.63 A at baseline (+31%). Check the belt tension.' }).next, /^Check the belt tension/);
});

test('the trial counts findings that are backed, useful and distinct', () => {
  const hs = [...story().slice(0, 152), ...span(10, { level: 'act', cycle: 66 }, 152)], list = ledger({ arms: [arm(hs)], now: end(hs), fixes: [fix] });
  const c = trialCount(list);
  assert.equal(list.length, 2); assert.equal(c.count, 1, 'the same check on the same robot counts once'); assert.equal(c.findings[0].times, 2); assert.equal(c.needed, 3); assert.equal(c.met, false);
  const wrong = ledger({ arms: [arm(hs)], now: end(hs), stored: list.reduce((s, f) => answerFinding(s, f, { answer: 'wrong', cause: 'Slower on purpose', ...by }), []) });
  assert.equal(trialCount(wrong).count, 0);
  assert.equal(trialCount(ledger({ arms: [arm(story())], now: end(story()) })).count, 0, 'gone before anyone agreed');
  assert.equal(trialCount(list, ['R2']).count, 0, 'only the agreed robots');
  const linked = ledger({ arms: [arm(hs)], now: end(hs), fixes: [fix], stored: sameFinding([], list[0], list[1].id) });
  assert.equal(trialCount(linked).count, 1);
});

test('the list goes out as rows, and never grows past its limit', () => {
  const list = ledger({ arms: [arm(story())], now: end(story()), fixes: [fix], eurPerPart: 10 }), rows = ledgerRows(list);
  assert.equal(rows.length, 2); assert.equal(rows[0].length, rows[1].length);
  assert.equal(rows[1][rows[0].indexOf('Result')], 'Fixed, checked'); assert.equal(rows[1][rows[0].indexOf('Verified EUR')], 2400);
  const many = Array.from({ length: FINDINGS_MAX }, (_, i) => ({ id: `x${i}`, robot: 'R9', check: 'Cycle time', from: i }));
  assert.equal(answerFinding(many, list[0], { answer: 'right', ...by }).length, FINDINGS_MAX);
});

test('how sure it is depends on how many of the running hours showed it', () => {
  assert.equal(sureness({ hours: 24, judged: 40, act: 0 }), 'clear');
  assert.equal(sureness({ hours: 24, judged: 100, act: 0 }), 'early');
  assert.equal(sureness({ hours: 8, judged: 20, act: 0 }), 'likely');
  assert.equal(sureness({ hours: 8, judged: 100, act: 8 }), 'clear');
  assert.equal(sureness({ stops: [1, 2, 3] }), 'likely');
});

test('a link in the floor\'s own words finds the record of a blocked machine', () => {
  const f = { id: 'm:conv:blocked:20261220', subject: 'm:conv', check: 'Blocked', open: true, from: 1 };
  assert.equal(findFinding([f], 'm:conv:Blocked by the next machine'), f);
  assert.equal(findFinding([f], 'm:conv:Blocked'), f);
});

test('a finding asks for one thing at a time, and says of whom', () => {
  const hs = story().slice(0, 102), issue = 'R1:Grip time', next = (o, h = hs) => nextOf(one(h, o));
  assert.deepEqual(next(), { who: 'you', do: 'answer', text: 'Say if it is a real problem' });
  const said = answerFinding([], one(hs), { answer: 'right', ...by });
  assert.deepEqual(next({ stored: said }), { who: 'you', do: 'approve', text: 'Approve the repair' });
  const work = addTask([], { title: 'Check the gripper', owner: 'Maintenance', due: '2027-01-11', issue }, by);
  assert.deepEqual(next({ work }), { who: 'them', do: 'record', text: 'Record the repair', owner: 'Maintenance', due: '2027-01-11' });
  assert.deepEqual(next({ fixes: [fix] }, story().slice(0, 112)), { who: 'halberd', do: null, text: 'Halberd reads 14 more running hours' });
  assert.deepEqual(next({ fixes: [fix] }, [...hs, ...span(60, { level: 'act', cycle: 66 }, 102)]), { who: 'you', do: 'again', text: 'Decide again: it is still there' });
  assert.equal(next({ fixes: [fix] }, story()), null, 'a repair that held asks for nothing');
  assert.equal(next({ stored: leaveFinding([], one(hs), { why: 'New gripper comes in March', ...by }) }), null);
});

test('a repair recorded with its task closed says what was done, once', () => {
  const issue = 'R1:Grip time', work = addTask([], { title: 'Check the gripper', issue }, by);
  const f = one(story(), { work: closeTask(work, work[0].id, { by: 'Maintenance', now: repairAt }), fixes: [{ ...fix, task: work[0].id }] });
  assert.equal(f.repairs.length, 1); assert.equal(f.steps.done.what, 'Replaced a part'); assert.equal(f.steps.done.note, 'New regulator');
  // Done in the morning, written down in the evening: the task closes later than the repair, and it is still one repair.
  const later = one(story(), { work: closeTask(work, work[0].id, { by: 'Maintenance', now: repairAt + 9 * HOUR }), fixes: [{ ...fix, task: work[0].id }] });
  assert.equal(later.repairs.length, 1); assert.equal(later.steps.done.at, repairAt);
});

test('a machine\'s repair is kept with what was done, and its task is found by the name the floor uses', () => {
  const day = (i, level) => ({ at: T0 + i * DAY, findings: [{ check: 'Blocked', level, detail: 'For 12% of the time' }] });
  const days = [...Array.from({ length: 4 }, (_, i) => day(i, 'ok')), ...Array.from({ length: 5 }, (_, i) => day(4 + i, 'watch')), ...Array.from({ length: 4 }, (_, i) => day(9 + i, 'ok'))];
  const others = d => [{ id: 'm:conv', name: 'Conveyor', kind: 'machine', days: d }], at = T0 + 9 * DAY - 6 * HOUR;
  const asked = addTask([], { title: 'Clear the outfeed', owner: 'Cell lead', issue: 'm:conv:Blocked by the next machine' }, { by: 'You', now: T0 + 8 * DAY });
  assert.equal(ledger({ others: others(days.slice(0, 9)), work: asked, now: T0 + 9 * DAY })[0].state, 'approved');
  const f = ledger({ others: others(days), fixes: [{ serial: 'm:conv', checks: ['Blocked'], l: 'watch', what: 'Adjusted or reset', note: 'Belt height', by: 'Cell lead', at }], now: T0 + 13 * DAY })[0];
  assert.equal(f.state, 'fixed'); assert.equal(f.steps.done.what, 'Adjusted or reset'); assert.equal(f.steps.checked.status, 'fixed');
});

test('a machine\'s repair belongs to the problem it came after, not to the one before it', () => {
  const lv = [...'ooooWWWoooWWW'].map((c, i) => ({ at: T0 + i * DAY, findings: [{ check: 'Alarms', level: c === 'W' ? 'watch' : 'ok', detail: '' }] }));
  const at = T0 + 12.5 * DAY, list = ledger({ others: [{ id: 'm:pal', name: 'Palletiser', kind: 'machine', days: lv }], fixes: [{ serial: 'm:pal', checks: ['Alarms'], l: 'watch', what: 'Cleaned', by: 'Ana', at }], now: T0 + 13 * DAY });
  assert.deepEqual(list.map(f => [f.state, f.repairs.length]), [['checking', 1], ['gone', 0]]);
});

test('after a repair that did not hold, approving another one asks for the work again', () => {
  const issue = 'R1:Grip time', hs = [...story().slice(0, 102), ...span(60, { level: 'act', cycle: 66 }, 102)];
  let work = addTask([], { title: 'Check the gripper', owner: 'Maintenance', issue }, by);
  work = closeTask(work, work[0].id, { by: 'Maintenance', now: repairAt });
  assert.equal(one(hs, { work, fixes: [{ ...fix, task: work[0].id }] }).state, 'still');
  work = addTask(work, { title: 'Replace the gripper', owner: 'Integrator', issue }, { by: 'Plant manager', now: end(hs) - HOUR });
  const f = one(hs, { work, fixes: [{ ...fix, task: work[1].id }] });
  assert.equal(f.state, 'approved'); assert.equal(f.steps.approved.owner, 'Integrator'); assert.equal(f.repairs.length, 1, 'the first repair stays on the record');
  assert.equal(nextOf(f).do, 'record');
});

// ---- Findings someone answered, read later than the readings they were seen in are held -------------------------------------------
const stopAt = (h, joint = 'Elbow') => ({ at: T0 + h * HOUR + 600, kind: 'Protective stop', seconds: 30, signs: [{ kind: 'current', joint }], id: `s${h}` });
const D = d => d * 24;
// The robot's hours up to day `d`, the stops of the last 14 days, and an hour's own list of its stops (kind and time, no sign).
const later = (stored, d, { stops = [], fixes = [], work = [], hours = span(D(d)), days = 14 } = {}) => { const now = T0 + D(d) * HOUR, since = now - days * DAY;
  const hs = hours.map(h => { const from = Date.parse(h.periodFrom) / 1000, mine = stops.filter(s => s.at >= from && s.at < from + HOUR); return mine.length ? { ...h, summary: { ...h.summary, stops: mine.map(s => ({ at: s.at, kind: s.kind })) } } : h; });
  return ledger({ arms: [arm(hs, { stories: stops.filter(s => s.at >= since), stopsSince: since })], now, stored, fixes, work, eurPerPart: 10 }); };
const three = [stopAt(D(4)), stopAt(D(5)), stopAt(D(6))];
const answered = later([], 7, { stops: three }), keptAnswer = answerFinding([], answered[0], { answer: 'right', cause: 'Fixture loose', by: 'Ann', now: T0 + D(7) * HOUR }, answered);
const tightened = { serial: 'R1', checks: ['Safety stops'], l: 'act', at: T0 + D(8) * HOUR, what: 'Fixture tightened', by: 'Ben' };

test('a repair of repeated stops that held stays held once the stops are no longer read', () => {
  assert.equal(answered[0].state, 'new');
  for (const d of [12, 18, 24, 40]) { const [f] = later(keptAnswer, d, { stops: three, fixes: [tightened] }); assert.deepEqual([d, f.state, f.open, f.result.status], [d, 'fixed', false, 'fixed']); assert.equal(f.steps.done.what, 'Fixture tightened'); }
  // Before enough running it is being checked, at any age.
  assert.equal(later(keptAnswer, 9, { stops: three, fixes: [tightened] })[0].state, 'checking');
});

test('a stop after the repair whose sign is no longer held is not taken for a good sign or a bad one', () => {
  const other = [...three, stopAt(D(9), 'Base')], [f] = later(keptAnswer, 24, { stops: other, fixes: [tightened] });
  assert.equal(f.state, 'fixed'); assert.equal(f.result.unread, true, 'judged on the days whose stops are held');
  const [few] = later(keptAnswer, 24, { stops: other, fixes: [tightened], days: 1 });
  assert.equal(few.state, 'checking'); assert.equal(few.open, true); assert.ok(few.result.need > 0);
});

test('a confirmed problem nobody repaired keeps its state while too little is held to judge it', () => {
  // The robot has hardly run since: the stops are gone from what is held, and nothing shows it back to normal.
  const idle = [...span(D(6) + 2), ...span(10, {}, D(29))], [f] = later(keptAnswer, 30, { stops: three, hours: idle });
  assert.deepEqual([f.state, f.open, f.old, f.waits.held], ['confirmed', true, true, false]); assert.equal(nextOf(f).do, 'approve');
  assert.match(waitsLine(f, () => 'x'), /^The readings it was seen in are no longer held\. Halberd needs about 13 more running hours/);
  const issue = 'R1:Safety stops', work = addTask([], { title: 'Tighten it', owner: 'Ben', issue }, { by: 'Ann', now: T0 + D(7) * HOUR });
  assert.equal(later(keptAnswer, 30, { stops: three, hours: idle, work })[0].state, 'approved');
  assert.equal(totals([f]).open, 1);
  // Two weeks of running without another: the same rule that closes one that is still read.
  const [gone] = later(keptAnswer, 24, { stops: three }); assert.deepEqual([gone.state, gone.open, gone.waits], ['gone', false, null]);
  assert.equal(later(keptAnswer, 14, { stops: three })[0].state, 'gone');
});

test('stops that go on after the answer are the same finding, with its answer and its repair', () => {
  const on = Array.from({ length: 21 }, (_, i) => stopAt(D(4 + i))), list = later(keptAnswer, 24, { stops: on });
  assert.equal(list.length, 1); assert.deepEqual([list[0].state, list[0].from, list[0].id], ['confirmed', answered[0].from, answered[0].id]);
  const [f] = later(keptAnswer, 24, { stops: on, fixes: [tightened] });
  assert.equal(f.state, 'still'); assert.equal(f.steps.done.what, 'Fixture tightened');
  // Quiet for ten days in between: that is another one, and the repair didn't last.
  const again = later(keptAnswer, 24, { stops: [...three, stopAt(D(19)), stopAt(D(20)), stopAt(D(21))], fixes: [tightened] });
  assert.deepEqual(again.map(x => x.state).sort(), ['back', 'new']);
});

test('a finding whose hours are all still held is judged by them, never called unknown', () => {
  const [f] = ledger({ arms: [arm(story().slice(0, 102))], now: T0 + 102 * HOUR }), stored = answerFinding([], f, { answer: 'right', ...by });
  // The same record on hours that no longer add up to a finding: flagged twice, then normal.
  const thin = n => [...span(100), ...span(2, { level: 'watch' }, 100), ...span(n, {}, 102)];
  const [ok] = ledger({ arms: [arm(thin(30))], now: T0 + 132 * HOUR, stored }); assert.deepEqual([ok.state, ok.old], ['gone', true]);
  const [wait] = ledger({ arms: [arm(thin(5))], now: T0 + 107 * HOUR, stored }); assert.deepEqual([wait.state, wait.open, wait.waits.held, wait.waits.need], ['confirmed', true, true, 19]);
  assert.match(waitsLine(wait, () => '8 Jan'), /have not shown it, but there are too few to call it normal\. Halberd needs about 19 more running hours/);
});

test('time producing, judged a week at a time, goes back to normal with the week', () => {
  const low = Array.from({ length: 48 }, (_, i) => hour(D(7) + i, { share: 0.6, check: 'Time producing', level: 'act' })), base = { cycleSeconds: 60, productiveShare: 0.95 };
  const first = [...span(D(7), { share: 0.95 }), ...low], [f] = ledger({ arms: [arm(first, { base, weekly: [{ check: 'Time producing', level: 'watch', detail: 'Program running 85% of powered time' }] })], now: end(first) });
  const stored = answerFinding([], f, { answer: 'right', ...by }), on = [...first, ...span(D(12), { share: 0.95 }, D(9))];
  const [g] = ledger({ arms: [arm(on, { base, weekly: [{ check: 'Time producing', level: 'ok', detail: '' }] })], now: end(on), stored });
  assert.equal(g.check, 'Time producing'); assert.deepEqual([g.state, g.waits], ['gone', null]);
});

test('an answer taken back opens a finding again, also when its readings are gone', () => {
  const [f] = later(keptAnswer, 7, { stops: three }), left = leaveFinding(keptAnswer, f, { why: 'New fixture in March', ...by }), at7 = later(left, 7, { stops: three });
  assert.equal(at7[0].state, 'left');
  const idle = [...span(D(6) + 2), ...span(10, {}, D(29))], [o] = later(reopenFinding(left, at7[0]), 30, { stops: three, hours: idle });
  assert.equal(o.state, 'confirmed');
});

test('an open finding the week no longer flags goes on being named, and one being checked or closed is not', () => {
  const idle = [...span(D(6) + 2), ...span(10, {}, D(29))], list = later(keptAnswer, 30, { stops: three, hours: idle }), [k] = keptOpen(list, () => 'x');
  assert.deepEqual([k.id, k.subject, k.sev, k.says], ['R1:Safety stops', 'R1', 'crit', list[0].title]); assert.match(k.fact, /no longer held/);
  assert.equal(findFinding(list, k.id), list[0], 'its link opens it');
  assert.deepEqual(keptOpen(later(keptAnswer, 9, { stops: three, fixes: [tightened] }), () => 'x'), []); assert.deepEqual(keptOpen(later(keptAnswer, 24, { stops: three }), () => 'x'), []);
});

test('a repair is said to have come back wherever repairs are listed, and only then', () => {
  assert.equal(repairCameBack(later(keptAnswer, 24, { stops: three, fixes: [tightened] }), tightened), false);
  assert.equal(repairCameBack(later(keptAnswer, 24, { stops: [...three, stopAt(D(19)), stopAt(D(20)), stopAt(D(21))], fixes: [tightened] }), tightened), 'back');
});

test('every state a finding can have has a panel on its page and a name on the trial scorecard', async () => {
  const { readFileSync } = await import('node:fs'), { STATE } = await import('../site/app/trial.js'), src = readFileSync(new URL('../site/app/findings-page.js', import.meta.url), 'utf8'), act = src.slice(src.indexOf('const ACT = {'), src.indexOf('const SHARES'));
  for (const k of Object.keys(STATES)) { assert.match(act, new RegExp(`^  ${k}: `, 'm'), `no panel for ${k}`); assert.ok(STATE[k], `no name for ${k}`); }
});

test('stops with another sign are another problem: neither one is the other come back', () => {
  const list = later(keptAnswer, 24, { stops: [...three, stopAt(D(19), 'Base'), stopAt(D(20), 'Base'), stopAt(D(21), 'Base')], fixes: [tightened] });
  assert.deepEqual(list.map(f => f.state).sort(), ['fixed', 'new']); assert.ok(list.every(f => !f.before && !f.after && !f.returned));
});

test('the week after a repair still averages in the days before it, and that is not a second finding', () => {
  // Flagged for 60 hours, repaired, then two days at normal: this week's check still flags it.
  const hs = [...span(100), ...span(60, { level: 'act' }, 100), ...span(48, {}, 160)], weekly = [{ check: 'Grip time', level: 'watch', detail: 'x' }], fix = { serial: 'R1', checks: ['Grip time'], l: 'act', at: T0 + 160 * HOUR, what: 'Greased', by: 'Ben' };
  const run = o => ledger({ arms: [arm(hs, { weekly })], now: end(hs), ...o }), [f, ...rest] = run({ fixes: [fix] });
  assert.deepEqual([f.state, f.lag, f.steps.done.what, rest.length], ['fixed', true, 'Greased', 0]);
  const first = ledger({ arms: [arm(hs.slice(0, 160))], now: T0 + 160 * HOUR }), stored = answerFinding([], first[0], { answer: 'right', ...by });
  assert.deepEqual(run({ stored }).map(x => [x.state, x.lag]), [['gone', true]]);
  // Nobody has answered: the same one record, and lag doesn't take it off the floor and out of the inbox, which go on asking.
  assert.deepEqual(run({}).map(x => [x.state, x.lag]), [['gone', false]]);
});

// ---- When it came back, and when it only might have ---------------------------------------------------------------------------------
const signless = (h, k) => ({ at: T0 + h * HOUR + 600 * (k + 1), kind: 'Safeguard stop', seconds: 30, signs: [], id: `n${h}.${k}` });
const manyStops = [{ check: 'Safety stops', level: 'watch', detail: '3 safeguard stops' }];

test('stops with no shared sign are not the repaired ones come back, nor joined to them', () => {
  // The elbow stops of days 4 to 6, repaired on day 8 and held; from day 18 stops nobody can tell the cause of.
  const stops = [...three, ...[18, 19, 20].flatMap(d => [0, 1, 2].map(k => signless(D(d), k)))], hours = span(D(21)).map((h, i) => (i >= D(18) && i % 24 === 0 ? { ...h, findings: manyStops } : h)), now = T0 + D(21) * HOUR;
  const at = (stored, fixes) => ledger({ arms: [arm(hours, { stories: stops, weekly: manyStops })], now, stored, fixes, eurPerPart: 10 });
  const list = at(keptAnswer, [tightened]), elbow = list.find(f => f.cause), other = list.find(f => !f.cause);
  assert.deepEqual([list.length, elbow.state, elbow.returned, elbow.after, other.state, other.before], [2, 'fixed', null, null, 'new', null]);
  assert.equal(repairCameBack(list, tightened), false);
  // An answer about the elbow is not one about stops with no sign known, also while nothing showed the elbow back to normal.
  const idle = [...span(D(6) + 2), ...span(10, {}, D(29))].map((h, i, a) => (i >= a.length - 3 ? { ...h, findings: manyStops } : h));
  const apart = ledger({ arms: [arm(idle, { stories: stops.filter(s => !s.signs.length), stopsSince: T0 + D(16) * HOUR, weekly: manyStops })], now: T0 + D(30) * HOUR, stored: keptAnswer });
  assert.deepEqual(apart.map(f => [f.state, !!f.cause]).sort(), [['confirmed', true], ['new', false]]);
});

test('stops with no sign known, seen again after a repair: neither come back nor held', () => {
  const bad = i => (i >= D(4) && i < D(5)) || i >= D(8) - 4, hours = span(D(8)).map((h, i) => (bad(i) ? { ...h, findings: manyStops, summary: { ...h.summary, stops: [0, 1, 2].map(k => ({ at: T0 + i * HOUR + k * 600, kind: 'Safeguard stop' })) } } : h));
  const fixed = { ...tightened, at: T0 + D(5) * HOUR }, [f] = ledger({ arms: [arm(hours, { weekly: manyStops })], now: T0 + D(8) * HOUR, fixes: [fixed] });
  assert.deepEqual([f.cause, f.result.status, f.state, f.returned, f.unsure.why], [null, 'fixed', 'still', null, 'sign']);
  assert.equal(repairCameBack([f], fixed), 'unsure');
});

// Slow on days 5 to 8, repaired on day 8; slow again from day 33.
const slowOn = (...spans) => d => span(D(d)).map((h, i) => (spans.some(([a, b]) => i >= D(a) && i < D(b)) ? hour(i, { level: 'act', cycle: 66 }) : h));
const greased = { serial: 'R1', checks: ['Grip time'], l: 'act', at: T0 + D(8) * HOUR, what: 'Greased', by: 'Ben' };
test('a repair that held stays held once the later finding is called not a problem, at any age', () => {
  const hours = slowOn([5, 8], [33, 35]), at = (d, stored, from = 0) => ledger({ arms: [arm(hours(d).slice(D(from)))], now: T0 + D(d) * HOUR, stored, fixes: [greased], eurPerPart: 10 }), first = l => l.find(f => f.from < T0 + D(10) * HOUR), second = l => l.find(f => f !== first(l));
  const l1 = at(35, []); assert.equal(first(l1).state, 'back');
  const s1 = answerFinding([], first(l1), { answer: 'right', ...by }, l1); assert.equal(s1[0].snap.back, second(l1).from);
  // Rejected: the first one held, and the copy kept with it says so too, so it can't go stale.
  const l2 = at(35, s1), s2 = answerFinding(s1, second(l2), { answer: 'wrong', cause: 'New part, slower on purpose', ...by }, l2), kept = s2.find(x => x.id === first(l2).id);
  assert.deepEqual([first(at(35, s2)).state, kept.snap.back, kept.snap.state], ['fixed', undefined, 'fixed']);
  for (const list of [s2, s2.map(x => (x === kept ? s1[0] : x))]) { const f = first(at(60, list, 18)); assert.deepEqual([f.old, f.state, f.returned, f.value.verified.parts > 0], [true, 'fixed', null, true]); }
  assert.equal(first(at(80, [kept], 38)).state, 'fixed', 'also when the later record and its readings are gone');
  // Rejected when the first one's readings had gone already; and taken back, it is what came back again.
  const l3 = at(60, s1, 18), s3 = answerFinding(s1, second(l3), { answer: 'wrong', cause: 'x', ...by }, l3), l4 = at(60, s3, 18);
  assert.equal(first(l3).state, 'back'); assert.equal(s3.find(x => x.id === kept.id).snap.back, undefined); assert.equal(first(l4).state, 'fixed');
  const s5 = reopenFinding(s3, second(l4), l4); assert.equal(s5.find(x => x.id === kept.id).snap.back, second(l4).from); assert.equal(first(at(60, s5, 18)).state, 'back');
});

test('a new problem joins an old finding only when the hours held reach back to when that one was last seen', () => {
  const old = [{ id: 'R1:grip-time:20260301', robot: 'R1', check: 'Grip time', from: T0 - 280 * DAY, answer: 'right', by: 'Ann', at: T0 - 279 * DAY, cause: 'Worn cam', snap: { last: T0 - 275 * DAY, state: 'confirmed', parts: 100 } }];
  for (const d of [46, 47, 48, 60]) {
    const list = ledger({ arms: [arm(slowOn([5, 99])(d).slice(D(d - 42)))], now: T0 + D(d) * HOUR, stored: old }), now = list.find(f => f.seen);
    assert.deepEqual([d, list.length, now.state, now.stored, now.from >= T0 + D(5) * HOUR], [d, 2, 'new', null, true]);
    if (d > 46) { const o = list.find(f => f.old); assert.equal(o.last, T0 - 275 * DAY, 'the new readings are not the old one\'s'); assert.equal(waitsLine(o, () => 'x'), 'The readings it was seen in are no longer held. It was found again later, as a finding of its own.'); }
  }
  // Held from before it was last seen, with too little running between to call it normal: still one finding.
  const near = [{ ...old[0], from: T0 + D(1) * HOUR, id: 'R1:grip-time:20270105', snap: { last: T0 + D(2) * HOUR, state: 'confirmed' } }], thin = [...span(D(2)), ...span(40, { level: 'act' }, D(9))];
  const one = ledger({ arms: [arm(thin)], now: T0 + D(11) * HOUR, stored: near }); assert.deepEqual(one.map(f => [f.id, f.state]), [['R1:grip-time:20270105', 'confirmed']]);
});
test('an old task reopened and closed with a repair does not approve a problem that began after it was approved', () => {
  const hours = [...story(), ...span(30, { level: 'act', cycle: 66 }, 162)], then = T0 - 30 * DAY;
  // Approved a month ago for an earlier trouble, reopened and closed while this one runs.
  const work = [{ id: 'old', issue: 'R1:Grip time', title: 'x', by: 'Ann', at: then, state: 'done', closedBy: 'Bo', closedAt: end(hours) - HOUR }];
  assert.equal(one(hours, { work }).steps.approved, null);
});
test('an approval given before the readings held now still counts where nothing since shows the problem ended', () => {
  const issue = 'R1:Grip time', hours = [...span(96, { level: 'act', cycle: 66 })];
  const yes = { id: 'w', issue, title: 'x', by: 'Ann', at: T0 - 3 * DAY, state: 'open' };
  const f = ledger({ arms: [{ id: 'R1', name: 'R1', hours, events: [], weekly: [], base: { cycleSeconds: 60 } }], work: [yes], now: end(hours) }).find(x => x.check === 'Grip time');
  assert.deepEqual([f?.cut, f?.steps.approved?.by], [true, 'Ann']);
});

test('a problem only the week\'s check flags keeps its yes day after day, and asks again once it has gone and come back', () => {
  const issue = 'R1:Grip time', DAYS = 46;
  // Ten normal days, then one hour in five flagged: never enough for a run of its own. Ten normal days from day 25.
  const bad = i => i % 5 === 0 && (i >= 240 && i < 600 || i >= 840);
  const all = Array.from({ length: DAYS * 24 }, (_, i) => hour(i, bad(i) ? { level: 'watch', cycle: 66 } : {}));
  const task = { id: 'w', issue, title: 'x', by: 'Ann', at: T0 + 11 * DAY, owner: 'Bo', state: 'open' };
  const on = day => {
    const hours = all.slice(0, day * 24), now = end(hours), week = hours.slice(-7 * 24).some((h, k) => bad(hours.length - Math.min(hours.length, 7 * 24) + k));
    const list = ledger({ arms: [arm(hours, { weekly: week ? [{ check: 'Grip time', level: 'watch', detail: 'slow' }] : [] })], work: [task], now });
    const open = list.find(f => f.open && f.check === 'Grip time');
    return [day, open?.state, currentWork(list, [task]).length];
  };
  for (let day = 12; day <= 25; day++) assert.deepEqual(on(day), [day, 'approved', 1]);
  for (let day = 36; day <= 45; day++) assert.deepEqual(on(day), [day, 'new', 0]);
});
test('a problem flagged now and then that turns into one flagged all the time keeps its yes and its repair', () => {
  // One hour in eight from day 10, every hour from day 20: at no point 24 normal hours in a row. A real return, after ten normal days, asks again.
  const issue = 'R1:Grip time', make = bad => Array.from({ length: 30 * 24 }, (_, i) => hour(i, bad(i) ? { level: 'watch', cycle: 66 } : {}));
  const task = { id: 'w', issue, title: 'x', by: 'Ann', at: T0 + 10.8 * DAY, owner: 'Bo', state: 'open' }, weekly = [{ check: 'Grip time', level: 'watch', detail: 'slow' }];
  const on = (all, day) => { const hours = all.slice(0, day * 24), list = ledger({ arms: [arm(hours, { weekly })], work: [task], now: end(hours) }).filter(f => f.open); return list.map(f => [f.state, !!f.loose, currentWork(list, [task]).length]); };
  const worse = make(i => i >= 480 || i >= 240 && i % 8 === 0), back = make(i => i >= 480 || i >= 240 && i < 300);
  assert.deepEqual(on(worse, 19), [['approved', true, 1]]);
  for (const day of [20.5, 22, 29]) assert.deepEqual(on(worse, day), [['approved', false, 1]], `day ${day}`);
  assert.deepEqual(on(back, 22), [['new', false, 0]]);
});
test('a repair keeps the task it closed', () => { assert.equal(one(story(), { fixes: [{ ...fix, task: 'w1' }] }).repairs[0].task, 'w1'); });
