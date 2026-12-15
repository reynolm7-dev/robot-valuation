import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFactoryDesign, calculateProductionCapacity, calculateMaterialRequirements } from './factory-design.mjs';

const demand = { quantity: 10000, unit: 'parts', period: 'month' };
const calendar = { period: 'month', daysPerPeriod: 20, shiftsPerDay: 2, hoursPerShift: 8, availabilityPercent: 85 };
const routing = [
  { id: 'cut', order: 1, name: 'Cut stock', cycleTimeSeconds: 30, yieldPercent: 99 },
  { id: 'machine', order: 2, name: 'CNC machine', cycleTimeSeconds: 240, yieldPercent: 97, setupTimeSeconds: 1800, batchSize: 100 },
  { id: 'inspect', order: 3, name: 'Inspect', cycleTimeSeconds: 20, yieldPercent: 99.5 }
];

test('validates demand, matching operating calendar and unique ordered process steps', () => {
  assert.equal(validateFactoryDesign({ demand, operatingCalendar: calendar, processSteps: routing }).valid, true);
  const invalid = validateFactoryDesign({
    demand, operatingCalendar: { ...calendar, period: 'week' },
    processSteps: [{ ...routing[0] }, { ...routing[1], id: 'cut', order: 1 }]
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some(error => error.field === 'operatingCalendar.period'));
  assert.ok(invalid.errors.some(error => error.field.endsWith('.id')));
});

test('sizes workstations using compounded yield losses and supplied availability', () => {
  const result = calculateProductionCapacity({ demand, operatingCalendar: calendar, processSteps: routing });
  assert.equal(result.valid, true);
  assert.equal(result.basis.availableHoursPerWorkstation, 272);
  assert.ok(result.rows[0].requiredInputUnits > result.rows[1].requiredInputUnits);
  assert.ok(result.rows[1].requiredInputUnits > result.rows[2].requiredInputUnits);
  assert.equal(result.summary.finishedGoodDemand, 10000);
  assert.equal(result.summary.cumulativeYieldPercent, 95.55);
  assert.ok(result.rows.every(row => Number.isInteger(row.workstationsRequired) && row.workstationsRequired >= 1));
  assert.ok(result.warnings.some(warning => warning.includes('Theoretical sizing only')));
});

test('does not calculate capacity from incomplete or inconsistent inputs', () => {
  const result = calculateProductionCapacity({ demand, operatingCalendar: calendar, processSteps: [{ ...routing[0], cycleTimeSeconds: null }] });
  assert.equal(result.valid, false);
  assert.equal(result.summary, null);
  assert.ok(result.errors.some(error => error.field === 'processSteps[0].cycleTimeSeconds'));
});


test('counts setup once per run unless a batch size is explicitly supplied', () => {
  const result = calculateProductionCapacity({
    demand, operatingCalendar: calendar,
    processSteps: [{ id: 'one-run', order: 1, name: 'Assembly', cycleTimeSeconds: 60, setupTimeSeconds: 3600 }]
  });
  assert.equal(result.valid, true);
  assert.equal(result.rows[0].batches, 1);
  assert.equal(result.rows[0].setupHours, 1);
});

test('rolls BOM quantities up for scrap and computes fully costed totals', () => {
  const result = calculateMaterialRequirements({
    finishedGoodQuantity: 1000,
    bom: [
      { id: 'aluminium', name: 'Aluminium billet', unit: 'kg', quantityPer: 0.8, scrapPercent: 5, unitCost: 4.5, currency: 'EUR' },
      { id: 'seal', name: 'Seal', unit: 'each', quantityPer: 2, scrapPercent: 1, unitCost: 0.35, currency: 'EUR' }
    ]
  });
  assert.equal(result.valid, true);
  assert.equal(result.rows[0].grossQuantity, 842.11);
  assert.equal(result.rows[1].grossQuantity, 2020.2);
  assert.equal(result.summary.currency, 'EUR');
  assert.equal(result.summary.totalMaterialCost, 4496.54);
  assert.equal(result.summary.fullyCosted, true);
});

test('keeps material cost unknown if any line is unpriced', () => {
  const result = calculateMaterialRequirements({
    finishedGoodQuantity: 50,
    bom: [{ id: 'blank', name: 'Blank', unit: 'each', quantityPer: 1 }]
  });
  assert.equal(result.valid, true);
  assert.equal(result.summary.totalMaterialCost, null);
  assert.equal(result.summary.fullyCosted, false);
});

test('rejects mixed currencies and invalid scrap assumptions', () => {
  const mixed = calculateMaterialRequirements({
    finishedGoodQuantity: 10,
    bom: [
      { id: 'a', name: 'A', unit: 'each', quantityPer: 1, unitCost: 2, currency: 'EUR' },
      { id: 'b', name: 'B', unit: 'each', quantityPer: 1, unitCost: 3, currency: 'USD' }
    ]
  });
  assert.equal(mixed.valid, false);
  assert.ok(mixed.errors.some(error => error.field === 'bom.currency'));
  const scrap = calculateMaterialRequirements({
    finishedGoodQuantity: 10,
    bom: [{ id: 'a', name: 'A', unit: 'each', quantityPer: 1, scrapPercent: 100 }]
  });
  assert.equal(scrap.valid, false);
});
