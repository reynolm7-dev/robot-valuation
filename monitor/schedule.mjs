// Production scheduling, as a suggestion: the open orders laid over the coming planned hours at the line's own rate,
// earliest due date first, so the site sees when each order should finish and which will be late. Pure functions,
// no I/O. Nothing here changes what a robot runs: the plan is for people to read and decide on.
//
// The rate is finished parts per planned hour over the last 7 days at the robot that counts the order (the same tally as
// the scorecard), so breaks, stops and slow cycles are already in it. Planned hours are the shifts that robot works, on
// their working days (shifts.mjs); with no shifts, the hours it usually runs.
import { plannedAt, localHour, shiftAt, shiftsFor } from './shifts.mjs';
import { tally } from './scorecard.mjs';
import { partsBetween } from './business.mjs';

const HOUR = 3600, DAY = 86400;

// orders: [{ id, name, left, due (seconds or null), started }]. Started orders keep their place at the front.
// Returns { rows: [{ ...order, start, end, late, lateH, extra }], hours: [{ at, id, parts }], extraHours }.
// first: order ids a person moved to the front, in that order; they go ahead of everything else. The plan runs three weeks, or
// two past the last due date. An order that still doesn't fit is late when it was due inside the plan; otherwise nobody can say.
// An order that would be split round another says so in its row: split, the names of the orders made in between. ahead, when
// given, is filled with each order's parts of other orders that the plan makes before it finishes.
export function schedule(orders, { now, rate, cfg, horizonDays = planDays(orders, now), first = [], ahead }) {
  const rank = o => { const k = first.indexOf(o.id); return k < 0 ? Infinity : k; };
  // The queue: first, then started, then due, then name. A moved order whose new start is still ahead is not sorted with
  // them: it goes in front of the first order due later than it, started or not, so that another order counting its first
  // part changes nothing for it. An order due earlier, started or not yet, keeps its place in front.
  const by = (a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)) || (b.started ? 1 : 0) - (a.started ? 1 : 0) || (a.due ?? Infinity) - (b.due ?? Infinity) || String(a.name).localeCompare(String(b.name));
  const open = orders.filter(o => o.left > 0), held = o => o.from > now && rank(o) === Infinity, queue = open.filter(o => !held(o)).sort(by);
  for (const m of open.filter(held).sort(by)) { const k = queue.findIndex(o => rank(o) === Infinity && (o.due ?? Infinity) > (m.due ?? Infinity)); queue.splice(k < 0 ? queue.length : k, 0, m); }
  const rows = [], hours = [];
  if (!(rate > 0)) return { rows: queue.map(o => ({ ...o, start: null, end: null, late: null, lateH: null })), hours, extraHours: null };
  // Each order, in queue order, takes the earliest planned time still free. o.from is a moved order's new start: nothing of
  // it is made before then, and the time before stays free for the orders behind it, which may be split: what they can
  // make before that moment, then the moved order, then the rest of theirs. So a later start holds back only that order.
  // free: an hour's parts still to be had, as pieces { room, top } (top: where in the hour, in parts, the piece ends).
  const takes = [], free = new Map(), pieces = h => free.get(h) ?? (plannedAt(h, cfg) ? [{ room: rate, top: rate }] : []);
  const stop = now + horizonDays * 86400;
  let head = Math.ceil(now / HOUR) * HOUR;
  for (const o of queue) {
    let left = o.left, start = null, end = null;
    while (head < stop && !pieces(head).length) { free.set(head, []); head += HOUR; }
    for (let h = o.from > head ? Math.floor(o.from / HOUR) * HOUR : head; left > 0 && h < stop; h += HOUR) {
      const at = o.from > h ? rate * (o.from - h) / HOUR : 0, rest = [];
      for (let { room, top } of pieces(h)) {
        if (left > 0 && at > top - room) { if (at >= top) { rest.push({ room, top }); continue; } rest.push({ room: room - (top - at), top: at }); room = top - at; }
        const take = Math.min(left, room), pos = () => h + (1 - (room + (rate - top)) / rate) * HOUR;
        if (take > 0) { const from = pos(); start ??= from; takes.push({ id: o.id, name: o.name, at: from, parts: take }); left -= take; room -= take; hours.push({ at: h, id: o.id, parts: take }); if (left <= 0) end = pos(); }
        if (room > 0) rest.push({ room, top });
      }
      free.set(h, h + HOUR < stop ? rest : []);
    }
    rows.push(left > 0 ? { ...o, start, end: null, late: Number.isFinite(o.due) && o.due < stop ? true : null, lateH: null, beyond: true } : finish(o, start, end));
  }
  hours.sort((a, b) => a.at - b.at);
  const made = new Map(), before = (t, end) => t.at < (end ?? Infinity) - 0.001;
  rows.forEach((r, k) => {
    const own = takes.filter(t => t.id === r.id), between = new Set(takes.filter(t => t.id !== r.id && own.length && t.at > own[0].at && before(t, own.at(-1).at)).map(t => t.name));
    if (between.size) r.split = [...between];
    // Parts of other orders made before this one finishes. An order finished by then counts whole, so the sum stays exact.
    made.set(r.id, rows.reduce((n, x, j) => j === k ? n : n + ((r.end == null ? j < k : x.end != null && x.end <= r.end + 0.001) ? x.left : takes.reduce((m, t) => m + (t.id === x.id && before(t, r.end) ? t.parts : 0), 0)), 0));
  });
  if (ahead) for (const [id, n] of made) ahead.set(id, n);
  // Extra planned hours that would bring a late order in on time, at the same rate: the hours of work past its due
  // date, on it and the orders ahead of it, counted as working hours, not clock hours. extraHours: enough for all of them.
  // None for an order that can't start before its date.
  rows.forEach((r, k) => { const upTo = new Set(rows.slice(0, k + 1).filter(x => !tooLate({ from: x.from, due: r.due })).map(x => x.id)); r.extra = r.late && Number.isFinite(r.due) ? hours.filter(h => h.at >= r.due && upTo.has(h.id)).length : 0; });
  return { rows, hours, extraHours: Math.max(0, ...rows.map(r => r.extra)) };
}
// A moved order whose new start is not before its due date: hours added before that date can't help it.
export const tooLate = r => r.due != null && r.from >= r.due;
const planDays = (orders, now) => Math.min(180, Math.max(21, ...orders.filter(o => o.left > 0 && Number.isFinite(o.due)).map(o => (o.due - now) / DAY + 14)));
function finish(o, start, end) {
  const late = Number.isFinite(o.due) && end > o.due;
  return { ...o, start, end, late, lateH: late ? (end - o.due) / HOUR : 0 };
}

