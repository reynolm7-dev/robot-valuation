// Factory notes: what people on the site know that the data can't show. Three kinds: goals and targets, known problems,
// and decisions with the reason for them. Halberd reads them to compare figures with goals, to mark findings that are
// already known, and to quote them in answers. Notes are written by people and never sent to a machine.
//
// A note: { id, kind, text, subject, by, at, source, ...fields for its kind }
//   subject: 'site', 'robot:<id>' or 'line:<id>'. at: seconds. source: 'person' or 'demo'.
//   goal:     metric (an id in METRIC_DEFS), target (number), per ('day' | 'week')
//   problem:  status ('open' | 'closed'), closedAt, closedBy
//   decision: why, until ('YYYY-MM-DD' or '', the date it should be looked at again)
import { METRIC_DEFS } from './metrics.mjs';

export const KINDS = {
  goal: { label: 'Goal', plural: 'Goals and targets' },
  problem: { label: 'Known problem', plural: 'Known problems' },
  decision: { label: 'Decision', plural: 'Decisions and why' },
};
// Metrics where a smaller figure is the better one, so a goal on them is met at or below the target.
export const LOWER_BETTER = new Set(['downtime', 'faultTime', 'maintenanceTime', 'failures', 'mttr', 'cycleTime', 'energy', 'energyPerUnit',
  'safetyEvents', 'capex', 'opex', 'maintenanceCost', 'energyCost', 'costPerHour', 'costPerCycle', 'costPerUnit', 'lostProduction', 'payback', 'tco']);

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const DATE = /^\d{4}-\d{2}-\d{2}$/, SUBJECT = /^(site|robot:.+|line:.+)$/;

// What is wrong with a note, as sentences a person can act on. An empty list means the note is valid.
export function validFact(n) {
  const out = [];
  if (!n || !KINDS[n.kind]) return ['Choose what kind of note this is: a goal, a known problem or a decision.'];
  if (!clean(n.text, 300)) out.push('Write the note first.');
  if (!SUBJECT.test(String(n.subject || ''))) out.push('Say what the note is about: the site, a robot or a line.');
  if (n.kind === 'goal') {
    if (!METRIC_DEFS[n.metric]) out.push('Choose the figure this goal is about.');
    if (typeof n.target !== 'number' || !Number.isFinite(n.target)) out.push('Give the target as a number.');
    if (!['day', 'week'].includes(n.per)) out.push('Say whether the target is per day or per week.');
  }
  if (n.kind === 'problem' && !['open', 'closed'].includes(n.status)) out.push('A known problem is either open or closed.');
  if (n.kind === 'decision') {
    if (!clean(n.why, 300)) out.push('Say why it was decided, so people later know whether it still holds.');
    if (n.until && !DATE.test(n.until)) out.push('Give the review date as a date.');
  }
  return out;
}

// A clean note from what someone typed. Throws with the first problem, as other site lists do.
export function makeFact(input = {}, { by, now, source = 'person' } = {}) {
  const kind = input.kind, base = { id: input.id || `f${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, kind,
    text: clean(input.text, 300), subject: clean(input.subject, 80) || 'site', by: clean(by, 80), at: now, source };
  const n = kind === 'goal' ? { ...base, metric: input.metric, target: input.target === '' || input.target == null ? NaN : Number(input.target), per: input.per || 'day' }
    : kind === 'problem' ? { ...base, status: input.status || 'open' }
    : kind === 'decision' ? { ...base, why: clean(input.why, 300), until: clean(input.until, 10) }
    : base;
  const p = validFact(n);
  if (p.length) throw new Error(p[0]);
  return n;
}

// Close or reopen a known problem. Other notes and other kinds are left as they are.
export function closeProblem(list, id, { by, now }) {
  return list.map(n => n.id === id && n.kind === 'problem' && n.status === 'open' ? { ...n, status: 'closed', closedBy: clean(by, 80), closedAt: now } : n);
}
export function reopenProblem(list, id) {
  return list.map(n => n.id === id && n.kind === 'problem' && n.status === 'closed' ? (({ closedBy, closedAt, ...rest }) => ({ ...rest, status: 'open' }))(n) : n);
}

// Figures that add up over time, so a goal "a day" on them is compared with the daily average.
export const ADDITIVE = new Set(['volume', 'failures', 'downtime', 'faultTime', 'maintenanceTime', 'runtime', 'energy', 'safetyEvents', 'lostProduction']);

// Each goal against what was measured. valueOf(goal) gives the figure for the goal's subject and period, or null when
// the data can't say. Returns [{ goal, actual, gap, state }] with state 'short', 'met' or 'none' (no data), the goals
// furthest from their target first, then the met ones, then those with no data. gap is actual minus target.
export function compareGoals(goals = [], valueOf = () => null) {
  const rank = { short: 0, met: 1, none: 2 };
  return goals.filter(g => g.kind === 'goal').map(goal => {
    const v = valueOf(goal), actual = typeof v === 'number' && Number.isFinite(v) ? v : null;
    if (actual == null) return { goal, actual: null, gap: null, state: 'none' };
    const gap = actual - goal.target, met = LOWER_BETTER.has(goal.metric) ? actual <= goal.target : actual >= goal.target;
    return { goal, actual, gap, state: met ? 'met' : 'short' };
  }).sort((a, b) => rank[a.state] - rank[b.state] || (a.state === 'short' ? Math.abs(b.gap) / (Math.abs(b.goal.target) || 1) - Math.abs(a.gap) / (Math.abs(a.goal.target) || 1) : 0));
}
