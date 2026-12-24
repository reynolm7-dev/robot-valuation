// app engine
// The reports: the pilot report at the end of a trial, the sheet of what was normal, the weekly note, and what each robot
// made of each program. They are written from what Halberd already has (the hourly summaries and the findings record,
// ledger.mjs), and no figure is worked out a second way. The printed ones are standalone pages, black on white.
// Pure: no I/O, and no price of Halberd anywhere.
import { totals, trialCount, nextOf, TRIAL_FINDINGS, SURE, STATES } from './ledger.mjs';
import { LIMITS, PRODUCING_DROP, JOINTS } from './rules.mjs';
import { programLog, weekStats, weekOnWeek } from './insights.mjs';

export const TRIAL_DAYS = 28;
// The app loads 42 days of hours. A cell off over a long weekend can leave the oldest one held a few days inside that, so
// from 38 days on the first days can't be trusted to be the trial's own.
const HOUR = 3600, DAY = 24 * HOUR, HELD = 38 * DAY;
const at = h => Date.parse(h.periodFrom) / 1000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));
const num = v => Math.round(v).toLocaleString('en-IE');
const euro = v => `€${num(v)}`;
const money2 = v => `€${(+v).toFixed(2)}`;
const pl = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const list = names => names.length < 2 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const dates = tz => ({
  day: t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'long', year: 'numeric' }),
  short: t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, day: 'numeric', month: 'short' }),
});

// Which days a pilot report covers. A real trial: the first four weeks from the first reading. The demo, and a site whose
// first days are no longer held, show the last four weeks and say so.
export function trialWindow({ first, now, demo = false }) {
  if (first == null) return { stage: 'none', first: null, from: null, to: null, day: 0, recent: false };
  const age = now - first, day = Math.max(1, Math.ceil(age / DAY));
  if (age > TRIAL_DAYS * DAY && (demo || age >= HELD)) return { stage: 'done', first, from: now - TRIAL_DAYS * DAY, to: now, day, recent: true };
  return { stage: age < 3 * DAY ? 'learning' : age < TRIAL_DAYS * DAY ? 'running' : 'done', first, from: first, to: Math.min(now, first + TRIAL_DAYS * DAY), day, recent: false };
}

// What was watched for one robot inside the window: how long, how much of it arrived, and what it did.
function watch(r, { from, to }, ppc) {
  const own = (r.hours || []).filter(h => h.summary?.samples && at(h) >= from - 1 && at(h) < to).sort((a, b) => at(a) - at(b));
  if (!own.length) return { id: r.id, name: r.name, model: r.model || '', first: null, last: null, days: 0, hours: 0, clockHours: 0, missing: 0, offlineMin: 0, poweredH: 0, producingH: 0, cycles: 0, parts: 0, stops: 0 };
  const first = at(own[0]), last = at(own.at(-1)) + HOUR, clockHours = Math.round((to - first) / HOUR);
  const sum = f => own.reduce((n, h) => n + f(h), 0), cycles = sum(h => h.summary.cycles?.length || 0);
  return { id: r.id, name: r.name, model: r.model || '', first, last, days: Math.round((to - first) / DAY), hours: own.length, clockHours, missing: Math.max(0, clockHours - own.length),
    offlineMin: Math.round(sum(h => h.agent?.offlineMinutes || 0)), poweredH: sum(h => (h.summary.poweredMinutes || 0) / 60), producingH: sum(h => (h.summary.productiveShare || 0) * (h.summary.poweredMinutes || 0) / 60),
    cycles, parts: cycles * ppc, stops: sum(h => h.summary.stops?.length || 0) };
}

