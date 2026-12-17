// The Agent page: where Halberd opens. Two parts side by side (stacked on a phone):
//   The shift note: today's date, a one-sentence summary that leads with output, three figures, where the change came
//   from robot by robot, the jobs waiting for a decision (Approve or Dismiss, the same as on Tasks) and service coming up.
//   Ask Halberd: a thread of questions answered from this site's own data, with no AI service. A thread can be kept as
//   an investigation with its own follow-ups.
// With ?agent=off the agent is treated as unavailable: the note and every other page still work, questions pause and
// Halberd stops suggesting jobs, which is how it behaves when an answer service is down.
// Halberd only suggests. Approving a job makes a task for a person; nothing is sent to a machine.
import { navigationIntent } from './agent.js';
import { workView, approve, dismiss } from './engine/work.js';
import { jobSuggestions, markWaiting } from './work-page.js';
import { noteSummary } from './engine/brief.js';

export const agentOff = () => new URLSearchParams(location.search).get('agent') === 'off';

const CHIPS = [['today', "What's happening today?"], ['output', 'Why is output down?'], ['maintenance', 'What maintenance comes first?'], ['downtime', 'How much did downtime cost?'], ['cost', 'Which robot costs the most?']];
const MODULES = [['overview', 'Overview', 'The command centre: status, output and priorities'], ['fleet', 'Fleet', 'Every robot and machine, with its profile'],
  ['maintenance', 'Maintenance', 'Condition, service and repairs'], ['intelligence', 'Intelligence', 'Findings, trends, anything unusual'], ['reports', 'Reports', 'Weekly and monthly reports']];
const JOBS_SHOWN = 4;

// Threads are kept in this browser, per site: { main: { turns }, <id>: { title, at, turns } }. A turn keeps what was
// typed and which question it matched, never the answer: answers are worked out again from the current data.
const key = site => `hb-threads:${site}`;
const load = site => { try { return JSON.parse(localStorage.getItem(key(site))) || {}; } catch { return {}; } };
const save = (site, t) => { try { localStorage.setItem(key(site), JSON.stringify(t)); } catch {} };

const greeting = (h = new Date().getHours()) => h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
const n0 = v => Math.round(v).toLocaleString('en-IE');
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n0(Math.abs(v))}`;
const nowS = () => Math.floor(Date.now() / 1000);

// Jobs for the note: the same suggestions as Tasks (work-page.js), less those already approved or dismissed.
function jobsFor(H, kit) {
  const v = workView({ items: H.state.data.settings?.work || [], suggestions: jobSuggestions(kit) });
  return { jobs: v.approval, open: v.open.length };
}

const shapeOf = kind => kind === 'opportunity' ? 'ok' : kind === 'watch' ? 'watch' : 'act';
const TAG = { priority: 'Production', maintenance: 'Maintenance', opportunity: 'Opportunity', watch: 'Watch' };

function noteHtml(H, kit, jobs, open) {
  const C = kit.actx.changed, E = kit.actx.econ, A = kit.actx.anom, esc = H.esc;
  const today = new Date().toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' });
  const sim = H.state.data.demo || /simulated/i.test(H.state.data.name || '');

  const tally = [];
  if (C?.byAsset?.length) { const d = C.total.now - C.total.before, p = C.total.before ? d / C.total.before : 0;
    tally.push([signed(d), `units made against last week (${Math.abs(p) < 0.005 ? 'under 1%' : `${p >= 0 ? '+' : '−'}${Math.abs(Math.round(p * 100))}%`})`, d > 0 ? 'up' : '']); }
  else tally.push(['Not yet', 'Two weeks of data are needed to compare output', '']);
  if (E?.per?.length) tally.push([n0(E.lostUnits), `units lost to faults and waiting. ${E.lostEur != null ? `About €${n0(E.lostEur)} where demand went unmet` : 'Not priced: no margin set'}`, '']);
  if (A) tally.push([A.list.length ? n0(A.list.length) : 'None', A.list.length ? `${A.list.length > 1 ? 'days' : 'day'} outside the usual range` : 'every asset in its usual range', '']);

  // Where the change came from: one axis at zero, gains to the right and losses to the left, scaled together.
  const moved = (C?.byAsset || []).filter(a => Math.abs(a.diff) >= 1).slice(0, 6);
  let gain = '';
  if (moved.length) {
    const pos = Math.max(0, ...moved.map(a => a.diff)), neg = Math.max(0, ...moved.map(a => -a.diff)), span = pos + neg || 1, z = neg / span * 100;
    const d = C.total.now - C.total.before;
    const cause = (C.byCause || []).find(c => c.cause !== 'planned' && Math.sign(c.units) === Math.sign(d));
    gain = `<div class="agn-sec"><h2>Where the ${d >= 0 ? 'gain' : 'drop'} came from <a href="#/intelligence">See it on Intelligence</a></h2>
