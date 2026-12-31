// app engine
// How fresh a machine's readings are: one rule for every page (UI-01 section 6). Readings come as hourly summaries, so "Live" is the last
// two hours and the time is always said. Age is counted in the hours the site planned to run: a closed site is not a fault.
import { localHour, plannedAt } from './shifts.mjs';

const HOUR = 3600, DAY = 86400;
export const FRESH = { live: 2, lost: 24 };   // hours: live up to the first, disconnected after the second

// The newest hour that holds a reading, and the newest file sent since that holds none: the reader ran and could not read the machine.
export function lastHeard(hours = []) {
  let last = null, emptyAt = null;
  for (const h of hours) { const t = Date.parse(h.periodTo || h.periodFrom) / 1000; if (!Number.isFinite(t)) continue; if (h.summary) last = Math.max(last ?? t, t); else emptyAt = Math.max(emptyAt ?? t, t); }
  return { last, emptyAt: emptyAt != null && emptyAt > (last ?? 0) ? emptyAt : null };
}

// A time as a person reads it from now: 14:00 today, Tue 14:00 this week, 3 Nov, 14:00 before that.
export function clockFrom(t, now, timezone) {
  const say = o => new Date(t * 1000).toLocaleString('en-IE', { timeZone: timezone, ...o }), time = say({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (localHour(t, timezone).date === localHour(now, timezone).date) return time;
  return Math.abs(now - t) < 6 * DAY ? `${say({ weekday: 'short' })} ${time}` : `${say({ day: 'numeric', month: 'short' })}, ${time}`;
}
const ago = s => { const m = Math.floor(Math.max(0, s) / 60); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; const h = Math.round(m / 60); return `${h} hour${h === 1 ? '' : 's'} ago`; };

// last, now: seconds. cfg: the shifts as this machine works them (shiftsFor). emptyAt: from lastHeard. period: a past period's name.
// Gives { state, word, text, last, at, old }. at: the last reading's time in words. old: too old to judge a figure against its normal.
export function freshOf({ last, now, cfg, emptyAt = null, demo = false, period = null }) {
  const out = (state, word, text, old = false) => ({ state, word, text, last: last ?? null, old, at: last == null ? '' : when() }), when = () => clockFrom(last, now, cfg.timezone);
  if (period) return out('historical', 'Historical', period);
  if (last == null) return out('unknown', 'Not known', 'No reading yet', true);
  if (demo) return out('simulated', 'Simulated', `Simulated, up to ${when()}`);
  if (last > now + HOUR) return out('unknown', 'Not known', `Not known: the clock is wrong, its last reading says ${when()}`, true);
  const age = now - last;
  // Planned hours that are over and brought nothing. Past two weeks a longer count changes nothing.
  let missed = 0; for (let t = Math.ceil(Math.max(last, now - 14 * DAY) / HOUR) * HOUR; t + HOUR <= now && missed <= FRESH.lost; t += HOUR) if (plannedAt(t, cfg)) missed++;
  const open = plannedAt(Math.floor(now / HOUR) * HOUR, cfg);
  if (emptyAt != null && emptyAt > last && missed > 0) return out('disconnected', 'Disconnected', `Disconnected since ${when()}`, true);
  if (age <= FRESH.live * HOUR) return out('live', 'Live', `Live, ${ago(age)}`);
  if (missed > 0 && age > FRESH.lost * HOUR && missed > (open ? FRESH.live : 0)) return out('disconnected', 'Disconnected', `Disconnected since ${when()}`, true);
  if (missed > FRESH.live || (!open && missed > 0)) return out('delayed', 'Delayed', `Delayed, last reading ${when()}`, true);
  // No more than the last file or two is missing. At a closed or newly opened site that is what silence means; else a file is on its way.
  if (!open) return out('closed', 'Site closed', `Site closed, last reading ${when()}`);
  return age > FRESH.lost * HOUR || !plannedAt(Math.floor(now / HOUR) * HOUR - 2 * HOUR, cfg) ? out('closed', 'Site just opened', `Site just opened, last reading ${when()}`) : out('delayed', 'Delayed', `Delayed, last reading ${when()}`, true);
}

// A whole site, from its machines [{ name, fresh }]: as fresh as its newest reading, with the one that fell silent named.
export function siteFresh(rows) {
  const heard = rows.filter(r => r.fresh?.last != null), newest = list => list.reduce((a, r) => !a || r.fresh.last > a.fresh.last ? r : a, null)?.fresh;
  const well = heard.filter(r => !r.fresh.old), quiet = rows.filter(r => r.fresh?.old), best = newest(well) || newest(heard);
  if (!best) return { state: 'unknown', word: 'Not known', text: 'No reading yet', last: null, at: '', old: true };
  if (!well.length || !quiet.length) return best;
  const q = quiet[0], one = q.fresh.last == null ? `there is no reading from ${q.name} yet` : `${q.name} is ${q.fresh.text[0].toLowerCase()}${q.fresh.text.slice(1)}`;
  return { ...best, text: `${best.text}, but ${quiet.length === 1 ? one : `${quiet.length} of ${rows.length} are not sending`}` };
}

// Said in place of what a machine is doing, when its last reading is no longer now. Empty while it is.
export function freshSays(name, f) {
  if (!f || f.state === 'live' || f.state === 'simulated' || f.state === 'historical') return '';
  if (f.state === 'closed') return `${f.word === 'Site closed' ? 'The site is closed.' : 'The site has just opened.'} The last reading from ${name} was ${f.at}.`;
  return f.last == null ? `${name} has sent no reading yet, so what it is doing is not known.` : f.state === 'unknown' ? `The clock on ${name} is wrong, so what it is doing now is not known.` : `${name} has sent nothing since ${f.at}, so what it is doing now is not known.`;
}
