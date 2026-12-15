// Halberd's lifecycle-side Factory Workspace. Kept separate from the monitoring dashboard:
// a factory can be planned here before a site, robot or machine is connected.
import { rest, rpc, esc } from './api.js';
import { mountFactoryDesign } from './factory-design-ui.js';
import { mountFactoryLayout } from './factory-layout-ui.js';
import { mountFactoryUtilities } from './factory-utilities-ui.js';
import { mountFactoryProcurement } from './factory-procurement-ui.js';
import { mountFactoryProject } from './factory-project-ui.js';
import { mountFactoryReadiness } from './factory-readiness-ui.js';
import { mountFactoryOperations } from './factory-operations-ui.js';
import { mountFactoryOperationsData } from './factory-operations-data-ui.js';
import { mountFactoryIntegrations } from './factory-integrations-ui.js';

const STAGES = [
  ['pre_production', 'Pre-production'],
  ['pilot_production', 'Pilot production'],
  ['scaling', 'Scaling production'],
  ['established', 'Established']
];
const PERIODS = ['hour', 'day', 'week', 'month', 'year'];
const SOURCES = ['user', 'document', 'benchmark'];
const BASES = ['assumption', 'measured', 'derived', 'estimated'];
const CONFIDENCE = ['low', 'medium', 'high'];
const id = () => globalThis.crypto?.randomUUID?.() || `step-${Date.now()}-${Math.random().toString(16).slice(2)}`;
const selected = (value, option) => value === option ? ' selected' : '';
const field = (label, name, value = '', type = 'text', attrs = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value ?? '')}" ${attrs}></label>`;
const options = (values, value, labels = {}) => values.map(v =>
  `<option value="${v}"${selected(value, v)}>${labels[v] || v.replaceAll('_', ' ')}</option>`).join('');

function stepRow(step = {}) {
  return `<div class="fw-repeat-row" data-step-row data-record-id="${esc(step.id || id())}">
    <label>Process step<input name="stepName" maxlength="100" value="${esc(step.name || '')}" placeholder="e.g. CNC machining" required></label>
    <label>Cycle time (seconds)<input name="cycleTimeSeconds" type="number" min="0.01" step="0.01" value="${esc(step.cycleTimeSeconds ?? '')}" placeholder="Optional"></label>
    <label>Yield (%)<input name="yieldPercent" type="number" min="0.01" max="100" step="0.01" value="${esc(step.yieldPercent ?? '')}" placeholder="Optional"></label>
    <label>Source<select name="stepSource"><option value="">Not specified</option>${options(SOURCES, step.assumptionSource || 'user')}</select></label>
    <button class="secondary fw-remove" type="button" data-remove-step aria-label="Remove process step">Remove</button>
  </div>`;
}
function assumptionRow(item = {}) {
  return `<div class="fw-repeat-row fw-assumption-row" data-assumption-row data-record-id="${esc(item.id || id())}">
    <label>What are you assuming?<input name="assumptionSubject" maxlength="120" value="${esc(item.subject || '')}" placeholder="e.g. Available production hours" required></label>
    <label>Value<input name="assumptionValue" maxlength="100" value="${esc(item.value ?? '')}" placeholder="e.g. 2,000" required></label>
    <label>Unit<input name="assumptionUnit" maxlength="40" value="${esc(item.unit || '')}" placeholder="hours / month" required></label>
    <label>Source<select name="assumptionSourceType">${options(SOURCES, item.sourceType || 'user')}</select></label>
    <label>Basis<select name="assumptionBasis">${options(BASES, item.basis || 'assumption')}</select></label>
    <label>Confidence<select name="assumptionConfidence">${options(CONFIDENCE, item.confidence || 'medium')}</select></label>
    <button class="secondary fw-remove" type="button" data-remove-assumption>Remove</button>
  </div>`;
}

function listMarkup(workspaces) {
  return `<div class="fw-head"><div><p class="fw-kicker">HALBERD / PLAN</p><h1>Factory workspaces</h1>
    <p class="lead">Plan a factory before equipment is purchased or connected. Your plans are private to you and the people you invite.</p></div>
    <span class="fw-count">${workspaces.length} workspace${workspaces.length === 1 ? '' : 's'}</span></div>
    <div class="fw-create panel"><div><h2 class="plain">Start a factory plan</h2><p class="muted">Create a persistent workspace for the product, production process and operating assumptions.</p></div>
      <form id="fwCreate" class="fw-create-form"><label>Factory or project name<input name="name" maxlength="120" minlength="2" placeholder="e.g. Northstar Robotics" required></label><button type="submit">Create workspace</button></form>
    </div>
    <h2>Your factory workspaces</h2>
    ${workspaces.length ? `<div class="fw-list">${workspaces.map(w => {
      const p = w.profile || {};
      const done = [p.name, p.industry, p.product?.name, p.demand?.quantity, p.processSteps?.length].filter(Boolean).length;
      return `<a class="fw-card" href="#/factories/${encodeURIComponent(w.id)}">
        <span class="fw-card-top"><b>${esc(w.name)}</b><span class="fw-status">${esc((p.status || 'planned').replaceAll('_', ' '))}</span></span>
        <span class="muted">${esc(p.industry || 'Industry not specified')} · ${esc(p.product?.name || 'Product not defined')}</span>
        <span class="fw-card-bottom"><span>Profile ${Math.round(done / 5 * 100)}% complete</span><span>Version ${w.profile_version}</span></span>
      </a>`;
    }).join('')}</div>` : `<div class="fw-empty"><h3>No factory plans yet</h3><p class="muted">Create your first workspace above. It will not create a monitoring site or imply that a factory is already operating.</p></div>`}`;
}

