// Halberd's lifecycle-side Factory Workspace: the first step of the fleet design workspace (doc 25, doc 26 F7).
// Kept separate from the monitoring dashboard: a factory can be planned here before a site, robot or machine is
// connected. Drawn in lapis ink on parchment, like planning on the floor. Signed in, plans are saved on the server as
// versions; in the demo they are kept in this tab only, starting from one example plan.
import { rest, rpc, esc } from './api.js';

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
const fmt = n => n.toLocaleString('en-IE', { maximumFractionDigits: n < 10 ? 1 : 0 });

// ---- The demo's plans: in memory, so the demo never calls the server ----------------------------------------------
const EXAMPLE = {
  id: 'example', name: 'Example: actuator assembly', profile_version: 1, example: true,
  profile: { name: 'Example: actuator assembly', industry: 'Motion control', manufacturingStage: 'pilot_production', status: 'planned',
    product: { name: 'Electric linear actuator', description: 'A 24 V actuator in two stroke lengths.' },
    demand: { quantity: 4000, unit: 'units', period: 'month' }, site: { status: 'not_selected', location: null, constraints: [] },
    processSteps: [
      { id: 'e1', order: 1, name: 'CNC machining', cycleTimeSeconds: 210, yieldPercent: 98, assumptionSource: 'benchmark' },
      { id: 'e2', order: 2, name: 'Motor assembly', cycleTimeSeconds: 150, yieldPercent: 99, assumptionSource: 'user' },
      { id: 'e3', order: 3, name: 'Robot screwdriving', cycleTimeSeconds: 95, yieldPercent: 99.5, assumptionSource: 'document' },
      { id: 'e4', order: 4, name: 'End-of-line test', cycleTimeSeconds: 120, yieldPercent: 97, assumptionSource: 'user' }],
    assumptions: [{ id: 'a1', subject: 'Available production hours', value: '320', unit: 'hours / month', sourceType: 'user', basis: 'assumption', confidence: 'medium' }] }
};
const demoStore = { rows: null };
const demoRows = () => (demoStore.rows ||= [structuredClone(EXAMPLE)]);

// ---- The process, drawn ------------------------------------------------------------------------------------------
// Each step a station in lapis ink along one line, its cycle time and yield beneath. The slowest step sets the pace:
// it gets the gold annotation ring, and the line's most per hour is derived from it and the yields.
export function flowSvg(steps) {
  const S = steps.filter(s => s.name);
  if (!S.length) return '<p class="fw-flowempty">Add a process step and it is drawn here, in order.</p>';
  const W = 168, G = 46, H = 112, x0 = 22, n = S.length, w = x0 * 2 + n * W + (n - 1) * G;
  const timed = S.filter(s => +s.cycleTimeSeconds > 0), slow = timed.length ? timed.reduce((a, b) => +b.cycleTimeSeconds > +a.cycleTimeSeconds ? b : a) : null;
  const cut = t => t.length > 19 ? `${t.slice(0, 18)}…` : t;
  const st = S.map((s, i) => {
    const x = x0 + i * (W + G), y = 24, isSlow = s === slow;
    const ct = +s.cycleTimeSeconds > 0 ? `${fmt(+s.cycleTimeSeconds)} s` : 'no cycle time', yl = +s.yieldPercent > 0 ? `${(+s.yieldPercent).toLocaleString('en-IE', { maximumFractionDigits: 1 })}% good` : 'no yield';
    return `<g class="fw-st${isSlow ? ' slow' : ''}"><title>${esc(s.name)}</title>
<rect class="fw-st-o" x="${x}" y="${y}" width="${W}" height="62"/><rect class="fw-st-i" x="${x + 4}" y="${y + 4}" width="${W - 8}" height="54"/>
<path class="fw-st-h" d="M${x + 4} ${y + 40}H${x + W - 4}"/>
<text class="fw-st-n" x="${x + W / 2}" y="${y + 27}">${esc(cut(s.name))}</text>
<text class="fw-st-m" x="${x + W / 2}" y="${y + 53.5}">${ct}, ${yl}</text>
${isSlow ? `<ellipse class="fw-slow" cx="${x + W / 2}" cy="${y + 31}" rx="${W / 2 + 16}" ry="44"/>` : ''}
${i < n - 1 ? `<path class="fw-ln" d="M${x + W} ${y + 31}H${x + W + G - 6}"/><path class="fw-ar" d="M${x + W + G - 12} ${y + 26}l7 5-7 5"/>` : ''}</g>`;
  }).join('');
  const good = S.reduce((p, s) => p * (+s.yieldPercent > 0 ? +s.yieldPercent / 100 : 1), 1);
  const note = slow ? `<p class="fw-note"><i>${esc(slow.name)} is the slowest step, so it sets the pace: at most ${fmt(3600 / +slow.cycleTimeSeconds * good)} good units an hour from one station.</i> <span class="fw-basis">Derived from the cycle times and yields above.</span></p>` : '';
  return `<svg class="fw-flow" viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="The process in order: ${esc(S.map(s => s.name).join(', then '))}">${st}</svg>${note}`;
}