// The parts an hour the open orders ask for: for each due date, the parts due by then over the planned hours left until it.
// The highest of those is the pace to keep, and tight is the order that sets it. An order past its date can't be saved by a
// faster line, but its parts still go ahead of the others. rows: [{ name, left, due }]. need is null when no order has a date.
export function paceNeeded(rows, { now, cfg }) {
  const dated = rows.filter(r => r.left > 0 && Number.isFinite(r.due)).sort((a, b) => a.due - b.due);
  let need = null, tight = null, parts = 0, hours = 0, t = Math.ceil(now / HOUR) * HOUR;
  for (const r of dated) {
    parts += r.left; for (; t < r.due; t += HOUR) if (plannedAt(t, cfg)) hours++;
    if (r.due > now && hours && !tooLate(r) && (need == null || parts / hours > need)) { need = parts / hours; tight = r.name; }
  }
  return { need, tight };
}
// What to make on the next day with planned hours, order by order, read from schedule()'s plan S. null without a plan.
export function nextDay(S, { now, timezone }) {
  const date = t => localHour(t, timezone).date, today = date(now), k = S.hours.findIndex(h => date(h.at) > today), first = S.hours[k]; if (!first) return null;
  const parts = new Map(), that = date(first.at); for (let i = k; i < S.hours.length && date(S.hours[i].at) === that; i++) { const h = S.hours[i]; parts.set(h.id, (parts.get(h.id) || 0) + h.parts); }
  return { at: first.at, rows: [...parts].map(([id, n]) => { const r = S.rows.find(x => x.id === id); return { name: r.name, parts: Math.round(n), due: r.due, end: r.end, late: !!r.late }; }) };
}

// What one robot gives an order: the shifts it works (cfg), its finished parts per planned hour over the last 7 days (rate, null
// before it has run a planned hour) and the planned hours in one of its working days (day).
export function pace(hours, { now, cfg, partsPerCycle = 1 }) {
  const own = shiftsFor(hours, cfg), x = tally([{ hours }], { from: now - 7 * DAY, to: now, cfg: own, partsPerCycle }), days = new Set(); let n = 0;
  for (let t = Math.ceil(now / HOUR) * HOUR, k = 0; k < 7 * 24; k++, t += HOUR) if (plannedAt(t, own)) { n++; days.add(shiftAt(t, own)?.day ?? localHour(t, own?.timezone).date); }
  return { cfg: own, rate: x?.plannedHours ? x.parts / x.plannedHours : null, day: days.size ? n / days.size : 0 };
}

