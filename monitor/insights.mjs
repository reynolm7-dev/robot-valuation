// Analysis across weeks and causes, for the app's Line page, robot pages and journal. Pure functions, no I/O.
//   downtime:   where a robot's lost producing time went this week, by stop cause (a Pareto of minutes)
//   oee:        availability, speed and quality, only from what was measured
//   weekStats / weekOnWeek: each week's key figures, and this week against last week and the weeks before
//   goals:      the journal: one goal for each check that isn't OK, ticked off when the latest day of data meets it
import { fromWire, mergeSummaries, LIMITS, PRODUCING_DROP, JOINTS, highest } from './rules.mjs';
import { stopStory, sinceFix } from './stops.mjs';

const DAY = 86400, WEEK = 7 * DAY;
const t = h => Date.parse(h.periodFrom) / 1000;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const clamp = v => Math.max(0, Math.min(1, v));
const merged = (hours, from, to) => mergeSummaries(hours.filter(h => h.summary?.samples && t(h) >= from && t(h) < to).map(h => fromWire(h.summary)));

const SIGN = { speed: 'Speed turned down before the stop', moving: 'Arm still moving when it stopped', hot: 'Hot joint before the stop' };

// The label a stop is counted under: the cause someone noted, else the first sign in its readings, else its kind.
export function causeLabel(story, causes = {}) {
  const noted = story.id != null && causes[story.id]?.text;
  if (noted) return { label: noted, noted: true };
  const s = story.signs?.[0];
  if (s) return { label: s.kind === 'current' ? `${s.joint} current jump before the stop` : SIGN[s.kind] || s.kind, noted: false };
  return { label: `${story.kind}, no clear sign`, noted: false };
}

// Lost time is powered time the program wasn't running. Stops with a recording count the seconds until the robot was
// producing again (at least a minute when the recording ended first); the rest of the lost time (breaks, waiting, changeovers, and stops with no recording) is one row.
// Why the program wasn't running, given at the cell one hour at a time (the monitor sees that it stopped, not why).
// Kept in the site settings as { [serial]: { [hour start, unix seconds]: index into REASONS } }, so the order is fixed:
// add new reasons at the end only.
export const REASONS = ['Break', 'Waiting for parts', 'Changeover', 'Fault or jam', 'Maintenance', 'No one at the cell', 'Other'];

// The hours this robot lost time for other reasons than safety stops: powered time the program wasn't running, less
// the stops recorded in that hour. Newest first. minMinutes leaves out hours that lost only a few minutes.
export function lostHours({ hours, events = [], start, end, minMinutes = 0 }) {
  const stops = events.filter(e => e.at >= start && e.at < end).map(stopStory);
  return hours.filter(h => h.summary?.samples && t(h) >= start && t(h) < end).map(h => {
    const s = fromWire(h.summary), from = t(h), to = from + 3600;
    const stopS = stops.filter(x => x.at >= from && x.at < to).reduce((n, x) => n + (x.seconds ?? 60), 0);
    return { from, lostS: Math.max(0, s.poweredMinutes * 60 * (1 - (s.productiveShare ?? 0)) - stopS) };
  }).filter(x => x.lostS >= minMinutes * 60).sort((a, b) => b.from - a.from);
}

