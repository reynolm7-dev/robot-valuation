// People (#/people): who can run, set up and repair each machine, the safety records kept beside them, and each machine's own
// records. #/people/safety, #/people/machines[/<id>], #/people/report/<YYYY-MM>. A robot's record has the same block
// (machineBlock). The rules are engine/people.js and engine/safetylog.js; this file draws them and saves what people write.
// Halberd keeps records. It does not judge that a cell is safe.
import { page, pageHead, state, say, ask, busy, words, dataEnd, serviceOf } from './app.js';
import { allRows, safetyIncidents, fleetEnd } from './command.js';
import { loadRecords, recordsOf, saveRecord, removeRecord, newId } from './records.js';
import { serviceAsk } from './engine/insights.js';
import { SKILLS, cleanPerson, coverage, attention as teamAttention, demoRecords } from './engine/people.js';
import { cleanIncident, cleanAssessment, cleanAcceptance, cleanTooling, cleanLife, latestAssessments, reviewState, limitRows, LIMITS, safetyCounts, monthReport, monthOf, attention as safetyAttention, longDate, machineChoices } from './engine/safetylog.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const KINDS = ['person', 'incident', 'assessment', 'tooling', 'life', 'acceptance'], DAY = 86400;
const tz = () => state.site?.timezone || 'Europe/Dublin';
const assetsOf = () => { const a = allRows(); return [...a.rows, ...a.machines].map(r => ({ id: r.id, name: r.name, kind: r.kind, href: r.href })); };
const endOf = () => dataEnd() || fleetEnd(state.data.fleet) || Date.now() / 1000;
// Today: the end of the demo's data, or the day it is at the factory.
const todayOf = () => dayIn(state.data.demo ? endOf() : Date.now() / 1000);
const short = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const monthName = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-IE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const load = assets => loadRecords(state.data, KINDS, state.data.demo ? demoRecords(state.data.factory, assets, endOf()) : {});
const all = kind => recordsOf(state.data, kind);
const subjectOf = asset => asset?.kind === 'arm' ? `robot:${asset.id}` : 'site';

const field = (label, name, value = '', attrs = '') => `<label>${label} <input name="${name}" value="${esc(value)}"${attrs.includes('type=') ? '' : ' type="text"'} ${attrs}></label>`;
const dateField = (label, name, value = '', attrs = '') => field(label, name, value, `type="date" ${attrs}`);
const dayIn = t => new Intl.DateTimeFormat('sv-SE', { timeZone: tz() }).format(new Date(t * 1000));
const assetSelect = (assets, value = '', label = 'Machine or cell', first = 'Choose one') => `<label>${label} <select name="asset"><option value="">${first}</option>${assets.map(a => `<option value="${esc(a.id)}"${a.id === value ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>`;
const formHtml = (id, title, body, submit) => `<form class="pe-form" data-form="${id}" hidden aria-label="${esc(title)}"><p class="pe-ft">${esc(title)}</p>${body}<div class="row pe-acts"><button type="submit">${submit}</button><button type="button" class="secondary" data-cancel="${id}">Cancel</button></div></form>`;
const table = (heads, rows, cls = '') => `<div class="tablewrap"><table class="ftable stack-sm ${cls}"><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const status = (level, word) => `<span class="status ${level === 'ok' ? 'ok' : level === 'watch' ? 'watch' : 'off'}">${mark(level === 'ok' ? 'ok' : level === 'watch' ? 'watch' : 'none')}${word}</span>`;

// Opening, filling and saving the forms inside `root`. forms: { [id]: { fill(key, form), save(formData, form, key) } }.
function bindForms(root, forms, redraw) {
  const head = solid => document.querySelector('.phacts button[data-open]')?.classList.toggle('secondary', !solid);
  const open = (id, key = '') => {
    root.querySelectorAll('form[data-form]').forEach(x => { x.hidden = true; }); head(false);
    const f = root.querySelector(`[data-form="${id}"]`); f.reset(); f.dataset.key = key; f.hidden = false; forms[id].fill?.(key, f);
    f.querySelector('input:not([type="hidden"]), select, textarea')?.focus(); f.scrollIntoView({ block: 'nearest' });
  };
  root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => open(b.dataset.open, b.dataset.key));
  root.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => { const f = b.closest('form'), key = f.dataset.key; f.hidden = true; head(true);
    (root.querySelector(`[data-open="${b.dataset.cancel}"][data-key="${CSS.escape(key)}"]`) || root.querySelector(`[data-open="${b.dataset.cancel}"]`))?.focus(); });
  root.querySelectorAll('form[data-form]').forEach(f => f.onsubmit = e => { e.preventDefault(); const id = f.dataset.form;
    busy(f.querySelector('[type=submit]'), async () => { const done = await forms[id].save(new FormData(f), f, f.dataset.key); if (done === false) return;
      say(done || 'Saved.'); redraw(`[data-open="${id}"]`); }); });
}
const put = (form, values) => { for (const [k, v] of Object.entries(values)) if (form.elements[k]) form.elements[k].value = v ?? ''; };

