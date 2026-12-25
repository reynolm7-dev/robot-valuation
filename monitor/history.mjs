// app engine
// One history (brain/approvals.md): what happened to a robot, an order, a task or a finding, joined from the findings record,
// the tasks, the repairs, the approvals and the activity log. One event is listed once, however many places noted it.
// Each entry: { at, step, text, what, who, halberd, eur?, basis?, demo? }. halberd: Halberd recorded it from the readings, not
// a person. Pure functions, no DOM.
import { issueKey } from './steps.mjs';
import { isAbout, approves, WORK_MAX } from './work.mjs';
import { onlyDetails } from './approvals.mjs';
import { occurrenceOf, runFor } from './occurrence.mjs';

const RANK = ['found', 'service', 'comment', 'note', 'confirmed', 'approved', 'rejected', 'changes', 'assigned', 'task', 'repaired', 'closed', 'checked'];
// The notes the app writes as it saves a step. Only these can be a second telling of an event already listed.
const SAID = /^(Confirmed|Confirmed and approved|Approved|Approved a repair|Partly confirmed|Not a problem|Left as it is|Repaired|Took on|Rejected|Changes asked|Closed the task|Closed with nothing done|Done|Added a task): /;
const day = d => { const [y, m, n] = String(d).split('-').map(Number); return new Date(Date.UTC(y, m - 1, n)).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const said = (label, more) => more ? `${label}: ${more}` : label;
// What was recorded as spent on a repair, shown as it was recorded.
const spent = r => ({ ...(r.partsEur != null && { eur: r.partsEur, basis: 'the parts recorded with the repair' }), ...(r.labourH != null && { hours: r.labourH }) });

// about: { finding: id } | { robot: serial, or "m:<id>" } | { task: id } | { order: job id }
export function history({ about = {}, findings = [], work = [], fixes = [], activity = [], approvals = [], repairs = {} } = {}) {
  const issueOf = f => `${f.subject}:${f.check}`;
  // The run of a problem a task belongs to (occurrence.mjs).
  const runOf = w => { if (!w.issue) return null; const mine = findings.filter(f => issueKey(w.issue) === issueKey(issueOf(f)));
    return mine.length ? runFor(w.at, mine, occurrenceOf(w.issue, { runs: mine, work })) : null; };
  let { finding, robot, task, order } = about;
  if (task) { const w = work.find(x => x.id === task), f = w && runOf(w); if (f) { finding = f.id; task = null; } }

  const one = finding ? findings.find(f => f.id === finding) : null;
  const mineF = one ? [one] : robot ? findings.filter(f => f.subject === robot) : [];
  const mineW = work.filter(w => one ? runOf(w)?.id === one.id : robot ? isAbout(robot)(w) || mineF.some(f => runOf(w)?.id === f.id)
    : task ? w.id === task : order ? w.href === `#/job/${encodeURIComponent(order)}` : false);

  const out = [];
  const add = (at, step, text, what, who, more = {}) => { if (!Number.isFinite(at)) return null; const e = { at, step, text, what, who: who || '', halberd: who === 'Halberd', keys: [what], ...more }; out.push(e); return e; };
  for (const f of mineF) {
    const s = f.steps || {}, what = `${f.title}, ${f.name}`, sim = f.stored?.demo ? { demo: true } : {};
    // Where the readings do not reach its start, only the kept copy can say when it was found. A run that was flagged now
    // and then before it opened was found when it opened, unless it already had its yes by then.
    const early = f.loose || ('began' in f && s.approved?.at < s.found?.at);
    const older = f.cut || (early && !f.began), found = older ? f.stored?.snap?.found : early ? f.began + 3600 : s.found?.at;
    if (s.found) add(found, 'found', 'Found', what, 'Halberd', sim);
    if (s.confirmed) add(s.confirmed.at, 'confirmed', s.confirmed.partly ? said('Confirmed in part', s.confirmed.note) : said('Confirmed as a real problem', s.confirmed.note), what, s.confirmed.by);
    if (f.wrong) add(f.wrong.at, 'rejected', said('Marked as not a problem', f.wrong.why), what, f.wrong.by);
    if (f.left) add(f.left.at, 'rejected', said('Left as it is', f.left.why), what, f.left.by);
    // A record older than the tasks kept here still says who approved it.
    if (s.approved && !(f.old && work.length < WORK_MAX) && !mineW.some(w => w.state !== 'dismissed' && runOf(w)?.id === f.id)) { add(s.approved.at, 'approved', 'Repair approved', what, s.approved.by);
      if (s.approved.owner) add(s.approved.at, 'assigned', `Assigned to ${s.approved.owner}${s.approved.due ? `, due ${day(s.approved.due)}` : ''}`, what, s.approved.by); }
    for (const r of f.repairs || []) if (r.what !== 'Task closed') add(r.at, 'repaired', `Repaired: ${r.what}${r.note ? `. ${r.note.replace(/\.$/, '')}` : ''}`, what, r.by, spent(r));
      else add(r.at, 'closed', 'Task closed without saying what was done', what, r.by);
    if (s.checked) add(s.checked.at, 'checked', s.checked.status === 'fixed' ? 'Checked: the repair held' : 'Checked: the problem was still there', what, 'Halberd');
  }
  for (const w of mineW) {
    const run = runOf(w), covered = !!run && mineF.includes(run), approval = approves(w);
    if (w.state === 'dismissed') { add(w.at, 'rejected', said('Rejected', w.reason), w.title, w.by); continue; }
    add(w.at, approval ? 'approved' : 'task', approval ? (run ? 'Repair approved' : 'Approved') : 'Task added', w.title, w.by);
    if (w.owner) add(w.at, 'assigned', `Assigned to ${w.owner}${w.due ? `, due ${day(w.due)}` : ''}`, w.title, w.by);
    if (w.state === 'done' && !covered && !fixes.some(x => x.task === w.id)) add(w.closedAt, 'closed', 'Task closed', w.title, w.closedBy);
  }
  if (robot) {
    for (const x of fixes) if (x.serial === robot && !mineF.some(f => (x.checks || []).includes(f.check) && (f.repairs || []).some(r => Math.abs(r.at - x.at) < 3600)))
      add(x.at, 'repaired', `Repaired: ${x.what}${x.note ? `. ${x.note.replace(/\.$/, '')}` : ''}`, (x.checks || []).join(', '), x.by, spent(x));
    for (const x of repairs[robot] || []) add(Date.parse(`${x.date}T12:00:00Z`) / 1000, 'service', `Service: ${x.what}`, '', x.by);
  }

  const filed = id => id.startsWith('m:') ? `machine:${id.slice(2)}` : `robot:${id}`;
  const subject = one ? (one.kind === 'machine' ? null : filed(one.subject)) : robot ? filed(robot) : order ? `job:${order}` : null;
  const refs = new Set([...mineF.map(f => issueKey(issueOf(f))), ...mineW.filter(w => w.issue).map(w => issueKey(w.issue))]);
  for (const r of approvals) {
    const ref = r.ref ? issueKey(r.ref) : null;
    const mine = one ? ref === issueKey(issueOf(one)) && runOf({ issue: r.ref, at: r.at })?.id === one.id
      : robot ? r.subject === subject || String(r.ref || '').startsWith(`${robot}:`) : order ? r.subject === subject : task ? ref === task || mineW.some(w => w.title === r.title) || (!!ref && refs.has(ref)) : false;
    if (!mine) continue;
    const step = { yes: 'approved', no: 'rejected', changes: 'changes' }[r.answer], more = { ...(r.eur != null && { eur: r.eur, basis: r.basis || '' }), ...(r.demo && { demo: true }) };
    const twin = step !== 'changes' && out.find(e => e.step === step && Math.abs(e.at - r.at) <= 600);
    if (twin && (ref || r.made)) { Object.assign(twin, twin.basis?.startsWith('the parts') ? {} : more); twin.keys.push(r.title); continue; }
    if (onlyDetails(r, work, findings)) continue;
    add(r.at, step, step === 'approved' ? `Approved: ${r.title}` : said(`${step === 'rejected' ? 'Rejected' : 'Changes asked'}: ${r.title}`, r.why), r.title, r.by, more);
  }

  const told = a => SAID.test(a.what) && out.some(e => e.step !== 'comment' && e.step !== 'note' && Math.abs(e.at - a.at) <= 120 && e.keys.some(k => k && a.what.includes(String(k).slice(0, 30))));
  const notes = [];
  for (const a of activity) {
    const comment = a.kind === 'comment';
    // A finding's and a task's own history hold the changes that name it, not everything said about the robot.
    const mine = one ? !comment && a.at >= (one.from ?? 0) && (!subject || a.subject === subject) && a.what.includes(`${one.title}, ${one.name}`.slice(0, 60))
      : task ? !comment && mineW.some(w => a.what.includes(w.title.slice(0, 60))) : subject ? a.subject === subject : false;
    if (mine && !(!comment && told(a))) notes.push({ at: a.at, step: comment ? 'comment' : 'note', text: a.what, what: '', who: a.who || '', halberd: false });
  }
  return [...out.map(({ keys, ...e }) => e), ...notes].sort((a, b) => a.at - b.at || RANK.indexOf(a.step) - RANK.indexOf(b.step));
}

// From when a history is complete. A real site loads only the latest weeks of readings and the latest of its log and lists,
// so the history says where it starts from and never that nothing happened before. The demo holds everything it has.
export function reach({ demo = false, readingsFrom = null, activity = [], limit = 300, tz = 'UTC', what = 'steps' } = {}) {
  if (demo) return '';
  const on = at => new Date(at * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric' });
  const log = activity.length >= limit ? ` The activity log holds its last ${limit} entries, back to ${on(Math.min(...activity.map(a => a.at)))}.` : '';
  return `${readingsFrom ? `Problems are read from the robots' readings, and the readings here go back to ${on(readingsFrom)}.` : 'There are no readings here yet.'}${log} Only the latest tasks and repairs are kept. Earlier ${what} may be missing.`;
}
