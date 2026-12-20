// Tasks for people (doc 15, section 4.3): one list in four groups.
//   Needs your approval: what Halberd suggests from the findings, until someone approves or dismisses it. Suggestions
//   that match an open known problem in the factory notes are listed as already known instead.
//   Open: work a person owns, either approved from a suggestion or added by a person.
//   Follow-ups: what comes due on its own (service) and investigations nobody has looked at for a week.
//   Done: closed work, with who closed it and when.
// Halberd only suggests. Approving a suggestion makes it a task for a person; nothing is sent to a machine.
// Stored items live in the site settings as `work` (in the browser for the demo). Pure functions, no DOM.

export const WORK_MAX = 60;
const DAY = 86400;

// A suggestion keeps the same key while it is about the same thing, even as its numbers move ("12% below target" and
// "14% below target" are one suggestion), so a dismissed one does not come straight back.
export const suggestionKey = s => `h:${s.kind || 'note'}:${s.href || ''}:${String(s.title || '').replace(/[\d.,%€£$]+/g, '#').toLowerCase()}`;

// From the engine's insights() list to suggestions.
export function suggestionsFrom(insights = []) {
  return insights.map(i => ({ key: suggestionKey(i), kind: i.kind, title: i.title, action: i.action || '', detail: i.detail || '', href: i.href || null }));
}

// Service coming due within 14 days or overdue, and investigations untouched for 7 days.
// rows: [{ name, href, service: { overdue, days, hours } }]; investigations: [{ id, title, at }] with at in seconds.
export function followupsFrom({ rows = [], investigations = [], now }) {
  const out = [];
  for (const r of rows) {
    const s = r.service;
    if (!s || !(s.overdue || (s.days != null && s.days <= 14))) continue;
    out.push({ key: `svc:${r.href || r.name}`, title: s.overdue ? `${r.name}: service overdue` : `${r.name}: service due in about ${s.days} day${s.days === 1 ? '' : 's'}`,
      detail: `${Math.round(s.hours)} h of work ${s.overdue ? 'past' : 'left before'} the service interval.`, href: r.href || null, source: 'engine', sort: s.overdue ? -1 : s.days });
  }
  for (const v of investigations) {
    if (!(v.at && now - v.at >= 7 * DAY)) continue;
    out.push({ key: `inv:${v.id}`, title: `Investigation not looked at for ${Math.floor((now - v.at) / DAY)} days: ${v.title}`,
      detail: 'Close it if it is answered, or ask a follow-up.', href: `#/investigation/${v.id}`, source: 'investigation', sort: 100 });
  }
  return out.sort((a, b) => a.sort - b.sort);
}

export function workView({ items = [], suggestions = [], followups = [] }) {
  const known = new Set(items.map(i => i.key).filter(Boolean));
  // A suggestion that matches an open known problem in the factory notes (s.known) is already known: it is listed on
  // its own with the note, and does not wait for approval. So is one that a decision still in force covers (s.decided).
  const fresh = suggestions.filter(s => !known.has(s.key)), approval = fresh.filter(s => !s.known && !s.decided), already = fresh.filter(s => s.known || s.decided);
  const open = items.filter(i => i.state === 'open').sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : b.at - a.at);
  const done = items.filter(i => i.state === 'done').sort((a, b) => b.closedAt - a.closedAt).slice(0, 30);
  return { approval, known: already, open, followups, done };
}

// Keeps the list under WORK_MAX: open tasks stay; the oldest closed and dismissed entries go first.
function trim(items) {
  if (items.length <= WORK_MAX) return items;
  const keep = items.filter(i => i.state === 'open');
  const rest = items.filter(i => i.state !== 'open').sort((a, b) => (b.closedAt || b.at) - (a.closedAt || a.at));
  return [...keep, ...rest].slice(0, WORK_MAX);
}
const newId = now => `w${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function approve(items, s, { by, now, owner = '', due = '' }) {
  const t = { id: newId(now), key: s.key, title: clean(s.title, 160), action: clean(s.action, 300), href: s.href || null, source: 'halberd',
    by: clean(by, 80), at: now, state: 'open', owner: clean(owner, 80), due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '' };
  return trim([t, ...items.filter(i => i.key !== s.key)]);
}

// reason: why it was dismissed, in the person's words (kept with the entry, shown on Tasks under Done).
export function dismiss(items, s, { by, now, reason = '' }) {
  const why = clean(reason, 160);
  return trim([{ id: newId(now), key: s.key, title: clean(s.title, 160), source: 'halberd', by: clean(by, 80), at: now, state: 'dismissed', closedAt: now, ...(why ? { reason: why } : {}) }, ...items.filter(i => i.key !== s.key)]);
}

// issue: the floor issue the task is for (engine/issues.js id, "robot:check"), so the task can be followed until the
// readings no longer show it (fixedTasks).
export function addTask(items, { title, owner = '', due = '', href = null, issue = '' }, { by, now }) {
  const t = clean(title, 160);
  if (!t) throw new Error('A task needs a title.');
  const is = clean(issue, 160);
  return trim([{ id: newId(now), title: t, href, source: 'person', by: clean(by, 80), at: now, state: 'open', owner: clean(owner, 80),
    due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '', ...(is ? { issue: is } : {}) }, ...items]);
}

// The open task made for each issue still on the floor, by issue id.
export function tasksByIssue(items) {
  return new Map(items.filter(i => i.state === 'open' && i.issue).map(i => [i.issue, i]));
}
// Open tasks made for an issue that the readings no longer show: ready for someone to confirm and close. issueIds: the
// ids of every issue on the floor now. A task made in the last hour is left alone, so a reading that flickers does not
// call it fixed straight away.
export function fixedTasks(items, issueIds, now) {
  const on = new Set(issueIds);
  return items.filter(i => i.state === 'open' && i.issue && !on.has(i.issue) && now - i.at >= 3600);
}

export function closeTask(items, id, { by, now }) {
  return items.map(i => i.id === id && i.state === 'open' ? { ...i, state: 'done', closedBy: clean(by, 80), closedAt: now } : i);
}

export function reopenTask(items, id) {
  return items.map(i => i.id === id && i.state === 'done' ? (({ closedBy, closedAt, ...rest }) => ({ ...rest, state: 'open' }))(i) : i);
}

// Who made a task, as the row says it: suggestions and real assignments never look the same.
export const madeBy = t => t.source === 'halberd' ? `Suggested by Halberd, approved by ${t.by || 'someone'}` : `Assigned by ${t.by || 'someone'}`;
