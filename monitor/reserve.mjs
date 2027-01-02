// app engine
// Stock promised to orders, and released plans: the rules of supabase/plan.sql, for demos and for what a page shows. Both must give
// the same answers in the same words (supabase/tests/plan-same.mjs). Pure functions, no I/O.
//   promise  { id, item, job, qty, unit, needed, plan (the version that asked, or null), state: 'held' or 'ended', why, by, at, seq, endedBy, endedAt }
//   plan     { version, key, orders: [{ job, name, cell, place, from, to, due, qty, left, begun, was: [{ cell, from }], steps, material }], out: [job], by, at }
// A plan is a list of work for people. Releasing one starts no machine.
import { levels, round } from './stock.mjs';
import { approvedFor } from './drawing.mjs';
import { keptSteps } from './stepwork.mjs';
import { stockHeld, stopping, stopText } from './holds.mjs';

// What a held promise still keeps: what was asked, less what its order has recorded as used since.
export const stillHeld = (r, moves) => r.state !== 'held' ? 0 : round(Math.max(0, r.qty - moves.filter(m => m.item === r.item && m.why === 'used' && m.order === r.job
  && (m.at > r.at || m.at === r.at && (m.seq || 0) >= (r.seq || 0))).reduce((n, m) => n + +m.qty, 0)));
// Map of item id to { onHand, promised, held (on quality hold), free }. onHand and free are null for an item never counted, and held and
// free when the holds could not be read (null): not known, never 0 and never enough.
export function stockFree(items, moves, promises, holds = []) {
  const L = levels(items, moves);
  return new Map(items.map(i => {
    const onHand = L.get(i.id).onHand, promised = round(promises.filter(r => r.item === i.id).reduce((n, r) => n + stillHeld(r, moves), 0)), held = stockHeld(i.id, moves, holds, onHand);
    return [i.id, { onHand, promised, held, free: onHand == null || held == null ? null : round(onHand - promised - held) }];
  }));
}
export const isOpen = job => !job.finished && !job.sent;

// One promise, given or refused with what is free. s: { items, moves, jobs, promises, plans, holds }. Returns { said, promises }.
export function hold(s, ask, { by, at, seq, plan = null }) {
  const no = (why, free = null) => ({ said: { state: 'refused', why, free }, promises: s.promises });
  const item = s.items.find(i => i.id === ask.item), old = s.promises.find(r => r.id === ask.id), qty = typeof ask.qty === 'number' ? round(ask.qty) : null;
  if (old) return old.item === ask.item && old.job === ask.job && old.qty === qty && old.unit === ask.unit ? { said: { state: old.state }, promises: s.promises } : no('this promise was already made for something else');
  const { free = null, held = 0 } = item ? stockFree([item], s.moves, s.promises, s.holds).get(item.id) : {}, but = held > 0 ? `: ${held} ${item.unit} is on hold` : '';
  if (!item) return no('that material is not in the stock list');
  if (!(qty > 0)) return no('say how much, above 0', free);
  if (ask.unit !== item.unit) return no(`${item.name} is kept in ${item.unit}`, free);
  if (!s.jobs.some(j => j.id === ask.job && isOpen(j))) return no('that order is no longer open', free);
  if (s.promises.some(r => r.item === ask.item && r.job === ask.job && r.state === 'held')) return no(`that order already has ${item.name} promised to it`, free);
  if (free == null) return no(`${item.name} has not been counted, so none can be promised`);
  if (free <= 0) return no(`no ${item.name} is free${but}`, free);
  if (free < qty) return no(`only ${free} ${item.unit} of ${item.name} is free${but}`, free);
  return { said: { state: 'held' }, promises: [{ id: ask.id, item: ask.item, job: ask.job, qty, unit: ask.unit, needed: ask.needed || null, plan, state: 'held', why: null, by, at, seq, endedBy: null, endedAt: null }, ...s.promises] };
}
const ended = (r, why, by, at) => ({ ...r, state: 'ended', why, endedBy: by, endedAt: at });
export function takeBack(promises, id, { by, at }) {
  if (!promises.some(r => r.id === id)) throw new Error('no such promise');
  return promises.map(r => r.id === id && r.state === 'held' ? ended(r, 'Taken back', by, at) : r);
}
// An order removed, or marked finished or sent, keeps no stock.
export function freeClosed(promises, jobs, { by, at }) {
  const why = id => { const j = jobs.find(x => x.id === id); return !j ? 'The order was removed' : j.sent ? 'The order was marked sent' : j.finished ? 'The order was marked finished' : null; };
  return promises.map(r => r.state === 'held' && why(r.job) ? ended(r, why(r.job), by, at) : r);
}
const last = plans => plans.reduce((a, p) => !a || p.version > a.version ? p : a, null);

