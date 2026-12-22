// Questions about the operation, answered from the site's own data by the engine's functions, with no AI service.
// george.mjs reads the question and holds the conversation; the analysis behind it is here. Every statement in an answer says what kind it is (fact, calculated, estimate, prediction, recommendation),
// so a reader can tell a reading from a guess. When the data can't answer, the answer says so and names what is missing.
//
// A "note" line quotes the site's factory notes (goals, known problems, decisions) that bear on the question, with who
// wrote it and when, so a reader can tell what a person wrote from what Halberd measured.
//
// ctx: { facts (factory notes), goalActual (goal => figure or null), rows, lines, tasks, stops, period, econ (economics()), changed (whatChanged()), anom (anomalies()),
//        util10 (scenario(..., 'util', 10)), weak (weakest()), periodWords }
import { insights } from './intel.mjs';
import { METRICS } from './anomaly.mjs';
import { KINDS, related, activeDecisions } from './factnotes.mjs';
import { fmtMetric, METRIC_DEFS } from './metrics.mjs';

export const KIND_LABEL = { fact: 'Fact', calculated: 'Calculated', estimate: 'Estimate', prediction: 'Prediction', recommendation: 'Recommendation', note: 'Note' };
export const ASK = [
  { id: 'today', q: "What's happening in the factory today?", keys: ['today', 'happening', 'briefing', 'summary', 'brief', 'status', 'going'] },
  { id: 'changed', q: 'What changed against last week?', keys: ['changed', 'change', 'compared', 'last', 'week', 'difference', 'before'] },
  { id: 'output', q: 'Why is output down?', keys: ['output', 'down', 'drop', 'dropped', 'fallen', 'fell', 'fewer', 'production', 'decreased', 'less', 'throughput', 'declined', 'decline', 'slower'] },
  { id: 'cost', q: 'Which robot costs us the most?', keys: ['cost', 'costs', 'costing', 'expensive', 'money', 'spend'] },
  { id: 'weakest', q: 'Which assets are not paying back?', keys: ['roi', 'return', 'returns', 'paying', 'payback', 'weakest', 'worth', 'investment'] },
  { id: 'downtime', q: 'How much output did we lose to downtime?', keys: ['downtime', 'lost', 'lose', 'stopped', 'stops', 'waiting', 'idle'] },
  { id: 'faults', q: 'Which assets have the most faults?', keys: ['faults', 'fault', 'failed', 'fail', 'failures', 'errors', 'tasks'] },
  { id: 'unusual', q: 'Is anything unusual?', keys: ['unusual', 'anomaly', 'anomalies', 'strange', 'odd', 'abnormal', 'wrong'] },
  { id: 'maintenance', q: 'What maintenance comes first?', keys: ['maintenance', 'service', 'repair', 'inspect', 'health', 'broken', 'fix', 'prioritise'] },
  { id: 'unitcost', q: 'What is our cost per unit?', keys: ['unit', 'per', 'part', 'piece'] },
  { id: 'util10', q: 'What if utilisation went up 10%?', keys: ['if', 'utilisation', 'utilization', 'increase', 'more', 'improve', '10'] },
  { id: 'line', q: 'Which line is doing worst?', keys: ['line', 'lines', 'worst', 'underperforming', 'factory', 'area'] },
  { id: 'invest', q: 'Where should we add a robot?', keys: ['add', 'invest', 'buy', 'another', 'new', 'capacity', 'bottleneck'] },
];

const pc = v => `${Math.round(v * 100)}%`, n0 = v => Math.round(v).toLocaleString('en-IE'), eur = v => `€${n0(v)}`, h1 = m => `${(m / 60).toFixed(1)} h`;
const B = (kind, text, href, note) => ({ kind, text, ...(href ? { href } : {}), ...(note ? { by: note.by || 'Someone', at: note.at } : {}) });
const robots = rows => rows.filter(r => r.kind !== 'machine');

