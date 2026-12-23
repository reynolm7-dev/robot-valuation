import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, matchAsk, ASK, KIND_LABEL } from './ask.mjs';
import { economics, weakest, scenario } from './economics.mjs';
import { whatChanged } from './explain.mjs';
import { countedAt } from './say.mjs';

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
  assert.match(n.text, /^Already decided in your notes: "Keep the old battery until the spring order" Why: Budget\. To be looked at again on 1 March 2027\. I would otherwise suggest: /);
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

// ---- Answers that read well and don't overstate -----------------------------------------------------------------------------
const said = a => a.blocks.map(b => b.text).join(' ');
const fleetOf = works => works.map((w, i) => row(`AMR-${i + 1}`, 'amr', w));
const money = (rs, o = {}) => { const e = economics(rs, { days: 7, ...o }); return { rows: rs, lines: o.lines || [], period: 'in the last 7 days', econ: e, weak: weakest(e), util10: scenario(rs, 'util', 10, { days: 7, ...o }) }; };

test('a robot or machine is called what people call it, and never by a name with two colons in a sentence', async () => {
  const { sayName } = await import('./ask.mjs');
  const of = (kind, list) => list.map(([id, name]) => ({ id, name, kind }));
  const all = [...of('arm', [['R1', 'Cell 1: lathe tending'], ['P1', 'Line A: case packer'], ['P2', 'Line A: palletiser'], ['P3', 'Line B: case packer'], ['M1', 'Machining: lathe tending'], ['M2', 'Machining: mill tending'], ['D1', 'Dispatch: palletiser'], ['H', 'H-014'], ['W', 'Weld cell 1: brackets'], ['S1', 'Cell 9: frames'], ['S2', 'Cell 9: brackets']]),
    ...of('machine', [['m:l', 'Cell 1: CNC lathe'], ['m:a', 'Line A: infeed conveyor'], ['m:d', 'Dispatch: outfeed conveyor'], ['m:w', 'Weld cell 1: power source'], ['m:o', 'Outfeed conveyor'], ['m:e', 'End-of-line palletiser'], ['m:h', 'Haas VF2']])];
  const say = Object.fromEntries(all.map(r => [r.id, sayName(r, all)]));
  assert.deepEqual(say, { R1: 'Cell 1', P1: 'the case packer on Line A', P2: 'the palletiser on Line A', P3: 'the case packer on Line B', M1: 'the lathe tending robot in Machining', M2: 'the mill tending robot in Machining', D1: 'the palletiser in Dispatch', H: 'H-014',
    W: 'Weld cell 1', S1: 'the frames robot at Cell 9', S2: 'the brackets robot at Cell 9', 'm:l': 'the CNC lathe at Cell 1', 'm:a': 'the infeed conveyor on Line A', 'm:d': 'the outfeed conveyor in Dispatch', 'm:w': 'the power source at Weld cell 1', 'm:o': 'the outfeed conveyor', 'm:e': 'the end-of-line palletiser', 'm:h': 'Haas VF2' });
  assert.equal(sayName(null, all), 'it');
});

test('what changed names a robot the way people do', () => {
  const rs = [row('R1', 'arm', 3000, { name: 'Cell 1: lathe tending' }), row('P1', 'arm', 3000, { name: 'Line A: case packer' }), row('P2', 'arm', 3000, { name: 'Line B: case packer' })];
  const h = (t, units) => ({ t, planned: 60, work: 50, units }), W7 = 7 * 86400;
  const C = whatChanged(rs.map((r, i) => ({ asset: r, hours: [h(10, 100), h(W7 + 10, i === 1 ? 40 : 100)] })), { from: W7, to: 2 * W7 }, { from: 0, to: W7 });
  const a = ask('changed', { rows: rs, changed: C });
  assert.match(a.blocks[1].text, /^The case packer on Line A accounts for 60 units of the fall/);
  assert.equal(a.chart.rows[0].label, 'Line A: case packer', 'a chart keeps the full name');
});

test('a weakest return is only named when it stands out', () => {
  const even = money(fleetOf([4000, 4010, 3990, 4005])), odd = money(fleetOf([4000, 4010, 3990, 2000]));
  assert.doesNotMatch(said(ask('cost', even)), /weakest/);
  assert.match(said(ask('cost', odd)), /AMR-4 has the weakest return: €[\d,]+ a year, against a median of €[\d,]+ for mobile robots\. It /);
  const none = ask('weakest', even), one = ask('weakest', odd);
  assert.match(said(none), /None stands out: each returns about as much as the others\./);
  assert.ok(!none.blocks.some(b => b.kind === 'recommendation'));
  assert.equal(one.blocks.filter(b => b.kind === 'calculated').length, 1, 'only the one that stands out is listed');
  assert.match(one.blocks.at(-1).text, /^Start with AMR-4: it /);
});

