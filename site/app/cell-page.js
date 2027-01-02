// The cell (#/cell/<robot or machine>/<part>): a robot with the machine it works at, drawn large, with every reading on the part it
// belongs to. What it earned stands on the left, over a small plan of the site that switches cells. Pressing a part opens the cell
// up there: what is wrong, the readings over time, what it puts at risk and the repair to approve. Vermilion is used for Act now
// and nothing else on this page. What belongs where is worked out in engine/cell.js; the pictures are made in tools/floor-art/.
import { state, page, nameOf, analysis, dataEnd, eur, machineRows, siteLog } from './app.js';
import { H, esc, num, pc, hrs, pl, DAY, allRows, costsOf, modelOf, mapItems, siteInbox, pressStep, ifHere, basis, labourRate, moneyFigs } from './command.js';
import { mark } from './marks.js';
import { CELL } from './cell-art.js';
import { freshHtml } from './fresh.js';
import { stepHtml } from './work-page.js';
import { nextStep } from './limit.js';
import { siteFindings, storiesOf, stopsSince } from './findings.js';
import { cellsOf, partOf, robotReadings, hottest, barsOf, totalOf, profitOf, dailyOf } from './engine/cell.js';
import { pictureOf } from './engine/stations.js';
import { figuresOf } from './engine/costs.js';
import { JOINTS, fromWire } from './engine/rules.js';
import { SIGNALS } from './engine/machines.js';
import { traceFor } from './engine/trace.js';
import { traceChart } from './engine/tracechart.js';
import { findFinding } from './engine/ledger.js';
import { readingOf } from './engine/steps.js';

const $ = s => document.querySelector(s), view = { by: 'shift', bar: null, part: null }, shown = new Set();
const src = (name, open) => `../img/cell/${name}${open ? '-open' : ''}.webp?v=${CELL[name].v}`;
const fmt = (v, d) => v.toLocaleString('en-IE', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = v => { const n = Math.round(v * 100); return n ? `${Math.abs(n)}% ${n > 0 ? 'above' : 'below'} normal` : 'at its normal'; };
const local = (t, o) => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: state.site.timezone, ...o }).replace(',', '');

// ---- What the page reads ---------------------------------------------------------------------------------------------
function cells(all) {
  const at = new Map(mapItems(all).items.map(i => [i.r.id, i]));
  const items = [...all.rows, ...all.machines].filter(r => r.kind === 'arm' || r.kind === 'machine').map(r => ({ id: r.id, kind: r.kind, name: r.name, area: at.get(r.id)?.at || r.area || '', pic: pictureOf(r), row: r, spot: at.get(r.id) }));
  return cellsOf(items);
}
// Everything one cell shows, worked out once for a draw.
function read(c, all, box) {
  const r = c.robot?.row || null, m = c.machine?.row || null, raw = r && state.robots.find(x => x.serial === r.id), a = raw && analysis(raw), mm = m && machineRows().find(x => `m:${x.m.id}` === m.id);
  const ids = [r?.id, m?.id].filter(Boolean), findings = siteFindings().list.filter(f => ids.includes(f.subject) && f.open);
  const hot = hottest(a), place = f => partOf(f, { hot, machine: f.subject === m?.id ? c.machine.pic : null, at: c.machine?.pic });
  const items = ['action', 'review', 'approval', 'hand'].flatMap(k => box[k].filter(i => ids.includes(i.subject)).map(i => ({ ...i, list: k })));
  const itemFor = f => items.find(i => findFinding([f], i.id) === f) || null;
  const issues = findings.map(f => ({ f, item: itemFor(f), part: place(f), act: f.level === 'act' })).sort((p, q) => q.act - p.act || p.f.from - q.f.from);
  // What is urgent and no finding of the readings (a service, a rule someone wrote) is the whole robot's or machine's.
  for (const i of items) if (i.sev === 'crit' && !issues.some(x => x.item === i)) issues.push({ f: null, item: i, part: i.subject === m?.id ? (c.machine.pic === 'welder' ? 'welder' : 'machine') : 'robot', act: true });
  const cost = r ? costsOf([r]) : null;
  return { c, r, m, raw, a, mm, issues, cost, readings: robotReadings(a), worst: issues.find(x => x.act && (!x.item || x.item.list !== 'hand')) || null };
}

