// The figures on the public pages, worked out from the demo factory by the product's own code (monitor/), so nothing is
// typed by hand and a page can't claim something the product doesn't say. Pure functions, no files and no network.
//   briefing()      the home page's example briefing: parts made, hours lost, unusual readings and three jobs
//   cellStops()     Cell 3's repeated stops on the home page: what the elbow drew in the seconds before each one
//   gripStory()     one gripper on Cell 1 over four weeks: slowing down, repaired, checked, and slowing again
//   chartHtml(), tableHtml()   that story as the chart on How it works, and as a table
//   checksHtml()    what Halberd checks and when it speaks up, from the limits in monitor/rules.mjs
//   sampleReport()  the demo factory's weekly report for Cell 2, ready for the site's frame
// Everything here is simulated data, and every page that shows it says so.
import { demoSite } from '../monitor/demo-site.mjs';
import { analyseRobot, byRobot, weeklyReport } from '../monitor/analyse.mjs';
import { siteSettings } from '../monitor/shifts.mjs';
import { buildModel, feedHours } from '../monitor/model.mjs';
import { economics } from '../monitor/economics.mjs';
import { anomalies } from '../monitor/anomaly.mjs';
import { insights } from '../monitor/intel.mjs';
import { jobProgress, partsBetween } from '../monitor/business.mjs';
import { orderBook, pace } from '../monitor/schedule.mjs';
import { checkFix, fixLabel } from '../monitor/fixes.mjs';
import { LIMITS } from '../monitor/rules.mjs';
import { repeatedStops, stopStory } from '../monitor/stops.mjs';
import { textFor } from '../monitor/steps.mjs';
import { esc } from './compose-site.mjs';

// The examples end on fixed days, so a page reads the same on every build and the tests can check the story it tells.
// (The demo itself always ends now, and so does the sample report.)
export const MONDAY = Date.UTC(2026, 11, 7, 5) / 1000;    // Monday 7 December 2026, an hour before the early shift
export const FRIDAY = Date.UTC(2026, 11, 4, 22) / 1000;   // Friday 4 December 2026, the end of the late shift

const HOUR = 3600, DAY = 86400, WEEK = 7 * DAY;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };
const n0 = v => Math.round(Math.abs(v)).toLocaleString('en-IE');
const signed = v => `${Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : ''}${n0(v)}`;
const pct = v => `${Math.round(v * 100)}%`;

function factory(now) {
  const data = demoSite(now ? { now } : {}), site = siteSettings(data.settings), robots = byRobot(data.hours, data.events);
  return { data, site, robots };
}

// The time in the factory's time zone: which day of the week and hour, and when that day and week began.
function clock(timeZone) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  const local = t => { const p = Object.fromEntries(f.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value])); return { day: DAYS.indexOf(p.weekday), name: p.weekday, h: +p.hour, m: +p.minute, time: `${p.hour}:${p.minute}` }; };
  // Midnight before t. On the two days a year the clocks change, the first try lands an hour out and is put right.
  const dayStart = t => { const at = x => { const l = local(x); return x - l.h * HOUR - l.m * 60 - (x % 60); }; const d = at(t), l = local(d); return l.h === 0 ? d : l.h > 12 ? d + (24 - l.h) * HOUR : at(d); };
  const weekStart = t => dayStart(dayStart(t) - local(t).day * DAY + 12 * HOUR);
  return { local, dayStart, weekStart };
}

