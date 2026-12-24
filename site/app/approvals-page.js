// Approvals (#/approvals): what waits for a yes, and every decision with who and when. #/approvals/<robot|job|task|finding>/<id>
// is one history of that record. The rules and the joining are in engine/approvals.js and engine/history.js; this file draws
// them. A yes makes a task for a person, or says one may go ahead: nothing here changes a machine or an order.
import { state, page, pageHead, words, say, busy, myName, nameOf } from './app.js';
import { siteInbox, pressStep } from './command.js';
import { stepHtml } from './work-page.js';
import { saveList } from './data.js';
import { esc } from './api.js';
import { siteFindings } from './findings.js';
import { askApproval, loadApprovals, apDay } from './approval-form.js';
import { decisions, waitingFor, sentBack, requestFor, asksFor, ANSWERS, LEVELS, WHO } from './engine/approvals.js';
import { history, reach } from './engine/history.js';
import { nextStep } from './engine/nextstep.js';
import { findItem } from './engine/inbox.js';
import { findFinding, leaveFinding } from './engine/ledger.js';
import { dismiss } from './engine/work.js';

const PER = 10, view = { shown: PER, site: null }, nowS = () => Math.floor(Date.now() / 1000);
const who = by => by === 'You' ? 'you' : by || 'someone';
const stamp = at => `${apDay(at)}, ${new Date(at * 1000).toLocaleTimeString('en-IE', { timeZone: state.site.timezone, hour: '2-digit', minute: '2-digit' })}`;
const hrefOf = about => about && `#/approvals/${about.kind}/${encodeURIComponent(about.id)}`;

export async function modulePage(arg, sub) {
  const at = location.hash;
  const records = await loadApprovals(state.data).catch(e => { say(`The saved answers could not be read. ${e.message}`, true); return []; });
  if (location.hash !== at) return;
  if (['robot', 'job', 'task', 'finding'].includes(arg) && sub) return historyPage(arg, decodeURIComponent(sub.split('?')[0]), records);
  listPage(records);
}