// The parts of the cell that are drawn, each with where it is, what it reads and what is wrong there.
function partsOf(d) {
  const art = CELL[d.c.scene], R = d.readings, mm = d.mm?.a, kind = d.mm?.m.machine.kind, out = [], learning = d.r && !d.a?.now;
  const add = (key, pt, name, value, more = {}) => { if (!art.pts[pt]) return; const mine = d.issues.filter(x => x.part === key); out.push({ key, pt, name, value, issue: mine[0] || null, issues: mine, ...more }); };
  // A problem on a part this picture doesn't have is shown on the nearest one it has.
  for (const x of d.issues) if (x.part === 'grip' && !art.pts.grip) x.part = art.pts.tool ? 'tool' : 'robot';
  const arm = !!d.r, sig = (SIGNALS[kind] || []).filter(s => mm?.now?.signals?.[s.key] != null), one = s => `${fmt(mm.now.signals[s.key], s.digits)}${s.unit === '%' ? '%' : ` ${s.unit}`}`;
  const sigMore = s => s && { unit: s.unit, digits: s.digits, normal: mm.base?.signals?.[s.key] ?? null, line: mm.daily[s.key]?.map(p => ({ t: p.x, v: p.y })) || [], what: s.label, says: `${s.label}: ${one(s)}${mm.base?.signals?.[s.key] ? `, ${signed(mm.now.signals[s.key] / mm.base.signals[s.key] - 1)}` : ''}.` };
  if (arm) JOINTS.forEach((name, j) => { const v = R[`j${j}`];
    add(`j${j}`, `j${j}`, name, v ? [v.c != null && `${num(v.c)} °C`, v.amps != null && `${fmt(v.amps, 1)} A`].filter(Boolean).join(', ') : learning ? 'Learning' : 'No reading', v && { unit: 'A', digits: 2, normal: v.normal, joint: j, what: `${name} current while moving`,
      says: [v.amps != null && `It drew ${fmt(v.amps, 2)} A while moving this week${v.rise != null ? `, ${signed(v.rise)}` : ''}.`, v.c != null && `The hottest it got was ${fmt(v.c, 1)} °C. Watch starts at 60 °C.`].filter(Boolean).join(' ') }); });
  if (arm) { const g = R.grip, vac = g?.vacuum != null;
    add('grip', 'grip', 'Gripper', g ? vac ? `Vacuum ${fmt(g.vacuum, 2)}` : `Grips in ${num(g.seconds * 1000)} ms` : learning ? 'Learning' : 'Not read', g ? { unit: vac ? '' : 'ms', digits: vac ? 2 : 0, normal: vac ? g.normalVacuum : g.normal * 1000, grip: vac ? 'vacuum' : 'grips', what: vac ? 'Vacuum when it picks' : 'Time to grip',
      says: vac ? `The vacuum at each pick was ${fmt(g.vacuum, 2)}${g.normalVacuum ? `, ${signed(g.vacuum / g.normalVacuum - 1)}` : ''}.` : `It closed on a part in ${num(g.seconds * 1000)} ms${g.normal ? `, ${signed(g.seconds / g.normal - 1)}` : ''}.` }
      : { says: learning ? '' : 'The robot sends no signal from this gripper. Wire its "gripped" output to the robot and Halberd times every grip.' }); }
  const spindle = sig.find(s => s.key === 'spindleLoad'), tooled = /^(mill|lathe|machine)$/.test(d.c.machine?.pic || '');
  const drift = R.cycle, pace = drift && `${fmt(drift.seconds, 1)} s a cycle${drift.rise != null ? `, ${signed(drift.rise)}` : ''}`;
  const cyc = drift && { unit: 's', digits: 1, normal: drift.normal, cycle: true, what: 'Time for one cycle' };
  if (tooled) add('tool', art.pts.spindle ? 'spindle' : 'machine', 'Cutting tool', spindle ? `${one(spindle)} load` : 'Not read', spindle ? sigMore(spindle) : { says: 'This machine sends no spindle load, so wear on the tool can\'t be seen.' });
  if (d.m) { const run = mm?.now?.share('running'), state_ = run == null ? 'Learning' : `Running ${pc(run)}`, s = tooled ? null : sig[0], sn = s && sigMore(s);
    const on = d.c.machine.pic === 'welder' ? 'welder' : 'machine', told = run == null ? '' : `It ran ${pc(run)} of the time it was switched on${mm.now.alarms.length ? `, with ${num(mm.now.alarms.length)} ${pl(mm.now.alarms.length, 'alarm', 'alarms')} this week` : ''}.`;
    add(on, art.pts[on] ? on : 'machine', d.c.robot ? { mill: 'CNC mill', lathe: 'CNC lathe', machine: 'CNC machine', welder: 'Power source' }[d.c.machine.pic] || 'Machine' : 'Machine', s ? one(s) : tooled && pace ? `${fmt(drift.seconds, 1)} s a cycle` : state_, s ? { ...sn, says: `${sn.says} ${told}` } : { ...(tooled && cyc), says: [tooled && pace && `Parts came off it every ${pace}.`, told].filter(Boolean).join(' ') }); }
  if (arm && d.c.scene === 'weld') add('tool', 'tool', 'Torch', 'Read at the power source', { says: 'Gas and wire are read at the power source behind the robot.' });
  if (arm && d.c.scene === 'deburr') add('tool', 'tool', 'Tool', 'Not read', { says: 'Nothing reads this spindle yet. Wear on it shows first as a rise in the wrist joints\' current.' });
  add('fixture', 'fixture', 'Fixture', 'Not read', { says: 'Nothing on the fixture sends a reading. A part that sits badly in it shows first as safety stops or a longer cycle.' });
  // The whole arm: its stops and its pace, where no one joint is the cause.
  if (arm && (d.issues.some(x => x.part === 'robot') || !tooled)) add('robot', 'j1', 'Whole robot', pace ? `${fmt(drift.seconds, 1)} s a cycle` : learning ? 'Learning' : d.r.status, { ...cyc, mid: 'j2', says: pace ? `One cycle took ${pace}.` : '' });
  return out;
}

