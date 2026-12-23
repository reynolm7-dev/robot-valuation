// A line of cells: F6 bottleneck finder, F15 what-if planner and F14 try before you buy. Pure functions.
// A line is its stations in order, each with the hourly summaries of its robot (one site folder per robot).
// The simulation is a step-by-step model of a serial line with buffers between stations, driven by each station's
// real recorded cycle times and stops, so its answers come from how the line actually runs. What a line makes is always
// the count: the simulation only says by how much a change would move it. Robots that aren't one line (oneLine) are
// separate cells, and a change at one of them is worked out from that cell alone.
import { fromWire } from './rules.mjs';

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// What each station did: cycle times, stops per producing hour, typical stop length, share of time producing.
// week: its cycles from weekFrom on. onHours: how long it was switched on.
export function stationProfile(name, hours, { from = -Infinity, to = Infinity, weekFrom = from } = {}) {
  const hs = hours.filter(h => h.summary?.samples).map(h => fromWire(h.summary)).filter(s => s.from >= from && s.from < to);
  const cycles = hs.flatMap(s => s.cycles.map(c => c.seconds));
  const powered = hs.reduce((t, s) => t + s.poweredMinutes, 0);
  const producing = hs.reduce((t, s) => t + (s.productiveShare ?? 0) * s.poweredMinutes, 0);
  const stops = hs.flatMap(s => s.stops).length + hs.flatMap(s => s.programStops).length;
  // The simulation loses the robot's measured non-producing time as outages. Most of that time is breaks and waiting,
  // not the few safety stops, so dividing it by the stop count made day-long outages, and whether one landed in the
  // simulated week decided the answer. It is lost as outages of at most 10 minutes instead: the same availability,
  // spread evenly. stopsPerHour stays the real count, for showing.
  const lostS = Math.max(0, powered - producing) * 60, each = stops ? lostS / stops : Infinity;
  const downSeconds = hs.length ? Math.max(30, Math.min(each, 600)) : 60;
  return { name, cycles, cycleSeconds: median(cycles), week: hs.reduce((n, s) => n + (s.from >= weekFrom ? s.cycles.length : 0), 0), onHours: powered / 60, busyShare: powered ? producing / powered : null,
    stopsPerHour: producing ? stops / (producing / 60) : 0, producingHours: producing / 60,
    stopSeconds: downSeconds, downPerHour: producing && lostS ? lostS / downSeconds / (producing / 60) : 0 };
}

// Do the robots work as one line, every part passing each of them in turn? What the factory says in Settings (flow: 'line'
// or 'cells'), or else their counts: on a line each robot does about as many cycles as the next one.
export function oneLine(profiles, flow = null) {
  const n = profiles.map(p => p.cycles.length), least = Math.min(...n);
  if (n.length < 2 || !least) return false;
  return flow ? flow === 'line' : Math.max(...n) <= least * 1.15;
}

// A site's robots, in the order parts pass them, over the same days: the last two weeks up to the end of the data, or since
// the newest of them was connected. robots: [{ name, hours }]. weeks: how long that is. said: Settings says which it is.
export function lineOf(robots, { end, flow = null, partsPerCycle = 1, days = 14 } = {}) {
  const first = r => Math.min(Infinity, ...r.hours.filter(h => h.summary?.samples).map(h => Date.parse(h.periodFrom) / 1000)), begun = robots.map(first).filter(Number.isFinite);
  const from = Math.max(end - days * 86400, ...begun), profiles = robots.map(r => stationProfile(r.name, r.hours, { from, to: end, weekFrom: Math.max(from, end - 7 * 86400) }));
  return { one: oneLine(profiles, flow), said: !!flow, profiles, partsPerCycle, weeks: Math.max((end - from) / (7 * 86400), 1 / 7) };
}

// The stations of one line, as simulate() needs them. Every part passes every robot, so a robot's work on one part is its
// cycle times its cycles over the parts the line made (the last robot counts those): half a cycle for a robot that takes
// two parts at a time, and less of the line's clock for one that also runs when the others are off. And a robot on a line
// stands still mostly because it waits for the others, which the simulation adds itself: only as much of its lost time
// counts as its own as the busiest robot loses, the one that waits least. Checked against lines whose answer is known.
export function asLine(profiles, { partsPerCycle = 1 } = {}) {
  const last = profiles.at(-1), parts = last.cycles.length * partsPerCycle, loss = Math.min(0.99, 1 - Math.max(...profiles.map(p => p.busyShare ?? 0)));
  return profiles.map(p => { const k = parts && p.cycles.length ? p.cycles.length / parts * hoursOver(last, p) : 1;
    return { ...p, cycles: p.cycles.map(c => c * k), downPerHour: loss / (1 - loss) * 3600 / p.stopSeconds }; });
}
const hoursOver = (a, b) => a.onHours && b.onHours ? a.onHours / b.onHours : 1;

