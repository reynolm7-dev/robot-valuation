// Why time was lost, and what one day is set beside: the working-out behind two of George's answers. Hours in, minutes out.
// feeds: [{ asset: { id, name, kind, href }, hours: [{ t, planned, work, wait, fault, charge, maint, units }] }] (model.mjs, feedHours).
// Lost time is planned time a robot did not work, less its charging and planned upkeep, as "Downtime by cause" adds it up.
// Hours no reading came for (silent, model.mjs) are not lost time: they are counted on their own, as unread.
import { dayStart } from './business.mjs';

const HOUR = 3600, DAY = 86400;
const began = f => f.hours.length ? f.hours[0].t : Infinity;
// A robot connected after a period began has no whole period to compare (within an hour, as whatChanged has it).
const whole = (f, d) => began(f) <= d.from + HOUR;

export function lostIn({ hours }, { from, to }) {
  const o = { planned: 0, lost: 0, wait: 0, fault: 0, unread: 0 };
  for (const h of hours) if (h.t >= from && h.t < to && h.planned) {
    if (h.silent) { o.unread += h.planned; continue; }
    o.planned += h.planned; o.lost += Math.max(0, h.planned - h.work - (h.charge || 0) - (h.maint || 0)); o.wait += h.wait || 0; o.fault += h.fault || 0; }
  return o;
}

export const NO_REASON = 'No reason given', OFF = 'Switched off';
// Lost time by robot and by cause in one period and, for the robots that were there for all of it, in the one before.
// downOf(id, from, to) gives an arm's stops and the reasons given at the cell in that time (insights.mjs, downtime).
// same: the part of `now` lost by robots that can be compared. blind: arm time nobody has given a reason for. planned: the planned time of `now` that was read; unread: the planned time that was not. All in minutes.
export function lostTime(feeds, now, before = null, downOf = () => null) {
  const causes = new Map(), out = { planned: 0, unread: 0, now: 0, before: null, same: 0, arms: 0, blind: 0, stops: { n: 0, min: 0 }, byAsset: [] };
  const put = (label, k, min) => { if (min > 0) causes.set(label, { label, now: 0, before: 0, ...causes.get(label), [k]: (causes.get(label)?.[k] || 0) + min }); };
  const split = (f, x, k, d) => {
    if (f.asset.kind !== 'arm') { put('Waiting for work', k, x.wait); put('Faults', k, x.fault); return put(OFF, k, x.lost - x.wait - x.fault); }
    let left = Math.min(x.wait, x.lost); put(OFF, k, x.lost - left);
    const rows = downOf(f.asset.id, d.from, d.to)?.rows || [];
    for (const r of [...rows.filter(r => r.kind === 'stop'), ...rows.filter(r => r.kind === 'reason')]) { const min = Math.min(left, r.seconds / 60); left -= min; put(r.kind === 'stop' ? 'Safety stops' : r.label, k, min);
      if (k === 'now' && r.kind === 'stop') { out.stops.n += r.stops; out.stops.min += min; } }
    put(NO_REASON, k, left); if (k === 'now') { out.arms += x.lost; out.blind += left; }
  };
  for (const f of feeds) {
    const a = lostIn(f, now), b = before && whole(f, before) ? lostIn(f, before) : null; out.unread += a.unread; if (!a.planned && !b?.planned) continue;
    out.planned += a.planned; out.now += a.lost; split(f, a, 'now', now);
    if (b) { out.before = (out.before || 0) + b.lost; out.same += a.lost; split(f, b, 'before', before); }
    out.byAsset.push({ asset: f.asset, now: a.lost, before: b ? b.lost : null, diff: b ? a.lost - b.lost : null });
  }
  out.byAsset.sort((p, q) => q.now - p.now);
  return { ...out, causes: [...causes.values()].sort((p, q) => q.now - p.now || q.before - p.before) };
}

// The day that holds `at`, with the days to set it beside: the same weekday a week earlier, and the last day before it that
// had planned hours. A day still running is compared up to the same time of day. planned: its planned minutes; read: those a reading came for.
export function dayBeside(feeds, at, { now, tz }) {
  if (!feeds.some(f => f.hours.length)) return null;
  const from = dayStart(at, tz), end = start => dayStart(start + 36 * HOUR, tz), to = Math.min(end(from), now), part = to < end(from);
  const sum = (d, k) => feeds.reduce((n, f) => n + lostIn(f, d)[k], 0), planned = d => sum(d, 'planned');
  const back = k => { const start = dayStart(from - k * DAY + 12 * HOUR, tz), d = { from: start, to: part ? start + to - from : end(start) }; return feeds.some(f => whole(f, d)) && planned(d) ? d : null; };
  let prev = null; for (let k = 1; k <= 14 && !prev; k++) prev = back(k);
  const read = planned({ from, to });
  return { from, to, planned: read + sum({ from, to }, 'unread'), read, week: back(7), prev };
}

// The last n days with planned hours up to and including day d, oldest first: [{ from, to }].
export function daysTo(feed, d, n, tz) {
  const out = [d]; for (let k = 1; k <= 3 * n && out.length < n; k++) { const from = dayStart(d.from - k * DAY + 12 * HOUR, tz), x = { from, to: dayStart(from + 36 * HOUR, tz) }; if (x.to > began(feed) && lostIn(feed, x).planned) out.unshift(x); }
  return out;
}