// ---- The example briefing ----------------------------------------------------------------------------------------
// What the demo's Agent page shows on a Monday morning: output against the week before, units lost to faults and
// waiting, unusual readings, and the first three jobs waiting for a decision (jobSuggestions in site/app/work-page.js).
export function briefing(now = MONDAY) {
  const { data, site, robots } = factory(now), M = buildModel({ data, robots, site }), feed = feedHours(M), end = M.site.end;
  // The rows the app works from (armRows in site/app/command.js), with only what the briefing needs.
  const rows = robots.map(r => {
    const a = analyseRobot({ hours: r.hours, events: r.events, site }), hrs = (M.hours.get(r.serial) || []).filter(h => h.t >= a.start && h.t < a.end);
    const sum = f => hrs.reduce((n, h) => n + f(h), 0), sched = sum(h => h.planned), done = a.now.cycles.length;
    const level = ['act', 'watch'].find(l => a.findings.some(f => f.level === l)) || 'ok';
    return { id: r.serial, name: data.settings.robots[r.serial].name, kind: 'arm', sched, work: sum(h => h.work || 0), idle: Math.max(0, sched - sum(h => h.planned ? h.work || 0 : 0)),
      done, parts: done * (site.partsPerCycle || 1), findings: a.findings, level };
  });
  const opts = { now: end, partsPerCycle: site.partsPerCycle || 1, cfg: site };
  const jobs = (data.settings.jobs || []).map(job => { const r = robots.find(x => x.serial === job.robot); return { job, r, p: jobProgress(job, r.hours, opts) }; });
  const orders = { rows: orderBook(jobs, { now: end, paceOf: r => pace(r.hours, opts) }).S.rows, now: end };
  const found = insights({ rows, lines: [], period: 'in the last 7 days', orders, tz: site.timezone }).map(i => ({ title: i.title, text: i.action, act: i.kind === 'maintenance' }));
  const watch = rows.flatMap(r => r.findings.filter(f => f.level === 'watch').map(f => ({ title: `${r.name}: ${f.check.toLowerCase()}`, text: f.detail, act: false })));
  const grip = rows.flatMap(r => r.findings).find(f => f.check === 'Grip time');
  const made = (a, b) => partsBetween(robots.at(-1).hours, a, b, opts.partsPerCycle);
  return { gain: signed(made(end - WEEK, end) - made(end - 2 * WEEK, end - WEEK)), lost: n0(economics(rows, { days: 7 }).lostMin / 60), odd: n0(anomalies(feed, clock(site.timezone).dayStart).list.length),
    jobs: [...found, ...watch.slice(0, Math.max(0, 3 - found.length))].slice(0, 3), gripRise: grip.detail.match(/\+(\d+%)/)[1] };
}
// "Cell 1: lathe tending: grip time" reads better on a printed slip as "Cell 1, lathe tending: grip time".
const slipTitle = t => /: .*: /.test(t) ? t.replace(': ', ', ') : t.replace(/^(Cell \d+): /, '$1, ');
export const jobsHtml = b => b.jobs.map(j => `<li${j.act ? ' class="act"' : ''}><span class="hm-box" aria-hidden="true"></span><div><strong>${esc(slipTitle(j.title))}</strong><p>${esc(j.text)}</p></div><em>Approve task</em></li>`).join('\n');

// ---- Cell 3's stops ----------------------------------------------------------------------------------------------
// The home page tells one problem: the same joint's current jumps before every stop of the week. Halberd's own check finds
// the cause; this draws the readings it found it in. The build stops if the demo no longer tells that story.
const CELL3 = '20225300417', BEFORE = 10;   // seconds drawn before each stop
const COUNT = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export function cellStops(now = MONDAY) {
  const { data, site, robots } = factory(now), { local } = clock(site.timezone), r = robots.find(x => x.serial === CELL3);
  const a = analyseRobot({ hours: r.hours, events: r.events, site }), finding = a.findings.find(f => f.check === 'Safety stops');
  const week = r.events.filter(e => e.at >= a.start && e.at < a.end).map(e => ({ e, ...stopStory(e) })), found = repeatedStops(week);
  if (finding.level !== 'act' || finding.cause?.joint !== 'Elbow' || !found || found.stops.length !== week.length) throw new Error('The home page says the elbow current jumped before every one of Cell 3\'s stops, and the demo no longer does');
  const stops = found.stops.map(s => {
    const points = s.e.samples.filter(x => x.timestamp >= s.at - BEFORE && x.timestamp < s.at).map(x => ({ t: x.timestamp - s.at, amps: Math.abs(x.actual_current[2]) }));
    const normal = median(s.e.samples.filter(x => x.timestamp < s.at - 2).map(x => Math.abs(x.actual_current[2]))), peak = Math.max(...points.map(p => p.amps)), l = local(s.at);
    return { points, normal, peak, when: `${l.name} ${l.time}` };
  });
  const words = textFor('Safety stops', { cause: finding.cause });
  return { stops, count: COUNT[stops.length], title: words.title, next: words.next, why: words.why, name: data.settings.robots[CELL3].name };
}
// One row for each stop, all on one scale and ending at the same moment, so the eye does the comparing.
export function stopsHtml(s) {
  const top = Math.max(...s.stops.map(x => x.peak)) * 1.08, r = v => Math.round(v * 10) / 10, x = t => r((t + BEFORE) / BEFORE * 1000), y = a => r((1 - a / top) * 100);
  return `<ol class="hm-stops">\n${s.stops.map(c => `<li><b>${c.when}</b><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path class="base" d="M0 ${y(c.normal)}H1000"/><path class="amps" d="${c.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)} ${y(p.amps)}`).join('')}"/></svg><span>Up to ${c.peak.toFixed(1)} A, from ${c.normal.toFixed(1)} A</span></li>`).join('\n')}\n</ol>`;
}

