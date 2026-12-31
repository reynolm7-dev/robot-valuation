// What changed between two periods of equal length: the output difference split by asset and by cause, with the
// sentences that say which assets and causes account for most of it. Explanations say "accounts for", never "caused".
//
// hours: [{ t, planned, work, units, fault, wait, charge, maint }] in minutes and units, for one asset.
// For each asset, with u = units per running minute:  units = work × u, and
//   work = planned − fault − wait − charge − maint − unread − other   (unread: planned hours no reading came for, so what was
//   made in them is not known; other: planned time no recorded reason covers)
// so the change in units splits exactly into
//   Δplanned × u₀  −  Σ Δloss × u₀  −  Δother × u₀  +  work₁ × Δu   (the last part: running faster or slower).
export const CAUSES = { planned: 'Planned time', fault: 'Faults', wait: 'Waiting for work', charge: 'Charging', maint: 'Upkeep', unread: 'No readings', other: 'Other lost time', speed: 'Running speed' };
const LOSS = ['fault', 'wait', 'charge', 'maint', 'unread'];

function sum(hours, from, to) {
  const o = { planned: 0, work: 0, units: 0, fault: 0, wait: 0, charge: 0, maint: 0, unread: 0 };
  for (const h of hours) if (h.t >= from && h.t < to) { for (const k in o) o[k] += h[k] || 0; if (h.silent) o.unread += h.planned || 0; }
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
// An asset whose hours start after the earlier period does (within an hour) has no whole period to compare: it is left out
// and listed in fresh, so that connecting a robot is never told as output going up.
export function whatChanged(assets, now, before) {
  const first = x => Math.min(...x.hours.map(h => h.t)), fresh = [], old = [];
  for (const x of assets) (x.hours.length && first(x) > before.from + 3600 ? fresh : old).push(x);
  const rows = old.map(x => ({ asset: x.asset, ...splitAsset(x.hours, now, before) })).filter(r => r.now.planned || r.before.planned);
  const tot = rows.reduce((o, r) => ({ now: o.now + r.now.units, before: o.before + r.before.units }), { now: 0, before: 0 });
  const diff = tot.now - tot.before, rel = tot.before ? diff / tot.before : null;
  const byCause = Object.keys(CAUSES).map(k => ({ cause: k, label: CAUSES[k], units: rows.reduce((n, r) => n + r.parts[k], 0) }))
    .filter(c => Math.abs(c.units) >= 0.5).sort((p, q) => Math.abs(q.units) - Math.abs(p.units));
  const byAsset = rows.map(r => ({ asset: r.asset, now: r.now.units, before: r.before.units, diff: r.diff,
    top: Object.entries(r.parts).filter(([, v]) => Math.sign(v) === Math.sign(r.diff) && Math.abs(v) >= 0.5).sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]))[0] || null, parts: r.parts, nowH: r.now, beforeH: r.before }))
    .sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff));
  return { total: { ...tot, diff, rel }, byAsset, byCause, fresh: fresh.map(x => ({ asset: x.asset, since: first(x) })), text: [...sentences({ diff, rel }, byAsset, byCause, fresh), ...(rows.length ? fresh.map(x => `${x.asset.name} was connected during these two weeks, so it is left out.`) : []), ...quiet(byAsset, now)] };
}

// The planned hours of this period no reading came for, said once: the count is of what did come.
function quiet(byAsset, { from, to }) {
  const xs = byAsset.filter(a => a.nowH.unread >= 30), hours = Math.round(xs.reduce((n, a) => n + a.nowH.unread, 0) / 60), names = xs.map(a => a.asset.name);
  if (!xs.length) return [];
  return [`No readings came for ${hours} planned hour${hours === 1 ? '' : 's'} of these ${Math.round((to - from) / 86400)} days at ${names.length > 3 ? `${names.length} robots` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}. What was made then is not known, so it is not counted.`];
}
const n0 = v => Math.round(Math.abs(v)).toLocaleString('en-IE');
// What a rise or a fall came with, in words: [when it added units, when it took them away].
const CAME = { planned: ['more planned hours', 'fewer planned hours'], fault: ['less time lost to faults', 'more time lost to faults'], wait: ['less time waiting for work', 'more time waiting for work'],
  charge: ['less time charging', 'more time charging'], maint: ['less time on upkeep', 'more time on upkeep'], unread: ['fewer hours with no readings', 'more hours with no readings'], other: ['less other lost time', 'more other lost time'], speed: ['running faster', 'running slower'] };
export const came = (cause, up) => CAME[cause][up ? 0 : 1];
function sentences(t, byAsset, byCause, fresh) {
  if (!byAsset.length) return [fresh.length ? `${fresh.length === 1 ? fresh[0].asset.name : 'Every robot'} was connected during these two weeks, so there is no full week before this one to compare with.` : 'No planned time in either period, so there is nothing to compare.'];
  if (Math.abs(t.diff) < 1) return ['Output was the same in both periods.'];
  const up = t.diff > 0, out = [`Output ${up ? 'rose' : 'fell'} ${n0(t.diff)} units${t.rel != null ? ` (${up ? '+' : '−'}${Math.abs(Math.round(t.rel * 100))}%)` : ''}.`];
  const c = byCause.find(x => Math.sign(x.units) === Math.sign(t.diff));
  // With one robot there is nothing to share the change between: its cause is all there is to say.
  if (byAsset.length === 1) return c ? [...out, `${Math.abs(c.units) >= Math.abs(t.diff) / 2 ? 'Most' : 'The largest part'} of the ${up ? 'rise' : 'fall'} came with ${came(c.cause, up)}: ${n0(c.units)} units.`] : out;
  const movers = byAsset.filter(a => Math.sign(a.diff) === Math.sign(t.diff)).slice(0, 2);
  for (const m of movers) {
    out.push(`${m.asset.name} accounts for ${n0(m.diff)} units of the ${up ? 'rise' : 'fall'}${m.top ? `, ${Math.abs(m.top[1]) >= Math.abs(m.diff) / 2 ? 'most of it' : 'the largest part'} from ${came(m.top[0], up)}` : ''}.`);
  }
  const against = byAsset.filter(a => Math.sign(a.diff) === -Math.sign(t.diff)).reduce((n, a) => n + a.diff, 0);
  if (Math.abs(against) >= 1) out.push(`Other robots went the other way by ${n0(against)} units, so the total moved less than these.`);
  if (c) out.push(`Across every asset, the largest part of the ${up ? 'rise' : 'fall'} came with ${came(c.cause, up)}: ${n0(c.units)} units.`);
  return out;
}
