// The inbox: everything on the site that needs a person, once each. The Overview, Today, Tasks and the count in the menu all
// read this one list, so they name a problem the same way and give the same number.
//   action    needs someone now: act-now problems, orders late within a week, lines far behind, service overdue
//   review    worth a look: watch problems, lines behind, service coming due, tasks whose problem has gone
//   approval  what George suggests that is about no problem already listed, purchase requests and quotes to approve
//   hand      someone has it, or a repair is being checked: shown with who, not counted
//   info      good to know, never counted
// An item leaves when what is under it changes, not when it is read. Pure functions, no I/O.
import { textFor, readingOf, findingHref, isFinding, issueKey, areaOf, waitsForYes, AREAS } from './steps.mjs';
import { occurrenceOf } from './occurrence.mjs';
import { taskOn, fixedTasks, approve, addTask, closeTask, named, openFor } from './work.mjs';

const DAY = 86400, RANK = { crit: 0, warn: 1, attn: 2 };
// One id for one thing, however a page words it ("A1:Service" and "A1:service").
const idOf = s => issueKey(s).replace(/:service$/i, ':service');

// What was marked done in the last week, by the id of what it was about. It stays off the list unless it has got worse since.
const doneLately = (work, now) => new Map(work.filter(w => w.state === 'done' && w.issue && now - w.closedAt < 7 * DAY).map(w => [idOf(w.issue), w]));
// The areas word their lines with and without a full stop; here they stand side by side.
const stop = s => s && !/[.!?]$/.test(s) ? `${s}.` : s;
const stillDone = (was, i) => !!was && !(RANK[i.sev] < RANK[was.sev || 'crit']);

// issues: rankIssues(rows, { every: true }). orders, lines: [{ id, name?, sev, fact, href }]. services: followupsFrom()'s service
// rows. rules: to-dos the site's rules made, [{ key, id? (the problem it is about), sev, title, fact, href }]. suggestions: those still
// waiting. work: the tasks. checking: ids of problems whose repair is being checked. skip: ids someone closed as no problem.
// standing: where the findings record has a problem (its id to the finding's state), when a page has read it; a problem nobody has
// said anything about is new. records: the findings record itself, to tell an old task from one for the problem as it is
// now. kept: open findings this week's readings no longer flag (ledger.mjs keptOpen()). now: seconds.
// areas: what the new areas' pages need someone for (site/app/areas.js), last, so what is listed already wins: an item's `same` names
// the ids that say the same thing. read: the areas that answered, as a task for one that didn't is not known to be over.
export function inbox({ issues = [], orders = [], lines = [], services = [], rules = [], suggestions = [], work = [], checking = [], skip = [], standing = null, records = [], kept = [], info = [], areas = [], read = [], now = 0 } = {}) {
  const items = new Map(), put = it => { const id = idOf(it.id); if (!items.has(id)) items.set(id, { ...it, id, nth: items.size }); };
  for (const i of issues) {
    const href = findingHref(i.id), said = href ? textFor(i.title, { cause: i.cause, detail: i.fact }) : null;
    put({ id: i.id, source: /:service$/i.test(i.id) ? 'service' : 'check', sev: i.sev, subject: i.subject, name: i.name, title: i.says || i.title, next: said?.next || '', fact: said ? readingOf(i.fact, said) : i.fact, href, check: i.title });
  }
  for (const k of kept) put({ id: k.id, source: 'check', sev: k.sev, subject: k.subject, name: k.name, title: k.says, next: k.next, fact: k.fact, href: findingHref(k.id), check: k.title });
  for (const o of orders) put({ ...o, id: `order:${o.id}`, source: 'order', title: 'The order will be late' });
  for (const l of lines) put({ ...l, id: `line:${l.id}`, source: 'line', name: l.name || l.id, title: 'It is behind its target' });
  for (const s of services) if (s.subject) put({ id: `${s.subject}:service`, source: 'service', sev: s.overdue ? 'crit' : 'attn', subject: s.subject, name: s.name, title: s.overdue ? 'Service overdue' : 'Service due', fact: s.detail, href: s.href });
  const waits = [], closed = new Set(skip.map(idOf));
  for (const r of rules) if (!closed.has(idOf(r.id))) put({ ...r, id: r.id || `rule:${r.key}`, source: 'rule' });
  for (const s of suggestions) { const on = s.issue && items.get(idOf(s.issue)); if (on) on.suggestion ||= s; else if (!s.issue || !closed.has(idOf(s.issue))) waits.push(s); }
  // One someone already has a task for stays with them, even when something else says the same.
  const asked = new Set(waits.map(s => idOf(s.key))), has = taskOn(work), left = [];
  for (const a of areas) {
    if (!has(a.id) && a.same?.some(id => items.has(idOf(id)) || closed.has(idOf(id)) || asked.has(idOf(id)))) left.push(a.id);
    else put({ ...a, name: a.name && a.title.includes(a.name) ? '' : a.name, next: stop(a.next), fact: stop(a.fact) });
  }

  const out = { action: [], review: [], approval: [], hand: [], info }, current = currentWork(records, work), taken = taskOn(current), old = taskOn(work.filter(w => !current.includes(w))), inCheck = new Set(checking.map(idOf));
  const settled = doneLately(work, now);
  for (const i of [...items.values()].sort((a, b) => RANK[a.sev] - RANK[b.sev])) {
    const task = taken(i.id); if (isFinding(i)) i.stands = task ? 'approved' : inCheck.has(i.id) ? 'checking' : standing?.get(i.id) || 'new';
    if (!task && old(i.id)) i.fact = `${[String(i.fact || '').replace(/[.\s]+$/, ''), 'An earlier yes was for the time before, so this needs its own answer'].filter(Boolean).join('. ')}.`;
    const was = (!i.check || i.source === 'service') && settled.get(i.id);   // a service the floor ranks has a check's name too
    if (task) out.hand.push({ ...i, task, owner: task.owner || '' });
    else if (inCheck.has(i.id)) out.hand.push({ ...i, checking: true, owner: '' });
    else if (stillDone(was, i)) continue;
    else out[waitsForYes(i.id) ? 'approval' : i.sev === 'crit' ? 'action' : 'review'].push(i);
  }
  const over = t => { const k = areaOf(t.issue); return k ? `${AREAS[k]} no longer lists this` : 'The readings no longer show this'; };
  for (const t of fixedTasks(work, [...items.keys(), ...skip, ...left], now)) if (!areaOf(t.issue) || read.includes(areaOf(t.issue))) out.review.push({ id: `fixed:${t.id}`, source: 'fixed', sev: 'ok', name: '', title: t.title, fact: `${over(t)}. Close the task if the work is done.`, href: t.href, task: t });
  for (const s of waits) out.approval.push({ id: s.key, source: 'george', sev: 'idea', name: '', title: named(s), next: s.action, fact: s.detail, href: findingHref(s.issue) || s.href, suggestion: s });
  const n = k => out[k].length;
  return { ...out, counts: { action: n('action'), review: n('review'), approval: n('approval'), hand: n('hand'), total: n('action') + n('review') + n('approval') } };
}

