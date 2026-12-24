// app engine
// Quality: inspection results read from a file and kept, the record by order, rework, certificates, holds, drift in measured
// sizes and the trace from a batch of material to an order. Pure: the page passes the records in. Reading the CSV files and
// linking rejects to robot readings is parts.mjs, as on the Parts page: there is no second reader.
//   inspection       { order, part, at, good, scrap, rework, mended, reasons: [{ why, n }], batch, key, links }
//                    good includes what came good after rework (mended); rework is what still waits to be put right.
//   hold             { about: 'order:<id>' or 'batch:<name>', why, open, clearedBy, clearedWhy, clearedAt, heldBy, heldAt }
//   certificate      { name, covers, until: 'YYYY-MM-DD' }
//   inspection-plan  { name, part, every (parts), aim, low, high, unit, ahead (parts) }
//   measure          { plan, order, readings: [{ at, value }] }
import { parseCsv, traceParts, qualityLink } from './parts.mjs';

const plural = (n, one, many = `${one}s`) => n === 1 ? one : many;
const num = n => Math.round(n).toLocaleString('en-IE');

// ---- Reading a file ------------------------------------------------------------------------------------------------------
const RESULT = [[/^(pass|ok|good|yes)$/i, 'pass'], [/^(fail|reject|ng|no|scrap)$/i, 'fail'], [/^rework$/i, 'rework']];
// quality: part_id, result, and optionally reason, batch, order. partsText (optional) and hours match the results to the readings.
export function readResults(qualityText, { partsText = null, hours = [] } = {}) {
  const raw = parseCsv(qualityText), problems = [], byId = new Map();
  if (!raw.length) throw new Error('The file has no results under its first row.');
  if (!('part_id' in raw[0]) || !('result' in raw[0])) throw new Error('The first row needs the columns part_id and result.');
  raw.forEach((r, i) => {
    const row = i + 2, result = RESULT.find(([re]) => re.test(r.result))?.[1];
    if (!r.part_id) return problems.push(`Row ${row}: no part_id, so it was left out.`);
    if (!result) return problems.push(`Row ${row}: "${r.result}" isn't pass, fail or rework, so it was left out.`);
    if (byId.has(r.part_id)) problems.push(`Row ${row}: ${r.part_id} is in the file twice. Its last result is used.`);
    byId.set(r.part_id, { part_id: r.part_id, result, reason: r.reason || '', batch: r.batch || '', order: r.order || '' });
  });
  const rows = [...byId.values()];
  if (!rows.length) throw new Error(`No row could be read. ${problems[0] || ''}`);
  let traced = [], links = [];
  if (partsText) {
    const good = parseCsv(partsText).filter((r, i) => {
      const ok = r.part_id && !Number.isNaN(Date.parse(r.start)) && !Number.isNaN(Date.parse(r.end));
      if (!ok) problems.push(`Parts log row ${i + 2}: it needs a part_id, a start and an end, so it was left out.`);
      return ok;
    });
    if (!good.length) throw new Error('No row of the parts log could be read. It needs the columns part_id, cell, start and end.');
    traced = traceParts(good, hours).filter(t => byId.has(t.part));
    // Rework failed the first time, so it counts as a reject when looking for what goes with rejects.
    const seen = traced.filter(t => t.cycles);
    const q = qualityLink(seen, rows.map(r => ({ part_id: r.part_id, result: r.result === 'pass' ? 'pass' : 'fail', reason: r.reason })));
    links = q.flagged.slice(0, 2).map(f => linkText(f, q));
  }
  return { rows, problems, links, matched: traced.filter(t => t.cycles).length, ends: new Map(traced.map(t => [t.part, t.end])) };
}
// qualityLink's finding with the counts behind it: a side with fewer than 20 parts is never given as a percentage.
function linkText(f, q) {
  const side = Math.round(f.n / f.rate), rest = Math.max(0, q.parts - side), other = Math.round(f.other * rest);
  const say = (bad, of) => of < 20 ? `${num(bad)} of ${num(of)}` : `${Math.round(bad / of * 100)}% (${num(bad)} of ${num(of)})`;
  return `${say(f.n, side)} rejected when ${f.signal} was ${f.side} ${f.cut.toFixed(f.unit === 'A' ? 2 : 1)} ${f.unit}, against ${say(other, rest)} otherwise.`;
}

