import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateFactoryLayout, validateFactoryLayout, validateInfrastructureRequirements } from './factory-layout.mjs';
const footprint={width:40,depth:25};
const steps=[{id:'cut',name:'Cutting',order:1},{id:'mill',name:'Milling',order:2}];
test('calculates assigned area, remaining area and utilisation',()=>{
 const r=calculateFactoryLayout({footprint,zones:[{id:'a',name:'Cutting cell',x:0,y:0,width:10,depth:8,processStepId:'cut'}],processSteps:steps});
 assert.equal(r.valid,true); assert.equal(r.summary.footprintArea,1000); assert.equal(r.summary.assignedArea,80);
 assert.equal(r.summary.remainingArea,920); assert.equal(r.summary.utilisationPercent,8);
});
test('rejects zones outside footprint and overlapping zones',()=>{
 assert.equal(validateFactoryLayout({footprint,zones:[{id:'a',name:'A',x:35,y:0,width:10,depth:5}],processSteps:[]}).valid,false);
 const r=validateFactoryLayout({footprint,zones:[{id:'a',name:'A',x:0,y:0,width:10,depth:10},{id:'b',name:'B',x:9,y:9,width:10,depth:10}],processSteps:[]});
 assert.ok(r.errors.some(e=>e.code==='overlap'));
});
test('calculates straight-line centre distances in process order',()=>{
 const r=calculateFactoryLayout({footprint,zones:[{id:'a',name:'A',x:0,y:0,width:10,depth:10,processStepId:'cut'},{id:'b',name:'B',x:20,y:0,width:10,depth:10,processStepId:'mill'}],processSteps:steps});
 assert.equal(r.flow[0].distanceMetres,20);
});
test('rejects missing footprint and unknown process references',()=>{
 assert.equal(validateFactoryLayout({footprint:{width:0,depth:10}}).valid,false);
 const r=validateFactoryLayout({footprint,zones:[{id:'a',name:'A',x:0,y:0,width:2,depth:2,processStepId:'unknown'}],processSteps:steps});
 assert.ok(r.errors.some(e=>e.code==='unknown_process_step'));
});
test('validates infrastructure requirement records without inventing values',()=>{
 assert.equal(validateInfrastructureRequirements([{id:'p',category:'Power',requirement:'Supply capacity',value:null,unit:'kW'}]).valid,true);
 assert.equal(validateInfrastructureRequirements([{id:'p',category:'',requirement:'',value:-1}]).valid,false);
});
