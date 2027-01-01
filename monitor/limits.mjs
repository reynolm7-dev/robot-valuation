// app engine
// Your own limits on a check, escalation when nobody answers and timed routines, worked out on past readings only.
// Nothing here sends anything, and a limit changes when a person would be told, never what a machine does. The built-in
// check (rules.mjs) always stays beside a site's own limit, and each result says which of the two spoke.
import { LIMITS, findings, fromWire, mergeSummaries, highest } from './rules.mjs';
import { WEEKDAYS } from './shifts.mjs';
import { localDay } from './automations.mjs';

const DAY = 86400, BASE_DAYS = 3, MIN_CYCLES = 10;
const RANK = { ok: 0, watch: 1, act: 2 };
const rise = (n, b) => b && n != null ? (n / b - 1) * 100 : null;
const times = (list, k) => list.map(v => Math.round(v * k));

// value(summary, baseline): the number the limit is set on, or null where the readings don't hold it. builtin: the
// built-in watch and act in the same unit. below: a lower value is the worse one. of(check): the built-in finding's name.
export const OWN_CHECKS = {
  temperature: { label: 'Joint temperature', unit: '°C', max: 150, builtin: LIMITS.temperatureC, of: c => c === 'Joint temperature', value: s => highest(s.maxTemperature) },
  stops: { label: 'Safety stops', unit: 'stops in an hour', max: 500, builtin: LIMITS.stopsPerHour, of: c => c === 'Safety stops', value: s => s.poweredMinutes > 0 ? s.stops.length / (s.poweredMinutes / 60) : null },
  producing: { label: 'Time producing', unit: '% of powered time', below: true, max: 100, builtin: times(LIMITS.productiveShare, 100), of: c => c === 'Time producing', value: s => s.productiveShare == null ? null : s.productiveShare * 100 },
  cycle: { label: 'Cycle time', unit: '% slower than in the first 3 days loaded', max: 500, builtin: times(LIMITS.cycleTimeRise, 100), of: c => c === 'Cycle time', value: (s, b) => s.cycles.length >= MIN_CYCLES ? rise(s.cycleSeconds, b?.cycleSeconds) : null },
  current: { label: 'Joint current', unit: '% above the first 3 days loaded', max: 500, builtin: times(LIMITS.currentRise, 100), of: c => / joint current$/.test(c),
    value: (s, b) => { if (s.cycles.length < MIN_CYCLES || !b?.meanCurrent) return null; const v = b.meanCurrent.map((x, j) => x >= 0.05 ? rise(s.meanCurrent[j], x) : null).filter(x => x != null); return v.length ? Math.max(...v) : null; } },
};

const num = (v, max) => v == null || (Number.isFinite(v) && v >= 0 && v <= max);
export function limitProblems(l) {
  const c = OWN_CHECKS[l?.check], out = [];
  if (!c) return ['Pick a check'];
  if (l.watch == null && l.act == null) return ['Give a number for Watch, Act now or both'];
  if (!num(l.watch, c.max) || !num(l.act, c.max)) return [`The numbers must be from 0 to ${c.max}`];
  if (l.watch != null && l.act != null && (c.below ? l.act >= l.watch : l.act <= l.watch)) out.push(`Act now must be ${c.below ? 'below' : 'above'} Watch`);
  return out;
}

const levelOf = (v, watch, act, below) => act != null && (below ? v < act : v >= act) ? 'act' : watch != null && (below ? v < watch : v >= watch) ? 'watch' : 'ok';
// Kept for a robot's hours as they were loaded: they are only ever replaced, never changed.
const bases = new WeakMap(), baselineOf = hours => { if (!bases.has(hours)) bases.set(hours, readBase(hours)); return bases.get(hours); };
// An hour and what the built-in checks say of it, kept the same way.
const hoursRead = new WeakMap(), judge = (h, base) => { let j = hoursRead.get(h); if (j?.base !== base) { const s = fromWire(h.summary); hoursRead.set(h, j = { base, s, again: findings(base, s) }); } return j; };
const readBase = hours => {
  const first = Math.min(...hours.map(h => Date.parse(h.periodFrom) / 1000)), until = first + BASE_DAYS * DAY;
  return { until, base: mergeSummaries(hours.filter(h => h.summary && Date.parse(h.periodFrom) / 1000 < until).map(h => fromWire(h.summary))) };
};
// The limit that applies to a robot: its own before the site's.
export const limitFor = (limits, check, serial) => limits.find(l => l.check === check && l.robot === serial) || limits.find(l => l.check === check && !l.robot);

