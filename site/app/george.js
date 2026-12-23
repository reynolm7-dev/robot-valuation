// George in the corner of the menu: press the robot on any page and ask. The answers come beside the page you are on, from
// this site's own data (george-kit.js), and what you ask is kept with the thread on George's own page. The panel is not a
// modal: the page behind stays in use, and the panel stays while you follow a link. app.js loads this on the first press.
import { theDesk, hereNow, answerHtml, threads, saveThreads, addTurn, turnOf, FACE } from './george-kit.js';
import { agentOff } from './agent-flag.js';
import { state, $, yieldPaint, ask as sure } from './app.js';
import { esc } from './command.js';

const SHOWN = 6;                             // questions from earlier today, above what George says now
const ALONG = 30 * 60e3;                     // "and Cell 2?" follows on from a question asked in the last half hour
const MET = 'hb-george-met';
const phone = matchMedia('(max-width: 720px)'), touch = matchMedia('(pointer: coarse)'), still = matchMedia('(prefers-reduced-motion: reduce)');
const PAGE = { worklog: 'Work log', rules: 'Routines' };
const ico = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const onOwnPage = () => ['', 'agent', 'george', 'investigation'].includes((location.hash.split('/')[1] || '').split('?')[0]);

let box = null, feed = null, field = null, by = null, asks = [], drawn = false, early = '';   // early: asked before the first opening was drawn
const buttons = () => document.querySelectorAll('[aria-controls="georgePanel"]');
const awake = on => buttons().forEach(b => b.setAttribute('aria-expanded', String(on)));
export const isOpen = () => !!box && !box.hidden;

function build() {
  box = document.createElement('section'); box.className = 'gp'; box.id = 'georgePanel'; box.hidden = true; box.tabIndex = -1;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-labelledby', 'gpName');
  box.innerHTML = `<div class="gp-head">${FACE}<div><p class="gp-name" id="gpName">George</p><p class="gp-sub">Reads this site's data${state.data?.demo ? ' <span class="simtag">Simulated</span>' : ''}</p></div>
<a class="gp-ib" href="#/agent" aria-label="Open George's page" data-tip="Open George's page">${ico('M14 4h6v6M20 4l-8 8M10 5H5v14h14v-5')}</a><button type="button" class="gp-ib" id="gpClose" aria-label="Close George" data-tip="Close George">${ico('M6 6l12 12M18 6L6 18')}</button></div>
<div class="gp-feed" id="gpFeed" role="log" aria-label="Conversation with George" tabindex="0"></div>
<form class="gp-ask" id="gpForm"><label class="sr" for="gpQ">Ask George</label><input id="gpQ" type="text" maxlength="240" autocomplete="off" enterkeyhint="send" placeholder="Ask about a robot, an order or a cost"><button type="submit" class="btn">Ask</button></form>`;
  $('tabs').after(box); feed = $('gpFeed'); field = $('gpQ');
  $('gpClose').onclick = () => closeGeorge();
  $('gpForm').onsubmit = e => { e.preventDefault(); ask(field.value); };
  feed.addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (b) { const x = asks[+b.dataset.g]; ask(x.q, x, true); return; }
    if (e.target.closest('#gpClear')) sure('Clear your questions? George\'s answers to them go too.', 'Clear questions').then(yes => { if (yes) { const all = threads(); delete all.main; saveThreads(all); draw(); } box.focus(); });
  });
  // A link in an answer opens its page behind the panel. On a phone the panel covers the page, so it makes way.
  box.addEventListener('click', e => { if (phone.matches && e.target.closest('a[href^="#"]')) closeGeorge(false); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeGeorge(); } });
  addEventListener('hashchange', () => { if (!isOpen()) return; if (onOwnPage() || location.hash.startsWith('#/tv')) closeGeorge(false); else if (state.data && !agentOff()) opened(); });
}

// The questions George offers next, as buttons that say exactly what they ask.
const offer = list => `<ul class="gnext">${list.map(x => `<li><button type="button" class="gq" data-g="${asks.push(x) - 1}">${esc(x.q)}</button></li>`).join('')}</ul>`;
const turnHtml = (t, a, last) => `<div class="gt"><p class="gt-you"><span class="sr">You asked: </span>${esc(t.text)}</p><div class="gans">${answerHtml(a, { asked: t.text, follow: last ? offer : null })}</div></div>`;
function openingHtml() {
  let met = true; try { met = !!localStorage.getItem(MET); localStorage.setItem(MET, '1'); } catch { /* a private window: George is introduced each time */ met = false; }
  const o = theDesk().opening(hereNow());
  return `<div class="gt" id="gpNow"><div class="gans">${met ? '' : '<p>I\'m George, Halberd\'s assistant. I read what this site\'s robots and machines record, and I answer from it. I only suggest: a person approves every job.</p>'}<p>${esc(o.text)}</p>${offer(o.ask)}</div></div>`;
}
// What George says and offers follows the page you are on, unless an answer is the last thing here.
function opened() { const now = $('gpNow'); if (now && now === feed.lastElementChild) { now.outerHTML = openingHtml(); } }

