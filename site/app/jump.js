// Jump to: find a robot, an area, a page, a note or an action by name, or ask George. Arrows to choose, Enter to go. app.js loads this when
// it is first opened, from the header's button, / or Ctrl+K, so it isn't in what every visit starts with.
import { $, state, nameOf, isoDay, notesOf, subjectName, subjectLink, askGeorge } from './app.js';
import { machineHref } from './machine-words.js';
import { WORKSPACES, menuOf } from './workspaces.js';
import { findIn } from './agent.js';
import { esc } from './api.js';

function jumpItems() {
  const pages = [['Design system: colours, type and components', '#/system'], ['Overview: the command centre', '#/overview'], ['Fleet: every robot and machine', '#/fleet'], ['Tasks: work for people, and what George suggests', '#/tasks'], ['Work log: what each robot was asked to do', '#/worklog'], ['Production', '#/production'], ['Map', '#/map'], ['Findings: every problem found, and what came of it', '#/findings'], ['Maintenance', '#/maintenance'], ['Intelligence: what changed, predictions, trends, OEE and analytics', '#/intelligence'], ['Safety', '#/safety'], ['Financials: running costs and payback', '#/financials'], ['Today: output, to do and jobs', '#/today'], ['Jobs: customer orders', '#/jobs'], ['Timeline: everything that happened, with comments', '#/timeline'], ['Scorecard: output, uptime, OEE, downtime cost, utilisation', '#/scorecard'], ['Connections: what Halberd reads from, data quality and the equipment list', '#/connections'], ['Apps: rules, keys, exports and tools', '#/apps'], ['Routines: when this happens, then do that', '#/rules'], ['Notes from the floor: what people know about each robot', '#/notes'], ['Shift sign-off', '#/shifts'], ['Explore: any measure by day, shift or week, robots side by side', '#/explore'], ['Robots', '#/robots'], ['Line', '#/line'], ['Parts', '#/parts'], ['Periods: any period against the one before', '#/periods'], ['Money: labour saved, running costs and payback', '#/money'], ['Reports', '#/reports'], ['Settings', '#/settings'], ['Team: who is on this site, roles and invites', '#/team'], ['Your site\'s data: take a copy, or delete the site', '#/site-data'], ['Connect a robot', '#/connect'], ['Shift handover', '#/handover'], ['Week by week and goals', '#/weeks'], ['Why the program stopped', '#/why'], ['Shop-floor TV board', '#/tv'], ['Monthly summary', '#/month'], ['Trial scorecard', '#/trial'], ['Day 1 email for a trial', '#/dayone'], ['Factory plans: plan a factory before it is built', '#/factories']];
  // Every page of the four menus is here, by the menu's name when the list above has no line for it.
  if (__WORKSPACES__) for (const w of WORKSPACES) for (const x of menuOf(w, state.data)) for (const [k, t] of x.under.length ? x.under : [[x.key, x.label]]) if (!pages.some(([, h]) => h === `#/${k}`)) pages.push([`${t === x.label ? t : `${x.label}, ${t[0].toLowerCase()}${t.slice(1)}`}: ${w.label}`, `#/${k}`]);
  return [...state.robots.map(r => ({ label: nameOf(r), hint: [r.robot?.model, r.serial].filter(Boolean).join(', '), href: `#/robot/${encodeURIComponent(r.serial)}`, key: `${nameOf(r)} ${r.serial} ${r.robot?.model || ''}` })),
    // Humanoids and mobile robots from the fleet feed, and the areas of the floor plan.
    ...(state.data.fleet?.robots || []).map(R => ({ label: R.id, hint: [{ humanoid: 'Humanoid', amr: 'Mobile robot' }[R.kind] || R.kind, [R.maker, R.model].filter(Boolean).join(' '), R.area].filter(Boolean).join(', '), href: `#/fleet/${encodeURIComponent(R.id)}`, key: `${R.id} ${R.kind} ${R.maker || ''} ${R.model || ''} ${R.area || ''} ${R.kind === 'amr' ? 'mobile robot' : ''}` })),
    ...[...new Set((state.data.fleet?.robots || []).map(R => R.area).filter(Boolean))].map(A => ({ label: A, hint: 'Area on the map', href: '#/map', key: `${A} area` })),
    ...state.machines.map(({ m }) => ({ label: m.machine.name, hint: m.machine.model || m.machine.kind, href: machineHref(m.id), key: `${m.machine.name} ${m.machine.kind}` })),
    ...(state.data.settings.jobs || []).map(j => ({ label: j.name, hint: ['Job', j.customer].filter(Boolean).join(', '), href: `#/job/${encodeURIComponent(j.id)}`, key: `${j.name} ${j.customer || ''} job order` })),
    ...state.data.reports.filter(x => x.id && !x.soFar).slice(0, 30).map(x => ({ label: x.title || `Week to ${isoDay(x.week_ending)}`, hint: 'Report', href: `#/report/${encodeURIComponent(x.id)}`, key: `${x.title || ''} ${x.week_ending || ''} report` })),
    ...notesOf().slice(0, 60).map(n => ({ label: n.text.length > 70 ? `${n.text.slice(0, 70)}…` : n.text, hint: `Note on ${subjectName(n.subject)} by ${n.by}`, href: subjectLink(n.subject), key: `${n.text} ${n.by} ${subjectName(n.subject)} note` })),
    ...(state.data.activity || []).filter(x => x.kind === 'comment').slice(0, 50).map(x => ({ label: x.what.length > 70 ? `${x.what.slice(0, 70)}…` : x.what, hint: `Comment by ${x.who}`,
      href: x.subject?.startsWith('job:') ? `#/job/${encodeURIComponent(x.subject.slice(4))}` : x.subject?.startsWith('robot:') ? `#/robot/${encodeURIComponent(x.subject.slice(6))}/timeline` : '#/timeline', key: `${x.what} ${x.who} comment` })),
    ...(state.jumpFound || []).map(f => ({ label: f.title, hint: `Finding on ${f.name}`, href: `#/finding/${encodeURIComponent(f.id)}`, key: `${f.title} ${f.name} ${f.check} finding problem` })),
    ...pages.map(([label, href]) => ({ label, hint: 'Page', href, key: label })),
    // Actions: the things people most often come to do.
    ...[['Make a task', '#/tasks', 'add new task todo'], ['Start a new conversation with George', '#/agent/new', 'agent assistant chat ask new'], ['Show the floor plan', '#/map?view=plan', 'plan drawing widths'], ['Read the last 24 hours', '#/timeline', 'events timeline log today'], ['Report a problem or add a note', '#/notes', 'note problem known decision']]
      .map(([label, href, k]) => ({ label, hint: 'Action', href, key: `${label} ${k}` }))];
}

