const SYSTEMS = ['Electrical','Compressed air','Water','Drainage','Ventilation','Extraction','Cooling','Network / data','Fire / life safety','Structural / floor loading','Other'];
export function validateFactoryUtilities({ requirements = [], electrical = {} } = {}) {
  const errors=[], ids=new Set();
  for (const [i,r] of requirements.entries()) {
    if (!r.id || ids.has(r.id)) errors.push({code:'duplicate_id',message:'Every utility requirement needs a unique ID.'});
    ids.add(r.id);
    if (!SYSTEMS.includes(r.system)) errors.push({code:'invalid_system',message:`Requirement ${i+1} has an unsupported system.`});
    if (!String(r.name||'').trim()) errors.push({code:'missing_name',message:`Requirement ${i+1} needs a name.`});
    if (r.value !== null && r.value !== undefined && r.value !== '' && (!Number.isFinite(r.value) || r.value < 0)) errors.push({code:'invalid_value',message:`${r.name||'Requirement'} must have a non-negative numeric value.`});
    if (r.value !== null && r.value !== undefined && r.value !== '' && !String(r.unit||'').trim()) errors.push({code:'missing_unit',message:`${r.name||'Requirement'} needs a unit.`});
    if (r.demandFactor !== null && r.demandFactor !== undefined && r.demandFactor !== '' && (!Number.isFinite(r.demandFactor) || r.demandFactor < 0 || r.demandFactor > 1)) errors.push({code:'invalid_demand_factor',message:`${r.name||'Requirement'} demand factor must be between 0 and 1.`});
    if (!['to_verify','supplier_confirmed','site_confirmed','engineer_reviewed'].includes(r.status||'to_verify')) errors.push({code:'invalid_status',message:`${r.name||'Requirement'} has an invalid evidence status.`});
  }
  const voltage=electrical.supplyVoltageV, pf=electrical.powerFactor;
  if (voltage !== null && voltage !== undefined && voltage !== '' && (!Number.isFinite(voltage)||voltage<=0)) errors.push({code:'invalid_voltage',message:'Supply voltage must be greater than zero.'});
  if (pf !== null && pf !== undefined && pf !== '' && (!Number.isFinite(pf)||pf<=0||pf>1)) errors.push({code:'invalid_power_factor',message:'Power factor must be greater than zero and no greater than one.'});
  return {valid:errors.length===0,errors};
}
export function calculateFactoryUtilities(input = {}) {
  const validation=validateFactoryUtilities(input);
  if(!validation.valid) return {...validation,summary:null,aggregates:[],warnings:[]};
  const rows=input.requirements||[];
  const buckets=new Map();
  for(const r of rows.filter(x=>x.value!==null&&x.value!==undefined&&x.value!=='')) {
    const key=r.system+'|'+r.unit;
    const b=buckets.get(key)||{system:r.system,unit:r.unit,rawTotal:0,diversifiedTotal:0,items:0};
    const factor=r.demandFactor===null||r.demandFactor===undefined||r.demandFactor===''?1:r.demandFactor;
    b.rawTotal+=r.value; b.diversifiedTotal+=r.value*factor; b.items++;
    buckets.set(key,b);
  }
  const aggregates=[...buckets.values()].map(x=>({...x,rawTotal:Number(x.rawTotal.toFixed(3)),diversifiedTotal:Number(x.diversifiedTotal.toFixed(3))}));
  const electricalKw=aggregates.find(x=>x.system==='Electrical'&&x.unit.toLowerCase()==='kw');
  const voltage=input.electrical?.supplyVoltageV, pf=input.electrical?.powerFactor;
  const currentA=electricalKw&&Number.isFinite(voltage)&&voltage>0&&Number.isFinite(pf)&&pf>0&&pf<=1
    ? Number((electricalKw.diversifiedTotal*1000/(Math.sqrt(3)*voltage*pf)).toFixed(1)) : null;
  const statuses={to_verify:0,supplier_confirmed:0,site_confirmed:0,engineer_reviewed:0};
  rows.forEach(r=>statuses[r.status||'to_verify']++);
  return {valid:true,errors:[],aggregates,summary:{
    requirementCount:rows.length,quantifiedCount:rows.filter(r=>r.value!==null&&r.value!==undefined&&r.value!=='').length,
    unquantifiedCount:rows.filter(r=>r.value===null||r.value===undefined||r.value==='').length,
    electricalDiversifiedKw:electricalKw?.diversifiedTotal??null,estimatedThreePhaseCurrentA:currentA,
    evidenceStatuses:statuses
  },warnings:[
    'Totals are grouped only when system and unit match. Do not add unlike services or unlike pressure/temperature conditions together.',
    'Demand factors are user-entered assumptions, not measured diversity factors. A missing factor is treated as 100%.',
    'Three-phase current is an indicative calculation from diversified kW, entered line voltage and power factor. It excludes harmonics, starting currents, phase imbalance, cable derating, protection coordination and local wiring rules.',
    'No equipment load is inferred from machine name, rated throughput or category. Confirm all values against supplier documentation and site conditions.'
  ]};
}
export const FACTORY_UTILITY_SYSTEMS=SYSTEMS;
