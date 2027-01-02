// What Stock works from, for its page and the inbox (areas.js): everything worked out fresh from the records each time.
import { state, dataEnd, orderPlan, analysis, nameOf } from './app.js';
import { orderRows } from './order-rows.js';
import { recordsOf } from './records.js';
import { stockFree } from './engine/reserve.js';
import { buyingNeeds } from './engine/buying.js';
import { levels, materialCheck, suggestions, spareNeeds, attention, dateOf } from './engine/stock.js';

export const KINDS = ['item', 'stock-move', 'supplier', 'purchase', 'part', 'hold', 'inspection', 'receipt', 'invoice'];
export const nowS = () => state.data.demo ? dataEnd() : Date.now() / 1000;
export function figures() {
  const data = state.data, now = nowS(), parts = recordsOf(data, 'part'), items = [...recordsOf(data, 'item')].sort((a, b) => a.name.localeCompare(b.name));
  const holds = recordsOf(data, 'hold'), moves = recordsOf(data, 'stock-move'), purchases = [...recordsOf(data, 'purchase')].sort((a, b) => b.at - a.at), orders = orderRows(), receipts = [...recordsOf(data, 'receipt')].sort((a, b) => b.on < a.on ? -1 : b.on > a.on ? 1 : b.at - a.at), suppliers = recordsOf(data, 'supplier'), today = dateOf(now, state.site.timezone);
  const check = materialCheck({ orders, parts, items, moves, purchases, holds, hours: orderPlan().S.hours, now, timezone: state.site.timezone });
  const robots = state.robots.map(r => ({ serial: r.serial, name: nameOf(r), trend: analysis(r)?.trend })).filter(r => r.trend);
  const spares = spareNeeds({ robots, settings: data.settings.spares || [], items, moves, purchases, now, timezone: state.site.timezone });
  return { data, now, today, receipts, suppliers, items, moves, purchases, orders, parts, check, spares, levels: levels(items, moves), promises: data.plan ? data.plan.promises : null, free: stockFree(items, moves, data.plan?.promises || [], holds), holds,
    suggested: suggestions({ items, moves, purchases, check }), needs: [...attention({ items, moves, purchases, check, spares, now, timezone: state.site.timezone }), ...buyingNeeds({ receipts, purchases, items, suppliers, today })] };
}
export const needs = () => figures().needs;
