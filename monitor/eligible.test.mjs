import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, mayNot, startNo, able, attention, crewRefusal, keepCrew, needId } from './eligible.mjs';

const T = '2027-01-04', need = (more = {}) => ({ id: needId('L', more.work || 'run'), station: 'L', work: 'run', proof: true, permit: true, certs: [], ...more });
const proof = (person, more = {}) => ({ id: `pf-${person}-${more.what || 'run'}-${more.state || ''}${more.until || ''}`, person, what: 'run', station: 'L', cert: null, ref: 'Folder 3', from: '2026-01-01', until: null, state: 'confirmed', ...more });
const permit = (person, more = {}) => ({ id: `pm-${person}-${more.state || ''}`, person, work: 'run', station: 'L', from: '2026-01-01', until: null, other: false, state: 'given', ...more });
const people = [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }], ctx = (more = {}) => ({ people, needs: [need()], proofs: [proof('a')], permits: [permit('a')], turns: [], times: [], plans: [], jobs: [], work: [], today: T, ...more });
const can = (c, more = {}) => answer(c, { person: 'a', station: 'L', work: 'run', on: T, ...more });

test('with proof and permission the answer is yes, and a skill alone is never enough', () => {
  assert.deepEqual(can(ctx()), { can: 'yes', why: [], here: true, asked: true, fit: 'yes' });
  const skilled = [{ ...people[0], skills: [{ asset: 'L', can: ['run', 'set up', 'repair'], until: null }] }];
  assert.equal(can(ctx({ people: skilled, permits: [] })).can, 'no'); assert.equal(can(ctx({ people: skilled, proofs: [] })).can, 'unknown');
});
test('what is not known is never a yes', () => {
  assert.deepEqual(can(ctx({ proofs: [] })).why, ['no proof that they can run it is kept']);
  for (const c of [ctx({ proofs: [] }), ctx({ proofs: [proof('a', { state: 'waiting' })] }), ctx({ needs: [need({ certs: ['First aid'] })] })]) {
    assert.equal(can(c).can, 'unknown'); assert.match(mayNot(c, { person: 'a', station: 'L', work: 'run', on: T }), /^it is not known whether Ann can do this: /);
  }
  const shifts = can(ctx(), { shift: 'Late' }); assert.deepEqual([shifts.can, shifts.why], ['unknown', ['which shifts they work is not written down']]);
});
test('proof counts on its first and its last day, and not the day after', () => {
  const c = ctx({ proofs: [proof('a', { from: '2026-12-01', until: '2027-01-04' })] });
  assert.equal(can(c).can, 'yes'); assert.equal(can(c, { on: '2026-12-01' }).can, 'yes'); assert.equal(can(c, { on: '2027-01-05' }).can, 'no'); assert.equal(can(c, { on: '2026-11-30' }).can, 'unknown');
  assert.deepEqual(can(c, { on: '2027-01-05' }).why, ['the proof that they can run it ended on 4 January 2027']);
});
test('a permission taken back stops them, and another that still stands does not', () => {
  const taken = permit('a', { state: 'taken' });
  assert.deepEqual(can(ctx({ permits: [taken] })).why, ['their permission to run it was taken back']); assert.equal(can(ctx({ permits: [taken, permit('a')] })).can, 'yes');
  assert.match(can(ctx({ permits: [permit('a', { from: '2027-02-01' })] })).why[0], /starts on 1 February 2027/); assert.match(can(ctx({ permits: [permit('a', { until: '2027-01-03' })] })).why[0], /ended on 3 January 2027/);
});
test('one certificate does not stand for another', () => {
  const c = ctx({ needs: [need({ certs: ['First aid', 'Forklift'] })], proofs: [proof('a'), proof('a', { what: 'certificate', station: null, cert: 'first aid ' })] });
  assert.deepEqual([can(c).can, can(c).why], ['unknown', ['no proof of “Forklift” is kept']]);
});
test('away, gone and on another shift are a no, whatever they may do', () => {
  const as = more => ctx({ people: [{ ...people[0], ...more }, people[1]] });
  assert.deepEqual(can(as({ away: [{ from: T, to: T }] })), { can: 'no', why: ['they are away on 4 January 2027'], here: false, asked: true, fit: 'yes' });
  assert.match(can(as({ last: '2027-01-03' })).why[0], /last day was 3 January 2027/); assert.equal(can(as({ last: T })).can, 'yes');
  assert.match(can(as({ shifts: ['Early'] }), { shift: 'Late' }).why[0], /do not work the Late shift/); assert.equal(can(as({ shifts: ['late'] }), { shift: 'Late' }).can, 'yes');
});
test('someone who may only do it with someone needs a person who is allowed alone', () => {
  const c = ctx({ proofs: [proof('a'), proof('b')], permits: [permit('a', { other: true }), permit('b')] }), ask = { person: 'a', station: 'L', work: 'run', on: T };
  assert.equal(can(c).can, 'with'); assert.match(mayNot(c, ask), /say who$/); assert.match(mayNot(c, { ...ask, beside: 'a' }), /say who$/); assert.equal(mayNot(c, { ...ask, beside: 'b' }), '');
  assert.match(mayNot({ ...c, permits: [permit('a', { other: true }), permit('b', { other: true })] }, { ...ask, beside: 'b' }), /^Bo is not allowed to do this alone/);
});
test('where nothing is asked nobody is checked and nobody need be named', () => {
  const c = ctx({ needs: [] }); assert.equal(can(c, { person: 'b' }).can, 'yes'); assert.equal(can(c).asked, false); assert.equal(startNo(c, { station: 'L', on: T }), '');
  assert.equal(startNo(c, { person: 'zz', station: 'L', on: T }), 'that person is not on the list');
});
test('a step asks who is doing it, and who sets it up when that is asked for', () => {
  const c = ctx({ needs: [need(), need({ work: 'set up', permit: false })] });
  assert.equal(startNo(c, { station: 'L', on: T }), 'say who is doing this step'); assert.equal(startNo(c, { person: 'a', station: 'L', on: T }), '');
  assert.match(startNo(c, { person: 'a', station: 'L', setup: true, on: T }), /no proof that they can set it up is kept/);
  assert.equal(startNo({ ...c, proofs: [proof('a'), proof('b', { what: 'set up' })] }, { person: 'a', setter: 'b', station: 'L', setup: true, on: T }), '');
});
test('a proof is confirmed as it was saved, and then never changes', () => {
  const w = { ...proof('a', { state: 'waiting' }), id: 'x' }, no = (was, now, c = ctx()) => crewRefusal('proof', was, now, c);
  assert.equal(no(null, w), ''); assert.match(no(null, { ...w, state: 'confirmed' }), /waits until/); assert.equal(no(w, { ...w, state: 'confirmed' }), ''); assert.match(no(w, { ...w, state: 'confirmed', until: '2030-01-01' }), /save it first/);
  const y = { ...w, state: 'confirmed' }; assert.match(no(y, { ...y, until: '2030-01-01' }), /does not change/); assert.match(no(y, null), /stays on record/); assert.match(no(y, { ...y, state: 'withdrawn' }), /say why/); assert.equal(no(y, { ...y, state: 'withdrawn', why: 'Wrong person' }), '');
  const kept = keepCrew('proof', { ...w, addedBy: 'Ann', addedAt: 1 }, { ...y, confirmedBy: 'The owner', addedBy: 'X' }, { by: 'Mo', at: 9 }); assert.deepEqual([kept.addedBy, kept.confirmedBy, kept.confirmedAt], ['Ann', 'Mo', 9], 'who said yes is never taken from what was sent');
});
test('a person with records is not removed, and a name or an account is used once', () => {
  assert.match(crewRefusal('person', people[0], null, ctx()), /last day instead/); assert.equal(crewRefusal('person', people[1], null, ctx()), '');
  assert.match(crewRefusal('person', null, { id: 'c', name: ' ann ' }, ctx()), /already on the list/); assert.equal(crewRefusal('person', null, { id: 'c', name: 'Ann' }, ctx({ people: [{ ...people[0], last: '2026-12-01' }] })), '');
  assert.match(crewRefusal('person', null, { id: 'c', name: 'Cy', account: 'u' }, ctx({ people: [{ ...people[0], account: 'u' }] })), /linked to someone else/);
});
const PLAN = { plans: [{ version: 1, orders: [{ job: 'j', steps: [{ station: 'L' }] }] }], jobs: [{ id: 'j', name: 'Brackets' }] };
test('a step is given only to someone who can, and the inbox says when that stops being so', () => {
  const turn = { id: 'j.1', job: 'j', step: 1, person: 'a', on: '2027-01-06' }, c = ctx(PLAN); assert.equal(crewRefusal('turn', null, turn, c), ''); assert.match(crewRefusal('turn', null, { ...turn, person: 'b' }, c), /^Bo can not do this/);
  assert.match(crewRefusal('turn', null, { ...turn, on: '2027-01-03' }, c), /today or a later day/);
  const given = { ...c, turns: [turn] }, titles = x => attention(x).map(i => i.title); assert.deepEqual(titles(given), []);
  assert.deepEqual(titles({ ...given, people: [{ ...people[0], away: [{ from: '2027-01-06', to: '2027-01-06' }] }, people[1]] }), ['A step needs someone else']);
  assert.deepEqual(titles({ ...given, permits: [permit('a', { state: 'taken' })] }), ['A step needs someone else']);
  assert.deepEqual(titles({ ...c, permits: [permit('a', { state: 'taken' })], work: [{ job: 'j', step: 1, n: 1, state: 'going', began: 1, person: 'a' }] }), ['A step needs someone else'], 'also when it has begun');
});
test('proof that runs out is said once, and only where something asks for it', () => {
  const c = ctx({ proofs: [proof('a', { until: '2027-01-20' })] }); assert.deepEqual(attention(c).map(i => i.title), ['Proof runs out soon']);
  assert.deepEqual(attention({ ...c, needs: [] }), []); assert.deepEqual(attention({ ...c, proofs: [...c.proofs, proof('a')] }), [], 'another already covers what comes after');
});

