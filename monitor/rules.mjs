// Turns raw RTDE samples into a health summary and findings. Pure functions, no I/O, so they're easy to test.
// Thresholds are starting values to calibrate on real robots, not manufacturer limits.

export const ROBOT_MODE = { '-1': 'No controller', 0: 'Disconnected', 1: 'Confirm safety', 2: 'Booting', 3: 'Power off',
  4: 'Power on', 5: 'Idle', 6: 'Backdrive', 7: 'Running', 8: 'Updating firmware' };
export const SAFETY_MODE = { 1: 'Normal', 2: 'Reduced', 3: 'Protective stop', 4: 'Recovery', 5: 'Safeguard stop',
  6: 'System emergency stop', 7: 'Robot emergency stop', 8: 'Violation', 9: 'Fault', 10: 'Validate joint id',
  11: 'Undefined', 12: 'Automatic mode safeguard stop', 13: 'Three-position enabling stop' };
export const JOINTS = ['Base', 'Shoulder', 'Elbow', 'Wrist 1', 'Wrist 2', 'Wrist 3'];

export const LIMITS = {
  cycleTimeRise: [0.10, 0.25],     // watch, act: rise in median cycle time against the baseline
  currentRise: [0.15, 0.30],       // rise in a joint's mean current while moving
  temperatureC: [60, 70],          // hottest reading of any joint
  stopsPerHour: [1, 4],            // protective stops and other safety stops
  productiveShare: [0.90, 0.75],   // share of powered time the program was running (below these)
  gripTimeRise: [0.25, 0.50],      // rise in median time from "grip" output to "gripped" input
  vacuumDrop: [0.10, 0.20],        // fall in median vacuum (analog input) at the moment of gripping
};
// A share of time producing under the watch limit is news only when it is also this far under the robot's own first days,
// so a cell that has always waited a little for its machine isn't on Watch for good.
export const PRODUCING_DROP = 0.03;

const PLAYING = 2, RUNNING = 7, NORMAL = 1;
const MOVING_RAD_S = 0.01, SAME_POSE_RAD = 0.02;

// A typed array sorts numbers without a comparator call per pair: several times faster on long lists of cycles.
const median = a => { const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const isMoving = s => s.actual_qd.some(v => Math.abs(v) > MOVING_RAD_S);
const samePose = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < SAME_POSE_RAD);

// A cycle starts each time the robot comes to rest at the pose where it first rested while the program ran.
// Works for any repeating program without changing it.
// For continuous monitoring in chunks: pass the previous chunk's `ref` pose so every chunk uses the same start pose,
// and its `carry` samples (from its last cycle start) so a cycle that spans two chunks is counted once.
export function scanCycles(samples, { ref = null } = {}) {
  const run = samples.filter(s => s.runtime_state === PLAYING);
  let wasMoving = true, starts = [];
  for (let i = 0; i < run.length; i++) {
    const s = run[i], moving = isMoving(s);
    if (!moving && wasMoving) {
      if (!ref) ref = s.actual_q;
      if (samePose(s.actual_q, ref)) starts.push(i);
    }
    wasMoving = moving;
  }
  const cycles = [];
  for (let k = 1; k < starts.length; k++) {
    const part = run.slice(starts[k - 1], starts[k]);
    const dt = part.at(-1).timestamp - part[0].timestamp;
    // Gaps (the program stopped in between) aren't cycles.
    if (part.some((s, j) => j && s.timestamp - part[j - 1].timestamp > 1)) continue;
    const moving = part.filter(isMoving);
    cycles.push({
      start: part[0].timestamp, seconds: dt,
      meanCurrent: JOINTS.map((_, j) => mean(moving.map(s => Math.abs(s.actual_current[j])))),
      peakCurrent: JOINTS.map((_, j) => Math.max(...part.map(s => Math.abs(s.actual_current[j])))),
    });
  }
  const lastStart = starts.length ? run[starts.at(-1)].timestamp : null;
  return { cycles, ref, lastStart };
}

// The highest of what was read, or null when nothing was.
export const highest = list => { const read = list.filter(Number.isFinite); return read.length ? Math.max(...read) : null; };

export const findCycles = (samples, opts) => scanCycles(samples, opts).cycles;

