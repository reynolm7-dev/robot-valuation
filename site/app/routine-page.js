// One routine as a drawing (#/rules/<id> and #/rules/new): a card for what starts it, one for what must hold, and one for each thing Halberd
// does, joined by lines. A card picked is changed in the panel beside the drawing. Each card says how often it came into play over the
// last days, from the same replay as the dry run (engine/automations.js). Loaded when a routine is opened.
import { esc, when } from './api.js';
import { saveList } from './data.js';
import { $, state, page, pageHead, say, ask, busy, num, nameOf, rulesOf, ruleCtx, describe, isDemo } from './app.js';
import { TRIGGERS, CHECKS, LEVELS, ACTIONS, MAX_RULES, ROBOT_IF, HOUR_IF, ruleProblems, rulesProblems, fireRules, newRuleId } from './engine/automations.js';

// pick: the card open in the panel: when, if, add, or an action's type. ifOpen: a condition being added that holds nothing yet.
const view = { id: null, pick: 'when', ifOpen: false, days: 28 };
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t, hour = h => `${String(h).padStart(2, '0')}:00`, times = n => `${num(n)} time${n === 1 ? '' : 's'}`;
const START = { check: () => ({ type: 'check', check: 'Safety stops', level: 'act' }), stops: () => ({ type: 'stops', count: 10 }), job: () => ({ type: 'job' }), service: () => ({ type: 'service', days: 7 }), shift: () => ({ type: 'shift', pct: 5 }) };
const narrows = t => ROBOT_IF.includes(t) || HOUR_IF.includes(t), blocked = (k, t) => ACTIONS[k].server && t !== 'check';
const hasIf = d => !!(d.if?.robots?.length || d.if?.from != null);
// The sentence of engine/automations.js, in its parts, so a card never says it another way.
const whenText = d => cap(describe({ when: d.when, then: [] }).replace(/^When /, '').replace(/, then do nothing\.$/, ''));
const ifText = d => hasIf(d) ? cap(describe({ when: d.when, if: d.if, then: [] }).replace(/^.*?, if /, '').replace(/, then do nothing\.$/, '')) : 'Nothing chosen yet, so it always holds';

