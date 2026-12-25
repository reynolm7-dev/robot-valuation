// app engine
// Approvals: what needs a person's yes, what is saved when they answer, and every decision read back from where it is already
// kept (brain/approvals.md). An approval never changes a machine or an order: it makes a task, or says a person may go ahead.
// Pure functions, no DOM.
import { nextStep } from './nextstep.mjs';
import { issueKey } from './steps.mjs';
import { approves, WORK_MAX } from './work.mjs';
import { occurrenceOf, runFor } from './occurrence.mjs';

export const LEVELS = { auto: 'Automatic', ask: 'Needs approval', never: 'Not offered' };
const AUTO = new Set(['sort', 'report', 'reminder', 'record']);
// Settings on a machine or its safety system, and commands to a machine. Nobody can approve these in Halberd.
// Read with - and _ as spaces.
const NEVER = /\b(commands?|programs?)\b|\b(machine|safety|robot|plc|speed|force)\b.*\b(settings?|limits?|zones?)\b/i;
// A spending limit for the whole factory: anything above it needs a yes, whatever kind of thing it is. It stands at nothing,
// and there is no control to change it: until there are roles nothing could enforce a limit for one person and not another.
export const RULES = { limit: 0 };
export const levelOf = (kind, { eur = null } = {}, rules = RULES) => {
  const k = String(kind || '').trim();
  if (NEVER.test(k.replace(/[-_]+/g, ' '))) return 'never';
  return AUTO.has(k) && !(eur > (rules.limit ?? 0)) ? 'auto' : 'ask';
};
// Who may answer, as every page says it. Team roles, when they are on, change it here.
export const whoCanApprove = () => 'Every member of this site can approve. Halberd has no roles yet, so it cannot hold anyone to a spending limit.';

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const ANSWERS = { yes: 'Approved', no: 'Rejected', changes: 'Changes asked' };
// The record an answer is saved as (kind `approval`): what was asked, what was said and why.
// made: what its yes or no did ("task:<id>", "finding:<id>", "purchase:<id>"), so that once that is undone it is not listed.
export function recordOf(req, { answer, why = '', made = '' }) {
  if (levelOf(req.kind, req) === 'never') throw new Error('This is not offered in Halberd. Settings and commands for a machine are changed at the machine.');
  if (!ANSWERS[answer]) throw new Error('Approve it, reject it or ask for changes.');
  const reason = clean(why, 200);
  if (answer === 'no' && !reason) throw new Error('Say why, so the next person knows.');
  if (answer === 'changes' && !reason) throw new Error('Say what should change.');
  const eur = req.eur == null || req.eur === '' || !Number.isFinite(+req.eur) ? null : +req.eur;
  return { kind: clean(req.kind, 40), title: clean(req.title, 160), subject: clean(req.subject, 100), answer, why: reason, eur, basis: clean(req.basis, 160),
    asked: clean(req.why, 300), effect: clean(req.effect, 300), ...(req.ref && { ref: clean(req.ref, 160) }), ...(made && { made: clean(made, 160) }) };
}
// The line for the activity log, which holds 120 characters.
export const noteOf = (req, { answer, why = '' }) => clean(`${ANSWERS[answer]}: ${clean(req.title, 160)}${answer !== 'yes' && clean(why, 200) ? `. ${clean(why, 200)}` : ''}`, 120);
export const subjectFor = s => /^(robot|job):[A-Za-z0-9._-]{1,60}$/.test(s || '') ? s : 'site';

export const moneyLine = (eur, basis = '') => eur == null || eur === '' || !Number.isFinite(+eur) ? 'No cost given'
  : `€${Math.round(+eur).toLocaleString('en-IE')}, ${clean(basis, 160) ? `from ${clean(basis, 160)}` : 'with no basis given'}`;

// Two entries are about the same thing when they name the same record, or carry the same title.
const same = (a, b) => (a.ref && b.ref ? issueKey(a.ref) === issueKey(b.ref) : false) || (!!a.title && a.title === b.title);
// Decisions made before about the same thing, robot or order, newest first.
export const earlierOn = (records, req, n = 3) => records.filter(r => same(r, req) || (/^(robot|job):/.test(req.subject || '') && r.subject === req.subject)).sort((a, b) => b.at - a.at).slice(0, n);

