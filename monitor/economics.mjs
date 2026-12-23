// The economics of every asset: what it cost to put in, what it costs a year, the labour it does, its return, ROI,
// payback and total cost of ownership, and the output it lost, priced only where demand went unmet.
// Every formula is in docs/platform/04-financials-spec.md. The period's measured figures are scaled to a year with
// 365 / days (a projection); prices are typical until the factory enters its own (estimates).
import { costTable, figuresOf, LABOUR_EUR_PER_HOUR, EUR_PER_KWH } from './costs.mjs';

// Installation as a share of the price, and the value left at the end of its life, by kind.
export const ECON_TYPICAL = { arm: { installPct: 0.15, residualPct: 0.2 }, amr: { installPct: 0.1, residualPct: 0.15 }, humanoid: { installPct: 0.1, residualPct: 0.1 } };
export function econTable(own = {}) {
  const T = costTable(own);
  return Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { ...ECON_TYPICAL[k], ...v, ...(own[k] ? Object.fromEntries(Object.entries(own[k]).filter(([, x]) => x != null && x !== '')) : {}) }]));
}
const unitsOf = r => r.parts ?? r.done ?? 0;
// Minutes of planned time not spent working that a fault or waiting stands for. Arms report powered and productive
// time, so for them it is the powered time not producing.
// An arm's lost minutes are its planned minutes not spent running (idle, from the shifts); older rows without idle
// fall back to scheduled less working.
const lostOf = r => r.kind === 'arm' ? (r.idle ?? Math.max(0, (r.sched || 0) - (r.work || 0))) : (r.fault || 0) + (r.idle || 0);

// rows: fleet rows over the period. opts: { days, own, figs (a robot's own figures by id, see figuresOf), eurPerKwh, labour, financeRate, marginPerPart, eurPerStoppedHour, lines }
// lines: [{ id, done, target }] for the same period, to tell whether lost output was demand unmet.
// now: the end of the period. A robot whose hours start later than the period does (row.since) has no whole period to scale
// to a year, so it has no yearly figures: it is listed in young, not in per. The time it lost is measured, so it is in lost.
export function economics(rows, opts = {}) {
  const { days = 7, now = null, own = {}, figs = {}, eurPerKwh = EUR_PER_KWH, labour = LABOUR_EUR_PER_HOUR, financeRate = 0, marginPerPart = 0, eurPerStoppedHour = 0, lines = [] } = opts;
  const T = econTable(own), year = 365 / days;
  const lineOf = Object.fromEntries(lines.map(L => [L.id, L]));
  // The bottleneck of each line: the robot on it with the least spare time.
  const neck = {};
  for (const r of rows) if (T[r.kind] && r.home && lineOf[r.home] && r.sched) { const s = (r.idle ?? (r.sched - r.work)) / r.sched; if (!neck[r.home] || s < neck[r.home].s) neck[r.home] = { id: r.id, s }; }
  const every = rows.filter(r => T[r.kind]).map(r => {
    const c = figuresOf(T[r.kind], figs[r.id]), workH = (r.work || 0) / 60 * year, units = unitsOf(r) * year, kwh = (r.wh || 0) / 1000 * year;
    const capital = c.price * (1 + c.installPct), residual = c.price * c.residualPct;
    const dep = (capital - residual) / c.lifeYears, fin = capital * financeRate / 2, energy = kwh * eurPerKwh;
    const run = c.upkeepPerYear + c.softwarePerYear + energy, cost = dep + fin + run;
    const labourEur = workH * c.people * labour, cash = labourEur - run - fin, ret = labourEur - cost;
    // Lost output in the period: minutes lost × units per running minute. Priced only where the line missed its target.
    const lostMin = lostOf(r), upm = r.work ? unitsOf(r) / r.work : 0, lostUnits = lostMin * upm, L = lineOf[r.home];
    // unpriced: its line was short, so the time did cost sales, and nothing says what a part is worth.
    let lostEur = null, lostNote, unpriced = false;
    if (eurPerStoppedHour > 0) { lostEur = lostMin / 60 * eurPerStoppedHour; lostNote = 'At your figure per stopped hour.'; }
    else if (!L || !L.target) lostNote = 'Not priced: no line target to tell whether the output was needed.';
    else if (L.done >= L.target) { lostEur = 0; lostNote = `Recovered: ${L.id} met its target.`; }
    else if (!(marginPerPart > 0)) { unpriced = true; lostNote = 'Not priced: add a margin per part in Settings.'; }
    else if (neck[r.home]?.id !== r.id) { lostEur = 0; lostNote = `Not the bottleneck of ${L.id}: other robots had less spare time.`; }
    else { lostEur = Math.min(lostUnits, L.target - L.done) * marginPerPart; lostNote = `${L.id} missed its target and this robot sets its pace.`; }
    return { row: r, kind: r.kind, people: c.people, typical: c.typical, capital, residual, dep, fin, energy, run, cost, labour: labourEur, cash, ret, roi: capital ? ret / capital : null,
      payback: cash > 0 ? capital / cash : null, perHour: workH ? cost / workH : null, perUnit: units ? cost / units : null,
      tco: capital - residual + (run + fin) * c.lifeYears, workH, units, util: r.availability ?? (r.sched ? r.work / r.sched : null),
      failRate: (r.done || 0) + (r.failed || 0) >= 20 ? (r.failed || 0) / ((r.done || 0) + (r.failed || 0)) : null,
      lostMin, lostUnits, lostEur, lostNote, unpriced, bottleneck: neck[r.home]?.id === r.id };
  });
  const isYoung = r => now != null && r.since != null && r.since > now - days * 86400 + 3600, per = every.filter(x => !isYoung(x.row));
  return { per, young: every.map(x => x.row).filter(isYoung), lost: [...every].filter(x => x.lostMin > 0).sort((a, b) => b.lostUnits - a.lostUnits || b.lostMin - a.lostMin), table: T, days, ...totals(per, every) };
}