export function downtime({ hours, events = [], start, end, causes = {}, reasons = null }) {
  const now = merged(hours, start, end);
  if (!now) return null;
  const poweredS = now.poweredMinutes * 60, producingS = (now.productiveShare ?? 0) * poweredS;
  const lostS = Math.max(0, poweredS - producingS);
  const groups = new Map();
  const stories = events.filter(e => e.at >= start && e.at < end).map(e => ({ ...stopStory(e), id: e.id ?? null }));
  for (const s of stories) {
    const { label, noted } = causeLabel(s, causes);
    const g = groups.get(label) ?? { label, noted, kind: 'stop', stops: 0, seconds: 0, unmeasured: 0 };
    // A stop whose recording ended before the robot was back counts as the minute the recording covers: at least that.
    g.stops++; if (s.seconds != null) g.seconds += s.seconds; else { g.seconds += 60; g.unmeasured++; }
    groups.set(label, g);
  }
  const stopS = [...groups.values()].reduce((n, g) => n + g.seconds, 0);
  const unrecorded = Math.max(0, now.stops.length - stories.length);
  const rows = [...groups.values()];
  const otherS = Math.max(0, lostS - stopS);
  // Hours given a reason at the cell split the rest of the lost time; what's left has no reason yet.
  let given = 0;
  if (reasons && Object.keys(reasons).length) {
    const byReason = new Map();
    for (const h of lostHours({ hours, events, start, end })) {
      const k = reasons[h.from]; if (k == null || !REASONS[k] || !h.lostS) continue;
      byReason.set(k, (byReason.get(k) || 0) + h.lostS);
    }
    const sum = [...byReason.values()].reduce((a, b) => a + b, 0), scale = sum > otherS ? otherS / sum : 1;
    for (const [k, v] of byReason) { rows.push({ label: REASONS[k], kind: 'reason', noted: true, stops: 0, seconds: v * scale, unmeasured: 0 }); given += v * scale; }
  }
  rows.push({ label: given ? 'Program not running, no reason given yet' : 'Program not running for other reasons', kind: 'other', stops: unrecorded, seconds: Math.max(0, otherS - given), unmeasured: 0 });
  const rank = k => k === 'stop' ? 0 : k === 'reason' ? 1 : 2;
  rows.sort((a, b) => rank(a.kind) - rank(b.kind) || b.seconds - a.seconds);
  return { poweredS, producingS, lostS, rows };
}

// OEE from what was measured this week. Availability: share of switched-on time the program ran. Speed: the cycles
// made against the time they'd take at the ideal cycle (the site's target cycle, else this robot's own normal from its
// first days), capped at 100%. Quality: good parts over inspected parts, only when inspection results were linked.
export function oee({ now, base, target = null, quality = null }) {
  if (!now?.poweredMinutes) return null;
  const availability = now.productiveShare ?? null;
  const producingS = (now.productiveShare ?? 0) * now.poweredMinutes * 60;
  const ideal = target ?? base?.cycleSeconds ?? null;
  const rawSpeed = ideal && producingS > 0 ? now.cycles.length * ideal / producingS : null;
  const q = quality?.parts ? 1 - quality.fails / quality.parts : null;
  const parts = [availability, rawSpeed == null ? null : Math.min(1, rawSpeed), q];
  return { availability, speed: parts[1], faster: rawSpeed != null && rawSpeed > 1, quality: q, inspected: quality?.parts ?? 0,
    ideal, idealFrom: target ? 'target' : 'normal', cycles: now.cycles.length,
    oee: parts.every(v => v != null) ? parts.reduce((a, b) => a * b, 1) : null,
    withoutQuality: availability != null && parts[1] != null ? availability * parts[1] : null };
}

// One row of figures for each 7-day window back from `end`, newest first, for windows that have data.
export function weekStats(hours, { end, weeks = 7, partsPerCycle = null } = {}) {
  const out = [];
  for (let k = 0; k < weeks; k++) {
    const to = end - k * WEEK, from = to - WEEK, s = merged(hours, from, to);
    if (!s?.poweredMinutes) continue;
    const n = s.cycles.length;
    out.push({ from, to, k,
      parts: partsPerCycle ? n * partsPerCycle : n,
      producing: s.productiveShare,
      cycle: s.cycleSeconds,
      stops: s.stops.length,
      whPerPart: s.energyWh != null && n ? s.energyWh / (n * (partsPerCycle || 1)) : null,
      hottest: highest(s.maxTemperature) });
  }
  return out;
}

export const WEEK_METRICS = [
  { key: 'parts', label: 'Parts made', up: true, fmt: v => Math.round(v).toLocaleString('en-IE') },
  { key: 'producing', label: 'Time producing', up: true, fmt: v => `${Math.round(v * 100)}%`, points: true },
  { key: 'cycle', label: 'Cycle time', up: false, fmt: v => `${v.toFixed(1)} s` },
  { key: 'stops', label: 'Safety stops', up: false, fmt: v => String(Math.round(v)), count: true },
  { key: 'whPerPart', label: 'Energy a part', up: false, fmt: v => `${v.toFixed(1)} Wh` },
  { key: 'hottest', label: 'Hottest joint', up: false, fmt: v => `${v.toFixed(0)} °C`, abs: true },
];

