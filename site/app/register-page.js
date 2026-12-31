// The register of machines (#/readers/register, and #/readers/register/<its ID> for one). Each machine has Halberd's own ID; what
// the readers call it is linked to that ID for a time. Rules: engine/register-change.js in a demo, supabase/register.sql on a real site.
// The demo's changes stay in this browser. Nothing here sends anything to a machine.
import { page, pageHead, state, say, busy, num, words, useData } from './app.js';
import { mark } from './marks.js';
import { esc, rpc } from './api.js';
import { placeSite, logActivity } from './data.js';
import { waiting, placeNow, openLink, CONTROLLER } from './engine/register.js';
import { change } from './engine/register-change.js';
import { onFactoryClock } from './engine/business.js';
import { tz, now } from './needs-readers.js';

const $ = id => document.getElementById(id), pl = (n, one, many = `${one}s`) => n === 1 ? one : many;
const KINDS = { arm: 'Robot arm', mobile: 'Mobile robot', cnc: 'CNC machine', conveyor: 'Conveyor', palletiser: 'Palletiser', welder: 'Welder', other: 'Other machine' };
const STATE = { draft: 'Draft', commissioned: 'Commissioned', active: 'Active', retired: 'Retired' };
const KEY = () => `halberd.demo.register.${state.data.factory}`;
const view = { asked: null };   // the waiting name whose form is open
const by = () => state.data.register || [];
// A robot is named in Settings and everywhere else by that name, so the register shows the same one.
const nameOf = m => state.data.settings.robots?.[m.alias]?.name || m.name;
const inUse = m => m.state !== 'retired';
const boxTime = t => new Date(t * 1000).toLocaleString('sv-SE', { timeZone: tz() }).slice(0, 16).replace(' ', 'T');
const readTime = v => { const t = Date.parse(onFactoryClock(v, tz())) / 1000; if (!Number.isFinite(t)) throw new Error('Say when, as a date and a time.'); return t; };
const sourceName = s => s === CONTROLLER ? 'Robot controller' : `Gateway, ${s}`;
const called = n => n ? `<span class="num">${esc(n)}</span>` : '<span class="muted">No serial number sent</span>';
const link = m => `<a href="#/readers/register/${esc(m.id)}">${esc(nameOf(m))}</a>`;
const pick = (name, list, now) => `<select name="${name}">${list.map(([v, l]) => `<option value="${esc(v)}"${v === now ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

// One change, saved, then the site's readings put under the machines as they stand now.
async function save(op, note) {
  const data = state.data; let list;
  if (data.demo) { list = change(by(), op, { now: Math.max(now(), Math.floor(Date.now() / 1000)), by: 'You' }); try { localStorage.setItem(KEY(), JSON.stringify(list)); } catch { /* private window */ } }
  else {
    try {
      if (op.do === 'add') await rpc('monitor_add_machines', { p_site: data.id, p_machines: op.machines });
      else { const { id, rev, ...rest } = op; await rpc('monitor_change_machine', { p_site: data.id, p_id: id, p_rev: rev, p_change: rest }); }
    } catch (e) { const who = /^changed by (.{1,40})$/.exec(e.message)?.[1]; throw who ? new Error(`${who} changed this machine after you opened it. Reload the page to see their change, then make yours`) : e; }
    list = await rpc('monitor_list_machines', { p_site: data.id });
  }
  useData(placeSite(data, list));
  await logActivity(data, note);
}
// The names readings came in under that no machine has.
const namesWaiting = files => waiting(state.data.register, { hours: state.data.raw?.hours || state.data.hours, events: state.data.raw?.events || state.data.events, files });
// What a name brought, in words.
const brought = w => [w.hours && `${num(w.hours)} ${pl(w.hours, 'hour')} of readings`, w.events && `${num(w.events)} ${pl(w.events, 'stop')}`, w.readings && `${num(w.readings)} ${pl(w.readings, 'reading')}`].filter(Boolean).join(', ');
const newOne = (w, extra = {}) => ({ name: state.data.settings.robots?.[w.name]?.name || (w.source === CONTROLLER ? [w.model, w.name].filter(Boolean).join(' ') || 'Robot' : w.name || w.source), kind: { arm: 'arm', mtconnect: 'cnc' }[w.kind] || 'other', model: w.model || '', maker: '', link: { source: w.source, name: w.name }, ...extra });

export async function registerPage(id, ctx) {
  const data = state.data, hash = location.hash;
  if (data.demo && !data.register) {
    const { demoRegister } = await import('./engine/register-demo.js');
    data.register = demoRegister({ factory: data.factory, robots: state.robots.map(r => ({ serial: r.serial, name: data.settings.robots?.[r.serial]?.name || r.serial, model: r.robot.model })), files: ctx.gateway.files, now: now() });
  }
  if (location.hash !== hash) return;
  const one = id && by().find(m => m.id === id.toUpperCase());
  const v = !data.register ? { title: 'Register', lead: 'This site cannot keep a register of machines yet.', body: '<p class="muted">Until it can, each robot is known by its controller\'s serial number. A new controller would start a new history, so tell Halberd before one is changed.</p>' }
    : one ? machineView(one, ctx) : id ? { title: 'No such machine', lead: `No machine here has the ID ${esc(id)}.`, body: '<p><a href="#/readers/register">See the register</a></p>' } : listView(ctx);
  page(`${pageHead({ title: v.title, lead: v.lead, sub: v.sub || '', status: data.demo ? '<span class="prov simulated">Simulated</span>' : '', actions: id ? '<a class="btn secondary" href="#/readers/register">All machines</a>' : '<a class="btn secondary" href="#/connections">Connections</a>' })}
${ctx.subnav}<div class="rd rg">${v.body}</div>`, 'readers', 'wide', ctx.keepAt);
  if (ctx.focus) queueMicrotask(() => document.querySelector(ctx.focus)?.focus({ preventScroll: true }));
  v.wire?.((keepAt, focus) => registerPage(id, { ...ctx, keepAt, focus }));
}

// ---- Every machine --------------------------------------------------------------------------------------------------
function listView({ gateway, sec, table, row, when, keep }) {
  const list = by(), demo = state.data.demo, wait = namesWaiting(gateway.files), used = list.filter(inUse), gone = list.length - used.length;
  const lead = !list.length ? (wait.length ? `${words(wait.length, true)} ${pl(wait.length, 'name is', 'names are')} sending readings, and none is on the register yet.` : 'No machine is on the register, and no readings have arrived to put one there.')
    : wait.length ? `${words(wait.length, true)} ${pl(wait.length, 'name is', 'names are')} sending readings that no machine on the register has.` : `Every reading Halberd has loaded belongs to one of ${words(list.length)} ${pl(list.length, 'machine')}.`;
  const start = !list.length && wait.length ? `<p><button type="button" id="rgStart">Register ${wait.length === 1 ? 'this machine' : `these ${wait.length} machines`}</button></p>
<p class="small muted">Each gets its own Halberd ID. From then on, readings under a name nobody has linked are kept aside until someone says which machine they are from. Before that, everything shows as it does now.</p>` : '';
  const waitHtml = !wait.length ? '<p class="muted">Nothing is waiting.</p>' : `${list.length ? '<p class="small muted">Their readings are kept, but shown on no other page, until you say which machine they are from. Then they join its history. Gateway readings are kept for 7 days whether linked or not.</p>' : ''}
<ul class="rd-list rg-wait">${wait.map((w, i) => { const open = view.asked === JSON.stringify([w.source, w.name]); return `<li><b>${called(w.name)}</b><span>${esc(sourceName(w.source))}${w.model ? `, ${esc(w.model)}` : ''}. ${esc(brought(w))}, ${w.hours || w.first !== w.last ? `${esc(when(w.first))} to ${esc(when(w.last))}` : esc(when(w.last))}.</span>
<span>${list.length ? `<button type="button" class="small secondary" data-ask="${i}" aria-expanded="${open}">${open ? 'Close' : 'Say which machine'}</button>` : ''}</span>${open ? askForm(w) : ''}</li>`; }).join('')}</ul>`;
  const rows = [...list].sort((a, b) => inUse(b) - inUse(a)).map(m => { const links = m.links.filter(l => !l.wrong && !l.to); return row([
    `<b>${link(m)}</b><span class="small muted num">${esc(m.id)}</span>`, esc(KINDS[m.kind] || m.kind || 'Not given'),
    links.length ? links.map(l => `${called(l.name)}<span class="small muted">${esc(sourceName(l.source))}</span>`).join('') : '<span class="muted">Nothing linked</span>', esc(placeNow(m)) || '<span class="muted">Not given</span>', STATE[m.state]]); });
  return { title: 'Register', lead, sub: 'Each machine has its own Halberd ID, which stays when it moves or gets a new controller.',
    body: `${gateway.error ? `<p class="banner">${mark('watch')} Gateway readings could not be loaded, so a machine only a gateway reads may be missing here: ${esc(gateway.error)}</p>` : ''}
${list.length && !wait.length ? '' : sec('rgWait', list.length ? 'Waiting to be linked' : 'Sending readings', waitHtml + start)}
${list.length ? sec('rgAll', 'Machines', `${table(['Machine', 'Kind', 'Read as', 'Where it stands', 'State'], rows, 'rg-all')}${gone ? `<p class="small muted">${words(gone, true)} retired, kept with ${pl(gone, 'its', 'their')} history.</p>` : ''}`) : ''}
${sec('rgAdd', 'Add a machine', `<details class="rd-more"><summary>Add a machine that sends no readings yet</summary><form id="rgNew" class="rd-form" novalidate><label>Name <input name="name" maxlength="80" autocomplete="off" required></label>
<label>Kind ${pick('kind', Object.entries(KINDS), 'arm')}</label><label>Maker <input name="maker" maxlength="80" autocomplete="off"></label><label>Model <input name="model" maxlength="80" autocomplete="off"></label><label>Where it stands <input name="place" maxlength="80" autocomplete="off"></label>
<div class="rd-acts"><button type="submit" class="secondary">Add machine</button><span class="small muted">It stays a draft until readings are linked to it.</span></div></form></details>`)}
${demo ? `<p class="small muted">Simulated machines with made-up IDs. Changes stay in this browser.${localStorage.getItem(KEY()) ? ' <button type="button" class="linkbtn" id="rgReset">Put the example back</button>' : ''}</p>` : ''}`,
    wire(redraw) {
      const names = n => `${n} ${pl(n, 'machine')}`;
      if ($('rgStart')) $('rgStart').onclick = e => busy(e.currentTarget, async () => { if (await keep(() => save({ do: 'add', machines: wait.map(w => newOne(w)) }, `Started the register with ${names(wait.length)}`), `Registered ${names(wait.length)}.`)) await redraw(null, '#rgAll'); });
      document.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => { const w = wait[b.dataset.ask], k = JSON.stringify([w.source, w.name]), open = view.asked !== k; view.asked = open ? k : null; redraw('#rgWait', open ? '#rgAsk select' : `[data-ask="${b.dataset.ask}"]`); });
      const f = $('rgAsk'), w = wait.find(x => view.asked === JSON.stringify([x.source, x.name]));
      if (f) {
        const shown = () => { const [how, id] = f.what.value.split('|'); f.querySelectorAll('[data-for]').forEach(x => { x.hidden = !x.dataset.for.split(' ').includes(how); });
          $('rgSays').textContent = how === 'new' ? 'It starts its own history.' : how === 'swap' ? 'The machine keeps its ID and its history, and goes on with these readings from then.' : how === 'replace' ? `${nameOf(by().find(m => m.id === id))} is retired and keeps its history. The new machine starts its own.` : `These readings join the history of ${nameOf(by().find(m => m.id === id))}.`; };
        f.what.onchange = shown; shown();
        f.onsubmit = e => { e.preventDefault(); busy(e.submitter, async () => {
          const [how, id] = f.what.value.split('|'), m = by().find(x => x.id === id), l = { source: w.source, name: w.name }; let at; if (how === 'swap' || how === 'replace') try { at = readTime(f.at.value); } catch (x) { return say(x.message, true); }
          const label = w.name || 'the reader with no serial number', op = how === 'new' || how === 'replace' ? { do: 'add', machines: [newOne(w, { name: f.name.value, kind: f.kind.value, place: f.place.value, ...(how === 'replace' ? { replaces: id, since: at } : {}) })] } : { do: 'link', id, rev: m.rev, ...l, instead: how === 'swap', at };
          const note = how === 'new' ? `Registered ${f.name.value.trim()}` : how === 'replace' ? `Replaced ${nameOf(m)} with ${f.name.value.trim()}` : how === 'swap' ? `New controller in ${nameOf(m)}: ${label}` : `Linked ${label} to ${nameOf(m)}`;
          if (await keep(() => save(op, note), `${note}.`)) { view.asked = null; await redraw(null, '#rgAll'); } }); };
      }
      $('rgNew').onsubmit = e => { e.preventDefault(); const f = e.target, x = Object.fromEntries(new FormData(f)); busy(e.submitter, async () => { if (await keep(() => save({ do: 'add', machines: [x] }, `Registered ${x.name.trim()}`), `Registered ${x.name.trim()}.`)) await redraw('#rgAll', '#rgAll'); }); };
      if ($('rgReset')) $('rgReset').onclick = e => busy(e.currentTarget, async () => { localStorage.removeItem(KEY()); useData(placeSite(state.data, [])); state.data.register = null; await redraw(null, '#rgAll'); say('The example is back.'); });
    } };
}
// Which machine a waiting name is. A new controller and a new machine are told apart here, because one keeps the history and the other must not.
function askForm(w) {
  const used = by().filter(inUse), arm = w.source === CONTROLLER, group = (label, how, ms) => ms.length ? `<optgroup label="${label}">${ms.map(m => `<option value="${how}|${esc(m.id)}">${esc(nameOf(m))}</option>`).join('')}</optgroup>` : '', x = newOne(w);
  const has = used.filter(m => openLink(m, w.source)), free = used.filter(m => !openLink(m, w.source));
  return `<form id="rgAsk" class="rd-form" novalidate><label>These readings are from <select name="what"><option value="new|">A new machine</option>${group('A machine already here', 'link', arm ? free.filter(m => m.kind === 'arm' || m.state === 'draft') : free)}${group(arm ? 'A new controller in' : 'A new name for', 'swap', has)}${group('A new machine in place of', 'replace', used)}</select></label>
<label data-for="new replace">Name <input name="name" maxlength="80" autocomplete="off" value="${esc(x.name)}"></label><label data-for="new replace">Kind ${pick('kind', Object.entries(KINDS), x.kind)}</label><label data-for="new replace">Where it stands <input name="place" maxlength="80" autocomplete="off"></label>
<label data-for="swap replace">Changed at <input name="at" type="datetime-local" value="${boxTime(w.first)}" max="${boxTime(now())}"></label>
<div class="rd-acts"><button type="submit">Link these readings</button><span class="small muted" id="rgSays" role="status"></span></div></form>`;
}

