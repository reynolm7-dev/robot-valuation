// The Inbox with the four workspaces on (UI-02 screen 1): six groups of short rows, one main button to a row, one filter row, and a
// side panel with the rest of the item that is open. The rules are in engine/inbox-groups.js. tasks-page.js gives it each item's full
// row, drawn as on Tasks, for the panel, and binds what is in it.
import { INBOX_FILTERS, groupsOf, groupOrder, parseInbox, inboxQuery, passesInbox } from './engine/inbox-groups.js';
import { nextStep, roleOn } from './limit.js';
import { mkSvg } from './marks.js';
import { esc, when } from './api.js';
import { stepHtml, inboxRead } from './work-page.js';
import { missedNote, looking } from './overview-head.js';
import { freshHtml } from './fresh.js';

const SAY = { crit: 'Act now', warn: 'Watch', attn: 'Due soon' };
const GROUPS = [['attention', 'wkAction', 'Needs attention'], ['approval', 'wkApprove', 'Awaiting approval'], ['todo', 'wkOpen', 'To do'], ['progress', 'wkProgress', 'In progress'], ['recent', 'wkRecent', 'Recently changed']];
const DID = { closed: 'Done', dismissed: 'Dismissed', wrong: 'Closed as not a problem', reopened: 'Opened again' };
const wide = () => matchMedia('(min-width: 721px)').matches;

