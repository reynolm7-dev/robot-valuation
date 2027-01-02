// Saving a budget or an invoice reference. On a real site supabase/money.sql decides. In a demo the same rules (engine/budget.js, engine/invoice.js) are
// kept in this browser. Loaded by records.js when needed.
import { budgetRefusal, keepBudget } from './engine/budget.js';
import { invoiceRefusal, keepInvoice } from './engine/invoice.js';
import { loadRecords, recordsOf } from './records.js';
import { todayOn } from './buying-rules.js';

export async function refusalOf(data, kind, was, now) {
  if (kind === 'budget') return budgetRefusal(was, now);
  await loadRecords(data, ['invoice', 'purchase']);
  return invoiceRefusal(was, now, { invoices: recordsOf(data, 'invoice'), purchases: recordsOf(data, 'purchase'), today: todayOn(data) });
}
export const asKept = (kind, was, now, me) => kind === 'budget' ? keepBudget(was, now, me) : keepInvoice(was, now, me);
