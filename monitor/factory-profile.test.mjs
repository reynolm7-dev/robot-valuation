import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FACTORY_PROFILE_SCHEMA_VERSION, createFactoryProfile, reviseFactoryProfile,
  validateFactoryProfile, profileCompletion
} from './factory-profile.mjs';

const base = () => createFactoryProfile({ id: 'factory-1', name: 'Northstar Works', at: '2026-12-15T12:00:00.000Z', by: 'user-1' });
const completeBrief = () => ({
  industry: 'Precision engineering',
  manufacturingStage: 'pre_production',
  product: { name: 'Pump housing', description: 'Machined aluminium pump housing', unit: 'parts' },
  demand: { quantity: 10000, unit: 'parts', period: 'month' },
  processSteps: [
    { id: 'step-cut', order: 1, name: 'Cut stock', workstation: 'saw', cycleTimeSeconds: 30, yieldPercent: 99, assumptionSource: 'user' },
    { id: 'step-machine', order: 2, name: 'CNC machine', workstation: 'CNC', cycleTimeSeconds: 240, yieldPercent: 97, assumptionSource: 'document' }
  ],
  assumptions: [
    { id: 'assumption-cycle', subject: 'CNC cycle time', value: 240, unit: 'seconds', sourceType: 'document', basis: 'assumption', confidence: 'medium' }
  ]
});

test('creates a planned profile with explicit schema version and stable identity', () => {
  const profile = base();
  assert.equal(profile.schemaVersion, FACTORY_PROFILE_SCHEMA_VERSION);
  assert.equal(profile.id, 'factory-1');
  assert.equal(profile.status, 'planned');
  assert.equal(profile.version, 1);
  assert.deepEqual(profile.history, []);
});

test('requires a stable id, name and creation timestamp', () => {
  assert.throws(() => createFactoryProfile({ name: 'Works', at: 'now' }), /stable factory profile id/);
  assert.throws(() => createFactoryProfile({ id: 'f1', name: ' ', at: 'now' }), /factory name/);
  assert.throws(() => createFactoryProfile({ id: 'f1', name: 'Works' }), /creation timestamp/);
});

test('allows an incomplete draft while reporting missing planning information', () => {
  const result = validateFactoryProfile(base());
  assert.equal(result.valid, true);
  assert.ok(result.warnings.some(x => x.field === 'industry'));
  assert.ok(result.warnings.some(x => x.field === 'demand'));
  assert.ok(result.warnings.some(x => x.field === 'product'));
  assert.ok(result.warnings.some(x => x.field === 'processSteps'));
  assert.equal(validateFactoryProfile(base(), { allowIncomplete: false }).valid, false);
});

test('requires demand quantity, unit and time basis', () => {
  const profile = reviseFactoryProfile(base(), { demand: { quantity: 10000, unit: 'parts', period: 'month' } }, { at: '2026-12-15T13:00:00.000Z' });
  assert.equal(validateFactoryProfile(profile).valid, true);
  const invalid = reviseFactoryProfile(profile, { demand: { quantity: 0, unit: '', period: 'forever' } }, { at: '2026-12-15T14:00:00.000Z' });
  const fields = validateFactoryProfile(invalid).errors.map(x => x.field);
  assert.ok(fields.includes('demand.quantity'));
  assert.ok(fields.includes('demand.unit'));
  assert.ok(fields.includes('demand.period'));
});

test('validates stable unique process ids and explicit sequence order', () => {
  const profile = reviseFactoryProfile(base(), { ...completeBrief(), processSteps: [
    { id: 'step-1', order: 1, name: 'Cut stock' },
    { id: 'step-1', order: 1, name: 'CNC machine' }
  ] }, { at: '2026-12-15T13:00:00.000Z' });
  const errors = validateFactoryProfile(profile).errors;
  assert.ok(errors.some(x => x.field === 'processSteps[1].id'));
  assert.ok(errors.some(x => x.field === 'processSteps[1].order'));
});

test('validates cycle time and yield ranges', () => {
  const profile = reviseFactoryProfile(base(), { processSteps: [
    { id: 'step-1', order: 1, name: 'CNC', cycleTimeSeconds: 0, yieldPercent: 101 }
  ] }, { at: '2026-12-15T13:00:00.000Z' });
  const fields = validateFactoryProfile(profile).errors.map(x => x.field);
  assert.ok(fields.includes('processSteps[0].cycleTimeSeconds'));
  assert.ok(fields.includes('processSteps[0].yieldPercent'));
});

test('requires assumption provenance, basis, confidence and units', () => {
  const profile = reviseFactoryProfile(base(), { assumptions: [
    { id: 'a1', subject: 'Cycle time', value: 180, unit: 'seconds', sourceType: 'benchmark', basis: 'estimated', confidence: 'low' }
  ] }, { at: '2026-12-15T13:00:00.000Z' });
  assert.equal(validateFactoryProfile(profile).valid, true);
  const invalid = reviseFactoryProfile(profile, { assumptions: [
    { id: 'a2', subject: 'Cycle time', value: 180, unit: 'seconds', sourceType: 'unknown', basis: 'guess', confidence: 'certain' }
  ] }, { at: '2026-12-15T14:00:00.000Z' });
  assert.ok(validateFactoryProfile(invalid).errors.length >= 3);
});

test('revisions preserve the previous version as a snapshot', () => {
  const first = base();
  const second = reviseFactoryProfile(first, completeBrief(), { at: '2026-12-15T13:00:00.000Z', by: 'user-2' });
  assert.equal(second.version, 2);
  assert.equal(second.history.length, 1);
  assert.equal(second.history[0].version, 1);
  assert.equal(second.history[0].snapshot.name, 'Northstar Works');
  assert.equal(second.updatedBy, 'user-2');
  assert.equal(first.version, 1);
  assert.equal(first.history.length, 0);
});

test('does not allow identity, version or history to be overwritten through a revision', () => {
  assert.throws(() => reviseFactoryProfile(base(), { id: 'other' }, { at: '2026-12-15T13:00:00.000Z' }), /cannot be changed/);
  assert.throws(() => reviseFactoryProfile(base(), { version: 99 }, { at: '2026-12-15T13:00:00.000Z' }), /cannot be changed/);
});

test('reports profile completion without confusing missing data with zero', () => {
  const profile = reviseFactoryProfile(base(), completeBrief(), { at: '2026-12-15T13:00:00.000Z' });
  assert.deepEqual(profileCompletion(profile), { completed: 5, total: 5, percent: 100, valid: true, warnings: [] });
  const draft = profileCompletion(base());
  assert.equal(draft.percent, 20);
  assert.equal(draft.valid, true);
  assert.ok(draft.warnings.some(x => x.field === 'demand'));
});

test('rejects unsupported schema versions and invalid status', () => {
  const profile = { ...base(), schemaVersion: 999, status: 'live' };
  const fields = validateFactoryProfile(profile).errors.map(x => x.field);
  assert.ok(fields.includes('schemaVersion'));
  assert.ok(fields.includes('status'));
});
