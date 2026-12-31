// Approvals (#/approvals): what waits for a yes, and every decision with who and when. #/approvals/<robot|job|task|finding>/<id>
// is one history of that record. The rules and the joining are in engine/approvals.js and engine/history.js; this file draws
// them, and gives the history to the record pages (historyBlock). A yes makes a task for a person, or says one may go ahead:
// nothing here changes a machine or an order.
import { state, page, pageHead, words, say, myName, nameOf } from './app.js';
import { siteInbox, pressStep } from './command.js';
import { loadRecords, recordsOf } from './records.js';
import { stepHtml, inboxRead } from './work-page.js';
import { saveList } from './data.js';
import { esc } from './api.js';
import { siteFindings } from './findings.js';
import { askApproval, loadApprovals, apDay, canKeep } from './approval-form.js';
import { decisions, waitingFor, sentBack, gone, requestFor, asksFor, subjectFor, ANSWERS, LEVELS, whoCanApprove } from './engine/approvals.js';
import { history, reach } from './engine/history.js';
import { nextStep, mayApprove, meOn } from './limit.js';
import { findItem, currentWork } from './engine/inbox.js';
import { findFinding, leaveFinding } from './engine/ledger.js';
import { dismiss, addTask, openFor } from './engine/work.js';
import { findingHref } from './engine/steps.js';
import { offered as offeredIn } from './needs-approvals.js';
import { asKept, logSubject } from './repair.js';

const PER = 10, view = { shown: PER, site: null }, nowS = () => Math.floor(Date.now() / 1000);
const who = by => by === 'You' ? 'you' : by || 'someone';
const stamp = at => `${apDay(at)}, ${new Date(at * 1000).toLocaleTimeString('en-IE', { timeZone: state.site.timezone, hour: '2-digit', minute: '2-digit' })}`;
const hrefOf = about => about && `#/approvals/${about.kind}/${encodeURIComponent(about.id)}`;

const UNREAD = 'The saved answers could not be read, so they are not listed here.';
async function read() {
  let unread = false;
  const records = await loadApprovals(state.data).catch(() => { unread = true; return []; });
  return { records, unread };
}
export async function modulePage(arg, sub) {
  const at = location.hash, got = await read();
  // Stock's purchase requests are decisions too.
  if (canKeep(state.data)) await loadRecords(state.data, ['purchase']).catch(() => { got.unread = true; });
  if (location.hash !== at) return;
  if (got.unread) say(UNREAD, true);
  if (['robot', 'job', 'task', 'finding'].includes(arg) && sub) return historyPage(arg, decodeURIComponent(sub.split('?')[0]), got);
  listPage(got.records);
}

// ---- What waits, and what was decided ------------------------------------------------------------------------------------------
const euros = n => `€${Math.round(n).toLocaleString('en-IE')}`;
const cost = d => d.eur == null && d.hours == null ? '<span class="muted">Not given</span>'
  : `${d.eur != null ? euros(d.eur) : `${d.hours} h of work`}${d.basis ? `<span class="small muted ap-why2">From ${esc(d.basis)}</span>` : ''}${d.eur != null && d.hours != null ? `<span class="small muted ap-why2">${d.hours} h of work</span>` : ''}`;
