import test from 'node:test';
import assert from 'node:assert/strict';
import { demoMoney } from './money-demo.mjs';
import { budgetRefusal } from './budget.mjs';
import { invoiceRefusal, against } from './invoice.mjs';
import { demoParts } from './demo-parts.mjs';
import { demoStock } from './stock-demo.mjs';
import { demoCosting } from './profit.mjs';
import { overBudget } from './budget.mjs';
import { monthSpent } from './jobmoney.mjs';

test('each demo’s budgets and invoices could have been typed in: the rules keep every one', () => {
  const now = Date.UTC(2027, 0, 14, 9) / 1000, today = '2027-01-14', names = ['Pump housings', 'Valve bodies', 'Bearing caps', 'Motor flanges'];
  for (const factory of ['shop', 'packing', 'welding', 'mixed']) {
    const jobs = names.map((name, k) => ({ id: `j${k}`, name, qty: 1000, customer: 'Example Pumps' })), orders = names.map((name, k) => ({ id: `j${k}`, name, made: [1000, 400, 0, 0][k], left: [0, 600, 1000, 1000][k] }));
    const purchases = demoStock({ factory, orders, now }).purchase, months = demoCosting({ factory, end: now }).cost, { budget, invoice } = demoMoney({ jobs, orders, parts: demoParts({ factory }), purchases, months, now });
    assert.equal(budget.length, 3, factory); assert.ok(invoice.length >= 4, factory);
    for (const b of budget) assert.equal(budgetRefusal(null, { ...b, n: 1, state: 'draft' }), '', `${factory} ${b.id}`);
    for (const x of invoice) assert.equal(invoiceRefusal(null, x, { invoices: invoice, purchases, today }), '', `${factory} ${x.id}`);
    assert.deepEqual(purchases.map(p => against(p, invoice)).filter(a => a.diff).map(a => a.list[0].id), ['iv-part'], `${factory}: one was billed for more than came`);
    assert.deepEqual(overBudget(budget.find(b => b.about === 'month').lines, monthSpent(months[0])).map(o => o.kind), [factory === 'packing' ? 'other' : 'outside'], `${factory}: last month’s outside work went over, and the month did not`);
  }
});
