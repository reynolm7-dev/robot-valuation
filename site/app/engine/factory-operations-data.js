const rows = value => Array.isArray(value) ? value : [];
const finite = value => typeof value === 'number' && Number.isFinite(value);
const safe = value => String(value ?? '').trim();
const round = value => Math.round(value * 100) / 100;

export function parseOperationsCsv(source) {
  const text = String(source ?? '').replace(/^\uFEFF/, '');
  if(text.length>5000000)return {valid:false,errors:['CSV exceeds the 5 MB import limit.'],headers:[],rows:[]};
  const records = [];
  let row = [], cell = '', quoted = false;
  for (let i=0;i<text.length;i++) {
    const ch=text[i], next=text[i+1];
    if (quoted) {
      if (ch==='"' && next==='"') { cell+='"'; i++; }
      else if (ch==='"') quoted=false;
      else cell+=ch;
    } else if (ch==='"' && cell.length===0) quoted=true;
    else if (ch===',') { row.push(cell); cell=''; }
    else if (ch==='\n' || ch==='\r') {
      if (ch==='\r' && next==='\n') i++;
      row.push(cell); cell='';
      if (row.some(x=>safe(x))) records.push(row);
      row=[];
    } else cell+=ch;
  }
  if (quoted) return {valid:false,errors:['CSV contains an unclosed quoted field.'],headers:[],rows:[]};
  row.push(cell);
  if (row.some(x=>safe(x))) records.push(row);
  if (records.length>5001) return {valid:false,errors:['CSV exceeds the 5,000 data-row import limit.'],headers:[],rows:[]};
  if (records.length<2) return {valid:false,errors:['CSV needs a header row and at least one data row.'],headers:[],rows:[]};
  const headers=records[0].map(x=>safe(x).toLowerCase().replace(/\s+/g,'_'));
  if (headers.some(x=>!x)) return {valid:false,errors:['CSV header names cannot be blank.'],headers,rows:[]};
  if (new Set(headers).size!==headers.length) return {valid:false,errors:['CSV header names must be unique.'],headers,rows:[]};
  const parsed=records.slice(1).map((cells,index)=>{
    const obj={};
    headers.forEach((h,i)=>obj[h]=safe(cells[i]));
    return {rowNumber:index+2,values:obj};
  });
  const errors=records.slice(1).flatMap((cells,index)=>cells.length>headers.length?['Row '+(index+2)+' has more cells than the header.']:[]);
  return {valid:errors.length===0,errors,headers,rows:parsed};
}

const numeric=(value,label,row,errors,{required=true,minimum=0}={})=>{
  if (value==='' && !required) return null;
  const n=Number(value);
  if (!Number.isFinite(n) || (required && value==='') || n<minimum) errors.push('Row '+row+': '+label+' must be a number '+(minimum===0?'at least zero':'at least '+minimum)+'.');
  return Number.isFinite(n)?n:null;
};
const dateOk=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;

