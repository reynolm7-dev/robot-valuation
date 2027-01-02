// app engine
// Reports made with no connection: they wait on the device, in order, and go when it is back (site/app/waiting.js). Pure functions, no I/O.
//   waiting  [{ ask (a report, engine/stepwork.js, with made: when it was made), user (the account that made it), by, no (why the site refused it) }], oldest first
// Waiting is not kept: the site checks each one when it arrives, against the plan, holds, instruction and reports as they are then. One it refuses
// stays here with its reason until a person drops it, and what came after it on that order is not sent, for it was made on top of it.
import { report } from './stepwork.mjs';

const AFTER = 'the one before it was not kept';
export const mine = (list, user) => list.filter(x => x.user === user);
// The reports as they would stand with the waiting ones in. stuck: those that do not fit what the site has now, each with why.
export function withWaiting(s, list) {
  let work = s.work; const stuck = [], jobs = new Set();
  for (const x of list) {
    if (x.no) { stuck.push({ ...x, why: x.no }); continue; }   // what was made on top of it was marked with it: one made since was made on what the site has
    if (jobs.has(x.ask.job)) { stuck.push({ ...x, why: AFTER }); continue; }
    try { const next = report({ ...s, work }, x.ask, { by: x.by, at: x.ask.made }); work = next === work ? work : [{ ...next[0], waiting: true }, ...work]; }
    catch (e) { stuck.push({ ...x, why: e.message }); jobs.add(x.ask.job); }
  }
  return { work, stuck };
}
// The list after the site answered about one: kept, it goes; refused, it stays with why.
export function settle(list, id, no = '') {
  const x = list.find(w => w.ask.id === id); if (!x) return list;
  if (!no) return list.filter(w => w !== x);
  const from = list.indexOf(x);
  return list.map((w, k) => w === x ? { ...w, no } : k > from && w.ask.job === x.ask.job && !w.no ? { ...w, no: AFTER } : w);
}