// ---- What needs someone --------------------------------------------------------------------------------------------------------
function needsOf(assets, today) {
  const safety = safetyAttention({ incidents: all('incident'), assessments: all('assessment'), life: all('life'), assets, today });
  return [...safety, ...teamAttention({ people: all('person'), assets, today })];
}
const NEEDS_FIRST = 6;
function needsHtml(needs, more) {
  if (!needs.length) return '';
  const item = (n, i) => `<li><a href="${esc(n.href)}">${mark('watch')}<span><b>${esc(n.title)}</b> <span class="muted">${esc(n.name)}</span><span class="small muted pe-sub">${esc(n.fact)} ${esc(n.next)}</span></span></a><button type="button" class="secondary small" data-need="${i}" aria-label="${esc(`${n.step}: ${n.name}`)}">${n.step}</button></li>`;
  return `<section class="pe-need" aria-labelledby="peNeed"><h2 id="peNeed">Needs someone <span class="pe-n">${needs.length}</span></h2><ul>${needs.slice(0, more ? needs.length : NEEDS_FIRST).map(item).join('')}</ul>${!more && needs.length > NEEDS_FIRST ? `<p><button type="button" class="linkbtn" id="peMore">Show all ${needs.length}</button></p>` : ''}</section>`;
}
function leadOf(needs, empty) {
  if (empty) return 'Write down who can run, set up and repair each machine, and keep the safety records beside it.';
  if (!needs.length) return 'Nothing here needs anyone today.';
  const n = f => needs.filter(x => x.id.startsWith(f)).length;
  const bits = [[n('people:incident:'), 'open incident or near miss', 'open incidents or near misses'], [n('people:review:'), 'risk assessment to review', 'risk assessments to review'],
    [n('people:only:'), 'machine short of a second person', 'machines short of a second person'], [n('people:until:'), 'training running out', 'trainings running out'], [n('people:warranty:'), 'warranty ending', 'warranties ending']]
    .filter(x => x[0]).map(([k, one, many], i) => `${words(k, !i)} ${k === 1 ? one : many}`);
  return `${bits.length < 2 ? bits[0] : `${bits.slice(0, -1).join(', ')} and ${bits.at(-1)}`}.`;
}

// A row's one next step: the form it names, opened on the view that has it.
function takeStep(n) {
  const root = document.getElementById('page');
  if (n.form === 'team') { const h = root.querySelector('#peTeam h2, h2#peTeam'); h?.focus({ preventScroll: true }); h?.scrollIntoView({ block: 'center' }); return; }
  root.querySelector(`[data-open="${n.form}"]${n.form === 'assessment' ? '' : `[data-key="${CSS.escape(n.key)}"]`}`)?.click();
  if (n.form === 'assessment') { const s = root.querySelector('[data-form="assessment"] [name=asset]'); if (s) s.value = n.key; }
}