export function previewOperationsImport({csv,type,sourceSystem='CSV',fileName='pasted.csv',existing={}}={}) {
  const parsed=parseOperationsCsv(csv), errors=[...parsed.errors], accepted=[], duplicates=[];
  if (!parsed.valid) return {valid:false,errors,accepted,duplicates,headers:parsed.headers};
  const required={
    orders:['external_id','order_name','product','quantity','unit','status'],
    execution:['external_id','order_name','date','shift','work_centre','good_quantity','scrap_quantity','run_hours','downtime_minutes'],
    materials:['external_id','sku','name','unit','on_hand','allocated','reorder_point','as_of'],
    wip:['external_id','order_name','operation','work_centre','quantity','unit','as_of']
  }[type];
  if (!required) return {valid:false,errors:['Choose a supported import type.'],accepted,duplicates,headers:parsed.headers};
  required.forEach(h=>{if(!parsed.headers.includes(h))errors.push('Missing required CSV column: '+h);});
  const sourceKey=safe(sourceSystem)||'CSV';
  const existingExternal=new Set(rows(existing.imports).filter(x=>x.type===type&&x.sourceSystem===sourceKey).flatMap(x=>rows(x.records).map(r=>r.externalId).filter(Boolean)));
  const seen=new Set(),existingOrderNames=new Set(rows(existing.orders).map(x=>safe(x.name).toLowerCase()));
  for(const item of parsed.rows) {
    const v=item.values, row=item.rowNumber, externalId=safe(v.external_id);
    if(!externalId){errors.push('Row '+row+': external_id is required.');continue;}
    const key=type+':'+externalId;
    if(seen.has(key)||existingExternal.has(externalId)){duplicates.push({rowNumber:row,externalId,reason:'External ID already imported.'});continue;}
    seen.add(key);
    const record={externalId,sourceSystem:safe(sourceSystem)||'CSV',fileName:safe(fileName)||'pasted.csv',rowNumber:row};
    if(type==='orders'){
      const quantity=numeric(v.quantity,'quantity',row,errors,{minimum:Number.MIN_VALUE});
      if(!safe(v.order_name)||!safe(v.product)||!safe(v.unit))errors.push('Row '+row+': order_name, product and unit are required.');
      const normalizedOrder=safe(v.order_name).toLowerCase();if(existingOrderNames.has(normalizedOrder))errors.push('Row '+row+': order_name already exists; reconcile the existing order instead of importing a duplicate.');else existingOrderNames.add(normalizedOrder);
      const allowed=['draft','planned','released','in_progress','on_hold','completed','cancelled'];
      if(!allowed.includes(v.status))errors.push('Row '+row+': status is not a supported production-order status.');
      Object.assign(record,{id:'imp-'+type+'-'+sourceKey+'-'+externalId,name:v.order_name,product:v.product,quantity,unit:v.unit,status:v.status,externalId});
    } else if(type==='execution'){
      const good=numeric(v.good_quantity,'good_quantity',row,errors),scrap=numeric(v.scrap_quantity,'scrap_quantity',row,errors),
        hours=numeric(v.run_hours,'run_hours',row,errors),down=numeric(v.downtime_minutes,'downtime_minutes',row,errors);
      if(!safe(v.order_name)||!dateOk(v.date)||!safe(v.shift)||!safe(v.work_centre))errors.push('Row '+row+': order_name, valid date, shift and work_centre are required.');
      Object.assign(record,{id:'imp-'+type+'-'+sourceKey+'-'+externalId,orderName:v.order_name,date:v.date,shift:v.shift,workCentre:v.work_centre,operation:v.operation||undefined,goodQuantity:good,scrapQuantity:scrap,runHours:hours,downtimeMinutes:down,downtimeReason:v.downtime_reason||null});
    } else if(type==='materials'){
      const onHand=numeric(v.on_hand,'on_hand',row,errors),allocated=numeric(v.allocated,'allocated',row,errors),reorder=numeric(v.reorder_point,'reorder_point',row,errors);
      if(!safe(v.sku)||!safe(v.name)||!safe(v.unit)||!dateOk(v.as_of))errors.push('Row '+row+': sku, name, unit and valid as_of date are required.');
      if(allocated>onHand)errors.push('Row '+row+': allocated stock cannot exceed on-hand stock.');
      Object.assign(record,{id:'imp-'+type+'-'+sourceKey+'-'+externalId,sku:v.sku,name:v.name,unit:v.unit,onHand,allocated,reorderPoint:reorder,asOf:v.as_of,location:v.location||null});
    } else {
      const quantity=numeric(v.quantity,'quantity',row,errors,{minimum:Number.MIN_VALUE});
      if(!safe(v.order_name)||!safe(v.operation)||!safe(v.work_centre)||!safe(v.unit)||!dateOk(v.as_of))errors.push('Row '+row+': order_name, operation, work_centre, unit and valid as_of date are required.');
      Object.assign(record,{id:'imp-'+type+'-'+sourceKey+'-'+externalId,orderName:v.order_name,operation:v.operation,workCentre:v.work_centre,quantity,unit:v.unit,asOf:v.as_of});
    }
    accepted.push(record);
  }
  return {valid:errors.length===0,errors,accepted,duplicates,headers:parsed.headers};
}