<ul class="agn-gain" aria-label="Change in units by robot, this week against last">${moved.map(a => { const w = Math.abs(a.diff) / span * 100;
      return `<li><a href="${esc(a.asset.href || '#/fleet')}">${esc(a.asset.name)}</a><span class="agn-bar" aria-hidden="true"><i class="${a.diff < 0 ? 'neg' : ''}" style="left:${(a.diff < 0 ? z - w : z).toFixed(1)}%;width:${Math.max(w, 0.8).toFixed(1)}%"></i><s style="left:${z.toFixed(1)}%"></s></span><b>${signed(a.diff)}</b></li>`; }).join('')}</ul>
${cause ? `<p class="agn-fine">Most of the change came through ${esc(cause.label.toLowerCase())}: ${signed(cause.units)} units across every asset.</p>` : ''}</div>`;
  }

  const shown = jobs.slice(0, JOBS_SHOWN);
  const jobRow = (j, k) => `<li><span class="agn-shape ${shapeOf(j.kind)}" role="img" aria-label="${TAG[j.kind] || 'Job'}"></span><div><strong>${esc(j.title)}</strong>${j.action ? `<p>${esc(j.action)}</p>` : ''}
<p class="agn-by">Suggested by Halberd.${j.href ? ` <a href="${esc(j.href)}">See the evidence</a>` : ''}</p></div>
<div class="agn-acts"><button type="button" class="agn-yes" data-job-ok="${k}">Approve</button><button type="button" class="agn-no" data-job-no="${k}">Dismiss</button></div></li>`;
  const jobsBlock = `<div class="agn-sec"><h2>Jobs for today <a href="#/tasks">All tasks${open ? ` (${open} open)` : ''}</a></h2>
${shown.length ? `<ul class="agn-jobs">${shown.map(jobRow).join('')}</ul>${jobs.length > shown.length ? `<p class="agn-fine"><a href="#/tasks">${jobs.length - shown.length} more waiting in Tasks</a></p>` : ''}`
    : `<p class="agn-empty">${kit.agentOff ? 'Halberd is paused, so it is not suggesting jobs. Tasks people added are in Tasks.' : 'Nothing needs a decision. Every suggestion has been approved or dismissed.'}</p>`}</div>`;

  const svc = (kit.rows || []).filter(r => r.service && (r.service.overdue || r.service.days != null))
    .sort((a, b) => (a.service.overdue ? -1 : a.service.days) - (b.service.overdue ? -1 : b.service.days)).slice(0, 3);
  const coming = svc.length ? `<div class="agn-sec"><h2>Coming up</h2><ul class="agn-coming">${svc.map((r, i) => `<li><b>${r.service.overdue ? 'Overdue' : `About ${r.service.days} working day${r.service.days === 1 ? '' : 's'}`}</b><span>${esc(r.name)} service${i === 0 && !r.service.overdue ? ', at its current pace' : ''}</span></li>`).join('')}</ul></div>` : '';

  return `<article class="ag-note" aria-labelledby="agNoteH">
