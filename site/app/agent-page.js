// The Agent page: where Halberd opens. A briefing of the week, the three things worth attention, and a thread of
// questions answered by Ask Halberd from this site's own data, with no AI service. A thread can be kept as an
// investigation with its own follow-ups. With ?agent=off the agent is treated as unavailable: the briefing and every
// other page still work, which is how Halberd behaves when an answer service is down.
import { navigationIntent } from './agent.js';

export const agentOff = () => new URLSearchParams(location.search).get('agent') === 'off';

const CHIPS = [['today', "What's happening today?"], ['output', 'Why is output down?'], ['maintenance', 'What maintenance comes first?'], ['downtime', 'How much did downtime cost?'], ['cost', 'Which robot costs the most?']];
const MODULES = [['overview', 'Overview', 'The command centre: status, output and priorities'], ['fleet', 'Fleet', 'Every robot and machine, with its profile'],
  ['maintenance', 'Maintenance', 'Condition, service and repairs'], ['intelligence', 'Intelligence', 'Findings, trends, anything unusual'], ['reports', 'Reports', 'Weekly and monthly reports']];

// Threads are kept in this browser, per site: { main: { turns }, <id>: { title, at, turns } }. A turn keeps what was
// typed and which question it matched, never the answer: answers are worked out again from the current data.
const key = site => `hb-threads:${site}`;
const load = site => { try { return JSON.parse(localStorage.getItem(key(site))) || {}; } catch { return {}; } };
const save = (site, t) => { try { localStorage.setItem(key(site), JSON.stringify(t)); } catch {} };

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const n0 = v => Math.round(v).toLocaleString('en-IE');
const signed = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n0(Math.abs(v))}`;

function brief(H, kit) {
  const C = kit.actx.changed, E = kit.actx.econ, A = kit.actx.anom;
  const tiles = [];
  if (C?.byAsset?.length) { const d = C.total.now - C.total.before, p = C.total.before ? d / C.total.before : 0;
    tiles.push(['Output', `${signed(d)} units`, `${p >= 0 ? '+' : '−'}${Math.abs(Math.round(p * 100))}% against last week`]); }
  else tiles.push(['Output', 'Not yet', 'Two weeks of data are needed to compare']);
  if (E?.per?.length) tiles.push(['Lost to faults and waiting', `${n0(E.lostUnits)} units`, E.lostEur != null ? `About €${n0(E.lostEur)} where demand went unmet` : 'Not priced: no margin set']);
  if (A) tiles.push(['Unusual', A.list.length ? n0(A.list.length) : 'Nothing', A.list.length ? `${A.list.length > 1 ? 'Days' : 'A day'} outside the usual range` : 'Every asset in its usual range']);
  return `<div class="ag-brief">${tiles.map(([k, v, s]) => `<div><span class="muted">${H.esc(k)}</span><b>${H.esc(v)}</b><span class="muted small">${H.esc(s)}</span></div>`).join('')}</div>`;
}

// The top three: insights first (lines short, Act now findings, spare time), then Watch findings from maintenance.
function top3(H, kit) {
  const items = kit.list.map(i => ({ lvl: i.kind === 'opportunity' ? 'ok' : 'act', title: i.title, sub: i.action, href: i.href, tag: { priority: 'Production', maintenance: 'Maintenance', opportunity: 'Opportunity' }[i.kind] }));
  if (items.length < 3) for (const r of kit.actx.rows || []) for (const f of r.findings || []) if (f.level === 'watch' && items.length < 3)
    items.push({ lvl: 'watch', title: `${r.name}: ${f.check.toLowerCase()}`, sub: f.detail, href: r.href, tag: 'Maintenance' });
  if (!items.length) return '<p class="result">Nothing needs attention this week: every line is at target and every asset at its normal.</p>';
  return `<ul class="ag-top">${items.slice(0, 3).map(i => `<li><a href="${i.href || '#/overview'}">${H.mark(i.lvl)}<span>${H.esc(i.title)}<small class="muted">${H.esc(i.sub || '')}</small></span><span class="tag">${H.esc(i.tag)}</span></a></li>`).join('')}</ul>`;
}

function turnHtml(H, kit, t, k, inThread) {
  const you = `<div class="ag-you"><p>${H.esc(t.text)}</p></div>`;
  if (!t.id) return `${you}<div class="ag-turn"><p class="ag-who"><b>Halberd</b></p><div class="answer ag-ans"><p>Halberd answers questions about output, downtime, maintenance, costs, faults, lines and each asset by name, from this site's own data. It does not guess at others. Try one of the questions below.</p></div></div>`;
  return `${you}<div class="ag-turn"><p class="ag-who"><b>Halberd</b> <span class="muted">From this site's recorded data</span></p><div class="answer ag-ans">${kit.answer(t.id, t.assetId)}
<p class="ag-acts">${inThread ? `<button type="button" class="secondary small" data-keep="${k}">Open as investigation</button>` : ''}</p></div></div>`;
}