function stepRow(step = {}) {
  return `<div class="fw-repeat-row" data-step-row data-record-id="${esc(step.id || id())}">
    <label>Process step<input name="stepName" maxlength="100" value="${esc(step.name || '')}" placeholder="For example, CNC machining" required></label>
    <label>Cycle time (seconds)<input name="cycleTimeSeconds" type="number" min="0.01" step="0.01" value="${esc(step.cycleTimeSeconds ?? '')}" placeholder="Optional"></label>
    <label>Yield (%)<input name="yieldPercent" type="number" min="0.01" max="100" step="0.01" value="${esc(step.yieldPercent ?? '')}" placeholder="Optional"></label>
    <label>Source<select name="stepSource"><option value="">Not specified</option>${options(SOURCES, step.assumptionSource || 'user')}</select></label>
    <button class="quiet fw-remove" type="button" data-remove-step aria-label="Remove process step">Remove</button>
  </div>`;
}
function assumptionRow(item = {}) {
  return `<div class="fw-repeat-row fw-assumption-row" data-assumption-row data-record-id="${esc(item.id || id())}">
    <label>What are you assuming?<input name="assumptionSubject" maxlength="120" value="${esc(item.subject || '')}" placeholder="For example, available production hours" required></label>
    <label>Value<input name="assumptionValue" maxlength="100" value="${esc(item.value ?? '')}" placeholder="For example, 2,000" required></label>
    <label>Unit<input name="assumptionUnit" maxlength="40" value="${esc(item.unit || '')}" placeholder="hours / month" required></label>
    <label>Source<select name="assumptionSourceType">${options(SOURCES, item.sourceType || 'user')}</select></label>
    <label>Basis<select name="assumptionBasis">${options(BASES, item.basis || 'assumption')}</select></label>
    <label>Confidence<select name="assumptionConfidence">${options(CONFIDENCE, item.confidence || 'medium')}</select></label>
    <button class="quiet fw-remove" type="button" data-remove-assumption>Remove</button>
  </div>`;
}

const exampleTag = w => w.example ? ' <span class="prov simulated">Example</span>' : '';
function listMarkup(workspaces, { pageHead, demo }) {
  const n = workspaces.length;
  return `${pageHead({ title: 'Factory workspaces', lead: n ? `${n === 1 ? 'One factory plan' : `${n} factory plans`}, drawn before anything is bought or connected.` : 'Plan a factory before anything is bought or connected.',
    sub: demo ? 'In the demo, plans stay in this tab until you reload. Signed in, they are private to you and the people you invite.' : 'Your plans are private to you and the people you invite.' })}
  <section class="fw-sheet fw-create"><div><h2>Start a factory plan</h2><p class="muted">The product, the production process and what the plan assumes, drawn as you go.</p></div>
    <form id="fwCreate" class="fw-create-form"><label>Factory or project name<input name="name" maxlength="120" minlength="2" placeholder="For example, Northstar Robotics" required></label><button type="submit" class="btn fw-go">Start the plan</button></form>
  </section>
  <h2>Your factory plans</h2>
  ${n ? `<ul class="fw-list">${workspaces.map(w => {
    const p = w.profile || {};
    const done = [p.name, p.industry, p.product?.name, p.demand?.quantity, p.processSteps?.length].filter(Boolean).length;
    return `<li><a class="fw-card" href="#/factories/${encodeURIComponent(w.id)}"><b>${esc(w.name)}</b>${exampleTag(w)}
      <span class="muted">${esc([p.industry || 'Industry not given', p.product?.name || 'Product not given'].join(', '))}</span>
      <span class="fw-card-foot">${(p.processSteps || []).length} process step${(p.processSteps || []).length === 1 ? '' : 's'}, profile ${Math.round(done / 5 * 100)}% filled in, version ${w.profile_version}</span></a></li>`;
  }).join('')}</ul>` : `<div class="fw-empty"><h3>No factory plans yet</h3><p class="muted">Start one above. It does not make a monitoring site or suggest that a factory is already running.</p></div>`}`;
}