// ---- One gripper, four weeks -------------------------------------------------------------------------------------
const STORY = { serial: '20235300101', from: 180, to: 400 };   // Cell 1, and the chart's scale in milliseconds
const HOLD = 6;   // a level counts on the chart once it holds for this many running hours, so one odd hour starts nothing
const LEVEL = { ok: 'Normal', watch: 'Watch', act: 'Act now' };

export function gripStory(now = FRIDAY) {
  const { data, site, robots } = factory(now), { local, dayStart, weekStart } = clock(site.timezone);
  const r = robots.find(x => x.serial === STORY.serial), base = analyseRobot({ hours: r.hours, events: r.events, site }).base;
  const normal = median(base.grips) * 1000, [watch, act] = LIMITS.gripTimeRise.map(x => normal * (1 + x));
  const thisWeek = weekStart(now - 1), from = weekStart(thisWeek - 3 * WEEK + 12 * HOUR), to = weekStart(thisWeek + WEEK + 12 * HOUR);
  const levelOf = ms => ms >= act ? 'act' : ms >= watch ? 'watch' : 'ok';
  const points = r.hours.filter(h => h.summary?.grips?.length).map(h => ({ t: Date.parse(h.periodFrom) / 1000, ms: median(h.summary.grips) * 1000 })).filter(p => p.t >= from && p.t < to).sort((a, b) => a.t - b.t);
  // The first reading from `since` that reaches a level and stays there.
  const reaches = (level, since) => points.find((p, i) => p.t >= since && points.length >= i + HOLD && points.slice(i, i + HOLD).every(q => q.ms >= level));
  const when = t => { const l = local(t), w = Math.floor((dayStart(t) + 12 * HOUR - from) / WEEK) + 1; return { ...l, week: w, text: `Week ${w}, ${l.name}` }; };
  const fix = data.fixes.find(f => f.serial === STORY.serial && f.checks.includes('Grip time')), checked = checkFix(r.hours, fix);
  const repaired = points.find(p => p.t >= fix.at), proved = points.filter(p => p.t < checked.to).at(-1);
  const events = [reaches(watch, from), reaches(act, from), repaired, proved, reaches(watch, checked.to)];
  if (events.some(e => !e) || events.some((e, i) => i && e.t <= events[i - 1].t)) throw new Error('The gripper story on How it works no longer runs notice, act, repair, check, return');
  return { from, to, points, normal, watch, act, levelOf, when, events, fix, checked, dayStart, name: data.settings.robots[STORY.serial].name };
}

// The words the page puts around the chart: {{grip.…}} in site/how-it-works/index.html.
export function gripWords(s) {
  const ms = v => Math.round(v).toString(), [notice, act, repair, proof, back] = s.events.map(e => ({ ...s.when(e.t), ms: ms(e.ms) }));
  const again = s.points.filter(p => p.t > s.checked.to), over = again.find((p, i) => again.length >= i + HOLD && again.slice(i, i + HOLD).every(q => q.ms >= s.act));
  const end = s.points.at(-1), at = s.when(end.t);
  return { name: s.name, normal: ms(s.normal), watch: ms(s.watch), act: ms(s.act), watchRise: pct(LIMITS.gripTimeRise[0]), actRise: pct(LIMITS.gripTimeRise[1]),
    notice, over: act, repair, proof, back, after: ms(median(s.points.filter(p => p.t >= s.fix.at && p.t < s.checked.to).map(p => p.ms))),
    ran: s.checked.ran, verdict: fixLabel(s.checked), hours: s.fix.labourH, parts: `€${s.fix.partsEur}`, daysAhead: over ? Math.round((over.t - s.events[4].t) / DAY) : 0,
    last: { ms: ms(end.ms), when: `${at.text} ${at.time}`, level: LEVEL[s.levelOf(end.ms)], key: s.levelOf(end.ms) } };
}

