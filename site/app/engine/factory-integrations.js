const list=value=>Array.isArray(value)?value:[];
const clean=value=>String(value??'').trim();
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&!Number.isNaN(Date.parse(value));
const ENTITY_TYPES=['organisation','site','line','work_centre','asset','product','material','production_order','operation'];
const EVENT_TYPES=['production_count','cycle_completed','downtime_started','downtime_ended','machine_state','alarm'];
const CONNECTOR_TYPES=['erp','mes','equipment_gateway'];
const safeId=value=>clean(value).toLowerCase().replace(/[^a-z0-9._:-]+/g,'-').replace(/^-|-$/g,'').slice(0,120);
const stableHash=value=>{
 let hash=14695981039346656037n;
 for(const char of String(value)){hash^=BigInt(char.codePointAt(0));hash=BigInt.asUintN(64,hash*1099511628211n);}
 return hash.toString(16).padStart(16,'0');
};

export function validateCanonicalRegistry(input={}) {
 const errors=[],seen=new Set();
 list(input.identities).forEach((x,i)=>{
  if(!ENTITY_TYPES.includes(x.entityType))errors.push('Identity '+(i+1)+': unsupported entity type.');
  if(!clean(x.canonicalId)||!safeId(x.canonicalId))errors.push('Identity '+(i+1)+': canonical ID is required.');
  if(!clean(x.name))errors.push('Identity '+(i+1)+': display name is required.');
  const key=x.entityType+':'+clean(x.canonicalId);
  if(seen.has(key))errors.push('Canonical IDs must be unique within an entity type.');
  seen.add(key);
  if(!clean(x.unit)&&x.entityType==='material')errors.push('Material identities require a base unit.');
 });
 const external=new Set();
 list(input.mappings).forEach((x,i)=>{
  if(!ENTITY_TYPES.includes(x.entityType)||!clean(x.canonicalId)||!clean(x.sourceSystem)||!clean(x.externalId))errors.push('Mapping '+(i+1)+': entity type, canonical ID, source system and external ID are required.');
  const key=[x.entityType,clean(x.sourceSystem).toLowerCase(),clean(x.externalId)].join(':');
  if(external.has(key))errors.push('An external identifier can map to only one canonical identity per source and entity type.');
  external.add(key);
  if(!seen.has(x.entityType+':'+clean(x.canonicalId)))errors.push('Mapping '+(i+1)+': canonical identity does not exist.');
 });
 return {valid:errors.length===0,errors};
}
export function resolveCanonicalIdentity(input={},reference={}) {
 const source=clean(reference.sourceSystem).toLowerCase(),external=clean(reference.externalId),type=reference.entityType;
 const mapping=list(input.mappings).find(x=>x.entityType===type&&clean(x.sourceSystem).toLowerCase()===source&&clean(x.externalId)===external);
 if(!mapping)return {status:'unmatched',canonicalId:null,reason:'No explicit source-to-canonical mapping exists.'};
 const identity=list(input.identities).find(x=>x.entityType===type&&x.canonicalId===mapping.canonicalId);
 if(!identity)return {status:'invalid_mapping',canonicalId:null,reason:'Mapping points to a missing canonical identity.'};
 return {status:'matched',canonicalId:identity.canonicalId,identity};
}
export function validateReadOnlyConnector(connector={}) {
 const errors=[];
 if(!clean(connector.id)||!clean(connector.name))errors.push('Connector ID and name are required.');
 if(!CONNECTOR_TYPES.includes(connector.connectorType))errors.push('Connector type must be ERP, MES or equipment gateway.');
 if(connector.mode!=='read_only')errors.push('Only read-only connectors are supported.');
 if(connector.status&&!['draft','disconnected','connected','paused','error'].includes(connector.status))errors.push('Unsupported connector status.');
 if(connector.endpoint){try{const u=new URL(connector.endpoint);if(u.protocol!=='https:')errors.push('Connector endpoints must use HTTPS.');if(u.username||u.password||u.search||u.hash)errors.push('Do not embed credentials, query tokens or fragments in connector endpoints.');}catch{errors.push('Connector endpoint must be a valid HTTPS URL.');}}
 const forbidden=Object.keys(connector).filter(k=>/password|secret|token|api.?key|credential/i.test(k));
 if(forbidden.length)errors.push('Do not store credentials or secrets in the factory profile; use a server-side secret store.');
 return {valid:errors.length===0,errors};
}
const SECRET_FIELD=/(password|secret|token|api.?key|credential|authorization|cookie|private.?key|bearer)/i;
const sanitizeRecord=(value,depth=0)=>{if(depth>8)return '[truncated]';if(Array.isArray(value))return value.slice(0,100).map(v=>sanitizeRecord(v,depth+1));if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!SECRET_FIELD.test(k)).slice(0,100).map(([k,v])=>[k,sanitizeRecord(v,depth+1)]));if(typeof value==='string')return value.slice(0,2000);return value;};
export function previewConnectorBatch({connector,entityType,records=[],registry={}}={}) {
 const config=validateReadOnlyConnector(connector),errors=[...config.errors],accepted=[],unmatched=[],duplicates=[];
 const previouslySeen=new Set(list(registry.syncBatches).filter(x=>x.connectorId===connector?.id&&x.entityType===entityType).flatMap(x=>list(x.records).map(r=>clean(r.externalId))));
 if(!ENTITY_TYPES.includes(entityType))errors.push('Choose a supported canonical entity type.');
 const seen=new Set();
 list(records).slice(0,5000).forEach((record,index)=>{
  const externalId=clean(record.externalId??record.external_id??record.id);
  if(!externalId){errors.push('Record '+(index+1)+': external ID is required.');return;}
  if(seen.has(externalId)||previouslySeen.has(externalId)){duplicates.push({externalId,reason:'External ID already staged for this connector and entity type.'});return;}
  seen.add(externalId);
  const resolution=resolveCanonicalIdentity(registry,{entityType,sourceSystem:connector?.name,externalId});
  const item={externalId,sourceSystem:clean(connector?.name),entityType,canonicalId:resolution.canonicalId,record:sanitizeRecord(record),resolution:resolution.status};
  (resolution.status==='matched'?accepted:unmatched).push(item);
 });
 if(records.length>5000)errors.push('Connector batch exceeds the 5,000-record preview limit.');
 return {valid:errors.length===0,errors,accepted,unmatched,duplicates,readOnly:true,requiresExplicitSync:true};
}
export function validateEquipmentEvents(input={}) {
 const errors=[],seen=new Set();
 list(input.events).forEach((e,i)=>{
  if(!clean(e.eventId)||!clean(e.sourceSystem))errors.push('Event '+(i+1)+': event ID and source system are required.');
  const key=clean(e.sourceSystem)+':'+clean(e.eventId);
  if(seen.has(key))errors.push('Duplicate event identity within the batch.');
  seen.add(key);
  if(!EVENT_TYPES.includes(e.eventType))errors.push('Event '+(i+1)+': unsupported event type.');
  if(!validDate(e.occurredAt))errors.push('Event '+(i+1)+': valid event timestamp is required.');
  if(!clean(e.externalAssetId))errors.push('Event '+(i+1)+': external asset ID is required.');
  if(e.quantity!==undefined&&(!Number.isFinite(Number(e.quantity))||Number(e.quantity)<0))errors.push('Event '+(i+1)+': quantity must be non-negative.');
  if(['production_count','cycle_completed'].includes(e.eventType)&&(!Number.isFinite(Number(e.quantity))||Number(e.quantity)<=0||!clean(e.unit)||!['good','scrap'].includes(e.qualityDisposition)))errors.push('Event '+(i+1)+': production events require a positive quantity, unit and good/scrap disposition.');
  if(e.durationSeconds!==undefined&&(!Number.isFinite(Number(e.durationSeconds))||Number(e.durationSeconds)<0))errors.push('Event '+(i+1)+': duration must be non-negative.');
 });
 return {valid:errors.length===0,errors};
}
export function previewEquipmentEvents({events=[],connector,registry={},existingEvents=[]}={}) {
 const normalized=[],duplicates=[],unmatched=[],errors=[];
 const base={events:[]};
 list(events).slice(0,5000).forEach((raw,index)=>{
  const event={eventId:clean(raw.eventId??raw.event_id??raw.id),sourceSystem:clean(raw.sourceSystem??connector?.name),
   eventType:clean(raw.eventType??raw.event_type),occurredAt:clean(raw.occurredAt??raw.occurred_at??raw.timestamp),
   externalAssetId:clean(raw.externalAssetId??raw.external_asset_id??raw.assetId),externalWorkCentreId:clean(raw.externalWorkCentreId??raw.external_work_centre_id),
   externalOrderId:clean(raw.externalOrderId??raw.external_order_id),externalOperationId:clean(raw.externalOperationId??raw.external_operation_id),
   quantity:raw.quantity===undefined?undefined:Number(raw.quantity),unit:clean(raw.unit),qualityDisposition:clean(raw.qualityDisposition??raw.quality_disposition),durationSeconds:raw.durationSeconds===undefined&&raw.duration_seconds===undefined?undefined:Number(raw.durationSeconds??raw.duration_seconds),
   state:clean(raw.state),reason:clean(raw.reason),evidenceRef:clean(raw.evidenceRef??raw.evidence_ref)};
  const result=validateEquipmentEvents({events:[event]});
  if(!result.valid){errors.push(...result.errors.map(x=>'Row '+(index+1)+': '+x));return;}
  const key=event.sourceSystem+':'+event.eventId;
  if(list(existingEvents).some(x=>x.idempotencyKey===key)||normalized.some(x=>x.idempotencyKey===key)){duplicates.push({eventId:event.eventId,sourceSystem:event.sourceSystem,reason:'Event already received; duplicate suppressed.'});return;}
  const asset=resolveCanonicalIdentity(registry,{entityType:'asset',sourceSystem:event.sourceSystem,externalId:event.externalAssetId});
  const wc=event.externalWorkCentreId?resolveCanonicalIdentity(registry,{entityType:'work_centre',sourceSystem:event.sourceSystem,externalId:event.externalWorkCentreId}):null;
  const order=event.externalOrderId?resolveCanonicalIdentity(registry,{entityType:'production_order',sourceSystem:event.sourceSystem,externalId:event.externalOrderId}):null;
  const operation=event.externalOperationId?resolveCanonicalIdentity(registry,{entityType:'operation',sourceSystem:event.sourceSystem,externalId:event.externalOperationId}):null;
  const item={id:'evt-'+stableHash(key),idempotencyKey:key,...event,canonicalAssetId:asset.canonicalId,canonicalWorkCentreId:wc?.canonicalId||null,canonicalOrderId:order?.canonicalId||null,canonicalOperationId:operation?.canonicalId||null,
   mappingStatus:asset.status==='matched'?'matched':'unmatched',reviewStatus:'pending_review',receivedAt:new Date().toISOString(),evidence:{sourceSystem:event.sourceSystem,eventId:event.eventId,evidenceRef:event.evidenceRef||null}};
  normalized.push(item);
  if(item.mappingStatus!=='matched')unmatched.push(item.id);
 });
 const validity=validateEquipmentEvents({events:normalized});
 return {valid:errors.length===0&&validity.valid,errors:[...errors,...validity.errors],events:normalized,duplicates,unmatched,readOnly:true};
}
export function approveEquipmentEvent(event,{approvedBy,approvedAt,workCentreId,canonicalWorkCentreId,orderId,operationId}={}) {
 if(!event||event.reviewStatus!=='pending_review')throw new Error('Only pending events can be reviewed.');
 if(!clean(approvedBy)||!validDate(approvedAt))throw new Error('Approver and valid approval timestamp are required.');
 if(event.mappingStatus!=='matched'||!event.canonicalAssetId)throw new Error('Map the equipment asset before approving its event.');
 if(event.eventType!=='production_count'&&event.eventType!=='cycle_completed')throw new Error('This event type cannot create a production actual.');
 if(!Number.isFinite(event.quantity)||event.quantity<=0||!clean(event.unit))throw new Error('A positive quantity and unit are required for a production actual.');
 if(!clean(workCentreId)||!clean(canonicalWorkCentreId||event.canonicalWorkCentreId))throw new Error('Map the event to a canonical work centre before approval.');
 if(!clean(event.canonicalOrderId))throw new Error('Map the event to a canonical production order before approval.');
 if(!clean(orderId))throw new Error('Reconcile the event to a canonical production order before approval.');
 return {...event,reviewStatus:'approved',review:{approvedBy:clean(approvedBy),approvedAt,workCentreId:workCentreId||null,orderId:orderId||null,canonicalWorkCentreId:canonicalWorkCentreId||event.canonicalWorkCentreId,canonicalOrderId:event.canonicalOrderId,operationId:operationId||event.canonicalOperationId}};
}
export function eventToProductionActual(event) {
 if(!event||event.reviewStatus!=='approved'||!event.review?.approvedBy)throw new Error('Only human-approved equipment events can become production actuals.');
 if(!['production_count','cycle_completed'].includes(event.eventType))throw new Error('Event type is not a production quantity event.');
 return {id:'event-actual-'+stableHash(event.idempotencyKey),canonicalAssetId:event.canonicalAssetId,canonicalWorkCentreId:event.review.canonicalWorkCentreId,canonicalOrderId:event.review.canonicalOrderId,canonicalOperationId:event.review.operationId||event.canonicalOperationId||null,orderId:event.review.orderId,operation:event.review.operationId||null,workCentre:event.review.workCentreId,date:event.occurredAt.slice(0,10),shift:'equipment_event',goodQuantity:event.qualityDisposition==='good'?event.quantity:0,scrapQuantity:event.qualityDisposition==='scrap'?event.quantity:0,runHours:0,downtimeMinutes:0,unit:event.unit,recordOrigin:'equipment_event',reconciliationStatus:'matched',source:{sourceSystem:event.sourceSystem,externalId:event.eventId,recordOrigin:'equipment_event',eventId:event.eventId,eventRecordId:event.id,canonicalAssetId:event.canonicalAssetId,canonicalWorkCentreId:event.review.canonicalWorkCentreId,canonicalOrderId:event.review.canonicalOrderId,canonicalOperationId:event.review.operationId||event.canonicalOperationId||null,approvedBy:event.review.approvedBy,approvedAt:event.review.approvedAt}};
}