export function applyOperationsImport(existing={},preview={},type='') {
  if(!preview.valid)throw new Error('Only a valid import preview can be applied.');
  const result={...existing,orders:[...rows(existing.orders)],execution:[...rows(existing.execution)],materials:[...rows(existing.materials)],wip:[...rows(existing.wip)],imports:[...rows(existing.imports)]};
  const importedAt=new Date().toISOString();
  const linkedOrders=new Map(result.orders.map(x=>[x.name,x.id]));
  const auditRecords=[];
  for(const item of preview.accepted){
    const {sourceSystem,fileName,rowNumber,externalId,...data}=item;
    auditRecords.push({type,externalId,sourceSystem,fileName,rowNumber,importedAt});
    if(type==='orders'){const order={...data,source:{recordOrigin:'imported',sourceSystem,fileName,rowNumber,externalId,importedAt}};result.orders.push(order);linkedOrders.set(order.name,order.id);}
    if(type==='execution'){
      const orderId=linkedOrders.get(data.orderName);
      result.execution.push({...data,orderId:orderId||null,source:{sourceSystem,fileName,rowNumber,externalId,importedAt},reconciliationStatus:orderId?'matched':'unmatched'});
    }
    if(type==='materials')result.materials=result.materials.filter(x=>x.sku!==data.sku).concat({...data,source:{sourceSystem,fileName,rowNumber,externalId,importedAt}});
    if(type==='wip'){
      const orderId=linkedOrders.get(data.orderName);
      result.wip.push({...data,orderId:orderId||null,source:{sourceSystem,fileName,rowNumber,externalId,importedAt},reconciliationStatus:orderId?'matched':'unmatched'});
    }
  }
  for (const record of result.execution) {
    if (!record.orderId && record.orderName && linkedOrders.has(record.orderName)) {
      record.orderId=linkedOrders.get(record.orderName); record.reconciliationStatus='matched';
    }
  }
  for (const record of result.wip) {
    if (!record.orderId && record.orderName && linkedOrders.has(record.orderName)) {
      record.orderId=linkedOrders.get(record.orderName); record.reconciliationStatus='matched';
    }
  }
  result.imports.push({id:'import-'+importedAt+'-'+result.imports.length,type,sourceSystem:preview.accepted[0]?.sourceSystem||'CSV',
    fileName:preview.accepted[0]?.fileName||'pasted.csv',importedAt,acceptedCount:preview.accepted.length,
    duplicateCount:preview.duplicates.length,records:auditRecords});
  return result;
}

export function calculateMaterialPosition(input={}) {
  const materials=rows(input.materials),orders=rows(input.orders),wip=rows(input.wip),bom=rows(input.bom),execution=rows(input.execution);
  const componentRows=bom.map(component=>({component,stock:materials.find(m=>(component.sku&&component.sku===m.sku)||(!component.sku&&component.name?.toLowerCase()===m.name?.toLowerCase()))}));
  const knownMaterialRows=materials.filter(m=>!componentRows.some(x=>x.stock?.sku===m.sku));
  const sources=[...componentRows,...knownMaterialRows.map(stock=>({component:null,stock}))];
  const positions=sources.map(({component,stock})=>{
    const required=component?orders.filter(o=>!['completed','cancelled'].includes(o.status)).reduce((sum,o)=>{
      const completed=execution.filter(x=>x.orderId===o.id).reduce((n,x)=>n+(x.goodQuantity||0)+(x.scrapQuantity||0),0);
      const remaining=o.status==='completed'?0:Math.max(0,o.quantity-completed);
      const scrapFactor=1+(Number(component.scrapPercent)||0)/100;
      return sum+component.quantityPer*remaining*scrapFactor;
    },0):0;
    const unitMismatch=!!(component&&stock&&component.unit!==stock.unit);
    const available=stock?stock.onHand-stock.allocated:null;
    return {sku:component?.sku||stock?.sku||'',name:component?.name||stock?.name||'',unit:component?.unit||stock?.unit||'',
      onHand:stock?.onHand??null,allocated:stock?.allocated??null,available,required:unitMismatch?null:round(required),
      shortfall:!stock||unitMismatch?null:Math.max(0,required-available),snapshotMissing:!stock,unitMismatch,
      asOf:stock?.asOf||null,reorderPoint:stock?.reorderPoint??null,belowReorder:!!stock&&available<=stock.reorderPoint};
  });
  const wipByUnit=[...new Set(wip.map(x=>x.unit).filter(Boolean))].map(unit=>({unit,quantity:wip.filter(x=>x.unit===unit).reduce((n,x)=>n+x.quantity,0)}));
  const availableByUnit=[...new Set(positions.filter(x=>x.available!==null).map(x=>x.unit))].map(unit=>({unit,quantity:positions.filter(x=>x.available!==null&&x.unit===unit).reduce((n,x)=>n+x.available,0)}));
  return {positions,summary:{materialCount:positions.length,shortageCount:positions.filter(x=>x.shortfall>0).length,
    missingSnapshotCount:positions.filter(x=>x.snapshotMissing).length,unitMismatchCount:positions.filter(x=>x.unitMismatch).length,
    availableByUnit,wipRecordCount:wip.length,wipByUnit},
    unmatchedWip:wip.filter(x=>!x.orderId).length,
    warnings:['Material requirements are indicative: each open order is compared with the supplied BOM and net of recorded good and scrap output; no inventory reservations or purchasing commitments are inferred.',
      'Missing stock snapshots and BOM/stock unit mismatches are shown as unknown rather than silently treated as zero.',
      'Available stock is on-hand minus allocated stock from the latest entered/imported snapshot; snapshot age and location must be checked.',
      'WIP quantities are separate production-stage records and are not added to available inventory.']};
}

