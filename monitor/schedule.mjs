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

// orders: [{ id, name, left, due (seconds or null), started, from }]. Started orders keep their place at the front.
// Returns { rows: [{ ...order, start, end, late, lateH, extra }], hours: [{ at, id, parts }], extraHours }, the rows as they queue.
// first: order ids a person moved to the front, in that order; they go ahead of everything else. The plan runs three weeks, or
// two past the last due date. An order that still doesn't fit is late when it was due inside the plan; otherwise nobody can say.
// ahead, when given, is filled with each order's parts of other orders that the plan makes before it finishes.
//
// from is the start a person gave an order they moved. It waits until its first part is counted (started); once from has passed, its
// start is now, so a night or weekend after it changes nothing. While it waits:
// 1. Every order is planned as if none had been moved: the queue is first, then started, then due, then name. Only among orders due
//    on the same date does the waiting one go last, so that the others take the hours it was moved away from.
// 2. The waiting orders are taken by due date. Each order due before one of them keeps exactly the hours it has without that move,
//    and one due the same date that isn't waiting has those or earlier ones. The waiting one takes the earliest planned hours from
//    its start that they and the waiting ones before it leave. Why hours are kept and not sorted: moving one order must never make
//    one due sooner late, and in a sort another order counting its first part would change places with the moved one.
// 3. The orders due later share what is left, in the order of the queue, and may be split round it.
// An order without a date is due after every order with one, and on the same date as the others without. Of two moved orders due on
// the same date, the one given the earlier start is taken first, then by name, and it can make the other finish
// later. An order put first by a person counts as due before all the others. Once a moved order has counted a part, it is an order like any other. A cell without shifts is planned in
// the hours it usually runs (cfg says which), and one that makes nothing has no plan, moved orders or not.
// A plan with a waiting order also says in its rows: split, the names of the orders made in between an order's own parts; gap, on
// the waiting order, the parts of others made before its start; reserved, the parts of waiting orders that go in front of this
// one but are made after it, before its due date.
export function schedule(orders, { now, rate, cfg, horizonDays = planDays(orders, now), first = [], ahead }) {
  const rank = o => { const k = first.indexOf(o.id); return k < 0 ? Infinity : k; }, due = o => o.due ?? Infinity, less = (a, b) => a === b ? 0 : a - b, waiting = o => o.from > now || (o.from != null && !o.started);
  const name = (a, b) => String(a.name).localeCompare(String(b.name)), queue = orders.filter(o => o.left > 0).sort((a, b) => less(rank(a), rank(b)) || (b.started ? 1 : 0) - (a.started ? 1 : 0) || less(due(a), due(b)) || waiting(a) - waiting(b) || name(a, b));
  if (!(rate > 0)) return { rows: queue.map(o => ({ ...o, start: null, end: null, late: null, lateH: null })), hours: [], extraHours: null };
  const waits = queue.filter(waiting).sort((a, b) => less(rank(a), rank(b)) || less(due(a), due(b)) || a.from - b.from || name(a, b));
  const stop = now + horizonDays * DAY;
  let plan = lay(queue, [], { now, stop, rate, cfg });
  waits.forEach((m, k) => {
    const keeps = o => waits.includes(o) ? waits.indexOf(o) < k : (less(rank(o), rank(m)) || less(due(o), due(m))) <= 0;
    const kept = queue.filter(o => o !== m && keeps(o));
    plan = lay([m, ...queue.filter(o => o !== m && !keeps(o))], kept.map(o => [o.id, plan.get(o.id)]), { now, stop, rate, cfg, held: m });
  });
  const rows = queue.map(o => { const { left, start, end } = plan.get(o.id); return left > 0 ? { ...o, start, end: null, late: Number.isFinite(o.due) && o.due < stop ? true : null, lateH: null, beyond: true } : finish(o, start, end); });
  const takes = queue.flatMap(o => plan.get(o.id).takes).sort((a, b) => a.h - b.h || a.lo - b.lo), hours = takes.map(t => ({ at: t.h, id: t.id, parts: t.parts }));
  const byId = new Map(rows.map(r => [r.id, r])), before = (t, end) => t.at < (end ?? Infinity) - 0.001;
  rows.forEach((r, k) => {
    const own = plan.get(r.id).takes, others = takes.filter(t => t.id !== r.id), sum = (list, parts = t => t.parts) => list.reduce((n, t) => n + parts(t), 0), w = waits.findIndex(m => m.id === r.id);
    // Parts of other orders made before this one finishes. An order finished by then counts whole, so the sum stays exact.
    if (ahead) ahead.set(r.id, waits.length && r.end == null ? sum(others) : rows.reduce((n, x, j) => j === k ? n : n + ((r.end == null ? j < k : x.end != null && x.end <= r.end + 0.001) ? x.left : sum(plan.get(x.id).takes, t => before(t, r.end) ? t.parts : 0)), 0));
    // Extra planned hours that would bring a late order in on time, at the same rate: the hours of work past its due date that the
    // plan does before it finishes, on it and on others, counted as working hours, not clock hours. Work that can't start before
    // that date doesn't count: hours added before it would not help it.
    r.extra = r.late && Number.isFinite(r.due) && !tooLate(r) ? takes.filter(t => t.h >= r.due && before(t, r.end) && !tooLate({ from: byId.get(t.id).from, due: r.due })).length : 0;
    if (!waits.length) return;
    const between = new Set(own.length ? others.filter(t => t.at > own[0].at && before(t, own.at(-1).at)).map(t => t.name) : []); if (between.size) r.split = [...between];
    if (w >= 0) r.gap = sum(others, t => Math.min(t.parts, Math.max(0, r.from - t.at) / HOUR * rate));
    const front = waits.filter((m, i) => w >= 0 ? i < w : (less(rank(m), rank(r)) || less(due(m), due(r))) < 0).map(m => m.id), reserved = r.end != null && r.end < r.due ? sum(others.filter(t => front.includes(t.id) && !before(t, r.end) && t.h < r.due)) : 0; if (reserved) r.reserved = reserved;
  });
  // extraHours: enough for all of them.
  return { rows, hours, extraHours: Math.max(0, ...rows.map(r => r.extra)) };
}
// Lays the orders of list one after the other, each in the earliest planned time still free. kept: [id, laid] of the orders that keep
// their hours. held: the one order nothing is made of before its start. Returns id -> { left, start, end, takes }, left being what
// did not fit before stop. A take is parts made in the hour h, from lo to hi counted in that hour's parts, starting at the moment at.
function lay(list, kept, { now, stop, rate, cfg, held }) {
  const out = new Map(kept), busy = new Map(), free = new Map(), dust = held ? 1e-9 : 0;   // dust: what rounding leaves of an order or an hour that was cut
  for (const [, x] of kept) for (const t of x.takes) busy.set(t.h, [...(busy.get(t.h) || []), t]);
  // free: an hour's parts still to be had, as pieces { room, top } (top: where in the hour, in parts, the piece ends).
  const pieces = h => { if (free.has(h)) return free.get(h); if (!plannedAt(h, cfg)) return []; const gaps = []; let lo = 0;
    for (const t of [...(busy.get(h) || []).sort((a, b) => a.lo - b.lo), { lo: rate, hi: rate }]) { if (t.lo - lo > 1e-9) gaps.push({ room: t.lo - lo, top: t.lo }); lo = Math.max(lo, t.hi); } return gaps; };
  let head = Math.ceil(now / HOUR) * HOUR;
  for (const o of list) {
    const from = o === held ? o.from : 0, takes = []; let left = o.left, start = null, end = null;
    while (head < stop && !pieces(head).length) { free.set(head, []); head += HOUR; }
    for (let h = from > head ? Math.floor(from / HOUR) * HOUR : head; left > 0 && h < stop; h += HOUR) {
      const at = from > h ? rate * (from - h) / HOUR : 0, rest = [];
      for (let { room, top } of pieces(h)) {
        if (left > 0 && at > top - room) { if (at >= top) { rest.push({ room, top }); continue; } rest.push({ room: room - (top - at), top: at }); room = top - at; }
        const take = Math.min(left, room), pos = () => h + (1 - (room + (rate - top)) / rate) * HOUR;
        if (take > dust) { const t = pos(), lo = top - room; start ??= t; left -= take; room -= take; takes.push({ id: o.id, name: o.name, h, lo, hi: top - room, at: t, parts: take }); if (left <= dust) { left = 0; end = pos(); } }
        if (room > dust) rest.push({ room, top });
      }
      free.set(h, h + HOUR < stop ? rest : []);
    }
    out.set(o.id, { left, start, end, takes });
  }
  return out;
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
// faster line, but its parts still go ahead of the others. A moved order asks for its parts between its start and its date, along
// with the others that can't start sooner; one that can't start before a date asks nothing of it. rows: [{ name, left, due, from }].
// need is null when no order has a date.
export function paceNeeded(rows, { now, cfg }) {
  const dated = rows.filter(r => r.left > 0 && Number.isFinite(r.due)).sort((a, b) => a.due - b.due);
  let need = null, tight = null;
  for (const a of [now, ...new Set(dated.filter(r => r.from > now).map(r => r.from))]) {
    let hours = 0, t = now; const mine = dated.filter(r => a === now || r.from >= a);
    mine.forEach((r, k) => {
      if (r.due > t) { hours += plannedUntil(r.due, now, cfg, Math.max(t, a)); t = Math.ceil(r.due / HOUR) * HOUR; }
      const parts = mine.slice(0, k + 1).reduce((n, x) => x.from >= r.due ? n : n + x.left, 0);
      if (r.due > now && hours && !tooLate(r) && (need == null || parts / hours > need)) { need = parts / hours; tight = r.name; }
    });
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
// orders that go first; p.need: what the cell must make a working day to keep the date, counted from a moved order's start; when
// moved orders in front of it are made after it, p.reserved, their planned hours before its date, and p.least, the need with those
// parts in it), the open ones, how many can't be planned because nothing counts them yet, and S: { rows, hours, extraHours,
// pace: { rate, need, tight } }, the pace being that of the robot nearest its limit.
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
      const j = list.find(y => y.job.id === x.id), hours = plannedUntil(x.due, now, cfg, x.from), late = isLate(x), stopped = !(rate > 0), before = ahead.get(x.id) ?? queued; queued += x.left;
      judged.set(j, { ...j.p, left: x.left, before, eta: x.end, rate: rate * day, need: hours && !tooLate(x) ? (before - (x.gap || 0) + x.left) / hours * day : null, paced: true,
        ...(x.reserved && { reserved: x.reserved / rate, least: hours ? (before + x.left + x.reserved) / hours * day : null }),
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
// Planned hours from the next whole hour, or from a start later than now, until a due date.
const plannedUntil = (due, now, cfg, from) => { const a = Math.max(Math.ceil(now / HOUR) * HOUR, from > now ? from : 0); let n = 0; for (let t = Math.floor(a / HOUR) * HOUR; t < (due ?? 0); t += HOUR) if (plannedAt(t, cfg)) n += (t + HOUR - Math.max(t, a)) / HOUR; return n; };

// The orders a demo factory runs, sized from the robot that counts them, so that on any day one is done, one is running and on
// time, one will be a little late and one is on time after it. They follow each other: no part is counted for two of them.
export function demoJobs(hours, { now, cfg, partsPerCycle = 1, robot }) {
  const P = pace(hours, { now, cfg, partsPerCycle }), iso = t => new Date(t * 1000).toISOString(), six = n => Math.floor((now + n * DAY) / DAY) * DAY + 6 * HOUR;
  const can = n => (P.rate || 0) * plannedUntil(Math.floor((now + n * DAY) / DAY) * DAY + DAY, now, P.cfg), to50 = v => Math.max(50, Math.round(v / 50) * 50);
  const run = partsBetween(hours, six(-3), now, partsPerCycle), first = to50(run + can(3) * 0.7), second = to50(can(5) * 1.1 - (first - run)), third = to50(can(12) * 0.85 - (first - run) - second);
  const job = (id, name, who, no, qty, start, due) => ({ id, name, customer: who, ref: `${no}`, qty, robot, start: iso(start).slice(0, 16), due: iso(now + due * DAY).slice(0, 10) });
  return [job('j1', 'Pump housings', 'Example Pumps', 1038, to50(partsBetween(hours, six(-9), now - 4 * DAY, partsPerCycle) * 0.95 - 25), six(-9), -3), job('j2', 'Valve bodies', 'Example Valves', 1042, first, six(-3), 3),
    job('j3', 'Bearing caps', 'Example Pumps', 1047, second, six(1), 5), job('j4', 'Motor flanges', 'Example Motors', 1051, third, six(5), 12)];
}