// prev: the sample just before this period, so a stop right at its start still counts.
// ref, carry: see scanCycles. The result's `ref` and `carry` go to the next chunk.
// gripper (optional, per robot): { output: bit, input: bit, vacuum: 'standard_analog_input0' }. Bits count across
// actual_digital_output_bits and actual_digital_input_bits: 0 to 7 standard, 8 to 15 configurable, 16 and 17 tool.
export function summarise(samples, prev = null, { ref = null, carry = [], gripper = null } = {}) {
  if (!samples.length) return null;
  const seq = prev ? [prev, ...samples] : samples;
  const span = samples.at(-1).timestamp - samples[0].timestamp;
  const dt = samples.length > 1 ? span / (samples.length - 1) : 0;
  const powered = samples.filter(s => s.robot_mode === RUNNING);
  const productive = powered.filter(s => s.runtime_state === PLAYING && s.safety_mode === NORMAL);
  const stops = [];
  for (let i = 1; i < seq.length; i++) {
    const a = seq[i - 1].safety_mode, b = seq[i].safety_mode;
    if (a === NORMAL && b !== NORMAL && b !== 2) stops.push({ at: seq[i].timestamp, kind: SAFETY_MODE[b] || `Mode ${b}` });
  }
  const programStops = [];
  for (let i = 1; i < seq.length; i++)
    if (seq[i - 1].runtime_state === PLAYING && seq[i].runtime_state !== PLAYING) programStops.push(seq[i].timestamp);
  // Energy of the arm: robot voltage × robot current, over time. Idle: while powered but not producing.
  let energyWh = null, idleWh = null;
  if (samples.some(s => s.actual_robot_voltage != null)) {
    energyWh = 0; idleWh = 0;
    for (const s of samples) {
      const wh = (s.actual_robot_voltage ?? 0) * Math.abs(s.actual_robot_current ?? 0) * dt / 3600;
      energyWh += wh;
      if (!(s.runtime_state === PLAYING && s.safety_mode === NORMAL)) idleWh += wh;
    }
  }
  const grips = gripper ? gripTimes(seq, gripper) : null;
  const scan = scanCycles([...carry, ...samples], { ref });
  const cycles = scan.cycles;
  // Samples from the last cycle start onwards, capped at 10 minutes so a robot that never returns can't grow it.
  const all = [...carry, ...samples], from = scan.lastStart ?? -Infinity;
  const nextCarry = all.filter(s => s.timestamp >= from && s.timestamp > all.at(-1).timestamp - 600);
  return {
    from: samples[0].timestamp, to: samples.at(-1).timestamp, minutes: span / 60, samples: samples.length,
    poweredMinutes: powered.length * dt / 60,
    productiveShare: powered.length ? productive.length / powered.length : null,
    stops, programStops,
    maxTemperature: JOINTS.map((_, j) => Math.max(...samples.map(s => s.joint_temperatures[j]))),
    cycles, cycleSeconds: median(cycles.map(c => c.seconds)),
    meanCurrent: JOINTS.map((_, j) => median(cycles.map(c => c.meanCurrent[j]))),
    payloadKg: median(samples.map(s => s.payload ?? 0)),
    energyWh, idleWh, grips: grips?.seconds ?? null, vacuum: grips?.vacuum ?? null,
    ref: scan.ref, carry: nextCarry,
  };
}

const bit = (s, n, field) => s[field] != null && Math.floor(s[field] / 2 ** n) % 2 === 1;
// Time from each "grip" output switching on to the "gripped" input switching on (within 5 s), and the vacuum then.
export function gripTimes(seq, { output, input, vacuum } = {}) {
  const seconds = [], vac = [];
  let since = null;
  for (let i = 1; i < seq.length; i++) {
    const s = seq[i], p = seq[i - 1];
    if (bit(s, output, 'actual_digital_output_bits') && !bit(p, output, 'actual_digital_output_bits')) since = s.timestamp;
    if (since != null && bit(s, input, 'actual_digital_input_bits') && !bit(p, input, 'actual_digital_input_bits')) {
      const dt = s.timestamp - since;
      if (dt <= 5) { seconds.push(Math.round(dt * 1000) / 1000); if (vacuum && s[vacuum] != null) vac.push(Math.round(s[vacuum] * 1000) / 1000); }
      since = null;
    }
    if (since != null && s.timestamp - since > 5) since = null;
  }
  return { seconds, vacuum: vacuum ? vac : null };
}

// Combines summaries of consecutive periods (for example 168 hourly summaries into a week) into one.
// Medians are recomputed from the cycles, so the result matches summarising the whole period at once.
export function mergeSummaries(list) {
  list = list.filter(Boolean).sort((a, b) => a.from - b.from);
  if (!list.length) return null;
  const sum = f => list.reduce((t, s) => t + f(s), 0);
  const powered = sum(s => s.poweredMinutes);
  const cycles = list.flatMap(s => s.cycles);
  const payloads = list.map(s => s.payloadKg).filter(v => v != null);
  return {
    from: list[0].from, to: list.at(-1).to, minutes: sum(s => s.minutes), samples: sum(s => s.samples),
    poweredMinutes: powered,
    productiveShare: powered ? sum(s => (s.productiveShare ?? 0) * s.poweredMinutes) / powered : null,
    stops: list.flatMap(s => s.stops), programStops: list.flatMap(s => s.programStops),
    maxTemperature: JOINTS.map((_, j) => highest(list.map(s => s.maxTemperature[j]))),
    cycles, cycleSeconds: median(cycles.map(c => c.seconds)),
    meanCurrent: JOINTS.map((_, j) => median(cycles.map(c => c.meanCurrent[j]).filter(v => v != null))),
    payloadKg: median(payloads),
    energyWh: list.some(s => s.energyWh != null) ? sum(s => s.energyWh ?? 0) : null,
    idleWh: list.some(s => s.idleWh != null) ? sum(s => s.idleWh ?? 0) : null,
    grips: list.some(s => s.grips) ? list.flatMap(s => s.grips ?? []) : null,
    vacuum: list.some(s => s.vacuum) ? list.flatMap(s => s.vacuum ?? []) : null,
  };
}

