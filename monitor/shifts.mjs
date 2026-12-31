// F5: production by shift and day, from hourly summaries. Pure functions, no I/O.
// Each hour of the report goes to the shift its start falls in, on the factory's clock (summer time included), so
// shift times must start on the hour. A shift that runs past midnight belongs to the day it started.
// Settings come from site.json in the site's folder (see monitor/README.md):
//   { "timezone": "Europe/Dublin", "shifts": [{ "name": "Day", "from": "06:00", "to": "14:00" }, ...],
//     "unattended": ["Night"], "targetCycleSeconds": 42, "partsPerCycle": 1 }
import { fromWire } from './rules.mjs';

const HOUR = 3600;
export const ALL_DAY = [{ name: 'All day', from: '00:00', to: '24:00' }];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

const toHour = (hhmm, name) => {
  const m = /^(\d{1,2}):00$/.exec(hhmm ?? '');
  if (!m || +m[1] > 24) throw new Error(`shift "${name}": times must be on the hour, like "06:00" (got "${hhmm}")`);
  return +m[1];
};

// Checks the settings and works out which shift each hour of the day (0 to 23) belongs to.
export function siteSettings(raw = {}) {
  const timezone = raw.timezone || 'Europe/Dublin';
  new Intl.DateTimeFormat('en-GB', { timeZone: timezone });   // throws on an unknown time zone
  // days (optional): the weekdays a shift is worked, by the day it starts on, like ["Mon", "Tue", "Wed", "Thu", "Fri"].
  // Without it the shift is worked every day.
  const shifts = (raw.shifts?.length ? raw.shifts : ALL_DAY).map(s => {
    const days = s.days?.length ? s.days.map(String) : null;
    for (const d of days || []) if (!WEEKDAYS.includes(d)) throw new Error(`shift "${s.name}": days must be like "Mon" or "Tue" (got "${d}")`);
    return { name: String(s.name), from: toHour(s.from, s.name), to: toHour(s.to, s.name), ...(days ? { days } : {}) };
  });
  const byHour = Array(24).fill(null);
  for (const [k, s] of shifts.entries()) {
    const len = ((s.to - s.from) + 24) % 24 || 24;
    for (let h = 0; h < len; h++) {
      const at = (s.from + h) % 24;
      if (byHour[at] != null) throw new Error(`shifts "${shifts[byHour[at]].name}" and "${s.name}" overlap at ${String(at).padStart(2, '0')}:00`);
      byHour[at] = k;
    }
  }
  const unattended = new Set(raw.unattended ?? []);
  for (const n of unattended) if (!shifts.some(s => s.name === n)) throw new Error(`unattended shift "${n}" isn't in the shift list`);
  const target = raw.targetCycleSeconds > 0 ? +raw.targetCycleSeconds : null;
  const partsPerCycle = raw.partsPerCycle > 0 ? +raw.partsPerCycle : null;
  // noShifts: nothing is typed in, so ALL_DAY stands in for the shifts and nothing on a page should call it one.
  return { timezone, shifts, noShifts: !raw.shifts?.length, byHour, unattended, target, partsPerCycle, raw };
}