// What a change would do in a week. change: { station, parallel } | { station, speed } | { station, lessDownS } |
// { station, moreHours } | { remove: station } (the most any change there can add). On a line: in the line's parts, the
// counted week times the change the simulation finds, and who sets the pace after a second robot (next). In separate cells:
// in the cycles of that cell, and upTo says that a second robot adds as many again only if there is work for it. In euro
// only where the count is of finished parts.
export function tryChange(line, change, { hoursPerWeek = 80, eurPerPart = null } = {}) {
  const { one, profiles, partsPerCycle = 1, weeks = 2 } = line, last = profiles.at(-1), at = profiles.find(p => p.name === (change.station ?? change.remove)) || last, seen = one || at === last;
  const before = (one ? last : at).week * (seen ? partsPerCycle : 1);
  const share = change.moreHours ? change.moreHours / (one ? hoursPerWeek : at.onHours / weeks)
    : one ? Math.max(change.speed < 1 ? -1 : 0, whatIf(asLine(profiles, line), change, { hoursPerWeek: 80 }).change || 0)
    : change.parallel ? change.parallel - 1 : change.speed ? change.speed - 1 : (change.lessDownS || 0) / 3600;
  const ranked = profiles.filter(p => p.busyShare != null).sort((a, b) => b.busyShare - a.busyShare), next = one && change.parallel && ranked[0] === at ? ranked[1].busyShare > at.busyShare / change.parallel ? ranked[1] : at : null;
  return { one, at: at.name, unit: seen ? 'part' : 'cycle', before, share, extra: before * share, upTo: !one && !!change.parallel, next, eurPerWeek: seen && eurPerPart != null ? before * share * eurPerPart : null };
}

// A planned cell (planCell) in place of a robot: its seconds are for one part, it works the hours that robot works and
// stops as often, because a new arm doesn't end the jams and waits of the cell around it.
export function tryPlanned(line, plan, { replace, eurPerPart = null } = {}) {
  const { one, profiles, partsPerCycle = 1 } = line, at = profiles.find(p => p.name === replace), now = at.cycleSeconds * (one ? at.cycles.length / (profiles.at(-1).cycles.length * partsPerCycle) : 1);
  return tryChange(line, { station: replace, speed: now / plan.cycleSeconds }, { eurPerPart });
}

// F6: in a line, the station that is producing most of the time while the others wait is the one holding it up. In separate
// cells (one: false) it is the one with the least spare time, and holds up nobody but itself.
// worth: { eurPerPart, partsPerWeek } to put a euro figure on speeding it up to match the next busiest station.
export function bottleneck(profiles, { eurPerPart = null, partsPerWeek = null, one = true } = {}) {
  const ranked = profiles.filter(p => p.busyShare != null).sort((a, b) => b.busyShare - a.busyShare);
  if (ranked.length < 2) return null;
  const [b, next] = ranked;
  // If the bottleneck were only as busy as the next station, the line could make this much more.
  const gain = one ? b.busyShare / Math.max(next.busyShare, 0.01) - 1 : null;
  const extraParts = one && partsPerWeek != null ? partsPerWeek * gain : null;
  return { one, station: b.name, busyShare: b.busyShare, next: next.name, nextBusyShare: next.busyShare, gain,
    extraPartsPerWeek: extraParts, eurPerWeek: extraParts != null && eurPerPart != null ? extraParts * eurPerPart : null };
}

// Deterministic random numbers, so the same question gives the same answer.
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

