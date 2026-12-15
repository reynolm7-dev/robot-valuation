import {validateCanonicalRegistry,validateReadOnlyConnector,previewConnectorBatch,previewEquipmentEvents,approveEquipmentEvent,eventToProductionActual} from './engine/factory-integrations.js';
const node=(tag,attrs={},value='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(value!=='')n.textContent=value;return n;};
const types=['organisation','site','line','work_centre','asset','product','material','production_order','operation'];
const connectorTypes=['erp','mes','equipment_gateway'];
const jsonValue=(value)=>{try{return JSON.stringify(value,null,2);}catch{return '[]';}};
export function mountFactoryIntegrations(root,profile,getOperations) {
 const form=root.querySelector('#fwProfile'),saved=profile.site?.operations?.integrations||{};
 const state={identities:[...(saved.identities||[])],mappings:[...(saved.mappings||[])],connectors:[...(saved.connectors||[])],syncBatches:[...(saved.syncBatches||[])],events:[...(saved.events||[])],generatedActuals:[...(saved.generatedActuals||[])]};
 const section=node('section',{class:'fw-section',id:'fwIntegrations'}),feedback=node('p',{class:'muted','aria-live':'polite'});
 const identityList=node('div',{class:'fw-repeat-list'}),mappingList=node('div',{class:'fw-repeat-list'}),connectorList=node('div',{class:'fw-repeat-list'}),eventList=node('div',{class:'fw-repeat-list'}),batchList=node('div',{class:'fw-repeat-list'});
 const add=(list,label,fields,defaults,onSave)=>{const card=node('article',{class:'fw-repeat-row','data-add-form':'true'});const controls={};fields.forEach(([key,title,type='text',options])=>{const l=node('label',{},title),input=options?node('select',{name:key}):node('input',{name:key,type});if(options)options.forEach(v=>input.append(node('option',{value:v},v.replaceAll('_',' '))));if(defaults?.[key])input.value=defaults[key];l.append(input);card.append(l);controls[key]=input;});const save=node('button',{type:'button',class:'secondary'},label);save.addEventListener('click',()=>{const value=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.value.trim()]));onSave(value);render();});card.append(save);list.append(card);};
 const render=()=>{
  {const addForm=identityList.querySelector('[data-add-form]');identityList.replaceChildren();if(addForm)identityList.append(addForm);}state.identities.forEach(x=>identityList.append(node('p',{class:'muted'},x.entityType+' · '+x.canonicalId+' · '+x.name+(x.unit?' · '+x.unit:''))));
  {const addForm=mappingList.querySelector('[data-add-form]');mappingList.replaceChildren();if(addForm)mappingList.append(addForm);}state.mappings.forEach(x=>mappingList.append(node('p',{class:'muted'},x.entityType+' · '+x.sourceSystem+':'+x.externalId+' → '+x.canonicalId)));
  {const addForm=connectorList.querySelector('[data-add-form]');connectorList.replaceChildren();if(addForm)connectorList.append(addForm);}state.connectors.forEach(x=>connectorList.append(node('p',{class:'muted'},x.name+' · '+x.connectorType+' · READ ONLY · '+x.status+(x.endpoint?' · '+x.endpoint:''))));
  if(typeof syncSource!=='undefined'){syncSource.replaceChildren();state.connectors.forEach(x=>syncSource.append(node('option',{value:x.id},x.name)));}
  batchList.replaceChildren();state.syncBatches.forEach(x=>batchList.append(node('p',{class:'muted'},x.connectorName+' · '+x.entityType+' · '+x.accepted+' matched · '+x.unmatched+' unmatched · '+(x.duplicates||0)+' duplicates suppressed · '+x.receivedAt)));
  eventList.replaceChildren();
  state.events.forEach(e=>{
   const row=node('article',{class:'fw-repeat-row fw-operations-event'});
   row.append(node('p',{},e.eventType+' · '+e.sourceSystem+':'+e.eventId+' · '+e.externalAssetId+' · '+e.occurredAt+' · '+e.reviewStatus+' · '+e.mappingStatus));
   if(e.reviewStatus==='pending_review'){
    const operations=getOperations();
    const orderLabel=node('label',{},'Production order record'),order=node('select',{}),wcLabel=node('label',{},'Operational work centre'),wc=node('select',{});
    order.append(node('option',{value:''},'Select production order'));wc.append(node('option',{value:''},'Select work centre'));
    (operations.orders||[]).forEach(x=>order.append(node('option',{value:x.id},x.name+' · '+x.id)));
    state.identities.filter(x=>x.entityType==='work_centre').forEach(x=>wc.append(node('option',{value:x.canonicalId},x.name+' · '+x.canonicalId)));
    order.value=e.review?.orderId||'';wc.value=e.review?.canonicalWorkCentreId||e.canonicalWorkCentreId||'';
    orderLabel.append(order);wcLabel.append(wc);row.append(orderLabel,wcLabel);
    const approver=node('input',{placeholder:'Approver name'}),approve=node('button',{type:'button'},'Approve production actual');
    const canApprove=()=>e.mappingStatus==='matched'&&!!e.canonicalOrderId&&!!wc.value&&!!order.value&&['production_count','cycle_completed'].includes(e.eventType)&&Number.isFinite(e.quantity)&&e.quantity>0;
    approve.disabled=!canApprove();
    wc.addEventListener('change',()=>{approve.disabled=!canApprove();});
    order.addEventListener('change',()=>{approve.disabled=!canApprove();});
    approve.addEventListener('click',()=>{
     try{const selectedWorkCentre=state.identities.find(x=>x.entityType==='work_centre'&&x.canonicalId===wc.value);
      const approved=approveEquipmentEvent(e,{approvedBy:approver.value,approvedAt:new Date().toISOString(),orderId:order.value,workCentreId:selectedWorkCentre?.name,canonicalWorkCentreId:wc.value});
      const actual=eventToProductionActual(approved),ops=getOperations();
      if(ops.execution.some(x=>x.id===actual.id))throw new Error('This event has already generated a production actual.');
      state.events=state.events.map(x=>x.id===e.id?approved:x);
      state.events.find(x=>x.id===e.id).reviewStatus='approved';
      state.events.find(x=>x.id===e.id).generatedActualId=actual.id;
      state.generatedActuals=state.generatedActuals||[];state.generatedActuals.push(actual);
      feedback.textContent='Event approved. Its production actual will be saved with the factory workspace.';
      render();
     }catch(error){feedback.textContent=error.message;}
    });
    row.append(approver,approve);
   } else if(e.generatedActualId) row.append(node('p',{class:'muted'},'Production actual created: '+e.generatedActualId+' · approver '+e.review?.approvedBy));
   eventList.append(row);
  });
 };
 section.append(node('h2',{},'Canonical factory identifiers'),node('p',{class:'muted'},'Create stable Halberd IDs for sites, lines, work centres, assets, products, materials, production orders and operations. External ERP/MES identifiers map to these records; never match by display name alone.'));
 section.append(identityList);
 add(identityList,'Add canonical identity',[['entityType','Entity type','text',types],['canonicalId','Canonical ID'],['name','Display name'],['unit','Base unit (materials only)']],{},x=>{if(!x.canonicalId||!x.name)return feedback.textContent='Canonical ID and name are required.';state.identities.push({...x,canonicalId:x.canonicalId,createdAt:new Date().toISOString()});});
 section.append(node('h3',{},'External identifier mappings'),mappingList);
 add(mappingList,'Add source mapping',[['entityType','Entity type','text',types],['sourceSystem','Source system'],['externalId','External ID'],['canonicalId','Canonical ID']],{},x=>state.mappings.push({...x,createdAt:new Date().toISOString()}));
 section.append(node('h2',{},'Read-only ERP / MES / equipment connectors'),node('p',{class:'muted'},'Register a connector contract and preview source records. This phase deliberately does not call external endpoints or store credentials. Live adapters must execute server-side with customer-authorised secrets and GET/read-only scopes.'));
 section.append(connectorList);
 add(connectorList,'Register read-only connector',[['name','Connector name'],['connectorType','Connector type','text',connectorTypes],['endpoint','HTTPS endpoint (optional)']],{},x=>{const connector={...x,id:'conn-'+x.name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),mode:'read_only',status:'disconnected',createdAt:new Date().toISOString()};const v=validateReadOnlyConnector(connector);if(!v.valid){feedback.textContent=v.errors.join(' ');return;}state.connectors.push(connector);});
 const syncSource=node('select',{name:'syncSource'});state.connectors.forEach(x=>syncSource.append(node('option',{value:x.id},x.name)));
 const syncType=node('select',{name:'syncEntityType'});types.forEach(x=>syncType.append(node('option',{value:x},x.replaceAll('_',' '))));
 const syncJson=node('textarea',{rows:'5',placeholder:'Paste a JSON array of source records, each with externalId or id.'});
 const syncPreview=node('button',{type:'button',class:'secondary'},'Preview source batch');
 const syncApply=node('button',{type:'button'},'Record read-only sync batch');
 const syncResult=node('p',{class:'muted','aria-live':'polite'});
 let pendingSync=null;
 syncPreview.addEventListener('click',()=>{try{const connector=state.connectors.find(x=>x.id===syncSource.value);if(!connector)throw new Error('Register a connector first.');const records=JSON.parse(syncJson.value);if(!Array.isArray(records))throw new Error('Source payload must be a JSON array.');pendingSync=previewConnectorBatch({connector,entityType:syncType.value,records,registry:state});syncResult.textContent=pendingSync.errors.join(' ')||('Preview: '+pendingSync.accepted.length+' matched, '+pendingSync.unmatched.length+' awaiting identity mapping, '+pendingSync.duplicates.length+' duplicates suppressed.');}catch(e){pendingSync=null;syncResult.textContent=e.message;}});
 syncApply.addEventListener('click',()=>{if(!pendingSync?.valid){syncResult.textContent='Run a valid preview before recording the sync.';return;}const connector=state.connectors.find(x=>x.id===syncSource.value);state.syncBatches.push({id:'sync-'+Date.now(),connectorId:connector.id,connectorName:connector.name,entityType:syncType.value,accepted:pendingSync.accepted.length,unmatched:pendingSync.unmatched.length,duplicates:pendingSync.duplicates.length,records:pendingSync.accepted.concat(pendingSync.unmatched),receivedAt:new Date().toISOString(),mode:'read_only'});syncResult.textContent='Read-only batch recorded in staging. No source records were changed.';pendingSync=null;render();});
 section.append(node('h3',{},'Source batch preview'),syncSource,syncType,syncJson,syncPreview,syncApply,syncResult,batchList);
 section.append(node('h2',{},'Equipment event ingestion & review'),node('p',{class:'muted'},'Normalise equipment events, suppress duplicate event IDs, resolve asset identities and require human approval before any event can create a production actual. Events never issue machine commands.'));
 const eventJson=node('textarea',{rows:'7',placeholder:'[{"eventId":"evt-1001","sourceSystem":"Edge gateway","eventType":"production_count","occurredAt":"2027-02-01T10:15:00Z","externalAssetId":"robot-01","externalWorkCentreId":"cell-01","externalOrderId":"PO-1002","quantity":12,"unit":"units","qualityDisposition":"good"}]'});
 const eventPreview=node('button',{type:'button',class:'secondary'},'Preview equipment events'),eventApply=node('button',{type:'button'},'Add events to review queue'),eventFeedback=node('p',{class:'muted','aria-live':'polite'});
 let pendingEvents=null;
 eventPreview.addEventListener('click',()=>{try{const payload=JSON.parse(eventJson.value);if(!Array.isArray(payload))throw new Error('Events must be a JSON array.');pendingEvents=previewEquipmentEvents({events:payload,registry:state,existingEvents:state.events});eventFeedback.textContent=pendingEvents.errors.join(' ')||('Preview: '+pendingEvents.events.length+' events, '+pendingEvents.duplicates.length+' duplicates suppressed, '+pendingEvents.unmatched.length+' assets unmatched.');}catch(e){pendingEvents=null;eventFeedback.textContent=e.message;}});
 eventApply.addEventListener('click',()=>{if(!pendingEvents?.valid){eventFeedback.textContent='Run a valid event preview first.';return;}state.events.push(...pendingEvents.events);eventFeedback.textContent='Events added as pending review; no production actuals have been posted.';pendingEvents=null;render();});
 section.append(eventJson,eventPreview,eventApply,eventFeedback,eventList,feedback);
 root.querySelector('#fwProfile').append(section);
 const read=()=>{const ops=getOperations();const generated=state.generatedActuals||[];return {...ops,integrations:{...state,generatedActuals:generated},execution:[...ops.execution.filter(x=>!generated.some(y=>y.id===x.id)),...generated]};};
 const validate=()=>{const registry=validateCanonicalRegistry(state);const errors=[...registry.errors];state.connectors.forEach(c=>errors.push(...validateReadOnlyConnector(c).errors));if(state.events.some(e=>e.reviewStatus==='approved'&&!e.generatedActualId))errors.push('Every approved production event must retain its generated production actual reference.');return {valid:errors.length===0,errors};};
 render();
 return {read,validate};
}
