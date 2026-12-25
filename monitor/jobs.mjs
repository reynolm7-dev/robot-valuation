// app engine
// A task as a job (doc 26, U3): its stage follows from facts recorded on it, so a stage can't claim what nobody recorded.
//   New (added and waiting for approval), Approved, Assigned (it has an owner), In progress (someone started it, or ticked
//   a step), Awaiting verification (reported done, and not settled), Did not hold (the readings still show it, or another
//   repair followed), Completed (the readings held, a person checked it, or no check was asked for).
// Start is optional: an approved job can go straight to done, and no start time is made up for it.
// A task may carry: waits (needs approval), approved, started and checked ({ at, by }), check (someone is to check it),
// unchecked (done, not yet settled), missed ('still' or 'followed'), trimmed (details given up), pri (1 high, 3 low), steps [{ t, ok }], inOrder, tools, parts, safety, mins.
// Tasks saved before this have none of these and keep their meaning: open stays open, done is done, and one about a finding reads Done, not Completed.
// Also here: the filter on Tasks, which lives in the address. Pure functions, no DOM.
import { findingHref, issueKey, areaOf } from './steps.mjs';

export const STAGES = [['new', 'New'], ['approved', 'Approved'], ['assigned', 'Assigned'], ['progress', 'In progress'], ['verify', 'Awaiting verification'], ['missed', 'Did not hold'], ['done', 'Completed']];
const LABEL = Object.fromEntries(STAGES);
// The details of all jobs together stay under this: the site settings hold 64,000 bytes for everything.
export const JOBS_BYTES = 12_000;
const DETAIL = ['pri', 'steps', 'inOrder', 'tools', 'parts', 'safety', 'mins', 'check'];
const GIVEN_UP = ['steps', 'inOrder', 'tools', 'parts', 'safety', 'mins'];   // what a finished job can give up to make room
const detailBytes = list => new TextEncoder().encode(JSON.stringify(list.map(t => DETAIL.map(k => t[k])))).length;
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Who approved a task. Adding one or approving a suggestion is that yes; only a task added as waiting (waits) has none until
// someone presses Approve.
export const approvalOf = t => t.approved || (t.waits ? null : { at: t.at, by: t.by });
// verdict: what the findings record says about the repair the task was closed for (verdictOf), or null when nothing is read.
// What has been saved (checked, missed) stands, whatever is read now; only an unsettled task follows the verdict.
export function stageOf(t, verdict = null) {
  if (t.state === 'done') {
    if (t.checked) return 'done';
    if (t.missed || (t.unchecked && missedBy(verdict))) return 'missed';
    return t.unchecked && verdict !== 'fixed' ? 'verify' : 'done';   // a task from before jobs stays done
  }
  return !approvalOf(t) ? 'new' : t.started ? 'progress' : t.owner ? 'assigned' : 'approved';
}
// The stage in words. A task about a finding, saved before jobs, was never asked whether its repair held: it is only Done.
export const stageLabel = (t, verdict = null) => { const s = stageOf(t, verdict); return s === 'done' && t.issue && !t.checked && !t.unchecked ? 'Done' : LABEL[s]; };
const missedBy = v => v === 'still' || v === 'followed';
const subjectOf = issue => issue.slice(0, issue.lastIndexOf(':'));
// since: where the loaded readings start, as a time or a function of the robot's id.
const startOf = (since, t) => typeof since === 'function' ? since(subjectOf(t.issue || '')) : since;
// How a finished task stands, in words. Empty when nothing was checked and no check was asked for. What was settled from
// the readings stays said once they are no longer loaded, and says that they are gone.
export function stageNote(t, verdict = null, { since = null } = {}) {
  const first = startOf(since, t), gone = t.state === 'done' && !!first && t.closedAt < first;
  const kept = s => gone ? `${s}. Those readings are no longer loaded` : s;
  if (t.missed) return t.missed === 'followed' ? 'Followed by another repair' : kept('Did not hold: the readings still showed it');
  if (t.checked) return t.checked.read ? kept('The readings held') : `Checked by ${t.checked.by || 'someone'}`;
  if (t.state !== 'done' || !t.unchecked) return '';
  if (verdict === 'followed') return 'Followed by another repair';
  if (verdict === 'still') return 'The readings still show it';
  if (verdict === 'unsure') return 'Not known if it held';
  if (verdict === 'fixed') return 'The readings held';
  if (!byReadings(t)) return 'Waiting for someone to check it';
  if (gone) return 'The readings from then are no longer loaded';
  return verdict === 'unknown' ? 'The readings can\'t tell whether it held' : 'Halberd checks it from the readings';
}
// A task about a problem Halberd found is checked by the readings; any other by a person.
export const byReadings = t => !!findingHref(t.issue);