// What your limits, beside the built-in checks, would have said in the last `days`: once a day for each robot and check.
// robots: [{ serial, name, hours }]. spoke: 'yours', 'built-in' or 'both'.
export function dryRun({ robots, limits, now, days = 14, tz = 'Europe/Dublin' }) {
  const out = new Map(), good = limits.filter(l => !limitProblems(l).length);
  for (const r of robots) {
    const applies = Object.keys(OWN_CHECKS).map(k => [k, limitFor(good, k, r.serial)]).filter(x => x[1]);
    if (!applies.length || !r.hours.length) continue;
    const { base, until } = baselineOf(r.hours);
    for (const h of r.hours) {
      const at = Date.parse(h.periodFrom) / 1000;
      if (!h.summary || at < now - days * DAY || at >= now) continue;
      const { s, again } = judge(h, base);
      for (const [k, l] of applies) {
        // Cycle time and current are compared with a robot's first days, so those days themselves say nothing. For these two the
        // built-in word is what the reader sent, worked out against its own first days, which may be older than what is loaded.
        const relative = k === 'cycle' || k === 'current';
        if (relative && at < until) continue;
        const c = OWN_CHECKS[k], value = c.value(s, base), built = relative && Array.isArray(h.findings) ? h.findings : again;
        if (value == null) continue;
        const own = levelOf(value, l.watch, l.act, c.below), builtin = built.filter(f => c.of(f.check)).reduce((a, f) => RANK[f.level] > RANK[a] ? f.level : a, 'ok');
        const level = RANK[own] > RANK[builtin] ? own : builtin;
        if (level === 'ok') continue;
        const key = `${r.serial}|${k}|${localDay(at, tz)}`, had = out.get(key);
        const row = had || { at, serial: r.serial, name: r.name, check: k, label: c.label, unit: c.unit, value, own: 'ok', builtin: 'ok', level: 'ok' };
        if (RANK[level] > RANK[row.level]) Object.assign(row, { at, value, level });
        if (RANK[own] > RANK[row.own]) row.own = own;
        if (RANK[builtin] > RANK[row.builtin]) row.builtin = builtin;
        out.set(key, row);
      }
    }
  }
  const rows = [...out.values()].sort((a, b) => b.at - a.at).map(r => ({ ...r, value: Math.round(r.value * 10) / 10,
    spoke: r.own !== 'ok' && r.builtin !== 'ok' ? 'both' : r.own !== 'ok' ? 'yours' : 'built-in' }));
  const n = k => rows.filter(r => r.spoke === k).length;
  return { rows, counts: { builtin: n('built-in'), yours: n('yours'), both: n('both') } };
}

// The first Act now of each day for each robot: from the findings its reader sent, and from your own Act now limits.
export function actNowMoments({ robots, limits = [], now, days = 14, tz = 'Europe/Dublin' }) {
  const all = [];
  for (const r of robots) for (const h of r.hours) {
    const at = Date.parse(h.periodFrom) / 1000, f = (h.findings || []).find(x => x.level === 'act');
    if (f && at >= now - days * DAY && at < now) all.push({ at, serial: r.serial, name: r.name, check: f.check });
  }
  for (const x of dryRun({ robots, limits, now, days, tz }).rows) if (x.own === 'act') all.push({ at: x.at, serial: x.serial, name: x.name, check: x.label });
  const seen = new Set();
  return all.sort((a, b) => a.at - b.at).filter(x => { const k = `${x.serial}|${localDay(x.at, tz)}`; return !seen.has(k) && !!seen.add(k); }).reverse();
}

