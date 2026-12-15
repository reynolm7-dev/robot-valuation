// First-pass equipment sizing from factory routing capacity and explicitly supplied vendor/equipment data.
const positive = value => Number.isFinite(value) && value > 0;
const nonBlank = value => typeof value === 'string' && value.trim().length > 0;
const round = value => Number(value.toFixed(2));

export function validateEquipmentPlan({ capacity, equipmentOptions = [] } = {}) {
  const errors = [];
  if (!capacity?.valid || !Array.isArray(capacity.rows) || !capacity.basis?.availableHoursPerWorkstation) {
    errors.push({ field: 'capacity', message: 'A valid production capacity calculation is required first' });
  }
  if (!Array.isArray(equipmentOptions)) errors.push({ field: 'equipmentOptions', message: 'Equipment options must be a list' });
  const steps = new Set((capacity?.rows || []).map(row => row.stepId));
  const ids = new Set();
  const preferred = new Set();
  (Array.isArray(equipmentOptions) ? equipmentOptions : []).forEach((option, index) => {
    const field = 'equipmentOptions[' + index + ']';
    if (!option || typeof option !== 'object') { errors.push({ field, message: 'Equipment option must be a record' }); return; }
    if (!nonBlank(option.id) || ids.has(option.id)) errors.push({ field: field + '.id', message: 'Each equipment option needs a unique stable id' });
    else ids.add(option.id);
    if (!steps.has(option.stepId)) errors.push({ field: field + '.stepId', message: 'Choose a process step that exists in the current routing' });
    if (!nonBlank(option.name)) errors.push({ field: field + '.name', message: 'Equipment name is required' });
    if (!positive(option.ratedUnitsPerHour)) errors.push({ field: field + '.ratedUnitsPerHour', message: 'Rated throughput must be greater than zero units per hour' });
    if (option.capexPerUnit != null && (!Number.isFinite(option.capexPerUnit) || option.capexPerUnit < 0)) errors.push({ field: field + '.capexPerUnit', message: 'Equipment capital cost cannot be negative' });
    if (option.capexPerUnit != null && !/^[A-Z]{3}$/.test(option.currency || '')) errors.push({ field: field + '.currency', message: 'Use a three-letter currency code for a supplied capital cost' });
    if (option.preferred) {
      if (preferred.has(option.stepId)) errors.push({ field: field + '.preferred', message: 'Only one preferred equipment option can be selected per process step' });
      preferred.add(option.stepId);
    }
  });
  return { valid: errors.length === 0, errors };
}

export function calculateEquipmentPlan({ capacity, equipmentOptions = [] } = {}) {
  const validation = validateEquipmentPlan({ capacity, equipmentOptions });
  if (!validation.valid) return { valid: false, errors: validation.errors, steps: [], summary: null };
  const optionsByStep = new Map();
  for (const option of equipmentOptions) {
    if (!optionsByStep.has(option.stepId)) optionsByStep.set(option.stepId, []);
    const step = capacity.rows.find(row => row.stepId === option.stepId);
    const availableHours = step.availableHoursPerWorkstation;
    const machineCount = Math.ceil(step.requiredInputUnits / (option.ratedUnitsPerHour * availableHours));
    optionsByStep.get(option.stepId).push({
      ...option,
      requiredInputUnits: step.requiredInputUnits,
      availableHoursPerMachine: availableHours,
      machinesRequired: machineCount,
      totalRatedUnitsPerHour: round(machineCount * option.ratedUnitsPerHour),
      estimatedCapex: option.capexPerUnit == null ? null : round(machineCount * option.capexPerUnit)
    });
  }
  const steps = capacity.rows.map(step => {
    const options = optionsByStep.get(step.stepId) || [];
    return {
      stepId: step.stepId,
      stepName: step.name,
      requiredInputUnits: step.requiredInputUnits,
      options: options.sort((a, b) => a.machinesRequired - b.machinesRequired || (a.estimatedCapex ?? Infinity) - (b.estimatedCapex ?? Infinity)),
      preferred: options.find(option => option.preferred) || null
    };
  });
  const selected = steps.filter(step => step.preferred);
  const currencies = new Set(selected.filter(step => step.preferred.estimatedCapex != null).map(step => step.preferred.currency));
  const allSelected = selected.length === steps.length;
  const allPriced = allSelected && selected.every(step => step.preferred.estimatedCapex != null) && currencies.size === 1;
  const totalMachines = selected.reduce((sum, step) => sum + step.preferred.machinesRequired, 0);
  return {
    valid: true,
    steps,
    summary: {
      processStepCount: steps.length,
      stepsWithOptions: steps.filter(step => step.options.length).length,
      preferredSteps: selected.length,
      totalMachines: selected.length ? totalMachines : null,
      fullyCosted: allPriced,
      currency: currencies.size === 1 ? [...currencies][0] : null,
      estimatedEquipmentCapex: allPriced ? round(selected.reduce((sum, step) => sum + step.preferred.estimatedCapex, 0)) : null
    },
    warnings: [
      'Throughput-based sizing is indicative: rated vendor capacity may not reflect real product mix, operator loading, changeovers, quality losses or site constraints.',
      'Capital expenditure excludes installation, tooling, integration, safety systems, utilities, freight, tax, contingency and financing unless included in supplied prices.',
      'Equipment options and prices are user-supplied planning inputs, not verified vendor quotations.'
    ]
  };
}
