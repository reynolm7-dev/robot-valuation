import {calculateProductionReadiness,validateProductionReadiness,READINESS_AREAS,GATE_STATUSES,GATE_PRIORITIES} from './engine/factory-readiness.js';
const el=(tag,attrs={},text='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text!=='')n.textContent=text;return n;};
const uid=()=>globalThis.crypto?.randomUUID?.()||'launch-'+Date.now()+'-'+Math.random().toString(16).slice(2);
const field=(name,label,value='',type='text')=>{const l=el('label',{},label),i=el('input',{name,type});if(value!==''&&value!=null)i.value=value;l.append(i);return l;};
const select=(name,label,values,value)=>{const l=el('label',{},label),s=el('select',{name});values.forEach(v=>s.append(el('option',{value:v},v.replaceAll('_',' '))));s.value=value||values[0];l.append(s);return l;};
const val=(root,name)=>root.querySelector('[name="'+name+'"]')?.value?.trim()||'';
export function mountFactoryReadiness(root,profile={}) {
 const form=root.querySelector('#fwProfile'),saved=profile.site?.readiness||{},host=el('div',{id:'fwReadiness'}),section=el('section',{class:'fw-section fw-readiness-section'});
 const header=el('div',{class:'fw-section-head'});header.append(el('span',{},'14'));const intro=el('div');intro.append(el('h2',{},'Operational readiness & production launch'),el('p',{class:'muted'},'Establish the evidence-backed gates between commissioning and a controlled production launch.'));header.append(intro);section.append(header);
 const gates=el('div',{class:'fw-readiness-gates'}),trials=el('div',{class:'fw-readiness-trials'}),ramp=el('div',{class:'fw-readiness-ramp'}),summary=el('div',{class:'fw-readiness-summary','aria-live':'polite'});
 const addGate=(g={})=>{const card=el('article',{class:'fw-readiness-gate','data-gate':'','data-record-id':g.id||uid()});card.append(el('h4',{},g.name||'Readiness gate'));const grid=el('div',{class:'fw-fields fw-readiness-fields'});
 grid.append(field('gateName','Gate / requirement',g.name||''),select('gateArea','Area',READINESS_AREAS,g.area||'equipment'),select('gatePriority','Priority',GATE_PRIORITIES,g.priority||'major'),select('gateStatus','Status',GATE_STATUSES,g.status||'not_started'),field('gateOwner','Owner',g.owner||''),field('gateDue','Due date',g.dueDate||'','date'),field('gateEvidence','Evidence reference',g.evidence||''),field('gateWaiverBy','Waiver approver',g.waivedBy||''));
 const notes=el('label',{},'Waiver reason / notes'),ta=el('textarea',{name:'gateWaiverReason',rows:'2',maxlength:'1200'});ta.value=g.waiverReason||g.notes||'';notes.append(ta);grid.append(notes);
 const remove=el('button',{type:'button',class:'secondary'},'Remove gate');remove.addEventListener('click',()=>{card.remove();render();});card.append(grid,remove);gates.append(card);};
 const addTrial=(t={})=>{const card=el('div',{class:'fw-repeat-row fw-readiness-trial','data-trial':'','data-record-id':t.id||uid()});
 card.append(field('trialName','Trial / product variant',t.name||''),field('trialDate','Date',t.date||'','date'),field('plannedQuantity','Planned quantity',t.plannedQuantity??'','number'),field('goodQuantity','Good units',t.goodQuantity??'','number'),field('scrapQuantity','Scrap units',t.scrapQuantity??'','number'),field('runHours','Run hours',t.runHours??'','number'),field('trialNotes','Notes',t.notes||''));
 const rm=el('button',{type:'button',class:'secondary'},'Remove');rm.addEventListener('click',()=>{card.remove();render();});card.append(rm);trials.append(card);};
 const addRamp=(m={})=>{const card=el('div',{class:'fw-repeat-row fw-readiness-ramp-row','data-ramp':'','data-record-id':m.id||uid()});
 card.append(field('rampName','Ramp milestone',m.name||''),field('rampDate','Target date',m.dueDate||'','date'),field('targetOutput','Target output',m.targetOutput??'','number'),field('actualOutput','Actual output',m.actualOutput??'','number'),field('rampUnit','Output unit',m.unit||'units'),select('rampStatus','Status',['planned','achieved','at_risk','missed'],m.status||'planned'));
 const rm=el('button',{type:'button',class:'secondary'},'Remove');rm.addEventListener('click',()=>{card.remove();render();});card.append(rm);ramp.append(card);};
 (saved.gates||[]).forEach(addGate);(saved.trials||[]).forEach(addTrial);(saved.rampPlan||[]).forEach(addRamp);
 const add=(label,fn)=>{const b=el('button',{type:'button',class:'secondary'},label);b.addEventListener('click',()=>{fn();render();});section.append(b);};
 section.append(el('h3',{},'01 · Production launch gates'),el('p',{class:'muted'},'Examples: facility and utilities verified, equipment accepted, trained operators, approved materials, controlled process instructions, quality checks, maintenance and safety reviews.'));
 section.append(gates);add('Add readiness gate',()=>addGate());
 section.append(el('h3',{},'02 · Pilot and production trial results'),el('p',{class:'muted'},'Record actual quantities and run time. First-pass yield and good units/hour are descriptive calculations, not validated OEE or guaranteed capacity.'));
 section.append(trials);add('Add production trial',()=>addTrial());
 section.append(el('h3',{},'03 · Production ramp plan'),el('p',{class:'muted'},'Set output targets by date and compare entered actual output in the same unit.'));
 section.append(ramp);add('Add ramp milestone',()=>addRamp());
 section.append(el('h3',{},'04 · Launch readiness summary'),summary);
 section.append(el('p',{class:'fw-readiness-warning'},'A review-ready result means only that the recorded checklist has no open gates. It is not regulatory approval, engineering certification, safety clearance or permission to operate. Obtain all required competent-person inspections and formal approvals before production.'));
 host.append(section);form.insertBefore(host,form.querySelector('.fw-savebar'));
 const read=()=>({
 gates:[...gates.querySelectorAll('[data-gate]')].map(c=>({id:c.dataset.recordId,name:val(c,'gateName'),area:val(c,'gateArea'),priority:val(c,'gatePriority'),status:val(c,'gateStatus'),owner:val(c,'gateOwner')||null,dueDate:val(c,'gateDue')||null,evidence:val(c,'gateEvidence')||null,waivedBy:val(c,'gateWaiverBy')||null,waiverReason:val(c,'gateWaiverReason')||null})).filter(x=>x.name),
 trials:[...trials.querySelectorAll('[data-trial]')].map(c=>{const num=n=>val(c,n)===''?undefined:Number(val(c,n));return {id:c.dataset.recordId,name:val(c,'trialName'),date:val(c,'trialDate'),plannedQuantity:num('plannedQuantity'),goodQuantity:num('goodQuantity'),scrapQuantity:num('scrapQuantity'),runHours:num('runHours'),notes:val(c,'trialNotes')||null};}).filter(x=>x.name),
 rampPlan:[...ramp.querySelectorAll('[data-ramp]')].map(c=>{const n=val(c,'targetOutput'),a=val(c,'actualOutput');return {id:c.dataset.recordId,name:val(c,'rampName'),dueDate:val(c,'rampDate'),targetOutput:n===''?undefined:Number(n),actualOutput:a===''?undefined:Number(a),unit:val(c,'rampUnit'),targetUnit:val(c,'rampUnit'),status:val(c,'rampStatus')};}).filter(x=>x.name)
 });
 const render=()=>{summary.replaceChildren();const data=read(),v=validateProductionReadiness(data);if(!v.valid){v.errors.forEach(x=>summary.append(el('p',{class:'fw-message bad'},x.message)));return;}const out=calculateProductionReadiness(data),s=out.summary,k=el('div',{class:'fw-kpis'});[['Gates ready',s.readinessPercent+'%'],['Open critical',s.criticalOpen],['Open major',s.majorOpen],['Blocked',s.blockedGates],['Pilot trials',s.trialCount],['Launch review',s.launchGateStatus.replaceAll('_',' ')]].forEach(([a,b])=>{const d=el('div');d.append(el('span',{},a),el('b',{},String(b)));k.append(d);});summary.append(k);
 out.trials.forEach(t=>summary.append(el('p',{class:'muted'},t.name+': '+(t.firstPassYield==null?'Yield n/a':'First-pass yield '+t.firstPassYield+'%')+' · '+(t.goodUnitsPerHour==null?'Throughput n/a':t.goodUnitsPerHour+' good units/hour')+' · '+(t.targetAttainment==null?'Target attainment n/a':t.targetAttainment+'%'))));
 out.ramp.forEach(m=>summary.append(el('p',{class:'muted'},m.name+': '+(m.attainment==null?'Attainment n/a':m.attainment+'% of target'))));out.warnings.forEach(w=>summary.append(el('p',{class:'muted'},w)));
 };
 host.addEventListener('input',render);host.addEventListener('change',render);render();
 return {read,validate:()=>validateProductionReadiness(read())};
}
