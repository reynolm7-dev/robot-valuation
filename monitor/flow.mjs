// app engine
// Flow: where the shift and the week will end at this pace, what waits between stations, a past shift hour by hour, parts
// and their routes, instructions, and what a robot is linked to. Pure functions; the page is site/app/flow-page.js.
// A station is a robot or a machine as its counts by the hour: { id, name, kind, hours: Map(start of hour → { n, share, stops }) }.
// The data is hourly, so nothing here says more than that; only a stop or an alarm has a time of its own.
import { plannedAt, shiftAt, shiftsFor, localHour } from './shifts.mjs';

const HOUR = 3600, DAY = 86400;
const hourOf = t => Math.floor(t / HOUR) * HOUR;
const startOf = h => hourOf(h.from ?? Date.parse(h.periodFrom) / 1000);

export function robotSeries(id, name, hours, partsPerCycle = 1) {
  const m = new Map();
  for (const h of hours) {
    const s = h.summary; if (!s?.samples) continue;
    const stops = [...(s.stops || []).map(x => ({ at: x.at, kind: x.kind })), ...(s.programStops || []).map(at => ({ at, kind: 'Program stopped' }))].sort((a, b) => a.at - b.at);
    m.set(startOf(h), { n: (s.cycles || []).length * (partsPerCycle || 1), share: s.productiveShare ?? null, stops });
  }
  return { id, name, kind: 'robot', hours: m, raw: hours };
}
export function machineSeries(id, name, hours) {
  const m = new Map();
  for (const h of hours) {
    const s = h.summary; if (!s) continue;
    m.set(startOf(h), { n: s.cycles || 0, share: s.states ? s.states.running / (s.minutes || 60) : null, stops: (s.alarms || []).map(a => ({ at: a.at, kind: a.text, alarm: true })).sort((a, b) => a.at - b.at) });
  }
  return { id, name, kind: 'machine', hours: m };
}

// ---- The shift and the week ----------------------------------------------------------------------------------------
const same = (a, b) => a && b && a.shift === b.shift && a.day === b.day;
function spanAt(t, cfg) {
  const at = shiftAt(t, cfg); let from = hourOf(t), to = from + HOUR;
  while (to - from < DAY && same(at, shiftAt(from - HOUR, cfg))) from -= HOUR;
  while (to - from < DAY && same(at, shiftAt(to, cfg))) to += HOUR;
  return { from, to, name: cfg.noShifts ? null : cfg.shifts[at.shift].name };
}
// The shift running at `now`, or the next planned one within a week. null when nothing is planned.
export function shiftNow(now, cfg) {
  for (let t = hourOf(now); t < now + 8 * DAY; t += HOUR) {
    if (!shiftAt(t, cfg) || !plannedAt(t, cfg)) continue;
    // Without shifts typed in, "All day" is the calendar day.
    const s = spanAt(t, cfg); return { ...s, running: s.from < now && now < s.to };
  }
  return null;
}
const WEEKDAY = date => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
// Monday 00:00 to the next Monday, on the factory's clock.
export function weekOf(now, timezone) {
  const monday = t => { let x = hourOf(t); for (let k = 0; k < 9 * 24; k++, x -= HOUR) { const l = localHour(x, timezone); if (l.hour === 0 && WEEKDAY(l.date) === 0) return x; } return x; };
  const from = monday(now);
  return { from, to: monday(from + 7 * DAY + 12 * HOUR) };
}

