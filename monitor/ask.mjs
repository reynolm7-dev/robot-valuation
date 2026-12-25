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
import { shareWords } from './costs.mjs';
import { undated, groupsOf } from './insights.mjs';
import { yrs, shortName, modelOnly, sayName, dayIn, weekWords } from './say.mjs';
export { yrs, shortName, modelOnly, sayName, dayIn, weekWords };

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

const pc = v => `${Math.round(v * 100)}%`, n0 = v => Math.round(v).toLocaleString('en-IE'), eur = v => `${v < 0 ? '−' : ''}€${n0(Math.abs(v))}`, h1 = m => `${(m / 60).toFixed(1)} h`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const B = (kind, text, href, note) => ({ kind, text, ...(href ? { href } : {}), ...(note ? { by: note.by || 'Someone', at: note.at } : {}) });
const robots = rows => rows.filter(r => r.kind !== 'machine');
// A return worth naming: below nothing, or 5% under the median it is compared with. Its text, as the rest of a sentence.
const stands = w => !!w && (w.x.ret < 0 || (w.medRet != null && w.x.ret < w.medRet * 0.95));
const back = w => w.text.replace(/^Annual return (−?€\d+(?:,\d{3})*)/, '$1 a year');

// An unusual day in plain words, after a robot's name or "it". A day with less work shows three
// times: as time worked, as units made, and as energy a unit, since the same idle power is shared by fewer. noEcho keeps the first.
const ODD = { util: a => `worked ${pc(a.observed)} of its planned time, against ${pc(a.expected)} usually`, cycle: (a, arm) => `took ${a.observed.toFixed(1)} s for each ${arm ? 'cycle' : 'task'}, against ${a.expected.toFixed(1)} s usually`, fail: a => `failed ${(a.observed * 100).toFixed(1)}% of its tasks, against ${(a.expected * 100).toFixed(1)}% usually`,
  energy: a => `used ${a.observed.toFixed(1)} Wh for each unit, against ${a.expected.toFixed(1)} Wh usually`, output: a => `made ${a.observed.toFixed(1)} units a planned hour, against ${a.expected.toFixed(1)} usually` };
export const oddly = (a, arm) => ODD[a.metric](a, arm), overlap = (a, b) => a.from <= b.until && b.from <= a.until;
export const noEcho = L => L.filter(a => !['output', 'energy'].includes(a.metric) || !L.some(b => b.metric === 'util' && b.asset.id === a.asset.id && overlap(a, b) && (b.observed < b.expected) === (a.metric === 'energy' ? a.observed > a.expected : a.observed < a.expected)));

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

