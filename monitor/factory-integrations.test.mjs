import test from 'node:test';
import assert from 'node:assert/strict';
import {validateCanonicalRegistry,resolveCanonicalIdentity,validateReadOnlyConnector,previewConnectorBatch,previewEquipmentEvents,approveEquipmentEvent,eventToProductionActual} from '../site/app/engine/factory-integrations.js';

const registry={identities:[
 {entityType:'asset',canonicalId:'asset-robot-01',name:'Robot 01'},
 {entityType:'work_centre',canonicalId:'wc-cnc-01',name:'CNC cell'},
 {entityType:'production_order',canonicalId:'order-1002',name:'PO-1002'},
 {entityType:'operation',canonicalId:'op-load',name:'Machine tending'}
],mappings:[
 {entityType:'asset',canonicalId:'asset-robot-01',sourceSystem:'Edge',externalId:'robot-01'},
 {entityType:'work_centre',canonicalId:'wc-cnc-01',sourceSystem:'Edge',externalId:'cell-01'},
 {entityType:'production_order',canonicalId:'order-1002',sourceSystem:'Edge',externalId:'PO-1002'},
 {entityType:'operation',canonicalId:'op-load',sourceSystem:'Edge',externalId:'load'}
]};
test('canonical registry validates identities and source mappings',()=>{
 assert.equal(validateCanonicalRegistry(registry).valid,true);
 assert.equal(resolveCanonicalIdentity(registry,{entityType:'asset',sourceSystem:'Edge',externalId:'robot-01'}).canonicalId,'asset-robot-01');
 assert.equal(resolveCanonicalIdentity(registry,{entityType:'asset',sourceSystem:'Other',externalId:'robot-01'}).status,'unmatched');
});
test('rejects duplicate canonical IDs and conflicting external mappings',()=>{
 const r=validateCanonicalRegistry({identities:[{entityType:'asset',canonicalId:'a',name:'A'},{entityType:'asset',canonicalId:'a',name:'B'}],mappings:[
  {entityType:'asset',canonicalId:'a',sourceSystem:'ERP',externalId:'1'},
  {entityType:'asset',canonicalId:'a',sourceSystem:'ERP',externalId:'1'}
 ]});
 assert.equal(r.valid,false);
 assert.ok(r.errors.some(x=>x.includes('unique')));
 assert.ok(r.errors.some(x=>x.includes('only one canonical identity')));
});
test('read-only connector validation rejects write mode, HTTP and embedded credentials',()=>{
 assert.equal(validateReadOnlyConnector({id:'c',name:'ERP',connectorType:'erp',mode:'read_only',endpoint:'https://erp.example/api'}).valid,true);
 assert.equal(validateReadOnlyConnector({id:'c',name:'ERP',connectorType:'erp',mode:'write'}).valid,false);
 assert.equal(validateReadOnlyConnector({id:'c',name:'ERP',connectorType:'erp',mode:'read_only',endpoint:'http://erp.example'}).valid,false);
 assert.equal(validateReadOnlyConnector({id:'c',name:'ERP',connectorType:'erp',mode:'read_only',apiKey:'secret'}).valid,false);
 assert.equal(validateReadOnlyConnector({id:'c',name:'ERP',connectorType:'erp',mode:'read_only',endpoint:'https://user:pass@erp.example/api?token=secret'}).valid,false);
});
test('connector batch separates matched and unmatched records without changing source',()=>{
 const connector={id:'c',name:'Edge',connectorType:'equipment_gateway',mode:'read_only',status:'disconnected'};
 const p=previewConnectorBatch({connector,entityType:'asset',registry,records:[{externalId:'robot-01',state:'running',apiKey:'do-not-save'},{externalId:'robot-02',state:'idle'}]});
 assert.equal(p.valid,true);assert.equal(p.readOnly,true);
 assert.equal(p.accepted.length,1);assert.equal(p.unmatched.length,1);
 assert.equal(p.accepted[0].record.apiKey,undefined);
 const secretPayload={externalId:'robot-01',headers:{authorization:'Bearer abc',cookie:'session=abc'},auth:{privateKey:'private',clientSecret:'secret'},safe:'retained'};
 const scrubbed=previewConnectorBatch({connector,entityType:'asset',registry,records:[secretPayload]}).accepted[0].record;
 assert.deepEqual(scrubbed,{externalId:'robot-01',headers:{},auth:{},safe:'retained'});
 let nested={value:'leaf'};for(let i=0;i<12;i++)nested={child:nested};
 const bounded=previewConnectorBatch({connector,entityType:'asset',registry,records:[{externalId:'robot-01',nested}]}).accepted[0].record;
 assert.equal(bounded.nested.child.child.child.child.child.child.child.child,'[truncated]');
});
test('equipment event preview normalises IDs and suppresses duplicate deliveries',()=>{
 const events=[{eventId:'evt-1',sourceSystem:'Edge',eventType:'production_count',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'robot-01',externalWorkCentreId:'cell-01',externalOrderId:'PO-1002',externalOperationId:'load',quantity:12,unit:'units',qualityDisposition:'good'}];
 const p=previewEquipmentEvents({events,registry});
 assert.equal(p.valid,true);assert.equal(p.events[0].canonicalAssetId,'asset-robot-01');
 const again=previewEquipmentEvents({events,registry,existingEvents:p.events});
 assert.equal(again.events.length,0);assert.equal(again.duplicates.length,1);
});
test('unmapped assets remain pending and cannot be approved',()=>{
 const p=previewEquipmentEvents({events:[{eventId:'evt-2',sourceSystem:'Edge',eventType:'production_count',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'unknown',quantity:3,unit:'units',qualityDisposition:'good'}],registry});
 assert.equal(p.events[0].mappingStatus,'unmatched');
 assert.throws(()=>approveEquipmentEvent(p.events[0],{approvedBy:'Operator',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'wc-cnc-01'}),/Map the equipment asset/);
});
test('only human-approved production events can become production actuals',()=>{
 const p=previewEquipmentEvents({events:[{eventId:'evt-3',sourceSystem:'Edge',eventType:'production_count',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'robot-01',externalWorkCentreId:'cell-01',externalOrderId:'PO-1002',quantity:12,unit:'units',qualityDisposition:'good'}],registry});
 assert.throws(()=>eventToProductionActual(p.events[0]),/Only human-approved/);
 const approved=approveEquipmentEvent(p.events[0],{approvedBy:'Shift supervisor',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'CNC-01',canonicalWorkCentreId:'wc-cnc-01'});
 const actual=eventToProductionActual(approved);
 assert.equal(actual.orderId,'order-1002');assert.equal(actual.workCentre,'CNC-01');
 assert.equal(actual.goodQuantity,12);assert.equal(actual.scrapQuantity,0);assert.equal(actual.recordOrigin,'equipment_event');
 assert.equal(actual.source.approvedBy,'Shift supervisor');
 assert.equal(actual.source.eventId,'evt-3');
 assert.equal(actual.source.eventRecordId,p.events[0].id);
 assert.equal(actual.canonicalAssetId,'asset-robot-01');
 assert.equal(actual.canonicalWorkCentreId,'wc-cnc-01');
 assert.equal(actual.canonicalOrderId,'order-1002');
});
test('alarms and machine-state events cannot create production actuals',()=>{
 const p=previewEquipmentEvents({events:[{eventId:'evt-4',sourceSystem:'Edge',eventType:'alarm',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'robot-01'}],registry});
 assert.throws(()=>approveEquipmentEvent(p.events[0],{approvedBy:'Operator',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'wc-cnc-01'}),/cannot create a production actual/);
});

