import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateFactoryOperations,validateFactoryOperations} from '../site/app/engine/factory-operations.js';

const base={
 orders:[{id:'o1',name:'PO-1001',product:'Actuator A',quantity:100,unit:'units',status:'in_progress',dueDate:'2027-02-10'}],
 schedule:[{id:'s1',orderId:'o1',operation:'CNC machining',workCentre:'CNC-01',startDate:'2027-02-01',endDate:'2027-02-02',plannedQuantity:100,status:'in_progress'}],
 execution:[
  {id:'e1',orderId:'o1',date:'2027-02-01',shift:'A',workCentre:'CNC-01',goodQuantity:45,scrapQuantity:5,runHours:4,downtimeMinutes:30,downtimeReason:'Tool change'},
  {id:'e2',orderId:'o1',date:'2027-02-01',shift:'B',workCentre:'CNC-01',goodQuantity:45,scrapQuantity:5,runHours:4,downtimeMinutes:15,downtimeReason:'Material wait'}
 ],
 qualityChecks:[{id:'q1',orderId:'o1',date:'2027-02-01',checkName:'Dimensional inspection',result:'pass',inspectedQuantity:50,defectQuantity:2}],
 shiftHandovers:[{id:'h1',date:'2027-02-01',shift:'A to B',handoverTo:'Night lead',summary:'Order on plan; tool change completed.'}]
};

test('validates a complete production operations record',()=>assert.equal(validateFactoryOperations(base).valid,true));
test('calculates output, yield, rate, downtime and quality metrics',()=>{
 const r=calculateFactoryOperations(base);
 assert.equal(r.summary.goodQuantity,90);
 assert.equal(r.summary.scrapQuantity,10);
 assert.equal(r.summary.firstPassYield,90);
 assert.equal(r.summary.goodUnitsPerRunHour,11.25);
 assert.equal(r.summary.downtimeMinutes,45);
 assert.equal(r.summary.qualityDefectRate,4);
 assert.equal(r.orders[0].attainment,90);
 assert.equal(r.workCentres[0].goodQuantity,90);
});
test('rejects invalid calendar dates and unknown order references',()=>{
 const bad=structuredClone(base);
 bad.execution[0].date='2027-02-30';
 bad.schedule[0].orderId='missing';
 const r=validateFactoryOperations(bad);
 assert.equal(r.valid,false);
 assert.ok(r.errors.some(x=>x.path==='execution[0].date'));
 assert.ok(r.errors.some(x=>x.path==='schedule[0].orderId'));
});
test('rejects negative output and defects above inspected quantity',()=>{
 const bad=structuredClone(base);
 bad.execution[0].goodQuantity=-1;
 bad.qualityChecks[0].defectQuantity=51;
 const r=validateFactoryOperations(bad);
 assert.equal(r.valid,false);
 assert.ok(r.errors.some(x=>x.path==='execution[0].goodQuantity'));
 assert.ok(r.errors.some(x=>x.path==='qualityChecks[0].inspectedQuantity'));
});
test('handles an empty workspace without inventing operational metrics',()=>{
 const r=calculateFactoryOperations({});
 assert.equal(r.summary.orderCount,0);
 assert.equal(r.summary.firstPassYield,null);
 assert.equal(r.summary.goodUnitsPerRunHour,null);
 assert.equal(validateFactoryOperations({}).valid,true);
});
