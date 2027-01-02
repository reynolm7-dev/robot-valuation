// Today (#/today): the greeting, the week's figures, what the output was, what needs you, jobs and this week. It loads when opened
// (docs/platform/24 §7), as the app starts on the overview.
import { markWaiting, soFar, finishTask, takeOn, stepHtml, runStep, PAST } from './work-page.js';
import { closeTask, openFor } from './engine/work.js';
import { countsText, settle as settleItem, findItem, currentWork } from './engine/inbox.js';
import { nextStep } from './limit.js';
import { areaOf } from './engine/steps.js';
import { mark } from './marks.js';
import { esc, when } from './api.js';
import { saveList } from './data.js';
import { shiftAt } from './engine/shifts.js';
import { trialLines } from './trial.js';
import { countedAt } from './engine/say.js';
import { hasService } from './engine/insights.js';
import { wins, partsRead, cycleStarts } from './engine/business.js';
import { signedOff } from './engine/scorecard.js';
import { siteInbox, ifHere } from './command.js';
import { $, eur, state, say, busy, page, nameOf, renderShell, frameSections, serviceOf, dayOf, trialNote, trialData, whyHours, outputRobot, dataEnd, num, ppc, eurPart, recordNow, fixList, fixCheck, fixStatus, myName, PERIODS, periodSpan, progressBar, jobRows, scoreFor, unreadNote, scoreTiles, dayStartOf, happenedHtml } from './app.js';

