// F10: energy per robot and per part, from the arm's voltage × current in each hourly summary. Pure functions.
// Only the arm and its controller's robot supply: a cell's machines need their own meter (source D).
export function energy(now, { priceEurPerKwh = null, partsPerCycle = null } = {}) {
  if (now?.energyWh == null) return null;
  const kwh = now.energyWh / 1000, idle = (now.idleWh ?? 0) / 1000, cycles = now.cycles.length;
  const parts = partsPerCycle ? cycles * partsPerCycle : cycles;
  return { kwh, idleKwh: idle, idleShare: kwh ? idle / kwh : 0, perPartWh: parts ? now.energyWh / parts : null,
    eur: priceEurPerKwh ? kwh * priceEurPerKwh : null, idleEur: priceEurPerKwh ? idle * priceEurPerKwh : null, unit: partsPerCycle ? 'part' : 'cycle' };
}

export function renderEnergy(e, price) {
  if (!e) return '';
  const eur = v => v == null ? '' : `, €${v.toFixed(2)}`;
  const tile = (v, k) => `<div class="tile"><span class="k">${k}</span><span class="v">${v}</span></div>`;
  return `<h2>Energy</h2>
<div class="tiles">${tile(`${e.kwh.toFixed(1)} kWh`, 'Used this week')}${e.eur != null ? tile(`€${e.eur.toFixed(2)}`, 'Cost this week') : ''}${e.perPartWh != null ? tile(`${e.perPartWh.toFixed(1)} Wh`, `A ${e.unit}`) : ''}${tile(`${Math.round(e.idleShare * 100)}%`, 'Used while not producing')}</div>
${e.idleShare >= 0.2 ? `<p><b>${Math.round(e.idleShare * 100)}%</b> of it (${e.idleKwh.toFixed(1)} kWh${eur(e.idleEur)}) was used while the robot was powered but not producing. Powering it down in long breaks saves that.</p>` : ''}
<p class="muted">The arm only, from its own voltage and current. The machines around it need their own meter.${price ? ` Priced at €${price} a kWh.` : ' Add "priceEurPerKwh" to site.json for a euro figure.'}</p>`;
}