// The stretch of a day that lost the most, when one stands out from the rest of it: at least half of what the day lost, in
// hours that each lost well over the day's average. null when the loss was spread. lost is in minutes.
export function worstSpell(feed, d) {
  const H = feed.hours.filter(h => h.t >= d.from && h.t < d.to && h.planned && !h.silent).map(h => ({ t: h.t, lost: lostIn({ hours: [h] }, d).lost })), all = H.reduce((n, h) => n + h.lost, 0), runs = [];
  for (const h of H) { if (h.lost < 15 || h.lost <= all / H.length * 1.5) continue; const last = runs.at(-1); if (last?.to === h.t) { last.to += HOUR; last.lost += h.lost; } else runs.push({ from: h.t, to: h.t + HOUR, lost: h.lost }); }
  const top = runs.sort((a, b) => b.lost - a.lost)[0];
  return top && top.lost >= all / 2 ? { ...top, share: top.lost / all } : null;
}

// A moment in the day people mean: 'today', 'yesterday', 'monday' (the last one before today) or '15-dec' (the last one there
// was). null: no such day.
const WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], MONTH = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function dayNamed(name, now, tz) {
  const noon = k => dayStart(dayStart(now, tz) - k * DAY + 12 * HOUR, tz) + 12 * HOUR, w = WEEK.indexOf(name), [, d, m] = /^(\d{1,2})-([a-z]{3})$/.exec(name) || [];
  if (name === 'today') return now;
  if (name === 'yesterday') return noon(1);
  if (w >= 0) { for (let k = 1; k <= 7; k++) if (new Date(noon(k) * 1000).toLocaleDateString('en-GB', { timeZone: tz, weekday: 'long' }).toLowerCase() === name) return noon(k); return null; }
  if (!MONTH.includes(m)) return null;
  const year = new Date(now * 1000).getUTCFullYear() + 1;
  for (const y of [year, year - 1, year - 2]) { const t = new Date(Date.UTC(y, MONTH.indexOf(m), +d, 12)); if (t.getUTCMonth() === MONTH.indexOf(m) && dayStart(t / 1000, tz) <= now) return dayStart(t / 1000, tz) + (dayStart(now, tz) === dayStart(t / 1000, tz) ? 0 : 12 * HOUR); }
  return null;
}
// The day named in a question, as dayNamed takes it, or null.
const MONTHS = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)', DATE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTHS}\\b`), ETAD = new RegExp(`\\b${MONTHS}(?: the)? (\\d{1,2})(?:st|nd|rd|th)?\\b`);
export function dayAsked(q) {
  const D = DATE.exec(q), M = ETAD.exec(q), w = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b/.exec(q);
  return D ? `${+D[1]}-${D[2].slice(0, 3)}` : M ? `${+M[2]}-${M[1].slice(0, 3)}` : /\byesterday\b/.test(q) ? 'yesterday' : w ? w[0] : /\btoday\b|\bso far\b|\bthis morning\b/.test(q) ? 'today' : null;
}

// A month or longer named in a question: 'month' (this one), 'lastmonth', 'thirty' (days) or 'nov' (the last November there
// was); 'year' and 'quarter', which no answer adds up. null for none, and for "a month", which is a rate.
const LONG = [[/\b(?:last|previous) month\b/, 'lastmonth'], [/\b(?:last|past|previous) (?:(?:30|thirty) days|(?:4|four) weeks)\b|\bpast month\b/, 'thirty'], [/\b(?:this|the current|(?:over|during|for|in) the) month\b|\bmonth (?:so far|to date)\b/, 'month']];
const LONGER = /\b(?:this|last|past|previous|(?:over|during|for|in) the) (year|quarter)\b|\b(year|quarter) (?:so far|to date)\b/, IN_MONTH = new RegExp(`\\b(?:in|during|for|over) ${MONTHS}\\b(?! \\d)`);
export function longAsked(q) {
  if (/\b(?:end|start|beginning) of (?:this|the|last)\b/.test(q)) return null;
  const n = IN_MONTH.exec(q), y = LONGER.exec(q);
  return LONG.find(([re]) => re.test(q))?.[1] || (n ? n[1].slice(0, 3) : y ? y[1] || y[2] : null);
}
// That month as { from, to, before }, with the words for it. This month runs to now, beside the same days of the last one.
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function monthSpan(name, now, tz) {
  if (name === 'thirty') return { from: now - 30 * DAY, to: now, before: { from: now - 60 * DAY, to: now - 30 * DAY }, when: 'in the last 30 days', asked: 'in the last 30 days', noun: 'the last 30 days', prior: 'in the 30 days before' };
  const [, m, y] = new Date(now * 1000).toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: '2-digit', year: 'numeric' }).split('/').map(Number), n = MONTH.indexOf(name);
  const k = name === 'month' ? 0 : name === 'lastmonth' ? -1 : n < 0 ? null : -((m - 1 - n + 12) % 12); if (k == null) return null;
  const first = i => dayStart(Date.UTC(y, m - 1 + i, 1, 12) / 1000, tz), from = first(k), last = first(k - 1), noun = !k ? 'this month' : k === -1 && n < 0 ? 'last month' : FULL[(m - 1 + k + 12) % 12], asked = /month/.test(noun) ? noun : `in ${noun}`;
  return { from, to: k ? first(k + 1) : now, before: { from: last, to: k ? from : Math.min(last + now - from, from) }, when: k ? asked : 'so far this month', asked, noun, prior: k ? 'in the month before' : 'in the same days last month' };
}
