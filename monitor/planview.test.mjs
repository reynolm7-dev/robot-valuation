// The floor plan from above (site/app/plan-view.js) is pure, like the floor, and is tested on the same layouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planView } from '../site/app/plan-view.js';
import { floorLayout } from './layout.mjs';
import { rankIssues } from './issues.mjs';
import { MIXED_FLEET, MIXED_AREAS } from './fleet.mjs';

const extra = [{ id: '1', kind: 'arm', name: 'Machining: lathe tending' }, { id: 'm:l', kind: 'machine', type: 'cnc', name: 'Machining: CNC lathe', model: '2-axis lathe' }, { id: 'm:c', kind: 'machine', type: 'conveyor', name: 'Dispatch: outfeed conveyor', model: 'Roller conveyor, 10 m' }];
const mixed = floorLayout({ areas: MIXED_AREAS, place: { 1: 'Machining', l: 'Machining', c: 'Dispatch' }, assets: [...MIXED_FLEET.map(r => ({ id: r.id, kind: r.kind, area: r.area, model: r.model, status: 'Working' })), ...extra] });
const names = Object.fromEntries(extra.map(a => [a.id, a.name]));
const issues = rankIssues([{ id: 'H-014', level: 'act', area: 'Assembly 2', findings: [{ level: 'act', check: 'Joint temperature', detail: 'Left knee 77 °C' }] }], { service: [{ id: 'AMR-005', hoursLeft: 55 }] });
const count = (s, re) => (s.match(re) || []).length;

test('everything on the floor is on the plan once, named for a screen reader, and reachable by keyboard', () => {
  const svg = planView(mixed, { issues, names });
  assert.equal(count(svg, /class="fv-item/g), mixed.items.length);
  assert.equal(count(svg, /tabindex="0" role="button"/g), mixed.items.length);
  assert.match(svg, /aria-label="H-014, humanoid, Working, Act now: Joint temperature"/);
  assert.match(svg, /aria-label="Machining: lathe tending, robot arm"/);
  for (const a of MIXED_AREAS) assert.ok(svg.includes(`>${a.id}</text>`), a.id);
  assert.equal(count(svg, /class="fv-mk crit"/g), 1);
  assert.equal(count(svg, /class="fv-mk attn"/g), 1);
});

test('names, states and the selection come out on the drawing', () => {
  const svg = planView(mixed, { names, sel: 'H-014', tone: { 'H-014': 'act', 'm:l': 'plain' }, word: { 'H-011': 'Charging' } });
  assert.match(svg, /class="fv-item passet lyr-robots pv-act sel" data-id="H-014"/);
  assert.match(svg, /class="fv-item passet lyr-machines pv-plain" data-id="m:l"/);
  assert.match(svg, />CNC lathe<\/text>/);          // without the name of the cell it stands in
  assert.match(svg, /class="pv-why"[^>]*>Charging<\/text>/);
});

test('product flow and routes are lanes along the floor that say what they are', () => {
  const svg = planView(mixed, { names, flow: [{ from: 'm:l', to: 'm:c', text: 'Parts go from the CNC lathe to the outfeed conveyor' }], routes: [{ id: 'AMR-003', to: 'Assembly 1', text: 'AMR-003 on its way to Assembly 1' }, { id: 'AMR-008', to: 'Assembly 2', text: 'AMR-008 on its way to Assembly 2', bad: true }] });
  assert.equal(count(svg, /class="pv-flow" role="img" aria-label="Parts go from the CNC lathe to the outfeed conveyor"/g), 1);
  assert.equal(count(svg, /class="pv-route( bad)?" role="img"/g), 2);
  assert.equal(count(svg, /class="pv-route bad"/g), 1);
  assert.ok(!/NaN|undefined|Infinity/.test(svg));
});

test('layers are switched off with a class, and the grid is only for the editor', () => {
  assert.match(planView(mixed, { off: ['robots', 'labels'] }), /class="fv planmap pv off-robots off-labels"/);
  assert.equal(count(planView(mixed), /class="pv-grid"/g), 0);
  assert.equal(count(planView(mixed, { grid: true }), /class="pv-grid"/g), 1);
});

test('reach circles are drawn at the size asked for, twice: hatched on the floor and an edge over the equipment', () => {
  const svg = planView(mixed, { reach: { 1: 1.6 } });
  const r = cls => +new RegExp(`class="${cls}"[^>]* r="([\\d.]+)"`).exec(svg)[1];
  assert.equal(r('pv-reach'), r('pv-edge')); assert.ok(r('pv-reach') > 0);
});

test('the plan is the same for the same input, holds nothing odd, and is quick enough to redraw while typing', () => {
  const opts = { issues, names, flow: [{ from: 'm:l', to: 'm:c', text: 'Parts' }], routes: [{ id: 'AMR-003', to: 'Assembly 1', text: 'On its way' }] };
  assert.equal(planView(mixed, opts), planView(mixed, opts));
  assert.ok(!/NaN|undefined/.test(planView(mixed, opts)));
  const t = performance.now(); for (let i = 0; i < 10; i++) planView(mixed, opts);
  assert.ok((performance.now() - t) / 10 < 60, 'under 60 ms a drawing');
  assert.equal(planView({ areas: [], items: [] }), '');
});
