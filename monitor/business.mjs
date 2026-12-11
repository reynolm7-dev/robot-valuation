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
export function jobProgress(job, hours, { now, partsPerCycle = 1 }) {
  const start = Date.parse(job.start) / 1000, due = job.due ? Date.parse(job.due.length <= 10 ? `${job.due}T23:59:59Z` : job.due) / 1000 : null;
  const qty = Math.max(0, Math.round(+job.qty || 0));
  if (!Number.isFinite(start) || !qty) return { made: 0, qty, share: 0, rate: null, eta: null, status: 'bad', note: 'Needs a quantity and a start' };
  if (start > now) return { made: 0, qty, share: 0, rate: null, eta: null, status: 'waiting', note: 'Not started' };
  const made = Math.min(qty, partsBetween(hours, start, now, partsPerCycle));
  const span = Math.min(3 * DAY, now - start);
  const rate = span > HOUR ? partsBetween(hours, now - span, now, partsPerCycle) / span * DAY : null;   // parts a day
  if (made >= qty) {
    const doneAt = cycleStarts(hours, start, now)[Math.ceil(qty / (partsPerCycle || 1)) - 1] ?? now;
    return { made, qty, share: 1, rate, eta: doneAt, due, status: 'done', note: due && doneAt > due ? 'Done, late' : 'Done' };
  }
  const left = qty - made, eta = rate > 0 ? now + left / rate * DAY : null;
  const status = due == null ? 'ontime' : eta == null ? (now > due ? 'behind' : 'waiting') : eta > due ? 'behind' : 'ontime';
  const note = eta == null ? 'No parts counted in the last 3 days' : status === 'behind' ? 'Behind' : 'On time';
  // Parts a day needed from now to make the due date.
  const need = due && due > now ? left / ((due - now) / DAY) : null;
  return { made, qty, share: made / qty, rate, eta, due, need, left, status, note };
}

// A shift sign-off checked against the count: the gap between what the team counted and what the robot cycled.
export function signoffCheck(entry, counted) {
  const good = +entry.good || 0, scrap = +entry.scrap || 0, total = good + scrap;
  return { good, scrap, total, counted, gap: counted == null ? null : total - counted, yield: total ? good / total : null };
}