// What each area needs someone for: [{ key, needs() }]. One that fails leaves the others,
// and is not in `read`.
export function askAreas(list) {
  const out = { areas: [], read: [] };
  for (const a of list) try { out.areas.push(...a.needs()); out.read.push(a.key); } catch (e) { console.warn(`${AREAS[a.key]}: ${e.message}`); }
  return out;
}

const listed = B => [...B.action, ...B.review, ...B.approval, ...B.hand];
// What a page that draws one problem, robot or machine reads from the same list: the item with this id, or the worst one on
// this subject (of equals the one that came in first, taken or not, as the floor marks it). null when nothing is listed.
export const findItem = (B, id) => listed(B).find(i => i.id === idOf(id)) || null;
export const itemOn = (B, subject) => listed(B).filter(i => i.subject === subject).sort((a, b) => RANK[a.sev] - RANK[b.sev] || a.nth - b.nth)[0] || null;
// The item an open task belongs to. One the list no longer has, or a second task on one problem, stands for itself.
export const itemFor = (B, t) => listed(B).find(i => i.task?.id === t.id) || { id: t.issue || t.id, name: '', title: t.title, task: t };

// Where each problem stands, from the findings record (ledger.mjs): its open records, the newest of each, as its page does.
export const standingOf = records => new Map(records.filter(f => f.open).sort((a, b) => a.from - b.from).map(f => [idOf(`${f.subject}:${f.check}`), f.state]));

// The work without open tasks made for an earlier occurrence of a problem that is back: they do not cover it, and do not
// stand in the way of a new yes. Every check for an open task on a problem reads this.
export function currentWork(records, work) {
  return work.filter(w => { if (w.state !== 'open' || !w.issue) return true;
    const mine = records.filter(f => issueKey(`${f.subject}:${f.check}`) === issueKey(w.issue));
    if (!mine.some(f => f.open)) return true;
    const of = occurrenceOf(w.issue, { runs: mine, work });
    return of(w.at) === of(Infinity); });
}

// Which problems' repairs are being checked: what the findings record says once a page has read it, so the list agrees with the
// finding's own page. asTold: every check of a repair still being judged by the arm's own hours, for before that.
export const checkingOf = (records, asTold) => records ? records.filter(f => f.state === 'checking').map(f => `${f.subject}:${f.check}`) : asTold;

// The counts as every page says them: "2 to act on, 3 to review, 1 to approve". Empty when nothing needs anyone.
export const countsText = c => [[c.action, 'to act on'], [c.review, 'to review'], [c.approval, 'to approve']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(', ');

const titleOf = i => i.name ? `${i.title}, ${i.name}` : i.title;
// Someone takes an item on: one task for it. action: what they will do, when they changed what was suggested.
export function takeUp(work, item, { by, now, owner = '', due = '', action = null, eur }) {
  const s = item.suggestion, what = action ?? (s?.action || item.next || '');
  if (s) return approve(work, { ...s, says: null, title: titleOf(item), action: what, href: item.href, issue: s.issue || null }, { by, now, owner, due, eur });
  return addTask(work, { title: titleOf(item), action: what, owner, due, href: item.href, issue: item.id, sev: item.sev, eur }, { by, now });
}
// Marks an order, a line, a service or a rule's to-do as dealt with, without a task in between. One someone has a task for already
// has that task closed. null when it was marked done meanwhile.
export function settle(work, item, { by, now }) {
  const has = openFor(work, { issue: item.id }); if (!has && stillDone(doneLately(work, now).get(idOf(item.id)), item)) return null;
  const list = has ? work : takeUp(work, { ...item, suggestion: null }, { by, now });
  return closeTask(list, (has || list[0]).id, { by, now });
}
