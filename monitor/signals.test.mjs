// Tests for F4 gripper checks, F10 energy and F2 stop causes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarise, mergeSummaries, findings, toWire, fromWire, gripTimes } from './rules.mjs';
import { energy, renderEnergy } from './energy.mjs';
import { stopStory, renderStops, repeatedCauses, stopsFinding, stopsLevel, stopDays } from './stops.mjs';
import { dayStart } from './business.mjs';

const Q = [0, -1.57, 1.57, -1.57, -1.57, 0];
const sample = (t, extra = {}) => ({ timestamp: t, robot_mode: 7, safety_mode: 1, runtime_state: 2, speed_scaling: 1, payload: 1,
  actual_q: Q, actual_qd: [0, 0, 0, 0, 0, 0], actual_current: [0.5, 3.5, 2.4, 0.4, 0.02, 0.03], joint_temperatures: [30, 30, 30, 30, 30, 30],
  actual_robot_voltage: 48, actual_robot_current: 2, actual_digital_output_bits: 0, actual_digital_input_bits: 0, tool_analog_input0: 0.8, ...extra });

// 20 grips: output bit 16 on at 1 s, input bit 16 on `delay` seconds later, with vacuum `vac`.
function grips(delay, vac, t0 = 0) {
  const out = [];
  for (let g = 0; g < 20; g++) for (let k = 0; k < 30; k++) {
    const t = t0 + g * 3 + k * 0.1, on = k >= 10, got = k >= 10 + Math.round(delay * 10);
    out.push(sample(+t.toFixed(1), { actual_digital_output_bits: on ? 2 ** 16 : 0, actual_digital_input_bits: got ? 2 ** 16 : 0, tool_analog_input0: got ? vac : 0 }));
  }
  return out;
}

test('grip time and vacuum are measured, and a slow gripper is flagged', () => {
  const g = gripTimes(grips(0.2, 0.8), { output: 16, input: 16, vacuum: 'tool_analog_input0' });
  assert.equal(g.seconds.length, 20);
  assert.equal(g.seconds[0], 0.2);
  const cfg = { gripper: { output: 16, input: 16, vacuum: 'tool_analog_input0' } };
  const base = fromWire(toWire(summarise(grips(0.2, 0.8), null, cfg)));
  const slow = summarise(grips(0.4, 0.6), null, cfg);
  const f = findings(mergeSummaries([base]), slow);
  assert.equal(f.find(x => x.check === 'Grip time').level, 'act');       // +100%
  assert.equal(f.find(x => x.check === 'Vacuum at pick').level, 'act');
  assert.match(f.find(x => x.check === 'Vacuum at pick').detail, /\(−25%\)/);
  // The agent's reduced baseline holds single values.
  assert.equal(findings({ gripSeconds: 0.2, vacuum: 0.8 }, slow).find(x => x.check === 'Grip time').level, 'act');
});

test('energy of the arm, idle share and per part', () => {
  const samples = [];
  for (let k = 0; k < 36000; k++) samples.push(sample(k * 0.1, { runtime_state: k < 27000 ? 2 : 1 }));   // 96 W for an hour, a quarter idle
  const s = summarise(samples);
  assert.ok(Math.abs(s.energyWh - 96) < 0.1);
  assert.ok(Math.abs(s.idleWh - 24) < 0.1);
  const m = mergeSummaries([fromWire(toWire(s)), fromWire(toWire(s))]);
  const e = energy({ ...m, cycles: Array(100).fill({}) }, { priceEurPerKwh: 0.3, partsPerCycle: 2 });
  assert.ok(Math.abs(e.kwh - 0.192) < 0.001);
  assert.ok(Math.abs(e.perPartWh - 0.96) < 0.01);
  assert.match(renderEnergy(e, 0.3), /25%<\/b> of it/);
  // Against the baseline: the same energy over fewer parts is more a part.
  const base = { ...m, cycles: Array(115).fill({}) };
  const vs = energy({ ...m, cycles: Array(100).fill({}) }, { partsPerCycle: 2, base });
  assert.ok(Math.abs(vs.basePerPartWh - 192 / 230) < 0.001);
  assert.match(renderEnergy(vs), /A part took 1\.0 Wh this week, 15% more than in its first days \(0\.8 Wh\)\. The same job/);
  assert.match(renderEnergy(energy({ ...m, cycles: Array(100).fill({}) }, { partsPerCycle: 2, base: { ...m, cycles: Array(100).fill({}) } })), /the same as in its first days/);
});

test('stop stories name a current jump, and repeats are grouped', () => {
  const samples = [];
  for (let k = 0; k < 300; k++) {
    const t = 100 + (k - 150) * 0.2;
    const jump = t >= 99 && t < 100;
    samples.push(sample(+t.toFixed(1), { actual_current: [0.5, 3.5, jump ? 9.6 : 2.4, 0.4, 0.02, 0.03], actual_qd: [0, 0, jump ? 0.3 : 0, 0, 0, 0],
      safety_mode: t >= 100 && t < 112 ? 3 : 1, runtime_state: t >= 100 && t < 115 ? 1 : 2 }));
  }
  const s = stopStory({ at: 100, kind: 'Protective stop', samples });
  assert.match(s.summary, /Elbow joint current jumped to 9\.6 A, 4\.0 times normal/);
  assert.match(s.summary, /moving when it stopped/);
  assert.equal(Math.round(s.seconds), 15);
  const plain = stopStory({ at: 100, kind: 'Program stopped', samples: samples.map(x => ({ ...x, actual_current: [0.5, 3.5, 2.4, 0.4, 0.02, 0.03], actual_qd: [0, 0, 0, 0, 0, 0] })) });
  assert.match(plain.summary, /No signs of a fault/);
  assert.deepEqual(repeatedCauses([s, s, s]), [{ kind: 'Protective stop', sign: 'current', n: 3, joint: 'Elbow' }, { kind: 'Protective stop', sign: 'moving', n: 3 }]);
  const shown = renderStops([s, s, s]);
  assert.match(shown, /Repeated:<\/b> 3 protective stops this week, with a current jump on the elbow and stopping mid-move before them\./);
  assert.equal(shown.match(/Repeated:/g).length, 1);
  // A current jump on the same joint before three stops raises the weekly finding to Act now, whatever the hourly rate.
  const quiet = { check: 'Safety stops', level: 'ok', detail: '3 protective stops' };
  const raised = stopsFinding(quiet, [s, s, s]);
  assert.equal(raised.cause.sign, 'current'); assert.ok(raised.cause.joint, 'the finding names its cause, so the next step can say where to look');
  assert.equal(raised.level, 'act');
  assert.match(raised.detail, /^3 protective stops, with a current jump on the elbow before each one\. Likely a collision/);
  assert.equal(stopsFinding(quiet, [s, s]), quiet);
  assert.equal(stopsFinding(quiet, [plain, plain, plain]), quiet);
});