// The chart: one line, one scale, three labelled levels. The drawing stretches to the page's width and the words are HTML
// on top, so they stay the same size on a phone. site/assets/chart.js shows the reading for any hour: its range input is
// how a keyboard or a screen reader moves along the line, and stays hidden without the script.
export function chartHtml(s) {
  const x = t => (t - s.from) / (s.to - s.from) * 100, y = ms => (STORY.to - ms) / (STORY.to - STORY.from) * 100, r = v => Math.round(v * 100) / 100;
  // The line breaks where the cell stood still, instead of drawing a slope across the weekend.
  let d = '', last = null;
  for (const p of s.points) { d += `${last != null && p.t - last <= 3 * HOUR ? 'L' : 'M'}${r(x(p.t) * 10)} ${r(y(p.ms) * 3)}`; last = p.t; }
  const levels = [['act', 'Act now', s.act], ['watch', 'Watch', s.watch], ['ok', 'Normal', s.normal]];
  const above = [true, true, false, false, true];   // which side of the line each number sits, clear of the line itself
  const hours = s.points.map(p => { const w = s.when(p.t); return [r(x(p.t)), r(y(p.ms)), Math.round(p.ms), `${w.text} ${w.time}`, s.levelOf(p.ms)]; });
  const [, , ms, when, level] = hours.at(-1);
  return `<div class="plot" id="gripPlot">
  <svg viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
    <path class="weeks" d="${[0, 1, 2, 3, 4].map(k => `M${k * 250} 0V300`).join('')}"/>
    ${levels.map(([k, , v]) => `<path class="lv ${k}" d="M0 ${r(y(v) * 3)}H1000"/>`).join('')}
  </svg>
  <svg class="run" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true"><path class="reading" d="${d}"/></svg>
  ${levels.map(([k, word, v]) => `<span class="lab ${k}" style="top:${r(y(v))}%"><i class="lvl ${k}"></i>${word} ${Math.round(v)} ms</span>`).join('\n  ')}
  ${s.events.map((e, i) => `<span class="ev ${above[i] ? 'up' : 'down'}" style="--x:${r(x(e.t))};left:${r(x(e.t))}%;top:${r(y(e.ms))}%" aria-hidden="true"><b>${i + 1}</b></span>`).join('\n  ')}
  <span class="cursor" hidden></span>
  <input type="range" id="gripHour" min="0" max="${hours.length - 1}" value="${hours.length - 1}" aria-label="Hour on the chart" aria-valuetext="${when}: ${ms} ms, ${LEVEL[level]}" hidden><span class="ring"></span>
</div>
<ol class="weekRow" aria-hidden="true">${[1, 2, 3, 4].map(k => `<li>Week ${k}</li>`).join('')}</ol>
<script type="application/json" id="gripHours">${JSON.stringify(hours)}</script>`;
}

// The same readings as a table, one row a day.
export function tableHtml(s) {
  const days = new Map();
  for (const p of s.points) { const d = s.dayStart(p.t); if (!days.has(d)) days.set(d, []); days.get(d).push(p.ms); }
  const row = ([d, v]) => { const ms = median(v), l = s.levelOf(ms); return `<tr><th scope="row">${s.when(d + 12 * HOUR).text}</th><td>${Math.round(ms)} ms</td><td><span class="lvl ${l}">${LEVEL[l]}</span></td></tr>`; };
  return `<table class="tbl"><thead><tr><th scope="col">Day</th><th scope="col">Grip time, middle reading</th><th scope="col">Level</th></tr></thead><tbody>${[...days].map(row).join('')}</tbody></table>`;
}