// ---- The panel on the left ----------------------------------------------------------------------------------------------
const info = text => `<button type="button" class="clinfo" data-tip="${esc(text)}" aria-label="${esc(text)}">i</button>`;
function figures(d) {
  const row = (k, v, more, tip, big) => `<div class="clfig${big ? ' big' : ''}"><dt>${k}${tip ? info(tip) : ''}</dt><dd><b>${v}</b>${more ? `<span>${more}</span>` : ''}</dd></div>`;
  if (d.r) {
    const r = d.r, c = d.cost, p = c.per[0], back = c.yearlyCashSaving > 0 && c.invested ? c.yearlyCashSaving / c.invested : null, run = r.sched ? r.work / r.sched : null, lost = p ? r.idle / 60 * p.people * labourRate() : 0;
    const enough = r.sched > 0, young = d.a && !d.a.now;
    return `<dl class="clfigs">${row('Profit this week', enough ? eur(c.saving) : 'Not known yet', enough ? basis('estimated') : 'It is worked out from the first planned hours.', enough ? `The work its running hours stood in for, ${eur(c.labourEur)}, less what the robot cost over the week, ${eur(c.cost)}: its price over its life, upkeep and power. Your own prices go on Money.` : '', true)}
${row('Return', enough && !young && back != null ? `${pc(back)} a year` : 'Not known yet', enough && !young && back != null ? `Pays for itself in ${fmt(1 / back, 1)} years` : 'A year\'s figure needs a full week.', 'What it saves in a year at this week\'s pace, after running costs, against its price.')}
${row('Utilisation', pc(r.utilisation), run != null ? `Ran ${hrs(r.work)} this week` : '', 'The share of every hour of the week that it was running.')}
${row('Stopped time', enough ? hrs(r.idle) : 'Not known yet', enough ? `${lost >= 1 ? `About ${eur(lost)} of work not done` : 'No planned time lost'}${r.estop ? `, ${num(r.estop)} safety ${pl(r.estop, 'stop', 'stops')}` : ''}` : '', 'Planned time in which it was not running.')}</dl>`;
  }
  const n = d.mm?.a?.now; if (!n) return '<p class="muted small">Halberd is learning this machine\'s normal. Its figures show after three days of readings.</p>';
  const off = ['blocked', 'starved', 'alarm', 'idle'].reduce((t, k) => t + (n.states[k] || 0), 0);
  return `<dl class="clfigs">${row('Ran this week', hrs(n.states.running), '', 'Hours in which the machine said it was running.', true)}${row('Utilisation', pc(n.share('running')), 'of the time it was switched on')}${row('Stopped time', hrs(Math.max(off, n.onMinutes - n.states.running)), n.states.blocked + n.states.starved > 30 ? `${hrs(n.states.blocked + n.states.starved)} of it waiting for its neighbours` : '', 'Switched on, and not running.')}${row('Profit', 'Not known', 'Halberd has no price for this machine.')}</dl>`;
}
function actHtml(d) {
  const x = d.worst, others = d.issues.filter(i => i !== x), hand = d.issues.find(i => i.item?.list === 'hand');
  if (x) { const part = d.parts.find(p => p.key === x.part), w = worth(x, d);
    return `<button type="button" class="clact" data-part="${x.part}"><span class="clword">${mark('act')}Act now</span><b>${esc(x.f?.title || x.item.title)}</b><span>${esc(part?.name || (d.r ? 'Whole robot' : 'Machine'))}${w ? `. ${esc(w.short)}` : ''}</span><span class="clgo">See it in the cell</span></button>`; }
  const watch = others.filter(i => !i.act).length;
  return `<div class="clcalm"><b>${hand ? 'The repair is under way' : 'Nothing needs you here'}</b><p class="small muted">${hand ? esc(`${hand.f?.title || hand.item.title}. ${hand.item.owner ? `${hand.item.owner} has it.` : 'Halberd checks it once it is recorded.'}`)
    : watch ? `${H.words(watch, true)} ${pl(watch, 'reading', 'readings')} to keep an eye on, marked on the cell.` : d.r && !d.a?.now ? 'Halberd is still learning what normal looks like here.' : 'Every reading is at its normal.'}</p></div>`;
}
// What a problem puts at risk: the profit of a shift the cell stands still, by the same arithmetic as the panel (the work its running
// hours stand in for), at this week's pace. Beside it, what the finding's own record says of output, which is not profit.
function worth(x, d) {
  const p = d.cost?.per[0], f = x?.f, money = v => v.eur != null ? eur(v.eur) : `${num(v.parts)} parts`, e = f?.value?.estimated;
  const shift = p && d.r.sched ? 8 * Math.min(1, d.r.work / d.r.sched) * p.people * labourRate() : null;
  return shift >= 1 ? { shift: eur(shift), lost: e?.parts > 0 ? money(e) : null, output: f?.stake ? money(f.stake) : null, short: `${eur(shift)} of profit a shift at risk` } : null;
}

// The site's plan, small: an area a plate, a cell a mark you can press.
const spotOf = x => (x.c.robot || x.c.machine).spot || { x: 0 };
function planHtml(all, list, now) {
  const A = mapItems(all).layout.areas, x0 = Math.min(...A.map(a => a.x)), y0 = Math.min(...A.map(a => a.y)), w = Math.max(...A.map(a => a.x + a.w)) - x0, h = Math.max(...A.map(a => a.y + a.h)) - y0, at = (v, o, s) => `${((v - o) / s * 100).toFixed(2)}%`;
  return `<div class="clplan" data-theme="porcelain" style="aspect-ratio:${(w / h).toFixed(3)}" role="group" aria-label="Cells on the site's plan">${A.map(a => `<i style="left:${at(a.x, x0, w)};top:${at(a.y, y0, h)};width:${(a.w / w * 100).toFixed(2)}%;height:${(a.h / h * 100).toFixed(2)}%"><span>${esc(a.name || a.id)}</span></i>`).join('')}
${A.flatMap(a => { const here = list.filter(x => x.c.area === a.id).sort((p, q) => spotOf(p).x - spotOf(q).x), cols = Math.max(1, Math.min(here.length, Math.floor(a.w / w * 270 / 32))), rows = Math.ceil(here.length / cols);
    return here.map(({ c, act, near }, i) => { const say = `${c.name}${act ? ', act now' : near ? ', watch' : ''}`, in_ = Math.min(cols, here.length - Math.floor(i / cols) * cols);
      return `<button type="button" class="clspot${act ? ' act' : ''}" data-cell="${esc(c.key)}" style="left:${at(a.x + a.w * (i % cols + .5) / in_, x0, w)};top:${at(a.y + a.h * (.28 + .72 * (Math.floor(i / cols) + .5) / rows), y0, h)}"${c.key === now ? ' aria-current="true"' : ''} data-tip="${esc(say)}" aria-label="${esc(say)}">${mark(act ? 'act' : near ? 'watch' : 'none')}</button>`; }); }).join('')}</div>`;
}
const pickOf = () => { const p = state.data.demo ? document.getElementById('demoPick') : document.getElementById('sitePick'); return p?.options.length > 1 ? p : null; };