test('a robot that costs more than it does has a minus sign before the euro', () => {
  const C = money([row('A', 'humanoid', 120), row('B', 'humanoid', 130)]);
  assert.match(said(ask('weakest', C)), /−€[\d,]+ a year/); assert.doesNotMatch(said(ask('weakest', C)) + said(ask('asset', C, 'A')), /€-/);
});

test('what lost time cost is no sales, no price or a figure, each said once and plainly', () => {
  const rs = [row('A', 'arm', 3000, { home: 'L1' }), row('B', 'arm', 4000, { home: 'L2' })], L = (id, done) => ({ id, done, target: 1000, share: done / 1000 });
  const down = o => said(ask('downtime', money(rs, o))), met = [L('L1', 1000), L('L2', 1010)], short = [L('L1', 785), L('L2', 1010)];
  assert.match(down({ lines: met, marginPerPart: 2 }), /It cost no sales: every line still met its target\./);
  assert.match(down({ lines: short }), /L1 is 215 units short of its target, and no margin per part is set, so I can't price it\./);
  assert.doesNotMatch(down({ lines: short }), /€0/);
  assert.match(down({ lines: short, marginPerPart: 2 }), /that is about €\d/);
  assert.match(down({}), /It is not priced: add a margin per part and line targets/);
  for (const o of [{}, { lines: short }]) assert.equal((down(o).match(/not priced|can't price/gi) || []).length, 1);
  assert.doesNotMatch(down({}), /minutes lost times/);
});

test('the first job says how it is marked, and a service that is due is said once', () => {
  const r = { ...rows[1], findings: [{ level: 'act', check: 'Battery health', detail: 'Holds 37% less.' }, { level: 'watch', check: 'Service', detail: 'Service due in about 6 days (55 running hours).' }], service: { days: 6, hours: 55 } };
  const t = said(ask('maintenance', { rows: [r] }));
  assert.match(t, /First: AMR-008, because it is marked Act now\./);
  assert.equal(t.match(/service due/gi).length, 1);
});

test('payback under a year is in months, and is not mentioned when it would read the same', () => {
  const C = money(fleetOf([4000, 4010, 3990]));
  assert.match(said(ask('asset', C, 'AMR-1')), /it pays back in about \d+ months\./);
  assert.match(said(ask('util10', C)), /payback moves from about 11 months to about 10 months/);
  assert.doesNotMatch(said(ask('util10', money(fleetOf([4790, 4795, 4792])))), /payback/, 'already flat out, so nothing moves');
  const slow = money([row('A', 'humanoid', 2400), row('B', 'humanoid', 2450)]);
  assert.match(said(ask('util10', slow)), /payback moves from about [\d.]+ years to about [\d.]+ years/);
});

test('a note is quoted where it bears on the question, not in every answer about the robot', async () => {
  const { withNotes } = await import('./ask.mjs');
  const note = (subject, text, why) => ({ id: text, kind: 'decision', subject, text, why, until: '', by: 'Lead', at: 1 });
  const own = { rows: [{ id: 'R1', name: 'Cell 1: lathe tending', kind: 'arm', href: '#/r1' }], facts: [note('robot:R1', 'Cell 1 keeps its current gripper fingers', 'The new set is on order')] };
  const lines = (id, text, more = {}) => withNotes({ id, q: 'How is it?', blocks: [{ kind: 'fact', text, href: '#/finding/x' }], ...more }, own, 'R1').blocks.length;
  assert.equal(lines('asset', 'It is working.'), 2); assert.equal(lines('problem', 'It stops a lot.'), 2);
  assert.equal(lines('made', '590 units in the last 7 days.'), 1);
  assert.equal(lines('asset', 'It costs €40,000 a year.', { about: 'cost' }), 1);
  assert.equal(lines('todo', 'Check the gripper\'s air pressure.'), 2);
  const site = { rows: [], facts: [note('site', 'Mobile robots charge in the break, not between runs', 'Charging between runs left Assembly 2 waiting for parts')] };
  const q = text => withNotes({ id: 'downtime', q: 'How much output did we lose to downtime?', blocks: [{ kind: 'calculated', text }] }, site, null).blocks.length;
  assert.equal(q('About 900 units of time were lost to faults and waiting. Assembly 2 made fewer parts.'), 1);
  assert.equal(q('AMR-008 made less, from more time charging.'), 2);
});

test('failures against a goal read as a sentence', () => {
  const g = { id: 'g', kind: 'goal', subject: 'site', metric: 'failures', target: 10, per: 'week', text: 'Fewer than 10 stops a week', by: 'Lead', at: 1 };
  const t = said(ask('faults', { ...ctx, facts: [g], goalActual: () => 5 }));
  assert.match(t, /There were 5 failures against the goal of 10 a week\./);
});

test('the asset with the most faults can be a machine: its alarms count too', () => {
  const pal = { id: 'm:pal', name: 'End-of-line palletiser', kind: 'machine', href: '#/machine/pal', alarms: { n: 12, top: 'Pallet dispenser empty', topN: 9 } }, quiet = { id: 'm:cnc', name: 'Cell 1: CNC lathe', kind: 'machine', href: '#/machine/cnc', alarms: { n: 1, top: 'Door open', topN: 1 } };
  const arm = { id: '1', name: 'Cell 3: deburr and pack', kind: 'arm', href: '#/robot/1', failed: 0, estop: 4, fault: 0 }, at = more => ask('faults', { rows: [arm], period: 'in the last 7 days', ...more });
  const t = at({ machines: [quiet, pal] }).blocks.map(b => b.text).join(' ');
  assert.match(t, /^The end-of-line palletiser had the most: 12 alarms in the last 7 days\./); assert.match(t, /Most often: "Pallet dispenser empty" \(9 of 12\)\./);
  const alarm = (n, topN) => at({ rows: [], machines: [{ ...pal, alarms: { n, top: 'Pallet dispenser empty', topN } }] }).blocks[1].text; assert.equal(alarm(12, 12), 'All were "Pallet dispenser empty".'); assert.equal(alarm(1, 1), 'It was "Pallet dispenser empty".'); assert.match(t, /Next: Cell 3, 4 stops\./);
  assert.deepEqual(at({ machines: [quiet, pal] }).chart.rows.map(r => r.value), [12, 4, 1]);
  assert.match(at({ machines: [quiet] }).blocks[0].text, /^Cell 3 had the most: 4 stops/); assert.equal(at({ rows: [], machines: [quiet] }).blocks[0].text, 'Cell 1 had 1 alarm in the last 7 days.');
  assert.match(at({ rows: [], machines: [] }).blocks[0].text, /^No faults, alarms or failed tasks/);
});

test('a robot nobody has named yet goes by its model, and by its serial number only when two share the model', async () => {
  const { sayName } = await import('./ask.mjs'), of = (id, name) => ({ id, name, kind: 'arm' });
  const a = of('20225300417', 'UR5e 20225300417'), b = of('20235300102', 'UR10e 20235300102'), c = of('20225300418', 'UR5e 20225300418'), bare = of('20225300417', '20225300417');
  assert.equal(sayName(a, [a]), 'the UR5e'); assert.equal(sayName(a, [a, b]), 'the UR5e'); assert.equal(sayName(b, [a, b, c]), 'the UR10e');
  assert.equal(sayName(a, [a, b, c]), 'UR5e 20225300417'); assert.equal(sayName(bare, [bare]), '20225300417');
});

test('a robot\'s own answer tells an unusual day in plain words, once', () => {
  const D = 86400, day = 1797292800, odd = (metric, observed, expected) => ({ asset: { id: 'R1', name: 'R1', kind: 'arm' }, metric, label: metric, day, from: day, until: day, days: 1, observed, expected, z: 9, level: 'watch', means: '', text: 'Utilisation was 63% against an expected 90%, 9.2 times its usual spread' });
  const r = row('R1', 'arm', 3000), a = ask('asset', { ...money([r]), anom: { list: [odd('util', 0.63, 0.9), odd('output', 54, 78), odd('energy', 2.5, 2.1)], learning: [], checked: 1 }, tz: 'UTC' }, 'R1'), t = a.blocks.map(b => b.text);
  assert.ok(t.includes('It worked 63% of its planned time, against 90% usually, on Tuesday 15 December.'), t.join(' | ')); assert.doesNotMatch(said(a), /spread|Wh for each|planned hour/);
});

test('output is counted at the last robot on the line, and just at the robot when there is only one', () => {
  assert.equal(countedAt('Cell 3', 3), 'Cell 3, the last robot on the line');
  assert.equal(countedAt('Cell 3', 1), 'Cell 3');
});