function draw() {
  asks = [];
  const plain = html => { feed.innerHTML = `<div class="gt"><div class="gans">${html}</div></div>`; box.classList.remove('talk'); $('gpForm').hidden = true; };
  if (!state.data) return plain('<p>No robot is connected yet, so I have nothing to answer from.</p><p class="ga-next"><a href="#/connect">Connect a robot</a></p>');
  if (agentOff()) return plain('<p>I\'m paused right now, so I can\'t take questions. Your data, charts, alerts, tasks and reports all still work.</p>');
  $('gpForm').hidden = false;
  const D = theDesk(), today = new Date().toDateString(), past = (threads().main?.turns || []).filter(t => new Date(t.at).toDateString() === today).slice(-SHOWN);
  feed.innerHTML = `${past.length ? `<p class="gp-day">Earlier today <button type="button" class="linkbtn" id="gpClear">Clear</button></p>${past.map(t => turnHtml(t, D.answer(t), false)).join('')}` : ''}${openingHtml()}`;
  box.classList.toggle('talk', past.length > 0);
  feed.scrollTop = past.length ? $('gpNow').offsetTop - 14 : 0;
}

// text: what was typed or pressed. known: the question itself, when it was one George offered.
function ask(text, known = null, pressed = false) {
  text = String(text || '').trim(); if (!text) { field.focus(); return; }
  if (!drawn) { early = text; field.value = ''; return; }
  const D = theDesk(), last = (threads().main?.turns || []).at(-1), m = known || D.read(text, { last: last && Date.now() - last.at < ALONG ? last : null, here: hereNow() });
  field.value = '';
  $('gpNow')?.querySelector('.gnext')?.remove(); $('gpNow')?.removeAttribute('id'); feed.querySelectorAll('.gnext').forEach(x => x.remove());
  let html;
  if (m.go) {
    const [, k, id] = m.go.split('/'), where = id ? 'it' : PAGE[k] || k[0].toUpperCase() + k.slice(1);
    html = `<div class="gt"><p class="gt-you"><span class="sr">You asked: </span>${esc(text)}</p><div class="gans"><p>${m.go === location.hash ? `You're on ${id ? 'that page' : where} already.` : `Opened ${where}.`}</p></div></div>`;
  } else { const t = turnOf(text, m); addTurn('main', t); html = turnHtml(t, D.answer(t), true); }
  feed.insertAdjacentHTML('beforeend', html); box.classList.add('talk');
  const el = feed.lastElementChild; feed.scrollTo({ top: el.offsetTop - 14, behavior: still.matches ? 'auto' : 'smooth' });
  if (m.go) { if (phone.matches) closeGeorge(false); location.hash = m.go.slice(1); return; }
  // Typing goes on in the field. After a press on an offered question the answer takes the focus, so Tab goes on to its links;
  // on a touch screen it always does, which folds the keyboard away and leaves the focus in the panel for Escape and a reader.
  if (pressed || touch.matches) { const a = el.querySelector('.gans'); a.tabIndex = -1; a.focus({ preventScroll: true }); }
}

// from: the button or link that was pressed, which gets the focus back. question: { text } as typed, or { q, id } from a
// link such as #/agent?q=asset&id=H-014.
export async function openGeorge({ from = null, question = null } = {}) {
  if (!box) build();
  by = from; box.hidden = false; awake(true);
  if (!feed.childElementCount) { feed.innerHTML = '<p class="gp-wait" role="status">Reading the floor</p>'; await yieldPaint(); if (box.hidden) return; }
  draw(); drawn = true;
  if (early) { const t = early; early = ''; if (state.data && !agentOff()) ask(t); }
  if (question && state.data && !agentOff()) {
    if (question.text) ask(question.text);
    else { const t = { id: question.q, assetId: question.id || null }, q = theDesk().asks(t); if (q) ask(q, { ...t, q }); else ask(question.q); }
  }
  if (!touch.matches && !$('gpForm').hidden) field.focus({ preventScroll: true }); else box.focus({ preventScroll: true });
}
export function closeGeorge(back = true) {
  if (!isOpen()) return;
  const inside = box.contains(document.activeElement); box.hidden = true; awake(false);
  if (back && inside) (by?.isConnected && by.offsetParent ? by : [...buttons()].find(b => b.offsetParent))?.focus();
}