function detailMarkup(profile, row, { pageHead, demo }) {
  const p = profile || {};
  const product = p.product || {}, demand = p.demand || {}, site = p.site || {};
  const steps = Array.isArray(p.processSteps) ? p.processSteps : [];
  const assumptions = Array.isArray(p.assumptions) ? p.assumptions : [];
  return `${pageHead({ back: ['#/factories', 'All factory plans'], title: p.name || row.name, status: `<span class="fw-version">Version ${p.version || row.profile_version}</span>${row.example ? ' <span class="prov simulated">Example</span>' : ''}`,
    lead: 'A working factory brief. Estimates and assumptions stay apart from measured operating data.' })}
  <section class="fw-sheet fw-drawing" aria-labelledby="fwFlowH"><h2 id="fwFlowH">The process</h2><div id="fwFlow" class="fw-flowbox">${flowSvg(steps)}</div></section>
  <form id="fwProfile" class="fw-profile">
    <section class="fw-section"><h2>Factory</h2><p class="muted">What are you building, and where is the project today?</p>
      <div class="fw-fields">
        ${field('Factory or project name', 'name', p.name, 'text', 'maxlength="120" required')}
        ${field('Industry', 'industry', p.industry || '', 'text', 'placeholder="For example, robotics or food manufacturing"')}
        <label>Manufacturing stage<select name="manufacturingStage"><option value="">Not specified</option>${options(STAGES.map(x => x[0]), p.manufacturingStage, Object.fromEntries(STAGES))}</select></label>
        <label>Target launch date<input name="targetLaunchDate" type="date" value="${esc(p.targetLaunchDate || '')}"></label>
        <label>Workspace status${p.status === 'connected' ? '<input value="Connected" disabled><input type="hidden" name="status" value="connected">' : `<select name="status">${options(['planned', 'in_progress'], p.status === 'in_progress' ? 'in_progress' : 'planned', { planned: 'Planned', in_progress: 'In progress' })}</select>`}</label>
        ${field('Proposed site or location', 'siteLocation', site.location || '', 'text', 'placeholder="Town, region or address"')}
      </div>
    </section>
    <section class="fw-section"><h2>Product and demand</h2><p class="muted">The product and the volume the factory has to make.</p>
      <div class="fw-fields">
        ${field('Product name', 'productName', product.name || '', 'text', 'placeholder="For example, electric actuator"')}
        <label class="fw-wide">Product description<textarea name="productDescription" rows="3" maxlength="2000" placeholder="What is it, what variants exist, and what must it get right?">${esc(product.description || '')}</textarea></label>
        ${field('Demand quantity', 'demandQuantity', demand.quantity ?? '', 'number', 'min="0.01" step="any" placeholder="For example, 12000"')}
        ${field('Unit', 'demandUnit', demand.unit || 'units', 'text', 'placeholder="parts, units, assemblies"')}
        <label>Demand period<select name="demandPeriod">${options(PERIODS, demand.period || 'month')}</select></label>
      </div>
    </section>
    <section class="fw-section"><h2>Process steps</h2><p class="muted">In order. Cycle times and yields can wait until you have evidence; the drawing above follows as you type.</p>
      <div id="fwSteps" class="fw-repeat-list">${steps.map(stepRow).join('')}</div>
      <button class="quiet fw-add" type="button" id="fwAddStep">Add a process step</button>
    </section>
    <section class="fw-section"><h2>Assumptions and evidence</h2><p class="muted">What the plan relies on, where it came from and how sure you are.</p>
      <div id="fwAssumptions" class="fw-repeat-list">${assumptions.map(assumptionRow).join('')}</div>
      <button class="quiet fw-add" type="button" id="fwAddAssumption">Add an assumption</button>
    </section>
    <div class="fw-savebar"><p class="muted">${demo ? 'In the demo, a save keeps this plan in this tab until you reload.' : 'Each save is a new version. If someone else saved first, your save is turned away rather than writing over theirs.'}</p>
      <button type="submit" class="btn fw-save">Save the plan</button></div>
    <p id="fwMessage" class="fw-message" role="status" aria-live="polite"></p>
  </form>`;
}

const stepsOf = root => [...root.querySelectorAll('[data-step-row]')].map((el, index) => {
  const get = name => el.querySelector(`[name="${name}"]`)?.value?.trim() || '';
  const step = { id: el.dataset.recordId || id(), order: index + 1, name: get('stepName') };
  const cycle = get('cycleTimeSeconds'), yieldPct = get('yieldPercent'), source = get('stepSource');
  if (cycle) step.cycleTimeSeconds = Number(cycle);
  if (yieldPct) step.yieldPercent = Number(yieldPct);
  if (source) step.assumptionSource = source;
  return step;
});