// ---- The team ----------------------------------------------------------------------------------------------------------------------
function whoCell(list, listed) {
  if (!listed) return '<span class="muted">Not filled in</span>';
  if (!list.length) return status('watch', 'Nobody');
  const names = list.map(x => `<span class="pe-who">${esc(x.name)}${x.soon ? `, <span class="muted">until ${esc(short(x.until))}</span>` : ''}</span>`).join('');
  return list.length === 1 ? `${status('watch', 'One person')}<span class="pe-sub">${names}</span>` : names;
}
function canText(p, assets) {
  const by = new Map();
  for (const s of p.skills || []) { const a = assets.find(x => x.id === s.asset); if (!a) continue; const k = SKILLS.filter(x => s.can.includes(x)).join(', '); (by.get(k) || by.set(k, []).get(k)).push(a.name + (s.until ? ` (until ${short(s.until)})` : '')); }
  return [...by].map(([k, names]) => `<span class="pe-sub"><b>${esc(k[0].toUpperCase() + k.slice(1))}:</b> ${names.length === assets.length && assets.length > 1 && !names.some(n => n.includes('(until')) ? 'every machine' : esc(names.join(', '))}</span>`).join('') || '<span class="muted">Nothing yet</span>';
}
function peopleView(assets, today) {
  const people = [...all('person')].sort((a, b) => a.name.localeCompare(b.name)), rows = coverage({ people, assets, today });
  const skillRow = a => `<div class="pe-skill" role="group" aria-label="${esc(a.name)}"><b>${esc(a.name)}</b><span class="pe-can">${SKILLS.map(k => `<label class="check"><input type="checkbox" name="can:${esc(a.id)}" value="${k}"> ${k[0].toUpperCase() + k.slice(1)}</label>`).join('')}</span><label class="pe-until">Until, if it runs out <input type="date" name="until:${esc(a.id)}"></label></div>`;
  const form = formHtml('person', 'Name or role, and what they can do', `${field('Name or role', 'name', '', 'maxlength="60" required autocomplete="off" placeholder="Setter, early shift"')}
<div class="pe-skills">${assets.map(skillRow).join('')}</div><p class="small muted">Keep to what is here. No notes on how anyone works, and nothing about health.</p>`, 'Save');
  return `<div class="cards c1"><div><h2>Who can do what</h2>${!people.length ? '<p class="empty"><b>No one is listed yet.</b> Add a name or a role and tick what they can do.</p>'
    : table(['Machine', 'Run', 'Set up', 'Repair'], rows.map(r => `<tr><td data-label="Machine"><b>${esc(r.asset.name)}</b></td>${SKILLS.map(k => `<td data-label="${k[0].toUpperCase() + k.slice(1)}">${whoCell(r.by[k], r.listed)}</td>`).join('')}</tr>`), 'pe-cover')}</div></div>
<div class="cards c1"><div><h2 id="peTeam" tabindex="-1">The team</h2>${form}${people.length ? table(['Name or role', 'Can', '<span class="vh">Actions</span>'], people.map(p => `<tr><td data-label="Name or role"><b>${esc(p.name)}</b></td><td data-label="Can">${canText(p, assets)}</td>
<td class="pe-rowacts"><button type="button" class="linkbtn" data-open="person" data-key="${esc(p.id)}" aria-label="Edit ${esc(p.name)}">Edit</button><button type="button" class="linkbtn" data-remove="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></td></tr>`), 'pe-team') : ''}
<p class="small muted">A skill past its date no longer counts above. Halberd keeps nothing else about anyone.</p></div></div>`;
}
function bindPeople(root, assets, redraw) {
  bindForms(root, { person: {
    fill: (id, f) => { const p = all('person').find(x => x.id === id); if (!p) return; put(f, { name: p.name });
      for (const s of p.skills || []) { f.querySelectorAll(`[name="can:${CSS.escape(s.asset)}"]`).forEach(c => { c.checked = s.can.includes(c.value); }); put(f, { [`until:${s.asset}`]: s.until }); } },
    save: async (fd, f, id) => { const was = all('person').find(x => x.id === id);
      // Skills on machines no longer on the site are kept as they were.
      const gone = (was?.skills || []).filter(s => !assets.some(a => a.id === s.asset));
      const p = cleanPerson({ name: fd.get('name'), skills: [...assets.map(a => ({ asset: a.id, can: fd.getAll(`can:${a.id}`), until: fd.get(`until:${a.id}`) })), ...gone] });
      await saveRecord(state.data, 'person', { id: id || newId(), rev: was?.rev, ...p }, { note: 'Updated the team and skills', subject: 'site' }); },
  } }, redraw);
  root.querySelectorAll('[data-remove]').forEach(b => b.onclick = async () => { const p = all('person').find(x => x.id === b.dataset.remove);
    if (!await ask(`Remove ${p.name} from the team?`, 'Remove')) return;
    busy(b, async () => { await removeRecord(state.data, 'person', p.id, { note: 'Removed someone from the team', subject: 'site' }); say('Removed.'); redraw('[data-open="person"]'); }); });
}

// ---- Safety records -------------------------------------------------------------------------------------------------------------
const KIND = { incident: 'Incident', 'near-miss': 'Near miss' };
const nameIn = (assets, id) => assets.find(a => a.id === id)?.name || (id ? 'A machine no longer listed' : 'The site');
function incidentRow(i, assets) {
  return `<li class="pe-item"><div><p><b>${KIND[i.kind] || 'Incident'}, ${esc(nameIn(assets, i.asset))}</b> <span class="muted small">${esc(short(i.date))}</span> ${i.closed ? status('ok', `Closed ${esc(short(i.closed))}`) : status('watch', 'Open')}</p>
<p>${esc(i.what)}</p><p class="small muted">${i.looked ? `Looked into by ${esc(i.looked)}. ` : 'Nobody has looked into it yet. '}${i.changed ? `Changed: ${esc(i.changed)}` : 'What changed is not written yet.'}</p></div>
<button type="button" class="linkbtn" data-open="incident" data-key="${esc(i.id)}" aria-label="Update: ${esc(i.what.slice(0, 60))}">Update</button></li>`;
}
function testRow(t, assets) {
  return `<li class="pe-item"><div><p><b>${esc(nameIn(assets, t.asset))}</b> <span class="muted small">${esc(short(t.date))}</span> ${status(t.passed ? 'ok' : 'watch', t.passed ? 'Passed' : 'Not passed')}</p>
<p class="small muted">Signed by ${esc(t.signed)}.${t.note ? ` ${esc(t.note)}` : ''}</p><details><summary class="small">${t.checks.length} ${t.checks.length === 1 ? 'check' : 'checks'}</summary><ul class="small">${t.checks.map(c => `<li>${esc(c.what)}: ${c.pass ? 'passed' : 'not passed'}</li>`).join('')}</ul></details></div></li>`;
}
function safetyView(assets, today) {
  const incidents = [...all('incident')].sort((a, b) => !!a.closed - !!b.closed || b.date.localeCompare(a.date));
  const latest = latestAssessments(all('assessment')), listed = assets.filter(a => latest.has(a.id) || a.kind === 'arm');
  const tests = [...all('acceptance')].sort((a, b) => b.date.localeCompare(a.date));
  const state_ = a => { const s = reviewState(a, today); return s === 'ok' ? status('ok', 'In date') : status('watch', s === 'overdue' ? 'Past review date' : 'Review due'); };
  const incidentForm = formHtml('incident', 'What happened and what changed', `<div class="pe-grid"><label>Kind <select name="kind"><option value="near-miss">Near miss</option><option value="incident">Incident</option></select></label>
${dateField('Day it happened', 'date', today, 'required')}${assetSelect(assets, '', 'Where', 'Somewhere else on site')}</div>
<label>What happened <textarea name="what" rows="3" maxlength="400" required></textarea></label>
<div class="pe-grid">${field('Who looked into it', 'looked', '', 'maxlength="60" autocomplete="off" placeholder="A role, such as fitter"')}${dateField('Closed on, when nothing more is to be done', 'closed')}</div>
<label>What changed <textarea name="changed" rows="2" maxlength="400"></textarea></label>`, 'Save');
  const assessForm = formHtml('assessment', 'A risk assessment and its review date', `<div class="pe-grid">${assetSelect(assets)}${field('Where it is kept, or its number', 'ref', '', 'maxlength="160" required autocomplete="off"')}${dateField('Made on', 'date', today, 'required')}${dateField('Review by', 'review', '', 'required')}</div>`, 'Save');
  const testForm = formHtml('acceptance', 'An acceptance test for a cell', `<div class="pe-grid">${assetSelect(assets)}${dateField('Day of the test', 'date', today, 'required')}</div>
<fieldset class="pe-checks"><legend>Checks, and whether each passed</legend>${[1, 2, 3, 4, 5, 6].map(n => `<div class="pe-check"><label>Check ${n} <input type="text" name="c${n}" maxlength="160"></label><label class="check"><input type="checkbox" name="p${n}"> Passed</label></div>`).join('')}</fieldset>
${field('Note', 'note', '', 'maxlength="400"')}${field('Signed by', 'signed', '', 'maxlength="60" required autocomplete="off" placeholder="A name or a role"')}<p class="small muted">Once signed it cannot be changed or removed. A new test is a new record.</p>`, 'Sign and keep');
  return `<div class="cards c1"><div><h2>Incidents and near misses</h2><p class="small muted">This is not a legal accident report. Write what happened to the work and the machine, with no names and no medical details.</p>${incidentForm}
${incidents.length ? `<ul class="pe-list">${incidents.map(i => incidentRow(i, assets)).join('')}</ul>` : '<p class="empty"><b>Nothing recorded.</b> A near miss written down is one you can fix before it is more.</p>'}</div></div>
<div class="cards c1"><div><h2>Risk assessments</h2><p class="pe-bar"><button type="button" class="secondary" data-open="assessment" data-key="">Add an assessment</button></p>${assessForm}
${listed.length ? table(['Cell', 'Kept at', 'Made', 'Review by', 'State'], listed.map(a => { const r = latest.get(a.id);
    return `<tr><td data-label="Cell"><b>${esc(a.name)}</b></td><td data-label="Kept at">${r ? esc(r.ref) : '<span class="muted">None recorded</span>'}</td><td data-label="Made">${r ? esc(short(r.date)) : ''}</td><td data-label="Review by">${r ? esc(short(r.review)) : ''}</td><td data-label="State">${r ? state_(r) : status('none', 'Not recorded')}</td></tr>`; })) : ''}
<p class="small muted">Halberd records the assessment and reminds you of its date. It does not judge whether a cell is safe.</p></div></div>
<div class="cards c1"><div><h2>Acceptance tests</h2><p class="pe-bar"><button type="button" class="secondary" data-open="acceptance" data-key="">Record a test</button></p>${testForm}
${tests.length ? `<ul class="pe-list">${tests.map(t => testRow(t, assets)).join('')}</ul>` : '<p class="empty"><b>No tests recorded.</b> Write what a new cell was checked against and who signed it.</p>'}</div></div>`;
}
function bindSafety(root, assets, redraw) {
  const asset = id => assets.find(a => a.id === id);
  bindForms(root, {
    incident: { fill: (id, f) => { const i = all('incident').find(x => x.id === id), list = f.elements.asset;
        list.querySelectorAll('[data-gone]').forEach(o => o.remove());
        for (const a of machineChoices(assets, i?.asset).filter(a => a.gone)) { const o = new Option(a.name, a.id); o.dataset.gone = ''; list.append(o); }
        if (i) put(f, i); },
      save: async (fd, f, id) => { const was = all('incident').find(x => x.id === id), x = cleanIncident(Object.fromEntries(fd));
        await saveRecord(state.data, 'incident', { id: id || newId(), rev: was?.rev, ...x }, { note: `${id ? 'Updated' : 'Recorded'} ${x.kind === 'incident' ? 'an incident' : 'a near miss'}${x.asset ? `: ${nameIn(assets, x.asset)}` : ''}`, subject: subjectOf(asset(x.asset)) }); } },
    assessment: { save: async fd => { const x = cleanAssessment(Object.fromEntries(fd));
      await saveRecord(state.data, 'assessment', { id: newId(), ...x }, { note: `Added a risk assessment: ${nameIn(assets, x.asset)}`, subject: subjectOf(asset(x.asset)) }); } },
    acceptance: { save: async fd => {
      const x = cleanAcceptance({ ...Object.fromEntries(fd), checks: [1, 2, 3, 4, 5, 6].map(n => ({ what: fd.get(`c${n}`), pass: fd.get(`p${n}`) != null })) });
      if (!await ask(`Sign this test as ${x.signed}? It is kept as ${x.passed ? 'passed' : 'not passed'} and cannot be changed afterwards.`, 'Sign it', { danger: false })) return false;
      await saveRecord(state.data, 'acceptance', { id: newId(), ...x }, { note: `Signed an acceptance test: ${nameIn(assets, x.asset)}`, subject: subjectOf(asset(x.asset)) });
      return 'Signed and kept.'; } },
  }, redraw);
}

// ---- One machine's records: the life record, its maker's limits and the tooling log ---------------------------------------------------
const lifeOf = id => all('life').find(l => l.asset === id);
function serviceLine(robot) {
  const sv = robot && serviceOf(robot);
  if (!robot) return 'Not counted for this machine';
  if (!sv) return 'No interval set. <a href="#/settings">Set one in Settings</a>';
  const day = s => esc(short(new Date(s * 1000).toISOString().slice(0, 10)));
  const last = sv.unknown ? '' : sv.fromService ? `Last ${day(sv.since)}. ` : `No service date recorded${sv.says ? '' : `, so hours are counted from the first reading held, ${day(sv.since)}`}. `;
  return last + (sv.says ? `${esc(sv.says)}.` : sv.overdue ? `Due now, ${Math.round(-sv.left).toLocaleString('en-IE')} hours past.` : `${Math.round(sv.left).toLocaleString('en-IE')} hours switched on left of ${Math.round(sv.everyHours).toLocaleString('en-IE')}.`) + (sv.note ? ` ${esc(sv.note)}.` : '') + (sv.unknown || sv.note ? ` <a href="#/settings">${serviceAsk(sv)}</a>` : '');
}
const LIMIT_STATE = { over: ['watch', 'Over the limit'], near: ['watch', 'Within 10% of it'], within: ['ok', 'Under it'], partial: ['none', 'Part of its life only'], 'no-limit': ['none', 'No limit typed'], 'no-reading': ['none', 'No reading yet'] };
function machineHtml(asset) {
  const life = lifeOf(asset.id), robot = state.robots.find(r => r.serial === asset.id), today = todayOf();
  const log = all('tooling').filter(t => t.asset === asset.id).sort((a, b) => b.date.localeCompare(a.date));
  const dd = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`, or = v => v ? esc(short(v)) : '<span class="muted">Not written</span>';
  const lifeForm = formHtml('life', 'Life record and maker\'s limits', `<div class="pe-grid">${dateField('Installed', 'installed')}${dateField('Warranty ends', 'warranty')}${dateField('Retired', 'retired')}</div>
${robot ? `<fieldset class="pe-grid"><legend>Limits from the maker's papers for this robot. Leave empty what you do not have.</legend>${LIMITS.map(l => field(`${l.label}, ${l.unit}`, l.key, '', 'type="number" min="0" step="any" inputmode="decimal"')).join('')}</fieldset>` : ''}`, 'Save');
  const logForm = formHtml('tooling', 'A change to tooling or settings', `<div class="pe-grid">${dateField('Day', 'date', today, 'required')}${field('What was changed', 'what', '', 'maxlength="160" required autocomplete="off" placeholder="Gripper fingers, payload setting"')}${field('From', 'from', '', 'maxlength="80" autocomplete="off"')}${field('To', 'to', '', 'maxlength="80" autocomplete="off"')}${field('Who changed it', 'who', '', 'maxlength="60" autocomplete="off" placeholder="A role or a name"')}</div>`, 'Save');
  const rows = robot ? limitRows(life?.limits, robot.hours) : [];
  const assessed = latestAssessments(all('assessment')).get(asset.id), test = all('acceptance').filter(t => t.asset === asset.id).sort((a, b) => b.date.localeCompare(a.date))[0];
  return `<div class="pe-rec"><h2>Life record</h2><p class="pe-bar"><button type="button" class="secondary" data-open="life" data-key="">${life ? 'Change the life record' : 'Start the life record'}</button></p>${lifeForm}
<dl class="pe-dl">${dd('Installed', or(life?.installed))}${dd('Warranty', life?.warranty ? `${life.warranty < today ? 'Ended' : 'Ends'} ${esc(short(life.warranty))}` : or(null))}${dd('Service', serviceLine(robot))}${dd('Retired', life?.retired ? or(life.retired) : 'In use')}</dl>
${robot ? `<h2>Maker's limits</h2>${table(['Figure', 'Limit typed', 'From the readings', 'State'], rows.map(r => `<tr><td data-label="Figure"><b>${r.label}</b><span class="small muted pe-sub">${esc(r.says[0].toUpperCase() + r.says.slice(1))}.</span></td><td data-label="Limit typed">${r.limit == null ? '<span class="muted">None</span>' : `${r.limit.toLocaleString('en-IE')} ${r.unit}`}</td><td data-label="From the readings">${r.seen == null ? '<span class="muted">None</span>' : `${r.seen.toLocaleString('en-IE')} ${r.unit}<span class="small muted pe-sub">${esc(short(r.from))} to ${esc(short(r.to))}</span>`}</td><td data-label="State">${status(...LIMIT_STATE[r.state])}</td></tr>`), 'pe-limits')}
<p class="small muted">${state.data.demo && life?.demo ? 'The limits here are examples, not any maker\'s figures. ' : ''}A limit is what someone typed. Halberd holds no maker's figures and does not judge whether the robot is safe.</p>` : ''}
<h2>Tooling and settings log</h2><p class="pe-bar"><button type="button" class="secondary" data-open="tooling" data-key="">Add a change</button></p>${logForm}
${log.length ? table(['Day', 'What changed', 'From', 'To', 'Who'], log.map(t => `<tr><td data-label="Day">${esc(short(t.date))}</td><td data-label="What changed"><b>${esc(t.what)}</b></td><td data-label="From">${esc(t.from)}</td><td data-label="To">${esc(t.to)}</td><td data-label="Who">${esc(t.who)}</td></tr>`)) : '<p class="empty">No changes written down yet.</p>'}
<h2>Safety records</h2><dl class="pe-dl">${dd('Risk assessment', assessed ? `${esc(assessed.ref)}, review by ${esc(short(assessed.review))}${reviewState(assessed, today) === 'overdue' ? ', past its date' : ''}` : '<span class="muted">None recorded</span>')}${dd('Acceptance test', test ? `${test.passed ? 'Passed' : 'Not passed'} ${esc(short(test.date))}, signed by ${esc(test.signed)}` : '<span class="muted">None recorded</span>')}</dl>
<p><a href="#/people/safety">All safety records</a></p></div>`;
}
function bindMachine(root, asset, redraw) {
  bindForms(root, {
    life: { fill: (_, f) => { const l = lifeOf(asset.id); if (l) put(f, { ...l, ...l.limits }); },
      save: async fd => { const was = lifeOf(asset.id), x = cleanLife({ ...was?.limits, ...Object.fromEntries(fd), asset: asset.id });
        await saveRecord(state.data, 'life', { id: was?.id || `life-${asset.id}`.replace(/[^\w.:-]/g, '-').slice(0, 80), rev: was?.rev, ...x }, { note: `Updated the life record: ${asset.name}`, subject: subjectOf(asset) }); } },
    tooling: { save: async fd => { const x = cleanTooling({ ...Object.fromEntries(fd), asset: asset.id });
      await saveRecord(state.data, 'tooling', { id: newId(), ...x }, { note: `Logged a change on ${asset.name}: ${x.what}`, subject: subjectOf(asset) }); } },
  }, redraw);
}
// The block on a robot's own record (app-pages.js).
export async function machineBlock(el, id) {
  if (!el) return;
  try {
    const assets = assetsOf(), asset = assets.find(a => a.id === id); if (!asset) return;
    await load(assets);
    const draw = focus => { if (!el.isConnected) return; el.innerHTML = machineHtml(asset); bindMachine(el, asset, draw); if (focus) el.querySelector(focus)?.focus(); };
    draw();
  } catch (e) { el.innerHTML = `<p class="muted">These records could not be read. ${esc(e.message)}</p>`; }
}
function machinesView(assets, today) {
  const log = all('tooling');
  return `<div class="cards c1"><div><h2>Machines' records</h2>${table(['Machine', 'Installed', 'Warranty', 'Last change logged'], assets.map(a => { const l = lifeOf(a.id), last = log.filter(t => t.asset === a.id).sort((x, y) => y.date.localeCompare(x.date))[0], none = '<span class="muted">Not written</span>';
    return `<tr><td data-label="Machine"><a class="pe-link" href="#/people/machines/${encodeURIComponent(a.id)}"><b>${esc(a.name)}</b></a>${l?.retired ? ' <span class="small muted">Retired</span>' : ''}</td><td data-label="Installed">${l?.installed ? esc(short(l.installed)) : none}</td><td data-label="Warranty">${l?.warranty ? `${l.warranty < today ? 'Ended' : 'Ends'} ${esc(short(l.warranty))}` : none}</td><td data-label="Last change logged">${last ? `${esc(last.what)}<span class="small muted pe-sub">${esc(short(last.date))}</span>` : '<span class="muted">None</span>'}</td></tr>`; }))}
