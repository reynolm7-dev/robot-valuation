import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, hint } from './check.mjs';

const robot = async () => ({ model: 'UR10e', serial: '20235500111', software: 'URSoftware 5.15' });
const probe = async () => ({ samples: 10 });

test('setup check: all good, and the result is sent to Halberd', async () => {
  const sent = [];
  const res = await runChecks({ host: '10.0.0.5', site: 'cell-3' }, { identifyRobot: robot, probe, node: '22.1.0', post: async (...a) => sent.push(a), now: () => Date.UTC(2027, 0, 6, 9) });
  assert.equal(res.ok, true);
  assert.deepEqual(res.steps.map(s => s.key), ['node', 'config', 'dashboard', 'rtde', 'upload']);
  assert.match(res.steps[2].text, /UR10e, serial 20235500111/);
  assert.equal(sent.length, 1);
  const [kind, name, body] = sent[0];
  assert.equal(kind, 'status'); assert.match(name, /^status-20270106T090000-check\.json$/);
  assert.equal(body.check.ok, true); assert.equal(body.check.robot.serial, '20235500111');
});

test('setup check: a closed port says how to open it, and the failure is still reported', async () => {
  const sent = [];
  const res = await runChecks({ host: '10.0.0.5' }, { identifyRobot: robot, node: '22.1.0', post: async (...a) => sent.push(a),
    probe: async () => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }); } });
  assert.equal(res.ok, false);
  const rtde = res.steps.find(s => s.key === 'rtde');
  assert.equal(rtde.ok, false); assert.match(rtde.fix, /Security, Services/);
  assert.equal(sent[0][2].check.ok, false);
});

test('setup check: old Node, no host, offline mode and a refused token', async () => {
  let res = await runChecks({}, { node: '18.2.0', identifyRobot: robot, probe });
  assert.equal(res.ok, false);
  assert.deepEqual(res.steps.map(s => [s.key, s.ok]), [['node', false], ['config', false]]);
  res = await runChecks({ host: 'r1' }, { identifyRobot: robot, probe, node: '20.0.0', post: null });
  assert.equal(res.ok, true); assert.match(res.steps.at(-1).text, /Offline mode/);
  res = await runChecks({ host: 'r1' }, { identifyRobot: robot, probe, node: '20.0.0', post: async () => { throw new Error('upload failed: HTTP 401 unknown or inactive site token'); } });
  assert.equal(res.ok, false); assert.match(res.steps.at(-1).fix, /new agent\.json/);
  assert.match(hint(new Error('dashboard: no reply to "x"'), 29999), /IP address/);
});

test('setup check: a PC clock that is out says how to fix it', async () => {
  const at = Date.UTC(2027, 0, 6, 9);
  const run = server => runChecks({ host: 'r1' }, { identifyRobot: robot, probe, node: '22.1.0', post: null, now: () => at, serverTime: async () => server });
  let res = await run(at - 30_000);
  assert.equal(res.ok, true); assert.match(res.steps.find(s => s.key === 'clock').text, /matches/);
  res = await run(at - 9 * 60_000);
  const c = res.steps.find(s => s.key === 'clock');
  assert.equal(res.ok, false); assert.match(c.text, /9 minutes ahead of Halberd/); assert.match(c.fix, /Set time automatically/);
  res = await run(at + 3 * 3600_000);
  assert.match(res.steps.find(s => s.key === 'clock').text, /3 hours behind/);
  res = await runChecks({ host: 'r1' }, { identifyRobot: robot, probe, node: '22.1.0', post: null, serverTime: async () => { throw new Error('fetch failed'); } });
  assert.equal(res.steps.some(s => s.key === 'clock'), false);
});

test('a check Halberd refuses is not called received', async () => {
  const { steps, ok } = await runChecks({ host: 'r1' }, { identifyRobot: async () => ({ model: 'UR10e', serial: '1', software: '5.1' }), probe: async () => ({}), node: '20.0.0', post: async () => 'reject' });
  const s = steps.find(x => x.key === 'upload');
  assert.equal(ok, false); assert.equal(s.ok, false); assert.match(s.text, /could not use/); assert.ok(s.fix);
});