function listPage(records) {
  if (view.site !== state.data) Object.assign(view, { site: state.data, shown: PER });
  const B = siteInbox(), findings = siteFindings().list, s = state.data.settings, purchases = canKeep(state.data) ? recordsOf(state.data, 'purchase') : [];
  const done = decisions({ records, work: s.work || [], findings, purchases });
  const waiting = waitingFor([...B.action, ...B.review, ...B.approval], records, done), listed = new Set(waiting.map(w => w.changes?.id));
  const back = sentBack(records, done, purchases).filter(r => !listed.has(r.id));
  // A request about a suggestion Halberd no longer makes has nothing left to decide.
  const made = () => offeredIn(siteInbox()), offered = made();
  // Tasks' "to approve" are the first list here, so the two pages count the same; a problem or a repair Tasks has under "to act on" or
  // "to review" is listed apart, as its yes comes with an answer to something else.
  const own = new Set(B.approval.map(i => i.id)), yes = waiting.filter(w => own.has(w.item.id)), other = waiting.filter(w => !own.has(w.item.id));
  const n = yes.length, m = other.length, changed = waiting.filter(w => w.changes).length + back.filter(r => !gone(r, offered)).length;
  // Purchases and what was sent back load a moment after the page: until then it doesn't say that nothing waits.
  // With the workspaces off, a job that waits for a yes is answered on Tasks and not listed here: it is counted in words.
  const jobs = __WORKSPACES__ ? 0 : (s.work || []).filter(t => t.state === 'open' && t.waits).length;
  const mine = mayApprove() ? 'your' : 'a', whole = inboxRead.whole(), lead = !whole ? '<span data-redraw>Looking for what needs a yes.</span>' : `${n ? `${words(n, true)} ${n === 1 ? 'thing waits' : 'things wait'} for ${mine} yes.` : jobs ? '' : `Nothing waits for ${mine} yes.`}${jobs ? ` ${words(jobs, true)} ${jobs === 1 ? 'job waits' : 'jobs wait'} for ${mine} yes on Tasks.` : ''}${m ? ` ${words(m, true)} ${m === 1 ? 'problem needs' : 'problems need'} an answer before ${m === 1 ? 'its repair is' : 'their repairs are'} approved.` : ''}${changed ? ` ${words(changed, true)} ${changed === 1 ? 'was' : 'were'} sent back for changes.` : ''}`;
  const sentLine = r => `<p class="small ap-back">Changes asked by ${esc(who(r.by))}, ${esc(apDay(r.at))}: ${esc(r.why)}</p>`;
  const row = ({ item, asks, changes }) => { const title = esc(item.name ? `${item.title}, ${item.name}` : item.title), step = nextStep(item);
    return `<li data-item="${esc(item.id)}"><div class="ap-main"><p class="ap-t">${item.href ? `<a href="${esc(item.href)}">${title}</a>` : title}</p>
${item.next ? `<p class="small">${esc(item.next)}</p>` : ''}${item.fact ? `<p class="small muted">${esc(item.fact)}</p>` : ''}${changes ? sentLine(changes) : ''}</div>
<div class="ap-acts">${asks === 'approve' ? `<button type="button" class="quiet" data-detail="${esc(item.id)}">See the detail</button>` : ''}${stepHtml(step, item.id, { quiet: true, more: false })}</div></li>`; };
  const shown = done.slice(0, view.shown);
  page(`${pageHead({ title: 'Approvals', lead: whole ? esc(lead) : lead, sub: `A yes makes a task for a person, or says that one may go ahead. It never changes a machine or an order.${state.data.demo ? ' <span class="prov simulated">Simulated</span>' : ''}` })}
<section class="ap-sec" aria-labelledby="apWaitH"><h2 id="apWaitH" tabindex="-1">Waiting for a yes</h2>
${n ? `<ul class="ap-list">${yes.map(row).join('')}</ul>` : !whole ? '<p class="muted">Still loading.</p>' : `<p class="muted">${__WORKSPACES__ ? 'Jobs, purchases, quotes and drawings that need a yes show here, and on <a href="#/tasks">Tasks</a>.' : 'Purchases, quotes and drawings that need a yes show here. A job that needs one is answered on <a href="#/tasks">Tasks</a>.'}</p>`}</section>
${m ? `<section class="ap-sec" aria-labelledby="apCheckH"><h2 id="apCheckH">Problems to answer first</h2><p class="small muted">Say whether each is real, or what to do where a repair did not hold. A yes also approves the repair.</p><ul class="ap-list">${other.map(row).join('')}</ul></section>` : ''}
${back.length ? `<section class="ap-sec" aria-labelledby="apBackH"><h2 id="apBackH">Sent back for changes</h2><ul class="ap-list">${back.map(r => `<li><div class="ap-main"><p class="ap-t">${esc(r.title)}</p>${r.asked ? `<p class="small muted">${esc(r.asked)}</p>` : ''}${sentLine(r)}</div><div class="ap-acts">${/^purchase:/.test(r.ref || '') ? '<a class="btn secondary" href="#/stock/buying">Decide in Stock</a>' : gone(r, offered) ? '<p class="small muted">No longer suggested. There is nothing to decide.</p>' : !mayApprove() ? '<p class="small muted">Waits for an owner or a manager</p>' : `<button type="button" class="secondary" data-again="${esc(r.id)}">Decide again</button>`}</div></li>`).join('')}</ul></section>` : ''}
<section class="ap-sec" aria-labelledby="apDoneH"><h2 id="apDoneH">Decided</h2>${reachNote('decisions')}
${done.length ? `<div class="tablewrap"><table class="stack-sm ap-table"><thead><tr><th scope="col">What</th><th scope="col">Answer</th><th scope="col">Who</th><th scope="col">When</th><th scope="col" class="n">Cost</th></tr></thead>
<tbody>${shown.map(d => { const to = d.about ? hrefOf(d.about) : d.href; return `<tr><td>${to ? `<a href="${esc(to)}">${esc(d.title)}</a>` : esc(d.title)}${d.why ? `<span class="small muted ap-why2">${esc(d.why)}</span>` : ''}</td>
<td>${esc(ANSWERS[d.answer])}</td><td>${esc(d.who === 'You' ? 'You' : d.who || 'Someone')}</td><td class="nw">${esc(apDay(d.at))}</td><td class="n">${cost(d)}</td></tr>`; }).join('')}</tbody></table></div>
${done.length > shown.length ? `<p><button type="button" class="secondary" id="apMore">Show ${words(Math.min(PER, done.length - shown.length))} more</button></p>` : ''}` : '<p class="muted">No decision is listed yet. Each yes and no shows here with who gave it and when.</p>'}</section>
<section class="ap-sec" aria-labelledby="apRuleH"><h2 id="apRuleH">What needs a yes</h2>
<dl class="ap-facts"><dt>${LEVELS.auto}</dt><dd>Sorting faults, writing reports, reminders and updating records, when they cost nothing.</dd>
<dt>${LEVELS.ask}</dt><dd>Repairs, spending, schedule changes, people's time, and anything Halberd does not know.</dd>
<dt>${LEVELS.never}</dt><dd>Machine settings, safety settings and any command to a machine. Nobody can approve these here.</dd>
<dt>Spending limits</dt><dd>Anything that costs money needs a yes. ${esc(whoCanApprove(meOn()))}</dd></dl></section>`, 'approvals', 'wide');

  const again = () => listPage(records);
  const focusAfter = () => (document.querySelector('.ap-list .nstep') || document.getElementById('apWaitH'))?.focus({ preventScroll: true });
  const reload = async () => { records = (await read()).records; again(); };
  document.querySelectorAll('.ap-list button[data-next]').forEach(b => b.onclick = async () => {
    const had = records.length, at = location.hash;   // the page may be drawn again behind the question, so its button is no sign of being here
    if (await pressStep(findItem(siteInbox(), b.dataset.item), b, reload)) return focusAfter();
    // The question may have been left with changes asked: that is kept, and the row says so.
    if (location.hash === at && (await read()).records.length > had) { await reload(); focusAfter(); } });
  document.querySelectorAll('[data-detail]').forEach(b => b.onclick = async () => {
    const id = b.dataset.detail, now = () => findItem(siteInbox(), id), item = now();
    if (!item) return reload();
    const req = requestFor(item, findingFor(item)), at = location.hash;
    const got = await askApproval({ ...req, current: () => { const x = now(); return !!x && asksFor(x) === 'approve'; },
      // A yes is carried out as any other press is: never a second task, and it can be undone.
      carry: async ({ answer, why }) => {
        if (answer === 'changes') return null;
        if (answer === 'no') return carryOut(now() || item, why, req);
        const made = await pressStep(now(), b, reload, { what: 'approve' });
        return made?.did === 'task' ? `task:${made.task}` : false;
      } });
    if (got?.answer === 'no') say('Rejected, with your reason.'); else if (got?.answer === 'changes') say('Sent back. It stays here until someone approves or rejects it.');
    // Drawn again with the answer in it, unless the question was left or the page was.
    if (got && location.hash === at) { await reload(); focusAfter(); }
  });
  document.querySelectorAll('[data-again]').forEach(b => b.onclick = async () => {
    const r = back.find(x => x.id === b.dataset.again);
    const got = await askApproval({ kind: r.kind, title: r.title, why: r.asked, eur: r.eur, basis: r.basis, effect: 'A yes makes a task for a person on Tasks.', subject: r.subject, ref: r.ref, evidence: [],
      // The same request may have been settled from another page meanwhile.
      current: () => !gone(r, made()) && sentBack([r], decisions({ work: state.data.settings.work || [], findings: siteFindings().list })).length > 0,
      carry: ({ answer }) => answer === 'yes' ? takeOnRequest(r) : null });
    if (!got) return;
    say(got.answer === 'yes' ? 'Approved. It is now a task on Tasks.' : 'Saved.'); await reload(); document.getElementById('apDoneH')?.scrollIntoView({ block: 'nearest' });
  });
  const more = document.getElementById('apMore'); if (more) more.onclick = () => { view.shown += PER; again(); document.getElementById('apMore')?.focus(); };
}
const findingFor = item => findFinding(siteFindings().list, item.id);
// What a no does to the thing that was waiting, saved before the answer is kept. Resolves what it made, or false.
async function carryOut(item, why, req) {
  const title = item.name ? `${item.title}, ${item.name}` : item.title, note = `${item.stands ? 'Left as it is' : 'Rejected'}: ${title}`.slice(0, 120);
  const f = item.stands ? findingFor(item) : null;
  if (f) { const all = siteFindings().list;
    return await saveList(state.data, 'findings', l => leaveFinding(l, asKept(f, l), { why, by: myName(), now: nowS() }, all), note, logSubject(f.subject)) ? `finding:${f.id}` : false; }
  let id;
  const ok = await saveList(state.data, 'work', l => { const next = dismiss(l, item.suggestion, { by: myName(), now: nowS(), reason: why }); id = next[0].id; return next; }, note, subjectFor(req.subject));
  return ok ? `task:${id}` : false;
}
// A yes to a request that had been sent back: one task for it. Resolves what it made.
async function takeOnRequest(r) {
  const issue = findingHref(r.ref) ? r.ref : '', key = r.ref || `approval:${r.id}`, [, kind, at] = /^(robot|job):(.+)$/.exec(r.subject || '') || [];
  let id;
  await saveList(state.data, 'work', l => { const has = openFor(currentWork(siteFindings().list, l), { issue, key }); if (has) { id = has.id; return null; }
    const [task, ...rest] = addTask(l, { title: r.title, action: `Changes asked: ${r.why}`, href: kind ? `#/${kind}/${encodeURIComponent(at)}` : null, issue }, { by: myName(), now: nowS() });
    id = task.id; return [{ ...task, key, approval: true }, ...rest]; }, `Approved: ${r.title}`.slice(0, 120), subjectFor(r.subject));
  return `task:${id}`;
}

