import test from 'node:test';
import assert from 'node:assert/strict';
import { rankIssues, issueCounts } from './issues.mjs';

const rows = [
  { id: 'H-012', name: 'H-012', level: 'ok', area: 'Assembly 1', findings: [] },
  { id: 'AMR-008', name: 'AMR-008', level: 'watch', area: 'Stores', findings: [{ level: 'watch', check: 'Battery fading', detail: 'Holds 58% of new' }] },
  { id: 'H-014', name: 'H-014', level: 'act', area: 'Assembly 2', findings: [{ level: 'act', check: 'Hot joint', detail: 'Left knee 72 °C', why: 'Rising 4 °C a day', basis: '5 days of readings' }] },
  { id: 'X-1', name: 'X-1', level: 'ok', status: 'Fault', area: 'Dispatch', findings: [] },
];

test('critical comes first, then warnings, then service', () => {
  const list = rankIssues(rows, { service: [{ id: 'AMR-005', hoursLeft: 55 }, { id: 'H-011', hoursLeft: 260 }], lines: [{ id: 'Assembly 2' }] });
  assert.deepEqual(list.map(i => i.sev), ['crit', 'crit', 'warn', 'attn']);
  assert.deepEqual(issueCounts(list), { crit: 2, warn: 1, attn: 1 });
  assert.ok(!list.some(i => i.subject === 'H-011'), 'service far off is not an issue');
});

test('an issue keeps the fact apart from the explanation', () => {
  const [i] = rankIssues(rows, { lines: [{ id: 'Assembly 2' }] }).filter(x => x.subject === 'H-014');
  assert.equal(i.fact, 'Left knee 72 °C');
  assert.equal(i.explain, 'Rising 4 °C a day');
  assert.equal(i.basis, '5 days of readings');
  assert.deepEqual(i.consequence, { kind: 'line', id: 'Assembly 2' });
});

test('a fault with no finding still shows, and links no line it does not feed', () => {
  const i = rankIssues(rows).find(x => x.subject === 'X-1');
  assert.equal(i.sev, 'crit');
  assert.equal(i.title, 'In fault');
  assert.equal(i.consequence, null);
});

test('a robot with a finding is not listed twice for service', () => {
  const list = rankIssues(rows, { service: [{ id: 'H-014', hoursLeft: 10 }] });
  assert.equal(list.filter(i => i.subject === 'H-014').length, 1);
});
