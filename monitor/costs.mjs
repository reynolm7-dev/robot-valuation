// What each robot costs to run and what it saves, from typical figures per kind of robot. These are estimates, shown
// as estimates: a customer replaces them with their own in Settings. Prices are list-price ranges seen in 2025 to 2026,
// rounded; humanoid prices especially are early and vary a lot.
export const TYPICAL = {
  arm: { label: 'Robot arm', price: 38000, lifeYears: 8, upkeepPerYear: 2500, softwarePerYear: 900, people: 1 },
  amr: { label: 'Mobile robot', price: 42000, lifeYears: 6, upkeepPerYear: 3200, softwarePerYear: 1800, people: 0.5 },
  humanoid: { label: 'Humanoid', price: 120000, lifeYears: 5, upkeepPerYear: 12000, softwarePerYear: 6000, people: 1 },
};
export const LABOUR_EUR_PER_HOUR = 32;        // a production operator in Ireland, with employer's costs

// The figures in use: typical ones with the site's own replacing them field by field.
export function costTable(own = {}) {
  return Object.fromEntries(Object.entries(TYPICAL).map(([k, v]) => [k, { ...v, ...(own[k] || {}), own: !!own[k] }]));
}

// Cost of owning and running one robot for an hour it is scheduled: the price spread over its life, upkeep and
// software spread over the hours it runs a year, and its electricity.
export function costPerHour(c, { hoursPerYear, kwh = 0, eurPerKwh = 0.28 }) {
  return (c.price / c.lifeYears + c.upkeepPerYear + c.softwarePerYear) / hoursPerYear + kwh * eurPerKwh;
}

// rows: fleet rows over a period (sched and work in minutes, wh, done). Returns the period's cost, cost per task and
// per running hour, the labour the work stands for, the saving after every cost, and the payback in years at this pace.
export function costs(rows, { days, own = {}, eurPerKwh = 0.28, labour = LABOUR_EUR_PER_HOUR, hoursPerWeek = 80 } = {}) {
  const T = costTable(own), hoursPerYear = hoursPerWeek * 50;
  const per = rows.filter(r => T[r.kind]).map(r => {
    const c = T[r.kind], hours = (r.sched || 0) / 60;
    const fixed = (c.price / c.lifeYears + c.upkeepPerYear + c.softwarePerYear) / hoursPerYear * hours;
    const energy = (r.wh || 0) / 1000 * eurPerKwh;
    const cost = fixed + energy, workH = (r.work || 0) / 60;
    const labourEur = workH * c.people * labour, opex = (c.upkeepPerYear + c.softwarePerYear) / hoursPerYear * hours + energy;
    return { row: r, cost, energy, opex, perTask: r.done ? cost / r.done : null, perHour: hours ? cost / hours : null, labourH: workH * c.people, labourEur, saving: labourEur - cost, price: c.price };
  });
  const sum = k => per.reduce((n, x) => n + (x[k] || 0), 0);
  const done = per.reduce((n, x) => n + (x.row.done || 0), 0), cost = sum('cost'), saving = sum('saving');
  // Payback: the price paid back by the labour saved less the running costs (upkeep, software, power).
  const yearly = days ? (sum('labourEur') - sum('opex')) * 365 / days : null, invested = sum('price');
  return { per: per.sort((a, b) => b.cost - a.cost), cost, energy: sum('energy'), done, perTask: done ? cost / done : null,
    labourH: sum('labourH'), labourEur: sum('labourEur'), saving, invested, yearlyCashSaving: yearly, paybackYears: yearly > 0 ? invested / yearly : null, table: T };
}