// A plan released whole or refused whole. Returns { plans, promises } as they are after, or throws and leaves s as it was.
// A drawing the plan names must be the approved revision when it is released: s.drawings, or null when they could not be read.
export function release(s, { version, key, orders = [], out = [], asks = [] }, { by, at, seq }) {
  if (s.plans.some(p => p.key === key)) return { plans: s.plans, promises: s.promises };
  const prev = last(s.plans);
  if (version !== (prev?.version || 0) + 1) throw new Error(prev ? `version ${prev.version} was released by ${prev.by}` : 'no plan has been released yet');
  if (orders.length < 1 || orders.length > 30) throw new Error('a plan needs at least one order');
  if (new Set(orders.map(o => o.job)).size !== orders.length) throw new Error('an order is in the plan twice');
  const open = id => s.jobs.some(j => j.id === id && isOpen(j)), gone = orders.find(o => !open(o.job));
  if (gone) throw new Error(`${gone.name} is no longer open`);
  for (const b of prev?.orders || []) if (b.begun && open(b.job)) {
    const o = orders.find(x => x.job === b.job), at = x => x.cell === b.cell && x.from === b.from;
    if (!o || !(o.begun && at(o) || (o.was || []).some(at))) throw new Error(`${b.name} has begun at ${b.place}, so that step stays in the plan`);
  }
  // A step with work reported at it stays as it was; the steps after it may change.
  const flat = x => JSON.stringify(x && Object.keys(x).sort().map(k => [k, x[k]]));
  const lost = keptSteps(s).find(k => flat(orders.find(o => o.job === k.job)?.steps?.[k.step - 1]) !== flat(k.was));
  if (lost) throw new Error(`${lost.name} has work reported at step ${lost.step}, so that step stays in the plan`);
  for (const o of orders) for (const r of o.drawings || []) if (!s.drawings?.some(d => d.id === r.drawing && d.revisions.some(x => x.n === r.n && x.state === 'approved'))) throw new Error(`${r.label} is no longer the approved revision, so nothing was released`);
  if (asks.some(a => !orders.some(o => o.job === a.job))) throw new Error('that material is for an order that is not in the plan');
  let promises = s.promises.map(r => r.state === 'held' && (r.plan != null || asks.some(a => a.job === r.job && a.item === r.item)) ? ended(r, `Replaced by version ${version} of the plan`, by, at) : r);
  for (const a of asks) {
    const out = hold({ ...s, promises }, a, { by, at, seq, plan: version });
    if (out.said.state !== 'held') throw new Error(`${out.said.why || 'a promise in this plan was made before'}, so nothing was released`);
    promises = out.promises;
  }
  return { plans: [{ version, key, orders, out, by, at }, ...s.plans], promises };
}

