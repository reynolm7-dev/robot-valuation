export const PRODUCTION_ORDER_STATUSES = ['draft','planned','released','in_progress','on_hold','completed','cancelled'];
export const PRODUCTION_SCHEDULE_STATUSES = ['planned','ready','in_progress','completed','blocked'];
export const QUALITY_RESULTS = ['pass','fail','hold','pending'];

const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10) === value;
};
const finite = value => typeof value === 'number' && Number.isFinite(value);
const nonNegative = value => finite(value) && value >= 0;
const uniqueIds = (rows, label, errors) => {
  const ids = new Set();
  rows.forEach((row, index) => {
    if (!row.id || typeof row.id !== 'string') errors.push({path:label+'['+index+'].id',message:label+' records need an ID.'});
    else if (ids.has(row.id)) errors.push({path:label+'['+index+'].id',message:label+' IDs must be unique.'});
    else ids.add(row.id);
  });
};
const rowArray = value => Array.isArray(value) ? value : [];

export function validateFactoryOperations(input = {}) {
  const errors = [];
  const orders = rowArray(input.orders), schedule = rowArray(input.schedule), execution = rowArray(input.execution);
  const quality = rowArray(input.qualityChecks), handovers = rowArray(input.shiftHandovers);
  [['orders',orders],['schedule',schedule],['execution',execution],['qualityChecks',quality],['shiftHandovers',handovers]]
    .forEach(([name,rows])=>uniqueIds(rows,name,errors));
  const orderIds = new Set(orders.map(x=>x.id));
  const orderNames = new Set();
  orders.forEach((o,i)=>{
    const p='orders['+i+'].';
    if (!String(o.name||'').trim()) errors.push({path:p+'name',message:'Every production order needs a name or order number.'});
    if (o.name && orderNames.has(o.name.trim().toLowerCase())) errors.push({path:p+'name',message:'Production order names must be unique.'});
    if (o.name) orderNames.add(o.name.trim().toLowerCase());
    if (!String(o.product||'').trim()) errors.push({path:p+'product',message:'Add a product or SKU to each production order.'});
    if (!finite(o.quantity) || o.quantity <= 0) errors.push({path:p+'quantity',message:'Order quantity must be greater than zero.'});
    if (!String(o.unit||'').trim()) errors.push({path:p+'unit',message:'Add the production unit for each order.'});
    if (!PRODUCTION_ORDER_STATUSES.includes(o.status)) errors.push({path:p+'status',message:'Choose a valid production-order status.'});
    if (o.dueDate && !validDate(o.dueDate)) errors.push({path:p+'dueDate',message:'Production order due dates must be valid calendar dates.'});
  });
  schedule.forEach((s,i)=>{
    const p='schedule['+i+'].';
    if (!orderIds.has(s.orderId)) errors.push({path:p+'orderId',message:'Every scheduled operation must reference an existing production order.'});
    if (!String(s.operation||'').trim() || !String(s.workCentre||'').trim()) errors.push({path:p+'operation',message:'Scheduled operations need an operation and work centre.'});
    if (!validDate(s.startDate) || !validDate(s.endDate) || s.endDate < s.startDate) errors.push({path:p+'startDate',message:'Schedule dates must be valid and the end date cannot precede the start date.'});
    if (!nonNegative(s.plannedQuantity) || s.plannedQuantity <= 0) errors.push({path:p+'plannedQuantity',message:'Scheduled quantity must be greater than zero.'});
    if (!PRODUCTION_SCHEDULE_STATUSES.includes(s.status)) errors.push({path:p+'status',message:'Choose a valid schedule status.'});
  });
  execution.forEach((e,i)=>{
    const p='execution['+i+'].';
    if (!orderIds.has(e.orderId) && !(e.reconciliationStatus==='unmatched' && e.source?.externalId)) errors.push({path:p+'orderId',message:'Every execution record must reference an existing production order or be retained as an explicitly unmatched imported record.'});
    if (!validDate(e.date)) errors.push({path:p+'date',message:'Execution records need a valid production date.'});
    if (!String(e.shift||'').trim() || !String(e.workCentre||'').trim()) errors.push({path:p+'shift',message:'Execution records need a shift and work centre.'});
    ['goodQuantity','scrapQuantity','runHours','downtimeMinutes'].forEach(k=>{if(!nonNegative(e[k]))errors.push({path:p+k,message:k+' must be a non-negative number.'});});
    if (nonNegative(e.goodQuantity) && nonNegative(e.scrapQuantity) && e.goodQuantity+e.scrapQuantity===0 && (e.runHours>0 || e.downtimeMinutes>0) && !String(e.downtimeReason||'').trim()) errors.push({path:p+'downtimeReason',message:'Explain downtime when a run records no output.'});
  });
  quality.forEach((q,i)=>{
    const p='qualityChecks['+i+'].';
    if (!orderIds.has(q.orderId)) errors.push({path:p+'orderId',message:'Every quality check must reference an existing production order.'});
    if (!String(q.checkName||'').trim()) errors.push({path:p+'checkName',message:'Give every quality check a name.'});
    if (!validDate(q.date)) errors.push({path:p+'date',message:'Quality checks need a valid date.'});
    if (!QUALITY_RESULTS.includes(q.result)) errors.push({path:p+'result',message:'Choose a valid quality result.'});
    if (!nonNegative(q.inspectedQuantity) || !nonNegative(q.defectQuantity) || q.defectQuantity>q.inspectedQuantity) errors.push({path:p+'inspectedQuantity',message:'Defects must be non-negative and cannot exceed inspected quantity.'});
    if (q.result==='fail' && !String(q.disposition||'').trim()) errors.push({path:p+'disposition',message:'Record a disposition for a failed quality check.'});
  });
  handovers.forEach((h,i)=>{
    const p='shiftHandovers['+i+'].';
    if (!validDate(h.date)) errors.push({path:p+'date',message:'Shift handovers need a valid date.'});
    if (!String(h.shift||'').trim() || !String(h.handoverTo||'').trim()) errors.push({path:p+'shift',message:'Add the shift and the person receiving the handover.'});
    if (!String(h.summary||'').trim()) errors.push({path:p+'summary',message:'Add a handover summary.'});
  });
  return {valid:errors.length===0,errors};
}

