// Humanoids and mobile robots (AMRs) for the mixed-fleet demo, and the analysis that turns their hourly summaries into
// status, utilisation, tasks and findings. Halberd connects only to Universal Robots arms today: everything here is
// simulated, so the app can show what one command centre for arms, AMRs and humanoids looks like. The humanoids and
// mobile robots carry no maker names, only a plain description, so no real product is implied.
//
// The demo's stories, all in the data:
//   H-014 (heavy-payload humanoid, Assembly 2): its left knee runs hotter every day of the last five.
//   AMR-008 (100 kg cart robot, parts to Assembly 2): its battery holds less charge, so it charges more often, and in the last two
//     days it keeps failing to dock at Assembly 2. The humanoids on Assembly 2 wait for parts, so that line falls short.
//   H-021 (legged tote carrier, Stores): idle for a third of the late shift: work that could move to it.
//   AMR-005 (600 kg pallet robot, pallets to Dispatch): service due in under two weeks.
//   H-011, H-012 and AMR-003 are healthy: a demo where everything is flagged teaches nothing.
const HOUR = 3600, DAY = 86400, WEEK = 7 * DAY;
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }
const r1 = v => Math.round(v * 10) / 10;
const seedOf = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export const KINDS = { arm: 'Robot arm', amr: 'Mobile robot', humanoid: 'Humanoid' };
export const KIND_PLURAL = { arm: 'Robot arms', amr: 'Mobile robots', humanoid: 'Humanoids' };
export const HUMANOID_JOINTS = ['Left hip', 'Right hip', 'Left knee', 'Right knee', 'Left shoulder', 'Right shoulder'];
// Joint temperature limits, °C: above WATCH_C a joint is watched, above ACT_C it needs a look before the next shift.
export const JOINT_WATCH_C = 62, JOINT_ACT_C = 70;

export const MIXED_FLEET = [
  { id: 'H-011', kind: 'humanoid', model: 'two-legged', area: 'Assembly 1', task: 'Fit brackets', taskSec: 84, runtimeH: 5, joints: [44, 44, 50, 50, 41, 41], watts: [620, 180], serviceEvery: 500, serviceLeft: 260 },
  { id: 'H-012', kind: 'humanoid', model: 'two-legged', area: 'Assembly 1', task: 'Fasten covers', taskSec: 76, runtimeH: 5, joints: [43, 43, 49, 49, 42, 42], watts: [600, 180], serviceEvery: 500, serviceLeft: 410 },
  { id: 'H-014', kind: 'humanoid', model: 'two-legged, heavy payload', area: 'Assembly 2', task: 'Fit brackets', taskSec: 90, runtimeH: 4, joints: [45, 45, 52, 51, 42, 42], watts: [650, 190], hot: { joint: 2, rise: 22, days: 5 }, waitsFor: 'AMR-008', serviceEvery: 500, serviceLeft: 190 },
  { id: 'H-015', kind: 'humanoid', model: 'two-legged, heavy payload', area: 'Assembly 2', task: 'Fasten covers', taskSec: 80, runtimeH: 4, joints: [44, 44, 51, 51, 41, 41], watts: [630, 190], waitsFor: 'AMR-008', serviceEvery: 500, serviceLeft: 330 },
  { id: 'H-021', kind: 'humanoid', model: 'two-legged, carries totes', area: 'Stores', task: 'Move totes', taskSec: 70, runtimeH: 4, joints: [42, 42, 47, 47, 40, 40], watts: [480, 150], lateIdle: 0.34, serviceEvery: 500, serviceLeft: 300 },
  { id: 'AMR-003', kind: 'amr', model: 'carts up to 250 kg', area: 'Stores', to: 'Assembly 1', task: 'Deliver parts to Assembly 1', taskSec: 230, runtimeH: 10, routeM: 140, watts: [260, 60], serviceEvery: 1000, serviceLeft: 520 },
  { id: 'AMR-005', kind: 'amr', model: 'pallets up to 600 kg', area: 'Dispatch', to: 'Dispatch', task: 'Move pallets to Dispatch', taskSec: 300, runtimeH: 9, routeM: 180, watts: [420, 80], serviceEvery: 1000, serviceLeft: 55 },
  { id: 'AMR-008', kind: 'amr', model: 'carts up to 100 kg', area: 'Stores', to: 'Assembly 2', task: 'Deliver parts to Assembly 2', taskSec: 250, runtimeH: 9, routeM: 160, watts: [280, 60], fade: 0.42, docking: { days: 2, rate: 0.16 }, serviceEvery: 1000, serviceLeft: 380 },
];
// Where each area sits on the floor map, in floor metres (x across, y down), and the size of the area.
export const MIXED_AREAS = [
  { id: 'Machining', x: 0, y: 0, w: 22, h: 14 },
  { id: 'Assembly 1', x: 26, y: 0, w: 18, h: 14 },
  { id: 'Assembly 2', x: 26, y: 18, w: 18, h: 14 },
  { id: 'Stores', x: 0, y: 18, w: 22, h: 14 },
  { id: 'Dispatch', x: 48, y: 0, w: 14, h: 14 },
  { id: 'Charging', x: 48, y: 18, w: 14, h: 14 },
];
const FAILS = { humanoid: ['Part not found', 'Grasp slipped', 'Fastener cross-threaded'], amr: ['Path blocked', 'Docking failed', 'Lost position'] };

