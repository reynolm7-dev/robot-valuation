// app engine
// The inbox in its six groups (UI-02 screen 1), from the one list (inbox.mjs) and the tasks:
//   attention  act now, then watch      approval  waits for a yes, with who asked
//   todo       mine or nobody's         progress  someone has it or has begun, or Halberd is checking the repair
//   recent     the last 24 hours        completed the last 14 days (older: before that)
// The first two are what the count in the header counts. Pure functions, no DOM.
import { FILTERS, filterKeys, byReadings } from './jobs.mjs';

const DAY = 86400, same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Each row is { key, item?, task?, did?, at?, by? }. me: whose inbox it is. findings: what people answered about problems.
export function groupsOf(B, { work = [], findings = [], me = '', now }) {
  const row = i => ({ key: i.id, item: i }), of = t => ({ key: `task:${t.id}`, task: t }), ago = at => now - at;
  const shown = new Set([...B.review.filter(i => i.source === 'fixed'), ...B.approval].map(i => i.task?.id).filter(Boolean)), open = work.filter(t => t.state === 'open' && !shown.has(t.id)), done = work.filter(t => t.state === 'done').sort((a, b) => b.closedAt - a.closedAt);
  const toCheck = done.filter(t => t.unchecked && !byReadings(t)), closed = done.filter(t => !toCheck.includes(t));
  const begun = t => !!t.started || (!!t.owner && !same(t.owner, me)), byDue = (a, b) => (a.pri || 2) - (b.pri || 2) || (a.due || '9999').localeCompare(b.due || '9999');
  const mine = open.filter(t => !begun(t)).sort(byDue), first = open.filter(begun).sort(byDue);
  const recent = [...closed.map(t => ({ ...of(t), did: 'closed', at: t.closedAt, by: t.closedBy })), ...work.filter(t => t.state === 'dismissed').map(t => ({ ...of(t), did: 'dismissed', at: t.closedAt, by: t.closedBy })),
    ...findings.filter(f => f.answer === 'wrong').map(f => ({ key: `finding:${f.id}`, finding: f, did: 'wrong', at: f.at, by: f.by })), ...open.filter(t => t.reopened).map(t => ({ ...of(t), did: 'reopened', at: t.reopened.at, by: t.reopened.by }))].filter(x => ago(x.at) < DAY).sort((a, b) => b.at - a.at);
  return { attention: [...B.action, ...B.review].map(row), approval: B.approval.map(row), todo: [...mine, ...toCheck].map(of), progress: [...first.map(of), ...B.hand.filter(i => i.checking).map(row)],
    recent, completed: closed.filter(t => ago(t.closedAt) >= DAY && ago(t.closedAt) < 14 * DAY).map(of), older: closed.filter(t => ago(t.closedAt) >= 14 * DAY).map(of) };
}

// The groups in the order this person meets them (UX-IN-7): what their role acts on comes first. Nothing is left out.
const OPENS = { owner: 'approval', technician: 'todo' };
export const groupOrder = role => { const all = ['attention', 'approval', 'todo', 'progress', 'recent'], first = OPENS[role]; return first ? [first, ...all.filter(k => k !== first)] : all; };

// ---- The filter: one row, kept in the address with the item that is open -----------------------------------------------
export const INBOX_FILTERS = { urgency: { ...FILTERS.urgency, label: 'Priority' }, from: { ...FILTERS.from, label: 'Type' }, who: FILTERS.who,
  due: { label: 'Date', all: 'Any', options: [['late', 'Late'], ['today', 'Due today'], ['week', 'Due in 7 days'], ['none', 'No date set']] } };
export function parseInbox(hash) {
  const q = new URLSearchParams(String(hash).split('?')[1] || ''), out = {};
  for (const [k, f] of Object.entries(INBOX_FILTERS)) { const v = q.get(k); if (v && (k === 'who' || f.options.some(o => o[0] === v))) out[k] = v.slice(0, 80); }
  if (q.get('item')) out.item = q.get('item');
  return out;
}
export function inboxQuery(f) { const q = new URLSearchParams([...Object.keys(INBOX_FILTERS), 'item'].filter(k => f[k]).map(k => [k, f[k]])).toString(); return q ? `?${q}` : ''; }
export function passesInbox(x, f, now) {
  const about = x.item || x.task, keys = about ? filterKeys(about, { now }) : { from: 'robots', urgency: 'later', who: x.by || '' }, due = (x.task || x.item?.task)?.due || '';
  const today = new Date(now * 1000).toISOString().slice(0, 10), week = new Date((now + 7 * DAY) * 1000).toISOString().slice(0, 10);
  const when = { late: !!due && due < today, today: due === today, week: !!due && due >= today && due <= week, none: !due };
  return ['urgency', 'from'].every(k => !f[k] || keys[k] === f[k]) && (!f.who || (f.who === '-' ? !keys.who : keys.who === f.who)) && (!f.due || when[f.due]);
}

// What takes back one press on the tasks: was and is are the list before and after it. What anyone changed since stays. null
// when the press changed no task.
export function undoOf(was, is) {
  const before = new Map(was.map(t => [t.id, t])), made = new Set(is.filter(t => !before.has(t.id)).map(t => t.id)), moved = new Map(is.filter(t => before.has(t.id) && JSON.stringify(before.get(t.id)) !== JSON.stringify(t)).map(t => [t.id, before.get(t.id)]));
  return made.size + moved.size ? list => list.filter(t => !made.has(t.id)).map(t => moved.get(t.id) || t) : null;
}
