// Anomalies: each asset's day checked against its own recent history, with a stated method so anyone can redo it.
//
// Method (docs/platform/03-intelligence-spec.md, 3.1):
//   one value a working day per asset and metric (days with no planned time, and hours or days no readings came for, are left
//   out, not counted as zero);
//   a figure that moves with how long the day was planned for (time and output for each planned hour, energy for each unit)
//   only compares days of about the same length (LIKE), so a morning half way through, or a Sunday with two hours of an
//   unattended night shift, isn't read as a drop;
//   baseline: the previous BASE_DAYS working days, at least MIN_DAYS, or the metric is "not enough history";
//   expected: the baseline's median; spread: 1.4826 × the median absolute deviation, never below the metric's floor;
//   robust score z = (observed − expected) / spread, counted only in the bad direction;
//   |z| ≥ ACT_Z is Act now, |z| ≥ WATCH_Z is Watch. Runs of days in a row are reported once, at their worst.
export const BASE_DAYS = 14, MIN_DAYS = 5, WATCH_Z = 2.5, ACT_Z = 3.5, CHECK_DAYS = 7, LIKE = 0.8;

// bad: +1 when higher is worse, −1 when lower is worse. floor(expected): the smallest spread allowed. perPlan: a figure that
// moves with the length of the day. arm: what it means on a robot arm, which has no battery and logs no charging.
export const METRICS = {
  util: { label: 'Utilisation of planned time', unit: '%', bad: -1, perPlan: true, floor: () => 0.03, fmt: v => `${Math.round(v * 100)}%`, diff: d => `${d > 0 ? '+' : '−'}${Math.abs(Math.round(d * 100))} pts`,
    means: 'Less of its planned time was spent working: look at waiting, faults and charging that day.', arm: 'Less of its planned time was spent working: look at waiting and stops that day.' },
  cycle: { label: 'Cycle or task time', unit: 's', bad: 1, floor: e => Math.max(0.5, e * 0.03), fmt: v => `${v.toFixed(1)} s`, diff: d => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} s`,
    means: 'Each cycle took longer: wear, a slower program, waiting inside the cycle or a part change can do this.' },
  fail: { label: 'Failure rate', unit: '%', bad: 1, floor: () => 0.005, fmt: v => `${(v * 100).toFixed(1)}%`, diff: d => `${d > 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(1)} pts`,
    means: 'More tasks failed than usual: look at the failure reasons for that day.' },
  energy: { label: 'Energy per unit', unit: 'Wh', bad: 1, perPlan: true, floor: e => Math.max(0.1, e * 0.04), fmt: v => `${v.toFixed(1)} Wh`, diff: d => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} Wh`,
    means: 'Each unit drew more power: friction, a heavier load or a battery losing capacity can do this.', arm: 'Each unit drew more power: friction or a heavier load can do this.' },
  output: { label: 'Output per planned hour', unit: 'units/h', bad: -1, perPlan: true, floor: e => Math.max(0.5, e * 0.05), fmt: v => v.toFixed(v < 100 ? 1 : 0), diff: d => `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(Math.abs(d) < 100 ? 1 : 0)}`,
    means: 'Fewer units an hour than usual: see the other metrics for this asset that day, and its line.' },
};

export const median = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
export function robust(xs) { const m = median(xs); return { median: m, mad: median(xs.map(x => Math.abs(x - m))) }; }

// hours: [{ t (unix s), planned (min), work (min), units, failed, wh, cycSec, cycN }] for one asset.
// dayOf(t) gives the start of t's local day. Returns working days in time order with each metric's value (or null).
export function dailyOf(hours, dayOf) {
  const by = new Map();
  for (const h of hours) { if (h.silent) continue; const d = dayOf(h.t); const o = by.get(d) || { day: d, planned: 0, work: 0, units: 0, failed: 0, wh: 0, cycSec: 0, cycN: 0, whKnown: false };
    o.planned += h.planned || 0; o.work += h.work || 0; o.units += h.units || 0; o.failed += h.failed || 0; o.cycSec += h.cycSec || 0; o.cycN += h.cycN || 0;
    if (h.wh != null) { o.wh += h.wh; o.whKnown = true; } by.set(d, o); }
  return [...by.values()].filter(o => o.planned > 0).sort((a, b) => a.day - b.day).map(o => ({ day: o.day, planned: o.planned, values: {
    util: Math.min(1, o.work / o.planned),
    cycle: o.cycN >= 5 ? o.cycSec / o.cycN : null,
    fail: o.units + o.failed >= 20 ? o.failed / (o.units + o.failed) : null,
    energy: o.whKnown && o.units >= 5 ? o.wh / o.units : null,
    output: o.units / (o.planned / 60) } }));
}

