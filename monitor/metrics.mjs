// One registry of Halberd's metrics: what each measures, its unit, how it is worked out, where the data comes from,
// the levels it applies to and its basis (measured, calculated, estimated, projected). Pages read definitions from here
// and numbers from derive() (operational) or economics.mjs (financial). Uptime and OEE keep their single formula in
// scorecard.mjs (headline); derive() calls it rather than repeating it. docs/platform/08-foundation.md.
import { HEADLINE, headline } from './scorecard.mjs';

const ASSET = ['asset'], ALL = ['asset', 'line', 'site'];

// basis: measured (read from the robot or machine), calculated (arithmetic on measured records), estimated (uses an
// assumption such as a typical price), projected (scaled forward in time).
export const METRIC_DEFS = {
  // ---- Operational ------------------------------------------------------------------------------------------------
  availability: { group: 'Operational', name: 'Availability (shown as Uptime)', unit: '%', basis: 'calculated', levels: ALL, source: 'Hourly records, and shifts in Settings',
    what: 'How much of the planned time the asset was running.', how: HEADLINE.uptime.how,
    not: 'Not utilisation: availability counts only planned hours.' },
  utilisation: { group: 'Operational', name: 'Utilisation', unit: '%', basis: 'calculated', levels: ALL, source: 'Hourly records', what: 'How much of every hour on the clock the asset was running.', how: HEADLINE.utilisation.how,
    not: 'Not availability or OEE: it includes nights and weekends, so it shows the room left on the clock.' },
  performance: { group: 'Operational', name: 'Performance', unit: '%', basis: 'calculated', levels: ALL, source: 'Cycle and task times', what: 'How close the running time came to the ideal pace.',
    how: 'Cycles or tasks done times the ideal time for one, over the hours running. The ideal is the target cycle in Settings, or else the quickest quarter of the asset\'s own cycles.' },
  quality: { group: 'Operational', name: 'Quality', unit: '%', basis: 'measured', levels: ALL, source: 'Shift sign-offs (arms), tasks done first time (mobile robots, humanoids)',
    what: 'The share of output that was good.', how: 'Good units over good plus scrapped units. Left out of OEE when no counts exist.' },
  oee: { group: 'Operational', name: 'OEE', unit: '%', basis: 'calculated', levels: ALL, source: 'Availability, performance and quality', what: 'Overall equipment effectiveness.', how: HEADLINE.oee.how,
    not: 'Not utilisation: OEE is measured against planned time and the ideal pace.' },
  runtime: { group: 'Operational', name: 'Runtime', unit: 'h', basis: 'measured', levels: ALL, source: 'Hourly records', what: 'Hours the asset was running in the period.',
    how: 'Program running (arms) or working on a task (mobile robots, humanoids), added up over the period.' },
  downtime: { group: 'Operational', name: 'Downtime', unit: 'h', basis: 'calculated', levels: ALL, source: 'Hourly records and shifts', what: 'Planned hours the asset was not running.',
    how: 'Planned hours less planned hours running. Hours no reading came for are left out: what happened in them is not known. Includes faults, upkeep, waiting and charging; each is also shown on its own where the asset reports it.' },
  faultTime: { group: 'Operational', name: 'Fault time', unit: 'h', basis: 'measured', levels: ALL, source: 'Hourly records (mobile robots, humanoids)', what: 'Time stopped by a fault.', how: 'Minutes in fault, added up. Arms report stops, not their length, so arms show restart times instead.' },
  maintenanceTime: { group: 'Operational', name: 'Maintenance time', unit: 'h', basis: 'measured', levels: ALL, source: 'Maintenance events', what: 'Time taken by planned upkeep and repairs.', how: 'The length of every maintenance event, added up.' },
  failures: { group: 'Operational', name: 'Failures', unit: 'count', basis: 'measured', levels: ALL, source: 'Events', what: 'Stops that interrupted work.', how: 'Protective and emergency stops, plus fault events. Program changes are not failures.' },
  mtbf: { group: 'Operational', name: 'Mean time between failures', unit: 'h', basis: 'calculated', levels: ALL, source: 'Runtime and failures', what: 'Running hours between one failure and the next.',
    how: 'Runtime over failures. With no failures in the period, shown as "at least" the runtime.' },
  mttr: { group: 'Operational', name: 'Mean time to repair', unit: 'min', basis: 'calculated', levels: ALL, source: 'Restart times (arms), fault minutes (mobile robots, humanoids)',
    what: 'How long a failure kept the asset stopped, on average.', how: 'The time from each stop to the restart, or each fault\'s minutes, averaged over the failures whose length is known.' },
  cycleTime: { group: 'Operational', name: 'Cycle time', unit: 's', basis: 'measured', levels: ASSET, source: 'Cycles (arms), tasks (mobile robots, humanoids)', what: 'The average time for one cycle or task.', how: 'Running seconds over cycles or tasks done and failed.' },
  throughput: { group: 'Operational', name: 'Throughput', unit: 'units/h', basis: 'calculated', levels: ALL, source: 'Output and runtime', what: 'Units made per running hour.', how: 'Units over runtime. For a line, counted at its last asset.' },
  volume: { group: 'Operational', name: 'Production volume', unit: 'units', basis: 'measured', levels: ALL, source: 'Cycles times parts a cycle; tasks done', what: 'Units made.', how: HEADLINE.output.how },
  energy: { group: 'Operational', name: 'Energy', unit: 'kWh', basis: 'measured', levels: ALL, source: 'Hourly energy readings', what: 'Electricity used.', how: 'Watt-hours reported each hour, added up. Left out where an asset does not report it.' },
  energyPerUnit: { group: 'Operational', name: 'Energy per unit', unit: 'kWh/unit', basis: 'calculated', levels: ALL, source: 'Energy and volume', what: 'Electricity per unit made.', how: 'Energy over volume.' },
  taskCompletion: { group: 'Operational', name: 'Task completion', unit: '%', basis: 'measured', levels: ALL, source: 'Task records (mobile robots, humanoids)', what: 'Tasks finished first time.', how: 'Tasks done over tasks done and failed.' },
  safetyEvents: { group: 'Operational', name: 'Safety events', unit: 'count', basis: 'measured', levels: ALL, source: 'Robot safety stops and zone entries', what: 'Protective stops, emergency stops and restricted-zone entries.',
    how: 'Counted from the robot\'s own records. Halberd does not replace the certified safety system.' },
  // ---- Financial (worked out in economics.mjs) --------------------------------------------------------------------
  capex: { group: 'Financial', name: 'Capital expenditure', unit: '€', basis: 'estimated', levels: ALL, source: 'Robot costs in Settings, else typical prices', what: 'What it cost to buy and install the asset.', how: 'Price plus installation (a share of the price).' },
  opex: { group: 'Financial', name: 'Operating expenditure', unit: '€/year', basis: 'estimated', levels: ALL, source: 'Robot costs, energy price, maintenance events', what: 'What the asset costs to run each year.', how: 'Upkeep, software and energy for a year, plus finance. Depreciation is shown on its own.' },
  maintenanceCost: { group: 'Financial', name: 'Maintenance cost', unit: '€', basis: 'calculated', levels: ALL, source: 'Maintenance events and the labour rate in Settings', what: 'What recorded maintenance cost.',
    how: 'Hours of each maintenance event times the labour rate. Parts are added where a repair records them; otherwise labour only.' },
  energyCost: { group: 'Financial', name: 'Energy cost', unit: '€', basis: 'calculated', levels: ALL, source: 'Energy and the price per kWh in Settings', what: 'What the electricity cost.', how: 'kWh times the price per kWh.' },
  labourSavings: { group: 'Financial', name: 'Labour value', unit: '€/year', basis: 'estimated', levels: ALL, source: 'Runtime, the share of a person\'s work the robot does, labour rate', what: 'What the asset\'s work would cost if people did it.', how: 'Running hours a year, times the share of a person\'s work it does (half, until the factory enters its own on Money), times the labour rate.' },
  costPerHour: { group: 'Financial', name: 'Cost per operating hour', unit: '€/h', basis: 'estimated', levels: ASSET, source: 'Annual cost and runtime', what: 'What an hour of running costs.', how: 'Annual cost over running hours a year.' },
  costPerCycle: { group: 'Financial', name: 'Cost per cycle', unit: '€', basis: 'estimated', levels: ASSET, source: 'Annual cost and cycles', what: 'What one cycle or task costs.', how: 'Annual cost over cycles or tasks a year.' },
  costPerUnit: { group: 'Financial', name: 'Cost per unit', unit: '€', basis: 'estimated', levels: ALL, source: 'Annual cost and volume', what: 'The robots\' share of the cost of a unit.', how: 'Annual cost over units a year. Excludes materials and people.' },
  productionValue: { group: 'Financial', name: 'Production value', unit: '€', basis: 'estimated', levels: ALL, source: 'Volume and the value of a part in Settings', what: 'What the units made are worth.', how: 'Units times the value of a part.' },
  lostProduction: { group: 'Financial', name: 'Estimated production loss', unit: '€', basis: 'estimated', levels: ALL, source: 'Downtime, line targets, margin per part',
    what: 'What downtime cost in output that was not recovered.', how: 'Priced only at the bottleneck of a line that missed its target, at the margin per part, or at the factory\'s own cost of a stopped hour. Lost capacity elsewhere is not lost revenue.' },
  roi: { group: 'Financial', name: 'Return on investment', unit: '%/year', basis: 'projected', levels: ALL, source: 'Annual return and capital', what: 'Annual return over the capital invested.', how: 'Labour value less depreciation, finance, upkeep, software and energy, over price plus installation.' },
  payback: { group: 'Financial', name: 'Payback period', unit: 'years', basis: 'projected', levels: ALL, source: 'Capital and cash freed each year', what: 'Years until the asset has paid for itself.', how: 'Capital over labour value less running costs and finance.' },
  tco: { group: 'Financial', name: 'Total cost of ownership', unit: '€', basis: 'estimated', levels: ASSET, source: 'Capital, running costs, life, residual value', what: 'Everything the asset costs over its life.', how: 'Capital plus running costs for its life, less its value at the end.' },
};