const who = by => by === 'You' ? 'you' : by || 'someone';
function saidOf(f, D) {
  if (f.wrong) return `Not a problem: ${f.wrong.why || 'no reason written'} (${who(f.wrong.by)}, ${D.short(f.wrong.at)}).`;
  const c = f.steps.confirmed, agreed = c ? `${c.partly ? 'Partly right' : 'A real problem'} (${who(c.by)}, ${D.short(c.at)}).${c.note ? ` ${c.partly ? 'Also behind it' : 'What they found'}: ${c.note}` : ''}` : '';
  if (f.left) return `${agreed ? `${agreed} ` : ''}Left as it is: ${f.left.why} (${who(f.left.by)}, ${D.short(f.left.at)}).`;
  if (!agreed) return 'Nobody has said yet whether this is a real problem.';
  return f.same ? `${agreed} Marked as the same problem as another finding.` : agreed;
}
function repairedOf(f, D) {
  if (f.repairs.length) return f.repairs.map(r => `${r.what}${r.note ? `: ${r.note.replace(/\.$/, '')}` : ''} (${who(r.by)}, ${D.short(r.at)})`).join('. ') + '.';
  const a = f.steps.approved;
  return a ? `No repair is recorded. A repair was approved (${who(a.by)}, ${D.short(a.at)})${a.owner ? ` for ${a.owner}` : ''}.` : 'No repair is recorded.';
}
function heldOf(f) {
  const r = f.result;
  if (f.back) return 'Held at first, then the readings showed it again.';
  if (!r) return f.state === 'gone' ? 'The readings went back to normal with no repair recorded.' : f.seen ? 'Still showing in the readings.' : 'Nothing to check.';
  if (r.status === 'checking') return `Not known yet: ${pl(r.need, 'more running hour')} needed to check it.`;
  if (r.status === 'fixed') return `Held: ${r.ran ? `normal over the ${pl(r.ran, 'running hour')} checked after it` : 'back to normal'}.`;
  return r.status === 'better' ? 'Better, but the readings still show it.' : 'Did not hold: the readings still show it.';
}
// Each money or parts figure of one finding, with the sum behind it. The four kinds are never added to each other.
function worthOf(f, { eurPerPart, normal, D }) {
  const out = [], price = parts => eurPerPart > 0 ? ` ${num(parts)} × ${money2(eurPerPart)} a part = ${euro(parts * eurPerPart)}.` : '';
  const e = f.value.estimated;
  if (e?.parts > 0) out.push({ kind: 'estimated', parts: e.parts, eur: e.eur, how: (e.seconds != null
    ? `${pl(Math.round(e.seconds), 'second')} stopped, over a normal cycle of ${normal ? `${normal.toFixed(1)} s` : 'this robot'}, is ${pl(e.parts, 'part')} not made.`
    : `The hours it was flagged ran ${Math.round((e.slower || 0) * 100)}% slower than the normal ${normal ? `${normal.toFixed(1)} s ` : ''}a cycle, which is ${pl(e.parts, 'part')} not made.`) + price(e.parts) });
  const c = f.value.confirmed;
  if (c) out.push({ kind: 'confirmed', parts: null, eur: c.eur, how: `The factory's own figure: ${c.how} (${who(c.by)}, ${D.short(c.at)}).` });
  const v = f.value.verified;
  if (v) out.push({ kind: 'verified', parts: v.parts, eur: v.eur, how: `Parts for each producing hour after the repair against before it, over ${v.hours ? `${pl(v.hours, 'running hour')} after the repair` : 'the hours after the repair'}: ${pl(v.parts, 'part')} gained.` + price(v.parts) });
  const k = f.value.credited;
  if (k) out.push({ kind: 'credited', parts: null, eur: k.eur, how: `${Math.round(k.share * 100)}% of the verified ${euro(v.eur)}, the share the factory puts down to the finding (${who(k.by)}).` });
  return out;
}

