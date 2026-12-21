// Intelligence: what the data says, in sentences, with the evidence behind each one. No AI service: every insight and
// answer is worked out from the site's own figures by the rules below, so it is the same every time and can be checked.
//
// ctx: { rows (fleet rows: arms, humanoids, mobile robots, machines), lines (lineOutput for the period),
//        tasks (taskLog), cost (costs), stops ([{ label, seconds, stops }] for the arms), period (words, e.g. 'today') }
const pc = v => `${Math.round(v * 100)}%`;
const h1 = m => `${(m / 60).toFixed(1)} h`;
const n0 = v => Math.round(v).toLocaleString('en-IE');
const robotsOf = rows => rows.filter(r => r.kind !== 'machine');
const link = r => ({ text: r.name, href: r.href });

// The few things worth knowing now, most urgent first. kind: priority (output or safety at risk), maintenance, opportunity.
export function insights(ctx) {
  const out = [], rows = robotsOf(ctx.rows);
  // A line short of its target, and what held it up.
  for (const L of ctx.lines || []) {
    if (L.share == null || L.share >= 0.95) continue;
    const on = rows.filter(r => r.home === L.id);
    const waiting = on.reduce((n, r) => n + (r.idle || 0), 0);
    const feeder = rows.filter(r => r.kind === 'amr' && r.failed && (r.fails?.['Docking failed'] || r.fails?.['Path blocked'])).sort((a, b) => b.failed - a.failed)[0];
    out.push({ kind: 'priority', sev: L.share < 0.85 ? 'crit' : 'warn', at: (feeder || on[0])?.id, title: `${L.id} is ${pc(1 - L.share)} below target`, href: on[0]?.href,
      detail: `${L.done} of ${L.target} units ${ctx.period || ''}.${waiting ? ` Its robots waited ${h1(waiting)} for work.` : ''}${feeder ? ` ${feeder.name} failed ${feeder.failed} deliveries, most of them ${Object.entries(feeder.fails).sort((a, b) => b[1] - a[1])[0][0].toLowerCase()}.` : ''}`,
      action: feeder ? `Check ${feeder.name}'s docking station at ${L.id}, and send another mobile robot on its route meanwhile.` : `Look at what ${L.id}'s robots were waiting for.`,
      evidence: [{ label: 'Made', value: `${n0(L.done)} of ${n0(L.target)} units`, basis: 'measured' }, ...(waiting ? [{ label: 'Robots waiting for work', value: h1(waiting), basis: 'measured' }] : []),
        ...(feeder ? [{ label: `${feeder.name} failed deliveries`, value: n0(feeder.failed), basis: 'measured', href: feeder.href }] : [])],
      impact: { text: `${n0(L.target - L.done)} units short ${ctx.period || 'this period'}.`, basis: 'measured' } });
  }
  // Act now findings that are about the robot's health.
  for (const r of rows) for (const f of r.findings || []) if (f.level === 'act' && f.check !== 'Failed tasks')
    out.push({ kind: 'maintenance', sev: 'crit', at: r.id, title: `${r.name}: ${f.check.toLowerCase()}`, detail: f.detail, href: r.href,
      action: f.check === 'Joint temperature' ? 'Schedule an inspection before the next shift.' : f.check === 'Battery health' ? 'Plan a battery replacement; until then it charges more often.' : 'Plan the work this week.',
      evidence: [{ label: f.check, value: f.detail, basis: 'measured', href: r.href }],
      impact: { text: r.done ? `If it stops, its ${n0(r.done)} ${r.kind === 'arm' ? 'cycles' : 'tasks'} a week fall to the rest of the line.` : 'If it stops, its work falls to the rest of the line.', basis: 'calculated' } });
  // Robots with spare time: idle more than a fifth of their scheduled time.
  const spare = rows.filter(r => r.sched && r.idle / r.sched > 0.2 && r.level !== 'act').sort((a, b) => b.idle / b.sched - a.idle / a.sched);
  if (spare.length) out.push({ kind: 'opportunity', sev: 'attn', at: spare[0].id, title: `${spare.map(r => r.name).join(' and ')} ${spare.length > 1 ? 'have' : 'has'} spare time`, href: spare[0].href,
    detail: `Idle ${spare.map(r => `${pc(r.idle / r.sched)} (${h1(r.idle)})`).join(' and ')} of the time they were scheduled.`,
    action: `Give ${spare.length > 1 ? 'them' : 'it'} work from the busiest station, or a second task in the late shift.`,
    evidence: spare.map(r => ({ label: `${r.name} idle`, value: `${pc(r.idle / r.sched)} of scheduled time`, basis: 'measured', href: r.href })),
    impact: { text: `${h1(spare.reduce((n, r) => n + r.idle, 0))} of robot time free for more work.`, basis: 'measured' } });
  const order = { priority: 0, maintenance: 1, opportunity: 2 };
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}

