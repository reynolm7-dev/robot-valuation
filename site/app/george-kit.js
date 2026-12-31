// George's desk: what it works from, gathered for the site in view, its answers as HTML and the conversations kept in this
// browser. The corner panel (george.js) and George's own page (agent-page.js) both use it, so a question gets the same
// answer in both. The working-out is engine/george.js: built-in rules and sums on this site's data, no AI service.
import { understand, reply, opening, starters, unknown, tidy, QUESTIONS } from './engine/george.js';
import { findFinding } from './engine/ledger.js';
import { todayOutput, partsBetween, dayStart } from './engine/business.js';
import { signedOff } from './engine/scorecard.js';
import { nextDay, tooLate } from './engine/schedule.js';
import { downtime } from './engine/insights.js';
import { navigationIntent } from './agent.js';
import { hbars } from './charts.js';
import { workState } from './work-page.js';
import { state, analysis, nameOf, dataEnd, ppc, eurPart, outputRobot, lastShift, shellData, signoffFor, siteKey } from './app.js';
import { freshHtml, freshSite } from './fresh.js';
import { agentKit, allRows, atag, esc, fleetEnd, floorIssues, safetyIncidents, orderPlan, lateRow, modelOf, siteInbox, DAY } from './command.js';
import { issueKey } from './engine/steps.js';
import { siteFindings, storiesOf, stillOpen } from './findings.js';

export const FACE = '<img class="gface" src="../img/drawn/george-face.webp" width="112" height="112" alt="" decoding="async">';

// A figure worked out the first time an answer needs it, so opening George costs little.
const later = (o, k, f) => Object.defineProperty(o, k, { configurable: true, enumerable: true, get() { const v = f(); Object.defineProperty(o, k, { value: v, enumerable: true }); return v; } });
const armHref = r => `#/robots/${encodeURIComponent(r.serial)}`;

