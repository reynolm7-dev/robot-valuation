// app engine
// What one press did, as named actions, and who may do each (docs/platform/28-roles-design.md). The pages work out a new list of answers, tasks
// or repairs; actsFrom compares it with the one before and names the change, so what is sent says what was done and never the whole list.
// play does the actions on the lists: a demo uses it, and supabase/work.sql keeps the same rules. Who and when are never taken from an
// action. Pure functions, no DOM.
import { findingHref, findingId, issueKey } from './steps.mjs';
import { closeTask, recordRepair, reopenTask } from './work.mjs';
import { approveJob, checkJob, startJob, tickStep } from './jobs.mjs';

const LISTS = ['work', 'findings', 'fixes'];
const DETAIL = ['pri', 'steps', 'inOrder', 'tools', 'parts', 'safety', 'mins', 'check'], SET = ['owner', 'due', 'waits', ...DETAIL];
const TASK = ['key', 'title', 'action', 'href', 'source', 'issue', 'eur', 'sev', 'approval', ...SET], DROP = ['key', 'title', 'source', 'issue', 'reason'];
const FIX = ['serial', 'checks', 'what', 'note', 'at', 'key', 'l', 'labourH', 'partsEur', 'tested'], GIVEN_UP = ['steps', 'inOrder', 'tools', 'parts', 'safety', 'mins'];
const pick = (x, keys) => Object.fromEntries(keys.filter(k => x[k] !== undefined).map(k => [k, x[k]]));
const only = (keys, ok) => keys.every(k => ok.includes(k));
// The same whatever order the keys are in; nothing and undefined are one.
const text = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x) ?? '';
const changed = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => text(a[k]) !== text(b[k]));
const closed = x => x.answer === 'wrong' || !!x.left;
const lost = (what, keys) => { throw new Error(`This change to ${what} can’t be named (${keys.join(', ')}), so nothing was saved. Reload the page and try again.`); };

// ---- From a change to its actions --------------------------------------------------------------------------------------
// was, now: { work, findings, fixes }. earlier: a Map of an entry's id to its version before the last change, so that taking a press back
// is known as that.
export function actsFrom(was, now, earlier = new Map()) {
  const acts = [], fixed = (now.fixes || []).filter(f => !(was.fixes || []).some(x => x.id === f.id));
  for (const list of LISTS) {
    const old = new Map((was[list] || []).map(x => [x.id, x])), here = new Set((now[list] || []).map(x => x.id)), put = (id, act) => acts.push({ ...act, in: list, id });
    let made = 0;
    for (const x of [...(now[list] || [])].reverse()) {   // the oldest first, as they were added
      const o = old.get(x.id), ch = o ? changed(o, x) : [];
      if (o && !ch.length) continue;
      if (o && earlier.has(x.id) && text(earlier.get(x.id)) === text(x)) { put(x.id, { do: 'back' }); continue; }
      if (!o) made++;
      if (list === 'work') for (const a of o ? taskActs(o, x, ch, fixed) : newTask(x)) put(x.id, a);
      else if (list === 'findings') for (const a of answerActs(o, x, ch)) put(x.id, a);
      else if (o) lost('a repair', ch);
      else put(x.id, { do: 'repair', ...pick(x, FIX) });
    }
    // An entry that went because the list is kept short is still kept; one taken off by a press is all that press did.
    for (const [id, o] of old) if (!here.has(id) && (o.state === 'open' || !made)) put(id, { do: list === 'findings' ? 'unsay' : 'remove' });
  }
  return acts;
}
function newTask(x) {
  if (x.state === 'dismissed') return [{ do: 'dismiss', ...pick(x, DROP) }];
  return [{ do: 'add', ...pick(x, TASK) }, ...(x.state === 'done' ? [{ do: 'done' }] : [])];
}
function taskActs(o, x, ch, fixed) {
  if (o.state === 'done' && x.state === 'open') return [{ do: 'reopen' }];
  if (o.state === 'open' && x.state === 'done') return fixed.some(f => f.checks.some(c => issueKey(`${f.serial}:${c}`) === issueKey(x.issue))) ? [] : [{ do: 'done' }];   // the repair closes it
  if (o.state === 'open' && x.state === 'open') {
    if (!o.approved && x.approved && only(ch, ['approved', 'waits'])) return [{ do: 'approve' }];
    const texts = t => text((t.steps || []).map(s => s.t)), k = (x.steps || []).findIndex((s, j) => !!s.ok !== !!o.steps?.[j]?.ok);
    if (k >= 0 && texts(o) === texts(x) && only(ch, ['steps', 'started', 'owner'])) return [{ do: 'tick', k, on: !!x.steps[k].ok }];
    if (!o.started && x.started && only(ch, ['started', 'owner'])) return [{ do: 'start' }];
    if (only(ch, SET)) return [{ do: 'set', set: Object.fromEntries(ch.map(c => [c, x[c] ?? null])) }];
  }
  if (o.state === 'done' && x.state === 'done') {
    if (x.missed && only(ch, ['missed', 'unchecked', 'checked'])) return [{ do: 'verdict', v: x.missed }];
    if (x.checked && only(ch, ['checked', 'unchecked'])) return [x.checked.read ? { do: 'verdict', v: 'fixed', at: x.checked.at } : { do: 'check' }];
    if (x.trimmed && only(ch, ['trimmed', ...GIVEN_UP])) return [{ do: 'trim' }];
  }
  return lost('a task', ch);
}
function answerActs(o, x, ch) {
  const problem = o ? {} : { problem: pick(x, ['robot', 'check', 'from']) }, snap = !o || ch.includes('snap') ? { snap: x.snap } : {}, more = { ...problem, ...snap }, has = k => ch.includes(k);
  const say = !o ? Object.keys(x).filter(k => !['id', 'robot', 'check', 'from', 'snap'].includes(k)) : ch.filter(k => k !== 'snap');
  if (only(say, ['answer', 'cause', 'by', 'at', 'left']) && x.answer && (!o || has('answer') || has('at')) && !x.left) return [{ do: 'answer', answer: x.answer, cause: x.cause || '', ...more }];
  if (only(say, ['left']) && x.left) return [{ do: 'leave', why: x.left.why, ...more }];
  if (o && closed(o) && !closed(x) && only(say, ['left', 'answer', 'cause', 'by', 'at'])) return [{ do: 'open', ...more }];
  if (only(say, ['worth']) && x.worth) return [{ do: 'worth', eur: x.worth.eur, how: x.worth.how, ...more }];
  if (only(say, ['credit']) && x.credit) return [{ do: 'credit', share: x.credit.share, ...more }];
  if (say.length && only(say, ['same'])) return [{ do: 'same', other: x.same || null, ...more }];
  if (o && !say.length) return [{ do: 'snap', ...more }];
  return lost('an answer', say);
}