function detailMarkup(profile, row) {
  const p = profile || {};
  const product = p.product || {}, demand = p.demand || {}, site = p.site || {};
  const steps = Array.isArray(p.processSteps) ? p.processSteps : [];
  const assumptions = Array.isArray(p.assumptions) ? p.assumptions : [];
  return `<p class="fw-back"><a href="#/factories">← All factory workspaces</a></p>
  <div class="fw-head"><div><p class="fw-kicker">FACTORY WORKSPACE / ${esc(p.id?.slice(0, 8) || row.id.slice(0, 8))}</p><h1>${esc(p.name || row.name)}</h1>
  <p class="lead">A working factory brief. Estimates and assumptions remain distinct from measured operating data.</p></div><span class="fw-version">Version ${p.version || row.profile_version}</span></div>
  <form id="fwProfile" class="fw-profile">
    <section class="fw-section"><div class="fw-section-head"><span>01</span><div><h2>Factory identity</h2><p class="muted">What are you building, and where is the project today?</p></div></div>
      <div class="fw-fields">
        ${field('Factory / project name','name',p.name,'text','maxlength="120" required')}
        ${field('Industry','industry',p.industry || '','text','placeholder="e.g. Robotics, medical devices, food manufacturing"')}
        <label>Manufacturing stage<select name="manufacturingStage"><option value="">Not specified</option>${options(STAGES.map(x=>x[0]),p.manufacturingStage,Object.fromEntries(STAGES))}</select></label>
        <label>Target launch date<input name="targetLaunchDate" type="date" value="${esc(p.targetLaunchDate || '')}"></label>
        <label>Workspace status${p.status === 'connected' ? '<input value="Connected" disabled><input type="hidden" name="status" value="connected">' : `<select name="status">${options(['planned','in_progress'],p.status === 'in_progress' ? 'in_progress' : 'planned',{planned:'Planned',in_progress:'In progress'})}</select>`}</label>
        ${field('Proposed site / location','siteLocation',site.location || '','text','placeholder="Town, region or address"')}
      </div>
    </section>
    <section class="fw-section"><div class="fw-section-head"><span>02</span><div><h2>Product and demand</h2><p class="muted">Describe the product and the production volume you need to support.</p></div></div>
      <div class="fw-fields">
        ${field('Product name','productName',product.name || '','text','placeholder="e.g. Electric actuator"')}
        <label class="fw-wide">Product description<textarea name="productDescription" rows="3" maxlength="2000" placeholder="What is it, what variants exist, and what are its critical requirements?">${esc(product.description || '')}</textarea></label>
        ${field('Demand quantity','demandQuantity',demand.quantity ?? '','number','min="0.01" step="any" placeholder="e.g. 12000"')}
        ${field('Unit','demandUnit',demand.unit || 'units','text','placeholder="parts, units, assemblies"')}
        <label>Demand period<select name="demandPeriod">${options(PERIODS,demand.period || 'month')}</select></label>
      </div>
    </section>
    <section class="fw-section"><div class="fw-section-head"><span>03</span><div><h2>Production process</h2><p class="muted">List the steps in order. Cycle times and yields are optional until you have evidence.</p></div></div>
      <div id="fwSteps" class="fw-repeat-list">${steps.map(stepRow).join('')}</div>
      <button class="secondary" type="button" id="fwAddStep">Add process step</button>
    </section>
    <section class="fw-section"><div class="fw-section-head"><span>04</span><div><h2>Assumptions and evidence</h2><p class="muted">Record what the plan relies on, where it came from and how confident you are.</p></div></div>
      <div id="fwAssumptions" class="fw-repeat-list">${assumptions.map(assumptionRow).join('')}</div>
      <button class="secondary" type="button" id="fwAddAssumption">Add assumption</button>
    </section>
    <div class="fw-savebar"><p class="muted">Changes are saved as a new version. Stale edits are rejected rather than overwriting another collaborator.</p>
      <button type="submit">Save factory profile</button></div>
    <p id="fwMessage" class="fw-message" role="status" aria-live="polite"></p>
  </form>`;
}

