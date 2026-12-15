// Authenticated Factory Workspace journey against a mocked Supabase REST/RPC boundary.
const { chromium } = require('playwright');
(async () => {
const BASE = process.argv[2] || 'http://localhost:8130/';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addInitScript(() => {
  localStorage.setItem('assay-session', JSON.stringify({
    access: 'test-access-token', refresh: 'test-refresh-token',
    expires: Date.now() + 3600000, email: 'founder@example.com'
  }));
});
let workspace = null, created = false, saved = null;
await context.route('https://uwouctuodptedoccymea.supabase.co/rest/v1/**', async route => {
  const request = route.request(), url = new URL(request.url()), path = url.pathname;
  const json = (body, status = 200) => route.fulfill({
    status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify(body)
  });
  if (request.method() === 'OPTIONS') return route.fulfill({
    status: 204, headers: {
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'apikey,authorization,content-type'
    }
  });
  if (path.endsWith('/monitor_sites')) return json([]);
  if (path.endsWith('/factory_workspaces')) return json(workspace ? [workspace] : []);
  if (path.endsWith('/rpc/factory_workspace_create')) {
    const body = request.postDataJSON();
    if (body.p_name !== 'Northstar Robotics') return json({ message: 'Unexpected factory name' }, 400);
    created = true;
    const now = new Date().toISOString();
    const id = '11111111-2222-4333-8444-555555555555';
    const profile = {
      schemaVersion: 1, id, name: body.p_name, status: 'planned', industry: null,
      manufacturingStage: null, targetLaunchDate: null, product: null, demand: null,
      operatingCalendar: null, budget: null,
      site: { status: 'not_selected', location: null, constraints: [] },
      processSteps: [], assumptions: [], version: 1, history: [],
      createdAt: now, createdBy: 'test-user', updatedAt: now, updatedBy: 'test-user'
    };
    workspace = { id, name: body.p_name, profile, profile_version: 1, updated_at: now };
    return json({ id, profile, version: 1 });
  }
  if (path.endsWith('/rpc/factory_workspace_save_profile')) {
    const body = request.postDataJSON();
    if (!created || body.p_expected_version !== 1) return json({ message: 'version conflict' }, 409);
    saved = body.p_profile;
    saved.version = 2;
    saved.history = [{ version: 1 }];
    workspace.profile = saved; workspace.profile_version = 2;
    return json(saved);
  }
  return json({ message: 'Unhandled test endpoint: ' + path }, 404);
});

try {
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(BASE + 'app/#/factories', { waitUntil: 'networkidle' });
  await page.waitForSelector('#fwCreate');
  if (!(await page.locator('.fw-empty').isVisible())) throw new Error('Empty workspace state did not render');
  await page.locator('#fwCreate input[name="name"]').fill('Northstar Robotics');
  await page.locator('#fwCreate button[type="submit"]').click();
  await page.waitForURL(/#\/factories\/11111111-2222-4333-8444-555555555555$/);
  await page.waitForSelector('#fwProfile');
  if (!(await page.locator('h1').filter({ hasText: 'Northstar Robotics' }).isVisible())) throw new Error('Factory profile route did not load');
  if (errors.length) throw new Error('Browser errors during workspace mount: ' + errors.join(' | '));
  await page.locator('input[name="industry"]').fill('Robotics');
  await page.locator('input[name="productName"]').fill('Electric actuator');
  await page.locator('input[name="demandQuantity"]').fill('12000');
  await page.locator('input[name="demandUnit"]').fill('units');
  await page.locator('#fwAddStep').click();
  await page.locator('[data-step-row] input[name="stepName"]').fill('CNC machining');
  await page.locator('[data-step-row] input[name="cycleTimeSeconds"]').fill('45');
  await page.locator('input[name="calendarDays"]').fill('20');
  await page.locator('input[name="calendarShifts"]').fill('2');
  await page.locator('input[name="calendarHours"]').fill('8');
  await page.locator('input[name="calendarAvailability"]').fill('85');
  await page.locator('#fwDesign button').filter({ hasText: 'Add material / component' }).click();
  await page.locator('.fw-bom-row input[name="name"]').fill('Aluminium');
  await page.locator('.fw-bom-row input[name="quantityPer"]').fill('0.8');
  await page.locator('.fw-bom-row input[name="unit"]').fill('kg');
  await page.locator('.fw-bom-row input[name="scrapPercent"]').fill('5');
  await page.locator('.fw-bom-row input[name="unitCost"]').fill('4.5');
  await page.locator('.fw-bom-row input[name="currency"]').fill('EUR');
  await page.locator('#fwDesign button').filter({ hasText: 'Add equipment option' }).click();
  await page.locator('.fw-equipment-row select[name="equipmentStep"]').selectOption({ label: 'CNC machining' });
  await page.locator('.fw-equipment-row input[name="equipmentName"]').fill('CNC production centre');
  await page.locator('.fw-equipment-row input[name="equipmentCategory"]').fill('CNC');
  await page.locator('.fw-equipment-row input[name="equipmentRate"]').fill('100');
  await page.locator('.fw-equipment-row input[name="equipmentCapex"]').fill('45000');
  await page.locator('.fw-equipment-row input[name="equipmentCurrency"]').fill('EUR');
  await page.locator('.fw-equipment-row input[name="equipmentSupplier"]').fill('Indicative supplier quote Q-001');
  await page.locator('.fw-equipment-row input[type="radio"]').check();
  await page.locator('#fwLayout input[name="footprintWidth"]').fill('40');
  await page.locator('#fwLayout input[name="footprintDepth"]').fill('25');
  await page.locator('#fwLayout button').filter({ hasText: 'Add layout zone' }).click();
  await page.locator('.fw-layout-zone input[name="zoneName"]').fill('CNC cell');
  await page.locator('.fw-layout-zone select[name="zoneStep"]').selectOption({ label: 'CNC machining' });
  await page.locator('.fw-layout-zone input[name="x"]').fill('2');
  await page.locator('.fw-layout-zone input[name="y"]').fill('3');
  await page.locator('.fw-layout-zone input[name="width"]').fill('10');
  await page.locator('.fw-layout-zone input[name="depth"]').fill('8');
  await page.locator('#fwLayout button').filter({ hasText: 'Add infrastructure requirement' }).click();
  await page.locator('.fw-infra-row input[name="requirement"]').fill('Three-phase electrical supply');
  await page.locator('.fw-infra-row input[name="value"]').fill('45');
  await page.locator('.fw-infra-row input[name="unit"]').fill('kW');
  await page.locator('.fw-infra-row input[name="infraSource"]').fill('Indicative machine datasheet');
  if (!(await page.locator('#fwLayoutResult .fw-layout-svg').isVisible())) throw new Error('Factory layout schematic did not render');
  await page.locator('#fwUtilities input[name="supplyVoltageV"]').fill('400');
  await page.locator('#fwUtilities input[name="powerFactor"]').fill('0.9');
  await page.locator('#fwUtilities button').filter({ hasText: 'Add utility requirement' }).click();
  await page.locator('.fw-utility-row input[name="requirementName"]').fill('CNC electrical load');
  await page.locator('.fw-utility-row input[name="value"]').fill('30');
  await page.locator('.fw-utility-row input[name="unit"]').fill('kW');
  await page.locator('.fw-utility-row input[name="demandFactor"]').fill('0.8');
  await page.locator('.fw-utility-row input[name="source"]').fill('Supplier datasheet');
  if (!(await page.locator('#fwUtilities').getByText('24 kW').isVisible())) throw new Error('Diversified electrical load did not render');
  await page.locator('#fwProcurement button').filter({ hasText: 'Add procurement line' }).click();
  await page.locator('.fw-procurement-line input[name="itemName"]').fill('CNC production centre');
  await page.locator('.fw-procurement-line input[name="quantity"]').fill('2');
  await page.locator('.fw-procurement-line input[name="unit"]').fill('machines');
  await page.locator('.fw-procurement-line button').filter({ hasText: 'Add supplier offer' }).click();
  await page.locator('.fw-procurement-offer input[name="supplier"]').fill('Example Machine Supplier');
  await page.locator('.fw-procurement-offer input[name="offerReference"]').fill('QUOTE-001');
  await page.locator('.fw-procurement-offer input[name="unitPrice"]').fill('45000');
  await page.locator('.fw-procurement-offer input[name="currency"]').fill('EUR');
  await page.locator('.fw-procurement-offer input[name="leadTimeDays"]').fill('90');
  await page.locator('.fw-procurement-offer input[name="offerSource"]').fill('Supplier quotation PDF');
  await page.locator('.fw-procurement-offer input[type="radio"]').check();
  if (!(await page.locator('#fwProcurement').getByText('90,000.00').isVisible())) throw new Error('Preferred supplier offer CapEx did not render');


  await page.locator('#fwProject button').filter({ hasText: 'Add work package' }).click();
  await page.locator('.fw-project-package input[name="packageName"]').fill('Equipment installation');
  await page.locator('.fw-project-package select[name="packageStatus"]').selectOption('accepted');
  await page.locator('.fw-project-package input[name="acceptanceName"]').fill('Project engineer');
  await page.locator('.fw-project-package input[name="acceptanceDate"]').fill('2027-01-15');
  await page.locator('#fwProject button').filter({ hasText: 'Add commissioning check' }).click();
  await page.locator('.fw-project-check input[name="checkName"]').fill('Emergency stop validation');
  await page.locator('.fw-project-check select[name="checkStatus"]').selectOption('pass');
  await page.locator('.fw-project-check input[name="checkedBy"]').fill('Project engineer');
  await page.locator('.fw-project-check input[name="checkedAt"]').fill('2027-01-15');
  await page.locator('.fw-project-check input[name="checkEvidence"]').fill('TEST-001');
  await page.locator('#fwProject button').filter({ hasText: 'Add milestone' }).click();
  await page.locator('.fw-project-milestone input[name="milestoneName"]').fill('Mechanical installation complete');
  await page.locator('.fw-project-milestone input[name="dueDate"]').fill('2027-01-15');
  await page.locator('.fw-project-milestone select[name="milestoneStatus"]').selectOption('achieved');
  await page.locator('#fwReadiness button').filter({ hasText: 'Add readiness gate' }).click();
  await page.locator('.fw-readiness-gate input[name="gateName"]').fill('Operator training complete');
  await page.locator('.fw-readiness-gate select[name="gateArea"]').selectOption('people');
  await page.locator('.fw-readiness-gate select[name="gatePriority"]').selectOption('critical');
  await page.locator('.fw-readiness-gate select[name="gateStatus"]').selectOption('ready');
  await page.locator('.fw-readiness-gate input[name="gateOwner"]').fill('Operations lead');
  await page.locator('.fw-readiness-gate input[name="gateEvidence"]').fill('OPS-READY-01');
  await page.locator('#fwReadiness button').filter({ hasText: 'Add production trial' }).click();
  await page.locator('.fw-readiness-trial input[name="trialName"]').fill('Initial pilot batch');
  await page.locator('.fw-readiness-trial input[name="trialDate"]').fill('2027-02-01');
  await page.locator('.fw-readiness-trial input[name="plannedQuantity"]').fill('100');
  await page.locator('.fw-readiness-trial input[name="goodQuantity"]').fill('90');
  await page.locator('.fw-readiness-trial input[name="scrapQuantity"]').fill('10');
  await page.locator('.fw-readiness-trial input[name="runHours"]').fill('5');
  await page.locator('#fwReadiness button').filter({ hasText: 'Add ramp milestone' }).click();
  await page.locator('.fw-readiness-ramp-row input[name="rampName"]').fill('Week one output target');
  await page.locator('.fw-readiness-ramp-row input[name="rampDate"]').fill('2027-02-08');
  await page.locator('.fw-readiness-ramp-row input[name="targetOutput"]').fill('500');
  await page.locator('.fw-readiness-ramp-row input[name="actualOutput"]').fill('400');
  await page.locator('#fwOperations button').filter({ hasText: 'Add production order' }).click();
  await page.locator('.fw-operations-order input[name="orderName"]').fill('PO-1001');
  await page.locator('.fw-operations-order input[name="orderProduct"]').fill('Electric actuator');
  await page.locator('.fw-operations-order input[name="orderQuantity"]').fill('100');
  await page.locator('.fw-operations-order input[name="orderUnit"]').fill('units');
  await page.locator('.fw-operations-order select[name="orderStatus"]').selectOption('in_progress');
  await page.locator('#fwOperations button').filter({ hasText: 'Add scheduled operation' }).click();
  await page.locator('.fw-operations-schedule select[name="scheduleOrder"]').selectOption({ label: 'PO-1001' });
  await page.locator('.fw-operations-schedule input[name="scheduleOperation"]').fill('CNC machining');
  await page.locator('.fw-operations-schedule input[name="scheduleWorkCentre"]').fill('CNC-01');
  await page.locator('.fw-operations-schedule input[name="scheduleStart"]').fill('2027-02-01');
  await page.locator('.fw-operations-schedule input[name="scheduleEnd"]').fill('2027-02-02');
  await page.locator('.fw-operations-schedule input[name="scheduleQty"]').fill('100');
  await page.locator('#fwOperations button').filter({ hasText: 'Add production record' }).click();
  await page.locator('.fw-operations-entry select[name="executionOrder"]').selectOption({ label: 'PO-1001' });
  await page.locator('.fw-operations-entry input[name="executionDate"]').fill('2027-02-01');
  await page.locator('.fw-operations-entry input[name="executionShift"]').fill('A');
  await page.locator('.fw-operations-entry input[name="executionWorkCentre"]').fill('CNC-01');
  await page.locator('.fw-operations-entry input[name="executionGood"]').fill('90');
  await page.locator('.fw-operations-entry input[name="executionScrap"]').fill('10');
  await page.locator('.fw-operations-entry input[name="executionHours"]').fill('5');
  await page.locator('#fwOperations button').filter({ hasText: 'Add quality check' }).click();
  await page.locator('.fw-operations-quality-row select[name="qualityOrder"]').selectOption({ label: 'PO-1001' });
  await page.locator('.fw-operations-quality-row input[name="qualityDate"]').fill('2027-02-01');
  await page.locator('.fw-operations-quality-row input[name="qualityName"]').fill('Dimensional inspection');
  await page.locator('.fw-operations-quality-row select[name="qualityResult"]').selectOption('pass');
  await page.locator('.fw-operations-quality-row input[name="qualityInspected"]').fill('50');
  await page.locator('.fw-operations-quality-row input[name="qualityDefects"]').fill('2');
  await page.locator('#fwOperations button').filter({ hasText: 'Add shift handover' }).click();
  await page.locator('.fw-operations-handover input[name="handoverDate"]').fill('2027-02-01');
  await page.locator('.fw-operations-handover input[name="handoverShift"]').fill('A to B');
  await page.locator('.fw-operations-handover input[name="handoverTo"]').fill('Night lead');
  await page.locator('.fw-operations-handover input[name="handoverSummary"]').fill('Order on plan; tooling checked.');
  if (!(await page.locator('#fwOperations .fw-kpis').getByText('90%', { exact: true }).isVisible())) throw new Error('Production first-pass yield did not render');

  await page.locator('#fwOperationsData button').filter({ hasText: 'Add material stock record' }).click();
  await page.locator('.fw-operations-material input[name="sku"]').fill('AL-1');
  await page.locator('.fw-operations-material input[name="name"]').fill('Aluminium');
  await page.locator('.fw-operations-material input[name="unit"]').fill('kg');
  await page.locator('.fw-operations-material input[name="onHand"]').fill('120');
  await page.locator('.fw-operations-material input[name="allocated"]').fill('20');
  await page.locator('.fw-operations-material input[name="reorderPoint"]').fill('25');
  await page.locator('.fw-operations-material input[name="asOf"]').fill('2027-02-01');
  await page.locator('#fwOperationsData button').filter({ hasText: 'Add work-centre capacity' }).click();
  await page.locator('.fw-operations-capacity input[name="name"]').fill('CNC-01');
  await page.locator('.fw-operations-capacity input[name="unitsPerHour"]').fill('10');
  await page.locator('.fw-operations-capacity input[name="hoursPerDay"]').fill('8');
  await page.locator('.fw-operations-capacity input[name="availabilityPercent"]').fill('85');
  const importCsv = async (type, source, filename, content) => {
    await page.locator('#fwOperationsData select[name="importType"]').selectOption(type);
    await page.locator('#fwOperationsData input[name="importSource"]').fill(source);
    await page.locator('#fwOperationsData input[name="importFile"]').fill(filename);
    await page.locator('#fwOperationsData textarea[name="csv"]').fill(content);
    await page.locator('#fwOperationsData button').filter({ hasText: 'Preview CSV' }).click();
    await page.locator('#fwOperationsData button').filter({ hasText: 'Import validated rows' }).click();
  };
  await importCsv('execution','MES','actuals.csv','external_id,order_name,date,shift,work_centre,good_quantity,scrap_quantity,run_hours,downtime_minutes\nMES-1002,PO-1002-LEGACY,2027-02-01,A,CNC-01,10,0,1,0');
  await importCsv('wip','MES','wip.csv','external_id,order_name,operation,work_centre,quantity,unit,as_of\nMES-WIP-1,PO-1002-LEGACY,CNC machining,CNC-01,10,units,2027-02-01');
  await importCsv('orders','ERP','orders.csv','external_id,order_name,product,quantity,unit,status\nERP-1002,PO-1002,Actuator B,50,units,planned');
  await page.locator('.fw-operations-reconcile select').first().selectOption({ label: 'PO-1002' });
  // Reconciliation re-renders the list after each match, so the next unmatched record becomes the first row.
  await page.locator('.fw-operations-reconcile select').first().selectOption({ label: 'PO-1002' });
  await importCsv('materials','ERP','stock.csv','external_id,sku,name,unit,on_hand,allocated,reorder_point,as_of\nERP-STK-1,AL-1,Aluminium,kg,100,20,10,2027-02-01');
  const addIdentity = async (type, id, name) => {
    await page.locator('#fwIntegrations button').filter({ hasText: 'Add canonical identity' }).click();
    const row = page.locator('#fwIntegrations .fw-repeat-list').nth(0).locator('.fw-repeat-row').last();
    await row.locator('select').selectOption(type);
    await row.locator('input[name="canonicalId"]').fill(id);
    await row.locator('input[name="name"]').fill(name);
    await row.getByRole('button', { name: 'Add canonical identity' }).click();
  };
  const addMapping = async (type, externalId, canonicalId) => {
    await page.locator('#fwIntegrations button').filter({ hasText: 'Add source mapping' }).click();
    const row = page.locator('#fwIntegrations .fw-repeat-list').nth(1).locator('.fw-repeat-row').last();
    await row.locator('select').selectOption(type);
    await row.locator('input[name="sourceSystem"]').fill('Edge Gateway');
    await row.locator('input[name="externalId"]').fill(externalId);
    await row.locator('input[name="canonicalId"]').fill(canonicalId);
    await row.getByRole('button', { name: 'Add source mapping' }).click();
  };
  await addIdentity('asset', 'asset-robot-01', 'Robot 01');
  await addIdentity('work_centre', 'wc-cnc-01', 'CNC-01');
  await addIdentity('production_order', 'order-1002', 'PO-1002');
  await addMapping('asset', 'robot-01', 'asset-robot-01');
  await addMapping('work_centre', 'cell-01', 'wc-cnc-01');
  await addMapping('production_order', 'PO-1002', 'order-1002');
  await page.locator('#fwIntegrations button').filter({ hasText: 'Register read-only connector' }).click();
  const connectorRow = page.locator('#fwIntegrations .fw-repeat-list').nth(2).locator('.fw-repeat-row').last();
  await connectorRow.locator('input[name="name"]').fill('Edge Gateway');
  await connectorRow.locator('select[name="connectorType"]').selectOption('equipment_gateway');
  await connectorRow.getByRole('button', { name: 'Register read-only connector' }).click();
  await page.locator('#fwIntegrations select[name="syncSource"]').selectOption({ label: 'Edge Gateway' });
  await page.locator('#fwIntegrations select[name="syncEntityType"]').selectOption('asset');
  await page.locator('#fwIntegrations textarea').nth(0).fill('[{"externalId":"robot-01","state":"running"}]');
  await page.locator('#fwIntegrations button').filter({ hasText: 'Preview source batch' }).click();
  await page.locator('#fwIntegrations button').filter({ hasText: 'Record read-only sync batch' }).click();
  await page.locator('#fwIntegrations textarea').nth(1).fill('[{"eventId":"evt-1001","sourceSystem":"Edge Gateway","eventType":"production_count","occurredAt":"2027-02-01T10:15:00Z","externalAssetId":"robot-01","externalWorkCentreId":"cell-01","externalOrderId":"PO-1002","quantity":12,"unit":"units","qualityDisposition":"good"}]');
  await page.locator('#fwIntegrations button').filter({ hasText: 'Preview equipment events' }).click();
  await page.locator('#fwIntegrations button').filter({ hasText: 'Add events to review queue' }).click();
  const eventRow = page.locator('#fwIntegrations .fw-operations-event').last();
  await eventRow.locator('select').nth(0).selectOption('imp-orders-ERP-ERP-1002');
  await eventRow.locator('select').nth(1).selectOption('wc-cnc-01');
  await eventRow.locator('input[placeholder="Approver name"]').fill('Shift supervisor');
  await eventRow.getByRole('button', { name: 'Approve production actual' }).click();
  if (!(await eventRow.getByText('Production actual created').isVisible())) throw new Error('Approved equipment event did not generate a production actual');

  await page.locator('#fwAddAssumption').click();
  await page.locator('[data-assumption-row] input[name="assumptionSubject"]').fill('Available production hours');
  await page.locator('[data-assumption-row] input[name="assumptionValue"]').fill('160');
  await page.locator('[data-assumption-row] input[name="assumptionUnit"]').fill('hours/month');
  await page.locator('#fwCalculate').click();
  if (!(await page.locator('#fwDesignResult .fw-kpis').isVisible())) throw new Error('Capacity calculation summary did not render');
  if (!(await page.locator('.fw-material-total').isVisible())) throw new Error('Material requirement summary did not render');
  if (!(await page.locator('#fwEquipmentResult').getByText('EUR 45,000', { exact: true }).isVisible())) throw new Error('Equipment CapEx estimate did not render');
  await page.locator('#fwProfile button[type="submit"]').click();
  await page.waitForFunction(() => {
    const message = document.querySelector('#fwMessage');
    return message && (message.textContent.includes('version 2') || message.classList.contains('bad'));
  });
  const saveMessage = await page.locator('#fwMessage').textContent();
  if (!saveMessage.includes('version 2')) throw new Error('Factory profile save was rejected: ' + saveMessage);
  if (!created || !saved) throw new Error('Create or save RPC was not called');
  if (saved.product?.name !== 'Electric actuator' || saved.processSteps?.[0]?.name !== 'CNC machining'
      || saved.assumptions?.[0]?.subject !== 'Available production hours'
      || saved.operatingCalendar?.availabilityPercent !== 85
      || saved.product?.bom?.[0]?.name !== 'Aluminium'
      || saved.product?.bom?.[0]?.unitCost !== 4.5
      || saved.product?.equipmentOptions?.[0]?.name !== 'CNC production centre'
      || saved.product?.equipmentOptions?.[0]?.preferred !== true
      || saved.site?.layout?.footprint?.width !== 40
      || saved.site?.layout?.zones?.[0]?.name !== 'CNC cell'
      || saved.site?.layout?.infrastructure?.[0]?.value !== 45
      || saved.site?.utilities?.requirements?.[0]?.value !== 30
      || saved.site?.utilities?.electrical?.supplyVoltageV !== 400
      || saved.site?.procurement?.items?.[0]?.name !== 'CNC production centre'
      || saved.site?.procurement?.items?.[0]?.offers?.[0]?.supplier !== 'Example Machine Supplier'
      || saved.site?.procurement?.items?.[0]?.offers?.[0]?.preferred !== true
      || saved.site?.project?.packages?.[0]?.name !== 'Equipment installation'
      || saved.site?.project?.packages?.[0]?.status !== 'accepted'
      || saved.site?.project?.commissioningChecks?.[0]?.evidence !== 'TEST-001'
      || saved.site?.project?.milestones?.[0]?.status !== 'achieved'
      || saved.site?.readiness?.gates?.[0]?.evidence !== 'OPS-READY-01'
      || saved.site?.readiness?.trials?.[0]?.goodQuantity !== 90
      || saved.site?.readiness?.rampPlan?.[0]?.targetOutput !== 500
      || saved.site?.operations?.orders?.[0]?.name !== 'PO-1001'
      || saved.site?.operations?.schedule?.[0]?.workCentre !== 'CNC-01'
      || saved.site?.operations?.execution?.[0]?.goodQuantity !== 90
      || saved.site?.operations?.qualityChecks?.[0]?.checkName !== 'Dimensional inspection'
      || saved.site?.operations?.shiftHandovers?.[0]?.handoverTo !== 'Night lead'
      || saved.site?.operations?.materials?.[0]?.sku !== 'AL-1'
      || saved.site?.operations?.materials?.[0]?.source?.externalId !== 'ERP-STK-1'
      || saved.site?.operations?.workCentreCapacity?.[0]?.name !== 'CNC-01'
      || saved.site?.operations?.orders?.some(x => x.name === 'PO-1002' && x.source?.externalId === 'ERP-1002') !== true
      || saved.site?.operations?.execution?.some(x => x.source?.externalId === 'MES-1002' && x.reconciliationStatus === 'matched') !== true
      || saved.site?.operations?.wip?.some(x => x.source?.externalId === 'MES-WIP-1' && x.reconciliationStatus === 'matched') !== true
      || saved.site?.operations?.integrations?.identities?.length !== 3
      || saved.site?.operations?.integrations?.mappings?.length !== 3
      || saved.site?.operations?.integrations?.connectors?.[0]?.mode !== 'read_only'
      || saved.site?.operations?.integrations?.syncBatches?.length !== 1
      || saved.site?.operations?.integrations?.events?.[0]?.reviewStatus !== 'approved'
      || saved.site?.operations?.execution?.some(x => x.source?.eventId === 'evt-1001' && x.goodQuantity === 12) !== true
      || saved.site?.operations?.imports?.length !== 4) {
    throw new Error('Saved factory profile did not contain the edited product, process and assumption');
  }
  if (errors.length) throw new Error('Browser errors: ' + errors.join(' | '));
  console.log('Factory Workspace create → edit → save journey passed');
} finally {
  await context.close();
  await browser.close();
}
})().catch(error => { console.error(error); process.exitCode = 1; });