export const QUESTIONS = [
  { id: 'output', q: 'Why is output down?' },
  { id: 'cost', q: 'Which robots cost the most to run?' },
  { id: 'downtime', q: 'What is causing the most downtime?' },
  { id: 'failed', q: 'How many tasks failed?' },
  { id: 'maintenance', q: 'Which robots need maintenance?' },
  { id: 'more', q: 'How could we make 10% more?' },
];

// Finds the closest set question to what someone typed, by shared words. Returns its id or null.
export function matchQuestion(text) {
  const words = s => new Set(s.toLowerCase().match(/[a-z]+/g) || []);
  const KEYS = { output: ['output', 'down', 'drop', 'dropped', 'fewer', 'production', 'decreased', 'units', 'less'], cost: ['cost', 'costs', 'expensive', 'money', 'spend', 'price'],
    downtime: ['downtime', 'stopped', 'stops', 'down', 'waiting', 'idle'], failed: ['failed', 'fail', 'failures', 'tasks', 'errors'],
    maintenance: ['maintenance', 'service', 'repair', 'inspect', 'health', 'broken', 'fix'], more: ['improve', 'more', 'increase', 'faster', 'capacity', 'better'] };
  const w = words(text);
  let best = null, n = 0;
  for (const [id, ks] of Object.entries(KEYS)) { const k = ks.filter(x => w.has(x)).length; if (k > n) { n = k; best = id; } }
  return best;
}