// A short mark of a file's content, so reading the same file a second time can be said.
export const fileKey = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return `${s.length}-${(h >>> 0).toString(36)}`; };
// The order a row names: its id, its name or its order reference ("1042" or "Order 1042"). null when none or several do.
function orderNamed(jobs, text) {
  const t = text.trim().toLowerCase(), hit = jobs.filter(j => [j.id, j.name, j.customer, String(j.customer || '').replace(/^order\s+/i, '')].some(x => String(x || '').toLowerCase() === t));
  return hit.length === 1 ? hit[0] : null;
}
// One inspection record for each order and batch in the file. order: the one rows that name none belong to.
export function inspectionsFrom(read, { jobs, order = null, batch = '', at, key = '' }) {
  const problems = [...read.problems], groups = new Map(), chosen = jobs.find(j => j.id === order);
  for (const r of read.rows) {
    const job = r.order ? orderNamed(jobs, r.order) : chosen;
    if (!job) { problems.push(r.order ? `${r.part_id}: no order "${r.order}" on the list, or more than one, so it was left out.` : `${r.part_id}: no order named and none chosen, so it was left out.`); continue; }
    const b = r.batch || batch.trim(), k = `${job.id}\n${b}`;
    if (!groups.has(k)) groups.set(k, { job, batch: b, rows: [] });
    groups.get(k).rows.push(r);
  }
  const records = [...groups.values()].map(({ job, batch: b, rows }) => {
    const ends = rows.map(r => read.ends?.get(r.part_id)).filter(Boolean), of = x => rows.filter(r => r.result === x).length;
    return { order: job.id, part: job.part || job.name, at: ends.length ? Math.floor(Math.max(...ends)) : at, good: of('pass'), scrap: of('fail'), rework: of('rework'),
      reasons: tallyReasons(rows.filter(r => r.result !== 'pass').map(r => ({ why: r.reason || 'No reason given', n: 1 }))), batch: b, key,
      ...(read.links?.length && { links: read.links, matched: read.matched }) };
  });
  return { records, problems };
}
const tallyReasons = list => [...list.reduce((m, r) => m.set(r.why, (m.get(r.why) || 0) + r.n), new Map())].map(([why, n]) => ({ why, n })).sort((a, b) => b.n - a.n || a.why.localeCompare(b.why));

// ---- The record of an order ------------------------------------------------------------------------------------------------
export function record(inspections, order) {
  const list = inspections.filter(x => x.order === order).sort((a, b) => b.at - a.at), sum = k => list.reduce((n, x) => n + (+x[k] || 0), 0);
  const good = sum('good'), scrap = sum('scrap'), rework = sum('rework');
  return { list, good, scrap, rework, mended: sum('mended'), checked: good + scrap + rework, reasons: tallyReasons(list.flatMap(x => x.reasons || [])),
    batches: [...new Set(list.map(x => x.batch).filter(Boolean))] };
}
// Always how many were checked out of how many made. Under 20 checked, the counts and no percentage.
export function passText({ good, checked }, made = null) {
  const of = made == null ? '' : ` of ${num(made)} made`;
  if (!checked) return made === 0 ? 'None made yet' : `None checked${of}`;
  const counts = `${num(good)} ${checked < 20 ? 'good ' : ''}of ${num(checked)} checked${of && `,${of}`}`;
  return checked < 20 ? counts : `${Math.floor(good / checked * 100)}% good: ${counts}`;
}
// Parts put right: they come good or they are scrapped.
export function mend(rec, { good = 0, scrap = 0 }) {
  const g = Math.max(0, Math.round(+good || 0)), s = Math.max(0, Math.round(+scrap || 0)), waiting = +rec.rework || 0;
  if (!g && !s) throw new Error('Say how many came good or were scrapped.');
  if (g + s > waiting) throw new Error(`Only ${waiting} ${plural(waiting, 'part was', 'parts were')} waiting for rework.`);
  return { ...rec, good: (+rec.good || 0) + g, scrap: (+rec.scrap || 0) + s, rework: waiting - g - s, mended: (+rec.mended || 0) + g };
}