// ---- The stage ----------------------------------------------------------------------------------------------------------
// The floor under the cell, in the pictures' own projection (tools/floor-art/kit.py): one tile half a metre.
function floorSvg(art) {
  const q = .5, pad = .1, k = art.ppm / Math.sqrt(2 / 3), P = (x, y, z = 0) => [art.at[0] + (x + y) * k / Math.SQRT2, art.at[1] + (x - y) * k / Math.sqrt(6) - z * art.ppm];
  const [x0, y0, x1, y1] = [Math.floor((art.box[0] - pad) / q) * q, Math.floor((art.box[1] - pad) / q) * q, Math.ceil((art.box[2] + pad) / q) * q, Math.ceil((art.box[3] + pad) / q) * q], d = (...p) => `M${p.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L')}z`;
  let tiles = ''; for (let i = 0, x = x0; x < x1 - .01; x += q, i++) for (let j = 0, y = y0; y < y1 - .01; y += q, j++) if ((i + j) % 2) tiles += d(P(x, y), P(x + q, y), P(x + q, y + q), P(x, y + q));
  const z = -.09, c = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)], low = [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z)];
  const all = [...c, ...low], X = all.map(p => p[0]), Y = all.map(p => p[1]);
  return { box: [0, 0, art.w, Math.max(...Y, art.h)], x: [Math.min(...X), Math.max(...X)], svg: `<svg class="clfloor" width="${art.w}" height="${art.h}" viewBox="0 0 ${art.w} ${art.h}" aria-hidden="true"><path class="k1" d="${d(c[0], c[1], low[1], low[0])}"/><path class="k2" d="${d(c[1], c[2], low[2], low[1])}"/><path class="t0" d="${d(...c)}"/><path class="t1" d="${tiles}"/><path class="tb" d="${d(...c)}"/></svg>` };
}
function stageHtml(d) {
  const art = CELL[d.c.scene], word = p => p.issue ? p.issue.act ? `<em class="act">${mark('act')}Act now</em>` : `<em>${mark('watch')}Watch</em>` : '';
  return `<div class="clview" id="clView"><div class="clscene" id="clScene" style="width:${art.w}px;height:${art.h}px">${floorSvg(art).svg}<img class="clshut" width="${art.w}" height="${art.h}" src="${src(d.c.scene)}" alt="" decoding="async">${art.open ? `<img class="clopen" style="left:${art.open[0]}px;top:${art.open[1]}px;width:${art.open[2]}px;height:${art.open[3]}px" alt="" decoding="async">` : ''}</div>
<svg class="cllead" id="clLead" aria-hidden="true"></svg></div>
<div class="clcard" id="clCard" role="region" aria-label="Part" hidden></div>
<div class="cltags" id="clTags" role="group" aria-label="Parts of ${esc(d.c.name)}">${d.parts.map(p => `<button type="button" class="cltag${p.issue?.act ? ' act' : ''}" data-part="${p.key}" aria-expanded="false" aria-controls="clCard"><b>${esc(p.name)}</b><span>${esc(p.value)}</span>${word(p)}</button>`).join('')}</div>`;
}

// Where everything stands for the room there is: the picture in the middle with the names down both sides, or, once a part is
// open, the picture drawn up to that part beside its card. On a phone the names are a list under the picture.
function lay(d) {
  const v = $('#clView'), W = v.clientWidth, Hh = v.clientHeight, art = CELL[d.c.scene], { box: [bx0, by0, bx1, by1], x: [fx0, fx1] } = floorSvg(art), wide = W >= 680, side = wide ? 132 : 8, on = view.part && d.parts.find(p => p.key === view.part);
  const fit = Math.min((W - side * 2) / (bx1 - bx0), (Hh - 24) / (by1 - by0), (W - 16) / (fx1 - fx0), 1.25);
  let s = fit, ox = Math.min(W - 8 - fx1 * s, Math.max(8 - fx0 * s, W / 2 - (bx0 + bx1) / 2 * s)), oy = Hh / 2 - (by0 + by1) / 2 * s;
  const pts = on && art.openPts || art.pts, at = p => { const of = k => pts[k] || art.pts[k], [x, y] = of(p.pt), to = p.mid && of(p.mid) || [x, y]; return [ox + (x + to[0]) / 2 * s, oy + (y + to[1]) / 2 * s]; };
  if (on) { const [x, y] = pts[on.pt] || art.pts[on.pt], room = wide ? W - 372 : W; s = Math.min(fit * (/^j|grip|tool|robot/.test(on.key) ? 2.3 : 1.6), 2.6); ox = room / 2 - x * s; oy = Hh * .5 - y * s; }
  const scene = $('#clScene'); scene.style.transform = `translate(${ox.toFixed(1)}px,${oy.toFixed(1)}px) scale(${s.toFixed(4)})`;
  const lead = $('#clLead'), tags = [...$('#clTags').children], dot = ([x, y], p) => `<circle class="${p.issue?.act ? 'act' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${on === p ? 9 : p.issue?.act ? 5.5 : 3.5}"/>${on === p ? `<circle class="ring${p.issue?.act ? ' act' : ''}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="22"/>` : ''}`;
  lead.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
  if (on || !wide) { lead.innerHTML = d.parts.filter(p => on ? p === on : p.issue || /^(j|grip|tool|machine|welder)/.test(p.key)).map(p => dot(at(p), p)).join(''); tags.forEach(t => t.removeAttribute('style')); return; }
  // The robot's names on its side of the picture and the machine's on the other, or half and half where there is one of them, by
  // where the parts are; each side from top to bottom, so that no two lines cross.
  const P = d.parts.map((p, i) => ({ p, el: tags[i], xy: at(p), h: tags[i].offsetHeight })).sort((a, b) => a.xy[0] - b.xy[0]); let svg = '';
  const mine = x => /^(j\d|grip|robot)$/.test(x.p.key), mid = l => l.reduce((n, x) => n + x.xy[0], 0) / l.length, R = P.filter(mine), M = P.filter(x => !mine(x));
  const sides = d.r && d.m && R.length && M.length ? mid(R) < mid(M) ? [R, M] : [M, R] : [P.slice(0, Math.ceil(P.length / 2)), P.slice(Math.ceil(P.length / 2))];
  sides.forEach((side_, k) => {
    side_.sort((a, b) => a.xy[1] - b.xy[1]); const gap = 8, need = side_.reduce((n, x) => n + x.h + gap, -gap); let y = 0;
    const ys = side_.map(x => { const want = Math.max(y, x.xy[1] - x.h / 2); y = want + x.h + gap; return want; });
    // Names that push each other down are moved back up by what they are off by on average, so the lines fan out both ways.
    const off = ys.reduce((n, y_, i) => n + y_ + side_[i].h / 2 - side_[i].xy[1], 0) / ys.length, up = Math.min(off, ys[0] - 12); if (up > 0) ys.forEach((_, i) => { ys[i] -= up; });
    for (let i = side_.length - 1, max = Hh - 12; i >= 0; i--) { ys[i] = Math.min(ys[i], max - side_[i].h); max = ys[i] - gap; }
    if (need > Hh - 24) { let t = 12; side_.forEach((x, i) => { ys[i] = t; t += x.h + Math.max(2, (Hh - 24 - need) / side_.length + gap); }); }
    side_.forEach((x, i) => { x.el.style.cssText = `top:${ys[i].toFixed(1)}px;${k ? 'right' : 'left'}:12px`; x.el.classList.toggle('right', !!k);
      const ex = k ? W - 12 - x.el.offsetWidth : 12 + x.el.offsetWidth, ey = ys[i] + x.h / 2; svg += `<path class="${x.p.issue?.act ? 'act' : ''}" d="M${ex} ${ey.toFixed(1)}L${x.xy.map(n => n.toFixed(1)).join(' ')}"/>${dot(x.xy, x.p)}`; });
  });
  lead.innerHTML = svg;
}