// The pilot report as data. robots: [{ id, name, model, hours }]; findings: ledger()'s list; normal: { id: normal cycle seconds }.
export function pilotReport({ robots = [], findings = [], window, now, eurPerPart = null, partsPerCycle = 1, normal = {}, eventsFrom = null, timezone = 'Europe/Dublin' }) {
  const D = dates(timezone), ids = robots.map(r => r.id), { from, to } = window;
  const watched = window.stage === 'none' ? [] : robots.map(r => watch(r, window, partsPerCycle)).filter(w => w.hours);
  const mine = window.stage === 'none' ? [] : findings.filter(f => ids.includes(f.subject) && f.from < to && ((f.last ?? f.from) >= from || (window.recent && f.stored))).sort((a, b) => a.from - b.from);
  const count = trialCount(mine, ids), counted = new Set(count.findings.map(f => f.id));
  const entry = (f, i) => ({ n: i + 1, id: f.id, title: f.title, robot: f.name, state: f.state, stateLabel: STATES[f.state].label, began: f.from, found: f.found, fact: f.fact, sure: SURE[f.sure], evidence: f.evidence,
    why: f.why, next: f.next, said: saidOf(f, D), repaired: repairedOf(f, D), held: heldOf(f), worth: worthOf(f, { eurPerPart, normal: normal[f.subject], D }),
    times: count.findings.find(x => x.id === f.id)?.times || 1 });
  const found = mine.filter(f => counted.has(f.id)).map(entry);
  // Everything else: said to be no problem, the same problem again, or too little to count.
  const other = mine.filter(f => !counted.has(f.id)).map((f, i) => ({ ...entry(f, found.length + i),
    reason: f.wrong ? 'The factory says it is not a problem' : f.same || count.findings.some(x => x.subject === f.subject && x.check === f.check) ? 'The same problem again' : f.state === 'gone' && !f.steps.confirmed ? 'Back to normal before anyone agreed it was a problem' : 'Too few readings yet to count' }));
  const all = [...found, ...other].sort((a, b) => a.n - b.n);
  const worth = all.filter(x => x.state !== 'wrong').flatMap(x => x.worth.map(w => ({ ...w, n: x.n })));
  const T = totals(mine);

  // What was missed or wrong, as far as the record shows it.
  const missed = [], wrong = mine.filter(f => f.state === 'wrong'), still = mine.filter(f => f.state === 'still'), gone = mine.filter(f => f.state === 'gone' && !f.steps.confirmed);
  if (wrong.length) missed.push(`${cap(pl(wrong.length, 'finding was', 'findings were'))} not a problem, the factory says. ${wrong.length === 1 ? 'It is' : 'They are'} listed above with the reason.`);
  if (still.length) missed.push(`${cap(pl(still.length, 'repair', 'repairs'))} did not hold: ${list(still.map(f => `${f.name}, ${f.title.toLowerCase()}`))}.`);
  if (gone.length) missed.push(`${cap(pl(gone.length, 'change', 'changes'))} went back to normal before anyone agreed it was a problem.`);
  if (window.stage !== 'none') for (const x of robots) if (!watched.some(w => w.id === x.id)) missed.push(`No readings at all from ${x.name} in these weeks. Nothing is known about it.`);
  const silent = watched.filter(w => w.missing);
  if (silent.length) missed.push(`No readings for ${silent.map(w => `${num(w.missing)} of ${pl(w.clockHours, 'hour')} on ${w.name}`).join(', ')}. That is usual when a cell is switched off. If it was running then, a fault in those hours is not in this report.`);
  for (const w of watched) if (window.to - w.last > DAY) missed.push(`No readings from ${w.name} since ${D.day(w.last)}. Check that the monitor's computer is on and connected.`);
  for (const w of watched) if (w.offlineMin) missed.push(`${w.name}: the monitor could not reach the robot for ${pl(w.offlineMin, 'minute')}.`);
  // A stop's own readings are what show a shared sign, and the app holds them for a short while only.
  const since = Math.max(from ?? 0, eventsFrom ?? 0), older = since > from ? robots.reduce((n, r) => n + (r.hours || []).reduce((m, h) => m + (h.summary?.stops || []).filter(s => (s.at ?? at(h)) >= from && (s.at ?? at(h)) < since).length, 0), 0) : 0;
  if (older) missed.push(`${cap(pl(older, 'safety stop'))} before ${D.day(since)} could not be checked for a shared sign: the app no longer holds the readings around ${older === 1 ? 'it' : 'them'}. A repeated-stop finding from then shows here only if someone answered it.`);
  const stops = watched.reduce((n, w) => n + w.stops, 0) - older, inFindings = mine.reduce((n, f) => n + (f.stops?.filter(s => s.at >= since && s.at < to).length || 0), 0);
  if (stops > inFindings) missed.push(inFindings ? `${num(stops - inFindings)} of the ${num(stops)} safety stops recorded${older ? ' since then' : ''} are not part of any finding above.`
    : `${cap(pl(stops, 'safety stop'))}${older ? ' since then' : ''} ${stops === 1 ? 'was' : 'were'} recorded and made no finding, so none repeated often enough with the same sign.`);

  // What to do next: whatever each open finding asks, then what the trial itself asks.
  const next = [];
  for (const f of mine.filter(f => f.open && !f.same)) { const n = nextOf(f), i = all.find(x => x.id === f.id)?.n;
    if (n) next.push(`Finding ${i}, ${f.name}: ${n.text.charAt(0).toLowerCase()}${n.text.slice(1)}${n.who === 'them' ? ` (${n.owner || 'nobody named'}${n.due ? `, by ${D.short(Date.parse(`${n.due}T12:00:00Z`) / 1000)}` : ''})` : ''}. ${f.next}`); }
  const short = TRIAL_FINDINGS - found.length, left = TRIAL_DAYS - window.day;
  if (window.stage === 'learning') next.push('Leave the monitor running. Findings start once it has three days of this robot\'s normal.');
  else if (window.stage === 'running') next.push(`${left > 0 ? `${pl(left, 'day')} of the trial ${left === 1 ? 'is' : 'are'} left. ` : ''}Answer each new finding as it comes, so the week-four review has your view on every one.`);
  else if (window.stage === 'done') {
    if (short > 0) next.push(`The trial aims for at least ${TRIAL_FINDINGS} findings and has ${found.length}. Under the trial terms the same monitoring can continue free until there are three, if you wish.`);
    next.push('Decide whether to stop or go on. Nothing renews by itself: going on needs a written agreement.');
  }
  if (window.stage !== 'none' && !(eurPerPart > 0)) next.push('Say what a finished part is worth in Settings, and the parts figures will also show in euro.');

  const names = list(watched.map(w => w.name)), days = watched.length ? Math.round((to - Math.min(...watched.map(w => w.first))) / DAY) : 0;
  const confirmed = found.filter(x => mine.find(f => f.id === x.id).steps.confirmed).length, repaired = mine.filter(f => f.repairs.length).length, held = mine.filter(f => f.state === 'fixed').length;
  const span = window.stage === 'learning' ? pl(Math.max(1, Math.round((to - from) / HOUR)), 'hour') : pl(days, 'day');
  const headline = window.stage === 'none' ? 'No robot has sent data yet, so there is nothing to report.' : !watched.length ? 'No readings arrived in these weeks, so there is nothing to report.'
    : window.stage === 'learning' ? `Halberd has watched ${names} for ${span} and is still learning what is normal. It takes three days, and nothing can be called a problem before then.`
    : `Halberd watched ${names} for ${span} and ${window.stage === 'running' ? 'has ' : ''}found ${found.length ? `${pl(found.length, 'problem')} you can act on` : 'no problem you can act on'}${window.stage === 'running' ? ' so far' : ''}. ` +
      (found.length ? `${confirmed === found.length ? (confirmed === 1 ? 'The factory has confirmed it' : 'The factory has confirmed all of them') : confirmed ? `The factory has confirmed ${confirmed} of them` : 'The factory has confirmed none yet'}; ${repaired ? `${pl(repaired, 'repair is', 'repairs are')} recorded and ${held ? `${held} ${held === 1 ? 'has' : 'have'} held` : 'none has been shown to hold yet'}` : 'no repair is recorded'}.` : 'Either nothing moved far enough from its normal, or what did was not clear enough to count.');
  return { window, watched, found, other, worth, totals: T, missed, next, headline, needed: TRIAL_FINDINGS, eurPerPart };
}