function totals(per, every) {
  const s = (k, xs = per) => xs.reduce((n, x) => n + (x[k] || 0), 0);
  const capital = s('capital'), cash = s('cash'), ret = s('ret'), cost = s('cost'), units = s('units'), unpriced = every.some(x => x.unpriced);
  return { capital, cost, labour: s('labour'), run: s('run'), dep: s('dep'), fin: s('fin'), energy: s('energy'), cash, ret,
    roi: capital ? ret / capital : null, payback: cash > 0 ? capital / cash : null, perUnit: units ? cost / units : null, units, tco: s('tco'),
    lostMin: s('lostMin', every), lostUnits: s('lostUnits', every), unpriced, lostEur: !unpriced && every.some(x => x.lostEur != null) ? s('lostEur', every) : null };
}

export const median = xs => { const s = xs.filter(x => x != null).sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const pc = v => `${Math.round(v * 100)}%`, eur = v => `${v < 0 ? '−' : ''}€${Math.abs(Math.round(v)).toLocaleString('en-IE')}`;
const DRIVERS = [
  { k: 'util', bad: -1, text: (v, m) => `used ${pc(v)} of planned time against a median of ${pc(m)}` },
  { k: 'perHour', bad: 1, text: (v, m) => `costs €${v.toFixed(2)} a running hour against €${m.toFixed(2)}` },
  { k: 'failRate', bad: 1, text: (v, m) => `fails ${(v * 100).toFixed(1)}% of tasks against ${(m * 100).toFixed(1)}%` },
  { k: 'lostMin', bad: 1, text: (v, m) => `lost ${(v / 60).toFixed(1)} h to faults and waiting against ${(m / 60).toFixed(1)} h` },
];
// The assets with the lowest annual return, and the two drivers furthest on the wrong side of the median for their kind.
export function weakest(E, n = 5) {
  if (E.per.length < 2) return [];
  return [...E.per].sort((a, b) => a.ret - b.ret).slice(0, n).map(x => {
    const peers = E.per.filter(p => p.kind === x.kind).length >= 3 ? E.per.filter(p => p.kind === x.kind) : E.per;
    const medRet = median(peers.map(p => p.ret));
    const reasons = DRIVERS.map(D => { const v = x[D.k], m = median(peers.map(p => p[D.k])); if (v == null || m == null || m === 0) return null;
      const gap = (v - m) / Math.abs(m) * D.bad; return gap > 0.05 ? { gap, text: D.text(v, m) } : null; }).filter(Boolean).sort((a, b) => b.gap - a.gap).slice(0, 2);
    return { x, medRet, peers: peers === E.per ? 'the fleet' : 'its kind', reasons: reasons.map(r => r.text),
      text: `Annual return ${eur(x.ret)}, against a median of ${eur(medRet)} for ${peers === E.per ? 'the fleet' : `${x.kind === 'amr' ? 'mobile robots' : x.kind === 'arm' ? 'robot arms' : 'humanoids'}`}.${reasons.length ? ` It ${reasons.map(r => r.text).join(', and ')}.` : x.ret < medRet * 0.95 && peers === E.per ? ' Its drivers are close to the median: its kind costs more to own.' : ''}` };
  });
}

// ---- Scenarios -------------------------------------------------------------------------------------------------
const scale = (r, f) => ({ ...r, work: r.work * f, done: (r.done || 0) * f, parts: r.parts != null ? r.parts * f : undefined, wh: (r.wh || 0) * (1 + (f - 1) * 0.8) });
const medianRow = (rows, kind) => { const of = rows.filter(r => r.kind === kind && r.sched); if (!of.length) return null; const s = [...of].sort((a, b) => a.work - b.work); return s[Math.floor((s.length - 1) / 2)]; };
export const SCENARIOS = {
  util: { label: 'Raise utilisation', param: 'By how much (%)', apply: (rows, p) => rows.map(r => r.sched ? scale(r, Math.min(1 + p / 100, r.sched / Math.max(1, r.work))) : r) },
  downtime: { label: 'Cut downtime', param: 'By how much (%)', apply: (rows, p) => rows.map(r => { if (!r.work) return r; const back = lostOf(r) * p / 100; return { ...scale(r, (r.work + back) / r.work), fault: (r.fault || 0) * (1 - p / 100), idle: r.idle != null ? r.idle * (1 - p / 100) : r.idle }; }) },
  add: { label: 'Add a robot', param: 'Kind', apply: (rows, kind) => { const m = medianRow(rows, kind); return m ? [...rows, { ...m, id: 'new', name: 'New robot', home: null }] : null; } },
  replace: { label: 'Replace an asset', param: 'Asset', apply: (rows, id) => { const old = rows.find(r => r.id === id), m = old && medianRow(rows.filter(r => r.id !== id), old.kind); return old && m ? rows.map(r => r.id === id ? { ...m, id: 'new', name: `New ${old.name}`, home: old.home } : r) : null; } },
  hours: { label: 'Extend operating hours', param: 'Hours a week', apply: (rows, p, days) => rows.map(r => { if (!r.sched) return r; const add = p * 60 * days / 7, f = (r.work + add * r.work / r.sched) / r.work; return { ...scale(r, f), sched: r.sched + add }; }) },
};
// Before and after, the difference, and what the decision costs up front. Projected and hypothetical.
export function scenario(rows, type, param, opts) {
  const S = SCENARIOS[type]; if (!S) return null;
  const after = S.apply(rows, param, opts.days || 7); if (!after) return { ok: false };
  const a = economics(rows, opts), b = economics(after, opts); if (!a.per.length && rows.length) return { ok: false };   // nothing with a full week behind it
  let invest = b.capital - a.capital;
  if (type === 'replace') { const old = a.per.find(x => x.row.id === param); invest = (b.per.find(x => x.row.id === 'new')?.capital || 0) - (old?.residual || 0); }
  return { ok: true, before: a, after: b, invest, label: S.label };
}
// ROI and payback when one input moves ±share, largest swing first.
export function sensitivity(rows, opts, share = 0.2) {
  const run = (o, rs = rows) => economics(rs, { ...opts, ...o });
  const own = k => f => Object.fromEntries(Object.entries(econTable(opts.own)).map(([kind, v]) => [kind, { ...(opts.own?.[kind] || {}), [k]: v[k] * f }]));
  const each = k => f => Object.fromEntries(Object.entries(opts.figs || {}).map(([id, v]) => [id, +v[k] > 0 ? { ...v, [k]: v[k] * f } : v]));
  const base = run({});
  const tests = [
    { label: 'Labour cost', run: f => run({ labour: (opts.labour || LABOUR_EUR_PER_HOUR) * f }) },
    { label: 'Utilisation', run: f => run({}, rows.map(r => r.sched ? scale(r, Math.min(f, r.sched / Math.max(1, r.work))) : r)) },
    { label: 'Robot price', run: f => run({ own: own('price')(f), figs: each('price')(f) }) },
    { label: 'Upkeep', run: f => run({ own: own('upkeepPerYear')(f), figs: each('runEurPerMonth')(f) }) },
  ];
  return { base, rows: tests.map(t => { const lo = t.run(1 - share), hi = t.run(1 + share); return { label: t.label, lo: lo.roi, hi: hi.roi, loPay: lo.payback, hiPay: hi.payback, swing: Math.abs((hi.roi ?? 0) - (lo.roi ?? 0)) }; }).sort((a, b) => b.swing - a.swing) };
}
