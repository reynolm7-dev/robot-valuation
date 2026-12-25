// What Orders works from, for its page and the inbox (areas.js): the open orders, the cells that make them, and what is finished
// but not marked sent.
import { state, orderPlan, dataEnd, ppc, nameOf, tlNow } from './app.js';
import { recordsOf } from './records.js';
import { pace } from './engine/schedule.js';
import { shiftsFor } from './engine/shifts.js';
import { rateFactor } from './engine/sim.js';
import { measured, dailyRates, plannedSpare, stoppedFor, sendBlock, attention, STOPPED_AFTER } from './engine/orderplan.js';

export const KINDS = ['part', 'hold', 'inspection'];
// Today, as a person means it: the demo's own end of data, else the real clock, so a silent robot doesn't stop time here.
export const today = () => state.data.demo ? dataEnd() : tlNow();
const lastReading = r => Math.max(0, ...r.hours.map(h => Date.parse(h.periodTo || h.periodFrom) / 1000));
// Everything the page's views share. rec: the records as they were read, null for a kind that could not be. What the
// inbox doesn't need (a cell's rate, the measured times) is worked out when it is asked for.
export function gather(rec) {
  const now = dataEnd(), cfg = state.site, rows = orderPlan().jobs, factor = rateFactor(state.robots.map(r => r.serial), state.sim);
  const open = rows.filter(x => x.p.status !== 'done' && x.p.status !== 'bad');
  const cells = state.robots.map(r => {
    let paced = null; const P = () => paced ||= pace(r.hours, { now, cfg, partsPerCycle: ppc() }), own = shiftsFor(r.hours, cfg), queue = open.filter(x => x.r === r).sort((a, b) => (a.p.eta ?? Infinity) - (b.p.eta ?? Infinity));
    const last = lastReading(r), heard = Math.min(today(), last), silent = last && plannedSpare(last, today(), own) >= STOPPED_AFTER;
    return { serial: r.serial, name: nameOf(r), r, cfg: own, get rate() { return P().rate == null ? null : P().rate * factor; }, get real() { return P().rate; }, queue, last, silent,
      free: !queue.length ? now : queue.every(x => x.p.eta != null) ? Math.max(...queue.map(x => x.p.eta)) : null,
      stopped: silent ? null : stoppedFor(r.hours, { now: heard, cfg, partsPerCycle: ppc() }) };
  });
  const daily = new Map(); let times = null;
  const cellOf = x => cells.find(c => c.r === x.r) || null;
  const dailyOf = c => { if (!daily.has(c)) daily.set(c, dailyRates(c.r.hours, { now, cfg, partsPerCycle: ppc() })); return daily.get(c); };
  return { now, cfg, rows, open, cells, get times() { return times ||= measured(rows, { cfg }); }, cellOf, dailyOf, factor, rec, parts: rec.part || [], holds: rec.hold || [], inspections: rec.inspection || [], unread: rec.hold === null };
}
// A finished order held by Quality is Quality's to list: it can't be marked sent until the hold is cleared.
export function needs() {
  const [part, hold, inspection] = KINDS.map(k => recordsOf(state.data, k)), g = gather({ part, hold, inspection });
  return attention({ cells: g.cells.map(c => ({ serial: c.serial, name: c.name, stopped: c.stopped, orders: c.queue.map(x => x.job.name) })), unsent: g.rows.filter(x => x.p.status === 'done' && x.job.finished && !x.job.sent && !sendBlock(x.job.id, g)).map(x => x.job) });
}
