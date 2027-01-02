// app engine
// When each released or waiting order can really be finished: every step laid in turn on the station that does it, in the hours that
// station is planned, open and has somebody trained there. Pure functions, no I/O. It moves nothing: a person releases a plan.
//
// It is not a second rule for late. schedule.mjs says when the cell that counts an order makes its last part; floor is that answer, and
// nothing here ever finishes sooner than it. This adds what the cell can't know: the other steps, set-up, people, closed days, material.
//
// What it takes for granted, said on the page too:
// - A step starts once the first piece reaches it (whole: once all of them have), and ends no sooner than the step before it.
// - A station works on one order at a time, in the order given, and keeps it until it is finished.
// - Somebody trained and here is enough for a station; the same person may look after several.
// - Minutes a piece are the part's own, with no stops in them, except at the cell that counts, where the caller gives its real pace.
import { plannedAt, localHour, shiftAt } from './shifts.mjs';
import { onShift } from './crew.mjs';
import { needAt } from './eligible.mjs';

const HOUR = 3600, DAY = 86400, EPS = 1e-6;
const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d));
export const WHY_CLOSED = ['Service', 'Holiday', 'Something else'];

// A day or days when nothing runs: at one station (asset), or the whole site (asset '').
export function cleanClosure(f) {
  const from = String(f.from ?? '').trim(), to = String(f.to ?? '').trim() || from, why = String(f.why ?? '').trim().slice(0, 60);
  if (!isDay(from)) throw new Error('Give the first day.');
  if (!isDay(to) || to < from) throw new Error('The last day is the first day or later.');
  if (Date.parse(to) - Date.parse(from) > 366 * DAY * 1000) throw new Error('Keep it to a year or less.');
  if (!why) throw new Error('Say why it is closed.');
  return { asset: String(f.asset ?? ''), from, to, why };
}
export const closed = (closures, station, date) => closures.find(c => (!c.asset || c.asset === station) && c.from <= date && date <= c.to) || null;

