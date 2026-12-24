import test from 'node:test';
import assert from 'node:assert/strict';
import { FIGURES, OPS, checkMeasure, measureValue, measureText, measureHow, tileText, cleanTiles, known } from './measures.mjs';

const figs = { safetyEvents: 4, runtime: 200, volume: 1000, downtime: 50, availability: 0.8, failures: 0, energy: null, faultTime: 10 };

test('a measure is one figure and one operation on another, from the lists', () => {
  const d = { name: 'Stops per 100 running hours', a: 'safetyEvents', op: 'per100', b: 'runtime' };
  assert.equal(checkMeasure(d), null);
  assert.equal(measureValue(d, figs), 2);
  assert.equal(measureText(d, figs), '2.0 safety events per 100 running hours');
  assert.match(measureHow(d), /Safety events.*running hours.*per 100/);
  assert.equal(measureText({ name: 'x', a: 'downtime', op: 'minus', b: 'faultTime' }, figs), '40.0 h');
  assert.equal(measureText({ name: 'x', a: 'faultTime', op: 'share', b: 'downtime' }, figs), '20.0%');
});

test('units that cannot be compared are refused, and so is anything not on the lists', () => {
  const no = d => assert.ok(checkMeasure({ name: 'n', ...d }), JSON.stringify(d));
  no({ a: 'runtime', op: 'minus', b: 'volume' });
  no({ a: 'safetyEvents', op: 'share', b: 'runtime' });
  no({ a: 'availability', op: 'per', b: 'runtime' });   // a share is not a total
  no({ a: 'availability', op: 'minus', b: 'utilisation' });
  no({ a: 'runtime', op: 'per', b: 'runtime' });
  no({ a: 'constructor', op: 'per', b: 'runtime' });
  no({ a: 'runtime', op: 'eval', b: 'volume' });
  assert.ok(checkMeasure({ name: '', a: 'runtime', op: 'per', b: 'volume' }));
  assert.equal(measureValue({ name: 'n', a: 'runtime', op: 'minus', b: 'volume' }, figs), null);
});

test('no value is given where the data cannot support it', () => {
  assert.equal(measureText({ name: 'x', a: 'volume', op: 'per', b: 'failures' }, figs), 'Not known');
  assert.equal(measureText({ name: 'x', a: 'energy', op: 'per', b: 'volume' }, figs), 'Not known');
  assert.equal(tileText('energy', figs), 'Not known');
  assert.equal(tileText('availability', figs), '80.0%');
});

test('a dashboard keeps only figures and measures that exist, each once', () => {
  assert.deepEqual(cleanTiles(['oee', 'nope', 'oee', 'm:r1', 'm:gone', 'toString'], [{ id: 'r1' }]), ['oee', 'm:r1']);
  assert.ok(FIGURES.volume.label && OPS.per.label);
});

test('fault and upkeep time are not known where nothing reports them', () => {
  const f = { faultTime: 0, maintenanceTime: 0, runtime: 10 };
  assert.deepEqual(known(f, ['arm']), { faultTime: null, maintenanceTime: null, runtime: 10 });
  assert.equal(known({ ...f, maintenanceTime: 2 }, ['arm']).maintenanceTime, 2);
  assert.deepEqual(known(f, ['arm', 'fleet']), f);
});
