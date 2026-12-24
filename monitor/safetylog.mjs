// app engine
// Safety records and what is kept beside a machine: incidents and near misses, risk assessments, acceptance tests, the
// tooling and settings log, the maker's limits and the life record. Halberd keeps what people write. It never judges that a
// cell is safe, and it claims no standard. Dates are 'YYYY-MM-DD' (records.js keeps `at` and `by` for itself, so records
// here say `date` and `who`). Pure functions, no I/O.
const DAY = 86400, SOON = 30;
export const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * DAY * 1000).toISOString().slice(0, 10);
export const longDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const text = (v, n = 400) => String(v ?? '').trim().slice(0, n);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && addDays(v, 0) === v;
const need = (v, what) => { if (!v) throw new Error(what); return v; };
const date = (v, what) => { const d = text(v, 10); if (!isDate(d)) throw new Error(`Give ${what} as a date.`); return d; };
const optional = (v, what) => text(v, 10) ? date(v, what) : null;

export function cleanIncident(f) {
  const out = { kind: f.kind === 'incident' ? 'incident' : 'near-miss', date: date(f.date, 'the day it happened'), asset: text(f.asset, 80),
    what: need(text(f.what), 'Say what happened.'), looked: text(f.looked, 60), changed: text(f.changed), closed: optional(f.closed, 'the day it was closed') };
  if (out.closed && !out.changed) throw new Error('Say what changed before closing it. "Nothing, and why" is an answer.');
  return out;
}
// The machines a form offers for a record already saved: the one it was written for stays, also when it is no longer listed.
export const machineChoices = (assets, stored) => !stored || assets.some(a => a.id === stored) ? assets : [...assets, { id: stored, name: 'A machine no longer listed', gone: true }];

export function cleanAssessment(f) {
  const out = { asset: need(text(f.asset, 80), 'Choose the machine or cell.'), ref: need(text(f.ref, 160), 'Say where the assessment is kept, or its number.'),
    date: date(f.date, 'the day it was made'), review: date(f.review, 'the review date') };
  if (out.review <= out.date) throw new Error('The review date must be after the day it was made.');
  return out;
}
export function cleanAcceptance(f) {
  const checks = (f.checks || []).map(c => ({ what: text(c.what, 160), pass: !!c.pass })).filter(c => c.what).slice(0, 20);
  const out = { asset: need(text(f.asset, 80), 'Choose the machine or cell.'), date: date(f.date, 'the day of the test'), checks, note: text(f.note), signed: text(f.signed, 60) };
  need(checks.length, 'Write at least one check.');
  need(out.signed, 'Say who signed it.');
  return { ...out, passed: checks.every(c => c.pass) };
}
export const cleanTooling = f => ({ asset: need(text(f.asset, 80), 'Choose the machine.'), date: date(f.date, 'the day of the change'),
  what: need(text(f.what, 160), 'Say what was changed.'), from: text(f.from, 80), to: text(f.to, 80), who: text(f.who, 60) });

// The limits a person types in for one robot, from its maker's papers. Halberd holds no maker's figures of its own.
export const LIMITS = [
  { key: 'payloadKg', label: 'Payload', unit: 'kg', seen: 'the highest payload the robot\'s program reported in an hour. It is the setting, not a weighing' },
  { key: 'tempC', label: 'Joint temperature', unit: '°C', seen: 'the hottest any joint read' },
  { key: 'hoursPerDay', label: 'Hours switched on a day', unit: 'h', seen: 'the average over the last 14 days of readings' },
  { key: 'ratedHours', label: 'Rated working hours', unit: 'h', seen: 'hours switched on in the readings held only, not over the robot\'s life' },
];
const positive = (v, label) => { const t = String(v ?? '').trim(); if (!t) return null; const n = Number(t);
  if (!(Number.isFinite(n) && n > 0)) throw new Error(`${label} must be above zero, or left empty.`); return n; };
