import {calculateMaterialPosition,calculateScheduleAndCapacity,previewOperationsImport,applyOperationsImport} from './engine/factory-operations-data.js';
const node=(tag,attrs={},value='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(value!=='')n.textContent=value;return n;};
const uid=()=>globalThis.crypto?.randomUUID?.()||'data-'+Date.now()+'-'+Math.random().toString(16).slice(2);
const field=(name,label,value='',type='text')=>{const l=node('label',{},label),i=node('input',{name,type});if(value!==''&&value!=null)i.value=value;l.append(i);return l;};
const val=(root,name)=>root.querySelector('[name="'+name+'"]')?.value?.trim()||'';
const num=(root,name)=>val(root,name)===''?0:Number(val(root,name));
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export function mountFactoryOperationsData(root,profile,getBase,getBom=()=>profile.product?.bom||[]) {
 root.querySelectorAll('#fwOperationsData').forEach(existing=>existing.remove());
 const form=root.querySelector('#fwProfile'),saved=profile.site?.operations||{},host=node('div',{id:'fwOperationsData'}),section=node('section',{class:'fw-section'});
 let imported={orders:[],execution:[],materials:[],wip:[],imports:[...(saved.imports||[])]},pending=null;
 const materials=node('div',{class:'fw-repeat-list'}),wip=node('div',{class:'fw-repeat-list'}),capacity=node('div',{class:'fw-repeat-list'}),result=node('div',{class:'fw-operations-data-result','aria-live':'polite'});
 const remove=card=>{const b=node('button',{type:'button',class:'secondary'},'Remove');b.addEventListener('click',()=>{card.remove();render();});return b;};
 const addMaterial=(x={})=>{const c=node('article',{class:'fw-repeat-row fw-operations-material','data-material':'','data-id':x.id||uid()});if(x.source)c.dataset.source=JSON.stringify(x.source);
 c.append(field('sku','SKU',x.sku||''),field('name','Material',x.name||''),field('unit','Unit',x.unit||''),field('onHand','On hand',x.onHand??'','number'),field('allocated','Allocated',x.allocated??'','number'),field('reorderPoint','Reorder point',x.reorderPoint??'','number'),field('asOf','Snapshot date',x.asOf||'','date'),field('location','Location',x.location||''),remove(c));materials.append(c);};
 const orderOptions=()=>[...new Map([...getBase().orders,...imported.orders].map(x=>[x.id,{id:x.id,name:x.name}])).values()];
 const addWip=(x={})=>{const c=node('article',{class:'fw-repeat-row fw-operations-wip','data-wip':'','data-id':x.id||uid()});if(x.source)c.dataset.source=JSON.stringify(x.source);if(x.reconciliationStatus)c.dataset.reconciliationStatus=x.reconciliationStatus;if(x.orderName)c.dataset.orderName=x.orderName;const l=node('label',{},'Production order'),s=node('select',{name:'orderId'});s.append(node('option',{value:''},'Choose order'));orderOptions().forEach(o=>s.append(node('option',{value:o.id},o.name)));s.value=x.orderId||'';l.append(s);
 c.append(l,field('operation','Current operation',x.operation||''),field('workCentre','Work centre',x.workCentre||''),field('quantity','WIP quantity',x.quantity??'','number'),field('unit','Unit',x.unit||'units'),field('asOf','As-of date',x.asOf||'','date'),field('sourceRef','Source / reference',x.sourceRef||''),remove(c));wip.append(c);};
 const addCapacity=(x={})=>{const c=node('article',{class:'fw-repeat-row fw-operations-capacity','data-capacity':'','data-id':x.id||uid()});if(x.provenance)c.dataset.provenance=JSON.stringify(x.provenance);
 c.append(field('name','Work centre',x.name||''),field('unitsPerHour','Rated units / hour',x.unitsPerHour??'','number'),field('hoursPerDay','Available hours / day',x.hoursPerDay??'','number'),field('availabilityPercent','Availability %',x.availabilityPercent??'','number'),field('source','Evidence / source',x.source||''),remove(c));capacity.append(c);};
 (saved.materials||[]).forEach(addMaterial);(saved.wip||[]).forEach(addWip);(saved.workCentreCapacity||[]).forEach(addCapacity);
 const addButton=(label,fn)=>{const b=node('button',{type:'button',class:'secondary'},label);b.addEventListener('click',()=>{fn();render();});section.append(b);};
 section.append(node('h2',{},'Material availability & work-in-progress'),node('p',{class:'muted'},'Use dated inventory snapshots and record WIP by order and operation. Available stock is on-hand less allocated stock; WIP is not counted as usable inventory.'),materials);addButton('Add material stock record',()=>addMaterial());
 section.append(wip);addButton('Add WIP record',()=>addWip());
 section.append(node('h2',{},'Planned vs actual & work-centre capacity'),node('p',{class:'muted'},'Schedule variance is matched by production order and work centre. Capacity uses the rate, hours and availability you enter.'),capacity);addButton('Add work-centre capacity',()=>addCapacity());
 section.append(node('h2',{},'ERP / MES / CSV import'),node('p',{class:'muted'},'Paste a CSV export, preview validation and duplicates, then import explicitly. This is a file/export workflow, not a live ERP or MES connector.'));
 const type=node('select',{name:'importType'});[['orders','Production orders'],['execution','Production actuals'],['materials','Material snapshots'],['wip','Work-in-progress']].forEach(([v,l])=>type.append(node('option',{value:v},l)));
 const source=field('importSource','Source system','CSV'),file=field('importFile','File / export name','pasted.csv'),upload=node('input',{type:'file',accept:'.csv,text/csv'}),csv=node('textarea',{name:'csv',rows:'7',placeholder:'external_id,order_name,product,quantity,unit,status\nERP-001,PO-1002,Actuator B,250,units,planned'});
 upload.addEventListener('change',async()=>{const selected=upload.files?.[0];if(selected){csv.value=await selected.text();file.querySelector('input').value=selected.name;}});
 const feedback=node('div',{class:'fw-import-feedback','aria-live':'polite'}),preview=node('button',{type:'button',class:'secondary'},'Preview CSV'),apply=node('button',{type:'button'},'Import validated rows');apply.disabled=true;
 preview.addEventListener('click',()=>{pending=previewOperationsImport({csv:csv.value,type:type.value,sourceSystem:val(section,'importSource'),fileName:val(section,'importFile'),existing:{...getBase(),...read(),orders:[...getBase().orders,...imported.orders],execution:[...getBase().execution,...imported.execution]}});feedback.replaceChildren();apply.disabled=!pending.valid||!pending.accepted.length;
 feedback.append(node('p',{class:pending.valid?'muted':'fw-message bad'},pending.valid?pending.accepted.length+' valid rows; '+pending.duplicates.length+' duplicate rows will be skipped.':'Import preview has validation errors.'));
 [...pending.errors,...pending.duplicates.map(x=>'Row '+x.rowNumber+': '+x.reason)].forEach(x=>feedback.append(node('p',{class:'muted'},x)));
 });
 apply.addEventListener('click',()=>{if(!pending?.valid)return;try{const base=getBase(),combined={...base,...read(),orders:[...base.orders,...imported.orders],execution:[...base.execution,...imported.execution]};
 const applied=applyOperationsImport(combined,pending,type.value);
 imported.orders=applied.orders.filter(x=>x.source?.externalId);
 imported.execution=applied.execution.filter(x=>x.source?.externalId);
 imported.materials=applied.materials;
 imported.wip=applied.wip.filter(x=>x.source?.externalId);
 imported.imports=applied.imports;pending=null;apply.disabled=true;feedback.textContent='Import staged. Save the factory profile to persist records and the audit trail.';render();}catch(e){feedback.textContent=e.message;}});
 section.append(type,source,file,upload,csv,preview,apply,feedback,node('h2',{},'Material, schedule & capacity analysis'),result);
 host.append(section);form.insertBefore(host,form.querySelector('.fw-savebar'));
 const read=()=>({
  orders:[...getBase().orders.filter(x=>!imported.orders.some(y=>y.id===x.id)),...imported.orders],execution:[...getBase().execution.filter(x=>!imported.execution.some(y=>y.id===x.id)),...imported.execution],materials:[...materials.querySelectorAll('[data-material]')].map(c=>({id:c.dataset.id,sku:val(c,'sku'),name:val(c,'name'),unit:val(c,'unit'),onHand:num(c,'onHand'),allocated:num(c,'allocated'),reorderPoint:num(c,'reorderPoint'),asOf:val(c,'asOf'),location:val(c,'location')||null,source:c.dataset.source?JSON.parse(c.dataset.source):{recordOrigin:'manual'},recordOrigin:c.dataset.source?(JSON.parse(c.dataset.source).recordOrigin||'imported'):'manual'})).filter(x=>x.sku||x.name).filter(x=>!imported.materials.some(y=>y.sku===x.sku)).concat(imported.materials),
  wip:[...wip.querySelectorAll('[data-wip]')].map(c=>({id:c.dataset.id,orderId:val(c,'orderId'),operation:val(c,'operation'),workCentre:val(c,'workCentre'),quantity:num(c,'quantity'),unit:val(c,'unit'),asOf:val(c,'asOf'),sourceRef:val(c,'sourceRef')||null,source:c.dataset.source?JSON.parse(c.dataset.source):{recordOrigin:'manual'},reconciliationStatus:val(c,'orderId')?(c.dataset.reconciliationStatus==='unmatched'?'matched':c.dataset.reconciliationStatus):c.dataset.reconciliationStatus||undefined,orderName:c.dataset.orderName||undefined,recordOrigin:c.dataset.source?(JSON.parse(c.dataset.source).recordOrigin||'imported'):'manual'})).filter(x=>x.orderId||x.operation||x.quantity).filter(x=>!imported.wip.some(y=>y.id===x.id)).concat(imported.wip),
  workCentreCapacity:[...capacity.querySelectorAll('[data-capacity]')].map(c=>({id:c.dataset.id,name:val(c,'name'),unitsPerHour:num(c,'unitsPerHour'),hoursPerDay:num(c,'hoursPerDay'),availabilityPercent:num(c,'availabilityPercent'),source:val(c,'source')||null,provenance:c.dataset.provenance?JSON.parse(c.dataset.provenance):{recordOrigin:'manual'},recordOrigin:c.dataset.provenance?(JSON.parse(c.dataset.provenance).recordOrigin||'imported'):'manual'})).filter(x=>x.name),
  imports:imported.imports
 });
 const validate=()=>{const d=read(),errors=[],skus=new Set(),centres=new Set();d.materials.forEach((x,i)=>{if(!x.sku||!x.name||!x.unit||!validDate(x.asOf))errors.push('Complete material SKU, name, unit and valid snapshot date.');if(skus.has(x.sku))errors.push('Material SKUs must be unique in the current inventory snapshot.');skus.add(x.sku);if(!Number.isFinite(x.onHand)||x.onHand<0||x.allocated<0||x.allocated>x.onHand||x.reorderPoint<0)errors.push('Material quantities must be non-negative and allocated cannot exceed on-hand.');});d.wip.forEach(x=>{if((!x.orderId&&!(x.reconciliationStatus==='unmatched'&&x.source?.externalId))||!x.operation||!x.workCentre||!x.unit||!validDate(x.asOf)||x.quantity<=0)errors.push('Complete each WIP order, operation, work centre, quantity, unit and as-of date, or retain an explicitly unmatched imported row.');});d.workCentreCapacity.forEach(x=>{if(centres.has(x.name))errors.push('Work-centre capacity names must be unique.');centres.add(x.name);if(!x.name||x.unitsPerHour<=0||x.hoursPerDay<=0||x.availabilityPercent<0||x.availabilityPercent>100)errors.push('Capacity needs a work centre, positive rate/hours and availability between 0 and 100%.');});return {valid:!errors.length,errors};};
 const render=()=>{result.replaceChildren();const d={...getBase(),...read()},bom=getBom()||profile.product?.bom||[];
 const m=calculateMaterialPosition({materials:d.materials,orders:d.orders,wip:d.wip,bom});
 const p=calculateScheduleAndCapacity({schedule:d.schedule,execution:d.execution,workCentreCapacity:d.workCentreCapacity});
 result.append(node('p',{class:'muted'},m.summary.materialCount+' components · '+m.summary.shortageCount+' known shortages · '+m.summary.missingSnapshotCount+' missing stock snapshots · '+m.summary.unitMismatchCount+' unit mismatches · '+m.summary.wipRecordCount+' WIP records'));
 m.positions.forEach(x=>result.append(node('p',{class:'muted'},x.sku+' · '+(x.snapshotMissing?'stock snapshot missing':x.available+' '+x.unit+' available')+' / '+(x.required===null?'requirement unavailable':x.required+' '+x.unit+' required')+' · '+(x.snapshotMissing?'availability unknown':x.shortfall?x.shortfall+' short':'covered')+(x.unitMismatch?' · unit mismatch': '')+(x.belowReorder?' · below reorder point':'')+(x.asOf?' · as of '+x.asOf:''))));
 p.variances.forEach(x=>result.append(node('p',{class:'muted'},x.operation+' · '+x.actualQuantity+' / '+x.plannedQuantity+' planned quantity · variance '+x.quantityVariance+(x.startVarianceDays===null?'':' · start '+(x.startVarianceDays>0?'+':'')+x.startVarianceDays+' days')+(x.finishVarianceDays===null?'':' · finish '+(x.finishVarianceDays>0?'+':'')+x.finishVarianceDays+' days')+(x.durationVarianceDays===null?'':' · duration '+(x.durationVarianceDays>0?'+':'')+x.durationVarianceDays+' days')+(x.lateDays===null?'':' · '+x.lateDays+' days late'))));
 p.loads.forEach(x=>result.append(node('p',{class:'muted'},x.name+' · '+(x.loadPercent===null?'capacity unknown':x.loadPercent+'% planned load')+(x.constrained?' · constraint warning':''))));
 d.wip.forEach(x=>result.append(node('p',{class:'muted'},'WIP · '+(x.orderName||orderOptions().find(o=>o.id===x.orderId)?.name||'Unmatched order')+' · '+x.operation+' / '+x.workCentre+' · '+x.quantity+' '+x.unit+(x.asOf?' · '+x.asOf:''))));
 result.append(node('p',{class:'muted'},'Import batches: '+d.imports.length+' · unmatched imported execution/WIP: '+(d.execution.filter(x=>x.reconciliationStatus==='unmatched').length+d.wip.filter(x=>x.reconciliationStatus==='unmatched').length)));
 const reconcileList=[...imported.execution.filter(x=>!x.orderId&&x.reconciliationStatus==='unmatched').map(x=>({type:'execution',record:x})),...imported.wip.filter(x=>!x.orderId&&x.reconciliationStatus==='unmatched').map(x=>({type:'wip',record:x}))];
 if(reconcileList.length){
  result.append(node('h3',{},'Imported records awaiting order reconciliation'));
  reconcileList.forEach(({type,record})=>{
   const row=node('div',{class:'fw-repeat-row fw-operations-reconcile'});
   const reference=record.orderName||'Unmatched order reference';
   row.append(node('p',{},type.toUpperCase()+' · '+reference+' · '+(record.source?.sourceSystem||'Unknown source')+' · '+(record.source?.externalId||'')));
   const label=node('label',{},'Match to production order'),choice=node('select',{});
   choice.append(node('option',{value:''},'Keep unmatched'));
   orderOptions().forEach(order=>choice.append(node('option',{value:order.id},order.name)));
   choice.value=record.orderId||'';
   choice.addEventListener('change',()=>{
    record.orderId=choice.value||null;
    record.reconciliationStatus=record.orderId?'matched':'unmatched';
    render();
   });
   label.append(choice);row.append(label);result.append(row);
  });
 }
 [...m.warnings,...p.warnings].forEach(w=>result.append(node('p',{class:'muted'},w)));
 };
 form.addEventListener('input',render);form.addEventListener('change',render);
 render();
 return {read,validate};
}
