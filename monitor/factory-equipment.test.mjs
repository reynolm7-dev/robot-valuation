import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateEquipmentPlan, validateEquipmentPlan } from './factory-equipment.mjs';

const capacity = {
  valid: true,
  basis: { availableHoursPerWorkstation: 160 },
  rows: [
    { stepId: 'cut', name: 'Cut stock', requiredInputUnits: 12000, availableHoursPerWorkstation: 160 },
    { stepId: 'machine', name: 'CNC machining', requiredInputUnits: 12000, availableHoursPerWorkstation: 160 }
  ]
};
const options = [
  { id: 'laser', stepId: 'cut', name: 'Laser cutter', category: 'Cutting', ratedUnitsPerHour: 100, capexPerUnit: 45000, currency: 'EUR', preferred: true },
  { id: 'saw', stepId: 'cut', name: 'Automatic saw', category: 'Cutting', ratedUnitsPerHour: 50, capexPerUnit: 18000, currency: 'EUR' },
  { id: 'cnc-a', stepId: 'machine', name: '3-axis CNC', category: 'CNC', ratedUnitsPerHour: 12, capexPerUnit: 85000, currency: 'EUR', preferred: true }
];

test('sizes equipment quantities from demand, rated throughput and available hours', () => {
  const result = calculateEquipmentPlan({ capacity, equipmentOptions: options });
  assert.equal(result.valid, true);
  assert.equal(result.steps[0].preferred.machinesRequired, 1);
  assert.equal(result.steps[1].preferred.machinesRequired, 7);
  assert.equal(result.summary.totalMachines, 8);
  assert.equal(result.summary.estimatedEquipmentCapex, 640000);
  assert.equal(result.summary.currency, 'EUR');
});

test('keeps capex unknown when any preferred option is unpriced', () => {
  const result = calculateEquipmentPlan({
    capacity,
    equipmentOptions: options.map(option => option.id === 'laser' ? { ...option, capexPerUnit: null, currency: null } : option)
  });
  assert.equal(result.valid, true);
  assert.equal(result.summary.fullyCosted, false);
  assert.equal(result.summary.estimatedEquipmentCapex, null);
});

test('rejects unknown process steps, duplicate preferred options and mixed currencies', () => {
  const unknown = validateEquipmentPlan({ capacity, equipmentOptions: [{ ...options[0], stepId: 'not-a-step' }] });
  assert.equal(unknown.valid, false);
  const duplicate = validateEquipmentPlan({ capacity, equipmentOptions: [...options, { ...options[0], id: 'laser-2' }] });
  assert.ok(duplicate.errors.some(error => error.field.endsWith('.preferred')));
  const mixed = calculateEquipmentPlan({ capacity, equipmentOptions: options.map(option => option.id === 'cnc-a' ? { ...option, currency: 'USD' } : option) });
  assert.equal(mixed.valid, true);
  assert.equal(mixed.summary.fullyCosted, false);
  assert.equal(mixed.summary.estimatedEquipmentCapex, null);
});

test('does not size equipment without valid upstream capacity', () => {
  const result = calculateEquipmentPlan({ capacity: { valid: false, rows: [] }, equipmentOptions: [] });
  assert.equal(result.valid, false);
  assert.equal(result.steps.length, 0);
});