// ---- The plan to release --------------------------------------------------------------------------------------------
// What the next version would say, from the app's own plan. rows: that plan's open orders, [{ id, name, part, qty, made, left, cell,
// place, from, to, due, begun, was: [{ cell, place, from, until, made }] }]. pick: { [job]: true or false }, what a person has ticked.
// Orders take their material in the order they start, each from what is left free once this plan's earlier promises are given back;
// one left out takes none. Unticked, an order is in the plan when it has begun or its material is ready. Each order says one of:
//   ready    all its material can be promised, or it needs none that is kept
//   short    there is less than it needs: what is free can still be promised, and what is missing is named
// onHold: why it is on quality hold. One that has not begun is then left out unless a person ticks it.
//   unknown  its material is not counted, not in the stock list, or no part says what it is made of
// placeOf: a station's name, kept with each step. An order with work reported finishes on the steps it began with (rerouted: its part's route
// has changed since), and stays in the plan.
export function draftPlan({ rows, parts, partOf, s, pick = {}, placeOf = id => id }) {
  const worked = new Set(keptSteps(s).map(k => k.job)), bare = steps => JSON.stringify((steps || []).map(x => [x.station, x.minutes ?? null, x.note || '', x.also || [], x.setup || 0, !!x.whole]));
  const prev = last(s.plans), before = new Map((prev?.orders || []).map(o => [o.job, o]));
  const given = s.promises.map(r => r.plan != null ? { ...r, state: 'ended' } : r);
  // What a person promised to this very order counts towards its need; no other order may take it.
  const own = (job, item) => given.filter(r => r.job === job && r.item === item).reduce((n, r) => n + stillHeld(r, s.moves), 0);
  const left = new Map([...stockFree(s.items, s.moves, given, s.holds)].map(([id, f]) => [id, f.free]));
  const orders = [...rows].sort((a, b) => b.begun - a.begun || (a.from ?? Infinity) - (b.from ?? Infinity)).map(r => {
    const part = partOf(r, parts), was = before.get(r.id);
    const material = (part?.material || []).map(({ item, qty }) => {
      const kept = s.items.find(i => i.id === item), need = round((r.left || 0) * qty);
      if (!kept) return { item, name: item, need, held: null, why: 'not in the stock list' };
      const free = left.get(item); if (free == null) return { item, name: kept.name, unit: kept.unit, need, held: null, why: 'not counted' };
      return { item, name: kept.name, unit: kept.unit, need, held: round(Math.max(0, Math.min(free + own(r.id, item), need))) };
    });
    const state = !part || !part.material?.length || material.some(m => m.held == null) ? 'unknown' : material.some(m => m.held < m.need) ? 'short' : 'ready';
    const stop = stopping(s.holds || [], s.inspections || [], r.id);
    const inPlan = worked.has(r.id) || (pick[r.id] ?? (!!r.begun || state === 'ready' && !stop));
    if (inPlan) for (const m of material) if (m.held) left.set(m.item, round(left.get(m.item) - Math.max(0, m.held - own(r.id, m.item))));
    // A step that has begun stays as it was released, even when the order has moved on since.
    const o = { job: r.id, name: r.name, part: part?.id ?? was?.part ?? null, qty: r.qty, left: r.left, cell: r.cell, place: r.place, from: r.from, to: r.to, due: r.due, begun: !!r.begun, was: r.was || [], steps: worked.has(r.id) ? was.steps : (part?.route || []).map(x => ({ ...x, place: placeOf(x.station) })), ...(worked.has(r.id) && { worked: true, ...(part && bare(part.route) !== bare(was.steps) && { rerouted: true }) }), drawings: approvedFor(s.drawings || [], part?.id).map(({ rev, ...x }) => x), quoted: r.quoted || null, material };
    if (was?.begun) {
      const left = o.was.filter(w => w.cell === was.cell).pop(), old = { ...left, cell: was.cell, place: was.place, from: was.from };
      if (o.begun && o.cell === was.cell) { o.from = was.from; o.was = was.was || []; } else o.was = [...(was.was || []), old];
    }
    return { ...o, state, ...(stop && { onHold: stopText(stop) }), in: inPlan };
  });
  return { version: (prev?.version || 0) + 1, prev, orders };
}
// A draft's orders as a release: their promises in the same order, none for nothing.
export const releaseOf = (draft, key, dateOf = () => null) => {
  const orders = draft.orders.filter(o => o.in).map(({ state, onHold, in: _, worked, rerouted, real, ...o }) => o);
  let n = 0;
  return { version: draft.version, key, orders, out: draft.orders.filter(o => !o.in).map(o => o.job), asks: orders.flatMap(o => o.material.filter(m => m.held > 0).map(m => ({ id: `${key}-${++n}`, job: o.job, item: m.item, qty: m.held, unit: m.unit, needed: dateOf(o) }))) };
};
// What has changed since the released version, for a person to see: nothing here changes a plan. draft: draftPlan's answer now.
const names = o => (o.drawings || []).map(d => d.label).join(' and ');
export function changedSince(draft, jobs) {
  const { prev } = draft; if (!prev) return [];
  const now = new Map(draft.orders.map(o => [o.job, o])), out = [];
  for (const o of prev.orders) {
    const n = now.get(o.job), j = jobs.find(x => x.id === o.job);
    if (!n) { out.push({ job: o.job, name: o.name, what: !j ? 'removed' : j.sent ? 'sent' : 'made' }); continue; }
    if (n.left === 0 && o.left > 0) out.push({ job: o.job, name: o.name, what: 'made' });
    else if (n.cell !== o.cell) out.push({ job: o.job, name: o.name, what: 'moved', to: n.place });
    else if (n.qty !== o.qty) out.push({ job: o.job, name: o.name, what: 'quantity', from: o.qty, to: n.qty });
    else if (names(n) !== names(o)) out.push({ job: o.job, name: o.name, what: 'drawing', to: names(n) });
    else if (o.to != null && n.to == null && n.real?.stopped) out.push({ job: o.job, name: o.name, what: 'stuck' });
    else if (o.due != null && o.to != null && o.to <= o.due && n.to != null && n.to > o.due) out.push({ job: o.job, name: o.name, what: 'late', to: n.to });
  }
  // One left out on purpose is not news until its material can be had.
  for (const n of draft.orders) if (!prev.orders.some(o => o.job === n.job)) { const known = prev.out?.includes(n.job); if (!known || n.state === 'ready') out.push({ job: n.job, name: n.name, what: known ? 'ready' : 'added' }); }
  return out;
}