// ---- What waits, and what was decided ------------------------------------------------------------------------------------------
function listPage(records, keep = null) {
  if (view.site !== state.data) Object.assign(view, { site: state.data, shown: PER });
  const B = siteInbox(), findings = siteFindings().list, s = state.data.settings;
  const waiting = waitingFor([...B.action, ...B.review, ...B.approval], records), listed = new Set(waiting.map(w => w.changes?.id));
  const back = sentBack(records).filter(r => !listed.has(r.id)), done = decisions({ records, work: s.work || [], findings });
  const n = waiting.length, changed = waiting.filter(w => w.changes).length + back.length;
  const lead = `${n ? `${words(n, true)} ${n === 1 ? 'thing waits' : 'things wait'} for your yes.` : 'Nothing waits for your yes.'}${changed ? ` ${words(changed, true)} ${changed === 1 ? 'was' : 'were'} sent back for changes.` : ''}`;
  const sentLine = r => `<p class="small ap-back">Changes asked by ${esc(who(r.by))}, ${esc(apDay(r.at))}: ${esc(r.why)}</p>`;
  const row = ({ item, asks, changes }) => { const title = esc(item.name ? `${item.title}, ${item.name}` : item.title), step = nextStep(item);
    return `<li data-item="${esc(item.id)}"><div class="ap-main"><p class="ap-t">${item.href ? `<a href="${esc(item.href)}">${title}</a>` : title}</p>
${item.next ? `<p class="small">${esc(item.next)}</p>` : ''}${item.fact ? `<p class="small muted">${esc(item.fact)}</p>` : ''}${changes ? sentLine(changes) : ''}</div>
<div class="ap-acts">${asks === 'approve' ? `<button type="button" class="quiet" data-detail="${esc(item.id)}">See the detail</button>` : ''}${stepHtml(step, item.id, { quiet: true, more: false })}</div></li>`; };
  const shown = done.slice(0, view.shown);
  page(`${pageHead({ title: 'Approvals', lead: esc(lead), sub: `A yes makes a task for a person, or says that one may go ahead. It never changes a machine or an order.${state.data.demo ? ' <span class="prov simulated">Simulated</span>' : ''}` })}
<section class="ap-sec" aria-labelledby="apWaitH"><h2 id="apWaitH" tabindex="-1">Waiting for a yes</h2>
${n ? `<ul class="ap-list">${waiting.map(row).join('')}</ul>` : '<p class="muted">Repairs and jobs that need a yes show here, and on <a href="#/tasks">Tasks</a>.</p>'}</section>
${back.length ? `<section class="ap-sec" aria-labelledby="apBackH"><h2 id="apBackH">Sent back for changes</h2><ul class="ap-list">${back.map(r => `<li><div class="ap-main"><p class="ap-t">${esc(r.title)}</p>${r.asked ? `<p class="small muted">${esc(r.asked)}</p>` : ''}${sentLine(r)}</div><div class="ap-acts"><button type="button" class="secondary" data-again="${esc(r.id)}">Decide again</button></div></li>`).join('')}</ul></section>` : ''}
<section class="ap-sec" aria-labelledby="apDoneH"><h2 id="apDoneH">Decided</h2>
${done.length ? `<div class="tablewrap"><table class="stack-sm ap-table"><thead><tr><th scope="col">What</th><th scope="col">Answer</th><th scope="col">Who</th><th scope="col">When</th><th scope="col" class="n">Cost</th></tr></thead>
<tbody>${shown.map(d => `<tr><td>${d.about ? `<a href="${esc(hrefOf(d.about))}">${esc(d.title)}</a>` : esc(d.title)}${d.why ? `<span class="small muted ap-why2">${esc(d.why)}</span>` : ''}</td>
<td>${esc(ANSWERS[d.answer])}</td><td>${esc(d.who === 'You' ? 'You' : d.who || 'Someone')}</td><td class="nw">${esc(apDay(d.at))}</td><td class="n">${d.eur == null ? '<span class="muted">Not given</span>' : `€${Math.round(d.eur).toLocaleString('en-IE')}${d.basis ? `<span class="small muted ap-why2">From ${esc(d.basis)}</span>` : ''}`}</td></tr>`).join('')}</tbody></table></div>
${done.length > shown.length ? `<p><button type="button" class="secondary" id="apMore">Show ${words(Math.min(PER, done.length - shown.length))} more</button></p>` : ''}` : '<p class="muted">No decision is listed yet. Each yes and no shows here with who gave it and when.</p>'}</section>
<section class="ap-sec" aria-labelledby="apRuleH"><h2 id="apRuleH">What needs a yes</h2>
<dl class="ap-facts"><dt>${LEVELS.auto}</dt><dd>Sorting faults, writing reports, reminders and updating records, when they cost nothing.</dd>
<dt>${LEVELS.ask}</dt><dd>Repairs, spending, schedule changes, people's time, and anything Halberd does not know.</dd>
<dt>${LEVELS.never}</dt><dd>Machine settings, safety settings and any command to a machine. Nobody can approve these here.</dd>
<dt>Spending limits</dt><dd>Anything that costs money needs a yes. ${esc(WHO)}</dd></dl></section>`, 'approvals', 'wide');

  const again = () => listPage(records);
  const focusAfter = () => (document.querySelector('.ap-list .nstep') || document.getElementById('apWaitH'))?.focus({ preventScroll: true });
  const reload = async () => { records = await loadApprovals(state.data); again(); };
  document.querySelectorAll('.ap-list button[data-next]').forEach(b => b.onclick = async () => {
    if (await pressStep(findItem(siteInbox(), b.dataset.item), b, reload)) focusAfter(); });
  document.querySelectorAll('[data-detail]').forEach(b => b.onclick = async () => {
    const id = b.dataset.detail, now = () => findItem(siteInbox(), id), item = now();
    if (!item) return reload();
    const got = await askApproval({ ...requestFor(item, findingFor(item)), current: () => { const x = now(); return !!x && asksFor(x) === 'approve'; } });
    if (!got) return;
    // A yes is carried out as any other press is: never a second task, and it can be undone.
    if (got.answer === 'yes') { if (await pressStep(now(), b, reload, { what: 'approve' })) focusAfter(); return; }
    await busy(b, () => carryOut(now() || item, got));
    await reload(); focusAfter();
  });
  document.querySelectorAll('[data-again]').forEach(b => b.onclick = async () => {
    const r = back.find(x => x.id === b.dataset.again);
    const got = await askApproval({ kind: r.kind, title: r.title, why: r.asked, eur: r.eur, basis: r.basis, effect: r.effect, subject: r.subject, ref: r.ref, evidence: [] });
    if (got) { say('Saved.'); await reload(); document.getElementById('apDoneH')?.scrollIntoView({ block: 'nearest' }); }
  });
  const more = document.getElementById('apMore'); if (more) more.onclick = () => { view.shown += PER; again(); document.getElementById('apMore')?.focus(); };
  if (keep) document.querySelector(keep)?.focus();
}
const findingFor = item => findFinding(siteFindings().list, item.id);
// What a no, or a request for changes, does to the thing that was waiting. The answer itself is saved by the form.
async function carryOut(item, got) {
  const s = state.data.settings, title = item.name ? `${item.title}, ${item.name}` : item.title;
  if (got.answer === 'changes') return say('Sent back. It stays here until someone approves or rejects it.');
  const f = item.stands ? findingFor(item) : null;
  if (f) await saveList(state.data, 'findings', leaveFinding(s.findings || [], f, { why: got.why, by: myName(), now: nowS() }, siteFindings().list), `Left as it is: ${title}`.slice(0, 120));
  else if (item.suggestion) await saveList(state.data, 'work', dismiss(s.work || [], item.suggestion, { by: myName(), now: nowS(), reason: got.why }), `Rejected: ${title}`.slice(0, 120));
  say('Rejected, with your reason.');
}

