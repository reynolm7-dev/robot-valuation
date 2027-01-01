// app engine
// Stock and purchasing: what is in stock, what the open orders will use, what to ask for, and what came of the asking. Pure
// functions, no I/O. The amount in stock is never stored: it is the last count and the moves recorded since it, so every figure
// can be explained. Halberd drafts a request; a person approves it, places the order outside Halberd and says when it came.
//   item      { id, name, unit, use: 'material' or 'spare', min, place, supplier, cost, costBasis: 'paid' or 'list', leadDays }
//   move      { item, qty (never below 0), why: 'count', 'used', 'received' or 'waste', order, batch (as it came, when known), at (seconds), seq }
//   purchase  { id, item, name, unit, qty, supplier, cost, costBasis, state, expected, received, waiting, aside, less, receivedOn } (and buying.mjs)
// cost is euro for one unit. state: draft, approved, rejected, ordered, received or cancelled. received is what passed a check and is in stock;
// waiting, aside and less are in goods-in.mjs: they came, or never will, so they are neither in stock nor still to come.
import { parseCsv } from './parts.mjs';
import { sparesForecast } from './wear.mjs';
import { localHour } from './shifts.mjs';
import { stockHeld } from './holds.mjs';

const DAY = 86400, EPS = 1e-6;
export const MAX_BYTES = 1e6, MAX_ROWS = 500;
export const round = n => Math.round(n * 100) / 100;
export const amount = (n, unit) => `${round(n).toLocaleString('en-IE', { maximumFractionDigits: 2 })} ${unit}`;
export const money = v => `€${v.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const BASIS = { paid: 'the last price paid', list: 'the list price typed in', quote: 'the supplier’s quote' };
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const isOpen = p => ['draft', 'approved', 'ordered'].includes(p.state);
export const stillToCome = p => Math.max(0, round(p.qty - (p.received || 0) - (p.waiting || 0) - (p.aside || 0) - (p.less || 0)));
export const waitingFor = (purchases, id) => round(purchases.filter(p => p.item === id).reduce((n, p) => n + (p.waiting || 0), 0));
export const onOrder = (purchases, id, states = ['ordered']) => round(purchases.filter(p => p.item === id && states.includes(p.state)).reduce((n, p) => n + stillToCome(p), 0));
export const dateOf = (t, timezone = 'Europe/Dublin') => localHour(t, timezone).date;
export const dayText = t => new Date(typeof t === 'string' ? `${t}T12:00:00Z` : t * 1000).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Dublin' }).replace(',', '');

// ---- The amount in stock --------------------------------------------------------------------------------------------
// Map of item id to { onHand (null until counted), counted: { qty, at } or null, received, used, waste (all since that count),
// low, moves (every move of this item, oldest first) }.
export function levels(items, moves) {
  const by = new Map(items.map(i => [i.id, []]));
  for (const m of moves) by.get(m.item)?.push(m);
  return new Map(items.map(i => {
    const list = by.get(i.id).sort((a, b) => a.at - b.at || (a.seq || 0) - (b.seq || 0));
    let counted = null; const since = { received: 0, used: 0, waste: 0 };
    for (const m of list) {
      if (m.why === 'count') { counted = { qty: +m.qty, at: m.at }; since.received = since.used = since.waste = 0; }
      else since[m.why] = round((since[m.why] || 0) + +m.qty);
    }
    const onHand = counted ? round(counted.qty + since.received - since.used - since.waste) : null;
    return [i.id, { onHand, counted, ...since, low: onHand != null && i.min > 0 && onHand < i.min, moves: list }];
  }));
}
// What the stock is worth at each item's own price, and how many items are left out of the figure and why.
export function stockValue(items, moves) {
  const L = levels(items, moves), out = { eur: 0, priced: 0, unpriced: 0, uncounted: 0 };
  for (const i of items) {
    const q = L.get(i.id).onHand;
    if (q == null) out.uncounted++;
    else if (i.cost == null) out.unpriced++;
    else { out.priced++; out.eur += Math.max(0, q) * i.cost; }
  }
  return { ...out, eur: round(out.eur) };
}

// ---- Reading a list in ----------------------------------------------------------------------------------------------
const COLUMNS = {
  name: /^(name|item|item name|description|article|artikel|material|part|product)$/, unit: /^(unit|uom|units|unit of measure)$/,
  qty: /^(qty|quantity|on hand|qty on hand|quantity on hand|in stock|stock|count|counted)$/, min: /^(min|minimum|min stock|minimum stock|reorder level|reorder point)$/,
  place: /^(place|location|bin|shelf|rack|stored)$/, supplier: /^(supplier|vendor)( name)?$/, cost: /^(cost|price|unit price|unit cost|price each|last price)( \(?(€|eur)\)?)?$/,
  leadDays: /^(lead ?time|lead days|delivery days|lead ?time \(?days\)?)$/, leadWeeks: /^(lead ?time \(?weeks\)?|lead weeks)$/, use: /^(use|type|kind|category)$/,
};
const LABEL = { qty: 'Quantity', min: 'Minimum', cost: 'Price', leadDays: 'Lead time' };
// "1 200", "1,250.00", "1.200,50" and "3,5". With both marks, the last one is the decimal. With one, it groups thousands only
// when exactly three figures follow it, 1 to 3 figures that don't start with 0 come before it, and it is the file's thousands
// mark: a point in a semicolon file (continental), a comma otherwise. In every other case it is the decimal.
export function readNumber(text, { continental = false } = {}) {
  let s = String(text).replace(/[\s €]|EUR/gi, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (!continental && /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else if (continental && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else s = s.replace(',', '.');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(s) ? +s : NaN;
}
// { rows: [{ row, name, unit, qty, min, place, supplier, cost, leadDays, use, errors }], errors }. A column the file doesn't
// have, or a cell left empty, is left out of its row, so reading in never wipes what is already kept. Every cell is text or a
// plain number: nothing a spreadsheet would work out is worked out here.
export function readStockCsv(text) {
  const t = String(text || '').replace(/^﻿/, '');
  if (t.length > MAX_BYTES) return { rows: [], errors: ['The file is larger than 1 MB. Save only the stock columns and try again.'] };
  const first = t.split(/\r?\n/, 1)[0], sep = (first.match(/;/g)?.length || 0) > (first.match(/,/g)?.length || 0) ? ';' : first.includes('\t') && !first.includes(',') ? '\t' : ',';
  const lines = parseCsv(t, sep);
  if (!lines.length) return { rows: [], errors: ['The file needs a header row and at least one item.'] };
  if (lines.length > MAX_ROWS) return { rows: [], errors: [`The file has ${lines.length} rows. Read in at most ${MAX_ROWS} at a time.`] };
  const keys = {}; for (const h of Object.keys(lines[0])) for (const [k, re] of Object.entries(COLUMNS)) if (!keys[k] && re.test(h.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim())) keys[k] = h;
  if (!keys.name) return { rows: [], errors: ['The file needs a column for the name, headed name, item or description.'] };
  const seen = new Map();
  const rows = lines.map((line, k) => {
    const row = k + 2, errors = [], cell = c => keys[c] ? (line[keys[c]] || '').trim() : '';
    const out = { row, name: cell('name').slice(0, 80) };
    for (const [c, max] of [['unit', 16], ['place', 40], ['supplier', 60]]) if (cell(c)) out[c] = cell(c).slice(0, max);
    for (const c of ['qty', 'min', 'cost', 'leadDays', 'leadWeeks']) {
      if (!cell(c)) continue;
      const n = readNumber(cell(c), { continental: sep === ';' }), label = LABEL[c] || 'Lead time';
      if (Number.isNaN(n)) errors.push(`${label} "${cell(c).slice(0, 30)}" is not a number`);
      else if (n < 0) errors.push(`${label} is below 0`);
      else if (c === 'leadWeeks') out.leadDays = Math.round(n * 7);
      else out[c] = c === 'leadDays' ? Math.round(n) : n;
    }
    // A column headed category or type may name anything: only a word that plainly says which is taken.
    const kind = cell('use').toLowerCase().split(/[^a-z]+/), says = re => kind.some(w => re.test(w));
    if (says(/^(spare|robot|wear)s?$/)) out.use = 'spare';
    else if (says(/^(material|raw|consumable)s?$/)) out.use = 'material';
    if (!out.name) errors.unshift('It has no name');
    else if (seen.has(out.name.toLowerCase())) errors.push(`${out.name} is also on row ${seen.get(out.name.toLowerCase())}`);
    else seen.set(out.name.toLowerCase(), row);
    return { ...out, errors };
  });
  return { rows, errors: [] };
}
export const blankItem = (name = '') => ({ name, unit: 'pc', use: 'material', min: null, place: '', supplier: '', cost: null, costBasis: null, leadDays: null });
// What reading the good rows in would do: { items: [{ item, qty }], added, updated, counts }. An item already kept is matched by
// name and takes only what the row gives; a quantity becomes a count. A price from a file is a list price. A row in another
// unit than the kept item's is refused: its earlier moves and requests would be read in the new one. rows: with those refusals.
export function planImport(rows, items) {
  const checked = rows.map(r => { const was = !r.errors.length && r.unit && items.find(i => same(i.name, r.name));
    return was && !same(was.unit, r.unit) ? { ...r, errors: [`${was.name} is kept in ${was.unit}, the file says ${r.unit}. Change the file to ${was.unit}, or add it under another name`] } : r; });
  const out = checked.filter(r => !r.errors.length).map(({ row, errors, qty, cost, ...given }) => {
    const was = items.find(i => same(i.name, given.name)), price = cost == null ? {} : { cost, costBasis: was && was.cost === cost ? was.costBasis : 'list' };
    const changed = was && Object.entries({ ...given, ...price }).some(([k, v]) => k !== 'name' && k !== 'unit' && v !== was[k]);
    return { item: was ? (changed ? { ...was, ...given, name: was.name, unit: was.unit, ...price } : was) : { ...blankItem(), ...given, ...price }, qty: qty ?? null, was, changed };
  });
  const added = out.filter(x => !x.was).length, updated = out.filter(x => x.was && (x.changed || x.qty != null)).length, counts = out.filter(x => x.qty != null).length;
  return { items: out.map(({ item, qty }) => ({ item, qty })), rows: checked, added, updated, counts };
}

// ---- What the open orders will use ----------------------------------------------------------------------------------
export const partOf = (order, parts) => parts.find(p => order.part ? p.id === order.part : same(p.name, order.name));
// orders: [{ id, name, part, left, due }] with left the parts still to make. hours: the plan's [{ at, id, parts }] (schedule.mjs),
// which says when each part is made. Parts the plan has no hour for are still needed, with no date. A delivery counts from the
// day it is expected, and only when a person has marked the request ordered and that day has not passed (now, in the site's
// time zone). An overdue or undated one is not counted: overdue and undated say how much of onOrder that is.
// { rows: [{ item, onHand, need, short, shortAt, shortOrder, onOrder, overdue, overdueSince, undated, expected, dateUnknown,
//   orders: [{ id, name, qty, due }], state }], unchecked: [order with nothing to go on], missing: [names of parts that use
//   material not in the stock list] }
// state: short (not enough, even with what is coming), late (enough is coming but too late), covered, ok or uncounted.
export function materialCheck({ orders, parts = [], items, moves, purchases = [], holds = [], hours = [], now = 0, timezone = 'Europe/Dublin' }) {
  const L = levels(items, moves), uses = new Map(), unchecked = [], missing = new Set(), today = now ? dateOf(now, timezone) : '';
  for (const o of orders) {
    if (!(o.left > 0)) continue;
    const part = partOf(o, parts), material = (part?.material || []).filter(m => +m.qty > 0);
    if (!material.length) { unchecked.push(o); continue; }
    for (const m of material) {
      if (!L.has(m.item)) { missing.add(part.name); continue; }
      const u = uses.get(m.item) || uses.set(m.item, { orders: [], events: [] }).get(m.item);
      const had = u.orders.find(x => x.id === o.id);
      if (had) had.qty = round(had.qty + o.left * m.qty); else u.orders.push({ id: o.id, name: o.name, due: o.due ?? null, qty: round(o.left * m.qty) });
      let placed = 0;
      for (const h of hours) if (h.id === o.id && placed < o.left) { const n = Math.min(h.parts, o.left - placed); placed += n; u.events.push({ at: h.at, qty: n * m.qty, order: o.id }); }
      if (o.left - placed > EPS) u.events.push({ at: null, qty: (o.left - placed) * m.qty, order: o.id });
    }
  }
  const sum = list => round(list.reduce((n, p) => n + stillToCome(p), 0));
  const rows = items.filter(i => uses.has(i.id)).map(item => {
    const u = uses.get(item.id), onHand = L.get(item.id).onHand, held = stockHeld(item.id, moves, holds, onHand), use = onHand - held, need = round(u.orders.reduce((n, o) => n + o.qty, 0));
    const ordered = purchases.filter(p => p.item === item.id && p.state === 'ordered' && stillToCome(p) > 0);
    const coming = ordered.filter(p => p.expected && p.expected >= today), late = ordered.filter(p => p.expected && p.expected < today), days = coming.map(p => p.expected).sort();
    const base = { item, onHand, held, need, onOrder: sum(ordered), overdue: sum(late), overdueSince: late.map(p => p.expected).sort()[0] || null, undated: sum(ordered.filter(p => !p.expected)), waiting: waitingFor(purchases, item.id),
      expected: days.at(-1) || null, dateUnknown: false, orders: u.orders, short: null, shortAt: null, shortOrder: null, state: 'uncounted' };
    if (onHand == null || held == null) return base;
    const events = [...u.events, ...coming.map(p => ({ at: Date.parse(`${p.expected}T00:00:00Z`) / 1000, qty: -stillToCome(p) }))]
      .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    let have = use, hit = null;
    for (const e of events) { have -= e.qty; if (have < -EPS && !hit) hit = e; }
    const short = round(Math.max(0, need - use - sum(coming))), state = short > 0 ? 'short' : hit ? 'late' : need > use + EPS ? 'covered' : 'ok';
    return { ...base, short, shortAt: hit?.at ?? null, shortOrder: hit?.order ?? null, state, dateUnknown: state === 'covered' && u.events.some(e => e.at == null) };
  });
  const rank = { short: 0, late: 1, uncounted: 2, covered: 3, ok: 4 };
  rows.sort((a, b) => rank[a.state] - rank[b.state] || (a.shortAt ?? Infinity) - (b.shortAt ?? Infinity) || a.item.name.localeCompare(b.item.name));
  return { rows, unchecked, missing: [...missing] };
}
// The check in a sentence or two. Anything nobody can check is said to be not known, never enough.
export function coverText({ rows = [], unchecked = [], missing = [] }, word = n => String(n)) {
  const short = rows.filter(r => r.state === 'short' || r.state === 'late').length, uncounted = rows.filter(r => r.state === 'uncounted').length;
  const why = [uncounted && `${word(uncounted)} ${uncounted === 1 ? 'material has' : 'materials have'} not been counted`,
    unchecked.length && `${word(unchecked.length)} ${unchecked.length === 1 ? 'order has' : 'orders have'} no material listed`,
    missing.length && 'some parts use material that is not in the stock list'].filter(Boolean).join(', ');
  const first = w => w[0].toUpperCase() + w.slice(1);
  if (short) return `${first(word(short))} ${short === 1 ? 'material runs' : 'materials run'} short for the open orders.${why ? ` For the rest it is not known: ${why}.` : ''}`;
  if (why) return `Not known whether stock covers the open orders: ${why}.`;
  return rows.length ? 'What is in stock and on order covers the open orders.' : 'No open order needs material.';
}

// ---- What was used and wasted ---------------------------------------------------------------------------------------
// orders: [{ id, name, part, made }]. expected: what the parts made so far should have taken, from the part's material.
// { rows: [{ order, name, item, used, waste, expected, wasteEur }], wasteEur, unpriced: waste lines with no price }
export function usedByOrder({ moves, items, parts = [], orders = [] }) {
  const by = new Map();
  for (const m of moves) {
    if (m.why !== 'used' && m.why !== 'waste') continue;
    const item = items.find(i => i.id === m.item); if (!item) continue;
    const key = `${m.order || ''}|${m.item}`, row = by.get(key) || by.set(key, { order: m.order || null, item, used: 0, waste: 0, last: 0 }).get(key);
    row[m.why] = round(row[m.why] + +m.qty); row.last = Math.max(row.last, m.at);
  }
  const rows = [...by.values()].sort((a, b) => (a.order ? 0 : 1) - (b.order ? 0 : 1) || b.last - a.last).map(({ order, item, used, waste }) => {
    const o = orders.find(x => x.id === order), per = o && partOf(o, parts)?.material.find(x => x.item === item.id)?.qty;
    return { order, name: o?.name || (order ? 'An order since removed' : ''), item, used, waste, expected: per > 0 ? round(per * (o.made || 0)) : null, wasteEur: item.cost == null ? null : round(waste * item.cost) };
  });
  return { rows, wasteEur: round(rows.reduce((n, r) => n + (r.wasteEur || 0), 0)), unpriced: rows.filter(r => r.waste > 0 && r.wasteEur == null).length };
}

// ---- Asking, ordering, receiving ------------------------------------------------------------------------------------
// What Halberd would ask for: for each material that is short or below its minimum, what the open orders still need plus the
// minimum, less what is here and what is already asked for. Nothing for an item nobody has counted.
export function suggestions({ items, moves, purchases = [], check = { rows: [] } }) {
  const L = levels(items, moves);
  return items.flatMap(item => {
    const l = L.get(item.id), row = check.rows.find(r => r.item.id === item.id), need = row?.need || 0;
    if (l.onHand == null || !(l.low || (row && need > l.onHand))) return [];
    const asked = onOrder(purchases, item.id, ['draft', 'approved', 'ordered']), waiting = waitingFor(purchases, item.id), qty = Math.ceil(round(need + (item.min || 0) - l.onHand - asked - waiting));
    if (qty <= 0) return [];
    const parts = [need > 0 && `open orders need ${amount(need, item.unit)}`, item.min > 0 && `the minimum is ${amount(item.min, item.unit)}`, `${amount(l.onHand, item.unit)} in stock`, asked > 0 && `${amount(asked, item.unit)} already asked for`, waiting > 0 && `${amount(waiting, item.unit)} waiting for a check`].filter(Boolean);
    const why = parts.join(', ');
    return [{ item, qty, row, why: why[0].toUpperCase() + why.slice(1) + '.' }];
  });
}
export function orderText(p, from) {
  return [`Order for ${p.supplier || 'the supplier'} from ${from}`, '', `${amount(p.qty, p.unit)} of ${p.name}`,
    p.cost != null ? `Price we expect: ${money(p.cost)} each (${p.costBasis === 'quote' ? `your quote${p.offer?.ref ? ` ${p.offer.ref}` : ''}` : BASIS[p.costBasis] || 'typed in'})` : null, p.delivery ? `Delivery: ${money(p.delivery)}` : null, '', 'Please confirm the price and the delivery date.']
    .filter(x => x != null).join('\n');
}
// Every supplier named anywhere, with its items and its record. An order is judged once all of it has come, by the first day the supplier gave.
// checked: deliveries somebody checked; whole: those with nothing wrong; amounts: what came and passed, for each item.
export function suppliers({ suppliers: records = [], items = [], purchases = [], receipts = [] }) {
  const names = new Map();
  for (const n of [...records.map(r => r.name), ...items.map(i => i.supplier), ...purchases.map(p => p.supplier)]) if (n && !names.has(n.trim().toLowerCase())) names.set(n.trim().toLowerCase(), n.trim());
  return [...names.values()].map(name => {
    const got = purchases.filter(p => same(p.supplier, name) && p.state === 'received'), day = p => p.promised || p.expected, judged = got.filter(p => day(p) && p.receivedOn);
    const late = judged.map(p => Math.round((Date.parse(p.receivedOn) - Date.parse(day(p))) / (DAY * 1000)));
    const rec = records.find(r => same(r.name, name)), seen = receipts.filter(r => same(r.supplier, name) && r.state !== 'waiting'), amounts = new Map();
    for (const r of seen) { const a = amounts.get(r.item) || amounts.set(r.item, { item: r.item, name: r.name, unit: r.unit, came: 0, good: 0 }).get(r.item); a.came = round(a.came + r.came); a.good = round(a.good + r.good); }
    return { name, id: rec?.id || null, note: rec?.note || '', items: items.filter(i => same(i.supplier, name)), delivered: got.length, judged: judged.length, onTime: late.filter(d => d <= 0).length, worstLate: Math.max(0, ...late), checked: seen.length, whole: seen.filter(r => !r.bad).length, amounts: [...amounts.values()] };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Robot parts in time --------------------------------------------------------------------------------------------
// robots: [{ serial, name, trend }] with trend from wearTrend (wear.mjs). settings: the site's spares, which name the part for a
// joint. The forecast is wear.mjs's own. The delivery time is the one typed on the item, else the one in the site's settings
// (which the robot report uses), else none: never guessed. One row for each part:
// { part, item, joints: [{ serial, robot, joint }], weeksLeft, leadDays, leadFrom: 'item', 'settings' or null, orderInWeeks,
//   onHand, onOrder (everything asked for and not yet come), overdue, overdueSince, state }
// state: have; waiting (it came and waits for a check); coming (ordered, with a date not yet past, now in the site's time zone); overdue; undated (ordered, no date);
// approved or draft (asked for, not ordered); uncounted; order (with a date to order by); nolead; unlisted (not in the list).
// overdue, undated, approved and draft mean the open quantities cover the need. When they cover only part of it, the rest is
// still to order (state order), and overdue and overdueSince say what to chase beside it.
export function spareNeeds({ robots, settings = [], items, moves, purchases = [], now = 0, timezone = 'Europe/Dublin' }) {
  const L = levels(items, moves), out = new Map(), today = now ? dateOf(now, timezone) : '';
  const itemFor = part => items.find(i => i.use === 'spare' && same(i.name, part));
  const list = settings.map(s => { const i = itemFor(s.part ?? `${s.joint} joint drive`); return { joint: s.joint, part: s.part, leadTimeWeeks: i?.leadDays != null ? i.leadDays / 7 : s.leadTimeWeeks ?? null, priceEur: i?.cost ?? null, from: i?.leadDays != null ? 'item' : s.leadTimeWeeks != null ? 'settings' : null }; });
  for (const r of robots) {
    // A joint the settings say nothing about still has the forecast's own name for its part.
    const named = r.trend.joints.filter(j => j.weeksLeft != null && !list.some(s => s.joint === j.name)).map(j => { const i = itemFor(`${j.name} joint drive`); return { joint: j.name, leadTimeWeeks: i?.leadDays != null ? i.leadDays / 7 : null, from: i?.leadDays != null ? 'item' : null }; });
    for (const f of sparesForecast(r.trend, [...list, ...named])) {
      const x = out.get(f.part) || out.set(f.part, { part: f.part, joints: [], weeksLeft: Infinity, orderInWeeks: null, leadDays: null, leadFrom: null }).get(f.part);
      x.joints.push({ serial: r.serial, robot: r.name, joint: f.joint });
      x.weeksLeft = Math.min(x.weeksLeft, f.weeksLeft);
      const src = [...list, ...named].find(s => s.joint === f.joint);
      if (f.leadTimeWeeks != null) { x.leadDays = Math.round(f.leadTimeWeeks * 7); x.leadFrom = src.from; }
      if (f.orderInWeeks != null) x.orderInWeeks = Math.min(x.orderInWeeks ?? Infinity, f.orderInWeeks);
    }
  }
  return [...out.values()].map(x => {
    const item = itemFor(x.part) || null, onHand = item ? L.get(item.id).onHand : null;
    const open = item ? purchases.filter(p => p.item === item.id && isOpen(p) && stillToCome(p) > 0) : [], sum = test => round(open.filter(test).reduce((n, p) => n + stillToCome(p), 0));
    const overdue = sum(p => p.state === 'ordered' && p.expected && p.expected < today), dated = sum(p => p.state === 'ordered' && p.expected && p.expected >= today);
    const undated = sum(p => p.state === 'ordered' && !p.expected), approved = sum(p => p.state === 'approved'), onOrder = sum(() => true), waiting = item ? waitingFor(purchases, item.id) : 0;
    const enough = more => (onHand || 0) + waiting + more >= x.joints.length;
    // Only what has a date that hasn't passed is coming. Otherwise the row says how far its request has got.
    const state = !item ? 'unlisted' : enough(-waiting) ? 'have' : waiting > 0 && enough(0) ? 'waiting' : enough(dated) ? 'coming' : overdue > 0 && enough(onOrder) ? 'overdue' : undated > 0 && enough(dated + undated) ? 'undated'
      : approved > 0 && enough(dated + undated + approved) ? 'approved' : open.length && enough(onOrder) ? 'draft' : onHand == null ? 'uncounted' : x.leadDays == null ? 'nolead' : 'order';
    const overdueSince = open.filter(p => p.state === 'ordered' && p.expected && p.expected < today).map(p => p.expected).sort()[0] || null;
    return { ...x, item, onHand, onOrder, waiting, overdue, overdueSince, state };
  }).sort((a, b) => a.weeksLeft - b.weeksLeft);
}
export const weeksText = w => w < 1 ? 'under a week' : `about ${Math.round(w)} week${Math.round(w) === 1 ? '' : 's'}`;
export const orderBy = w => w == null ? '' : w < 1 ? 'Order now' : `Order within ${weeksText(w).replace('about ', '')}`;

// ---- What needs a person (monitor/inbox.mjs takes these) ------------------------------------------------------------
export function attention({ items = [], moves = [], purchases = [], check = { rows: [] }, spares = [], now = 0, timezone = 'Europe/Dublin' }) {
  const out = [], L = levels(items, moves), today = dateOf(now, timezone);
  const put = (id, sev, name, title, fact, next, href) => out.push({ id: `stock:${id}`, source: 'stock', sev, name, title, fact, next, href });
  const asked = id => purchases.some(p => p.item === id && isOpen(p));
  for (const r of check.rows) if (r.state === 'short' || r.state === 'late') {
    const soon = r.shortAt != null && r.shortAt - now < 7 * DAY, order = r.orders.find(o => o.id === r.shortOrder);
    const dated = round(r.onOrder - r.overdue - r.undated), q = n => amount(n, r.item.unit);
    put(`short:${r.item.id}`, soon ? 'crit' : 'warn', r.item.name, r.shortAt ? `It runs short on ${dayText(r.shortAt)}` : 'There is not enough for the open orders',
      [`Open orders need ${q(r.need)}; ${q(r.onHand)} in stock${r.held > 0 ? `, ${q(r.held)} of it on quality hold` : ''}${dated > 0 ? `, ${q(dated)} on the way` : ''}${r.waiting > 0 ? `, ${q(r.waiting)} here but not checked` : ''}.`, r.overdue > 0 && `${q(r.overdue)} was expected on ${dayText(r.overdueSince)} and has not come, so it is not counted.`,
        r.undated > 0 && `${q(r.undated)} on order has no date, so it is not counted.`, order && `${order.name} is the first to go short.`].filter(Boolean).join(' '),
      r.waiting > 0 ? 'Check the goods that came.' : r.state === 'late' ? 'Ask the supplier for an earlier date.' : r.overdue > 0 ? 'Chase the overdue delivery.' : r.undated > 0 ? 'Ask the supplier for a date.' : asked(r.item.id) ? 'Move the open request on.' : r.held > 0 ? 'Look at the hold, or ask for more.' : 'Ask for more.', '#/stock/material');
  }
  const SPARE = { unlisted: ['It is not in the stock list', 'Add the part to the stock list.'], uncounted: ['It has not been counted', 'Count it.'], nolead: ['Its delivery time is not known', 'Ask the supplier and type the delivery time on the item.'],
    undated: ['Ordered, with no delivery date', 'Ask the supplier for a date.'], approved: ['Approved, not ordered yet', 'Place the order and mark it ordered.'] };
  // A draft is left to its own "waits for a yes". The rest wait until the part is due to be ordered, or nobody can say when.
  const due = s => s.orderInWeeks == null || s.orderInWeeks < 2;
  const shown = spares.filter(s => s.state === 'overdue' || s.state === 'unlisted' || s.state === 'uncounted' || s.state === 'nolead' || ((s.state === 'undated' || s.state === 'approved') && due(s)) || (s.state === 'order' && s.orderInWeeks < 2));
  for (const s of shown)
    put(`spare:${s.part}`, s.state !== 'nolead' && s.orderInWeeks != null && s.orderInWeeks < 1 ? 'crit' : 'warn', s.part,
      s.state === 'overdue' ? `Overdue since ${dayText(s.overdueSince)}` : SPARE[s.state]?.[0] || orderBy(s.orderInWeeks),
      `${s.joints.map(j => `${j.robot}, ${j.joint.toLowerCase()} joint`).join('; ')}: ${weeksText(s.weeksLeft)} to the wear limit.`,
      s.state === 'overdue' ? 'Chase it.' : SPARE[s.state]?.[1] || 'Draft the request.', '#/stock/buying');
  for (const p of purchases) if (p.state === 'draft') put(`approve:${p.id}`, 'warn', p.name, 'A purchase request waits for a yes', `${amount(p.qty, p.unit)}${p.cost != null ? `, about ${money(p.qty * p.cost + (p.delivery || 0))}` : ''}.`, 'Approve or reject it.', '#/stock/buying');
  const chased = new Set(shown.filter(s => s.state === 'overdue').map(s => s.item.id));
  for (const p of purchases) if (p.state === 'ordered' && stillToCome(p) > 0 && p.expected && p.expected < today && !chased.has(p.item)) put(`late:${p.id}`, 'warn', p.name, 'The delivery is late', `${amount(stillToCome(p), p.unit)} was expected on ${dayText(p.expected)}.`, 'Ask the supplier, or mark what came.', '#/stock/buying');
  for (const i of items) if (L.get(i.id).low && !asked(i.id) && !out.some(x => x.id === `stock:short:${i.id}`))
    put(`low:${i.id}`, 'warn', i.name, 'It is below its minimum', `${amount(L.get(i.id).onHand, i.unit)} in stock, the minimum is ${amount(i.min, i.unit)}.`, 'Ask for more.', `#/stock/item/${i.id}`);
  return out;
}
