import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFactoryProject, validateFactoryProject } from './factory-project.mjs';

const base = {
  packages: [
    { id:'p1', name:'Install CNC', phase:'installation', status:'accepted', plannedStart:'2027-01-01', plannedFinish:'2027-01-05', actualStart:'2027-01-02', actualFinish:'2027-01-04', dependencies:[], acceptanceName:'A. Engineer', acceptanceDate:'2027-01-04' },
    { id:'p2', name:'Integrate cell', phase:'integration', status:'blocked', plannedStart:'2027-01-06', plannedFinish:'2027-01-08', dependencies:['p1'] }
  ],
  commissioningChecks: [
    { id:'c1', name:'Emergency stop validation', status:'pass', evidence:'TEST-001', checkedBy:'B. Engineer', checkedAt:'2027-01-09' },
    { id:'c2', name:'Operator training record', status:'not_checked' }
  ],
  milestones: [{ id:'m1', name:'Equipment accepted', dueDate:'2027-01-05', status:'achieved' }]
};

test('validates package dates, statuses, dependencies and acceptance evidence', () => {
  assert.equal(validateFactoryProject(base).valid, true);
  const invalid = structuredClone(base);
  invalid.packages[0].acceptanceName = '';
  invalid.packages[1].dependencies = ['missing'];
  assert.equal(validateFactoryProject(invalid).valid, false);
});

test('rejects invalid date order, self-dependency and duplicate IDs', () => {
  const invalid = structuredClone(base);
  invalid.packages[0].plannedFinish = '2026-12-30';
  invalid.packages[1].dependencies = ['p2'];
  invalid.packages.push({ ...invalid.packages[1] });
  assert.equal(validateFactoryProject(invalid).valid, false);
});

test('passed commissioning checks require evidence, checker and date', () => {
  const invalid = structuredClone(base);
  invalid.commissioningChecks[0].evidence = '';
  assert.equal(validateFactoryProject(invalid).valid, false);
});

test('calculates project progress, dependency blockers and readiness conservatively', () => {
  const out = calculateFactoryProject(base);
  assert.equal(out.summary.completionPercent, 50);
  assert.equal(out.summary.acceptedPackages, 1);
  assert.equal(out.summary.dependencyBlockedPackages, 0);
  assert.equal(out.summary.readiness, 'not_ready');
  const ready = structuredClone(base);
  ready.packages[1].status = 'accepted';
  ready.packages[1].acceptanceName = 'C. Engineer';
  ready.packages[1].acceptanceDate = '2027-01-10';
  ready.commissioningChecks[1].status = 'not_applicable';
  assert.equal(calculateFactoryProject(ready).summary.readiness, 'review_ready');
});

test('identifies dependencies that are not complete', () => {
  const input = structuredClone(base);
  input.packages[0].status = 'in_progress';
  const out = calculateFactoryProject(input);
  assert.equal(out.summary.dependencyBlockedPackages, 1);
  assert.deepEqual(out.blockedByDependency[0].dependencies, ['p1']);
});


test('requires real milestone dates and accepted status for project readiness', () => {
  const invalid = structuredClone(base);
  invalid.milestones[0].dueDate = '2027-02-31';
  assert.equal(validateFactoryProject(invalid).valid, false);
  const deferred = structuredClone(base);
  deferred.packages[0].status = 'deferred';
  deferred.packages[1].status = 'accepted';
  deferred.packages[1].acceptanceName = 'D. Engineer';
  deferred.packages[1].acceptanceDate = '2027-01-10';
  deferred.commissioningChecks[1].status = 'not_applicable';
  assert.equal(calculateFactoryProject(deferred).summary.readiness, 'not_ready');
});
