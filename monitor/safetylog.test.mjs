import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanIncident, cleanAssessment, cleanAcceptance, cleanTooling, cleanLife, latestAssessments, reviewState, limitRows, safetyCounts, monthReport, attention } from './safetylog.mjs';

const today = '2026-12-24', assets = [{ id: 'A1', name: 'Cell 1', kind: 'arm' }, { id: 'A2', name: 'Cell 2', kind: 'arm' }];

test('an incident keeps what happened and what changed, and nothing about a person', () => {
  const x = cleanIncident({ kind: 'near-miss', date: '2026-12-10', asset: 'A1', what: ' A part fell from the gripper ', looked: 'Fitter', changed: '', injured: 'x' });
  assert.deepEqual(x, { kind: 'near-miss', date: '2026-12-10', asset: 'A1', what: 'A part fell from the gripper', looked: 'Fitter', changed: '', closed: null });
  assert.throws(() => cleanIncident({ kind: 'incident', date: '2026-12-10', what: '' }), /what happened/i);
  assert.throws(() => cleanIncident({ kind: 'incident', date: '2026-12-10', what: 'x', closed: '2026-12-11' }), /what changed/i);
});

test('assessments: the latest for each cell, overdue after its date and due within 30 days', () => {
  const list = [{ asset: 'A1', ref: 'old', date: '2025-01-01', review: '2026-01-01' }, { asset: 'A1', ref: 'new', date: '2026-02-01', review: '2027-02-01' }, { asset: 'A2', ref: 'b', date: '2025-12-01', review: '2026-12-01' }];
  const m = latestAssessments(list);
  assert.equal(m.get('A1').ref, 'new');
  assert.equal(reviewState(m.get('A1'), today), 'ok');
  assert.equal(reviewState(m.get('A2'), today), 'overdue');
  assert.equal(reviewState({ review: '2027-01-10' }, today), 'due');
  assert.throws(() => cleanAssessment({ asset: 'A1', ref: 'x', date: '2026-02-01', review: '2026-01-01' }), /after/);
});

test('an acceptance test needs its checks and who signed; one failed check fails it', () => {
  const x = cleanAcceptance({ asset: 'A1', date: '2026-12-01', signed: 'Cell lead', checks: [{ what: 'Guard stops the arm', pass: true }, { what: 'Cycle within 60 s', pass: false }, { what: '', pass: true }] });
  assert.equal(x.checks.length, 2); assert.equal(x.passed, false);
  assert.throws(() => cleanAcceptance({ asset: 'A1', date: '2026-12-01', signed: '', checks: [{ what: 'a', pass: true }] }), /signed/i);
  assert.throws(() => cleanAcceptance({ asset: 'A1', date: '2026-12-01', signed: 'x', checks: [] }), /one check/i);
});

test('tooling and life records are tidied and checked', () => {
  assert.equal(cleanTooling({ asset: 'A1', date: '2026-12-01', what: 'Payload setting', from: '4 kg', to: '5 kg', who: 'Setter' }).to, '5 kg');
  assert.throws(() => cleanTooling({ asset: '', date: '2026-12-01', what: 'x' }), /machine/i);
  const l = cleanLife({ asset: 'A1', installed: '2025-03-01', warranty: '', retired: '', payloadKg: '12.5', tempC: '', hoursPerDay: '16', ratedHours: 'abc' });
  assert.deepEqual(l, { asset: 'A1', installed: '2025-03-01', warranty: null, retired: null, limits: { payloadKg: 12.5, hoursPerDay: 16 } });
});

test('typed limits against the loads and hours the readings show; nothing is made up', () => {
  const t0 = Date.parse('2026-12-01T00:00:00Z'), hours = Array.from({ length: 48 }, (_, k) => ({ periodFrom: new Date(t0 + k * 3600e3).toISOString(),
    summary: { poweredMinutes: k % 24 < 18 ? 60 : 0, payloadKg: k === 3 ? 11 : 4, maxTemperature: [30, 41, 35] } }));
  const rows = limitRows({ payloadKg: 10, hoursPerDay: 16 }, hours);
  const by = Object.fromEntries(rows.map(r => [r.key, r]));
  assert.equal(by.payloadKg.seen, 11); assert.equal(by.payloadKg.state, 'over');
  assert.equal(by.hoursPerDay.seen, 18); assert.equal(by.hoursPerDay.state, 'over');
  assert.equal(by.tempC.seen, 41); assert.equal(by.tempC.state, 'no-limit');
  assert.equal(by.ratedHours.seen, 36);
  assert.equal(limitRows({ tempC: 45 }, hours).find(r => r.key === 'tempC').state, 'near');
  assert.equal(limitRows({ payloadKg: 10 }, []).find(r => r.key === 'payloadKg').state, 'no-reading');
});

test('the month is counted from the same incidents the Safety page counts', () => {
  const at = s => Date.parse(s) / 1000, events = [{ id: 'A1', type: 'guard', at: at('2026-11-30T23:30:00Z') }, { id: 'A1', type: 'guard', at: at('2026-12-02T10:00:00Z') },
    { id: 'A2', type: 'estop', at: at('2026-12-03T10:00:00Z') }, { id: 'A2', type: 'zone', at: at('2026-12-03T11:00:00Z') }];
  assert.deepEqual(safetyCounts(events), { stops: 3, estops: 1, zone: 1 });
  const r = monthReport({ month: '2026-12', tz: 'Europe/Dublin', today, events, assets,
    incidents: [{ date: '2026-12-10', kind: 'near-miss', what: 'x', closed: null }, { date: '2026-10-01', what: 'old open', closed: null }, { date: '2026-10-02', what: 'old closed', closed: '2026-10-03' }],
    assessments: [{ asset: 'A2', ref: 'b', date: '2025-12-01', review: '2026-12-01' }], acceptance: [{ date: '2026-12-05', asset: 'A1', passed: true }], tooling: [{ date: '2026-11-05', asset: 'A1', what: 'x' }] });
  assert.deepEqual(r.counts, { stops: 2, estops: 1, zone: 1 });
  assert.deepEqual(r.byAsset.map(x => [x.id, x.stops, x.estops]), [['A2', 1, 1], ['A1', 1, 0]]);
  assert.deepEqual(r.incidents.map(x => x.what), ['x', 'old open']);
  assert.equal(r.overdue.length, 1); assert.equal(r.acceptance.length, 1); assert.equal(r.tooling.length, 0);
});

test('what needs someone: an open incident, a review past or near, a warranty about to end', () => {
  const a = attention({ assets, today, incidents: [{ id: 'i1', kind: 'near-miss', date: '2026-12-10', asset: 'A1', what: 'A part fell', closed: null }, { id: 'i2', date: '2026-12-01', what: 'x', closed: '2026-12-02' }],
    assessments: [{ asset: 'A2', ref: 'b', date: '2025-12-01', review: '2026-12-01' }], life: [{ asset: 'A1', warranty: '2027-01-15' }, { asset: 'A2', warranty: '2026-01-01' }] });
  assert.deepEqual(a.map(x => x.id), ['people:incident:i1', 'people:review:A2', 'people:warranty:A1']);
  assert.match(a[1].title, /past its review date/);
  assert.ok(a.every(x => x.source === 'people' && x.sev === 'warn' && x.href.startsWith('#/people')));
});