// What counts as somebody answering: the first thing recorded about that robot, a note in the activity log or a task.
export function answersFrom({ activity = [], work = [], serials = [] }) {
  const out = [];
  for (const a of activity) if (a.subject?.startsWith('robot:')) out.push({ at: a.at, serial: a.subject.slice(6), what: `${a.who || 'Someone'}: ${a.what}` });
  for (const t of work) for (const s of serials) if (`${t.issue || ''} ${decodeURIComponentSafe(t.href || '')}`.split(/[^A-Za-z0-9._-]+/).includes(s)) out.push({ at: t.at, serial: s, what: `Task made: ${t.title}` });
  return out.sort((a, b) => a.at - b.at);
}
const decodeURIComponentSafe = s => { try { return decodeURIComponent(s); } catch { return s; } };

export function escalationProblems(e) {
  const steps = e?.steps;
  if (!Array.isArray(steps) || !steps.length) return ['Say who is told first'];
  if (steps.length > 3) return ['At most three people or teams'];
  if (steps.some(s => !String(s.who || '').trim() || s.who.length > 60)) return ['Name each person or team, up to 60 characters'];
  if (steps.some((s, i) => i ? !(Number.isInteger(s.after) && s.after >= 5 && s.after <= 1440 && s.after > steps[i - 1].after) : s.after !== 0)) return ['Each wait must be 5 to 1440 minutes, and longer than the one before'];
  return [];
}

// How long after an hour ends its file is usually in: the reader uploads as the hour closes and retries each minute.
export const UPLOAD_S = 300;
// Who would have been told about each alert, and when, up to the first recorded answer. An alert is named by the hour it
// is in (at); it could first have gone out (from) once that hour had ended and its file had arrived.
export function escalate({ alerts, steps, answers = [] }) {
  return alerts.map(a => {
    const from = a.at + 3600 + UPLOAD_S, answered = answers.find(x => x.serial === a.serial && x.at >= from) || null;
    return { ...a, from, answered, told: steps.map(s => ({ who: s.who, at: from + s.after * 60 })).filter((s, i) => !i || !answered || s.at < answered.at) };
  });
}

export const ROUTINE_SAYS = { readings: 'readings missing in the day before', checks: 'robots at Act now in the day before' };
export function routineProblems(r) {
  const out = [];
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r?.time || '')) out.push('Give a time like 07:30');
  if (!Array.isArray(r?.days) || !r.days.length || r.days.some(d => !WEEKDAYS.includes(d))) out.push('Pick at least one day');
  if (!String(r?.who || '').trim() || r.who.length > 60) out.push('Say who it is for, up to 60 characters');
  if (!ROUTINE_SAYS[r?.what]) out.push('Pick what it says');
  return out;
}

// The times a routine would have run in the last `days`, newest first, on the factory's clock.
export function routineRuns({ routine, tz = 'Europe/Dublin', now, days = 7 }) {
  const clock = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const onClock = t => { const p = Object.fromEntries(clock.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value])); return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) / 1000; };
  const out = [];
  for (let k = days; k >= 0; k--) {
    const date = localDay(now - k * DAY, tz), guess = Date.parse(`${date}T${routine.time}:00Z`) / 1000, t = guess - (onClock(guess) - guess);
    const weekday = WEEKDAYS[(new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7];
    if (t > now - days * DAY && t <= now && routine.days.includes(weekday)) out.push(t);
  }
  return [...new Set(out)].sort((a, b) => b - a);
}

// What needs a person: what your own limit caught in the last day. What a built-in check also said is a finding already.
// same: the built-in check's own ids for that robot, which the inbox may list already.
const JOINT_CHECKS = ['Base', 'Shoulder', 'Elbow', 'Wrist 1', 'Wrist 2', 'Wrist 3'].map(j => `${j} joint current`);
export function attention({ run, now }) {
  const out = new Map();
  for (const x of run?.rows || []) { // newest first, so the newest of each robot and check is kept
    const id = `readers:${x.serial}:${x.check}`;
    if (x.spoke !== 'yours' || x.at < now - DAY || out.has(id)) continue;
    out.set(id, { id, source: 'readers', sev: x.level === 'act' ? 'crit' : 'warn', name: x.name, title: 'Past your limit',
      fact: `${x.label} reached ${x.value} ${x.value === 1 ? x.unit.replace(/^stops/, 'stop') : x.unit}, past your limit`, next: 'Look at the robot and say whether the limit is right', href: '#/readers/alerts',
      same: (x.check === 'current' ? JOINT_CHECKS : [x.label]).map(c => `${x.serial}:${c}`) });
  }
  return [...out.values()];
}
