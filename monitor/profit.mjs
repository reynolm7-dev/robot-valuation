// app engine
// Profit (site/app/profit-page.js): what an order cost, what is left of its price, what the factory spends a month, what a
// lease or loan still asks, and what another robot might return. Pure functions, no I/O. Times are seconds, money is euro.
//
// Measured: the hours each cell was on an order, and the hours it ran in them, from the robot's own hourly summaries.
// Typed in: the factory's costs by month, the price and material of a part, a contract's terms.
// Worked out: everything else. A robot's cost an hour is handed in (the Financials figure), never worked out again here.
// A cost nobody entered is named in `missing`, never counted as nothing.
import { hoursAt } from './worktime.mjs';
import { plannedAt, shiftsFor } from './shifts.mjs';
import { measured } from './money.mjs';
import { cycleStarts } from './business.mjs';
import { agreedPrice, KINDS } from './quote.mjs';
import { billsFor, euroOf } from './invoice.mjs';

const HOUR = 3600, DAY = 86400;
const start = h => h.from ?? Date.parse(h.periodFrom) / 1000;
const num = v => +v > 0 ? +v : 0, cents = v => Math.round(v * 100) / 100;
const count = v => v.toLocaleString('en-IE', { maximumFractionDigits: 1 });
const sum = (xs, f) => xs.reduce((n, x) => n + f(x), 0);
const eur = (v, dp = 0) => `€${v.toLocaleString('en-IE', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
const hrs = v => `${v.toLocaleString('en-IE', { maximumFractionDigits: v < 10 ? 1 : 0 })} h`;
export const monthName = ym => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthOf = t => new Date(t * 1000).toISOString().slice(0, 7);
const day = t => new Date(t * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', timeZone: 'UTC' });

// The part an order is about: by the id the order carries, or else by name.
export const partFor = (job, parts) => parts.find(p => job.part && p.id === job.part) || parts.find(p => String(p.name || '').trim().toLowerCase() === String(job.name || '').trim().toLowerCase()) || null;

// ---- Factory costs by month ------------------------------------------------------------------------------------
export const COSTS = [['wages', 'Wages'], ['rent', 'Rent and rates'], ['materials', 'Materials'], ['outside', 'Outside work'], ['other', 'Other']];
// What was typed for a month, and what of it the robot cells carry: everything but materials (an order's material is
// counted from its parts), times the share the factory says belongs to the cells (all of it unless they say).
export function monthSpend(rec) {
  const share = rec.share === 0 ? 0 : num(rec.share) || 100;
  return { total: sum(COSTS, ([k]) => num(rec[k])), shared: cents(sum(COSTS.filter(([k]) => k !== 'materials'), ([k]) => num(rec[k])) * share / 100), share };
}
export const monthBefore = (months, ym) => [...months].filter(m => m.month <= ym).sort((a, b) => b.month.localeCompare(a.month))[0] || null;
const monthAfter = (ym, k = 1) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5) - 1 + k, 1)).toISOString().slice(0, 7);
// The month "Add a month" starts at: the first one not entered, from the earliest entered; with none, the last month.
export function newMonth(months, now) {
  const have = new Set(months.map(m => m.month));
  let ym = [...have].sort()[0] || monthAfter(monthOf(now), -1);
  while (have.has(ym)) ym = monthAfter(ym);
  return ym;
}
// The record to save for a month. shown: what each field of the form held when it was drawn. A field left as it was
// changes nothing that is kept; only one the person emptied takes a kept figure away.
export function monthRecord(was, month, typed, shown) {
  const rec = { ...was, id: was?.id || `cost-${month}`, month };
  for (const k of [...COSTS.map(c => c[0]), 'share']) {
    const v = String(typed[k] ?? '');
    if (v === String(shown[k] ?? '')) continue;
    if (v === '') delete rec[k]; else rec[k] = +v;
  }
  return rec;
}
const andList = L => L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L.at(-1)}`;