const KNOWN = ['new', 'confirmed', 'approved', 'checking', 'fixed', 'still', 'back', 'gone', 'left', 'wrong'];   // the record's states, but unsure
const HOUR = 3600, DAY = 86400, BASE_DAYS = 3;   // fixes.mjs takes its normal from the first 3 days of readings it is given
// The finding that holds the repair this task was closed for, and that repair. A task closed as its repair was written
// down has no entry of its own: it is the repair recorded in that hour.
function repairOf(t, findings) {
  const mine = findings.filter(f => issueKey(`${f.subject}:${f.check}`) === issueKey(t.issue)).sort((a, b) => b.from - a.from);
  for (const is of [r => r.task === t.id, r => Math.abs(r.at - t.closedAt) < HOUR]) for (const f of mine) {
    const r = f.repairs?.find(is); if (r) return { f, r };
  }
  return null;
}
// What the findings record (ledger.mjs) says about that repair. There is one rule for whether a repair held, and it is the
// record's: 'fixed' is its finding standing as fixed, on readings that still hold the normal days from before the problem.
// 'followed': a later repair was recorded, so this one is not what held. 'unknown': the record can't tell.
export const verdictOf = (t, findings = [], opts = {}) => judge(t, findings, opts).v;
const FULL = 48;   // the running hours of the record's whole check of a signal (fixes.mjs); it first answers at 24
// stopsSince: from when stops are loaded with their signs. back: the problem came back. final: the check is complete.
function judge(t, findings, { since = null, stopsSince = null }) {
  const got = t.issue && repairOf(t, findings);
  if (!got) return { v: null };
  const { f, r } = got, last = Math.abs(f.repairs.at(-1).at - r.at) < HOUR, stops = f.check === 'Safety stops';
  if (last && (f.returned || f.state === 'back')) return { v: 'still', f, back: true };
  // The hours right after the repair, and a stop's signs, must still be loaded.
  const first = startOf(since, t), from = Math.max(first || 0, (stops && stopsSince) || 0);
  if (from && Math.min(t.closedAt, r.at) < from) return { v: null };
  if (!last) return { v: 'followed', f };
  const x = f.result, final = !x || (x.need === 0 && (f.kind !== 'arm' || (stops && !!f.cause) || !x.checks?.length || x.ran >= FULL));
  return { v: said(f, first), f, final };
}
// The record's words, on the last repair by its own result, whatever has been said or approved about the finding since.
// Can't tell comes first and is never a failure; so is a state this rule does not know.
function said(f, first) {
  if (f.unsure || f.state === 'unsure' || !KNOWN.includes(f.state)) return 'unsure';
  const result = f.steps.checked?.status;
  if (f.back || f.state === 'still' || result === 'still' || result === 'better') return 'still';
  if (f.state === 'checking' || f.result?.status === 'checking') return 'checking';
  const normal = !f.cut && (!first || f.from >= first + BASE_DAYS * DAY);
  return (result === 'fixed' || f.state === 'fixed') && normal ? 'fixed' : 'unknown';
}
// Writes onto a finished task how its repair came out, so it stays said once the readings are gone: only once the record's
// check is complete, or the problem has come back. After that only "held" can change, to "did not hold", when the problem
// comes back; nothing else the record says later undoes it. Gives back the same list when there is nothing to write.
export function keepVerdicts(items, findings, opts = {}) {
  let changed = false;
  const out = items.map(t => {
    if (t.state !== 'done' || !(t.unchecked || t.checked?.read)) return t;
    const { v, f, back, final } = judge(t, findings, opts);
    // Back, and repaired again before anyone saved: the later repair hides the return, but the problem was seen after this one's check.
    if (t.checked ? !(back || (v === 'followed' && f.last > t.checked.at)) : !(back || v === 'followed' || (final && (v === 'still' || v === 'fixed')))) return t;
    const { unchecked, checked, ...rest } = t; changed = true;
    return v === 'fixed' ? { ...rest, checked: { at: f.steps.checked?.at ?? t.closedAt, by: 'Halberd', read: true } } : { ...rest, missed: v };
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
// Saves what a form holds on an open task. What the form doesn't hold is left as it is; each old tick goes to one step of
// the same words, in order. Over the room, the oldest finished jobs give up their details; a smaller list is never refused.
export function setDetail(items, id, input) {
  let next = change(items, id, t => {
    openOnly(t);
    const d = detailOf(input), out = { ...t };
    for (const k of DETAIL) if (k in input) { delete out[k]; if (k in d) out[k] = d[k]; }
    if (out.steps && d.steps) { const old = [...(t.steps || [])];
      out.steps = d.steps.map(s => { const i = old.findIndex(x => x.t === s.t); return i >= 0 && old.splice(i, 1)[0].ok ? { ...s, ok: true } : s; }); }
    if ('owner' in input) out.owner = clean(input.owner, 80);
    if ('due' in input) out.due = /^\d{4}-\d{2}-\d{2}$/.test(input.due) ? input.due : '';
    if (input.waits && !t.approved && !t.started) out.waits = true;
    return out;
  });
  const over = () => detailBytes(next) > JOBS_BYTES && detailBytes(next) > detailBytes(items);
  // Settled jobs first, then those still waiting; oldest first.
  const finished = next.filter(t => t.state === 'done' && GIVEN_UP.some(k => k in t)).sort((a, b) => !!a.unchecked - !!b.unchecked || a.closedAt - b.closedAt);
  for (const t of finished) {
    if (!over()) break;
    const out = { ...t, trimmed: true }; for (const k of GIVEN_UP) delete out[k];
    next = next.map(i => i.id === t.id ? out : i);
  }
  if (over()) throw new Error('There is no room for more detail. Make this shorter, or finish another job that has a checklist first.');
  return next;
}

// ---- The filter on Tasks ---------------------------------------------------------------------------------------------
export const FILTERS = {
  from: { label: 'From', all: 'Everything', options: [['robots', 'Robots and machines'], ['service', 'Service'], ['orders', 'Orders and lines'], ['rules', 'Rules'], ['george', 'George'], ['areas', 'Other pages'], ['people', 'Added by people']] },
  urgency: { label: 'Urgency', all: 'Any', options: [['now', 'Act now'], ['soon', 'Soon'], ['later', 'Later']] },
  who: { label: 'Person', all: 'Anyone', options: [['-', 'Nobody yet']] },   // the names are the page's to add
  stage: { label: 'Stage', all: 'Any', options: STAGES },
};
const fromTask = t => areaOf(t.issue) ? FROM[areaOf(t.issue)] || 'areas' : /:service$/i.test(t.issue || '') ? 'service' : /^(order|line):/.test(t.issue || '') || /^#\/(job|production)/.test(t.href || '') ? 'orders'
  : /^rule:/.test(t.issue || '') ? 'rules' : t.issue ? 'robots' : t.source === 'halberd' ? 'george' : 'people';
const FROM = { check: 'robots', service: 'service', order: 'orders', line: 'orders', orders: 'orders', rule: 'rules', george: 'george' };
// x: an item of the inbox (inbox.mjs), or a task. Returns what the filter is asked about it.
export function filterKeys(x, { now, verdict = null } = {}) {
  if (!x.state) {   // an item
    const t = x.task;
    return { from: FROM[x.source] || (areaOf(x.id) && 'areas') || (t ? fromTask(t) : 'people'), urgency: x.sev === 'crit' ? 'now' : x.sev === 'warn' || x.sev === 'attn' ? 'soon' : 'later',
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