// The closest question to what someone typed, and any asset it names. Returns { id, assetId } or null.
// The asset a question names: its full name, its id, or its short name (the part before a colon or dash, as "Cell 3"
// in "Cell 3: deburr and pack") when no other asset shares it. Whole words only, so "Cell 3" is not "Cell 30"; the
// longest name found wins.
const escRe = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SHORT = /\s*(?::|\s[-–—]\s)/;
export function assetIn(text, rows = []) {
  const t = String(text || '').toLowerCase(), low = x => String(x || '').toLowerCase().trim();
  const shortOf = r => { const n = low(r.name), i = n.search(SHORT); return i >= 3 ? n.slice(0, i).trim() : null; };
  const count = new Map(); for (const r of rows) { const k = shortOf(r); if (k) count.set(k, (count.get(k) || 0) + 1); }
  const has = n => n && new RegExp(`(^|[^a-z0-9])${escRe(n)}(?![a-z0-9])`).test(t);
  let best = null, len = 0;
  for (const r of rows) {
    const k = shortOf(r);
    for (const n of [low(r.name), low(r.id), count.get(k) === 1 ? k : null]) if (n && n.length > len && has(n)) { best = r; len = n.length; }
  }
  return best;
}

export function matchAsk(text, rows = []) {
  const t = String(text || '').toLowerCase(), w = new Set(t.match(/[a-z0-9]+/g) || []);
  const asset = assetIn(t, rows);
  let best = null, n = 0;
  for (const Q of ASK) { const k = Q.keys.filter(x => w.has(x)).length; if (k > n) { n = k; best = Q.id; } }
  if (asset && n < 2) return { id: 'asset', assetId: asset.id };
  return best ? { id: best, assetId: asset?.id || null } : null;
}

