export const PROJECT_STATUSES = ['not_started','ready','in_progress','blocked','completed','accepted','deferred'];
export const PROJECT_PHASES = ['site_preparation','delivery','installation','integration','utilities','safety','testing','training','handover','other'];
export const CHECK_STATUSES = ['not_checked','pass','fail','not_applicable'];

const result = errors => ({ valid: errors.length === 0, errors: errors.map(message => ({ message })) });
const date = value => { if (!value) return true; if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const [y,m,d] = value.split('-').map(Number); const parsed = new Date(Date.UTC(y,m-1,d)); return parsed.getUTCFullYear()===y && parsed.getUTCMonth()===m-1 && parsed.getUTCDate()===d; };
const unique = values => new Set(values).size === values.length;

export function validateFactoryProject(input = {}) {
  const errors = [], packages = Array.isArray(input.packages) ? input.packages : [], checks = Array.isArray(input.commissioningChecks) ? input.commissioningChecks : [], milestones = Array.isArray(input.milestones) ? input.milestones : [];
  const packageIds = packages.map(x => x.id);
  if (!unique(packageIds)) errors.push('Project package IDs must be unique.');
  for (const p of packages) {
    if (!p.id || !p.name?.trim()) errors.push('Every project package needs a stable ID and name.');
    if (!PROJECT_PHASES.includes(p.phase)) errors.push('Choose a valid phase for every project package.');
    if (!PROJECT_STATUSES.includes(p.status)) errors.push('Choose a valid status for every project package.');
    if (!date(p.plannedStart) || !date(p.plannedFinish) || !date(p.actualStart) || !date(p.actualFinish)) errors.push('Project dates must use YYYY-MM-DD.');
    if (p.plannedStart && p.plannedFinish && p.plannedFinish < p.plannedStart) errors.push('A package planned finish cannot be before its planned start.');
    if (p.actualStart && p.actualFinish && p.actualFinish < p.actualStart) errors.push('A package actual finish cannot be before its actual start.');
    if (Array.isArray(p.dependencies)) {
      if (!unique(p.dependencies)) errors.push('A package cannot list the same dependency twice.');
      if (p.dependencies.includes(p.id)) errors.push('A package cannot depend on itself.');
      if (p.dependencies.some(id => !packageIds.includes(id))) errors.push('Every package dependency must reference an existing package.');
    }
    if (p.status === 'accepted' && (!p.acceptanceName?.trim() || !p.acceptanceDate || !date(p.acceptanceDate))) errors.push('Accepted packages require a named approver and acceptance date.');
  }
  if (!unique(checks.map(x => x.id))) errors.push('Commissioning check IDs must be unique.');
  for (const c of checks) {
    if (!c.id || !c.name?.trim()) errors.push('Every commissioning check needs a stable ID and name.');
    if (!CHECK_STATUSES.includes(c.status)) errors.push('Choose a valid commissioning check status.');
    if (c.status === 'pass' && !c.evidence?.trim()) errors.push('A passed commissioning check requires an evidence reference.');
    if (c.status === 'pass' && !c.checkedBy?.trim()) errors.push('A passed commissioning check requires a named checker.');
    if (c.status === 'pass' && (!c.checkedAt || !date(c.checkedAt))) errors.push('A passed commissioning check requires a check date.');
  }
  if (!unique(milestones.map(x => x.id))) errors.push('Milestone IDs must be unique.');
  for (const m of milestones) {
    if (!m.id || !m.name?.trim() || !m.dueDate || !date(m.dueDate)) errors.push('Every milestone needs a name and a valid due date.');
    if (!['planned','achieved','at_risk','missed'].includes(m.status)) errors.push('Choose a valid milestone status.');
  }
  return result(errors);
}

export function calculateFactoryProject(input = {}) {
  const packages = Array.isArray(input.packages) ? input.packages : [], checks = Array.isArray(input.commissioningChecks) ? input.commissioningChecks : [], milestones = Array.isArray(input.milestones) ? input.milestones : [];
  const blockedByDependency = packages.filter(p => (p.dependencies || []).some(id => {
    const dependency = packages.find(x => x.id === id);
    return dependency && !['completed','accepted'].includes(dependency.status);
  }));
  const counts = Object.fromEntries(PROJECT_STATUSES.map(s => [s, packages.filter(p => p.status === s).length]));
  const passedChecks = checks.filter(c => c.status === 'pass').length;
  const openChecks = checks.filter(c => c.status === 'not_checked').length;
  const failedChecks = checks.filter(c => c.status === 'fail').length;
  const applicableChecks = checks.filter(c => c.status !== 'not_applicable').length;
  const unresolvedPackages = packages.filter(p => p.status !== 'accepted');
  const readiness = packages.length > 0 && unresolvedPackages.length === 0 && failedChecks === 0 && openChecks === 0;
  return {
    summary: {
      packageCount: packages.length, completedPackages: packages.filter(p => ['completed','accepted'].includes(p.status)).length,
      acceptedPackages: packages.filter(p => p.status === 'accepted').length, blockedPackages: counts.blocked,
      dependencyBlockedPackages: blockedByDependency.length, milestoneCount: milestones.length,
      achievedMilestones: milestones.filter(m => m.status === 'achieved').length,
      commissioningCheckCount: checks.length, passedChecks, openChecks, failedChecks,
      readiness: readiness ? 'review_ready' : 'not_ready',
      completionPercent: packages.length ? Math.round(packages.filter(p => ['completed','accepted'].includes(p.status)).length / packages.length * 100) : 0
    },
    blockedByDependency: blockedByDependency.map(p => ({ id:p.id, name:p.name, dependencies:(p.dependencies||[]).filter(id => !['completed','accepted'].includes(packages.find(x=>x.id===id)?.status)) })),
    warnings: [
      'Schedule dates and dependencies are user-entered planning data; no critical path, resource levelling or earned-value forecast is calculated.',
      'A completed task is not a technical acceptance. Commissioning readiness is a checklist summary, not proof of regulatory compliance or permission to operate.',
      'Formal safety, electrical, machinery, pressure-system, fire and other statutory inspections must be performed and signed off by competent persons where required.'
    ]
  };
}
