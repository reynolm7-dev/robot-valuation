import { calculateFactoryLayout, validateFactoryLayout, validateInfrastructureRequirements } from './engine/factory-layout.js';

const el=(tag,attrs={},text='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text)n.textContent=text;return n;};
const uid=()=>globalThis.crypto?.randomUUID?.()||'layout-'+Date.now()+'-'+Math.random().toString(16).slice(2);
const num=(v)=>v===''?null:Number(v);
const field=(name,label,value,attrs={})=>{const l=el('label',{},label),i=el('input',{name,...attrs});if(value!==null&&value!==undefined&&value!=='')i.value=value;l.append(i);return l;};
const section=(title,desc)=>{const s=el('section',{class:'fw-section fw-layout-section'}),h=el('div',{class:'fw-section-head'});h.append(el('span',{},'09'));const c=el('div');c.append(el('h2',{},title),el('p',{class:'muted'},desc));h.append(c);s.append(h);return s;};

export function mountFactoryLayout(root,profile={}) {
 const form=root.querySelector('#fwProfile'), site=profile.site||{}, saved=site.layout||{};
 const host=el('div',{id:'fwLayout'});
 const sec=section('Factory layout and infrastructure','Set the building envelope, place rectangular work zones and record site-service requirements. Dimensions are in metres.');
 const footprint=el('div',{class:'fw-fields'});
 footprint.append(field('footprintWidth','Internal width (m)',saved.footprint?.width,{type:'number',min:'0.1',step:'0.1',required:'required'}),
   field('footprintDepth','Internal depth (m)',saved.footprint?.depth,{type:'number',min:'0.1',step:'0.1',required:'required'}));
 sec.append(el('h3',{},'01 · Building footprint'),footprint);
 const zones=el('div',{class:'fw-repeat-list',id:'fwLayoutZones'});
 const steps=()=>[...form.querySelectorAll('[data-step-row]')].map((r,i)=>({id:r.dataset.recordId,name:r.querySelector('[name="stepName"]')?.value?.trim()||'Process '+(i+1),order:i+1}));
 const addZone=(z={})=>{
  const row=el('div',{class:'fw-repeat-row fw-layout-zone','data-zone-row':'','data-record-id':z.id||uid()});
  row.append(field('zoneName','Zone / workstation',z.name||'',{maxlength:'100',placeholder:'e.g. CNC cell'}));
  const l=el('label',{},'Linked process step'),sel=el('select',{name:'zoneStep'});sel.append(el('option',{value:''},'Not linked'));
  steps().forEach(s=>sel.append(el('option',{value:s.id},s.name)));sel.value=z.processStepId||'';l.append(sel);row.append(l);
  [['x','X position (m)'],['y','Y position (m)'],['width','Width (m)'],['depth','Depth (m)']].forEach(([k,label])=>row.append(field(k,label,z[k]??'',{type:'number',step:'0.1',min:k==='x'||k==='y'?'0':'0.1'})));
  const rm=el('button',{type:'button',class:'secondary fw-remove'},'Remove');rm.addEventListener('click',()=>{row.remove();render();});row.append(rm);zones.append(row);
 };
 (Array.isArray(saved.zones)?saved.zones:[]).forEach(addZone);
 const add=el('button',{type:'button',class:'secondary'},'Add layout zone');add.addEventListener('click',()=>{addZone();render();});
 sec.append(el('h3',{},'02 · Workstations and zones'),el('p',{class:'muted'},'Coordinates start at the top-left corner. Zones are simple axis-aligned rectangles; rotation is not modelled.'),zones,add);
 const result=el('div',{id:'fwLayoutResult',class:'fw-layout-result','aria-live':'polite'});
 sec.append(el('h3',{},'03 · Space plan'),result);
 const infra=el('div',{class:'fw-repeat-list',id:'fwInfrastructure'});
 const addInfra=(item={})=>{
  const row=el('div',{class:'fw-repeat-row fw-infra-row','data-infra-row':'','data-record-id':item.id||uid()});
  const cat=el('label',{},'Service category'),sel=el('select',{name:'infraCategory'});
  ['Electrical','Compressed air','Water / drainage','Ventilation / extraction','Network / data','Fire / life safety','Other'].forEach(v=>sel.append(el('option',{value:v},v)));sel.value=item.category||'Electrical';cat.append(sel);row.append(cat);
  row.append(field('requirement','Requirement',item.requirement||'',{maxlength:'140',placeholder:'e.g. Three-phase supply capacity'}));
  row.append(field('value','Value (if known)',item.value??'',{type:'number',min:'0',step:'any',placeholder:'Leave blank if unknown'}));
  row.append(field('unit','Unit',item.unit||'',{maxlength:'24',placeholder:'kW, bar, L/min, drops'}));
  const source=el('label',{},'Evidence / source'),input=el('input',{name:'infraSource',maxlength:'160',placeholder:'Vendor datasheet / site survey'});input.value=item.source||'';source.append(input);row.append(source);
  const rm=el('button',{type:'button',class:'secondary fw-remove'},'Remove');rm.addEventListener('click',()=>row.remove());row.append(rm);infra.append(row);
 };
 (Array.isArray(saved.infrastructure)?saved.infrastructure:[]).forEach(addInfra);
 const addI=el('button',{type:'button',class:'secondary'},'Add infrastructure requirement');addI.addEventListener('click',()=>addInfra());
 sec.append(el('h3',{},'04 · Infrastructure requirements'),el('p',{class:'muted'},'Record requirements from equipment datasheets, landlord information or engineering surveys. Blank values remain unknown; this tool does not infer electrical, air, water or ventilation loads.'),infra,addI);
 host.append(sec);form.insertBefore(host,form.querySelector('.fw-savebar'));

 const read=()=>{
  const width=num(footprint.querySelector('[name="footprintWidth"]').value),depth=num(footprint.querySelector('[name="footprintDepth"]').value);
  const zoneRows=[...zones.querySelectorAll('[data-zone-row]')].map(r=>({id:r.dataset.recordId,name:r.querySelector('[name="zoneName"]').value.trim(),processStepId:r.querySelector('[name="zoneStep"]').value||null,x:num(r.querySelector('[name="x"]').value),y:num(r.querySelector('[name="y"]').value),width:num(r.querySelector('[name="width"]').value),depth:num(r.querySelector('[name="depth"]').value)})).filter(z=>z.name||z.x!==null||z.y!==null||z.width!==null||z.depth!==null);
  const infrastructure=[...infra.querySelectorAll('[data-infra-row]')].map(r=>({id:r.dataset.recordId,category:r.querySelector('[name="infraCategory"]').value,requirement:r.querySelector('[name="requirement"]').value.trim(),value:num(r.querySelector('[name="value"]').value),unit:r.querySelector('[name="unit"]').value.trim(),source:r.querySelector('[name="infraSource"]').value.trim()})).filter(x=>x.requirement||x.unit||x.value!==null||x.source);
  return {footprint:{width,depth},zones:zoneRows,infrastructure};
 };
 const render=()=>{
  const currentSteps=steps();
  [...zones.querySelectorAll('[name="zoneStep"]')].forEach(select=>{const selected=select.value;select.replaceChildren(el('option',{value:''},'Not linked'));currentSteps.forEach(s=>select.append(el('option',{value:s.id},s.name)));select.value=selected;});
  const data=read(),s=currentSteps,out=result;out.replaceChildren();
  if(!Number.isFinite(data.footprint.width)||!Number.isFinite(data.footprint.depth)||data.footprint.width<=0||data.footprint.depth<=0){out.append(el('p',{class:'muted'},'Enter a positive footprint width and depth to see the plan.'));return;}
  const calc=calculateFactoryLayout({footprint:data.footprint,zones:data.zones,processSteps:s});
  if(!calc.valid){calc.errors.forEach(e=>out.append(el('p',{class:'fw-message bad'},e.message)));return;}
  const k=el('div',{class:'fw-kpis'});
  [['Gross footprint',calc.summary.footprintArea.toLocaleString()+' m²'],['Assigned zone area',calc.summary.assignedArea.toLocaleString()+' m²'],['Remaining area',calc.summary.remainingArea.toLocaleString()+' m²'],['Assigned area',calc.summary.utilisationPercent+'%']].forEach(([a,b])=>{const c=el('div');c.append(el('span',{},a),el('b',{},b));k.append(c);});out.append(k);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox',`0 0 ${data.footprint.width} ${data.footprint.depth}`);svg.setAttribute('role','img');svg.setAttribute('aria-label','Scaled schematic of factory footprint and placed zones');svg.classList.add('fw-layout-svg');
  const bg=document.createElementNS(svg.namespaceURI,'rect');bg.setAttribute('x','0');bg.setAttribute('y','0');bg.setAttribute('width',data.footprint.width);bg.setAttribute('height',data.footprint.depth);bg.setAttribute('fill','none');bg.setAttribute('stroke','currentColor');bg.setAttribute('stroke-width',Math.max(data.footprint.width,data.footprint.depth)*.006);svg.append(bg);
  calc.zones.forEach(z=>{const r=document.createElementNS(svg.namespaceURI,'rect');[['x',z.x],['y',z.y],['width',z.width],['height',z.depth],['fill','#a98242'],['fill-opacity','.24'],['stroke','#a98242'],['stroke-width',Math.max(data.footprint.width,data.footprint.depth)*.004]].forEach(([a,v])=>r.setAttribute(a,v));svg.append(r);const t=document.createElementNS(svg.namespaceURI,'text');t.setAttribute('x',z.x+z.width/2);t.setAttribute('y',z.y+z.depth/2);t.setAttribute('text-anchor','middle');t.setAttribute('dominant-baseline','middle');t.setAttribute('font-size',Math.max(data.footprint.width,data.footprint.depth)*.025);t.textContent=z.name;svg.append(t);});
  out.append(svg);
  if(calc.flow.length){out.append(el('h4',{},'Process flow · straight-line centre distances'));calc.flow.forEach(f=>out.append(el('p',{class:'muted'},f.from+' → '+f.to+': '+f.distanceMetres+' m')));}
  calc.warnings.forEach(w=>out.append(el('p',{class:'muted'},w)));
 };
 host.addEventListener('input',render);host.addEventListener('change',render);render();
 return {read,validate:()=>{const data=read(),s=steps(),untouched=data.footprint.width===null&&data.footprint.depth===null&&data.zones.length===0;const layout=untouched?{valid:true,errors:[]}:validateFactoryLayout({footprint:data.footprint,zones:data.zones,processSteps:s});const requirements=validateInfrastructureRequirements(data.infrastructure);return {valid:layout.valid&&requirements.valid,errors:[...layout.errors,...requirements.errors]};}};
}