<p class="agn-date"><span>${esc(today)}, this week against last</span>${sim ? '<span class="agn-stamp">Simulated data</span>' : ''}</p>
<h1 id="agNoteH">${greeting()}</h1>
<p class="agn-sum">${esc(noteSummary({ changed: C, waiting: jobs }))}</p>
<div class="agn-tally">${tally.map(([v, s, c]) => `<div><b class="${c}">${esc(v)}</b><small>${esc(s)}</small></div>`).join('')}</div>
${gain}${jobsBlock}${coming}
<p class="agn-foot"><span>${n0((kit.rows || []).length)} assets read at ${esc(H.state.data.name || 'this site')}. Approving makes a task for a person; nothing is sent to a machine.</span></p>
</article>`;
}

function turnHtml(H, kit, t, k, inThread) {
  const you = `<div class="ag-you"><p>${H.esc(t.text)}</p></div>`;
  if (!t.id) return `${you}<div class="ag-turn"><div class="answer ag-ans"><p>Halberd answers questions about output, downtime, maintenance, costs, faults, lines and each asset by name, from this site's own data. It does not guess at others. Try one of the questions below.</p></div></div>`;
  return `${you}<div class="ag-turn"><div class="answer ag-ans">${kit.answer(t.id, t.assetId)}
<p class="ag-acts">${inThread ? `<button type="button" class="secondary small" data-keep="${k}">Keep as investigation</button>` : ''}</p></div></div>`;
}

export function agentPage(H, kit, threadId = 'main') {
  const site = H.siteKey(), all = load(site), off = agentOff();
  const inv = threadId !== 'main';
  const thread = all[threadId];
  if (inv && !thread) { location.replace('#/agent'); return; }
  const turns = thread?.turns || [];
  const invs = Object.entries(all).filter(([id]) => id !== 'main').sort((a, b) => b[1].at - a[1].at);
  const list = invs.length ? `<div class="ag-invs"><h2 id="agInvH">Investigations</h2><ul aria-labelledby="agInvH">${invs.map(([id, t]) => `<li><a href="#/investigation/${id}"${id === threadId ? ' aria-current="page"' : ''}>${H.esc(t.title)}</a><span class="muted small">${t.turns.length} question${t.turns.length > 1 ? 's' : ''}</span></li>`).join('')}</ul></div>` : '';
  const composer = off ? '' : `<form class="ag-compose" id="agForm"><label class="vh" for="agQ">${inv ? 'Ask a follow-up in this investigation' : 'Ask Halberd'}</label>
<div class="ag-chips">${CHIPS.map(([id, q]) => `<button type="button" class="vtab" data-ask="${id}">${H.esc(q)}</button>`).join('')}</div>
<div class="ag-box"><input id="agQ" type="text" maxlength="240" autocomplete="off" placeholder="${inv ? 'Ask a follow-up in this investigation' : 'Ask about output, downtime, maintenance or costs'}"><button class="btn" type="submit">Ask</button></div>
<p class="small muted ag-fine">Built-in answers from this site's data, with no AI service. Each line says whether it is a fact, a calculation, an estimate, a prediction or a recommendation.</p></form>`;
  const offNote = off ? `<div class="ag-off" role="status">${H.mark('watch')}<div><b>The agent is unavailable right now.</b><p class="muted">Questions are paused. Data, asset profiles, history, charts, alerts, tasks and reports all still work.</p></div></div>` : '';
  const thr = `<div class="ag-thread" id="agThread" aria-live="polite">${turns.map((t, k) => turnHtml(H, kit, t, k, !inv)).join('')}</div>${turns.length && !inv ? '<p class="small ag-clear"><button type="button" class="linkbtn" id="agClear">Clear this thread</button></p>' : ''}`;
  const goTo = `<div class="ag-ask"><div class="ag-askhead"><h2>Go to</h2></div><ul class="ag-top">${MODULES.map(([id, t, s]) => `<li><a href="#/${id}">${H.mark('ok')}<span>${t}<small class="muted">${s}</small></span><span></span></a></li>`).join('')}</ul></div>`;

  if (inv) {
    const head = H.pageHead({ back: ['#/agent', 'Agent'], title: thread.title, sub: `Investigation started ${new Date(thread.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' })}. Answers are worked out again from the current data each time you open it.`,
      actions: `<button type="button" class="secondary small" id="agClose">Close investigation</button>` });
    H.page(`<div class="ag">${head}${kit.sim}${offNote}${off ? '' : thr}${composer}${list}</div>`, 'agent', 'ag-page');
  } else {
    const { jobs, open } = jobsFor(H, kit);
    markWaiting(jobs.length);
    const ask = off ? goTo : `<div class="ag-ask"><div class="ag-askhead"><h2>Ask Halberd</h2><span class="muted small">Answers from this site's data</span></div>${turns.length ? '' : '<p class="ag-intro">Ask about this week at your factory: pick a question below or type your own.</p>'}${thr}${composer}</div>`;
    H.page(`<div class="ag-desk">${kit.sim}${offNote}<div class="ag-cols">${noteHtml(H, kit, jobs, open)}<aside class="ag-side" aria-label="Ask Halberd">${ask}${list}</aside></div></div>`, 'agent', 'wide');
    bindJobs(H, kit, jobs, threadId);
  }
  if (off) return;
  const askIt = (text, id, assetId) => {
    text = String(text || '').trim(); if (!text) return;
    const dest = navigationIntent(text); if (dest) { location.hash = `#/${dest}`; return; }
    const m = id ? { id, assetId: assetId || null } : kit.match(text);
    const now = load(site), t = now[threadId] || { turns: [] };
    t.turns.push({ text, id: m?.id || null, assetId: m?.assetId || null, at: Date.now() });
    now[threadId] = t; save(site, now);
    agentPage(H, kit, threadId);
    const box = document.getElementById('agThread'), last = [...document.querySelectorAll('.ag-you')].pop();
    if (box && last) box.scrollTop = last.offsetTop - box.offsetTop - 8;
    if (inv) last?.scrollIntoView({ block: 'start' });
    document.getElementById('agQ')?.focus({ preventScroll: true });
  };
  document.getElementById('agForm').onsubmit = e => { e.preventDefault(); askIt(document.getElementById('agQ').value); };
  document.querySelectorAll('[data-ask]').forEach(b => { b.onclick = () => askIt(b.textContent, b.dataset.ask); });
  document.querySelectorAll('[data-keep]').forEach(b => { b.onclick = () => {
    const now = load(site), t = now.main.turns[+b.dataset.keep], id = `i${Date.now().toString(36)}`;
    now[id] = { title: t.text.replace(/\?$/, ''), at: Date.now(), turns: [t] }; save(site, now);
    location.hash = `#/investigation/${id}`; }; });
  const clear = document.getElementById('agClear');
  if (clear) clear.onclick = () => { const now = load(site); delete now.main; save(site, now); agentPage(H, kit, threadId); };
  const close = document.getElementById('agClose');
  if (close) close.onclick = () => { const now = load(site); delete now[threadId]; save(site, now); H.say('Investigation closed.'); location.hash = '#/agent'; };
  // A link from another page (#/agent?q=changed, #/agent?q=asset&id=…) asks its question here once, then the
  // address goes back to #/agent so a reload doesn't ask it again.
  const p = new URLSearchParams(location.hash.split('?')[1] || '');
  if (!inv && p.get('q')) {
    const text = kit.question(p.get('q'), p.get('id'));
    history.replaceState(null, '', `${location.pathname}${location.search}#/agent`);
    if (text) askIt(text, p.get('q'), p.get('id'));
  }
}