// ---- Output forecast -----------------------------------------------------------------------------------------------
// Where a span ends at the measured pace: what was made in it so far, plus its planned hours still to come at the average of
// the planned hours of the last 28 days. The range is what 8 in 10 stretches of that many planned hours really made, so a
// robot that varies gets a wide one. An hour with no reading counts as nothing made, as on the scorecard.
export const HISTORY_DAYS = 28, ENOUGH_HOURS = 16;
// The shifts as one station works them: an unattended shift it never runs isn't one of its own.
export const ownShifts = (station, cfg) => station.raw ? shiftsFor(station.raw, cfg) : cfg;
export function forecast(station, { now, span, cfg }) {
  const own = ownShifts(station, cfg);
  const first = Math.min(...station.hours.keys());
  let made = 0, left = 0, gaps = 0, readings = 0; const past = [];
  if (span) for (let t = hourOf(span.from); t < span.to; t += HOUR) {
    if (t < now) { const h = station.hours.get(t); if (h) { made += h.n; readings++; } else if (plannedAt(t, own) && t >= first) gaps++; }
    else if (plannedAt(t, own)) left++;
  }
  for (let t = Math.max(first, hourOf(now) - HISTORY_DAYS * DAY); t < now; t += HOUR) if (plannedAt(t, own)) past.push(station.hours.get(t)?.n ?? 0);
  // Nothing sent at all is not the same as nothing made.
  const silent = !readings && (gaps > 0 || !station.hours.size);
  const out = { made: silent ? null : made, left, gaps, readings, expected: null, low: null, high: null, rate: null, why: null, basis: past.length };
  if (!span) return { ...out, why: 'No working hours are planned' };
  if (silent) return { ...out, why: 'No reading so far, so there is nothing to carry forward' };
  if (!left) return { ...out, expected: made, low: made, high: made };
  if (past.length < ENOUGH_HOURS) return { ...out, why: 'Needs two days of planned hours to measure the pace' };
  const rate = past.reduce((a, b) => a + b, 0) / past.length, expected = Math.round(made + rate * left);
  out.rate = rate; out.expected = expected;
  // Fewer than 8 stretches that long in the record: the spread can't be measured.
  if (past.length < left + 7) return { ...out, why: 'Not enough history yet for a range this far ahead' };
  const sums = []; let s = 0;
  for (let i = 0; i < past.length; i++) { s += past[i]; if (i >= left) s -= past[i - left]; if (i >= left - 1) sums.push(s); }
  sums.sort((a, b) => a - b);
  const q = p => sums[Math.round(p * (sums.length - 1))];
  return { ...out, low: Math.min(expected, Math.round(made + q(0.1))), high: Math.max(expected, Math.round(made + q(0.9))) };
}

