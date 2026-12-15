// Pure planning calculations for a factory's first-pass production design.
// All outputs are estimates derived only from supplied inputs; missing inputs stay explicit.
const PERIODS = new Set(['hour', 'day', 'week', 'month', 'year']);
const finitePositive = value => Number.isFinite(value) && value > 0;
const nonBlank = value => typeof value === 'string' && value.trim().length > 0;
const round = (value, places = 2) => Number(value.toFixed(places));

function validateCalendar(calendar, period) {
  const errors = [];
  if (!calendar || typeof calendar !== 'object') {
    return { valid: false, errors: [{ field: 'operatingCalendar', message: 'Operating calendar is required' }] };
  }
  if (calendar.period !== period) errors.push({ field: 'operatingCalendar.period', message: 'Calendar period must match the demand period' });
  if (!Number.isInteger(calendar.daysPerPeriod) || calendar.daysPerPeriod < 1) {
    errors.push({ field: 'operatingCalendar.daysPerPeriod', message: 'Days per demand period must be a positive integer' });
  }
  if (!finitePositive(calendar.shiftsPerDay)) errors.push({ field: 'operatingCalendar.shiftsPerDay', message: 'Shifts per day must be greater than zero' });
  if (!finitePositive(calendar.hoursPerShift) || calendar.hoursPerShift > 24) {
    errors.push({ field: 'operatingCalendar.hoursPerShift', message: 'Hours per shift must be greater than zero and no more than 24' });
  }
  if (!Number.isFinite(calendar.availabilityPercent) || calendar.availabilityPercent <= 0 || calendar.availabilityPercent > 100) {
    errors.push({ field: 'operatingCalendar.availabilityPercent', message: 'Availability must be greater than 0 and no more than 100 percent' });
  }
  return { valid: errors.length === 0, errors };
}

export function validateFactoryDesign({ demand, operatingCalendar, processSteps } = {}) {
  const errors = [];
  if (!demand || !finitePositive(demand.quantity)) errors.push({ field: 'demand.quantity', message: 'Demand quantity must be greater than zero' });
  if (!demand || !nonBlank(demand.unit)) errors.push({ field: 'demand.unit', message: 'Demand unit is required' });
  if (!demand || !PERIODS.has(demand.period)) errors.push({ field: 'demand.period', message: 'Choose a supported demand period' });
  if (demand && PERIODS.has(demand.period)) errors.push(...validateCalendar(operatingCalendar, demand.period).errors);
  if (!Array.isArray(processSteps) || processSteps.length === 0) {
    errors.push({ field: 'processSteps', message: 'At least one process step is required' });
  } else {
    const ids = new Set(), orders = new Set();
    processSteps.forEach((step, index) => {
      const field = `processSteps[${index}]`;
      if (!step || typeof step !== 'object') {
        errors.push({ field, message: 'Process step must be a record' });
        return;
      }
      if (!nonBlank(step.id) || ids.has(step.id)) errors.push({ field: field + '.id', message: 'Each process step needs a unique stable id' });
      else ids.add(step.id);
      if (!Number.isInteger(step.order) || step.order < 1 || orders.has(step.order)) {
        errors.push({ field: field + '.order', message: 'Each process step needs a unique positive order' });
      } else orders.add(step.order);
      if (!nonBlank(step.name)) errors.push({ field: field + '.name', message: 'Process step name is required' });
      if (!finitePositive(step.cycleTimeSeconds)) errors.push({ field: field + '.cycleTimeSeconds', message: 'Cycle time in seconds per unit is required for capacity calculation' });
      if (step.yieldPercent != null && (!Number.isFinite(step.yieldPercent) || step.yieldPercent <= 0 || step.yieldPercent > 100)) {
        errors.push({ field: field + '.yieldPercent', message: 'Yield must be greater than 0 and no more than 100 percent' });
      }
      if (step.setupTimeSeconds != null && (!Number.isFinite(step.setupTimeSeconds) || step.setupTimeSeconds < 0)) {
        errors.push({ field: field + '.setupTimeSeconds', message: 'Setup time cannot be negative' });
      }
      if (step.batchSize != null && (!Number.isInteger(step.batchSize) || step.batchSize < 1)) {
        errors.push({ field: field + '.batchSize', message: 'Batch size must be a positive integer' });
      }
    });
  }
  return { valid: errors.length === 0, errors };
}

