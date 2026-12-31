// The robot workspace (redesign F5): one page for any robot or machine, in three views.
//   Machine: the robot drawn large in lapis ink on parchment, its joints and parts with their readings on the drawing,
//            faults hatched in vermilion. Selecting a part shows its readings beside the drawing.
//   Day:     one day as bands of what it did, hour by hour, with one measurement against its limit and the day's
//            events. Selecting an event moves the cursor on both.
//   Record:  maintenance, faults, costs, configuration, notes, timeline and reports.
// The page that calls it (app.js for arms and machines, command.js for mobile robots and humanoids) brings a model:
//   { id, kind, name, base, view, sub, level, statusHtml, actions, lead, sim, makerNote, parts, slots, events,
//     dayStartOf, tz, machine, label, machineHtml, dayHtml, record: { key: [label, () => html] }, after }
//   lead: empty when the head already says what is wrong (record-head.js).
import * as k from './vendor/iso-kit.js';
import { urArm } from './ur-arm.js';
import { humanoid, amr } from './fleet-art.js';
import { machineDrawing } from './machine-art.js';
import { STATES, daysOf, dayOf, eventsIn, firstPart } from './engine/workspace.js';
import { esc } from './api.js';
import { clockFrom } from './engine/freshness.js';

const DAY = 86400;
const LV = { ok: 'At its normal', watch: 'Watch', act: 'Act now' };
// A part whose readings have stopped was at its normal; whether it still is isn't known.
const lvOf = (m, l) => __WORKSPACES__ && m.old && l === 'ok' ? 'At its normal at the last reading' : LV[l];
const VIEWS = [['machine', 'Machine'], ['day', 'Day'], ['record', 'Record']];
// Per robot: the part selected and the day shown, so moving between the views keeps them.
const memo = new Map();
const mine = id => { if (!memo.has(id)) memo.set(id, { part: null, day: null, ev: null }); return memo.get(id); };

