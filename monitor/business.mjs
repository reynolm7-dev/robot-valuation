// The business side of the monitor: parts made today and what they are worth, wins worth telling the team, and
// customer jobs tracked from the robot's own cycle count. Pure functions, no I/O, safe in the browser.
// Times are seconds. `hours` are hourly summary files ({ periodFrom, summary }) for one robot.
import { localHour, shiftAt } from './shifts.mjs';

const HOUR = 3600, DAY = 86400;
const t = h => Date.parse(h.periodFrom) / 1000;

// Start times of every counted cycle in [from, to).
export function cycleStarts(hours, from, to) {
  const out = [];
  for (const h of hours) {
    const a = t(h);
    if (a + HOUR <= from || a >= to) continue;
    for (const c of h.summary?.cycles || []) { const s = Array.isArray(c) ? c[0] : c.start; if (s >= from && s < to) out.push(s); }
  }
  return out.sort((x, y) => x - y);
}
export const partsBetween = (hours, from, to, partsPerCycle = 1) => cycleStarts(hours, from, to).length * (partsPerCycle || 1);
// Whether any reading came for [from, to), and the parts in it: null when none did, which is not known, never 0.
export const hasReading = (hours, from, to) => (hours || []).some(h => { const t = Date.parse(h.periodFrom) / 1000; return t < to && t + HOUR > from; });
export const partsRead = (hours, from, to, partsPerCycle = 1) => hasReading(hours, from, to) ? partsBetween(hours, from, to, partsPerCycle) : null;

// Local midnight on the factory's clock for the day that t falls in (time zones on whole hours, as shifts are).
export function dayStart(t0, timezone) {
  const top = Math.floor(t0 / HOUR) * HOUR;
  return top - localHour(top, timezone).hour * HOUR;
}

// Today so far against the same weekday last week, up to the same time of day, with parts per hour for both days.
// eurPerPart is the site's own figure for what a finished part is worth; without it the € values are null.
export function todayOutput(hours, { now, timezone = 'Europe/Dublin', partsPerCycle = 1, eurPerPart = null }) {
  const from = dayStart(now, timezone), lastFrom = from - 7 * DAY, lastNow = now - 7 * DAY;
  const val = p => eurPerPart > 0 ? p * eurPerPart : null;
  const parts = partsBetween(hours, from, now, partsPerCycle), last = partsBetween(hours, lastFrom, lastNow, partsPerCycle);
  const lastDay = partsBetween(hours, lastFrom, lastFrom + DAY, partsPerCycle);
  const byHour = Array.from({ length: 24 }, (_, k) => ({ hour: k,
    parts: from + k * HOUR < now ? partsBetween(hours, from + k * HOUR, Math.min(now, from + (k + 1) * HOUR), partsPerCycle) : null,
    last: partsBetween(hours, lastFrom + k * HOUR, lastFrom + (k + 1) * HOUR, partsPerCycle) }));
  const hasLast = hours.some(h => t(h) >= lastFrom && t(h) < lastFrom + DAY);
  return { from, now, parts, eur: val(parts), last: hasLast ? last : null, lastEur: hasLast ? val(last) : null,
    lastDay: hasLast ? lastDay : null, change: hasLast && last > 0 ? parts / last - 1 : null, byHour };
}