export async function factoryWorkspacePage({ root, workspaceId = null }) {
  root.innerHTML = '<div class="fw-loading">Loading factory workspaces…</div>';
  if (!workspaceId) {
    const rows = await rest('factory_workspaces?select=id,name,profile,profile_version,updated_at&order=updated_at.desc');
    root.innerHTML = listMarkup(rows || []);
    root.querySelector('#fwCreate').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget, button = form.querySelector('button');
      button.disabled = true;
      try {
        const name = new FormData(form).get('name')?.toString().trim();
        const created = await rpc('factory_workspace_create', { p_name: name });
        if (!created?.id) throw new Error('The workspace was created but its ID was not returned. Reload the page.');
        location.hash = `#/factories/${encodeURIComponent(created.id)}`;
      } catch (error) {
        const msg = document.createElement('p'); msg.className = 'fw-message bad'; msg.textContent = error.message;
        form.after(msg);
      } finally { button.disabled = false; }
    });
    return;
  }

  const rows = await rest(`factory_workspaces?id=eq.${encodeURIComponent(workspaceId)}&select=id,name,profile,profile_version,updated_at`);
  const row = rows?.[0];
  if (!row) { root.innerHTML = '<p class="fw-message bad">This workspace is unavailable or you do not have permission to view it.</p><p><a href="#/factories">Return to factory workspaces</a></p>'; return; }
  root.innerHTML = detailMarkup(row.profile, row);
  const form = root.querySelector('#fwProfile');
  const message = root.querySelector('#fwMessage');
  const designEditor = mountFactoryDesign(root, row.profile || {});
  const layoutEditor = mountFactoryLayout(root, row.profile || {});
  const utilitiesEditor = mountFactoryUtilities(root, row.profile || {});
  const procurementEditor = mountFactoryProcurement(root, row.profile || {});
  const projectEditor = mountFactoryProject(root, row.profile || {});
  const readinessEditor = mountFactoryReadiness(root, row.profile || {});
  const operationsEditor = mountFactoryOperations(root, row.profile || {});
  const operationsDataEditor = mountFactoryOperationsData(root, row.profile || {}, () => operationsEditor.read(), () => designEditor.read().bom);
  const integrationsEditor = mountFactoryIntegrations(root, row.profile || {}, () => ({ ...operationsEditor.read(), ...operationsDataEditor.read() }));
  root.querySelector('#fwAddStep').onclick = () => root.querySelector('#fwSteps').insertAdjacentHTML('beforeend', stepRow());
  root.querySelector('#fwAddAssumption').onclick = () => root.querySelector('#fwAssumptions').insertAdjacentHTML('beforeend', assumptionRow());
  root.onclick = event => {
    const step = event.target.closest('[data-remove-step]');
    const assumption = event.target.closest('[data-remove-assumption]');
    if (step) step.closest('[data-step-row]').remove();
    if (assumption) assumption.closest('[data-assumption-row]').remove();
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; message.textContent = 'Saving a new profile version…'; message.classList.remove('bad');
    try {
      const data = new FormData(form), previous = row.profile;
      const steps = [...root.querySelectorAll('[data-step-row]')].map((el, index) => {
        const get = name => el.querySelector(`[name="${name}"]`)?.value?.trim() || '';
        const step = { id: el.dataset.recordId || id(), order: index + 1, name: get('stepName') };
        const cycle = get('cycleTimeSeconds'), yieldPct = get('yieldPercent'), source = get('stepSource');
        if (cycle) step.cycleTimeSeconds = Number(cycle);
        if (yieldPct) step.yieldPercent = Number(yieldPct);
        if (source) step.assumptionSource = source;
        return step;
      });
      const design = designEditor.read();
      const assumptions = [...root.querySelectorAll('[data-assumption-row]')].map(el => {
        const get = name => el.querySelector(`[name="${name}"]`)?.value?.trim() || '';
        return { id: el.dataset.recordId || id(), subject: get('assumptionSubject'), value: get('assumptionValue'),
          unit: get('assumptionUnit'), sourceType: get('assumptionSourceType'), basis: get('assumptionBasis'),
          confidence: get('assumptionConfidence') };
      });
      const quantity = data.get('demandQuantity')?.toString().trim();
      const location = data.get('siteLocation')?.toString().trim() || null;
      const profile = {
        ...previous,
        name: data.get('name').toString().trim(),
        industry: data.get('industry').toString().trim() || null,
        manufacturingStage: data.get('manufacturingStage') || null,
        targetLaunchDate: data.get('targetLaunchDate') || null,
        status: data.get('status'),
        product: data.get('productName')?.toString().trim() ? {
          name: data.get('productName').toString().trim(),
          description: data.get('productDescription')?.toString().trim() || null,
          bom: design.bom,
          equipmentOptions: design.equipmentOptions
        } : null,
        demand: quantity ? { quantity: Number(quantity), unit: data.get('demandUnit').toString().trim(),
          period: data.get('demandPeriod') } : null,
        operatingCalendar: design.operatingCalendar,
        site: { ...previous.site, status: location ? 'identified' : 'not_selected', location,
          constraints: Array.isArray(previous.site?.constraints) ? previous.site.constraints : [],
          layout: layoutEditor.read(), utilities: utilitiesEditor.read(), procurement: procurementEditor.read(), project: projectEditor.read(), readiness: readinessEditor.read(), operations: { ...operationsEditor.read(), ...operationsDataEditor.read(), ...integrationsEditor.read() } },
        processSteps: steps,
        assumptions
      };
      const layoutValidation = layoutEditor.validate();
      if (!layoutValidation.valid) throw new Error(layoutValidation.errors.map(x => x.message).join(' '));
      const utilitiesValidation = utilitiesEditor.validate();
      if (!utilitiesValidation.valid) throw new Error(utilitiesValidation.errors.map(x => x.message).join(' '));
      const procurementValidation = procurementEditor.validate();
      if (!procurementValidation.valid) throw new Error(procurementValidation.errors.map(x => x.message).join(' '));
      const projectValidation = projectEditor.validate();
      if (!projectValidation.valid) throw new Error(projectValidation.errors.map(x => x.message).join(' '));
      const readinessValidation = readinessEditor.validate();
      if (!readinessValidation.valid) throw new Error(readinessValidation.errors.map(x => x.message).join(' '));
      const operationsValidation = operationsEditor.validate();
      if (!operationsValidation.valid) throw new Error(operationsValidation.errors.map(x => x.message).join(' '));
      const operationsDataValidation = operationsDataEditor.validate();
      if (!operationsDataValidation.valid) throw new Error(operationsDataValidation.errors.join(' '));
      const integrationsValidation = integrationsEditor.validate();
      if (!integrationsValidation.valid) throw new Error(integrationsValidation.errors.join(' '));
      if (!profile.name || profile.name.length < 2) throw new Error('Enter a factory name of at least two characters.');
      if (quantity && (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0)) throw new Error('Demand quantity must be greater than zero.');
      if (quantity && !profile.demand.unit) throw new Error('Add a unit for production demand, such as parts or assemblies.');
      if (steps.some(s => !s.name)) throw new Error('Give every process step a name or remove the empty row.');
      if (assumptions.some(a => !a.subject || !a.value || !a.unit)) throw new Error('Complete every assumption or remove the empty row.');
      if ((design.bom.length || design.equipmentOptions.length) && !data.get('productName')?.toString().trim()) throw new Error('Name the product before adding its bill of materials or equipment plan.');
      if (design.bom.some(x => !x.name || !x.unit || !Number.isFinite(x.quantityPer) || x.quantityPer <= 0)) throw new Error('Complete every material name, quantity and unit, or remove the empty row.');
      const calendarKeys = ['calendarDays','calendarShifts','calendarHours','calendarAvailability'];
      const calendarEntered = calendarKeys.filter(k => data.get(k)?.toString().trim()).length;
      if (calendarEntered > 0 && calendarEntered < calendarKeys.length) throw new Error('Complete all four operating-calendar fields or leave them blank.');
      if (design.bom.some(x => x.unitCost != null && !x.currency)) throw new Error('Add a currency for every material price.');
      if (design.equipmentOptions.some(x => !x.stepId || !x.name || !Number.isFinite(x.ratedUnitsPerHour) || x.ratedUnitsPerHour <= 0)) throw new Error('Complete the process step, equipment name and rated throughput for every equipment option.');
      if (design.equipmentOptions.some(x => x.capexPerUnit != null && !/^[A-Z]{3}$/.test(x.currency || ''))) throw new Error('Use a three-letter currency code for every equipment price.');
      const preferredSteps = design.equipmentOptions.filter(x => x.preferred).map(x => x.stepId);
      if (new Set(preferredSteps).size !== preferredSteps.length) throw new Error('Choose only one preferred equipment option per process step.');
      const saved = await rpc('factory_workspace_save_profile', {
        p_workspace: row.id, p_profile: profile, p_expected_version: row.profile_version
      });
      row.profile = saved; row.profile_version = saved.version;
      message.textContent = `Saved as version ${saved.version}. Your factory plan is up to date.`;
      root.querySelector('.fw-version').textContent = `Version ${saved.version}`;
      designEditor.render();
    } catch (error) {
      message.textContent = error.message.includes('version conflict')
        ? 'Another collaborator saved a newer version. Reload this workspace before editing again.'
        : error.message;
      message.classList.add('bad');
    } finally { button.disabled = false; }
  });
}