// ---- One part, opened ------------------------------------------------------------------------------------------------------
function pointsOf(d, p) {
  if (p.line) return p.line;
  const h = d.raw?.hours; if (!h) return [];
  const med = a => { const s = (a || []).filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const pick = p.joint != null ? s => s.cycles?.length ? fromWire(s).meanCurrent[p.joint] : null : p.grip ? s => { const v = med(s[p.grip]); return v == null ? null : p.grip === 'grips' ? v * 1000 : v; } : p.cycle ? s => s.cycles?.length ? fromWire(s).cycleSeconds : null : null;
  return pick ? dailyOf(h, pick, state.site) : [];
}
// A part with nothing wrong: one point a day against its normal. The numbers are in the table beside it.
function lineHtml(d, p) {
  const P = pointsOf(d, p); if (P.length < 2) return '';
  const W = 320, Hh = 132, L = 4, R = 4, T = 22, B = 20, v = P.map(x => x.v), all = p.normal ? [...v, p.normal] : v, lo0 = Math.min(...all), hi0 = Math.max(...all), pad = (hi0 - lo0) * .15 || hi0 * .1 || 1, lo = lo0 - pad, hi = hi0 + pad;
  const x = t => L + (t - P[0].t) / (P.at(-1).t - P[0].t) * (W - L - R), y = q => T + (hi - q) / (hi - lo) * (Hh - T - B), say_ = q => `${fmt(q, p.digits)}${p.unit === '%' ? '%' : p.unit ? ` ${p.unit}` : ''}`, e = P.at(-1), ny = p.normal && y(p.normal);
  return `<h3>${esc(p.what)}, by day</h3><svg class="clline" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(`${p.what}: ${say_(P[0].v)} on ${local(P[0].t, { day: 'numeric', month: 'long' })}, ${say_(e.v)} on ${local(e.t, { day: 'numeric', month: 'long' })}`)}">${p.normal ? `<line class="tlim normal" x1="${L}" x2="${W - R}" y1="${ny.toFixed(1)}" y2="${ny.toFixed(1)}"/><text x="${L}" y="${(ny + (ny > Hh / 2 ? 14 : -6)).toFixed(1)}">Normal ${esc(say_(p.normal))}</text>` : ''}
<path class="lline c-a" d="M${P.map(q => `${x(q.t).toFixed(1)} ${y(q.v).toFixed(1)}`).join('L')}"/><circle class="tend" cx="${x(e.t).toFixed(1)}" cy="${y(e.v).toFixed(1)}" r="4"/><text class="b" text-anchor="end" x="${W - R}" y="${Math.max(12, y(e.v) - 10).toFixed(1)}">${esc(say_(e.v))}</text><text x="${L}" y="${Hh - 4}">${esc(local(P[0].t, { day: 'numeric', month: 'short' }))}</text><text text-anchor="end" x="${W - R}" y="${Hh - 4}">${esc(local(e.t, { day: 'numeric', month: 'short' }))}</text></svg>
<table class="vh"><caption>${esc(p.what)}</caption><tbody>${P.map(q => `<tr><td>${esc(local(q.t, { day: 'numeric', month: 'long' }))}</td><td>${esc(say_(q.v))}</td></tr>`).join('')}</tbody></table>`;
}
function traceOf(d, f) {
  const base = { now: dataEnd(), timezone: state.site.timezone };
  try { return f.kind === 'machine' ? d.mm && traceFor(f, { ...base, machine: d.mm.m }) : traceFor(f, { ...base, hours: d.raw.hours, base: d.a?.base, stories: storiesOf(f.subject), stopsSince: stopsSince() }); } catch { return null; }
}
// sure: what was just approved and is still being saved. The card says so at once and goes back if the save fails.
function cardHtml(d, p, sure = null) {
  const x = p.issue, f = x?.f, item = x?.item, w = worth(x, d), go = f?.steps?.approved, task = item?.task;
  const top = `<div class="clcardtop">${x ? `<span class="clword${x.act ? ' act' : ''}">${mark(x.act ? 'act' : 'watch')}${x.act ? 'Act now' : 'Watch'}</span>` : `<span class="clword">${/^(Not read|No reading|Read at)/.test(p.value) ? 'No reading here' : p.value === 'Learning' ? 'Learning its normal' : `${mark('ok')}At its normal`}</span>`}<button type="button" class="quiet" id="clClose">Close the cell</button></div><h2 id="clCardH" tabindex="-1">${esc(p.name)}</h2>`;
  if (!x) return `<div class="clread">${top}<p>${esc(p.says || 'Halberd is still learning what normal looks like here.')}</p>${lineHtml(d, p)}</div>`;
  const t = f && traceOf(d, f), c = t && traceChart(t, f, { width: 336, height: 176, timezone: state.site.timezone }), step = item ? nextStep(item, { href: item.href }) : null, other = p.issues.slice(1);
  const done = sure || (go || task ? `Approved by ${esc(go?.by || task?.by || 'you')}${(go?.owner || task?.owner) ? `. ${esc(go?.owner || task.owner)} has it` : ''}` : '');
  return `<div class="clread">${top}<p class="clwhat">${esc(f?.title || item.title)}</p><p class="small">${esc(String(f ? readingOf(f.fact, f) || f.evidence : item.fact || '').replace(/[.\s]+$/, ''))}${f ? `. Since ${esc(local(f.from, { weekday: 'long', day: 'numeric', month: 'long' }))}` : ''}.</p>
${c ? `<h3>The trend</h3><div class="cltrend">${t.form === 'line' ? c.svg + c.legend : c.legend + c.svg}<div class="vh">${c.table}</div></div>` : ''}
<h3>Profit at risk</h3>${w ? `<p class="clrisk"><b>${esc(w.shift)}</b> <span>for each 8 hour shift it stands still ${basis('estimated')}</span></p>${w.lost || w.output ? `<p class="small muted">${[w.lost && `It has cost ${esc(w.lost)} of output so far.`, w.output && `A stopped shift is ${esc(w.output)} of output not made.`].filter(Boolean).join(' ')}</p>` : ''}` : '<p class="small muted">Not worked out. Halberd has no price for what this machine makes.</p>'}</div>
<div class="clfix"><h3>${done ? 'The approved fix' : 'The fix'}</h3><p>${esc(item?.suggestion?.action || item?.next || f?.next || item?.fact || '')}</p>${done ? `<p class="cldone" role="status">${mark('ok')}<span>${done}.</span></p>` : ''}
${step ? `<div class="clgoes"${sure ? ' hidden' : ''}>${stepHtml(step, item.id)}</div>` : f ? `<a class="btn secondary" href="#/finding/${encodeURIComponent(f.id)}">Open the finding</a>` : ''}
${other.length ? `<p class="small muted">Also here: ${esc(other.map(o => o.f?.title || o.item.title).join(', '))}.</p>` : ''}</div>`;
}

// ---- What it earned, as bars --------------------------------------------------------------------------------------------------
const BY = [['shift', 'By shift', 'the last 7 days'], ['day', 'By day', 'the last 4 weeks'], ['week', 'By week', 'the last 6 weeks']];
function barSource(d) {
  const end = d.a?.end ?? d.mm?.a?.end ?? dataEnd();
  if (d.r) { const s = state.data.settings, p = d.cost.per[0], fig = p && { ...figuresOf(d.cost.table.arm, moneyFigs().robots?.[d.r.id]) };
    const o = { labour: labourRate(), eurPerKwh: +s.priceEurPerKwh || .28, hoursPerYear: (+s.hoursPerWeek || 80) * 50 };
    return { end, money: true, title: 'Profit', hours: (modelOf().hours.get(d.r.id) || []), value: h => profitOf(h, fig, o) }; }
  const hours = (d.mm?.m.hours || []).map(h => ({ t: Math.floor(Date.parse(h.periodFrom) / 36e5) * 3600, planned: h.summary ? Object.entries(h.summary.states || {}).reduce((n, [k, v]) => n + (k === 'off' ? 0 : v), 0) : 0, work: h.summary?.states?.running || 0, silent: !h.summary }));
  return { end, money: false, title: 'Running time', hours, value: h => h.work / 60 };
}
const nice = v => { if (!(v > 0)) return 0; const e = 10 ** Math.floor(Math.log10(v)), m = v / e; return (m <= 1 ? 1 : m <= 1.5 ? 1.5 : m <= 2 ? 2 : m <= 3 ? 3 : m <= 4 ? 4 : m <= 6 ? 6 : m <= 8 ? 8 : 10) * e; };
function barsInto(el, d) {
  const S = barSource(d), bars = barsOf(S.hours, view.by, { end: S.end, cfg: state.site, value: S.value }), noShift = state.site.noShifts, [, , span] = BY.find(b => b[0] === view.by);
  const seg = `<div class="seg" role="group" aria-label="What a bar is">${BY.map(([k, w]) => `<button type="button" data-by="${k}" aria-pressed="${k === view.by}">${k === 'shift' && noShift ? 'This week' : w}</button>`).join('')}</div>`, on = () => el.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { view.by = b.dataset.by; view.bar = null; barsInto(el, d); el.querySelector(`[data-by="${view.by}"]`).focus({ preventScroll: true }); });
  const val = v => S.money ? eur(v) : `${fmt(v, v < 10 ? 1 : 0)} h`;
  if (bars.filter(b => b.read).length < 2) { el.innerHTML = `<div class="clbhead"><h2>${S.title}</h2>${seg}</div><p class="muted">The bars start with the second ${view.by} of readings.</p>`; return on(); }
  const sum = totalOf(S.hours, view.by, { end: S.end, value: S.value }), live = bars.filter(b => b.due || b.ran), hi = nice(Math.max(...bars.map(b => b.value), 0)), lo = nice(-Math.min(...bars.map(b => b.value), 0)), all = hi + lo || 1, pct = v => `${(v / all * 100).toFixed(2)}%`;
  const name = b => view.by === 'week' ? `Week to ${local(b.to - 1, { day: 'numeric', month: 'long' })}` : `${local(b.from, { weekday: 'long', day: 'numeric', month: 'long' })}${b.shift && !noShift ? `, ${b.shift} shift` : view.by === 'shift' && !b.shift ? ', outside the shifts' : ''}`;
  const short = b => view.by === 'week' ? local(b.to - 1, { day: 'numeric', month: 'short' }) : local(Date.parse(`${b.day}T12:00:00Z`) / 1000, view.by === 'shift' ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' });
  const says = b => !b.read ? 'No readings came in.' : !b.due && !b.ran ? 'Nothing was planned.' : `${S.money ? b.value < 0 ? `It cost ${eur(-b.value)} more than it earned.` : `It earned ${eur(b.value)}.` : `It ran ${val(b.value)}.`}${S.money ? ` It ran ${hrs(b.ran)} of ${hrs(b.planned)} planned.` : ''}${b.part ? ' Part of this week came before the first reading.' : ''}`;
  const mean = live.length ? sum / live.length : 0, before = view.by === 'week' && bars.length > 2 && !bars.at(-2).part ? bars.at(-1).value - bars.at(-2).value : null, low = live.reduce((m, b) => b.value < m.value ? b : m, live[0]);
  let at = bars.findIndex(b => b.key === view.bar); if (at < 0) at = bars.length - 1;
  const stops = b => siteLog().filter(e => e.at >= b.from && e.at < b.to && e.subject && [d.r?.id, `robot:${d.r?.id}`].includes(e.subject) && e.kind !== 'comment').length;
  const ticks = [...new Set([hi, hi && !lo ? hi / 2 : 0, 0, -lo])], every = Math.ceil(bars.length / (innerWidth < 560 ? 5 : 9));
  el.innerHTML = `<div class="clbhead"><h2>${S.title} ${noShift && view.by === 'shift' ? 'by day' : BY.find(b => b[0] === view.by)[1].toLowerCase()}</h2>${seg}</div>
<p class="clsum"><b>${esc(val(sum))}</b> in ${span}${S.money ? ` ${basis('estimated')}` : ''}<span>${esc(`${val(mean)} a ${view.by === 'shift' && noShift ? 'day' : view.by} on average${before != null ? `. Last week was ${val(Math.abs(before))} ${before < 0 ? 'below' : 'above'} the one before` : ''}`)}.</span></p>
<div class="clbrow"><div class="clbchart"><div class="clbplot"><div class="clbgrid" aria-hidden="true">${ticks.map(t => `<span${t === 0 ? ' class="zero"' : ''} style="bottom:${pct(t + lo)}"><i>${esc(val(t))}</i></span>`).join('')}</div>
<div class="clbars" id="clBars" role="slider" tabindex="0" aria-label="${S.title}. Arrow keys choose a bar" aria-valuemin="1" aria-valuemax="${bars.length}">${bars.map(b => `<span>${b.read && b.value ? `<i class="${b.value < 0 ? 'neg' : ''}${b.part ? ' part' : ''}" style="${b.value < 0 ? `top:${pct(hi)}` : `bottom:${pct(lo)}`};height:${pct(Math.abs(b.value))}"></i>` : ''}</span>`).join('')}</div></div>
<div class="clbdays" aria-hidden="true">${bars.map((b, i) => `<span>${view.by === 'shift' ? bars[i - 1]?.day === b.day ? '' : `<i>${esc(short(b))}</i>` : (bars.length - 1 - i) % every ? '' : `<i>${esc(short(b))}</i>`}</span>`).join('')}</div></div><div class="clbsays" id="clSays" aria-live="off"></div></div>
<table class="vh"><caption>${S.title}</caption><thead><tr><th scope="col">When</th><th scope="col">${S.title}</th></tr></thead><tbody>${bars.map(b => `<tr><td>${esc(name(b))}</td><td>${esc(says(b))}</td></tr>`).join('')}</tbody></table>`;
  const box = el.querySelector('#clBars'), cols = [...box.children];
  const show = i => { at = Math.max(0, Math.min(bars.length - 1, i)); const b = bars[at], n = d.r ? stops(b) : 0; cols.forEach((c, k) => c.classList.toggle('on', k === at)); box.setAttribute('aria-valuenow', at + 1); box.setAttribute('aria-valuetext', `${name(b)}. ${says(b)}`);
    el.querySelector('#clSays').innerHTML = `<h3>${esc(name(b))}</h3><p>${esc(says(b))}</p>${n ? `<p class="small muted">${num(n)} ${pl(n, 'thing was', 'things were')} logged then. <a href="#/timeline">Open the timeline</a></p>` : ''}${low && b === low && live.length > 2 && b.value < mean ? `<p class="small muted">The lowest of these ${num(live.length)}.</p>` : ''}`; };
  const kept = () => { const i = bars.findIndex(b => b.key === view.bar); return i < 0 ? bars.length - 1 : i; }, keep = i => { show(i); view.bar = bars[at].key; }, under = e => { const r = box.getBoundingClientRect(); return Math.floor((e.clientX - r.left) / r.width * bars.length); };
  show(at); on();
  box.onpointermove = e => { if (e.pointerType !== 'mouse') { if (e.buttons) keep(under(e)); } else show(under(e)); };
  box.onpointerdown = e => keep(under(e)); box.onpointerleave = () => show(kept());
  box.onkeydown = e => { const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: bars.length - 1 }[e.key]; if (to == null) return; e.preventDefault(); keep(to); };
}

