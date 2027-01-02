// app engine
// A cell: a robot arm with the machine it works at, or a machine on its own. What stands in it, where on it each reading belongs,
// and what it earned by the shift, the day or the week. Pure functions, no I/O, so that the page (site/app/cell-page.js) only draws.
import { JOINTS, LIMITS } from './rules.mjs';
import { shiftAt, localHour } from './shifts.mjs';

const HOUR = 3600, DAY = 86400;
const TENDED = ['mill', 'lathe', 'machine'];
const words = s => new Set(String(s || '').toLowerCase().match(/[a-z]{3,}|\d+/g) || []);
const shared = (a, b) => { const p = words(a.name); let n = 0; for (const w of words(b.name)) if (p.has(w)) n++; return n; };

// ---- Which cells -----------------------------------------------------------------------------------------------------
// items: the robots and machines on the floor, each { id, kind, name, area, pic } (pic: stations.mjs pictureOf). Mobile robots and
// humanoids belong to no cell. A robot goes with the machine in its own area whose name is most like its own, or with one in
// another area only where at least two words of the names agree ("Cell 3 robot", "Cell 3 lathe").
// Returns [{ key, name, area, scene, robot, machine }], scene being the picture (tools/floor-art/cells.py).
export function cellsOf(items) {
  const arms = items.filter(i => i.kind === 'arm'), machines = items.filter(i => i.kind === 'machine'), free = [...machines], out = new Map();
  const wants = a => a.pic === 'arm-weld' ? ['welder'] : a.pic === 'arm-tend' || a.pic === 'arm' ? TENDED : [];
  // The surest pairs first, so that a robot with no machine of its own can't take another's.
  const pairs = arms.flatMap(a => machines.filter(m => wants(a).includes(m.pic)).map(m => ({ a, m, near: a.area === m.area, n: shared(a, m) })))
    .filter(p => p.near || p.n > 1).sort((p, q) => q.near - p.near || q.n - p.n);
  for (const { a, m } of pairs) if (!out.has(a.id) && free.includes(m)) { out.set(a.id, m); free.splice(free.indexOf(m), 1); }
  const scene = (a, m) => m && m.pic !== 'welder' ? `tend-${m.pic}` : { 'arm-weld': 'weld', 'arm-pack': 'pack', 'arm-pallet': 'pallet', 'arm-deburr': 'deburr' }[a.pic] || 'arm';
  const cells = [...arms.map(a => { const m = out.get(a.id) || null; return { key: a.id, name: a.name, area: a.area, scene: scene(a, m), robot: a, machine: m }; }),
    ...free.map(m => ({ key: m.id, name: m.name, area: m.area, scene: m.pic, robot: null, machine: m }))];
  const order = new Map(items.map((i, k) => [i.id, k]));
  return cells.sort((a, b) => order.get(a.key) - order.get(b.key));
}

// ---- Where a reading belongs -------------------------------------------------------------------------------------------
// The part a check is about: j0 to j5 for the joints, grip, tool, machine, welder, or robot for what is the whole arm's.
// f: { check, cause, detail }; hot: the robot's hottest joint; machine: whether it is a machine's own check, and on which picture;
// at: the machine beside the robot, which is where a slower cycle shows.
export function partOf(f, { hot = null, machine = null, at = null } = {}) {
  const check = String(f.check || '');
  if (machine) {
    if (/^Spindle load/.test(check) || (check === 'Alarms' && /\btool\b/i.test(f.detail || ''))) return 'tool';
    return machine === 'welder' ? 'welder' : 'machine';
  }
  const named = JOINTS.findIndex(n => check === `${n} joint current`);
  if (named >= 0) return `j${named}`;
  if (check === 'Joint temperature') return hot == null ? 'robot' : `j${hot}`;
  if (/^(Grip time|Vacuum at pick)$/.test(check)) return 'grip';
  if (check === 'Cycle time') return at && at !== 'welder' ? 'machine' : 'robot';
  if (check === 'Safety stops') { const j = JOINTS.indexOf(f.cause?.joint); return j < 0 ? 'robot' : `j${j}`; }
  return 'robot';
}

const rise = (v, b) => v != null && b > 0.05 ? v / b - 1 : null;
const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : null; };
const last = a => Array.isArray(a) ? median(a) : Number.isFinite(a) ? a : null;

// A robot's readings by part, this week against its first days. a: analyseRobot(). A part with nothing read has no entry.
export function robotReadings(a) {
  const now = a?.now, base = a?.base, out = {};
  if (!now) return out;
  JOINTS.forEach((name, j) => {
    const amps = now.meanCurrent?.[j] ?? null, normal = base?.meanCurrent?.[j] ?? null, c = now.maxTemperature?.[j] ?? null;
    if (amps == null && c == null) return;
    out[`j${j}`] = { amps, normal, rise: rise(amps, normal), c: Number.isFinite(c) ? c : null, hot: Number.isFinite(c) && c >= LIMITS.temperatureC[0] };
  });
  const grip = last(now.grips), vac = last(now.vacuum);
  if (grip != null || vac != null) out.grip = { seconds: grip, normal: last(base?.grips), vacuum: vac, normalVacuum: last(base?.vacuum) };
  if (now.cycleSeconds) out.cycle = { seconds: now.cycleSeconds, normal: base?.cycleSeconds || null, rise: rise(now.cycleSeconds, base?.cycleSeconds) };
  return out;
}
export const hottest = a => { const t = a?.now?.maxTemperature || []; let k = null; t.forEach((v, j) => { if (Number.isFinite(v) && (k == null || v > t[k])) k = j; }); return k; };