// x: what the page works from: { B, work, findings, me, now, counts, full(row), main(task), check(task), dueText, stage, known, later }.
// Returns { html, lead, filter, rows }.
export function inboxView(x) {
  const filter = parseInbox(location.hash), on = Object.keys(filter).some(k => k !== 'item'), all = groupsOf(x.B, x), whole = inboxRead.whole(), rows = [];
  const keep = list => on ? list.filter(r => passesInbox(r, filter, x.now)) : list;
  const every = [...GROUPS.map(g => g[0]), 'completed', 'older'].flatMap(k => all[k]), chosen = filter.item && every.find(r => r.key === filter.item);
  if (filter.item && !chosen && whole) { delete filter.item; history.replaceState(null, '', inboxAddress(filter)); }   // answered or gone: Undo should not find the panel open
  const names = f => { const i = f.item || {}; return { title: i.title || f.task?.title || `${(f.finding?.id || '').split(':')[1]?.replace(/-/g, ' ') || 'A problem'}`.replace(/^./, c => c.toUpperCase()), about: i.name || '' }; };
  // Each open item says how old its machine's reading is; a row only when that is not now, or the list would say "Live" twenty times.
  const lateness = i => { const f = i.source !== 'readers' && x.freshOf(i); return f?.old || f?.state === 'closed' ? ` ${freshHtml(f)}.` : ''; };
  const line = r => { const i = r.item, t = r.task;
    if (r.did) return `${DID[r.did]} by ${esc(r.by || 'someone')}, ${esc(when(r.at * 1000))}.${r.finding?.cause ? ` "${esc(r.finding.cause)}"` : ''}`;
    if (i) return i.checking ? 'Halberd is checking the repair.' : `${esc(i.fact || '')}${lateness(i)}${i.source === 'george' ? ' Suggested by George.' : ''}`;
    return [t.state === 'done' ? `${x.stage(t)}Done by ${esc(t.closedBy || 'someone')}, ${esc(when(t.closedAt * 1000))}.` : t.owner ? `With ${esc(t.owner)}.` : 'Nobody has it yet.', t.state === 'open' && t.started ? 'Started.' : '', x.dueText(t.due)].filter(Boolean).join(' '); };
  const act = r => { if (r.did || r.item?.checking) return ''; if (r.task) return r.task.state === 'done' ? (r.task.unchecked ? x.check(r.task) : '') : x.main(r.task);
    return r.item.source === 'fixed' ? x.main(r.item.task) : stepHtml(nextStep(r.item), r.item.id, { quiet: true, more: false }); };
  // Where the open item leads, when its buttons don't: its own title does on Tasks, and here the panel's heading has its place.
  const record = r => { const t = r.task || r.item?.task, href = r.item?.href || (t && x.leads(t)); if (!href || href === '#/tasks' || nextStep(r.item || null).href === href) return '';
    return `<p class="ib-open-it"><a href="${esc(href)}">${/^#\/finding\//.test(href) ? 'Open the finding' : 'Open what it is about'}</a></p>`; };
  const row = r => { const k = rows.push(r) - 1, n = names(r), sev = r.item?.sev;
    return `<li class="wk-row ib-row${r === chosen ? ' ib-on' : ''}" data-item="${esc(r.key)}"><span class="ib-mk">${SAY[sev] ? `${mkSvg(sev)}<span class="vh">${SAY[sev]}: </span>` : ''}</span>
<div class="ib-main"><button type="button" class="ib-t" data-show="${k}" aria-expanded="${r === chosen}"${r === chosen ? ' aria-controls="ibPanel"' : ''}><b>${esc(n.title)}</b>${n.about ? ` <span>${esc(n.about)}</span>` : ''}</button><p class="small muted">${line(r)}</p></div><div class="wk-acts">${act(r)}</div></li>`; };
  const group = ([k, id, title]) => { const list = keep(all[k]); return list.length ? `<section class="wk-grp" aria-labelledby="${id}"><h2 id="${id}" tabindex="-1">${title}${whole || k === 'recent' ? ` <span class="wk-n">${list.length}</span>` : ''}</h2><ul class="wk-list">${list.map(row).join('')}</ul></section>` : ''; };
  const lists = groupOrder(roleOn()).map(k => group(GROUPS.find(g => g[0] === k))).join(''), done = keep(all.completed), old = keep(all.older), fold = (cls, title, body, open) => `<details class="ib-fold ${cls}"${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
  const quiet = on ? 0 : x.known.length + x.later.length, none = !x.B.counts.total && whole && !on;
  const clock = new Date(x.now * 1000).toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', hour12: false });
  const select = ([k, f]) => { const people = [...new Set([...x.work.map(t => t.owner), ...(filter.who && filter.who !== '-' ? [filter.who] : [])].filter(Boolean))].sort().map(p => [p, p]), options = k === 'who' ? [...people, ...f.options] : f.options;
    return `<label>${f.label} <select data-ibf="${k}"><option value="">${f.all}</option>${options.map(([v, w]) => `<option value="${esc(v)}"${filter[k] === v ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select></label>`; };
  const shown = new Set([...rows, ...done, ...old]).size, bar = `<details class="jb-filterbox ib-filter"${on || wide() ? ' open' : ''}><summary>Filter the list</summary><div class="jb-filter">${Object.entries(INBOX_FILTERS).map(select).join('')}${on ? `<p class="small muted" role="status">Showing ${shown} of ${every.length}. <button type="button" class="linkbtn" id="ibClear">Show everything</button></p>` : ''}</div></details>`;
  const n = chosen && names(chosen), body = !chosen ? '' : `<div class="wk-grp ib-side"><aside id="ibPanel" class="ib-panel" aria-labelledby="ibPanelH"><div class="ib-ph"><h2 id="ibPanelH" tabindex="-1">${esc(n.title)}</h2><button type="button" class="quiet ib-x" id="ibClose" aria-label="Close ${esc(n.title)}">Close</button></div>
${n.about ? `<p class="ib-about">${esc(n.about)}</p>` : ''}${(f => f ? `<p class="small ib-fresh">${freshHtml(f)}</p>` : '')(chosen.did ? null : x.freshOf(chosen.item || chosen.task))}${chosen.did && !chosen.task ? `<p>${line(chosen)}</p><p><a href="#/finding/${encodeURIComponent(chosen.finding.id)}">Open the finding</a></p>` : `<ul class="wk-list">${x.full(chosen)}</ul>${record(chosen)}`}</aside></div>`;
  const html = `${missedNote(x.B.missed || [])}${bar}<div class="ib${chosen ? ' ib-open' : ''}"><div class="ib-lists">${none ? `<p class="ib-none">Nothing needs anyone. Last checked ${clock}.</p>` : ''}${lists || (on ? '<p class="ib-none">Nothing here matches the filter.</p>' : '')}
${done.length ? fold('ib-done', `Completed in the last 14 days <span class="wk-n">${done.length}</span>`, `<ul class="wk-list">${done.map(row).join('')}</ul>`, done.includes(chosen)) : ''}
${old.length ? fold('ib-old', `Completed before that <span class="wk-n">${old.length}</span>`, `<ul class="wk-list">${old.map(row).join('')}</ul>`, old.includes(chosen)) : ''}
${quiet ? fold('ib-later', `When there is time <span class="wk-n">${quiet}</span>`, `<ul class="wk-list">${x.known.map(x.knownRow).join('')}${x.later.map(x.laterRow).join('')}</ul>`) : ''}</div>${body}</div>`;
  return { html, filter, rows, lead: whole ? '' : `${looking} through every list.` };
}

// go(filter, focus): the page's own redraw, with the address set. Arrow keys move through the rows; Escape closes the panel.
export function bindInbox({ filter, rows }, go) {
  const page = document.getElementById('page'), at = key => `.ib-row[data-item="${CSS.escape(key)}"] .ib-t`, titles = () => [...page.querySelectorAll('.ib-t')].filter(b => b.offsetParent);
  const close = () => { const { item, ...rest } = filter; go(rest, at(item)); };
  page.querySelectorAll('.ib-t').forEach(b => { b.onclick = () => { const key = rows[+b.dataset.show].key; if (key === filter.item) close(); else go({ ...filter, item: key }, '#ibPanelH'); };
    b.onkeydown = e => { const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault(); const all = titles(); all[all.indexOf(b) + step]?.focus(); }; });
  page.querySelectorAll('[data-ibf]').forEach(s => s.onchange = () => { const k = s.dataset.ibf, { item, ...rest } = filter; go({ ...rest, [k]: s.value }, `[data-ibf="${k}"]`); });
  const x = document.getElementById('ibClose'), all = document.getElementById('ibClear'), panel = document.getElementById('ibPanel');
  if (x) x.onclick = close; if (all) all.onclick = () => go({}, '[data-ibf]');
  page.querySelector('.ib').onkeydown = e => { if (e.key === 'Escape' && panel && !document.querySelector('dialog[open]')) { e.preventDefault(); close(); } };
}
export const inboxAddress = f => `${location.pathname}${location.search}#/tasks${inboxQuery(f)}`;