// orders, in the order they are to be made: [{ id, name, left, due, notBefore, floor, stop, steps, material }]
//   steps: [{ station, minutes, setup, whole, left, begun }], left when fewer pieces are still to go through that step than through the order
//   material: [{ item, name, unit, need, held, why }], held null when it is not known. stop: why a person has stopped it.
// cfgOf(station): its shifts (shifts.mjs). people, closures: the site's records, with stations named as in the steps.
// crew: what machines ask for and what people have (crew.mjs).
// coming: [{ item, qty, on: 'YYYY-MM-DD' }], deliveries a supplier has been asked for and whose day has not passed.
// Returns, for each: { id, from, to, late, sure, stopped, steps: [{ station, from, to }], slow, waits, stops, unknown }
//   to null: no date can be given; stops says why. sure false: something it depends on is not known, so the date is the best case.
//   waits: what holds it back, longest first: { what: 'queue' | 'people' | 'closed' | 'material', secs, … }. slow: the station with the most work.
export function capacity({ orders, now, cfgOf, people = [], crew = null, closures = [], coming = [], horizonDays = 180 }) {
  const end = now + horizonDays * DAY, taken = new Map(), stock = new Map(), seen = new Map();
  for (const c of [...coming].sort((a, b) => a.on < b.on ? -1 : 1)) stock.set(c.item, [...(stock.get(c.item) || []), { on: c.on, qty: c.qty }]);
  const zone = st => cfgOf(st)?.timezone || 'UTC';
  // Whether an hour can be used at a station, or why not: 'shift', or what a person would want to know.
  const hour = (st, h, setup) => {
    const cfg = cfgOf(st); if (!plannedAt(h, cfg)) return 'shift';
    const at = cfg?.raw?.shifts?.length ? shiftAt(h, cfg) : null, date = at?.day ?? localHour(h, zone(st)).date, alone = at && cfg.unattended?.has(cfg.shifts[at.shift].name), name = at ? cfg.shifts[at.shift].name : null, key = `${st}|${date}|${alone ? '' : name ?? '*'}|${setup}`;
    if (!seen.has(key)) {
      const shut = closed(closures, st, date), here = alone ? null : onShift({ people, asset: st, skill: setup ? 'set up' : 'run', on: date, shift: name, crew });
      seen.set(key, shut ? { what: 'closed', station: shut.asset ? st : '', why: shut.why, date } : here && !here.who.length && here.why !== 'unknown' ? { what: 'people', station: st, why: here.why, ...(setup && { setup: true }), date } : null);
    }
    return seen.get(key);
  };
  // Works secs of set-up and then of pieces at a station from a moment on. { from, to, blocked }, to null when it does not fit.
  const work = (st, t, setup, secs) => {
    let first = null, a = setup, b = secs; const blocked = [];
    for (let h = Math.floor(t / HOUR) * HOUR; h < end; h += HOUR) {
      let at = Math.max(h, t); const stop = h + HOUR;
      while (at < stop) {
        const setting = a > EPS, no = hour(st, h, setting); if (no) { if (no !== 'shift') blocked.push(no); break; }
        first ??= at; const n = Math.min(stop - at, setting ? a : b); at += n; if (setting) a -= n; else b -= n;
        if (a <= EPS && b <= EPS) return { from: first, to: at, blocked };
      }
    }
    return { from: first, to: null, blocked };
  };
  return orders.map(o => {
    const out = { id: o.id, from: null, to: null, late: null, sure: true, stopped: false, steps: [], slow: null, waits: [], stops: [], unknown: [] }, waits = new Map();
    if (!(o.left > 0)) return out;
    const wait = (key, w) => { const x = waits.get(key); waits.set(key, x ? { ...x, secs: x.secs + w.secs } : w); };
    if (o.stop) { out.stops.push({ what: 'hold', why: o.stop }); out.stopped = true; return out; }
    // What is missing of each material, taken from the deliveries still to come. Nothing is taken for an order that can't be made anyway.
    let arrive = 0, here = 1; const takes = [];
    for (const m of o.material || []) {
      if (m.held == null) { out.unknown.push({ what: 'material', name: m.name, why: m.why }); continue; }
      let short = m.need - m.held, on = null; if (short <= EPS) continue;
      for (const d of stock.get(m.item) || []) { const n = Math.min(d.qty, short); if (n <= 0) continue; takes.push([d, n]); short -= n; on = d.on; if (short <= EPS) break; }
      if (short > EPS) out.stops.push({ what: 'material', name: m.name, item: m.item, short: Math.round(short * 100) / 100, unit: m.unit });
      else { const t = Date.parse(`${on}T00:00:00Z`) / 1000; here = Math.min(here, m.held / m.need); if (t > arrive) arrive = t; if (t > now) wait(`material ${m.item}`, { what: 'material', name: m.name, on, secs: t - now }); }
    }
    if (out.stops.length) { out.stopped = true; return out; }
    for (const [d, n] of takes) d.qty -= n;
    if (!o.steps?.length) out.unknown.push({ what: 'route' });
    let prev = null, most = -1; const mine = [];
    (o.steps || []).forEach((s, k) => {
      if (out.stopped) return;
      const left = s.left ?? o.left, piece = (+s.minutes || 0) * 60, st = s.station;
      if (!(left > 0)) return;
      if (!piece) { out.unknown.push({ what: 'minutes', station: st }); return; }
      const setup = s.begun ? 0 : (+s.setup || 0) * 60, secs = piece * left;
      if (!(crew && !crew.unread && needAt(crew.needs, st, 'run')) && onShift({ people, asset: st, skill: 'run', on: '' }).why === 'unknown' && !out.unknown.some(u => u.what === 'people' && u.station === st)) out.unknown.push({ what: 'people', station: st });
      if (crew?.unread && (needAt(crew.needs, st, 'run') || setup && needAt(crew.needs, st, 'set up')) && !out.unknown.some(u => u.what === 'allowed' && u.station === st)) out.unknown.push({ what: 'allowed', station: st });
      const start = Math.max(now, o.notBefore || 0, !prev ? (here > 0 ? 0 : arrive) : s.whole ? prev.to : prev.first);
      let t = start, got, full; const list = taken.get(st) || [];
      for (;;) {
        got = work(st, t, setup, secs); if (got.to == null) break;
        full = got.to;
        // The last piece can't be done before the step before has made it, nor pieces whose material has not come.
        for (const [from, more] of [[prev?.to, piece], [!prev && here > 0 && arrive > now ? arrive : null, secs * (1 - here)]]) if (from != null && more > 0) { const x = work(st, from, 0, more); if (x.to == null) { full = null; got = x; break; } if (x.to > full) { full = x.to; got.blocked.push(...x.blocked); } }
        if (full == null) break;
        const clash = list.filter(x => x.from < full - EPS && x.to > got.from + EPS).sort((a, b) => a.from - b.from)[0]; if (!clash) break;
        if (clash.id !== o.id) wait(`queue ${st} ${clash.id}`, { what: 'queue', order: clash.name, job: clash.id, station: st, secs: clash.to - Math.max(t, clash.from) });
        t = clash.to;
      }
      const days = new Map(); for (const b of got.blocked) { const key = `${b.what} ${b.station} ${b.why} ${b.setup || ''}`; (days.get(key) || days.set(key, { b, dates: new Set() }).get(key)).dates.add(b.date); }
      if (got.to == null || full == null) {
        out.stopped = true; const people = [...days.values()].filter(d => d.b.what === 'people').sort((a, b) => b.dates.size - a.dates.size)[0]?.b;
        out.stops.push(people ? { what: 'people', station: st, why: people.why, ...(people.setup && { setup: true }) } : { what: 'hours', station: st }); return;
      }
      for (const [key, { b: { date, ...b }, dates }] of days) { const since = [...dates].sort()[0]; waits.set(`${key}`, { ...b, days: dates.size, since, secs: dates.size * DAY }); }
      if (setup + secs > most) { most = setup + secs; out.slow = st; }
      // first: when the next step gets its first piece.
      prev = { from: got.from, to: full, first: work(st, got.from, setup, piece).to ?? full };
      mine.push({ station: st, from: got.from, to: full });
    });
    if (out.stopped) return out;
    for (const s of mine) taken.set(s.station, [...(taken.get(s.station) || []), { ...s, id: o.id, name: o.name }]);
    out.steps = mine; out.from = mine[0]?.from ?? null;
    const last = mine.at(-1)?.to ?? null, whole = !out.unknown.some(u => u.what === 'minutes');
    out.to = last == null && o.floor == null ? null : Math.max(last ?? 0, o.floor ?? 0);
    if (!whole && mine.length === 0 && o.floor == null) out.to = null;
    out.sure = !out.unknown.length;
    out.late = o.due == null || out.to == null ? null : out.to > o.due;
    out.waits = [...waits.values()].sort((a, b) => b.secs - a.secs);
    return out;
  });
}
