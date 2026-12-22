import test from 'node:test';
import assert from 'node:assert/strict';
import { ledger, totals, trialCount, ledgerRows, findFinding, findingId, answerFinding, leaveFinding, reopenFinding, worthFinding, creditFinding, sameFinding, dailyProblems, textFor, sureness, STATES, STEPS, FINDINGS_MAX } from './ledger.mjs';
import { addTask, closeTask } from './work.mjs';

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
  assert.deepEqual(list.map(f => f.state), ['new', 'fixed']);
  assert.equal(list[0].before, list[1].id); assert.equal(list[1].after, list[0].id);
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