// ---- The printed pages ------------------------------------------------------------------------------------------------
const CSS = `body{margin:0;background:#fff;color:#000;font:14px/1.42 'Source Sans 3','Segoe UI',Arial,sans-serif;font-variant-numeric:lining-nums tabular-nums}
main{max-width:800px;margin:0 auto;padding:24px 16px}h1{font:600 30px/1.1 'Cormorant Garamond',Georgia,serif;margin:0 0 4px}
h2{font:600 20px/1.2 'Cormorant Garamond',Georgia,serif;border-bottom:1.5px solid #000;margin:18px 0 8px;padding-bottom:2px;break-after:avoid}
h3{font:700 14px/1.35 'Source Sans 3',Arial,sans-serif;margin:12px 0 2px;break-after:avoid}p{margin:6px 0}.lead{font-size:16px;margin:10px 0}.muted{color:#333}.small{font-size:12px}
table{width:100%;border-collapse:collapse;margin:4px 0}th,td{border-bottom:1px solid #999;padding:4px 8px 4px 0;text-align:left;vertical-align:top}th{font-weight:600;font-size:12px}
thead{display:table-header-group}tr{break-inside:avoid}.n{text-align:right;white-space:nowrap}.kv th{width:128px}.kv tr:last-child>*{border-bottom:0}.block{break-inside:avoid}
ul{margin:4px 0;padding-left:18px}li{margin:3px 0;break-inside:avoid}.write{border-bottom:1px solid #777;height:30px}.sign{display:grid;grid-template-columns:2fr 2fr 1fr;gap:20px;margin-top:8px}.sign div{border-bottom:1px solid #000;height:38px;font-size:12px}
.wrap{overflow-x:auto}footer{margin-top:18px;font-size:12px;color:#333;border-top:1px solid #999;padding-top:6px}
@page{size:A4;margin:12mm}@media print{body{font-size:12px;line-height:1.32}main{padding:0;max-width:none}.wrap{overflow:visible}h1{font-size:26px}h2{font-size:17px;margin:12px 0 5px}h3{font-size:12.5px;margin:8px 0 1px}.lead{font-size:13.5px;margin:6px 0}p{margin:4px 0}th,td{padding:2px 8px 2px 0}.kv th{width:104px}li{margin:1px 0}.write{height:24px}footer{margin-top:10px}.small,th,.sign div{font-size:11px}}
@media screen and (max-width:560px){.kv th{width:92px}.sign{grid-template-columns:1fr}table.stack thead{display:none}table.stack tr,table.stack td{display:block;border:0;padding:1px 0;text-align:left}table.stack tr{border-bottom:1px solid #999;padding:6px 0}table.stack td[data-l]:before{content:attr(data-l) ": ";font-weight:600}}`;
const doc = (title, body) => `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body><main>${body}</main></body></html>`;
const table = (heads, rows, cls = '') => `<div class="wrap"><table class="stack${cls ? ` ${cls}` : ''}"><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td data-l="${heads[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const sign = whom => `<div class="sign"><div>Name, ${whom}</div><div>Signature</div><div>Date</div></div>`;
const simulated = m => m.demo ? ' Example from the demo factory: all of its data is simulated.' : '';
const SAID = { estimated: 'Estimated loss', confirmed: 'Confirmed by the factory', verified: 'Verified after a repair', credited: 'Credited to the finding' };
const DETAIL = 8;

const sameRobot = r => { const names = [...r.found, ...r.other].filter(x => x.state !== 'wrong' && x.worth.some(w => w.kind === 'estimated')).map(x => x.robot); return new Set(names).size < names.length; };
const block = x => `<section class="block"><h3>${x.n}. ${esc(x.title)} · ${esc(x.robot)}</h3><table class="kv"><tbody>
<tr><th scope="row">Seen</th><td>Began ${esc(x.beganText)}. ${esc(x.fact)}${x.fact && !/\.$/.test(x.fact) ? '.' : ''} <span class="muted">${esc(x.sure)}: ${esc(x.evidence.charAt(0).toLowerCase() + x.evidence.slice(1))}.${x.times > 1 ? ` It opened ${x.times} times and counts once.` : ''}</span></td></tr>
<tr><th scope="row">Why it matters</th><td>${esc(x.why)}</td></tr>
<tr><th scope="row">The factory said</th><td>${esc(x.said)}</td></tr>
<tr><th scope="row">Repair</th><td>${esc(x.repaired)}</td></tr>
<tr><th scope="row">Did it hold</th><td>${esc(x.held)}</td></tr>
<tr><th scope="row">Next step</th><td>${esc(x.next)}</td></tr></tbody></table></section>`;

// m: { site, timezone, demo, made (unix s) }
export function renderPilot(r, m) {
  const D = dates(m.timezone), W = r.window, when = x => ({ ...x, beganText: D.day(x.began) });
  const period = W.from == null ? '' : `${D.day(W.from)} to ${D.day(Math.max(W.from, W.to - 1))}`;
  const note = !r.watched.length ? '' : W.recent ? ` This counts from ${D.day(W.from)}, the last four weeks. Earlier days are not in the figures, and a problem that ended before then is here only where someone answered it.` : W.stage === 'done' ? ' The first four weeks.' : ` An interim report: day ${W.day} of ${TRIAL_DAYS}.`;
  let body = `<h1>Pilot report</h1>