// Plan 08's own first test, on made-up people: 30 employees and 5 contractors on two shifts, three lines, five CNC machines and two robot cells.
const CNC = ['C1', 'C2', 'C3', 'C4', 'C5'], CELL = ['R1', 'R2'], ALL = [...CNC, ...CELL], LINE = { C1: 1, C2: 1, R1: 1, C3: 2, C4: 2, R2: 2, C5: 3 };
function factory() {
  const team = Array.from({ length: 35 }, (_, i) => ({ id: `p${i}`, name: `Person ${i + 1}`, type: i < 30 ? 'employee' : 'contractor', company: i < 30 ? null : 'Agency', last: i < 30 ? null : '2027-01-29', shifts: [i % 2 ? 'Late' : 'Early'], away: [] }));
  const proofs = [], permits = [], needs = ALL.map(s => ({ id: needId(s, 'run'), station: s, work: 'run', proof: true, permit: true, certs: CELL.includes(s) ? ['Robot cell safety'] : [] }));
  team.forEach((p, i) => { const s = ALL[i % 7]; proofs.push(proof(p.id, { station: s })); permits.push(permit(p.id, { station: s })); if (CELL.includes(s)) proofs.push(proof(p.id, { what: 'certificate', station: null, cert: 'Robot cell safety' })); });
  return { people: team, proofs, permits, needs, turns: [], times: [], today: T, jobs: [{ id: 'j', name: 'Brackets' }], work: [], plans: [{ version: 1, orders: [{ job: 'j', steps: ALL.map(station => ({ station })) }] }] };
}
test('plan 08, first test: 35 people, two shifts, seven stations: the count is of who can, not of heads', () => {
  const c = factory(), count = (x, station, shift, on = T) => able(x, { station, shift, on }).who.length, all = (x, on) => ALL.reduce((n, s) => n + count(x, s, 'Early', on) + count(x, s, 'Late', on), 0);
  assert.equal(new Set(Object.values(LINE)).size, 3); assert.equal(all(c), 35);
  for (const s of ALL) assert.equal(count(c, s, 'Early') + count(c, s, 'Late'), 5);
  assert.equal(all(c, '2027-02-01'), 30, 'the contractors have gone');
  // The three faults, each on one person at C1: p0 (Early), p7 (Late), p14 (Early).
  const expired = { ...c, proofs: c.proofs.map(x => x.person === 'p0' ? { ...x, until: '2027-01-03' } : x) }, revoked = { ...expired, permits: c.permits.map(x => x.person === 'p7' ? { ...x, state: 'taken' } : x) };
  const absent = { ...revoked, people: c.people.map(p => p.id === 'p14' ? { ...p, away: [{ from: T, to: T }] } : p) }, at = able(absent, { station: 'C1', shift: 'Early', on: T });
  assert.deepEqual([at.who.map(p => p.id), at.away.map(p => p.id), at.out.map(p => p.id)], [['p28'], ['p14'], ['p0', 'p7']]); assert.equal(count(absent, 'C1', 'Late'), 1); assert.equal(all(absent), 32);
  const turn = (person, step = 1) => crewRefusal('turn', null, { id: `j.${step}`, job: 'j', step, person, on: T }, absent);
  assert.match(turn('p0'), /ended on 3 January 2027/); assert.match(turn('p7'), /taken back/); assert.match(turn('p14'), /away/); assert.equal(turn('p28'), ''); assert.match(turn('p28', 2), /no permission/, 'the wrong machine');
  for (const p of ['p0', 'p7', 'p14', '', null]) assert.notEqual(startNo(absent, { person: p, station: 'C1', on: T }), '');
  const bare = { ...absent, proofs: [], permits: [] }; for (const s of ALL) for (const p of c.people) assert.notEqual(answer(bare, { person: p.id, station: s, work: 'run', on: T }).can, 'yes', 'with nothing known nobody can');
});
test('why someone else may not do it is for an owner or a manager to see: others are told only that', () => {
  const ask = { person: 'a', station: 'L', work: 'run', on: T }, hide = { sees: id => id === 'b' };
  assert.equal(mayNot(ctx({ permits: [permit('a', { state: 'taken' })], ...hide }), ask), 'Ann can not do this. An owner or a manager can see why'); assert.equal(mayNot(ctx({ proofs: [], ...hide }), ask), 'it is not known whether Ann can do this. An owner or a manager can see why');
  assert.match(mayNot(ctx({ permits: [], ...hide }), { ...ask, person: 'b' }), /they have no permission to run it/, 'their own reasons are theirs to read');
});
test('of days away only the dates are kept, and in the right order', () => {
  const p = { id: 'c', name: 'Cy', away: [{ from: '2027-01-05', to: '2027-01-06', why: 'ill' }] }; assert.equal(crewRefusal('person', null, p, ctx()), ''); assert.deepEqual(keepCrew('person', null, p, {}).away, [{ from: '2027-01-05', to: '2027-01-06' }]);
  for (const away of ['x', [{ from: '2027-01-06', to: '2027-01-05' }], [{ from: '2027-01-06' }], [null]]) assert.match(crewRefusal('person', null, { ...p, away }, ctx()), /first and the last day away/);
});
test('someone a step report names stays, and a link to an account that has left the site does not stop other changes', () => {
  assert.match(crewRefusal('person', people[1], null, ctx({ work: [{ job: 'j', step: 1, n: 1, setter: 'b' }] })), /last day instead/);
  const was = { ...people[0], account: 'u' }, c = ctx({ members: [] }); assert.equal(crewRefusal('person', was, { ...was, name: 'Anna' }, c), ''); assert.match(crewRefusal('person', was, { ...was, account: 'v' }, c), /not on this site/);
});
