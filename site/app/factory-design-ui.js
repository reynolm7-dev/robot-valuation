import { calculateProductionCapacity, calculateMaterialRequirements } from './engine/factory-design.js';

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
  wrap.append(control);
  return wrap;
};
const section = (number, title, description) => {
  const node = make('section', { class: 'fw-section fw-design-section' });
  const head = make('div', { class: 'fw-section-head' });
  head.append(make('span', {}, number));
  const copy = make('div');
  copy.append(make('h2', {}, title), make('p', { class: 'muted' }, description));
  head.append(copy); node.append(head); return node;
};
const uid = () => globalThis.crypto?.randomUUID?.() || 'bom-' + Date.now() + '-' + Math.random().toString(16).slice(2);

export function mountFactoryDesign(root, profile = {}) {
  const product = profile.product || {};
  const calendar = profile.operatingCalendar || {};
  const host = make('div', { id: 'fwDesign' });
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
  const bomFields = [];
  const addBom = item => {
    const row = make('div', { class: 'fw-repeat-row fw-bom-row', 'data-record-id': item?.id || uid() });
    const fields = {};
    [['name','Material / component','text'],['quantityPer','Quantity per product','number'],['unit','Unit','text'],['scrapPercent','Scrap (%)','number'],['unitCost','Unit cost','number'],['currency','Currency','text']].forEach(([key,label,type]) => {
      const w = input(key, label, item?.[key], type, type === 'number' ? { min: '0', step: 'any' } : { maxlength: key === 'name' ? '100' : '12' });
      fields[key] = w.querySelector('input'); row.append(w);
    });
    const remove = make('button', { type: 'button', class: 'secondary fw-remove' }, 'Remove');
    remove.addEventListener('click', () => row.remove()); row.append(remove);
    bomList.append(row); bomFields.push(fields);
  };
  (Array.isArray(product.bom) ? product.bom : []).forEach(addBom);
  const add = make('button', { type: 'button', class: 'secondary' }, 'Add material / component');
  add.addEventListener('click', () => addBom({}));
  bomSection.append(bomList, add); host.append(bomSection);

  const results = section('06', 'Capacity and material estimate', 'Calculated from the saved planning inputs. This is a theoretical first-pass estimate, not a production guarantee.');
  const output = make('div', { id: 'fwDesignResult', class: 'fw-design-result', 'aria-live': 'polite' }, 'Add demand, an operating calendar and cycle times to calculate capacity.');
  const calculate = make('button', { type: 'button', class: 'secondary' }, 'Calculate design');
  results.append(output, calculate); host.append(results);
  const assumptions = root.querySelector('.fw-section-head span');
  const form = root.querySelector('#fwProfile');
  const assumptionsSection = [...form.querySelectorAll('.fw-section')].find(x => x.querySelector('#fwAssumptions'));
  if (assumptionsSection) {
    assumptionsSection.querySelector('.fw-section-head span').textContent = '07';
    host.append(assumptionsSection);
    assumptionsSection.remove();
  }
  form.insertBefore(host, form.querySelector('.fw-savebar'));

  const read = () => {
    const data = new FormData(form);
    const demand = { quantity: Number(data.get('demandQuantity')), unit: String(data.get('demandUnit') || '').trim(), period: data.get('demandPeriod') };
    const operatingCalendar = { period: demand.period, daysPerPeriod: Number(data.get('calendarDays')), shiftsPerDay: Number(data.get('calendarShifts')), hoursPerShift: Number(data.get('calendarHours')), availabilityPercent: Number(data.get('calendarAvailability')) };
    const processSteps = [...form.querySelectorAll('[data-step-row]')].map((row, i) => {
      const get = name => row.querySelector('[name="' + name + '"]')?.value?.trim() || '';
      const step = { id: row.dataset.recordId, order: i + 1, name: get('stepName') };
      if (get('cycleTimeSeconds')) step.cycleTimeSeconds = Number(get('cycleTimeSeconds'));
      if (get('yieldPercent')) step.yieldPercent = Number(get('yieldPercent'));
      return step;
    });
    const bom = [...bomList.querySelectorAll('.fw-bom-row')].map(row => {
      const get = name => row.querySelector('[name="' + name + '"]')?.value?.trim() || '';
      const item = { id: row.dataset.recordId, name: get('name'), quantityPer: Number(get('quantityPer')), unit: get('unit') };
      if (get('scrapPercent')) item.scrapPercent = Number(get('scrapPercent'));
      if (get('unitCost')) { item.unitCost = Number(get('unitCost')); item.currency = get('currency').toUpperCase(); }
      return item;
    }).filter(x => x.name || x.unit || x.quantityPer);
    const hasCalendar = ['calendarDays','calendarShifts','calendarHours','calendarAvailability'].every(k => data.get(k));
    return { demand, operatingCalendar: hasCalendar ? operatingCalendar : null, processSteps, bom };
  };
  const render = () => {
    const d = read();
    const capacity = calculateProductionCapacity({ demand: d.demand, operatingCalendar: d.operatingCalendar, processSteps: d.processSteps });
    output.replaceChildren();
    if (!capacity.valid) {
      output.append(make('p', { class: 'muted' }, 'Capacity not calculated: ' + capacity.errors.slice(0, 4).map(x => x.message).join('; ')));
    } else {
      const summary = make('div', { class: 'fw-kpis' });
      [['Finished-good demand', d.demand.quantity.toLocaleString() + ' ' + d.demand.unit + ' / ' + d.demand.period],['Workstations (theoretical)', String(capacity.summary.totalWorkstationCount)],['Bottleneck', capacity.summary.bottleneckStepName || '—'],['Cumulative yield', capacity.summary.cumulativeYieldPercent + '%']].forEach(([label,value]) => {
        const card = make('div'); card.append(make('span', {}, label), make('b', {}, value)); summary.append(card);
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
  };
  calculate.addEventListener('click', render);
  form.addEventListener('input', e => { if (e.target.closest('#fwDesign') || ['demandQuantity','demandUnit','demandPeriod','cycleTimeSeconds','yieldPercent'].includes(e.target.name)) render(); });
  return { read, render };
}
