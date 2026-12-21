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
  return { timezone, shifts, byHour, unattended, target, partsPerCycle, raw };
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
  return { shift: k, day, worked: s.days.includes(WEEKDAYS[(new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7]) };
}

// Whether the hour starting at t is planned production time: inside a shift, on one of its working days.
// With no shifts in Settings every hour is planned.
export function plannedAt(t, cfg) {
  if (!cfg || !cfg.raw?.shifts?.length) return true;
  const at = shiftAt(t, cfg);
  return !!at && at.worked !== false;
}

const empty = () => ({ hours: 0, monitoredMinutes: 0, producingHours: 0, cycleSeconds: [], safetyStops: 0, programStops: 0 });
function add(a, s) {
  a.monitoredMinutes += s.minutes;
  a.producingHours += (s.productiveShare ?? 0) * s.poweredMinutes / 60;
  for (const c of s.cycles) a.cycleSeconds.push(c.seconds);
  a.safetyStops += s.stops.length;
  a.programStops += s.programStops.length;
}
function finish(a, cfg) {
  const cycles = a.cycleSeconds.length;
  return { hours: a.hours, monitoredHours: a.monitoredMinutes / 60, producingHours: a.producingHours,
    producingShare: a.hours ? a.producingHours / a.hours : null,
    cycles, parts: cfg.partsPerCycle ? cycles * cfg.partsPerCycle : null, cycleSeconds: median(a.cycleSeconds),
    // Speed against the target cycle: the time the cycles should have taken, over the time spent producing.
    speed: cfg.target && a.producingHours > 0 ? Math.min(1.5, cycles * cfg.target / (a.producingHours * HOUR)) : null,
    safetyStops: a.safetyStops, programStops: a.programStops };
}

// hours: the hourly summary files ({ periodFrom, summary }) in any order. [start, end): the report period, in seconds.
// Every clock hour in the period counts towards its shift's hours, whether or not the monitor had data for it, so an
// hour the robot was switched off counts as an hour not producing.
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
  for (let t = first; t < end; t += HOUR) {
    total.hours++;
    for (const a of slot(t) ?? []) a.hours++;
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
const dayName = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const hh = h => `${String(h % 24).padStart(2, '0')}:00`;

// The weekly report's section on production. p: productionByShift's result.
export function renderProduction(p, cfg) {
  const count = cfg.partsPerCycle ? 'Parts' : 'Cycles', n = r => cfg.partsPerCycle ? r.parts : r.cycles;
  const label = k => `${cfg.shifts[k].name}${cfg.unattended.has(cfg.shifts[k].name) ? ' (unattended)' : ''}`;
  const t = p.total;
  const lines = [`The robot was producing for <b>${h1(t.producingHours)} of the ${t.hours} hours</b> in this report (${pc(t.producingShare)}).`];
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
<p class="muted">Darker means more of the shift spent producing. Producing means the program was running with no safety stop, out of every clock hour in the shift, including hours the robot was switched off. Times are ${esc(cfg.timezone)}.${cfg.partsPerCycle ? ` Parts are estimated at ${cfg.partsPerCycle} a cycle.` : ''}</p>`;
}