const fmt = (p, v) => v == null ? 'n/a' : `${Number(v).toLocaleString('en-IE', { maximumFractionDigits: p.digits ?? 1, minimumFractionDigits: 0 })}${p.unit ? (p.unit === '%' ? '%' : ` ${p.unit}`) : ''}`;
const clock = (t, tz) => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const dayName = (t, tz) => new Date(t * 1000 + 43200000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' });

// Midnight in the site's time zone before t. The offset holds within a quarter hour, so it is worked out once per one.
const dsCache = new Map();
export function dayStartIn(tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return t => { const q = Math.floor(t / 900) * 900, key = `${tz}|${q}`;
    let since = dsCache.get(key);
    if (since == null) { const p = Object.fromEntries(f.formatToParts(new Date(q * 1000)).map(x => [x.type, +x.value])); since = p.hour * 3600 + p.minute * 60 + p.second; if (dsCache.size > 20000) dsCache.clear(); dsCache.set(key, since); }
    return q - since; };
}

// ---- Machine: the drawing -----------------------------------------------------------------------------------------
const drawings = new Map();
function drawingOf(m) {
  const key = `${m.kind}|${m.machine?.kind || ''}|${m.machine?.name || ''}|${m.label || ''}`;
  if (drawings.has(key)) return drawings.get(key);
  const W = 900, H = 700, pad = 110;
  let d = null;
  if (m.kind === 'arm') d = urArm({ width: W, height: H, pad, azimuth: 52 });
  else if (m.kind === 'humanoid') d = humanoid({ width: W, height: H, pad, label: m.label });
  else if (m.kind === 'amr') d = amr({ width: W, height: 620, pad, label: m.label });
  else if (m.kind === 'machine' && m.machine) d = machineDrawing(m.machine, { W, H: 520 });
  const out = d ? { svg: d.svg, P: d.P, anchors: d.anchors || [], W, H: m.kind === 'amr' ? 620 : m.kind === 'machine' ? 520 : H } : null;
  drawings.set(key, out);
  return out;
}
// Callouts: a ring on each part, a fine leader to the nearer side and the part's name and reading there. Labels on a
// side are pushed apart so they never sit on each other.
function calloutsSvg(m, D, selKey) {
  const pts = m.parts.map((p, i) => ({ p, at: D.anchors[i] && k.iso(D.anchors[i], D.P) })).filter(x => x.at);
  const sides = { l: [], r: [] };
  for (const x of pts) (x.at[0] < D.W / 2 ? sides.l : sides.r).push(x);
  const out = [];
  for (const [s, list] of Object.entries(sides)) {
    list.sort((a, b) => a.at[1] - b.at[1]);
    let y = 30;
    for (const x of list) { x.ly = Math.max(y, Math.min(D.H - 30, x.at[1])); y = x.ly + 52; }
    for (let i = list.length - 2; i >= 0; i--) if (list[i].ly > list[i + 1].ly - 52) list[i].ly = list[i + 1].ly - 52;
    for (const x of list) {
      const { p } = x, [ax, ay] = x.at, lx = s === 'l' ? 14 : D.W - 14, ex = s === 'l' ? 190 : D.W - 190, anchor = s === 'l' ? 'start' : 'end';
      const sel = p.key === selKey, hatch = p.level === 'act';
      const say = `${p.name}: ${fmt(p, p.level !== 'ok' ? p.worst : p.now)}${p.level !== 'ok' ? `, ${lvOf(m, p.level).toLowerCase()}` : ''}`;
      out.push(`<g class="ws-call lv-${p.level}${sel ? ' on' : ''}" data-part="${esc(p.key)}" tabindex="0" role="button" aria-pressed="${sel}" aria-label="${esc(say)}">
<path class="ws-ldr" d="M${ax.toFixed(1)} ${ay.toFixed(1)} L${ex} ${x.ly.toFixed(1)} L${lx + (s === 'l' ? 0 : 0)} ${x.ly.toFixed(1)}"/>
${hatch ? `<circle class="ws-hatch" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="15"/>` : ''}<circle class="ws-ring" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="${hatch ? 15 : 10}"/>
<text class="ws-cn" x="${lx}" y="${(x.ly - 7).toFixed(1)}" text-anchor="${anchor}">${esc(p.name)}</text>
<text class="ws-cv" x="${lx}" y="${(x.ly + 15).toFixed(1)}" text-anchor="${anchor}">${esc(fmt(p, p.level !== 'ok' ? p.worst : p.now))}${p.level !== 'ok' && p.act != null ? `, limit ${esc(fmt(p, p.act))}` : ''}</text>
<rect class="ws-hit" x="${s === 'l' ? lx - 6 : lx - 190}" y="${(x.ly - 26).toFixed(1)}" width="196" height="50"/><circle class="ws-hit" cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="18"/></g>`);
    }
  }
  return `<defs><pattern id="wsHatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" class="ws-hl"/></pattern></defs>${out.join('')}`;
}
// A small chart of a part over the last 14 days: the highest reading of each day (the lowest for a battery), the
// normal as a dashed line and the limit in vermilion.
function partHistory(p, dayStartOf) {
  const byDay = new Map();
  for (const [t, v] of p.points) { const d = dayStartOf(t); const o = byDay.get(d); byDay.set(d, o == null ? v : p.dir === 'down' ? Math.min(o, v) : Math.max(o, v)); }
  const days = [...byDay.entries()].sort((a, b) => a[0] - b[0]).slice(-14);
  if (days.length < 2) return '';
  const W = 420, Hh = 130, vals = [...days.map(d => d[1]), p.normal, p.watch, p.act].filter(v => v != null);
  let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const padv = (hi - lo) * 0.12; lo -= padv; hi += padv;
  const x = i => 30 + i / (days.length - 1) * (W - 96), y = v => 10 + (1 - (v - lo) / (hi - lo)) * (Hh - 34);
  const line = (v, cls, lab) => v == null ? '' : `<line class="${cls}" x1="30" x2="${W - 62}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ws-ll" x="${W - 56}" y="${(y(v) + 4).toFixed(1)}">${lab}</text>`;
  const d0 = new Date(days[0][0] * 1000 + 43200000), d1 = new Date(days.at(-1)[0] * 1000 + 43200000);
  const ds = t => t.toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });
  return `<svg class="ws-hist" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(`${p.name}, ${p.dir === 'down' ? 'lowest' : 'highest'} reading each day for ${days.length} days: from ${fmt(p, days[0][1])} to ${fmt(p, days.at(-1)[1])}`)}">
${line(p.normal, 'ws-norm', 'normal')}${line(p.act, 'ws-lim', 'limit')}
<polyline class="ws-pl" points="${days.map((d, i) => `${x(i).toFixed(1)},${y(d[1]).toFixed(1)}`).join(' ')}"/>
${days.map((d, i) => `<circle class="ws-pt${p.act != null && (p.dir === 'down' ? d[1] <= p.act : d[1] >= p.act) ? ' over' : ''}" cx="${x(i).toFixed(1)}" cy="${y(d[1]).toFixed(1)}" r="2.6"/>`).join('')}
<text class="ws-ax" x="30" y="${Hh - 6}">${ds(d0)}</text><text class="ws-ax" x="${W - 66}" y="${Hh - 6}" text-anchor="end">${ds(d1)}</text></svg>`;
}
function readoutHtml(m, p) {
  if (!p) return '<p class="muted">Select a part on the drawing to see its readings.</p>';
  const off = p.normal ? ((p.now ?? p.normal) - p.normal) / Math.abs(p.normal) : null;
  const hit = p.worst != null && p.worst !== p.now ? ` It reached ${fmt(p, p.worst)} in its last 16 hours.` : '';
  const why = p.level === 'act' ? `Past its limit of ${fmt(p, p.act)}.${hit}` : p.level === 'watch' ? `Past the ${fmt(p, p.watch)} it is watched at.${hit}` : p.watch != null ? `Within its limits: watched at ${fmt(p, p.watch)}, limit ${fmt(p, p.act)}.` : 'Followed against its normal; it has no limit of its own.';
  return `<p class="ws-rk">${esc(p.what)}${m.sim ? ' <span class="prov simulated">Simulated</span>' : ''}</p>
<h2 class="ws-rh">${esc(p.name)}</h2>
<p class="ws-rv"><b>${esc(fmt(p, p.now))}</b>${p.normal != null ? `<span>normal ${esc(fmt(p, p.normal))}${off != null && Math.abs(off) >= 0.01 ? `, ${off > 0 ? '+' : '−'}${Math.abs(Math.round(off * 100))}%` : ''}</span>` : ''}</p>
<p><span class="lvl ${p.level}">${lvOf(m, p.level)}</span> <span class="small">${esc(why)}</span></p>
${p.temp != null ? `<p class="small">Hottest this hour: <b>${esc(fmt({ unit: '°C', digits: 0 }, p.temp))}</b>, against a limit of ${p.tempLimits?.[1] ?? 70} °C.</p>` : ''}
${partHistory(p, m.dayStartOf)}
${p.advice ? `<p class="ws-note"><i>${esc(p.advice)}</i></p>` : ''}
<p class="small"><a href="${m.base}/day" data-wsday>See it across a day</a></p>`;
}
function machineView(m, st) {
  const D = drawingOf(m), sel = m.parts.find(p => p.key === st.part) || firstPart(m.parts);
  if (sel) st.part = sel.key;
  const fig = D ? `<figure class="ws-draw"><div class="iso ws-ink">${k.figureSvg({ width: D.W, height: D.H, label: `${m.name}, drawn, with ${m.parts.length} parts and their readings`, body: [D.svg, calloutsSvg(m, D, st.part)] }).replace('role="img"', 'role="group"')}</div>
<figcaption class="small">${esc(m.drawNote || 'A drawing of the kind of machine, not of this one.')} ${m.sim ? 'Readings are simulated.' : `Latest reading ${esc(__WORKSPACES__ ? clockFrom(m.parts[0]?.points.at(-1)?.[0] || 0, Date.now() / 1000, m.tz) : clock(m.parts[0]?.points.at(-1)?.[0] || 0, m.tz))}.`}</figcaption></figure>` : '';
  return `<div class="ws-machine${D ? '' : ' nodraw'}">${fig}<div class="ws-read" id="wsRead" role="region" aria-label="The part you pick" aria-live="polite">${readoutHtml(m, sel)}</div></div>
${m.parts.length && !D ? `<ul class="ws-plist">${m.parts.map(p => `<li><button type="button" class="ws-pb lv-${p.level}" data-part="${esc(p.key)}" aria-pressed="${p.key === st.part}">${esc(p.name)} <b>${esc(fmt(p, p.now))}</b></button></li>`).join('')}</ul>` : ''}
${m.suggestHtml ? m.suggestHtml() : ''}
${activityHtml(m)}
${m.machineHtml ? m.machineHtml() : ''}`;
}
// The events of the latest day that had any, newest first, as dots on a line. Each opens the Day view at that event.
function activityHtml(m) {
  if (!m.events?.length || !m.slots?.length) return '';
  // The latest day with something in it, looking back a week at most.
  const days = daysOf(m.slots, m.dayStartOf).slice(0, 7);
  const day = days.find(d => eventsIn(m.events, d).length) ?? days[0];
  if (day == null) return '';
  const evs = eventsIn(m.events, day), shown = evs.map((e, n) => [e, n]).reverse().slice(0, 8);
  const head = `<h2 class="ws-acth">Activity on ${esc(dayName(day, m.tz))}${m.sim ? ' <span class="prov simulated">Simulated</span>' : ''}</h2>`;
  if (!evs.length) return `<section class="ws-act" aria-label="Activity">${head}<p class="muted small">Nothing happened outside the normal run of the day.</p></section>`;
  return `<section class="ws-act" aria-label="Activity">${head}<ol class="ws-actl">${shown.map(([e, n]) => `<li class="lv-${e.level}"><a class="ws-acta" href="${m.base}/day" data-actday="${day}" data-actev="${n}"><span class="ws-et">${esc(clock(e.at, m.tz))}</span><span><b>${esc(e.title)}</b>${e.detail ? `<span class="small muted">${esc(e.detail)}</span>` : ''}</span></a></li>`).join('')}</ol>
${evs.length > shown.length ? `<p class="small"><a class="ws-actmore" href="${m.base}/day" data-actday="${day}">All ${evs.length} events that day</a></p>` : ''}</section>`;
}