function askCore(id, ctx, assetId) {
  const per = ctx.period || 'in the last 7 days', E = ctx.econ;
  const out = (o) => ({ id, period: per, enough: true, blocks: [], next: [], ...o, q: o.q || ASK.find(x => x.id === id)?.q || o.title });
  const rows = robots(ctx.rows || []);
  if (id === 'asset') {
    const r = rows.find(x => x.id === assetId); if (!r) return out({ title: 'That asset', enough: false, blocks: [B('fact', 'No asset by that name on this site.')] });
    const x = E?.per.find(p => p.row.id === r.id), an = (ctx.anom?.list || []).filter(a => a.asset.id === r.id);
    const blocks = [B('fact', `${r.name} is ${String(r.status || 'not reporting').toLowerCase()}${r.area ? ` in ${r.area}` : ''}.`, r.href)];
    if (r.availability != null) blocks.push(B('calculated', `Uptime ${pc(r.availability)} of planned time${r.oee != null ? `, OEE ${pc(r.oee)}` : ''} ${per}.`));
    for (const f of (r.findings || []).filter(f => f.level !== 'ok').slice(0, 3)) blocks.push(B('fact', `${f.check}: ${f.detail}`, r.href));
    for (const a of an.slice(0, 2)) blocks.push(B('calculated', `Unusual: ${a.text}`, r.href));
    if (x) blocks.push(B('estimate', `About ${eur(x.cost)} a year to own and run; the work it does is worth about ${eur(x.labour)} in labour, so its annual return is ${eur(x.ret)}${x.payback ? ` and it pays back in ${x.payback.toFixed(1)} years` : ''}.`));
    return out({ q: `How is ${r.name} doing?`, title: r.name, blocks, next: [{ text: `Open ${r.name}`, href: r.href }] });
  }
  // The briefing: the first lines of what changed, downtime, maintenance and anything unusual, in that order.
  if (id === 'today') {
    const first = (k, kinds, n = 1) => askCore(k, ctx).blocks.filter(b => kinds.includes(b.kind)).slice(0, n);
    const C = ctx.changed, maint = askCore('maintenance', ctx).blocks;
    const blocks = [...(C?.byAsset?.length ? [B('fact', C.text[0])] : []), ...(ctx.econ?.per?.length ? first('downtime', ['calculated']) : []),
      ...maint.filter(b => b.kind === 'fact').slice(0, 2), ...first('unusual', ['calculated']), ...maint.filter(b => b.kind === 'recommendation')];
    return out({ blocks: blocks.length ? blocks : [B('fact', 'No running hours yet, so there is nothing to brief on.')], enough: blocks.length > 0,
      next: [{ text: 'Open Overview', href: '#/overview' }, { text: 'Open Maintenance', href: '#/maintenance' }] });
  }
  if (id === 'changed') {
    const C = ctx.changed; if (!C || !C.byAsset.length) return out({ enough: false, blocks: [B('fact', 'There are not two full weeks of data yet, so there is nothing to compare.')] });
    const top = C.byAsset.filter(a => Math.abs(a.diff) >= 1).slice(0, 6);
    return out({ period: 'this week against the week before', blocks: [B('fact', C.text[0]), ...C.text.slice(1).map(t => B('calculated', t))],
      chart: { unit: 'units', signed: true, rows: top.map(a => ({ label: a.asset.name, value: a.diff, href: a.asset.href })) },
      next: [{ text: 'See the change by cause on Intelligence', href: '#/intelligence' }] });
  }
  if (id === 'output') {
    const lines = ctx.lines || [], short = lines.filter(L => L.share != null && L.share < 0.95);
    if (!lines.length) {
      const C = ctx.changed;
      if (C && C.total.diff < 0) return askCore('changed', ctx);
      if (!C || !C.byAsset.length) return out({ enough: false, blocks: [B('fact', 'There is no line target on this site, so "down" can only be measured against last week.')], next: [{ text: 'Add a line target in Settings', href: '#/settings' }] });
      // Not down: say so first, then what moved, what time was lost and what it is worth, and what to do next.
      const fell = C.byAsset.filter(a => a.diff <= -1).sort((a, b) => a.diff - b.diff)[0];
      const lost = E?.per?.length ? askCore('downtime', ctx).blocks.slice(0, 2) : [];
      return out({ blocks: [B('fact', `Output has not fallen. ${C.text[0]}`), B('fact', 'There is no line target on this site, so "down" can only be measured against last week.'),
        ...C.text.slice(1).map(t => B('calculated', t)), ...lost,
        B('recommendation', 'Add a line target, so Halberd can tell when output is actually short.', '#/settings'),
        ...(fell ? [B('recommendation', `Look at ${fell.asset.name}: it made ${n0(-fell.diff)} fewer units than the week before.`, fell.asset.href)] : [])],
        chart: { unit: 'units', signed: true, rows: C.byAsset.filter(a => Math.abs(a.diff) >= 1).slice(0, 6).map(a => ({ label: a.asset.name, value: a.diff, href: a.asset.href })) },
        next: [{ text: 'Add a line target in Settings', href: '#/settings' }, { text: 'See the change by cause on Intelligence', href: '#/intelligence' }] });
    }
    if (!short.length) return out({ blocks: [B('fact', `Output isn't down: every line made 95% of its target or more ${per}.`)], chart: { unit: '%', rows: lines.map(L => ({ label: L.id, value: Math.round(L.share * 100) })) } });
    const ins = insights(ctx).filter(i => i.kind === 'priority');
    return out({ blocks: ins.flatMap(i => [B('fact', `${i.title}. ${i.detail}`, i.href), B('recommendation', i.action, i.href)]),
      chart: { unit: '%', rows: lines.map(L => ({ label: L.id, value: Math.round(L.share * 100) })) }, next: [{ text: 'Open Production', href: '#/production' }] });
  }
  if (id === 'cost') {
    if (!E?.per.length) return out({ enough: false, blocks: [B('fact', 'No running hours yet, so there is nothing to cost.')] });
    const top = [...E.per].sort((a, b) => b.cost - a.cost).slice(0, 5);
    return out({ blocks: [B('estimate', `${top[0].row.name} costs the most: about ${eur(top[0].cost)} a year to own and run (depreciation, finance, upkeep, software and power), €${top[0].perHour?.toFixed(2) ?? 'n/a'} a running hour.`, top[0].row.href),
      B('estimate', 'Prices are typical for each kind of robot until you add your own in Settings.'), ...(ctx.weak?.[0] ? [B('calculated', `The weakest return is ${ctx.weak[0].x.row.name}'s: ${ctx.weak[0].text}`, ctx.weak[0].x.row.href)] : [])],
      chart: { unit: '€ a year', rows: top.map(x => ({ label: x.row.name, value: Math.round(x.cost), href: x.row.href })) }, next: [{ text: 'Open Financials', href: '#/financials' }] });
  }
  if (id === 'weakest') {
    const W = ctx.weak || []; if (!W.length) return out({ enough: false, blocks: [B('fact', 'Ranking needs at least two assets with running hours.')] });
    const neg = E.per.filter(x => x.ret < 0);
    return out({ blocks: [B('estimate', neg.length ? `${neg.length} asset${neg.length > 1 ? 's' : ''} cost more a year than the labour ${neg.length > 1 ? 'they do' : 'it does'}: ${neg.map(x => x.row.name).join(', ')}.` : 'Every asset returns more than it costs a year, at the typical prices.'),
      ...W.slice(0, 3).map(w => B('calculated', `${w.x.row.name}: ${w.text}`, w.x.row.href)), B('recommendation', `Start with ${W[0].x.row.name}: ${W[0].reasons[0] ? `it ${W[0].reasons[0]}` : 'look at what it is used for'}.`, W[0].x.row.href)],
      chart: { unit: '€ a year', signed: true, rows: W.map(w => ({ label: w.x.row.name, value: Math.round(w.x.ret), href: w.x.row.href })) }, next: [{ text: 'See every asset\'s economics', href: '#/financials' }] });
  }
  if (id === 'downtime') {
    if (!E?.per.length) return out({ enough: false, blocks: [B('fact', 'No running hours yet.')] });
    const lost = [...E.per].filter(x => x.lostUnits >= 1).sort((a, b) => b.lostUnits - a.lostUnits);
    const priced = E.lostEur != null;
    return out({ blocks: [B('calculated', `About ${n0(E.lostUnits)} units' worth of time was lost to faults and waiting ${per}: minutes lost times each asset's units per running minute.`),
      priced ? B('estimate', `Priced where demand went unmet, that is about ${eur(E.lostEur)}. Output lost where the line still met its target is counted at €0.`) : B('fact', 'It is not priced: add a margin per part and line targets in Settings, or your own figure per stopped hour.'),
      ...(lost[0] ? [B('calculated', `${lost[0].row.name} lost the most: ${n0(lost[0].lostUnits)} units, ${h1(lost[0].lostMin)}. ${lost[0].lostNote}`, lost[0].row.href)] : [])],
      chart: { unit: 'units', rows: lost.slice(0, 6).map(x => ({ label: x.row.name, value: Math.round(x.lostUnits), href: x.row.href })) }, next: [{ text: 'Downtime by cause', href: '#/intelligence' }] });
  }
  if (id === 'faults') {
    const by = rows.filter(r => (r.failed || 0) + (r.fault || 0) + (r.estop || 0) > 0).map(r => ({ r, n: (r.failed || 0) || (r.estop || 0), fault: r.fault || 0 })).sort((a, b) => b.n - a.n || b.fault - a.fault).slice(0, 6);
    if (!by.length) return out({ blocks: [B('fact', `No faults or failed tasks recorded ${per}.`)] });
    const t = ctx.tasks;
    return out({ blocks: [B('fact', `${by[0].r.name} had the most: ${n0(by[0].n)} ${by[0].r.kind === 'arm' ? 'stops' : 'failed tasks'}${by[0].fault ? ` and ${h1(by[0].fault)} of faults` : ''} ${per}.`, by[0].r.href),
      ...(t?.reasons?.length ? [B('fact', `The most common reason across the site: ${t.reasons[0][0].toLowerCase()} (${n0(t.reasons[0][1])} times).`)] : []),
      ...(t?.repeated?.length ? [B('recommendation', `${t.repeated[0].id} failed the same way ${t.repeated[0].n} times in two days: look at that first.`)] : [])],
      chart: { unit: 'count', rows: by.map(x => ({ label: x.r.name, value: x.n, href: x.r.href })) }, next: [{ text: 'Open Tasks', href: '#/tasks' }] });
  }
  if (id === 'unusual') {
    const A = ctx.anom; if (!A) return out({ enough: false, blocks: [B('fact', 'No history to check yet.')] });
    if (!A.list.length) return out({ blocks: [B('calculated', `Nothing unusual: every asset's last 7 days were within its usual range, checked against its previous 14 working days.`), ...(A.learning.length ? [B('fact', `${A.learning.length} asset${A.learning.length > 1 ? 's have' : ' has'} too little history to check yet.`)] : [])] });
    return out({ blocks: [...A.list.slice(0, 4).map(a => B('calculated', `${a.asset.name}, ${a.label.toLowerCase()}: ${a.text}`, a.asset.href)), B('recommendation', A.list[0].means)],
      chart: { unit: 'times its usual spread', rows: A.list.slice(0, 6).map(a => ({ label: `${a.asset.name}: ${METRICS[a.metric].label.toLowerCase()}`, value: +a.z.toFixed(1), href: a.asset.href })) }, next: [{ text: 'Every anomaly on Intelligence', href: '#/intelligence' }] });
  }
  if (id === 'maintenance') {
    const need = rows.flatMap(r => (r.findings || []).filter(f => f.level !== 'ok').map(f => ({ r, f }))).sort((a, b) => (a.f.level === 'act' ? 0 : 1) - (b.f.level === 'act' ? 0 : 1));
    const due = rows.filter(r => r.service && r.service.days != null).sort((a, b) => a.service.days - b.service.days).slice(0, 3);
    if (!need.length && !due.length) return out({ blocks: [B('fact', 'Nothing needs maintenance now.')] });
    return out({ blocks: [...need.slice(0, 4).map(x => B('fact', `${x.r.name}, ${x.f.check.toLowerCase()}: ${x.f.detail}`, x.r.href)),
      ...due.map(r => B('prediction', `${r.name}: service due in about ${n0(r.service.days)} working days (${n0(r.service.hours)} running hours), at its current pace.`, r.href)),
      ...(need[0] ? [B('recommendation', `First: ${need[0].r.name}, because it is ${need[0].f.level === 'act' ? 'Act now' : 'on Watch'}.`, need[0].r.href)] : [])], next: [{ text: 'Open Maintenance', href: '#/maintenance' }] });
  }
  if (id === 'unitcost') {
    if (!E?.perUnit) return out({ enough: false, blocks: [B('fact', 'No units counted yet, so there is no cost per unit.')] });
    const per2 = [...E.per].filter(x => x.perUnit != null).sort((a, b) => b.perUnit - a.perUnit);
    return out({ blocks: [B('estimate', `About €${E.perUnit.toFixed(3)} of robot cost per unit (cycle or task) across the site: the annual cost of every asset over the units they make a year.`),
      B('fact', 'This is the robots\' share only. Materials, people and overheads are not in it.'), ...(per2[0] ? [B('estimate', `Highest: ${per2[0].row.name} at €${per2[0].perUnit.toFixed(3)} a unit.`, per2[0].row.href)] : [])],
      chart: { unit: '€ a unit', decimals: 3, rows: per2.slice(0, 6).map(x => ({ label: x.row.name, value: +x.perUnit.toFixed(3), href: x.row.href })) } });
  }
  if (id === 'util10') {
    const S = ctx.util10; if (!S?.ok) return out({ enough: false, blocks: [B('fact', 'No running hours yet to project from.')] });
    const d = k => S.after[k] - S.before[k];
    return out({ period: 'projected for a year, from this week', blocks: [B('prediction', `About ${n0(d('units'))} more units a year (${pc(d('units') / Math.max(1, S.before.units))} more), capped where a robot would pass its planned hours.`),
      B('estimate', `The annual return rises by about ${eur(d('ret'))}, to ${eur(S.after.ret)}${S.after.payback ? `, and payback moves from ${S.before.payback?.toFixed(1) ?? 'n/a'} to ${S.after.payback.toFixed(1)} years` : ''}.`),
      B('recommendation', 'Where the extra time is: the robots with the most waiting first. Try other changes under "Try a decision" on Financials.')],
      next: [{ text: 'Try a decision', href: '#/financials' }] });
  }
  if (id === 'line') {
    const lines = ctx.lines || [];
    if (!lines.length) return out({ enough: false, blocks: [B('fact', 'No lines with targets on this site. Areas are compared on the Map.')], next: [{ text: 'Open the Map', href: '#/map' }] });
    const s = [...lines].sort((a, b) => a.share - b.share);
    return out({ blocks: [B('fact', `${s[0].id} is furthest from target: ${n0(s[0].done)} of ${n0(s[0].target)} units ${per} (${pc(s[0].share)}).`), ...insights(ctx).filter(i => i.kind === 'priority' && i.title.startsWith(s[0].id)).map(i => B('recommendation', i.action, i.href))],
      chart: { unit: '% of target', rows: s.map(L => ({ label: L.id, value: Math.round(L.share * 100) })) } });
  }
  if (id === 'invest') {
    const necks = (E?.per || []).filter(x => x.bottleneck), busy = [...(E?.per || [])].filter(x => x.util != null).sort((a, b) => b.util - a.util);
    const target = necks.find(x => (ctx.lines || []).some(L => L.id === x.row.home && L.share < 0.95)) || busy[0];
    if (!target) return out({ enough: false, blocks: [B('fact', 'Not enough running data to say where capacity is short.')] });
    return out({ blocks: [B('calculated', `${target.row.name} has the least spare time${target.bottleneck ? `: it sets the pace of ${target.row.home}` : ''} (used ${pc(target.util)} of planned time).`, target.row.href),
      B('recommendation', `A second robot beside ${target.row.name}, or moving work off it, is where added capacity would show in output first. First check that waiting and faults on that station are already low.`),
      B('estimate', 'Try "Add a robot" under "Try a decision" on Financials to see the payback before you buy.')], next: [{ text: 'Try a decision', href: '#/financials' }] });
  }
  return out({ enough: false, title: 'Not a question I can answer yet', blocks: [B('fact', 'I answer the questions listed above, and questions about an asset by its name.')] });
}