// Calculates the theoretical workstation count needed to meet finished-good demand.
// Yield losses are propagated backwards: earlier steps must process enough units to cover
// expected rejects at that step and every downstream step.
export function calculateProductionCapacity({ demand, operatingCalendar, processSteps } = {}) {
  const validation = validateFactoryDesign({ demand, operatingCalendar, processSteps });
  if (!validation.valid) return { valid: false, errors: validation.errors, rows: [], summary: null };

  const ordered = [...processSteps].sort((a, b) => a.order - b.order);
  const availableSecondsPerWorkstation = operatingCalendar.daysPerPeriod
    * operatingCalendar.shiftsPerDay * operatingCalendar.hoursPerShift * 3600
    * operatingCalendar.availabilityPercent / 100;
  let downstreamYield = 1;
  const rows = new Array(ordered.length);

  for (let index = ordered.length - 1; index >= 0; index--) {
    const step = ordered[index];
    const yieldRate = (step.yieldPercent ?? 100) / 100;
    const requiredInputUnits = demand.quantity / (downstreamYield * yieldRate);
    const batchSize = step.batchSize ?? 1;
    const batches = Math.ceil(requiredInputUnits / batchSize);
    const runSeconds = requiredInputUnits * step.cycleTimeSeconds;
    const setupSeconds = batches * (step.setupTimeSeconds ?? 0);
    const workloadSeconds = runSeconds + setupSeconds;
    const workstationCount = Math.ceil(workloadSeconds / availableSecondsPerWorkstation);
    rows[index] = {
      stepId: step.id,
      order: step.order,
      name: step.name,
      yieldPercent: step.yieldPercent ?? 100,
      requiredInputUnits: round(requiredInputUnits),
      expectedGoodOutputUnits: round(requiredInputUnits * yieldRate),
      batches,
      runHours: round(runSeconds / 3600),
      setupHours: round(setupSeconds / 3600),
      workloadHours: round(workloadSeconds / 3600),
      availableHoursPerWorkstation: round(availableSecondsPerWorkstation / 3600),
      workstationsRequired: workstationCount
    };
    downstreamYield *= yieldRate;
  }

  const totalWorkstationCount = rows.reduce((sum, row) => sum + row.workstationsRequired, 0);
  const bottleneck = rows.reduce((best, row) => !best || row.workstationsRequired > best.workstationsRequired ? row : best, null);
  return {
    valid: true,
    basis: {
      demandQuantity: demand.quantity,
      demandUnit: demand.unit,
      demandPeriod: demand.period,
      availableHoursPerWorkstation: round(availableSecondsPerWorkstation / 3600),
      availabilityPercent: operatingCalendar.availabilityPercent,
      yieldTreatment: 'Expected yield losses compounded through the ordered routing'
    },
    rows,
    summary: {
      finishedGoodDemand: demand.quantity,
      cumulativeYieldPercent: round(downstreamYield * 100),
      totalWorkstationCount,
      bottleneckStepId: bottleneck?.stepId ?? null,
      bottleneckStepName: bottleneck?.name ?? null
    },
    warnings: [
      'Theoretical sizing only: excludes labour constraints, OEE interactions, product mix, changeovers beyond supplied setup time, maintenance windows and line balancing.',
      'Cycle times and yields are planning inputs, not measured machine performance.'
    ]
  };
}

// Flat BOM roll-up for one finished product. Scrap is expressed as a percentage of
// material issued; costs are calculated only where a unit cost and common currency exist.
export function calculateMaterialRequirements({ finishedGoodQuantity, bom = [] } = {}) {
  const errors = [];
  if (!finitePositive(finishedGoodQuantity)) errors.push({ field: 'finishedGoodQuantity', message: 'Finished-good quantity must be greater than zero' });
  if (!Array.isArray(bom)) errors.push({ field: 'bom', message: 'Bill of materials must be a list' });
  const ids = new Set();
  const currencies = new Set();
  (Array.isArray(bom) ? bom : []).forEach((item, index) => {
    const field = `bom[${index}]`;
    if (!item || typeof item !== 'object') { errors.push({ field, message: 'BOM line must be a record' }); return; }
    if (!nonBlank(item.id) || ids.has(item.id)) errors.push({ field: field + '.id', message: 'Each BOM line needs a unique stable id' });
    else ids.add(item.id);
    if (!nonBlank(item.name)) errors.push({ field: field + '.name', message: 'Material name is required' });
    if (!nonBlank(item.unit)) errors.push({ field: field + '.unit', message: 'Material unit is required' });
    if (!finitePositive(item.quantityPer)) errors.push({ field: field + '.quantityPer', message: 'Quantity per finished unit must be greater than zero' });
    if (item.scrapPercent != null && (!Number.isFinite(item.scrapPercent) || item.scrapPercent < 0 || item.scrapPercent >= 100)) {
      errors.push({ field: field + '.scrapPercent', message: 'Scrap must be between 0 and less than 100 percent' });
    }
    if (item.unitCost != null && (!Number.isFinite(item.unitCost) || item.unitCost < 0)) {
      errors.push({ field: field + '.unitCost', message: 'Unit cost cannot be negative' });
    }
    if (item.unitCost != null && !nonBlank(item.currency)) errors.push({ field: field + '.currency', message: 'Currency is required when a unit cost is supplied' });
    if (item.unitCost != null && nonBlank(item.currency)) currencies.add(item.currency);
  });
  if (currencies.size > 1) errors.push({ field: 'bom.currency', message: 'BOM costs must use one currency for a combined total' });
  if (errors.length) return { valid: false, errors, rows: [], summary: null };

  const rows = bom.map(item => {
    const scrapRate = (item.scrapPercent ?? 0) / 100;
    const grossQuantity = finishedGoodQuantity * item.quantityPer / (1 - scrapRate);
    return {
      itemId: item.id,
      name: item.name,
      unit: item.unit,
      netQuantity: round(finishedGoodQuantity * item.quantityPer),
      grossQuantity: round(grossQuantity),
      scrapPercent: item.scrapPercent ?? 0,
      unitCost: item.unitCost ?? null,
      extendedCost: item.unitCost == null ? null : round(grossQuantity * item.unitCost)
    };
  });
  const fullyCosted = rows.every(row => row.extendedCost != null);
  return {
    valid: true,
    rows,
    summary: {
      finishedGoodQuantity,
      lineCount: rows.length,
      fullyCosted,
      currency: currencies.size === 1 ? [...currencies][0] : null,
      totalMaterialCost: fullyCosted ? round(rows.reduce((sum, row) => sum + row.extendedCost, 0)) : null
    },
    warnings: fullyCosted ? [] : ['Material cost is incomplete: at least one BOM line has no unit cost.']
  };
}