// Hourly summaries for each robot over the same slots the arms run (weekdays, Early and Late shifts), and every task
// of the last two days. at(t) -> { wd, h } in the site's time zone.
export function fleetHours(FLEET, { start, end, at }) {
  const hours = [], tasks = [];
  const docking = new Set();                       // hours in which AMR-008 failed to dock: Assembly 2 waits for parts
  const order = [...FLEET].sort((a, b) => (a.kind === 'amr' ? 0 : 1) - (b.kind === 'amr' ? 0 : 1));
  // The stories count back from the end of the last shift, so they read the same on a weekend as on a weekday.
  const on = t => { const { wd, h } = at(t); return !(wd === 'Sat' || wd === 'Sun' || h < 6 || h >= 22); };
  let last = end - HOUR; while (last > start && !on(last)) last -= HOUR;
  const until = last + HOUR;
  for (const R of order) {
    const rand = rng(seedOf(R.id));
    let bat = 92;
    for (let t = start; t < end; t += HOUR) {
      const { wd, h } = at(t);
      if (wd === 'Sat' || wd === 'Sun' || h < 6 || h >= 22) continue;
      const lastDays = (until - t) / DAY, weeksIn = (t - start) / WEEK, late = h >= 14;
      // Battery: drains while working, charges when it gets low. A fading battery holds less, so it charges more.
      const fade = R.fade ? R.fade * Math.min(1, weeksIn / ((end - start) / WEEK)) : 0;
      const drain = 100 / (R.runtimeH * 60 * (1 - fade));
      // Planned upkeep: 30 minutes every Monday at 06:00. Faults: a few minutes now and then.
      let fault = rand() < 0.03 ? Math.round(4 + rand() * 14) : 0, maint = wd === 'Mon' && h === 6 ? 30 : 0;
      let idle = maint ? 0 : Math.round(60 * (0.03 + rand() * 0.05) + (h === 12 ? 18 : 0) + (late && R.lateIdle ? 60 * R.lateIdle * (0.8 + rand() * 0.4) : 0));
      const waiting = R.waitsFor && docking.has(t) ? Math.round(9 + rand() * 9) : 0;
      idle += waiting;
      // Run until the battery reaches 18%, charge to 95% (about 2.6% a minute), then work on.
      let charge = 0, work;
      idle = Math.min(idle, 60 - fault - maint);
      const b0 = bat, avail = 60 - idle - fault - maint;
      if (bat - avail * drain >= 18) { work = avail; bat -= avail * drain; }
      else {
        const runMin = Math.max(0, (bat - 18) / drain);
        charge = Math.round(Math.min(avail - runMin, (95 - 18) / 2.6));
        bat = 18 + charge * 2.6;
        work = avail - charge; bat -= Math.max(0, work - runMin) * drain;
      }
      const failRate = R.docking && lastDays <= R.docking.days ? R.docking.rate : 0.006;
      const n = Math.max(0, Math.floor(work * 60 / (R.taskSec * (1 + (rand() - 0.5) * 0.06))));
      let done = 0, failed = 0; const fails = {};
      const keep = lastDays <= 3;
      for (let i = 0; i < n; i++) {
        const ok = rand() >= failRate;
        const reason = ok ? '' : R.docking && lastDays <= R.docking.days ? (rand() < 0.75 ? 'Docking failed' : 'Path blocked') : FAILS[R.kind][Math.floor(rand() * 3)];
        if (ok) done++; else { failed++; fails[reason] = (fails[reason] || 0) + 1; }
        if (keep) tasks.push({ at: Math.round(t + (i + 0.5) * (work * 60 / Math.max(1, n))), id: R.id, task: R.task, area: R.to || R.area, sec: Math.round(R.taskSec * (1 + (rand() - 0.5) * 0.1)), ok, reason });
      }
      if (R.docking && fails['Docking failed']) docking.add(t);
      const rec = { id: R.id, from: t, sched: 60, work, idle, charge, fault, maint, done, failed, fails, bat: [r1(b0), r1(bat)], wh: Math.round(work * R.watts[0] / 60 + (60 - work) * R.watts[1] / 60),
        slow: rand() < (R.kind === 'humanoid' ? 0.25 : 0.4) ? 1 + Math.floor(rand() * 3) : 0, estop: rand() < 0.003 ? 1 : 0, zone: R.kind === 'amr' && rand() < 0.01 ? 1 : 0 };
      if (R.kind === 'amr') rec.distM = Math.round(done * R.routeM * 2);
      if (R.kind === 'humanoid') rec.jointC = R.joints.map((c, j) => {
        const hot = R.hot && R.hot.joint === j && lastDays <= R.hot.days ? R.hot.rise * (R.hot.days - lastDays) / R.hot.days : 0;
        return r1(c + (late ? 2 : 0) + hot + rand() * 2.5);
      });
      hours.push(rec);
    }
  }
  tasks.sort((a, b) => a.at - b.at);
  return { hours, tasks };
}