export async function factoryWorkspacePage({ root, workspaceId = null, demo = false, page = null, pageHead }) {
  const show = html => page ? page(html, 'factories', 'wide') : (root.innerHTML = html);
  show('<div class="fw-loading">Loading factory plans…</div>');
  const R = () => page ? document.getElementById('page') : root;
  if (!workspaceId) {
    const rows = demo ? demoRows() : await rest('factory_workspaces?select=id,name,profile,profile_version,updated_at&order=updated_at.desc');
    show(listMarkup(rows || [], { pageHead, demo }));
    R().querySelector('#fwCreate').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget, button = form.querySelector('button');
      button.disabled = true;
      try {
        const name = new FormData(form).get('name')?.toString().trim();
        if (demo) {
          const w = { id: id(), name, profile_version: 1, profile: { name, status: 'planned', site: { status: 'not_selected', location: null, constraints: [] }, processSteps: [], assumptions: [] } };
          demoRows().unshift(w); location.hash = `#/factories/${encodeURIComponent(w.id)}`; return;
        }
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

  const row = demo ? demoRows().find(w => w.id === workspaceId)
    : (await rest(`factory_workspaces?id=eq.${encodeURIComponent(workspaceId)}&select=id,name,profile,profile_version,updated_at`))?.[0];
  if (!row) { show(`${pageHead({ back: ['#/factories', 'All factory plans'], title: 'Plan not found' })}<p class="fw-message bad">This plan is unavailable${demo ? ': demo plans last until you reload' : ', or you do not have permission to see it'}.</p>`); return; }
  show(detailMarkup(row.profile, row, { pageHead, demo }));
  const el = R(), form = el.querySelector('#fwProfile'), message = el.querySelector('#fwMessage');
  const redraw = () => { el.querySelector('#fwFlow').innerHTML = flowSvg(stepsOf(el)); };
  el.querySelector('#fwAddStep').onclick = () => { el.querySelector('#fwSteps').insertAdjacentHTML('beforeend', stepRow()); el.querySelector('#fwSteps [data-step-row]:last-child input')?.focus(); };
  el.querySelector('#fwAddAssumption').onclick = () => el.querySelector('#fwAssumptions').insertAdjacentHTML('beforeend', assumptionRow());
  el.querySelector('#fwSteps').addEventListener('input', redraw);
  el.querySelector('#fwSteps').addEventListener('change', redraw);
  form.onclick = event => {
    const step = event.target.closest('[data-remove-step]');
    const assumption = event.target.closest('[data-remove-assumption]');
    if (step) { step.closest('[data-step-row]').remove(); redraw(); }
    if (assumption) assumption.closest('[data-assumption-row]').remove();
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; message.textContent = 'Saving a new version…'; message.classList.remove('bad');
    try {
      const data = new FormData(form), previous = row.profile || {};
      const steps = stepsOf(el);
      const assumptions = [...el.querySelectorAll('[data-assumption-row]')].map(a => {
        const get = name => a.querySelector(`[name="${name}"]`)?.value?.trim() || '';
        return { id: a.dataset.recordId || id(), subject: get('assumptionSubject'), value: get('assumptionValue'),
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
          description: data.get('productDescription')?.toString().trim() || null
        } : null,
        demand: quantity ? { quantity: Number(quantity), unit: data.get('demandUnit').toString().trim(),
          period: data.get('demandPeriod') } : null,
        site: { ...previous.site, status: location ? 'identified' : 'not_selected', location,
          constraints: Array.isArray(previous.site?.constraints) ? previous.site.constraints : [] },
        processSteps: steps,
        assumptions
      };
      if (!profile.name || profile.name.length < 2) throw new Error('Enter a factory name of at least two characters.');
      if (quantity && (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0)) throw new Error('Demand quantity must be greater than zero.');
      if (quantity && !profile.demand.unit) throw new Error('Add a unit for production demand, such as parts or assemblies.');
      if (steps.some(s => !s.name)) throw new Error('Give every process step a name or remove the empty row.');
      if (assumptions.some(a => !a.subject || !a.value || !a.unit)) throw new Error('Complete every assumption or remove the empty row.');
      const saved = demo ? { ...profile, version: (row.profile_version || 1) + 1 }
        : await rpc('factory_workspace_save_profile', { p_workspace: row.id, p_profile: profile, p_expected_version: row.profile_version });
      row.profile = saved; row.profile_version = saved.version; if (demo) row.name = profile.name;
      message.textContent = demo ? `Saved as version ${saved.version}, in this tab until you reload.` : `Saved as version ${saved.version}. Your factory plan is up to date.`;
      el.querySelector('.fw-version').textContent = `Version ${saved.version}`;
    } catch (error) {
      message.textContent = error.message.includes('version conflict')
        ? 'Someone else saved a newer version. Reload this plan before editing again.'
        : error.message;
      message.classList.add('bad');
    } finally { button.disabled = false; }
  });
}
