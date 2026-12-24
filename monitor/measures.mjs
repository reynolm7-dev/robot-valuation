// app engine
// Your own measures and dashboard tiles: a measure is one figure and one operation on another, both picked from the lists
// here. Nothing typed is ever run. The figures are those of metrics.mjs (derive), so a dashboard shows the same numbers as
// the rest of the app. Only totals can be put together, and only subtracted or shared within one kind of total.
import { METRIC_DEFS, fmtMetric } from './metrics.mjs';
import { factsOf, sumsOf } from './model.mjs';

// total: the kind of total it is, or null for a share or an average, which can be shown but not worked on.
const F = (label, total = null, many = null, one = null) => ({ label, total, many, one });
export const FIGURES = {
  volume: F('Parts made', 'units', 'parts', 'part'),
  runtime: F('Running hours', 'hours', 'running hours', 'running hour'),
  downtime: F('Planned hours not running', 'hours', 'hours not running', 'hour not running'),
  faultTime: F('Fault time', 'hours', 'hours of faults', 'hour of faults'),
  maintenanceTime: F('Maintenance time', 'hours', 'hours of maintenance', 'hour of maintenance'),
  failures: F('Stops that interrupted work', 'events', 'stops', 'stop'),
  safetyEvents: F('Safety events', 'events', 'safety events', 'safety event'),
  energy: F('Energy used', 'kWh', 'kWh', 'kWh'),
  availability: F('Uptime'), utilisation: F('Utilisation'), performance: F('Performance'), quality: F('Quality'), oee: F('OEE'),
  cycleTime: F('Average cycle time'), throughput: F('Parts a running hour'), energyPerUnit: F('Energy a part'), mttr: F('Average time to restart'), mtbf: F('Running hours between stops'),
};
export const OPS = {
  per: { label: 'for each', times: 1 },
  per100: { label: 'per 100', times: 100 },
  per1000: { label: 'per 1,000', times: 1000 },
  minus: { label: 'less', same: true },
  share: { label: 'as a share of', same: true },
};
const own = (o, k) => Object.hasOwn(o, k);
export const whatOf = key => METRIC_DEFS[key]?.what || '';
export const howOf = key => METRIC_DEFS[key]?.how || '';

export function checkMeasure(def) {
  if (!String(def?.name ?? '').trim()) return 'Give the measure a name.';
  const a = own(FIGURES, def.a) && FIGURES[def.a], b = own(FIGURES, def.b) && FIGURES[def.b], op = own(OPS, def.op) && OPS[def.op];
  if (!a || !b || !op) return 'Pick both figures and what to do with them from the lists.';
  if (!a.total || !b.total) return 'Only totals can be worked on: parts, hours, stops and energy. A share or an average can go on a dashboard as it is.';
  if (def.a === def.b) return 'Pick two different figures.';
  if (op.same && a.total !== b.total) return `${a.label} and ${b.label.toLowerCase()} are different kinds of figure, so one can't be taken from the other or shared into it.`;
  return null;
}
export function measureValue(def, figures) {
  if (checkMeasure(def)) return null;
  const a = figures[def.a], b = figures[def.b], op = OPS[def.op];
  if (a == null || b == null) return null;
  if (def.op === 'minus') return a - b;
  if (!(b > 0)) return null;
  return def.op === 'share' ? a / b : a / b * op.times;
}
const num = (v, d = 1) => v.toLocaleString('en-IE', { minimumFractionDigits: d, maximumFractionDigits: d });
export function measureText(def, figures) {
  const v = measureValue(def, figures);
  if (v == null) return 'Not known';
  const a = FIGURES[def.a], b = FIGURES[def.b];
  if (def.op === 'share') return `${num(v * 100)}%`;
  if (def.op === 'minus') return a.total === 'hours' ? `${num(v)} h` : a.total === 'kWh' ? `${num(v)} kWh` : num(v, 0);
  const size = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 1 || v === 0 ? 1 : 2;
  return `${num(v, size)} ${a.many} ${def.op === 'per' ? `a ${b.one.replace(/^a /, '')}` : `per ${OPS[def.op].times.toLocaleString('en-IE')} ${b.many}`}`;
}
export function measureHow(def) {
  if (checkMeasure(def)) return 'This measure can no longer be worked out.';
  const a = FIGURES[def.a].label, b = FIGURES[def.b].label.toLowerCase(), op = OPS[def.op];
  return def.op === 'minus' ? `${a} less ${b}.` : def.op === 'share' ? `${a} as a share of ${b}.` : `${a} divided by ${b}${op.times > 1 ? `, per ${op.times.toLocaleString('en-IE')}` : ''}.`;
}
// Arms report stops, not how long a fault or upkeep took (metrics.mjs), so a total of nothing is not known for them.
// feeds: how each asset in scope reports ('arm', 'fleet' or 'machine').
export function known(figures, feeds) {
  const out = { ...figures };
  if (!feeds.some(f => f === 'fleet' || f === 'machine')) out.faultTime = null;
  if (!feeds.includes('fleet') && !(out.maintenanceTime > 0)) out.maintenanceTime = null;
  return out;
}
// The figures of the whole site or one asset, and which part of it a figure covers where that isn't all: { figures, covers }.
// The site's figures are its robots', as on the scorecard, but its fault time is that of everything that reports one: a
// machine's alarms stop work as much as a robot's fault.
export function figuresOf(M, scope, period) {
  const inside = M.assets.filter(a => !scope.asset || a.id === scope.asset), feeds = inside.map(a => a.feed), has = f => feeds.includes(f), figures = known(factsOf(M, scope, period), feeds), covers = {};
  if (figures.faultTime != null && !scope.asset) figures.faultTime = sumsOf(M, { machines: true }, period).faultMin / 60;
  const who = [has('machine') && 'the machines', has('fleet') && 'the mobile robots and humanoids'].filter(Boolean).join(' and ');
  if (figures.faultTime != null && has('arm')) covers.faultTime = `Covers ${who} only: robot arms report their stops, not how long a fault lasted.`;
  if (figures.maintenanceTime != null && (has('arm') || has('machine'))) covers.maintenanceTime = has('fleet') ? 'Covers upkeep the mobile robots and humanoids report, and repairs written down with the hours they took.' : 'Covers only repairs written down with the hours they took.';
  return { figures, covers, machines: !scope.asset && has('machine') };
}
export const coversOf = (key, def, covers) => def ? [...new Set([covers[def.a] && `${FIGURES[def.a].label}: ${covers[def.a][0].toLowerCase()}${covers[def.a].slice(1)}`, covers[def.b] && `${FIGURES[def.b].label}: ${covers[def.b][0].toLowerCase()}${covers[def.b].slice(1)}`].filter(Boolean))].join(' ') : covers[key] || '';
export const tileText = (key, figures) => figures[key] == null ? 'Not known' : fmtMetric(key, figures[key]);
// The tiles of a saved dashboard that still mean something: a figure, or 'm:<id>' of a measure that exists.
export function cleanTiles(tiles, measures = []) {
  return [...new Set(tiles || [])].filter(t => typeof t === 'string' && (t.startsWith('m:') ? measures.some(m => `m:${m.id}` === t) : own(FIGURES, t))).slice(0, 12);
}