// What one robot did between from and to (seconds): time split, tasks, rates. hours: that robot's records.
export function fleetStats(hours, { from = -Infinity, to = Infinity } = {}) {
  const hs = hours.filter(x => x.from >= from && x.from < to);
  const sum = k => hs.reduce((n, x) => n + (x[k] || 0), 0);
  const sched = sum('sched'), work = sum('work'), fault = sum('fault'), maint = sum('maint'), charge = sum('charge'), idle = sum('idle');
  const done = sum('done'), failed = sum('failed');
  const fails = {}; for (const x of hs) for (const [k, n] of Object.entries(x.fails || {})) fails[k] = (fails[k] || 0) + n;
  return { hours: hs.length, sched, work, idle, charge, fault, maint, done, failed, fails, wh: sum('wh'), distM: sum('distM'), slow: sum('slow'), estop: sum('estop'), zone: sum('zone'),
    availability: sched ? (sched - fault - maint) / sched : null, utilisation: sched ? work / sched : null,
    success: done + failed ? done / (done + failed) : null, perHour: work ? done / (work / 60) : null };
}

// The checks for one humanoid or AMR: each against its own first three days, like the arms. Returns findings
// [{ check, level, detail }] and a health score out of 100.
export function fleetFindings(R, hours) {
  if (!hours.length) return { findings: [], health: null, level: 'learning' };
  const t0 = hours[0].from, base = hours.filter(x => x.from < t0 + 3 * DAY), recent = hours.slice(-16);
  const out = [];
  if (R.kind === 'humanoid') {
    const hot = HUMANOID_JOINTS.map((name, j) => ({ name, now: Math.max(...recent.map(x => x.jointC[j])), was: Math.max(...base.map(x => x.jointC[j])) }))
      .sort((a, b) => (b.now - b.was) - (a.now - a.was))[0];
    const level = hot.now >= JOINT_ACT_C ? 'act' : hot.now >= JOINT_WATCH_C || hot.now - hot.was >= 8 ? 'watch' : 'ok';
    out.push({ check: 'Joint temperature', level, detail: `${hot.name} reached ${Math.round(hot.now)} °C, against ${Math.round(hot.was)} °C in its first days${level === 'act' ? `. Above the ${JOINT_ACT_C} °C limit: inspect before the next shift` : ''}.` });
  }
  // Battery: hours of work a full charge gives, from the drain in hours without charging, recent against its first days.
  const bNow = runtimeOf(hours.slice(-80)), bWas = runtimeOf(base);
  if (bNow && bWas) {
    const drop = 1 - bNow / bWas;
    out.push({ check: 'Battery health', level: drop >= 0.25 ? 'act' : drop >= 0.12 ? 'watch' : 'ok',
      detail: `${bNow.toFixed(1)} h of work on a full charge, against ${bWas.toFixed(1)} h in its first days${drop >= 0.12 ? `: ${Math.round(drop * 100)}% less` : ''}.` });
  }
  const s = fleetStats(recent), b = fleetStats(base);
  const fr = s.done + s.failed ? s.failed / (s.done + s.failed) : 0, fb = b.done + b.failed ? b.failed / (b.done + b.failed) : 0;
  const top = Object.entries(s.fails).sort((a, b) => b[1] - a[1])[0];
  out.push({ check: 'Failed tasks', level: fr >= 0.08 ? 'act' : fr >= 0.03 && fr > 2 * fb ? 'watch' : 'ok',
    detail: `${s.failed} of ${s.done + s.failed} tasks failed in the last 16 running hours (${(fr * 100).toFixed(1)}%), against ${(fb * 100).toFixed(1)}% normally${top && fr >= 0.03 ? `. Most often: ${top[0].toLowerCase()}` : ''}.` });
  const due = serviceDue(R, hours);
  out.push({ check: 'Service', level: due.days <= 14 ? 'watch' : 'ok', detail: due.days <= 0 ? 'Service is overdue.' : `Service due in about ${due.days} days (${due.hours} running hours).` });
  const n = l => out.filter(f => f.level === l).length;
  const health = Math.max(5, 100 - 30 * n('act') - 12 * n('watch') - Math.round(10 * fr));
  return { findings: out, health, level: n('act') ? 'act' : n('watch') ? 'watch' : 'ok' };
}