// ---- What Halberd checks -----------------------------------------------------------------------------------------
// One row for each limit in monitor/rules.mjs, in the order a reader cares about. A limit without a row fails the tests.
export const CHECKS = [
  { key: 'cycleTimeRise', name: 'Cycle time', what: 'How long a cycle takes', say: v => `${pct(v)} slower` },
  { key: 'gripTimeRise', name: 'Grip time', what: 'From the grip signal to the gripped signal', say: v => `${pct(v)} slower` },
  { key: 'vacuumDrop', name: 'Vacuum at pick', what: 'The vacuum at the moment of gripping', say: v => `${pct(v)} lower` },
  { key: 'currentRise', name: 'Joint current', what: 'What each joint draws while it moves', say: v => `${pct(v)} higher` },
  { key: 'temperatureC', name: 'Joint temperature', what: 'The hottest reading of any joint', say: v => `${v} °C` },
  { key: 'stopsPerHour', name: 'Safety stops', what: 'How often it stops, and whether the same cause keeps coming back', say: v => `${v} an hour` },
  { key: 'productiveShare', name: 'Time producing', what: 'Share of switched-on time the program ran. On Watch only when it is also lower than in the robot\'s first days', say: v => `Under ${pct(v)}` },
];
export const checksHtml = () => `<table class="tbl stack checks"><thead><tr><th scope="col">Check</th><th scope="col">What it reads</th><th scope="col"><span class="lvl watch">Watch</span></th><th scope="col"><span class="lvl act">Act now</span></th></tr></thead><tbody>
${CHECKS.map(c => `<tr><th scope="row">${c.name}</th><td>${c.what}</td>${LIMITS[c.key].map((v, i) => `<td data-label="${i ? 'Act now' : 'Watch'}">${c.say(v)}</td>`).join('')}</tr>`).join('\n')}
</tbody></table>`;

// ---- The sample report -------------------------------------------------------------------------------------------
// Cell 2's weekly report (a shoulder joint wearing, a spare to order), made by the same code as every real report. The
// site's frame replaces the report's own page: its colours come from the brand tokens and its rules apply only inside
// .report. Returns { css, html }.
export function sampleReport() {
  const { data, site, robots } = factory(), r = robots.find(x => x.serial === '20235300102');
  const page = weeklyReport({ hours: r.hours, events: r.events, site });
  const style = page.match(/<style>([\s\S]*?)<\/style>/)?.[1], html = page.match(/<main>([\s\S]*?)<\/main>/)?.[1];
  if (!style || !html) throw new Error('The weekly report no longer has the <style> and <main> the sample page takes from it');
  return { css: reportCss(style), html };
}
// The report's own names for its colours, as the brand's tokens.
const REPORT_TOKENS = '--muted:var(--ink-muted); --rule:var(--hairline); --strong:var(--rule-strong); --flag:var(--flagged); --ok:var(--verified); --band:var(--surface-sunken); --track:var(--surface-sunken)';
export function reportCss(style) {
  const css = style.replace(/\/\*[\s\S]*?\*\//g, '');
  // Rules at the top level: "selector { … }" with balanced braces, so @media and @page stay whole.
  const rules = []; let depth = 0, start = 0;
  for (let i = 0; i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && !--depth) { rules.push(css.slice(start, i + 1).trim()); start = i + 1; } }
  const page = rules.filter(x => x.startsWith('@page')), rest = rules.filter(x => !x.startsWith('@page') && !/^:root|prefers-color-scheme/.test(x));
  const own = rest.filter(x => !/^main\s*\{/.test(x)).map(x => x.replace(/(^|[\s{}]):root[^{]*\{[^}]*\}/g, '$1').replace(/(^|[\s{}])main\s*\{[^}]*\}/g, '$1').replace(/(^|[\s{}])body(?=\s*\{)/g, '$1&'));
  // The report marks a level with a character; on the site it is the brand's shape, from .lvl in site.css.
  return `${page.join('\n')}\n.report { ${REPORT_TOKENS}; max-width:820px }\n.report {\n${own.join('\n')}\n.lvl i { display:none }\nh1, h2 { max-width:none }\n}\n`;
}