export function routinePage(id) {
  const old = rulesOf().find(r => r.id === id);
  if (id !== 'new' && !old) return page('<p>That routine isn\'t on this site any more. <a href="#/rules">All routines</a></p>', 'rules');
  if (id === 'new' && rulesOf().length >= MAX_RULES) return page(`<p>A site can have ${MAX_RULES} routines. Remove one first. <a href="#/rules">All routines</a></p>`, 'rules');
  const kept = state.ruleDraft?.id && (id === 'new' ? !rulesOf().some(r => r.id === state.ruleDraft.id) : state.ruleDraft.id === id);
  const d = state.ruleDraft = kept ? state.ruleDraft : structuredClone(old || { id: newRuleId(), name: '', on: true, when: START.check(), if: {}, then: [{ type: 'todo' }] });
  d.if ||= {};
  if (view.id !== d.id) Object.assign(view, { id: d.id, pick: 'when', ifOpen: false });
  const hooks = state.data.settings.hooks || {}, noHook = { chat: hooks.chat ? '' : 'No team chat is set up yet', workorder: hooks.workorder ? '' : 'No work order address is set up yet' };
  page(`${pageHead({ back: ['#/rules', 'All routines'], title: old ? old.name : 'New routine', sub: 'Pick a card to change it. Halberd only tells people: nothing here reaches a machine.' })}
<form id="ruleForm" class="rfpage" novalidate>
<div class="rfbar"><label class="rfname">Name <input name="name" maxlength="60" required value="${esc(d.name)}" placeholder="For example: Night stops to chat"></label>
<div class="rfacts"><button type="submit">${old ? 'Save routine' : 'Add routine'}</button><button type="button" class="secondary" id="ruleCancel">Cancel</button>${old ? '<button type="button" class="quiet danger" id="ruleDel">Remove</button>' : ''}</div></div>
<div id="ruleErr" class="msg bad" role="alert" hidden></div>
<div class="rfgrid"><div class="rfcanvas" role="group" aria-label="The routine as a drawing"><div class="rfflow" id="rfFlow"></div></div>
<div class="rfpanel" id="rfPanel" role="region" aria-label="The card picked"></div></div></form>
<section class="rftry" aria-labelledby="rfTryH"><div class="oohead"><h2 id="rfTryH">Dry run</h2><div class="seg" role="group" aria-label="Dry run over"><button type="button" data-days="7">Last 7 days</button><button type="button" data-days="28">Last 28 days</button></div></div>
<p id="ruleSays" class="rsays"></p><div id="ruleTry"></div></section>`, 'rules', 'rulespage');
  const f = $('ruleForm'), flow = $('rfFlow'), panel = $('rfPanel');
  const act = k => d.then.find(a => a.type === k);

  // How often each card came into play. Without its conditions first, so the If card can say how many it let through.
  const replay = () => { const base = { ...d, name: 'x', on: true, then: [{ type: 'note' }] }, run = r => ruleProblems(r).length ? null : fireRules([r], ruleCtx(view.days)); return { all: run({ ...base, if: {} }), hits: run(base) }; };
  const card = (k, kind, title, more, foot, cls = '') => `<button type="button" class="rfcard${cls}" data-card="${k}" aria-pressed="${view.pick === k}" aria-controls="rfPanel"><span class="rfkind">${kind}</span><b>${esc(title)}</b>${more ? `<span class="small">${esc(more)}</span>` : ''}${foot ? `<span class="small muted rffoot">${esc(foot)}</span>` : ''}</button>`;
  const draw = () => {
    const { all, hits } = replay(), w = d.when.type, showIf = hasIf(d) || view.ifOpen, left = Object.keys(ACTIONS).filter(k => !act(k));
    flow.innerHTML = `<div class="rfstep">${card('when', 'When', whenText(d), '', all ? `${times(all.length)} in ${view.days} days` : '')}</div>
<div class="rfstep rfif">${showIf ? card('if', 'Only if', ifText(d), '', all?.length && hits ? `${num(hits.length)} of ${num(all.length)} let through` : '') : narrows(w) ? card('if', 'Only if', 'Add a condition', '', 'Without one, every time counts', ' rfadd') : '<p class="small muted rfnone">Every time counts</p>'}</div>
<ul class="rfthen">${d.then.map(a => `<li>${card(a.type, 'Then', ACTIONS[a.type].label, a.who ? `For ${a.who}` : noHook[a.type] || '', hits ? times(hits.length) : '', noHook[a.type] ? ' rfwarn' : '')}</li>`).join('')}${left.length ? `<li>${card('add', 'Then', 'Add an action', '', '', ' rfadd')}</li>` : ''}</ul>`;
    $('ruleSays').textContent = describe(d);
    document.querySelectorAll('[data-days]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.days === view.days)));
    const probs = ruleProblems({ ...d, name: d.name || 'x' });
    $('ruleTry').innerHTML = probs.length ? `<p class="small muted">${esc(probs[0])}.</p>` : `<p><b>${times(hits.length)}</b>${hits.length ? ` in the last ${view.days} days, most recently:` : `. Nothing in the last ${view.days} days matched.`}</p>
${hits.length ? `<ul class="attn">${hits.slice(0, 6).map(h => `<li><span>${esc(h.title)}</span><span class="muted small">${esc(when(h.at * 1000))}</span></li>`).join('')}</ul>` : ''}
<p class="small muted">A replay of this routine over the recorded hours${isDemo ? ' (the demo\'s generated data)' : ''}. Nothing is sent.${d.then.some(a => ACTIONS[a.type].server) ? ' Chat, work orders and email go out only from when the routine is saved, never for the past.' : ''}</p>`;
  };

  const opt = (v, l, cur) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(l)}</option>`, hours = cur => Array.from({ length: 24 }, (_, h) => opt(h, hour(h), cur)).join('');
  const sides = {
    when: () => { const w = d.when; return `<h2>What starts it</h2>
<label>This happens <select name="type">${Object.entries(TRIGGERS).map(([k, t]) => opt(k, t.label, w.type)).join('')}</select></label>
${w.type === 'check' ? `<label>Check <select name="check">${CHECKS.map(x => opt(x, x, w.check)).join('')}</select></label><label>Level <select name="level">${Object.entries(LEVELS).map(([k, l]) => opt(k, l, w.level)).join('')}</select></label>` : ''}
${w.type === 'stops' ? `<label>Stops in one day, at least <input name="count" type="number" min="1" max="500" step="1" value="${esc(w.count)}"></label>` : ''}
${w.type === 'service' ? `<label>Days before the service is due <input name="days" type="number" min="0" max="90" step="1" value="${esc(w.days)}"></label><p class="small muted">0 means only once it is overdue.</p>` : ''}
${w.type === 'shift' ? `<label>Signed-off count differs from Halberd's by more than (%) <input name="pct" type="number" min="1" max="100" step="1" value="${esc(w.pct)}"></label>` : ''}`; },
    if: () => { const c = d.if, t = d.when.type; return `<h2>What must hold</h2>
${ROBOT_IF.includes(t) && state.robots.length ? `<fieldset class="rfset"><legend>Only on these robots</legend>${state.robots.map(r => `<label class="chk"><input type="checkbox" name="robot" value="${esc(r.serial)}"${c.robots?.includes(r.serial) ? ' checked' : ''}> ${esc(nameOf(r))}</label>`).join('')}<p class="small muted">Leave all clear for every robot.</p></fieldset>` : ''}
${HOUR_IF.includes(t) ? `<label class="chk"><input type="checkbox" name="window"${c.from != null ? ' checked' : ''}> Only between certain hours</label>${c.from != null ? `<div class="rrow"><label>From <select name="from">${hours(c.from)}</select></label><label>To <select name="to">${hours(c.to)}</select></label></div><p class="small muted">Site time, ${esc(state.site.timezone)}.</p>` : ''}` : ''}
<p><button type="button" class="secondary" data-off="if">Remove condition</button></p>`; },
    add: () => `<h2>Add an action</h2><ul class="rfmenu">${Object.keys(ACTIONS).filter(k => !act(k)).map(k => `<li><button type="button" class="secondary" data-add="${k}"${blocked(k, d.when.type) ? ' disabled' : ''}>${esc(ACTIONS[k].label)}</button>${blocked(k, d.when.type) ? '<span class="small muted">Only when a check starts the routine.</span>' : noHook[k] ? `<span class="small muted">${esc(noHook[k])}.</span>` : ''}</li>`).join('')}</ul>`,
    act: k => `<h2>${esc(ACTIONS[k].label)}</h2>${{ todo: `<label>For (optional) <input name="who" maxlength="40" value="${esc(act('todo')?.who || '')}" placeholder="Anyone"></label><p class="small muted">It shows in the Inbox until someone marks it done.</p>`, note: '<p>Writes one line on the site\'s timeline each time.</p>', chat: '<p>Posts to your Teams, Slack or Google Chat channel.</p>', workorder: '<p>Sends a work order to your maintenance system.</p>', email: '<p>Emails the contact in Settings.</p>' }[k]}${noHook[k] ? `<p class="small">${esc(noHook[k])}. <a href="#/settings/setHooks">Set it up</a></p>` : ''}
<p><button type="button" class="secondary" data-off="${k}">Remove action</button></p>`,
  };
  const side = () => { const k = view.pick; panel.innerHTML = (sides[k] || (() => sides.act(k)))(); };
  const focusCard = k => flow.querySelector(`[data-card="${k}"]`)?.focus({ preventScroll: true });
  // open: from a press on a card. On a narrow page the panel is under the drawing, so it is brought into view.
  const open = (k, first = false) => { if (k === 'if' && !hasIf(d)) view.ifOpen = true; else if (k !== 'if') view.ifOpen = false; view.pick = k; draw(); side();
    if (first) panel.querySelector('input, select, button')?.focus({ preventScroll: true }); else focusCard(k);
    const r = panel.getBoundingClientRect(); if (r.top > innerHeight * .7) panel.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  flow.onclick = e => { const b = e.target.closest('[data-card]'); if (b) open(b.dataset.card, b.dataset.card === 'if' && !hasIf(d) || b.dataset.card === 'add'); };
  // The arrow keys go from card to card, in the order the routine runs.
  flow.onkeydown = e => { const list = [...flow.querySelectorAll('[data-card]')], i = list.indexOf(document.activeElement), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (i < 0 || !step) return; e.preventDefault(); list[i + step]?.focus(); };
  panel.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) { d.then.push({ type: b.dataset.add }); return open(b.dataset.add); }
    if (b.dataset.off === 'if') { d.if = {}; view.ifOpen = false; view.pick = 'when'; draw(); side(); return focusCard('if'); }
    if (b.dataset.off) { d.then = d.then.filter(a => a.type !== b.dataset.off); return open('add'); } };
  const read = e => { const t = e.target, n = t.name;
    if (n === 'name') { d.name = t.value; return; }
    if (n === 'type') { const gone = d.then.filter(a => blocked(a.type, t.value)); d.when = START[t.value](); d.then = d.then.filter(a => !gone.includes(a));
      if (!ROBOT_IF.includes(t.value)) delete d.if.robots; if (!HOUR_IF.includes(t.value)) { delete d.if.from; delete d.if.to; }
      if (gone.length) say(`${gone.map(a => ACTIONS[a.type].label).join(', ')}: taken off, as only a check can start ${gone.length === 1 ? 'it' : 'them'}.`);
      draw(); side(); panel.querySelector('[name=type]').focus({ preventScroll: true }); return; }
    if (n === 'check' || n === 'level') d.when[n] = t.value;
    if (n === 'count' || n === 'days') d.when[n] = t.value === '' ? null : Math.round(+t.value);
    if (n === 'pct') d.when.pct = t.value === '' ? null : +t.value;
    if (n === 'robot') { const on = [...panel.querySelectorAll('[name=robot]:checked')].map(x => x.value); if (on.length) d.if.robots = on; else delete d.if.robots; view.ifOpen = true; }
    if (n === 'window') { if (t.checked) Object.assign(d.if, { from: 22, to: 6 }); else { delete d.if.from; delete d.if.to; } view.ifOpen = true; draw(); side(); panel.querySelector('[name=window]').focus({ preventScroll: true }); return; }
    if (n === 'from' || n === 'to') d.if[n] = +t.value;
    if (n === 'who') { const a = act('todo'); if (t.value.trim()) a.who = t.value.trim(); else delete a.who; }
    draw(); };
  // A list or a box settles on change; typing counts at once.
  panel.addEventListener('change', e => { if (e.target.matches('select, [type=checkbox]')) read(e); });
  f.addEventListener('input', e => { if (!e.target.matches('select, [type=checkbox]')) read(e); });
  document.querySelectorAll('[data-days]').forEach(b => b.onclick = () => { view.days = +b.dataset.days; draw(); });
  const wrong = (text, k) => { $('ruleErr').textContent = text; $('ruleErr').hidden = false; if (k) { view.pick = k; draw(); side(); } };
  f.onsubmit = e => { e.preventDefault(); const r = { id: d.id, name: d.name.trim(), on: d.on !== false, when: d.when, if: d.if, then: d.then }, probs = ruleProblems(r);
    if (probs.length) { wrong(`${probs.join('. ')}.`, !r.name ? null : ruleProblems({ ...r, if: {}, then: [{ type: 'note' }] }).length ? 'when' : !r.then.length ? 'add' : hasIf(d) ? 'if' : null); if (!r.name) f.name.focus(); return; }
    busy(e.submitter, async () => {
      const list = old ? rulesOf().map(x => x.id === r.id ? r : x) : [...rulesOf(), r], all = rulesProblems(list); if (all.length) return wrong(`${all[0]}.`);
      await saveList(state.data, 'rules', list, `${old ? 'Changed' : 'Added'} the rule ${r.name}`);
      state.ruleDraft = null; view.id = null; say(old ? `Saved ${r.name}.` : `Added ${r.name}. It runs from now on.`); location.hash = '#/rules'; }); };
  $('ruleCancel').onclick = () => { state.ruleDraft = null; view.id = null; location.hash = '#/rules'; };
  if ($('ruleDel')) $('ruleDel').onclick = async () => { if (!await ask(`Remove the routine ${old.name}? It stops at once.`, 'Remove routine', { danger: true })) return;
    await saveList(state.data, 'rules', rulesOf().filter(x => x.id !== old.id), `Removed the rule ${old.name}`); state.ruleDraft = null; view.id = null; say(`Removed ${old.name}.`); location.hash = '#/rules'; };
  draw(); side();
}