// ---- One machine ----------------------------------------------------------------------------------------------------
function machineView(m, { sec, table, row, when: short, keep }) {
  // A machine's record runs for years, so a time in another year says which.
  const year = t => boxTime(t).slice(0, 4), when = t => year(t) === year(now()) ? short(t) : `${short(t)}, ${year(t)}`;
  const here = placeNow(m), live = inUse(m), was = m.replaces && by().find(x => x.id === m.replaces), next = by().find(x => x.replaces === m.id), since = t => t == null ? 'The first reading' : esc(when(t));
  const robot = state.robots.some(r => r.serial === m.alias), named = robot || !!state.data.settings.robots?.[m.alias];
  const more = (title, html) => `<details class="rd-more"><summary>${title}</summary>${html}</details>`, at = `<input name="at" type="datetime-local" value="${boxTime(now())}" max="${boxTime(now())}" required>`;
  const links = m.links.map((l, i) => row([called(l.name), esc(sourceName(l.source)), since(l.from), l.wrong ? 'Taken back as wrong' : l.to ? esc(when(l.to)) : 'Now', esc(l.by),
    l.wrong ? '' : `<button type="button" class="linkbtn" data-wrong="${i}" aria-label="This link was wrong: ${esc(l.name || 'no serial number')}">This was wrong</button>`]));
  const facts = [['Halberd ID', `<span class="num">${esc(m.id)}</span>`], ['Kind', esc(KINDS[m.kind] || m.kind || 'Not given')], ['Maker and model', esc([m.maker, m.model].filter(Boolean).join(' ')) || 'Not given'], ['Serial number on its plate', esc(m.serial) || 'Not given'], ['State', STATE[m.state]],
    ...(was ? [['Took the place of', link(was)]] : []), ...(next ? [['Replaced by', link(next)]] : []), ['Last changed', `${esc(when(m.at))}, by ${esc(m.by)}`]];
  return { title: esc(nameOf(m)), lead: live ? (here ? `Stands at ${esc(here)}.` : 'Nobody has said where it stands.') : 'Retired. Its record and history are kept.', sub: robot ? `<a href="#/robot/${encodeURIComponent(m.alias)}">Open the robot's page</a>` : '',
    body: `${sec('rgFacts', 'What it is', `<dl class="rd-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
${live ? more('Change these', `<form id="rgEdit" class="rd-form" novalidate>${named ? '' : `<label>Name <input name="name" maxlength="80" autocomplete="off" value="${esc(m.name)}"></label>`}<label>Kind ${pick('kind', [...Object.entries(KINDS), ...(m.kind in KINDS ? [] : [[m.kind, m.kind || 'Not given']])], m.kind)}</label>
<label>Maker <input name="maker" maxlength="80" autocomplete="off" value="${esc(m.maker)}"></label><label>Model <input name="model" maxlength="80" autocomplete="off" value="${esc(m.model)}"></label><label>Serial number on its plate <input name="serial" maxlength="80" autocomplete="off" value="${esc(m.serial)}"></label>
<label>State ${pick('state', Object.entries(STATE).filter(([k]) => k !== 'retired'), m.state)}</label><div class="rd-acts"><button type="submit" class="secondary">Save changes</button>${named ? '<span class="small muted">Its name is set in <a href="#/settings">Settings</a>.</span>' : ''}</div></form>`) : ''}`)}
${sec('rgLinks', 'What readers have called it', links.length ? `<p class="small muted">Readings under these names, for these times, are this machine's. The hour of a change counts on both sides of it.</p>${table(['Name', 'Source', 'Since', 'Until', 'Linked by', ''], links, 'rg-links')}` : `<p class="muted">Nothing is linked to it yet. When its readings arrive they wait on <a href="#/readers/register">the register</a>, where you say they are from this machine.</p>`)}
${sec('rgPlaces', 'Where it has stood', `${m.places.length ? table(['Place', 'From', 'Until', 'Said by'], [...m.places].reverse().map(p => row([esc(p.place), since(p.from), p.to ? esc(when(p.to)) : 'Now', esc(p.by)])), 'rg-places') : '<p class="muted">Not given.</p>'}
${live ? more(here ? 'It has moved' : 'Say where it stands', `<form id="rgMove" class="rd-form" novalidate><label>Where it stands now <input name="place" maxlength="80" autocomplete="off" required></label><label>Since ${at}</label><div class="rd-acts"><button type="submit" class="secondary">${here ? 'Record the move' : 'Save its place'}</button><span class="small muted">The map is drawn separately, on its own page.</span></div></form>`) : ''}`)}
${live ? sec('rgEnd', 'Taken out of use', more(`Retire ${esc(nameOf(m))}`, `<form id="rgRetire" class="rd-form" novalidate><label>Out of use since ${at}</label><div class="rd-acts"><button type="submit" class="danger">Retire ${esc(nameOf(m))}</button><span class="small muted">Its history stays. Readings that still arrive under its names wait to be linked.</span></div></form>`)) : ''}`,
    wire(redraw) {
      const form = (id, make, note, at, focus) => { const f = $(id); if (f) f.onsubmit = e => { e.preventDefault(); const x = Object.fromEntries(new FormData(f)); let op; try { op = make(x); } catch (err) { return say(err.message, true); }
        busy(e.submitter, async () => { if (await keep(() => save({ ...op, id: m.id, rev: m.rev }, note(x)), `${note(x)}.`)) await redraw(at, focus); }); }; };
      // The time box holds whole minutes, so left as it was it means now.
      const time = v => v === boxTime(now()) ? undefined : readTime(v);
      form('rgEdit', x => ({ do: 'edit', ...x }), () => `Changed ${nameOf(m)} on the register`, '#rgFacts', '#rgFacts');
      form('rgMove', x => ({ do: 'move', place: x.place, at: time(x.at) }), x => `${nameOf(m)} now stands at ${x.place.trim()}`, '#rgPlaces', '#rgPlaces');
      form('rgRetire', x => ({ do: 'retire', at: time(x.at) }), () => `Retired ${nameOf(m)}`, null, '#rgFacts');
      document.querySelectorAll('[data-wrong]').forEach(b => b.onclick = () => {
        const l = m.links[b.dataset.wrong];
        if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Take it back: its readings leave this machine'; return; }
        busy(b, async () => { if (await keep(() => save({ do: 'unlink', source: l.source, name: l.name, wrong: true, id: m.id, rev: m.rev }, `Took back a wrong link on ${nameOf(m)}`), 'Taken back. Its readings are waiting to be linked.')) await redraw('#rgLinks', '#rgLinks'); });
      });
    } };
}