// ---- One history ----------------------------------------------------------------------------------------------------------------
// What the site has recorded about one robot, order, task or finding. about: { robot | order | task | finding: id }
export function historyOfSite(about, records) {
  const s = state.data.settings;
  return history({ about, findings: siteFindings().list, work: s.work || [], fixes: s.fixes || [], activity: state.data.activity || [], approvals: records, repairs: state.data.repairs || {} });
}
// From when the history above is complete, on a real site.
export const reachNote = () => { const note = reach({ demo: !!state.data.demo, readingsFrom: state.robots.flatMap(r => r.hours.map(h => Date.parse(h.periodFrom) / 1000)).sort((a, b) => a - b)[0] ?? null, activity: state.data.activity || [], tz: state.site.timezone });
  return note ? `<p class="small muted">${esc(note)}</p>` : ''; };
// named: say what each step was about, for a robot's history, which holds several.
export function historyHtml(events, { named = false } = {}) {
  if (!events.length) return '<p class="muted">No step is listed for this yet.</p>';
  return `<ol class="ap-hist">${events.map(e => `<li data-step="${e.step}"><time datetime="${new Date(e.at * 1000).toISOString()}">${esc(stamp(e.at))}</time><div><p class="ap-t">${e.step === 'comment' ? `“${esc(e.text)}”` : esc(e.text)}</p>
${named && e.what && !e.text.includes(e.what) ? `<p class="small">${esc(e.what)}</p>` : ''}<p class="small muted">${e.halberd ? 'Recorded by Halberd' : `${e.step === 'comment' ? 'Comment by' : 'By'} ${esc(who(e.who))}`}${e.eur != null ? `. €${Math.round(e.eur).toLocaleString('en-IE')}${e.basis ? `, from ${esc(e.basis)}` : ''}` : ''}</p></div></li>`).join('')}</ol>`;
}
function historyPage(kind, id, records) {
  const s = state.data.settings;
  const found = kind === 'finding' ? findFinding(siteFindings().list, id) : null;
  const robot = kind === 'robot' ? state.robots.find(r => r.serial === id) : null, job = kind === 'job' ? (s.jobs || []).find(j => j.id === id) : null, task = kind === 'task' ? (s.work || []).find(w => w.id === id) : null;
  const name = found ? `${found.title}, ${found.name}` : robot ? nameOf(robot) : job?.name || task?.title || '';
  const back = found ? [`#/finding/${encodeURIComponent(found.id)}`, 'The finding'] : robot ? [`#/robot/${encodeURIComponent(id)}`, name] : job ? [`#/job/${encodeURIComponent(id)}`, job.name] : ['#/approvals', 'Approvals'];
  const events = name ? historyOfSite(kind === 'job' ? { order: id } : { [kind]: found?.id || id }, records) : [];
  page(`${pageHead({ back, title: name ? `History of ${name}` : 'History not found', lead: name ? esc(events.length ? `${words(events.length, true)} ${events.length === 1 ? 'step is' : 'steps are'} listed, oldest first.` : 'No step is listed for this yet.') : '',
    sub: name && state.data.demo ? '<span class="prov simulated">Simulated</span>' : '' })}
${name ? `${reachNote()}${historyHtml(events, { named: kind === 'robot' || kind === 'job' })}` : '<p>Nothing on this site has that address. <a href="#/approvals">Open Approvals</a></p>'}`, 'approvals', 'wide');
}