// ---- Certificates ---------------------------------------------------------------------------------------------------------
const dayNumber = iso => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86400000);
// The same day a calendar month before, or that month's last day.
const monthBefore = iso => { const [y, m, d] = iso.split('-').map(Number), last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m - 2, Math.min(d, last))).toISOString().slice(0, 10); };
export function certState(cert, today) {
  const days = dayNumber(cert.until) - dayNumber(today);
  return { state: days < 0 ? 'expired' : today >= monthBefore(cert.until) ? 'soon' : 'ok', days };
}

// ---- Holds: a note for people. It stops nothing by itself. ------------------------------------------------------------------
export function newHold({ about, why, by, at }) {
  if (!String(why || '').trim()) throw new Error('Say why it is on hold.');
  return { about, why: String(why).trim(), open: true, clearedBy: null, heldBy: by, heldAt: at };
}
export function clearHold(hold, { why, by, at }) {
  if (!String(why || '').trim()) throw new Error('Say why the hold is being cleared.');
  return { ...hold, open: false, clearedBy: by, clearedWhy: String(why).trim(), clearedAt: at };
}

// ---- Drift in measured sizes ---------------------------------------------------------------------------------------------
export const WINDOW = 10, FEWEST = 6, AHEAD = 100;
const round6 = v => Math.round(v * 1e6) / 1e6, has = v => v !== null && v !== undefined && v !== '' && Number.isFinite(+v);
export const outside = (v, plan) => (has(plan.high) && v > +plan.high) || (has(plan.low) && v < +plan.low);
// The rule, in the words the page uses: a straight line through the last 10 measurements; a warning when it reaches a limit
// within the parts ahead and moves more across those measurements than they scatter about it. Measurements are taken to be
// plan.every parts apart. values: oldest first.
export function drift(values, plan) {
  const used = values.slice(-WINDOW), n = used.length, last = used.at(-1);
  if (!n) return { state: 'none', used: 0 };
  if (outside(last, plan)) return { state: 'out', limit: has(plan.high) && last > +plan.high ? 'upper' : 'lower', last, used: n };
  if (n < FEWEST) return { state: 'few', last, used: n };
  const mx = (n - 1) / 2, my = used.reduce((a, v) => a + v, 0) / n;
  const slope = used.reduce((a, v, i) => a + (i - mx) * (v - my), 0) / used.reduce((a, _, i) => a + (i - mx) ** 2, 0), fit = my + slope * mx;
  const scatter = Math.sqrt(used.reduce((a, v, i) => a + (v - my - slope * (i - mx)) ** 2, 0) / (n - 2));
  const out = { last, used: n, slope: round6(slope), fit: round6(fit) }, limit = slope > 0 ? 'upper' : 'lower', at = slope > 0 ? plan.high : plan.low;
  if (!round6(slope) || !has(at) || Math.abs(slope) * (n - 1) <= scatter) return { state: 'steady', ...out };
  const parts = Math.max(0, Math.ceil(round6((+at - fit) / slope) * (+plan.every || 1)));
  return parts <= (+plan.ahead || AHEAD) ? { state: 'heading', limit, parts, ...out } : { state: 'steady', ...out };
}
export const sizeText = (v, unit = '') => `${(+v).toLocaleString('en-IE', { maximumFractionDigits: 4 })}${unit ? ` ${unit}` : ''}`;
// What the rule found, as a sentence about one check.
export function driftText(d, plan) {
  const limit = d.limit && `${d.limit} limit of ${sizeText(d.limit === 'upper' ? plan.high : plan.low, plan.unit)}`;
  if (d.state === 'out') return `The last measurement, ${sizeText(d.last, plan.unit)}, is outside the ${limit}.`;
  if (d.state === 'heading') return d.parts ? `At this trend it reaches the ${limit} in about ${num(d.parts)} parts.` : `The trend is at the ${limit} now.`;
  if (d.state === 'steady') return `No limit is in sight within ${num(+plan.ahead || AHEAD)} parts.`;
  if (d.state === 'few') return `${d.used} of the ${FEWEST} measurements needed to judge a trend.`;
  return 'Not measured yet.';
}
export const seriesOf = (measures, plan) => measures.filter(m => m.plan === plan).flatMap(m => m.readings || []).sort((a, b) => a.at - b.at);
// value, and optionally at (date and time). Rows without a time take `at`, in the file's order.
export function readSizes(text, { at = 0 } = {}) {
  const raw = parseCsv(text), problems = [];
  if (!raw.length || !('value' in raw[0])) throw new Error('The first row needs the column value, with one measurement on each row below it.');
  const readings = raw.flatMap((r, i) => {
    const v = r.value === '' ? NaN : Number(r.value), t = r.at ? Date.parse(r.at) / 1000 : at;
    if (!Number.isFinite(v) || !Number.isFinite(t)) { problems.push(`Row ${i + 2}: ${Number.isFinite(v) ? `"${r.at}" isn't a date and time` : `"${r.value}" isn't a number`}, so it was left out.`); return []; }
    return [{ at: Math.floor(t), value: v }];
  }).sort((a, b) => a.at - b.at);
  return { readings, problems };
}

