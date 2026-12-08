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
  return `<h2>Energy</h2>
<p>The arm used <b>${e.kwh.toFixed(1)} kWh</b> this week${eur(e.eur)}${e.perPartWh != null ? `, about ${e.perPartWh.toFixed(1)} Wh a ${e.unit}` : ''}.
${e.idleShare >= 0.2 ? `<b>${Math.round(e.idleShare * 100)}%</b> of it (${e.idleKwh.toFixed(1)} kWh${eur(e.idleEur)}) was used while the robot was powered but not producing. Powering it down in long breaks saves that.` : `Only ${Math.round(e.idleShare * 100)}% was used while not producing.`}</p>
<p class="muted">The arm only, from its own voltage and current. The machines around it need their own meter.${price ? ` Priced at €${price} a kWh.` : ' Add "priceEurPerKwh" to site.json for a euro figure.'}</p>`;
}
