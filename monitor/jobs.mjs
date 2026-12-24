// app engine
// A task as a job (doc 26, U3): its stage follows from facts recorded on it, so a stage can't claim what nobody recorded.
//   New (added and waiting for approval), Approved, Assigned (it has an owner), In progress (someone started it, or ticked
//   a step), Awaiting verification (reported done, and not settled), Completed (the readings held, a person checked it, or
//   no check was asked for).
// A task may carry: waits (needs approval), approved, started and checked ({ at, by }), check (someone is to check it),
// unchecked (done, not yet settled), pri (1 high, 3 low), steps [{ t, ok }], inOrder, tools, parts, safety, mins.
// Tasks saved before this have none of these and keep their meaning: open stays open, done is Completed.
// Also here: the filter on Tasks, which lives in the address. Pure functions, no DOM.
import { findingHref, issueKey } from './steps.mjs';

export const STAGES = [['new', 'New'], ['approved', 'Approved'], ['assigned', 'Assigned'], ['progress', 'In progress'], ['verify', 'Awaiting verification'], ['done', 'Completed']];
// The whole list of tasks, with its details, stays under this: the site settings hold 64,000 bytes for everything.
export const JOBS_BYTES = 30_000;
const DETAIL = ['pri', 'steps', 'inOrder', 'tools', 'parts', 'safety', 'mins', 'check'];
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Who approved a task. Adding one or approving a suggestion is that yes; only a task added as waiting (waits) has none until
// someone presses Approve.
export const approvalOf = t => t.approved || (t.waits ? null : { at: t.at, by: t.by });
// verdict: what the readings say about a repair ('checking', 'fixed' or 'still'), or null when nothing is read.
export function stageOf(t, verdict = null) {
  if (t.state === 'done') return !t.checked && t.unchecked && verdict !== 'fixed' ? 'verify' : 'done';
  return !approvalOf(t) ? 'new' : t.started ? 'progress' : t.owner ? 'assigned' : 'approved';
}
// How a finished task stands, in words. Empty when nothing was checked and no check was asked for.
export function stageNote(t, verdict = null, { since = null } = {}) {
  if (t.checked?.read) return 'The readings held';
  if (t.checked) return `Checked by ${t.checked.by || 'someone'}`;
  if (t.state !== 'done') return '';
  if (verdict === 'fixed') return 'The readings held';
  if (!t.unchecked) return '';
  if (verdict === 'still') return 'The readings still show it';
  if (!byReadings(t)) return 'Waiting for someone to check it';
  return since && t.closedAt < since ? 'The readings from then are no longer loaded' : 'Halberd checks it from the readings';
}
// A task about a problem Halberd found is checked by the readings; any other by a person.
export const byReadings = t => !!findingHref(t.issue);
// What the findings record (ledger.mjs) says about the repair this task was closed for: the problem of its check that had
// begun by then. since: where the loaded readings start (a real site loads only its latest weeks); a repair from before
// that can't be judged from them.
export function verdictOf(t, findings = [], { since = null } = {}) {
  if (!t.issue || (since && t.closedAt < since)) return null;
  const f = findings.filter(x => issueKey(`${x.subject}:${x.check}`) === issueKey(t.issue) && x.from <= t.closedAt).sort((a, b) => b.from - a.from)[0];
  const status = f?.steps.checked?.status || (f?.state === 'checking' ? 'checking' : null);
  return status === 'better' ? 'still' : status;
}
// Writes onto each task the readings have completed that they held, so it stays completed once those readings are no
// longer loaded. Gives back the same list when there is nothing to add; the caller saves it with its own next change.
export function keepVerdicts(items, findings, opts = {}) {
  let changed = false;
  const out = items.map(t => {
    if (t.state !== 'done' || !t.unchecked || verdictOf(t, findings, opts) !== 'fixed') return t;
    const { unchecked, ...rest } = t; changed = true;
    const f = findings.filter(x => issueKey(`${x.subject}:${x.check}`) === issueKey(t.issue) && x.from <= t.closedAt).sort((a, b) => b.from - a.from)[0];
    return { ...rest, checked: { at: f.steps.checked?.at ?? t.closedAt, by: 'Halberd', read: true } };
  });
  return changed ? out : items;
}

// ---- The moves. Each records one fact and refuses to skip the one before it ------------------------------------------
function change(items, id, fn) {
  const t = items.find(i => i.id === id);
  if (!t) throw new Error('That task is no longer on the list.');
  return items.map(i => i === t ? fn(t) : i);
}
const openOnly = t => { if (t.state !== 'open') throw new Error('This task is closed.'); };
const stamp = ({ by, now }) => ({ at: now, by: clean(by, 80) });

export const approveJob = (items, id, by) => change(items, id, t => {
  openOnly(t); if (approvalOf(t)) throw new Error('This job is already approved.');
  const { waits, ...rest } = t; return { ...rest, approved: stamp(by) };
});
export const assignJob = (items, id, owner) => change(items, id, t => { openOnly(t); return { ...t, owner: clean(owner, 80) }; });
export const startJob = (items, id, by) => change(items, id, t => {
  openOnly(t); if (!approvalOf(t)) throw new Error('Approve the job before starting it.');
  if (t.started) throw new Error('This job is already started.');
  return { ...t, started: stamp(by), owner: t.owner || clean(by.by, 80) };
});
export const checkJob = (items, id, by) => change(items, id, t => {
  if (t.state !== 'done') throw new Error('This job has not been marked done.');
  if (!t.unchecked) throw new Error('Nothing waits to be checked on this task.');
  const { unchecked, ...rest } = t; return { ...rest, checked: stamp(by) };
});
export const stepsLeft = t => (t.steps || []).filter(s => !s.ok).length;
// Ticks step k (or takes the tick back). When the job says its steps go in order, a step waits for the one before it.
export const tickStep = (items, id, k, by, on = true) => change(items, id, t => {
  openOnly(t); if (!approvalOf(t)) throw new Error('Approve the job before starting it.');
  if (!t.steps?.[k]) throw new Error('That step is no longer on the job.');
  if (t.inOrder) {
    const first = on && t.steps.slice(0, k).find(s => !s.ok);
    if (first) throw new Error(`Tick "${first.t}" first.`);
    if (!on && t.steps.slice(k + 1).some(s => s.ok)) throw new Error('Take back the later steps first.');
  }
  const steps = t.steps.map((s, j) => j !== k ? s : on ? { t: s.t, ok: true } : { t: s.t });
  return { ...t, steps, ...(on && !t.started && { started: stamp(by), owner: t.owner || clean(by.by, 80) }) };
});