// Compact form for upload: about 60 bytes a cycle. fromWire(toWire(s)) gives back what mergeSummaries and findings need.
const r3 = v => v == null ? null : Math.round(v * 1000) / 1000;
export function toWire(s) {
  return {
    v: 1, from: s.from, to: s.to, minutes: r3(s.minutes), samples: s.samples, poweredMinutes: r3(s.poweredMinutes),
    productiveShare: r3(s.productiveShare), stops: s.stops, programStops: s.programStops,
    maxTemperature: s.maxTemperature.map(r3), payloadKg: s.payloadKg,
    ...(s.energyWh != null && { energyWh: r3(s.energyWh), idleWh: r3(s.idleWh) }),
    ...(s.grips && { grips: s.grips }), ...(s.vacuum && { vacuum: s.vacuum }),
    cycles: s.cycles.map(c => [r3(c.start), r3(c.seconds), ...c.meanCurrent.map(r3)]),
  };
}
// The two medians are worked out when first read: most callers merge many hours and take the medians of the merge,
// so working them out for every hour made the app's start slow (docs/platform/26, after F8).
export function fromWire(w) {
  const cycles = w.cycles.map(([start, seconds, ...meanCurrent]) => ({ start, seconds, meanCurrent }));
  const s = { ...w, cycles };
  const lazy = (key, make) => Object.defineProperty(s, key, { enumerable: true, configurable: true,
    get() { const v = make(); Object.defineProperty(s, key, { value: v, enumerable: true, writable: true, configurable: true }); return v; },
    set(v) { Object.defineProperty(s, key, { value: v, enumerable: true, writable: true, configurable: true }); } });
  lazy('cycleSeconds', () => median(cycles.map(c => c.seconds)));
  lazy('meanCurrent', () => JOINTS.map((_, j) => median(cycles.map(c => c.meanCurrent[j]).filter(v => v != null))));
  return s;
}

const level = (value, [watch, act], lowerIsWorse = false) =>
  lowerIsWorse ? (value < act ? 'act' : value < watch ? 'watch' : 'ok') : (value >= act ? 'act' : value >= watch ? 'watch' : 'ok');
// Rounded before the sign is chosen, so a rise of 0.3% reads 0%, not +0%.
const pct = x => { const n = Math.round(x * 100); return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`; };

// "4 protective stops" or "3 protective stops and 1 safeguard stop", from the stops' kinds.
function stopCounts(stops) {
  const n = new Map(); for (const s of stops) n.set(s.kind, (n.get(s.kind) ?? 0) + 1);
  const parts = [...n].map(([k, c]) => `${c} ${k.toLowerCase()}${c === 1 ? '' : 's'}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
}

// Fewer than this in an hour is too few to compare: the monitor compares cycles and currents only from MIN_CYCLES on.
export const MIN_CYCLES = 10, MIN_GRIPS = 10;

// The monitor uploads only what an hour flagged (agent.mjs), so on an uploaded hour a check with no entry was judged and
// found normal, if the hour could judge it, by the conditions the monitor and findings() use. Demo hours keep their ok
// entries and carry no `baseline`, so nothing is read into them. An idle robot is cool and doesn't stop, so an idle hour
// says nothing about its temperature or its stops. Idle is no cycle found and the program not running: a robot that never
// rests at one pose has no cycles the monitor can find, and works all the same. Time producing is judged whenever the robot is switched on.
export const idle = h => h.summary?.cycles?.length === 0 && !(h.summary.productiveShare > 0);
// The same, for a robot whose hours are held: once it shows a cycle in any of them, an hour with none is idle, whatever its program
// did, because a program left running over the weekend only waits. hours: all that are held. Returns the test for one hour.
export const idleOf = hours => hours.some(h => h.summary?.cycles?.length > 0) ? h => h.summary?.cycles?.length === 0 : idle;
// An hour counts as running when the robot sent data and didn't stand still in it: the test for one hour, as idleOf().
export const ranOf = hours => { const still = idleOf(hours); return h => h.summary?.samples > 0 && !!h.summary.cycles && !still(h); };
// Whether an hour could have shown a problem on a check, so that showing none says something. cycles, grips: the least it takes, for
// an hour judged alone; hours judged together need one of each.
export const NEEDS_CYCLES = /^(Cycle time|Grip time|Vacuum at pick|Joint currents|.* joint current)$/;
export function couldShow(h, check, still = idle, { cycles = MIN_CYCLES, grips = MIN_GRIPS } = {}) {
  const s = h.summary; if (!s) return false;
  if (check === 'Time producing') return s.productiveShare != null;
  if (!NEEDS_CYCLES.test(check)) return !!s.cycles && !still(h);
  return s.cycles?.length >= cycles && (check === 'Grip time' ? s.grips?.length >= grips : check === 'Vacuum at pick' ? s.vacuum?.length >= grips : true);
}
export const judgedNormal = (h, check) => !!h.baseline && !(h.baseline === 'building' && NEEDS_CYCLES.test(check)) && couldShow(h, check);

