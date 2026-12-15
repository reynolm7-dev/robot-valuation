import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateProcurementPlan,validateProcurementPlan} from './factory-procurement.mjs';
const offer=(id,supplier,unitPrice,currency='EUR',extra={})=>({id,supplier,unitPrice,currency,evidence:'formal_quote',preferred:false,...extra});
test('compares offers and calculates extended preferred-offer CapEx',()=>{
 const items=[{id:'m1',name:'CNC centre',quantity:2,unit:'machines',status:'quoted',offers:[offer('a','Supplier A',45000,'EUR'),offer('b','Supplier B',42000,'EUR',{preferred:true})]}];
 const r=calculateProcurementPlan({items});assert.equal(r.summary.totalCapex,84000);assert.equal(r.lines[0].extendedCost,84000);assert.equal(r.summary.formalQuoteCount,2);
});
test('does not claim complete CapEx when a line is unpriced or has no preferred offer',()=>{
 const items=[{id:'a',name:'Robot',quantity:1,unit:'unit',offers:[offer('o','Supplier A',12000,'EUR',{preferred:true})]},{id:'b',name:'Extraction',quantity:1,unit:'unit',offers:[]}];
 const r=calculateProcurementPlan({items});assert.equal(r.summary.totalCapex,null);assert.equal(r.summary.linesWithoutPreferred,1);
});
test('does not combine currencies',()=>{
 const items=[{id:'a',name:'Machine',quantity:1,unit:'unit',offers:[offer('a1','A',10000,'EUR',{preferred:true})]},{id:'b',name:'Gateway',quantity:1,unit:'unit',offers:[offer('b1','B',5000,'USD',{preferred:true})]}];
 const r=calculateProcurementPlan({items});assert.equal(r.summary.fullyCostedSameCurrency,false);assert.equal(r.summary.totalCapex,null);assert.equal(r.summary.pricedTotalsByCurrency.EUR,10000);
});
test('validates quantities, suppliers, evidence and duplicate preferred choices',()=>{
 const item={id:'a',name:'Cell',quantity:0,unit:'unit',offers:[offer('x','',-1,'EU',{preferred:true}),offer('y','Supplier',1,'EUR',{preferred:true})]};
 const r=validateProcurementPlan({items:[item]});assert.equal(r.valid,false);assert.ok(r.errors.some(e=>e.code==='multiple_preferred_offers'));
});
test('empty procurement plan has no misleading total',()=>{
 const r=calculateProcurementPlan({items:[]});assert.equal(r.summary.totalCapex,null);assert.equal(r.summary.lineCount,0);
});