// What to call a shift to sign off or hand over: "the Early shift", or its date where no shifts are typed in and it is a
// whole day. sp: { shift, from } as shiftSpan and workedShift give it.
export function spanName(sp, cfg) {
  if (!sp?.shift) return 'the last 8 hours';
  if (!cfg.noShifts) return `the ${sp.shift} shift`;
  return new Date(sp.from * 1000).toLocaleDateString('en-IE', { timeZone: cfg.timezone, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
}

// The factory's local date and hour at time t (seconds).
// Offsets are whole quarter hours, so the local date and hour are the same across a UTC quarter hour: worked out once per
// quarter hour (and one formatter per zone), as the pages ask for the same hours many times over.
const LH_FMT = new Map(), LH_CACHE = new Map();
export function localHour(t, timezone) {
  const q = Math.floor(t / 900), key = `${timezone}|${q}`, hit = LH_CACHE.get(key);
  if (hit) return hit;
  let f = LH_FMT.get(timezone);
  if (!f) { f = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' }); LH_FMT.set(timezone, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(q * 900 * 1000)).map(x => [x.type, x.value]));
  const v = { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
  if (LH_CACHE.size > 100000) LH_CACHE.clear();
  LH_CACHE.set(key, v);
  return v;
}

// Which shift, and which shift's day, the hour starting at t belongs to. Null if no shift covers it.
export function shiftAt(t, cfg) {
  const { date, hour } = localHour(t, cfg.timezone);
  const k = cfg.byHour[hour];
  if (k == null) return null;
  const s = cfg.shifts[k];
  // Hours after midnight in a shift that started the evening before belong to that evening's day.
  const day = s.to <= s.from && s.to !== 24 && hour < s.to ? localHour(t - (hour + 1) * HOUR, cfg.timezone).date : date;
  if (!s.days) return { shift: k, day };
  // A shift with working days: still named on other days (an hour run then counts towards it), but not planned.
  return { shift: k, day, worked: s.days.includes(WEEKDAYS[weekday(day)]) };
}
// The day of the week a date falls on, 0 for Monday.
const DAYS = new Map();
function weekday(date) { let w = DAYS.get(date); if (w == null) DAYS.set(date, w = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7); return w; }

// Whether the hour starting at t is planned production time: inside a shift, on one of its working days.
// With no shifts in Settings, the hours the robot usually runs (shiftsFor below); with no robot to go by, every hour.
export function plannedAt(t, cfg) {
  if (!cfg || !cfg.raw?.shifts?.length) { if (!cfg?.usual) return true; const { date, hour } = localHour(t, cfg.timezone); return cfg.usual[weekday(date)][hour]; }
  const at = shiftAt(t, cfg);
  return !!at && at.worked !== false;
}

// The site's shifts as one robot works them. hours: an arm's hourly summaries, or a fleet robot's or machine's hours.
// An unattended shift is planned for a robot only once it has run an hour or more in one: on a floor where one cell runs through
// the night, the night isn't lost time for the others. Its hours still belong to the shift.
// With no shifts in Settings, the plan is the hours of the week the robot usually runs. Returns cfg itself when nothing changes.
const runs = new WeakMap();
export function shiftsFor(hours, cfg) {
  const set = !!cfg?.raw?.shifts?.length;
  if (!cfg || !hours?.length || (set && !cfg.unattended?.size)) return cfg;
  // A file with an empty summary says the reader ran and read nothing: it teaches nothing about the hours a robot works.
  const had = runs.get(hours); if (had?.cfg === cfg && had.n === hours.length) return had.own;
  const list = hours.filter(h => h.summary !== null).map(h => ({ t: h.from ?? Date.parse(h.periodFrom) / 1000, m: h.summary ? (h.summary.productiveShare || 0) * (h.summary.poweredMinutes || 0) : h.work || 0 }));
  if (!list.length) return cfg;
  const own = set ? staffedOnly(list, cfg) : { ...cfg, usual: usualHours(list, cfg.timezone) };
  runs.set(hours, { cfg, n: hours.length, own }); return own;
}
function staffedOnly(list, cfg) {
  const mins = new Map();
  for (const { t, m } of list) {
    if (!(m > 0)) continue;
    const at = shiftAt(t, cfg); if (at && cfg.unattended.has(cfg.shifts[at.shift].name)) { const k = `${at.shift}|${at.day}`; mins.set(k, (mins.get(k) || 0) + m); }
  }
  const worked = new Set([...mins].filter(([, m]) => m >= 60).map(([k]) => +k.split('|')[0])), idle = k => cfg.unattended.has(cfg.shifts[k].name) && !worked.has(k);
  return cfg.shifts.some((_, k) => idle(k)) ? { ...cfg, shifts: cfg.shifts.map((s, k) => idle(k) ? { ...s, days: [] } : s) } : cfg;
}
// The hours of the week a robot usually runs, as [weekday][hour]. An hour is usual when the robot ran in it at least half the
// times it was recorded: that hour of that weekday once it has come round three times, and until then that hour on every weekday
// the robot works. So an afternoon it stood still stays planned, and a single Saturday of overtime doesn't make Saturdays planned.
function usualHours(list, timezone) {
  const ms = list.map(x => x.m).filter(m => m > 0), least = Math.min(10, median(ms) / 2), week = () => WEEKDAYS.map(() => Array(24).fill(0));
  const seen = week(), ran = week(), dates = new Map(); let last = null;
  for (const { t, m } of list) {
    const { date, hour } = localHour(t, timezone), w = weekday(date), on = m > 0 && m >= least; seen[w][hour]++; if (on) ran[w][hour]++;
    dates.set(date, dates.get(date) || on); if (!last || date > last) last = date;
  }
  // A weekday is worked when the robot ran on half of them or more. Today doesn't count against it before the robot has started,
  // and a weekday not seen yet goes with the working week.
  const works = WEEKDAYS.map((_, w) => { const d = [...dates].filter(([x, on]) => weekday(x) === w && (on || x !== last)); return d.length ? d.filter(([, on]) => on).length * 2 >= d.length : ms.length > 0 && w < 5; });
  const sum = (a, h) => a.reduce((n, day, w) => n + (works[w] ? day[h] : 0), 0), half = (n, of) => n > 0 && n * 2 >= of;
  return WEEKDAYS.map((_, w) => Array.from({ length: 24 }, (_, h) => seen[w][h] >= 3 ? half(ran[w][h], seen[w][h]) : works[w] && half(sum(ran, h), sum(seen, h))));
}
// A shift's span ending at `to`: back from the hour before `to` while the hours belong to the same shift and day (at most a
// day). No shift at that hour: the 8 hours before.
export function shiftSpan(to, cfg) {
  const cur = shiftAt(to - HOUR, cfg);
  if (!cur) return { from: to - 8 * HOUR, to, shift: null };
  let from = to - HOUR;
  while (to - from < 24 * HOUR) { const p = shiftAt(from - HOUR, cfg); if (!p || p.shift !== cur.shift || p.day !== cur.day) break; from -= HOUR; }
  return { from, to, shift: cfg.shifts[cur.shift].name };
}
// The last shift that ran before now, as its span and what was made in it: the one to hand over and sign off. A shift nobody
// attends, or one on its day off, only counts when something was made. made(from, to) counts the parts; since is where the
// data starts, so nobody is asked about a shift from before the robot was connected. null when there is none in 8 days.
export function workedShift(now, cfg, { made, since = 0 }) {
  const stop = Math.max(now - 8 * 86400, since), here = shiftAt(now, cfg), before = shiftAt(now - HOUR, cfg);
  // In the middle of a shift, look before it. When one has just ended, or none is running, start from now.
  let at = here && before && here.shift === before.shift && here.day === before.day ? shiftSpan(now, cfg).from : now;
  while (at > stop) {
    if (!shiftAt(at - HOUR, cfg)) { at -= HOUR; continue; }   // a gap between shifts
    const s = shiftSpan(at, cfg), counted = made(s.from, s.to); if (s.from < since) return null;
    if (counted > 0 || (shiftAt(s.from, cfg).worked !== false && !cfg.unattended.has(s.shift))) return { ...s, counted };
    at = s.from;
  }
  return null;
}

const empty = () => ({ hours: 0, unreadHours: 0, monitoredMinutes: 0, producingHours: 0, cycleSeconds: [], safetyStops: 0, programStops: 0 });
function add(a, s) {
  a.monitoredMinutes += s.minutes;
  a.producingHours += (s.productiveShare ?? 0) * s.poweredMinutes / 60;
  for (const c of s.cycles) a.cycleSeconds.push(c.seconds);
  a.safetyStops += s.stops.length;
  a.programStops += s.programStops.length;
}
function finish(a, cfg) {
  const cycles = a.cycleSeconds.length;
  return { hours: a.hours, unreadHours: a.unreadHours, monitoredHours: a.monitoredMinutes / 60, producingHours: a.producingHours,
    producingShare: a.hours ? a.producingHours / a.hours : null,
    cycles, parts: cfg.partsPerCycle ? cycles * cfg.partsPerCycle : null, cycleSeconds: median(a.cycleSeconds),
    // Speed against the target cycle: the time the cycles should have taken, over the time spent producing.
    speed: cfg.target && a.producingHours > 0 ? Math.min(1.5, cycles * cfg.target / (a.producingHours * HOUR)) : null,
    safetyStops: a.safetyStops, programStops: a.programStops };
}

// hours: the hourly summary files ({ periodFrom, summary }) in any order. [start, end): the report period, in seconds.
// Every clock hour in the period counts towards its shift's hours, so an hour the robot was switched off is an hour not producing.
// A planned hour no reading came for is left out and counted as unread, as in the scorecard: what happened in it is not known.
export function productionByShift(hours, start, end, cfg) {
  const total = empty(), byShift = cfg.shifts.map(empty), byInstance = new Map();
  const slot = t => {
    const at = shiftAt(t, cfg);
    if (!at) return null;
    const key = `${at.day}|${at.shift}`;
    if (!byInstance.has(key)) byInstance.set(key, { ...at, a: empty() });
    return [byShift[at.shift], byInstance.get(key).a];
  };
  const first = Math.ceil(start / HOUR) * HOUR;
  const own = shiftsFor(hours, cfg), read = new Set(hours.filter(h => h.summary?.samples).map(h => Math.floor(Date.parse(h.periodFrom) / 1000 / HOUR) * HOUR)), began = Math.min(...hours.map(h => Date.parse(h.periodFrom) / 1000));
  for (let t = first; t < end; t += HOUR) {
    const k = !read.has(t) && t >= began && plannedAt(t, own) ? 'unreadHours' : 'hours';
    for (const a of [total, ...(slot(t) ?? [])]) a[k]++;
  }
  for (const h of hours) {
    if (!h.summary?.samples) continue;
    const t = Math.floor(Date.parse(h.periodFrom) / 1000 / HOUR) * HOUR;
    if (t < first || t >= end) continue;
    const s = fromWire(h.summary);
    add(total, s);
    for (const a of slot(t) ?? []) add(a, s);
  }
  const instances = [...byInstance.values()].sort((x, y) => x.day.localeCompare(y.day) || x.shift - y.shift)
    .map(i => ({ day: i.day, shift: i.shift, ...finish(i.a, cfg) }));
  const unattended = empty();
  cfg.shifts.forEach((s, k) => { if (cfg.unattended.has(s.name)) for (const f of Object.keys(unattended))
    unattended[f] = Array.isArray(unattended[f]) ? unattended[f].concat(byShift[k][f]) : unattended[f] + byShift[k][f]; });
  // Best and worst shift: only shifts that were at least half covered by the report, ranked by share producing.
  const ranked = instances.filter(i => i.hours >= 2 && i.producingShare != null).sort((x, y) => y.producingShare - x.producingShare);
  return { total: finish(total, cfg), shifts: byShift.map(a => finish(a, cfg)), instances,
    unattended: cfg.unattended.size ? finish(unattended, cfg) : null,
    best: ranked[0] ?? null, worst: ranked.length > 1 ? ranked.at(-1) : null };
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const h1 = v => v == null ? 'n/a' : v.toFixed(1);
const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
const dayName = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
const hh = h => `${String(h % 24).padStart(2, '0')}:00`;

// The weekly report's section on production. p: productionByShift's result.
export function renderProduction(p, cfg) {
  const count = cfg.partsPerCycle ? 'Parts' : 'Cycles', n = r => cfg.partsPerCycle ? r.parts : r.cycles;
  const label = k => `${cfg.shifts[k].name}${cfg.unattended.has(cfg.shifts[k].name) ? ' (unattended)' : ''}`;
  const t = p.total;
  const lines = [`The robot was producing for <b>${h1(t.producingHours)} of the ${t.hours} hours</b> in this report (${pc(t.producingShare)}).`];
  if (t.unreadHours) lines.push(`No readings came for ${t.unreadHours} planned hour${t.unreadHours === 1 ? '' : 's'}, so ${t.unreadHours === 1 ? 'it is' : 'they are'} left out.`);
  if (p.unattended) lines.push(`In unattended shifts it produced for ${h1(p.unattended.producingHours)} of ${p.unattended.hours} hours (${pc(p.unattended.producingShare)}). Every extra hour there is output with no extra staff.`);
  if (p.best && p.worst) lines.push(`Best shift: ${esc(label(p.best.shift))} on ${dayName(p.best.day)}, ${pc(p.best.producingShare)} producing. Worst: ${esc(label(p.worst.shift))} on ${dayName(p.worst.day)}, ${pc(p.worst.producingShare)}.`);
  const speedCol = cfg.target != null;
  const w = v => `${Math.round((v ?? 0) * 100)}%`;
  const sub = r => [`${n(r)} ${count.toLowerCase()}`, r.cycleSeconds != null && `${r.cycleSeconds.toFixed(1)} s a cycle`,
    speedCol && `speed against ${cfg.target} s target ${pc(r.speed)}`, r.safetyStops && `${r.safetyStops} safety stop${r.safetyStops === 1 ? '' : 's'}`,
    r.programStops && `${r.programStops} program stop${r.programStops === 1 ? '' : 's'}`].filter(Boolean).join(', ');
  const bar = (name, r) => `<li><span>${esc(name)}<span class="sub">${sub(r)}</span></span><span class="bar"><i style="width:${w(r.producingShare)}"></i></span>`
    + `<span class="val">${pc(r.producingShare)}<span class="sub">${h1(r.producingHours)} of ${r.hours} h</span></span></li>`;
  const days = [...new Set(p.instances.map(i => i.day))];
  const cell = (d, k) => { const i = p.instances.find(x => x.day === d && x.shift === k);
    if (i?.unreadHours && !i.hours) return '<div class="c none" role="cell" style="--p:0">no readings</div>';
    if (!i || i.producingShare == null) return '<div class="c none" role="cell" style="--p:0">none</div>';
    return `<div class="c${i.producingShare >= 0.6 ? ' hi' : ''}" role="cell" style="--p:${i.producingShare.toFixed(2)}" title="${n(i)} ${count.toLowerCase()}">${pc(i.producingShare)}</div>`; };
  return `<h2>Production by shift</h2>
${lines.map(l => `<p>${l}</p>`).join('\n')}
<ul class="bars" aria-label="Share of each shift spent producing">
${cfg.shifts.map((s, k) => bar(`${label(k)}, ${hh(s.from)} to ${hh(s.to)}`, p.shifts[k])).join('\n')}
</ul>
${speedCol ? `<p class="muted">Speed against ${cfg.target} s target: the target cycle time against the real time per cycle while producing.</p>` : ''}
<h2>Production by day</h2>
<div class="heat" style="grid-template-columns:minmax(76px,auto) repeat(${cfg.shifts.length},minmax(0,1fr))" role="table" aria-label="Share of each shift spent producing, by day">
<div class="hr" role="row"><div class="h" role="cell"></div>${cfg.shifts.map((_, k) => `<div class="h" role="columnheader">${esc(label(k))}</div>`).join('')}</div>
${days.map(d => `<div class="hr" role="row"><div class="h" role="rowheader">${dayName(d)}</div>${cfg.shifts.map((_, k) => cell(d, k)).join('')}</div>`).join('\n')}
</div>
<p class="muted">Darker means more of the shift spent producing. Producing means the program was running with no safety stop, out of every clock hour in the shift, including hours the robot was switched off but not planned hours with no readings. Times are ${esc(cfg.timezone)}.${cfg.partsPerCycle ? ` Parts are estimated at ${cfg.partsPerCycle} a cycle.` : ''}</p>`;
}
