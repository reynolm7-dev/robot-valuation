// One ranked list of what needs attention on the floor. The floor's marks and the Needs you list both read it, so
// they always agree.
//
// Three severities, each drawn with its own shape: critical (an act-now finding or a fault), warning (a watch
// finding) and attention (service due soon). Each issue says what was measured (fact) apart from what is inferred
// (explain, with its basis), and what it affects where we can show the link (a line fed by the robot's area).

import { issueKey, sayCheck } from './steps.mjs';

export const SEVERITIES = ['crit', 'warn', 'attn'];
const RANK = { crit: 0, warn: 1, attn: 2 };

// rows: [{ id, name, kind, area, level: 'act'|'watch'|'ok'|'learning', status, findings: [{ level, check, detail, why?, basis? }] }]
// service: [{ id, name?, area?, hoursLeft }]   lines: [{ id }] (an area with the same name feeds that line)
// every: one issue for each problem, not only each robot's worst. skip: ids of problems someone has said are not problems.
export function rankIssues(rows = [], { service = [], lines = [], serviceWithin = 72, max = Infinity, every = false, skip = [] } = {}) {
  const no = new Set([...skip].map(issueKey));
  const lineIds = new Set(lines.map(l => l.id)), out = [], seen = new Set();
  for (const r of rows) {
    const all = r.findings || [], on = all.filter(f => (f.level === 'act' || f.level === 'watch') && !no.has(issueKey(`${r.id}:${f.check}`)));
    const hushed = on.length < all.filter(f => f.level === 'act' || f.level === 'watch').length;
    const own = hushed ? (on.some(f => f.level === 'act') ? 'act' : on.length ? 'watch' : null) : r.level === 'act' || r.level === 'watch' ? r.level : null;
    const level = own || (r.status === 'Fault' ? 'act' : null);
    if (!level) continue;
    const first = on.find(f => f.level === level) || (hushed ? undefined : all[0]);
    for (const top of every && on.length ? [first, ...on.filter(f => f !== first)] : [first]) { const level = top?.level === 'watch' && every ? 'watch' : own || 'act'; out.push({
      id: `${r.id}:${top?.check || 'status'}`, subject: r.id, name: r.name || r.id, kind: r.kind, area: r.area || null,
      sev: level === 'act' ? 'crit' : 'warn',
      title: top?.check || (r.status === 'Fault' ? 'In fault' : 'Needs a look'),
      // Named as its finding is named, for lists and cards; the title stays the check's name, short enough for the drawing.
      says: top?.check ? sayCheck(top) : (r.status === 'Fault' ? 'In fault' : 'Needs a look'),
      fact: top?.detail || (r.status ? `Status: ${r.status}` : ''),
      explain: top?.why || null, basis: top?.basis || null, cause: top?.cause || null,
      consequence: r.area && lineIds.has(r.area) ? { kind: 'line', id: r.area } : null,
      findings: on.length,
    }); }
    seen.add(r.id);
  }
  for (const s of service) {
    if (seen.has(s.id) || s.hoursLeft == null || s.hoursLeft > serviceWithin) continue;
    const h = Math.max(0, Math.round(s.hoursLeft));
    out.push({ id: `${s.id}:service`, subject: s.id, name: s.name || s.id, area: s.area || null, sev: 'attn', title: 'Service due', says: 'Service due',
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