// ---- Orders ----------------------------------------------------------------------------------------------------
// The clock hours one cell was on an order: planned hours, and hours outside its shifts in which it still ran.
// share: of each hour, when other orders were on the cell too.
function slices(robot, from, to) {
  const cfg = shiftsFor(robot.hours, robot.cfg), ran = new Map();
  for (const h of robot.hours) { const s = h.summary || {}; ran.set(Math.floor(start(h) / HOUR) * HOUR, (s.productiveShare || 0) * (s.poweredMinutes || 0) / 60); }
  const out = [];
  for (let t = Math.floor(from / HOUR) * HOUR; t < to; t += HOUR) {
    const frac = (Math.min(to, t + HOUR) - Math.max(from, t)) / HOUR, run = ran.get(t) || 0;
    if (frac > 0 && (plannedAt(t, cfg) || run > 0)) out.push({ t, frac, run });
  }
  return out;
}
const cellsOf = (job, part, robots) => {
  const own = robots.find(r => r.serial === job.robot) || robots.at(-1);
  const ids = new Set([...(part?.route || []).map(s => s.station), own?.serial]);
  return robots.filter(r => ids.has(r.serial));
};
const firstHour = r => r.hours.length ? Math.min(...r.hours.map(start)) : Infinity;
// The end of the last hour a robot sent: nothing after it is known.
const lastHour = r => r.hours.length ? Math.max(...r.hours.map(start)) + HOUR : -Infinity;
// Longer than a weekend with nothing sent: the robot is silent, not closed.
export const SILENT = 3 * DAY;
const ownOf = (job, robots) => robots.find(r => r.serial === job.robot) || robots.at(-1);

// Orders counted at one robot at the same time would each count the same parts (jobProgress counts from each one's start).
// Where that happens each part is counted once, to the order that started first until it has its quantity, and each says
// which it shared with. Orders that don't overlap come back as they were. carried: parts of an order made before it was moved here.
// said: what people reported or marked, which no count can share out.
export function shareParts(orders, robots, partsPerCycle = 1, now = 0) {
  const out = [...orders], per = partsPerCycle || 1;
  for (const r of robots) {
    const list = orders.map((o, k) => ({ o, k })).filter(({ o }) => o.made > 0 && !o.said && o.from != null && ownOf(o.job, robots) === r).sort((a, b) => a.o.from - b.o.from);
    const met = list.map((x, i) => list.filter((y, j) => i !== j && x.o.from < y.o.to && y.o.from < x.o.to).map(y => y.o.job.name));
    if (!met.some(m => m.length)) continue;
    const got = list.map(() => ({ n: 0, last: null }));
    for (const at of cycleStarts(r.hours, list[0].o.from, now + 1)) {
      const i = list.findIndex((x, j) => x.o.from <= at && got[j].n * per < (+x.o.job.qty || 0) - (x.o.carried || 0));
      if (i >= 0) { got[i].n++; got[i].last = at; }
    }
    list.forEach(({ o, k }, i) => {
      if (!met[i].length) return;
      const qty = +o.job.qty || 0, made = Math.min(qty, (o.carried || 0) + got[i].n * per), done = made >= qty;
      out[k] = { ...o, made, status: done ? 'done' : o.status === 'done' ? 'ontime' : o.status, to: done ? got[i].last : now, shared: met[i] };
    });
  }
  return out;
}

