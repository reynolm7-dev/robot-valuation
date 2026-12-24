import test from 'node:test';
import assert from 'node:assert/strict';
import { demoParts, demoInstructions } from './demo-parts.mjs';
import { demoStock } from './stock-demo.mjs';
import { demoSite } from './demo-site.mjs';

// One set of example parts serves Flow (the way through), Stock (the material) and Profit (price and material cost).
for (const factory of ['shop', 'packing', 'welding', 'mixed']) test(`${factory}: an example part's material is an example item in stock, and it sells for more than its material`, () => {
  const now = Date.parse('2026-12-24T12:00:00Z') / 1000, site = demoSite({ factory, now });
  const parts = demoParts({ factory }), stock = demoStock({ factory, now, orders: [] }), items = new Map(stock.item.map(i => [i.id, i]));
  assert.equal(parts.length, 4);
  const margins = parts.map(p => { const cost = p.material.reduce((s, m) => { assert.ok(items.has(m.item), `${p.name}: ${m.item}`); return s + items.get(m.item).cost * m.qty; }, 0); assert.ok(cost < p.price, `${p.name}: material ${cost} against ${p.price}`); return p.price / (+site.settings.eurPerPart || 1); });
  // The factory's own value of a part is a fair middle of its prices, so Profit and Financials don't tell two stories.
  const middle = margins.reduce((a, b) => a + b, 0) / 4; assert.ok(middle > 0.75 && middle < 1.25, `${factory}: ${middle}`);
  for (const n of demoInstructions({ factory }, now)) if (n.about.startsWith('part:')) assert.ok(parts.some(p => `part:${p.id}` === n.about), n.about);
});
