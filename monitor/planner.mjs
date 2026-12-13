// Task allocation, as a suggestion: which robot should take each task in the queue, when it would start and finish,
// and why. Pure functions, no I/O. Halberd never sends a task to a robot: a person reads the plan and decides, and
// the robots' own fleet software does the dispatching.
//
// A robot can take a task its kind can do (humanoids: handling and assembly; mobile robots: moving parts and pallets).
// For each task, in priority order, every robot that can take it gets an estimated finish time:
//   free at (now, or when its current and already planned tasks end)
//   + travel when the task is in another area
//   + a charge first, when the task would take its battery under the charge level
//   + its own average time for this kind of task (from the task log), else the average of every robot.
// The finish time is divided by the robot's share of tasks done first time, so a robot that fails often looks slower,
// as it is. The robot with the earliest adjusted finish gets the task. Robots in a fault, offline, or with a
// finding that needs action now are left out, and the plan says so.

const PRIORITY = { High: 0, Normal: 1, Low: 2 };
export const CHARGE_AT = 18, CHARGE_TO = 95, CHARGE_PER_MIN = 2.6;   // battery %, as in the fleet's own rules
const WALK_S = { humanoid: 90, amr: 0 };   // mobile robots travel as part of every task; humanoids walk between areas

// Who can do what. Task names are the fleet's own (see fleet.mjs).
export function canDo(robot, task) {
  if (robot.kind === 'amr') return /deliver|move pallets|move parts/i.test(task.type);
  if (robot.kind === 'humanoid') return !/deliver|pallets/i.test(task.type);
  return false;
}

// Per robot and task type, the average seconds a task took, and the share done first time, from a task log
// ([{ id, task, sec, ok }]).
export function taskStats(log) {
  const by = {}, type = {};
  for (const t of log) {
    const r = (by[t.id] ||= { n: 0, ok: 0, sec: {}, cnt: {} });
    r.n++; if (t.ok) r.ok++;
    r.sec[t.task] = (r.sec[t.task] || 0) + t.sec; r.cnt[t.task] = (r.cnt[t.task] || 0) + 1;
    const x = (type[t.task] ||= { sec: 0, n: 0 }); x.sec += t.sec; x.n++;
  }
  const robots = Object.fromEntries(Object.entries(by).map(([id, r]) => [id, { success: r.n ? r.ok / r.n : null, avg: Object.fromEntries(Object.keys(r.sec).map(k => [k, r.sec[k] / r.cnt[k]])) }]));
  return { robots, types: Object.fromEntries(Object.entries(type).map(([k, x]) => [k, x.sec / x.n])) };
}

// queue: [{ id, type, area, priority, due }]. robots: [{ id, kind, status, level, battery, area, runtimeH, busyS }].
// now: seconds. Returns { plan: [{ task, robot, start, end, reasons, others }], left: [{ task, why }], out: [{ id, why }] }.
export function allocate(queue, robots, { stats, now }) {
  const out = [], pool = [];
  for (const r of robots) {
    if (r.status === 'Fault' || r.status === 'Offline') out.push({ id: r.id, why: `${r.status.toLowerCase()}` });
    else if (r.level === 'act') out.push({ id: r.id, why: 'has a finding that needs action now' });
    else pool.push({ ...r, free: now + Math.max(0, r.busyS || 0), bat: r.battery, at: r.area });
  }
  const order = [...queue].sort((a, b) => (PRIORITY[a.priority] ?? 1) - (PRIORITY[b.priority] ?? 1) || a.due - b.due);
  const plan = [], left = [];
  for (const task of order) {
    const options = pool.filter(r => canDo(r, task)).map(r => {
      const own = stats.robots[r.id], dur = own?.avg[task.type] ?? stats.types[task.type] ?? null;
      if (dur == null) return null;
      const walk = r.at && task.area && r.at !== task.area ? (WALK_S[r.kind] ?? 0) : 0;
      const drain = r.bat != null ? dur / ((r.runtimeH || 8) * 3600) * 100 : 0;
      const charge = r.bat != null && r.bat - drain < CHARGE_AT ? (CHARGE_TO - Math.max(0, r.bat)) / CHARGE_PER_MIN * 60 : 0;
      const start = Math.max(now, r.free) + walk + charge, end = start + dur, success = own?.success ?? 1;
      return { r, dur, walk, charge, start, end, success, score: (end - now) / Math.max(0.5, success), drain };
    }).filter(Boolean).sort((a, b) => a.score - b.score);
    if (!options.length) { left.push({ task, why: 'No robot that can do this task is available.' }); continue; }
    const best = options[0], r = best.r;
    const reasons = [
      r.free - now < 60 ? 'Free now' : `Free in ${Math.round((r.free - now) / 60)} min`,
      `${Math.round(best.dur)} s a task${stats.robots[r.id]?.avg[task.type] != null ? ' on its own record' : ' on the fleet average'}`,
      ...(best.walk ? [`Walks from ${r.at}`] : r.kind !== 'amr' && task.area ? [`Already in ${task.area}`] : []),
      ...(best.charge ? [`Charges first, ${Math.round(best.charge / 60)} min`] : r.bat != null ? [`Battery ${Math.round(r.bat - best.drain)}% after`] : []),
      `${Math.round(best.success * 100)}% done first time`,
    ];
    plan.push({ task, robot: r.id, start: best.start, end: best.end, reasons, others: options.slice(1, 3).map(o => ({ robot: o.r.id, end: o.end })) });
    r.free = best.end; r.at = task.area || r.at;
    if (r.bat != null) r.bat = (best.charge ? CHARGE_TO : r.bat) - best.drain;
  }
  return { plan: plan.sort((a, b) => a.start - b.start || a.robot.localeCompare(b.robot)), left, out };
}

// A simulated queue for the mixed demo: the next tasks the lines and stores would ask for, in a fixed order so the
// demo reads the same on every visit. Lines behind target get their deliveries at high priority.
export function demoQueue(fleet, { now, behind = [] }) {
  const types = [...new Map(fleet.robots.map(R => [R.task, R.to || R.area])).entries()];
  const q = [];
  for (let k = 0; k < 16; k++) {
    const [type, area] = types[(k * 5) % types.length];
    const urgent = behind.includes(area) && /deliver/i.test(type);
    q.push({ id: `T-${String(4100 + k)}`, type, area, priority: urgent ? 'High' : k % 7 === 3 ? 'Low' : 'Normal', due: now + (10 + k * 6) * 60 });
  }
  return q;
}
