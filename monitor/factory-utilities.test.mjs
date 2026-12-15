import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFactoryUtilities, validateFactoryUtilities } from './factory-utilities.mjs';
test('aggregates only matching systems and units',()=>{
 const r=calculateFactoryUtilities({requirements:[
  {id:'1',system:'Electrical',name:'CNC',value:20,unit:'kW',demandFactor:.8},
  {id:'2',system:'Electrical',name:'Laser',value:10,unit:'kW',demandFactor:.5},
  {id:'3',system:'Compressed air',name:'Air demand',value:2,unit:'m3/min',demandFactor:1}
 ]});
 assert.equal(r.summary.electricalDiversifiedKw,21);
 assert.equal(r.aggregates.length,2);
 assert.equal(r.aggregates.find(x=>x.system==='Electrical').rawTotal,30);
});
test('calculates indicative three-phase current only with voltage and power factor',()=>{
 const input={requirements:[{id:'1',system:'Electrical',name:'Load',value:30,unit:'kW',demandFactor:1}],electrical:{supplyVoltageV:400,powerFactor:.9}};
 const r=calculateFactoryUtilities(input);
 assert.equal(r.summary.estimatedThreePhaseCurrentA,48.1);
 assert.equal(calculateFactoryUtilities({requirements:input.requirements}).summary.estimatedThreePhaseCurrentA,null);
});
test('keeps unquantified requirements visible and counted',()=>{
 const r=calculateFactoryUtilities({requirements:[{id:'1',system:'Ventilation',name:'Extraction volume',value:null,unit:'m3/h',status:'to_verify'}]});
 assert.equal(r.summary.unquantifiedCount,1);assert.equal(r.aggregates.length,0);
});
test('rejects invalid factors, units and duplicate ids',()=>{
 assert.equal(validateFactoryUtilities({requirements:[{id:'x',system:'Electrical',name:'Load',value:10,unit:'kW',demandFactor:1.2},{id:'x',system:'Water',name:'Flow',value:1,unit:''}]}).valid,false);
});
test('validates evidence statuses and electrical inputs',()=>{
 assert.equal(validateFactoryUtilities({requirements:[{id:'1',system:'Electrical',name:'Supply',value:4,unit:'kW',status:'engineer_reviewed'}],electrical:{supplyVoltageV:400,powerFactor:1}}).valid,true);
 assert.equal(validateFactoryUtilities({electrical:{supplyVoltageV:400,powerFactor:1.4}}).valid,false);
});
