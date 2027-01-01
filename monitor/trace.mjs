// What a finding's check read over time, ready to draw: one value a running hour for an arm or one a day for a machine, a
// mobile robot or a humanoid, with the robot's own normal and the limits the check uses. Repeated stops and alarms are
// counted by day instead, the finding's own apart from the others. Pure functions, no I/O: the finding's page draws it
// (site/app/findings-page.js).
import { fromWire, LIMITS, JOINTS, highest } from './rules.mjs';
import { machinePeriod, SIGNALS, MACHINE_LIMITS } from './machines.mjs';
import { HUMANOID_JOINTS, JOINT_WATCH_C, JOINT_ACT_C, fleetStats, runtimeOf } from './fleet.mjs';
import { dayStart } from './business.mjs';

const DAY = 86400, HOUR = 3600, BEFORE = 7 * DAY;
const t = h => Date.parse(h.periodFrom) / 1000;
const median = a => { const s = Float64Array.from(a).sort(), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const low = s => s ? s[0].toLowerCase() + s.slice(1) : s;
const flagged = x => x?.level === 'watch' || x?.level === 'act';
const high = (n, [w, a]) => ({ normal: n, watch: n * (1 + w), act: n * (1 + a), worse: 'high' }), below = (n, [w, a]) => ({ normal: n, watch: n * (1 - w), act: n * (1 - a), worse: 'low' });
const CURRENT = / joint current$/;

// How each check of an arm is read from an hour's summary (s) and from its first days (b).
function armCheck(check, b) {
  if (CURRENT.test(check)) { const j = JOINTS.indexOf(check.replace(CURRENT, ''));
    return j < 0 || b.meanCurrent?.[j] == null ? null : { what: `${JOINTS[j]} joint current while moving`, each: 'the middle of that hour\'s cycles', unit: 'A', digits: 2, of: s => s.meanCurrent[j], ...high(b.meanCurrent[j], LIMITS.currentRise) }; }
  if (check === 'Cycle time') return b.cycleSeconds ? { what: 'Time for one cycle', each: 'the middle of that hour\'s cycles', unit: 's', digits: 1, of: s => s.cycleSeconds, ...high(b.cycleSeconds, LIMITS.cycleTimeRise) } : null;
  if (check === 'Joint temperature') return { what: 'Temperature of the hottest joint', each: 'the hottest reading of that hour', unit: '°C', digits: 0, of: s => highest(s.maxTemperature), normal: highest(b.maxTemperature), watch: LIMITS.temperatureC[0], act: LIMITS.temperatureC[1], worse: 'high' };
  if (check === 'Grip time') return b.grips?.length ? { what: 'Time for the gripper to close', each: 'the middle of that hour\'s grips', unit: 'ms', digits: 0, of: s => s.grips?.length ? median(s.grips) * 1000 : null, ...high(median(b.grips) * 1000, LIMITS.gripTimeRise) } : null;
  if (check === 'Vacuum at pick') return b.vacuum?.length ? { what: 'Vacuum at the pick', each: 'the middle of that hour\'s picks', unit: '', digits: 2, of: s => s.vacuum?.length ? median(s.vacuum) : null, ...below(median(b.vacuum), LIMITS.vacuumDrop) } : null;
  if (check === 'Time producing') return { what: 'Share of its time producing', each: 'one hour', unit: '%', digits: 0, of: s => s.productiveShare == null ? null : s.productiveShare * 100, normal: b.productiveShare == null ? null : b.productiveShare * 100, watch: LIMITS.productiveShare[0] * 100, act: LIMITS.productiveShare[1] * 100, worse: 'low' };
  return null;
}
// The same for a machine: p is one day of it, b its first three days.
function machineCheck(check, kind, b) {
  const sig = (SIGNALS[kind] || []).find(s => s.label === check), share = (state, lim) => ({ each: 'one day', unit: '%', digits: 0, of: p => p.share(state) == null ? null : p.share(state) * 100, normal: (b.share(state) || 0) * 100, watch: lim ? lim[0] * 100 : null, act: lim ? lim[1] * 100 : null, worse: 'high' });
  if (sig) return b.signals[sig.key] ? { what: sig.label, each: 'the middle of that day\'s hours', unit: sig.unit, digits: sig.digits, of: p => p.signals[sig.key], ...(sig.rise ? high(b.signals[sig.key], sig.rise) : below(b.signals[sig.key], sig.drop)) } : null;
  if (/^Blocked/.test(check)) return { what: 'Share of its time waiting for the next machine', ...share('blocked', MACHINE_LIMITS.blockedShare) };
  if (check === 'Waiting for parts') return { what: 'Share of its time waiting for parts', ...share('starved', MACHINE_LIMITS.starvedShare) };
  if (check === 'Time running') { const r = share('running'); return { what: 'Share of its time running', ...r, watch: r.normal - 10, worse: 'low' }; }
  return null;
}
// And for a mobile robot or a humanoid: hs is one day of its hours, b its first three days.
function fleetCheck(check, fact, b) {
  if (check === 'Joint temperature') { const j = Math.max(0, HUMANOID_JOINTS.findIndex(n => String(fact).startsWith(n))), hot = hs => Math.max(...hs.map(h => h.jointC?.[j] ?? -Infinity));
    return { what: `Temperature of the ${low(HUMANOID_JOINTS[j])}`, each: 'the hottest reading of that day', unit: '°C', digits: 0, of: hot, normal: hot(b), watch: JOINT_WATCH_C, act: JOINT_ACT_C, worse: 'high' }; }
  if (check === 'Battery health') { const n = runtimeOf(b); return n ? { what: 'Hours of work on a full charge', each: 'one day', unit: 'h', digits: 1, of: runtimeOf, ...below(n, [0.12, 0.25]) } : null; }
  const failed = hs => { const s = fleetStats(hs), n = s.done + s.failed; return n ? s.failed / n * 100 : null; };
  if (check === 'Failed tasks') return { what: 'Share of its tasks that failed', each: 'one day', unit: '%', digits: 1, of: failed, normal: failed(b), watch: 3, act: 8, worse: 'high' };
  return null;
}
const byDay = (list, at) => { const m = new Map(); for (const x of list) { const d = Math.floor(at(x) / DAY) * DAY; if (!m.has(d)) m.set(d, []); m.get(d).push(x); } return [...m].sort((a, b) => a[0] - b[0]); };

// The time the drawing covers: from a week before it began, so its normal shows, to now while it is open, else to a
// little after its last step.
function span(f, first, now) {
  const last = Math.max(f.last + (f.repairs?.length ? 0 : 2 * DAY), f.result?.to || 0, ...(f.repairs || []).map(r => r.at));
  return { from: Math.max(first, f.from - BEFORE), to: f.open ? now : Math.min(now, last + DAY) };
}
function days(from, to, timezone) {
  const out = []; for (let at = dayStart(from, timezone); at < to; at = dayStart(at + 36 * HOUR, timezone)) out.push({ at, same: 0, other: 0 }); return out;
}
function count(f, list, isSame, names, w, timezone) {
  const out = days(w.from, w.to, timezone);
  if (!out.length) return null;   // the stops that are kept begin after this finding ended
  for (const x of list) { const d = out.findLast(y => y.at <= x.at); if (d && x.at < w.to) d[isSame(x) ? 'same' : 'other']++; }
  return { form: 'count', step: 'day', names, days: out, from: w.from, to: w.to };
}
const SIGN = { current: j => `after a current jump${j ? ` on the ${low(j)}` : ''}`, speed: () => 'after someone slowed it down', hot: j => `with a hot ${low(j || 'joint')}` };

// f: a finding from ledger(). src holds what its robot sent:
//   arm      { hours, base (the merged first days), stories (stopStory() of each stop), stopsSince (when those begin) }
//   machine  { machine (one of byMachine()) }
//   others   { robot, hours }
// with now (seconds) and timezone. Returns null when there is nothing to draw, else
//   { form: 'line', step, what, each, unit, digits, normal, watch, act, worse, points: [{ at, v, hit? }], from, to, repairs }
//   { form: 'count', step: 'day', names: { same, other }, days: [{ at, same, other }], from, to, repairs }
export function traceFor(f, src = {}) {
  const x = read(f, src); if (!x) return null;
  return { ...x, repairs: (f.repairs || []).filter(r => r.at >= x.from && r.at <= x.to).map(({ at, what }) => ({ at, what })) };
}
function read(f, { hours = [], base = null, stories = [], stopsSince = null, machine = null, robot = null, now, timezone = 'UTC' }) {
  if (f.kind === 'machine') {
    if (!machine?.hours?.length) return null;
    const first = t(machine.hours[0]), b = machinePeriod(machine.hours, first, first + 3 * DAY), w = span(f, first, now);
    if (f.check === 'Alarms') { const top = String(f.fact).match(/Most often: (.+?) \(\d+\)/)?.[1] || null;
      return count(f, machine.hours.flatMap(h => h.summary?.alarms || []), a => !top || a.text === top, { same: top || 'Alarms', other: 'Other alarms' }, w, timezone); }
    const c = b && machineCheck(f.check, machine.machine.kind, b); if (!c) return null;
    return line(c, 'day', byDay(machine.hours, t).map(([at, hs]) => { const p = machinePeriod(hs, at, at + DAY); return { at, v: p ? c.of(p) : null }; }), w);
  }
  if (!hours.length) return null;
  if (f.kind !== 'arm') {
    const hs = [...hours].sort((p, q) => p.from - q.from), first = hs[0].from, c = fleetCheck(f.check, f.fact, hs.filter(h => h.from < first + 3 * DAY));
    return c && robot ? line(c, 'day', byDay(hs, h => h.from).map(([at, list]) => ({ at, v: c.of(list) })), span(f, first, now)) : null;
  }
  const hs = hours.filter(h => h.summary?.samples > 0).sort((p, q) => t(p) - t(q)); if (!hs.length) return null;
  const w = span(f, t(hs[0]), now);
  if (f.check === 'Safety stops') {
    const k = f.cause, same = s => !k || (s.kind === k.kind && (s.signs || []).some(x => x.kind === k.sign && (k.joint == null || x.joint === k.joint)));
    return count(f, stories, same, { same: k ? `${k.kind || 'Stop'}s ${SIGN[k.sign]?.(k.joint) || 'with the same sign'}` : 'Stops', other: 'Other stops' }, { ...w, from: Math.max(w.from, stopsSince ?? 0) }, timezone);
  }
  const c = base && armCheck(f.check, base); if (!c) return null;
  return line(c, 'hour', hs.map(h => ({ at: t(h), v: h.summary.cycles?.length || !/time$|current$/i.test(f.check) ? c.of(fromWire(h.summary)) : null, hit: flagged(h.findings?.find(x => x.check === f.check)) })), w);
}
function line({ of, ...c }, step, all, w) {
  const points = all.filter(p => p.v != null && Number.isFinite(p.v) && p.at >= Math.floor(w.from / (step === 'day' ? DAY : 1)) * (step === 'day' ? DAY : 1) && p.at < w.to);
  return points.length ? { form: 'line', step, ...c, points, ...w } : null;
}