// The makers of the models some pictures are made from, named as their licence asks (tools/floor-art/README.md).
const LOADS = ['pallets, cartons and totes', /^(tend|pack|pallet|belt|rollers)/], BENCH = ['workbench', /^(arm|deburr|pack)$/], SETS = ['welding set', /^weld/], ROLLS = ['roller conveyor', /^rollers$/];
const aboutHtml = scene => { const used = [SETS, ROLLS, BENCH, LOADS].filter(([, re]) => re.test(scene)).map(([w]) => w), list = used.length > 1 ? `${used.slice(0, -1).join(', ')}, and ${used.at(-1)}` : used[0];
  return `<details class="fvabout small muted"><summary><span>A drawing of this kind of cell, not a live picture of yours.</span> <span class="fvlk">About this drawing</span></summary><p>Halberd chose it from your equipment list, and puts each reading on the part it was read from. What a cover hides is illustration.${list ? ` The ${list} are made from <a href="https://huggingface.co/datasets/nvidia/simready-assets">NVIDIA SimReady Assets</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>), repainted; Halberd modelled the rest.` : ''}</p></details>`; };

// ---- The page -------------------------------------------------------------------------------------------------------------------
let seen = null, busy = 0;
const addr = (key, part) => `#/cell/${encodeURIComponent(key)}${part ? `/${part}` : ''}`;
// How each cell stands. An item can be about no robot at all (a late order), so a cell with one of its two missing must not match it.
const levelsOf = (list, box) => list.map(c => { const ids = [c.robot?.id, c.machine?.id].filter(Boolean), has = k => box[k].filter(i => ids.includes(i.subject));
  return { c, act: has('action').some(i => i.sev === 'crit'), near: has('review').length > 0 }; });