// ---- The actions, and who may do each ------------------------------------------------------------------------------------
// who: { me, role, limit (euro, a manager's; null for none), now }. Throws, having changed nothing, when a role may not. Returns the new lists.
export function play(lists, acts, who) {
  if (!['owner', 'manager', 'technician'].includes(who.role)) throw new Error('your role on this site can look but not change anything');
  return acts.reduce((s, a) => ({ ...s, ...(a.in === 'work' ? { work: onTask(s, a, who) } : a.in === 'findings' ? { findings: onAnswer(s.findings || [], a, who, s.work || []) } : onRepair(s, a, who)) }), lists);
}
const boss = who => who.role !== 'technician', isMe = (name, who) => !!name && String(name).trim().toLowerCase() === who.me.toLowerCase();
const need = (who, why) => { if (!boss(who)) throw new Error(why); };
const NOT_ONE = 'only an owner or a manager can say a problem is not one, or leave it as it is', CHANGE = 'only an owner or a manager can change that on a task';
// Whether a task is work on a problem, which someone has to approve, and not only a to-do.
export const isRepair = t => t.source === 'halberd' || !!t.approval || !!findingHref(t.issue);
// A yes: an owner's always, a manager's up to their limit. An amount that isn't known is not nought.
function yes(who, eur) {
  need(who, `approving a repair for someone else needs an owner or a manager. To take it on yourself, give yourself (${who.me}) as its owner on its finding’s page`);
  if (who.role !== 'manager' || who.limit == null) return;
  if (typeof eur !== 'number') throw new Error(`give the cost of this repair: without it, it can not be checked against your limit of ${who.limit} euro. An owner can approve it without one`);
  if (Math.abs(eur) > who.limit) throw new Error(`this is over your limit of ${who.limit} euro: an owner can approve it`);
}
const find = (list, a) => list.find(x => x.id === a.id) || (() => { throw new Error('that is no longer on the list'); })();

