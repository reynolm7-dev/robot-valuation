import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, matchAsk, ASK, KIND_LABEL } from './ask.mjs';
import { economics, weakest, scenario } from './economics.mjs';
import { whatChanged } from './explain.mjs';

const row = (id, kind, work, o = {}) => ({ id, name: id, kind, href: `#/x/${id}`, sched: 4800, work, idle: 4800 - work, fault: 60, done: work, failed: 5, wh: work * 10, home: 'Assembly 1', availability: work / 4800, status: 'Working', findings: [], ...o });
const rows = [row('H-011', 'humanoid', 4000), row('AMR-008', 'amr', 2500, { failed: 66, findings: [{ level: 'act', check: 'Battery health', detail: 'Holds 37% less.' }] }), row('ARM-1', 'arm', 3800)];
const lines = [{ id: 'Assembly 1', done: 2551, target: 2880, share: 2551 / 2880 }];
const W = 7 * 86400, hrs = (u1, u2) => [{ t: 10, planned: 60, work: 50, units: u1 }, { t: W + 10, planned: 60, work: 50, units: u2 }];
const changed = whatChanged(rows.map((r, i) => ({ asset: r, hours: hrs(100, i === 1 ? 60 : 100) })), { from: W, to: 2 * W }, { from: 0, to: W });
const econ = economics(rows, { days: 7, lines, marginPerPart: 3 });
const ctx = { rows, lines, tasks: { reasons: [['Docking failed', 50]], repeated: [] }, period: 'in the last 7 days', econ, weak: weakest(econ), changed, util10: scenario(rows, 'util', 10, { days: 7 }), anom: { list: [], learning: [] } };

test('typed words and asset names find the question', () => {
  assert.deepEqual(matchAsk('which robot is costing us the most money?', rows), { id: 'cost', assetId: null });
  assert.equal(matchAsk('what changed compared with last week', rows).id, 'changed');
  assert.deepEqual(matchAsk('how is amr-008 doing', rows), { id: 'asset', assetId: 'AMR-008' });
  assert.equal(matchAsk('tell me a joke', rows), null);
});

test('every question answers with typed statements and a period', () => {
  for (const Q of ASK) {
    const a = ask(Q.id, ctx);
    assert.ok(a.blocks.length, Q.id);
    for (const b of a.blocks) assert.ok(KIND_LABEL[b.kind], `${Q.id}: kind ${b.kind}`);
    assert.ok(a.period && a.q, Q.id);
  }
});

test('what changed names the asset that accounts for it', () => {
  const a = ask('changed', ctx);
  assert.match(a.blocks[0].text, /Output fell 40 units/);
  assert.match(a.blocks[1].text, /AMR-008 accounts for 40 units/);
  assert.equal(a.chart.rows[0].label, 'AMR-008');
});

test('not enough data says so', () => {
  const a = ask('cost', { rows: [], period: 'today', econ: economics([], {}) });
  assert.equal(a.enough, false);
  assert.match(ask('line', { ...ctx, lines: [] }).blocks[0].text, /No lines with targets/);
});

test('an asset question sums up that asset', () => {
  const a = ask('asset', ctx, 'AMR-008');
  assert.match(a.blocks.map(b => b.text).join(' '), /Battery health/);
  assert.ok(a.blocks.some(b => b.kind === 'estimate'));
});

test('the briefing question is found and combines the other answers', () => {
  assert.equal(matchAsk("What's happening in the factory today?", rows).id, 'today');
  const a = ask('today', ctx);
  assert.match(a.blocks[0].text, /Output fell 40 units/);
  assert.ok(a.blocks.some(b => /AMR-008, battery health/.test(b.text)));
  assert.equal(a.blocks.at(-1).kind, 'recommendation');
});