const alike = (a, b) => a.planned == null || b.planned == null || Math.min(a.planned, b.planned) >= LIKE * Math.max(a.planned, b.planned);

// One asset's working days: every anomaly in the last `check` days, runs merged. asset: { id, name, href }.
export function detect(asset, days, { check = CHECK_DAYS, metrics = Object.keys(METRICS) } = {}) {
  const out = [], status = {};
  for (const k of metrics) {
    const M = METRICS[k], vals = days.map(d => d.values[k]);
    let run = null, checked = 0, young = 0;
    for (let i = Math.max(0, days.length - check); i < days.length; i++) {
      const v = vals[i]; if (v == null) { run = null; continue; }
      const base = []; for (let j = i - 1; j >= 0 && base.length < BASE_DAYS; j--) if (vals[j] != null && (!M.perPlan || alike(days[j], days[i]))) base.unshift({ day: days[j].day, v: vals[j] });
      if (base.length < MIN_DAYS) { young++; continue; }   // nothing like it to compare with: says nothing, and breaks no run
      checked++;
      const { median: e, mad } = robust(base.map(b => b.v)), spread = Math.max(1.4826 * mad, M.floor(Math.abs(e)));
      const z = (v - e) / spread, bad = z * M.bad;
      if (bad >= WATCH_Z) {
        const a = { asset, metric: k, label: M.label, day: days[i].day, observed: v, expected: e, diff: v - e, rel: e ? (v - e) / Math.abs(e) : null, z: Math.abs(z),
          level: bad >= ACT_Z ? 'act' : 'watch', base, days: 1, means: asset.kind === 'arm' && M.arm || M.means, basis: 'calculated' };
        // A run of days in a row is one anomaly: it keeps its first day and takes the values of its worst day.
        if (run) { run.days++; run.until = a.day; if (a.z > run.z) Object.assign(run, { ...a, from: run.from, days: run.days, until: a.day }); }
        else { run = { ...a, from: a.day, until: a.day }; out.push(run); }
      } else run = null;
    }
    status[k] = young && !checked ? 'learning' : 'ok';
  }
  for (const a of out) a.text = sentence(a);
  return { anomalies: out, status };
}

function sentence(a) {
  const M = METRICS[a.metric];
  return `${M.label} was ${M.fmt(a.observed)} against an expected ${M.fmt(a.expected)} (${M.diff(a.diff)}${a.rel != null && M.unit !== '%' ? `, ${a.rel > 0 ? '+' : '−'}${Math.abs(Math.round(a.rel * 100))}%` : ''}), ${a.z.toFixed(1)} times its usual spread over the ${a.base.length} working days before${a.days > 1 ? `; it stayed out of line for ${a.days} days` : ''}.`;
}

// How many days had something unusual on them. Three readings that leave their range on one day are one unusual day.
export const unusualDays = list => new Set(list.map(a => a.day)).size;

// Every asset at once, worst first: Act now before Watch, then the larger score.
export function anomalies(assets, dayOf, opts) {
  const all = [], learning = [];
  for (const x of assets) { const d = dailyOf(x.hours, dayOf), r = detect(x.asset, d, opts); all.push(...r.anomalies); if (Object.values(r.status).every(s => s === 'learning')) learning.push(x.asset); }
  return { list: all.sort((p, q) => (p.level === q.level ? 0 : p.level === 'act' ? -1 : 1) || q.z - p.z), learning, checked: assets.length };
}
