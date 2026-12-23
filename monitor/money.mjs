// What each robot earns its keep: the labour its running hours stand in for, less what it costs to run, and how long
// until it has paid for itself. Pure functions, no I/O, safe in the browser. Times are seconds.
//
// Measured: running hours and kWh, from the robot's own hourly summaries.
// Entered by the factory: what the robot cost (cell and fitting included), the day it went in, how many people's work
//   it does while it runs, what an hour of that work costs, and other running costs a month (service contract, tools).
// Worked out: labour saved, energy cost, net saving. Estimated: the rate for a year, payback and the paid-back date,
//   which assume the robot keeps running as it did in the period.
// A figure nobody has entered is the typical one for that kind of robot (costs.mjs), the same as on Financials, and is
//   named in `typical` so the page can say so. Only the day it went in has no typical answer.
import { figuresOf, LABOUR_EUR_PER_HOUR, EUR_PER_KWH } from './costs.mjs';

const YEAR = 365 * 86400, MONTH = YEAR / 12;
const start = h => Date.parse(h.periodFrom) / 1000;

// Running hours, kWh and cycles from the hourly summaries that start in [from, to).
export function measured(hours, from, to) {
  let run = 0, wh = 0, whKnown = false, cycles = 0, covered = 0;
  for (const h of hours) {
    const a = start(h); if (!(a >= from && a < to)) continue;
    const s = h.summary || {};
    covered += 1;
    run += (s.productiveShare || 0) * (s.poweredMinutes || 0) / 60;
    if (s.energyWh != null) { wh += s.energyWh; whKnown = true; }
    cycles += Array.isArray(s.cycles) ? s.cycles.length : (+s.cycles || 0);
  }
  return { runHours: run, kwh: whKnown ? wh / 1000 : null, cycles, coveredHours: covered };
}

// One robot over [from, to). fig: the entered figures for it ({ price, since: 'YYYY-MM-DD', people, runEurPerMonth });
// site: { labourEurPerHour, eurPerKwh }. kind: its kind's row of econTable(), for the figures nobody entered; without it
// they stay unknown. now: the end of the data, for the paid-back date.
export function robotMoney(hours, { from, to, fig = {}, site = {}, kind = null, partsPerCycle = 1, now = to }) {
  const m = measured(hours, from, to), span = to - from, c = kind && figuresOf(kind, fig), pos = v => +v > 0 ? +v : null;
  const people = pos(fig.people) ?? c?.people ?? null, rate = pos(site.labourEurPerHour) ?? (c && LABOUR_EUR_PER_HOUR), kwhEur = pos(site.eurPerKwh) ?? (c && EUR_PER_KWH);
  const labour = people && rate ? m.runHours * people * rate : null;
  const energy = m.kwh != null && kwhEur ? m.kwh * kwhEur : null;
  const other = c ? (c.upkeepPerYear + c.softwarePerYear) * span / YEAR : +fig.runEurPerMonth > 0 ? +fig.runEurPerMonth * span / MONTH : 0;
  const net = labour == null ? null : labour - (energy || 0) - other;
  const perYear = net == null || span <= 0 ? null : net * YEAR / span;
  const price = pos(fig.price) ?? (c ? c.price * (1 + (c.installPct || 0)) : null);
  const paybackYears = price && perYear > 0 ? price / perYear : null;
  const since = /^\d{4}-\d{2}-\d{2}$/.test(fig.since || '') ? Date.parse(fig.since + 'T00:00:00Z') / 1000 : null;
  const paidBackAt = paybackYears != null && since != null ? since + paybackYears * YEAR : null;
  const paidShare = paybackYears != null && since != null ? Math.max(0, Math.min(1, (now - since) / (paybackYears * YEAR))) : null;
  const parts = m.cycles * (partsPerCycle || 1);
  const typical = !c ? [] : [c.typical.price && 'what a robot costs', c.typical.people && "the share of a person's work it does", !pos(site.labourEurPerHour) && 'an hour of labour',
    c.typical.run && 'running costs', energy != null && !pos(site.eurPerKwh) && 'the price of electricity'].filter(Boolean);
  return { ...m, parts, labour, energy, other, net, perYear, price, paybackYears, since, paidBackAt, paidShare, people, typical,
    runCostPerPart: parts ? ((energy || 0) + other) / parts : null, missing: [!people && 'people', !rate && 'labour rate', !price && 'price', since == null && 'start date'].filter(Boolean) };
}

// The site: every robot's figures summed. Payback for the site uses the summed price over the summed rate.
export function siteMoney(list) {
  const sum = k => list.some(x => x[k] != null) ? list.reduce((t, x) => t + (x[k] || 0), 0) : null;
  const price = sum('price'), perYear = sum('perYear');
  return { runHours: sum('runHours'), kwh: sum('kwh'), labour: sum('labour'), energy: sum('energy'), other: sum('other'), net: sum('net'),
    perYear, price, paybackYears: price && perYear > 0 ? price / perYear : null };
}