export function calculateFactoryOperations(input = {}) {
  const orders=rowArray(input.orders), schedule=rowArray(input.schedule), execution=rowArray(input.execution);
  const quality=rowArray(input.qualityChecks), handovers=rowArray(input.shiftHandovers);
  const good=execution.reduce((n,x)=>n+(finite(x.goodQuantity)?x.goodQuantity:0),0);
  const scrap=execution.reduce((n,x)=>n+(finite(x.scrapQuantity)?x.scrapQuantity:0),0);
  const runHours=execution.reduce((n,x)=>n+(finite(x.runHours)?x.runHours:0),0);
  const downtimeMinutes=execution.reduce((n,x)=>n+(finite(x.downtimeMinutes)?x.downtimeMinutes:0),0);
  const inspected=quality.reduce((n,x)=>n+(finite(x.inspectedQuantity)?x.inspectedQuantity:0),0);
  const defects=quality.reduce((n,x)=>n+(finite(x.defectQuantity)?x.defectQuantity:0),0);
  const orderPerformance=orders.map(order=>{
    const rows=execution.filter(x=>x.orderId===order.id);
    const actualGood=rows.reduce((n,x)=>n+(finite(x.goodQuantity)?x.goodQuantity:0),0);
    const actualScrap=rows.reduce((n,x)=>n+(finite(x.scrapQuantity)?x.scrapQuantity:0),0);
    return {id:order.id,name:order.name,product:order.product,quantity:order.quantity,unit:order.unit,status:order.status,
      goodQuantity:actualGood,scrapQuantity:actualScrap,attainment:order.quantity>0?Math.round(actualGood/order.quantity*1000)/10:null};
  });
  const workCentres=[...new Set(execution.map(x=>x.workCentre).filter(Boolean))].map(name=>{
    const rows=execution.filter(x=>x.workCentre===name);
    return {name,goodQuantity:rows.reduce((n,x)=>n+(x.goodQuantity||0),0),scrapQuantity:rows.reduce((n,x)=>n+(x.scrapQuantity||0),0),
      runHours:rows.reduce((n,x)=>n+(x.runHours||0),0),downtimeMinutes:rows.reduce((n,x)=>n+(x.downtimeMinutes||0),0)};
  });
  return {summary:{orderCount:orders.length,openOrders:orders.filter(x=>!['completed','cancelled'].includes(x.status)).length,
    scheduledOperations:schedule.length,goodQuantity:good,scrapQuantity:scrap,firstPassYield:good+scrap>0?Math.round(good/(good+scrap)*1000)/10:null,
    runHours,downtimeMinutes,goodUnitsPerRunHour:runHours>0?Math.round(good/runHours*100)/100:null,
    qualityInspected:inspected,qualityDefects:defects,qualityDefectRate:inspected>0?Math.round(defects/inspected*1000)/10:null,
    handovers:handovers.length},orders:orderPerformance,workCentres,
    warnings:['Metrics are descriptive calculations from manually entered records; they are not validated OEE, a certified capacity model or a guarantee of output.',
      'Production orders, schedules and records are not sent to or executed by PLCs, robots or other machinery.',
      'Quality results and shift notes are user-entered records and do not replace formal quality-system controls or statutory records.']};
}