<p class="small muted">Each robot's record has the same pages under Tooling and life.</p></div></div>`;
}

// ---- The month, on one page to print ----------------------------------------------------------------------------------------------
function monthsOf() {
  const first = Math.min(endOf(), ...state.robots.map(r => Date.parse(r.hours[0]?.periodFrom) / 1000).filter(Number.isFinite));
  const set = new Set([todayOf().slice(0, 7), monthOf(first, tz()), ...[...all('incident'), ...all('acceptance')].map(x => x.date.slice(0, 7))]);
  for (let t = first; t < endOf(); t += 28 * DAY) set.add(monthOf(t, tz()));
  return [...set].sort().reverse();
}
// The days each robot has readings, in the factory's time zone.
function readingDays() {
  const out = Object.fromEntries(state.robots.map(r => [r.serial, r.hours.map(h => dayIn(Date.parse(h.periodFrom) / 1000))]));
  for (const h of state.data.fleet?.hours || []) (out[h.id] ||= []).push(dayIn(h.from));
  return out;
}
function reportView(assets, month, today) {
  const events = safetyIncidents(allRows()), at = Math.max(dataEnd() || 0, allRows().span?.to || 0) || endOf();
  const r = monthReport({ month, tz: tz(), today, events, assets, readings: readingDays(), incidents: all('incident'), assessments: all('assessment'), acceptance: all('acceptance'), tooling: all('tooling') });
  // The same seven days the Safety page shows, so the two can be held side by side.
  const week = r.counts && monthOf(at, tz()) === month ? safetyCounts(events.filter(e => e.at >= at - 7 * DAY && e.at < at)) : null;
  const c = r.cover, over = r.last < today ? '' : ` The month is not over: counted to ${longDate(today)}.`;
  const covered = !c.days ? `No readings for this month are held, so it has no stop figures.${over}`
    : `Readings on ${c.says}${c.days < c.of ? `: ${c.days} of ${c.of} days. Stops are counted on those days only` : ''}.${c.short.length ? ` Fewer days for ${c.short.map(x => `${x.name} (${x.days})`).join(', ')}.` : ''}${over}`;
  const fig = (v, k) => `<div><b>${v}</b><span>${k}</span></div>`, sec = (title, rows, empty) => `<h2 class="plain">${title}</h2>${rows.length ? `<ul>${rows.join('')}</ul>` : `<p class="muted">${empty}</p>`}`;
  const who = id => esc(nameIn(assets, id));
  const incident = i => { const later = i.closed && i.closed > r.at, open = !i.closed || later;
    return `<li><b>${KIND[i.kind] || 'Incident'}, ${who(i.asset)}, ${esc(short(i.date))}.</b> ${esc(i.what)} ${later ? `Open at the end of the month, closed ${esc(short(i.closed))}. ` : ''}${i.changed ? `Changed: ${esc(i.changed)}` : 'What changed is not written yet.'} ${later ? '' : open ? 'Open.' : i.date < r.first ? `Closed ${esc(short(i.closed))}.` : 'Closed.'}</li>`; };
  return `<article class="pe-report"><h2 class="plain pe-rt">${esc(monthName(month))}</h2>
<p class="small muted">${esc(state.data.name || 'This site')}. ${state.data.demo ? 'Simulated readings and example records. ' : ''}${esc(covered)}</p>
<div class="pe-figs">${r.counts ? `${fig(r.counts.stops, 'safety stops, protective and emergency')}${fig(r.counts.estops, 'of them emergency stops')}${r.counts.zone ? fig(r.counts.zone, 'zone entries') : ''}` : ''}${fig(r.incidents.length, 'incidents and near misses this month')}</div>
${week ? `<p class="small">In the last 7 days of readings, as on the <a href="#/safety">Safety page</a>: ${week.stops} safety ${week.stops === 1 ? 'stop' : 'stops'}, ${week.estops} of them emergency.</p>` : ''}
${!r.counts ? '' : r.byAsset.length ? table(['Where', 'Safety stops', 'Emergency', 'Zone entries'], r.byAsset.map(x => `<tr><td data-label="Where">${esc(x.name)}</td><td class="n" data-label="Safety stops">${x.stops}</td><td class="n" data-label="Emergency">${x.estops}</td><td class="n" data-label="Zone entries">${x.zone}</td></tr>`)) : '<p class="muted">No safety stops in the readings held for this month.</p>'}
${sec('Incidents and near misses', r.incidents.map(incident), 'None recorded this month.')}
${r.carried.length ? sec('Still open from earlier months', r.carried.map(incident), '') : ''}
${r.closedNow.length ? sec('Closed this month', r.closedNow.map(incident), '') : ''}
${sec('Risk assessments past their review date', r.overdue.map(a => `<li>${who(a.asset)}: review was due ${esc(short(a.review))}.</li>`), 'None of those recorded is past its date.')}
${sec('Assessments made and tests signed', [...r.reviewed.map(a => `<li>${who(a.asset)}: risk assessment made ${esc(short(a.date))}, review by ${esc(short(a.review))}.</li>`), ...r.acceptance.map(t => `<li>${who(t.asset)}: acceptance test ${t.passed ? 'passed' : 'not passed'}, ${esc(short(t.date))}, signed by ${esc(t.signed)}.</li>`)], 'None this month.')}
${sec('Tooling and settings changes', r.tooling.map(t => `<li>${who(t.asset)}, ${esc(short(t.date))}: ${esc(t.what)}${t.from || t.to ? `, ${esc(t.from || 'not noted')} to ${esc(t.to || 'not noted')}` : ''}.</li>`), 'None logged this month.')}
<p class="small muted">Stops are counted from the robots' readings, the rest from what people recorded here. This is a record, not a judgement that any cell is safe, and not a legal accident report.</p></article>`;
}