// The answer to one set question: a sentence, then the points behind it, each linked to its record.
export function answer(id, ctx) {
  const rows = robotsOf(ctx.rows), per = ctx.period || 'in this period';
  if (id === 'output') {
    const short = (ctx.lines || []).filter(L => L.share != null && L.share < 0.95);
    if (!short.length && !(ctx.lines || []).length) {
      const low = rows.filter(r => r.utilisation != null).sort((a, b) => a.utilisation - b.utilisation).slice(0, 2);
      return { title: 'Output', text: `There's no line target to measure against. The robots that ran least ${per}: ${low.map(r => `${r.name} at ${pc(r.utilisation)}`).join(', ')}.`, points: low.map(link) };
    }
    if (!short.length) return { title: 'Output', text: `Output isn't down: every line is at 95% of its target or better ${per}.`, points: (ctx.lines || []).map(L => ({ text: `${L.id}: ${L.done} of ${L.target}` })) };
    const ins = insights(ctx).filter(i => i.kind === 'priority');
    return { title: 'Output', text: ins.map(i => `${i.title}. ${i.detail}`).join(' '), points: ins.map(i => ({ text: i.action, href: i.href })) };
  }
  if (id === 'cost') {
    const top = (ctx.cost?.per || []).slice(0, 3);
    return { title: 'Running cost', text: `The three robots that cost most to run ${per} are ${top.map(x => `${x.row.name} (€${Math.round(x.cost)})`).join(', ')}. Costs are typical estimates for each kind of robot until you add your own in Settings.`,
      points: top.map(x => ({ text: `${x.row.name}: €${x.perTask != null ? x.perTask.toFixed(2) : '–'} a task, €${x.perHour.toFixed(2)} an hour`, href: x.row.href })) };
  }
  if (id === 'downtime') {
    const lost = [];
    const sum = k => rows.reduce((n, r) => n + (r[k] || 0), 0);
    if (sum('idle')) lost.push({ label: 'Waiting for work', min: sum('idle') });
    if (sum('charge')) lost.push({ label: 'Charging', min: sum('charge') });
    if (sum('fault')) lost.push({ label: 'Faults', min: sum('fault') });
    if (sum('maint')) lost.push({ label: 'Planned upkeep', min: sum('maint') });
    for (const s of ctx.stops || []) lost.push({ label: s.label, min: s.seconds / 60 });
    lost.sort((a, b) => b.min - a.min);
    if (!lost.length) return { title: 'Downtime', text: `No downtime recorded ${per}.`, points: [] };
    const worst = rows.filter(r => r.idle).sort((a, b) => b.idle - a.idle).slice(0, 3);
    return { title: 'Downtime', text: `${lost[0].label} cost the most time ${per}: ${h1(lost[0].min)}${lost[1] ? `, then ${lost[1].label.toLowerCase()} at ${h1(lost[1].min)}` : ''}.`,
      points: [...lost.slice(0, 4).map(x => ({ text: `${x.label}: ${h1(x.min)}` })), ...worst.map(r => ({ text: `${r.name} waited ${h1(r.idle)}`, href: r.href }))] };
  }
  if (id === 'failed') {
    const t = ctx.tasks;
    const by = rows.filter(r => r.failed).sort((a, b) => b.failed - a.failed).slice(0, 3);
    const total = rows.reduce((n, r) => n + (r.failed || 0), 0), done = rows.reduce((n, r) => n + (r.done || 0), 0);
    return { title: 'Failed tasks', text: `${total} of ${total + done} tasks failed ${per} (${(total / Math.max(1, total + done) * 100).toFixed(1)}%).${t?.reasons?.length ? ` Most often: ${t.reasons[0][0].toLowerCase()}.` : ''}${t?.repeated?.length ? ` ${t.repeated[0].id} failed the same way ${t.repeated[0].n} times in two days.` : ''}`,
      points: by.map(r => ({ text: `${r.name}: ${r.failed} failed`, href: r.href })) };
  }
  if (id === 'maintenance') {
    const need = rows.flatMap(r => (r.findings || []).filter(f => f.level !== 'ok').map(f => ({ r, f }))).sort((a, b) => (a.f.level === 'act' ? 0 : 1) - (b.f.level === 'act' ? 0 : 1));
    if (!need.length) return { title: 'Maintenance', text: 'Nothing needs maintenance now. Every robot is at its normal.', points: [] };
    const act = need.filter(x => x.f.level === 'act');
    return { title: 'Maintenance', text: `${act.length ? `${act.length} need${act.length === 1 ? 's' : ''} doing now: ${[...new Set(act.map(x => x.r.name))].join(', ')}.` : 'Nothing needs doing now.'} ${need.length - act.length} more to keep an eye on.`,
      points: need.slice(0, 6).map(x => ({ text: `${x.r.name}, ${x.f.check.toLowerCase()}: ${x.f.detail}`, href: x.r.href })) };
  }
  if (id === 'more') {
    const ideas = [];
    for (const i of insights(ctx)) if (i.kind !== 'maintenance') ideas.push({ text: `${i.title}: ${i.action}`, href: i.href });
    const fails = rows.filter(r => r.failed > 10);
    for (const r of fails) ideas.push({ text: `${r.name} failed ${r.failed} tasks. Fixing the cause gives that time back.`, href: r.href });
    const units = (ctx.lines || []).reduce((n, L) => n + L.done, 0), gap = (ctx.lines || []).reduce((n, L) => n + Math.max(0, L.target - L.done), 0);
    return { title: 'Making 10% more', text: ideas.length ? `${gap && units ? `Bringing every line up to target alone adds ${gap} units, ${pc(gap / units)} more. ` : ''}Where the time is:` : 'Every robot is busy and at target: 10% more needs another robot on the slowest step.', points: ideas.slice(0, 5) };
  }
  return null;
}