export function modulePage(arg, sub) {
  const all = allRows(), list = cells(all), kit = siteInbox();
  if (!list.length) return emptyPage();
  const levels = levelsOf(list, kit);
  // With no cell named, the one that needs someone; else the first robot.
  const c = list.find(x => x.key === arg) || levels.find(x => x.act && x.c.robot)?.c || levels.find(x => x.act)?.c || list.find(x => x.robot) || list[0];
  draw(c, sub?.split('?')[0] || null, { all, list: levels, box: kit });
}
function emptyPage() {
  const art = CELL['tend-machine'];
  page(`<div class="clnone"><div><h1>Your first cell shows here</h1><p class="plead">Once a robot is connected, this page shows it with the machine it works at, each reading on its own part, and what it earns by the shift.</p><p><a class="btn" href="#/connect">Connect a robot</a></p></div><img width="${art.w}" height="${art.h}" src="${src('tend-machine')}" alt="A robot arm in front of a CNC machine" decoding="async"></div>`, 'cell', 'wide');
}
function draw(c, part, { all = allRows(), list = null, box = siteInbox() } = {}) {
  if (!list) { list = levelsOf(cells(all), box); c = list.find(x => x.c.key === c.key)?.c || c; }
  const d = read(c, all, box); d.parts = partsOf(d); view.part = d.parts.some(p => p.key === part) ? part : null;
  const row = d.r || d.m, beside = d.r && d.m, pick = pickOf(), sim = state.data.demo;
  page(`<div class="clpage"><aside class="clside" aria-label="This cell"><header><h1>${esc(c.name)}</h1><p class="small muted">${esc([d.r ? d.r.model : d.m.model, beside && d.m.name.replace(/^[^:]+: */, '').replace(/^([A-Z][a-z])/, x => x.toLowerCase())].filter(Boolean).join(' with '))}${c.area && !c.name.includes(c.area) ? `, ${esc(c.area)}` : ''}</p>${row.fresh ? freshHtml(row.fresh) : sim ? '<span class="prov simulated">Simulated</span>' : ''}</header>
${figures(d)}<div id="clAct">${actHtml(d)}</div>
<section class="clsite"><h2>Cells on this site</h2>${planHtml(all, list, c.key)}<p class="clwhere small"><b>${esc(c.name)}</b>${list.filter(x => x.act && x.c.key !== c.key).length ? `<span>${H.words(list.filter(x => x.act && x.c.key !== c.key).length, true)} other ${pl(list.filter(x => x.act && x.c.key !== c.key).length, 'cell needs', 'cells need')} action</span>` : ''}</p>
${pick ? `<label class="clpick">Site <select id="clPick">${[...pick.options].map(o => `<option value="${esc(o.value)}"${o.selected ? ' selected' : ''}>${esc(o.textContent)}</option>`).join('')}</select></label>` : ''}</section></aside>
<section class="clstage${row.fresh?.old ? ' old' : ''}" id="clStage" aria-label="${esc(c.name)}">${stageHtml(d)}</section>
<div class="clabout">${aboutHtml(c.scene)}</div>
<section class="clbox" id="clBox" aria-label="${d.r ? 'Profit' : 'Running time'}"></section></div>`, 'cell', 'wide clmain');
  wire(d);
}
// A picture is shown once it can be drawn whole. Until then the floor and the names already stand where they will be.
function shows(img, url) {
  if (url && img.getAttribute('src') !== url) img.src = url;
  const on = () => { img.classList.add('in'); shown.add(img.getAttribute('src')); };
  if (shown.has(img.getAttribute('src'))) return on();
  img.decode?.().then(on, () => { if (img.isConnected) img.classList.add('in'); });
}
function wire(d) {
  const stage = $('#clStage'), scene = d.c.scene, art = CELL[scene], openImg = stage.querySelector('.clopen'), ready = () => openImg && shows(openImg, src(scene, true));
  shows(stage.querySelector('.clshut'));
  const card = (sure = null) => { const p = d.parts.find(x => x.key === view.part), el = $('#clCard'); el.hidden = !p; if (!p) { el.innerHTML = ''; return; }
    el.innerHTML = cardHtml(d, p, sure); $('#clClose').onclick = () => open(null);
    el.querySelectorAll('button[data-next]').forEach(b => b.onclick = () => press(p, b)); };
  // The card's own buttons, as every page carries them out. What was approved is said the moment the question is answered.
  const press = async (p, b) => {
    const item = siteInbox(), it = ['action', 'review', 'approval', 'hand'].flatMap(k => item[k]).find(i => i.id === b.dataset.item) || null, mine = ++busy;
    const again = ifHere(() => { const k = view.part; draw(d.c, k); if (k) $('#clCardH')?.focus({ preventScroll: true }); });
    const got = await pressStep(it, b, again, { sure: x => { if (mine === busy && document.contains(b)) card(x.wrong ? 'Closed as no problem' : 'Approved by you'); } });
    if (!got && mine === busy && document.contains($('#clCard')) && view.part) card();
  };
  function open(key, { quiet = false } = {}) {
    const from = view.part; view.part = key; stage.classList.toggle('cut', !!key); if (key) ready();
    stage.querySelectorAll('.cltag').forEach(t => t.setAttribute('aria-expanded', String(t.dataset.part === key)));
    lay(d); card();
    if (quiet) return;
    history.replaceState(null, '', addr(d.c.key, key));
    if (key) { $('#clCardH').focus({ preventScroll: true }); if (stage.getBoundingClientRect().top < 0 || innerWidth < 900) stage.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    else if (from) stage.querySelector(`.cltag[data-part="${from}"]`)?.focus({ preventScroll: true });
  }
  document.querySelectorAll('#clAct [data-part], .cltag').forEach(b => { b.onclick = () => open(b.dataset.part); b.onpointerenter = ready; b.addEventListener('focus', ready); });
  stage.onkeydown = e => { if (e.key === 'Escape' && view.part) { e.stopPropagation(); open(null); } };
  // Another cell: the page is drawn from what is already here, so it changes at once, and Back goes to the one before.
  document.querySelectorAll('[data-cell]').forEach(b => { const c = cells(allRows()).find(x => x.key === b.dataset.cell), warm = () => { if (c && !shown.has(src(c.scene))) new Image().src = src(c.scene); };
    b.onpointerenter = warm; b.onclick = () => { if (!c || c.key === d.c.key) return; history.pushState(null, '', addr(c.key)); state.lastHash = location.hash; view.bar = null; draw(c, null); document.querySelector(`[data-cell="${CSS.escape(c.key)}"]`)?.focus({ preventScroll: true }); }; });
  const pick = $('#clPick'), own = pickOf(); if (pick && own) pick.onchange = () => { own.value = pick.value; own.dispatchEvent(new Event('change')); pick.value = own.value; };
  barsInto($('#clBox'), d);
  seen?.disconnect(); let w = 0; (seen = new ResizeObserver(([e]) => { const n = Math.round(e.contentRect.width); if (n && n !== w) { stage.classList.toggle('still', !w || Math.abs(n - w) > 0); w = n; if ($('#clView')) lay(d); requestAnimationFrame(() => stage.classList.remove('still')); } })).observe($('#clView'));
  open(view.part, { quiet: true });
  // The open picture comes once the page has settled, so the first press finds it there.
  if (openImg && !navigator.connection?.saveData) (window.requestIdleCallback || setTimeout)(() => { if (openImg.isConnected) ready(); });
}