export function cleanLife(f) {
  const limits = {}; for (const l of LIMITS) { const n = positive(f[l.key] ?? f.limits?.[l.key], l.label); if (n != null) limits[l.key] = n; }
  return { asset: need(text(f.asset, 80), 'Choose the machine.'), installed: optional(f.installed, 'the installed date'), warranty: optional(f.warranty, 'the end of the warranty'),
    retired: optional(f.retired, 'the retired date'), limits };
}

// ---- The maker's limits against what the readings show ------------------------------------------------------------------------
export function limitRows(limits = {}, hours = []) {
  const t = h => Date.parse(h.periodFrom) / 1000, on = h => (h.summary?.poweredMinutes || 0) / 60, iso = s => new Date(s * 1000).toISOString().slice(0, 10);
  const max = list => list.length ? Math.max(...list) : null;
  const end = max(hours.map(t)), recent = end == null ? [] : hours.filter(h => t(h) > end - 14 * DAY);
  const from = end == null ? null : Math.min(...hours.map(t)), recentFrom = end == null ? null : Math.min(...recent.map(t));
  // The days the last readings cover, to the end of the last hour: a day and a half is 1.5, never rounded down to 1.
  const days = recent.length ? Math.max(1, (end + 3600 - recentFrom) / DAY) : 0;
  const total = hours.reduce((n, h) => n + on(h), 0);
  const seen = {
    payloadKg: max(hours.map(h => h.summary?.payloadKg).filter(v => v > 0)),
    tempC: max(hours.flatMap(h => h.summary?.maxTemperature || []).filter(Number.isFinite)),
    hoursPerDay: days ? recent.reduce((n, h) => n + on(h), 0) / days : null,
    ratedHours: hours.length ? total : null,
  };
  return LIMITS.map(l => { const limit = limits[l.key] ?? null, s = seen[l.key] == null ? null : Math.round(seen[l.key] * 10) / 10;
    // Hours held are only part of a life, so under its rating says nothing; over it does.
    const state = s == null ? 'no-reading' : limit == null ? 'no-limit' : s > limit ? 'over' : l.key === 'ratedHours' ? 'partial' : s >= limit * 0.9 ? 'near' : 'within';
    const start = l.key === 'hoursPerDay' ? recentFrom : from;
    return { ...l, limit, says: l.seen, seen: s, state, from: s == null ? null : iso(start), to: s == null ? null : iso(end) }; });
}

// ---- Assessments and warranties ------------------------------------------------------------------------------------------------
export function latestAssessments(list = []) {
  const out = new Map();
  for (const a of list) if (!out.has(a.asset) || a.date > out.get(a.asset).date) out.set(a.asset, a);
  return out;
}
export const reviewState = (a, today) => a.review < today ? 'overdue' : a.review <= addDays(today, SOON) ? 'due' : 'ok';

