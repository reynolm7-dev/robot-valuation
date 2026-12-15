import {calculateProcurementPlan,validateProcurementPlan,PROCUREMENT_STATUSES,PROCUREMENT_EVIDENCE} from './engine/factory-procurement.js';
const el=(tag,attrs={},value='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(value!==''&&value!==null&&value!==undefined)n.textContent=value;return n;};
const uid=()=>globalThis.crypto?.randomUUID?.()||'proc-'+Date.now()+'-'+Math.random().toString(16).slice(2);
const num=v=>v===''?null:Number(v);
const input=(name,title,value,attrs={})=>{const l=el('label',{},title),i=el('input',{name,...attrs});if(value!==null&&value!==undefined&&value!=='')i.value=value;l.append(i);return l;};
const select=(name,title,values,value)=>{const l=el('label',{},title),s=el('select',{name});values.forEach(v=>s.append(el('option',{value:v},v.replaceAll('_',' '))));s.value=value||values[0];l.append(s);return l;};
export function mountFactoryProcurement(root,profile={}) {
 const form=root.querySelector('#fwProfile'),saved=profile.site?.procurement||{};
 const host=el('div',{id:'fwProcurement'}),sec=el('section',{class:'fw-section fw-procurement-section'});
 const head=el('div',{class:'fw-section-head'});head.append(el('span',{},'11'));const copy=el('div');copy.append(el('h2',{},'Procurement and supplier planning'),el('p',{class:'muted'},'Turn equipment and infrastructure requirements into comparable supplier offers, a purchasing plan and traceable CapEx.'));head.append(copy);sec.append(head);
 sec.append(el('h3',{},'01 · Procurement lines'),el('p',{class:'muted'},'Create one line per equipment item, utility package, installation service or other purchase. Quantity and unit must match the supplier price basis.'));
 const list=el('div',{class:'fw-procurement-lines'});
 const addLine=(item={})=>{
  const card=el('article',{class:'fw-procurement-line','data-procurement-line':'','data-record-id':item.id||uid()});
  const top=el('div',{class:'fw-procurement-line-head'});top.append(el('strong',{},item.name||'New procurement line'));
  const remove=el('button',{type:'button',class:'secondary fw-remove'},'Remove line');remove.addEventListener('click',()=>{card.remove();render();});top.append(remove);card.append(top);
  const fields=el('div',{class:'fw-fields fw-procurement-fields'});
  fields.append(input('itemName','Item / package',item.name||'',{maxlength:'140',placeholder:'e.g. CNC production centre'}));
  fields.append(select('category','Category',['Production equipment','Robotics','Material handling','Utilities / MEP','IT / connectivity','Installation / integration','Professional services','Other'],item.category||'Production equipment'));
  fields.append(input('quantity','Quantity',item.quantity??'',{type:'number',min:'0.001',step:'any',placeholder:'e.g. 2'}));
  fields.append(input('unit','Unit / price basis',item.unit||'',{maxlength:'30',placeholder:'machines, units, package'}));
  fields.append(input('requiredBy','Required on site',item.requiredBy||'',{type:'date'}));
  fields.append(select('status','Procurement status',PROCUREMENT_STATUSES,item.status||'planned'));
  fields.append(input('linkedRequirement','Linked requirement / asset',item.linkedRequirement||'',{maxlength:'140',placeholder:'Process step, zone or utility'}));
  fields.append(input('notes','Scope / technical notes',item.notes||'',{maxlength:'400',placeholder:'Capacity, specification, exclusions'}));
  card.append(fields);
  const offers=el('div',{class:'fw-procurement-offers'});offers.append(el('h4',{},'Supplier offers'));
  const offerList=el('div',{class:'fw-repeat-list'});
  const addOffer=(o={})=>{
   const row=el('div',{class:'fw-repeat-row fw-procurement-offer','data-supplier-offer':'','data-record-id':o.id||uid()});
   row.append(input('supplier','Supplier',o.supplier||'',{maxlength:'140',placeholder:'Supplier legal / trading name'}));
   row.append(input('offerReference','Quote / proposal ref.',o.reference||'',{maxlength:'100',placeholder:'Quotation number'}));
   row.append(input('unitPrice','Unit price',o.unitPrice??'',{type:'number',min:'0',step:'any'}));
   row.append(input('currency','Currency',o.currency||'',{maxlength:'3',placeholder:'EUR'}));
   row.append(input('leadTimeDays','Lead time (days)',o.leadTimeDays??'',{type:'number',min:'0',step:'1'}));
   row.append(input('validUntil','Offer valid until',o.validUntil||'',{type:'date'}));
   row.append(select('evidence','Evidence type',PROCUREMENT_EVIDENCE,o.evidence||'internal_estimate'));
   row.append(input('offerSource','Source / contact / URL',o.source||'',{maxlength:'200',placeholder:'Document name or supplier contact'}));
   row.append(input('offerNotes','Exclusions / payment / delivery',o.notes||'',{maxlength:'300',placeholder:'VAT, freight, installation, payment terms'}));
   const pref=el('label',{class:'fw-preferred'},'Preferred offer'),radio=el('input',{type:'radio',name:'preferred-'+card.dataset.recordId});radio.checked=Boolean(o.preferred);pref.append(radio);row.append(pref);
   const rm=el('button',{type:'button',class:'secondary fw-remove'},'Remove offer');rm.addEventListener('click',()=>{row.remove();render();});row.append(rm);
   radio.addEventListener('change',()=>{offerList.querySelectorAll('input[type="radio"]').forEach(x=>{if(x!==radio)x.checked=false;});render();});
   offerList.append(row);
  };
  (Array.isArray(item.offers)?item.offers:[]).forEach(addOffer);
  const add=el('button',{type:'button',class:'secondary'},'Add supplier offer');add.addEventListener('click',()=>addOffer());
  offers.append(offerList,add);card.append(offers);list.append(card);
 };
 (Array.isArray(saved.items)?saved.items:[]).forEach(addLine);
 const add=el('button',{type:'button',class:'secondary'},'Add procurement line');add.addEventListener('click',()=>{addLine();render();});
 sec.append(list,add,el('h3',{},'02 · Procurement and CapEx overview'));
 const result=el('div',{class:'fw-procurement-result','aria-live':'polite'});sec.append(result);
 sec.append(el('h3',{},'03 · Purchasing controls'));
 const checks=el('ul',{class:'fw-procurement-checklist'});
 ['Confirm technical specification and acceptance criteria before requesting firm quotations','Compare like-for-like scope, delivery terms, warranty, service and commissioning','Check supplier financial standing, references, support capability and geographic coverage','Confirm lead times, long-lead dependencies, shipping and site readiness','Separate equipment price from freight, duties, VAT, installation and commissioning','Approve budget, authority limits, contract terms and payment milestones before ordering','Record purchase order, delivery inspection, serial numbers and commissioning acceptance'].forEach(x=>checks.append(el('li',{},x)));
 sec.append(checks);host.append(sec);form.insertBefore(host,form.querySelector('.fw-savebar'));
 const read=()=>({items:[...list.querySelectorAll('[data-procurement-line]')].map(card=>{
  const get=n=>card.querySelector(':scope > .fw-fields [name="'+n+'"]')?.value?.trim()||'';
  const offers=[...card.querySelectorAll('[data-supplier-offer]')].map(row=>{const v=n=>row.querySelector('[name="'+n+'"]')?.value?.trim()||'';return {id:row.dataset.recordId,supplier:v('supplier'),reference:v('offerReference')||null,unitPrice:num(v('unitPrice')),currency:v('currency').toUpperCase(),leadTimeDays:num(v('leadTimeDays')),validUntil:v('validUntil')||null,evidence:v('evidence'),source:v('offerSource')||null,notes:v('offerNotes')||null,preferred:Boolean(row.querySelector('input[type="radio"]')?.checked)};}).filter(o=>o.supplier||o.reference||o.unitPrice!==null||o.leadTimeDays!==null||o.source||o.notes);
  return {id:card.dataset.recordId,name:get('itemName'),category:get('category'),quantity:num(get('quantity')),unit:get('unit'),requiredBy:get('requiredBy')||null,status:get('status'),linkedRequirement:get('linkedRequirement')||null,notes:get('notes')||null,offers};
 }).filter(x=>x.name||x.quantity!==null||x.unit||x.offers.length||x.linkedRequirement||x.notes)});
 const render=()=>{
  const data=read(),out=result;out.replaceChildren();
  const valid=validateProcurementPlan(data);
  if(!valid.valid){valid.errors.forEach(e=>out.append(el('p',{class:'fw-message bad'},e.message)));return;}
  const calc=calculateProcurementPlan(data),s=calc.summary,k=el('div',{class:'fw-kpis'});
  [['Procurement lines',s.lineCount],['Supplier offers',s.offerCount],['Preferred offers',s.linesWithPreferred],['Formal quotes / contracts',s.formalQuoteCount]].forEach(([a,b])=>{const c=el('div');c.append(el('span',{},a),el('b',{},String(b)));k.append(c);});out.append(k);
  if(s.fullyCostedSameCurrency)out.append(el('p',{class:'fw-procurement-total'},'Preferred-offer equipment and procurement total: '+s.currency+' '+s.totalCapex.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})));
  else out.append(el('p',{class:'muted'},'A complete single-currency procurement total is not available yet. Add a priced preferred offer for every line, using one currency.'));
  Object.entries(s.pricedTotalsByCurrency).forEach(([currency,total])=>out.append(el('p',{class:'muted'},'Priced preferred offers in '+currency+': '+total.toLocaleString())));
  const status=el('div',{class:'fw-procurement-status'});Object.entries(s.statusCounts).filter(([,n])=>n>0).forEach(([name,n])=>status.append(el('span',{},name.replaceAll('_',' ')+': '+n)));out.append(status);
  calc.warnings.forEach(w=>out.append(el('p',{class:'muted'},w)));
 };
 host.addEventListener('input',render);host.addEventListener('change',render);render();
 return {read,validate:()=>{const data=read();return data.items.length?validateProcurementPlan(data):{valid:true,errors:[]};}};
}