// Approve and Dismiss on the note do what they do on Tasks: the decision is saved with the site (in this browser for
// the demo), with a line in the activity log. Approving here leaves the owner and due date to be set on Tasks.
function bindJobs(H, kit, jobs, threadId) {
  if (!H.saveList) return;
  const items = () => H.state.data.settings?.work || [];
  const save = (list, note) => H.saveList(H.state.data, 'work', list, note);
  const after = msg => { H.say(msg); agentPage(H, kit, threadId); document.querySelector('.agn-jobs button, .agn-empty')?.focus?.(); };
  document.querySelectorAll('[data-job-ok]').forEach(b => b.onclick = () => { const s = jobs[+b.dataset.jobOk];
    H.busy(b, async () => { await save(approve(items(), s, { by: H.myName(), now: nowS() }), `Approved Halberd's suggestion: ${s.title}`.slice(0, 120)); after('Approved. It is an open task now; set its owner and due date in Tasks.'); }); });
  document.querySelectorAll('[data-job-no]').forEach(b => b.onclick = () => { const s = jobs[+b.dataset.jobNo];
    H.busy(b, async () => { await save(dismiss(items(), s, { by: H.myName(), now: nowS() }), `Dismissed Halberd's suggestion: ${s.title}`.slice(0, 120)); after('Dismissed. Halberd will not suggest it again while it stays the same.'); }); });
}