// This week against last week and the average of the weeks before it. `moved`: the figure that changed most against
// last week, when it changed enough to matter (5% of its value, 3 points of time producing, 2 stops, 3 °C).
export function weekOnWeek(stats) {
  const [now, last, ...rest] = stats;
  if (!now || now.k !== 0) return null;
  const prior = [last, ...rest].filter(Boolean);
  const rows = WEEK_METRICS.map(m => {
    const v = now[m.key], l = last?.[m.key] ?? null;
    const hist = prior.map(w => w[m.key]).filter(x => x != null);
    const avg = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : null;
    if (v == null) return null;
    const diff = l == null ? null : v - l;
    const size = diff == null ? 0 : m.count ? Math.abs(diff) / 2 : m.points ? Math.abs(diff) / 0.03 : m.abs ? Math.abs(diff) / 3 : l ? Math.abs(diff / l) / 0.05 : 0;
    // Changes under a fifth of the size that matters read as steady, not better or worse.
    const better = diff == null || size < 0.2 ? null : (diff > 0) === m.up;
    return { ...m, now: v, last: l, avg, weeks: hist.length, diff, better, size };
  }).filter(Boolean);
  const moved = rows.filter(r => r.size >= 1).sort((a, b) => b.size - a.size)[0] ?? null;
  return { rows, moved, weeksBefore: prior.length };
}

// The latest day of data: the figures the journal checks a goal against.
function lastDay(hours, end) {
  const s = merged(hours, end - DAY, end);
  return s && { cycle: s.cycleSeconds, current: s.meanCurrent, producing: s.productiveShare, hottest: highest(s.maxTemperature) };
}

