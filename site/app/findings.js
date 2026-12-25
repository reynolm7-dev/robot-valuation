// The findings record for the site in view (engine/ledger.js): every problem the checks found, from the first reading to the
// checked result, with what people said about it from the site settings. Worked out the first time something asks for it, then
// kept until the data, the tasks, the repairs or the answers change. George, the findings pages and the pilot report all
// read it here, so they give the same figures.
import { ledger, totals, trialCount, keptOpen, repairCameBack } from './engine/ledger.js';
import { stopStory } from './engine/stops.js';
import { machineDays } from './engine/machines.js';
import { fleetDays } from './engine/fleet.js';
import { state, analysis, nameOf, dataEnd, ppc, eurPart } from './app.js';
import { fleetEnd, dShort } from './command.js';

// The slow half: each robot's stops, and each machine's and mobile robot's checks day by day. Once per load of the data.
let read = { robots: null };
function readings() {
  if (read.robots === state.robots) return read;
  const F = state.data.fleet, byId = new Map();
  for (const h of F?.hours || []) { if (!byId.has(h.id)) byId.set(h.id, []); byId.get(h.id).push(h); }
  read = { robots: state.robots, stories: new Map(state.robots.map(r => [r.serial, r.events.map(e => ({ ...stopStory(e), id: e.id ?? null }))])),
    others: [...state.machines.map(({ m }) => ({ id: `m:${m.id}`, name: m.machine.name, area: m.machine.area || null, kind: 'machine', days: machineDays(m) })),
      ...(F?.robots || []).map(R => ({ id: R.id, name: R.id, area: R.area, kind: R.kind, days: fleetDays(R, byId.get(R.id) || []) }))] };
  return read;
}
// From when the stops are held with the readings around them: a real site keeps the last 14 days of them, 40 at most
// (data.js). null: all of them are.
export const stopsSince = () => { if (state.data.demo) return null; const ev = state.data.events || []; return Math.max(Date.now() / 1000 - 14 * 86400, ev.length >= 40 ? Math.min(...ev.map(e => e.at)) : 0); };
export const storiesOf = serial => readings().stories.get(serial) || [];

let kept = { key: [], value: null };
export function siteFindings() {
  const s = state.data.settings, key = [state.robots, s.work, s.fixes, s.findings, s.robots, ppc(), eurPart()];
  if (kept.value && key.every((v, i) => v === kept.key[i])) return kept.value;
  const { stories, others } = readings(), held = stopsSince();
  const arms = state.robots.map(r => { const a = analysis(r); return { id: r.serial, name: nameOf(r), area: r.robot?.area || s.robots?.[r.serial]?.area || null, hours: r.hours, events: r.events, stories: stories.get(r.serial), stopsSince: held, hoursSince: state.data.demo ? null : Date.now() / 1000 - 42 * 86400, weekly: a?.findings, base: a?.base }; });
  const list = ledger({ arms, others, work: s.work || [], fixes: s.fixes || [], stored: s.findings || [], now: dataEnd() || fleetEnd(state.data.fleet), partsPerCycle: ppc(), eurPerPart: eurPart() });
  // A trial's findings are about the robots that are connected, not the machines the demo simulates beside them.
  return (kept = { key, value: { list, totals: totals(list), trial: trialCount(list, state.robots.map(r => r.serial)) } }).value;
}
// What the start-up code asks of the record once it is here: the open findings this week's readings no longer flag, and whether a
// repair someone wrote down was followed by the same problem.
export const stillOpen = () => keptOpen(siteFindings().list, dShort);
export const cameBack = fix => repairCameBack(siteFindings().list, fix);