// Simulates a serial line for `hours`. stations: [{ name, cycles: [seconds...], stopsPerHour, stopSeconds,
// speed (1 = as recorded, 1.1 = 10% faster), parallel (robots doing this step side by side) }]. buffer: parts that fit
// between two stations. Returns parts made and each station's share of time busy, starved and blocked.
export function simulate(stations, { hours = 40, buffer = 2, seed = 7 } = {}) {
  const rand = rng(seed), end = hours * 3600;
  const st = stations.map(s => ({ ...s, speed: s.speed ?? 1, parallel: s.parallel ?? 1,
    slots: Array(s.parallel ?? 1).fill(null).map(() => ({ busyUntil: 0, holding: false })), busy: 0, blocked: 0, starved: 0, downUntil: 0 }));
  const buf = Array(stations.length + 1).fill(0);
  buf[0] = Infinity;                      // raw material is always there
  const pick = s => s.cycles.length ? s.cycles[Math.floor(rand() * s.cycles.length)] / s.speed : 10;
  let made = 0;
  const DT = 0.5;
  for (let t = 0; t < end; t += DT) {
    for (let i = st.length - 1; i >= 0; i--) {
      const s = st[i];
      if (t < s.downUntil) continue;
      if (rand() < (s.downPerHour ?? s.stopsPerHour) * DT / 3600) { s.downUntil = t + s.stopSeconds * (0.5 + rand()); continue; }
      for (const slot of s.slots) {
        if (slot.busyUntil > t) { s.busy += DT / s.parallel; continue; }
        if (slot.holding) {                     // finished a part: pass it on if there's room
          const room = i === st.length - 1 || buf[i + 1] < buffer;
          if (room) { slot.holding = false; if (i === st.length - 1) made++; else buf[i + 1]++; }
          else { s.blocked += DT / s.parallel; continue; }
        }
        if (buf[i] > 0) { buf[i]--; slot.busyUntil = t + pick(s); slot.holding = true; }
        else s.starved += DT / s.parallel;
      }
    }
  }
  const share = v => v / end;
  return { hours, parts: made, partsPerHour: made / hours,
    stations: st.map(s => ({ name: s.name, busy: share(s.busy), blocked: share(s.blocked), starved: share(s.starved) })) };
}

// F15: today against a change. change: { station, speed } | { station, parallel } | { remove: station } |
// { add: { after, name, cycles } } | { hoursPerWeek } | { station, lessDownS } (that many fewer seconds lost per
// producing hour: what fixing a repeated stop cause gives back). eurPerPart turns parts into euro.
export function whatIf(stations, change, { hoursPerWeek = 40, eurPerPart = null, ...opts } = {}) {
  const base = simulate(stations, { hours: hoursPerWeek, ...opts });
  let next = stations.map(s => ({ ...s })), hours = hoursPerWeek;
  if (change.hoursPerWeek) hours = change.hoursPerWeek;
  if (change.station) next = next.map(s => s.name === change.station ? { ...s, ...(change.speed && { speed: change.speed }), ...(change.parallel && { parallel: change.parallel }),
    ...(change.lessDownS && { downPerHour: Math.max(0, (s.downPerHour ?? s.stopsPerHour) - change.lessDownS / s.stopSeconds) }) } : s);
  if (change.remove) next = next.filter(s => s.name !== change.remove);
  if (change.add) { const k = next.findIndex(s => s.name === change.add.after); next.splice(k + 1, 0, { stopsPerHour: 0, stopSeconds: 60, ...change.add }); }
  const after = simulate(next, { hours, ...opts });
  const diff = after.parts - base.parts;
  return { base, after, extraPartsPerWeek: diff, change: base.parts ? diff / base.parts : null, eurPerWeek: eurPerPart != null ? diff * eurPerPart : null };
}

