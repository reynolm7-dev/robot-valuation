import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, taskStats, canDo, demoQueue } from './planner.mjs';
import { MIXED_FLEET } from './fleet.mjs';

const now = 1_000_000;
const log = [
  ...Array.from({ length: 10 }, () => ({ id: 'H-1', task: 'Fit brackets', sec: 80, ok: true })),
  ...Array.from({ length: 10 }, (_, i) => ({ id: 'H-2', task: 'Fit brackets', sec: 70, ok: i > 3 })),   // quicker, fails 4 in 10
  ...Array.from({ length: 5 }, () => ({ id: 'A-1', task: 'Deliver parts to Assembly 1', sec: 240, ok: true })),
];
const robots = [
  { id: 'H-1', kind: 'humanoid', status: 'Working', level: 'ok', battery: 80, area: 'Assembly 1', runtimeH: 5 },
  { id: 'H-2', kind: 'humanoid', status: 'Idle', level: 'ok', battery: 80, area: 'Assembly 1', runtimeH: 5 },
  { id: 'A-1', kind: 'amr', status: 'Working', level: 'ok', battery: 50, area: 'Stores', runtimeH: 10 },
  { id: 'H-9', kind: 'humanoid', status: 'Fault', level: 'ok', battery: 90, area: 'Assembly 1', runtimeH: 5 },
];

test('who can do what', () => {
  assert.ok(canDo({ kind: 'amr' }, { type: 'Deliver parts to Assembly 1' }));
  assert.ok(!canDo({ kind: 'amr' }, { type: 'Fit brackets' }));
  assert.ok(canDo({ kind: 'humanoid' }, { type: 'Move totes' }));
  assert.ok(!canDo({ kind: 'arm' }, { type: 'Move totes' }));
});

test('each task goes to the robot that would finish it first, counting failures; faults are left out', () => {
  const stats = taskStats(log);
  assert.equal(stats.robots['H-2'].success, 0.6);
  const { plan, out, left } = allocate([{ id: 'T-1', type: 'Fit brackets', area: 'Assembly 1', priority: 'Normal', due: now }], robots, { stats, now });
  // H-2 is quicker (70 s) but fails 40%: 70 / 0.6 > 80 / 1, so H-1 gets it.
  assert.equal(plan[0].robot, 'H-1');
  assert.equal(plan[0].end, now + 80);
  assert.deepEqual(out, [{ id: 'H-9', why: 'fault' }]);
  assert.equal(left.length, 0);
});

test('high priority first, a busy robot queues, a low battery charges first, nothing left unexplained', () => {
  const stats = taskStats(log);
  const q = [
    { id: 'T-2', type: 'Deliver parts to Assembly 1', area: 'Assembly 1', priority: 'Low', due: now },
    { id: 'T-3', type: 'Deliver parts to Assembly 1', area: 'Assembly 1', priority: 'High', due: now + 600 },
    { id: 'T-4', type: 'Weld frame', area: 'Assembly 1', priority: 'Normal', due: now },
  ];
  const { plan, left } = allocate(q, [{ ...robots[2], battery: 18.5, busyS: 60 }], { stats, now });
  assert.equal(plan[0].task.id, 'T-3');                         // High before Low, whatever the due time
  assert.ok(plan[0].reasons.some(r => /Charges first/.test(r))); // 18.5% would drop under 18%
  assert.ok(plan[0].start > now + 60);                          // after its current task and the charge
  assert.ok(plan[1].start >= plan[0].end);                      // one task at a time
  assert.deepEqual(left.map(x => x.task.id), ['T-4']);          // no robot has a record of welding
});

test('the demo queue is the same every time and only asks for the fleet\'s own tasks', () => {
  const fleet = { robots: MIXED_FLEET };
  const a = demoQueue(fleet, { now, behind: ['Assembly 2'] }), b = demoQueue(fleet, { now, behind: ['Assembly 2'] });
  assert.deepEqual(a, b);
  assert.ok(a.every(t => MIXED_FLEET.some(R => R.task === t.type)));
  assert.ok(a.some(t => t.priority === 'High' && t.area === 'Assembly 2'));
});