// orders: [{ job, made, status, from, to }] (to: when the last part was counted, or now for one still running).
// ctx: { robots: [{ serial, name, hours, cfg, line }] in line order, rates: { [serial]: { perHour, typical } }, parts, items,
//        quotes (the site's, or null when not read), seesPrices: whether this person may see what a customer agreed,
//        moves (stock-move records), months (cost records), cellHoursAMonth, eurPerPart, stations: { [id]: name }, work (what was reported at each step, stepwork.mjs),
//        times (the hours kept by name, worktime.mjs: where a step has any, they count in place of its typed total, and only once approved), labour: { perHour, typical }, bills (invoice records) }
// Wages are in the month's costs, and so is outside work. An order whose hours were typed has them as labour, and takes no wages from the month; one whose
// outside work was invoiced takes none of that from it either. So nothing is counted twice, and what a month holds beside them is then left out, not guessed.
// Returns one for each order: { id, name, made, lines: [{ key, label, eur, basis, working }], cost, missing, price,
// priceFrom, noPrice, revenue, left, perPart, planned, running }. cost is null where the order can't be costed, and why says why.
// noPrice: 'role' or 'unread' when a price was agreed and can't be shown. No other price stands in for it.
export function costOrders(orders, ctx) {
  const { robots, rates, parts = [], items = [], moves = [], months = [], cellHoursAMonth = 0, eurPerPart = null, stations = {}, quotes = null, seesPrices = true, work = null, times = null, labour = null, bills = [] } = ctx;
  // An order still running on a robot that has stopped sending is counted up to its last reading, and says so.
  const list = orders.map(o => {
    const own = ownOf(o.job, robots), seen = own ? lastHour(own) : -Infinity, silent = o.status !== 'done' && o.to - seen > SILENT;
    return { ...o, part: partFor(o.job, parts), live: o.made > 0 && o.from != null, silent: silent ? { name: own.name, at: seen } : null, to: silent ? seen : o.to };
  });
  const used = new Map();   // `${serial}|${hour}` -> the share of that hour the orders claim between them
  for (const o of list) {
    o.cells = cellsOf(o.job, o.part, robots).map(r => ({ r, slices: o.live ? slices(r, o.from, o.to) : [] }));
    for (const c of o.cells) for (const s of c.slices) { const k = `${c.r.serial}|${s.t}`; used.set(k, (used.get(k) || 0) + s.frac); }
  }
  return list.map(o => {
    const { job, part, made } = o, own = robots.find(r => r.serial === job.robot) || robots.at(-1);
    const deal = agreedPrice(job, quotes, seesPrices), quoted = job.quote ? num(deal.each) / 100 : 0, price = job.quote ? quoted || null : num(part?.price) || num(eurPerPart) || null;
    const out = { id: job.id, job, name: part?.name && job.part === part.id ? part.name : job.name, part, made, status: o.status, from: o.from, to: o.to, line: own?.line || null,
      price, noPrice: job.quote && !quoted ? deal.why : null, priceFrom: job.quote ? quoted ? 'quote' : null : num(part?.price) ? 'part' : price ? 'setting' : null, lines: [], missing: [], cost: null, revenue: null, left: null, perPart: null, planned: 0, running: 0 };
    if (o.from == null) return { ...out, why: 'Not started, so there is nothing to cost yet.' };
    // Before the readings first: an old order may have none of its parts left in them.
    const short = o.cells.find(c => o.from < firstHour(c.r) - HOUR);
    if (!short && !o.live) return { ...out, why: 'No part counted for it yet, so there is nothing to cost.' };
    if (short || !o.cells.length) return { ...out, why: short ? `It began before Halberd's readings for ${short.r.name} start${Number.isFinite(firstHour(short.r)) ? ` on ${day(firstHour(short.r))}` : ''}, so its hours aren't all known.` : 'No robot counts this order.' };
    if (o.silent) out.missing.push(`No reading from ${o.silent.name} since ${day(o.silent.at)}: its hours and parts after that aren't counted`);
    out.shared = o.shared || [];
    for (const c of o.cells) {
      let planned = 0, running = 0;
      for (const s of c.slices) { const part_ = s.frac / Math.max(1, used.get(`${c.r.serial}|${s.t}`)); planned += part_; running += part_ * s.run; }
      out.planned += planned; out.running += running;
      if (c.r !== own && lastHour(c.r) < o.to - SILENT) out.missing.push(`No reading from ${c.r.name} since ${day(lastHour(c.r))}: its planned hours after that are charged as if it was on the order`);
      const rate = rates[c.r.serial];
      if (rate?.perHour == null) { out.missing.push(`Robot costs for ${c.r.name}`); continue; }
      out.lines.push({ key: `robot:${c.r.serial}`, label: c.r.name, eur: cents(planned * rate.perHour), basis: rate.typical ? 'estimated' : 'calculated',
        working: `${hrs(planned)} on this order (ran ${hrs(running)}) × ${eur(rate.perHour, 2)} a planned hour, the Financials figure${rate.typical ? ', from typical robot costs' : ''}` });
    }
    // Material: what the part says each one needs, times the parts made. What was recorded as used on the order replaces
    // that for the items it names; what was recorded as waste comes on top.
    const logged = why => { const by = new Map(); for (const m of moves) if (m.order === job.id && m.why === why) by.set(m.item, (by.get(m.item) || 0) + Math.abs(+m.qty || 0)); return by; };
    const asUsed = logged('used'), waste = logged('waste'), recipe = new Map();
    for (const m of part?.material || []) recipe.set(m.item, (recipe.get(m.item) || 0) + num(m.qty) * made);
    if (!recipe.size && !asUsed.size) out.missing.push('Material: none is entered for this part');
    const needs = [...new Set([...recipe.keys(), ...asUsed.keys(), ...waste.keys()])].map(item => ({ item, base: asUsed.get(item) ?? recipe.get(item) ?? 0, waste: waste.get(item) || 0, logged: asUsed.has(item) }))
      .map(n => ({ ...n, qty: n.base + n.waste }));
    if (needs.length) {
      let total = 0; const said = [];
      for (const n of needs) {
        const item = items.find(i => i.id === n.item);
        if (item?.cost == null || item.cost === '') { const m = `Material: no cost for ${item?.name || 'one item'}`; if (!out.missing.includes(m)) out.missing.push(m); continue; }
        total += n.qty * +item.cost; said.push(`${count(n.qty)} ${item.name} × ${eur(+item.cost, 2)}${n.waste ? ` (${count(n.waste)} recorded as waste)` : ''}`);
      }
      if (said.length) out.lines.push({ key: 'material', label: 'Material', eur: cents(total), basis: 'calculated', working: `${said.join(', ')}. ${[needs.some(n => n.logged) && `Recorded as used on this order: ${andList(needs.filter(n => n.logged).map(n => items.find(i => i.id === n.item)?.name || 'one item'))}.`,
        needs.some(n => !n.logged && n.base) && `What the part needs, for the ${made.toLocaleString('en-IE')} parts made.`].filter(Boolean).join(' ')}` });
    }
    const named = hoursAt(times, job.id), last = new Map(); for (const w of work || []) if (w.job === job.id && w.began != null && !(last.get(w.step)?.n > w.n)) last.set(w.step, w);
    for (const [step, h] of named) last.set(step, { step, hours: h.hours || null, named: true });
    const typed = [...last.values()].filter(w => w.hours != null), blankSteps = [...last.values()].filter(w => w.hours == null && !w.named).map(w => w.step).sort((a, b) => a - b), own_ = [];   // own_: kinds of the month's costs this order has as its own
    const waiting = Math.round(sum([...named.values()], x => x.waiting) * 100) / 100; if (waiting) { own_.push('wages'); out.missing.push(`Labour: ${count(waiting)} h wait to be approved and are not counted`); }
    if (typed.length && labour?.perHour > 0) {
      const h = sum(typed, w => w.hours); if (!waiting) own_.push('wages');
      out.lines.push({ key: 'labour', label: 'Labour', eur: cents(h * labour.perHour), basis: labour.typical ? 'estimated' : 'calculated', working: `${count(h)} h ${typed.every(w => w.named) ? 'approved' : typed.some(w => w.named) ? 'approved or typed' : 'typed'} at its steps × ${eur(labour.perHour, 2)} an hour${labour.typical ? ', a typical rate' : ''}. No wages are taken from the month's costs for it` });
      if (blankSteps.length) out.missing.push(`Labour: no hours typed at step ${andList(blankSteps)}`);
    }
    const mine = billsFor(job.id, bills);
    for (const kind of new Set(mine.map(b => b.kind))) {
      const of = mine.filter(b => b.kind === kind); own_.push(kind === 'outside' ? 'outside' : 'other');
      out.lines.push({ key: `bill:${kind}`, label: KINDS[kind], eur: cents(sum(of, euroOf)), basis: 'calculated', working: `Invoiced without VAT: ${of.map(b => `${b.number} from ${b.party}`).join(', ')}. "${kind === 'outside' ? 'Outside work' : 'Other'}" is not taken from the month's costs for it` });
    }
    const month = monthBefore(months, monthOf(o.to));
    if (month && !(cellHoursAMonth > 0)) out.missing.push('Wages, rent and other factory costs: no planned hours on the cells to share them over');
    else if (month) {
      const shared = COSTS.filter(([k]) => k !== 'materials' && !own_.includes(k)), m = monthSpend({ ...month, ...Object.fromEntries(own_.map(k => [k, 0])) }), rate = m.shared / cellHoursAMonth, blank = shared.filter(([k]) => month[k] === undefined || month[k] === '');
      if (blank.length) out.missing.push(`${andList(blank.map(([, l], i) => i ? l.toLowerCase() : l))}: not entered for ${monthName(month.month)}`);
      if (blank.length < shared.length) out.lines.push({ key: 'factory', label: own_.includes('wages') ? 'Rent and other factory costs' : 'Wages, rent and other factory costs', eur: cents(out.planned * rate), basis: 'calculated',
        working: `${hrs(out.planned)} of cell time × ${eur(rate, 2)} an hour: ${eur(m.shared)} for ${monthName(month.month)}${m.share < 100 ? ` (${m.share}% of the month's costs)` : ''} over ${hrs(cellHoursAMonth)} planned on the cells in a month` });
    } else out.missing.push(`Wages, rent and other factory costs: no month entered for ${monthName(monthOf(o.to))} or earlier`);
    for (const s of part?.route || []) if (s.station && !robots.some(r => r.serial === s.station)) out.missing.push(`Machine time on ${stations[s.station] || 'a machine'}: machine costs aren't entered`);
    out.cost = cents(sum(out.lines, l => l.eur));
    out.perPart = out.cost / made;
    if (price) { out.revenue = cents(price * made); out.left = cents(out.revenue - out.cost); }
    return out;
  });
}

function group(orders, keyOf) {
  const by = new Map();
  for (const o of orders) {
    const name = keyOf(o); if (name == null || o.cost == null) continue;
    const k = name.trim().toLowerCase(), g = by.get(k) || { name, orders: 0, made: 0, cost: 0, revenue: 0, left: 0, missing: [], ids: [], noPrice: null };
    g.orders++; g.made += o.made; g.cost = cents(g.cost + o.cost); g.ids.push(o.id); g.noPrice ||= o.noPrice;
    g.revenue = g.revenue == null || o.revenue == null ? null : cents(g.revenue + o.revenue); g.left = g.left == null || o.left == null ? null : cents(g.left + o.left);
    for (const m of o.missing) if (!g.missing.includes(m)) g.missing.push(m);
    by.set(k, g);
  }
  return [...by.values()].sort((a, b) => (a.left ?? Infinity) - (b.left ?? Infinity));
}
export const byProduct = orders => group(orders, o => o.name);
export const byLine = (orders, lines) => lines.length ? group(orders, o => lines.includes(o.line) ? o.line : null) : [];
// What the parts page says first. A part with no price has nothing to set its cost against, and is never called fine.
// A price that was agreed and can't be shown is said to be that, never that there is none. which: how many, as the sentence begins.
export const UNSEEN = { role: 'An owner or a manager sees this', unread: 'Could not be read' };
export const unseenLead = (list, one, many) => ['role', 'unread'].map(w => { const n = list.filter(x => x.noPrice === w).length, it = n === 1 ? one : `${n} ${many}`;
  return !n ? '' : w === 'role' ? ` An owner or a manager sees the price of ${it.toLowerCase()}.` : ` The price of ${it.toLowerCase()} could not be read just now.`; }).join('');
export function partsLead(products) {
  if (!products.length) return 'Nothing has been made against an order yet, so there is no cost a part to go by.';
  const low = products.filter(p => p.left != null && p.left < 0), none = products.filter(p => p.left == null && !p.noPrice).length, hidden = unseenLead(products, 'one part', 'parts');
  const rest = `${none ? ` ${none === 1 ? 'One part has' : `${none} parts have`} no price to compare with.` : ''}${hidden}`;
  if (low.length) return `${low.length === 1 ? `${low[0].name} is` : `${low.length} parts are`} priced below what ${low.length === 1 ? 'it has' : 'they have'} cost to make.${rest}`;
  if (products.every(p => p.left == null) && hidden) return rest.trim();
  if (none === products.length) return 'No part has a price, so there is no price to compare its cost with.';
  return rest ? `Of the parts with a price, none is priced below what it has cost, as far as costs are counted.${rest}` : 'Every part made so far is priced at or above what it has cost, as far as costs are counted.';
}
// The least to charge for a part made before: what the counted costs came to for each one, rounded up to a cent.
export const floorPrice = p => p.made > 0 ? Math.ceil(p.cost / p.made * 100 - 1e-6) / 100 : null;

// The hours planned on the cells in a month: a week of their shifts before `now`, times 52 over 12. From the shifts, so a
// site with only a few days of readings doesn't come out with a few days' worth.
export function monthHours(robots, now) {
  let n = 0;
  for (const r of robots) { const cfg = shiftsFor(r.hours, r.cfg); for (let t = Math.floor(now / HOUR) * HOUR - 7 * DAY, k = 0; k < 168; k++, t += HOUR) if (plannedAt(t, cfg)) n++; }
  return n * 52 / 12;
}

// ---- Leases and loans ------------------------------------------------------------------------------------------
const addMonths = (date, k) => { const [y, m, d] = date.split('-').map(Number), last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 1 + k, Math.min(d, last))).toISOString().slice(0, 10); };
// a: the contract as typed: { kind: 'lease'|'loan', monthly, months, first: 'YYYY-MM-DD' (first payment), deposit, final,
// amount (lent), ratePct (a year) }. A loan with no monthly payment typed has it worked out from amount, rate and term.
export function agreementNow(a, now) {
  const n = Math.round(num(a.months)), first = /^\d{4}-\d{2}-\d{2}$/.test(a.first || '') ? a.first : null;
  if (!n || !first) return null;
  let monthly = num(a.monthly), worked = false;
  if (!monthly && a.kind === 'loan' && num(a.amount)) {
    const r = num(a.ratePct) / 1200, lent = num(a.amount), end = num(a.final);
    monthly = r ? (lent - end / (1 + r) ** n) * r / (1 - (1 + r) ** -n) : (lent - end) / n; worked = true;
  }
  if (!(monthly > 0)) return null;
  const today = new Date(now * 1000).toISOString().slice(0, 10), endsAt = addMonths(first, n);
  let paidN = 0; while (paidN < n && addMonths(first, paidN) <= today) paidN++;
  const deposit = num(a.deposit), final = num(a.final), total = cents(deposit + n * monthly + final), paid = cents(deposit + paidN * monthly + (today >= endsAt ? final : 0));
  return { monthly, worked, paidN, leftN: n - paidN, paid, left: cents(total - paid), total, endsAt, daysLeft: Math.round((Date.parse(endsAt) - Date.parse(today)) / 1000 / DAY),
    interest: a.kind === 'loan' && num(a.amount) ? cents(n * monthly + final - num(a.amount)) : null };
}

// ---- The next robot --------------------------------------------------------------------------------------------
// What each present robot ran a week, over its last four weeks of readings (fewer if it is newer). A robot with less
// than a full week of them has no yearly figure. As on Financials, the week is measured to the site's last reading, not to
// today: days nobody sent anything are not days of readings. One that fell silent while others went on needs its own week.
const siteEnd = robots => Math.max(...robots.map(lastHour));
const fullWeek = (r, end) => r.hours.length > 0 && (end - lastHour(r) > SILENT ? lastHour(r) : end) - firstHour(r) >= 7 * DAY - HOUR;
export function weeklyRun(robots) {
  const end = siteEnd(robots);
  return robots.flatMap(r => {
    if (!fullWeek(r, end)) return [];
    // A silent robot is counted up to its last reading: days with none are not days it stood still.
    const to = end - lastHour(r) > SILENT ? Math.ceil(lastHour(r) / DAY) * DAY : end, from = Math.max(Math.floor(firstHour(r) / DAY) * DAY, to - 28 * DAY), days = (to - from) / DAY;
    const m = measured(r.hours, from, to), weeks = [];
    for (let at = to; at - 7 * DAY >= from; at -= 7 * DAY) weeks.push(measured(r.hours, at - 7 * DAY, at).runHours);
    return [{ serial: r.serial, name: r.name, runHours: m.runHours, kwh: m.kwh, days, from, to, hoursWeek: m.runHours / days * 7, weeks }];
  });
}
// The robots weeklyRun gives no case to, and why.
export function leftOut(robots) {
  const end = siteEnd(robots);
  return robots.filter(r => !fullWeek(r, end)).map(r => ({ name: r.name, why: r.hours.length ? 'less than a full week of readings' : 'no reading from it yet' }));
}
// Low, middle and high: another robot run as much as the one here that ran least, the middle one and the one that ran most.
// With one robot, its quietest, middle and busiest week; under three weeks of readings it has one case, not three. The sum is the Money page's: the work it stands in for, less its
// electricity and running costs, against what it costs. null without a robot to go by.
export function nextRobot(run, { price = 0, people = 0, rate = 0, runEurPerMonth = 0, eurPerKwh = 0 } = {}) {
  if (!run.length) return null;
  const one = run.length === 1 && run[0].weeks.length >= 3, single = run.length === 1 && !one;
  const list = one ? run[0].weeks.map(h => ({ name: run[0].name, hoursWeek: h })) : [...run];
  list.sort((a, b) => a.hoursWeek - b.hoursWeek);
  const measuredKwh = run.filter(x => x.kwh != null), hoursWithKwh = sum(measuredKwh, x => x.runHours), kwhAnHour = hoursWithKwh ? sum(measuredKwh, x => x.kwh) / hoursWithKwh : null;
  const at = x => {
    const hoursYear = x.hoursWeek * 365 / 7, labour = hoursYear * people * rate, energy = hoursYear * (kwhAnHour || 0) * eurPerKwh, other = runEurPerMonth * 12, cash = labour - energy - other;
    return { from: x.name, hoursWeek: x.hoursWeek, hoursYear, labour, energy, other, cash, payback: price > 0 && cash > 0 ? price / cash : null };
  };
  return { low: at(list[0]), mid: at(list[(list.length - 1) >> 1]), high: at(list.at(-1)), kwhAnHour, oneRobot: run.length === 1, single };
}
// What a robot returned against what was expected of it (cash freed a year, low, middle and high).
export function caseResult(expected, actual) {
  const v = actual?.perYear, { low, mid, high } = expected || {};
  if (v == null || mid == null) return null;
  if (low === high) return { against: v < low ? 'below the case' : v > high ? 'above the case' : 'at the case', short: v < low };
  return { against: v < low ? 'below the low case' : v > high ? 'above the high case' : v < mid ? 'between the low and middle case' : 'between the middle and high case', short: v < low };
}

// The period a plan is set against: from the robot's first reading to where Money ends (the site's last reading).
export function planSpan(robots, serial) {
  const r = robots.find(x => x.serial === serial); if (!r?.hours.length) return null;
  const to = Math.max(...robots.map(lastHour)), first = Math.min(...robots.map(firstHour)), from = firstHour(r), last = lastHour(r), whole = from - first < DAY;
  // A robot there from the start is counted over Money's own period, so the two show the same figures.
  return { from: whole ? first : from, to, whole, quiet: to - last > SILENT ? last : null, enough: last - from >= 7 * DAY - HOUR };
}

// ---- First-hour setup ------------------------------------------------------------------------------------------
// The settings with the form's answers in them. Everything the form doesn't show is kept as it was. A labour rate the
// person did not touch is not in ans: the one already saved stays, the older money.labourEurPerHour included.
// ans: { shifts: [{ was, name, from, to, days }], eurPerStoppedHour, labourEurPerHour, people: { [serial]: share or null } }.
// figs: each robot's figures as the pages use them now (command.js moneyFigs), so saving a share keeps its price and date.
export function setupSettings(raw, ans, figs) {
  const out = { ...raw }, shifts = [], unattended = [];
  for (const s of ans.shifts || []) {
    const name = String(s.name || '').trim(); if (!name) continue;
    if (!s.from || !s.to) throw new Error(`Choose when ${name} starts and ends, then save again.`);
    if (!s.days?.length) throw new Error(`Tick at least one working day for ${name}, then save again.`);
    const { days: _days, ...old } = (raw.shifts || []).find(x => x.name === s.was) || {};
    shifts.push({ ...old, name, from: s.from, to: s.to, ...(s.days.length < 7 ? { days: s.days } : {}) });
    if ((raw.unattended || []).includes(s.was)) unattended.push(name);
  }
  if (shifts.length) out.shifts = shifts; else delete out.shifts;
  if (unattended.length || raw.unattended) out.unattended = unattended;
  const labour = ans.labourEurPerHour === undefined ? raw.labourEurPerHour ?? raw.money?.labourEurPerHour : ans.labourEurPerHour;
  for (const [k, v] of [['eurPerStoppedHour', ans.eurPerStoppedHour], ['labourEurPerHour', labour]]) if (num(v)) out[k] = +v; else delete out[k];
  const robots = structuredClone(figs.robots || {}); let changed = false;
  for (const [serial, v] of Object.entries(ans.people || {})) {
    const was = robots[serial]?.people ?? null, now = num(v) || null;
    if (was === now) continue;
    changed = true;
    const fig = { ...robots[serial] }; if (now) fig.people = now; else delete fig.people;
    if (Object.keys(fig).length) robots[serial] = fig; else delete robots[serial];
  }
  // A demo's other figures are still the made-up ones after a share is saved, and Money goes on saying so.
  if (changed) out.money = { ...raw.money, robots, ...(ans.demo && !raw.money && { madeUp: true }) };
  if (out.money) { const { labourEurPerHour: _old, ...rest } = out.money; out.money = rest; }   // one labour rate, the same one Settings shows
  return out;
}

// ---- What needs a person ---------------------------------------------------------------------------------------
// orders: from costOrders; agreements and months: the records. For the inbox (inbox.mjs takes these as they are).
export function attention({ orders = [], agreements = [], months = [], now }) {
  const out = [], add = (id, name, title, fact, next, href) => out.push({ id: `profit:${id}`, source: 'profit', sev: 'warn', name, title, fact, next, href });
  for (const o of orders) if (o.left < 0) add(`order:${o.id}`, o.name, `${o.name} is costing more than its price`,
    `${o.made.toLocaleString('en-IE')} parts made, ${eur(-o.left)} short of what they cost${o.status === 'done' ? '' : ' so far'}.`, 'Look at the price.', `#/profit/order/${encodeURIComponent(o.id)}`);
  for (const a of agreements) {
    const x = agreementNow(a, now);
    if (x && x.daysLeft >= 0 && x.daysLeft <= 90) add(`agreement:${a.id}`, a.name, `${a.name} ends in ${x.daysLeft} days`,
      `The ${a.kind} ends on ${day(Date.parse(x.endsAt) / 1000)}${num(a.final) ? `, with ${eur(num(a.final))} due at the end` : ''}.`, `Look at the ${a.kind === 'loan' ? 'loan' : 'lease'}.`, '#/profit/costs');
  }
  const d = new Date(now * 1000), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  if ((months.length || orders.length) && !months.some(m => m.month === last)) add(`month:${last}`, monthName(last), `${monthName(last)}'s factory costs aren't in`,
    'Orders are costed with the last month that was entered, or without wages and rent.', 'Enter the month.', '#/profit/costs');
  return out;
}

// ---- The demo's examples ---------------------------------------------------------------------------------------
// Made-up figures for the four demo factories. They are examples.
const DEMO_MONTHS = { shop: [13800, 2600, 7900, 1300, 900], packing: [12400, 3100, 6200, 0, 1100], welding: [21800, 3400, 11800, 2600, 1500], mixed: [46000, 9500, 38000, 4200, 5200] };
// The parts' prices and material are in demo-parts.mjs and stock-demo.mjs.
export function demoCosting({ factory, end, robots = [] }) {
  const iso = t => new Date(t * 1000).toISOString().slice(0, 10), today = iso(end);
  const d = new Date(end * 1000), back = k => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - k, 1)).toISOString().slice(0, 7);
  const [wages, rent, materials, outside, other] = DEMO_MONTHS[factory] || DEMO_MONTHS.shop;
  const cost = [1, 2].map(k => ({ id: `cost-${back(k)}`, month: back(k), wages: k === 1 ? wages : Math.round(wages * 0.97), rent, materials, outside, other, share: 100 }));
  const agreement = [
    { id: 'demo-lease', name: `${robots[0]?.name || 'Robot'} lease`, kind: 'lease', robot: robots[0]?.serial || null, monthly: 1150, months: 36, first: addMonths(today, -34), deposit: 3000, final: 9000 },
    { id: 'demo-loan', name: `${robots.at(-1)?.name || 'Robot'} loan`, kind: 'loan', robot: robots.at(-1)?.serial || null, amount: 52000, ratePct: 6.5, months: 60, first: addMonths(today, -9) },
  ];
  const was = robots[1] || robots[0];
  const c = (id, name, robot, price, hours, madeOn) => {
    const at = h => Math.round(h * 365 / 7 * 0.5 * 32 - 2900);
    return { id, name, robot, price, people: 0.5, rate: 32, runEurPerMonth: 180, madeOn, hours: { low: hours[0], mid: hours[1], high: hours[2] }, expected: { low: at(hours[0]), mid: at(hours[1]), high: at(hours[2]) } };
  };
  const cases = [c('demo-case-next', 'One more cell', null, 60000, [45, 65, 85], addMonths(today, -1))];
  if (was) cases.push(c('demo-case-was', `${was.name}, before it went in`, was.serial, 64000, [50, 65, 80], addMonths(today, -15)));
  return { cost, agreement, case: cases };
}