// ---- Batch trace: only through links that were recorded ----------------------------------------------------------------------
export function traceBatches({ inspections = [], jobs = [], holds = [] }) {
  const group = list => [...list.reduce((m, x) => m.set(x.order || null, [...(m.get(x.order || null) || []), x]), new Map())].map(([order, of]) => {
    const job = jobs.find(j => j.id === order), sum = k => of.reduce((n, x) => n + (+x[k] || 0), 0);
    return { id: order, name: job?.name ?? null, customer: job?.customer || null, good: sum('good'), scrap: sum('scrap'), rework: sum('rework'), checked: sum('good') + sum('scrap') + sum('rework') };
  });
  const named = [...new Set([...inspections.map(x => x.batch), ...holds.filter(h => h.about?.startsWith('batch:')).map(h => h.about.slice(6))].filter(Boolean))].sort();
  return { batches: named.map(name => ({ name, held: holds.some(h => h.open && h.about === `batch:${name}`), orders: group(inspections.filter(x => x.batch === name)) })),
    untraced: group(inspections.filter(x => !x.batch)) };
}

// ---- What needs a person ----------------------------------------------------------------------------------------------------
export const aboutName = (about, jobs = []) => about.startsWith('batch:') ? `Batch ${about.slice(6)}` : jobs.find(j => `order:${j.id}` === about)?.name || 'An order no longer on the list';
const dayWords = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' });
export function attention({ plans = [], measures = [], certificates = [], holds = [], jobs = [], today }) {
  const item = (id, sev, name, title, fact, next, href) => ({ id: `quality:${id}`, source: 'quality', sev, name, title, fact, next, href });
  const out = [
    ...holds.filter(h => h.open).map(h => item(`hold:${h.id}`, 'warn', aboutName(h.about, jobs), 'Quality hold', h.why, 'Check the parts, then clear the hold or leave it on',
      h.about.startsWith('order:') ? `#/quality/order/${encodeURIComponent(h.about.slice(6))}` : '#/quality/trace')),
    ...plans.flatMap(p => { const d = drift(seriesOf(measures, p.id).map(r => r.value), p);
      return d.state === 'out' || d.state === 'heading' ? [item(`size:${p.id}`, d.state === 'out' ? 'crit' : 'warn', p.part, `${p.name} ${d.state === 'out' ? 'is outside its limit' : 'is heading out'}`, driftText(d, p),
        d.state === 'out' ? 'Hold the parts since the last good check' : 'Check the tool, fixture or offset before the next parts', `#/quality/sizes/${encodeURIComponent(p.id)}`)] : []; }),
    ...certificates.map(c => ({ c, ...certState(c, today) })).filter(x => x.state !== 'ok').sort((a, b) => a.days - b.days).map(({ c, state, days }) =>
      item(`cert:${c.id}`, state === 'expired' ? 'crit' : 'warn', c.covers || c.name, c.name, state === 'expired' ? `It ran out on ${dayWords(c.until)}.` : days ? `It runs out in ${days} ${plural(days, 'day')}, on ${dayWords(c.until)}.` : 'It runs out today.', 'Arrange the renewal', '#/quality/certificates')),
  ];
  return out.sort((a, b) => (b.sev === 'crit') - (a.sev === 'crit'));
}