// The journal for one robot. a: analyseRobot's result; events: every stop window on record (for the days since the
// last stop and whether a noted fix held). Each goal: { check, title, target, progress 0 to 1, met, detail }.
export function goals(a, { hours, events = [], causes = {} }) {
  if (!a?.now) return [];
  const out = [], day = lastDay(hours, a.end);
  const toward = (start, latest, target) => start === target ? (latest <= target ? 1 : 0) : clamp((start - latest) / (start - target));
  for (const f of a.findings.filter(x => x.level !== 'ok')) {
    if (f.check === 'Safety stops') {
      const last = Math.max(...events.filter(e => e.at <= a.end).map(e => e.at), -Infinity);
      const days = Number.isFinite(last) ? (a.end - last) / DAY : 7;
      out.push({ check: f.check, title: 'A week without a safety stop', progress: clamp(days / 7), met: days >= 7,
        detail: Number.isFinite(last) ? `${days < 1 ? 'Under a day' : `${Math.floor(days)} day${Math.floor(days) === 1 ? '' : 's'}`} since the last one.` : 'No stops on record.' });
    } else if (f.check === 'Cycle time' && a.base?.cycleSeconds && day?.cycle) {
      const target = a.base.cycleSeconds * (1 + LIMITS.cycleTimeRise[0]);
      out.push({ check: f.check, title: 'Cycle time back to normal', progress: toward(a.now.cycleSeconds, day.cycle, target), met: day.cycle <= target,
        detail: `Latest day ${day.cycle.toFixed(1)} s a cycle. The goal is ${target.toFixed(1)} s or less, within 10% of its normal ${a.base.cycleSeconds.toFixed(1)} s.` });
    } else if (f.check.endsWith(' joint current')) {
      const j = JOINTS.indexOf(f.check.replace(' joint current', '')), b = a.base?.meanCurrent?.[j], v = day?.current?.[j];
      if (j < 0 || b == null || v == null) continue;
      const target = b * (1 + LIMITS.currentRise[0]);
      out.push({ check: f.check, title: `${JOINTS[j]} joint current back to normal`, progress: toward(a.now.meanCurrent[j], v, target), met: v <= target,
        detail: `Latest day ${v.toFixed(2)} A while moving. The goal is ${target.toFixed(2)} A or less, within 15% of its normal ${b.toFixed(2)} A.` });
    } else if (f.check === 'Time producing' && day?.producing != null) {
      const own = a.base?.productiveShare, target = own == null ? LIMITS.productiveShare[0] : Math.min(LIMITS.productiveShare[0], own - PRODUCING_DROP);
      out.push({ check: f.check, title: `Producing ${Math.round(target * 100)}% of the time it's on`, progress: toward(-a.now.productiveShare, -day.producing, -target), met: day.producing >= target,
        detail: `Latest day ${Math.round(day.producing * 100)}%. This week ${Math.round(a.now.productiveShare * 100)}%.` });
    } else if (f.check === 'Joint temperature' && day?.hottest != null) {
      const target = LIMITS.temperatureC[0], start = highest(a.now.maxTemperature);
      out.push({ check: f.check, title: `Every joint under ${target} °C`, progress: toward(start, day.hottest, target), met: day.hottest < target,
        detail: `Hottest in the latest day ${day.hottest.toFixed(0)} °C.` });
    }
  }
  // A noted fix: does it hold for two weeks with no stop showing the same sign?
  const stories = events.filter(e => e.at <= a.end).map(e => ({ ...stopStory(e), id: e.id ?? null }));
  const noted = stories.filter(s => s.id != null && causes[s.id]?.text).sort((x, y) => y.at - x.at)[0];
  if (noted) {
    const s = sinceFix(stories, noted), days = (a.end - noted.at) / DAY, back = s.same > 0;
    out.push({ check: 'Fix', title: `The fix for "${causes[noted.id].text}" holds for 14 days`, progress: back ? 0 : clamp(days / 14), met: !back && days >= 14,
      detail: back ? `${s.same} stop${s.same === 1 ? '' : 's'} with the same sign since the cause was noted.` : `${Math.floor(days)} of 14 days with no stop showing the same sign.` });
  }
  return out;
}

// Program log: which program the robot had loaded, hour by hour, and how each run of it went. Hours from monitors that
// don't send the program (before it was recorded) are left out. Runs are newest first; each carries the hours, cycles,
// mean cycle time, share of switched-on time producing and stops while that program was loaded, so a change that made
// cycles slower or brought stops shows next to the run before it.
export function programLog(hours) {
  const runs = [];
  let cur = null;
  for (const h of [...hours].sort((a, b) => Date.parse(a.periodFrom) - Date.parse(b.periodFrom))) {
    const p = h.programs, s = h.summary;
    if (!p || p.loaded === undefined) { cur = null; continue; }
    const from = Date.parse(h.periodFrom) / 1000, to = Date.parse(h.periodTo || h.periodFrom) / 1000 + (h.periodTo ? 0 : 3600);
    // The program loaded at the start of the hour is the one before its first change.
    const names = [p.changes?.length ? (cur?.name ?? null) : p.loaded, ...(p.changes || []).map(c => c[1])];
    const marks = [from, ...(p.changes || []).map(c => c[0]), to];
    names.forEach((name, i) => {
      const a = marks[i], b = marks[i + 1];
      if (b <= a) return;
      if (!cur || cur.name !== name) { cur = { name, from: a, to: b, hours: 0, cycles: 0, cycleS: 0, poweredS: 0, producingS: 0, stops: 0 }; runs.push(cur); }
      cur.to = b;
      const part = (b - a) / Math.max(1, to - from);
      cur.hours += part;
      if (!s) return;
      const cyc = (s.cycles || []).filter(c => c[0] >= a && c[0] < b);
      cur.cycles += cyc.length; cur.cycleS += cyc.reduce((t, c) => t + c[1], 0);
      cur.poweredS += (s.poweredMinutes || 0) * 60 * part; cur.producingS += (s.poweredMinutes || 0) * 60 * part * (s.productiveShare ?? 0);
      cur.stops += (s.stops || []).filter(x => x.at >= a && x.at < b).length;
    });
  }
  return runs.map(r => ({ name: r.name, from: r.from, to: r.to, hours: r.hours, cycles: r.cycles,
    meanCycle: r.cycles ? r.cycleS / r.cycles : null, producingShare: r.poweredS ? r.producingS / r.poweredS : null, stops: r.stops })).reverse();
}

