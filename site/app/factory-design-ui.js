import { calculateProductionCapacity, calculateMaterialRequirements } from './engine/factory-design.js';
import { calculateEquipmentPlan } from './engine/factory-equipment.js';

const make = (tag, attrs = {}, text = '') => {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  if (text) node.textContent = text;
  return node;
};
const input = (name, label, value, type = 'number', attrs = {}) => {
  const wrap = make('label', {}, label);
  const control = make('input', { name, type, ...attrs });
  if (value !== undefined && value !== null && value !== '') control.value = value;
  wrap.append(control); return wrap;
};
const section = (number, title, description) => {
  const node = make('section', { class: 'fw-section fw-design-section' });
  const head = make('div', { class: 'fw-section-head' });
  head.append(make('span', {}, number));
  const copy = make('div'); copy.append(make('h2', {}, title), make('p', { class: 'muted' }, description));
  head.append(copy); node.append(head); return node;
};
const uid = () => globalThis.crypto?.randomUUID?.() || 'record-' + Date.now() + '-' + Math.random().toString(16).slice(2);
const value = (row, name) => row.querySelector('[name="' + name + '"]')?.value?.trim() || '';

export function mountFactoryDesign(root, profile = {}) {
  const product = profile.product || {};
  const calendar = profile.operatingCalendar || {};
  const host = make('div', { id: 'fwDesign' });
  const form = root.querySelector('#fwProfile');

  const cal = section('04', 'Operating calendar', 'Available production time for the demand period. Availability is an explicit planning assumption.');
  const calFields = make('div', { class: 'fw-fields' });
  calFields.append(
    input('calendarDays', 'Days per demand period', calendar.daysPerPeriod, 'number', { min: '1', step: '1', placeholder: '20' }),
    input('calendarShifts', 'Shifts per day', calendar.shiftsPerDay, 'number', { min: '0.1', step: '0.1', placeholder: '2' }),
    input('calendarHours', 'Hours per shift', calendar.hoursPerShift, 'number', { min: '0.1', max: '24', step: '0.1', placeholder: '8' }),
    input('calendarAvailability', 'Availability (%)', calendar.availabilityPercent, 'number', { min: '0.1', max: '100', step: '0.1', placeholder: '85' })
  );
  cal.append(calFields); host.append(cal);

  const bomSection = section('05', 'Bill of materials', 'Material quantities per finished product. Add prices only when sourced; incomplete cost totals remain unknown.');
  const bomList = make('div', { class: 'fw-repeat-list', id: 'fwBom' });
  const addBom = item => {
    const row = make('div', { class: 'fw-repeat-row fw-bom-row', 'data-record-id': item?.id || uid() });
    [['name','Material / component','text'],['quantityPer','Quantity per product','number'],['unit','Unit','text'],['scrapPercent','Scrap (%)','number'],['unitCost','Unit cost','number'],['currency','Currency','text']].forEach(([key,label,type]) => {
      row.append(input(key, label, item?.[key], type, type === 'number' ? { min: '0', step: 'any' } : { maxlength: key === 'name' ? '100' : '12' }));
    });
    const remove = make('button', { type: 'button', class: 'secondary fw-remove' }, 'Remove');
    remove.addEventListener('click', () => row.remove()); row.append(remove); bomList.append(row);
  };
  (Array.isArray(product.bom) ? product.bom : []).forEach(addBom);
  const addBomButton = make('button', { type: 'button', class: 'secondary' }, 'Add material / component');
  addBomButton.addEventListener('click', () => addBom({}));
  bomSection.append(bomList, addBomButton); host.append(bomSection);

  const results = section('06', 'Capacity and material estimate', 'Calculated from the saved planning inputs. This is a theoretical first-pass estimate, not a production guarantee.');
  const output = make('div', { id: 'fwDesignResult', class: 'fw-design-result', 'aria-live': 'polite' }, 'Add demand, an operating calendar and cycle times to calculate capacity.');
  const calculate = make('button', { type: 'button', class: 'secondary', id: 'fwCalculate' }, 'Calculate design');
  results.append(output, calculate); host.append(results);

  const equipmentSection = section('07', 'Equipment and workstation plan', 'Add real machine candidates against each process step. Compare throughput-based quantities and indicative capital cost; no vendor data is assumed.');
  const equipmentList = make('div', { class: 'fw-repeat-list', id: 'fwEquipmentOptions' });
  const equipmentOutput = make('div', { class: 'fw-design-result', id: 'fwEquipmentResult', 'aria-live': 'polite' });
  const addEquipment = make('button', { type: 'button', class: 'secondary' }, 'Add equipment option');
  const equipmentOptions = Array.isArray(product.equipmentOptions) ? product.equipmentOptions : [];
  const processSteps = () => [...form.querySelectorAll('[data-step-row]')].map((row, i) => ({
    id: row.dataset.recordId, order: i + 1, name: value(row, 'stepName')
  }));
  const addEquipmentRow = option => {
    const row = make('div', { class: 'fw-repeat-row fw-equipment-row', 'data-record-id': option?.id || uid() });
    const stepLabel = make('label', {}, 'Process step');
    const stepSelect = make('select', { name: 'equipmentStep', required: 'required' });
    stepSelect.append(make('option', { value: '' }, 'Choose operation'));
    processSteps().forEach(step => stepSelect.append(make('option', { value: step.id }, step.name || 'Unnamed step')));
    stepSelect.value = option?.stepId || '';
    stepLabel.append(stepSelect); row.append(stepLabel);
    row.append(input('equipmentName', 'Equipment / machine', option?.name, 'text', { maxlength: '120', placeholder: 'e.g. 3-axis CNC' }));
    row.append(input('equipmentCategory', 'Type / category', option?.category, 'text', { maxlength: '80', placeholder: 'e.g. CNC machining' }));
    row.append(input('equipmentRate', 'Rated units per hour', option?.ratedUnitsPerHour, 'number', { min: '0.001', step: 'any', placeholder: 'Vendor-rated output' }));
    row.append(input('equipmentCapex', 'Cost per machine', option?.capexPerUnit, 'number', { min: '0', step: 'any', placeholder: 'Optional' }));
    row.append(input('equipmentCurrency', 'Currency', option?.currency, 'text', { maxlength: '3', placeholder: 'EUR' }));
    row.append(input('equipmentSupplier', 'Supplier / source', option?.supplier || option?.source, 'text', { maxlength: '160', placeholder: 'Supplier or quote reference' }));
    const preferredLabel = make('label', { class: 'fw-preferred' }, 'Preferred option');
    const radio = make('input', { type: 'radio', name: 'preferred-' + (option?.stepId || ''), value: 'yes' });
    radio.checked = Boolean(option?.preferred); preferredLabel.append(radio); row.append(preferredLabel);
    const remove = make('button', { type: 'button', class: 'secondary fw-remove' }, 'Remove');
    remove.addEventListener('click', () => row.remove()); row.append(remove);
    stepSelect.addEventListener('change', () => {
      radio.name = 'preferred-' + stepSelect.value;
      if (radio.checked) [...equipmentList.querySelectorAll('input[type="radio"]')].forEach(other => { if (other !== radio && other.name === radio.name) other.checked = false; });
      renderEquipment();
    });
    radio.addEventListener('change', () => renderEquipment());
    equipmentList.append(row);
  };
  equipmentOptions.forEach(addEquipmentRow);
  addEquipment.addEventListener('click', () => {
    if (!processSteps().length) { equipmentOutput.textContent = 'Add process steps above before defining equipment.'; return; }
    addEquipmentRow({});
    const last = equipmentList.lastElementChild;
    const select = last.querySelector('[name="equipmentStep"]');
    if (processSteps().length === 1) { select.value = processSteps()[0].id; last.querySelector('input[type="radio"]').name = 'preferred-' + select.value; }
  });
  equipmentSection.append(equipmentList, addEquipment, equipmentOutput); host.append(equipmentSection);

  const assumptionsSection = [...form.querySelectorAll('.fw-section')].find(x => x.querySelector('#fwAssumptions'));
  if (assumptionsSection) {
    assumptionsSection.querySelector('.fw-section-head span').textContent = '08';
    host.append(assumptionsSection);
  }
  form.insertBefore(host, form.querySelector('.fw-savebar'));

  const read = () => {
    const data = new FormData(form);
    const demand = { quantity: Number(data.get('demandQuantity')), unit: String(data.get('demandUnit') || '').trim(), period: data.get('demandPeriod') };
    const operatingCalendar = { period: demand.period, daysPerPeriod: Number(data.get('calendarDays')), shiftsPerDay: Number(data.get('calendarShifts')), hoursPerShift: Number(data.get('calendarHours')), availabilityPercent: Number(data.get('calendarAvailability')) };
    const steps = [...form.querySelectorAll('[data-step-row]')].map((row, i) => {
      const step = { id: row.dataset.recordId, order: i + 1, name: value(row, 'stepName') };
      if (value(row, 'cycleTimeSeconds')) step.cycleTimeSeconds = Number(value(row, 'cycleTimeSeconds'));
      if (value(row, 'yieldPercent')) step.yieldPercent = Number(value(row, 'yieldPercent'));
      return step;
    });
    const bom = [...bomList.querySelectorAll('.fw-bom-row')].map(row => {
      const item = { id: row.dataset.recordId, name: value(row, 'name'), quantityPer: Number(value(row, 'quantityPer')), unit: value(row, 'unit') };
      if (value(row, 'scrapPercent')) item.scrapPercent = Number(value(row, 'scrapPercent'));
      if (value(row, 'unitCost')) { item.unitCost = Number(value(row, 'unitCost')); item.currency = value(row, 'currency').toUpperCase(); }
      return item;
    }).filter(x => x.name || x.unit || x.quantityPer);
    const options = [...equipmentList.querySelectorAll('.fw-equipment-row')].map(row => ({
      id: row.dataset.recordId, stepId: value(row, 'equipmentStep'), name: value(row, 'equipmentName'),
      category: value(row, 'equipmentCategory'), ratedUnitsPerHour: Number(value(row, 'equipmentRate')),
      capexPerUnit: value(row, 'equipmentCapex') === '' ? null : Number(value(row, 'equipmentCapex')),
      currency: value(row, 'equipmentCurrency').toUpperCase() || null, supplier: value(row, 'equipmentSupplier') || null,
      preferred: row.querySelector('input[type="radio"]')?.checked || false
    })).filter(x => x.name || x.category || x.ratedUnitsPerHour || x.capexPerUnit != null || x.supplier);
    const hasCalendar = ['calendarDays','calendarShifts','calendarHours','calendarAvailability'].every(k => data.get(k));
    return { demand, operatingCalendar: hasCalendar ? operatingCalendar : null, processSteps: steps, bom, equipmentOptions: options };
  };
  const render = () => {
    const d = read();
    const capacity = calculateProductionCapacity({ demand: d.demand, operatingCalendar: d.operatingCalendar, processSteps: d.processSteps });
    output.replaceChildren();
    if (!capacity.valid) {
      output.append(make('p', { class: 'muted' }, 'Capacity not calculated: ' + capacity.errors.slice(0, 4).map(x => x.message).join('; ')));
    } else {
      const summary = make('div', { class: 'fw-kpis' });
      [['Finished-good demand', d.demand.quantity.toLocaleString() + ' ' + d.demand.unit + ' / ' + d.demand.period],['Workstations (theoretical)', String(capacity.summary.totalWorkstationCount)],['Bottleneck', capacity.summary.bottleneckStepName || '—'],['Cumulative yield', capacity.summary.cumulativeYieldPercent + '%']].forEach(([label,v]) => {
        const card = make('div'); card.append(make('span', {}, label), make('b', {}, v)); summary.append(card);
      });
      output.append(summary);
      const table = make('table'), thead = make('thead'), tr = make('tr');
      ['Operation','Input units','Workload (h)','Workstations'].forEach(x => tr.append(make('th', {}, x)));
      thead.append(tr); table.append(thead);
      const body = make('tbody');
      capacity.rows.forEach(x => { const r = make('tr'); [x.name,x.requiredInputUnits.toLocaleString(),x.workloadHours.toLocaleString(),String(x.workstationsRequired)].forEach(v => r.append(make('td', {}, v))); body.append(r); });
      table.append(body); output.append(table);
      output.append(make('p', { class: 'muted' }, 'Available time: ' + capacity.basis.availableHoursPerWorkstation + ' hours per workstation per ' + d.demand.period + ' at ' + capacity.basis.availabilityPercent + '% availability.'));
      capacity.warnings.forEach(w => output.append(make('p', { class: 'muted' }, w)));
    }
    if (d.demand.quantity > 0 && d.bom.length) {
      const materials = calculateMaterialRequirements({ finishedGoodQuantity: d.demand.quantity, bom: d.bom });
      if (!materials.valid) output.append(make('p', { class: 'fw-message bad' }, materials.errors.map(x => x.message).join('; ')));
      else {
        const total = materials.summary.fullyCosted ? materials.summary.currency + ' ' + materials.summary.totalMaterialCost.toLocaleString() : 'Cost incomplete — no total shown';
        output.append(make('p', { class: 'fw-material-total' }, 'Material requirement: ' + materials.rows.length + ' lines · ' + total));
        materials.rows.forEach(x => output.append(make('p', { class: 'muted' }, x.name + ': ' + x.grossQuantity.toLocaleString() + ' ' + x.unit + ' gross (' + x.scrapPercent + '% scrap)')));
      }
    }
    renderEquipment(capacity, d.equipmentOptions);
  };
  const renderEquipment = (capacityInput, optionsInput) => {
    const current = read();
    const capacity = capacityInput || calculateProductionCapacity({ demand: current.demand, operatingCalendar: current.operatingCalendar, processSteps: current.processSteps });
    const options = optionsInput || current.equipmentOptions;
    equipmentOutput.replaceChildren();
    const plan = calculateEquipmentPlan({ capacity, equipmentOptions: options });
    if (!capacity.valid) { equipmentOutput.append(make('p', { class: 'muted' }, 'Equipment sizing becomes available when the production capacity inputs are complete.')); return; }
    if (!plan.valid) { equipmentOutput.append(make('p', { class: 'fw-message bad' }, plan.errors.map(x => x.message).join('; '))); return; }
    const summary = make('div', { class: 'fw-kpis' });
    const capex = plan.summary.fullyCosted ? plan.summary.currency + ' ' + plan.summary.estimatedEquipmentCapex.toLocaleString() : 'Incomplete / not selected';
    [['Process steps covered', plan.summary.preferredSteps + ' / ' + plan.summary.processStepCount],['Preferred machines', plan.summary.totalMachines == null ? '—' : String(plan.summary.totalMachines)],['Indicative equipment CapEx', capex],['Options supplied', String(plan.summary.stepsWithOptions)]].forEach(([label,v]) => {
      const card = make('div'); card.append(make('span', {}, label), make('b', {}, v)); summary.append(card);
    });
    equipmentOutput.append(summary);
    plan.steps.forEach(step => {
      const group = make('div', { class: 'fw-equipment-step' });
      group.append(make('h3', {}, step.stepName + ' · ' + step.requiredInputUnits.toLocaleString() + ' units required'));
      if (!step.options.length) group.append(make('p', { class: 'muted' }, 'No equipment candidates added for this process step.'));
      step.options.forEach(option => {
        const row = make('div', { class: 'fw-equipment-option' });
        const title = make('strong', {}, option.name + (option.preferred ? ' · Preferred' : ''));
        const details = make('span', {}, option.category || 'Type not specified');
        const metrics = make('span', {}, option.machinesRequired + ' machine(s) · ' + option.ratedUnitsPerHour + ' units/hour · ' + (option.estimatedCapex == null ? 'CapEx not supplied' : option.currency + ' ' + option.estimatedCapex.toLocaleString()));
        const supplier = option.supplier ? make('small', {}, 'Source: ' + option.supplier) : make('small', {}, 'No supplier / quote reference supplied');
        row.append(title, details, metrics, supplier); group.append(row);
      });
      equipmentOutput.append(group);
    });
    plan.warnings.forEach(w => equipmentOutput.append(make('p', { class: 'muted' }, w)));
  };
  calculate.addEventListener('click', render);
  form.addEventListener('input', e => {
    if (e.target.closest('#fwDesign') || ['demandQuantity','demandUnit','demandPeriod','cycleTimeSeconds','yieldPercent'].includes(e.target.name)) render();
  });
  return { read, render };
}