const fixGain = (c, ep) => c.status === 'checking' || c.gain == null ? '' : c.gain > 0 ? `${num(c.gain)} more parts${ep ? ` (${eur(c.gain * ep)})` : ''} in the ${c.ran} running hours after, from a faster pace` : `No extra parts in the ${c.ran} running hours after`;
// The latest fixes on Home, under the to-dos.
function fixesMini(n = 2) {
  const list = fixList().sort((a, b) => b.at - a.at).slice(0, n), ep = eurPart();
  if (!list.length) return '';
  return `<div class="fixmini cardfoot"><h3 class="minih">Fixes</h3><ul>${list.map(f => { const r = state.robots.find(y => y.serial === f.serial), c = fixCheck(f), g = fixGain(c, ep);
    return `<li><span><b>${esc(nameOf(r))}</b>: ${esc(f.checks.map(x => x.toLowerCase()).join(', '))}. ${esc(f.what)}, ${esc(dayOf(f.at))}.</span>${fixStatus(c)}${g ? `<span class="small muted">${esc(g)}</span>` : ''}</li>`; }).join('')}</ul><p class="small"><a href="#/money">All fixes on the Money page</a></p></div>`;
}
// Today's list: the first three of the inbox, with what can be done about each beside it.
const TODO = { crit: 'act', warn: 'watch', attn: 'todo', ok: 'ok', idea: 'todo' };
// One of them: its next step (engine/nextstep.js) on a secondary button, then Done. The row itself already opens what it is
// about, so a step that is a link there has no "Open" beside it. A task whose problem has gone has only the one thing to do.
function todoRow(x) {
  const step = nextStep(x), more = step.more.filter(m => m.do === 'take');   // an order or a line can also be made a task here
  return `<li class="${TODO[x.sev]}"><a href="${esc(x.href || '#/tasks')}"><span class="tdmark">${mark(TODO[x.sev])}</span><span class="tdtext"><b>${esc(x.name ? `${x.title}, ${x.name}` : x.title)}</b>${x.fact ? `<span class="small muted">${esc(x.fact)}</span>` : ''}</span>${step.href ? '' : '<span class="btn secondary small tdgo">Open</span>'}</a><span class="tdacts">${stepHtml({ ...step, more }, x.id, { quiet: true })}${x.source === 'fixed' || areaOf(x.id) ? '' : `<button type="button" class="linkbtn" data-todo="${esc(x.id)}" data-st="done">Done</button>`}</span></li>`;
}
function todoHtml(B) {
  const main = [...B.action, ...B.review, ...B.approval], more = main.length - 3;
  return `<h2 id="todoH" tabindex="-1">Needs you</h2>${main.length ? `<p class="small nycount" data-inbox="${countsText(B.counts)}">${countsText(B.counts)}${soFar()}</p><ul class="todo">${main.slice(0, 3).map(todoRow).join('')}</ul>${more > 0 ? `<p class="small muted"><a href="#/tasks">${num(more)} more on Tasks</a></p>` : ''}`
    : `<p class="result">${B.hand.length ? 'Nothing new. Someone has everything that needs doing.' : 'Nothing to do. Every robot is at its normal, and every job is on time.'}</p>`}${B.hand.length ? `<p class="small muted"><a href="#/tasks">${num(B.hand.length)} in hand</a></p>` : ''}${B.info.length ? `<h3 class="minih">When there is time</h3><ul class="tdinfo">${B.info.map(i => `<li><a href="${i.href}">${esc(i.title)}</a><span class="small muted">${esc(i.fact)}</span></li>`).join('')}</ul>` : ''}`;
}
// Done says what was done, where a repair can be checked. True when saved.
async function markTodo(x) {
  const by = myName(), at = Math.floor(Date.now() / 1000), save = (change, note, subject) => saveList(state.data, 'work', change, note.slice(0, 120), subject);
  // Someone may have it already, since the page was drawn: then their task is the one that is done.
  const has = () => openFor(currentWork(recordNow()?.list || [], state.data.settings.work || []), x.suggestion || { issue: x.id }), past = () => { say(PAST.text); return true; };
  if (!has() && !findItem(siteInbox(), x.id)) return past();
  if (x.source === 'fixed') { const got = await finishTask(x.task, () => save(l => l.some(t => t.id === x.task.id && t.state === 'open') ? closeTask(l, x.task.id, { by, now: at }) : null, `Closed the task ${x.title}`)); return got === 'past' ? past() : !!got; }
  if (x.source === 'check') { const cut = x.id.lastIndexOf(':'); return !!await (await import('./repair.js')).askRepair({ title: `${x.title}, ${x.name}`, serial: x.id.slice(0, cut), checks: [x.check], ok: 'Mark done' }); }
  if (x.source === 'george') { const got = has() ? { past: true } : await takeOn(state.data, x, { by, owner: by }), t = got?.past ? has() : got?.task; if (!got || got.wrong) return !!got;
    if (!t) return past(); await save(l => closeTask(l, t.id, { by, now: at }), `Done: ${x.title}`); if (got.past) say(`Closed: ${t.title}`); return true; }
  return await save(l => settleItem(l, x, { by, now: at }), `Done: ${x.title}${x.name ? `, ${x.name}` : ''}`, x.source === 'order' ? `job:${x.id.slice(6)}` : null) || past();
}
// A row's next step (work-page.js runStep), a task made here being in this person's name; then the page drawn again, with the
// focus on the same item's new button if it is still listed, else on the heading.
async function doTodo(button) {
  const id = button.dataset.item;
  // Focus waits for the page's windows to be drawn (frameSections), as moving a button or heading there would drop it.
  const again = ifHere(() => { homePage(); queueMicrotask(() => (document.querySelector(`.todo .nstep[data-item="${CSS.escape(id)}"]`) || document.querySelector('#todoH h2'))?.focus({ preventScroll: true })); });
  let got; try { got = await runStep(state.data, findItem(siteInbox(), id), button.dataset.next, { by: myName(), owner: myName(), button }); } catch (e) { say(e.message, true); return; }   // as it stands now, not as it was when the page was drawn
  if (!got) return;
  if (got.text) say(got.text);
  again();
}
export function homePage() {
  const d = state.data;
  if (!state.robots.length) { renderShell(); return page(`<h1>Welcome to Halberd</h1>
<p class="lead">Connect your first robot and this page fills with what your line made today, what it is worth and what to do next.</p>
${setupHtml()}`, 'home'); }
  const end = dataEnd(), out = outputRobot(), ep = eurPart(), tz = state.site.timezone;
  const reasonsGiven = state.robots.reduce((n, r) => n + whyHours(r).filter(h => d.settings.reasons?.[r.serial]?.[h.from] != null).length, 0);
  const lost = state.robots.reduce((n, r) => n + whyHours(r).length, 0);
  const w = wins({ output: out.hours, robots: state.robots.map(r => ({ name: nameOf(r), hours: r.hours })), cfg: state.site, now: end, partsPerCycle: ppc(), eurPerPart: ep, reasonsGiven, lostHours: lost });
  const trial = trialData();
  const B = siteInbox(), todo = [...B.action, ...B.review, ...B.approval], jobs = jobRows().filter(j => j.p.status !== 'done').slice(0, 3);
  const next = state.robots.map(r => ({ r, s: serviceOf(r) })).filter(x => x.s?.dueAt).sort((a, b) => a.s.dueAt - b.s.dueAt)[0] || state.robots.map(r => ({ r, s: serviceOf(r) })).find(x => x.s?.unknown);
  const hr = +new Date(end * 1000).toLocaleString('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' });
  const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
  const setup = setupSteps(), left = setup.filter(x => !x.done).length;
  page(`<div class="hhead"><h1>${esc(hello)}</h1><p class="lead">${esc(d.name)}, data to ${esc(when(end * 1000))}.</p>${trialNote()}</div>
<div class="hscore"><p class="small muted">Each of the last 7 days, and the week against the 7 days before. <a href="#/scorecard">Scorecard</a></p>${scoreTiles(7, { spark: true })}${unreadNote(scoreFor(state.robots, 7, 0, { factory: true }))}</div>
${left && !setupHidden() ? `<div class="cards"><div class="sguide">${setupHtml(setup, { hide: true })}</div></div>` : ''}
<div id="hout">${outputSection()}</div>
<div class="sechead"><h2 class="plainh">Work</h2></div>
<div class="cards c21"><div>${todoHtml(B)}${fixesMini()}</div>
<div><h2>Jobs</h2>${jobs.length ? `<ul class="jobmini">${jobs.map(j => `<li><a href="#/job/${encodeURIComponent(j.job.id)}"><span><b>${esc(j.job.name)}</b> <span class="muted small">${esc(j.job.customer || '')}</span></span><span class="jst ${j.p.status}">${esc(j.p.note)}</span></a>${progressBar(j.p)}<span class="small muted">${num(j.p.made)} of ${num(j.p.qty)}${j.p.eta ? `, done about ${esc(dayOf(j.p.eta))}` : ''}${j.p.due ? `, due ${esc(dayOf(j.p.due))}` : ''}</span></li>`).join('')}</ul>` : '<p class="small muted">No open jobs. Add a customer order and Halberd tracks it from the robot\'s own count.</p>'}
<p class="cardfoot"><a class="btn secondary" href="#/jobs">${jobs.length ? 'All jobs' : 'Add a job'}</a></p></div></div>
<div class="sechead"><h2 class="plainh">This week</h2></div>
<div class="cards c3"><div><h2>Wins this week</h2>${w.length ? `<ul class="wins">${w.map(x => `<li><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9"/></svg><span><b>${esc(x.title)}</b><span class="small muted">${esc(x.detail)}</span></span></li>`).join('')}</ul>` : '<p class="small muted">Wins show here as the weeks build up: a best shift, more parts than last week, days without a safety stop.</p>'}</div>
<div><h2>Next service</h2>${next ? `<p><b>${esc(nameOf(next.r))}</b>, ${next.s.overdue ? 'overdue' : next.s.unknown ? 'no date yet' : `about ${esc(dayOf(next.s.dueAt))}`}</p><p class="small muted">${next.s.says ? esc(next.s.says) : `${num(next.s.used)} of ${num(next.s.everyHours)} hours switched on since the last one`}.</p>` : '<p class="small muted"><a href="#/settings">Add your service interval</a> and the next due date shows here.</p>'}</div>
${trial ? `<div><h2>Since Halberd started</h2><p class="small muted">Week ${trial.week}, from ${esc(dayOf(trial.start))}.</p><ul class="hlist"><li id="trialFound" hidden></li>${trialLines(trial).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p class="small cardfoot"><a href="#/trial">Trial scorecard</a></p></div>` : `<div><h2>Tools</h2><ul class="hlinks"><li><a href="#/shifts">Sign off a shift</a></li><li><a href="#/handover">Shift handover sheet</a></li><li><a href="#/why">Why the program stopped</a></li><li><a href="#/explore">Explore your data</a></li><li><a href="#/notes">Notes from the floor</a></li><li><a href="#/tv">Shop-floor TV board</a></li><li><a href="#/apps">All apps and connections</a></li></ul></div>`}</div>
<div class="cards ${trial ? 'c2' : 'c1'}"><div><h2>What happened</h2>${happenedHtml(5)}<p class="small cardfoot"><a href="#/timeline">See the timeline</a></p></div>
${trial ? `<div><h2>Tools</h2><ul class="hlinks"><li><a href="#/shifts">Sign off a shift</a></li><li><a href="#/handover">Shift handover sheet</a></li><li><a href="#/why">Why the program stopped</a></li><li><a href="#/explore">Explore your data</a></li><li><a href="#/notes">Notes from the floor</a></li><li><a href="#/tv">Shop-floor TV board</a></li><li><a href="#/apps">All apps and connections</a></li></ul></div>` : ''}</div>`, 'home', 'wide');
  markWaiting(B.counts);
  document.querySelectorAll('[data-todo]').forEach(b => b.onclick = () => { const again = ifHere(homePage); busy(b, async () => { if (await markTodo(todo.find(x => x.id === b.dataset.todo))) again(); }); });
  document.querySelectorAll('.todo button[data-next]').forEach(b => b.onclick = () => doTodo(b));
  bindRail();
  // What was found comes from the findings record, which loads after the page is up.
  if (trial) import('./findings.js').then(m => { const li = $('trialFound'); if (li) { li.textContent = trialLines({ ...trial, found: m.siteFindings().trial.findings })[0]; li.hidden = false; } }).catch(() => { /* the other lines still stand */ });
  if ($('hideSetup')) $('hideSetup').onclick = () => { try { localStorage.setItem(setupKey(), '1'); } catch {} homePage(); say('Setup guide hidden. Settings still has every step.'); };
  renderShell();
}
// The output panel on Home: one period at a time (picked at its top), with the total against the period before, the
// parts over time, the breakdown into good and scrap, the split by shift and the robots that ran longest.
const homeView = { period: 'today' };
function railBars(bs, label, { W = 320, H = 132 } = {}) {
  const L = 40, R = 4, T = 8, B = 20, max = Math.max(1, ...bs.map(b => b.parts || 0));
  const nice = (() => { const e = 10 ** Math.floor(Math.log10(max)), m = max / e; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; })();
  const bw = (W - L - R) / bs.length, gap = Math.min(2, bw * 0.2), y = v => T + (1 - v / nice) * (H - T - B);
  const grid = [nice, nice / 2, 0].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"${v ? ' class="g"' : ''}/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('');
  const bars = bs.map((b, k) => `<g><title>${esc(b.tip)}</title>${b.parts ? `<rect class="hnow" x="${(L + k * bw + gap).toFixed(1)}" y="${y(b.parts).toFixed(1)}" width="${Math.max(1, bw - 2 * gap).toFixed(1)}" height="${(y(0) - y(b.parts)).toFixed(1)}"/>` : ''}<rect x="${(L + k * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent"/></g>`).join('');
  const ticks = bs.map((b, k) => b.tick ? `<text x="${(L + k * bw + bw / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle">${esc(b.tick)}</text>` : '').join('');
  return `<svg class="hbars rbars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${bars}${ticks}</svg>`;
}
function outputSection() {
  const p = homeView.period, sp = periodSpan(p), out = outputRobot(), ep = eurPart(), n = ppc(), site = state.site, tz = site.timezone;
  const parts = partsRead(out.hours, sp.from, sp.to, n), first = Math.min(...out.hours.map(h => Date.parse(h.periodFrom) / 1000));
  const prev = first <= sp.prev[0] + 3600 ? partsRead(out.hours, sp.prev[0], sp.prev[1], n) : null;
  const delta = parts == null ? 'No readings came in this period.' : prev ? `<span class="delta ${parts >= prev ? 'up' : 'down'}">${parts >= prev ? '+' : '−'}${Math.abs(Math.round((parts / prev - 1) * 100))}%</span> against ${esc(sp.vs)} (${num(prev)} parts)` : `Nothing to set it against yet: no data for ${esc(sp.vs)}.`;
  const hm = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const dd = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const bs = sp.step === 'hour'
    ? Array.from({ length: 24 }, (_, k) => { const a = sp.from + k * 3600, v = a < sp.to ? partsRead(out.hours, a, Math.min(sp.to, a + 3600), n) : null;
        return { parts: v, tip: `${hm(a)}, ${a >= sp.to ? 'still to come' : v == null ? 'no readings' : `${num(v)} parts`}`, tick: k % 6 === 0 ? hm(a) : '' }; })
    : Array.from({ length: sp.days }, (_, k) => { const a = dayStartOf(sp.from + k * 86400 + 43200), b = Math.min(sp.to, dayStartOf(a + 86400 + 43200)), v = partsRead(out.hours, a, b, n);
        return { parts: v, tip: `${dd(a)}, ${v == null ? 'no readings' : `${num(v)} parts`}`, tick: k === 0 || k === sp.days - 1 || (sp.days > 7 && k === sp.days >> 1) ? new Date(a * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' }) : '' }; });
  const q = signedOff(state.data.settings.signoffs, sp.from, sp.to);
  // Parts by shift, from each cycle's start hour; cycles outside every shift go under "Outside shifts".
  const by = new Map();
  if (!site.noShifts) for (const s of cycleStarts(out.hours, sp.from, sp.to)) { const at = shiftAt(Math.floor(s / 3600) * 3600, site), k = at ? site.shifts[at.shift].name : 'Outside shifts'; by.set(k, (by.get(k) || 0) + n); }
  const shifts = [...by].sort((a, b) => b[1] - a[1]), hrs = (sp.to - sp.from) / 3600;
  const run = state.robots.map(r => ({ r, h: r.hours.filter(h => { const a = Date.parse(h.periodFrom) / 1000; return a >= sp.from && a < sp.to; })
    .reduce((t, h) => t + (h.summary?.productiveShare || 0) * (h.summary?.poweredMinutes || 0) / 60, 0) })).sort((a, b) => b.h - a.h).slice(0, 3);
  return `<div class="sechead"><h2 class="plainh">Output</h2><label class="rpick">Period <select id="homePeriod">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}"${k === String(p) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
<div class="cards c211"><div><h2>Parts made</h2><div class="rtot"><span class="hbig">${num(parts)}</span><span class="hunit">parts</span>${ep && parts != null ? `<span class="rval">${eur(parts * ep)}</span>` : ''}</div>
<p class="small">${delta}</p>
${bs.some(b => b.parts) ? railBars(bs, `Parts made each ${sp.step}, ${PERIODS[p].toLowerCase()}`, { W: 600, H: 170 }) : '<p class="small muted">No parts counted in this period.</p>'}
<p class="small muted cardfoot">Counted at ${esc(countedAt(nameOf(out), state.robots.length))}${n > 1 ? `, ${n} parts a cycle` : ''}.${ep ? ` Valued at €${ep.toFixed(2)} a part.` : ' <a href="#/settings">Say what a part is worth</a> to see euro.'}</p></div>
<div><h2>Breakdown</h2><dl class="hkv"><dt>Counted by Halberd</dt><dd>${num(parts)}</dd>
<dt>Scrap at sign-off</dt><dd>${q ? `−${num(q.scrap)}` : '<a href="#/shifts">None yet</a>'}</dd>
<dt class="rtotal">Good parts</dt><dd class="rtotal">${num(parts == null ? null : parts - (q?.scrap || 0))}</dd></dl>
<p class="small muted cardfoot">${q ? `Scrap from ${q.shifts} shift sign-off${q.shifts === 1 ? '' : 's'} in this period.` : 'No shift signed off in this period, so no scrap is taken off.'}</p></div>
<div><h2>Where it ran</h2><h3 class="minih">By shift</h3>${site.noShifts ? '<p class="small muted"><a href="#/settings/setShifts">Set your shifts</a> to split output by shift.</p>' : shifts.length ? `<ul class="rlist">${shifts.map(([k, v]) => `<li><span>${esc(k)}</span><b>${num(v)} <span class="small muted">${Math.round(v / parts * 100)}%</span></b></li>`).join('')}</ul>` : '<p class="small muted">No parts counted in this period.</p>'}
<h3 class="minih">Longest running</h3><ul class="rlist">${run.map(x => `<li><span><a href="#/robot/${encodeURIComponent(x.r.serial)}">${esc(nameOf(x.r))}</a></span><b>${x.h.toFixed(1)} h${hrs > 0 ? ` <span class="small muted">${Math.round(x.h / hrs * 100)}%</span>` : ''}</b></li>`).join('')}</ul></div></div>`;
}
function bindRail() {
  const sel = $('homePeriod'); if (!sel) return;
  sel.onchange = () => { homeView.period = sel.value; $('hout').innerHTML = outputSection(); frameSections($('hout')); bindRail(); $('homePeriod').focus(); };
}
// The setup guide: one task open at a time, the first one not done, each with what it gives and one button.
const setupKey = () => `halberd-setup-hidden-${state.data?.id}`;
function setupHidden() { try { return localStorage.getItem(setupKey()) === '1'; } catch { return false; } }
function setupSteps() {
  const s = state.data.settings;
  return [
    { done: state.robots.length > 0, text: 'Connect a robot', href: '#/connect', go: 'Connect a robot', why: 'Add your site, run the ten-second setup check on the factory PC, then start the monitor. It sends one summary an hour, read-only.' },
    { done: !state.site.noShifts, text: 'Set your shifts', href: '#/settings/setShifts', go: 'Set shifts', why: 'Output, the handover sheet and the best-shift win all follow your shift times. Until then planned time is the hours each robot usually runs.' },
    { done: state.robots.length > 0 && state.robots.every(r => s.robots?.[r.serial]?.name), text: 'Name each robot', href: '#/settings', go: 'Name robots', why: 'Names like "Cell 3: deburr and pack" show everywhere instead of serial numbers.' },
    { done: +s.eurPerPart > 0, text: 'Say what a part is worth', href: '#/settings', go: 'Add part value', why: 'Turns parts into euro on this page, in the trial scorecard and in every report.' },
    { done: !!(s.hooks?.chat || s.hooks?.workorder) || !!state.data.demo, text: 'Send alerts to your team chat', href: '#/settings/setHooks', go: 'Add chat alerts', why: 'Act now alerts post to Teams, Slack or Google Chat, so they reach a phone straight away.' },
    { done: hasService(s.service), text: 'Add the service interval', href: '#/settings', go: 'Add interval', why: 'Halberd then says when each robot\'s service falls due, by hours switched on, months or cycles, and adds it to your calendar.' },
  ];
}
function setupHtml(steps = setupSteps(), { hide = false } = {}) {
  const done = steps.filter(x => x.done).length, first = steps.findIndex(x => !x.done);
  const box = ok => `<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="2.5" width="15" height="15"/>${ok ? '<path d="M6 10l3 3 5-6"/>' : ''}</svg>`;
  return `<h2>Set up ${esc(state.data?.name || 'your site')}</h2>
<p class="small sghead"><span class="muted">${done} of ${steps.length} tasks done. Each one makes Halberd more useful.</span>${hide ? '<button type="button" class="linkbtn" id="hideSetup">Hide the guide</button>' : ''}</p>
<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Setup done"><span style="width:${done / steps.length * 100}%"></span></div>
<div class="setup">${steps.map((x, k) => `<details name="setup" class="${x.done ? 'done' : ''}"${k === first ? ' open' : ''}><summary>${box(x.done)}<span>${esc(x.text)}</span></summary>
<div class="sgbody"><p class="small">${esc(x.why)}</p>${x.done ? '<p class="small muted">Done.</p>' : `<a class="btn" href="${x.href}">${esc(x.go || x.text)}</a>`}</div></details>`).join('')}</div>`;
}