// The checks as they stood at the end of each day, so a problem has the day it began: [{ at, findings }], oldest first,
// from the fifth day (the first three are its normal).
export function fleetDays(R, hours) {
  const out = []; if (!hours.length) return out;
  const last = hours.at(-1).from + 3600;
  for (let at = Math.floor(hours[0].from / DAY) * DAY + 4 * DAY, k = 0; at < last; at += DAY) {
    while (k < hours.length && hours[k].from < at + DAY) k++;
    out.push({ at, findings: fleetFindings(R, hours.slice(0, k)).findings });
  }
  return out;
}

// Hours of work from a full charge (0 to 100%), from hours that worked without charging. Median, so one odd hour
// doesn't move it.
export function runtimeOf(hours) {
  const v = hours.filter(x => !x.charge && x.work >= 20 && x.bat[0] > x.bat[1]).map(x => 100 / ((x.bat[0] - x.bat[1]) / x.work) / 60).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
}

// Running hours left until the next service (serviceLeft: hours left at the end of the demo's data), and roughly how
// many days that is at the robot's pace over the last week.
export function serviceDue(R, hours) {
  const end = hours.at(-1).from, lastWeek = hours.filter(x => x.from > end - WEEK).reduce((n, x) => n + x.work, 0) / 60 || 1;
  const left = Math.max(0, Math.round(R.serviceLeft));
  return { hours: left, days: Math.round(left / (lastWeek / 7)), every: R.serviceEvery };
}

// Where the robot is and what it is doing at the end of its data.
export function fleetNow(R, hours) {
  const x = hours.at(-1);
  if (!x) return { status: 'Offline', task: '', battery: null, area: R.area };
  const status = x.fault > 20 ? 'Fault' : x.charge > 0 && x.bat[1] < 60 ? 'Charging' : x.idle > 30 ? 'Idle' : 'Working';
  return { status, task: status === 'Working' ? R.task : status === 'Charging' ? 'Charging' : status === 'Idle' ? 'Waiting for work' : 'Stopped', battery: x.bat[1], area: status === 'Charging' ? 'Charging' : R.area, at: x.from };
}
