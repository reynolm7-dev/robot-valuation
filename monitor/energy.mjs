// F10: energy per robot and per part, from the arm's voltage × current in each hourly summary. Pure functions.
// Only the arm and its controller's robot supply: a cell's machines need their own meter (source D).
// base: the baseline summary, when there is one, for energy a part against the robot's own first days.
export function energy(now, { priceEurPerKwh = null, partsPerCycle = null, base = null } = {}) {
  if (now?.energyWh == null) return null;
  const perPart = (x) => { const n = x?.cycles?.length ? x.cycles.length * (partsPerCycle || 1) : 0; return x?.energyWh != null && n ? x.energyWh / n : null; };
  const basePerPartWh = perPart(base);
  const kwh = now.energyWh / 1000, idle = (now.idleWh ?? 0) / 1000, cycles = now.cycles.length;
  const parts = partsPerCycle ? cycles * partsPerCycle : cycles;
  return { kwh, idleKwh: idle, idleShare: kwh ? idle / kwh : 0, perPartWh: parts ? now.energyWh / parts : null,
    eur: priceEurPerKwh ? kwh * priceEurPerKwh : null, idleEur: priceEurPerKwh ? idle * priceEurPerKwh : null, unit: partsPerCycle ? 'part' : 'cycle', basePerPartWh };
}

// "A part took 5.6 Wh this week, 4% more than in its first days (5.4 Wh)." The same program doing the same job should
// cost the same energy; a steady rise means something in the arm or the gripper is working harder.
function againstNormal(e) {
  const r = Math.round((e.perPartWh / e.basePerPartWh - 1) * 100), was = `${e.basePerPartWh.toFixed(1)} Wh`;
  const how = r === 0 ? `the same as in its first days (${was})` : `${Math.abs(r)}% ${r > 0 ? 'more' : 'less'} than in its first days (${was})`;
  return `A ${e.unit} took ${e.perPartWh.toFixed(1)} Wh this week, ${how}.${r >= 10 ? ' The same job taking more energy usually means a joint or the gripper is working harder: see Wear.' : ''}`;
}

export function renderEnergy(e, price) {
  if (!e) return '';
  const eur = v => v == null ? '' : `, €${v.toFixed(2)}`;
  const tile = (v, k) => `<div class="tile"><span class="k">${k}</span><span class="v">${v}</span></div>`;
  return `<h2>Energy</h2>
<div class="tiles">${tile(`${e.kwh.toFixed(1)} kWh`, 'Used this week')}${e.eur != null ? tile(`€${e.eur.toFixed(2)}`, 'Cost this week') : ''}${e.perPartWh != null ? tile(`${e.perPartWh.toFixed(1)} Wh`, `A ${e.unit}`) : ''}${tile(`${Math.round(e.idleShare * 100)}%`, 'Used while not producing')}</div>
${e.perPartWh != null && e.basePerPartWh ? `<p>${againstNormal(e)}</p>\n` : ''}${e.idleShare >= 0.2 ? `<p><b>${Math.round(e.idleShare * 100)}%</b> of it (${e.idleKwh.toFixed(1)} kWh${eur(e.idleEur)}) was used while the robot was powered but not producing. Powering it down in long breaks saves that.</p>` : ''}
<p class="muted">The arm only, from its own voltage and current. The machines around it need their own meter.${price ? ` Priced at €${price} a kWh.` : ' Add "priceEurPerKwh" to site.json for a euro figure.'}</p>`;
}
