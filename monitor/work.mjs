// Tasks for people (doc 15, section 4.3): one list in four groups.
//   Needs your approval: what George, Halberd's assistant, suggests from the findings, until someone approves or
//   dismisses it. Suggestions that match an open known problem in the factory notes are listed as already known instead.
//   Open: work a person owns, either approved from a suggestion or added by a person.
//   Follow-ups: what comes due on its own (service) and investigations nobody has looked at for a week.
//   Done: closed work, with who closed it and when.
// George only suggests. Approving a suggestion makes it a task for a person; nothing is sent to a machine.
// Stored items live in the site settings as `work` (in the browser for the demo). Pure functions, no DOM.

import { textFor, readingOf, issueKey, findingHref } from './steps.mjs';

// A suggestion as people read it: a problem is named as its finding names it, with its robot after it.
export const named = s => s.says ? `${s.says}, ${s.name}` : s.title;

export const WORK_MAX = 60;
const DAY = 86400;

// A suggestion keeps the same key while it is about the same thing, even as its numbers move ("12% below target" and
// "14% below target" are one suggestion), so a dismissed one does not come straight back.
export const suggestionKey = s => `h:${s.kind || 'note'}:${s.href || ''}:${String(s.title || '').replace(/[\d.,%€£$]+/g, '#').toLowerCase()}`;

// From the engine's insights() list to suggestions.
export function suggestionsFrom(insights = []) {
  return insights.map(i => ({ key: suggestionKey(i), kind: i.kind, title: i.title, action: i.action || '', detail: i.detail || '', href: i.href || null, ...(i.issue && { issue: i.issue }), ...(i.says && { says: i.says, name: i.name }) }));
}

// A robot's own findings as suggestions: the problem, the next step (engine/steps.js) and the reading that shows it.
export function checkSuggestions(row, levels = ['watch']) {
  return (row?.findings || []).filter(f => levels.includes(f.level)).map(f => { const said = textFor(f.check, { cause: f.cause, detail: f.detail });
    const s = { kind: 'watch', level: f.level, title: `${row.name}: ${String(f.check).toLowerCase()}`, says: said.title, name: row.name, action: said.next, detail: readingOf(f.detail, said), href: row.href || null, ...(row.id && { issue: `${row.id}:${f.check}` }) };
    return { ...s, key: suggestionKey(s) }; });
}

// Service coming due within 14 days or overdue, and investigations untouched for 7 days.
// rows: [{ name, href, service: { overdue, days, hours } }]; investigations: [{ id, title, at }] with at in seconds.
export function followupsFrom({ rows = [], investigations = [], now }) {
  const out = [];
  for (const r of rows) {
    const s = r.service;
    if (!s || !(s.overdue || (s.days != null && s.days <= 14))) continue;
    out.push({ key: `svc:${r.href || r.name}`, subject: r.id || null, name: r.name, overdue: !!s.overdue, title: s.overdue ? `${r.name}: service overdue` : `${r.name}: service due in about ${s.days} day${s.days === 1 ? '' : 's'}`,
      detail: s.says ? `${s.says}.` : `${Math.round(s.hours)} h of work ${s.overdue ? 'past' : 'left before'} the service interval.`, href: r.href || null, source: 'engine', sort: s.overdue ? -1 : s.days });
  }
  for (const v of investigations) {
    if (!(v.at && now - v.at >= 7 * DAY)) continue;
    out.push({ key: `inv:${v.id}`, title: `Investigation not looked at for ${Math.floor((now - v.at) / DAY)} days: ${v.title}`,
      detail: 'Close it if it is answered, or ask a follow-up.', href: `#/investigation/${v.id}`, source: 'investigation', sort: 100 });
  }
  return out.sort((a, b) => a.sort - b.sort);
}