// The figures each question is about, so a goal on one of them is compared in the answer.
const TOPIC_METRICS = { today: ['oee', 'volume', 'availability'], changed: ['volume', 'throughput'], output: ['volume', 'throughput', 'oee'], line: ['volume', 'oee'],
  downtime: ['downtime', 'availability', 'lostProduction'], faults: ['failures', 'faultTime'], maintenance: ['maintenanceTime', 'failures'],
  unitcost: ['costPerUnit'], cost: ['costPerHour', 'opex'], util10: ['utilisation'], weakest: ['roi', 'payback'], invest: ['utilisation'] };
const stop = t => /[.!?]$/.test(t) ? t : `${t}.`;
const longDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fig = (m, v) => fmtMetric(m, v).replace(/\.0(%| |$)/, '$1');

// The notes that bear on an answer: for an asset, its own open problems, decisions and goals; for a topic, notes on the
// site or on an asset the answer names, that share a word with the question and answer, and goals on the topic's
// figures. At most two quoted notes and one goal comparison, placed before the recommendations.
export function withNotes(a, ctx, assetId) {
  const facts = (ctx.facts || []).filter(n => !(n.kind === 'problem' && n.status !== 'open'));
  if (!facts.length) return a;
  const rows = ctx.rows || [], named = new Set(a.blocks.map(b => b.href).filter(Boolean));
  const subjects = new Set(assetId ? [`robot:${assetId}`] : ['site', ...rows.filter(r => r.href && named.has(r.href)).map(r => `robot:${r.id}`)]);
  const nameOf = sub => rows.find(r => `robot:${r.id}` === sub)?.name || '';
  const text = `${a.q} ${a.blocks.map(b => b.text).join(' ')}`;
  const topic = TOPIC_METRICS[a.id] || [];
  const goals = facts.filter(n => n.kind === 'goal' && subjects.has(n.subject) && (assetId || topic.includes(n.metric)));
  // A note on a robot is weighed against the question and the lines about that robot only, so a word elsewhere in a
  // long answer does not pull it in.
  const hrefOf = sub => rows.find(r => `robot:${r.id}` === sub)?.href;
  const textFor = n => n.subject === 'site' ? text : `${a.q} ${a.blocks.filter(b => b.href && b.href === hrefOf(n.subject)).map(b => b.text).join(' ')}`;
  // A recommendation on a robot that an active decision already covers (same robot, a word in common) is not repeated
  // as advice: the answer says what was decided and why, and keeps the suggestion for when it is looked at again.
  const now = ctx.now ?? Math.floor(Date.now() / 1000), active = activeDecisions(facts, null, now), used = new Set();
  const rewrite = b => {
    if (b.kind !== 'recommendation' || !b.href) return b;
    const r = rows.find(x => x.href === b.href), about = a.blocks.filter(x => x.href === b.href).map(x => x.text).join(' ');
    const d = r && active.find(n => n.subject === `robot:${r.id}` && related(n, about, r.name));
    if (!d) return b;
    used.add(d.id);
    return B('note', `Already decided in your notes: "${d.text}"${d.why ? ` Why: ${stop(d.why)}` : ''}${d.until ? ` To be looked at again on ${longDate(d.until)}.` : ''} I would otherwise suggest: ${b.text}`, b.href, d);
  };
  const ab = a.blocks.map(rewrite);
  const quoted = facts.filter(n => n.kind !== 'goal' && !used.has(n.id) && subjects.has(n.subject) && (assetId || related(n, textFor(n), nameOf(n.subject)))).slice(0, 2);
  const add = [];
  const g = goals[0];
  if (g) {
    const v = ctx.goalActual ? ctx.goalActual(g) : null, name = METRIC_DEFS[g.metric]?.name.replace(' (shown as Uptime)', '') || g.metric;
    add.push(B('note', `Goal in your notes: "${g.text}"`, null, g));
    if (v != null && Number.isFinite(v)) add.push(B('calculated', `${name} ${nameOf(g.subject) ? `on ${nameOf(g.subject)} ` : ''}is ${fig(g.metric, v)} against the goal of ${fig(g.metric, g.target)}${['volume', 'failures', 'downtime'].includes(g.metric) ? ` a ${g.per}` : ''}.`));
  }
  for (const n of quoted) add.push(B('note', `${KINDS[n.kind].label} in your notes: "${n.text}"${n.kind === 'decision' && n.why ? ` Why: ${stop(n.why)}` : ''}${n.kind === 'decision' && !active.includes(n) ? ` It was to be looked at again on ${longDate(n.until)}.` : ''}`, null, n));
  if (!add.length && !used.size) return a;
  const k = ab.findIndex(b => b.kind === 'recommendation');
  const blocks = k < 0 ? [...ab, ...add] : [...ab.slice(0, k), ...add, ...ab.slice(k)];
  return { ...a, blocks };
}

export function ask(id, ctx, assetId) { return withNotes(askCore(id, ctx, assetId), ctx, assetId); }