<p><b>${esc(m.site)}</b>${period && r.watched.length ? `, ${esc(period)}.` : '.'}${esc(note)}${m.made ? ` Made on ${esc(D.day(m.made))}.` : ''}${simulated(m)}</p>
<p class="lead">${esc(r.headline)}</p>`;
  if (!r.watched.length) return doc(`Pilot report, ${m.site}`, body);
  body += `<h2>What was watched</h2>
${table(['Robot', 'Watched', 'Hours with readings', 'Switched on', 'Program running', 'Parts made', 'Safety stops'], r.watched.map(w => [`${esc(w.name)}${w.model && !w.name.includes(w.model) ? `<br><span class="small muted">${esc(w.model)}</span>` : ''}`,
    `${esc(D.short(w.first))} to ${esc(D.short(w.last - 1))}`, `${num(w.hours)} of ${num(w.clockHours)}`, pl(Math.round(w.poweredH), 'hour'), pl(Math.round(w.producingH), 'hour'), num(w.parts), num(w.stops)]))}
<p class="small muted">Halberd only reads the robot: it sends no command and changes nothing on it. Each check compares the robot with its own first three days. A part is a cycle counted, times the parts a cycle.</p>`;

  body += `<h2>What was found</h2>`;
  if (W.stage === 'learning') body += '<p>Nothing yet. Findings start after the first three days.</p>';
  else {
    body += `<p>The trial aims for at least ${r.needed} findings you can act on. ${r.found.length ? `There ${r.found.length === 1 ? 'is' : 'are'} ${r.found.length}.` : 'There are none.'}</p>`;
    body += r.found.slice(0, DETAIL).map(x => block(when(x))).join('');
    const rest = r.found.slice(DETAIL);
    if (rest.length) body += `<h3>Further findings</h3>${table(['Finding', 'Robot', 'Where it stands'], rest.map(x => [`${x.n}. ${esc(x.title)}`, esc(x.robot), esc(x.stateLabel)]))}`;
    if (r.other.length) body += `<h3>Seen, but not counted</h3>${table(['Seen', 'Robot', 'Why it is not counted', 'The factory said'], r.other.map(x => [`${x.n}. ${esc(x.title)}, ${esc(D.short(x.began))}`, esc(x.robot), esc(x.reason), esc(x.said)]))}`;

    body += `<h2>What it was worth</h2>`;
    if (!r.worth.length) body += '<p>No figure can be put on anything yet: nothing was measured as lost or gained, and the factory has entered no figure of its own.</p>';
    else {
      body += `${table(['Finding', 'Kind', 'Figure', 'How it is worked out'], r.worth.map(w => [num(w.n), SAID[w.kind], `<span class="n">${w.eur != null && (w.eur > 0 || w.kind !== 'estimated') ? euro(w.eur) : pl(w.parts, 'part')}</span>`, esc(w.how)]))}`;
      const T = r.totals, sums = Object.keys(SAID).filter(k => T[k].n > 1).map(k => `${SAID[k].toLowerCase()}, ${T[k].eur != null ? euro(T[k].eur) : pl(T[k].parts, 'part')}`);
      body += `<p class="small muted">The four kinds measure different things and are never added together.${sums.length ? ` Each kind on its own: ${esc(sums.join('; '))}.` : ''}${sameRobot(r) ? ' Two findings flagged in the same hours can count the same lost parts, so treat the estimated total as an upper guide.' : ''}${r.eurPerPart > 0 ? '' : ' No value of a part is set, so losses are in parts.'}</p>`;
    }
  }
  body += `<h2>What was missed or wrong</h2>${r.missed.length ? `<ul>${r.missed.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>Nothing on record: no finding was marked wrong, no repair failed and no hour of readings is missing.</p>'}
<div class="block"><p>Halberd sees only what the robot reports. A problem in the machine, the parts or around the cell may not show in it. Write here anything that stopped work and is not in this report.</p><div class="write"></div><div class="write"></div></div>
<h2>What to do next</h2>${r.next.length ? `<ul>${r.next.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>Nothing is open.</p>'}
<div class="block"><h2>Week-four review</h2>${sign('for the factory')}</div>
<footer>Made by Halberd from the robot's hourly summaries, its stop records and what your team recorded. It is not an engineering inspection or a safety certificate, and it does not guarantee that a robot will not fail.</footer>`;
  return doc(`Pilot report, ${m.site}`, body);
}

// ---- What was normal ----------------------------------------------------------------------------------------------------
// The normal the monitor compares a robot with, from analyseRobot()'s baseline, for a person to agree and sign.
export function normalSheet({ name, hours = [], analysis: a, cut = false }) {
  if (!a || (a.now == null && !a.base) || Date.parse(a.latest?.periodTo || a.latest?.periodFrom) / 1000 < a.baseEnd) {
    const had = hours.filter(h => h.summary?.samples), first = had.length ? Math.min(...had.map(at)) : null, last = had.length ? Math.max(...had.map(at)) + HOUR : null;
    return { name, learned: false, hoursLeft: first == null ? 3 * 24 : Math.max(1, Math.round((first + 3 * DAY - last) / HOUR)), rows: [] };
  }
  const b = a.base, rows = [], mid = x => { const s = [...x].sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const row = (check, normal, watch, act) => rows.push({ check, normal, watch, act });
  const up = (v, [w, x], d, unit) => [`${(v * (1 + w)).toFixed(d)} ${unit} or more`, `${(v * (1 + x)).toFixed(d)} ${unit} or more`];
  if (b.cycleSeconds) row('Cycle time', `${b.cycleSeconds.toFixed(1)} s`, ...up(b.cycleSeconds, LIMITS.cycleTimeRise, 1, 's'));
  if (b.productiveShare != null) row('Time producing, of time switched on', `${Math.round(b.productiveShare * 100)}%`,
    `under ${Math.round(Math.min(LIMITS.productiveShare[0], b.productiveShare - PRODUCING_DROP) * 100)}%`, `under ${Math.round(LIMITS.productiveShare[1] * 100)}%`);
  JOINTS.forEach((j, i) => { const v = b.meanCurrent?.[i]; if (v != null && v >= 0.05) row(`${j} joint current while moving`, `${v.toFixed(2)} A`, ...up(v, LIMITS.currentRise, 2, 'A')); });
  const hot = Math.max(...b.maxTemperature);
  if (Number.isFinite(hot)) row('Hottest joint', `${hot.toFixed(0)} °C`, `${LIMITS.temperatureC[0]} °C or more, the same for every robot`, `${LIMITS.temperatureC[1]} °C or more`);
  if (b.grips?.length) { const g = mid(b.grips) * 1000; row('Grip time', `${g.toFixed(0)} ms`, ...up(g, LIMITS.gripTimeRise, 0, 'ms')); }
  if (b.vacuum?.length) { const v = mid(b.vacuum); row('Vacuum at pick', v.toFixed(2), `${(v * (1 - LIMITS.vacuumDrop[0])).toFixed(2)} or less`, `${(v * (1 - LIMITS.vacuumDrop[1])).toFixed(2)} or less`); }
  row('Safety stops', pl(b.stops.length, 'stop'), `${LIMITS.stopsPerHour[0]} an hour switched on, the same for every robot`, `${LIMITS.stopsPerHour[1]} an hour`);
  const programs = [...new Set(hours.filter(h => at(h) < a.baseEnd).map(h => h.programs?.loaded).filter(Boolean))];
  return { name, learned: true, cut: cut && a.first < Math.max(...hours.map(at)) - HELD, from: a.first, to: a.baseEnd, cycles: b.cycles.length, producingH: b.productiveShare * b.poweredMinutes / 60, payload: b.payloadKg, programs, rows };
}
export function renderNormal(sheets, m) {
  const D = dates(m.timezone);
  const one = s => `<section class="block"><h2>${esc(s.name)}</h2>${!s.learned ? `<p>Not learned yet: about ${pl(s.hoursLeft, 'more hour')} of readings needed.</p>`
    : `<p>From ${esc(D.day(s.from))} to ${esc(D.day(s.to - 1))}: ${pl(s.cycles, 'cycle')} in ${pl(Math.round(s.producingH), 'hour')} with the program running.${s.cut ? ' The app holds 42 days of readings, so these are the oldest three days it still holds, not the robot\'s first.' : ''}${s.programs.length ? ` Program: ${esc(list(s.programs))}.` : ''}${s.payload != null ? ` Payload set to ${s.payload} kg.` : ''}</p>
${table(['Check', 'Normal', 'Watch from', 'Act now from'], s.rows.map(r => [esc(r.check), esc(r.normal), esc(r.watch), esc(r.act)]))}
<p>Were these an ordinary few days? If not, say what was different:</p><div class="write"></div><p><b>Agreed as this robot's normal</b></p>${sign('for the factory')}`}</section>`;
  return doc(`What was normal, ${m.site}`, `<h1>What was normal</h1>
<p><b>${esc(m.site)}</b>.${m.made ? ` Made on ${esc(D.day(m.made))}.` : ''}${simulated(m)}</p>
<p class="lead">Halberd compares each robot with its own first three days of readings. These are the figures. If those days were not ordinary, the comparison is wrong from the start, so please check and sign.</p>
${sheets.length ? sheets.map(one).join('') : '<p>No robot has sent data yet.</p>'}
<footer>Made by Halberd from the robot's hourly summaries. Watch and Act now are the limits Halberd's checks use.</footer>`);
}

// ---- The weekly note ----------------------------------------------------------------------------------------------------
// A week in a few lines, with the text someone can copy into their own email. Halberd sends nothing.
export function weeklyNote({ findings = [], robots = [], now, site, timezone = 'Europe/Dublin', demo = false }) {
  const D = dates(timezone), since = now - 7 * DAY, ids = robots.map(r => r.id), mine = findings.filter(f => ids.includes(f.subject));
  const improved = [], worse = [];
  for (const f of mine) if (f.state === 'fixed' && f.steps.checked?.at >= since) improved.push({ text: `${f.name}: ${f.title.toLowerCase()} was repaired, and the repair held.`, id: f.id });
    else if (f.state === 'gone' && f.last >= since) improved.push({ text: `${f.name}: ${f.title.toLowerCase()} went back to normal, with no repair recorded.`, id: f.id });
  for (const r of robots) {
    const w = weekOnWeek(weekStats(r.hours, { end: now, partsPerCycle: r.partsPerCycle || 1 }));
    for (const x of w?.rows || []) if (x.size >= 1 && x.better != null) (x.better ? improved : worse).push({ text: `${r.name}: ${x.label.toLowerCase()} ${x.fmt(x.now)}, against ${x.fmt(x.last)} the week before.` });
  }
  const decide = mine.filter(f => f.open && !f.same && nextOf(f)?.who === 'you').map(f => ({ text: `${f.name}: ${f.title.toLowerCase()}. ${nextOf(f).text}.`, what: `${f.name}: ${f.title.toLowerCase()}.`, step: nextOf(f).text, id: f.id }));
  const waiting = mine.filter(f => f.open && f.state === 'approved').map(f => ({ text: `${f.name}: ${f.title.toLowerCase()}. A repair is approved and not yet recorded as done.`, id: f.id }));
  const worth = [];
  const measured = mine.filter(f => f.value.verified && f.steps.checked?.at >= since), said = mine.filter(f => f.value.confirmed?.at >= since);
  for (const f of measured) worth.push(`Verified: ${f.value.verified.eur != null ? euro(f.value.verified.eur) : pl(f.value.verified.parts, 'part')} gained after the repair on ${f.name}.`);
  for (const f of said) worth.push(`Confirmed by your team: ${euro(f.value.confirmed.eur)} on ${f.name} (${f.value.confirmed.how}).`);
  if (!worth.length) worth.push('Nothing was measured or confirmed this week.');
  for (const f of mine.filter(f => f.open && f.value.estimated?.parts > 0)) worth.push(`Estimated, not measured: ${f.value.estimated.eur != null ? euro(f.value.estimated.eur) : pl(f.value.estimated.parts, 'part')} lost on ${f.name} since ${D.short(f.from)}.`);
  const few = !robots.some(r => r.hours.some(h => at(h) < since)), heard = robots.some(r => r.hours.some(h => at(h) >= since && h.summary?.samples));
  const silent = robots.flatMap(r => { const last = Math.max(...r.hours.filter(h => h.summary?.samples).map(at)) + HOUR;
    return !Number.isFinite(last) ? [`No readings from ${r.name} yet.`] : now - last > DAY ? [`No readings from ${r.name} since ${D.day(last)}.`] : []; });
  const part = (title, rows, none) => `${title}\n${rows.length ? rows.map(x => `- ${x.text ?? x}`).join('\n') : none}`;
  const none = !heard ? 'No readings this week, so nothing can be compared.' : few ? 'There is no earlier week to compare with yet.' : 'Nothing moved far enough to report.';
  const subject = `${site}: week to ${D.day(now - 1)}`;
  const text = [`${subject}${demo ? ' (simulated demo data)' : ''}`,
    ...(silent.length ? [part('No readings', silent)] : []),
    part('Needs a decision', decide, 'Nothing needs a decision.'),
    ...(waiting.length ? [part('Waiting for a repair', waiting)] : []),
    part('What improved', improved, none),
    ...(worse.length ? [part('What got worse', worse)] : []),
    part('What it was worth', worth)].join('\n\n');
  return { improved, worse, decide, waiting, worth, none, silent, subject, text };
}

// ---- Products compared --------------------------------------------------------------------------------------------------
// What each robot made of each program it had loaded: the program is how the robot knows what it is making.
export function productRows(robots, { from, to, ppc = 1 }) {
  const out = [];
  for (const r of robots) {
    const by = new Map();
    for (const run of programLog(r.hours.filter(h => at(h) >= from && at(h) < to))) {
      if (!run.name) continue;
      const x = by.get(run.name) || { robot: r.name, id: r.id, product: run.name, hours: 0, cycles: 0, cycleS: 0, producing: 0, stops: 0 };
      x.hours += run.hours; x.cycles += run.cycles; x.cycleS += (run.meanCycle || 0) * run.cycles; x.producing += (run.producingShare || 0) * run.hours; x.stops += run.stops; by.set(run.name, x);
    }
    for (const x of by.values()) out.push({ robot: x.robot, id: x.id, product: x.product, hours: Math.round(x.hours), parts: x.cycles * ppc, cycle: x.cycles ? Math.round(x.cycleS / x.cycles * 10) / 10 : null,
      perHour: x.hours ? x.cycles * ppc / x.hours : null, producing: x.hours ? x.producing / x.hours : null, stops: x.stops });
  }
  return out.sort((a, b) => a.robot.localeCompare(b.robot) || b.parts - a.parts || a.product.localeCompare(b.product));
}