export function calculateScheduleAndCapacity(input={}) {
  const schedule=rows(input.schedule),execution=rows(input.execution),capacity=rows(input.workCentreCapacity);
  const variances=schedule.map(s=>{
    const siblingSteps=schedule.filter(x=>x.orderId===s.orderId&&x.workCentre===s.workCentre);
    const actual=execution.filter(e=>e.orderId===s.orderId&&e.workCentre===s.workCentre&&(e.operation?e.operation===s.operation:siblingSteps.length===1));
    const actualQty=actual.reduce((n,e)=>n+(e.goodQuantity||0)+(e.scrapQuantity||0),0);
    const actualStart=actual.map(x=>x.date).sort()[0]||null, actualFinish=actual.map(x=>x.date).sort().at(-1)||null;
    const planned=Number(s.plannedQuantity)||0;
    const end=s.endDate;
    const today=new Date().toISOString().slice(0,10);
    const dayDifference=(actual,plannedDate)=>actual&&plannedDate?Math.round((Date.parse(actual+'T00:00:00Z')-Date.parse(plannedDate+'T00:00:00Z'))/86400000):null;
    const startVarianceDays=dayDifference(actualStart,s.startDate);
    const finishVarianceDays=dayDifference(actualFinish,end);
    const lateDays=finishVarianceDays!==null?Math.max(0,finishVarianceDays):(!actualFinish&&end&&today>end&&actualQty<planned?Math.round((Date.parse(today+'T00:00:00Z')-Date.parse(end+'T00:00:00Z'))/86400000):null);
    const plannedDurationDays=Math.max(1,Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(s.startDate+'T00:00:00Z'))/86400000)+1);
    const actualDurationDays=actualStart&&actualFinish?Math.max(1,Math.round((Date.parse(actualFinish+'T00:00:00Z')-Date.parse(actualStart+'T00:00:00Z'))/86400000)+1):null;
    return {id:s.id,orderId:s.orderId,operation:s.operation,workCentre:s.workCentre,plannedQuantity:planned,actualQuantity:actualQty,
      quantityVariance:round(actualQty-planned),quantityVariancePercent:planned>0?round((actualQty-planned)/planned*100):null,
      plannedStart:s.startDate,plannedFinish:end,actualStart,actualFinish,startVarianceDays,finishVarianceDays,
      durationVarianceDays:actualDurationDays===null?null:actualDurationDays-plannedDurationDays,lateDays};
  });
  const loads=capacity.map(c=>{
    const matching=schedule.filter(s=>s.workCentre===c.name&&!['completed','blocked'].includes(s.status));
    const scheduleDays=new Set();
    matching.forEach(s=>{const cursor=new Date(s.startDate+'T00:00:00Z'),end=new Date(s.endDate+'T00:00:00Z');while(cursor<=end){scheduleDays.add(cursor.toISOString().slice(0,10));cursor.setUTCDate(cursor.getUTCDate()+1);}});
    const available=round(scheduleDays.size*c.hoursPerDay*(c.availabilityPercent/100));
    const details=matching.map(s=>{
      const durationDays=Math.max(1,Math.floor((Date.parse(s.endDate+'T00:00:00Z')-Date.parse(s.startDate+'T00:00:00Z'))/86400000)+1);
      const requiredHours=c.unitsPerHour>0?s.plannedQuantity/c.unitsPerHour:null;
      const availableHours=durationDays*c.hoursPerDay*(c.availabilityPercent/100);
      return {scheduleId:s.id,orderId:s.orderId,operation:s.operation,requiredHours:requiredHours==null?null:round(requiredHours),availableHours:round(availableHours),
        loadPercent:requiredHours==null||availableHours<=0?null:round(requiredHours/availableHours*100)};
    });
    const required=details.reduce((n,x)=>n+(x.requiredHours||0),0);
    return {name:c.name,scheduleCount:matching.length,requiredHours:round(required),availableHours:round(available),
      loadPercent:available>0?round(required/available*100):null,overloadHours:round(Math.max(0,required-available)),
      constrained:matching.length>0&&(available===0||required>available),details};
  });
  return {variances,loads,summary:{scheduledOperations:schedule.length,constrainedWorkCentres:loads.filter(x=>x.constrained).length,
    lateOperations:variances.filter(x=>x.lateDays>0).length,operationsWithActuals:variances.filter(x=>x.actualStart).length},
    warnings:['Schedule variance matches execution by order and work centre; it is not operation-level reconciliation unless source records identify the same operation.',
      'Capacity is a simple aggregate estimate using user-entered rated units/hour, working hours/day and availability. It does not sequence jobs or model changeovers, labour, maintenance calendars or shared resources.',
      'A load above 100% is a planning warning, not proof that the work centre will fail to meet its schedule.']};
}