function onTask(s, a, who) {
  const l = s.work || [], by = { by: who.me, now: who.now }, stamp = { by: who.me, at: who.now };
  if (a.do === 'add' || a.do === 'dismiss') {
    if (l.some(x => x.id === a.id)) throw new Error('that is already on the list');
    if (a.do === 'dismiss') return [{ id: a.id, ...pick(a, DROP), ...stamp, state: 'dismissed', closedAt: who.now }, ...l];
    const t = { id: a.id, ...pick(a, TASK), ...stamp, state: 'open' };
    if (isRepair(t) && !(isMe(t.owner, who) && !boss(who))) yes(who, t.eur);   // one added as waiting too: its problem would read as approved
    return [t, ...l];
  }
  const t = find(l, a), mine = !isRepair(t) || isMe(t.owner, who), change = fn => l.map(x => x === t ? fn(x) : x);
  if (a.do === 'approve') { need(who, 'only an owner or a manager can approve a job'); yes(who, t.eur ?? (isRepair(t) ? undefined : 0)); return approveJob(l, a.id, by); }
  if (a.do === 'start') return startJob(l, a.id, by);
  if (a.do === 'tick') return tickStep(l, a.id, a.k, by, a.on);
  if (a.do === 'done') { if (t.state !== 'open') throw new Error('This task is closed.'); return closeTask(l, a.id, by); }
  if (a.do === 'check') return checkJob(l, a.id, by);
  if (a.do === 'reopen') return reopenTask(l, a.id, by) || (() => { throw new Error('that can not be opened again: it is open, or its problem has an open task'); })();
  if (a.do === 'verdict') {
    if (t.state !== 'done' || !(t.unchecked || t.checked?.read) || !['fixed', 'still', 'followed'].includes(a.v)) throw new Error('nothing waits to be checked on this task');
    return change(({ unchecked, checked, ...rest }) => a.v === 'fixed' ? { ...rest, checked: { at: Math.min(a.at ?? who.now, who.now), by: 'Halberd', read: true } } : { ...rest, missed: a.v });
  }
  if (a.do === 'trim') { if (t.state !== 'done') throw new Error(CHANGE); return change(x => ({ ...Object.fromEntries(Object.entries(x).filter(([k]) => !GIVEN_UP.includes(k))), trimmed: true })); }
  if (a.do === 'remove') { if (!boss(who) && !(t.state === 'dismissed' ? isMe(t.by, who) : mine && t.state === 'open')) need(who, 'only an owner or a manager can take that back'); return l.filter(x => x !== t); }
  if (a.do === 'set') {
    if (t.state !== 'open') throw new Error('This task is closed.');
    if (!only(Object.keys(a.set), SET)) throw new Error(CHANGE);
    const own = 'owner' in a.set ? isMe(a.set.owner, who) : isMe(t.owner, who);   // theirs, or nobody's and they take it
    if (!boss(who) && isRepair(t) && !(own && (mine || !t.owner))) throw new Error(CHANGE);
    if ('waits' in a.set && (!a.set.waits || t.approved || t.started)) throw new Error('approve the job instead');
    return change(x => { const out = { ...x, ...a.set }; for (const k of Object.keys(a.set)) if (out[k] == null) delete out[k]; return out; });
  }
  throw new Error(`no such action on a task: ${a.do}`);
}

// A kept copy can't bring an approval of its own: one that no task holds, and that wasn't there before, is left out.
function known({ approved, ...snap }, old, work) {
  return approved && (text(old.snap?.approved) === text(approved) || work.some(t => t.at === approved.at && t.by === approved.by)) ? { ...snap, approved } : snap;
}
function onAnswer(l, a, who, work) {
  const stamp = { by: who.me, at: who.now }, old = l.find(x => x.id === a.id);
  if (!old && !a.problem) throw new Error('that is no longer on the list');
  const o = old || { id: a.id, ...pick(a.problem, ['robot', 'check', 'from']) }, shut = closed(o), rest = l.filter(x => x !== old);
  if (!old && a.id !== findingId(o.robot, o.check, o.from)) throw new Error('that is not the problem it says it is');
  // A new entry on days a closed one covers would open that again (ledger.mjs takes whichever it meets first).
  if (!old && l.some(x => closed(x) && x.robot === o.robot && x.check === o.check && (x.snap?.last ?? x.from) >= o.from - 86400 && x.from <= (a.snap?.last ?? o.from))) need(who, NOT_ONE);
  if (a.do === 'unsay') { if (!isMe(o.by, who) || shut) need(who, 'only an owner or a manager can take that back'); return rest; }
  if (a.do === 'snap') return shut ? l : l.map(x => x === old ? { ...x, snap: known(a.snap, x, work) } : x);   // a closed problem keeps the readings it was closed on
  let out;
  if (a.do === 'answer') { if (!['right', 'partly', 'wrong'].includes(a.answer)) throw new Error('say whether it is a problem'); if (shut || a.answer === 'wrong') need(who, NOT_ONE);
    const { left, ...x } = o; out = { ...x, answer: a.answer, cause: a.cause, ...stamp }; }
  else if (a.do === 'leave') { need(who, NOT_ONE); out = { ...o, left: { why: a.why, ...stamp } }; }
  else if (a.do === 'open') { need(who, 'only an owner or a manager can open that again'); const { left, ...x } = o; out = x; if (x.answer === 'wrong') for (const k of ['answer', 'cause', 'by', 'at']) delete out[k]; }
  else { if (shut) need(who, NOT_ONE);
    if (a.do === 'worth') out = { ...o, worth: { eur: a.eur, how: a.how, ...stamp } };
    else if (a.do === 'credit') out = { ...o, credit: { share: a.share, ...stamp } };
    else if (a.do === 'same') { out = { ...o, same: a.other }; if (!a.other) delete out.same; }
    else throw new Error(`no such action on an answer: ${a.do}`); }
  if (a.snap) out.snap = known(a.snap, o, work);
  return [out, ...rest];
}

function onRepair(s, a, who) {
  const l = s.fixes || [];
  if (a.do === 'repair') {
    const next = recordRepair({ work: s.work || [], fixes: l }, pick(a, FIX), { by: who.me, now: who.now });
    if (l.some(x => x.id === next.fixes[0].id)) throw new Error('that repair is already written down');
    return next;
  }
  const x = find(l, a);
  if (a.do !== 'remove') throw new Error(`no such action on a repair: ${a.do}`);
  if (!isMe(x.by, who)) need(who, 'only an owner or a manager can take that back');
  return { fixes: l.filter(y => y !== x) };
}
