import { calculateFactoryUtilities, validateFactoryUtilities, FACTORY_UTILITY_SYSTEMS } from './engine/factory-utilities.js';
const node=(tag,attrs={},value='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(value)n.textContent=value;return n;};
const makeId=()=>globalThis.crypto?.randomUUID?.()||'utility-'+Date.now()+'-'+Math.random().toString(16).slice(2);
const number=v=>v===''?null:Number(v);
const labelInput=(name,title,value,attrs={})=>{const l=node('label',{},title),i=node('input',{name,...attrs});if(value!==null&&value!==undefined&&value!=='')i.value=value;l.append(i);return l;};
const selectField=(name,title,options,value)=>{const l=node('label',{},title),s=node('select',{name});options.forEach(o=>s.append(node('option',{value:o},o)));s.value=value||options[0];l.append(s);return l;};
export function mountFactoryUtilities(root,profile={}) {
 const form=root.querySelector('#fwProfile'),saved=profile.site?.utilities||{};
 const host=node('div',{id:'fwUtilities'}),sec=node('section',{class:'fw-section fw-utilities-section'});
 const head=node('div',{class:'fw-section-head'});head.append(node('span',{},'10'));const title=node('div');title.append(node('h2',{},'Utilities and engineering requirements'),node('p',{class:'muted'},'Build a preliminary utility schedule from supplier, site and engineering evidence. Unknown values stay unknown.'));head.append(title);sec.append(head);
 sec.append(node('h3',{},'01 · Electrical supply assumptions'));
 const electrical=node('div',{class:'fw-fields'});
 electrical.append(labelInput('supplyVoltageV','Line voltage (V)',saved.electrical?.supplyVoltageV,{type:'number',min:'1',step:'1',placeholder:'e.g. 400'}));
 electrical.append(labelInput('powerFactor','Power factor',saved.electrical?.powerFactor,{type:'number',min:'0.01',max:'1',step:'0.01',placeholder:'e.g. 0.9'}));
 sec.append(electrical,node('p',{class:'muted'},'Enter site supply voltage and power factor only when confirmed or explicitly assumed. Current estimate is indicative three-phase only.'));
 sec.append(node('h3',{},'02 · Utility and engineering schedule'),node('p',{class:'muted'},'Create one row per machine, workstation, service or site requirement. Use a consistent unit and operating basis before comparing or summing values.'));
 const list=node('div',{class:'fw-repeat-list',id:'fwUtilityRows'});
 const addRow=(item={})=>{
  const row=node('div',{class:'fw-repeat-row fw-utility-row','data-utility-row':'','data-record-id':item.id||makeId()});
  row.append(selectField('system','System',FACTORY_UTILITY_SYSTEMS,item.system));
  row.append(labelInput('requirementName','Equipment / requirement',item.name||'',{maxlength:'120',placeholder:'e.g. CNC machine electrical load'}));
  row.append(labelInput('servedAsset','Served asset / zone',item.asset||'',{maxlength:'100',placeholder:'e.g. CNC cell'}));
  row.append(labelInput('value','Quantity',item.value??'',{type:'number',min:'0',step:'any',placeholder:'Unknown? leave blank'}));
  row.append(labelInput('unit','Unit / basis',item.unit||'',{maxlength:'30',placeholder:'kW, m³/min, L/min, m³/h'}));
  row.append(labelInput('demandFactor','Demand factor (0–1)',item.demandFactor??'',{type:'number',min:'0',max:'1',step:'0.01',placeholder:'Blank = 1.0'}));
  row.append(selectField('status','Evidence status',['to_verify','supplier_confirmed','site_confirmed','engineer_reviewed'],item.status||'to_verify'));
  row.append(labelInput('source','Evidence / source',item.source||'',{maxlength:'180',placeholder:'Datasheet, survey, drawing ref'}));
  const remove=node('button',{type:'button',class:'secondary fw-remove'},'Remove');remove.addEventListener('click',()=>{row.remove();render();});row.append(remove);list.append(row);
 };
 (Array.isArray(saved.requirements)?saved.requirements:[]).forEach(addRow);
 const add=node('button',{type:'button',class:'secondary'},'Add utility requirement');add.addEventListener('click',()=>{addRow();render();});
 sec.append(list,add,node('h3',{},'03 · Preliminary demand summary'));
 const result=node('div',{class:'fw-utility-result','aria-live':'polite'});sec.append(result);
 sec.append(node('h3',{},'04 · Engineering review checklist'));
 const checks=node('ul',{class:'fw-utility-checklist'});
 ['Confirm equipment electrical nameplates and starting currents','Confirm site incoming capacity, phases, protection and earthing','Confirm compressed-air pressure, quality, flow and peak demand','Confirm water, drainage, cooling and discharge conditions','Confirm ventilation, extraction, heat rejection and make-up air','Confirm network topology, cable routes, segmentation and coverage','Confirm fire strategy, egress, access and statutory requirements','Confirm structural loading, floor flatness, anchoring and vibration','Obtain qualified engineering review before procurement or installation'].forEach(x=>checks.append(node('li',{},x)));
 sec.append(checks);host.append(sec);form.insertBefore(host,form.querySelector('.fw-savebar'));
 const read=()=>{
  const requirements=[...list.querySelectorAll('[data-utility-row]')].map(r=>{const get=n=>r.querySelector('[name="'+n+'"]')?.value?.trim()||'';return {id:r.dataset.recordId,system:get('system'),name:get('requirementName'),asset:get('servedAsset')||null,value:number(get('value')),unit:get('unit'),demandFactor:number(get('demandFactor')),status:get('status'),source:get('source')||null};}).filter(r=>r.name||r.asset||r.value!==null||r.unit||r.source);
  return {electrical:{supplyVoltageV:number(electrical.querySelector('[name="supplyVoltageV"]').value),powerFactor:number(electrical.querySelector('[name="powerFactor"]').value)},requirements};
 };
 const render=()=>{
  const data=read(),out=result;out.replaceChildren();
  const valid=validateFactoryUtilities(data);
  if(!valid.valid){valid.errors.forEach(e=>out.append(node('p',{class:'fw-message bad'},e.message)));return;}
  const calc=calculateFactoryUtilities(data),s=calc.summary,k=node('div',{class:'fw-kpis'});
  [['Requirements',s.requirementCount],['Quantified',s.quantifiedCount],['Still unquantified',s.unquantifiedCount],['Evidence engineer-reviewed',s.evidenceStatuses.engineer_reviewed]].forEach(([a,b])=>{const c=node('div');c.append(node('span',{},a),node('b',{},String(b)));k.append(c);});out.append(k);
  if(s.electricalDiversifiedKw!==null){const p=node('p',{},'Indicative diversified electrical load: '+s.electricalDiversifiedKw+' kW');out.append(p);}
  if(s.estimatedThreePhaseCurrentA!==null)out.append(node('p',{},'Indicative three-phase current: '+s.estimatedThreePhaseCurrentA+' A'));
  if(calc.aggregates.length){const table=node('table',{class:'fw-utility-table'}),thead=node('thead'),tr=node('tr');['System','Unit','Entered total','Diversified total','Rows'].forEach(x=>tr.append(node('th',{},x)));thead.append(tr);table.append(thead);const body=node('tbody');calc.aggregates.forEach(a=>{const row=node('tr');[a.system,a.unit,String(a.rawTotal),String(a.diversifiedTotal),String(a.items)].forEach(x=>row.append(node('td',{},x)));body.append(row);});table.append(body);out.append(table);}
  calc.warnings.forEach(w=>out.append(node('p',{class:'muted'},w)));
 };
 host.addEventListener('input',render);host.addEventListener('change',render);render();
 return {read,validate:()=>{const data=read(),empty=!data.requirements.length&&data.electrical.supplyVoltageV===null&&data.electrical.powerFactor===null;return empty?{valid:true,errors:[]}:validateFactoryUtilities(data);}};
}