// The sums every operational figure is built from, added across assets for a line or the site. A line's or site's
// figure comes from its added-up records, never from an average of its assets' shares.
export const SUM_KEYS = ['plannedHours', 'clockHours', 'unreadHours', 'runningHours', 'runningPlannedHours', 'cycles', 'parts', 'idealSeconds', 'safetyStops',
  'faultMin', 'maintMin', 'failures', 'repairSec', 'repairsKnown', 'good', 'scrap', 'zone', 'whKnownAssets'];
export function emptySums() { const o = Object.fromEntries(SUM_KEYS.map(k => [k, 0])); o.energyKwh = null; o.restarts = []; return o; }
export function addSums(list) {
  const o = emptySums();
  for (const x of list) {
    for (const k of SUM_KEYS) o[k] += x[k] || 0;
    if (x.energyKwh != null) o.energyKwh = (o.energyKwh || 0) + x.energyKwh;
    o.restarts.push(...(x.restarts || []));
  }
  return o;
}

// Operational figures from sums. Availability, performance, quality and OEE come from headline(), the scorecard's.
export function derive(s) {
  const h = headline({ ...s, restarts: s.restarts || [] }, { quality: s.good + s.scrap > 0 ? { good: s.good, scrap: s.scrap } : null });
  const down = !s.plannedHours && s.unreadHours ? null : Math.max(0, s.plannedHours - s.runningPlannedHours), tasks = s.good + s.scrap;
  return {
    availability: h.uptime, utilisation: h.utilisation, performance: h.performance, quality: h.quality, oee: h.oee,
    runtime: s.runningHours, downtime: down, faultTime: s.faultMin / 60, maintenanceTime: s.maintMin / 60,
    failures: s.failures, mtbf: s.failures ? s.runningHours / s.failures : null, mtbfAtLeast: s.failures ? null : s.runningHours,
    mttr: s.repairsKnown ? s.repairSec / s.repairsKnown / 60 : null,
    cycleTime: s.cycles + s.scrap > 0 ? s.runningHours * 3600 / (s.cycles + s.scrap) : null,
    throughput: s.runningHours > 0 ? s.parts / s.runningHours : null, volume: s.parts,
    energy: s.energyKwh, energyPerUnit: s.energyKwh != null && s.parts ? s.energyKwh / s.parts : null,
    taskCompletion: tasks ? s.good / tasks : null, safetyEvents: s.safetyStops + s.zone,
  };
}

// Formatting a metric's value with its unit, for tables and the definitions page.
export function fmtMetric(key, v) {
  if (v == null || Number.isNaN(v)) return 'n/a';
  const u = METRIC_DEFS[key]?.unit;
  if (u === '%' || u === '%/year') return `${(v * 100).toFixed(1)}%`;
  if (u === 'h') return `${v >= 100 ? Math.round(v).toLocaleString('en-IE') : v.toFixed(1)} h`;
  if (u === 'min') return `${v.toFixed(1)} min`;
  if (u === 's') return `${v.toFixed(1)} s`;
  if (u === 'kWh') return `${v.toFixed(1)} kWh`;
  if (u === 'kWh/unit') return `${v.toFixed(3)} kWh`;
  if (u === 'units/h') return `${v.toFixed(1)} an hour`;
  if (u === 'count' || u === 'units') return Math.round(v).toLocaleString('en-IE');
  if (u?.startsWith('€')) return v === 0 ? '€0' : Math.abs(v) < 10 ? `€${v.toFixed(Math.abs(v) < 1 ? 3 : 2)}` : `€${Math.round(v).toLocaleString('en-IE')}`;
  return String(v);
}