// Things that went well, each with the figure behind it. Only says what the data shows; an empty list is fine.
//   output: hours of the robot whose cycles are the finished parts (the last on the line)
//   robots: [{ name, hours }] for the stop-free streaks
//   cfg: siteSettings(...) for the shifts; reasonsGiven: hours given a reason this week
export function wins({ output, robots = [], cfg, now, partsPerCycle = 1, eurPerPart = null, reasonsGiven = 0, lostHours = 0 }) {
  const out = [];
  const week = partsBetween(output, now - 7 * DAY, now, partsPerCycle), prior = partsBetween(output, now - 14 * DAY, now - 7 * DAY, partsPerCycle);
  if (prior > 0 && week > prior * 1.02) {
    const extra = week - prior;
    out.push({ key: 'up', title: `${Math.round((week / prior - 1) * 100)}% more parts than the week before`,
      detail: `${week.toLocaleString('en-IE')} parts in the last 7 days against ${prior.toLocaleString('en-IE')}${eurPerPart > 0 ? `, about €${Math.round(extra * eurPerPart).toLocaleString('en-IE')} more made` : ''}.` });
  }
  // Best shift: the shift instance (a day's Early, Late or Night) with the most parts in the last 7 days.
  if (cfg && cfg.shifts.length > 1) {
    const by = new Map();
    for (const s of cycleStarts(output, now - 7 * DAY, now)) {
      const at = shiftAt(Math.floor(s / HOUR) * HOUR, cfg); if (!at) continue;
      const k = `${at.day}|${at.shift}`; by.set(k, (by.get(k) || 0) + (partsPerCycle || 1));
    }
    const list = [...by].sort((a, b) => b[1] - a[1]);
    if (list.length >= 3) {
      const [k, n] = list[0], [day, sh] = k.split('|'), median = list[list.length >> 1][1];
      if (n > median * 1.05) out.push({ key: 'shift', title: `Best shift: ${cfg.shifts[+sh].name} on ${new Date(day + 'T12:00:00Z').toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'short' })}`,
        detail: `${n.toLocaleString('en-IE')} parts, against ${median.toLocaleString('en-IE')} for a typical shift this week.` });
    }
  }
  // Longest run without a protective, safeguard or emergency stop, over robots with at least 2 days of data since.
  let best = null;
  for (const r of robots) {
    const ts = r.hours.map(t); if (!ts.length) continue;
    const first = Math.min(...ts);
    const last = Math.max(first, ...r.hours.flatMap(h => (h.summary?.stops || []).map(s => s.at)).filter(Number.isFinite));
    const days = (now - last) / DAY;
    if (days >= 2 && (!best || days > best.days)) best = { name: r.name, days, since: last === first ? null : last };
  }
  if (best) out.push({ key: 'streak', title: `${best.name}: ${Math.floor(best.days)} days without a safety stop`,
    detail: best.since ? 'Protective, safeguard and emergency stops all count.' : 'None since the monitor started.' });
  if (lostHours > 0 && reasonsGiven / lostHours >= 0.8)
    out.push({ key: 'reasons', title: `Reasons given for ${reasonsGiven} of ${lostHours} lost hours`,
      detail: 'Every reason makes the downtime chart and the weekly report more useful.' });
  return out;
}

// One customer job, tracked from counted cycles since it started. job: { qty, start, due } with start and due as ISO
// dates or date-times. The rate is the average of the last 3 days with the job running, so a quiet weekend lowers it.
// What one order has had made, and how it goes judged on its own over clock hours. The pages judge it in the queue instead,
// over the hours the robot is planned to run: orderBook in schedule.mjs.
// The last second of a calendar day at the site. In summer that is an hour before the same second in UTC.
export function dayEnd(date, timezone) {
  const noon = Date.parse(`${date}T12:00:00Z`) / 1000;
  for (const k of timezone ? [0, -1, 1] : []) { const from = dayStart(noon + k * DAY, timezone); if (localHour(from + HOUR, timezone).date === date) return dayStart(from + 36 * HOUR, timezone) - 1; }
  return noon + 12 * HOUR - 1;
}

// A time typed on the factory's own clock ("2026-07-06T08:00"), written as a moment that says its zone, so it is the same
// moment wherever it is read. A time that already says its zone, or is no time at all, comes back as it is.
export function onFactoryClock(text, timezone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return text;
  const clock = Date.parse(`${text}Z`), ahead = t => Date.parse(`${new Date(t).toLocaleString('sv-SE', { timeZone: timezone }).replace(' ', 'T')}Z`) - t;
  return `${new Date(clock - ahead(clock - ahead(clock))).toISOString().slice(0, 16)}Z`;
}

