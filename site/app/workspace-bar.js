// The frame of the four workspaces: the header (which workspace, Inbox, Ask George, the account menu), the menu of the one that is open,
// and the way between them. What belongs where is in workspaces.js. app.js calls these unless the build has HALBERD_WORKSPACES=0.
import { spacesFor, spaceOf, menuOf, firstOf, placeOf, isRecord } from './workspaces.js';
import { roleOn } from './limit.js';
import { esc } from './api.js';

const $ = id => document.getElementById(id), KEY = 'halberd-workspace';
const CHEV = '<svg class="ws-chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1l5 5 5-5"/></svg>';
let now = null, H = null;   // the workspace open, and app.js's state, route and askGeorge
export const lastSpace = () => { try { return spaceOf(localStorage.getItem(KEY)); } catch { return null; } };
const keep = key => { now = key; try { localStorage.setItem(KEY, key); } catch { /* this visit only */ } };
// Where someone lands with no page asked for: their last workspace, or the choice.
export const mySpaces = data => spacesFor(roleOn(data));
export const landing = data => { const mine = mySpaces(data), last = lastSpace(), w = mine.length === 1 ? mine[0] : mine.includes(last) && last; return w && data ? firstOf(w, data) : '#/workspaces'; };
export function openSpace(key) { keep(key); if (isRecord(location.hash)) H.route(); else { const to = firstOf(spaceOf(key), H.state.data); if (location.hash === to) H.route(); else location.hash = to; } }

// A button and the box under it. Pressing outside, Escape or a choice closes it; Escape gives the focus back.
function pop(btn, box) {
  const shut = (back = false) => { if (box.hidden) return; box.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (back) btn.focus(); };
  btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', box.id);
  btn.onclick = () => { if (!box.hidden) return shut(); box.hidden = false; btn.setAttribute('aria-expanded', 'true'); box.querySelector('a:not([hidden]), button:not([hidden])')?.focus(); };
  box.addEventListener('click', e => { if (e.target.closest('a, button')) shut(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); shut(true); } }, true);
  document.addEventListener('pointerdown', e => { if (!box.contains(e.target) && !btn.contains(e.target)) shut(); });
}

export function buildSpaces(helpers) {
  H = helpers;
  const root = document.documentElement, top = document.querySelector('.top .in'), tools = top.querySelector('.tools');
  root.classList.add('spaces', 'navwide'); now = lastSpace()?.key || null;
  top.querySelector('.logo').insertAdjacentHTML('afterend', `<div class="ws-at" id="wsAt" hidden><button type="button" class="ws-btn" id="wsSwitch"><span class="ws-name"></span><small></small><i class="ws-at-i" aria-hidden="true"></i>${CHEV}</button><div class="ws-pop" id="wsMenu" hidden></div></div>`);
  // Jump to and the site stay in the header; the account, the theme and the pages of settings go into its last button.
  $('jumpBtn').insertAdjacentHTML('beforebegin', `<a class="ws-btn" id="wsInbox" href="#/tasks" aria-label="Inbox">Inbox<span class="railn" id="railTasksN" hidden></span></a><button type="button" class="ws-btn" id="wsGeorge" aria-haspopup="dialog" aria-expanded="false" aria-controls="georgePanel"><img src="../img/drawn/george-face.webp" width="28" height="28" alt="" decoding="async"><span>Ask George</span></button>`);
  tools.insertAdjacentHTML('beforeend', `<div class="ws-at"><button type="button" class="ws-btn" id="wsMore" aria-label="Account and settings"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="7" r="3.2"/><path d="M3.8 17c.8-3.4 3.2-5 6.2-5s5.4 1.6 6.2 5"/></svg></button><div class="ws-pop ws-acc" id="wsAccount" hidden><a href="#/settings">Settings</a><a href="#/team">Team</a><a href="#/rules">Routines</a></div></div>`);
  $('wsAccount').append($('accountLink'), $('signInLink'), $('themeBtn'));
  if (matchMedia('(max-width: 720px)').matches) $('wsAccount').prepend($('sitePickWrap'));
  pop($('wsSwitch'), $('wsMenu')); pop($('wsMore'), $('wsAccount'));
  $('wsMenu').addEventListener('click', e => { const b = e.target.closest('[data-space]'); if (b) openSpace(b.dataset.space); });
  $('wsGeorge').onclick = e => { const P = $('georgePanel'); if (P && !P.hidden) import('./george.js').then(m => m.closeGeorge()); else H.askGeorge(e.currentTarget); };
  // The menu: the switch at its head, the workspace's pages, and Settings at its foot. On a phone it is the bar at the bottom, and the
  // switch stands in the header.
  $('tabs').innerHTML = `<div class="ws-side"><div class="ws-head"></div><div class="ws-pages"></div><div class="ws-foot"><a href="#/settings">${pageIcon('settings')}<span class="ws-t">Settings</span></a></div></div>`;
  const phone = matchMedia('(max-width: 720px)'), place = () => { if (phone.matches) top.querySelector('.logo').after($('wsAt')); else $('tabs').querySelector('.ws-head').append($('wsAt')); };
  place(); phone.addEventListener('change', place);
  // A page with others under it folds open and shut without leaving the page you are on.
  $('tabs').addEventListener('click', e => { const b = e.target.closest('.ws-fold'); if (!b) return; const open = b.getAttribute('aria-expanded') !== 'true'; folds.set(b.dataset.fold, open); b.setAttribute('aria-expanded', open); $(b.getAttribute('aria-controls')).hidden = !open; });
  return countPages;
}