test('the weekly report shows a cause someone found for a stop, and escapes it', () => {
  const s = { at: 1796000000, kind: 'Protective stop', seconds: 30, signs: [], summary: 'no clear sign' };
  assert.doesNotMatch(renderStops([{ ...s, id: 'a' }]), /Cause found/);
  const html = renderStops([{ ...s, id: 'a' }, { ...s, id: 'b' }], 'Europe/Dublin', { a: { text: 'Flap <caught> gripper', at: 1 } });
  assert.match(html, /<th>Cause found<\/th>/);
  assert.match(html, /Flap &lt;caught&gt; gripper/);
  assert.match(html, /Not yet/);
});

test('the Safety stops finding quotes the newest cause noted for this week\'s stops', () => {
  const jump = { at: 0, kind: 'Protective stop', seconds: 20, signs: [{ kind: 'current', joint: 'Elbow' }], summary: '' };
  const stories = [1, 2, 3].map(i => ({ ...jump, at: i, id: `s${i}` }));
  const f = { check: 'Safety stops', level: 'watch', detail: '3 protective stops' };
  const plain = stopsFinding(f, stories);
  assert.match(plain.detail, /find the cause once/);
  const noted = stopsFinding(f, stories, { s1: { text: 'Old note', at: 1 }, s2: { text: 'Box flap caught the gripper.', at: 5 } });
  assert.equal(noted.level, plain.level);
  assert.match(noted.detail, /Cause noted for 2 of them: Box flap caught the gripper\. 1 more with the same sign since, so the fix hasn't held yet\./);
  const held = stopsFinding(f, stories, { s3: { text: 'Fixture moved', at: 9 } });
  assert.match(held.detail, /Fixture moved\. None with the same sign since\./);
});

test('a week of stops is judged by its count or by the repeated cause, whichever is worse', () => {
  assert.equal(stopsLevel(2), null); assert.equal(stopsLevel(3), 'watch'); assert.equal(stopsLevel(4), 'watch'); assert.equal(stopsLevel(5), 'act');
  // Four stops with the same current jump before each is Act now on the robot's own record, so it is everywhere.
  assert.equal(stopsLevel(4, { check: 'Safety stops', level: 'act' }), 'act');
  assert.equal(stopsLevel(2, { check: 'Safety stops', level: 'watch' }), 'watch');
  assert.equal(stopsLevel(5, { check: 'Safety stops', level: 'ok' }), 'act', 'a calm check never hides five stops');
});

test('stops by day add up to the count beside them: the same 7 x 24 hours, on the factory\'s own dates', () => {
  const at = s => Date.parse(s) / 1000, dublin = t => dayStart(t, 'Europe/Dublin'), end = at('2026-12-23T09:00:00Z');
  const stops = ['2026-12-16T21:19:00Z', '2026-12-17T20:28:00Z', '2026-12-21T15:24:00Z', '2026-12-22T13:25:00Z'].map(x => ({ at: at(x) }));
  const days = stopDays(stops, end, dublin);
  assert.deepEqual(days.map(d => new Date(d.t * 1000).getUTCDate()), [16, 17, 18, 19, 20, 21, 22, 23], 'a week that ends at 09:00 touches 8 dates');
  assert.deepEqual(days.map(d => d.n), [1, 1, 0, 0, 0, 1, 1, 0]);
  assert.equal(days.reduce((t, d) => t + d.n, 0), stops.length);
  // A stop from before those 7 days isn't counted, even on the first date.
  assert.equal(stopDays([{ at: at('2026-12-16T08:59:00Z') }], end, dublin)[0].n, 0);
  // Data that ends at midnight covers 7 whole days.
  assert.equal(stopDays([], at('2026-12-23T00:00:00Z'), dublin).length, 7);
  // In summer a stop after midnight in Dublin is still the evening before in UTC: it goes on the factory's date.
  const july = stopDays([{ at: at('2026-07-14T23:30:00Z') }], at('2026-07-16T12:00:00Z'), dublin);
  assert.equal(new Date((july.find(d => d.n).t + 43200) * 1000).getUTCDate(), 15);
  // Told which hours readings came for, a day with none is not known, and one with readings and no stop is 0.
  const read = ['2026-12-16T21:00:00Z', '2026-12-17T20:00:00Z', '2026-12-18T10:00:00Z', '2026-12-21T15:00:00Z', '2026-12-22T13:00:00Z'].map(x => ({ periodFrom: x }));
  assert.deepEqual(stopDays(stops, end, dublin, read).map(d => d.n), [1, 1, 0, null, null, 1, 1, null]);
});