// Parts today, yesterday and over the last two weeks, counted at the last robot on the line.
function made(out, end, tz) {
  const n = ppc(), first = Math.min(...out.hours.map(h => Date.parse(h.periodFrom) / 1000)), T = todayOutput(out.hours, { now: end, timezone: tz, partsPerCycle: n, eurPerPart: eurPart() });
  const count = (a, b) => a >= first - 3600 ? partsBetween(out.hours, a, b, n) : null, y = dayStart(T.from - 3600, tz);
  return { today: { parts: T.parts, last: T.last, lastDay: T.lastDay, day: new Date(end * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long' }) }, yesterday: { parts: partsBetween(out.hours, y, T.from, n), last: count(y - 7 * DAY, T.from - 7 * DAY) },
    week: partsBetween(out.hours, end - 7 * DAY, end, n), before: count(end - 14 * DAY, end - 7 * DAY), unit: 'part', eurPerPart: eurPart(), id: out.serial };
}
// The open orders at the line's pace: when each finishes, the pace they need (parts per planned hour, as rate is) and the
// next working day's parts. The same plan as the Production page.
function orders(end) {
  const { jobs, uncounted, S } = orderPlan();
  return { rows: S.rows.map(r => ({ name: r.name, left: r.left, due: r.due, end: r.end, late: lateRow(r), noHours: tooLate(r) })), uncounted, extraHours: S.extraHours, done: jobs.filter(j => j.p.status === 'done').length, ...S.pace, next: nextDay(S, { now: end, timezone: state.site.timezone }) };
}

// kit: agentKit() from command.js. Returns what George can do on this site right now.
export function desk(kit = agentKit()) {
  const { all, actx } = kit, tz = state.site.timezone, end = dataEnd() || fleetEnd(all.fleet), out = outputRobot(), s = state.data.settings;
  const ctx = Object.defineProperties({}, Object.getOwnPropertyDescriptors(actx));
  Object.assign(ctx, { site: { name: state.data.name, demo: !!state.data.demo, keeps: !!(state.data.demo || state.data.keeps), robots: all.rows.length, machines: all.machines.length }, tz, now: end, clock: Date.now() / 1000, rows: all.rows, machines: all.machines });
  later(ctx, 'findings', () => siteFindings().list);
  later(ctx, 'issues', () => { const now = floorIssues(all), kept = stillOpen().filter(k => !now.some(i => i.id === k.id)); return [...now, ...kept]; });
  // The rest of the inbox: late orders, lines behind and what the newer areas list, but not problems and suggestions, told above.
  later(ctx, 'others', () => { const B = siteInbox(kit), told = new Set(ctx.issues.map(i => issueKey(i.id))); return [...B.action, ...B.review, ...B.approval].filter(i => !['check', 'george', 'fixed'].includes(i.source) && !told.has(issueKey(i.id))); });
  later(ctx, 'waiting', () => workState({ state, kit, rows: kit.rows, siteKey }).approval);
  later(ctx, 'made', () => out && end ? made(out, end, tz) : null);
  later(ctx, 'orders', () => orders(end));
  later(ctx, 'neck', () => shellData().bn);
  later(ctx, 'line', () => shellData().line);
  later(ctx, 'spares', () => state.robots.flatMap(r => (analysis(r)?.spares || []).map(x => ({ ...x, id: r.serial, name: nameOf(r), href: armHref(r) }))).sort((a, b) => a.weeksLeft - b.weeksLeft));
  later(ctx, 'safety', () => safetyIncidents(all));
  later(ctx, 'power', () => state.robots.map(r => { const p = analysis(r)?.power; return p && { ...p, id: r.serial, name: nameOf(r), href: armHref(r) }; }).filter(Boolean));
  later(ctx, 'quality', () => ({ ...signedOff(s.signoffs, end - 7 * DAY, end), days: 7 }));
  later(ctx, 'shift', () => { const sp = lastShift(), so = sp && signoffFor(sp); return sp && { name: state.site.noShifts ? null : sp.shift, from: sp.from, to: sp.to, parts: sp.counted, unit: 'part', good: so ? +so.good || 0 : null, scrap: so ? +so.scrap || 0 : null, by: so?.by }; });
  // An arm's stops and the reasons given at the cell, as "Downtime by cause" counts them, and the machines' alarms.
  ctx.alarmsIn = (from, to) => modelOf().events.filter(e => e.type === 'fault' && e.asset.startsWith('m:') && e.t >= from && e.t < to).map(e => ({ id: e.asset, what: e.kind, at: e.t, min: e.dur || 0 }));
  ctx.downOf = (id, from, to = from + 7 * DAY) => { const r = state.robots.find(x => x.serial === id); return r ? downtime({ hours: r.hours, events: r.events, start: from, end: to, causes: s.causes || {}, reasons: s.reasons?.[id] }) : null; };
  // An arm's stops with what came just before each; a mobile robot's or humanoid's from the safety log.
  ctx.stopsOf = id => state.robots.some(r => r.serial === id) ? storiesOf(id) : ctx.safety.filter(e => e.id === id).map(e => ({ at: e.at, kind: e.what, seconds: null, signs: [] }));

  const names = [...all.rows, ...all.machines].map(r => ({ id: r.id, name: r.name, kind: r.kind, href: r.href }));
  const answer = t => t.id ? reply(t, ctx) : unknown(ctx, t.text);
  return { ctx, answer, opening: here => opening(ctx, here), starters: () => starters(ctx),
    // The question behind an id, in words, or null when there is no such question.
    asks: t => QUESTIONS[t.id] || t.id === 'asset' || t.id === 'define' ? reply(t, ctx).q || QUESTIONS[t.id] : null,
    // What a typed question means: a turn to keep, or { go } for a page or a record to open. last: the turn before it.
    read(text, { last = null, here = null } = {}) {
      const to = navigationIntent(text); if (to) return { go: `#/${to}` };
      const a = last?.id ? answer(last) : null;
      return understand(text, { rows: names, orders: (s.jobs || []).map(j => j.name).filter(Boolean), last: a && { ...last, subject: a.subject, finding: a.finding }, here }) || { id: null, assetId: null };
    } };
}

// George's desk for the site as it is now, kept until its data, its settings or the demo's controls change.
let kept = { on: [], desk: null };
export function theDesk(kit) {
  const on = [state.robots, state.data.settings, state.sim];
  if (!kept.desk || on.some((v, i) => v !== kept.on[i])) kept = { on, desk: desk(kit) };
  return kept.desk;
}

// The robot, machine or finding on the page now: what "it" and "this one" mean before anything has been asked.
export function hereNow() {
  const [, name = '', raw = ''] = location.hash.split('/'); let arg = raw.split('?')[0]; try { arg = decodeURIComponent(arg); } catch { /* a broken address names nothing */ }
  if (!arg) { const on = name.startsWith('overview') && document.querySelector('#ovFloor .fv-item.sel')?.dataset.id; return on ? { assetId: on } : null; }
  if (name === 'finding') { const f = findFinding(siteFindings().list, arg); return f && { assetId: f.subject, finding: f.id }; }
  const id = { robot: arg, robots: arg, fleet: arg, machine: `m:${arg}` }[name];
  return id ? { assetId: id } : null;
}

// ---- Answers as HTML ------------------------------------------------------------------------------------------------------
const same = (a, b) => tidy(a).replace(/[^a-z0-9]/g, '') === tidy(b).replace(/[^a-z0-9]/g, '');
const noteBy = b => ` <small class="muted">${esc(b.by || 'Someone')}, ${esc(new Date(b.at * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }))}</small>`;
// a: what desk().answer() gave. asked: what the person typed, so George says how it read the question when that differs.
// follow: draws the follow-up questions with this, given the list; leave it out on answers further up the conversation.
// How old the reading behind an answer is: the machine it is about, or the site.
function readFrom(a) { if (!a.blocks.some(b => b.kind !== 'say' && b.kind !== 'note')) return ''; const all = allRows(), r = a.subject && [...all.rows, ...all.machines].find(x => x.id === a.subject), f = r?.fresh || freshSite(all); return `<p class="small ga-fresh">Readings: ${freshHtml(f)}</p>`; }
export function answerHtml(a, { asked = '', follow = null } = {}) {
  const read = a.q && !same(a.q, asked) ? a.q : '', per = a.period ? `${a.period[0].toUpperCase()}${a.period.slice(1)}.` : '';
  return `${read || per ? `<p class="ga-read">${esc([read, per].filter(Boolean).join(' '))}</p>` : ''}${__WORKSPACES__ ? readFrom(a) : ''}
${a.blocks.map(b => `<p>${esc(b.text)}${b.kind === 'note' ? noteBy(b) : ''}${b.kind === 'say' ? '' : ` ${atag(b.kind, b.href)}`}</p>`).join('')}
${a.chart?.rows?.length ? `<div class="achart">${hbars(a.chart.rows, a.chart)}</div>` : ''}${a.next?.length ? `<p class="ga-next">${a.next.map(n => `<a href="${esc(n.href)}">${esc(n.text)}</a>`).join('')}</p>` : ''}${follow && a.follow?.length ? follow(a.follow) : ''}`;
}

// ---- Conversations ----------------------------------------------------------------------------------------------------------
// Kept in this browser, per site: { main: { turns }, <id>: { title, at, turns } }. A turn keeps what was typed and the
// question it matched ({ text, id, assetId, about, order, at }), never the answer, which is worked out again each time.
const KEEP = 60, key = () => `hb-threads:${siteKey()}`;
let unsaved = null;                          // the conversation when this browser won't store it (a private window)
export function threads() { if (unsaved) return unsaved; try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } }
export function saveThreads(all) { try { localStorage.setItem(key(), JSON.stringify(all)); unsaved = null; } catch { unsaved = all; } }
export function addTurn(id, t) { const all = threads(), T = all[id] || { turns: [] }; T.turns = [...T.turns, t].slice(-KEEP); all[id] = T; saveThreads(all); return T.turns; }
export const turnOf = (text, m) => ({ text, id: m.id || null, assetId: m.assetId || null, ...(m.about && { about: m.about }), ...(m.order && { order: m.order }), at: Date.now() });
