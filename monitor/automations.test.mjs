import test from 'node:test';
import assert from 'node:assert/strict';
import { ruleProblems, rulesProblems, describeRule, fireRules, inWindow, checkMatches, TEMPLATES, newRuleId, ACTIONS } from './automations.mjs';

const T0 = Date.parse('2026-12-09T00:00:00Z') / 1000, H = 3600;
const rule = (o = {}) => ({ id: 'abcd1234', name: 'Night stops', on: true, when: { type: 'check', check: 'Safety stops', level: 'act' }, if: {}, then: [{ type: 'chat' }], ...o });

test('rules are checked before they are saved', () => {
  assert.deepEqual(ruleProblems(rule()), []);
  for (const t of TEMPLATES) assert.deepEqual(ruleProblems({ id: newRuleId(), ...t }), [], t.name);
  assert.match(ruleProblems(rule({ name: '' })).join(), /name/);
  assert.match(ruleProblems(rule({ then: [] })).join(), /at least one/);
  // Chat, work orders and email go out from the database, which only sees checks.
  assert.match(ruleProblems(rule({ when: { type: 'job' } })).join(), /Post to team chat works only when a check/);
  assert.match(ruleProblems(rule({ if: { from: 22 } })).join(), /both ends/);
  assert.match(ruleProblems(rule({ when: { type: 'job' }, if: { robots: ['1'] }, then: [{ type: 'todo' }] })).join(), /some robots/);
  assert.match(ruleProblems(rule({ then: [{ type: 'start robot' }] })).join(), /not known/);
  assert.match(rulesProblems([rule(), rule()]).join(), /share an id/);
  assert.match(rulesProblems(Array.from({ length: 21 }, (_, i) => rule({ id: `rule${String(i).padStart(4, '0')}` }))).join(), /At most 20/);
  // No action can reach a robot.
  for (const k of Object.keys(ACTIONS)) assert.doesNotMatch(k + ACTIONS[k].label, /robot|start|stop|move|speed/i);
});

test('each rule reads as one sentence', () => {
  assert.equal(describeRule(rule({ if: { robots: ['1', '2'], from: 22, to: 6 }, then: [{ type: 'chat' }, { type: 'todo', who: 'Aoife' }] }), { nameOf: s => `Cell ${s}` }),
    'When the Safety stops check reaches Act now, if it is on Cell 1 and Cell 2 and it is between 22:00 and 06:00, then post to team chat and add a to-do for Aoife.');
  assert.equal(describeRule({ when: { type: 'service', days: 0 }, then: [{ type: 'todo' }] }), "When a robot's service is overdue, then add a to-do.");
});

test('time windows may run past midnight; joint current covers each joint', () => {
  assert.ok(inWindow(23, 22, 6) && inWindow(2, 22, 6) && !inWindow(12, 22, 6) && inWindow(9, 8, 17) && !inWindow(17, 8, 17));
  assert.ok(checkMatches('Joint current', 'Elbow joint current') && !checkMatches('Joint current', 'Joint temperature') && checkMatches('Any check', 'Grip time'));
});

test('rules fire once per subject and day, only inside their conditions', () => {
  const hour = (h, level, check = 'Safety stops') => ({ periodFrom: new Date((T0 + h * H) * 1000).toISOString(), findings: [{ check, level, detail: 'x' }] });
  const robots = [
    { serial: '1', name: 'Cell 1', hours: [hour(1, 'act'), hour(2, 'act'), hour(12, 'act'), hour(30, 'watch')], stops: Array.from({ length: 12 }, (_, i) => ({ at: T0 + 8 * H + i * 60 })) },
    { serial: '2', name: 'Cell 2', hours: [hour(3, 'act', 'Elbow joint current')], stops: [{ at: T0 + 9 * H }] },
  ];
  const ctx = { robots, tz: 'UTC', now: T0 + 2 * 86400, from: T0 - 86400,
    jobs: [{ job: { id: 'j1', name: 'Valves' }, p: { status: 'behind', left: 1200 } }, { job: { id: 'j2', name: 'Caps' }, p: { status: 'on track' } }],
    service: [{ serial: '1', name: 'Cell 1', dueAt: T0 + 3 * 86400 }, { serial: '2', name: 'Cell 2', dueAt: T0 + 40 * 86400 }],
    signoffs: [{ key: 's1', at: T0 + 14 * H, shift: 'Day', good: 900, scrap: 10, counted: 1000 }, { key: 's2', at: T0 + 22 * H, shift: 'Late', good: 990, scrap: 0, counted: 1000 }] };
  const night = fireRules([rule({ if: { from: 22, to: 6 } })], ctx);
  assert.equal(night.length, 1, 'hours 1 and 2 are one day; hour 12 is outside the window; Cell 2 is another check');
  assert.equal(night[0].subject, 'robot:1');
  assert.equal(night[0].server, true);
  assert.equal(fireRules([rule({ when: { type: 'check', check: 'Any check', level: 'watch' } })], ctx).length, 3, 'Cell 1 on two days, Cell 2 once');
  assert.equal(fireRules([rule({ if: { robots: ['2'] } })], ctx).length, 0);
  assert.equal(fireRules([rule({ on: false })], ctx).length, 0);
  const stops = fireRules([rule({ when: { type: 'stops', count: 10 }, then: [{ type: 'todo' }] })], ctx);
  assert.deepEqual(stops.map(f => f.title), ['Cell 1 stopped 12 times in a day']);
  assert.deepEqual(fireRules([rule({ when: { type: 'job' }, then: [{ type: 'todo' }] })], ctx).map(f => f.subject), ['job:j1']);
  assert.deepEqual(fireRules([rule({ when: { type: 'service', days: 7 }, then: [{ type: 'todo' }] })], ctx).map(f => f.title), ['Cell 1: service due']);
  assert.deepEqual(fireRules([rule({ when: { type: 'shift', pct: 5 }, then: [{ type: 'note' }] })], ctx).map(f => f.title), ["Day shift count 9% off Halberd's"]);
  // Nothing from outside the window asked for.
  assert.equal(fireRules([rule()], { ...ctx, from: T0 + 86400 }).length, 0);
});