// ---- The details of a job --------------------------------------------------------------------------------------------
// From what a form holds to what is stored: bounded, and nothing for what was left empty.
export function detailOf(input = {}) {
  const out = {}, steps = String(input.steps ?? '').split('\n').map(s => clean(s, 80)).filter(Boolean).slice(0, 12).map(t => ({ t }));
  if (+input.pri === 1 || +input.pri === 3) out.pri = +input.pri;
  if (steps.length) out.steps = steps;
  if (input.inOrder) out.inOrder = true;
  for (const [k, n] of [['tools', 120], ['parts', 120], ['safety', 160]]) { const v = clean(input[k], n); if (v) out[k] = v; }
  if (String(input.mins ?? '').trim()) {
    const m = Number(input.mins); if (!Number.isInteger(m) || m < 1 || m > 100_000) throw new Error('Give the expected time in whole minutes.');
    out.mins = m;
  }
  if (input.check) out.check = true;
  return out;
}
// Saves what a form holds on an open task. What the form doesn't hold is left as it is; a tick stays with its step.
export function setDetail(items, id, input) {
  const next = change(items, id, t => {
    openOnly(t);
    const d = detailOf(input), out = { ...t };
    for (const k of DETAIL) if (k in input) { delete out[k]; if (k in d) out[k] = d[k]; }
    if (out.steps && d.steps) out.steps = d.steps.map(s => t.steps?.some(x => x.ok && x.t === s.t) ? { ...s, ok: true } : s);
    if ('owner' in input) out.owner = clean(input.owner, 80);
    if ('due' in input) out.due = /^\d{4}-\d{2}-\d{2}$/.test(input.due) ? input.due : '';
    if (input.waits && !t.approved && !t.started) out.waits = true;
    return out;
  });
  const t = next.find(i => i.id === id);
  if (DETAIL.some(k => k in t) && JSON.stringify(next).length > JOBS_BYTES) throw new Error('There is no room for more detail. Make it shorter, or close some jobs first.');
  return next;
}

// ---- The filter on Tasks ---------------------------------------------------------------------------------------------
export const FILTERS = {
  from: { label: 'From', all: 'Everything', options: [['robots', 'Robots and machines'], ['service', 'Service'], ['orders', 'Orders and lines'], ['rules', 'Rules'], ['george', 'George'], ['people', 'Added by people']] },
  urgency: { label: 'Urgency', all: 'Any', options: [['now', 'Act now'], ['soon', 'Soon'], ['later', 'Later']] },
  who: { label: 'Person', all: 'Anyone', options: [['-', 'Nobody yet']] },   // the names are the page's to add
  stage: { label: 'Stage', all: 'Any', options: STAGES },
};
const fromTask = t => /:service$/i.test(t.issue || '') ? 'service' : /^(order|line):/.test(t.issue || '') || /^#\/(job|production)/.test(t.href || '') ? 'orders'
  : /^rule:/.test(t.issue || '') ? 'rules' : t.issue ? 'robots' : t.source === 'halberd' ? 'george' : 'people';
const FROM = { check: 'robots', service: 'service', order: 'orders', line: 'orders', rule: 'rules', george: 'george' };
// x: an item of the inbox (inbox.mjs), or a task. Returns what the filter is asked about it.
export function filterKeys(x, { now, verdict = null } = {}) {
  if (!x.state) {   // an item
    const t = x.task;
    return { from: FROM[x.source] || (t ? fromTask(t) : 'people'), urgency: x.sev === 'crit' ? 'now' : x.sev === 'warn' || x.sev === 'attn' ? 'soon' : 'later',
      who: t?.owner || x.owner || '', stage: t ? stageOf(t) : x.checking ? 'verify' : 'new' };
  }
  const late = x.state === 'open' && !!x.due && Date.parse(`${x.due}T23:59:59`) < now * 1000;
  return { from: fromTask(x), urgency: x.pri === 1 || x.sev === 'crit' || late ? 'now' : x.pri === 3 ? 'later' : 'soon', who: x.owner || '', stage: stageOf(x, verdict) };
}
export function parseFilter(hash) {
  const q = new URLSearchParams(String(hash).split('?')[1] || ''), out = {};
  for (const [k, f] of Object.entries(FILTERS)) { const v = q.get(k); if (v && (k === 'who' || f.options.some(o => o[0] === v))) out[k] = v.slice(0, 80); }
  return out;
}
export function filterQuery(f) { const q = new URLSearchParams(Object.keys(FILTERS).filter(k => f[k]).map(k => [k, f[k]])).toString(); return q ? `?${q}` : ''; }
export const passes = (keys, f) => Object.keys(FILTERS).every(k => !f[k] || (k === 'who' && f[k] === '-' ? !keys.who : keys[k] === f[k]));
