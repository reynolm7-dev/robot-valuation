// The floor drawing (site/app/floor-view.js) is pure, so it is tested here on the demo sites' layouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { floorView, anchorOf, MARKS } from '../site/app/floor-view.js';
import { floorLayout } from './layout.mjs';
import { rankIssues } from './issues.mjs';
import { MIXED_FLEET, MIXED_AREAS } from './fleet.mjs';

const mixed = floorLayout({ areas: MIXED_AREAS, assets: MIXED_FLEET.map(r => ({ id: r.id, kind: r.kind, area: r.area, status: 'Working' })) });
const shop = floorLayout({ assets: [{ id: 'a1', kind: 'arm', name: 'Cell 1: lathe' }, { id: 'a2', kind: 'arm', name: 'Cell 2: mill' }, { id: 'm:cnc', kind: 'machine' }] });
const issues = rankIssues([
  { id: 'H-014', level: 'act', area: 'Assembly 2', findings: [{ level: 'act', check: 'Joint temperature', detail: 'Left knee 77 °C' }] },
  { id: 'AMR-008', level: 'watch', area: 'Stores', findings: [{ level: 'watch', check: 'Battery health', detail: 'Holds 58%' }] },
], { service: [{ id: 'AMR-005', hoursLeft: 55 }] });
const count = (s, re) => (s.match(re) || []).length;

test('every robot is drawn once, named for a screen reader, and reachable by keyboard', () => {
  const svg = floorView(mixed, { issues });
  assert.equal(count(svg, /class="fv-item/g), mixed.items.length);
  assert.equal(count(svg, /tabindex="0" role="button"/g), mixed.items.length);
  assert.match(svg, /aria-label="H-014, humanoid, Working, Act now: Joint temperature"/);
  for (const a of MIXED_AREAS) assert.ok(svg.includes(`>${a.id}</text>`), a.id);
});

test('one mark for each issue, in its own shape', () => {
  const svg = floorView(mixed, { issues });
  assert.equal(count(svg, /class="fv-mk crit"/g), 1);
  assert.equal(count(svg, /class="fv-mk warn"/g), 1);
  assert.equal(count(svg, /class="fv-mk attn"/g), 1);
  assert.notEqual(MARKS.crit(0, 0), MARKS.warn(0, 0));
});

test('the selected robot carries the class; plan mode adds dimension lines', () => {
  assert.match(floorView(mixed, { sel: 'H-014' }), /class="fv-item passet sel" data-id="H-014"/);
  const plan = floorView(mixed, { mode: 'plan' });
  assert.match(plan, /class="fv plan"/);
  assert.ok(count(plan, /class="fv-dim"/g) >= 2);
  assert.equal(count(floorView(mixed), /class="fv-dim"/g), 0);
});

test('a site without a plan is drawn from the generated one', () => {
  const svg = floorView(shop, { names: { a1: 'Cell 1: lathe' } });
  assert.equal(count(svg, /class="fv-item/g), 3);
  assert.match(svg, /aria-label="Cell 1: lathe, robot arm"/);
  assert.match(svg, />Machines<\/text>/);
});

test('the drawing is the same for the same input, fits the sheet, and stays within budget', () => {
  assert.equal(floorView(mixed, { issues }), floorView(mixed, { issues }));
  const svg = floorView(mixed, { issues });
  const nums = [...svg.matchAll(/points="([^"]+)"/g)].flatMap(m => m[1].split(' ').map(p => +p.split(',')[0]));
  assert.ok(Math.min(...nums) >= 0 && Math.max(...nums) <= 1200, 'inside the sheet');
  assert.ok(mixed.items.length <= 50);
  const t = performance.now(); for (let k = 0; k < 20; k++) floorView(mixed, { issues }); assert.ok((performance.now() - t) / 20 < 25, 'under 25 ms a drawing');
  const a = anchorOf(svg, 'H-014'); assert.ok(a.x > 0 && a.x < 1 && a.y > 0 && a.y < 1);
});

test('an empty site draws nothing', () => assert.equal(floorView({ areas: [], items: [] }), ''));