export function agentPage(H, kit, threadId = 'main') {
  const site = H.siteKey(), all = load(site), off = agentOff();
  const inv = threadId !== 'main';
  const thread = all[threadId];
  if (inv && !thread) { location.replace('#/agent'); return; }
  const turns = thread?.turns || [];
  const invs = Object.entries(all).filter(([id]) => id !== 'main').sort((a, b) => b[1].at - a[1].at);
  const list = invs.length ? `<section class="ag-invs" aria-labelledby="agInvH"><h2 id="agInvH">Investigations</h2><ul>${invs.map(([id, t]) => `<li><a href="#/investigation/${id}"${id === threadId ? ' aria-current="page"' : ''}>${H.esc(t.title)}</a><span class="muted small">${t.turns.length} question${t.turns.length > 1 ? 's' : ''}</span></li>`).join('')}</ul></section>` : '';
  const composer = off ? '' : `<form class="ag-compose" id="agForm"><label class="vh" for="agQ">${inv ? 'Ask a follow-up in this investigation' : 'Ask Halberd'}</label>
<div><input id="agQ" type="text" maxlength="240" autocomplete="off" placeholder="${inv ? 'Ask a follow-up in this investigation' : 'Ask about output, downtime, maintenance or costs'}"><button class="btn" type="submit">Ask</button></div>
<div class="ag-chips">${CHIPS.map(([id, q]) => `<button type="button" class="vtab" data-ask="${id}">${H.esc(q)}</button>`).join('')}</div>
<p class="small muted">Built-in answers from this site's data, with no AI service. Each statement says whether it is a fact, a calculation, an estimate, a prediction or a recommendation. Halberd reads data and suggests; it does not send commands to machines.</p></form>`;
  const offNote = off ? `<div class="ag-off" role="status">${H.mark('watch')}<div><b>The agent is unavailable right now.</b><p class="muted">Questions are paused. Data, asset profiles, history, charts, alerts, tasks and reports all still work.</p></div></div>` : '';
  const head = inv ? H.pageHead({ back: ['#/agent', 'Agent'], title: thread.title, sub: `Investigation started ${new Date(thread.at).toLocaleDateString('en-IE', { day: 'numeric', month: 'long' })}. Answers are worked out again from the current data each time you open it.`,
    actions: `<button type="button" class="secondary small" id="agClose">Close investigation</button>` })
    : `<h1>${greeting()}</h1><p class="muted ag-sub">This week at ${H.esc(H.state.data.name || 'your factory')}, against the week before.</p>`;
  H.page(`<div class="ag">${head}${kit.sim}${offNote}
${inv ? '' : `${brief(H, kit)}<div class="ag-sec"><h2>Worth your attention</h2>${top3(H, kit)}</div>`}
${off ? `<div class="ag-sec"><h2>Go to</h2><ul class="ag-top">${MODULES.map(([id, t, s]) => `<li><a href="#/${id}">${H.mark('ok')}<span>${t}<small class="muted">${s}</small></span><span></span></a></li>`).join('')}</ul></div>`
    : `<div class="ag-thread" id="agThread" aria-live="polite">${turns.map((t, k) => turnHtml(H, kit, t, k, !inv)).join('')}</div>${turns.length && !inv ? '<p class="small"><button type="button" class="linkbtn" id="agClear">Clear this thread</button></p>' : ''}`}
${composer}${list}</div>`, 'agent', 'ag-page');
  if (off) return;
  const askIt = (text, id, assetId) => {
    text = String(text || '').trim(); if (!text) return;
    const dest = navigationIntent(text); if (dest) { location.hash = `#/${dest}`; return; }
    const m = id ? { id, assetId: assetId || null } : kit.match(text);
    const now = load(site), t = now[threadId] || { turns: [] };
    t.turns.push({ text, id: m?.id || null, assetId: m?.assetId || null, at: Date.now() });
    now[threadId] = t; save(site, now);
    agentPage(H, kit, threadId);
    const last = [...document.querySelectorAll('.ag-turn')].pop(); last?.scrollIntoView({ block: 'start' });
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
