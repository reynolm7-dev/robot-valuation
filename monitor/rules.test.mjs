import test from 'node:test';
import assert from 'node:assert/strict';
import { findCycles, summarise, findings, mergeSummaries, toWire, fromWire, highest } from './rules.mjs';

const HOME = [0, -1.57, 1.57, -1.57, -1.57, 0], AWAY = [0.6, -1.2, 1.6, -1.97, -1.57, 0.6];

// A fake robot at 10 Hz: rests at home for 0.5 s, moves for 2 s, rests away, moves back. `amps` scales currents.
function run({ cycles = 5, amps = 1, t0 = 0, temp = 30, safety = () => 1, runtime = () => 2 } = {}) {
  const out = []; let t = t0;
  const push = (q, moving) => {
    const i = out.length;
    out.push({ timestamp: +t.toFixed(1), robot_mode: 7, safety_mode: safety(i), runtime_state: runtime(i), payload: 1,
      actual_q: q, actual_qd: q.map(() => moving ? 0.5 : 0), actual_current: [0.5, 3.5, 2.4, 0.4, 0.02, 0.03].map(a => moving ? a * amps : a * 0.6),
      joint_temperatures: [temp, temp, temp, temp, temp, temp] });
    t += 0.1;
  };
  for (let c = 0; c < cycles; c++) {
    for (let k = 0; k < 5; k++) push(HOME, false);
    for (let k = 0; k < 20; k++) push(HOME.map((v, j) => v + (AWAY[j] - v) * k / 20), true);
    for (let k = 0; k < 5; k++) push(AWAY, false);
    for (let k = 0; k < 20; k++) push(AWAY.map((v, j) => v + (HOME[j] - v) * k / 20), true);
  }
  for (let k = 0; k < 5; k++) push(HOME, false);
  return out;
}

test('counts one cycle per return to the first rest pose', () => {
  const c = findCycles(run({ cycles: 5 }));
  assert.equal(c.length, 5);
  assert.ok(Math.abs(c[0].seconds - 5) < 0.11);
});

test('a steady robot gets no warnings', () => {
  const f = findings(summarise(run()), summarise(run({ t0: 100 })));
  assert.deepEqual(f.filter(x => x.level !== 'ok'), []);
});

test('a 35% rise in joint current is flagged to act on', () => {
  const f = findings(summarise(run()), summarise(run({ t0: 100, amps: 1.35 })));
  const shoulder = f.find(x => x.check === 'Shoulder joint current');
  assert.equal(shoulder.level, 'act');
});

test('hot joints and protective stops are flagged', () => {
  const now = summarise(run({ t0: 100, temp: 72, safety: i => (i > 50 && i < 60 ? 3 : 1) }));
  const f = findings(summarise(run()), now);
  assert.equal(f.find(x => x.check === 'Joint temperature').level, 'act');
  assert.equal(now.stops.length, 1);
  assert.equal(now.stops[0].kind, 'Protective stop');
});

test('a joint temperature that was not read is never a number, and hours without one leave the others standing', () => {
  assert.deepEqual([highest([]), highest([null, undefined, NaN]), highest([null, -4])], [null, null, -4]);
  const some = summarise(run({ temp: 50 })), none = { ...some, maxTemperature: [] }, now = mergeSummaries([some, none]);
  assert.match(findings(some, now).find(x => x.check === 'Joint temperature').detail, /at 50\.0 °C/);
  assert.equal(findings(some, none).find(x => x.check === 'Joint temperature'), undefined);
  assert.equal(findings(some, mergeSummaries([none, none])).find(x => x.check === 'Joint temperature'), undefined);
});

test('a stop right at the start of a period still counts', () => {
  const base = run();
  const now = run({ t0: 100, runtime: i => (i < 30 ? 1 : 2) });
  assert.equal(summarise(now, base.at(-1)).programStops.length, 1);
  assert.equal(summarise(now).programStops.length, 0);
});

test('time producing drops when the program is stopped', () => {
  const now = summarise(run({ t0: 100, runtime: i => (i < 100 ? 1 : 2) }));
  assert.ok(now.productiveShare < 0.75);
  assert.equal(findings(null, now).find(x => x.check === 'Time producing').level, 'act');
});

test('time producing under 90% is on Watch only when it is lower than the robot\'s own first days', () => {
  const at = share => ({ ...summarise(run({ t0: 100 })), productiveShare: share }), of = (own, share) => findings(own == null ? null : at(own), at(share)).find(x => x.check === 'Time producing').level;
  assert.equal(of(0.89, 0.88), 'ok', 'it has always waited a little');
  assert.equal(of(0.95, 0.88), 'watch');
  assert.equal(of(0.76, 0.74), 'act', 'under 75% is Act now whatever its start was');
  assert.equal(of(null, 0.88), 'watch', 'no baseline yet: the limit alone decides');
});

test('hourly chunks merge to the same answer as the whole period', () => {
  const all = run({ cycles: 12 });
  const whole = summarise(all);
  // Cut at awkward points, mid-cycle, as the agent does at each hour.
  const cuts = [0, 137, 290, 433, all.length];
  let state = {}, prev = null; const parts = [];
  for (let k = 1; k < cuts.length; k++) {
    const chunk = all.slice(cuts[k - 1], cuts[k]);
    const s = summarise(chunk, prev, state);
    parts.push(fromWire(JSON.parse(JSON.stringify(toWire(s)))));
    state = { ref: s.ref, carry: s.carry }; prev = chunk.at(-1);
  }
  const merged = mergeSummaries(parts);
  assert.equal(merged.cycles.length, whole.cycles.length);
  assert.ok(Math.abs(merged.cycleSeconds - whole.cycleSeconds) < 0.01);
  merged.meanCurrent.forEach((v, j) => assert.ok(Math.abs(v - whole.meanCurrent[j]) < 0.01));
  assert.ok(Math.abs(merged.productiveShare - whole.productiveShare) < 0.01);
  assert.deepEqual(findings(merged, merged).filter(x => x.level !== 'ok'), []);
});
