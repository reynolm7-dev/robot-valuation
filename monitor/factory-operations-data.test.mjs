import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOperationsCsv,previewOperationsImport,applyOperationsImport,calculateMaterialPosition,calculateScheduleAndCapacity} from '../site/app/engine/factory-operations-data.js';

test('parses quoted CSV fields, commas and CRLF rows',()=>{
 const r=parseOperationsCsv('external_id,name,notes\r\n1,Actuator,"Needs deburr, then wash"\r\n2,Bracket,Ready');
 assert.equal(r.valid,true);
 assert.equal(r.rows[0].values.notes,'Needs deburr, then wash');
 assert.equal(r.rows[1].values.name,'Bracket');
});
test('rejects malformed CSV and duplicate headers',()=>{
 assert.equal(parseOperationsCsv('a,a\n1,2').valid,false);
 assert.equal(parseOperationsCsv('a,b\n1,"open').valid,false);
});
test('previews order imports, reports duplicate IDs and retains source row numbers',()=>{
 const csv='external_id,order_name,product,quantity,unit,status\nERP-1,PO-1,Actuator,50,units,planned\nERP-1,PO-2,Bracket,20,units,planned';
 const p=previewOperationsImport({csv,type:'orders',sourceSystem:'ERP',fileName:'orders.csv'});
 assert.equal(p.valid,true);
 assert.equal(p.accepted.length,1);
 assert.equal(p.duplicates.length,1);
 assert.equal(p.accepted[0].rowNumber,2);
});
test('unmatched execution is retained with provenance then reconciled when its order arrives',()=>{
 const execution=previewOperationsImport({type:'execution',sourceSystem:'MES',csv:'external_id,order_name,date,shift,work_centre,good_quantity,scrap_quantity,run_hours,downtime_minutes\nMES-1,PO-44,2027-02-01,A,CNC-1,20,1,2,5'});
 const first=applyOperationsImport({orders:[],execution:[],imports:[],materials:[],wip:[]},execution,'execution');
 assert.equal(first.execution[0].reconciliationStatus,'unmatched');
 assert.equal(first.execution[0].source.externalId,'MES-1');
 const orders=previewOperationsImport({type:'orders',sourceSystem:'ERP',csv:'external_id,order_name,product,quantity,unit,status\nERP-44,PO-44,Actuator,100,units,in_progress'});
 const second=applyOperationsImport(first,orders,'orders');
 assert.equal(second.execution[0].reconciliationStatus,'matched');
 assert.equal(second.execution[0].orderId,second.orders[0].id);
});
test('material requirement nets off actual good and scrap production',()=>{
 const r=calculateMaterialPosition({
  materials:[{sku:'AL-1',name:'Aluminium',unit:'kg',onHand:120,allocated:20,reorderPoint:25}],
  orders:[{id:'o1',name:'PO-1',quantity:100,status:'in_progress'}],
  execution:[{orderId:'o1',goodQuantity:20,scrapQuantity:5}],
  bom:[{sku:'AL-1',name:'Aluminium',unit:'kg',quantityPer:2}],wip:[]
 });
 assert.equal(r.positions[0].required,150);
 assert.equal(r.positions[0].available,100);
 assert.equal(r.positions[0].shortfall,50);
});
test('work-centre capacity counts overlapping calendar days once',()=>{
 const schedule=[
  {id:'s1',orderId:'o1',operation:'Cut',workCentre:'CNC-1',startDate:'2027-02-01',endDate:'2027-02-02',plannedQuantity:40,status:'planned'},
  {id:'s2',orderId:'o2',operation:'Mill',workCentre:'CNC-1',startDate:'2027-02-01',endDate:'2027-02-02',plannedQuantity:40,status:'planned'}
 ];
 const r=calculateScheduleAndCapacity({schedule,execution:[],workCentreCapacity:[{name:'CNC-1',unitsPerHour:10,hoursPerDay:8,availabilityPercent:100}]});
 assert.equal(r.loads[0].requiredHours,8);
 assert.equal(r.loads[0].availableHours,16);
 assert.equal(r.loads[0].loadPercent,50);
});
test('schedule variance uses operation-level execution when supplied',()=>{
 const r=calculateScheduleAndCapacity({
  schedule:[{id:'s1',orderId:'o1',operation:'Cut',workCentre:'CNC-1',startDate:'2027-02-01',endDate:'2027-02-02',plannedQuantity:50,status:'planned'}],
  execution:[{orderId:'o1',operation:'Cut',workCentre:'CNC-1',date:'2027-02-02',goodQuantity:30,scrapQuantity:5}],
  workCentreCapacity:[]
 });
 assert.equal(r.variances[0].actualQuantity,35);
 assert.equal(r.variances[0].quantityVariance,-15);
 assert.equal(r.variances[0].actualFinish,'2027-02-02');
 assert.equal(r.variances[0].startVarianceDays,1);
 assert.equal(r.variances[0].finishVarianceDays,0);
 assert.equal(r.variances[0].durationVarianceDays,-1);
});

