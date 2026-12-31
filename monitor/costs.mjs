// What each robot costs to run and what it saves, from typical figures per kind of robot. These are estimates, shown
// as estimates: a customer replaces them with their own in Settings. Prices are list-price ranges seen in 2025 to 2026,
// rounded; humanoid prices especially are early and vary a lot. people: how much of a person's paid hour each running
// hour stands in for. Half, because one operator often loads two machines and nights were rarely staffed; a factory that
// knows its own number enters it for the robot (Money, Your figures) or for the kind (Settings).
export const TYPICAL = {
  arm: { label: 'Robot arm', price: 38000, lifeYears: 8, upkeepPerYear: 2500, softwarePerYear: 900, people: 0.5 },
  amr: { label: 'Mobile robot', price: 42000, lifeYears: 6, upkeepPerYear: 3200, softwarePerYear: 1800, people: 0.5 },
  humanoid: { label: 'Humanoid', price: 120000, lifeYears: 5, upkeepPerYear: 12000, softwarePerYear: 6000, people: 0.5 },
};
export const LABOUR_EUR_PER_HOUR = 32;        // a production operator in Ireland, with employer's costs
export const EUR_PER_KWH = 0.28;

// The figures in use: typical ones with the site's own replacing them field by field.
export function costTable(own = {}) {
  return Object.fromEntries(Object.entries(TYPICAL).map(([k, v]) => [k, { ...v, ...(own[k] || {}), own: !!own[k], given: Object.keys(own[k] || {}) }]));
}

// The figures for one robot: those the factory entered for that robot, in place of the ones for its kind. fig is one entry of
// settings.money.robots: { price (the whole cell, fitting included), people, runEurPerMonth (service contract, tools; 0 is an answer) }.
// typical: which of its price, its share of a person's work and its running costs nobody has entered, for the robot or its kind.
export function figuresOf(kind, fig = {}) {
  const c = { ...kind }, has = k => +fig?.[k] > 0 || (k === 'runEurPerMonth' && fig?.[k] === 0), given = k => !!kind.given?.includes(k);
  if (has('price')) c.price = +fig.price / (1 + (kind.installPct || 0));
  if (has('people')) c.people = +fig.people;
  if (has('runEurPerMonth')) { c.upkeepPerYear = +fig.runEurPerMonth * 12; c.softwarePerYear = 0; }
  c.typical = { price: !has('price') && !given('price'), people: !has('people') && !given('people'), run: !has('runEurPerMonth') && !(given('upkeepPerYear') && given('softwarePerYear')) };
  return c;
}

// What an hour a robot runs is counted as, said wherever a saving is shown while nobody has entered the factory's own
// share. per: the robots of costs() or economics(). Empty once every robot's share has been entered.
const SHARES = { 0.25: 'a quarter of an hour', 0.5: 'half an hour', 0.75: 'three quarters of an hour', 1: 'an hour', 2: 'two hours' };
export const shareWords = p => SHARES[p] || (p < 1 ? `${Math.round(p * 60)} minutes` : `${p} hours`);
export function shareNote(per) {
  const guess = per.filter(x => x.typical?.people), as = guess[0] && `an hour a robot runs counts as ${shareWords(guess[0].people)} of a person's work`;
  return !as ? '' : guess.length === per.length ? `A${as.slice(1)}, until you enter your own figure on Money.` : `Where you haven't entered your own figure on Money, ${as}.`;
}

// Cost of owning and running one robot for an hour it is scheduled: the price spread over its life, upkeep and
// software spread over the hours it runs a year, and its electricity.
export function costPerHour(c, { hoursPerYear, kwh = 0, eurPerKwh = EUR_PER_KWH }) {
  return (c.price / c.lifeYears + c.upkeepPerYear + c.softwarePerYear) / hoursPerYear + kwh * eurPerKwh;
}

// rows: fleet rows over a period (sched and work in minutes, wh, done). Returns the period's cost, cost per task and
// per running hour, where that cost goes (split), the labour the work stands for, the saving after every cost, and the payback in years at this pace.
export function costs(rows, { days, own = {}, figs = {}, eurPerKwh = EUR_PER_KWH, labour = LABOUR_EUR_PER_HOUR, hoursPerWeek = 80 } = {}) {
  const T = costTable(own), hoursPerYear = hoursPerWeek * 50;
  const per = rows.filter(r => T[r.kind]).map(r => {
    const c = figuresOf(T[r.kind], figs[r.id]), hours = (r.sched || 0) / 60;
    const share = hours / hoursPerYear, split = { owning: c.price / c.lifeYears * share, upkeep: c.upkeepPerYear * share, software: c.softwarePerYear * share, energy: (r.wh || 0) / 1000 * eurPerKwh };
    const { energy } = split, cost = split.owning + split.upkeep + split.software + energy, workH = (r.work || 0) / 60;
    const labourEur = workH * c.people * labour, opex = split.upkeep + split.software + energy;
    return { row: r, cost, split, energy, opex, perTask: r.done ? cost / r.done : null, perHour: hours ? cost / hours : null, labourH: workH * c.people, labourEur, saving: labourEur - cost, price: c.price, people: c.people, typical: c.typical };
  });
  const sum = k => per.reduce((n, x) => n + (x[k] || 0), 0);
  const done = per.reduce((n, x) => n + (x.row.done || 0), 0), cost = sum('cost'), saving = sum('saving');
  // Payback: the price paid back by the labour saved less the running costs (upkeep, software, power).
  const yearly = days ? (sum('labourEur') - sum('opex')) * 365 / days : null, invested = sum('price');
  const split = Object.fromEntries(['owning', 'upkeep', 'software', 'energy'].map(k => [k, per.reduce((n, x) => n + x.split[k], 0)]));
  return { per: per.sort((a, b) => b.cost - a.cost), cost, split, energy: split.energy, done, perTask: done ? cost / done : null,
    labourH: sum('labourH'), labourEur: sum('labourEur'), saving, invested, yearlyCashSaving: yearly, paybackYears: yearly > 0 ? invested / yearly : null, table: T };
}

// The saving as a reader works it out: from the two figures as they are shown, to the whole euro. Every page that shows it uses this.
export const shownSaving = c => Math.round(c.labourEur) - Math.round(c.cost);