// ---- Day ----------------------------------------------------------------------------------------------------------
const STATE_CLS = Object.fromEntries(STATES.map(([kk]) => [kk, `st-${kk}`]));
function dayView(m, st) {
  const days = daysOf(m.slots, m.dayStartOf);
  if (!days.length) return '<p class="muted">No hours recorded yet.</p>';
  if (!days.includes(st.day)) st.day = days[0];
  const D = dayOf(m.slots, st.day), i = days.indexOf(st.day);
  const evs = eventsIn(m.events, st.day);
  const p = m.parts.find(x => x.key === st.part) || firstPart(m.parts);
  const pts = p ? p.points.filter(([t]) => t >= st.day && t < st.day + DAY) : [];
  // The hours shown: those the day has data for, rounded out to whole hours.
  const hs = D.slots.map(s => (s.from - st.day) / 3600);
  const h0 = Math.max(0, Math.floor(Math.min(...hs, ...evs.map(e => (e.at - st.day) / 3600)))), h1 = Math.min(24, Math.ceil(Math.max(...hs.map(h => h + 1), ...evs.map(e => (e.at - st.day) / 3600 + 0.1))));
  const W = 980, L = 18, R = 110, X = h => L + (h - h0) / Math.max(1, h1 - h0) * (W - L - R);
  const xt = t => X((t - st.day) / 3600);
  const bands = D.slots.map(s => { let x = X((s.from - st.day) / 3600); const w = X((s.from - st.day) / 3600 + 1) - x;
    return STATES.filter(([kk]) => s.segs[kk] > 0.2).map(([kk, word]) => { const ww = w * s.segs[kk] / 60, r = `<rect class="ws-b ${STATE_CLS[kk]}" x="${x.toFixed(1)}" y="0" width="${Math.max(0.5, ww).toFixed(1)}" height="34"><title>${esc(`${clock(s.from, m.tz)}: ${word}, ${Math.round(s.segs[kk])} min`)}</title></rect>`; x += ww; return r; }).join(''); }).join('');
  const ticks = []; for (let h = h0; h <= h1; h += (h1 - h0 > 12 ? 2 : 1)) ticks.push(`<line class="ws-tk" x1="${X(h).toFixed(1)}" x2="${X(h).toFixed(1)}" y1="36" y2="42"/><text class="ws-ax" x="${X(h).toFixed(1)}" y="56" text-anchor="middle">${String(h).padStart(2, '0')}:00</text>`);
  const marks = evs.map((e, n) => `<g class="ws-ev lv-${e.level}" data-ev="${n}" tabindex="-1"><path d="M${xt(e.at).toFixed(1)} -2 l5 -7 h-10 z"/><title>${esc(`${clock(e.at, m.tz)} ${e.title}`)}</title></g>`).join('');
  // The measurement: the selected part's readings in this day, with its normal, watched level and limit.
  let meas = '';
  if (p && pts.length) {
    const Hm = 150, vals = [...pts.map(q => q[1]), p.normal, p.watch, p.act].filter(v => v != null);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (hi - lo < 1e-6) { hi += 1; lo -= 1; } const pv = (hi - lo) * 0.14; lo -= pv; hi += pv;
    const y = v => 8 + (1 - (v - lo) / (hi - lo)) * (Hm - 16);
    const hl = (v, cls, lab) => v == null ? '' : `<line class="${cls}" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="ws-ll" x="${W - R + 8}" y="${(y(v) + 4).toFixed(1)}">${esc(lab)}</text>`;
    const cross = p.act != null ? pts.find(q => p.dir === 'down' ? q[1] <= p.act : q[1] >= p.act) : null;
    meas = `<div class="ws-meas"><p class="ws-mk"><b>${esc(p.name)}</b>, ${esc(p.what.toLowerCase())}${p.points.length > pts.length ? '' : ''}</p>
<svg class="ws-msvg" viewBox="0 0 ${W} ${Hm}" role="img" aria-label="${esc(`${p.name} on ${dayName(st.day, m.tz)}: from ${fmt(p, pts[0][1])} to ${fmt(p, pts.at(-1)[1])}${p.act != null ? `, limit ${fmt(p, p.act)}` : ''}`)}">
${hl(p.normal, 'ws-norm', `normal ${fmt(p, p.normal)}`)}${hl(p.act, 'ws-lim', `limit ${fmt(p, p.act)}`)}
<polyline class="ws-pl" points="${pts.map(([t, v]) => `${(xt(t) + (X(1) - X(0)) / 2).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>
${pts.map(([t, v]) => `<circle class="ws-pt${p.act != null && (p.dir === 'down' ? v <= p.act : v >= p.act) ? ' over' : ''}" cx="${(xt(t) + (X(1) - X(0)) / 2).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3"><title>${esc(`${clock(t, m.tz)}: ${fmt(p, v)}`)}</title></circle>`).join('')}
<line class="ws-cur" id="wsCurM" x1="0" x2="0" y1="0" y2="${Hm}" hidden/></svg>
<p class="ws-note"><i>${esc(cross ? `${p.dir === 'down' ? 'Fell to' : 'Crossed'} its limit at ${clock(cross[0], m.tz)}.` : p.act != null ? `Stayed within its limit all day.` : `Against its normal of ${fmt(p, p.normal)}.`)}</i> <span class="small muted">${m.parts.length > 1 ? 'Select another part on the Machine view to measure it here.' : ''}</span></p></div>`;
  }
  const tot = STATES.filter(([kk]) => D.total[kk] > 0.5);
  return `<div class="ws-dayhead"><button type="button" class="ws-dnav" data-dstep="1"${i >= days.length - 1 ? ' disabled' : ''} aria-label="Day before">‹</button>
<label class="ws-dsel"><span class="vh">Day</span><select id="wsDay">${days.slice(0, 42).map(d => `<option value="${d}"${d === st.day ? ' selected' : ''}>${esc(dayName(d, m.tz))}</option>`).join('')}</select></label>
<button type="button" class="ws-dnav" data-dstep="-1"${i <= 0 ? ' disabled' : ''} aria-label="Day after">›</button>
<p class="ws-dsum">${D.workShare != null ? `${m.workWord || 'Working'} ${Math.round(D.workShare * 100)}% of the ${Math.round(D.on / 60)} hours it was on` : 'Switched off all day'}${evs.length ? `, ${evs.length} event${evs.length === 1 ? '' : 's'}` : ''}.</p></div>
<div class="ws-bands"><svg class="ws-bsvg" data-h0="${h0}" data-h1="${h1}" data-l="${L}" data-r="${W - R}" viewBox="0 -12 ${W} 72" role="img" aria-label="${esc(`What it did on ${dayName(st.day, m.tz)}, hour by hour: ${tot.map(([kk, w]) => `${w} ${Math.round(D.total[kk] / 6) / 10} h`).join(', ')}`)}">${bands}${ticks.join('')}${marks}<line class="ws-cur" id="wsCurB" x1="0" x2="0" y1="-10" y2="36" hidden/></svg>
<ul class="ws-key">${tot.map(([kk, w]) => `<li><i class="${STATE_CLS[kk]}"></i>${esc(w)} <span class="muted">${(D.total[kk] / 60).toFixed(1)} h</span></li>`).join('')}</ul></div>
${meas}
<h2 class="ws-h2">Events</h2>
${evs.length ? `<ol class="ws-evlist">${evs.map((e, n) => `<li><button type="button" class="ws-eb lv-${e.level}" data-ev="${n}" data-at="${e.at}" aria-pressed="false"><span class="ws-et">${esc(clock(e.at, m.tz))}</span><span><b>${esc(e.title)}</b>${e.detail ? `<span class="small muted">${esc(e.detail)}</span>` : ''}</span></button></li>`).join('')}</ol>` : `<p class="muted">Nothing happened outside the normal run of the day.</p>`}
${m.dayHtml ? m.dayHtml() : ''}`;
}

// ---- Record -------------------------------------------------------------------------------------------------------
function recordView(m, sub) {
  const keys = Object.keys(m.record), cur = keys.includes(sub) ? sub : keys[0];
  return `<nav class="ws-rnav" aria-label="Record">${keys.map(kk => `<a href="${m.base}/${kk}"${kk === cur ? ' aria-current="page"' : ''}>${esc(m.record[kk][0])}</a>`).join('')}</nav>
<section class="ws-rec" aria-label="Record: ${esc(m.record[cur][0])}">${m.record[cur][1]()}</section>`;
}

// ---- The page -----------------------------------------------------------------------------------------------------
// view: 'machine', 'day', or one of the record's keys.
export function viewOf(m, sub) { return sub === 'day' ? 'day' : m.record[sub] ? 'record' : 'machine'; }
export function workspaceHtml(m, sub) {
  const st = mine(m.id), view = viewOf(m, sub);
  const body = view === 'day' ? dayView(m, st) : view === 'record' ? recordView(m, sub) : machineView(m, st);
  return `${m.lead ? `<p class="ws-lead">${m.lead}</p>` : ''}${m.makerNote ? `<p class="small muted ws-maker">${esc(m.makerNote)}</p>` : ''}
<nav class="ws-views" aria-label="Views of ${esc(m.name)}">${VIEWS.map(([kk, w]) => `<a href="${m.base}/${kk === 'record' ? Object.keys(m.record)[0] : kk}" class="ws-v"${kk === view ? ' aria-current="page"' : ''}>${w}</a>`).join('')}</nav>
<div class="ws-body ws-${view}v" id="wsBody">${body}</div>`;
}
export function bindWorkspace(m, sub, rerender) {
  const st = mine(m.id), view = viewOf(m, sub), root = document.getElementById('wsBody');
  if (!root) return;
  if (view === 'machine') {
    const choose = key => { st.part = key; const p = m.parts.find(x => x.key === key);
      root.querySelectorAll('[data-part]').forEach(g => { const on = g.dataset.part === key; g.classList.toggle('on', on); g.setAttribute('aria-pressed', String(on)); });
      document.getElementById('wsRead').innerHTML = readoutHtml(m, p); };
    root.querySelectorAll('[data-part]').forEach(g => {
      g.addEventListener('click', () => choose(g.dataset.part));
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(g.dataset.part); } });
    });
    // An activity item opens the Day view on that day with its event picked.
    root.querySelectorAll('[data-actday]').forEach(a => a.addEventListener('click', () => { st.day = Number(a.dataset.actday); st.ev = a.dataset.actev != null ? Number(a.dataset.actev) : null; }));
  }
  if (view === 'day') {
    const days = daysOf(m.slots, m.dayStartOf);
    const go = d => { st.day = d; st.ev = null; rerender(); };
    root.querySelectorAll('[data-dstep]').forEach(b => b.onclick = () => { const i = days.indexOf(st.day) + Number(b.dataset.dstep); if (days[i] != null) go(days[i]); });
    const sel = document.getElementById('wsDay'); if (sel) sel.onchange = () => go(Number(sel.value));
    // Selecting an event moves the cursor to its time on the bands and on the measurement.
    const evs = eventsIn(m.events, st.day);
    const pick = n => { st.ev = n; const e = evs[n]; if (!e) return;
      const sv = root.querySelector('.ws-bsvg').dataset, h = (e.at - st.day) / 3600;
      const x = +sv.l + (h - sv.h0) / Math.max(1, sv.h1 - sv.h0) * (sv.r - sv.l);
      for (const id of ['wsCurB', 'wsCurM']) { const c = document.getElementById(id); if (c) { c.setAttribute('x1', x); c.setAttribute('x2', x); c.hidden = false; } }
      root.querySelectorAll('.ws-eb').forEach(bt => bt.setAttribute('aria-pressed', String(Number(bt.dataset.ev) === n)));
      root.querySelectorAll('.ws-ev').forEach(g => g.classList.toggle('on', Number(g.dataset.ev) === n)); };
    root.querySelectorAll('.ws-eb').forEach(b => b.onclick = () => pick(Number(b.dataset.ev)));
    root.querySelectorAll('.ws-ev').forEach(g => g.addEventListener('click', () => { pick(Number(g.dataset.ev)); root.querySelector(`.ws-eb[data-ev="${g.dataset.ev}"]`)?.focus(); }));
    if (st.ev != null) pick(st.ev);
  }
  m.after?.(view, sub);
}