// ---- The page ---------------------------------------------------------------------------------------------------------------------
const TABS = [['', 'People'], ['safety', 'Safety records'], ['machines', 'Machines\' records']];
let showAll = false, step = null;   // step: a row's next step, waiting for its view to be drawn
export async function modulePage(arg, sub) {
  const data = state.data, view = ['safety', 'machines', 'report'].includes(arg) ? arg : '', id = sub && decodeURIComponent(sub.split('?')[0]);
  const assets = assetsOf();
  await load(assets);
  if (state.data !== data) return;
  const draw = (focus, keep = null) => {
    const today = todayOf(), asset = view === 'machines' && id ? assets.find(a => a.id === id) : null, needs = needsOf(assets, today);
    const prov = data.demo ? '<span class="prov simulated">Simulated</span>' : '';
    if (view === 'report') {
      const months = monthsOf(), month = /^\d{4}-\d{2}$/.test(id || '') ? id : months[0];
      page(`${pageHead({ back: ['#/people/safety', 'Safety records'], title: 'Safety report', status: prov, actions: '<button type="button" class="btn" id="pePrint">Print the report</button>' })}
<p class="pe-month"><label>Month <select id="peMonth">${months.map(m => `<option value="${m}"${m === month ? ' selected' : ''}>${esc(monthName(m))}</option>`).join('')}</select></label></p>${reportView(assets, month, today)}`, 'people', 'wide');
      document.getElementById('pePrint').onclick = () => window.print();
      document.getElementById('peMonth').onchange = e => { location.hash = `#/people/report/${e.target.value}`; };
      return;
    }
    if (asset) {
      page(`${pageHead({ back: ['#/people/machines', 'Machines\' records'], title: asset.name, status: prov, sub: asset.href ? `<a href="${esc(asset.href)}">Its readings and checks</a>` : '' })}<div id="peMachine">${machineHtml(asset)}</div>`, 'people', 'wide', keep);
      const el = document.getElementById('peMachine');
      const again = f => { el.innerHTML = machineHtml(asset); bindMachine(el, asset, again); if (f) el.querySelector(f)?.focus(); };
      bindMachine(el, asset, again);
      return;
    }
    const empty = !KINDS.some(k => all(k).length);
    const action = view === 'safety' ? '<button type="button" class="btn" data-open="incident" data-key="">Record an incident</button>' : view === '' ? '<button type="button" class="btn" data-open="person" data-key="">Add a person</button>' : '';
    page(`${pageHead({ title: 'People', lead: esc(leadOf(needs, empty)), sub: `Who can run, set up and repair each machine, and the safety records kept beside it.${data.demo ? ' The records here are made-up examples.' : ''}`, status: prov,
      actions: `<a class="btn secondary" href="#/people/report/${today.slice(0, 7)}">Safety report</a>${action}` })}
${view === '' ? needsHtml(needs, showAll) : ''}
<nav class="subnav" aria-label="People pages">${TABS.map(([k, t]) => `<a href="#/people${k && `/${k}`}"${k === view ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
<div id="peBody">${view === 'safety' ? safetyView(assets, today) : view === 'machines' ? machinesView(assets, today) : peopleView(assets, today)}</div>`, 'people', 'wide', keep);
    const root = document.getElementById('page'), redraw = f => { draw(f, '.subnav'); queueMicrotask(() => document.querySelector(f)?.focus()); };
    if (view === '') bindPeople(root, assets, redraw); else if (view === 'safety') bindSafety(root, assets, redraw);
    root.querySelectorAll('[data-need]').forEach(b => b.onclick = () => { const n = needs[+b.dataset.need];
      if (!n.form) location.hash = n.href; else if (n.form === 'team' || n.form === 'person') takeStep(n); else { step = n; location.hash = n.href; } });
    const more = document.getElementById('peMore'); if (more) more.onclick = () => { showAll = true; draw(null, '.subnav'); document.querySelector('.pe-need a')?.focus(); };
  };
  draw();
  if (step) { const n = step; step = null; setTimeout(() => takeStep(n)); }
}