// Whether a suggestion is already in someone's hands: approved, dismissed, or its problem taken on from another page (the
// floor or the finding itself). Work that was done counts for a week and a dismissal for a month, so a problem that comes
// back is suggested again. now: seconds; without it every entry counts.
export function inHand(items, now = null) {
  const on = items.filter(i => i.state === 'open' || now == null || now - (i.closedAt || i.at) < (i.state === 'done' ? 7 : 30) * DAY);
  const keys = new Set(on.map(i => i.key).filter(Boolean)), issues = new Set(on.filter(i => i.issue).map(i => issueKey(i.issue)));
  return s => keys.has(s.key) || (!!s.issue && issues.has(issueKey(s.issue)));
}

export function workView({ items = [], suggestions = [], followups = [], now = null }) {
  const known = inHand(items, now);
  // A suggestion that matches an open known problem in the factory notes (s.known) is already known: it is listed on
  // its own with the note, and does not wait for approval. So is one that a decision still in force covers (s.decided).
  const fresh = suggestions.filter(s => !known(s)), approval = fresh.filter(s => !s.known && !s.decided), already = fresh.filter(s => s.known || s.decided);
  const open = items.filter(i => i.state === 'open').sort((a, b) => (a.pri || 2) - (b.pri || 2) || ((a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : b.at - a.at));
  const done = items.filter(i => i.state === 'done').sort((a, b) => b.closedAt - a.closedAt).slice(0, 30);
  return { approval, known: already, open, followups, done };
}

// Whether a task or a suggestion is about this robot or machine: by its problem, or else by the page it names.
export function isAbout(id) {
  const at = encodeURIComponent(id.replace(/^m:/, '')), path = h => String(h || '').split('?')[0];
  return x => x.issue ? x.issue.startsWith(`${id}:`) : path(x.href).endsWith(`/${at}`) || path(x.href).includes(`/${at}/`);
}
// Whether making this task was a person's approval: a suggestion taken up, a problem's repair, or one made from a request.
// A task made to deal with an order or a service is only a task.
export const approves = w => w.source === 'halberd' || !!findingHref(w.issue) || !!w.approval;

// The work on one robot or machine: its open tasks, made on its page, on the floor or on a finding's own page, and what
// George suggests for it that nobody has taken on or decided, the most urgent first. suggestions: the site's list; checks:
// its own checks as suggestions (checkSuggestions). A check the list already speaks of is shown once, as the list says it.
export function workOn(id, { items = [], suggestions = [], checks = [], now = null }) {
  const about = isAbout(id), mine = suggestions.filter(about), same = (s, c) => s.issue && c.issue ? issueKey(s.issue) === issueKey(c.issue) : s.title.toLowerCase().includes(c.title.slice(c.title.lastIndexOf(': ') + 2));
  const list = [...mine.map(s => { const c = checks.find(x => same(s, x)); return c ? { ...s, level: c.level } : s; }), ...checks.filter(c => !mine.some(s => same(s, c)))];
  const known = inHand(items, now), seen = new Set();
  return { open: items.filter(i => i.state === 'open' && about(i)), pending: list.filter(s => !known(s) && !seen.has(s.key) && seen.add(s.key)).sort((a, b) => (b.level === 'act') - (a.level === 'act')) };
}

// Keeps the list under WORK_MAX. Open tasks and finished work that still waits for a check stay; settled history (a
// dismissal, a closed job with its verdict in) goes first, oldest first, however recent. Nothing that waits, and nothing
// just added, is ever dropped: the change is refused instead, saying how to make room.
function trim(items) {
  if (items.length <= WORK_MAX) return items;
  const held = items.filter(i => i.state === 'open' || i.unchecked), at = i => i.closedAt || i.at;
  const kept = [...held, ...items.filter(i => !held.includes(i)).sort((a, b) => at(b) - at(a))].slice(0, WORK_MAX);
  if (held.length > WORK_MAX || !kept.includes(items[0])) throw new Error(`The list is full: all ${WORK_MAX} places are open tasks or work waiting for a check. On Tasks, finish a task you added yourself, press Checked, it held on a job (under To check or Done; the Stage filter shows older ones), or take one back (Put back, after Reopen if it is done), then try again.`);
  return kept;
}
const newId = now => `w${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// What a repair will cost, as typed: a plain number of euro, or nothing. A manager with a spending limit has to give it
// (supabase/team.sql), so anything else is refused rather than dropped.
export function costOf(v) {
  const s = String(v ?? '').trim();
  if (!s) return undefined;
  if (!/^\d{1,9}(\.\d+)?$/.test(s)) throw new Error('Give the cost as a number in euro, such as 250 or 250.50, with no commas or signs.');
  return Number(s);
}

export function approve(items, s, { by, now, owner = '', due = '', eur }) {
  const cost = costOf(eur);
  const t = { id: newId(now), key: s.key, title: clean(named(s), 160), action: clean(s.action, 300), href: s.href || null, source: 'halberd',
    by: clean(by, 80), at: now, state: 'open', owner: clean(owner, 80), due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '', ...(s.issue && { issue: clean(s.issue, 160) }), ...(cost !== undefined && { eur: cost }) };
  return trim([t, ...items]);   // what was decided about it before stays
}

// reason: why it was dismissed, in the person's words (kept with the entry, shown on Tasks under Done).
export function dismiss(items, s, { by, now, reason = '' }) {
  if (items.some(i => i.state === 'open' && i.key === s.key)) throw new Error('Someone has already taken this on. It is an open task on Tasks.');
  const why = clean(reason, 160);
  return trim([{ id: newId(now), key: s.key, title: clean(named(s), 160), source: 'halberd', by: clean(by, 80), at: now, state: 'dismissed', closedAt: now, ...(why ? { reason: why } : {}), ...(s.issue && { issue: clean(s.issue, 160) }) }, ...items]);
}

// issue: the floor issue the task is for (engine/issues.js id, "robot:check"), so the task can be followed until the
// readings no longer show it (fixedTasks).
// action: what to do, when the title says what is wrong. eur: what the repair will cost (costOf).
export function addTask(items, { title, action = '', owner = '', due = '', href = null, issue = '', sev = '', eur = '' }, { by, now }) {
  const t = clean(title, 160);
  if (!t) throw new Error('A task needs a title.');
  const is = clean(issue, 160), act = clean(action, 300), cost = costOf(eur);
  return trim([{ id: newId(now), title: t, ...(act && { action: act }), href, source: 'person', by: clean(by, 80), at: now, state: 'open', owner: clean(owner, 80),
    due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '', ...(is ? { issue: is } : {}), ...(sev && { sev }), ...(cost !== undefined && { eur: cost }) }, ...items]);
}

// Whose open task a problem is: returns a function from the problem's id, as the floor or the record words it, to its task.
export function taskOn(items) {
  const open = new Map(items.filter(i => i.state === 'open' && i.issue).map(i => [issueKey(i.issue), i]));
  return issue => open.get(issueKey(issue)) || null;
}
// The open task someone already has for the same problem or the same suggestion, so that there is never a second one. x: { issue,
// key }, a suggestion or a task among them.
export const openFor = (items, { issue, key }) => { const id = s => issueKey(s).toLowerCase();
  return items.find(i => i.state === 'open' && (i.issue && issue ? id(i.issue) === id(issue) : !!key && i.key === key)) || null; };
// Open tasks made for an issue that the readings no longer show: ready for someone to confirm and close. issueIds: the
// ids of every issue on the floor now. A task made in the last hour is left alone, so a reading that flickers does not
// call it fixed straight away.
export function fixedTasks(items, issueIds, now) {
  const on = new Set(issueIds.map(issueKey));
  return items.filter(i => i.state === 'open' && i.issue && !on.has(issueKey(i.issue)) && now - i.at >= 3600);
}

// Done is not checked: a task that asked for a check stays unchecked until a person settles it (jobs.mjs). A task added as
// waiting for approval, or one whose steps go in order and are not all ticked, can't be marked done.
export function closeTask(items, id, { by, now }) {
  return items.map(i => { if (i.id !== id || i.state !== 'open') return i;
    const left = i.inOrder && i.steps?.find(s => !s.ok);
    if (i.waits || left) throw new Error(i.waits ? 'Approve the job first.' : `Tick the steps on Tasks first. Next: ${left.t}`);
    return { ...i, state: 'done', closedBy: clean(by, 80), closedAt: now, ...((i.check || findingHref(i.issue)) && { unchecked: true }) }; });
}

// The open tasks made for one problem, whichever page made them.
const openOn = (items, issue) => items.filter(i => i.state === 'open' && i.issue && issueKey(i.issue) === issueKey(issue));
// Takes back the one approval pressed, before any work is done: its task goes. Another open task on the problem stays.
export const takeBack = (items, id) => items.filter(i => !(i.id === id && i.state === 'open'));
// Undoes the one dismissal just made (the newest of that suggestion). Every earlier decision on it stays.
export function bringBack(items, key) { const x = items.find(i => i.key === key && i.state === 'dismissed'); return items.filter(i => i !== x); }

// Writes down a repair and closes the tasks made for it, as one step, so what was done is never lost behind a closed task.
// r: { serial, checks, l (how bad it was), what, note, labourH, partsEur, at (when it was done), after (when the problem
// began), key }. Returns the new { work, fixes }, both to be saved together.
export function recordRepair({ work = [], fixes = [] }, r, { by, now }) {
  const what = clean(r.what, 60), at = Math.round(Number(r.at));
  if (!what) throw new Error('Say what was done.');
  if (r.at == null || r.at === '' || !Number.isFinite(at)) throw new Error('Say when it was done.');
  if (at > now + 300) throw new Error('That time has not happened yet. Give the time the repair was done.');
  if (r.after != null && at < r.after) throw new Error('That is before the problem began. Give the time the repair was done.');
  const more = {};
  for (const [k, max, say] of [['labourH', 1000, 'hours of work'], ['partsEur', 1e6, 'cost of the parts']]) {
    if (r[k] == null || r[k] === '') continue;
    const v = Number(r[k]); if (!Number.isFinite(v) || v < 0 || v > max) throw new Error(`Give the ${say} as a number, 0 or more.`);
    more[k] = v;
  }
  const mine = r.checks.flatMap(c => openOn(work, `${r.serial}:${c}`)), ids = new Set(mine.map(i => i.id));
  if (r.tested) more.tested = true;
  // A repair is always checked by the readings, so its tasks wait for them (jobs.mjs).
  return { work: work.map(i => ids.has(i.id) ? { ...i, state: 'done', closedBy: clean(by, 80), closedAt: now, unchecked: true } : i),
    fixes: [{ id: `${r.serial}-${at}`, serial: r.serial, checks: r.checks, what, note: clean(r.note, 120), by: clean(by, 80), at, ...(r.key && { key: r.key }), ...(r.l && { l: r.l }), ...more, ...(mine[0] && { task: mine[0].id }) }, ...fixes] };
}

// null when there is nothing to reopen: it is not a done task, or its problem has an open one (openFor). who: { by, now }, kept on it.
export function reopenTask(items, id, who = null) {
  const t = items.find(i => i.id === id && i.state === 'done');
  if (!t || openFor(items, t)) return null;
  return items.map(i => i.id === id && i.state === 'done' ? (({ closedBy, closedAt, checked, unchecked, missed, trimmed, ...rest }) => ({ ...rest, state: 'open', ...(who && { reopened: { by: clean(who.by, 80), at: who.now } }) }))(i) : i);
}

// Who made a task, as the row says it: suggestions and real assignments never look the same.
export const madeBy = t => t.source === 'halberd' ? `Suggested by George, approved by ${t.by || 'someone'}` : `Assigned by ${t.by || 'someone'}`;
