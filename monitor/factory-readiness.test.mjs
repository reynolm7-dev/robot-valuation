import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateProductionReadiness,validateProductionReadiness} from './factory-readiness.mjs';
const sample={gates:[
{id:'g1',name:'Machine acceptance',area:'equipment',priority:'critical',status:'ready',owner:'Engineer',evidence:'SAT-01'},
{id:'g2',name:'Operator training',area:'people',priority:'major',status:'blocked',owner:'Ops'}
],trials:[{id:'t1',name:'Pilot batch',date:'2027-02-01',plannedQuantity:100,goodQuantity:90,scrapQuantity:10,runHours:5}],rampPlan:[{id:'r1',name:'Week one target',dueDate:'2027-02-08',targetOutput:500,actualOutput:400,unit:'units',targetUnit:'units',status:'achieved'}]};
test('requires owner and evidence before a gate is ready and reason plus approver for waiver',()=>{
 const bad=structuredClone(sample);bad.gates[0].evidence='';assert.equal(validateProductionReadiness(bad).valid,false);
 bad.gates[0].status='waived';bad.gates[0].waiverReason='';assert.equal(validateProductionReadiness(bad).valid,false);
});
test('validates trial quantity, date and duplicate identities',()=>{
 const bad=structuredClone(sample);bad.trials[0].goodQuantity=100;bad.trials[0].scrapQuantity=10;assert.equal(validateProductionReadiness(bad).valid,false);
 bad.trials[0].goodQuantity=90;bad.gates.push({...bad.gates[0]});assert.equal(validateProductionReadiness(bad).valid,false);
});
test('calculates yield, throughput, target attainment and ramp attainment',()=>{
 const out=calculateProductionReadiness(sample);
 assert.equal(out.trials[0].firstPassYield,90);assert.equal(out.trials[0].goodUnitsPerHour,18);
 assert.equal(out.trials[0].targetAttainment,90);assert.equal(out.ramp[0].attainment,80);
});
test('critical and major open gates prevent review-ready state',()=>{
 assert.equal(calculateProductionReadiness(sample).summary.launchGateStatus,'not_ready');
 const ready=structuredClone(sample);ready.gates[1].status='ready';ready.gates[1].evidence='TR-01';
 assert.equal(calculateProductionReadiness(ready).summary.launchGateStatus,'review_ready');
});
test('minor open gate also prevents a review-ready result until closed or formally waived',()=>{
 const x={gates:[{id:'g',name:'Noncritical signage',area:'site',priority:'minor',status:'not_started'}]};
 assert.equal(calculateProductionReadiness(x).summary.launchGateStatus,'not_ready');
 assert.equal(calculateProductionReadiness(x).summary.readinessPercent,0);
});


test('rejects impossible calendar dates in launch gates and ramp milestones',()=>{
 const badGate={gates:[{id:'g',name:'Site verification',area:'site',priority:'critical',status:'not_started',dueDate:'2027-02-31'}]};
 assert.equal(validateProductionReadiness(badGate).valid,false);
 const badRamp={rampPlan:[{id:'r',name:'Week one',dueDate:'2027-02-31',targetOutput:10,unit:'units',targetUnit:'units',status:'planned'}]};
 assert.equal(validateProductionReadiness(badRamp).valid,false);
});