export function jobProgress(job, hours, { now, partsPerCycle = 1, cfg = null }) {
  const zoned = s => /(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}Z`;   // job times without a zone are UTC
  const start = Date.parse(zoned(String(job.start || ''))) / 1000, due = job.due ? job.due.length <= 10 ? dayEnd(job.due, cfg?.timezone) : Date.parse(job.due) / 1000 : null;
  const qty = Math.max(0, Math.round(+job.qty || 0));
  if (!Number.isFinite(start) || !qty) return { made: 0, qty, share: 0, rate: null, eta: null, status: 'bad', note: 'Needs a quantity and a start' };
  // An order a person moved to another cell keeps what was made before it (`before`), and counts here from its new start.
  // from: that start, so the plan (schedule.mjs) doesn't finish it any sooner.
  const carried = Math.min(qty, (job.before || []).reduce((n, b) => n + Math.max(0, Math.floor(+b.made) || 0), 0)), moved = job.before && { carried, from: start };
  if (start > now) return { made: carried, qty, share: carried / qty, rate: null, eta: null, due, started: carried > 0, status: 'waiting', note: 'Not started', ...moved };
  const made = carried + Math.min(qty - carried, partsBetween(hours, start, now, partsPerCycle));
  const span = Math.min(3 * DAY, now - start);
  const rate = span > HOUR ? partsBetween(hours, now - span, now, partsPerCycle) / span * DAY : null;   // parts a day
  if (made >= qty) {
    const doneAt = cycleStarts(hours, start, now)[Math.ceil((qty - carried) / (partsPerCycle || 1)) - 1] ?? now;
    return { made, qty, share: 1, rate, eta: doneAt, due, started: true, status: 'done', note: due && doneAt > due ? 'Done, late' : 'Done', ...moved };
  }
  const left = qty - made, eta = rate > 0 ? now + left / rate * DAY : null;
  const status = due == null ? 'ontime' : eta == null ? (now > due ? 'behind' : 'waiting') : eta > due ? 'behind' : 'ontime';
  const note = eta == null ? 'No parts counted in the last 3 days' : status === 'behind' ? 'Behind' : 'On time';
  // Parts a day needed from now to make the due date.
  const need = due && due > now ? left / ((due - now) / DAY) : null;
  return { made, qty, share: made / qty, rate, eta, due, need, left, started: true, status, note, ...moved };
}

// What people said, where the count says less. An order marked finished or sent is over, whatever was counted; and where no cell
// counted a part of it, it is what was reported good at its last step. said: { good, at }, or nothing. p.said: 'reported' where
// the figure is theirs, 'marked' where only the end is; left out where the cell's own count stands.
export function heard(job, p, said) {
  said ||= job.finished?.good > 0 ? job.finished : null;   // kept with the order, as only the newest plans are read
  const over = job.finished || job.sent, told = !(p.made > (p.carried || 0)) && said?.good > p.made;
  if (p.status === 'done' || p.status === 'bad' || !(over || told)) return p;
  const made = told ? Math.min(p.qty, said.good) : p.made, done = over || made >= p.qty, eta = over ? over.at : said.at;
  return { ...p, made, share: made / p.qty, left: p.qty - made, started: true, said: told ? 'reported' : 'marked', ...(done && { rate: null, eta, status: 'done', note: p.due && eta > p.due ? 'Done, late' : 'Done' }) };
}

// A shift sign-off checked against the count: the gap between what the team counted and what the robot cycled.
export function signoffCheck(entry, counted) {
  const good = +entry.good || 0, scrap = +entry.scrap || 0, total = good + scrap;
  return { good, scrap, total, counted, gap: counted == null ? null : total - counted, yield: total ? good / total : null };
}

// ---- Explore: one measure, grouped by hour, day, shift or week, for a set of robots -------------------------------
// Each measure says how it is worked out, so the chart and the table carry their own definition.
export const MEASURES = {
  parts: { label: 'Parts made', unit: 'parts', sum: true, how: 'Counted cycles times parts a cycle (Settings).' },
  value: { label: 'Output value', unit: '€', sum: true, how: 'Parts made times the value of a part (Settings).' },
  producing: { label: 'Time producing', unit: '%', how: 'Share of the clock hours in each group that the program was running. An hour the robot was off counts as not producing.' },
  on: { label: 'Hours switched on', unit: 'h', sum: true, how: 'Minutes the robot was powered, from its hourly summaries.' },
  stops: { label: 'Safety stops', unit: 'stops', sum: true, how: 'Protective, safeguard and emergency stops.' },
  cycle: { label: 'Median cycle time', unit: 's', how: 'The middle cycle time of the group: half the cycles were quicker.' },
  energy: { label: 'Energy', unit: 'kWh', sum: true, how: 'Energy the robot drew, from its current and voltage readings.' },
};
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// Groups: [{ key, label, from }] in time order. by: 'hour' | 'day' | 'shift' | 'week' (weeks start on Monday).
// Each row carries a label to read ("Mon 7 Dec, Early") and iso, the same with the full date, for a spreadsheet.
const dayName = (date, week = true) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IE', { timeZone: 'UTC', ...(week && { weekday: 'short' }), day: 'numeric', month: 'short' }).replace(',', '');
export function explore(robots, { measure = 'parts', by = 'day', from, to, cfg, partsPerCycle = 1, eurPerPart = null }) {
  const m = MEASURES[measure]; if (!m) throw new Error(`Unknown measure ${measure}`);
  const tz = cfg?.timezone || 'Europe/Dublin', groups = new Map();
  const keyOf = h0 => {
    const { date, hour } = localHour(h0, tz);
    if (by === 'hour') { const h = String(hour).padStart(2, '0'); return { key: `${date} ${h}`, label: `${dayName(date)}, ${h}:00`, iso: `${date} ${h}:00` }; }
    if (by === 'shift') { const s = cfg && shiftAt(h0, cfg); const n = s && cfg.shifts[s.shift].name; return s ? { key: `${s.day}|${s.shift}`, label: `${dayName(s.day)}, ${n}`, iso: `${s.day} ${n}` } : null; }
    if (by === 'week') { const d = new Date(`${date}T12:00:00Z`), back = (d.getUTCDay() + 6) % 7; const mon = new Date(d - back * DAY * 1000).toISOString().slice(0, 10); return { key: mon, label: `Week of ${dayName(mon, false)}`, iso: mon }; }
    return { key: date, label: dayName(date), iso: date };
  };
  for (let h0 = Math.floor(from / HOUR) * HOUR; h0 < to; h0 += HOUR) {
    const k = keyOf(h0); if (!k) continue;
    if (!groups.has(k.key)) groups.set(k.key, { ...k, from: h0, hours: 0, read: 0, cycles: [], on: 0, prod: 0, stops: 0, wh: 0, whKnown: false });
    groups.get(k.key).hours += robots.length;
  }
  for (const r of robots) for (const h of r.hours) {
    const h0 = Math.floor(t(h) / HOUR) * HOUR; if (h0 < from || h0 >= to) continue;
    const k = keyOf(h0), g = k && groups.get(k.key); if (!g) continue;
    const s = h.summary || {}; g.read++;
    for (const c of s.cycles || []) g.cycles.push(Array.isArray(c) ? c[1] : c.seconds);
    g.on += (s.poweredMinutes || 0) / 60; g.prod += (s.productiveShare || 0) * (s.poweredMinutes || 0) / 60;
    g.stops += (s.stops || []).length;
    if (s.energyWh != null) { g.wh += s.energyWh; g.whKnown = true; }
  }
  const p = partsPerCycle || 1;
  const val = g => ({ parts: g.cycles.length * p, value: eurPerPart > 0 ? g.cycles.length * p * eurPerPart : null,
    producing: g.hours ? g.prod / g.hours : null, on: g.on, stops: g.stops, cycle: median(g.cycles), energy: g.whKnown ? g.wh / 1000 : null })[measure];
  const rows = [...groups.values()].sort((a, b) => a.from - b.from).map(g => ({ key: g.key, label: g.label, iso: g.iso, from: g.from, value: g.read ? val(g) : null, read: g.read > 0 }));   // no reading is not known, never 0
  const vals = rows.map(r => r.value).filter(v => v != null);
  const total = m.sum && vals.length ? vals.reduce((a, b) => a + b, 0) : null;
  return { measure, ...m, by, rows, gaps: rows.filter(r => !r.read).length, total, mean: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
    best: vals.length ? rows.filter(r => r.value != null).reduce((a, b) => (b.value > a.value ? b : a)) : null };
}

// ---- Jobs from a CSV or spreadsheet export (an ERP's open orders) -------------------------------------------------
// Headers are matched loosely: name/part/item, customer/order, qty/quantity, start, due/date due. Dates as
// 2026-12-14 or 14/12/2026. Returns the jobs and a line for each row that couldn't be read.
export function jobsFromCsv(text, { now = Date.now() / 1000 } = {}) {
  const rows = []; let cell = '', row = [], q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const data = rows.filter(r => r.some(x => x.trim()));
  if (data.length < 2) return { jobs: [], problems: ['The file needs a header row and at least one order.'] };
  const head = data[0].map(h => h.trim().toLowerCase());
  const col = re => head.findIndex(h => re.test(h));
  const ci = { name: col(/^(name|part|item|product|description|job)/), customer: col(/(customer|order|client|po)/), qty: col(/(qty|quantity|amount|units)/), start: col(/start/), due: col(/(due|deliver|ship|date)/) };
  if (ci.name < 0 || ci.qty < 0) return { jobs: [], problems: ['The header row needs a part or name column and a quantity column.'] };
  const date = v => { const s = String(v || '').trim(); let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return null; };
  const jobs = [], problems = [], today = new Date(now * 1000).toISOString().slice(0, 10);
  data.slice(1).forEach((r, k) => {
    const name = (r[ci.name] || '').trim().slice(0, 60), qty = Math.round(+String(r[ci.qty] || '').replace(/[ ,]/g, ''));
    if (!name || !(qty > 0)) { problems.push(`Row ${k + 2}: needs a name and a quantity above 0.`); return; }
    const due = ci.due >= 0 && ci.due !== ci.start ? date(r[ci.due]) : null, start = ci.start >= 0 ? date(r[ci.start]) : null;
    if (ci.due >= 0 && r[ci.due]?.trim() && !due) problems.push(`Row ${k + 2}: the due date "${r[ci.due].trim()}" wasn't read; left blank.`);
    jobs.push({ name, customer: ci.customer >= 0 ? (r[ci.customer] || '').trim().slice(0, 60) : '', qty, start: `${start || today}T06:00`, due: due || '' });
  });
  return { jobs, problems };
}