// Every order judged by one plan, so all pages say the same ones are late. Orders counted at one robot wait for each other;
// orders at different robots don't. jobs: [{ job, r (the robot that counts it, or null), p: jobProgress() }]. paceOf(r): pace(), with
// the rate changed if something says so (the demo's controls). Returns the jobs with p judged by the plan (p.before: parts of other
// orders that go first), the open ones, how many can't be planned because nothing counts them yet, and S: { rows, hours,
// extraHours, pace: { rate, need, tight } }, the pace being that of the robot nearest its limit.
export function orderBook(jobs, { now, paceOf, first = [] }) {
  const isOpen = j => j.p.status !== 'done' && j.p.status !== 'bad', queues = new Map(), judged = new Map(), left = j => Math.max(0, (j.p.qty || 0) - (j.p.made || 0));
  for (const j of jobs) if (j.r && isOpen(j)) queues.set(j.r, [...(queues.get(j.r) || []), j]);
  const S = { rows: [], hours: [], extraHours: null, pace: { rate: null, need: null, tight: null } }; let load = -Infinity;
  for (const [r, list] of queues) {
    const { rate, cfg, day } = paceOf(r), due = j => Number.isFinite(j.p.due) ? j.p.due : null;
    if (rate == null) { for (const j of list) judged.set(j, { ...j.p, left: left(j), rate: null, eta: null, need: null, status: 'waiting', note: j.p.started ? 'No parts counted yet' : 'Not started' }); continue; }
    const ahead = new Map(), plan = schedule(list.map(j => ({ id: j.job.id, name: j.job.name, left: left(j), due: due(j), started: j.p.made > (j.p.carried || 0), from: j.p.from })), { now, rate, cfg, first, ahead });
    S.rows.push(...plan.rows); S.hours.push(...plan.hours); if (plan.extraHours != null) S.extraHours = Math.max(S.extraHours ?? 0, plan.extraHours);
    const want = paceNeeded(plan.rows, { now, cfg }), full = want.need == null ? -1 : rate > 0 ? want.need / rate : Infinity;
    if (full > load) { load = full; S.pace = { rate, ...want }; }
    let queued = 0;
    for (const x of plan.rows) {
      const j = list.find(y => y.job.id === x.id), hours = plannedUntil(x.due, now, cfg), late = isLate(x), stopped = !(rate > 0), before = ahead.get(x.id) ?? queued; queued += x.left;
      judged.set(j, { ...j.p, left: x.left, before, eta: x.end, rate: rate * day, need: hours && !tooLate(x) ? (before + x.left) / hours * day : null, paced: true,
        status: late ? 'behind' : j.p.started && !stopped && !x.beyond ? 'ontime' : 'waiting',
        note: stopped && (late || j.p.started) ? 'Nothing is being made' : late ? 'Late at this pace' : x.beyond ? 'Past the end of the plan' : !j.p.started ? 'Not started' : x.due == null ? 'No due date' : 'On time' });
    }
  }
  S.hours.sort((a, b) => a.at - b.at);
  const out = jobs.map(j => judged.has(j) ? { ...j, p: judged.get(j) } : j.p.status === 'done' ? { ...j, p: { ...j.p, rate: null } } : j);
  return { jobs: out, open: out.filter(isOpen), uncounted: out.filter(j => isOpen(j) && !j.p.paced).length, S };
}
// Late in the plan, or no finish in sight for an order with a date: the line is stopped, or its date has passed.
export const isLate = x => x.late === true || (x.late == null && x.left > 0 && x.due != null && !x.beyond && x.end == null);
const plannedUntil = (due, now, cfg) => { let n = 0; for (let t = Math.ceil(now / HOUR) * HOUR; t < (due ?? 0); t += HOUR) if (plannedAt(t, cfg)) n++; return n; };

// The orders a demo factory runs, sized from the robot that counts them, so that on any day one is done, one is running and on
// time, one will be a little late and one is on time after it. They follow each other: no part is counted for two of them.
export function demoJobs(hours, { now, cfg, partsPerCycle = 1, robot }) {
  const P = pace(hours, { now, cfg, partsPerCycle }), iso = t => new Date(t * 1000).toISOString(), six = n => Math.floor((now + n * DAY) / DAY) * DAY + 6 * HOUR;
  const can = n => (P.rate || 0) * plannedUntil(Math.floor((now + n * DAY) / DAY) * DAY + DAY, now, P.cfg), to50 = v => Math.max(50, Math.round(v / 50) * 50);
  const run = partsBetween(hours, six(-3), now, partsPerCycle), first = to50(run + can(3) * 0.7), second = to50(can(5) * 1.1 - (first - run)), third = to50(can(12) * 0.85 - (first - run) - second);
  const job = (id, name, no, qty, start, due) => ({ id, name, customer: `Order ${no}`, qty, robot, start: iso(start).slice(0, 16), due: iso(now + due * DAY).slice(0, 10) });
  return [job('j1', 'Pump housings', 1038, to50(partsBetween(hours, six(-9), now - 4 * DAY, partsPerCycle) * 0.95 - 25), six(-9), -3), job('j2', 'Valve bodies', 1042, first, six(-3), 3),
    job('j3', 'Bearing caps', 1047, second, six(1), 5), job('j4', 'Motor flanges', 1051, third, six(5), 12)];
}
