// app engine
// Approvals: what needs a person's yes, what is saved when they answer, and every decision read back from where it is already
// kept (brain/approvals.md). An approval never changes a machine or an order: it makes a task, or says a person may go ahead.
// Pure functions, no DOM.
import { nextStep } from './nextstep.mjs';
import { issueKey } from './steps.mjs';

export const LEVELS = { auto: 'Automatic', ask: 'Needs approval', never: 'Not offered' };
const AUTO = new Set(['sort', 'report', 'reminder', 'record']);
// Settings on a machine or its safety system, and commands to a machine. Nobody can approve these in Halberd.
const NEVER = /^(machine|safety|robot)[\s_-]*(settings?|commands?)$|^commands?$/i;
// A spending limit for the whole factory: anything above it needs a yes, whatever kind of thing it is. It stands at nothing,
// and there is no control to change it: until there are roles nothing could enforce a limit for one person and not another.
export const RULES = { limit: 0 };
export const levelOf = (kind, { eur = null } = {}, rules = RULES) => {
  const k = String(kind || '').trim();
  if (NEVER.test(k)) return 'never';
  return AUTO.has(k) && !(eur > (rules.limit ?? 0)) ? 'auto' : 'ask';
};
export const WHO = 'Every member of this site can approve. Halberd has no roles yet, so it cannot hold anyone to a spending limit.';

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const ANSWERS = { yes: 'Approved', no: 'Rejected', changes: 'Changes asked' };
// The record an answer is saved as (kind `approval`): what was asked, what was said and why.
export function recordOf(req, { answer, why = '' }) {
  if (levelOf(req.kind, req) === 'never') throw new Error('This is not offered in Halberd. Settings and commands for a machine are changed at the machine.');
  if (!ANSWERS[answer]) throw new Error('Approve it, reject it or ask for changes.');
  const reason = clean(why, 200);
  if (answer === 'no' && !reason) throw new Error('Say why, so the next person knows.');
  if (answer === 'changes' && !reason) throw new Error('Say what should change.');
  const eur = req.eur == null || req.eur === '' || !Number.isFinite(+req.eur) ? null : +req.eur;
  return { kind: clean(req.kind, 40), title: clean(req.title, 160), subject: clean(req.subject, 100), answer, why: reason, eur, basis: clean(req.basis, 160),
    asked: clean(req.why, 300), effect: clean(req.effect, 300), ...(req.ref && { ref: clean(req.ref, 160) }) };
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
// again (the repair did not hold). null for everything else.
export function asksFor(item) { const step = nextStep(item).do; return ['answer', 'approve', 'again'].includes(step) ? step : null; }
// The record an item of the inbox is about: its problem where it has one, else its own id.
export const refOf = item => item.suggestion?.issue || item.id;
// What the form (site/app/approval-form.js) is asked for one waiting item. f: its finding, when it is a problem Halberd found.
export function requestFor(item, f = null) {
  if (f) { const lost = f.value?.estimated?.parts;
    return { kind: 'repair', title: `${f.title}, ${f.name}`, why: f.fact || f.evidence, affects: [f.name, f.area].filter(Boolean), eur: null, basis: 'Not known yet. It is written down when the repair is recorded',
      effect: `${f.next} A yes makes a task for a person on Tasks.${lost > 0 ? ` About ${Math.round(lost).toLocaleString('en-IE')} parts have been lost so far, estimated from slower cycles or stops.` : ''}`,
      evidence: [{ text: f.evidence, href: `#/finding/${encodeURIComponent(f.id)}` }], subject: f.kind === 'arm' ? `robot:${f.subject}` : 'site', ref: `${f.subject}:${f.check}` }; }
  const [, kind, id] = /^#\/(job|robot|robots)\/([^/?]+)/.exec(item.href || '') || [];
  return { kind: 'job', title: item.name ? `${item.title}, ${item.name}` : item.title, why: item.fact || '', affects: item.name || '', eur: null, basis: '',
    effect: `${item.next ? `${item.next.replace(/\.?$/, '.')} ` : ''}A yes makes a task for a person on Tasks.`,
    evidence: item.href ? [{ text: 'See what it is based on', href: item.href }] : [], subject: id ? `${kind === 'job' ? 'job' : 'robot'}:${decodeURIComponent(id)}` : 'site', ref: refOf(item) };
}
// The things waiting for a yes, each once, with the request for changes that still stands on it.
export function waitingFor(items, records = []) {
  const seen = new Set(), out = [];
  for (const item of items) {
    const asks = asksFor(item);
    if (!asks || seen.has(item.id)) continue;
    seen.add(item.id);
    const last = records.filter(r => r.ref && issueKey(r.ref) === issueKey(refOf(item))).sort((a, b) => b.at - a.at)[0];
    out.push({ item, asks, changes: last?.answer === 'changes' ? last : null });
  }
  return out;
}
// Requests sent back that nobody has decided since.
export const sentBack = records => records.filter(r => r.answer === 'changes' && !records.some(x => x !== r && x.at > r.at && same(x, r))).sort((a, b) => b.at - a.at);

const NEAR = 600;   // one answer noted in two places is saved within this many seconds
// Every decision, newest first, read from where it is kept: approval records, the tasks a yes made, suggestions dismissed,
// and findings approved, left or called no problem. One decision is listed once.
export function decisions({ records = [], work = [], findings = [] } = {}) {
  const out = [], tasks = new Set();
  const findingOf = (ref, at) => { const mine = findings.filter(f => ref && issueKey(ref) === issueKey(`${f.subject}:${f.check}`) || f.id === ref);
    return mine.filter(f => (f.from ?? 0) <= at).sort((a, b) => (b.from ?? 0) - (a.from ?? 0))[0] || mine[0] || null; };
  const add = d => out.push({ eur: null, basis: '', why: '', ...d });
  for (const f of findings) {
    const title = `${f.title}, ${f.name}`, ref = `${f.subject}:${f.check}`, about = { kind: 'finding', id: f.id }, a = f.steps?.approved;
    if (a) { if (a.task) tasks.add(a.task); add({ answer: 'yes', title, ref, about, at: a.at, who: a.by, kind: 'repair' }); }
    if (f.left) add({ answer: 'no', title, ref, about, at: f.left.at, who: f.left.by, why: f.left.why, kind: 'repair' });
    if (f.wrong) add({ answer: 'no', title, ref, about, at: f.wrong.at, who: f.wrong.by, why: f.wrong.why, kind: 'repair' });
  }
  for (const w of work) {
    if (tasks.has(w.id) || !(w.source === 'halberd')) continue;
    const no = w.state === 'dismissed', f = w.issue && findingOf(w.issue, w.at);
    add({ answer: no ? 'no' : 'yes', title: w.title, ref: w.issue || w.key || w.id, about: f ? { kind: 'finding', id: f.id } : no ? null : { kind: 'task', id: w.id }, at: w.at, who: w.by, why: no ? w.reason || '' : '', kind: 'job' });
  }
  for (const r of records) {
    const twin = out.find(d => !d.record && d.answer === r.answer && same(d, r) && Math.abs(d.at - r.at) <= NEAR);
    if (twin) { Object.assign(twin, { record: r.id, eur: r.eur ?? null, basis: r.basis || '', why: r.why || twin.why, demo: r.demo }); continue; }
    const f = r.ref && findingOf(r.ref, r.at), [kind, id] = String(r.subject || '').split(/:(.*)/);
    add({ record: r.id, answer: r.answer, title: r.title, ref: r.ref, at: r.at, who: r.by, why: r.why || '', eur: r.eur ?? null, basis: r.basis || '', kind: r.kind, demo: r.demo,
      about: f ? { kind: 'finding', id: f.id } : kind === 'robot' ? { kind: 'robot', id } : kind === 'job' ? { kind: 'job', id } : null });
  }
  return out.sort((a, b) => b.at - a.at);
}

// What in this area needs a person, for the inbox (engine/inbox.js). What waits for a first yes is in the inbox already, so
// only requests sent back for changes are given here.
export const attention = ({ records = [] } = {}) => sentBack(records).map(r => ({ id: `approvals:${r.id}`, source: 'approvals', sev: 'warn', name: '', title: `Sent back for changes: ${r.title}`,
  fact: `${r.by || 'Someone'}: ${r.why || 'No reason given'}`, next: 'Make the change and ask again', href: '#/approvals' }));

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
    ['time', 'Stop {b} for half a day to look at its shoulder joint', 1, 'changes', 1, null, '', 'Maintenance', 'Do it in the Monday upkeep slot.', 'Its shoulder draws more current than in its first days.']],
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
