const STATUSES=['planned','rfq','quoted','selected','ordered','received','installed','cancelled'];
const EVIDENCE=['internal_estimate','budgetary_quote','formal_quote','contract'];
export function validateProcurementPlan({items=[]}={}) {
 const errors=[],ids=new Set();
 for(const [i,item] of items.entries()){
  if(!item.id||ids.has(item.id))errors.push({code:'duplicate_item_id',message:'Every procurement line needs a unique ID.'});ids.add(item.id);
  if(!String(item.name||'').trim())errors.push({code:'missing_item_name',message:`Procurement line ${i+1} needs a name.`});
  if(!Number.isFinite(item.quantity)||item.quantity<=0)errors.push({code:'invalid_quantity',message:`${item.name||'Item'} needs a positive quantity.`});
  if(!String(item.unit||'').trim())errors.push({code:'missing_unit',message:`${item.name||'Item'} needs a unit.`});
  if(!STATUSES.includes(item.status||'planned'))errors.push({code:'invalid_status',message:`${item.name||'Item'} has an invalid procurement status.`});
  const offerIds=new Set(),preferred=item.offers||[];
  let preferredCount=0;
  for(const [j,o] of preferred.entries()){
   if(!o.id||offerIds.has(o.id))errors.push({code:'duplicate_offer_id',message:`${item.name}: supplier offers need unique IDs.`});offerIds.add(o.id);
   if(!String(o.supplier||'').trim())errors.push({code:'missing_supplier',message:`${item.name}: offer ${j+1} needs a supplier name.`});
   if(o.unitPrice!==null&&o.unitPrice!==undefined&&o.unitPrice!==''&&(!Number.isFinite(o.unitPrice)||o.unitPrice<0))errors.push({code:'invalid_price',message:`${item.name}: supplier price must be non-negative.`});
   if(o.unitPrice!==null&&o.unitPrice!==undefined&&o.unitPrice!==''&&!/^[A-Z]{3}$/.test(o.currency||''))errors.push({code:'invalid_currency',message:`${item.name}: priced supplier offer needs a three-letter currency.`});
   if(o.leadTimeDays!==null&&o.leadTimeDays!==undefined&&o.leadTimeDays!==''&&(!Number.isInteger(o.leadTimeDays)||o.leadTimeDays<0))errors.push({code:'invalid_lead_time',message:`${item.name}: lead time must be a non-negative whole number of days.`});
   if(!EVIDENCE.includes(o.evidence||'internal_estimate'))errors.push({code:'invalid_evidence',message:`${item.name}: invalid quotation evidence type.`});
   if(o.preferred)preferredCount++;
  }
  if(preferredCount>1)errors.push({code:'multiple_preferred_offers',message:`${item.name}: select no more than one preferred supplier offer.`});
 }
 return {valid:errors.length===0,errors};
}
export function calculateProcurementPlan({items=[]}={}) {
 const validation=validateProcurementPlan({items});
 if(!validation.valid)return {...validation,summary:null,lines:[],warnings:[]};
 const lines=items.map(item=>{
  const offers=item.offers||[],preferred=offers.find(o=>o.preferred)||null;
  const priced=preferred&&Number.isFinite(preferred.unitPrice)&&preferred.currency;
  return {...item,preferredOffer:preferred,extendedCost:priced?Number((item.quantity*preferred.unitPrice).toFixed(2)):null,
   costEvidence:priced?(preferred.evidence||'internal_estimate'):'unpriced'};
 });
 const priced=lines.filter(x=>x.extendedCost!==null);
 const currencies=[...new Set(priced.map(x=>x.preferredOffer.currency))];
 const complete=lines.length>0&&lines.every(x=>x.extendedCost!==null)&&currencies.length===1;
 const totalsByCurrency={};
 for(const line of priced){const c=line.preferredOffer.currency;totalsByCurrency[c]=(totalsByCurrency[c]||0)+line.extendedCost;}
 const statusCounts=Object.fromEntries(STATUSES.map(s=>[s,items.filter(x=>(x.status||'planned')===s).length]));
 const formalQuotes=items.reduce((n,x)=>n+(x.offers||[]).filter(o=>o.evidence==='formal_quote'||o.evidence==='contract').length,0);
 return {valid:true,errors:[],lines,summary:{
  lineCount:items.length,offerCount:items.reduce((n,x)=>n= n+(x.offers||[]).length,0),
  linesWithPreferred:lines.filter(x=>x.preferredOffer).length,unpricedPreferred:lines.filter(x=>x.preferredOffer&&x.extendedCost===null).length,
  linesWithoutPreferred:lines.filter(x=>!x.preferredOffer).length,
  fullyCostedSameCurrency:complete,currency:complete?currencies[0]:null,totalCapex:complete?Number(priced.reduce((n,x)=>n+x.extendedCost,0).toFixed(2)):null,
  pricedTotalsByCurrency:Object.fromEntries(Object.entries(totalsByCurrency).map(([k,v])=>[k,Number(v.toFixed(2))])),
  statusCounts,formalQuoteCount:formalQuotes
 },warnings:[
  'Supplier names, prices, lead times and quotation references are user-entered and are not independently verified.',
  'Only the explicitly preferred offer on each line contributes to the selected CapEx total. The total is shown only when every line has a priced preferred offer in one currency.',
  'Taxes, freight, installation, tooling, commissioning, duties, payment timing, foreign-exchange movements and contingency are excluded unless explicitly included in supplier pricing.',
  'A supplier offer is not a purchase order. Do not treat selected or quoted status as ordered, contracted or paid.'
 ]};
}
export const PROCUREMENT_STATUSES=STATUSES;
export const PROCUREMENT_EVIDENCE=EVIDENCE;