// ---- The size chart ---------------------------------------------------------------------------------------------------------
// One line of measurements, its limits and aim named in words, and where the trend is heading when it warns. A measurement
// outside a limit is a square, so nothing rests on colour. Pure strings, in tracechart.mjs's classes and app.css's ql- ones.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function sizeChart(readings, plan, { width = 640, timezone = 'UTC' } = {}) {
  const day = at => new Date(at * 1000).toLocaleDateString('en-IE', { timeZone: timezone, day: 'numeric', month: 'short' });
  const shown = readings.slice(-30), values = shown.map(r => r.value), d = drift(readings.map(r => r.value), plan);
  const table = `<table class="ql-num"><thead><tr><th scope="col">Measured</th><th scope="col">${esc(plan.name)}</th><th scope="col">Against the limits</th></tr></thead><tbody>${[...shown].reverse().map(r =>
    `<tr><td>${esc(day(r.at))}</td><td class="n">${esc(sizeText(r.value, plan.unit))}</td><td>${outside(r.value, plan) ? '<b>Outside</b>' : 'Inside'}</td></tr>`).join('')}</tbody></table>`;
  if (!shown.length) return { svg: '', table: '' };
  const W = Math.round(Math.max(300, Math.min(920, width))), H = 240, T = 18, B = 28, R = 12;
  const limits = [['Upper limit', plan.high, 'act'], ['Aim', plan.aim, 'normal'], ['Lower limit', plan.low, 'act']].filter(l => has(l[1])).map(([w, v, k]) => ({ w, v: +v, k }));
  const L = Math.max(34, ...limits.map(l => `${l.w} ${sizeText(l.v, plan.unit)}`.length * 6.1 + 8));
  // Where the trend goes, as far as the limit: in measurements past the last one.
  const past = d.state === 'heading' && d.parts ? d.parts / (+plan.every || 1) : 0, slots = Math.max(1, shown.length - 1 + past);
  const all = [...values, ...limits.map(l => l.v)], pad = (Math.max(...all) - Math.min(...all)) * 0.1 || 1, lo = Math.min(...all) - pad, hi = Math.max(...all) + pad;
  const x = i => L + 6 + i / slots * (W - L - R - 12), y = v => T + (hi - v) / (hi - lo) * (H - T - B), f = v => v.toFixed(1), end = shown.length - 1;
  let below = -Infinity;
  const lines = limits.sort((a, b) => b.v - a.v).map(l => { const ty = Math.max(y(l.v) + 4, below + 15); below = ty;
    return `<line class="tlim ${l.k}" x1="${f(L)}" x2="${W - R}" y1="${f(y(l.v))}" y2="${f(y(l.v))}"/><text class="tlimt" x="0" y="${f(ty)}"><tspan class="b">${l.w}</tspan> ${esc(sizeText(l.v, plan.unit))}</text>`; }).join('');
  const marks = shown.map((r, i) => outside(r.value, plan) ? `<rect class="ql-out" x="${f(x(i) - 4.5)}" y="${f(y(r.value) - 4.5)}" width="9" height="9"/>` : `<circle class="ql-dot" cx="${f(x(i))}" cy="${f(y(r.value))}" r="3"/>`).join('');
  const goal = past ? d.limit === 'upper' ? +plan.high : +plan.low : null;
  const trend = past ? `<path class="ql-trend" d="M${f(x(end - (d.used - 1)))} ${f(y(d.fit - d.slope * (d.used - 1)))}L${f(x(end + past))} ${f(y(goal))}"/><text class="ql-trendt" x="${W - R}" y="${f(d.limit === 'upper' ? y(goal) - 7 : y(goal) + 16)}" text-anchor="end">Trend: about ${num(d.parts)} parts</text>` : '';
  const aria = `${plan.name}, ${shown.length} ${plural(shown.length, 'measurement')} from ${day(shown[0].at)} to ${day(shown.at(-1).at)}, the last ${sizeText(values.at(-1), plan.unit)}. ${driftText(d, plan)}`;
  return { table, svg: `<div class="tline fits"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(aria)}">${lines}<path class="lline c-a" d="${values.map((v, i) => `${i ? 'L' : 'M'}${f(x(i))} ${f(y(v))}`).join('')}"/>${trend}${marks}<text class="ax" x="${f(x(0))}" y="${H - 7}">${esc(day(shown[0].at))}</text>${end ? `<text class="ax" x="${f(x(end))}" y="${H - 7}" text-anchor="end">${esc(day(shown[end].at))}</text>` : ''}</svg></div>` };
}