test('a question about a decline when output rose says so, then gives causes and next steps', () => {
  assert.equal(matchAsk('Why has production throughput declined this week?', rows).id, 'output');
  const up = whatChanged(rows.map((r, i) => ({ asset: r, hours: hrs(100, i === 1 ? 60 : 130) })), { from: W, to: 2 * W }, { from: 0, to: W });
  const a = ask('output', { ...ctx, lines: [], changed: up });
  assert.match(a.blocks[0].text, /^Output has not fallen\. Output rose/);
  assert.ok(a.blocks.some(b => b.kind === 'recommendation' && /AMR-008: it made 40 fewer units/.test(b.text)));
  assert.ok(a.blocks.some(b => /units' worth of time was lost/.test(b.text)));
});

test('answers quote the factory notes that bear on them, with who and when, and compare a goal', () => {
  const at = Date.parse('2026-12-03T12:00:00Z') / 1000;
  const facts = [
    { id: 'p1', kind: 'problem', status: 'open', subject: 'robot:AMR-008', text: 'Battery swaps are late on nights', by: 'Maint', at },
    { id: 'p2', kind: 'problem', status: 'closed', subject: 'robot:AMR-008', text: 'Battery charger tripped', by: 'Maint', at },
    { id: 'd1', kind: 'decision', subject: 'robot:ARM-1', text: 'ARM-1 runs one shift', why: 'Waiting for a fixture', until: '', by: 'Lead', at },
    { id: 'g1', kind: 'goal', subject: 'site', metric: 'volume', target: 3000, per: 'week', text: '3,000 units a week', by: 'Lead', at },
  ];
  const C = { ...ctx, facts, goalActual: g => g.metric === 'volume' ? 2551 : null };
  const a = ask('asset', C, 'AMR-008'), notes = a.blocks.filter(b => b.kind === 'note');
  assert.deepEqual(notes.map(b => b.text), ['Known problem in your notes: "Battery swaps are late on nights"']);
  assert.equal(notes[0].by, 'Maint'); assert.equal(notes[0].at, at);
  const o = ask('output', C), on = o.blocks.filter(b => b.kind === 'note' || /against the goal/.test(b.text));
  assert.equal(on[0].text, 'Goal in your notes: "3,000 units a week"');
  assert.equal(on[1].text, 'Production volume is 2,551 against the goal of 3,000 a week.');
  assert.ok(!ask('cost', C).blocks.some(b => b.kind === 'note'), 'a question on another topic quotes nothing');
  assert.deepEqual(ask('asset', ctx, 'AMR-008').blocks, ask('asset', { ...ctx, facts: [] }, 'AMR-008').blocks, 'no notes, same answer');
  assert.equal(KIND_LABEL.note, 'Note');
});

test('a note on a robot is only quoted when the lines about that robot share a word with it', () => {
  const at = 1765000000, n = (text, subject) => ({ id: text, kind: 'problem', status: 'open', subject, text, by: 'x', at });
  const C = { ...ctx, facts: [n('Battery swaps are late', 'robot:AMR-008'), n('Docking keeps failing on nights', 'robot:H-011')] };
  const texts = ask('maintenance', C).blocks.filter(b => b.kind === 'note').map(b => b.text);
  assert.deepEqual(texts, ['Known problem in your notes: "Battery swaps are late"']);
});

test('a recommendation that a current decision covers says what was decided instead; an expired one is flagged', () => {
  const now = Date.parse('2027-01-10T12:00:00Z') / 1000;
  const dec = until => ({ id: 'd', kind: 'decision', subject: 'robot:AMR-008', text: 'Keep the old battery until the spring order', why: 'Budget', until, by: 'Lead', at: now });
  const plain = ask('maintenance', ctx).blocks.filter(b => b.kind === 'recommendation' && b.href === '#/x/AMR-008');
  assert.ok(plain.length, 'the plain answer recommends work on AMR-008 (its battery finding)');
  const a = ask('maintenance', { ...ctx, now, facts: [dec('2027-03-01')] }).blocks;
  assert.ok(!a.some(b => b.kind === 'recommendation' && b.href === '#/x/AMR-008'));
  const n = a.find(b => b.kind === 'note' && /Already decided/.test(b.text));
  assert.match(n.text, /^Already decided in your notes: "Keep the old battery until the spring order" Why: Budget\. To be looked at again on 1 March 2027\. Halberd would otherwise suggest: /);
  const other = ask('maintenance', { ...ctx, now, facts: [{ ...dec(''), text: 'Paint the bay floor in March', why: '' }] }).blocks;
  assert.ok(other.some(b => b.kind === 'recommendation' && b.href === '#/x/AMR-008'), 'a decision on something else leaves the advice');
  const late = ask('asset', { ...ctx, now, facts: [dec('2027-01-01')] }, 'AMR-008').blocks.find(b => b.kind === 'note');
  assert.match(late.text, /It was to be looked at again on 1 January 2027\.$/);
});

test('a question can name a robot by its short name, if no other robot shares it', async () => {
  const { assetIn } = await import('./ask.mjs');
  const rows = [{ id: 'R1', name: 'Cell 3: deburr and pack' }, { id: 'R2', name: 'Cell 30: weld' }, { id: 'R4', name: 'Line A: case packer' },
    { id: 'R5', name: 'Line A: palletiser' }, { id: 'H-014', name: 'H-014' }];
  assert.equal(assetIn('how is cell 3 doing?', rows)?.id, 'R1');
  assert.equal(assetIn('and Cell 30', rows)?.id, 'R2', 'whole words: Cell 3 is not Cell 30');
  assert.equal(assetIn('why is Line A slow', rows), null, 'shared short name');
  assert.equal(assetIn('line a: palletiser stops', rows)?.id, 'R5');
  assert.equal(assetIn('h-014 temperatures', rows)?.id, 'H-014');
  assert.equal(matchAsk('How is Cell 3 doing', rows).assetId, 'R1');
});