// Compares a period against a baseline period from the same robot and program.
export function findings(baseline, now) {
  const out = [];
  if (baseline?.cycleSeconds && now.cycleSeconds) {
    const rise = now.cycleSeconds / baseline.cycleSeconds - 1;
    out.push({ check: 'Cycle time', level: level(rise, LIMITS.cycleTimeRise),
      detail: `${now.cycleSeconds.toFixed(2)} s a cycle against ${baseline.cycleSeconds.toFixed(2)} s at baseline (${pct(rise)})` });
  }
  if (baseline?.meanCurrent && now.cycles.length) {
    JOINTS.forEach((name, j) => {
      const b = baseline.meanCurrent[j], n = now.meanCurrent[j];
      if (b == null || n == null || b < 0.05) return; // near-zero joints give meaningless ratios
      const rise = n / b - 1, l = level(rise, LIMITS.currentRise);
      if (l !== 'ok') out.push({ check: `${name} joint current`, level: l,
        detail: `${n.toFixed(2)} A mean while moving against ${b.toFixed(2)} A at baseline (${pct(rise)}). Check the payload, the gripper and the joint.` });
    });
    if (!out.some(f => f.check.endsWith('joint current'))) out.push({ check: 'Joint currents', level: 'ok', detail: 'All six joints within 15% of baseline' });
  }
  const hottest = highest(now.maxTemperature), hj = now.maxTemperature.indexOf(hottest);
  if (hottest != null) out.push({ check: 'Joint temperature', level: level(hottest, LIMITS.temperatureC),
    detail: `Hottest: ${JOINTS[hj]} at ${hottest.toFixed(1)} °C` });
  const perHour = now.poweredMinutes > 0 ? now.stops.length / (now.poweredMinutes / 60) : 0;
  out.push({ check: 'Safety stops', level: now.stops.length ? level(perHour, LIMITS.stopsPerHour) : 'ok',
    detail: now.stops.length ? stopCounts(now.stops) : 'None' });
  // The baseline is either a summary (grips and vacuum as lists) or the agent's reduced baseline (single values).
  const baseGrip = baseline?.gripSeconds ?? (baseline?.grips?.length ? median(baseline.grips) : null);
  const baseVac = typeof baseline?.vacuum === 'number' ? baseline.vacuum : baseline?.vacuum?.length ? median(baseline.vacuum) : null;
  if (baseGrip && now.grips?.length >= MIN_GRIPS) {
    const g = median(now.grips), rise = g / baseGrip - 1;
    out.push({ check: 'Grip time', level: level(rise, LIMITS.gripTimeRise),
      detail: `${(g * 1000).toFixed(0)} ms from grip to gripped against ${(baseGrip * 1000).toFixed(0)} ms at baseline (${pct(rise)}). Check the gripper's air or fingers.` });
  }
  if (baseVac && now.vacuum?.length >= MIN_GRIPS) {
    const v = median(now.vacuum), drop = 1 - v / baseVac;
    out.push({ check: 'Vacuum at pick', level: level(drop, LIMITS.vacuumDrop),
      detail: `${v.toFixed(2)} against ${baseVac.toFixed(2)} at baseline (${pct(-drop)}). Check the cups, filter and hoses.` });
  }
  const own = baseline?.productiveShare, busy = now.productiveShare == null ? null : level(now.productiveShare, LIMITS.productiveShare, true);
  if (busy) out.push({ check: 'Time producing', level: busy === 'watch' && own != null && now.productiveShare > own - PRODUCING_DROP ? 'ok' : busy,
    detail: `Program running ${Math.round(now.productiveShare * 100)}% of powered time, ${now.programStops.length} program stop${now.programStops.length === 1 ? '' : 's'}` });
  return out;
}
