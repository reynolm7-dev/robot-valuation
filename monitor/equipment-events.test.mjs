import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeEquipmentEvent, classifyEventSequence, evaluateEventClock,
  resolveEquipmentEventReferences, deriveCycleProductionActual,
  calculateCounterDelta, deriveCounterProductionActual
} from '../integrations/equipment-events.mjs';
import { mapExternalIdentifier, synchronizeCanonicalEntities } from '../site/app/engine/factory-identity.js';

const device = { id:'device-1', workspaceId:'workspace-1', assetCanonicalId:'asset-cnc-1', sourceSystem:'MES' };
const baseEvent = {
  eventId:'evt-100', sequence:10, occurredAt:'2026-12-15T10:00:00Z',
  clockSyncStatus:'synced', clockOffsetMs:0, eventType:'cycle_completed',
  orderExternalId:'WO-1', workCentreExternalId:'WC-1', operationExternalId:'OP-1',
  goodQuantity:500, scrapQuantity:20, unit:'g', cycleDurationMs:42000
};
const profile = {
  id:'factory-1', name:'Factory',
  product:{name:'Bracket',bom:[]},
  processSteps:[{id:'op-1',name:'Machining'}],
  site:{
    assets:[{id:'asset-1',name:'CNC robot'}],
    operations:{orders:[{id:'order-1',name:'WO-1'}],workCentreCapacity:[{name:'WC-1'}]}
  }
};
function mappedRegistry(){
  let n=0;
  let registry=synchronizeCanonicalEntities({},profile,()=> 'id-'+(++n));
  const mappings=[
    ['production_order','WO-1',registry.entities.find(x=>x.entityType==='production_order').canonicalId],
    ['work_centre','WC-1',registry.entities.find(x=>x.entityType==='work_centre').canonicalId],
    ['operation','OP-1',registry.entities.find(x=>x.entityType==='operation').canonicalId]
  ];
  for(const [entityType,externalId,canonicalId] of mappings){
    registry=mapExternalIdentifier(registry,{entityType,sourceSystem:'MES',externalId,canonicalId}).registry;
  }
  return registry;
}
const registry=mappedRegistry();
const asset=registry.entities.find(x=>x.entityType==='asset');

test('normalizes a valid cycle-completed event with device identity supplied by registration',()=>{
  const result=normalizeEquipmentEvent(baseEvent,{...device,assetCanonicalId:asset.canonicalId});
  assert.equal(result.valid,true);
  assert.equal(result.event.deviceId,'device-1');
  assert.equal(result.event.assetCanonicalId,asset.canonicalId);
  assert.equal(result.event.goodQuantity,500);
  assert.equal(result.event.eventType,'cycle_completed');
});

test('rejects invalid IDs, sequence, timestamps, quantities and unsupported event types',()=>{
  assert.equal(normalizeEquipmentEvent({...baseEvent,eventId:'',sequence:0},device).valid,false);
  assert.equal(normalizeEquipmentEvent({...baseEvent,occurredAt:'not-a-date'},device).valid,false);
  assert.equal(normalizeEquipmentEvent({...baseEvent,goodQuantity:-1},device).valid,false);
  assert.equal(normalizeEquipmentEvent({...baseEvent,eventType:'machine-control'},device).valid,false);
  assert.equal(normalizeEquipmentEvent(baseEvent,{...device,assetCanonicalId:''}).valid,false);
});

test('classifies contiguous, first, gap, stale and invalid sequence numbers',()=>{
  assert.equal(classifyEventSequence(1,null).status,'in_order');
  assert.equal(classifyEventSequence(11,10).status,'in_order');
  assert.equal(classifyEventSequence(13,10).status,'gap');
  assert.equal(classifyEventSequence(9,10).status,'out_of_order');
  assert.equal(classifyEventSequence(0,10).status,'invalid');
});

test('requires a synchronised clock and rejects stale or far-future events',()=>{
  const event={occurredAt:'2026-12-15T10:00:00Z',clockSyncStatus:'synced',clockOffsetMs:0};
  assert.equal(evaluateEventClock(event,'2026-12-15T10:00:02Z').status,'good');
  assert.equal(evaluateEventClock({...event,clockSyncStatus:'unknown'},'2026-12-15T10:00:02Z').status,'unsynced');
  assert.equal(evaluateEventClock({...event,clockOffsetMs:9000},'2026-12-15T10:00:02Z').status,'unsynced');
  assert.equal(evaluateEventClock(event,'2026-12-24T10:00:02Z').status,'stale');
  assert.equal(evaluateEventClock(event,'2026-12-15T09:50:02Z').status,'future');
});

