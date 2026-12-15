import { calculateFactoryProject, validateFactoryProject, PROJECT_STATUSES, PROJECT_PHASES, CHECK_STATUSES } from './engine/factory-project.js';
const node=(tag,attrs={},value='')=>{const n=document.createElement(tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(value!==''&&value!=null)n.textContent=value;return n;};
const uid=()=>globalThis.crypto?.randomUUID?.()||'project-'+Date.now()+'-'+Math.random().toString(16).slice(2);
const input=(name,label,value='',type='text')=>{const l=node('label',{},label),i=node('input',{name,type});if(value!==''&&value!=null)i.value=value;l.append(i);return l;};
const select=(name,label,values,value,labels={})=>{const l=node('label',{},label),s=node('select',{name});values.forEach(v=>s.append(node('option',{value:v},labels[v]||v.replaceAll('_',' '))));s.value=value||values[0];l.append(s);return l;};
const readFields=(root,names)=>Object.fromEntries(names.map(name=>[name,root.querySelector('[name="'+name+'"]')?.value?.trim()||'']));
export function mountFactoryProject(root,profile={}) {
 const form=root.querySelector('#fwProfile'),saved=profile.site?.project||{};
 const host=node('div',{id:'fwProject'}),sec=node('section',{class:'fw-section fw-project-section'});
 const head=node('div',{class:'fw-section-head'});head.append(node('span',{},'13'));const copy=node('div');copy.append(node('h2',{},'Project execution and commissioning'),node('p',{class:'muted'},'Coordinate delivery, installation, integration, testing, training and handover. Record owners, dates, blockers and evidence-backed acceptance.'));head.append(copy);sec.append(head);
 sec.append(node('h3',{},'01 · Project work packages'),node('p',{class:'muted'},'Break the factory build into accountable packages. Dependencies are tracked; this is a planning view, not a critical-path scheduler.'));
 const packages=node('div',{class:'fw-project-packages'}),checks=node('div',{class:'fw-project-checks'}),milestones=node('div',{class:'fw-project-milestones'}),summary=node('div',{class:'fw-project-result','aria-live':'polite'});
 const packageNames=['Site preparation','Equipment delivery and inspection','Equipment installation','Utilities connection and verification','Controls and systems integration','Safety validation','Production testing','Operator training','Operational handover'];
 const addPackage=(p={})=>{
  const card=node('article',{class:'fw-project-package','data-project-package':'','data-record-id':p.id||uid()});
  const top=node('div',{class:'fw-project-package-head'});top.append(node('strong',{},p.name||'New work package'));
  const remove=node('button',{type:'button',class:'secondary fw-remove'},'Remove');remove.addEventListener('click',()=>{card.remove();render();});top.append(remove);card.append(top);
  const fields=node('div',{class:'fw-fields fw-project-fields'});
  fields.append(input('packageName','Work package',p.name||''));
  fields.append(select('phase','Phase',PROJECT_PHASES,p.phase||'installation',{site_preparation:'Site preparation',delivery:'Delivery',installation:'Installation',integration:'Integration',utilities:'Utilities',safety:'Safety',testing:'Testing',training:'Training',handover:'Handover',other:'Other'}));
  fields.append(input('owner','Owner',p.owner||''));
  fields.append(select('packageStatus','Status',PROJECT_STATUSES,p.status||'not_started'));
  fields.append(input('plannedStart','Planned start',p.plannedStart||'','date'));
  fields.append(input('plannedFinish','Planned finish',p.plannedFinish||'','date'));
  fields.append(input('actualStart','Actual start',p.actualStart||'','date'));
  fields.append(input('actualFinish','Actual finish',p.actualFinish||'','date'));
  fields.append(input('packageSupplier','Supplier / contractor',p.supplier||''));
  fields.append(input('packageReference','PO / delivery / work ref.',p.reference||''));
  fields.append(input('packageEvidence','Evidence / document reference',p.evidence||''));
  const deps=node('label',{},'Depends on');const depSelect=node('select',{name:'dependencies',multiple:'multiple',size:'3'});
  packages.querySelectorAll('[data-project-package]').forEach(other=>{if(other===card)return;const id=other.dataset.recordId;depSelect.append(node('option',{value:id},other.querySelector('input[name="packageName"]')?.value||'Existing package'));});
  (p.dependencies||[]).forEach(id=>{const o=depSelect.querySelector('option[value="'+id+'"]');if(o)o.selected=true;});deps.append(depSelect);fields.append(deps);
  const notes=node('label',{},'Scope, blockers and notes');const ta=node('textarea',{name:'packageNotes',rows:'2',maxlength:'1200'});ta.value=p.notes||'';notes.append(ta);fields.append(notes);
  const acceptance=node('div',{class:'fw-project-acceptance'});acceptance.append(node('h4',{},'Acceptance record (required for Accepted status)'));
  const acceptFields=node('div',{class:'fw-fields'});acceptFields.append(input('acceptanceName','Accepted by',p.acceptanceName||''),input('acceptanceDate','Acceptance date',p.acceptanceDate||'','date'));acceptance.append(acceptFields);
  card.append(fields,acceptance);packages.append(card);
 };
 const addCheck=(c={})=>{
  const row=node('div',{class:'fw-repeat-row fw-project-check','data-project-check':'','data-record-id':c.id||uid()});
  row.append(input('checkName','Commissioning check',c.name||''),select('checkStatus','Result',CHECK_STATUSES,c.status||'not_checked'),input('checkedBy','Checked by',c.checkedBy||''),input('checkedAt','Check date',c.checkedAt||'','date'),input('checkEvidence','Evidence reference',c.evidence||''));
  const rm=node('button',{type:'button',class:'secondary fw-remove'},'Remove');rm.addEventListener('click',()=>{row.remove();render();});row.append(rm);checks.append(row);
 };
 const addMilestone=(m={})=>{
  const row=node('div',{class:'fw-repeat-row fw-project-milestone','data-project-milestone':'','data-record-id':m.id||uid()});
  row.append(input('milestoneName','Milestone',m.name||''),input('dueDate','Due date',m.dueDate||'','date'),select('milestoneStatus','Status',['planned','achieved','at_risk','missed'],m.status||'planned'));
  const rm=node('button',{type:'button',class:'secondary fw-remove'},'Remove');rm.addEventListener('click',()=>{row.remove();render();});row.append(rm);milestones.append(row);
 };
 (saved.packages||[]).forEach(addPackage);(saved.commissioningChecks||[]).forEach(addCheck);(saved.milestones||[]).forEach(addMilestone);
 const addP=node('button',{type:'button',class:'secondary'},'Add work package');addP.addEventListener('click',()=>{addPackage();render();});
 sec.append(packages,addP,node('h3',{},'02 · Milestones'),milestones);
 const addM=node('button',{type:'button',class:'secondary'},'Add milestone');addM.addEventListener('click',()=>{addMilestone();render();});sec.append(addM,node('h3',{},'03 · Commissioning and acceptance checks'),node('p',{class:'muted'},'A passed check requires a named checker, date and evidence reference. Mark items not applicable only with an appropriate documented basis in your project records.'));
 sec.append(checks);const addC=node('button',{type:'button',class:'secondary'},'Add commissioning check');addC.addEventListener('click',()=>{addCheck();render();});sec.append(addC,node('h3',{},'04 · Execution summary'),summary);
 const controls=node('ul',{class:'fw-project-checklist'});
 ['Approved technical scope and revision-controlled drawings','Site access, permits, RAMS and contractor inductions complete','Equipment received, damage inspected and serials recorded','Utilities verified by competent personnel against approved design','Installation and integration completed against supplier requirements','Risk assessments, guarding, interlocks and emergency stops validated','Factory acceptance / site acceptance tests recorded and exceptions closed','Operators and maintenance personnel trained; manuals and spares handed over','Outstanding defects, warranties, service contacts and ownership transferred'].forEach(x=>controls.append(node('li',{},x)));
 sec.append(node('h3',{},'05 · Handover controls'),controls);
 const warning=node('p',{class:'fw-project-warning'},'Halberd records project evidence and progress. It does not certify machinery, electrical installations, pressure systems, fire safety or legal compliance. Competent professionals and relevant authorities must perform required inspections and approvals.');sec.append(warning);host.append(sec);form.insertBefore(host,form.querySelector('.fw-savebar'));
 const read=()=>({
  packages:[...packages.querySelectorAll('[data-project-package]')].map(card=>{
   const f=readFields(card,['packageName','phase','owner','packageStatus','plannedStart','plannedFinish','actualStart','actualFinish','packageSupplier','packageReference','packageEvidence','packageNotes','acceptanceName','acceptanceDate']);
   return {id:card.dataset.recordId,name:f.packageName,phase:f.phase,owner:f.owner||null,status:f.packageStatus,plannedStart:f.plannedStart||null,plannedFinish:f.plannedFinish||null,actualStart:f.actualStart||null,actualFinish:f.actualFinish||null,supplier:f.packageSupplier||null,reference:f.packageReference||null,evidence:f.packageEvidence||null,notes:f.packageNotes||null,dependencies:[...card.querySelector('[name="dependencies"]').selectedOptions].map(x=>x.value),acceptanceName:f.acceptanceName||null,acceptanceDate:f.acceptanceDate||null};
  }).filter(p=>p.name),
  commissioningChecks:[...checks.querySelectorAll('[data-project-check]')].map(row=>{const f=readFields(row,['checkName','checkStatus','checkedBy','checkedAt','checkEvidence']);return {id:row.dataset.recordId,name:f.checkName,status:f.checkStatus,checkedBy:f.checkedBy||null,checkedAt:f.checkedAt||null,evidence:f.checkEvidence||null};}).filter(x=>x.name),
  milestones:[...milestones.querySelectorAll('[data-project-milestone]')].map(row=>{const f=readFields(row,['milestoneName','dueDate','milestoneStatus']);return {id:row.dataset.recordId,name:f.milestoneName,dueDate:f.dueDate,status:f.milestoneStatus};}).filter(x=>x.name)
 });
 const render=()=>{summary.replaceChildren();const data=read(),v=validateFactoryProject(data);if(!v.valid){v.errors.forEach(e=>summary.append(node('p',{class:'fw-message bad'},e.message)));return;}const s=calculateFactoryProject(data).summary,k=node('div',{class:'fw-kpis'});[['Packages complete',s.completionPercent+'%'],['Accepted',s.acceptedPackages],['Blocked',s.blockedPackages],['Commissioning checks passed',s.passedChecks+'/'+s.commissioningCheckCount],['Milestones achieved',s.achievedMilestones+'/'+s.milestoneCount],['Readiness',s.readiness.replaceAll('_',' ')]].forEach(([a,b])=>{const c=node('div');c.append(node('span',{},a),node('b',{},String(b)));k.append(c);});summary.append(k);calculateFactoryProject(data).warnings.forEach(w=>summary.append(node('p',{class:'muted'},w)));};
 host.addEventListener('input',render);host.addEventListener('change',render);render();
 return {read,validate:()=>{const v=validateFactoryProject(read());return v;}};
}