// Service due: by running hours, by months, by cycles, or any of these together, whichever falls first. The intervals come
// from the site's own plan (the integrator's or the maker's), never from Halberd. Hours are counted from the last service, or
// from the first reading held, and at the rate of the last 14 days say when the next one falls due. Times in seconds.
// A site holds only its latest weeks of readings (data.js), so the other two are stricter. Months need the last service's
// date and are judged against `today`, also when the robot has been silent. Cycles are counted only when the last service is
// inside the readings held. Where either cannot be told, the result has no due date (`unknown`) and `says` what is missing.
// With only hours set the result is the hours one, as it always was. A date or cycles result carries `says`, the sentence a
// page shows instead of its hours, and `days`; `note` is what is missing beside a result that does stand.
export function serviceDue({ hours, everyHours, everyMonths = 0, everyCycles = 0, lastService = null, now = null, today = null }) {
  const dated = everyMonths > 0, cycled = everyCycles > 0;
  if (!(everyHours > 0 || dated || cycled) || (!hours?.length && !dated && !cycled)) return null;   // a date or cycles interval that is set is still set with no readings
  const t = h => Date.parse(h.periodFrom) / 1000, sorted = [...(hours || [])].sort((a, b) => t(a) - t(b));
  const end = now ?? (sorted.length ? Date.parse(sorted.at(-1).periodTo || sorted.at(-1).periodFrom) / 1000 : today);
  const first = sorted.length ? t(sorted[0]) : null, since = lastService != null ? lastService : first, fromService = lastService != null;
  // What has been used since, and a day of the last 14: switched-on hours, or cycles.
  const count = (of, every) => { const used = sorted.filter(h => t(h) >= since).reduce((n, h) => n + of(h), 0);
    const perDay = sorted.filter(h => t(h) >= end - 14 * 86400).reduce((n, h) => n + of(h), 0) / 14, left = every - used;
    return { since, fromService, used, left, perDay, dueAt: left <= 0 ? end : perDay > 0 ? end + left / perDay * 86400 : null, overdue: left <= 0 }; };
  const byHours = everyHours > 0 && sorted.length ? { everyHours, ...count(h => (h.summary?.poweredMinutes || 0) / 60, everyHours) } : null;
  if (!dated && !cycled) return byHours;
  const day = today ?? end, days = dueAt => dueAt == null ? null : Math.max(0, Math.ceil((dueAt - day) / 86400)), n0 = v => Math.round(v).toLocaleString('en-IE');
  const long = s => new Date(s * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const missing = (by, says) => ({ by, since: lastService, fromService, dueAt: null, overdue: false, days: null, unknown: true, says });
  const all = byHours ? [byHours] : [];
  if (dated && lastService == null) all.push(missing('date', `The last service is not known, so the ${everyMonths}-month interval cannot be dated. Enter the last service`));
  else if (dated) {
    const d = new Date(lastService * 1000), of = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + Math.round(everyMonths));
    d.setUTCDate(Math.min(of, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
    const dueAt = d.getTime() / 1000, overdue = dueAt <= day, every = everyMonths === 1 ? 'every month' : `every ${everyMonths} months`;
    all.push({ by: 'date', everyMonths, since, fromService, dueAt, overdue, days: days(dueAt), says: overdue ? `Past its date, ${long(dueAt)}, ${every}` : `Due by date on ${long(dueAt)}, ${every}` });
  }
  if (cycled) {
    const cycles = h => h.summary?.cycles?.length || 0;
    if (!sorted.length || lastService == null || lastService < first) {
      // A service that is recorded is named; only one that is not is asked for.
      const count = sorted.length ? n0(sorted.reduce((n, h) => n + cycles(h), 0)) : null;
      all.push(missing('cycles', lastService == null
        ? `${count == null ? 'No readings are held, so the cycles cannot be counted' : `Cycles since the last service are not all here: ${count} counted since ${long(first)}`}. Enter the last service`
        : `The last service is recorded as ${long(lastService)}${count == null ? '. No readings are held, so the cycles since then cannot be counted' : `, before the readings held begin, so the cycles since then cannot be counted: ${count} counted since ${long(first)}`}`));
    } else {
      const c = count(cycles, everyCycles);
      all.push({ by: 'cycles', everyCycles, ...c, days: days(c.dueAt), says: c.overdue ? `${n0(-c.left)} cycles past the ${n0(everyCycles)} between services` : `${n0(c.left)} cycles left of ${n0(everyCycles)} between services` });
    }
  }
  if (!all.length) return null;
  // Past due beats not yet, then the earlier date; what cannot be dated comes last.
  const when = x => x.unknown ? 2 : x.dueAt == null ? 1 : 0;
  const pick = [...all].sort((a, b) => b.overdue - a.overdue || (a.overdue ? 0 : when(a) - when(b) || (a.dueAt ?? 0) - (b.dueAt ?? 0)))[0];
  const note = all.filter(x => x.unknown && x !== pick).map(x => x.says).join('. ');
  return note ? { ...pick, note } : pick;
}
export const hasService = s => ['everyHours', 'everyMonths', 'everyCycles'].some(k => +s?.[k] > 0);
// The few fields of a due service that the lists, the inbox and George read.
export const serviceRow = s => !s ? null : s.says ? { hours: null, days: s.days, every: null, overdue: s.overdue, says: s.says, ...(s.unknown && { unknown: true, ...(s.fromService && { fromService: true }) }) }
  : { hours: Math.round(s.left), days: s.perDay ? Math.max(0, Math.round(s.left / s.perDay)) : null, every: s.everyHours, overdue: s.overdue, ...(s.note && { note: s.note, ...(s.fromService && { fromService: true }) }) };
// A list sorted into groups by key(item), in the order the groups first appear. Map.groupBy does this, but not in browsers before 2024.
export function groupsOf(list, key) { const m = new Map(); for (const x of list) { const k = key(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); } return m; }
export const undated = rows => rows.filter(r => r.service && (r.service.unknown || r.service.note));
// What a page offers beside a service, and whether its date or count really runs from the last service.
export const serviceAsk = s => !(s.unknown || s.note) ? 'Change the interval or the last service date' : s.fromService ? 'Change the service' : 'Enter the last service';
export const countedFrom = s => !!s.fromService && !s.unknown;
// Rows with a service, the one to see to first: overdue ones, then by due date. With hours alone, by hours left, as before.
export function sortServices(rows) {
  const byDate = rows.some(r => r.service.says || r.service.note), key = r => byDate ? r.service.days ?? 1e9 : r.service.hours;
  return [...rows].sort((a, b) => (a.service.overdue ? -1 : 0) - (b.service.overdue ? -1 : 0) || key(a) - key(b));
}

// A calendar file (.ics) with one all-day event per due service, for Outlook, Google Calendar or Apple Calendar.
export function serviceIcs(items, { stamp = Date.now() / 1000 } = {}) {
  const d = s => new Date(s * 1000).toISOString().slice(0, 10).replace(/-/g, '');
  const esc = v => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = l => l.length <= 74 ? l : l.match(/.{1,74}/g).join('\r\n ');
  const st = new Date(stamp * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Halberd//Service due//EN', 'CALSCALE:GREGORIAN',
    ...items.filter(x => x.dueAt).flatMap(x => ['BEGIN:VEVENT', `UID:service-${x.id}-${d(x.dueAt)}@halberd`, `DTSTAMP:${st}`,
      `DTSTART;VALUE=DATE:${d(x.dueAt)}`, `DTEND;VALUE=DATE:${d(x.dueAt + 86400)}`, `SUMMARY:${esc(x.title)}`, `DESCRIPTION:${esc(x.description)}`, 'END:VEVENT']),
    'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