test('scrap-count equipment events become scrap actuals, never good output',()=>{
 const p=previewEquipmentEvents({events:[{eventId:'evt-scrap',sourceSystem:'Edge',eventType:'production_count',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'robot-01',externalWorkCentreId:'cell-01',externalOrderId:'PO-1002',quantity:2,unit:'units',qualityDisposition:'scrap'}],registry});
 const approved=approveEquipmentEvent(p.events[0],{approvedBy:'Shift supervisor',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'CNC-01'});
 const actual=eventToProductionActual(approved);
 assert.equal(actual.goodQuantity,0);assert.equal(actual.scrapQuantity,2);
});
test('connector batches suppress external IDs already staged in prior batches',()=>{
 const connector={id:'erp',name:'ERP',connectorType:'erp',mode:'read_only'};
 const stagedRegistry={...registry,syncBatches:[{connectorId:'erp',entityType:'asset',records:[{externalId:'robot-01'}]}]};
 const p=previewConnectorBatch({connector,entityType:'asset',records:[{externalId:'robot-01'}],registry:stagedRegistry});
 assert.equal(p.accepted.length,0);assert.equal(p.duplicates.length,1);
});

test('event and generated-actual IDs remain distinct when source labels normalise identically',()=>{
 const events=['a b','a-b'].map(sourceSystem=>({eventId:'same',sourceSystem,eventType:'production_count',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'robot-01',externalWorkCentreId:'cell-01',externalOrderId:'PO-1002',quantity:1,unit:'units',qualityDisposition:'good'}));
 const mappedRegistry={...registry,mappings:[...registry.mappings,...['a b','a-b'].flatMap(sourceSystem=>[
  {entityType:'asset',canonicalId:'asset-robot-01',sourceSystem,externalId:'robot-01'},
  {entityType:'work_centre',canonicalId:'wc-cnc-01',sourceSystem,externalId:'cell-01'},
  {entityType:'production_order',canonicalId:'order-1002',sourceSystem,externalId:'PO-1002'}
 ])]};
 const p=previewEquipmentEvents({events,registry:mappedRegistry});
 assert.equal(p.events.length,2);
 assert.notEqual(p.events[0].id,p.events[1].id);
 const actuals=p.events.map(e=>eventToProductionActual(approveEquipmentEvent(e,{approvedBy:'Supervisor',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'CNC-01',canonicalWorkCentreId:'wc-cnc-01'})));
 assert.notEqual(actuals[0].id,actuals[1].id);
});
test('equipment event approval requires canonical work-centre and order mapping',()=>{
 const p=previewEquipmentEvents({events:[{eventId:'evt-no-order-map',sourceSystem:'Edge',eventType:'production_count',occurredAt:'2027-02-01T10:15:00Z',externalAssetId:'robot-01',quantity:1,unit:'units',qualityDisposition:'good'}],registry});
 assert.throws(()=>approveEquipmentEvent(p.events[0],{approvedBy:'Supervisor',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'CNC-01'}),/canonical work centre/);
 assert.throws(()=>approveEquipmentEvent({...p.events[0],canonicalWorkCentreId:'wc-cnc-01'},{approvedBy:'Supervisor',approvedAt:'2027-02-01T10:16:00Z',orderId:'order-1002',workCentreId:'CNC-01',canonicalWorkCentreId:'wc-cnc-01'}),/canonical production order/);
});