test('missing stock snapshots and unit mismatches remain unknown',()=>{
 const r=calculateMaterialPosition({materials:[{sku:'A',name:'Aluminium',unit:'each',onHand:20,allocated:2,reorderPoint:2}],orders:[{id:'o1',quantity:10,status:'planned'}],bom:[
  {sku:'A',name:'Aluminium',unit:'kg',quantityPer:2},
  {sku:'B',name:'Bracket',unit:'each',quantityPer:1}
 ],execution:[],wip:[]});
 assert.equal(r.summary.missingSnapshotCount,1);
 assert.equal(r.summary.unitMismatchCount,1);
 assert.equal(r.positions.find(x=>x.sku==='A').required,null);
 assert.equal(r.positions.find(x=>x.sku==='A').shortfall,null);
 assert.equal(r.positions.find(x=>x.sku==='B').available,null);
});
test('source-scoped imports can reuse external IDs across different source systems',()=>{
 const csv='external_id,order_name,product,quantity,unit,status\nX-1,PO-X,Actuator,5,units,planned';
 const erp=previewOperationsImport({csv,type:'orders',sourceSystem:'ERP'});
 const first=applyOperationsImport({orders:[],execution:[],imports:[],materials:[],wip:[]},erp,'orders');
 const mes=previewOperationsImport({csv:csv.replace('PO-X','PO-Y'),type:'orders',sourceSystem:'MES',existing:first});
 assert.equal(mes.accepted.length,1);
 const second=applyOperationsImport(first,mes,'orders');
 assert.notEqual(first.orders[0].id,second.orders[1].id);
});
test('work-centre with no scheduled work is not flagged as constrained',()=>{
 const r=calculateScheduleAndCapacity({schedule:[],execution:[],workCentreCapacity:[
  {name:'CNC-1',unitsPerHour:10,hoursPerDay:8,availabilityPercent:85}
 ]});
 assert.equal(r.loads[0].constrained,false);
});

test('rejects duplicate order names even when external IDs differ',()=>{
 const existing={orders:[{id:'o1',name:'PO-1'}],imports:[]};
 const p=previewOperationsImport({type:'orders',sourceSystem:'ERP',existing,csv:'external_id,order_name,product,quantity,unit,status\nERP-2,PO-1,Actuator,10,units,planned'});
 assert.equal(p.valid,false);
 assert.ok(p.errors.some(x=>x.includes('order_name already exists')));
});

test('applies BOM scrap allowance to remaining material demand',()=>{
 const r=calculateMaterialPosition({
  materials:[{sku:'AL-1',name:'Aluminium',unit:'kg',onHand:200,allocated:0,reorderPoint:20}],
  orders:[{id:'o1',name:'PO-1',quantity:100,status:'planned'}],
  execution:[],bom:[{sku:'AL-1',name:'Aluminium',unit:'kg',quantityPer:2,scrapPercent:10}],wip:[]
 });
 assert.equal(r.positions[0].required,220);
});
test('execution imports from different source systems receive distinct record IDs',()=>{
 const csv='external_id,order_name,date,shift,work_centre,good_quantity,scrap_quantity,run_hours,downtime_minutes\\nX-1,PO-X,2027-02-01,A,CNC-1,5,0,1,0';
 const a=previewOperationsImport({type:'execution',sourceSystem:'MES-A',csv});
 const b=previewOperationsImport({type:'execution',sourceSystem:'MES-B',csv});
 assert.notEqual(a.accepted[0].id,b.accepted[0].id);
});
