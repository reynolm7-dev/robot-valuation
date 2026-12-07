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
};

const PLAYING = 2, RUNNING = 7, NORMAL = 1;
const MOVING_RAD_S = 0.01, SAME_POSE_RAD = 0.02;

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const isMoving = s => s.actual_qd.some(v => Math.abs(v) > MOVING_RAD_S);
const samePose = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < SAME_POSE_RAD);

// A cycle starts each time the robot comes to rest at the pose where it first rested while the program ran.
// Works for any repeating program without changing it.
export function findCycles(samples) {
  const run = samples.filter(s => s.runtime_state === PLAYING);
  let ref = null, wasMoving = true, starts = [];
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
  return cycles;
}

// prev: the sample just before this period, so a stop right at its start still counts.
export function summarise(samples, prev = null) {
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
  const cycles = findCycles(samples);
  return {
    from: samples[0].timestamp, to: samples.at(-1).timestamp, minutes: span / 60, samples: samples.length,
    poweredMinutes: powered.length * dt / 60,
    productiveShare: powered.length ? productive.length / powered.length : null,
    stops, programStops,
    maxTemperature: JOINTS.map((_, j) => Math.max(...samples.map(s => s.joint_temperatures[j]))),
    cycles, cycleSeconds: median(cycles.map(c => c.seconds)),
    meanCurrent: JOINTS.map((_, j) => median(cycles.map(c => c.meanCurrent[j]))),
    payloadKg: median(samples.map(s => s.payload ?? 0)),
  };
}

const level = (value, [watch, act], lowerIsWorse = false) =>
  lowerIsWorse ? (value < act ? 'act' : value < watch ? 'watch' : 'ok') : (value >= act ? 'act' : value >= watch ? 'watch' : 'ok');
const pct = x => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;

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
  const hottest = Math.max(...now.maxTemperature), hj = now.maxTemperature.indexOf(hottest);
  out.push({ check: 'Joint temperature', level: level(hottest, LIMITS.temperatureC),
    detail: `Hottest: ${JOINTS[hj]} at ${hottest.toFixed(1)} °C` });
  const perHour = now.poweredMinutes > 0 ? now.stops.length / (now.poweredMinutes / 60) : 0;
  out.push({ check: 'Safety stops', level: now.stops.length ? level(perHour, LIMITS.stopsPerHour) : 'ok',
    detail: now.stops.length ? `${now.stops.length} (${now.stops.map(s => s.kind).join(', ')})` : 'None' });
  if (now.productiveShare != null) out.push({ check: 'Time producing', level: level(now.productiveShare, LIMITS.productiveShare, true),
    detail: `Program running ${Math.round(now.productiveShare * 100)}% of powered time, ${now.programStops.length} program stop${now.programStops.length === 1 ? '' : 's'}` });
  return out;
}
