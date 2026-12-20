// One ranked list of what needs attention on the floor. The floor's marks and the Needs you list both read it, so
// they always agree.
//
// Three severities, each drawn with its own shape: critical (an act-now finding or a fault), warning (a watch
// finding) and attention (service due soon). Each issue says what was measured (fact) apart from what is inferred
// (explain, with its basis), and what it affects where we can show the link (a line fed by the robot's area).

export const SEVERITIES = ['crit', 'warn', 'attn'];
const RANK = { crit: 0, warn: 1, attn: 2 };

// rows: [{ id, name, kind, area, level: 'act'|'watch'|'ok'|'learning', status, findings: [{ level, check, detail, why?, basis? }] }]
// service: [{ id, name?, area?, hoursLeft }]   lines: [{ id }] (an area with the same name feeds that line)
export function rankIssues(rows = [], { service = [], lines = [], serviceWithin = 72, max = Infinity } = {}) {
  const lineIds = new Set(lines.map(l => l.id)), out = [], seen = new Set();
  for (const r of rows) {
    const level = r.level === 'act' || r.level === 'watch' ? r.level : r.status === 'Fault' ? 'act' : null;
    if (!level) continue;
    const top = (r.findings || []).find(f => f.level === level) || (r.findings || [])[0];
    out.push({
      id: `${r.id}:${top?.check || 'status'}`, subject: r.id, name: r.name || r.id, kind: r.kind, area: r.area || null,
      sev: level === 'act' ? 'crit' : 'warn',
      title: top?.check || (r.status === 'Fault' ? 'In fault' : 'Needs a look'),
      fact: top?.detail || (r.status ? `Status: ${r.status}` : ''),
      explain: top?.why || null, basis: top?.basis || null,
      consequence: r.area && lineIds.has(r.area) ? { kind: 'line', id: r.area } : null,
      findings: (r.findings || []).filter(f => f.level === 'act' || f.level === 'watch').length,
    });
    seen.add(r.id);
  }
  for (const s of service) {
    if (seen.has(s.id) || s.hoursLeft == null || s.hoursLeft > serviceWithin) continue;
    const h = Math.max(0, Math.round(s.hoursLeft));
    out.push({ id: `${s.id}:service`, subject: s.id, name: s.name || s.id, area: s.area || null, sev: 'attn', title: 'Service due',
      fact: h ? `Service due in ${h} running hour${h === 1 ? '' : 's'}` : 'Service is due now', explain: null, basis: null, consequence: null, findings: 0 });
  }
  out.sort((a, b) => RANK[a.sev] - RANK[b.sev] || b.findings - a.findings || String(a.name).localeCompare(String(b.name)));
  return out.slice(0, max);
}

// How many of each severity, for a sentence or a count.
export function issueCounts(list) {
  const c = { crit: 0, warn: 0, attn: 0 };
  for (const i of list) c[i.sev]++;
  return c;
}