// ---- Work in progress ----------------------------------------------------------------------------------------------
// Each move from one station to the next on the parts' routes. split: why the two counts can't be set against each other,
// because either station also passes parts to or from somewhere else.
export function linkPairs(parts) {
  const after = new Map(), before = new Map(), pairs = new Map();
  const add = (m, k, v) => (m.get(k) || m.set(k, new Set()).get(k)).add(v);
  // Steps in a row on one station are one visit. A step another station can also do splits the feed as much as a route does.
  for (const p of parts) (p.route || []).filter((s, i, r) => s.station !== r[i - 1]?.station || s.also?.length).forEach((s, i, r) => {
    const prev = r[i - 1]?.station ?? null, following = r[i + 1]?.station ?? null;
    if (prev !== s.station) add(before, s.station, prev);
    if (following !== s.station) add(after, s.station, following);
    for (const other of s.also || []) { if (prev) add(after, prev, other); if (following) add(before, following, other); }
    const next = following;
    if (next && next !== s.station) { const k = `${s.station}>${next}`, x = pairs.get(k) || { from: s.station, to: next, parts: [] }; x.parts.push(p.name); pairs.set(k, x); }
  });
  return [...pairs.values()].map(x => ({ ...x, split: after.get(x.from).size > 1 ? { at: x.from, way: 'out', others: [...after.get(x.from)].filter(s => s !== x.to) }
    : before.get(x.to).size > 1 ? { at: x.to, way: 'in', others: [...before.get(x.to)].filter(s => s !== x.from) } : null }));
}
export const MATCH = 0.15, CLOSE = 0.05, MATCH_DAYS = 14;
// The unbroken run of hours up to now in which b made nothing: where a first made parts in it, and in how many hours it did.
// An hour b sent nothing for doesn't end the run, but b must have reported none made at least once.
function stopOf(a, b, now) {
  let since = null, hours = 0; const first = Math.min(...b.hours.keys());
  for (let t = hourOf(now) - HOUR; t >= first; t -= HOUR) {
    const y = b.hours.get(t);
    if (y?.n > 0) break;
    if (y && a.hours.get(t)?.n > 0) { since = t; hours++; }
  }
  return since == null ? null : { since, hours };
}
const dayTime = (t, timezone) => `${new Date(t * 1000).toLocaleDateString('en-GB', { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short' })} at ${clock(t, timezone)}`;
// What waits between each pair, by the counts. pile: parts into one less parts out of the next, hour by hour since the shift
// began, never below nothing. It is an estimate: scrap, parts moved by hand, what was already there at the start and a counter
// reading low or high are not in it. hours: that many at the pace of the station they wait for; null with stalled true when
// that station made nothing. gaps: planned hours in the shift with no reading from either. sure: 'fairly' when the two counts
// agreed within 5% over 14 days, 'rough' within 15%; above that they aren't passing the same parts and why says so.
// A stop that began before the shift being judged is counted from where it began and kept out of that comparison. stopped:
// { since, said, hours } for a run of STOP_HOURS or one that began before the shift, whether or not anything can be counted.
export function waiting({ parts, stations, now, cfg, flow = null }) {
  const by = new Map(stations.map(s => [s.id, s])), name = id => by.get(id)?.name || id, running = shiftNow(now, cfg);
  const ranIn = (x, s) => [...x.hours.keys()].some(t => t >= s.from && t < s.to && t < now);
  return linkPairs(parts).map(pair => {
    // The shift running now if either station has sent a reading in it, or else the last one both of them ran.
    const two = [by.get(pair.from), by.get(pair.to)], both = two.every(x => x?.hours.size);
    let since = !both ? null : running?.running && two.some(x => ranIn(x, running)) ? { from: running.from, to: hourOf(now) }
      : shiftsBack(two, { now, cfg }).find(s => two.every(x => ranIn(x, s)));
    const stop = both ? stopOf(two[0], two[1], now) : null, long = !!stop && (!since || stop.since < since.from);
    if (long) since = { from: stop.since, to: hourOf(now) };
    const stopped = stop && (long || stop.hours >= STOP_HOURS) ? { ...stop, said: dayTime(stop.since, cfg.timezone) } : null;
    const out = { from: pair.from, to: pair.to, fromName: name(pair.from), toName: name(pair.to), parts: pair.parts, pile: null, hours: null, stalled: false, gaps: 0, sure: null, why: null, stopped: null, long,
      since: since?.from ?? null, until: since?.to ?? null, current: !!since && (long || !!running?.running && since.from === running.from) };
    let no = why => ({ ...out, why });
    if (flow === 'cells') return no('Settings says these are separate cells, so parts don\'t pass from one to the other');
    const a = by.get(pair.from), b = by.get(pair.to);
    for (const [x, id] of [[a, pair.from], [b, pair.to]]) if (!x?.hours.size) return no(`${name(id)} has no counts`);
    if (pair.split) { const others = pair.split.others.filter(s => s && s !== pair.split.at).map(name);
      if (pair.split.others.includes(pair.split.at)) return no(`${name(pair.split.at)} can also do the step ${pair.split.way === 'out' ? 'after' : 'before'} its own, so its count can't be split`);
      return no(`${name(pair.split.at)} also ${pair.split.way === 'out' ? (others.length ? `passes parts to ${others.join(' and ')}` : 'finishes some parts itself') : (others.length ? `takes parts from ${others.join(' and ')}` : 'takes parts straight from stock')}, so its count can't be split`); }
    // From here a count that can't be made still shows a stop.
    if (stopped) { out.stopped = stopped; no = why => ({ ...out, why: `${b.name} has made nothing since ${stopped.said}. ${why}` }); }
    let na = 0, nb = 0, matched = 0;
    // The shift being judged is left out of the comparison: a station that has stopped is the thing to report, not a reason not to.
    for (const [t, h] of a.hours) if (t >= now - MATCH_DAYS * DAY && t < (since?.from ?? now) && b.hours.has(t)) { const m = b.hours.get(t).n; na += h.n; nb += m; if (h.n || m) matched++; }
    if (long && (matched < ENOUGH_HOURS || !na || !nb)) return no(`That leaves too few days in the last ${MATCH_DAYS} to check that the two pass the same parts`);
    if (!na || !nb) return no(`${!na ? a.name : b.name} has no counts in the last ${MATCH_DAYS} days`);
    const apart = Math.abs(na - nb) / Math.max(na, nb);
    if (apart > MATCH) return no(`In ${MATCH_DAYS} days ${a.name} counted ${na.toLocaleString('en-IE')} and ${b.name} ${nb.toLocaleString('en-IE')}: they aren't passing the same parts one for one`);
    if (!since) return no('There is no recent shift with readings from both');
    let w = 0, made = 0, n = 0, gaps = 0; const missed = [0, 0];
    for (let t = since.from; t < since.to; t += HOUR) {
      const x = a.hours.get(t), y = b.hours.get(t);
      if (!x && !y) { if (plannedAt(t, cfg)) gaps++; continue; }
      // In a long stop one missing hour is shown as a gap, not a reason to drop the whole count.
      if (!x || !y) { if (long) { if (plannedAt(t, ownShifts(x ? b : a, cfg))) gaps++; } else missed[x ? 1 : 0]++; continue; }
      w = Math.max(0, w + x.n - y.n); made += y.n; n++;
    }
    const k = missed[0] ? 0 : 1;
    if (missed[0] || missed[1]) return no(`No reading from ${[a, b][k].name} ${[a, b].every(x => ranIn(x, since)) ? `for ${missed[k]} ${missed[k] === 1 ? 'hour' : 'hours'} of` : 'in'} this shift`);
    if (!n) return no('No reading in this shift');
    const rate = made / n, pile = Math.round(w);
    return { ...out, pile, gaps, hours: rate ? w / rate : null, stalled: !rate && pile > 0, sure: apart <= CLOSE ? 'fairly' : 'rough' };
  });
}