// How a robot's labour is counted, and how many of the robots stand at a typical price rather than their own.
const counted = x => `counting each hour it runs as ${shareWords(x.people)} of a person's work`, guessed = per => per.filter(x => x.typical?.price).length;
function askCore(id, ctx, assetId) {
  const per = ctx.period || 'in the last 7 days', E = ctx.econ, everyone = [...(ctx.rows || []), ...(ctx.machines || [])];
  const nm = r => sayName(r, everyone), Nm = r => cap(nm(r));
  // A sentence from another module, with the names people use in place of the full ones.
  const told = t => cap([...everyone].filter(r => r.name && nm(r) !== r.name).sort((a, b) => b.name.length - a.name.length).reduce((s, r) => s.split(r.name).join(nm(r)), t)).replace(/([.!?] )the /g, '$1The ');
  const out = (o) => ({ id, period: per, enough: true, blocks: [], next: [], ...o, q: o.q || ASK.find(x => x.id === id)?.q || o.title });
  // one: the only robot here, so nothing is ranked against others.
  const rows = robots(ctx.rows || []), one = rows.length === 1 ? rows[0] : null, lostOf = E?.lost || E?.per || [];
  if (id === 'asset') {
    const r = rows.find(x => x.id === assetId); if (!r) return out({ title: 'That asset', enough: false, blocks: [B('fact', 'No asset by that name on this site.')] });
    const x = E?.per.find(p => p.row.id === r.id), an = (ctx.anom?.list || []).filter(a => a.asset.id === r.id);
    const blocks = [B('fact', `${Nm(r)} is ${String(r.status || 'not reporting').toLowerCase()}${r.area ? ` in ${r.area}` : ''}.`, r.href)];
    if (r.availability != null) blocks.push(B('calculated', `Uptime ${pc(r.availability)} of planned time${r.oee != null ? `, OEE ${pc(r.oee)}` : ''} ${per}.`));
    for (const f of (r.findings || []).filter(f => f.level !== 'ok').slice(0, 3)) blocks.push(B('fact', `${f.check}: ${f.detail}`, r.href));
    for (const a of noEcho(an).slice(0, 2)) blocks.push(B('calculated', `It ${oddly(a, r.kind === 'arm')}, ${a.days > 1 ? `for ${a.days} days from` : 'on'} ${dayIn(a.from + 43200, ctx.tz)}.`, r.href));
    if (x) blocks.push(B('estimate', `About ${eur(x.cost)} a year to own and run. It saves about ${eur(x.labour)} a year in labour, ${counted(x)}, so its annual return is ${eur(x.ret)}${x.payback ? ` and it pays back in about ${yrs(x.payback)}` : ''}.`));
    return out({ q: `How is ${nm(r)} doing?`, title: r.name, blocks, next: [{ text: `Open ${nm(r)}`, href: r.href }] });
  }
  // The briefing: the first lines of what changed, downtime, maintenance and anything unusual, in that order.
  if (id === 'today') {
    const first = (k, kinds, n = 1) => askCore(k, ctx).blocks.filter(b => kinds.includes(b.kind)).slice(0, n);
    const C = ctx.changed, maint = askCore('maintenance', ctx).blocks;
    const blocks = [...(C?.byAsset?.length ? [B('fact', C.text[0])] : []), ...(lostOf.length ? first('downtime', ['calculated']) : []),
      ...maint.filter(b => b.kind === 'fact').slice(0, 2), ...first('unusual', ['calculated']), ...maint.filter(b => b.kind === 'recommendation')];
    return out({ blocks: blocks.length ? blocks : [B('fact', 'No running hours yet, so there is nothing to brief on.')], enough: blocks.length > 0,
      next: [{ text: 'Open Overview', href: '#/overview' }, { text: 'Open Maintenance', href: '#/maintenance' }] });
  }
  if (id === 'changed') {
    const C = ctx.changed; if (!C || !C.byAsset.length) return out({ enough: false, blocks: [B('fact', 'There are not two full weeks of data yet, so there is nothing to compare.')] });
    const top = C.byAsset.filter(a => Math.abs(a.diff) >= 1).slice(0, 6);
    return out({ period: 'this week against the week before', blocks: [B('fact', C.text[0]), ...C.text.slice(1).map(t => B('calculated', told(t)))],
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
      const lost = lostOf.length ? askCore('downtime', ctx).blocks.slice(0, 2) : [];
      return out({ blocks: [B('fact', `Output has not fallen. ${C.text[0]}`), B('fact', 'There is no line target on this site, so "down" can only be measured against last week.'),
        ...C.text.slice(1).map(t => B('calculated', told(t))), ...lost,
        B('recommendation', 'Add a line target, to see when output is actually short.', '#/settings'),
        ...(fell ? [B('recommendation', `Look at ${nm(fell.asset)}: it made ${n0(-fell.diff)} fewer units than the week before.`, fell.asset.href)] : [])],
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
    return out({ blocks: [B('estimate', `${Nm(top[0].row)} costs ${one ? '' : 'the most: '}about ${eur(top[0].cost)} a year to own and run (depreciation, finance, upkeep, software and power), €${top[0].perHour?.toFixed(2) ?? 'n/a'} a running hour.`, top[0].row.href),
      ...(guessed(E.per) ? [B('estimate', guessed(E.per) === E.per.length ? 'Prices are typical for each kind of robot until you enter your own on Money.' : 'Some prices are typical for the kind of robot, until you enter your own on Money.', '#/money')] : []), ...(stands(ctx.weak?.[0]) ? [B('calculated', `${Nm(ctx.weak[0].x.row)} has the weakest return: ${back(ctx.weak[0])}`, ctx.weak[0].x.row.href)] : [])],
      chart: { unit: '€ a year', rows: top.map(x => ({ label: x.row.name, value: Math.round(x.cost), href: x.row.href })) }, next: [{ text: 'Open Financials', href: '#/financials' }] });
  }
  if (id === 'weakest') {
    const W = ctx.weak || [], x1 = one && E?.per[0];
    if (one) return out({ enough: !!x1, blocks: [B('fact', 'There is only one robot here, so there is none to rank it against.'), ...(x1 ? [B('estimate', `By itself: about ${eur(x1.cost)} a year to own and run, and it saves about ${eur(x1.labour)} a year in labour, ${counted(x1)}.`, one.href)] : [])], next: [{ text: 'Open Financials', href: '#/financials' }] });
    if (!W.length) return out({ enough: false, blocks: [B('fact', 'Ranking needs at least two assets with running hours.')] });
    const neg = E.per.filter(x => x.ret < 0), odd = W.filter(stands).slice(0, 3);
    return out({ blocks: [B('estimate', neg.length ? `${neg.length} asset${neg.length > 1 ? 's' : ''} cost more a year than the labour ${neg.length > 1 ? 'they do' : 'it does'}: ${neg.map(x => nm(x.row)).join(', ')}.` : `Every robot saves more than it costs a year${guessed(E.per) ? ', at typical prices' : ''}.`),
      ...(odd.length ? odd.map(w => B('calculated', `${Nm(w.x.row)}: ${back(w)}`, w.x.row.href)) : [B('fact', 'None stands out: each returns about as much as the others.')]),
      ...(odd[0]?.reasons[0] ? [B('recommendation', `Start with ${nm(odd[0].x.row)}: it ${odd[0].reasons[0]}.`, odd[0].x.row.href)] : [])],
      chart: { unit: '€ a year', signed: true, rows: W.map(w => ({ label: w.x.row.name, value: Math.round(w.x.ret), href: w.x.row.href })) }, next: [{ text: 'See every asset\'s economics', href: '#/financials' }] });
  }
  if (id === 'downtime') {
    if (!E || !(E.per.length || E.young?.length)) return out({ enough: false, blocks: [B('fact', 'No running hours yet.')] });
    const lost = [...lostOf].filter(x => x.lostUnits >= 1).sort((a, b) => b.lostUnits - a.lostUnits);
    const short = E.unpriced ? (ctx.lines || []).filter(L => L.target && L.done < L.target) : [];
    const price = short.length ? B('fact', `${short.map(L => `${L.id} is ${n0(L.target - L.done)} units short of its target`).join(', and ')}, and no margin per part is set, so I can't price it.`, '#/settings')
      : E.lostEur > 0 ? B('estimate', `Priced where demand went unmet, that is about ${eur(E.lostEur)}. Output lost where the line still met its target is counted at €0.`)
      : E.lostEur === 0 ? B('estimate', 'It cost no sales: every line still met its target.') : B('fact', 'It is not priced: add a margin per part and line targets in Settings, or your own figure per stopped hour.', '#/settings');
    return out({ blocks: [B('calculated', `About ${n0(E.lostUnits)} units' worth of time${one ? `, ${h1(E.lostMin)},` : ''} was lost to faults and waiting ${per}.`), price,
      ...(lost[0] && !one ? [B('calculated', `${Nm(lost[0].row)} lost the most: ${n0(lost[0].lostUnits)} units, ${h1(lost[0].lostMin)}.${/^Not priced/.test(lost[0].lostNote) ? '' : ` ${lost[0].lostNote}`}`, lost[0].row.href)] : [])],
      chart: { unit: 'units', rows: lost.slice(0, 6).map(x => ({ label: x.row.name, value: Math.round(x.lostUnits), href: x.row.href })) }, next: [{ text: 'Downtime by cause', href: '#/intelligence' }] });
  }
  if (id === 'faults') {
    // Robots by their stops or failed tasks, and the machines beside them by their alarms.
    const by = [...rows.filter(r => (r.failed || 0) + (r.fault || 0) + (r.estop || 0) > 0).map(r => ({ r, n: (r.failed || 0) || (r.estop || 0), word: r.kind === 'arm' ? 'stop' : 'failed task', fault: r.fault || 0 })),
      ...(ctx.machines || []).filter(m => m.alarms?.n).map(m => ({ r: m, n: m.alarms.n, word: 'alarm', fault: 0, top: m.alarms }))].sort((a, b) => b.n - a.n || b.fault - a.fault).slice(0, 6);
    if (!by.length) return out({ blocks: [B('fact', `No faults, alarms or failed tasks recorded ${per}.`)] });
    const t = ctx.tasks, count = x => `${n0(x.n)} ${x.word}${x.n === 1 ? '' : 's'}`, [first, next] = by;
    return out({ blocks: [B('fact', `${Nm(first.r)} had ${everyone.length === 1 ? '' : 'the most: '}${count(first)}${first.fault ? ` and ${h1(first.fault)} of faults` : ''} ${per}.`, first.r.href),
      ...(first.top?.top ? [B('fact', first.n === 1 ? `It was "${first.top.top}".` : first.top.topN === first.n ? `All were "${first.top.top}".` : `Most often: "${first.top.top}" (${n0(first.top.topN)} of ${n0(first.n)}).`)] : []), ...(next && first.r.kind === 'machine' ? [B('fact', `Next: ${nm(next.r)}, ${count(next)}.`, next.r.href)] : []),
      ...(t?.reasons?.length ? [B('fact', `The most common reason across the site: ${t.reasons[0][0].toLowerCase()} (${n0(t.reasons[0][1])} times).`)] : []),
      ...(t?.repeated?.length ? [B('recommendation', `${Nm(rows.find(r => r.id === t.repeated[0].id) || { name: t.repeated[0].id })} failed the same way ${t.repeated[0].n} times in two days: look at that first.`)] : [])],
      chart: { unit: 'count', rows: by.map(x => ({ label: x.r.name, value: x.n, href: x.r.href })) }, next: [{ text: 'Open Tasks', href: '#/tasks' }] });
  }
  if (id === 'unusual') {
    const A = ctx.anom; if (!A) return out({ enough: false, blocks: [B('fact', 'No history to check yet.')] });
    const few = A.learning.length, some = A.learning.map(k => everyone.find(r => r.id === (k.id ?? k))).filter(Boolean), who = few === 1 && some[0] ? `${Nm(some[0])} has` : `${few} robot${few > 1 ? 's have' : ' has'}`;
    if (few && few >= A.checked) return out({ enough: false, blocks: [B('fact', `It is too early to say. ${who} fewer than 5 working days to compare a day with.`)] });
    if (!A.list.length) return out({ blocks: [B('calculated', `Nothing unusual: ${one ? `the last 7 days of ${nm(one)}` : 'the last 7 days of every robot'} were within the usual range, checked against up to 14 working days before them.`), ...(few ? [B('fact', `${who} too little history to check yet.`)] : [])] });
    return out({ blocks: [...A.list.slice(0, 4).map(a => B('calculated', `${Nm(a.asset)}, ${a.label.toLowerCase()}: ${a.text}`, a.asset.href)), B('recommendation', A.list[0].means)],
      chart: { unit: 'times its usual spread', rows: A.list.slice(0, 6).map(a => ({ label: `${a.asset.name}: ${METRICS[a.metric].label.toLowerCase()}`, value: +a.z.toFixed(1), href: a.asset.href })) }, next: [{ text: 'Every anomaly on Intelligence', href: '#/intelligence' }] });
  }
  if (id === 'maintenance') {
    const need = rows.flatMap(r => (r.findings || []).filter(f => f.level !== 'ok' && !(f.check === 'Service' && r.service)).map(f => ({ r, f }))).sort((a, b) => (a.f.level === 'act' ? 0 : 1) - (b.f.level === 'act' ? 0 : 1));
    const due = rows.filter(r => r.service && r.service.days != null).sort((a, b) => a.service.days - b.service.days).slice(0, 3);
    const gaps = [...groupsOf(undated(rows), r => r.service.note || r.service.says)].map(([why, rs]) => B('fact', `${rs.map(nm).join(', ')}: ${why}.`, '#/maintenance'));
    if (!need.length && !due.length && !gaps.length) return out({ blocks: [B('fact', 'Nothing needs maintenance now.')] });
    return out({ blocks: [...need.slice(0, 4).map(x => B('fact', `${Nm(x.r)}, ${x.f.check.toLowerCase()}: ${x.f.detail}`, x.r.href)),
      ...due.map(r => B('prediction', r.service.says ? `${Nm(r)}: ${r.service.says}.` : `${Nm(r)}: service due in about ${n0(r.service.days)} days (${n0(r.service.hours)} running hours), at its current pace.`, r.href)), ...gaps,
      ...(need[0] ? [B('recommendation', `First: ${nm(need[0].r)}, because it is ${need[0].f.level === 'act' ? 'marked Act now' : 'on Watch'}.`, need[0].r.href)] : [])], next: [{ text: 'Open Maintenance', href: '#/maintenance' }] });
  }
  if (id === 'unitcost') {
    if (!E?.perUnit) return out({ enough: false, blocks: [B('fact', 'No units counted yet, so there is no cost per unit.')] });
    const per2 = [...E.per].filter(x => x.perUnit != null).sort((a, b) => b.perUnit - a.perUnit);
    return out({ blocks: [B('estimate', one ? `About €${E.perUnit.toFixed(3)} of robot cost per unit (cycle or task): its annual cost over the units it makes a year.` : `About €${E.perUnit.toFixed(3)} of robot cost per unit (cycle or task) across the site: the annual cost of every asset over the units they make a year.`),
      B('fact', 'This is the robots\' share only. Materials, people and overheads are not in it.'), ...(per2[0] && !one ? [B('estimate', `Highest: ${nm(per2[0].row)} at €${per2[0].perUnit.toFixed(3)} a unit.`, per2[0].row.href)] : [])],
      chart: { unit: '€ a unit', decimals: 3, rows: per2.slice(0, 6).map(x => ({ label: x.row.name, value: +x.perUnit.toFixed(3), href: x.row.href })) } });
  }
  if (id === 'util10') {
    const S = ctx.util10; if (!S?.ok) return out({ enough: false, blocks: [B('fact', 'No running hours yet to project from.')] });
    const d = k => S.after[k] - S.before[k], was = S.before.payback ? yrs(S.before.payback) : null, will = S.after.payback ? yrs(S.after.payback) : null;
    return out({ period: 'projected for a year, from this week', blocks: [B('prediction', `About ${n0(d('units'))} more units a year (${pc(d('units') / Math.max(1, S.before.units))} more), capped where a robot would pass its planned hours.`),
      B('estimate', `The annual return rises by about ${eur(d('ret'))}, to ${eur(S.after.ret)}${!will || was === will ? '' : was ? `, and payback moves from about ${was} to about ${will}` : `, and it would pay back in about ${will}`}.`),
      B('recommendation', `${one ? 'The extra time has to come out of its waiting and its stops.' : 'Where the extra time is: the robots with the most waiting first.'} Try other changes under "Try a decision" on Financials.`)],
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
    const { x: target, line } = helpFirst(ctx);
    if (!target) return out({ enough: false, blocks: [B('fact', 'Not enough running data to say where capacity is short.')] });
    // The robot that sets the pace carries the busy figure the pages and George's other answers use.
    const pace = ctx.neck?.station === target.row.name ? `it is busy ${pc(ctx.neck.busyShare)} of its time` : `used ${pc(target.util)} of planned time`;
    if (one) return out({ blocks: [B('calculated', `${Nm(one)} worked ${pc(target.util)} of its planned time ${per}.`, one.href), B('recommendation', target.util >= 0.85 ? `There is little of its time left, so a faster cycle or a second robot beside it is where more output would come from.` : `Use the rest of its planned time first: that costs less than a second robot. Its waiting is on Financials, under lost time.`),
      B('estimate', 'Try "Add a robot" under "Try a decision" on Financials to see the payback before you buy.')], next: [{ text: 'Try a decision', href: '#/financials' }] });
    return out({ blocks: [B('calculated', line ? `${Nm(target.row)} sets the pace of ${target.row.home}, which is short of its target. It is used ${pc(target.util)} of planned time, the most of any robot there.` : `${Nm(target.row)} has the least spare time: ${pace}, more than any other robot.`, target.row.href),
      B('recommendation', `${!line && ctx.neck?.one === false ? `A second robot beside ${nm(target.row)} would add only to that job, because these robots work as separate cells.` : `A second robot beside ${nm(target.row)}, or moving work off it, is where added capacity would show in output first.`} First check that waiting and faults on that station are already low.`),
      B('estimate', 'Try "Add a robot" under "Try a decision" on Financials to see the payback before you buy.')], next: [{ text: 'Try a decision', href: '#/financials' }] });
  }
  return out({ enough: false, title: 'Not a question I can answer yet', blocks: [B('fact', 'I answer the questions listed above, and questions about an asset by its name.')] });
}

// The robot more capacity would help first: the one that sets the pace of a line short of its target (line: that line); on one
// line of arms, the one that holds it up; otherwise the one with the least spare time. The arms' busy share (line.mjs) says
// nothing of other kinds of robot, so where there are any it goes by the share of planned time each one used.
export function helpFirst(ctx) {
  const per = ctx.econ?.per || [], at = l => l.share ?? l.done / l.target;
  for (const line of (ctx.lines || []).filter(l => l.target && at(l) < 0.95).sort((a, b) => at(a) - at(b))) { const x = per.find(v => v.bottleneck && v.row.home === line.id); if (x) return { x, line }; }
  const named = per.find(x => x.row.name === ctx.neck?.station), held = named && (ctx.neck.one !== false || per.every(x => x.kind === 'arm')) ? named : null;
  return { x: held || per.filter(x => x.util != null).sort((a, b) => b.util - a.util)[0] || null, line: null };
}

// The figures each question is about, so a goal on one of them is compared in the answer.
const TOPIC_METRICS = { today: ['oee', 'volume', 'availability'], changed: ['volume', 'throughput'], output: ['volume', 'throughput', 'oee'], line: ['volume', 'oee'],
  downtime: ['downtime', 'availability', 'lostProduction'], faults: ['failures', 'faultTime'], maintenance: ['maintenanceTime', 'failures'],
  unitcost: ['costPerUnit'], cost: ['costPerHour', 'opex'], util10: ['utilisation'], weakest: ['roi', 'payback'], invest: ['utilisation'],
  made: ['volume', 'throughput'], stops: ['failures'], quality: ['quality'], power: ['energy', 'energyPerUnit'], fleet: ['availability'], compare: ['oee', 'availability'] };
// Beginnings of words that are in nearly every answer, so sharing one says nothing about a note.
const COMMON = 'robo mobi part unit asse smal runs runn wait left curr orde chan keep need work made betw only'.split(' '), SKIP = new Set(COMMON), SITE_SKIP = new Set([...COMMON, 'stop']);
const stop = t => /[.!?]$/.test(t) ? t : `${t}.`;
const longDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const fig = (m, v) => fmtMetric(m, v).replace(/\.0(%| |$)/, '$1');

// The notes that bear on an answer. How a robot is, or what is wrong with it: its own open problems, decisions and goals.
// Any other question: notes on the site, or on a robot the answer names, whose own words (not the reason given) share a real
// word with it, and goals on the question's figures. At most two quoted notes and one goal comparison, placed before the
// recommendations, or after the first job when the answer opens with one.
export function withNotes(a, ctx, assetId) {
  const facts = (ctx.facts || []).filter(n => !(n.kind === 'problem' && n.status !== 'open'));
  if (!facts.length) return a;
  const rows = ctx.rows || [], named = new Set(a.blocks.map(b => b.href).filter(Boolean));
  const subjects = new Set(assetId ? [`robot:${assetId}`] : ['site', ...rows.filter(r => r.href && named.has(r.href)).map(r => `robot:${r.id}`)]);
  const nameOf = sub => rows.find(r => `robot:${r.id}` === sub)?.name || '';
  const text = `${a.q} ${a.blocks.map(b => b.text).join(' ')}`;
  const topic = TOPIC_METRICS[a.id] || [], whole = assetId && ['asset', 'problem'].includes(a.id) && !a.about;
  const goals = facts.filter(n => n.kind === 'goal' && subjects.has(n.subject) && (whole || topic.includes(n.metric)));
  // A note on a robot is weighed against the question and the lines about that robot only, so a word elsewhere in a
  // long answer does not pull it in. An answer about one robot is all about it.
  const hrefOf = sub => rows.find(r => `robot:${r.id}` === sub)?.href;
  const textFor = n => n.subject === 'site' || assetId ? text : `${a.q} ${a.blocks.filter(b => b.href && b.href === hrefOf(n.subject)).map(b => b.text).join(' ')}`;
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
  const quoted = facts.filter(n => n.kind !== 'goal' && !used.has(n.id) && subjects.has(n.subject) && (whole || related({ text: n.text }, textFor(n), nameOf(n.subject), n.subject === 'site' ? SITE_SKIP : SKIP))).slice(0, 2);
  const add = [];
  const g = goals[0];
  if (g) {
    const v = ctx.goalActual ? ctx.goalActual(g) : null, name = METRIC_DEFS[g.metric]?.name.replace(' (shown as Uptime)', '') || g.metric;
    add.push(B('note', `Goal in your notes: "${g.text}"`, null, g));
    const at = nameOf(g.subject) ? ` on ${sayName(rows.find(r => `robot:${r.id}` === g.subject), [...rows, ...(ctx.machines || [])])}` : '';
    if (v != null && Number.isFinite(v)) add.push(B('calculated', `${g.metric === 'failures' ? `There ${Math.round(v) === 1 ? 'was' : 'were'} ${fig(g.metric, v)} failure${Math.round(v) === 1 ? '' : 's'}${at}` : `${name}${at} is ${fig(g.metric, v)}`} against the goal of ${fig(g.metric, g.target)}${['volume', 'failures', 'downtime'].includes(g.metric) ? ` a ${g.per}` : ''}.`));
  }
  for (const n of quoted) add.push(B('note', `${KINDS[n.kind].label} in your notes: "${n.text}"${n.kind === 'decision' && n.why ? ` Why: ${stop(n.why)}` : ''}${n.kind === 'decision' && !active.includes(n) ? ` It was to be looked at again on ${longDate(n.until)}.` : ''}`, null, n));
  if (!add.length && !used.size) return a;
  let k = ab.findIndex(b => b.kind === 'recommendation');
  if (k === 0) while (k < ab.length && (k === 0 || ab[k].kind === 'recommendation' || (ab[k].href && ab[k].href === ab[0].href))) k++;
  const blocks = k < 0 ? [...ab, ...add] : [...ab.slice(0, k), ...add, ...ab.slice(k)];
  return { ...a, blocks };
}

export function ask(id, ctx, assetId) { return withNotes(askCore(id, ctx, assetId), ctx, assetId); }