// The trial scorecard: what Halberd found and what moved since the first week, for the owner deciding whether to keep
// it. robots: [{ name, hours, events }]; output: the hours that count parts (the last robot on the line); causes: the
// site's stop causes by event id; reasonsGiven and lostHours as on Home; found: the findings that count, from the record
// (trialCount in ledger.mjs), or null when the caller hasn't read it. The first and last weeks are compared only once
// there are 14 days, so they don't overlap. Nothing here claims Halberd caused a change.
export function trialScore({ robots = [], output = [], causes = {}, reasonsGiven = 0, lostHours = 0, now, partsPerCycle = 1, eurPerPart = null, found = null }) {
  const all = robots.flatMap(r => r.hours);
  if (!all.length) return null;
  const start = Math.min(...all.map(t)), days = (now - start) / DAY;
  const safetyStops = all.reduce((n, h) => n + (h.summary?.stops?.length || 0), 0);
  const events = robots.flatMap(r => r.events || []);
  const explained = events.filter(e => e.id != null && causes[e.id]).length;
  const share = (from, to) => {
    let on = 0, prod = 0;
    for (const h of all) { const a = t(h), s = h.summary; if (a < from || a >= to || !s?.poweredMinutes) continue; on += s.poweredMinutes; prod += s.poweredMinutes * (s.productiveShare || 0); }
    return on ? prod / on : null;
  };
  const comparable = days >= 14;
  const firstTo = start + 7 * DAY, lastFrom = now - 7 * DAY;
  const first = comparable ? partsBetween(output, start, firstTo, partsPerCycle) : null, last = comparable ? partsBetween(output, lastFrom, now, partsPerCycle) : null;
  return {
    start, days, week: Math.max(1, Math.ceil(days / 7)), found,
    stops: { safety: safetyStops, recorded: events.length, explained },
    reasons: { given: reasonsGiven, lost: lostHours },
    parts: comparable ? { first, last, change: first ? last / first - 1 : null, eur: eurPerPart > 0 ? Math.round((last - first) * eurPerPart) : null } : null,
    producing: comparable ? { first: share(start, firstTo), last: share(lastFrom, now) } : null,
    comparable,
  };
}
