// First-pass 2D factory layout calculations. Coordinates and dimensions are metres.
export function validateFactoryLayout({ footprint, zones = [], processSteps = [] } = {}) {
  const errors = [];
  if (!footprint || !Number.isFinite(footprint.width) || footprint.width <= 0
      || !Number.isFinite(footprint.depth) || footprint.depth <= 0) {
    errors.push({ code: 'invalid_footprint', message: 'Enter positive factory width and depth in metres.' });
  }
  const ids = new Set();
  for (const [index, zone] of zones.entries()) {
    if (!zone.id || ids.has(zone.id)) errors.push({ code: 'duplicate_zone_id', message: 'Every layout zone needs a unique ID.' });
    ids.add(zone.id);
    if (!String(zone.name || '').trim()) errors.push({ code: 'missing_zone_name', message: `Zone ${index + 1} needs a name.` });
    for (const key of ['x','y','width','depth']) if (!Number.isFinite(zone[key])) errors.push({ code: 'invalid_zone_dimension', message: `${zone.name || 'A zone'} needs numeric ${key}.` });
    if (Number.isFinite(zone.width) && zone.width <= 0 || Number.isFinite(zone.depth) && zone.depth <= 0) errors.push({ code: 'nonpositive_zone_size', message: `${zone.name || 'A zone'} must have positive dimensions.` });
    if (zone.processStepId && !processSteps.some(step => step.id === zone.processStepId)) errors.push({ code: 'unknown_process_step', message: `${zone.name || 'A zone'} refers to an unknown process step.` });
  }
  if (!errors.length) {
    for (const zone of zones) {
      if (zone.x < 0 || zone.y < 0 || zone.x + zone.width > footprint.width || zone.y + zone.depth > footprint.depth) {
        errors.push({ code: 'out_of_bounds', message: `${zone.name} extends outside the factory footprint.` });
      }
    }
    for (let i=0;i<zones.length;i++) for (let j=i+1;j<zones.length;j++) {
      const a=zones[i], b=zones[j];
      const overlap = a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.depth && a.y+a.depth > b.y;
      if (overlap) errors.push({ code: 'overlap', message: `${a.name} overlaps ${b.name}.` });
    }
  }
  return { valid: errors.length === 0, errors };
}
export function calculateFactoryLayout({ footprint, zones = [], processSteps = [] } = {}) {
  const validation = validateFactoryLayout({ footprint, zones, processSteps });
  if (!validation.valid) return { ...validation, summary: null, zones: [], flow: [], warnings: [] };
  const footprintArea = footprint.width * footprint.depth;
  const assignedArea = zones.reduce((sum,z)=>sum+z.width*z.depth,0);
  const placed = new Map(zones.filter(z=>z.processStepId).map(z=>[z.processStepId,z]));
  const ordered = [...processSteps].sort((a,b)=>(a.order||0)-(b.order||0)).map(s=>({step:s,zone:placed.get(s.id)})).filter(x=>x.zone);
  const flow = [];
  for(let i=1;i<ordered.length;i++) {
    const a=ordered[i-1].zone,b=ordered[i].zone;
    const ax=a.x+a.width/2, ay=a.y+a.depth/2, bx=b.x+b.width/2, by=b.y+b.depth/2;
    flow.push({ from:ordered[i-1].step.name, to:ordered[i].step.name, distanceMetres:Number(Math.hypot(bx-ax,by-ay).toFixed(2)) });
  }
  return {
    valid:true, errors:[], zones:zones.map(z=>({...z,area:z.width*z.depth})), flow,
    summary:{ footprintArea, assignedArea, remainingArea:footprintArea-assignedArea,
      utilisationPercent: footprintArea ? Number((assignedArea/footprintArea*100).toFixed(1)) : 0,
      zonesPlaced:zones.length, processStepsPlaced:ordered.length, processStepsTotal:processSteps.length },
    warnings:[
      'Area is the sum of rectangular zones only. Aisles, walls, columns, setbacks, fire routes and shared circulation are not automatically deducted.',
      'Flow distances are straight-line distances between workstation centres, not travel paths, material-handling times or ergonomic assessments.'
    ]
  };
}
export function validateInfrastructureRequirements(items = []) {
  const errors=[], ids=new Set();
  for (const [i,item] of items.entries()) {
    if (!item.id || ids.has(item.id)) errors.push({code:'duplicate_requirement_id',message:'Every infrastructure requirement needs a unique ID.'});
    ids.add(item.id);
    if (!String(item.category||'').trim() || !String(item.requirement||'').trim()) errors.push({code:'incomplete_requirement',message:`Infrastructure requirement ${i+1} needs a category and description.`});
    if (item.value !== null && item.value !== undefined && item.value !== '' && (!Number.isFinite(item.value) || item.value < 0)) errors.push({code:'invalid_requirement_value',message:`${item.requirement||'A requirement'} must have a non-negative numeric value.`});
  }
  return {valid:errors.length===0,errors};
}