// ---- One history ----------------------------------------------------------------------------------------------------------------
// What the site has recorded about one robot, order, task or finding. about: { robot | order | task | finding: id }
export function historyOfSite(about, records) {
  const s = state.data.settings;
  return history({ about, findings: siteFindings().list, work: s.work || [], fixes: s.fixes || [], activity: state.data.activity || [], approvals: records, repairs: state.data.repairs || {} });
}
// From when the history above is complete, on a real site.
export const reachNote = what => { const note = reach({ what, demo: !!state.data.demo, readingsFrom: state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodFrom) / 1000)).sort((a, b) => a - b)[0] ?? null, activity: state.data.activity || [], tz: state.site.timezone });
  return note ? `<p class="small muted">${esc(note)}</p>` : ''; };
// named: say what each step was about, for a robot's history, which holds several.
export function historyHtml(events, { named = false } = {}) {
  if (!events.length) return '<p class="muted">No step is listed for this yet.</p>';
  return `<ol class="ap-hist">${events.map(e => `<li data-step="${e.step}"><time datetime="${new Date(e.at * 1000).toISOString()}">${esc(stamp(e.at))}</time><div><p class="ap-t">${e.step === 'comment' ? `“${esc(e.text)}”` : esc(e.text)}</p>
${named && e.what && !e.text.includes(e.what) ? `<p class="small">${esc(e.what)}</p>` : ''}<p class="small muted">${e.halberd ? 'Recorded by Halberd' : `${e.step === 'comment' ? 'Comment by' : 'By'} ${esc(who(e.who))}`}${e.eur != null ? `. ${euros(e.eur)}${e.basis ? `, from ${esc(e.basis)}` : ''}` : ''}${e.hours != null ? `. ${e.hours} h of work` : ''}</p></div></li>`).join('')}</ol>`;
}
// One record's history, drawn into a box on its own page. Resolves the saved answers it drew from, or undefined once the box is gone.
export async function historyBlock(el, about, { named = false, title = '<h3>History</h3>' } = {}) {
  if (!el) return;
  const { records, unread } = await read();
  if (!el.isConnected) return;
  el.innerHTML = `${title}${unread ? `<p class="small">${UNREAD}</p>` : ''}${reachNote()}${historyHtml(historyOfSite(about, records), { named })}`;
  return records;
}
function historyPage(kind, id, { records, unread }) {
  const s = state.data.settings;
  const found = kind === 'finding' ? findFinding(siteFindings().list, id) : null;
  const robot = kind === 'robot' ? state.robots.find(r => r.serial === id) : null, job = kind === 'job' ? (s.jobs || []).find(j => j.id === id) : null, task = kind === 'task' ? (s.work || []).find(w => w.id === id) : null;
  const name = found ? `${found.title}, ${found.name}` : robot ? nameOf(robot) : job?.name || task?.title || '';
  const back = found ? [`#/finding/${encodeURIComponent(found.id)}`, 'The finding'] : robot ? [`#/robot/${encodeURIComponent(id)}`, name] : job ? [`#/job/${encodeURIComponent(id)}`, job.name] : ['#/approvals', 'Approvals'];
  const events = name ? historyOfSite(kind === 'job' ? { order: id } : { [kind]: found?.id || id }, records) : [];
  page(`${pageHead({ back, title: name ? `History of ${name}` : 'History not found', lead: name ? esc(events.length ? `${words(events.length, true)} ${events.length === 1 ? 'step is' : 'steps are'} listed, oldest first.` : 'No step is listed for this yet.') : '',
    sub: name && state.data.demo ? '<span class="prov simulated">Simulated</span>' : '' })}
${name ? `${unread ? `<p class="small">${UNREAD}</p>` : ''}${reachNote()}${historyHtml(events, { named: kind === 'robot' || kind === 'job' })}` : '<p>Nothing on this site has that address. <a href="#/approvals">Open Approvals</a></p>'}`, 'approvals', 'wide');
}