// ---- What it earned ------------------------------------------------------------------------------------------------------
// An hour's profit, by the arithmetic of costs() (costs.mjs): the labour the running time stood in for, less the robot's price
// spread over its life, its upkeep, its software and its power. That sum adds up over hours, so bars of it add up to the week's.
// fig: one entry of costs().per. h: an hour of the model (planned and work in minutes, silent when nothing was read).
export function profitOf(h, { price, lifeYears, upkeepPerYear, softwarePerYear, people }, { labour, eurPerKwh, hoursPerYear }) {
  const sched = h.silent ? 0 : h.planned || 0;
  return (h.work || 0) / 60 * people * labour - (price / lifeYears + upkeepPerYear + softwarePerYear) * sched / 60 / hoursPerYear - (h.wh || 0) / 1000 * eurPerKwh;
}

// Hours put into bars by the shift (the last 7 days), the day (4 weeks) or the week (6 weeks, each ending where the data does).
// hours: [{ t, planned, work, silent, ... }] in order; value: what an hour counts for. A bar with nothing planned and nothing run
// is left out of the shifts and the weeks; a day keeps its place, so that a weekend shows as a gap.
// Returns [{ key, from, to, value, ran, planned, shift, day, part, read }], ran and planned in minutes. part: it is not over yet, or the data began in it.
export const SPANS = { shift: 7, day: 28, week: 42 };
export function barsOf(hours, by, { end, cfg, value }) {
  const first = hours[0]?.t ?? end, from = end - SPANS[by] * DAY, map = new Map();
  if (by === 'day') {
    // Every day of the span has its place, from the local date of each hour in it.
    for (let t = Math.ceil(Math.max(from, first) / HOUR) * HOUR; t < end; t += HOUR) { const d = localHour(t, cfg.timezone).date; if (!map.has(d)) map.set(d, { key: d, day: d, from: t, to: t + HOUR }); else map.get(d).to = t + HOUR; }
  }
  for (const h of hours) {
    if (h.t < from || h.t >= end) continue;
    let key, more;
    if (by === 'week') { const k = Math.ceil((end - h.t) / (7 * DAY)) - 1; key = `w${k}`; more = { from: end - (k + 1) * 7 * DAY, to: end - k * 7 * DAY, part: first > end - (k + 1) * 7 * DAY + DAY }; }
    else if (by === 'day') { key = localHour(h.t, cfg.timezone).date; more = { day: key }; }
    else { const s = shiftAt(h.t, cfg); key = s ? `${s.day}|${s.shift}` : `${localHour(h.t, cfg.timezone).date}|out`; more = { day: key.split('|')[0], shift: s ? cfg.shifts[s.shift].name : null }; }
    const b = map.get(key) || map.set(key, { key, from: h.t, to: h.t + HOUR, ...more }).get(key);
    if (by !== 'week') { b.from = Math.min(b.from, h.t); b.to = Math.max(b.to, h.t + HOUR); }
    b.value = (b.value || 0) + value(h); b.ran = (b.ran || 0) + (h.work || 0); b.planned = (b.planned || 0) + (h.silent ? 0 : h.planned || 0); b.read = b.read || !h.silent; b.due = (b.due || 0) + (h.planned || 0);
  }
  return [...map.values()].map(b => ({ shift: null, day: null, part: false, value: 0, ran: 0, planned: 0, read: false, due: 0, ...b }))
    .filter(b => by === 'day' || b.due || b.ran).sort((a, b) => a.from - b.from);
}
// The sum over the whole span, hours outside every bar included: a robot left switched on at night still uses power.
export const totalOf = (hours, by, { end, value }) => hours.reduce((n, h) => h.t >= end - SPANS[by] * DAY && h.t < end ? n + value(h) : n, 0);

// A point a day of one reading, for the line in a part's own card. hours: a robot's hourly files. pick: what an hour says, or null.
export function dailyOf(hours, pick, cfg, days = 28) {
  const by = new Map(), at = h => Date.parse(h.periodFrom) / 1000, end = hours.length ? at(hours.at(-1)) + HOUR : 0;
  for (const h of hours) { const t = at(h); if (t < end - days * DAY || !h.summary) continue; const v = pick(h.summary); if (!Number.isFinite(v)) continue;
    const d = localHour(t, cfg.timezone).date; if (!by.has(d)) by.set(d, { day: d, t, all: [] }); by.get(d).all.push(v); }
  return [...by.values()].map(({ day, t, all }) => ({ day, t, v: median(all) }));
}
