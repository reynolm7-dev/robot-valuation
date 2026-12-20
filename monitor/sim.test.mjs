import test from 'node:test';
import assert from 'node:assert/strict';
import { simState, applySim, rateFactor, orderFirst, describeAction, controlAdapter } from './sim.mjs';

const rows = [
  { id: 'A', status: 'Working', task: 'Fit brackets', level: 'ok', findings: [] },
  { id: 'B', status: 'Working', task: 'Move totes', level: 'ok', findings: [] },
];

test('no actions leaves the rows untouched', () => {
  assert.equal(applySim(rows, simState([])), rows);
});

test('stop shows Stopped, start brings it back', () => {
  const S1 = simState([{ type: 'stop', asset: 'A', at: 1 }]);
  assert.equal(applySim(rows, S1)[0].status, 'Stopped');
  assert.equal(applySim(rows, S1)[1].status, 'Working');
  const S2 = simState([{ type: 'stop', asset: 'A', at: 1 }, { type: 'start', asset: 'A', at: 2 }]);
  assert.equal(applySim(rows, S2)[0].status, 'Working');
});

test('out of service is stopped and says so', () => {
  const r = applySim(rows, simState([{ type: 'unavailable', asset: 'B', at: 1 }]))[1];
  assert.equal(r.status, 'Stopped');
  assert.match(r.task, /Out of service/);
});

test('assign and speed change the task line', () => {
  const r = applySim(rows, simState([{ type: 'assign', asset: 'A', task: 'Move totes', at: 1 }, { type: 'speed', asset: 'A', speed: 0.75, at: 2 }]))[0];
  assert.equal(r.task, 'Move totes at 75% speed');
});

test('a maintenance request adds a finding and raises ok to watch; closing removes it', () => {
  const S = simState([{ type: 'maintenance', asset: 'A', note: 'Gripper loose', at: 5, id: 'm1' }]);
  const r = applySim(rows, S)[0];
  assert.equal(r.level, 'watch');
  assert.equal(r.findings.at(-1).check, 'Maintenance requested');
  const S2 = simState([{ type: 'maintenance', asset: 'A', at: 5, id: 'm1' }, { type: 'closeRequest', id: 'm1', asset: 'A', at: 6 }]);
  assert.equal(applySim(rows, S2)[0].level, 'ok');
});

test('the line runs at its slowest step, and a stop stops it', () => {
  assert.equal(rateFactor(['A', 'B'], simState([{ type: 'speed', asset: 'B', speed: 0.5, at: 1 }])), 0.5);
  assert.equal(rateFactor(['A', 'B'], simState([{ type: 'stop', asset: 'A', at: 1 }])), 0);
  assert.equal(rateFactor(['A'], simState([{ type: 'stop', asset: 'Z', at: 1 }])), 1);
});

test('orders moved to the front come first, latest move first', () => {
  const o = [{ id: 'x' }, { id: 'y' }, { id: 'z' }];
  const S = simState([{ type: 'prioritise', job: 'z', at: 1 }, { type: 'prioritise', job: 'y', at: 2 }]);
  assert.deepEqual(orderFirst(o, S).map(r => r.id), ['y', 'z', 'x']);
});

test('the log reads in plain words', () => {
  assert.equal(describeAction({ type: 'stop', asset: 'H-014' }), 'Stopped H-014');
  assert.equal(describeAction({ type: 'speed', asset: 'A', speed: 1.1 }), 'Set A to 110% speed');
});

test('there is no live control adapter', () => {
  assert.equal(controlAdapter('simulated').send({ type: 'stop' }).simulated, true);
  const live = controlAdapter('live').send({ type: 'stop' });
  assert.equal(live.ok, false);
  assert.match(live.reason, /not available/);
});

test('the schedule puts orders moved to the front first', async () => {
  const { schedule } = await import('./schedule.mjs');
  const orders = [{ id: 'a', name: 'A', left: 5, due: 100 }, { id: 'b', name: 'B', left: 5, due: 200 }];
  const cfg = {};
  assert.deepEqual(schedule(orders, { now: 0, rate: 10, cfg }).rows.map(r => r.id), ['a', 'b']);
  assert.deepEqual(schedule(orders, { now: 0, rate: 10, cfg, first: ['b'] }).rows.map(r => r.id), ['b', 'a']);
});
