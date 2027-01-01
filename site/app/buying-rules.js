// Saving what has rules in Buying: a supplier's approval, a request, a quote, and goods in. On a real site supabase/buying.sql decides. In a
// demo the same rules (engine/buying.js, engine/goods-in.js) are kept in this browser. Loaded by records.js and the Stock pages when needed.
import { rpc } from './api.js';
import { supplierRefusal, keepSupplier, purchaseRefusal, keepPurchase, offerRefusal } from './engine/buying.js';
import { goodsIn } from './engine/goods-in.js';
import { dateOf } from './engine/stock.js';
import { recordsOf, loadRecords, freshRecords, keepRecords } from './records.js';
import { logActivity } from './data.js';
import { nowS } from './needs-stock.js';
import { state, myName } from './app.js';
import { mayApprove } from './limit.js';

export const todayOn = () => dateOf(nowS(), state.site.timezone);
// Why a demo refuses this save, or ''.
export async function buyingRefusal(data, kind, was, now) {
  await loadRecords(data, ['supplier']);
  const S = { suppliers: recordsOf(data, 'supplier'), today: todayOn() };
  return kind === 'supplier' ? supplierRefusal(was, now, S) : kind === 'purchase' ? purchaseRefusal(was, now, S) : kind === 'offer' ? now ? offerRefusal(now, S.today) : '' : 'what came is written down at Goods in';
}
// The record as it is kept, which is not always as it was sent: who said yes, and the earlier versions, are added.
export const asKept = (kind, was, now, me) => kind === 'supplier' ? keepSupplier(was, now, me) : kind === 'purchase' ? keepPurchase(was, now, me) : now;

// One step at Goods in, whole or not at all.
export async function goods(data, act, note) {
  const ask = { ...act, seq: Date.now() }; let out;
  if (data.demo) {
    await loadRecords(data, ['item', 'purchase', 'receipt', 'stock-move']);
    out = goodsIn({ items: recordsOf(data, 'item'), purchases: recordsOf(data, 'purchase'), receipts: recordsOf(data, 'receipt') }, ask, { by: myName(), at: Math.floor(Date.now() / 1000), seq: ask.seq, today: todayOn(), boss: mayApprove(data) });
  } else out = await rpc('monitor_goods', { p_site: data.id, p_act: ask });
  if (out.length) { keepRecords(data, out, myName()); await logActivity(data, note, 'site'); }
  else await freshRecords(data, ['purchase', 'receipt', 'stock-move']);   // done already, from another tab or by an answer that got lost
}