// How many things need someone, beside the page each belongs to. They add up to the number beside Inbox. null: not known yet.
let counts = null;
function countPages(pages) {
  counts = pages;
  // On a phone, More has the sum of the pages in it.
  for (const a of $('tabs').querySelectorAll('[data-home]')) { const n = a.dataset.home.split(' ').reduce((s, k) => s + (pages?.[k] || 0), 0), el = a.querySelector('.ws-n'), name = a.querySelector('.ws-t').textContent;
    el.hidden = !n; el.textContent = n || ''; if (n) a.setAttribute('aria-label', `${name}, ${n} ${n === 1 ? 'needs' : 'need'} someone`); else a.removeAttribute('aria-label'); }
}
const folds = new Map();   // what someone folded open or shut, for this visit

// The menu's line icons are in menu.svg, by the page's address, and always beside its word.
const pageIcon = k => `<svg class="ws-i" aria-hidden="true"><use href="menu.svg#${k.replace('/', '-')}"/></svg>`;
const link = (x, on) => `<a href="#/${x.key}" data-page="${x.key}" data-home="${x.home}"${on ? ' aria-current="page"' : ''}>${pageIcon(x.home)}<span class="ws-t">${esc(x.label)}</span><span class="ws-n" hidden></span></a>`;
// The factory's name under the workspace's, without the words a demo adds.
const placeName = data => String(data.name || '').replace(/\s*\(.*\)$/, '');
// The frame for the page just drawn: its workspace's menu with the page marked, and where you are above it.
let drawn = '';
export function frameFor() {
  const data = H.state.data, choosing = /^#\/workspaces/.test(location.hash), page = $('page');
  document.body.classList.toggle('choosing', choosing || !data);
  if (choosing) $('wsInbox').setAttribute('aria-label', 'Inbox'); else if ($('wsInbox').getAttribute('aria-label') === 'Inbox') H.count();
  $('wsAt').hidden = choosing || !data; if (choosing || !data) { drawn = ''; return; }
  const mine = mySpaces(data), one = mine.length === 1, { space, item, at, own } = placeOf(location.hash, now, data, mine);
  if (own && space.key !== now) keep(space.key);
  const menu = menuOf(space, data), sign = `${data.name} ${mine.length} ${space.key} ${item?.key} ${at} ${menu.length}`;
  if (sign !== drawn) { drawn = sign;
    const sw = $('wsSwitch'); sw.querySelector('.ws-name').textContent = space.label; sw.querySelector('small').textContent = placeName(data); sw.querySelector('.ws-at-i').textContent = (placeName(data) || space.label)[0].toUpperCase();
    sw.setAttribute('aria-label', one ? space.label : `${space.label}. Switch workspace`); sw.disabled = one;
    $('wsMenu').innerHTML = `${mine.map(w => `<button type="button" data-space="${w.key}"${w === space ? ' aria-current="true"' : ''}><b>${w.label}</b>${w === space ? '<i>You are here</i>' : ''}<span>${w.say}</span></button>`).join('')}<a href="#/workspaces">See all ${['', 'one', 'two', 'three', 'four'][mine.length]}</a>`;
    const nav = $('tabs'), rest = menu.length > 5 ? menu.slice(4) : [], here = x => x.key === item?.key;
    nav.setAttribute('aria-label', space.label);
    const row = x => { const open = folds.get(x.key) ?? here(x), id = `wsUnder-${x.key.replace('/', '-')}`;
      return `<li${rest.includes(x) ? ' class="ws-over"' : ''}>${link(x, here(x))}${x.under.length ? `<button type="button" class="ws-fold" data-fold="${x.key}" aria-controls="${id}" aria-expanded="${open}" aria-label="Pages under ${esc(x.label)}">${CHEV}</button><ul class="ws-under" id="${id}"${open ? '' : ' hidden'}>${x.under.map(u => `<li><a href="#/${u[0]}"${u[0] === at ? ' aria-current="page"' : ''}>${esc(u[1])}</a></li>`).join('')}</ul>` : ''}</li>`; };
    // One list for each section, named above it.
    const groups = [...new Set(menu.map(x => x.group))];
    nav.querySelector('.ws-pages').innerHTML = `${groups.map((g, i) => `${g && groups.length > 1 ? `<p class="ws-g" id="wsG${i}">${esc(g)}</p>` : ''}<ul class="ws-items"${g && groups.length > 1 ? ` aria-labelledby="wsG${i}"` : ''}>${menu.filter(x => x.group === g).map(row).join('')}</ul>`).join('')}
${rest.length ? `<div class="ws-rest"><button type="button" id="wsRest" data-home="${rest.map(x => x.home).join(' ')}"${rest.some(here) ? ' data-here' : ''}>${pageIcon('more')}<span class="ws-t">More</span><span class="ws-n" hidden></span></button><div class="ws-pop" id="wsRestMenu" hidden>${rest.map(x => link(x, here(x))).join('')}</div></div>` : ''}`;
    countPages(counts);
    if (rest.length) pop($('wsRest'), $('wsRestMenu'));
  }
  const set = $('tabs').querySelector('.ws-foot a'); if (/^#\/settings\b/.test(location.hash)) set.setAttribute('aria-current', 'page'); else set.removeAttribute('aria-current');
  // Where you are: the workspace, the page of its menu, then the record when the page is one record of it.
  const title = page.querySelector('h1')?.textContent.trim(), first = menu[0], sub = item?.under.find(([k]) => k === at), items = [[space.label, `#/${first.key}`]];
  if (item && item.key !== first.key) items.push([item.label, `#/${item.key}`]);
  if (sub && sub[0] !== item.key) items.push([sub[1], `#/${sub[0]}`]);
  if (title && title !== items.at(-1)[0] && !(item?.key === first.key && title === first.label) && !(sub && title === sub[1])) items.push([title, null]);
  if (items.length < 2) items.push([item?.label || title, null]);
  items.at(-1)[1] = null;
  // On a phone a line that only repeats the switch and the title is left out.
  page.insertAdjacentHTML('afterbegin', `<nav aria-label="Breadcrumb"><ol class="crumbs${items.length === 2 && (item?.key === at || /^#\/tasks\b/.test(location.hash)) && !isRecord(location.hash) ? ' crumbs-same' : ''}">${items.map(([t, h]) => `<li>${h ? `<a href="${h}">${esc(t)}</a>` : `<span aria-current="page">${esc(t)}</span>`}</li>`).join('')}</ol></nav>${item?.under.length ? `<nav class="sectabs" aria-label="${esc(item.label)}">${item.under.map(u => `<a href="#/${u[0]}"${u[0] === at ? ' aria-current="page"' : ''}>${esc(u[1])}</a>`).join('')}</nav>` : ''}`);
}