// ---- What the Safety page counts, and the month --------------------------------------------------------------------------------
// events: the Safety page's own incidents (command.js safetyIncidents): { at (seconds), id, type: 'guard', 'estop' or 'zone' }.
// The same sums as that page: a safety stop is a protective or an emergency stop.
export function safetyCounts(events = []) {
  const n = type => events.filter(e => e.type === type).length;
  return { stops: n('guard') + n('estop'), estops: n('estop'), zone: n('zone') };
}
export const monthOf = (at, tz) => new Intl.DateTimeFormat('sv-SE', { timeZone: tz, year: 'numeric', month: '2-digit' }).format(new Date(at * 1000));
// '2026-12-01', '-02', '-03' and '-10' read "1 to 3 and 10 December".
function daysSay(days) {
  const runs = [];
  for (const d of days) if (runs.length && addDays(runs.at(-1)[1], 1) === d) runs.at(-1)[1] = d; else runs.push([d, d]);
  const n = d => +d.slice(8), parts = runs.map(([a, b]) => a === b ? `${n(a)}` : `${n(a)} to ${n(b)}`);
  return days.length ? `${parts.length < 2 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`} ${longDate(days[0]).split(' ')[1]}` : '';
}
// readings: { [asset id]: ['YYYY-MM-DD', …] }, the days each robot has readings. A month with none has no figures (counts is
// null): no reading is not the same as no stop.
export function monthReport({ month, tz = 'Europe/Dublin', today, events = [], assets = [], readings = {}, incidents = [], assessments = [], acceptance = [], tooling = [] }) {
  const first = `${month}-01`, last = addDays(`${addDays(first, 40).slice(0, 7)}-01`, -1), inMonth = d => d >= first && d <= last;
  const at = today < last ? today : last;
  const held = id => [...new Set(readings[id].filter(d => d >= first && d <= at))];
  const days = [...new Set(Object.keys(readings).flatMap(held))].sort(), name = id => assets.find(a => a.id === id)?.name || id;
  const cover = { days: days.length, of: at < first ? 0 : +at.slice(8), says: daysSay(days),
    short: days.length ? Object.keys(readings).map(id => ({ id, name: name(id), days: held(id).length })).filter(x => x.days < days.length) : [] };
  const mine = days.length ? events.filter(e => monthOf(e.at, tz) === month) : [];
  const byAsset = assets.map(a => ({ id: a.id, name: a.name, ...safetyCounts(mine.filter(e => e.id === a.id)) })).filter(x => x.stops || x.zone)
    .sort((a, b) => b.stops + b.zone - a.stops - a.zone);
  const newest = (a, b) => b.date.localeCompare(a.date);
  return { month, first, last, at, cover, counts: days.length ? safetyCounts(mine) : null, byAsset,
    incidents: incidents.filter(i => inMonth(i.date)).sort(newest),
    // Open from before the month and still open at its end: listed apart, not counted in it.
    carried: incidents.filter(i => i.date < first && (!i.closed || i.closed > at)).sort(newest),
    // From before the month, closed during it.
    closedNow: incidents.filter(i => i.date < first && i.closed >= first && i.closed <= at).sort(newest),
    overdue: [...latestAssessments(assessments.filter(a => a.date <= at)).values()].filter(a => a.review < at),
    reviewed: assessments.filter(a => inMonth(a.date)).sort(newest), acceptance: acceptance.filter(a => inMonth(a.date)).sort(newest),
    tooling: tooling.filter(a => inMonth(a.date)).sort(newest) };
}

// ---- What needs someone (items monitor/inbox.mjs takes) -------------------------------------------------------------------------
export function attention({ incidents = [], assessments = [], life = [], assets = [], today }) {
  const name = id => assets.find(a => a.id === id)?.name || id || 'The site', out = [];
  // step, form and key: the one thing the page's button offers, the form it opens and on what.
  const put = (id, asset, title, fact, next, href, step, form, key) => out.push({ id: `people:${id}`, source: 'people', sev: 'warn', name: name(asset), title, fact, next, href, step, form, key });
  for (const i of incidents) if (!i.closed) put(`incident:${i.id}`, i.asset, i.kind === 'incident' ? 'An incident is open' : 'A near miss is open',
    `${longDate(i.date)}: ${i.what}`, i.changed ? 'Close it, if nothing more is to be done.' : 'Look into it and write what changed.', '#/people/safety', i.changed ? 'Close it' : 'Look into it', 'incident', i.id);
  for (const a of latestAssessments(assessments).values()) { const s = reviewState(a, today); if (s === 'ok') continue;
    put(`review:${a.asset}`, a.asset, s === 'overdue' ? 'Risk assessment past its review date' : 'Risk assessment due for review',
      `Review date ${longDate(a.review)}.`, 'Have it reviewed, then add the new one.', '#/people/safety', 'Add the review', 'assessment', a.asset); }
  for (const l of life) if (l.warranty && !l.retired && l.warranty >= today && l.warranty <= addDays(today, SOON))
    put(`warranty:${l.asset}`, l.asset, 'Warranty ends soon', `It ends ${longDate(l.warranty)}.`, 'Raise any open fault with the supplier first.', `#/people/machines/${encodeURIComponent(l.asset)}`, 'Open the record', null, l.asset);
  return out;
}