export function openJump() {
  if (!state.data) return;
  let dlg = $('jump'); if (dlg?.open) return;
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'jump'; dlg.className = 'jumpdlg';
    dlg.innerHTML = `<form method="dialog" class="jumpform"><label for="jumpQ" class="sr">Find a robot, area, page or action, or ask a question</label>
<input id="jumpQ" role="combobox" aria-expanded="true" aria-controls="jumpList" aria-autocomplete="list" autocomplete="off" placeholder="Robot, area, page, action or a question">
<ul id="jumpList" role="listbox" aria-label="Matches"></ul><p class="muted small">Arrows to choose, Enter to go, Esc to close.</p></form>`;
    document.body.append(dlg);
    let sel = 0, list = [];
    const draw = () => { const q = $('jumpQ').value.trim().toLowerCase();
      list = findIn(q, jumpItems()).slice(0, 8);
      // Anything typed can also go to George as a question, answered in the corner of the page you are on.
      const raw = $('jumpQ').value.trim(); if (raw.length > 2) list.push({ label: `Ask George: ${raw.length > 60 ? `${raw.slice(0, 60)}…` : raw}`, hint: 'Question', href: `#/agent?q=${encodeURIComponent(raw.slice(0, 240))}`, ask: raw.slice(0, 240) });
      sel = Math.min(sel, Math.max(0, list.length - 1));
      $('jumpList').innerHTML = list.length ? list.map((x, i) => `<li role="presentation"><a role="option" id="jumpO${i}" aria-selected="${i === sel}" tabindex="-1" href="${x.href}"><span>${esc(x.label)}</span><span class="muted small">${esc(x.hint)}</span></a></li>`).join('') : '<li class="muted">Nothing by that name.</li>';
      $('jumpQ').setAttribute('aria-activedescendant', list.length ? `jumpO${sel}` : ''); };
    const go = x => { dlg.close(); if (x?.ask) askGeorge($('jumpBtn'), { text: x.ask }); else if (x) location.hash = x.href.slice(1); };
    $('jumpQ').oninput = () => { sel = 0; draw(); };
    $('jumpQ').onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(1, list.length); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); go(list[sel]); } };
    $('jumpList').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go(list[+a.id.slice(5)]); } };
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.draw = draw;
  }
  $('jumpQ').value = ''; dlg.draw(); dlg.showModal(); $('jumpQ').focus();
  // The findings are worked out by code that loads when first needed; they join the list a moment later.
  import('./findings.js').then(m => { state.jumpFound = m.siteFindings().list.filter(f => f.open); dlg.draw(); }).catch(() => { /* the rest of the list still works */ });
}
