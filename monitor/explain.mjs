// What changed between two periods of equal length: the output difference split by asset and by cause, with the
// sentences that say which assets and causes account for most of it. Explanations say "accounts for", never "caused".
//
// hours: [{ t, planned, work, units, fault, wait, charge, maint }] in minutes and units, for one asset.
// For each asset, with u = units per running minute:  units = work × u, and
//   work = planned − fault − wait − charge − maint − other   (other: planned time no recorded reason covers)
// so the change in units splits exactly into
//   Δplanned × u₀  −  Σ Δloss × u₀  −  Δother × u₀  +  work₁ × Δu   (the last part: running faster or slower).
export const CAUSES = { planned: 'Planned time', fault: 'Faults', wait: 'Waiting for work', charge: 'Charging', maint: 'Upkeep', other: 'Other lost time', speed: 'Running speed' };
const LOSS = ['fault', 'wait', 'charge', 'maint'];

function sum(hours, from, to) {
  const o = { planned: 0, work: 0, units: 0, fault: 0, wait: 0, charge: 0, maint: 0 };
  for (const h of hours) if (h.t >= from && h.t < to) for (const k in o) o[k] += h[k] || 0;
  o.other = o.planned - o.work - LOSS.reduce((n, k) => n + o[k], 0);
  return o;
}

// One asset over two periods. Returns the parts by cause (units), which add up to the asset's change.
export function splitAsset(hours, now, before) {
  const a = sum(hours, now.from, now.to), b = sum(hours, before.from, before.to);
  const u0 = b.work > 0 ? b.units / b.work : a.work > 0 ? a.units / a.work : 0, u1 = a.work > 0 ? a.units / a.work : u0;
  const parts = { planned: (a.planned - b.planned) * u0, speed: a.work * (u1 - u0) };
  for (const k of [...LOSS, 'other']) parts[k] = -(a[k] - b[k]) * u0;
  return { now: a, before: b, diff: a.units - b.units, parts };
}

// assets: [{ asset: { id, name, href }, hours }]. now and before: { from, to }.
export function whatChanged(assets, now, before) {
  const rows = assets.map(x => ({ asset: x.asset, ...splitAsset(x.hours, now, before) })).filter(r => r.now.planned || r.before.planned);
  const tot = rows.reduce((o, r) => ({ now: o.now + r.now.units, before: o.before + r.before.units }), { now: 0, before: 0 });
  const diff = tot.now - tot.before, rel = tot.before ? diff / tot.before : null;
  const byCause = Object.keys(CAUSES).map(k => ({ cause: k, label: CAUSES[k], units: rows.reduce((n, r) => n + r.parts[k], 0) }))
    .filter(c => Math.abs(c.units) >= 0.5).sort((p, q) => Math.abs(q.units) - Math.abs(p.units));
  const byAsset = rows.map(r => ({ asset: r.asset, now: r.now.units, before: r.before.units, diff: r.diff,
    top: Object.entries(r.parts).filter(([, v]) => Math.sign(v) === Math.sign(r.diff) && Math.abs(v) >= 0.5).sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]))[0] || null, parts: r.parts, nowH: r.now, beforeH: r.before }))
    .sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff));
  return { total: { ...tot, diff, rel }, byAsset, byCause, text: sentences({ diff, rel }, byAsset, byCause) };
}

const n0 = v => Math.round(Math.abs(v)).toLocaleString('en-IE');
function sentences(t, byAsset, byCause) {
  if (!byAsset.length) return ['No planned time in either period, so there is nothing to compare.'];
  if (Math.abs(t.diff) < 1) return ['Output was the same in both periods.'];
  const up = t.diff > 0, out = [`Output ${up ? 'rose' : 'fell'} ${n0(t.diff)} units${t.rel != null ? ` (${up ? '+' : '−'}${Math.abs(Math.round(t.rel * 100))}%)` : ''}.`];
  const movers = byAsset.filter(a => Math.sign(a.diff) === Math.sign(t.diff)).slice(0, 2);
  for (const m of movers) {
    out.push(`${m.asset.name} accounts for ${n0(m.diff)} units of the ${up ? 'rise' : 'fall'}${m.top ? `, most through ${CAUSES[m.top[0]].toLowerCase()} (${m.top[1] > 0 ? '+' : '−'}${n0(m.top[1])} units)` : ''}.`);
  }
  const against = byAsset.filter(a => Math.sign(a.diff) === -Math.sign(t.diff)).reduce((n, a) => n + a.diff, 0);
  if (Math.abs(against) >= 1) out.push(`Other robots went the other way by ${n0(against)} units, so the total moved less than these.`);
  const c = byCause.find(x => Math.sign(x.units) === Math.sign(t.diff));
  if (c) out.push(`Across every asset, ${c.label.toLowerCase()} came with the largest part of the change: ${c.units > 0 ? '+' : '−'}${n0(c.units)} units.`);
  return out;
}