// With no parts yet, the order in Settings (settings.line, and lineOf where there are two) is the route to count along.
export function lineRoute(settings = {}) {
  const groups = new Map();
  for (const id of settings.line || []) { const k = settings.lineOf?.[id] || ''; groups.set(k, [...(groups.get(k) || []), id]); }
  return [...groups].filter(([, ids]) => ids.length > 1).map(([k, ids]) => ({ name: k || 'The line', route: ids.map(station => ({ station })) }));
}

// ---- Replay --------------------------------------------------------------------------------------------------------
// The shifts with any reading in the last `days` days, newest first. A running shift ends where the data does.
export function shiftsBack(stations, { now, cfg, days = 14 }) {
  const out = [], seen = new Set();
  const ran = new Set(); for (const s of stations) for (const t of s.hours.keys()) if (t >= now - days * DAY && t < now) ran.add(t);
  for (const t of [...ran].sort((a, b) => b - a)) {
    const at = shiftAt(t, cfg); if (!at) continue;
    const key = `${at.day}|${at.shift}`; if (seen.has(key)) continue; seen.add(key);
    const s = spanAt(t, cfg); out.push({ ...s, to: Math.min(s.to, hourOf(now)), key });
  }
  return out;
}
// Each station in the hour starting at t: 'stopped' had a stop or an alarm, 'waiting' ran less than half the hour, 'running',
// or 'none' where there is no reading.
export function moment(stations, t) {
  return stations.map(s => {
    const h = s.hours.get(t);
    if (!h) return { id: s.id, name: s.name, kind: s.kind, state: 'none', n: null, share: null, stops: [] };
    return { id: s.id, name: s.name, kind: s.kind, state: h.stops.length ? 'stopped' : h.share != null && h.share < 0.5 ? 'waiting' : 'running', n: h.n, share: h.share, stops: h.stops };
  });
}
export const clock = (t, timezone) => new Date(t * 1000).toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' });
export function momentText(rows, t, timezone) {
  const none = rows.filter(r => r.state === 'none').map(r => r.name);
  const said = rows.filter(r => r.state !== 'none').map(r => {
    const stops = r.stops.map(s => `${s.alarm ? 'had an alarm' : 'stopped'} at ${clock(s.at, timezone)} (${s.kind.toLowerCase()})`);
    return `${r.name} made ${r.n}${r.share == null ? '' : `, running ${Math.round(r.share * 100)}% of the hour`}${stops.length ? `; it ${stops.join(' and ')}` : ''}.`;
  });
  return `${clock(t, timezone)} to ${clock(t + HOUR, timezone)}. ${[...said, ...(none.length ? [`No reading from ${none.join(', ')}.`] : [])].join(' ')}`;
}

// ---- Parts and instructions ----------------------------------------------------------------------------------------
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const key = s => String(s ?? '').trim().toLowerCase();
// The part an order is for: job.part is its id, or else the names match.
export const partFor = (job, parts) => parts.find(p => p.id === job.part) || parts.find(p => key(p.name) === key(job.name)) || null;