test('resolves asset, order, work-centre and operation only through canonical mappings',()=>{
  const normalized=normalizeEquipmentEvent(baseEvent,{...device,assetCanonicalId:asset.canonicalId}).event;
  const resolved=resolveEquipmentEventReferences(normalized,registry);
  assert.equal(resolved.status,'matched');
  assert.ok(resolved.references.orderCanonicalId);
  assert.ok(resolved.references.workCentreCanonicalId);
  assert.ok(resolved.references.operationCanonicalId);
  assert.equal(resolveEquipmentEventReferences({...normalized,orderExternalId:'WO-UNKNOWN'},registry).status,'unmatched');
  assert.equal(resolveEquipmentEventReferences({...normalized,assetCanonicalId:'asset-unknown'},registry).status,'unmatched');
});

test('derives a verified cycle actual only after sequence, clock, mapping and unit gates pass',()=>{
  const normalized=normalizeEquipmentEvent(baseEvent,{...device,assetCanonicalId:asset.canonicalId}).event;
  const resolved=resolveEquipmentEventReferences(normalized,registry);
  const result=deriveCycleProductionActual(normalized,{
    sequenceStatus:'in_order',clockStatus:'good',referenceStatus:resolved.status,
    references:resolved.references,canonicalUnit:'kg',verifiedAt:'2026-12-15T10:00:03Z'
  });
  assert.equal(result.status,'verified');
  assert.equal(result.actual.goodQuantity,0.5);
  assert.equal(result.actual.scrapQuantity,0.02);
  assert.equal(result.actual.unit,'kg');
  assert.equal(deriveCycleProductionActual(normalized,{sequenceStatus:'gap'}).status,'pending_sequence');
  assert.equal(deriveCycleProductionActual(normalized,{clockStatus:'unsynced'}).status,'pending_clock');
  assert.equal(deriveCycleProductionActual(normalized,{referenceStatus:'unmatched'}).status,'pending_mapping');
  assert.equal(deriveCycleProductionActual(normalized,{canonicalUnit:'widgets'}).status,'pending_unit');
});

test('does not turn machine state, alarms or quality results into production quantities',()=>{
  const state=normalizeEquipmentEvent({eventId:'evt-state',sequence:11,occurredAt:baseEvent.occurredAt,clockSyncStatus:'synced',clockOffsetMs:0,eventType:'machine_state',state:'running'}, {...device,assetCanonicalId:asset.canonicalId}).event;
  assert.equal(deriveCycleProductionActual(state).status,'not_production_event');
});

test('counter deltas require a baseline and detect resets, epoch changes and no change',()=>{
  assert.equal(calculateCounterDelta(null,{value:10,epoch:'A'}).status,'baseline_required');
  assert.equal(calculateCounterDelta({value:10,epoch:'A'},{value:15,epoch:'A'}).delta,5);
  assert.equal(calculateCounterDelta({value:15,epoch:'A'},{value:3,epoch:'A'}).status,'counter_reset');
  assert.equal(calculateCounterDelta({value:15,epoch:'A'},{value:20,epoch:'B'}).status,'counter_reset');
  assert.equal(calculateCounterDelta({value:15,epoch:'A'},{value:15,epoch:'A'}).status,'no_change');
});

test('derives counter actuals only from a valid positive delta',()=>{
  const raw={eventId:'evt-counter',sequence:11,occurredAt:baseEvent.occurredAt,clockSyncStatus:'synced',clockOffsetMs:0,eventType:'production_counter',
    orderExternalId:'WO-1',workCentreExternalId:'WC-1',operationExternalId:'OP-1',counterName:'good_total',counterType:'good',
    counterValue:125,counterEpoch:'A',unit:'each'};
  const event=normalizeEquipmentEvent(raw,{...device,assetCanonicalId:asset.canonicalId}).event;
  const resolved=resolveEquipmentEventReferences(event,registry);
  const result=deriveCounterProductionActual(event,{
    previousCounter:{value:100,epoch:'A'},sequenceStatus:'in_order',clockStatus:'good',
    referenceStatus:resolved.status,references:resolved.references,canonicalUnit:'units'
  });
  assert.equal(result.status,'verified');
  assert.equal(result.actual.goodQuantity,25);
  assert.equal(result.actual.scrapQuantity,0);
  assert.equal(deriveCounterProductionActual(event,{previousCounter:null}).status,'baseline_required');
});