// What an item of the inbox asks of someone, when it is a yes: answer (is it real? yes approves the repair), approve, or
// again (the repair did not hold). open for a purchase request, answered on Stock. null for
// everything else.
export function asksFor(item) { const step = nextStep(item).do; if (step === 'open' && /^stock:approve:/.test(item.id)) return step; return ['answer', 'approve', 'again'].includes(step) ? step : null; }
// The record an item of the inbox is about: its problem where it has one, else its own id.
export const refOf = item => (item.suggestion?.issue || item.id).replace(/^stock:approve:/, 'purchase:');
// What the form (site/app/approval-form.js) is asked for one waiting item. f: its finding, when it is a problem Halberd found.
export function requestFor(item, f = null) {
  if (f) { const lost = f.value?.estimated?.parts;
    return { kind: 'repair', title: `${f.title}, ${f.name}`, why: `${f.fact || f.evidence}${lost > 0 ? ` About ${Math.round(lost).toLocaleString('en-IE')} parts have been lost so far, estimated from slower cycles or stops.` : ''}`, affects: [f.name, f.area].filter(Boolean), eur: null, basis: 'Not known yet. It is written down when the repair is recorded',
      effect: `${f.next} A yes makes a task for a person on Tasks.`,
      evidence: [{ text: f.evidence, href: `#/finding/${encodeURIComponent(f.id)}` }], subject: f.kind === 'arm' ? `robot:${f.subject}` : 'site', ref: `${f.subject}:${f.check}` }; }
  const [, kind, id] = /^#\/(job|robot|robots)\/([^/?]+)/.exec(item.href || '') || [];
  return { kind: 'job', title: item.name ? `${item.title}, ${item.name}` : item.title, why: item.fact || '', affects: item.name || '', eur: null, basis: '',
    effect: `${item.next ? `${item.next.replace(/\.?$/, '.')} ` : ''}A yes makes a task for a person on Tasks.`,
    evidence: item.href ? [{ text: 'See what it is based on', href: item.href }] : [], subject: id ? `${kind === 'job' ? 'job' : 'robot'}:${decodeURIComponent(id)}` : 'site', ref: refOf(item) };
}
const TYPED = 'typed when it was approved';
// The request with the cost someone typed as they approved it (asked of those with a spending limit).
export const withCost = (req, eur) => eur == null || eur === '' ? req : { ...req, eur: +eur, basis: TYPED };
// The things waiting for a yes, each once, with the request for changes that still stands on it. decided: decisions().
export function waitingFor(items, records = [], decided = records) {
  const seen = new Set(), out = [], standing = sentBack(records, decided);
  for (const item of items) {
    const asks = asksFor(item);
    if (!asks || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push({ item, asks, changes: standing.find(r => r.ref && issueKey(r.ref) === issueKey(refOf(item))) || null });
  }
  return out;
}
// Whether a later entry speaks of what a request was about: by the record it names, or else by its title.
const settles = (x, r) => x.ref && r.ref ? issueKey(x.ref) === issueKey(r.ref) : !!x.title && x.title === r.title;
// Requests sent back that still stand: nobody has approved or rejected the thing since, anywhere. One about a purchase
// stands only while Stock still has it as a draft.
export const sentBack = (records, decided = records, purchases = null) => records.filter(r => {
  if (r.answer !== 'changes') return false;
  const id = /^purchase:(.+)$/.exec(r.ref || '')?.[1];
  if (id && purchases && purchases.find(p => p.id === id)?.state !== 'draft') return false;
  return !decided.some(x => x.answer !== 'changes' && x.at >= r.at && settles(x, r)) && !records.some(x => x !== r && x.answer === 'changes' && x.at > r.at && settles(x, r));
}).sort((a, b) => b.at - a.at);

const NEAR = 600;   // one answer noted in two places is saved within this many seconds
const RECORDED = 'the parts recorded with the repair';
// Whether a record's yes or no is only the details of something kept elsewhere, which may since have been undone. Once
// the task list is full, one older than all of it may simply have been dropped from the list, so it is believed. An
// answer on a finding that was opened again was still given: only one whose finding's entry is gone was undone.
export const onlyDetails = (r, work, findings = []) => !!r.made && r.answer !== 'changes' && !findings.some(f => `finding:${f.id}` === r.made && f.stored) && !(work.length >= WORK_MAX && r.at < Math.min(...work.map(w => w.at)));
// Every decision, newest first, worked out from what really happened: the tasks a yes made, suggestions dismissed, findings
// approved, left or called no problem, and Stock's purchase requests. An approval record adds its details to the one it
// made, and is listed by itself only when nothing else keeps that answer. One decision is listed once.
export function decisions({ records = [], work = [], findings = [], purchases = [] } = {}) {
  const out = [];
  const refF = f => `${f.subject}:${f.check}`;
  const occ = ref => occurrenceOf(ref, { runs: findings, work });
  const findingOf = (ref, at) => { const mine = findings.filter(f => ref && issueKey(ref) === issueKey(refF(f)) || f.id === ref);
    return mine.length ? runFor(at, mine, occ(refF(mine[0]))) || mine[0] : null; };
  const add = d => out.push({ eur: null, basis: '', why: '', made: [], ...d });
  const titleOf = f => `${f.title}, ${f.name}`, aboutF = f => ({ kind: 'finding', id: f.id });
  for (const w of work) {
    const no = w.state === 'dismissed';
    if (!approves(w) || (no && w.source !== 'halberd')) continue;
    const f = w.issue && findingOf(w.issue, w.at);
    add({ answer: no ? 'no' : 'yes', title: f ? titleOf(f) : w.title, ref: w.issue || w.key || w.id, about: f ? aboutF(f) : no ? null : { kind: 'task', id: w.id },
      at: w.at, who: w.by, why: no ? w.reason || '' : '', kind: f ? 'repair' : 'job', made: [`task:${w.id}`], ...(w.eur != null && { eur: w.eur, basis: TYPED }) });
  }
  const tasks = [...out], near = (answer, ref, at) => tasks.some(d => d.answer === answer && issueKey(d.ref) === issueKey(ref) && Math.abs(d.at - at) <= NEAR);
  for (const f of findings) {
    const a = f.steps?.approved, ref = refF(f), base = { title: titleOf(f), ref, about: aboutF(f), kind: 'repair', made: [`finding:${f.id}`] };
    // A finding whose readings have gone keeps a copy of its approval. With no task for it, it was taken back.
    if (a && !(f.old && work.length < WORK_MAX) && !work.some(w => w.id === a.task) && !near('yes', ref, a.at)) add({ ...base, answer: 'yes', at: a.at, who: a.by });
    for (const x of [f.left, f.wrong]) if (x && !near('no', ref, x.at)) add({ ...base, answer: 'no', at: x.at, who: x.by, why: x.why });
  }
  // What was recorded as spent on a repair belongs to the approval of its own occurrence, or to none.
  // Two findings can hold one problem while its run has closed and the week's check still flags it: a repair counts once.
  const counted = new Set();
  for (const f of findings) for (const r of f.repairs || []) {
    const once = JSON.stringify([issueKey(refF(f)), r.at, r.by, r.what, r.partsEur, r.labourH]);
    if ((r.partsEur == null && r.labourH == null) || counted.has(once)) continue;
    counted.add(once);
    // A repair that names the task it closed is that approval's, even when it was done shortly before the yes was noted.
    const of = occ(refF(f)), mine = out.filter(d => d.answer === 'yes' && d.ref && issueKey(d.ref) === issueKey(refF(f))).sort((a, b) => b.at - a.at);
    const d = mine.find(d => r.task && d.made.includes(`task:${r.task}`) && d.at >= r.at && d.at - r.at <= 86400) || mine.find(d => of(d.at) === of(r.at));
    if (!d) continue;
    if (r.partsEur != null) Object.assign(d, { eur: (d.basis === RECORDED ? d.eur : 0) + r.partsEur, basis: RECORDED });
    if (r.labourH != null) d.hours = (d.hours || 0) + r.labourH;
  }
  for (const p of purchases) {
    const yes = !!p.approvedAt;
    if (!yes && p.state !== 'rejected') continue;
    add({ answer: yes ? 'yes' : 'no', title: `Order ${p.qty} ${p.unit} of ${p.name}`, ref: `purchase:${p.id}`, about: null, href: '#/stock/buying', kind: 'purchase', made: [`purchase:${p.id}`],
      at: yes ? p.approvedAt : p.at, who: yes ? p.approvedBy : p.by, why: yes ? '' : p.said || '', eur: p.cost == null ? null : Math.round(p.qty * p.cost), basis: p.cost == null ? '' : 'the price on the request' });
  }
  for (const r of records) {
    const d = out.find(d => !d.record && d.answer === r.answer && (r.made ? d.made.includes(r.made) : same(d, r)) && Math.abs(d.at - r.at) <= NEAR);
    if (d) { Object.assign(d, { record: r.id, why: r.why || d.why, demo: r.demo }, r.eur != null && d.basis !== RECORDED && { eur: r.eur, basis: r.basis || '' }); continue; }
    if (onlyDetails(r, work, findings)) continue;
    const f = r.ref && findingOf(r.ref, r.at), [kind, id] = String(r.subject || '').split(/:(.*)/);
    add({ record: r.id, answer: r.answer, title: r.title, ref: r.ref, at: r.at, who: r.by, why: r.why || '', eur: r.eur ?? null, basis: r.basis || '', kind: r.kind, demo: r.demo,
      about: f ? aboutF(f) : kind === 'robot' ? { kind: 'robot', id } : kind === 'job' ? { kind: 'job', id } : null });
  }
  return out.sort((a, b) => b.at - a.at);
}

export const gone = (r, suggested) => String(r.ref || '').startsWith('h:') && ![...suggested].includes(r.ref);
// What in this area needs a person, for the inbox (engine/inbox.js). What waits for a first yes is in the inbox already, so
// only requests sent back for changes are given here.
// suggested: the keys of the suggestions made now. One about a suggestion that is gone has nothing left for anyone to do.
export const attention = ({ records = [], work = [], findings = [], purchases = null, suggested = [] } = {}) => sentBack(records, decisions({ records, work, findings, purchases: purchases || [] }), purchases).filter(r => !gone(r, suggested)).map(r => ({ id: `approvals:${r.id}`, source: 'approvals', sev: 'warn', name: '', title: `Sent back for changes: ${r.title}`,
  fact: `${r.by || 'Someone'}: ${r.why || 'No reason given'}`, next: 'Make the change and ask again', href: '#/approvals',
  ...(r.ref && { same: [String(r.ref).replace(/^purchase:/, 'stock:approve:')] }) }));

// The demo's examples, from the factory's own robots and orders, dated back from the end of its data.
const EXAMPLES = {
  shop: [['purchase', 'Buy a spare air regulator for the gripper on {a}', 0, 'yes', 3, 165, 'the price of the one fitted last time', 'Plant manager', ''],
    ['schedule', 'Run a Saturday shift to finish {job}', 1, 'no', 6, 640, 'eight hours of two people at the shop\'s rate', 'Plant manager', 'The weekday shifts can still make the date.'],
    ['time', 'Stop {b} for half a day to look at its shoulder joint', 1, 'changes', 1, null, '', 'Cell lead', 'Do it on Friday after the late shift.', 'Its shoulder draws more current than in its first days.']],
  packing: [['purchase', 'Buy a set of vacuum cups for {a}', 0, 'yes', 4, 90, 'the supplier\'s list price', 'Line A lead', ''],
    ['schedule', 'Move {job} to the night shift', 2, 'no', 8, null, '', 'Shift manager', 'Nobody is trained to clear a jam on nights.'],
    ['time', 'Train two more people to restart {b}', 1, 'changes', 2, 300, 'half a day of two people', 'Shift manager', 'Start with one person from each shift.', 'Only one person on each line can restart it.']],
  welding: [['purchase', 'Buy contact tips and a torch liner for {a}', 0, 'yes', 5, 120, 'the supplier\'s quote', 'Weld lead', ''],
    ['schedule', 'Run {job} on the night shift', 2, 'no', 9, null, '', 'Shop manager', 'Night shift has no one to change the torch tips.'],
    ['time', 'Stop {b} for a day to move its fixture', 1, 'changes', 2, null, '', 'Shop manager', 'Wait until the frames order has gone out.', 'The fixture is hard to reach, and people step into the guard.']],
  mixed: [['purchase', 'Buy a spare battery for a mobile robot', null, 'yes', 4, 1400, 'the maker\'s quote', 'Dispatch lead', ''],
    ['schedule', 'Charge the mobile robots between runs', null, 'no', 7, null, '', 'Plant manager', 'It left assembly waiting for parts.'],
    ['time', 'Stop {b} for half a day to look at its shoulder joint', 1, 'changes', 1, null, '', 'Maintenance', 'Do it in the Monday upkeep slot.', 'A planned look at the joint before the busy season.']],
};
export function demoApprovals({ factory, robots = [], jobs = [], end }) {
  if (!robots.length) return [];
  const short = r => String(r?.name || '').split(':')[0];
  return (EXAMPLES[factory] || []).map(([kind, text, k, answer, daysAgo, eur, basis, by, why, asked = ''], n) => {
    const robot = k == null ? null : robots[k % robots.length], job = jobs[0];
    const title = text.replace('{a}', short(robots[0])).replace('{b}', short(robots[1 % robots.length])).replace('{job}', job?.name || 'this week\'s orders');
    return { id: `demo-approval-${factory}-${n}`, kind, title, subject: text.includes('{job}') && job ? `job:${job.id}` : robot ? `robot:${robot.serial}` : 'site', answer, why, asked, eur, basis, by, at: Math.floor(end - daysAgo * 86400 - 3 * 3600), rev: 1, demo: true };
  });
}