// A part as typed into its form. Empty rows are left out.
export function checkPart(form, { parts = [], id = null } = {}) {
  const errors = [], name = text(form.name, 80);
  if (!name) errors.push('Give the part a name.');
  else if (parts.some(p => p.id !== id && key(p.name) === key(name))) errors.push(`There is already a part called ${name}.`);
  const price = form.price === '' || form.price == null ? null : Number(form.price);
  if (price != null && !(price >= 0)) errors.push('The price is euro a piece, or leave it empty.');
  const route = [];
  (form.route || []).forEach((s, i) => {
    if (!s.station && (s.minutes === '' || s.minutes == null) && !text(s.note, 200)) return;
    const minutes = Number(s.minutes);
    if (!s.station) errors.push(`Step ${i + 1}: choose where it is done.`);
    if (!(minutes > 0 && minutes <= 10000)) errors.push(`Step ${i + 1}: give the minutes a piece takes, more than 0.`);
    const also = (s.also || []).filter(a => a && a !== s.station);
    route.push({ station: s.station, minutes, note: text(s.note, 200), ...(also.length ? { also } : {}) });
  });
  if (!route.length) errors.push('Add at least one step.');
  const material = [];
  (form.material || []).forEach(m => {
    if (!m.item && (m.qty === '' || m.qty == null)) return;
    const qty = Number(m.qty);
    if (!m.item || !(qty > 0)) errors.push('Each material needs an item and how much of it, more than 0.');
    else material.push({ item: m.item, qty });
  });
  return { errors, rec: { name, route, material, price } };
}
// An instruction: a few words, an https link, or both, beside a station or a part. Nothing is uploaded.
export function checkInstruction({ about = '', title = '', text: body = '', link = '' }) {
  const errors = [], rec = { about, title: text(title, 80), text: text(body, 1000), link: String(link ?? '').trim() };
  if (!/^(station|part):.+/.test(about)) errors.push('Choose what it is for.');
  if (!rec.title) errors.push('Give it a title.');
  if (!rec.text && !rec.link) errors.push('Write the instruction, or give a link to it.');
  if (rec.link) {
    let u = null; try { u = new URL(rec.link); } catch { /* not an address */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password || rec.link.length > 500) errors.push('The link must be a web address that starts with https://, without a name or password in it.');
    else rec.link = u.href;
  }
  return { errors, rec };
}

// ---- Links between things ------------------------------------------------------------------------------------------
// What one robot or machine is linked to. names: { id: name }. machines: ids of the site's machines. line: settings.line.
// The machine beside a robot is read from their names ("Cell 1: …"); the gripper from what its monitor measures.
export function linksOf({ id, names, machines = [], line = [], parts = [], jobs = [], hours = [] }) {
  const robot = !machines.includes(id), head = n => (/^(.*?):/.exec(n || '')?.[1] || '').trim().toLowerCase();
  const words = n => new Set(String(n || '').toLowerCase().replace(/^.*?:/, '').split(/\W+/).filter(w => w.length > 2));
  const mine = head(names[id]), beside = !mine ? [] : (robot ? machines : Object.keys(names).filter(k => !machines.includes(k))).filter(k => k !== id && head(names[k]) === mine);
  const share = beside.filter(k => [...words(names[k])].some(w => words(names[id]).has(w)));
  const through = parts.filter(p => (p.route || []).some(s => s.station === id || s.also?.includes(id)));
  const near = step => [...new Set(through.flatMap(p => (p.route || []).map((s, i, r) => s.station === id ? r[i + step]?.station : null).filter(Boolean)))];
  const gripper = !robot ? null : hours.some(h => h.summary?.vacuum?.length) ? 'Vacuum gripper' : hours.some(h => h.summary?.grips?.length) ? 'Gripper with fingers' : null;
  return { robot, gripper, machines: share.length ? share : beside, line: line.includes(id) ? line : [], previous: near(-1), next: near(1), parts: through,
    orders: jobs.filter(j => j.robot === id || partFor(j, through)) };
}

// ---- What needs a person -------------------------------------------------------------------------------------------
export const PILE_HOURS = 1, STOP_HOURS = 4;
export const piled = w => w.pile != null && (w.stalled || w.hours >= PILE_HOURS);
export function attention({ waiting: list = [], parts = [], stations = [] }) {
  const here = new Set(stations.map(s => s.id));
  return [
    ...list.filter(w => piled(w) || (w.pile == null && w.stopped)).map(w => { const idle = w.long || w.pile == null ? `made nothing since ${w.stopped.said}` : w.current === false ? 'made nothing in its last shift' : 'made nothing this shift';
      return { id: `flow:wait:${w.from}:${w.to}`, source: 'flow', sev: 'warn', name: w.toName, href: '#/flow', next: `Look at what is holding ${w.toName}`,
        ...(w.pile == null ? { title: `${w.toName} has stopped`, fact: `${w.toName} has ${idle}, while ${w.fromName} made parts. How many are waiting can't be counted` }
          : { title: `Parts ${w.current === false ? 'were' : 'are'} piling up before ${w.toName}`,
            fact: `About ${w.pile} waiting from ${w.fromName}, by the counts, ${w.stalled ? `and ${w.toName} has ${idle}` : `about ${w.hours.toFixed(1)} hours of work`}. Scrap, parts moved by hand, what was already waiting and counter error aren't in it` }) }; }),
    ...parts.filter(p => (p.route || []).some(s => !here.has(s.station))).map(p => ({ id: `flow:route:${p.id}`, source: 'flow', sev: 'warn', name: p.name, title: `The route for ${p.name} has a step with no station`,
      fact: 'A robot or machine on the route is no longer on this site', next: 'Change the route', href: '#/flow/parts' })),
  ];
}
