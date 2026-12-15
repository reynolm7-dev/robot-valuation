export const READINESS_AREAS=['site','equipment','utilities','people','materials','process','quality','safety','maintenance','documentation','other'];
export const GATE_STATUSES=['not_started','in_progress','ready','blocked','waived'];
export const GATE_PRIORITIES=['critical','major','minor'];
const okDate=v=>{if(!v)return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const [y,m,d]=v.split('-').map(Number);const parsed=new Date(Date.UTC(y,m-1,d));return parsed.getUTCFullYear()===y&&parsed.getUTCMonth()===m-1&&parsed.getUTCDate()===d;};
const unique=a=>new Set(a).size===a.length;
const result=errors=>({valid:!errors.length,errors:errors.map(message=>({message}))});

export function validateProductionReadiness(input={}) {
 const errors=[],gates=Array.isArray(input.gates)?input.gates:[],trials=Array.isArray(input.trials)?input.trials:[],ramp=Array.isArray(input.rampPlan)?input.rampPlan:[];
 if(!unique(gates.map(x=>x.id)))errors.push('Readiness gate IDs must be unique.');
 for(const g of gates){
  if(!g.id||!g.name?.trim())errors.push('Every readiness gate needs a stable ID and name.');
  if(!READINESS_AREAS.includes(g.area))errors.push('Choose a valid readiness area.');
  if(!GATE_STATUSES.includes(g.status))errors.push('Choose a valid readiness status.');
  if(!GATE_PRIORITIES.includes(g.priority))errors.push('Choose a valid readiness priority.');
  if(!okDate(g.dueDate))errors.push('Gate due dates must use YYYY-MM-DD.');
  if(g.status==='ready'&&(!g.evidence?.trim()||!g.owner?.trim()))errors.push('A ready gate requires an owner and evidence reference.');
  if(g.status==='waived'&&(!g.waiverReason?.trim()||!g.waivedBy?.trim()))errors.push('A waived gate requires a documented reason and approver.');
 }
 if(!unique(trials.map(x=>x.id)))errors.push('Production trial IDs must be unique.');
 for(const t of trials){
  if(!t.id||!t.name?.trim()||!okDate(t.date)||!t.date)errors.push('Every production trial needs a name and valid date.');
  for(const key of ['plannedQuantity','goodQuantity','scrapQuantity','runHours']){
   if(t[key]!==undefined&&t[key]!==null&&(!Number.isFinite(t[key])||t[key]<0))errors.push('Trial quantities and run hours must be non-negative numbers.');
  }
  if(t.plannedQuantity!==undefined&&t.goodQuantity!==undefined&&t.scrapQuantity!==undefined&&t.goodQuantity+t.scrapQuantity>t.plannedQuantity)errors.push('Good and scrap quantities cannot exceed the planned trial quantity.');
  if(t.runHours===0)errors.push('Trial run hours must be greater than zero.');
 }
 if(!unique(ramp.map(x=>x.id)))errors.push('Ramp milestone IDs must be unique.');
 for(const m of ramp){
  if(!m.id||!m.name?.trim()||!m.dueDate||!okDate(m.dueDate))errors.push('Every ramp milestone needs a name and valid due date.');
  for(const key of ['targetOutput','actualOutput'])if(m[key]!==undefined&&m[key]!==null&&(!Number.isFinite(m[key])||m[key]<0))errors.push('Ramp output values must be non-negative numbers.');
  if(m.unit&&m.targetUnit&&m.unit!==m.targetUnit)errors.push('Ramp target and actual output units must match.');
 }
 return result(errors);
}

export function calculateProductionReadiness(input={}) {
 const gates=Array.isArray(input.gates)?input.gates:[],trials=Array.isArray(input.trials)?input.trials:[],ramp=Array.isArray(input.rampPlan)?input.rampPlan:[];
 const unresolved=gates.filter(g=>g.status!=='ready'&&g.status!=='waived');
 const criticalOpen=unresolved.filter(g=>g.priority==='critical'),majorOpen=unresolved.filter(g=>g.priority==='major');
 const validWaivers=gates.filter(g=>g.status==='waived'&&g.waiverReason?.trim()&&g.waivedBy?.trim()).length;
 const trialResults=trials.map(t=>({
  id:t.id,name:t.name,date:t.date,plannedQuantity:t.plannedQuantity??null,goodQuantity:t.goodQuantity??null,
  scrapQuantity:t.scrapQuantity??null,runHours:t.runHours??null,
  firstPassYield:t.goodQuantity!=null&&t.goodQuantity+t.scrapQuantity>0?Number((t.goodQuantity/(t.goodQuantity+t.scrapQuantity)*100).toFixed(1)):null,
  goodUnitsPerHour:t.goodQuantity!=null&&t.runHours>0?Number((t.goodQuantity/t.runHours).toFixed(2)):null,
  targetAttainment:t.goodQuantity!=null&&t.plannedQuantity>0?Number((t.goodQuantity/t.plannedQuantity*100).toFixed(1)):null
 }));
 const rampResults=ramp.map(m=>({...m,attainment:m.actualOutput!=null&&m.targetOutput>0?Number((m.actualOutput/m.targetOutput*100).toFixed(1)):null}));
 const launchGateStatus=gates.length&&unresolved.length===0?'review_ready':'not_ready';
 return {summary:{
  gateCount:gates.length,readyGates:gates.filter(g=>g.status==='ready').length,waivedGates:validWaivers,
  blockedGates:gates.filter(g=>g.status==='blocked').length,criticalOpen:criticalOpen.length,majorOpen:majorOpen.length,
  launchGateStatus,trialCount:trials.length,rampMilestones:ramp.length,
  completedRampMilestones:ramp.filter(m=>m.status==='achieved').length,
  readinessPercent:gates.length?Math.round(gates.filter(g=>g.status==='ready'||g.status==='waived').length/gates.length*100):0
 },trials:trialResults,ramp:rampResults,openGates:unresolved.map(g=>({id:g.id,name:g.name,area:g.area,priority:g.priority,status:g.status,owner:g.owner||null})),
 warnings:[
  'Review-ready is an internal checklist result, not a legal approval, safety certification, engineering sign-off or authorisation to start production.',
  'Trial metrics are calculated only from user-entered quantities and run hours; product mix, rework, planned downtime and measurement methods are not normalised.',
  'Ramp milestones are planning targets. No forecast, statistical process capability, OEE or guaranteed production rate is inferred.'
 ]};
}