// F14: a planned robot's reach and cycle time from its maker's data, before buying it.
// Joint speed limits in degrees a second and reach in mm, as remembered from Universal Robots' data sheets: check
// them against the current data sheet before quoting a factory (the UR20's are the least certain).
export const UR_MODELS = {
  UR3e: { reachMm: 500, payloadKg: 3, jointDegS: [180, 180, 180, 360, 360, 360] },
  UR5e: { reachMm: 850, payloadKg: 5, jointDegS: [180, 180, 180, 180, 180, 180] },
  UR10e: { reachMm: 1300, payloadKg: 12.5, jointDegS: [120, 120, 180, 180, 180, 180] },
  UR16e: { reachMm: 900, payloadKg: 16, jointDegS: [120, 120, 180, 180, 180, 180] },
  UR20: { reachMm: 1750, payloadKg: 20, jointDegS: [60, 60, 90, 137, 137, 137] },
};
// points: [{ name, x, y, z (mm from the robot's base), joints (degrees, optional) }], visited in order and back to the
// first. Move time per step: the slowest joint's angle at a set share of its top speed, plus acceleration, plus a
// settle time at each point. Without joint angles, a straight-line move at a set tool speed.
export function planCell(model, points, { payloadKg = 0, speedShare = 0.6, toolMmS = 500, settleS = 0.3, gripS = 0.4 } = {}) {
  const m = UR_MODELS[model];
  if (!m) throw new Error(`unknown model ${model}; known: ${Object.keys(UR_MODELS).join(', ')}`);
  const out = points.map(p => ({ name: p.name, distMm: Math.hypot(p.x, p.y, p.z ?? 0) }));
  const unreachable = out.filter(p => p.distMm > m.reachMm * 0.95);   // the last 5% of reach is slow and awkward
  let seconds = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (a.joints && b.joints) seconds += Math.max(...a.joints.map((q, j) => Math.abs(b.joints[j] - q) / (m.jointDegS[j] * speedShare))) + 0.4;
    else seconds += Math.hypot(b.x - a.x, b.y - a.y, (b.z ?? 0) - (a.z ?? 0)) / toolMmS + 0.4;
    seconds += settleS + gripS;
  }
  return { model, reachMm: m.reachMm, payloadOk: payloadKg <= m.payloadKg, unreachable: unreachable.map(p => p.name), cycleSeconds: seconds,
    // A prediction is only trusted within 10%; this range is what the factory should expect.
    range: [seconds * 0.9, seconds * 1.1] };
}

// F14 on the real line: replace or add a station with the planned cell and simulate.
export function tryBeforeYouBuy(stations, plan, { replace = null, after = null, hoursPerWeek = 40, eurPerPart = null, ...opts } = {}) {
  const cycles = Array.from({ length: 50 }, (_, k) => plan.cycleSeconds * (0.95 + 0.1 * k / 49));
  const station = { name: `${plan.model} (planned)`, cycles, stopsPerHour: 0.5, stopSeconds: 60 };
  const next = replace ? stations.map(s => s.name === replace ? station : s)
    : (() => { const k = stations.findIndex(s => s.name === after); const n = stations.slice(); n.splice(k + 1, 0, station); return n; })();
  const base = simulate(stations, { hours: hoursPerWeek, ...opts }), with_ = simulate(next, { hours: hoursPerWeek, ...opts });
  return { base, after: with_, change: base.parts ? with_.parts / base.parts - 1 : null,
    eurPerWeek: eurPerPart != null ? (with_.parts - base.parts) * eurPerPart : null };
}

// Usage: node monitor/line.mjs line.json
// line.json: { "stations": [{ "name": "Load", "dir": "monitor/runs/cell-1" }, ...], "hoursPerWeek": 80, "eurPerPart": 2.5,
//   "whatIf": [{ "station": "Machine", "parallel": 2 }, { "hoursPerWeek": 120 }],
//   "plan": { "model": "UR10e", "payloadKg": 8, "replace": "Load", "points": [{ "name": "pick", "x": 600, "y": 200, "z": 0 }, ...] } }
// Prints the bottleneck, each what-if and the planned cell as JSON.
if (globalThis.process?.argv?.[1]?.endsWith('line.mjs')) {
  const fs = await import('node:fs'), path = await import('node:path');
  const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const stations = cfg.stations.map(s => stationProfile(s.name, fs.readdirSync(s.dir).filter(n => n.startsWith('summary-') && n.endsWith('.json'))
    .map(n => JSON.parse(fs.readFileSync(path.join(s.dir, n), 'utf8')))));
  const opts = { hoursPerWeek: cfg.hoursPerWeek ?? 40, eurPerPart: cfg.eurPerPart ?? null };
  const today = simulate(stations, { hours: opts.hoursPerWeek });
  const out = { today: { partsPerWeek: today.parts, stations: today.stations },
    bottleneck: bottleneck(stations, { eurPerPart: opts.eurPerPart, partsPerWeek: today.parts }),
    whatIf: (cfg.whatIf ?? []).map(c => { const r = whatIf(stations, c, opts); return { change: c, extraPartsPerWeek: r.extraPartsPerWeek, share: r.change, eurPerWeek: r.eurPerWeek }; }) };
  if (cfg.plan) {
    const plan = planCell(cfg.plan.model, cfg.plan.points, { payloadKg: cfg.plan.payloadKg ?? 0 });
    const t = tryBeforeYouBuy(stations, plan, { replace: cfg.plan.replace, after: cfg.plan.after, ...opts });
    out.plan = { ...plan, lineChange: t.change, eurPerWeek: t.eurPerWeek };
  }
  console.log(JSON.stringify(out, null, 2));
}
