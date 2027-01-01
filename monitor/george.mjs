// George, Halberd's assistant: works out what a question means and answers it from this site's own data. Built-in rules
// and sums, no AI service: George never makes up an answer. A question the data can't answer gets told so, with the
// closest ones it can. Pure functions, no I/O, so it runs in Node tests and the browser.
//
//   understand(text, { rows, orders, last, here }) → a turn { id, assetId, about, order } (or { go: href }), or null
//   reply(turn, ctx)                               → { id, q, period, enough, blocks, next, follow, subject, finding }
//   opening(ctx, here)                             → { text, ask: [three questions that fit the page] }
//
// The analysis answers (what changed, what downtime cost, which robot costs most) are ask.mjs's own. George adds the
// rest of a conversation: what to do first, what was found, whether a repair worked, stops, orders, spares, today's
// parts, energy, quality, shifts, what a figure means, and follow-ups such as "why?" and "and Cell 2?".
//
// Every line of an answer says what kind it is, as in ask.mjs (fact, calculated, estimate, prediction, recommendation,
// note). George's own words about itself are 'say' and carry no label.
//
// ctx: ask.mjs's ctx plus, all optional (an answer that needs a missing one says what is missing):
//   site { name, demo, robots, machines }, tz, now, findings (ledger.mjs), issues (issues.mjs, ranked), waiting (jobs to
//   approve), made { today { parts, last, lastDay, day }, yesterday, week, before, unit, eurPerPart }, orders { rows,
//   extraHours, done, rate, need, tight, next, uncounted },
//   spares [{ id, name, href, joint, part, weeksLeft, leadTimeWeeks, orderInWeeks, urgent, priceEur }], safety [{ at, id,
//   type, what }], neck (line.mjs bottleneck), stopsOf(id) → stop stories, power [{ id, name, href, kwh, eur, perPartWh, basePerPartWh, unit }],
//   quality { good, scrap, days }, shift { name, from, to, parts, unit, good, scrap, by },
//   feeds (model.mjs, feedHours: every robot's hours), downOf(id, from, to) → an arm's stops and the reasons given at the cell
//   (the week from there without `to`), alarmsIn(from, to) → [{ id, what, at, min }], the machines' alarms
import { ask, helpFirst, withNotes, sayName, modelOnly, oddly, overlap, noEcho, dayIn, yrs, KIND_LABEL } from './ask.mjs';
import { shareNote } from './costs.mjs';
import { undated, groupsOf, serviceAsk } from './insights.mjs';
import { shortName } from './say.mjs';
import { METRIC_DEFS, fmtMetric } from './metrics.mjs';
import { findFinding, waitsLine, unsureLine, SURE } from './ledger.mjs';
import { PHRASES } from './george-phrases.mjs';
import { readingOf } from './steps.mjs';
import { lostTime, NO_REASON, OFF, dayBeside, dayNamed, dayAsked, daysTo, worstSpell, longAsked, monthSpan } from './why.mjs';
import { splitAsset, whatChanged } from './explain.mjs';
import { tryChange } from './line.mjs';

const DAY = 86400;
const n0 = v => Math.round(v).toLocaleString('en-IE'), eur = v => `${v < 0 ? '−' : ''}€${n0(Math.abs(v))}`, pc = v => `${Math.round(v * 100)}%`;
const pl = (n, one, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`;
// At the start of a sentence, small counts are words: "Three findings are open".
const NINE = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], Pl = (n, one, many = `${one}s`) => `${NINE[n] || n0(n)} ${n === 1 ? one : many}`;
const low = s => s ? s[0].toLowerCase() + s.slice(1) : s, cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const B = (kind, text, href) => ({ kind, text, ...(href ? { href } : {}) });
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const list = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
// "a protective stop", "an emergency stop"; anything else as it is.
// A safety event with its robot: "a protective stop on Cell 3", "a person inside the safety field of AMR-008".
const aStop = (x, on) => x.type === 'zone' ? `a person inside the safety field of ${on}` : `${/stop$/i.test(x.what) ? `${/^[aeiou]/i.test(x.what) ? 'an' : 'a'} ` : ''}${low(x.what)} on ${on}`;
// What a finding reads now, in the words the suggested jobs use too (engine/steps.js).
const reading = (f, alt = '') => readingOf(f?.now || f?.fact || alt, f);

// ---- Reading the question ---------------------------------------------------------------------------------------------------
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function tidy(s) {
  return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019`\u00b4]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/\bcan't\b/g, 'cannot').replace(/\bwon't\b/g, 'will not').replace(/n't\b/g, ' not').replace(/\b(what|who|where|when|how|that|it|there|here)'?s\b(?!\w)/g, (m, w) => m === 'its' ? m : `${w} is`)
    .replace(/\bi'm\b/g, 'i am').replace(/'re\b/g, ' are').replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'d\b/g, ' would').replace(/\bu\b/g, 'you').replace(/\br\b/g, 'are').replace(/\b(?:wich|witch|whch)\b/g, 'which').replace(/\b(?:wht|wat|whta|waht)s?\b/g, m => m.endsWith('s') ? 'what is' : 'what').replace(/\bteh\b/g, 'the').replace(/\bspair/g, 'spare').replace(/\bcel\b/g, 'cell').replace(/\bma?i?nt[aeiou]+n[ae]n[cs]e\b/g, 'maintenance')
    .replace(/utiliz/g, 'utilis').replace(/(cell|line|robot|arm|machine) (one|two|three|four|five|six|seven|eight|nine|ten)\b/g, (m, a, n) => `${a} ${NUM[n]}`)
    .replace(/[,;!]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Words George knows, for typing slips: a word that is none of these, nor everyday English, becomes the closest one that
// starts with the same letter ("maintainance", "ouput", "vaccum").
const KNOWN = new Set(`today yesterday tomorrow week month shift shifts parts part units unit output production produced produce making target orders order customer deliver delivery finish finished robot robots machine machines cell cells working running
offline stopped stopping stops stop idle waiting downtime lost cost costs money worth price expensive spare spares repair repaired repairs fixed service maintenance overdue energy power electricity quality scrap reject rejects defects
findings finding found problem problems issue issues wrong broken unusual strange first urgent important attention priority approved approve confirmed temperature current gripper vacuum battery joint cycle utilisation availability performance
throughput payback return investment safety emergency protective safeguard mean means explain calculated measured shoulder elbow wrist happening changed different compared bottleneck capacity palletiser conveyor lathe welding baseline normal
verified credited estimated routine routines saved savings working uptime fault faults failures failed health handover material materials allocate available profit profits
profitable profitability manufacture equipment improve increase inventory margin margins`.split(/\s+/));
const PLAIN = new Set(`a about above after again against all also am an and another any anything are arent around as at away back be because been before being best better between both but buy by called came can cannot come could day days did do does doing done
down each early either else even ever every everyone everything fast faster few fewer for from get gets getting give given go goes going gone good got great had happen happened has have having he hello help her here hey hi high him his hour hours how
i if in into is it its just keep know last late later least less let like likely line lines little long look looking low made make many matter may maybe me mean might minute more most much must my name need needs never new next night no nobody not
nothing now number of off ok okay old on once only open or other our out over own past pay people per please put question quick quickly quite really right same saw say see seem seen send set she should show since slow slower small so some someone
something soon sort start started still such sure take talk tell than thank thanks that the their them then there these they thing things think this those though time times to together told too took top try turn two type under until up us use used
using very want was waste wasted wasting way we well went were what when where which while who whole why will with within without word words work works worked world worst would year years yes yet you your joke weather story poem president football play music write
wrote read reads real robotic start-up price stock share shares tesla cloud news date birthday love hate sing game games recipe cook dinner lunch film movie book song`.split(/\s+/));
function near(a, b, max) {   // edits between two words, counting two letters swapped as one; over max is max + 1
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p = [], q = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const r = [i];
    for (let j = 1; j <= b.length; j++) {
      r[j] = Math.min(q[j] + 1, r[j - 1] + 1, q[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) r[j] = Math.min(r[j], p[j - 2] + 1);
    }
    p = q; q = r;
  }
  return q[b.length];
}
// "change" and "changed", "difference" and "different" are two words, not one of them misspelt: the same letters but for the
// very end, and a different last letter. "problm" and "problem" end the same way, so that is a slip.
const kin = (a, b) => { let p = 0; while (p < a.length && a[p] === b[p]) p++; return p >= Math.min(a.length, b.length) - 1 && a.at(-1) !== b.at(-1) && !(a.length === b.length && [...a].sort().join('') === [...b].sort().join('')); };
export function spell(text, names = new Set()) {
  return text.replace(/[a-z]{5,}/g, w => {
    if (KNOWN.has(w) || PLAIN.has(w) || names.has(w) || (w.endsWith('s') && (KNOWN.has(w.slice(0, -1)) || PLAIN.has(w.slice(0, -1))))) return w;
    const max = w.length >= 8 ? 2 : 1; let best = null, d = max + 1;
    for (const k of KNOWN) if (k[0] === w[0] && !kin(w, k)) { const n = near(w, k, max); if (n < d) { d = n; best = k; } }
    return best || w;
  });
}

// The robot or machine a question names, and the question with that name taken out, so "Line A: palletiser" is not read as
// a question about a line. By full name, by number ("H14" for H-014), by its short name ("Cell 3") when no other robot has
// it, or by the one word that is only in its name ("the conveyor").
const key = s => tidy(s).replace(/[^a-z0-9]/g, '').replace(/([a-z])0+(?=\d)/g, '$1');
const SHORT = /\s*(?::|\s[-–—]\s)/;
const GENERIC = new Set('line cell area zone with from robot machine pack part parts and the for end tending small large source power weld first'.split(' '));
export function whichAsset(text, rows = []) {
  const t = tidy(text); let best = null, form = '', at = null;
  const has = n => n && new RegExp(`(^|[^a-z0-9])(${esc(n)})(?![a-z0-9])`).exec(t);
  const take = (r, n) => { const m = has(n); if (m && n.length > form.length) { best = r; form = n; at = m; } };
  const bots = rows.filter(r => r.kind !== 'machine'), shortOf = r => { const n = tidy(r.name), i = n.search(SHORT); return i >= 3 ? n.slice(0, i).trim() : null; };
  const count = (list, k) => list.filter(r => shortOf(r) === k).length;
  for (const r of rows) { take(r, tidy(r.name)); take(r, tidy(r.id)); }
  if (!best) for (const r of rows) { const m = modelOnly(r); if (m && rows.filter(x => modelOnly(x) === m).length === 1) take(r, tidy(m)); }
  // Several share a short name: the words beside it say which ("the infeed conveyor on Line A", "the CNC mill at Cell 2").
  if (!best) for (const s of new Set(rows.map(shortOf).filter(Boolean))) {
    const m = has(s), group = m ? rows.filter(r => shortOf(r) === s) : []; if (group.length < 2) continue;
    const said = new Set(`${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.match(/[a-z]{3,}/g) || []), wordsOf = r => tidy(r.name).slice(s.length).match(/[a-z]{3,}/g) || [];
    const score = group.map(r => ({ r, n: wordsOf(r).filter(w => said.has(w)).length + (said.has(wordsOf(r).at(-1)) ? 0.5 : 0) })).sort((a, b) => b.n - a.n);
    if (!(score[0].n > score[1].n)) continue;
    const ws = wordsOf(score[0].r).map(esc).join('|'), p = new RegExp(`(?:\\bthe )?(?:\\b(?:${ws}) )+(?:robot |machine )?(?:(?:on|at|in|of|for|from|by) )?(?:the )?${esc(s)}(?![a-z0-9])|\\b${esc(s)}(?:'s)?:? (?:the )?(?:(?:${ws})(?: |$))+`).exec(t);
    best = score[0].r; form = p ? p[0].trim() : m[2]; at = p ? { index: p.index, 1: '' } : m; break;
  }
  if (!best) for (const r of rows) { const s = shortOf(r); if (s && (r.kind === 'machine' ? count(rows, s) === 1 : count(bots, s) === 1)) take(r, s); }
  if (!best) for (const m of t.matchAll(/\b([a-z]{1,7})[\s-]?0*(\d{1,4})\b/g)) {
    const k = m[1] + +m[2], r = rows.filter(x => key(x.id) === k || key(x.name) === k || (shortOf(x) && key(shortOf(x)) === k && (x.kind !== 'machine' || count(rows, shortOf(x)) === 1)));
    // "Cell 2" for "Weld cell 2", when no other robot's name ends so.
    const end = new RegExp(`(?:^|[^a-z0-9])${m[1]}[\\s-]?0*${+m[2]}$`), ends = r.length ? [] : bots.filter(x => end.test(tidy(x.name)) || end.test(shortOf(x) || '')), hit = r.length === 1 ? r[0] : ends.length === 1 ? ends[0] : null;
    if (hit) { best = hit; form = m[0]; at = { index: m.index, 0: m[0], 1: '' }; break; }
  }
  if (!best) {
    const wordsOf = r => tidy(r.name).match(/[a-z]{4,}/g) || [], all = new Map();
    for (const r of rows) for (const w of new Set(wordsOf(r))) if (!GENERIC.has(w)) all.set(w, [...(all.get(w) || []), r]);
    for (const w of t.match(/[a-z]{4,}/g) || []) {
      const c = all.get(w) || all.get(w.replace(/s$/, '')) || (w.length > 6 && [...all].find(([k]) => k.length > 4 && w.startsWith(k))?.[1]) || [], ends = c.filter(r => wordsOf(r).at(-1) === w), r = c.length === 1 ? c[0] : ends.length === 1 ? ends[0] : null;
      if (r) { best = r; form = w; at = has(w) || has(`${w}`); break; }
    }
  }
  if (!best) return { row: null, rest: t };
  const i = at ? at.index + (at[1]?.length || 0) : t.indexOf(form);
  return { row: best, rest: `${t.slice(0, Math.max(0, i))}@asset${t.slice(i + form.length)}`.replace(/@asset:?\s*(cell|robot|machine|arm)?\b/, '@asset ').replace(/\s+/g, ' ').trim() };
}

// ---- What each question sounds like --------------------------------------------------------------------------------------------
// [weight, pattern] pairs, read against the tidied question. The highest total wins; the first of equals wins.
const WHEN = '(?:today|so far|yesterday|this week|last week|this month|now)';
const PAYS = '(?:rois?|returns?|payback|pa(?:y|ys|id|ying) (?:us )?(?:back|off)|pa(?:ys?|id) for (?:itself|themselves))', TOP = '(?:best|highest|biggest|greatest|most|top|strongest|fastest|quickest|soonest|first)';
const BEST = new RegExp(`\\b${TOP}\\b.*\\b${PAYS}\\b|\\b${PAYS}\\b.*\\b${TOP}\\b`);
const TALK = [
  { id: 'cannot', q: 'Can you control a robot?', p: [[9, /^(?:(?:can|could|would|will) you |please |just |go and |george )*(?:start|stop|pause|restart|reset|reboot|jog|move|home|slow|speed|switch|shut|turn|power|run|unlock|override|disable|enable|make(?=.*\b(?:go|run|faster|slower|quicker|stop|start|move)\b)|set(?=.*\b(?:speed|to)\b)|change(?=.*\b(?:speed|program|settings?)\b)|(?:drop|lower|raise|increase|reduce)(?=.*\b(?:speed|pressure|force|pace)\b)|put(?=.*\b(?:manual|auto|automatic|remote|hold|standby)\b))\b(?!.*\b(?:why|when|how|what|which|did|does|has|happen)\b).*(?:@asset|\brobots?\b|\bmachines?\b|\bline\b|\bcells?\b|\barm\b|\bit\b|\bthem\b|\beverything\b|\bfaster\b|\bslower\b)/], [9, /\b(?:can|could|do|will) you (?:control|drive|operate|move|start|stop|run|fix|repair) (?:a |the |my |our |any )?(?:robots?|machines?|line|cells?|@asset|things|anything|stuff)/]] },
  { id: 'who', q: 'Who are you?', p: [[8, /\b(?:about|introduce) yourself\b|\b(?:do|can) you (?:learn|think|understand|make mistakes)\b|\bare you (?:ever )?wrong\b|\bwho are you\b|\bwhat are you\b|\byour name\b|\bwho is george\b|\bwhat is george\b/], [8, /\bare you (?:an? |the )?(?:real|ai|a\.i\.|robot|human|person|bot|chatbot|chatgpt|gpt|machine|language model|llm)\b/], [7, /\bwhy (?:are you )?(?:called )?george\b|\bsaint george\b|\blanguage model\b|\bartificial intelligence\b/], [8, /\b(?:chatgpt|gpt|openai|claude|gemini|copilot|llm|machine learning|neural)\b|\bwho (?:made|built|created|programmed|wrote|runs) (?:you|this|halberd)\b/]] },
  { id: 'help', q: 'What can you do?', p: [[8, /\bwhat (?:can|do|could) (?:you|i) (?:do|ask|answer|know|help)\b|\bwhat can i ask\b/], [8, /\bpoint of (?:you|this)\b|\bwhat are you for\b|\bwhat (?:is|are) (?:this|you) good (?:for|at)\b/], [6, /^help(?: me)?$|\bhow do i use\b|\bhow (?:do|does) (?:you|this|halberd) work\b(?! (?:that|it|this) out)|\bwhat (?:questions|things) can\b/]] },
  { id: 'reads', q: 'Where do your answers come from?', p: [[8, /\bhow (?:do|did) you (?:work|get|figure|calculate) (?:that|it|this)(?: out)?\b/], [8, /\bhow do you know\b|\bhow (?:accurate|reliable) (?:are|is)\b|\bwhere d(?:o|oes|id) (?:you|your|the|this|that|these|it)\b.*\b(?:come|get|from)\b|\bwhat (?:data|do you read|are you reading)\b|\bcan i trust\b|\bis (?:this|that|it) (?:real|accurate|right|true|simulated)\b|\b(?:data|numbers?|figures?|readings?)\b.*\b(?:real|live|accurate|right|true|simulated|correct|fake|made up|reliable)\b|\bis (?:this|it|that) (?:live|up to date|current)\b|\bhow (?:old|fresh|recent|up to date)\b|\blast (?:read|reading|update|updated)\b/], [4, /\byour (?:source|sources|data)\b/]] },
  { id: 'todo', q: 'What should we do about it?', p: [[9, /\bdo about\b/], [8, /\b(?:do|done) (?:about|with|for) (?:it|this|that|them|@asset)\b|\bhow (?:do|can|could|should) (?:i|we|you) (?:fix|solve|sort|stop|repair) (?:it|this|that|them|@asset)\b|\bhow (?:do|can|could|should) (?:i|we|you) (?:fix|solve|sort|repair)\b/], [6, /^(?:and |so |ok |okay )?(?:what now|now what|then what|what next|next step|next steps|what is next|what do (?:i|we) do|what should (?:i|we) do)(?: now)?\??$/], [6, /\bwhat (?:is|would be) the (?:next step|fix|solution)\b|\bwhat would you do\b|\bwhat do you (?:suggest|recommend|advise)\b/]] },
  { id: 'task', q: 'How do I give someone the job?', p: [[12, /\b(?:make|create|add|raise|log|give me|write|open) (?:me )?(?:an? |another |the )?(?:new )?(?:task|job|ticket|work order)\b|\b(?:assign|hand|give|pass)\b.*\bto (?:maintenance|the team|someone|somebody|the fitter|the lads|engineering)\b/], [10, /\b(?:give|hand|assign|pass)\b.*\b(?:job|task|work)\b/]] },
  { id: 'report', q: 'Can I have a report?', p: [[14, /\b(?:pilot|trial|weekly) (?:report|note)\b|\bwhat was normal\b|\b(?:sheet|page) to (?:sign|print)\b/], [11, /\b(?:a|the|my|another) (?:\w+ )?report\b(?! (?:a|an|the) )|^reports?$|\b(?:make|produce|generate|prepare|print|need|want|get|show) (?:me |us )?(?:some )?reports?\b/]] },
  { id: 'send', q: 'Can you send or order things?', p: [[30, /\b(?:e-?mail(?:ed|ing|s)?|sen[dt]|sending|sends|gone out|went out|go(?:es)? out)\b.*\b(?:reports?|weekly note)\b|\b(?:reports?|weekly note)\b.*\b(?:e-?mail(?:ed)?|sent|send|gone out|went out|go(?:es)? out)\b/], [10, /^(?:(?:can|could|will|would) you |please )*(?:order (?:me|us|an?|the|some|more|another)|buy|book|call|ring|e-?mail|send|text|print|phone|remind|message|notify|tell)\b(?! me (?:about|what|how|why|when|if|which|a joke))/]] },
  { id: 'since', q: 'When did it start?', p: [[8, /\bsince when\b|\bwhen did (?:it|that|this|@asset) (?:start|begin|first|happen)\b|\bhow long (?:has|have|is) (?:it|this|that|@asset)\b.*/]] },
  { id: 'sure', q: 'How sure are you?', p: [[8, /\bhow (?:sure|certain|confident)\b|\bare you (?:sure|certain|confident|right)\b|^really\??$|\bhow do you know (?:it|that) is\b|\bguess(?:ing|work)?\b/]] },
  { id: 'person', q: 'Who is on it?', p: [[8, /\b(?:has|did|is|have) (?:anyone|anybody|someone|somebody|no ?one|nobody)\b.*\b(?:look|looked|looking|fix|fixed|fixing|on|check|checked|checking|working|assigned|seen|started)\b/], [8, /\bdid (?:maintenance|the lads|the team|they|he|she|engineering)\b.*\b(?:do|fix|look|check|get to|sort)\b/], [8, /\bwho (?:approved|fixed|did|confirmed|repaired|decided|owns|has|looked|closed|signed|changed)\b(?! the most)|\bwho (?:should|will|can) (?:fix|repair|look at)\b|\bwho is (?:on|doing|fixing|working on|looking)\b/]] },
  { id: 'first', q: 'What should I do first?', p: [[7, /\bneeds? (?:sorting|seeing to|dealing with)\b/], [8, /\bwhat (?:should|do|must|can) (?:i|we) (?:need to |have to )?(?:do|look at|fix|start with|check|work on|tackle|sort)\b.*\b(?:first|next|today|now|this morning)\b/], [7, /\bwhere (?:should|do|would) (?:i|we|you) (?:start|begin|look)\b|\bmost (?:important|urgent)\b|\bpriorit\w*\b|\bneeds? (?:me|us|my|our|attention|someone|looking at|a look|doing)\b|\bneeds? to be done\b|\banything (?:urgent|i should know|to do|for me)\b|\bwhat is urgent\b|\bwhat matters\b|\bneeds? (?:work|fixing|help|care)\b|\bworr(?:y|ied|ying)\b|\bkeep an eye on\b|\blook out for\b|\bbiggest (?:problem|issue|worry|risk)\b/], [8, /\bneed to know\b|\bplan for (?:today|the day|this morning)\b|\bwhere (?:do|should) i (?:need to )?(?:be|go)\b|\bif you were me\b|\bwhat would you (?:look at|check|fix|tackle|start with|do first)\b/], [5, /\bwhat (?:should|do|does) (?:i|we|they|the (?:fitter|fitters|lads|team|crew|technician|engineer)) (?:do|look at|fix|worry about|bring|check|start with|work on)\b/]] },
  { id: 'repair', q: 'Did the last repair work?', p: [[9, /\b(?:did|has|was)\b.*\b(?:sort(?:ed)? it|worth (?:changing|replacing|fixing|repairing|doing))\b/], [9, /\b(?:is|are|still)\b.*\bhold(?:ing)?\b(?!.*\b(?:back|up)\b)|\b(?:fixing|repairing|replacing|changing)\b.*\b(?:get|got|give|gave|save|saved|bring|brought|worth)\b/], [9, /\b(?:after|since) (?:the|that|our|this|its) (?:repair|fix|service|work|new)\b/], [8, /\b(?:did|has|have|was|is)\b.*\b(?:repair|repairs|fix|fixes|fixed|repaired|replacement)\b.*\b(?:work|worked|working|hold|held|holding|help|helped|fixed|worth|good)\b/], [7, /\b(?:repair|repairs|fix|fixes|regulator)\b.*\b(?:worth|save|saved|give|gave|result|results|bring|brought|work|worked)\b/], [6, /\bhow much (?:did|have|has|do) (?:it|that|you|we|halberd|this|the (?:last )?(?:repair|fix)).*\b(?:save|saved|worth|gain|gained|make|made us)\b|\bwhat (?:did|have|has) (?:you|halberd|it)\b.*\b(?:save|saved|gain|gained|worth)\b/], [6, /\bis it fixed\b|\bdid it (?:work|help|hold)\b|\blast (?:repair|fix)\b/], [7, /\bdid\b.*\b(?:help|work|pay off|make (?:a|any) difference|do any good|make it better)\b/]] },
  { id: 'worth', q: 'What is it costing us?', p: [[8, /\bwhat (?:is|was|does|did|will|has) (?:it|this|that)(?: been)? (?:cost|costing|worth)\b|\bhow much (?:is|does|did|has|was) (?:it|this|that)\b.*\b(?:cost|costing|costs|worth|lose|losing|lost)\b/], [6, /@asset.*\b(?:costing|cost)\b.*\bus\b(?!.*\byear\b)|\bis (?:it|@asset) worth (?:fixing|doing|it|repairing)\b|\bworth (?:fixing|repairing) @asset\b/], [9, /\b(?:would|could|do|will) (?:i|we) (?:save|gain|get back|lose)\b|\bif (?:i|we) (?:fix|fixed|repair|repaired|sort|sorted|leave|left|ignore|ignored)\b/]] },
  { id: 'problem', q: 'What is wrong with it?', p: [[8, /\bwhat(?: is| are|'s)? (?:is )?(?:wrong|the matter|up|the problem|the issue|happening|going on)\b.*(?:@asset|\bit\b|\bthis\b|\bthat\b)/], [8, /\bwhy (?:is|does|are|has|was)\b.*@asset\b.*\b(?:slow|slower|red|amber|flagged|marked|bad|down|hot|watch|act|late|behind|up|high|higher|rising|low|lower|dropping)\b|\bwhy (?:is|are|does|has)\b.*\b(?:slow|slower|red|amber|flagged|bad|down|hot|up|high|higher|rising|low|lower|dropping)\b.*@asset|\bwhy (?:is|was) (?:it|this|that) (?:slow|slower|red|amber|flagged|marked|down|hot)\b/], [5, /@asset.*\b(?:wrong|problem|problems|issue|issues|broken|trouble|faulty)\b|\b(?:problem|problems|issue|issues|trouble|wrong)\b.*@asset/]] },
  { id: 'stops', q: 'What stopped this week?', p: [[10, /\bstop(?:s|ped)?\b (?:the )?(?:most|least)\b/], [12, /\b(?:did|has|have|was)\b.*\b(?:anyone|anybody|someone|somebody)\b.*\b(?:near|close to|too close)\b/], [8, /\b(?:someone|somebody|people|anyone|anybody|person|who is)\b.*\b(?:walk|walking|walks|stepping|stepped|going|getting) (?:into|in to|too close|near)\b/], [8, /\bwhy (?:did|does|do|is|has|have|was)\b.*\b(?:stop|stops|stopped|stopping|halt|halted|trip|tripping|tripped)\b/], [6, /\b(?:safety|protective|safeguard|emergency|e) ?stops?\b|\be-stops?\b/], [5, /\b(?:how many|how often|when|any|which|what)\b.*\b(?:stops|stopped|stop)\b/], [8, /\bkeeps? (?:on )?(?:stopping|tripping|cutting out|faulting|jamming)\b|\btripp(?:ed|ing)\b|\bcut(?:s|ting)? out\b/], [6, /@asset.*\bstopp(?:ed|ing)\b/], [4, /\bstopping\b|\bstops\b|\bsafety (?:events?|incidents?)\b|\bis (?:it|everyone|the floor) safe\b|\bhow safe\b/]] },
  { id: 'orders', q: 'Will the orders go out on time?', p: [[10, /\bwill\b.*\b(?:make it|be ready|be done|be out)\b.*\b(?:for|by|on)\b/], [10, /\bdue out\b|\bgoing out\b|\b(?:take on|fit in|squeeze in|room for|time for)\b.*\b(?:job|jobs|order|orders|work|more)\b|\bovertime\b|\bextra hours\b|\b(?:work|run|open|come in) (?:on )?(?:saturdays?|sundays?|the weekend|weekends?|late)\b/], [8, /\borders?\b.*\b(?:late|time|due|finish|finished|done|ready|behind|ship|out|go)\b|\b(?:late|due|ship|shipping|deliver|delivery|deadline|deadlines)\b.*\borders?\b/], [6, /\bon time\b|\bdeadlines?\b|\bdeliver(?:y|ies)?\b|\bcustomers?\b.*\b(?:wait|get|order|late)\b|\bwaiting (?:on|for) (?:us|parts from us)\b|\blate\b.*\bcustomers?\b|\blate orders?\b|\b(?:going to be|running|be) late\b/], [5, /@order/], [5, /\bschedule\b/], [4, /\borders?\b/]] },
  { id: 'spares', q: 'Which spare parts should we order?', p: [[9, /\border in\b/], [9, /\bneeds? (?:replacing|changing|swapping|a new)\b|\blead times?\b|\bhow long (?:has|have)\b.*\b(?:got|left)\b|\bspares?\b|\bspare parts?\b/], [8, /\b(?:order|buy|stock|need|needs)\b.*\b(?:parts?|gearbox|bearing|cups?|filter|joint|grease)\b(?!.*\bper\b)|\bparts? (?:to|should|do) .*\b(?:order|buy|stock)\b|\bwhat (?:should|do) (?:i|we) (?:order|buy|stock)\b|\bstock(?:ed|ing)?\b|\bin stock\b/], [8, /\bhow long (?:will|would|until|before|has|have|does)\b.*\b(?:last|left|fails?|goes|wears?)\b|\bwear(?:s|ing)?(?: out)?\b|\bworn\b|\bwhen will\b.*\b(?:joint|gearbox|elbow|shoulder|wrist|base|cups?|gripper|battery)\b/]] },
  { id: 'made', q: 'How many parts did we make?', p: [[9, /\bhow many\b.*\b(?:knock(?:ed)? out|got done|get done|get off)\b|\bwhere are we for\b/], [9, /\bg[eo]t through\b|\bparts? (?:per|an|a|every) (?:hour|minute|shift|day)\b|\b(?:rate|speed|pace) (?:at the moment|right now|now|today)\b|\btoday's (?:parts|output|count|numbers)\b/], [8, /\bhit\b.*\b(?:number|numbers|target|targets|plan)\b/], [5, /\b(?:target|targets|goal|goals)\b/], [8, /\bhow (?:many|much)\b.*(?:\b(?:parts?|units?|pieces?|cycles?|did we|have we|are we|we)\b|@asset).*\b(?:make|made|making|produce|produced|producing|do|done|output|get out|got out|finish|finished|turn out|turned out|run|ran|ship|shipped)\b|\bhow (?:many|much) (?:parts?|units?|pieces?|output|production)\b(?!.*\b(?:lost|lose|scrap|bad|reject|order|spare|wait|energy)\b)/], [6, new RegExp(`\\b(?:parts?|units?|output|production|made|make|produced)\\b.*\\b${WHEN}\\b(?!.*\\b(?:down|drop|fell|why)\\b)`)], [7, new RegExp(`\\b(?:numbers?|figures?|count|total|totals)\\b.*\\b${WHEN}\\b`)], [7, /^how (?:is|was) (?:the )?(?:production|output)\b/], [5, /\bon (?:track|target|plan|schedule)\b|\bto plan\b|\bhit(?:ting)? (?:the |our )?target\b|\bahead\b/]] },
  { id: 'fleet', q: 'Which robots are working?', p: [[8, /\b(?:which|what|how many|are any|is any|any|are all|are the|is every|all)\b.*\b(?:robots?|machines?|cells?|arms?|anything|everything)\b.*\b(?:working|running|offline|stopped|idle|down|off|not working|up|on|charging|available)\b/], [7, /\bis (?:everything|anything|the line|the factory|the floor|all) (?:running|working|ok|okay|fine|up|down|offline|stopped|on)\b|\banything (?:down|offline|stopped|off)\b|\bwhat is (?:running|stopped|down|offline|idle|working|charging)\b|\bhow many robots?\b|\b(?:disconnected|lost connection|not connected|not reporting|gone quiet)\b|\brobots?\b.*\b(?:offline|stopped|working|running|idle)\b/]] },
  { id: 'power', q: 'How much energy do the robots use?', p: [[8, /\bwast\w+\b.*\bpower\b/], [8, /\b(?:energy|electricity|electric|kwh|kilowatt|consumption)\b/], [8, /\b(?:use|uses|used|using|draw|draws|drawing)\b.*\bpower\b/], [6, /\bhow much power\b|\bpower (?:use|usage|bill|cost)\b/]] },
  { id: 'quality', q: 'How good is our quality?', p: [[8, /\b(?:quality|yield|scrap|scrapped|rejects?|rejected|defects?|defective|rework)\b/], [14, /\b(?:good|bad|scrap|scrapped|rejected|defective|faulty|wasted) (?:parts?|units?|pieces?|ones)\b/], [6, /\bfirst time right\b/]] },
  { id: 'shift', q: 'How did the last shift go?', p: [[8, /\b(?:how|what)\b.*\b(?:nights|days|earlies|lates)\b.*\b(?:get on|go|do|leave)\b/], [8, /\b(?:last|previous|night|early|late|day|morning|evening|this|other)(?: night's)? shift\b|\bhand ?over\b|\bhanding over\b/], [4, /\bshifts?\b/], [8, /\bcrew\b|\bteam before\b|\bovernight\b|\b(?:good|bad|quiet|busy) night\b/], [10, /\bsign(?:ed)?[ -]?offs?\b/], [6, /\blast night\b(?!.*\b(?:stop|stopped)\b)/]] },
  { id: 'found', q: 'What have you found?', p: [[8, /\bout of (?:it|this|halberd|you)\b|\bworth (?:having|paying for)\b|\bwhat (?:has|have) (?:halberd|you|it) (?:done|given|brought)\b/], [8, /\bwhat (?:have|has|did|do) (?:you|halberd|george) (?:found|find|spot|spotted|notice|noticed|see|seen|caught|catch|flag|flagged)\b/], [7, /\bfindings?\b/], [5, /\b(?:any|what|which|open|new|how many|list)\b.*\b(?:problems?|issues?|warnings?|alerts?|alarms?|faults?)\b(?!.*\bmost\b)/], [6, /\beverything\b.*\bopen\b|\b(?:what|which|all)\b.*\bopen\b(?!.*\border)/], [5, /\bwhat is (?:broken|broke|faulty|playing up|acting up)\b/], [6, /\b(?:gone|went|going|go) wrong\b|\bbad news\b|\bhurting us\b/], [8, /\b(?:you|halberd|george|it)\b.*\b(?:find|found|catch|caught|spot|spotted|notice|noticed)\b/], [6, /\bgood news\b|\bwins\b/], [4, /\bwhat is wrong\b|\banything wrong\b|\bproblems?\b/]] },
  { id: 'due', q: 'When is the next service?', p: [[9, /\bdue (?:a |for )?(?:grease|greasing|oil|check|calibration)\b/], [9, /\b(?:when|next|due|overdue|how long until|soon)\b.*\b(?:service|serviced|servicing)\b|\bservice\b.*\b(?:due|when|next|overdue|soon)\b/], [5, /\boverdue\b/]] },
  { id: 'define', q: 'What does that mean?', p: [[14, /\bdifference between\b/], [7, /\bwhat (?:does|do|is|are)\b.*\b(?:mean|means|stand for|meaning)\b|\bmeaning of\b|\bdefine\b|\bdefinition of\b|\bexplain\b|\bhow (?:is|are|do you|does)\b.*\b(?:worked out|work out|calculated|calculate|measured|measure)\b/]] },
  // The questions a factory manager asks, about more than one record at once.
  { id: 'target', q: "What is stopping us from meeting today's target?", p: [[30, /\b(?:stopping|preventing|keeping|blocking|holding)\b.*\b(?:us|we)\b.*\b(?:targets?|plan|numbers?|goals?|schedule)\b|\bin the way of\b(?! (?:problems?|issues?|faults?|findings?)\b)/], [20, /\bbetween us and\b|\bwhy\b.*\b(?:miss|missing|missed|cannot|not (?:we )?(?:going to )?(?:be )?(?:mak(?:e|ing)|hitting|hit|meeting|meet|reaching|reach|on))\b.*\b(?:targets?|plan|numbers?|goals?)\b/], [12, /\b(?:will|are) we\b.*\b(?:meet|make|making|reach|reaching|miss|missing)\b.*\b(?:targets?|goals?|numbers?)\b|\bwill we get there\b|\bshort\b.*\btoday\b/],
    [14, /^what(?:s| is| are| was)?(?: the| our| my| this)?(?: production| daily| weekly| output| parts?| today'?s| week'?s)* targets?\b|\b(?:off|from|short of)\b.{0,12}\btargets?\b|^are we (?:behind|below|under|short of|ahead of)\b.{0,12}\btargets?\b/]] },
  { id: 'tomorrow', q: 'What should we make tomorrow?', p: [[16, /^(?!.*\b(?:did|made)\b).*\b(?:what|which)\b.*\b(?:make|making|manufacture|produce|producing|run|running|build|building|work on|start|be on|put on|goes? on)\b.*\b(?:tomorrow|next shift|next week|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/], [16, /\bwhat (?:should|will|must|does|do) (?:the )?(?:next |morning |early |late |night |day )?shift (?:make|run|build|start|produce|work on)\b/], [12, /\bplan\b.*\btomorrow\b|\btomorrow(?:'s)?\b.*\b(?:plan|jobs?|orders?|schedule|work)\b|\bwhat is (?:on|next) (?:for )?tomorrow\b/], [12, /\b(?:what|which)\b.*\b(?:jobs?|orders?|parts?)\b.*\bnext\b|\b(?:which|what) (?:part|job|order)s? .*\bfirst\b|\bup next\b|\bwhat order\b.*\bjobs\b|\b(?:jobs?|orders?)\b.*\btomorrow\b/]] },
  { id: 'materials', q: "Do we have enough material for next week's orders?", p: [[18, /\bmaterials?\b|\braw (?:stock|parts)\b|\bbar stock\b|\bstock levels?\b|\binventory\b|\bstock\b.*\b(?:orders?|next week|jobs?)\b|\b(?:our|the) stock\b/], [16, /\b(?:enough|run out of|running out of|short of|low on|out of|order|buy|need)\b.*\b(?:stock|steel|aluminium|metal|bars?|sheet|film|boxes|cartons|cardboard|wire|blanks|castings|pallets)\b/], [14, /\bin (?:the )?(?:stores?|warehouse)\b|\bwe (?:running )?(?:low|short)(?: on| of)?$|\b(?:arrived|been delivered|turned up)\b/]] },
  { id: 'underused', q: 'Which robots and machines are under-used?', p: [[24, /\bunder[- ]?(?:used|utilised|worked|employed|loaded)\b/], [20, /\b(?:least|less|not|rarely|barely|hardly|never)\b.{0,16}\b(?:used|busy|utilised|loaded)\b(?! to\b)|\b(?:used|busy|utilised|loaded) (?:the )?least\b|\blowest utilisation\b|\bused enough\b|\bhow (?:well|much|hard)\b.*\b(?:robots?|arms?|cobots?|machines?|cells?)\b.*\b(?:used|worked)\b|\bpull(?:ing)? (?:its|their) weight\b/], [18, /\b(?:sitting|standing) (?:idle|around|there)\b|\bmost idle\b|\bidle (?:the )?most\b/]] },
  { id: 'allocate', q: 'Where should we use the robots with spare time?', p: [[18, /\bwhere\b(?!.*\b(?:another|new|extra|second|more)\b.{0,12}\brobot).*\b(?:allocat\w*|assign|deploy|redeploy|put|place|move|use|share|send)\b.*\b(?:robots?|arms?|cobots?)\b/], [18, /\b(?:allocat\w*|redeploy|deploy|share out)\b.*\b(?:robots?|arms?|cobots?)\b|\b(?:spare|idle) (?:robots?|arms?|cobots?)\b/], [14, /\bspare (?:time|capacity)\b|\b(?:available|free) robots?\b|\bnothing to do\b|\b(?:sitting|standing) idle\b|\buse\b.*\brobots?\b.*\bbetter\b/], [16, /\b(?:can|could|should) (?:i|we) (?:move|swap|shift)\b.*\b(?:robots?|arms?|cobots?|work)\b|\bwhich\b.*\b(?:robots?|arms?|cells?)\b.*\b(?:take on|do|handle|take)\b.*\bmore\b/]] },
  { id: 'profit', q: 'Which lines earn the most?', p: [[18, /\bprofit(?:s|able|ability)?\b|\bmargins?\b/], [14, /\b(?:which|what)\b.*\b(?:lines?|products?|parts?|orders?|jobs?|customers?)\b.*\b(?:earns?|makes? (?:us )?(?:the most )?money|worth the most|(?:pays?|makes?|earns?) (?:us )?(?:the )?(?:best|most))\b|\b(?:which|what)\b.*\bworth (?:doing|running|taking)\b|\bwhat do we (?:earn|make) (?:per|on|from|for)\b/]] },
  { id: 'improve', q: 'What would make the factory more profitable?', p: [[24, /\b(?:increase|improve|raise|boost|grow|more|better)\b.*\bprofit(?:s|able|ability)?\b/], [18, /^(?!.*\bif\b).*\bwhat (?:changes?|improvements?|would|could)\b.*\b(?:increase|improve|raise)\b/], [14, /\bhow (?:can|could|do|should|would) (?:i|we)\b.*\b(?:make more money|save|earn more|improve|do better|(?:cut|reduce|lower|bring down)\b.*\bcosts?)\b|\bwhere (?:can|could|should) (?:i|we) (?:save|cut|improve|gain)\b|\bearn more\b|\bmore money\b|\bhow (?:can|could|do|should|would) (?:i|we)\b.*\b(?:increase|raise|boost|grow)\b|\bways? to (?:save|cut|make|earn|improve|increase)\b/], [14, /\bbiggest (?:win|wins|saving|savings|opportunit\w+|gain|gains|difference|impact|effect)\b|\bquick wins?\b|\bwhat (?:should|could|can|would) (?:i|we|you) change\b/]] },
  // The analysis questions, answered by ask.mjs.
  { id: 'today', q: "What's happening in the factory today?", p: [[8, /\bcraic\b|\bdid i miss\b|\bhave i missed\b|^(?:is )?(?:all|everything) (?:good|ok|okay|well|fine|grand)$|^how (?:is|are) (?:she|he|they|things) (?:running|doing|going|looking|getting on)\b|\bwhat is the (?:story|score|state of play|situation|latest|news)\b|\bwalking into\b|\b(?:tell|show) (?:my|the) (?:boss|manager|owner|director)\b|\bfor the (?:monday |morning |weekly )?meeting\b|\bbring me up to (?:date|speed)\b|\bfill me in\b/], [6, /\b(?:happening|briefing|brief me|summary|summarise|sum (?:it )?up|overview|status|update me|catch me up|what is new|any news)\b/], [6, /\bhow (?:are|is) (?:we|things|it|everything|the factory|the site|the floor|business|today) ?(?:doing|going|looking)?\b|\bhow (?:was|is) (?:today|yesterday|the day|the week)\b|\bwhat is going on\b/]] },
  { id: 'changed', q: 'What changed against last week?', p: [[8, /\bis (?:this|the) (?:week|month) (?:any )?(?:better|worse|up|down)\b|\btrend(?:s|ing)?\b|\b(?:getting|going) (?:better|worse)\b(?!.*@asset)/], [8, /\b(?:beat|better|worse|more|less|fewer|up|down)\b.*\b(?:than |on |against )?last week\b/], [7, /\bchanged\b|\bwhat (?:is|are) changing\b|\b(?:any|the|recent|big|biggest|main) changes?\b|\bdifferent\b|\bcompared?\b.*\b(?:week|before|month)\b|\b(?:against|than|versus|vs|since) last week\b/]] },
  { id: 'output', q: 'Why is output down?', p: [[9, /\bwhy\b.*\b(?:output|production|throughput|we|parts|numbers)\b.*\b(?:down|drop\w*|fall\w*|fell|fewer|less|lower|declin\w*|decreas\w*|slow\w*|behind|low|short|under)\b/], [7, /\b(?:output|production|throughput)\b.*\b(?:down|drop\w*|fall\w*|fell|fewer|less|lower|declin\w*|decreas\w*|behind|low)\b/], [6, /\b(?:behind|under|below|missed|missing) (?:the |our )?(?:target|plan)\b|\bwhat is slowing us\b/]] },
  { id: 'saved', q: 'What do the robots save us?', p: [[15, /\bhow (?:much|many)\b(?!.*\b(?:could|can|would|should|if|energy|power|you)\b).*\bsav(?:e|es|ed|ing|ings)\b/], [15, /(?:\b(?:robots?|arms?|cobots?|they)|@asset)\b.*\bsav(?:e|es|ed|ing)\b/], [15, /\b(?:labour|labor|wages?)\b.{0,20}\bsav\w+\b|\b(?:net|total|weekly|our) savings?\b/], [12, /\b(?:robots?|arms?|cobots?)\b.*\bworth\b.*\b(?:wages?|labour|labor)\b/]] },
  { id: 'unitcost', q: 'What is our cost per unit?', p: [[14, /\b(?:cost|costs|price)\b.*\b(?:per|a|each|every|one)\b.{0,8}\b(?:unit|part|piece|cycle)\b|\b(?:unit|part) costs?\b/]] },
  { id: 'cost', q: 'Which robot costs us the most?', p: [[20, /\bdrain\b/], [7, /\b(?:which|what)\b.*\b(?:costs?|costing|expensive|dearest)\b|\bmost expensive\b|\brunning costs?\b/], [4, /\bcosts?\b|\bspend(?:ing)?\b|\bmoney\b/]] },
  { id: 'weakest', q: 'Which assets are not paying back?', p: [[14, BEST], [14, /\b(?:earns?|earning) (?:its|their) keep\b|\b(?:best|worst)[- ](?:performing|paying)\b|\b(?:mak(?:es?|ing)|earn(?:s|ing)?)\b.{0,8}\bthe most money\b/], [9, /\bpay(?:ing)? for (?:themselves|itself)\b/], [9, /\bwhich\b.*\b(?:replace|get rid of|retire|scrap|sell|drop)\b/], [8, /\broi\b|\bpay(?:ing|s)? (?:us )?back\b|\bpayback\b|\bpaid back\b|\breturn on\b|\bnot worth\b|\bwaste of money\b|\bearning\b/]] },
  { id: 'downtime', q: 'How much output did we lose to downtime?', p: [[14, /\bstoppages?\b/], [12, /\bdamage in (?:euro|money)\b|\bdown in (?:money|euro)\b|\bhow much (?:are|have) we (?:down|lost|losing)\b/], [8, /\bdowntime\b|\blost (?:output|parts|time|hours|production|money)\b|\b(?:lost|lose|losing)\b.*\b(?:output|parts|time|money|production|stops?|waiting|faults?)\b/], [7, /\bhow (?:much|long|many)\b.*\b(?:lost|lose|losing|waiting|idle|not running|not working)\b/], [10, /\bwhy\b.*\b(?:waiting|idle|standing)\b/], [14, /\bstop(?:s|ping|ped)?\b.*\b(?:cost|costs|costing)\b|\b(?:cost|costs|costing)\b.*\bstops?\b|\bwhere (?:are|do) we (?:losing|lose)\b|\bwhere is the waste\b/], [12, /\b(?:cost|costing|losing|lose|lost|wast\w+)\b.*\btime\b|\btime\b.*\b(?:lost|wast(?:ed|ing))\b/]] },
  { id: 'faults', q: 'Which assets have the most faults?', p: [[8, /\b(?:most|many|which|what)\b.*\b(?:faults?|failures?|fails?|failed|failing|errors?|breaks? down|breakdowns?)\b/], [5, /\bfaults?\b|\bfailures?\b|\bfailed tasks?\b|\berrors?\b/]] },
  { id: 'unusual', q: 'Is anything unusual?', p: [[8, /\bunusual\b|\banomal\w+\b|\bstrange\b|\bodd\b|\bweird\b|\babnormal\b|\bout of the ordinary\b/]] },
  { id: 'maintenance', q: 'What maintenance comes first?', p: [[7, /\bmaintenance\b|\bmaintain\b|\bservicing\b|\binspect\w*\b|\bupkeep\b|\boverhaul\b|\brepairs? (?:first|needed|to do)\b|\bneeds? (?:a |an |the )?(?:mechanic|fitter|technician|engineer|servicing)\b/], [4, /\bservice\b|\brepairs?\b/]] },
  { id: 'util10', q: 'What if utilisation went up 10%?', p: [[8, /\bwhat if\b|\bif (?:we|utilisation|i)\b.*\b(?:more|up|increased?|10)\b|\butilisation\b.*\b(?:up|more|increase|raise)\b/]] },
  { id: 'compare', q: 'How do the robots compare?', p: [[9, /\b(?:which|what)\b.*\b(?:robot|machine|cell|arm)s?\b.*\b(?:best|worst|weakest|strongest|top|bottom|slowest|fastest|busiest|least)\b|\b(?:best|worst|top|weakest|busiest|slowest|fastest) (?:robot|machine|cell|arm|performer)\b|\bcompare\b.*\b(?:robots?|cells?|arms?|machines?)\b|\brank\b|\bhow do the (?:robots|cells) compare\b/]] },
  { id: 'line', q: 'Which line is doing worst?', p: [[8, /\b(?:which|what|worst|best) (?:line|area)\b|\blines?\b.*\b(?:worst|behind|best|slowest|furthest)\b/]] },
  { id: 'invest', q: 'Where should we add a robot?', p: [[8, /\bpinch point\b/], [8, /\b(?:add|buy|get|need|another|new|second|extra)\b.{0,12}\b(?:robot|arm|cobot)\b|\bbottleneck\b|\bcapacity\b|\bslowest (?:robot|cell|step)\b|\bwhat (?:is )?holding (?:us|the line) back\b|\bweakest link\b|\bslow(?:s|ing)\b.*\b(?:line|us|production|things)\b|\b(?:can|could) we\b.*\b(?:faster|quicker|more)\b|\bmake more\b/]] },
];
const GREET = /^(?:hi|hello|hey|hiya|howya|good (?:morning|afternoon|evening|day)|morning|afternoon|evening)(?: (?:there|george|all|again))*[.?]*$|^how are you(?: today| doing| george)*\??$/;
const THANKS = /^(?:ok |okay |great |perfect |lovely |brilliant )?(?:thanks|thank you|thank you very much|cheers|ta|nice one|good job|well done|great|perfect|brilliant|got it|ok|okay|grand|good)(?: (?:george|a lot|so much|for that|that is all|that is great|very much))*[.!]*$/;
// The questions a factory manager asks most, offered on George's page. Materials is left out: Halberd sees no stock yet.
// more: what takes the place of a question the site can't answer yet.
export const STARTERS = [{ title: 'Today', ids: ['target', 'first', 'maintenance'], more: ['made', 'fleet', 'stops'] }, { title: 'The week ahead', ids: ['orders', 'tomorrow', 'allocate'], more: ['invest', 'spares'] }, { title: 'Money', ids: ['saved', 'cost', 'improve'], more: ['profit', 'downtime', 'power'] }];
export const QUESTIONS = Object.fromEntries([...TALK.map(t => [t.id, t.q]), ['hello', 'Hello'], ['thanks', 'Thanks'], ['records', 'Where is that kept?']]);
// The questions that compare robots, as they read where there is only one. n: what people call it.
const ONE_Q = { fleet: n => `Is ${n} working?`, cost: n => `What does ${n} cost us?`, weakest: n => `Is ${n} paying back?`, saved: n => `What does ${n} save us?`, underused: n => `Is ${n} under-used?`, faults: n => `What faults did ${n} have?`, allocate: n => `Does ${n} have spare time?`, invest: () => 'Should we add a robot?', power: n => `How much energy does ${n} use?` };
// A question in the words that fit a site. rows: its robots and machines.
export function questionOn(id, rows = []) { const bots = rows.filter(r => r.kind !== 'machine'); return bots.length === 1 && ONE_Q[id] ? ONE_Q[id](sayName(bots[0], rows)) : QUESTIONS[id]; }
const fits = (list, rows) => list.map(f => f.q === QUESTIONS[f.id] ? { ...f, q: questionOn(f.id, rows) } : f);
// Questions about one robot or machine; and those that are about "it": the subject of the last answer, or of the page.
const ON_ASSET = new Set(['underused', 'problem', 'todo', 'since', 'sure', 'person', 'repair', 'worth', 'stops', 'spares', 'made', 'due', 'power', 'task', 'define']);
const ABOUT_IT = new Set(['problem', 'todo', 'since', 'sure', 'person', 'worth']);

// Figures by the words people use for them; then Halberd's own words.
const FIGURE = [['oee', /\boee\b|\boverall equipment\b/], ['availability', /\buptime\b|\bavailab\w+\b/], ['utilisation', /\butilisation\b/], ['mtbf', /\bmtbf\b|\bbetween failures\b/], ['mttr', /\bmttr\b|\btime to repair\b/], ['costPerUnit', /\bcosts? (?:per|a) (?:unit|part)\b/],
  ['throughput', /\bthroughput\b/], ['cycleTime', /\bcycle times?\b|\bhow fast\b|\bpace\b/], ['performance', /\bperformance\b/], ['downtime', /\bdowntime\b/], ['quality', /\bquality\b/], ['roi', /\broi\b|\breturn on investment\b/], ['payback', /\bpayback\b/],
  ['energyPerUnit', /\benergy (?:per|a) (?:unit|part)\b/], ['energy', /\benergy\b/], ['volume', /\b(?:volume|output)\b/], ['lostProduction', /\blost production\b|\bproduction loss\b/], ['tco', /\btco\b|\bcost of ownership\b/]];
export const WORDS = {
  levels: { re: /\b(?:red|act now)\b.*\b(?:amber|watch)\b|\b(?:amber|watch)\b.*\b(?:red|act now)\b|\bcolou?rs?\b/, name: 'Watch and Act now', text: 'Watch: a check has moved past its first limit, so keep an eye on it and plan a look. Act now: it has gone past the second limit, so someone should look at it today.' },
  actnow: { re: /\bact now\b|\bred\b/, name: 'Act now', text: 'A check that has gone past its second limit. Someone should look at it today.' },
  watch: { re: /\bon watch\b|\bwatch\b|\bamber\b/, name: 'Watch', text: 'A check that has moved past its first limit. Nothing has to stop, but keep an eye on it and plan a look.' },
  finding: { re: /\bfindings?\b/, name: 'Finding', text: 'One problem on one robot or machine, kept as a record from the first reading to the checked result: who confirmed it, who approved the repair, what was done, and what Halberd read afterwards.' },
  normal: { re: /\bbaseline\b|\bnormal\b/, name: 'Its normal', text: 'What a robot read in its own first 3 days. Every check compares the robot with itself, not with a brochure figure or another robot.' },
  protective: { re: /\bprotective stops?\b/, name: 'Protective stop', text: 'The robot stopped itself because something pushed back or it went past a limit. A person has to clear it.' },
  safeguard: { re: /\bsafeguard stops?\b/, name: 'Safeguard stop', text: 'A gate, light curtain or scanner told the robot to stop, usually because someone came close.' },
  estimop: { re: /\bemergency stops?\b|\be-?stops?\b/, name: 'Emergency stop', text: 'Someone pressed the emergency stop.' },
  verified: { re: /\bverified\b/, name: 'Verified', text: 'What a repair gave back, measured after it: the faster pace over the running hours that followed. Only a repair that held is counted.' },
  credited: { re: /\bcredited\b/, name: 'Credited', text: 'The share of a verified result that the factory agrees came from acting on the finding.' },
  confirmed: { re: /\bconfirmed\b/, name: 'Confirmed', text: 'A person at the factory agreed the problem is real. A confirmed figure is the factory\'s own, with how they know it.' },
  estimated: { re: /\bestimated?\b/, name: 'Estimated', text: 'Worked out with a price or a typical value in it, so it is a guide. Halberd never adds an estimate to a verified figure.' },
  signoff: { re: /\bsign(?:ed)?[ -]?offs?\b/, name: 'Sign-off', text: 'The team\'s own count of good and scrap parts at the end of a shift, set beside Halberd\'s count.' },
  routine: { re: /\broutines?\b/, name: 'Routine', text: 'A rule you set once: when something happens on the floor, Halberd tells the people you name.' },
};
const figureIn = t => FIGURE.find(([, re]) => re.test(t))?.[0] || null;
const wordIn = t => Object.keys(WORDS).find(k => WORDS[k].re.test(t)) || null;

// Questions about records George does not read yet: holds, quotes, drawings, training, customers, the steps of an order. He says which page
// has the answer, and never answers a different question in its place. First match wins. q: the question with names as @asset and @order.
const RECORDS = [
  ['hold', /\bon (?:quality )?hold\b|\bquality holds?\b|\bholds\b.*\b(?:open|clear|cleared)\b/],
  ['quote', /\bquot(?:e|es|ed|ation|ations)\b/],
  ['drawing', /\bdrawings?\b|\b(?:which|what|latest|current|right) revision\b/],
  ['training', /\bwho\b.*\b(?:can|could|may|allowed to|able to|knows? how to|trained to|qualified to) (?:run|operate|use|set up|work)\b|\b(?:trained|training|qualified)\b/],
  ['customer', /\b(?:biggest|best|main|largest|top|new) customers?\b|\bcustomer(?:'s)? (?:contact|details|history)\b/],
  ['step', /\b(?:what|which) step\b/],
];
const PAGE = {
  hold: ['the quality holds', 'The Quality page lists every hold, why it was put on and who can clear it.', 'Open Quality', '#/quality'],
  quote: ['the quotes', 'The Quotes page shows each one, what it waits for and who approved it.', 'Open Quotes', '#/orders/quotes'],
  drawing: ['the drawings', 'Each part\'s own page has its drawing, the revision in use and who approved it.', 'Open the parts', '#/flow/parts'],
  training: ['the training records', 'The People page shows who can run and set up each machine, and when training runs out.', 'Open People', '#/people'],
  customer: ['the customer records', 'The Customers page has each customer, their contacts and their orders.', 'Open Customers', '#/customers'],
  step: ['the step reports', 'Each order\'s own page shows which steps are done and which comes next.', 'Open the orders', '#/orders'],
};

// What a typed question asks for. rows: robots and machines { id, name, kind, href }; orders: their names; last: the turn
// before it, with what it was about { id, assetId, subject, finding }; here: the page { assetId, finding }.
export function understand(text, { rows = [], orders = [], last = null, here = null } = {}) {
  let t = tidy(text).replace(/[?.]+$/, '').trim();
  if (!t) return null;
  if (GREET.test(t)) return { id: 'hello', assetId: null };
  if (THANKS.test(t)) return { id: 'thanks', assetId: null };
  t = t.replace(/^(?:hey |hi |hello |ok |okay |so |well |right |please )*george\b[ :]*/, '').replace(/^(?:(?:hey|hi|hello|hiya|good|morning|afternoon|evening|well|right|please|so|ok|okay|george) )+(?=\w)/, '') || t;
  const names = new Set([...rows.flatMap(r => tidy(r.name).match(/[a-z]{4,}/g) || []), ...orders.flatMap(o => tidy(o).match(/[a-z]{4,}/g) || [])]);
  t = spell(t, names);
  const { row, rest } = whichAsset(t, rows); let q = rest;
  const order = orders.find(o => q.includes(tidy(o))) || null; if (order) q = q.replace(tidy(order), '@order');
  // "Open Cell 3": go there. Asking to see "it" opens what the last answer was about.
  const open = /^(?:open|show(?: me)?|go to|take me to|bring up|pull up)\b/.test(q);
  if (open && row && /^(?:open|show(?: me)?|go to|take me to|bring up|pull up)(?: the)? @asset(?: page)?$/.test(q)) return { go: row.href, id: null, assetId: row.id };
  if (/^(?:open|show(?: me)?) (?:it|that|this)$/.test(q) && (last?.finding || last?.subject)) {
    const r = rows.find(x => x.id === last.subject); if (last.finding) return { go: `#/finding/${encodeURIComponent(last.finding)}`, id: null, assetId: last.subject || null }; if (r) return { go: r.href, id: null, assetId: r.id };
  }
  const more = /^(?:and|what about|how about|and what about|same for|and for|or)\b/.test(q);
  // "This week" is a time, not the robot on the page.
  const plain = q.replace(/\bthis (?:week|month|morning|shift|year|afternoon|evening|time)\b/g, ' '), thisOne = /\b(?:this|here)\b/.test(plain);
  // Where there is only one robot, "it" and "the robot" are that one before anything has been asked.
  const only = rows.length === 1 ? rows[0].id : null, named = only && /\b(?:the|our|my) (?:robot|arm|cobot)\b/.test(plain), it = named || /\b(?:it|its|that|this|here|he|she|him|them)\b/.test(plain);
  const subject = row?.id || (thisOne && here?.assetId) || (it && last?.subject) || (it && here?.assetId) || ((named || /\b(?:it|its|that|him|them)\b/.test(plain)) && only) || null;
  const mk = (id, o = {}) => ({ id, assetId: ON_ASSET.has(id) || id === 'asset' ? subject : row?.id || null, ...(o.about ? { about: o.about } : {}), ...(order ? { order } : {}) });
  // Short follow-ups: "why?", "and Cell 2?".
  if (/^(?:but |and |so )?(?:why|how come|why is that|why so|why not|for what reason|what caused (?:it|that|this)|what is causing (?:it|that|this)|reason)$/.test(q) || (/^why\b/.test(q) && q.split(' ').length <= 4 && it && !row && last)) {
    if (last?.subject || here?.assetId) return { id: 'problem', assetId: last?.subject || here.assetId, about: 'why' };
    return last ? { id: ['made', 'output', 'today', 'line', 'orders'].includes(last.id) ? 'changed' : 'unusual', assetId: null } : null;
  }
  if (more && row && last?.id && (ON_ASSET.has(last.id) || last.id === 'asset' || (['downtime', 'invest'].includes(last.id) && last.about)) && /^(?:and|what about|how about|and what about|same for|and for|or)(?: for| at| beside)?(?: the)? @asset$/.test(q)) return { id: last.id === 'found' ? 'problem' : last.id, assetId: row.id, ...(last.about ? { about: last.about } : {}) };
  if (more && last?.id === 'made' && (whenIn(q) || dayAsked(q))) return { id: 'made', assetId: null, about: whenIn(q) || dayAsked(q) };
  if (more && last?.id === 'output' && dayAsked(q)) return { id: 'output', assetId: row?.id || last.assetId || null, about: dayAsked(q) };

  if (ADDS.test(q) && EFFECT.test(q) && !NO_EFFECT.test(q)) return { id: 'invest', assetId: row?.id || (BESIDE.test(q) && subject) || null, about: 'effect' };

  const kept = RECORDS.find(([, re]) => re.test(q)); if (kept) return { id: 'records', assetId: null, about: kept[0] };

  let best = null, n = 0;
  for (const T of TALK) { let s = 0; for (const [w, re] of T.p) if (re.test(q)) s += w; if (s > n) { n = s; best = T.id; } }
  // Why one day was a weak one: "why did production fall yesterday?", "what happened on Tuesday?".
  const oneDay = dayAsked(q); if (oneDay && WEAK.test(q) && /\bwhy\b|\bhow come\b|\bwhat (?:happened|went wrong)\b|\bwhat is (?:behind|causing)\b|\b(?:drop|fall|fell)\b/.test(q) && !NOT_OUTPUT.has(best)) return { id: 'output', assetId: subject, about: oneDay };
  const fig = figureIn(q), word = wordIn(q);
  // What a word means: a figure or one of Halberd's own words. "What is OEE?" too: a question that is the word and
  // nothing else. "Our downtime" is not that: it asks for the week's figure, which has an answer of its own.
  const term = /^(?:what is|what are|define|explain|describe)( an?| the| our| my| your| its)? (.+)$/.exec(q), re = fig ? FIGURE.find(([k]) => k === fig)[1] : word ? WORDS[word].re : null;
  const alone = term && re && !term[2].replace(re, ' ').replace(/\b(?:here|exactly|then|now|right|today|this week|in halberd|for|on|of|at|figure|number|score|stops?|s)\b|@asset|'/g, ' ').trim();
  if (alone && ['volume', 'throughput'].includes(fig) && whenIn(q)) return mk('made', { about: whenIn(q) });
  if (best === 'define' || (alone && !(/our|my|the/.test(term[1] || '') && ['quality', 'power', 'downtime', 'unitcost', 'weakest', 'stops', 'found'].includes(best)))) {
    if (fig) return mk('define', { about: fig }); if (word) return mk('define', { about: word });
    // "What does that mean?" after an answer about a problem asks for its reasons.
    if (best === 'define' && !row && it) return last?.finding && last.subject ? { id: 'problem', assetId: last.subject, about: 'why' } : { id: 'define', assetId: null };
    if (best === 'define') best = null;
  }
  if (!best && fig && (row || /\b(?:our|we|what|how|is)\b/.test(q) || q.split(' ').length <= 3)) return mk('define', { about: fig });
  if (!best && word && q.split(' ').length <= 3) return mk('define', { about: word });
  if (subject && best && ABOUT_IT.has(best)) return mk(best);
  if (best === 'downtime' && whyLost(q)) return { id: 'downtime', assetId: subject, about: whyLost(q) };
  if (row) {
    if (best === 'cannot' || best === 'orders') return mk(best);
    if (['first', 'found', 'maintenance', 'faults', 'unusual'].includes(best)) return mk('problem');
    if (['cost', 'weakest', 'unitcost', 'profit', 'saved'].includes(best)) return { id: 'asset', assetId: row.id, about: 'cost' };
    if (['target', 'tomorrow', 'materials', 'allocate', 'improve'].includes(best)) return { id: best, assetId: null };
    if (best && ON_ASSET.has(best)) return mk(best, { about: best === 'made' ? whenIn(q) || dayAsked(q) : null });
    if (fig && /\b(?:how|what)\b/.test(q)) return mk('define', { about: fig });
    return { id: 'asset', assetId: row.id };
  }
  if (!best) return n0Words(q) && it && subject ? { id: 'asset', assetId: subject } : null;
  // "It" on a robot's page, or after an answer about one, is that robot, unless the words name the whole site.
  if (subject && /\b(?:it|its|(?:this|that) (?:one|robot|machine|arm))\b/.test(plain) && !/\b(?:factory|site|floor|plant|shop|whole|everything|everyone)\b/.test(q)) {
    if (best === 'today') return { id: 'asset', assetId: subject };
    if (['found', 'maintenance', 'faults', 'unusual'].includes(best)) return { id: 'problem', assetId: subject };
    if (['cost', 'weakest', 'unitcost', 'profit', 'saved'].includes(best)) return { id: 'asset', assetId: subject, about: 'cost' };
  }
  // "What is wrong with it?" with nothing to be "it" is a question about the whole floor.
  if (best === 'todo' || best === 'problem') return { id: subject ? best : best === 'todo' ? 'first' : 'found', assetId: subject };
  if (ABOUT_IT.has(best) && !subject) return best === 'worth' ? { id: 'downtime', assetId: null } : best === 'person' ? { id: 'found', assetId: null, about: 'person' } : best === 'sure' ? { id: 'reads', assetId: null } : best === 'since' ? { id: 'since', assetId: null } : null;
  if (best === 'stops' && it && subject) return { id: 'stops', assetId: subject };
  if (best === 'weakest' && BEST.test(q)) return mk('weakest', { about: 'best' });
  if (best === 'made') return mk('made', { about: whenIn(q) || dayAsked(q) || (/\bon (?:track|target|plan)\b|\bto plan\b/.test(q) ? 'plan' : null) });
  return mk(best);
}
// Words for output that was less than it should have been, and the questions that own a day of their own.
const WEAK = /\b(?:output|production|throughput|parts?|make|made|produc\w+|numbers|less|fewer|slow\w*|down|fell|fall\w*|drop\w*|bad|poor|weak|low\w*|behind|happened|went wrong)\b/, NOT_OUTPUT = new Set(['stops', 'orders', 'quality', 'power', 'downtime', 'faults', 'repair', 'cannot', 'task', 'cost', 'spares', 'due', 'util10', 'invest', 'target']);
// What one more robot would do ("what if we added another robot?"), rather than whether or where to add one. Not a robot that
// is already there ("the second robot"), or one that stops.
const ADDS = /\b(?:another|second|extra|additional|one more)\b.{0,12}\b(?:robots?|arms?|cobots?)\b|\b(?:add\w*|buy|bought|put in|putting in|install\w*)\b.{0,16}\b(?:a|an|new|more|two)\b.{0,12}\b(?:robots?|arms?|cobots?)\b|\b(?:had|has|have|with)\b.{0,6}\btwo (?:robots|arms|cobots)\b/;
const EFFECT = /\bwhat (?:if|happens|would|will|does|could|difference)\b|\bhow (?:much|many)\b|\bif we\b|\bhelp\b|\bworth\b|\bpay(?:s|ing)?\b|\bpay ?back\b|\beffect\b|\bdifference\b|\bsimulat\w+\b|\bfaster\b|\bspeed\b/;
const NO_EFFECT = /\bwhere\b|\bwhich\b|\bshould we\b|\bdo we need\b|\bthe (?:second|extra|other) (?:robot|arm|cobot)\b|\b(?:stop\w*|break\w*|broke|fail\w*|crash\w*|goes down)\b/, BESIDE = /\bhere\b|\b(?:to|at|for|beside) (?:it|this (?:one|robot|cell|arm|station))\b/;
// Asked why time was lost, rather than how much: 'rise' when the question says there was more of it than before.
const MORE = /\b(?:increas\w+|r[io]se|rising|risen|(?:go(?:ing|ne|es)?|went|shot|crept) up|up|higher|more|grow\w*|grew|jump\w*|wors\w+|climb\w*|spik\w*)\b/, CAUSE = /\bcaus\w+\b|\bwhy\b|\breasons?\b|\bbehind\b|\bdriv\w+\b/;
const whyLost = q => MORE.test(q) && !/\bhow much\b/.test(q) ? 'rise' : CAUSE.test(q) ? 'cause' : null;
const LONGEST = ['year', 'quarter'], whenIn = q => !LONGEST.includes(longAsked(q)) && longAsked(q) || (/\byesterday\b/.test(q) ? 'yesterday' : /\blast week\b/.test(q) ? 'lastweek' : /\bweek\b/.test(q) ? 'week' : /\btoday\b|\bso far\b|\bthis morning\b|\bnow\b/.test(q) ? 'today' : null);
const n0Words = q => q.split(' ').length <= 6;

// ---- Answering -----------------------------------------------------------------------------------------------------------------
const ADD_Q = 'What would another robot add?';
const askable = (id, assetId = null, q = null, about = null) => ({ id, assetId, ...(about ? { about } : {}), q: q || QUESTIONS[id] });

// What a second robot beside a station adds (line.mjs), kept with the line: the simulation takes a moment, and a conversation is drawn many times.
const ADDED = new WeakMap(), second = (line, station, eurPerPart) => { const k = `${station}|${eurPerPart}`, m = ADDED.get(line) || new Map(); ADDED.set(line, m); if (!m.has(k)) m.set(k, tryChange(line, { station, parallel: 2 }, { eurPerPart })); return m.get(k); };

const AT_CELL = { Break: 'breaks', 'Waiting for parts': 'waiting for parts', Changeover: 'changeovers', 'Fault or jam': 'faults and jams', Maintenance: 'maintenance', 'No one at the cell': 'nobody being at the cell' };

// A site's first weeks. What a question needs before its answer means anything: a connected robot, that robot's normal (its
// first 3 days), or whole weeks. Anything not listed can be answered from the first hour.
const HOUR = 3600, NEEDS = { first: 3, found: 3, problem: 3, todo: 3, since: 3, sure: 3, person: 3, worth: 3, repair: 3, maintenance: 3, cost: 7, unitcost: 7, weakest: 7, compare: 7, util10: 7, improve: 7, invest: 7, allocate: 7, underused: 7, unusual: 7, changed: 14, output: 14, spares: 28 };
const AFTER = { 3: 'after its first 3 days', 7: 'after its first full week', 14: 'after its first two full weeks', 28: 'after its first 4 weeks' }, NO_DATA = new Set(['hello', 'thanks', 'who', 'help', 'reads', 'cannot', 'task', 'send', 'define', 'materials', 'records']);
const WHY = { unusual: 'I compare each day with at least 5 working days before it.', invest: 'I judge how busy a robot is over one full week.', allocate: 'I judge how busy a robot is over one full week.', underused: 'I judge how busy a robot is over one full week.', compare: 'I compare robots over one full week.', 14: 'I compare one full week with the week before it.', 28: 'Wear in a joint only shows over 4 weeks or more.', 7: 'I work out costs from one full week of hours.' };
// Said in place of "at its normal" for a robot in its first 3 days. list: the ones still being learned; all: everything here.
function learning(list, all, tz) {
  if (!list.length) return '';
  const until = Math.max(0, ...list.map(r => r.learnUntil || 0)), whole = list.length === all.length, names = list.slice(0, 3).map(r => sayName(r, all));
  const who = list.length > 3 ? `${pl(list.length, 'robot')}` : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `I'm still learning what normal looks like for ${who}${whole ? ', so it is too early to call anything a problem' : ''}. Findings ${whole ? '' : `on ${list.length === 1 ? 'it' : 'them'} `}start ${until ? `on ${dayIn(until, tz)}` : 'after 3 days of data'}.`;
}
// A robot connected less than a full week ago has no week to price or compare.
const isNew = (r, now) => r?.since != null && !!now && r.since > now - 7 * DAY + HOUR;

// The questions to offer first on this site: the groups in STARTERS, with only what it can answer now, in words that fit it.
// A target needs a target or orders to measure against, and earnings need more than one robot to set side by side.
const SUITS = { target: c => (c.lines || []).some(l => l.target) || c.orders?.rows?.length > 0, profit: c => (c.rows || []).filter(r => r.kind !== 'machine').length > 1 };
export function starters(ctx = {}) {
  const all = [...(ctx.rows || []), ...(ctx.machines || [])], young = all.every(r => r.level === 'learning');
  if (!all.length) return [{ title: 'Before the first robot', asks: ['help', 'reads', 'who'].map(id => askable(id)) }];
  const can = id => SUITS[id] ? SUITS[id](ctx) : !(young && NEEDS[id] === 3) && !!reply({ id, assetId: null }, ctx)?.enough;
  return STARTERS.map(g => { const ids = []; for (const id of [...g.ids, ...g.more]) if (ids.length < 3 && can(id)) ids.push(id); return { title: g.title, asks: ids.map(id => askable(id, null, questionOn(id, all))) }; }).filter(g => g.asks.length);
}

// A cell, line or robot asked for by a number this site doesn't have, as people write it: "Cell 9", "H-099". Its robots,
// machines, areas, lines and orders are known, and so is a number that counts something ("8 hours", "10% more"). null: none.
const STRAY = /\b(cell|line|station|robot|machine|arm|cobot|conveyor|lathe|mill|press|h|amr)[ -]?(\d{1,4})\b(?! ?(?:%|percent|parts?|pieces?|units?|cycles?|hours?|days?|weeks?|shifts?|minutes?|times|more|or)\b| ?%)/;
export function stray(text, ctx = {}) {
  const all = [...(ctx.rows || []), ...(ctx.machines || [])], m = STRAY.exec(tidy(text)); if (!m || !all.length || whichAsset(text, all).row) return null;
  const known = [...all.flatMap(r => [r.name, r.id, r.area, r.home, r.line]), ...(ctx.lines || []).map(l => l.id), ...(ctx.orders?.rows || []).map(o => o.name)].filter(Boolean), same = new RegExp(`(?:^|[^a-z])${m[1]}[ -]?0*${+m[2]}(?![0-9])`);
  return known.some(n => same.test(tidy(n))) ? null : /^(?:h|amr)$/.test(m[1]) ? `${m[1].toUpperCase()}-${m[2]}` : `${cap(m[1])} ${+m[2]}`;
}

// An answer, with what a reader needs to know about the time behind it: that there is no robot yet, that it is too early, that
// a new robot isn't in it, or that no shifts are set so planned time is worked out from the hours a robot runs.
export function reply(turn, ctx = {}) {
  const a = framed(turn, ctx), all = [...(ctx.rows || []), ...(ctx.machines || [])], gone = a && turn.text && !turn.assetId && !NO_DATA.has(turn.id) ? stray(turn.text, ctx) : null, bots = all.filter(r => r.kind !== 'machine');
  if (gone) a.blocks = [B('say', `There is no ${gone} on this site, so this is about ${bots.length === 1 ? sayName(bots[0], all) : 'all of its robots'}.`), ...a.blocks];
  // An answer about a week to a question about a month or more says so first.
  const long = a?.enough && !a.span && turn.text ? longAsked(tidy(turn.text)) : null;
  if (long && /\blast 7 days\b|\b7 days before\b|\b(?:this|last) week\b|\bweek before\b/i.test([a.period, ...a.blocks.map(b => b.text)].join(' '))) a.blocks = [B('say', `I can't work that out for ${{ month: 'a whole month', year: 'a whole year', quarter: 'a whole quarter' }[long] || monthSpan(long, ctx.now, ctx.tz || 'UTC').noun} yet, so this is the last 7 days.`), ...a.blocks];
  return a && { ...a, q: a.q && a.q === QUESTIONS[a.id] ? questionOn(a.id, all) : a.q, follow: fits(a.follow || [], all) };
}
function framed(turn, ctx) {
  const id = turn?.id, rows = ctx.rows || [], all = [...rows, ...(ctx.machines || [])], tz = ctx.tz || 'UTC', bots = rows.filter(r => r.kind !== 'machine'), asset = turn?.assetId ? all.find(r => r.id === turn.assetId) : null;
  const asked = id === 'invest' && turn.about === 'effect' ? ADD_Q : QUESTIONS[id];
  const plainly = o => ({ id, period: '', enough: false, next: [], follow: [], subject: null, finding: null, q: asked || '', ...o });
  if (QUESTIONS[id] && !NO_DATA.has(id) && !all.length) return plainly({ blocks: [B('fact', `No robot is connected yet, so I have nothing to read. Connect one and I can answer this ${AFTER[NEEDS[id]] || 'from its first hour'}.`)], next: [{ text: 'Connect a robot', href: '#/connect' }], follow: [askable('help'), askable('reads'), askable('who')] });
  const need = id === 'asset' && turn.about === 'cost' ? 7 : id === 'output' && turn.about ? 0 : NEEDS[id] > 3 ? NEEDS[id] : 0, from = asset?.since ?? ctx.since;
  if (need && from != null && ctx.now && from > ctx.now - need * DAY + HOUR && !(bots.length === 1 && ['compare', 'weakest'].includes(id))) {
    const who = asset || (all.length === 1 ? all[0] : null);
    return plainly({ q: id === 'asset' ? `What does ${sayName(asset, all)} cost us?` : asked, subject: asset?.id || null, blocks: [B('fact', `It is too early to say. ${WHY[id] || WHY[need]}`), B('fact', `${who ? cap(sayName(who, all)) : 'The first robot'} was connected on ${dayIn(from, tz)}. Ask me again from ${dayIn(from + need * DAY, tz)}.`)], follow: [askable('made'), askable('fleet'), askable(need === 7 ? 'downtime' : 'found')] });
  }
  const a = answer(turn, ctx); if (!a?.enough) return a;
  const more = [], next = a.next || [], fresh = ['cost', 'unitcost', 'weakest', 'util10', 'improve', 'invest', 'allocate', 'underused', 'compare'].includes(id) ? bots.filter(r => isNew(r, ctx.now)) : [];
  if (fresh.length) more.push(B('fact', fresh.length === 1 ? `${cap(sayName(fresh[0], all))} isn't in this yet: it was connected on ${dayIn(fresh[0].since, tz)}, and I need a full week.` : `${n0(fresh.length)} robots connected in the last week aren't in this yet: I need a full week.`, fresh[0].href));
  const planned = ctx.noShifts && id !== 'shift' && a.blocks.some(b => /\bplanned (?:time|hours)\b|\bits plan\b|\bOEE\b|\bfaults and waiting\b/i.test(b.text));
  if (planned) more.push(B('say', `No shifts are set, so ${bots.length === 1 ? 'its planned time is the hours it usually runs' : 'planned time is the hours each robot usually runs'}.`));
  return more.length ? { ...a, blocks: [...a.blocks, ...more], next: planned ? [...next, { text: 'Set your shifts', href: '#/settings' }] : next } : a;
}
function answer(turn, ctx = {}) {
  const rows = ctx.rows || [], machines = ctx.machines || [], all = [...rows, ...machines], tz = ctx.tz || 'UTC';
  const bots = rows.filter(r => r.kind !== 'machine'), one = bots.length === 1 ? bots[0] : null, young = all.filter(r => r.level === 'learning');
  const id = turn?.id, asset = turn?.assetId ? all.find(r => r.id === turn.assetId) || null : null, F = ctx.findings || null;
  const day = t => dayIn(t, tz);
  const dshort = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const dated = t => new Date(t * 1000).toLocaleDateString('en-US', { timeZone: tz, day: 'numeric', month: 'short' }).toLowerCase().split(' ').reverse().join('-');   // '15-dec', as dayNamed reads it
  const weekday = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long' });
  // A day nothing came for: how it went is not known, which is not a day of nothing made.
  const unheard = (who, d, today) => B('fact', today ? `No readings have come from ${who} today, so what it made is not known.` : `No readings came from ${who} on ${day(d.from + 43200)}, so what it made then is not known.`, '#/connections');
  // Minutes as people say them: "13.2" (hours, for a sentence that says so) and "13.2 hours" or "40 minutes".
  const hh = m => (+(m / 60).toFixed(m < 5970 ? 1 : 0)).toLocaleString('en-IE'), hrs = m => m < 57 ? pl(Math.max(1, Math.round(m)), 'minute') : `${hh(m)} hour${hh(m) === '1' ? '' : 's'}`;
  const clock = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const name = r => sayName(r, all), per = ctx.period || 'in the last 7 days', page = f => `#/finding/${encodeURIComponent(f.id)}`;
  const Name = r => cap(name(r)), rowOf = s => all.find(r => r.id === s);
  // Services that cannot be dated, the robots named beside the reason they share.
  const gaps = U => [...groupsOf(U, r => r.service.note || r.service.says)].map(([why, rs]) => B('fact', `${cap(list(rs.map(name)))}: ${why}.`, '#/maintenance'));
  // An answer. A line that was already said in it is left out.
  const out = o => { const said = new Set(); return { id, period: '', enough: true, next: [], follow: [], subject: asset?.id || null, finding: null, q: QUESTIONS[id] || '', ...o, blocks: (o.blocks || []).filter(b => b && !said.has(b.text) && said.add(b.text)) }; };
  const mine = asset && F ? F.filter(f => f.subject === asset.id) : [], openOnes = mine.filter(f => f.open);
  const lead = f => `${Name(rowOf(f.subject) || { name: f.name })}: ${low(f.title)}.`;
  // One thing that needs someone, with its record when there is one: who it is, what it is and what was read.
  const look = i => { const g = F ? findFinding(F, i.id) : null, r = rowOf(i.subject), service = /^service/i.test(i.title), due = !r?.service ? low(i.fact || i.title) : r.service.says ?? (r.service.overdue ? 'its service is overdue' : `service due in about ${pl(Math.round(r.service.hours), 'running hour')}`);
    return { i, g, r, service, who: name(r || { name: i.name }), what: service ? due.replace(/\.$/, '') : low(g ? g.title : i.title), read: service ? '' : g?.waits ? waitsLine(g, day) : reading(g, i.fact), href: g ? page(g) : r?.href }; };
  // Parts so far today, and how that compares with the same time a week ago.
  const soFar = M => { const T = M.today; return T ? [B('fact', `${Pl(T.parts, M.unit || 'part')} so far today${M.eurPerPart > 0 ? `, worth ${eur(T.parts * M.eurPerPart)}` : ''}.`, '#/production'), ...(T.last ? [B('calculated', `That is ${Math.abs(T.parts / T.last - 1) < 0.005 ? 'level with' : `${pc(Math.abs(T.parts / T.last - 1))} ${T.parts > T.last ? 'more' : 'fewer'} than`} the same time last ${T.day || 'week'}.`)] : [])] : []; };
  const sure = f => f.sure === 'clear' ? 'The change in the readings is clear' : f.sure === 'likely' ? 'The readings have likely changed' : 'It is early: only a few readings show it';
  const needs = f => f.result?.need ? `I need ${pl(f.result.need, 'more running hour')}` : 'I need readings from after it';
  // An open one the readings don't show now: why it is still open. And how a closed one ended.
  const whyOpen = f => f.waits ? [B('fact', waitsLine(f, day), page(f))] : [];
  const ended = f => ({ fixed: 'it was repaired and checked', back: 'it was repaired and came back later, and that one is closed too', unsure: 'it was repaired, and I can\'t say whether the repair held', left: `${f.left?.by || 'someone'} decided to leave it as it is`, wrong: `${f.wrong?.by || 'someone'} said it is not a problem` })[f.state] || 'it went back to normal';
  const stage = f => ({ new: 'Nobody has confirmed it yet.', confirmed: `${f.steps.confirmed?.by || 'Someone'} confirmed it. No repair is approved yet.`,
    approved: `${f.steps.approved?.by || 'Someone'} approved the repair on ${f.steps.approved ? dshort(f.steps.approved.at) : 'an earlier day'}${f.steps.approved?.owner ? ` and ${f.steps.approved.owner} has it` : ''}. Nobody has marked it done.`,
    checking: `${f.steps.done?.by || 'Someone'} marked it done on ${f.steps.done ? dshort(f.steps.done.at) : 'an earlier day'}. ${needs(f)} to check it.`,
    still: f.unsure ? unsureLine(f) : f.returned ? 'It was repaired and went away, then it came back.' : 'It was repaired, but the readings still show it.' })[f.state] || '';
  const wrap = a => asset ? withNotes(a, ctx, asset.id) : a;
  // Nothing to report: said of the robots whose normal is known, and which ones are still being learned.
  const learn = list => { const t = learning(list, all, tz); return t ? [B('fact', t)] : []; }, calm = text => young.length && young.length === all.length ? learn(young) : [B('fact', text), ...learn(young)];
  const known = all.filter(r => !young.includes(r)), kinds = machines.length ? ['robot and machine', 'robots and machines'] : ['robot', 'robots'], these = l => l.length === 1 ? name(l[0]) : pl(l.length, ...kinds);

  if (id === 'hello') {
    const o = opening(ctx, null);
    return out({ q: 'Hello', blocks: [B('say', `Hello. ${o.text}`)], follow: o.ask });
  }
  if (id === 'thanks') return out({ q: 'Thanks', blocks: [B('say', 'You\'re welcome.')] });
  if (id === 'who') return out({ blocks: [B('say', `I'm George, Halberd's assistant. I read what the ${machines.length ? 'robots and machines on this site record' : one ? 'robot on this site records' : 'robots on this site record'}, and I answer from it.`),
    B('say', 'I work from built-in rules and sums. I\'m not a language model, so when the data can\'t answer something I say so.'),
    B('say', 'I can suggest a job, but a person approves it. I can\'t start, stop or change a machine.'),
    B('say', 'The name is Saint George\'s. The armourers of Florence had him carved for a niche with his shield, which is why I stand in one.')], follow: [askable('help'), askable('reads')] });
  if (id === 'help') return out({ blocks: [B('say', 'Ask in your own words. From this site\'s data I can tell you about:'),
    B('say', 'Today: parts made, which robots are working, whether the orders go out on time and how the last shift went.'),
    B('say', 'Problems: what I found, what to do first, why a robot stopped and whether a repair worked.'),
    B('say', 'Money: what a robot costs, what stopped time costs and what a repair gave back.'),
    B('say', 'Planning: what to make tomorrow, where a robot has spare time and what would earn more.'),
    B('say', 'Any robot or machine by its name, and what a figure such as OEE means.')], follow: [askable('first'), askable('found'), askable('orders')] });
  if (id === 'reads') return out({ blocks: [B('say', `Each robot is read 10 times a second and kept as one summary an hour.${machines.length ? ' Machines send an hourly summary too.' : ''}`),
    B('say', 'A robot\'s normal is its own first 3 days. I compare the last 7 days with that.'),
    B('say', 'Every line I give says what it is. A fact was read, calculated is worked out from readings, and an estimate has a price or a typical value in it.'),
    ...(ctx.site?.demo ? [B('say', 'This is the demo factory, so all of its data is simulated.')] : [])],
    next: [{ text: 'See how every figure is worked out', href: '#/definitions' }], follow: [askable('found'), askable('who')] });
  if (id === 'cannot') return out({ q: 'Can you control a robot?', blocks: [B('say', `I can't start, stop or change a machine. If ${asset ? name(asset) : 'something'} is unsafe, use the emergency stop beside it.`),
    B('say', 'What I can do is suggest the job. When someone approves it, it becomes a task with an owner and a due date.')], next: [{ text: 'Open Tasks', href: '#/tasks' }], follow: [askable('first'), askable('fleet')] });

  if (id === 'task') {
    // The buttons are the ones on the finding's own page, stage by stage (findings-page.js, ACT).
    const f = openOnes[0], it = f && `Open the finding "${low(f.title)}"`, task = 'press Approve the repair: it becomes a task with an owner and a due date.', has = f?.steps.approved?.owner;
    const how = f && ({ new: `${it}, say it is a real problem and press Save the answer. Then ${task}`, still: `${f.unsure ? '' : 'The last repair did not hold. '}${it} and ${task}`, checking: 'The repair is done, and Halberd is checking whether it held. There is nothing to hand over now.',
      approved: `It is a task already: ${has ? `${cap(has)} has it` : 'the repair is approved, with nobody named'}. When it is done, open the finding "${low(f.title)}" and press Record the repair.` }[f.state] || `${it} and ${task}`);
    return wrap(out({ q: asset ? `Give someone the job on ${name(asset)}` : QUESTIONS.task, finding: f?.id || null, blocks: [B('say', how || 'I suggest a job from what I find, and it becomes a task once a person approves it. You can also write your own on Tasks.'),
      B('say', 'I don\'t make or send tasks myself.')], next: [f ? { text: 'Open the finding', href: page(f) } : { text: 'Open Tasks', href: '#/tasks' }], follow: [askable('first'), askable('found')] }));
  }

  // The reports are pages to print (dashboards-page.js); George points at them and writes nothing itself.
  if (id === 'report') { const trial = ctx.since != null && ctx.now && ctx.now - ctx.since < 35 * DAY, pages = [['pilot', 'Open the pilot report'], ['note', 'Open the weekly note'], ['weekly', 'Open this week\'s robot reports'], ['normal', 'Open what was normal']];
    return out({ blocks: [B('say', `${trial ? 'The pilot report sets out what the trial has found, done and proved. ' : ''}The weekly note says what needs a decision and what improved, each robot has a report for the week, and What was normal is a sheet to agree and sign.`),
      B('say', 'Each one is made from this site\'s own readings, ready to print. I don\'t send them.')],
      next: (trial ? [pages[0], pages[1], pages[3]] : [pages[1], pages[2], pages[0]]).map(([k, text]) => ({ text, href: `#/dashboards/${k}` })), follow: [askable('found'), askable('first')] }); }
  if (id === 'send') return out({ blocks: [B('say', 'I can\'t send, print or order anything myself.'), B('say', 'The weekly report is on Reports, ready to print or send on. A routine can tell people by email, Teams or Slack when something happens on the floor.')],
    next: [{ text: 'Open Reports', href: '#/reports' }, { text: 'Open Routines', href: '#/rules' }], follow: [askable('today'), askable('spares')] });

  // ---- One robot or machine -----------------------------------------------------------------------------------------------------
  if (id === 'asset') {
    if (!asset) return out({ enough: false, q: 'That robot', blocks: [B('fact', 'There is no robot or machine by that name on this site.')], follow: [askable('fleet')] });
    if (turn.about === 'cost' && asset.kind !== 'machine') { const a = ask('asset', ctx, asset.id), money = a.blocks.filter(b => b.kind === 'estimate'); if (money.length) return wrap(out({ q: `What does ${name(asset)} cost us?`, blocks: money, next: [{ text: 'Open Financials', href: '#/financials' }], follow: [askable('cost'), askable('worth', asset.id, `What are its problems costing?`)] })); }
    const f = openOnes[0], blocks = [], r = asset, st = String(r.status || '').toLowerCase();
    const s = r.kind === 'machine' ? (r.level === 'act' || r.level === 'watch' ? 'needs a look' : r.level === 'learning' ? 'is still being learned' : 'is at its normal') : st ? `is ${st}` : 'is not reporting';
    blocks.push(B('fact', `${Name(r)} ${s}${openOnes.length ? `, with ${openOnes.length === 1 ? 'one thing' : `${openOnes.length} things`} to look at` : r.kind === 'machine' || r.level === 'learning' ? '' : ' and every check is at its normal'}.`, r.href));
    if (r.availability != null) blocks.push(B('calculated', `It ran for ${pc(r.availability)} of its planned time ${per}${r.oee != null ? `, with an OEE of ${pc(r.oee)}` : ''}.`));
    if (f) { blocks.push(B('fact', `${f.title}. ${reading(f)}`, page(f)), ...whyOpen(f)); for (const g of openOnes.slice(1, 3)) blocks.push(B('fact', `${g.title}.`, page(g))); blocks.push(B('recommendation', f.next, page(f))); }
    if (r.level === 'learning') blocks.push(...learn([r]));
    if (r.service?.days != null) blocks.push(B('prediction', r.service.says ? `Its service: ${r.service.says}.` : r.service.overdue ? 'Its service is overdue.' : `Its next service is due in about ${pl(r.service.days, 'day')}.`, '#/maintenance'));
    if (r.service?.unknown || r.service?.note) blocks.push(B('fact', `Its service: ${r.service.note || r.service.says}.`, '#/maintenance'));
    return wrap(out({ q: `How is ${name(r)} doing?`, period: '', blocks, finding: f?.id || null, next: [{ text: `Open ${name(r)}`, href: r.href }],
      follow: f ? [askable('todo', r.id), askable('worth', r.id), askable('since', r.id)] : r.kind === 'machine' ? [askable('first'), askable('fleet')] : [askable('made', r.id, `How much did ${name(r)} make?`), askable('due', r.id, 'When is its next service?')] }));
  }
  if (['problem', 'todo', 'since', 'sure', 'person', 'worth'].includes(id)) {
    // Nothing to be "it": offer what is open by name, so one press asks it properly.
    if (!asset) { const seen = new Set(), some = (F || []).filter(f => f.open && rowOf(f.subject) && !seen.has(f.subject) && seen.add(f.subject)).slice(0, 3), Q = { problem: 'What is wrong with', todo: 'What should we do about', since: 'When did it start on', sure: 'How sure are you about', person: 'Who is on', worth: 'What is it costing us on' }[id];
      return out({ enough: false, blocks: [B('say', `Which robot or machine do you mean? ${some.length ? 'These have something open.' : 'Use its name in the question.'}`)], follow: some.length ? some.map(f => askable(id, f.subject, `${Q} ${name(rowOf(f.subject))}?`)) : [askable('first'), askable('found')] }); }
    const f = openOnes[0] || mine.find(x => x.state === 'fixed') || mine[0], q = { problem: `What is wrong with ${name(asset)}?`, todo: `What should we do about ${name(asset)}?`, since: `When did it start on ${name(asset)}?`, sure: `How sure are you about ${name(asset)}?`, person: `Who is on ${name(asset)}?`, worth: `What is it costing us on ${name(asset)}?` }[id];
    if (!f && id === 'sure') return answer({ id: 'reads' }, ctx);
    if (!f || (id === 'problem' && !openOnes.length)) {
      const an = id === 'problem' ? noEcho(ctx.anom?.list || []).filter(a => a.asset.id === asset.id) : [], checked = F ? 'every check is at its normal' : 'no check is flagged', lost = id === 'worth' ? (ctx.econ?.lost || []).find(x => x.row.id === asset.id) : null;
      const none = { problem: `Nothing I can see: ${checked}.`, todo: `Nothing needs doing on ${name(asset)}: ${checked}.`, since: `Nothing is open on ${name(asset)}: ${checked}.`, person: `Nothing is open on ${name(asset)}, so there is no job for anyone.`, worth: `Nothing is open on ${name(asset)}, so there is no problem to price.` }[id];
      return wrap(out({ q, blocks: [...(asset.level === 'learning' ? learn([asset]) : [B('fact', none, asset.href)]), ...(lost?.lostMin >= 6 ? [B('calculated', `It lost ${(lost.lostMin / 60).toFixed(1)} h to faults and waiting ${per}.`, asset.href)] : []), ...an.slice(0, 2).map(a => B('calculated', `${a.days > 1 ? `For ${n0(a.days)} days from ${day(a.from + DAY / 2)}` : `On ${day(a.day + DAY / 2)}`} it ${oddly(a, asset.kind === 'arm')}.`, asset.href)), ...(f ? [B('fact', `The last one was "${low(f.title)}": ${ended(f)}.`, page(f))] : [])],
        next: [{ text: `Open ${name(asset)}`, href: asset.href }], follow: [askable('asset', asset.id, `How is ${name(asset)} doing?`), askable('first')] }));
    }
    const more = openOnes.length > 1 ? [B('fact', `It has ${pl(openOnes.length - 1, 'other open finding')}: ${openOnes.slice(1, 3).map(g => low(g.title)).join('; ')}.`, page(openOnes[1]))] : [];
    const base = { q, finding: f.id, next: [{ text: 'Open the finding', href: page(f) }] };
    if (id === 'problem') return wrap(out({ ...base, blocks: [B('fact', `${f.title}. ${reading(f)}`, page(f)), ...whyOpen(f), B('calculated', `It began on ${day(f.from)}${f.cut ? ' or before' : ''}. ${f.evidence}. ${sure(f)}; what causes it isn't known until someone looks.`),
      B('recommendation', `${f.next} ${f.why}`, page(f)), ...(stage(f) ? [B('fact', stage(f))] : []), ...more], follow: [askable('todo', asset.id), askable('worth', asset.id), ...(f.check === 'Safety stops' ? [askable('stops', asset.id, 'When did it stop?')] : [askable('sure', asset.id)])] }));
    if (id === 'todo') return wrap(out({ ...base, blocks: [...(f.open ? [B('recommendation', f.next, page(f))] : [B('fact', `Nothing now: ${ended(f)}.`, page(f))]), ...whyOpen(f), ...(f.open && stage(f) ? [B('fact', stage(f))] : []),
      ...(f.open && ['new', 'confirmed', 'still'].includes(f.state) ? [B('say', `Open the finding to ${f.state === 'new' ? 'confirm it and ' : ''}give someone the job. When they mark it done, I check the hours after it.`)] : []), ...more], follow: [askable('worth', asset.id), askable('sure', asset.id), askable('first', null, 'What else needs doing?')] }));
    if (id === 'since') return wrap(out({ ...base, blocks: [B('fact', `${f.title}: it began on ${day(f.from)}${f.cut ? ', or before the data starts' : ''}.`, page(f)), B('calculated', `${f.evidence}. I could tell by ${day(f.found)}.`), ...(f.before ? [B('fact', 'It has happened before on this one.', `#/finding/${encodeURIComponent(f.before)}`)] : [])], follow: [askable('todo', asset.id), askable('worth', asset.id)] }));
    if (id === 'sure') return wrap(out({ ...base, blocks: [B('calculated', `${SURE[f.sure]}. ${f.evidence}, against this ${asset.kind === 'machine' ? 'machine' : 'robot'}'s own first days.`, page(f)), B('say', `${sure(f)}. That is about the reading only: what causes it isn't known until someone looks.`)], follow: [askable('todo', asset.id), askable('reads')] }));
    if (id === 'person') return wrap(out({ ...base, blocks: [B('fact', stage(f) || (f.steps.done ? `${f.steps.done.by} marked it done on ${dshort(f.steps.done.at)}.` : `Nobody is on it: ${ended(f)}.`), page(f)), ...(f.steps.confirmed && f.state !== 'confirmed' ? [B('fact', `${f.steps.confirmed.by} confirmed it on ${dshort(f.steps.confirmed.at)}.`)] : [])], follow: [askable('todo', asset.id)] }));
    // worth
    const v = f.value, blocks = [];
    if (v.verified?.parts > 0) blocks.push(B('calculated', `The repair gave back about ${pl(v.verified.parts, 'part')}${v.verified.eur ? ` (${eur(v.verified.eur)})` : ''} in the ${n0(v.verified.hours)} running hours after it, from a faster pace.`, page(f)));
    if (v.estimated?.parts > 0) blocks.push(B('estimate', `While it was flagged it cost about ${pl(v.estimated.parts, 'part')}${v.estimated.eur ? `, worth ${eur(v.estimated.eur)}` : ''}${v.estimated.seconds ? `, from ${n0(v.estimated.seconds)} seconds stopped` : `: its cycles ran ${pc(v.estimated.slower)} slower than normal`}.`, page(f)));
    else if (v.estimated) blocks.push(B('calculated', `Nothing yet that I can measure: its cycles still run at their normal pace.`, page(f)));
    else blocks.push(B('fact', 'I can\'t put a figure on it: only the robot arms\' own cycles are priced.', page(f)));
    if (f.open && f.stake && !(v.estimated?.parts > 20)) blocks.push(B('estimate', `If it stopped for a whole 8 hours, that would be about ${pl(f.stake.parts, 'part')}${f.stake.eur ? `, worth ${eur(f.stake.eur)}` : ''}.`));
    if (v.confirmed) blocks.push(B('note', `Your own figure is ${eur(v.confirmed.eur)}: ${v.confirmed.how}`)), Object.assign(blocks.at(-1), { by: v.confirmed.by, at: v.confirmed.at });
    return wrap(out({ ...base, blocks, follow: [askable('todo', asset.id), askable('downtime')] }));
  }

  // ---- What to do, what was found, what a repair did ------------------------------------------------------------------------------
  if (id === 'first') {
    const I = (ctx.issues || []).map(look), W = ctx.waiting || [], jobs = W.length ? [B('fact', `${Pl(W.length, 'suggested job')} ${W.length === 1 ? 'waits' : 'wait'} for someone to approve ${W.length === 1 ? 'it' : 'them'}.`, '#/tasks')] : [];
    // others: what the inbox lists beside problems and suggestions, so "nothing" is never said over a list that has something.
    const X = ctx.others || [], x0 = X[0], more = X.length ? [B('fact', `${X.length === 1 ? 'One other thing needs' : `${Pl(X.length, 'other thing')} need`} someone${X.length === 1 ? '' : '. The first is'}: ${x0.title}${x0.name ? `, ${x0.name}` : ''}.`, '#/tasks')] : [];
    if (!I.length) return out({ blocks: [...calm(X.length ? `Every check on ${these(known)} is at its normal.` : `Nothing needs anyone: every check on ${these(known)} is at its normal.`), ...more, ...jobs], follow: [askable('made'), askable('due')] });
    const [x, ...rest] = I, f = x.g;
    return out({ subject: x.i.subject, finding: f?.id || null, blocks: [B('recommendation', `Start with ${x.who}: ${x.what}.`, x.href), ...(x.read ? [B('fact', x.read, x.href)] : []), ...(f ? [B('recommendation', f.next, page(f))] : []), ...(f && f.state !== 'new' && stage(f) ? [B('fact', stage(f))] : []),
      ...rest.slice(0, 3).map(y => B('fact', `Then ${y.who}: ${y.what}.`, y.href)), ...(rest.length > 3 ? [B('fact', `And ${n0(rest.length - 3)} more.`, '#/findings')] : []), ...more, ...jobs, ...learn(young)],
      next: [{ text: 'Open Findings', href: '#/findings' }], follow: [x.service ? askable('due', x.i.subject, `When is the next service for ${x.who}?`) : askable('worth', x.i.subject, `What is ${x.who} costing us?`), x.service ? askable('orders') : askable('since', x.i.subject, `When did it start on ${x.who}?`), askable('found')] });
  }
  if (id === 'found') {
    if (!F) return out({ enough: false, blocks: [B('fact', 'There is no findings record yet: it starts after a robot\'s first 3 days.')], follow: [askable('today')] });
    const open = F.filter(f => f.open), fixed = F.filter(f => f.state === 'fixed'), won = fixed.find(f => f.value.verified?.parts > 0);
    if (!open.length && !fixed.length) return out({ blocks: turn.about === 'person' ? [...calm('Nothing is open: every check is at its normal.'), ...(known.length ? [B('say', 'So there is no job for anyone.')] : [])] : calm('Nothing: every check is at its normal.'), next: [{ text: 'Open Findings', href: '#/findings' }], follow: [askable('made'), askable('downtime')] });
    const blocks = [B('fact', open.length ? `${Pl(open.length, 'finding')} ${open.length === 1 ? 'is' : 'are'} open${new Set(open.map(f => f.subject)).size > 1 ? ` on ${pl(new Set(open.map(f => f.subject)).size, 'robot or machine', 'robots and machines')}` : ''}${fixed.length ? `, and ${fixed.length === 1 ? 'one repair has' : `${fixed.length} repairs have`} been checked and held` : ''}.` : fixed.length ? `Nothing is open. ${Pl(fixed.length, 'repair')} ${fixed.length === 1 ? 'has' : 'have'} been checked and held.` : '', '#/findings')];
    if (won) blocks.push(B('calculated', `The repair on ${name(rowOf(won.subject) || { name: won.name })} gave back about ${pl(won.value.verified.parts, 'part')}${won.value.verified.eur ? `, worth ${eur(won.value.verified.eur)},` : ''} in the ${n0(won.value.verified.hours)} running hours after it.`, page(won)));
    if (turn.about === 'person') { const on = open.filter(f => f.steps.approved); blocks.push(...(on.length ? on.slice(0, 4).map(f => B('fact', `${lead(f)} ${stage(f)}`, page(f))) : [B('fact', 'Nobody has taken one on yet.')])); }
    else blocks.push(...open.slice(0, 4).map(f => B('fact', `${lead(f)} ${f.evidence}.${f.waits ? ` ${waitsLine(f, day)}` : ''}`, page(f))));
    if (open.length > 4 && turn.about !== 'person') blocks.push(B('fact', `And ${n0(open.length - 4)} more.`, '#/findings'));
    blocks.push(...learn(young));
    return out({ blocks, subject: open[0]?.subject || null, finding: open[0]?.id || null, next: [{ text: 'Open Findings', href: '#/findings' }], follow: [askable('first'), askable('repair'), askable('downtime')] });
  }
  if (id === 'repair') {
    const list = (asset ? mine : F || []).filter(f => f.steps.done).sort((a, b) => b.steps.done.at - a.steps.done.at), f = list[0];
    if (!f) return out({ q: asset ? `Did the repair on ${name(asset)} work?` : QUESTIONS.repair, blocks: [B('fact', `No repair is recorded${asset ? ` on ${name(asset)}` : ' yet'}, so there is nothing to check.`, asset?.href), B('say', 'When someone marks a job done, I read the running hours after it and say whether it held.')], next: [{ text: 'Open Tasks', href: '#/tasks' }], follow: [askable('first'), askable('found')] });
    const r = all.find(x => x.id === f.subject), d = f.steps.done, what = `${d.by || 'Someone'} ${d.what === 'Task closed' ? 'closed the job' : d.what === 'Replaced a part' ? 'replaced a part' : low(d.what || 'repaired it')} on ${name(r || { name: f.name })} on ${day(d.at)}${d.note ? `: ${low(d.note).replace(/\.$/, '')}` : ''}.`;
    const again = f.after && F.find(x => x.id === f.after && x.open), v = f.value.verified, blocks = [];
    const res = f.result, stops = f.check === 'Safety stops', normal = `${stops ? (f.cause ? 'there were no more stops with that sign' : 'the robot stopped no more than normal') : `${low(f.check)} was back to normal`} in the ${res?.ran ? pl(res.ran, 'running hour') : 'running hours'} I checked after it`;
    blocks.push(B('calculated', f.unsure ? unsureLine(f) : f.returned ? (res?.status === 'fixed' ? `No, it didn't last: ${normal}, then the problem came back.` : 'No. The problem came back after it.')
      : res?.status === 'fixed' ? `Yes, it held: ${normal}.` : !res || res.status === 'checking' ? `Too early to say. ${needs(f)} before I can tell.` : stops ? `No. The robot went on stopping ${f.cause ? 'with the same sign' : 'more than normal'} after it.` : `No. The readings after it still show ${low(f.check)} away from normal.`, page(f)));
    blocks.push(B('fact', what, page(f)));
    if (v?.parts > 0) blocks.push(B('calculated', `The faster pace gave back about ${pl(v.parts, 'part')}${v.eur ? `, worth ${eur(v.eur)},` : ''} in those hours.${f.cost?.eur != null || f.cost?.hours != null ? ` The repair took ${[f.cost.hours != null ? `${f.cost.hours} hours of work` : '', f.cost.eur != null ? `${eur(f.cost.eur)} of parts` : ''].filter(Boolean).join(' and ')}.` : ''}`, page(f)));
    if (again) blocks.push(B('fact', `It has been flagged again since ${day(again.from)}, so look at it once more.`, page(again)));
    return out({ q: asset ? `Did the repair on ${name(asset)} work?` : QUESTIONS.repair, subject: f.subject, finding: again ? again.id : f.id, blocks, next: [{ text: 'Open the finding', href: page(f) }], follow: again ? [askable('todo', f.subject, `What should we do about ${name(r || { name: f.name })} now?`), askable('found')] : [askable('found'), askable('first')] });
  }

  // ---- The floor -------------------------------------------------------------------------------------------------------------------
  if (id === 'stops') {
    const end = ctx.now || 0, q = asset ? `Why does ${name(asset)} stop?` : 'What stopped this week?';
    if (asset && asset.kind === 'machine') return reply({ id: 'problem', assetId: asset.id }, ctx);
    if (asset && ctx.stopsOf) {
      const s = ctx.stopsOf(asset.id).filter(x => x.at > end - 7 * DAY && !/program/i.test(x.kind)).sort((a, b) => b.at - a.at), f = openOnes.find(x => x.check === 'Safety stops');
      if (!s.length) return wrap(out({ q, period: per, blocks: [B('fact', `${Name(asset)} had no safety stops ${per}.`, asset.href)], follow: [askable('asset', asset.id, `How is ${name(asset)} doing?`), askable('downtime')] }));
      const secs = s.map(x => x.seconds).filter(v => v != null), known = secs.length ? ` They took ${n0(secs.reduce((a, b) => a + b, 0))} seconds in all.` : '';
      return wrap(out({ q, period: per, finding: f?.id || null, blocks: [...(f ? [B('fact', `${f.title}: ${f.fact.replace(/\.\s.*$/, '')}.`, page(f))] : [B('fact', `${Name(asset)} stopped ${s.length === 1 ? 'once' : `${n0(s.length)} times`}.${s.length > 1 && s.some(x => x.signs?.length) ? ' No one sign comes up each time.' : ''}`, asset.href)]),
        B('fact', `The last was on ${day(s[0].at)} at ${clock(s[0].at)}.${known}`), ...(s[0].signs?.length ? [B('calculated', `Just before it: ${s[0].signs.map(x => x.text).join('; ')}.`)] : []), ...(f ? [B('recommendation', f.next, page(f))] : [])],
        next: [{ text: f ? 'Open the finding' : `Open ${name(asset)}`, href: f ? page(f) : asset.href }], follow: [askable('worth', asset.id), askable('todo', asset.id), askable('downtime')] }));
    }
    const S = (ctx.safety || []).filter(e => e.at > end - 7 * DAY);
    if (!ctx.safety) return ask('downtime', ctx);
    // An alarm stops a machine as a safety stop stops a robot.
    const loud = machines.filter(m => m.alarms?.n).sort((a, b) => b.alarms.n - a.alarms.n), others = loud.slice(1).reduce((n, m) => n + m.alarms.n, 0), A0 = loud[0]?.alarms;
    const alarms = loud.length ? [B('fact', `${Name(loud[0])} raised ${Pl(A0.n, 'alarm').toLowerCase()}${A0.top ? `${A0.n === 1 ? ':' : A0.topN === A0.n ? ', all' : ', most often'} "${A0.top}"` : ''}.${others ? ` ${NINE[others] || n0(others)} more came from ${loud.length === 2 ? 'another machine' : 'other machines'}.` : ''}`, loud[0].href)] : [];
    if (!S.length) return out({ q, period: per, blocks: [B('fact', `No safety stops and nobody in a safety field ${per}.`, '#/safety'), ...alarms], follow: [askable(alarms.length ? 'faults' : 'fleet'), askable('downtime')] });
    const by = new Map(); for (const e of S) by.set(e.id, (by.get(e.id) || 0) + 1);
    const rank = [...by].sort((a, b) => b[1] - a[1]), top = all.find(r => r.id === rank[0][0]), f = F?.find(x => x.open && x.check === 'Safety stops');
    return out({ q, period: per, subject: top?.id || null, finding: f?.id || null, blocks: [B('fact', rank.length === 1 ? `${Pl(S.length, 'safety event')} on ${name(top || { name: rank[0][0] })}.` : `${Pl(S.length, 'safety event')}: ${rank.slice(0, 4).map(([k, n]) => `${n0(n)} on ${name(all.find(r => r.id === k) || { name: k })}`).join(', ')}.`, '#/safety'),
      B('fact', `${S.length === 1 ? 'It' : 'The last'} was ${aStop(S[0], name(all.find(r => r.id === S[0].id) || { name: S[0].name || S[0].id }))}, ${day(S[0].at)} at ${clock(S[0].at)}.`), ...(f ? [B('calculated', `${lead(f)} ${f.evidence}.`, page(f)), B('recommendation', f.next, page(f))] : []), ...alarms], next: [{ text: 'Open Safety', href: '#/safety' }], follow: [...(top ? [askable('stops', top.id, `Why does ${name(top)} stop?`)] : []), askable('downtime')] });
  }
  if (id === 'fleet') {
    const bots = rows.filter(r => r.kind !== 'machine'); if (!bots.length) return out({ enough: false, blocks: [B('fact', 'No robot is connected yet.')], next: [{ text: 'Connect a robot', href: '#/connect' }] });
    const on = bots.filter(r => r.status === 'Working'), rest = new Map(); for (const r of bots) if (r.status !== 'Working') { const w = r.word || r.status || 'Offline'; rest.set(w, [...(rest.get(w) || []), name(r)]); }
    const bad = machines.filter(m => m.level === 'act' || m.level === 'watch');
    return out({ period: 'at the last reading', blocks: [B('fact', one ? one.notNow || `${Name(one)} is ${low(one.status || 'Offline')}.` : on.length === bots.length ? `All ${n0(bots.length)} robots are working.` : `${n0(on.length)} of ${pl(bots.length, 'robot')} ${on.length === 1 ? 'is' : 'are'} working.`, '#/fleet'), ...(one ? [] : [...rest]).map(([s, l]) => B('fact', `${s}: ${l.slice(0, 6).join(', ')}${l.length > 6 ? ` and ${n0(l.length - 6)} more` : ''}.`)),
      ...(machines.length ? [B('fact', bad.length ? `${n0(bad.length)} of ${pl(machines.length, 'machine')} ${bad.length === 1 ? 'needs' : 'need'} a look: ${bad.slice(0, 4).map(name).join(', ')}.` : `${machines.length === 1 ? 'The machine is' : `All ${n0(machines.length)} machines are`} at ${machines.length === 1 ? 'its' : 'their'} normal.`)] : [])],
      next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('first'), askable('made'), askable('downtime')] });
  }
  if (id === 'compare') {
    if (one) return out({ enough: false, blocks: [B('fact', 'There is only one robot here, so there is nothing to compare it with.')], follow: [askable('asset', one.id, `How is ${name(one)} doing?`), askable('changed')] });
    const L = bots.filter(r => (r.oee ?? r.availability) != null && !isNew(r, ctx.now)).map(r => ({ r, v: r.oee ?? r.availability })).sort((a, b) => b.v - a.v), what = rows.some(r => r.oee != null) ? 'OEE' : 'uptime';
    if (L.length < 2) return out({ enough: false, blocks: [B('fact', 'There are not two robots with a full week to compare yet.')], follow: [askable('fleet')] });
    const [a, z] = [L[0], L.at(-1)], mid = L.slice(1, -1);
    if (a.v - z.v <= 0.02) return out({ period: per, blocks: [B('calculated', `They are level: every robot is within 2 points, from ${pc(z.v)} to ${pc(a.v)} ${what}.`, '#/fleet')], next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('define', null, what === 'OEE' ? 'What is OEE?' : 'What is uptime?', what === 'OEE' ? 'oee' : 'availability'), askable('cost'), askable('downtime')] });
    return out({ period: per, subject: z.r.id, blocks: [B('calculated', `${Name(a.r)} did best, with ${what === 'OEE' ? 'an OEE' : 'an uptime'} of ${pc(a.v)}. ${Name(z.r)} did worst, at ${pc(z.v)}.`, z.r.href), ...(mid.length ? [B('calculated', `Between them: ${mid.slice(0, 4).map(x => `${name(x.r)} ${pc(x.v)}`).join(', ')}${mid.length > 4 ? ` and ${n0(mid.length - 4)} more` : ''}.`)] : []),
      ...(F?.some(f => f.open && f.subject === z.r.id) ? [B('fact', `Open on ${name(z.r)}: ${low(F.find(f => f.open && f.subject === z.r.id).title)}.`, page(F.find(f => f.open && f.subject === z.r.id)))] : [])],
      next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('problem', z.r.id, `What is wrong with ${name(z.r)}?`), askable('define', null, 'What is OEE?', 'oee'), askable('cost')] });
  }
  if (id === 'made') {
    const M = ctx.made, w = turn.about; if (asset) {
      const x = ctx.changed?.byAsset?.find(a => a.asset.id === asset.id);
      if (!x) return out({ enough: false, q: `How much did ${name(asset)} make?`, blocks: [B('fact', `${Name(asset)} has no two full weeks of parts to count yet.`, asset.href)], follow: [askable('made')] });
      return wrap(out({ q: `How much did ${name(asset)} make?`, period: per, blocks: [B('fact', `${pl(x.now, asset.kind === 'arm' ? 'cycle' : 'task')}, ${Math.abs(x.diff) < 1 ? 'the same as' : `${n0(Math.abs(x.diff))} ${x.diff > 0 ? 'more' : 'fewer'} than`} the week before.`, asset.href)], next: [{ text: `Open ${name(asset)}`, href: asset.href }], follow: [askable('made', null, 'And the whole site?'), askable('changed')] }));
    }
    if (!M) { const a = ask(ctx.lines?.length ? 'line' : 'changed', ctx); return { ...a, q: QUESTIONS.made, follow: [askable('output'), askable('orders')], subject: null, finding: null }; }
    const at = w && !['today', 'yesterday', 'week', 'lastweek', 'plan'].includes(w) ? dayNamed(w, ctx.now, tz) : null, dayFeed = at != null && ctx.feeds?.find(f => f.asset.id === M.id), D = dayFeed && dayBeside([dayFeed], at, { now: ctx.now, tz }), madeOn = d => dayFeed.hours.reduce((n, h) => h.t >= d.from && h.t < d.to ? n + h.units : n, 0);
    const S = monthSpan(w, ctx.now, tz), counted = S && ctx.feeds?.find(f => f.asset.id === M.id && f.hours.length);
    if (counted) {
      const one = M.unit || 'part', start = counted.hours[0].t, sum = d => counted.hours.reduce((n, h) => h.t >= d.from && h.t < d.to ? n + h.units : n, 0), v = sum(S), was = start <= S.before.from + HOUR ? sum(S.before) : null;
      const rest = { q: `How many ${one}s did we make ${S.asked}?`, span: true, next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('made', null, 'And this week?', 'week'), askable('changed'), askable('orders')] };
      if (start >= S.to) return out({ ...rest, enough: false, blocks: [B('fact', `I have no hours for ${S.noun}: the hours I read start on ${day(start)}.`)] });
      return out({ ...rest, blocks: [B('fact', `${Pl(v, one)} ${S.when}${start > S.from + HOUR ? `, counting from ${day(start)}` : ''}${M.eurPerPart > 0 ? `, worth ${eur(v * M.eurPerPart)}` : ''}.`, '#/production'), ...(was != null ? [B('calculated', `${cap(S.prior)} it was ${n0(was)}.`)] : [])] });
    }
    const unit = M.unit || 'part', worth = v => v != null && M.eurPerPart > 0 ? `, worth ${eur(v * M.eurPerPart)}` : '', blocks = [];
    const yest = () => M.yesterday && [B('fact', `${Pl(M.yesterday.parts, unit)} yesterday${worth(M.yesterday.parts)}.`, '#/production'), ...(M.yesterday.last ? [B('calculated', `The same day a week earlier made ${n0(M.yesterday.last)}.`)] : [])];
    const week = () => M.week != null && [B('fact', `${Pl(M.week, unit)} ${per}${worth(M.week)}.`, '#/production'), ...(M.before ? [B('calculated', `That is ${n0(Math.abs(M.week - M.before))} ${M.week >= M.before ? 'more' : 'fewer'} than the 7 days before (${n0(M.before)}).`)] : [])];
    if (D && dayFeed.hours[0].t >= D.to) return out({ q: `How many ${unit}s did we make on ${day(D.from + 43200)}?`, enough: false, blocks: [B('fact', `I have no hours for ${day(D.from + 43200)}: they start on ${day(dayFeed.hours[0].t)}.`)], next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('made', null, 'And yesterday?', 'yesterday'), askable('made', null, 'And this week?', 'week')] });
    if (D?.planned && !D.read) return out({ q: `How many ${unit}s did we make on ${day(D.from + 43200)}?`, enough: false, blocks: [unheard(name(dayFeed.asset), D)], next: [{ text: 'Open Connections', href: '#/connections' }, { text: 'Open Production', href: '#/production' }], follow: [askable('made', null, 'And yesterday?', 'yesterday'), askable('made', null, 'And this week?', 'week')] });
    if (D && !D.planned && !madeOn(D)) return out({ q: `How many ${unit}s did we make on ${day(D.from + 43200)}?`, blocks: [B('fact', `None: nothing was planned on ${day(D.from + 43200)}.`, '#/production')], next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('made', null, 'And yesterday?', 'yesterday'), askable('made', null, 'And this week?', 'week')] });
    if (D) return out({ q: `How many ${unit}s did we make on ${day(D.from + 43200)}?`, blocks: [B('fact', `${n0(madeOn(D))} ${unit}s on ${day(D.from + 43200)}${worth(madeOn(D))}.`, '#/production'), ...(D.week ? [B('calculated', `The ${weekday(D.from + 43200)} before made ${n0(madeOn(D.week))}.`)] : [])],
      next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('output', null, `Did production fall on ${day(D.from + 43200)}?`, w), askable('made', null, 'And this week?', 'week')] });
    const lines = (ctx.lines || []).filter(L => L.target).map(L => B('fact', `${L.id}: ${n0(L.done)} of ${n0(L.target)}, ${pc(L.share)} of target ${per}.`));
    blocks.push(...((w === 'yesterday' ? yest() : w === 'lastweek' ? M.before != null && [B('fact', `${Pl(M.before, unit)} in the 7 days before this week${worth(M.before)}.`, '#/production')] : w === 'week' ? week() : null) || [...soFar(M), ...(week() || [])]), ...lines);
    if (!blocks.length) return out({ enough: false, blocks: [B('fact', 'No parts counted yet.')] });
    if (w === 'plan' && ctx.orders?.rows?.length) { const late = ctx.orders.rows.filter(o => o.late).length; blocks.push(B('prediction', late ? `${Pl(late, 'order')} would finish late at this pace.` : 'Every open order finishes on time at this pace.', '#/production')); }
    return out({ q: w === 'yesterday' ? 'How many parts did we make yesterday?' : w === 'week' ? 'How many parts did we make this week?' : w === 'plan' ? 'Are we on plan?' : 'How many parts have we made today?', blocks, next: [{ text: 'Open Production', href: '#/production' }],
      follow: [askable('changed'), askable('orders'), w === 'week' ? askable('downtime') : askable('made', null, 'And this week?', 'week')] });
  }
  if (id === 'orders') {
    const O = ctx.orders; if (!O?.rows?.length) return out({ enough: false, blocks: [B('fact', O?.uncounted ? 'No robot is counting parts yet, so I can\'t say when an order will finish.' : O?.done ? 'Every order entered here is finished.' : 'No orders are entered, so I can\'t say when one will finish.')], next: [{ text: 'Add an order', href: '#/production' }], follow: [askable('made')] });
    const still = O.rate != null && !(O.rate > 0);   // the line makes nothing now, so there is no pace to judge by
    const rowsO = turn.order ? O.rows.filter(o => o.name.toLowerCase() === turn.order.toLowerCase()) : O.rows, late = O.rows.filter(o => o.late), helped = late.filter(o => !o.noHours).length;   // noHours: it can't start before its date
    const line = o => `${o.name}: ${[o.end ? `finishes ${dshort(o.end)}` : still ? '' : 'no finish date at this pace', o.due ? `due ${dshort(o.due)}` : 'no due date', o.left ? `${n0(o.left)} still to make` : ''].filter(Boolean).join(', ')}.`;
    if (turn.order && !rowsO.length) return out({ q: `Will ${turn.order} be on time?`, blocks: [B('fact', `${turn.order} is finished or no longer open.`, '#/production')], follow: [askable('orders')] });
    return out({ q: turn.order ? `Will ${turn.order} be on time?` : QUESTIONS.orders, period: still ? '' : 'at the line\'s pace over the last 7 days', blocks: [turn.order ? B('prediction', `${still ? 'Nothing is being made, so it has no finish date.' : rowsO[0].late ? 'No, at this pace it finishes late.' : 'Yes, at this pace.'} ${line(rowsO[0])}`, '#/production')
      : still ? B('fact', 'No: nothing is being made, so no open order has a finish date.', '#/production')
      : B('prediction', late.length ? `${n0(late.length)} of ${pl(O.rows.length, 'open order')} would finish late at this pace.` : `Yes: ${O.rows.length === 1 ? 'the open order finishes' : `all ${n0(O.rows.length)} open orders finish`} on time at this pace.`, '#/production'),
      ...(turn.order ? [] : O.rows.slice(0, 5).map(o => B(still ? 'fact' : 'prediction', line(o)))), ...((turn.order ? rowsO[0].late && !rowsO[0].noHours : helped) && O.extraHours ? [B('recommendation', `About ${pl(Math.ceil(O.extraHours), 'extra hour')} of running would bring ${helped < late.length ? (helped === 1 ? 'one of them' : `${n0(helped)} of them`) : late.length === 1 ? 'it' : 'them'} in on time.`, '#/production')] : [])],
      next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('made'), askable('invest', null, 'What is holding the line back?')] });
  }
  if (id === 'spares') {
    const S = ctx.spares, W = (ctx.wear || []).filter(w => !asset || w.id === asset.id), moving = W.filter(w => !w.ready && w.steady === false);
    if (!S?.length && W.length && !W.some(w => w.ready)) return out({ enough: false, q: asset ? `Does ${name(asset)} need spare parts?` : QUESTIONS.spares, blocks: [B('fact', moving.length ? `I can't tell: a joint's wear only shows while the job stays the same, and ${moving.length === 1 ? `${name(rowOf(moving[0].id) || moving[0])}'s cycle time has` : 'the cycle times have'} moved by more than 10%.` : 'I can\'t tell yet: wear in a joint only shows over 4 weeks or more.')], follow: [askable('due'), askable('maintenance')] });
    if (!S?.length) return out({ blocks: [B('calculated', 'Nothing to order: no joint is on course to reach its limit.', '#/maintenance')], follow: [askable('due'), askable('maintenance')] });
    const wk = w => w < 1 ? 'under a week' : `about ${pl(Math.round(w), 'week')}`, own = asset ? S.filter(s => s.id === asset.id) : S, x = own[0];
    if (!x) return out({ q: `Does ${name(asset)} need spare parts?`, blocks: [B('calculated', `Nothing to order for ${name(asset)}: no joint on it is on course to reach its limit.`, asset.href)], follow: [askable('spares'), askable('due')] });
    return out({ subject: x.id, blocks: [...own.slice(0, 4).flatMap(s => [B('prediction', `${Name(rowOf(s.id) || { name: s.name })}: its ${low(s.joint)} joint is on course to reach its limit in ${wk(s.weeksLeft)}.`, s.href),
      ...(s.leadTimeWeeks != null ? [B('recommendation', `Order the spare ${s.urgent ? 'now' : `in ${wk(s.orderInWeeks)}`}: ${s.part}. It takes ${pl(s.leadTimeWeeks, 'week')} to arrive${s.priceEur ? ` and costs about ${eur(s.priceEur)}` : ''}.`, '#/maintenance')] : [B('recommendation', 'No delivery time is recorded for that spare. Ask the supplier, then add it under Spare parts in Settings, and I can say when to order.', '#/settings')])])], next: [{ text: 'Open Maintenance', href: '#/maintenance' }], follow: [askable('problem', x.id, `What is wrong with ${name(all.find(r => r.id === x.id) || { name: x.name })}?`), askable('due')] });
  }
  if (id === 'due') {
    const D = (asset ? [asset] : rows).filter(r => r.service && (r.service.overdue || r.service.days != null)).sort((a, b) => (a.service.overdue ? -1 : a.service.days) - (b.service.overdue ? -1 : b.service.days));
    const U = undated(asset ? [asset] : rows);
    // Hours alone, and nothing run in 14 days: there is an interval, but no pace to work a date out from.
    const idle = (asset ? [asset] : rows).filter(r => r.service?.every && r.service.days == null && !r.service.overdue && !U.includes(r));
    const still = [...groupsOf(idle, r => r.service.every)].map(([every, rs]) => B('fact', `${cap(list(rs.map(name)))}: serviced every ${n0(every)} hours, but ${rs.length === 1 ? 'it has' : 'they have'} not run in the last 14 days, so no date can be worked out.`, '#/maintenance'));
    // Counted in cycles, and no pace to date it from: what is left, robot by robot.
    still.push(...(asset ? [asset] : rows).filter(r => r.service?.says && !r.service.every && r.service.days == null && !r.service.overdue && !U.includes(r)).slice(0, 5).map(r => B('fact', `${Name(r)}: ${r.service.says}.`, r.href)));
    if (!D.length && still.length) return out({ enough: false, q: asset ? `When is the next service for ${name(asset)}?` : QUESTIONS.due, blocks: [...still, ...gaps(U)], next: [{ text: 'Open Maintenance', href: '#/maintenance' }], follow: [askable('maintenance')] });
    if (!D.length && U.length) return out({ enough: false, q: asset ? `When is the next service for ${name(asset)}?` : QUESTIONS.due, blocks: gaps(U), next: [{ text: serviceAsk(U[0].service), href: '#/settings' }], follow: [askable('maintenance')] });
    if (!D.length) return out({ enough: false, blocks: [B('fact', asset ? `No service interval is set for ${name(asset)}.` : 'No service interval is set.')], next: [{ text: 'Set the service interval', href: '#/settings' }], follow: [askable('maintenance')] });
    return out({ q: asset ? `When is the next service for ${name(asset)}?` : QUESTIONS.due, blocks: D.slice(0, 5).map(r => B('prediction', r.service.says ? `${Name(r)}: ${r.service.says}.` : r.service.overdue ? `${Name(r)}: overdue by ${pl(Math.round(Math.abs(r.service.hours)), 'running hour')}.` : `${Name(r)}: in about ${pl(r.service.days, 'day')} (${pl(Math.round(r.service.hours), 'running hour')}).`, r.href)).concat(still, gaps(U)), next: [{ text: 'Open Maintenance', href: '#/maintenance' }], follow: [askable('maintenance'), askable('spares')] });
  }
  if (id === 'power') {
    // Each arm's own total for the period, which a new robot has before its normal is known; the comparison needs that normal.
    const read = ctx.power || [], priced = read.find(p => p.eur != null && p.kwh > 0), rate = priced ? priced.eur / priced.kwh : null, total = (p, kwh) => ({ ...p, kwh, eur: rate == null ? null : kwh * rate });
    const P = [...read.map(p => rowOf(p.id)?.wh > 0 ? total(p, rowOf(p.id).wh / 1000) : p), ...rows.filter(r => r.kind === 'arm' && r.wh > 0 && !read.some(p => p.id === r.id)).map(r => total({ id: r.id, name: r.name, href: r.href }, r.wh / 1000))].filter(p => !asset || p.id === asset.id); if (!P.length) return out({ enough: false, blocks: [B('fact', asset ? `${Name(asset)} doesn't report its energy.` : 'No robot here reports its energy.')], follow: [askable('cost')] });
    const kwh = P.reduce((n, p) => n + p.kwh, 0), e = P.some(p => p.eur != null) ? P.reduce((n, p) => n + (p.eur || 0), 0) : null, up = P.filter(p => p.perPartWh && p.basePerPartWh).map(p => ({ p, d: p.perPartWh / p.basePerPartWh - 1 })).sort((a, b) => b.d - a.d)[0];
    return out({ period: per, blocks: [B('fact', `${P.length === 1 ? Name(rowOf(P[0].id) || P[0]) : `The ${n0(P.length)} robot arms`} used ${kwh.toFixed(0)} kWh${e != null ? `, about ${eur(e)} of electricity` : ''}.`), ...(P.length > 1 ? [B('fact', `${cap(list([...P].sort((a, b) => b.kwh - a.kwh).slice(0, 4).map(p => `${name(rowOf(p.id) || p)} ${p.kwh.toFixed(0)} kWh`)))}.`)] : []),
      ...(up && Math.abs(up.d) >= 0.03 ? [B('calculated', `${Name(rowOf(up.p.id) || up.p)} takes ${up.p.perPartWh.toFixed(1)} Wh for each ${up.p.unit}, ${pc(Math.abs(up.d))} ${up.d > 0 ? 'more' : 'less'} than in its first days.`, up.p.href)] : []), B('say', one ? 'That is the robot only. The machines around it need their own meter.' : 'That is the arms only. The machines around them need their own meter.')], follow: [askable('cost'), askable('unitcost')] });
  }
  if (id === 'quality') {
    const Q = ctx.quality; if (!Q || !(Q.good + Q.scrap)) return out({ enough: false, blocks: [B('fact', 'No shift has been signed off this week, so I have no count of good and scrap parts.')], next: [{ text: 'Sign off a shift', href: '#/shifts' }], follow: [askable('made'), askable('shift')] });
    return out({ period: per, blocks: [B('fact', `${(Q.good / (Q.good + Q.scrap) * 100).toFixed(1)}% good: ${n0(Q.good)} good and ${n0(Q.scrap)} scrapped.`, '#/shifts'), B('say', 'Those are your team\'s own counts from the shift sign-offs.')], next: [{ text: 'Open shift sign-off', href: '#/shifts' }], follow: [askable('shift'), askable('found')] });
  }
  if (id === 'shift') {
    const S = ctx.shift; if (!S) return out({ enough: false, blocks: [B('fact', 'No shift has finished yet.')], next: [{ text: 'Open Shifts', href: '#/shifts' }] });
    const stops = (ctx.safety || []).filter(e => e.at >= S.from && e.at < S.to).length;
    if (ctx.noShifts) return out({ q: 'How did the last shift go?', period: day(S.from), blocks: [B('fact', `No shifts are set, so I can only tell you about the day. ${one ? Name(one) : 'The site'} made ${pl(S.parts, S.unit || 'part')}.`, '#/production'), B('fact', stops ? `${Pl(stops, 'safety event')} happened that day.` : 'It had no safety stops.', '#/safety')], next: [{ text: 'Set your shifts', href: '#/settings' }], follow: [askable('first'), askable('made')] });
    return out({ q: 'How did the last shift go?', period: `${S.name ? `${S.name}, ` : ''}${dshort(S.from)}, ${clock(S.from)} to ${clock(S.to)}`, blocks: [B('fact', `${S.name ? `The ${S.name.toLowerCase()} shift` : 'The last shift'} made ${pl(S.parts, S.unit || 'part')}.`, '#/shifts'), B('fact', stops ? `${Pl(stops, 'safety event')} happened in it.` : 'It had no safety stops.', '#/safety'),
      S.good != null ? B('fact', `${S.by || 'Someone'} signed it off with ${n0(S.good)} good and ${n0(S.scrap)} scrapped.`) : B('recommendation', 'It isn\'t signed off yet. Enter the good and scrap counts so quality is right.', '#/shifts')], next: [{ text: 'Open Shifts', href: '#/shifts' }], follow: [askable('first'), askable('made')] });
  }
  if (id === 'define') {
    const m = METRIC_DEFS[turn.about], w = WORDS[turn.about]; if (!m && !w) return out({ enough: false, blocks: [B('say', 'Which word or figure do you mean? You can ask about any on the page.')], follow: [askable('define', null, 'What is OEE?', 'oee'), askable('define', null, 'What is uptime?', 'availability'), askable('define', null, 'What do Watch and Act now mean?', 'levels')] });
    if (w) return out({ q: `What does "${w.name}" mean?`, blocks: [B('say', w.text)], follow: [askable('found'), askable('reads')] });
    const nm = m.name.replace(' (shown as Uptime)', ''), label = turn.about === 'availability' ? 'Uptime' : nm; let v = null;
    if (ctx.goalActual && (!asset || asset.kind !== 'machine')) v = ctx.goalActual({ subject: asset ? `robot:${asset.id}` : 'site', metric: turn.about, per: 'week' });
    const f = v != null && Number.isFinite(v) ? fmtMetric(turn.about, v).replace(/\.0(%| |$)/, '$1') : null;
    return out({ q: asset ? `What is the ${label === 'OEE' ? label : low(label)} on ${name(asset)}?` : `What is ${label === 'OEE' ? label : low(label)}?`, period: f ? per : '', blocks: [...(f ? [B(m.basis === 'measured' ? 'fact' : m.basis === 'calculated' ? 'calculated' : 'estimate', `${label}${asset ? ` on ${name(asset)}` : one ? '' : ' across the site'} is ${f} ${per}.`)] : []), B('say', m.what), B('say', `How: ${low(m.how)}`), ...(m.not ? [B('say', m.not)] : [])],
      next: [{ text: 'See every definition', href: `#/definitions#m-${turn.about}` }], follow: turn.about === 'oee' ? [askable('define', null, 'What is uptime?', 'availability'), askable('downtime')] : [askable('define', null, 'What is OEE?', 'oee'), askable('today')] });
  }

  // ---- The questions a factory manager asks ----------------------------------------------------------------------------------------
  // Maintenance starts from the same ranked list as "first", so both name the same job. A service that is due is said once.
  if (id === 'maintenance' && ctx.issues) {
    const WAITS = { Blocked: 'waits for the next machine', Waiting: 'waits for parts' }, waits = y => WAITS[/^(?:Blocked|Waiting)/.exec(y.i.title)?.[0]];
    const L = ctx.issues.map(look), held = L.filter(waits), fix = L.filter(x => !x.service && !waits(x)), soon = new Set(L.filter(x => x.service).map(x => x.i.subject)), [x, ...rest] = fix;
    const due = rows.filter(r => r.service && (r.service.overdue || r.service.days != null)).sort((a, b) => (soon.has(b.id) - soon.has(a.id)) || (a.service.overdue ? -1 : a.service.days) - (b.service.overdue ? -1 : b.service.days)).slice(0, 3);
    return withNotes(out({ subject: x?.i.subject || null, finding: x?.g?.id || null, blocks: [...(x ? [B('recommendation', `Start with ${x.who}: ${x.what}.`, x.href), ...(x.read ? [B('fact', x.read, x.href)] : []), ...(x.g ? [B('recommendation', x.g.next, page(x.g))] : [])] : calm(`Nothing needs repair now${held.length ? '.' : ': no check is flagged.'}`)),
      ...rest.slice(0, 3).map(y => B('fact', `Then ${y.who}: ${y.what}.`, y.href)), ...(rest.length > 3 ? [B('fact', `And ${n0(rest.length - 3)} more.`, '#/findings')] : []),
      ...(held.length ? [B('fact', `Not a repair: ${list(held.slice(0, 3).map(y => `${y.who} ${waits(y)}`))}.`, held[0].href)] : []),
      ...(due.length ? [B('prediction', `Next services: ${list(due.map(r => r.service.says ? `${name(r)}: ${r.service.says}` : r.service.overdue ? `${name(r)} is overdue` : `${name(r)} in about ${pl(Math.round(r.service.days), 'day')}`))}.`, '#/maintenance')] : []), ...gaps(undated(rows))],
      next: [{ text: 'Open Maintenance', href: '#/maintenance' }], follow: [askable('due'), askable('spares'), askable('found')] }), ctx, x?.i.subject || null);
  }
  // A short briefing: what was made, who is working, what needs someone, the orders and a repair that held.
  if (id === 'today' && (ctx.made?.today || ctx.issues)) {
    const I = (ctx.issues || []).map(look), x = I[0], O = ctx.orders?.rows || [], late = O.filter(o => o.late).length, bots = rows.filter(r => r.kind !== 'machine'), on = bots.filter(r => r.status === 'Working').length;
    const won = (F || []).filter(f => f.state === 'fixed' && f.value.verified?.parts > 0 && f.steps.done).sort((a, b) => b.steps.done.at - a.steps.done.at)[0];
    return out({ period: ctx.now ? `up to ${clock(ctx.now)}` : '', subject: x?.i.subject || null, finding: x?.g?.id || null, blocks: [...(ctx.made?.today ? soFar(ctx.made) : []),
      ...(bots.length ? [B('fact', one ? one.notNow || `${Name(one)} is ${low(one.status || 'Offline')}.` : on === bots.length ? `All ${n0(bots.length)} robots are working.` : `${n0(on)} of ${pl(bots.length, 'robot')} ${on === 1 ? 'is' : 'are'} working.`, '#/fleet')] : []),
      ...(ctx.issues ? x ? [B('recommendation', `${Pl(I.length, 'thing')} ${I.length === 1 ? 'needs' : 'need'} someone. Start with ${x.who}: ${x.what}.`, x.href)] : calm('Nothing on the floor needs anyone.') : []),
      ...(O.length ? [B('prediction', late ? `${n0(late)} of ${pl(O.length, 'open order')} would finish late at this pace.` : `${O.length === 1 ? 'The open order finishes' : `All ${n0(O.length)} open orders finish`} on time at this pace.`, '#/production')] : []),
      ...(won ? [B('calculated', `The repair on ${name(rowOf(won.subject) || { name: won.name })} has held, and gave back about ${pl(won.value.verified.parts, 'part')}${won.value.verified.eur ? ` (${eur(won.value.verified.eur)})` : ''} so far.`, page(won))] : [])],
      next: [{ text: 'Open Overview', href: '#/overview' }], follow: [askable('first'), askable(O.length ? 'orders' : 'changed'), askable('found')] });
  }
  // Unusual days: one bad day for most of the floor is told once, and a robot's drop in working time is not told again as
  // fewer parts from the same days.
  if (id === 'unusual' && ctx.anom?.list?.length) {
    const L = ctx.anom.list, util = L.filter(a => a.metric === 'util'), A = noEcho(L);
    const bots = rows.filter(r => r.kind !== 'machine').length, same = util.map(a => util.filter(b => overlap(a, b))).sort((p, q) => q.length - p.length)[0] || [], whole = same.length >= 3 && same.length >= bots * 0.6, at = t => day(t + DAY / 2), N = a => rowOf(a.asset.id) || a.asset;
    const rest = whole ? A.filter(a => !same.includes(a)) : A, top = rest[0], k = whole ? 3 : 4;
    return out({ period: per, subject: top?.asset.id || null, blocks: [...(whole ? [B('calculated', `On ${at(same[0].day)} ${same.length === bots ? `all ${n0(bots)} robots` : `${n0(same.length)} of ${n0(bots)} robots`} worked less of their planned time than usual: ${list(same.slice(0, 4).map(a => `${name(N(a))} ${pc(a.observed)} against ${pc(a.expected)}`))}.`, '#/intelligence'),
        B('recommendation', 'When most of the robots drop on one day, look outside them: the material, the people or the line.')] : []),
      ...rest.slice(0, k).map(a => B('calculated', `${Name(N(a))} ${oddly(a, N(a).kind === 'arm')}, ${a.days > 1 ? `${n0(a.days)} days in a row from ${at(a.from)}` : `on ${at(a.day)}`}.`, N(a).href)), ...(rest.length > k ? [B('fact', `And ${n0(rest.length - k)} more.`, '#/intelligence')] : []), ...(top ? [B('recommendation', `For ${name(N(top))}: ${low(top.means.replace(/^[^:]*:\s*/, ''))}`, N(top).href)] : [])],
      next: [{ text: 'See every one on Intelligence', href: '#/intelligence' }], follow: [askable('first'), askable('found'), askable('changed')] });
  }
  // This week against last week, counted in finished parts. A unit in the split by robot is one cycle or task.
  const M7 = ctx.made?.week != null && ctx.made.before > 0 ? ctx.made : null, d7 = M7 ? M7.week - M7.before : 0, u7 = M7?.unit || 'part';
  if (id === 'changed' && M7) { const a = ask('changed', ctx), moved = a.enough && a.blocks.length > 1;
    return out({ period: 'this week against the week before', chart: a.chart, blocks: [B('fact', `${Pl(M7.week, u7)} in the last 7 days, ${Math.abs(d7 / M7.before) < 0.005 ? 'level with' : `${pc(Math.abs(d7 / M7.before))} ${d7 > 0 ? 'more' : 'fewer'} than`} the 7 days before (${n0(M7.before)}).`, '#/production'),
      ...(!moved ? [] : one ? a.blocks.slice(1).map(b => ({ ...b, text: one.kind === 'arm' ? b.text.replace(/ units\.$/, ' cycles.') : b.text })) : [B('say', 'Robot by robot, a unit is one cycle or task, so a part that passes through two robots counts twice.'), ...a.blocks])], next: a.next, follow: [askable('output'), askable('downtime'), askable('orders')] }); }
  if (id === 'output' && turn.about && asset?.kind === 'machine') return answer({ ...turn, id: 'problem', about: null }, ctx);
  if (id === 'output' && turn.about && ctx.feeds?.length) { const a = oneDay(); if (a) return a; }
  // One day: whether it was down on the same day a week earlier or the working day before it, on what, when, and what was said.
  function oneDay() {
    const M = ctx.made, feed = ctx.feeds.find(f => f.asset.id === (asset?.id || M?.id)) || (asset ? null : ctx.feeds.filter(f => f.asset.kind === 'arm').at(-1) || ctx.feeds.at(-1)), at = dayNamed(turn.about, ctx.now, tz), D = feed && at != null && dayBeside([feed], at, { now: ctx.now, tz }); if (!D) return null;
    const r = rowOf(feed.asset.id) || feed.asset, nm = name(r), arm = r.kind === 'arm', unit = asset ? arm ? 'cycle' : 'task' : M?.unit || 'part', made = d => d ? feed.hours.reduce((n, h) => h.t >= d.from && h.t < d.to ? n + h.units : n, 0) : null, noon = d => d.from + 43200, date = day(noon(D)), wd = d => weekday(noon(d));
    const today = turn.about === 'today', onDay = ['today', 'yesterday'].includes(turn.about) ? turn.about : `on ${date}`, what = asset ? Name(r) : 'Production', q = asset ? `Why did ${nm} make less ${onDay}?` : today ? 'Why is production down today?' : `Why did production fall ${onDay}?`, home = asset ? { text: `Open ${nm}`, href: r.href } : { text: 'Open Production', href: '#/production' };
    const cur = made(D), wk = made(D.week), pv = made(D.prev), href = asset ? r.href : '#/production', less = askable('output', asset?.id || null, asset ? `Did ${nm} make less this week?` : null), base3 = [askable('downtime', asset?.id || null, asset ? `What causes ${nm}'s lost time?` : 'What causes our lost time?', 'cause'), ...(asset ? [askable('problem', asset.id, `What is wrong with ${nm}?`)] : [less, askable('made', null, 'And this week?', 'week')])];
    if (feed.hours[0].t >= D.to) return out({ q, enough: false, blocks: [B('fact', `I have no hours for ${date}: they start on ${day(feed.hours[0].t)}.`)], next: [home], follow: base3 });
    if (!D.planned) { const p = D.prev && [B('fact', `The last working day before it was ${day(noon(D.prev))}: ${pl(pv, unit)}.`, href)], pd = D.prev && dated(noon(D.prev));
      return out({ q, blocks: [B('fact', today ? 'Nothing is planned yet today.' : cur ? `Nothing was planned on ${date}, yet ${pl(cur, unit)} ${cur === 1 ? 'was' : 'were'} made.` : `Nothing was planned on ${date}, and nothing was made.`, href), ...(p || [])], next: [home], follow: [...(p ? [askable('output', asset?.id || null, asset ? `Did ${nm} make less on ${day(noon(D.prev))}?` : `Did production fall on ${day(noon(D.prev))}?`, pd)] : []), ...base3] }); }
    if (!D.read) return out({ q, enough: false, blocks: [unheard(nm, D, today)], next: [{ text: 'Open Connections', href: '#/connections' }, home], follow: base3 });
    // The two days beside it, in words; the one it fell against comes first.
    const near = D.prev && dayBeside([feed], D.prev.from + 43200, { now: ctx.now, tz }), next1 = near && D.from - D.prev.from < 1.6 * DAY, W1 = D.week && { d: D.week, v: wk, w: today ? `the same time last ${wd(D.week)}` : `the ${wd(D.week)} before`, by: today ? 'by ' : '' }, P1 = D.prev && { d: D.prev, v: pv, w: today && next1 ? 'yesterday' : wd(D.prev), by: '' };
    const down = x => x && x.v > 0 && cur < x.v * 0.97, base = down(W1) ? W1 : down(P1) ? P1 : null, count = `${n0(cur)} ${cur === 1 ? unit : `${unit}s`}${today ? ' so far' : turn.about === 'yesterday' ? ` on ${date}` : ''}`, level = x => x.v > 0 ? Math.abs(cur - x.v) / x.v < 0.005 : !cur;
    const say1 = (x, share) => level(x) ? `level with ${x.w}` : `${n0(Math.abs(cur - x.v))} ${cur > x.v ? 'more' : 'fewer'}${share && x.v ? ` (${pc(Math.abs(cur - x.v) / x.v)})` : ''} than ${x.by}${x.w}`, other = base === W1 ? P1 : W1, two = [W1, P1].filter(Boolean);
    const beside = !two.length ? '' : base ? `${say1(base, true)}${other ? `${cur > other.v && !level(other) ? ', though' : ' and'} ${say1(other)}` : ''}` : two.length === 2 && two.every(level) ? `level with ${two[0].w} and ${two[1].w}` : two.map(x => say1(x)).join(' and ');
    const days = daysTo(feed, D, 7, tz), chart = days.length > 1 ? { unit: `${unit}s`, rows: days.map(d => ({ label: d === D && today ? 'Today so far' : dshort(noon(d)), value: Math.round(made(d)) })) } : undefined;
    if (!two.length) return out({ q, blocks: [B('fact', `${n0(cur)} ${unit}s ${today ? 'so far today' : `on ${date}`}.`, href), B('say', 'There is no earlier day to compare it with yet.')], next: [home], follow: base3 });
    const others = asset ? [] : whatChanged(ctx.feeds.filter(f => f !== feed), D, (base || two[0]).d).byAsset.filter(x => x.before > 0 && -x.diff >= x.before * (base ? 0.05 : 0.1)).sort((a, b) => a.diff - b.diff), than = (base || two[0]).w, tasks = x => x.asset.kind === 'arm' ? 'cycles' : 'tasks';
    // Nothing to explain: point at the last day that was well under the others, if there was one.
    const usual = days.slice(0, -1).map(made).sort((a, b) => a - b), mid = usual[Math.floor(usual.length / 2)], weak = !base && !today && usual.length >= 3 ? days.slice(0, -1).reverse().find(d => made(d) < mid * 0.8) : null;
    if (!base) return out({ q, blocks: [B('calculated', `${what} ${today ? 'isn\'t down today' : `didn't ${asset ? 'make less' : 'fall'} ${onDay}`}: ${count}, ${beside}.`, href), ...others.slice(0, 1).map(x => B('calculated', `${Name(x.asset)} did make less: ${n0(x.now)} ${tasks(x)}, ${n0(-x.diff)} fewer than ${than}.`, x.asset.href)), ...(weak ? [B('calculated', `The last day well down on the others was ${day(noon(weak))}: ${pl(Math.round(made(weak)), unit)}.`, href)] : [])], chart, next: [home], follow: [...(others[0] ? [askable('output', others[0].asset.id, `Why did ${name(others[0].asset)} make less ${onDay}?`, turn.about)] : []), ...(weak ? [askable('output', asset?.id || null, asset ? `Why did ${nm} make less on ${day(noon(weak))}?` : `Why did production fall on ${day(noon(weak))}?`, dated(noon(weak)))] : []), ...base3].slice(0, 3), subject: asset?.id || others[0]?.asset.id || null });
    // What the fall came with: the change in this robot's own hours, split exactly by cause (explain.mjs).
    const S = splitAsset(feed.hours, D, base.d), fall = base.v - cur, part = [...Object.entries(S.parts)].filter(([, v]) => v < -0.5).sort((a, b) => a[1] - b[1]), none = m => m < 3 ? 'none' : hh(m), sec = x => x.units ? Math.round(x.work * 60 / x.units) : 0;
    const PHRASE = { planned: () => `fewer planned hours${asset ? '' : ` at ${nm}`}: ${hh(S.now.planned)}, against ${hh(S.before.planned)}`, speed: () => `${nm} running slower: ${sec(S.now)} seconds a ${unit}, against ${sec(S.before)}`, wait: () => arm ? `time when ${nm} was not running its program: ${hrs(S.now.wait)}, against ${none(S.before.wait)}` : `${nm} waiting for work: ${hrs(S.now.wait)}, against ${none(S.before.wait)}`,
      other: () => `time when ${nm} was switched off: ${hrs(S.now.other)}, against ${none(S.before.other)}`, fault: () => `faults on ${nm}: ${hrs(S.now.fault)}, against ${none(S.before.fault)}`, charge: () => `${nm} charging: ${hrs(S.now.charge)}, against ${none(S.before.charge)}`, maint: () => `upkeep on ${nm}: ${hrs(S.now.maint)}, against ${none(S.before.maint)}`,
      unread: () => `hours with no readings from ${nm}: ${hrs(S.now.unread)}, against ${none(S.before.unread)}` };
    const [k1, v1] = part[0] || [], s1 = Math.min(1, -v1 / fall), k2 = part[1]?.[0], s2 = k2 ? -part[1][1] / fall : 0, cause = !k1 ? [] : [B('calculated', `${s1 >= 0.97 ? 'All of it' : `${s1 > 0.5 ? 'Most of it' : 'The largest part'}, ${n0(-v1)} of ${n0(fall)} ${unit}s,`} came from ${PHRASE[k1]()}.${k1 === 'unread' ? ' What was made then is not known.' : ''}`, r.href), ...(s1 < 0.97 && s2 >= 0.1 ? [B('calculated', `${s1 + s2 >= 0.97 ? 'The rest came from' : 'After that:'} ${PHRASE[k2]().replace(`${nm} running slower`, 'running slower')}.`)] : [])];
    const stopped = ['wait', 'other', 'fault'].includes(k1), gone = S.now.planned - S.now.unread - S.now.work, spell = stopped && gone < S.now.planned * 0.95 ? worstSpell(feed, D) : null, times = spell && `between ${clock(spell.from)} and ${clock(spell.to)}`;
    const when = !stopped || gone >= S.now.planned * 0.95 || D.planned < 180 ? [] : [B('calculated', spell ? `${spell.share >= 0.97 ? 'All' : spell.share >= 0.9 ? 'Nearly all' : 'Most'} of that was ${times}.` : `It was spread over the day${today ? ' so far' : ''}, not one long stop.`)];
    const said = arm && k1 === 'wait' ? (ctx.downOf?.(r.id, D.from, D.to)?.rows || []).filter(x => x.kind === 'reason' && x.seconds >= 60).sort((a, b) => b.seconds - a.seconds) : null, reasons = !said ? [] : said.length ? [B('fact', `The reason${said.length > 1 ? 's' : ''} given at the cell: ${list(said.slice(0, 3).map(x => `${AT_CELL[x.label] || low(x.label)} (${hrs(x.seconds / 60)})`))}.`, `#/why/${encodeURIComponent(r.id)}`)] : [B('fact', 'Nobody gave a reason at the cell, so I can see that it stopped but not why.')];
    const st = (ctx.stopsOf?.(r.id) || []).filter(x => x.at >= D.from && x.at < D.to && !/program/i.test(x.kind)), secs = st.reduce((n, x) => n + (x.seconds || 0), 0), stops = st.length ? [B('fact', `${Name(r)} had ${st.length === 1 ? 'one safety stop' : `${n0(st.length)} safety stops`} ${today ? 'today' : 'that day'}${secs ? `, ${secs < 120 ? `${n0(secs)} seconds` : pl(Math.round(secs / 60), 'minute')}${st.length > 1 ? ' in all' : ''}` : ''}.`, '#/safety')] : [];
    const A = new Map(); if (stopped) for (const x of ctx.alarmsIn?.(D.from, D.to) || []) { const a = A.get(x.id) || { id: x.id, n: 0, min: 0, by: new Map() }; a.n++; a.min += x.min || 0; a.by.set(x.what, (a.by.get(x.what) || 0) + 1); A.set(x.id, a); }
    const loud = [...A.values()].filter(a => a.min >= Math.max(15, gone * 0.2)).sort((a, b) => b.min - a.min)[0], what1 = loud && [...loud.by].sort((a, b) => b[1] - a[1])[0], m1 = loud && (rowOf(loud.id) || { name: loud.id }), alarm = loud ? [B('fact', `${Name(m1)} stopped ${loud.n === 1 ? 'once' : loud.n === 2 ? 'twice' : `${n0(loud.n)} times`} ${today ? 'today' : 'that day'}${what1[1] === loud.n ? ' on' : ', most often on'} "${what1[0]}", ${Math.round(loud.min)} minutes${loud.n > 1 ? ' in all' : ''}.`, m1.href)] : [];
    const f = F?.find(x => x.open && x.subject === r.id && x.found < D.to), p1 = !asset && M?.eurPerPart > 0 ? M.eurPerPart : 0;
    return out({ q, subject: r.id, finding: f?.id || null, blocks: [B('calculated', `${what} ${today ? 'is down today' : `${asset ? 'made less' : 'fell'} ${onDay}`}: ${count}, ${beside}.`, href), ...cause, ...when, ...reasons, ...alarm, ...stops,
      ...(f ? [B('fact', `Already open on ${nm} ${today ? 'today' : 'that day'}: ${low(f.title)}.`, page(f))] : []), ...(others.length ? [B('calculated', others.length === 1 ? `${Name(others[0].asset)} made less too: ${n0(others[0].now)} ${tasks(others[0])}, ${n0(-others[0].diff)} fewer than ${than}.` : `${cap(list(others.slice(0, 2).map(x => name(x.asset))))} made less too: ${n0(-others[0].diff)} and ${n0(-others[1].diff)} fewer than ${than}.`, others[0].asset.href)] : []),
      ...(p1 ? [B('estimate', `At €${p1.toLocaleString('en-IE', { minimumFractionDigits: p1 % 1 ? 2 : 0, maximumFractionDigits: 2 })} a part, that is about ${eur(fall * p1)} less.`)] : []),
      ...(said && !said.length ? [B('recommendation', `Ask who was there what happened${times ? ` ${times}` : ''}, and give the reason at the cell.`, `#/why/${encodeURIComponent(r.id)}`)] : [])],
      chart, next: [home, ...(said && !said.length ? [{ text: 'Give the reason at the cell', href: `#/why/${encodeURIComponent(r.id)}` }] : [])], follow: base3 });
  }
  if (id === 'output' && M7 && !(ctx.lines || []).some(L => L.target)) {
    const fell = one ? null : (ctx.changed?.byAsset || []).filter(a => a.diff <= -1).sort((a, b) => a.diff - b.diff)[0], r = fell && (rowOf(fell.asset.id) || fell.asset), f = fell && F?.find(x => x.open && x.subject === fell.asset.id);
    return out({ period: 'this week against the week before', subject: r?.id || null, finding: f?.id || null, blocks: [B('fact', d7 >= 0 ? `Output isn't down: ${pl(M7.week, u7)} in the last 7 days, ${d7 < 1 ? 'the same as' : `${n0(d7)} more than`} the 7 days before.` : `Output is down ${pc(-d7 / M7.before)}: ${pl(M7.week, u7)} in the last 7 days, ${n0(-d7)} fewer than the 7 days before.`, '#/production'),
      ...(r ? [B('calculated', `${Name(r)} fell the most: ${n0(-fell.diff)} fewer ${r.kind === 'arm' ? 'cycles' : 'tasks'} than the week before.`, r.href)] : []), ...(f ? [B('fact', `Open on ${name(r)}: ${low(f.title)}.`, page(f)), B('recommendation', f.next, page(f))] : []), B('recommendation', 'Add a line target in Settings, to see when output is short of what you need.', '#/settings')],
      next: [{ text: 'Add a line target in Settings', href: '#/settings' }], follow: [askable('downtime'), askable('target'), askable('changed')] });
  }
  if (id === 'cost') { const a = ask('cost', ctx), lost = [...(ctx.econ?.per || [])].filter(x => x.lostMin > 0).sort((p, q) => q.lostMin - p.lostMin)[0];
    return { ...a, subject: null, finding: null, blocks: [...a.blocks, ...(a.enough && lost ? [B('calculated', one ? `It lost ${(lost.lostMin / 60).toFixed(1)} hours to faults and waiting ${per}.` : `${Name(lost.row)} lost the most time to faults and waiting: ${(lost.lostMin / 60).toFixed(1)} hours ${per}.`, lost.row.href)] : []), ...(a.enough && machines.length ? [B('say', 'Those are the robots. No costs are recorded for the machines beside them.')] : [])], follow: [askable('unitcost'), askable('weakest'), askable('improve')] }; }
  // The robot with the least spare time. On one line it sets the pace for the others; in separate cells (line.mjs) only its own.
  const neck = ctx.neck ? all.find(r => r.name === ctx.neck.station) || null : null, paces = ctx.neck?.one === false ? 'has the least spare time' : 'sets the pace';
  if (id === 'target') {
    const T = ctx.made?.today, O = ctx.orders, u = ctx.made?.unit || 'part', x = (ctx.issues || []).map(look)[0], L = (ctx.lines || []).filter(l => l.target), ends = T?.last != null && T.lastDay > T.last ? T.parts + T.lastDay - T.last : null;
    const own = neck && (ctx.issues || []).map(look).find(y => y.i.subject === neck.id && !y.service);   // what is open on the robot that sets the pace
    const blocks = [...(T ? soFar(ctx.made) : []), ...(ends ? [B('prediction', `If the rest of the day goes like last ${T.day || 'week'}, today ends at about ${pl(ends, u)}.`, '#/production')] : []),
      ...(O?.need > 0 && O.rate > 0 ? [B('calculated', `The open orders need about ${pl(Math.ceil(O.need), u)} an hour to go out on time${O.tight ? `, because of ${O.tight}` : ''}. The line makes about ${n0(O.rate)}, so it is ${O.need > O.rate * 1.02 ? 'behind' : 'on pace'}.`, '#/production')] : []),
      ...L.filter(l => l.done < l.target * 0.95).slice(0, 3).map(l => B('fact', `${l.id} made ${n0(l.done)} of ${n0(l.target)} units ${per}, ${pc(l.done / l.target)} of its target.`, '#/production')),
      ...(L.length && L.every(l => l.done >= l.target * 0.95) ? [B('fact', `${L.length === 1 ? `${L[0].id} is` : `All ${n0(L.length)} lines are`} within 5% of target ${per}.`, '#/production')] : []),
      ...(neck ? [B('calculated', `${Name(neck)} ${paces}: it is busy ${pc(ctx.neck.busyShare)} of its time${one ? '' : `, more than any other robot${bots.some(r => r.kind !== 'arm') ? ' arm' : ''}`}${own && own.i !== x?.i ? `, and ${own.what}` : ''}.`, neck.href)] : []), ...(x ? [B('recommendation', `Look at ${x.who} first: ${x.what}.`, x.href), ...(x.g ? [B('recommendation', x.g.next, page(x.g))] : [])] : [])];
    if (!blocks.length) return out({ enough: false, blocks: [B('fact', 'No parts are counted yet, so I can\'t measure today against a target.')], follow: [askable('fleet'), askable('first')] });
    return out({ period: ctx.now ? `up to ${clock(ctx.now)}` : '', subject: x?.i.subject || null, finding: x?.g?.id || null, blocks: [...blocks, ...(L.length ? [] : [B('say', O?.rows?.length ? 'No daily target is set here, so I measure against what the open orders need.' : 'No target is set here. Add a line target in Settings and I can measure against it.')])], next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('orders'), askable('first'), askable('tomorrow')] });
  }
  if (id === 'tomorrow') {
    const O = ctx.orders, N = O?.next; if (O?.uncounted) return out({ enough: false, blocks: [B('fact', 'No robot is counting parts yet, so I can\'t plan the orders.')], follow: [askable('orders'), askable('fleet')] });
    if (!O?.rows?.length) return out({ enough: false, blocks: [B('fact', 'No orders are entered, so I can\'t say what is needed next.')], next: [{ text: 'Add an order', href: '#/production' }], follow: [askable('made'), askable('first')] });
    if (!N?.rows?.length) return out({ enough: false, blocks: [B('fact', 'I have no running hours to plan the next working day from.')], follow: [askable('orders'), askable('fleet')] });
    return out({ period: 'at the line\'s pace over the last 7 days', blocks: [B('prediction', `On ${day(N.at)}: ${N.rows.map(o => `${n0(o.parts)} ${o.name}`).join(', then ')}.`, '#/production'), ...N.rows.map(o => B('prediction', `${o.name}: ${o.due ? `due ${dshort(o.due)}` : 'no due date'}, ${o.end ? `finishes ${dshort(o.end)}` : 'does not fit the next three weeks'}${o.late ? ', which is late at this pace' : ''}.`)),
      B('say', 'I put the order already started first, then the earliest due date.'), B('recommendation', 'I don\'t know your material or your changeover times, so check both before you fix the plan.')], next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('orders'), askable('materials'), askable('allocate')] });
  }
  if (id === 'records') { const [what, where, open, href] = PAGE[turn.about] || PAGE.hold, keeps = ctx.site?.keeps;
    return out({ enough: false, blocks: keeps ? [B('say', `I don't read ${what} yet, so I can't answer that myself.`), B('say', where, href)] : [B('say', 'I can\'t tell: that isn\'t recorded in Halberd for this site yet.')], ...(keeps && { next: [{ text: open, href }] }), follow: [askable('first'), askable('orders'), askable('help')] }); }
  if (id === 'materials') { const R = (ctx.orders?.rows || []).filter(o => o.left > 0);
    return out({ enough: false, blocks: [ctx.site?.keeps ? B('fact', 'I don\'t read the stock records yet. The Stock page shows what you have, what runs short and what to order.', '#/stock') : B('fact', 'I can\'t tell: no material or stock is recorded in Halberd.'), ...(R.length ? [B('fact', `Still to make: ${list(R.slice(0, 4).map(o => `${n0(o.left)} ${o.name}`))}.`, '#/production')] : []), ...(ctx.site?.keeps ? [] : [B('say', 'To answer it I would need what each part is made from, what you have in stock and what is on order.')]), B('say', 'The only parts I follow are the robots\' own spares.')], ...(ctx.site?.keeps && { next: [{ text: 'Open Stock', href: '#/stock' }] }), follow: [askable('orders'), askable('spares'), askable('tomorrow')] }); }
  // The robot to help first is the one another robot would go beside. Who has time to spare: idle for more than a fifth of its
  // plan. Work only moves between robots of one kind, and never onto one that needs a look.
  const aid = one ? { x: null, line: null } : helpFirst(ctx), weak = (aid.x && rowOf(aid.x.row.id)) || neck, weakIs = aid.line ? `sets the pace of ${aid.line.id}` : weak?.id === neck?.id ? paces : 'has the least spare time';
  const idle = r => (r.idle || 0) / r.sched, spareTime = () => {
    const bots = rows.filter(r => r.kind !== 'machine' && r.sched > 0 && !isNew(r, ctx.now)), bad = new Set((ctx.issues || []).filter(i => i.sev === 'crit').map(i => i.subject)), poorly = r => r.level === 'act' || bad.has(r.id);
    const spare = bots.filter(r => idle(r) > 0.2 && r.id !== weak?.id).sort((a, b) => idle(b) - idle(a)), free = spare.filter(r => !poorly(r)).slice(0, 4);
    return { bots, spare, free, to: weak && free.find(r => r.kind === weak.kind), sick: spare.filter(poorly).slice(0, 2).map(r => ({ r, x: (ctx.issues || []).map(look).find(y => y.i.subject === r.id && !y.service) })) };
  };
  if (id === 'underused') {
    const { bots, free, to } = spareTime(), W = r => r.availability ?? r.work / r.sched, hrs = r => pl(Math.round((r.idle || 0) / 60), 'hour'), low = bots.filter(r => idle(r) > 0.2).sort((a, b) => W(a) - W(b)), solo = asset || one;
    const ran = asset?.kind === 'machine' ? [asset] : machines.filter(m => m.ran != null).sort((a, b) => a.ran - b.ran), on = m => `${Name(m)} ran ${pc(m.ran)} of the time it was on.`;
    if (asset?.kind === 'machine') return out({ enough: asset.ran != null, q: `Is ${name(asset)} under-used?`, period: per, blocks: [B(asset.ran != null ? 'calculated' : 'fact', asset.ran != null ? on(asset) : `${Name(asset)} has no running time to judge by yet.`, asset.href)], next: [{ text: `Open ${name(asset)}`, href: asset.href }], follow: [askable('underused'), askable('problem', asset.id, `What is wrong with ${name(asset)}?`)] });
    const R = solo ? bots.filter(r => r.id === solo.id) : bots; if (!R.length) return out({ enough: false, q: solo ? `Is ${name(solo)} under-used?` : QUESTIONS.underused, blocks: [B('fact', `${solo ? Name(solo) : 'No robot'} has ${solo ? 'no' : ''} planned hours yet, so I can't say how well ${solo ? 'it is' : 'they are'} used.`.replace(/ {2,}/g, ' '))], follow: [askable('fleet')] });
    // Every hour of the week, where that is more than the hours planned: the room another shift would use.
    const week = R.map(r => r.utilisation).filter(v => v != null), top = Math.max(0, ...week), night = week.length === R.length && top < 0.9 && R.every(r => r.utilisation < W(r) - 0.05);
    const nights = night ? [B('calculated', solo ? `Counting nights and weekends, it ran for ${pc(top)} of the week. Another shift would use that time, if there is work for it.` : `Counting nights and weekends, no robot ran for more than ${pc(top)} of the week. Another shift would use that time, if there is work for it.`, '#/fleet')] : [];
    if (solo) { const r = R[0], is = idle(r) > 0.2, x = is && asset && free.includes(r);
      return out({ q: `Is ${name(r)} under-used?`, period: per, subject: r.id, blocks: [B('calculated', `${is ? 'Yes' : 'No'}. ${Name(r)} worked ${pc(W(r))} of its planned time and stood idle for ${hrs(r)} of it.`, r.href), ...nights, ...(is ? [B('recommendation', x && to?.id === r.id ? `Try moving some work from ${name(weak)} to it.` : 'Give it a second job in those hours, or a longer run of this one.', r.href)] : [])],
        next: [{ text: `Open ${name(r)}`, href: r.href }], follow: [...(one ? [] : [askable('underused')]), askable('downtime'), askable('invest')] }); }
    const others = bots.filter(r => !low.includes(r)).map(r => Math.round(W(r) * 100)).sort((a, b) => a - b), most = [...bots].sort((a, b) => idle(b) - idle(a))[0];
    return out({ period: per, subject: low.length === 1 ? low[0].id : null, blocks: [
      low.length === 1 ? B('calculated', `${Name(low[0])} is under-used: it worked ${pc(W(low[0]))} of its planned time and stood idle for ${hrs(low[0])} of it.`, low[0].href)
        : low.length ? B('calculated', `${Pl(low.length, 'robot')} are under-used: ${low.length === 2 ? `${name(low[0])} worked ${pc(W(low[0]))} of its planned time and stood idle for ${hrs(low[0])}, and ${name(low[1])} ${pc(W(low[1]))} and ${hrs(low[1])}`
          : list([`${name(low[0])} worked ${pc(W(low[0]))} of its planned time`, ...low.slice(1, 3).map(r => `${name(r)} ${pc(W(r))}`), ...(low.length > 3 ? [`${n0(low.length - 3)} more are in the chart`] : [])])}.`, low[0].href)
          : B('calculated', `No robot is under-used. ${Name(most)} has the most room: it stood idle for ${pc(idle(most))} of its planned time, ${hrs(most)}.`, most.href),
      ...(low.length && others.length ? [B('calculated', `The others worked ${others[0] === others.at(-1) ? `${others[0]}%` : `${others[0]}% to ${others.at(-1)}%`} of theirs.`)] : []),
      ...(ran.length ? [B('calculated', ran.length === 1 ? on(ran[0]) : `Of the machines, ${on(ran[0]).replace(/^The /, 'the ').replace(' ran ', ' ran the least: ')}`, ran[0].href)] : []), ...nights,
      ...(to ? [B('recommendation', `Try moving some work from ${name(weak)} to ${name(to)}.`, to.href)] : free.length ? [B('recommendation', weak ? `None of the robots with spare time does the same kind of work as ${name(weak)}, which ${weakIs}. Look for work that waits elsewhere.` : `Give ${name(free[0])} work that waits elsewhere.`, free[0].href)] : [])],
      chart: { unit: '% of planned time', rows: [...bots].sort((a, b) => W(a) - W(b)).slice(0, 8).map(r => ({ label: r.name, value: Math.round(W(r) * 100), href: r.href })) }, next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('allocate'), askable('downtime', null, 'What causes our lost time?', 'cause'), askable('invest')] });
  }
  if (id === 'allocate') {
    const { bots, free, sick, to } = spareTime(); if (!bots.length) return out({ enough: false, blocks: [B('fact', 'No robot has planned hours yet, so I can\'t see its spare time.')], follow: [askable('fleet')] });
    return out({ period: per, blocks: [...(weak ? [B('calculated', `Help would show first at ${name(weak)}: it ${weakIs}${aid.line ? ', which is short of its target' : weak.id === neck?.id ? `, busy ${pc(ctx.neck.busyShare)} of its time` : `: it used ${pc(aid.x.util)} of its planned time`}.`, weak.href)] : []),
      free.length ? B('calculated', `Spare time: ${list(free.map(r => `${name(r)} ${n0(r.idle / 60)} hours (${pc(idle(r))} of its plan)`))}.`, '#/fleet') : B('calculated', one ? `${Name(one)} has little spare time: it is idle for ${pc(idle(one))} of its planned hours.` : 'No healthy robot has much spare time: each is idle for less than a fifth of its planned hours.', '#/fleet'),
      ...sick.map(({ r, x }) => B('fact', `${Name(r)} has spare time, but look at it first${x ? `: ${x.what}` : ''}.`, x?.href || r.href)),
      ...(to ? [B('recommendation', `Try moving some work from ${name(weak)} to ${name(to)}.`, to.href)] : weak && free.length ? [B('recommendation', `None of those does the same kind of work as ${name(weak)}, so help there means a faster cycle or another robot.`, '#/line')] : free.length ? [B('recommendation', one ? 'Give it a second job in those hours, or a longer run of this one.' : `Start with ${name(free[0])}: give it work that waits elsewhere.`, free[0].href)] : []),
      ...(free.length ? [B('say', bots.some(r => r.kind === 'arm') ? 'Someone has to check the reach, the gripper and the guarding before a robot takes on another job.' : 'Someone has to check that the job suits the robot and is safe before it takes on another one.')] : [])], next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('invest'), askable('tomorrow'), askable('improve')] });
  }
  // What one more robot would do. On one line: what the simulation adds to what the line was counted making. In separate cells:
  // the job beside it, if there is work for two. On a line that misses its target: how much of the gap it would have to fill.
  if (id === 'invest' && turn.about === 'effect') {
    const E = ctx.econ?.per || [], cell = asset?.kind === 'machine' ? bots.find(r => r.kind === 'arm' && shortName(asset.name) !== asset.name && shortName(r.name) === shortName(asset.name)) : asset;
    const to = cell ? null : helpFirst(ctx), L = to?.line?.done > 0 ? to.line : null, r = cell || to.x?.row, x = r && E.find(v => v.row.id === r.id), beside = r?.kind === 'arm' ? 'beside' : 'like';
    if (x) {
      const P = !L && ctx.line?.profiles.some(p => p.name === r.name) ? ctx.line : null, each = ctx.made?.eurPerPart > 0 ? ctx.made.eurPerPart : null, w = P && second(P, r.name, each), none = v => v.share < 0.005;
      const u = w ? w.unit : r.kind !== 'arm' ? 'task' : ctx.made?.id === r.id ? 'part' : 'cycle', now = w ? w.before : u === 'part' ? ctx.made.week : r.done || 0, worth = w ? w.eurPerWeek : u === 'part' && each ? now * each : null;
      const lost = ctx.feeds && ctx.now ? lostTime(ctx.feeds.filter(f => f.asset.id === r.id), { from: ctx.now - 7 * DAY, to: ctx.now }, null, ctx.downOf).now : 0, room = !P?.one && r.sched > 0 && idle(r) > 0.2;
      const costs = `A robot like it costs about ${eur(x.capital)} with installation`, back = `${costs}. As busy as ${name(r)}, it would ${x.payback ? `pay for itself in about ${yrs(x.payback)}` : 'cost more than it saves'}.`, sells = some => `At €${each?.toFixed(2)} a part that is ${some} ${eur(worth)} a week, if the extra parts sell.`;
      const start = lost >= 57 ? [B('recommendation', `First win back the ${hh(lost)} planned hour${hh(lost) === '1' ? '' : 's'} ${name(r)} lost ${per}. That needs no new robot.`, '#/intelligence')] : [], blocks = [];
      if (L) { const gap = L.target - L.done, share = gap / L.done;
        blocks.push(B('fact', `${L.id} made ${n0(L.done)} of ${n0(L.target)} units ${per}, ${n0(gap)} short of its target, and ${name(r)} sets its pace.`, '#/production'),
          B('calculated', share <= 1 ? `To close that gap a second robot like ${name(r)} would have to do ${pc(share)} of what ${name(r)} does now, as long as the rest of the line keeps up.` : `One more robot is not enough to close that gap: the line would have to make ${(L.target / L.done).toFixed(1)} times as much.`, r.href), B('estimate', back, '#/financials'), ...start);
      } else if (P?.one) {
        const top = neck?.id === r.id, named = p => name(bots.find(b => b.name === p) || { name: p }), others = P.profiles.filter(p => p.name !== r.name).map(p => ({ p, w: second(P, p.name, each) })).sort((a, b) => b.w.extra - a.w.extra), o = others[0], at = o && named(o.p.name);
        blocks.push(B('prediction', `Beside ${name(r)}${top ? ', which sets the pace,' : ''} it would add ${none(w) ? 'almost nothing' : `about ${pl(Math.round(w.extra), 'part')} a week: ${pc(w.share)} more than the ${n0(w.before)} the line made ${per}`}${top ? '' : `, because ${name(neck)} sets the pace`}.`, r.href),
          ...(w.next ? [B('prediction', w.next.name === r.name ? 'It would still set the pace.' : `After that ${named(w.next.name)} sets the pace.`, '#/line')] : []),
          ...(!top && neck ? [B('prediction', `It would add the most beside ${name(neck)}: about ${pl(Math.round(second(P, neck.name, each).extra), 'part')} a week.`, neck.href)]
            : o ? [B('prediction', none(o.w) ? `Beside ${others.length > 1 ? 'any other robot' : at} it would add almost nothing.` : o.w.extra > w.extra * 0.9 ? `It would add about as much beside ${at}.` : others.length > 1 ? `Beside the others it would add less: at most ${pl(Math.round(o.w.extra), 'part')} a week, at ${at}.` : `Beside ${at} it would add less: about ${pl(Math.round(o.w.extra), 'part')} a week.`, '#/line')] : []),
          ...(worth > 0 && !none(w) ? [B('estimate', sells('about')), B('estimate', `${costs}, which those parts would cover in about ${yrs(x.capital / worth / 52)}, before material and running costs.`, '#/financials')] : [B('estimate', `${costs}.`, '#/financials')]), ...start);
      } else blocks.push(...(P ? [B('calculated', `${P.said ? 'Settings says that these robots work as separate cells, so' : `These robots work as separate cells: they did ${list(P.profiles.map(p => n0(p.week)))} cycles ${per}. So`} a second robot adds only to the job beside it.`, '#/line')] : []),
        ...(room ? [B('calculated', `${Name(r)} stood idle for ${pc(idle(r))} of its planned time ${per}, so a second robot there would find little to do. Give it more work first.`, r.href), ...(neck && neck.id !== r.id ? [B('calculated', `${Name(neck)} has the least spare time, so another robot would help there first.`, neck.href)] : []), B('estimate', `${costs}.`, '#/financials')]
          : [B('prediction', `${cell || one ? `A second robot ${beside} ${name(r)}` : `${Name(r)} has the least spare time. A second robot ${beside} it`} could do up to ${n0(now)} more ${u}s a week, as many as ${name(r)} does now, if there is work for it.`, r.href), ...(worth > 0 ? [B('estimate', sells('up to'))] : []), B('estimate', back, '#/financials'), ...start]),
        ...(P && !P.said && !cell ? [B('say', 'If every part does pass through all of them, say so in Settings and I can work it out for the whole line.')] : []));
      return out({ q: cell ? `What would a second robot at ${name(cell)} add?` : ADD_Q, period: '', subject: r.id, blocks, next: [...(P?.one ? [{ text: 'See the line', href: '#/line' }] : []), { text: 'Try a decision on Financials', href: '#/financials' }, ...(P && !P.one && !P.said ? [{ text: 'Say how the robots work', href: '#/settings/setOutput' }] : [])],
        follow: [cell ? askable('invest', null, ADD_Q, 'effect') : askable('invest'), askable('downtime', null, 'What causes our lost time?', 'cause'), ...(one ? [] : [askable('weakest', null, 'Which robot has the best return?', 'best')])] });
    }
  }
  // The figures Financials opens with, so the two never disagree: a saving is worked out from the two figures as they are shown.
  if (id === 'saved') {
    const c = ctx.cost, R = c?.per || []; if (!R.length) return out({ enough: false, blocks: [B('fact', 'No running hours yet, so there is no saving to work out.')], next: [{ text: 'Open Financials', href: '#/financials' }], follow: [askable('fleet'), askable('reads')] });
    const net = x => Math.round(x.labourEur) - Math.round(x.cost), n = net(c), who = one ? Name(one) : 'The robots', it = one ? 'it' : 'them', by = [...R].sort((a, b) => net(b) - net(a)), note = shareNote(R);
    return out({ period: per, blocks: [B('estimate', n >= 0 ? `${who} saved about ${eur(n)}: ${eur(c.labourEur)} of labour, less ${eur(c.cost)} to own and run ${it}.` : `${who} cost about ${eur(-n)} more than ${one ? 'it' : 'they'} saved: ${eur(c.cost)} to own and run ${it}, against ${eur(c.labourEur)} of labour.`, '#/financials'),
      ...(note ? [B('estimate', note, '#/money')] : []), ...(by.length > 1 ? [B('estimate', `${Name(by[0].row)} saved the most, about ${eur(net(by[0]))}, and ${name(by.at(-1).row)} the least, about ${eur(net(by.at(-1)))}.`, by[0].row.href)] : []),
      ...(ctx.econ?.payback > 0 ? [B('estimate', `At this pace ${one ? 'it pays' : 'they pay'} for ${one ? 'itself' : 'themselves'} in about ${yrs(ctx.econ.payback)}.`, '#/financials')] : [])], next: [{ text: 'Open Financials', href: '#/financials' }], follow: [askable('cost'), askable('improve'), askable('weakest')] });
  }
  if (id === 'profit') { const E = ctx.econ, M = ctx.made, v = M?.week > 0 && M.eurPerPart > 0 ? M.week * M.eurPerPart : null, R = [...(E?.per || [])].sort((a, b) => b.ret - a.ret);
    return out({ enough: false, period: per, blocks: [ctx.site?.keeps ? B('fact', 'I can\'t rank lines by profit: I don\'t read each part\'s price and material cost yet. They are on Profit.', '#/profit/parts') : B('fact', 'I can\'t rank lines by profit: no selling price, material cost or labour is recorded for each product or line.'), ...(v ? [B('estimate', `As a whole, the site made ${pl(M.week, M.unit || 'part')} worth about ${eur(v)}, at €${M.eurPerPart.toFixed(2)} each.${E?.cost > 0 ? ` ${one ? 'The robot costs' : 'The robots cost'} about ${eur(E.cost * 7 / 365)} to own and run in the same week.` : ''}`, '#/financials')] : []),
      ...(R.length > 1 ? [B('estimate', `By robot, set against what the same work would cost in labour, ${name(R[0].row)} returns the most, about ${eur(R[0].ret)} a year, and ${name(R.at(-1).row)} the least, about ${eur(R.at(-1).ret)}.`, '#/financials')] : []), ...(ctx.lines || []).filter(L => L.target).slice(0, 3).map(L => B('fact', `${L.id} made ${pc(L.done / L.target)} of its target.`, '#/production')),
      ...(ctx.site?.keeps ? [] : [B('say', 'To rank them I would need each product\'s price, its material cost and the labour it takes. Halberd has no place for those yet.')])], next: [ctx.site?.keeps ? { text: 'Open Profit', href: '#/profit/parts' } : { text: 'Open Financials', href: '#/financials' }], follow: [askable('improve'), askable('weakest'), askable('cost')] }); }
  if (id === 'improve') {
    const C = [], w = ctx.weak?.[0], x = (ctx.issues || []).map(look)[0], up = ctx.util10?.ok ? (ctx.util10.after.ret - ctx.util10.before.ret) / 52 : 0, start = x ? [B('recommendation', `Start with ${x.who}: ${x.what}.`, x.href)] : [];
    for (const f of F || []) if (f.open && f.value.estimated?.eur > 0) C.push({ eur: f.value.estimated.eur / Math.max(1, (f.last - f.from) / DAY) * 7, text: `Fix ${name(rowOf(f.subject) || { name: f.name })}, where ${low(f.title)}`, href: page(f) });
    if (neck && ctx.neck.eurPerWeek > 0) C.push({ eur: ctx.neck.eurPerWeek, text: `Speed up ${name(neck)}, which sets the pace`, href: neck.href });
    if (up > 0) C.push({ eur: up, text: one ? `Keep ${name(one)} working 10% more of its planned time` : 'Keep the robots working 10% more of their planned time', href: '#/financials' });
    if (w && w.medRet - w.x.ret > Math.abs(w.medRet) * 0.05) C.push({ eur: (w.medRet - w.x.ret) / 52, text: `Bring ${name(w.x.row)} up to the return of the others`, href: w.x.row.href });
    const most = Math.max(0, ...C.map(c => c.eur)), best = C.filter(c => c.eur >= Math.max(1, most * 0.05)).sort((a, b) => b.eur - a.eur).slice(0, 3); if (!best.length) return out({ enough: false, blocks: [B('fact', 'I can\'t price a change yet: that needs a full week of running hours and a value per part in Settings.'), ...start], next: [{ text: 'Open Settings', href: '#/settings' }], follow: [askable('first'), askable('downtime')] });
    return out({ period: 'worked out from the last 7 days', subject: x?.i.subject || null, finding: x?.g?.id || null, blocks: [...best.map(c => B('estimate', `${c.text}: about ${eur(c.eur)} a week.`, c.href)), B('say', best.length > 1 ? 'They overlap, so don\'t add them up, and none counts the cost of making the change.' : 'That doesn\'t count the cost of making the change.'), ...start], next: [{ text: 'Try a decision on Financials', href: '#/financials' }], follow: [askable('util10'), askable('invest'), askable('first')] });
  }

  // The best return for what it cost: the figures Financials ranks by, with why the first one leads.
  if (id === 'weakest' && turn.about === 'best' && !one && ctx.econ?.per?.length > 1) {
    const E = ctx.econ, R = [...E.per].filter(x => x.roi != null).sort((a, b) => b.roi - a.roi), [x, y] = R, h = v => (v.row.work / 60).toFixed(1), poor = R.filter(v => v.ret < 0), typical = R.filter(v => v.typical?.price).length, note = shareNote(R);
    // The job a robot does, when its short name leaves it out: "Cell 1 (lathe tending)".
    const job = r => { const s = shortName(r.name), rest = String(r.name).slice(s.length).replace(/^\s*(?::|[-–—])\s*/, ''); return `${Name(r)}${rest && name(r) === s ? ` (${rest})` : ''}`; };
    const ran = x.row.work / y.row.work - 1, less = 1 - x.capital / y.capital;
    return out({ q: 'Which robot has the best return?', period: per, subject: x.row.id, blocks: [
      B('estimate', x.ret < 0 ? `None of them pays yet: every robot costs more a year than it saves. ${job(x.row)} comes closest.` : `${job(x.row)} has the best return: about ${eur(x.ret)} a year on the ${eur(x.capital)} it cost to buy and install, or ${pc(x.roi)}.${x.payback ? ` It pays for itself in about ${yrs(x.payback)}.` : ''}`, x.row.href),
      ...(x.ret < 0 ? [] : ran > 0.02 && ran >= less ? [B('calculated', `It leads because it ran more: ${h(x)} hours ${per}, against ${h(y)} for ${name(y.row)}.`)] : less > 0.02 ? [B('estimate', `It leads because it cost less to put in: ${eur(x.capital)}, against ${eur(y.capital)} for ${name(y.row)}.`)] : [B('estimate', `${Name(y.row)} is close behind, at ${pc(y.roi)}.`, y.row.href)]),
      ...(x.ret >= 0 && poor.length ? [B('estimate', poor.length === 1 ? `${Name(poor[0].row)} costs more a year than it saves.` : `${poor.length === R.length - 1 ? 'The other' : 'Of the others,'} ${n0(poor.length)} cost more a year than they save.`, '#/financials')] : []),
      ...(typical ? [B('estimate', `${typical === R.length ? 'Prices are' : 'Some prices are'} typical for the kind of robot, until you enter your own on Money.`, '#/money')] : []), ...(note ? [B('estimate', note, '#/money')] : []),
      B('say', 'I rank the robots by the job each does. I can\'t rank your products: ' + (ctx.site?.keeps ? 'I don\'t read their prices and costs yet. They are on Profit.' : 'no price or cost is recorded for each one.'))],
      chart: { unit: '% a year', signed: R.at(-1).roi < 0, rows: R.slice(0, 8).map(v => ({ label: v.row.name, value: Math.round(v.roi * 100), href: v.row.href })) },
      next: [{ text: 'See every robot on Financials', href: '#/financials' }], follow: [askable('weakest'), askable('saved'), askable('invest')] });
  }

  // What lost time went on, this week or a month named, beside the time before: for every robot, one by name, or the only one.
  if (id === 'downtime' && turn.about && asset?.kind === 'machine') return answer({ ...turn, id: 'problem', about: null }, ctx);
  if (id === 'downtime' && turn.about && ctx.feeds?.length) {
    const solo = asset || one, end = ctx.now, S = monthSpan(longAsked(tidy(turn.text || '')), end, tz), W = S ? [S, S.before] : [{ from: end - 7 * DAY, to: end }, { from: end - 14 * DAY, to: end - 7 * DAY }], mineOnly = ctx.feeds.filter(f => !solo || f.asset.id === solo.id);
    const start = Math.min(...mineOnly.map(f => f.hours[0]?.t ?? Infinity)), when = S ? `${S.when}${start > S.from + HOUR ? `, counting from ${day(start)}` : ''}` : per, prior = S ? S.prior : 'the week before';
    if (S && start >= S.to) return out({ q: `What caused our lost time ${S.asked}?`, enough: false, blocks: [B('fact', `I have no hours for ${S.noun}: the hours I read start on ${day(start)}.`)], follow: [askable('downtime')] });
    const every = lostTime(mineOnly, W[0], W[1], ctx.downOf), old = mineOnly.filter(f => every.byAsset.some(x => x.asset.id === f.asset.id && x.before != null)), rise = turn.about === 'rise';
    // A rise is judged on the robots that were here for both weeks; what the time went on, on all of them.
    const L = rise && old.length && old.length < every.byAsset.length ? lostTime(old, W[0], W[1], ctx.downOf) : every, both = L.byAsset.every(x => x.before != null) && L.before != null, diff = both ? L.now - L.before : 0, up = rise && both && diff > Math.max(30, L.before * 0.05), level = both && !up && Math.abs(diff) <= Math.max(30, L.before * 0.05);
    const q = `${rise ? asset ? `Why did ${name(asset)}'s downtime go up` : 'Why did downtime go up' : `What ${S ? 'caused' : 'causes'} ${solo && asset ? `${name(asset)}'s` : 'our'} lost time`}${S ? ` ${S.asked}` : ''}?`;
    const plan = `${L.now >= 3 ? hh(L.now) : 'none'} of ${solo ? 'its ' : ''}${hh(L.planned)} planned hours`, lost = solo ? `${name(solo)} lost ${plan} ${when}` : `${plan} were lost ${when}`, was = both ? hh(L.before) : '';
    const follow = [askable('downtime'), askable('faults'), ...(solo ? [askable('problem', solo.id, `What is wrong with ${name(solo)}?`)] : [askable('underused')])], next = [...(L.arms ? [{ text: 'Give reasons at the cell', href: '#/why' }] : []), { text: 'Downtime by cause', href: '#/intelligence' }];
    const first = !both ? [...(rise ? [B('fact', S ? 'I can\'t compare it: the hours I read don\'t go back far enough.' : 'I can\'t compare it yet: that needs two full weeks.')] : []), B('calculated', `${cap(lost)}.`, solo?.href)]
      : !rise ? [B('calculated', `${cap(lost)}.${L.now < 3 && L.before < 3 ? '' : was === hh(L.now) ? ` It was the same ${prior}.` : ` ${cap(prior)} it was ${was}.`}`, solo?.href)]
        : [B('calculated', up ? `It went up by ${hrs(diff)}: ${lost}, against ${was} ${prior}.` : level ? `It stayed level: ${lost}, ${was === hh(L.now) ? 'the same as' : `against ${was}`} ${prior}.` : `It didn't go up: ${lost}, against ${was} ${prior}.`, solo?.href)];
    if (L.unread >= 30) first.push(B('fact', `No readings came for ${pl(Math.round(L.unread / 60) || 1, 'planned hour')}, so they are not counted here.`, '#/connections'));
    if (L.now < 3) return out({ q, span: !!S, blocks: first, next: [{ text: 'Downtime by cause', href: '#/intelligence' }], follow });
    // By robot: where the rise came from, or who lost the most.
    const share = v => v >= 0.995 ? 'all' : v >= 0.9 ? 'nearly all' : v > 0.505 ? 'most' : v >= 0.495 ? 'half' : 'the largest part', top = L.byAsset[0], second = L.byAsset[1], grew = [...L.byAsset].sort((a, b) => b.diff - a.diff)[0];
    const where = solo ? [] : up ? [B('calculated', `${cap(share(grew.diff / diff))} of the rise comes from ${name(grew.asset)}: ${hrs(grew.now)}, against ${hh(grew.before)}.`, grew.asset.href)]
      : second?.now > top.now * 0.9 ? [] : [B('calculated', top.now >= L.now * 0.995 ? `${Name(top.asset)} lost all of it.` : `${Name(top.asset)} lost the most: ${hrs(top.now)}${!both || hh(top.now) === hh(top.before) ? '' : `, ${top.diff > 0 ? 'up' : 'down'} from ${hh(top.before)}`}.`, top.asset.href)];
    // Robots that lost clearly more than before while the rest lost less.
    const grown = rise && both && !up && !solo ? L.byAsset.filter(x => x !== top && x.diff > Math.max(60, x.before * 0.1)).sort((a, b) => b.diff - a.diff).slice(0, 2) : [], than = x => x.before < 3 ? 'none' : hh(x.before);
    if (grown.length) where.push(B('calculated', `Against that, ${list(grown.map(x => name(x.asset)))} lost more${where.length && top.diff > 0 ? ' too' : ''}: ${grown.length === 1 ? `${hrs(grown[0].now)}, against ${than(grown[0])}` : `${hrs(grown[0].now)} against ${than(grown[0])}, and ${hh(grown[1].now)} against ${than(grown[1])}`}.`, grown[0].asset.href));
    // By cause, in the words people use at the cell. Who: the one robot it is about, or the kinds of robot.
    const on = k => { const w = mineOnly.map(f => ({ r: f.asset, m: lostTime([f], W[0], null, ctx.downOf).causes.find(c => c.label === k)?.now || 0 })).filter(x => x.r.kind !== 'arm' && x.m > 0).sort((a, b) => b.m - a.m); return { w, who: w.length === 1 ? name(w[0].r) : list([...new Set(w.map(x => x.r.kind === 'amr' ? 'mobile robots' : 'humanoids'))].sort().map((s, i) => `${i ? '' : 'the '}${s}`)) }; };
    const SAID = { [NO_REASON]: () => 'time nobody gave a reason for', [OFF]: () => 'being switched off', 'Waiting for work': () => `${on('Waiting for work').who} waiting for work`, Faults: () => `faults on ${on('Faults').who}`, 'Safety stops': () => 'safety stops', Other: () => 'other reasons given at the cell' }, words = k => AT_CELL[k] || (SAID[k] || (() => low(k)))();
    const it = up ? 'the rise' : 'it', whole = up ? diff : L.now, C = L.causes.map(c => ({ ...c, v: up ? c.now - c.before : c.now })).filter(c => c.v > 0).sort((a, b) => b.v - a.v), lead = C[0];
    const part = share(lead.v / whole), of = `${hh(lead.v)} of ${hh(whole)} hours`, prog = `${solo ? 'its' : 'a'} program was not running`;
    const cause = lead.label === NO_REASON ? `Nobody gave a reason for ${part === 'all' ? `any of it: ${prog}` : `${part} of ${it}: ${of} when ${prog}`}.` : `${cap(part)} of ${it}${part === 'all' ? '' : `, ${of},`} went on ${words(lead.label)}${AT_CELL[lead.label] ? ', the reason given at the cell' : ''}.`;
    const then = C.slice(1).filter(c => c.label !== 'Safety stops' && c.v >= Math.max(3, whole * 0.03)).slice(0, 2), stops = L.stops;
    const M = solo ? [] : [...machines].filter(m => m.alarms?.n > 1).sort((a, b) => b.alarms.n - a.alarms.n), blind = L.blind / L.now, W4 = on('Waiting for work').w, wait = W4[0], parts = L.causes.find(c => c.label === 'Waiting for parts');
    const advice = blind >= 0.25 ? [B('recommendation', `Give a reason at the cell each time a program stops, and I can tell you what the ${L.blind >= L.arms - 1 ? 'time' : 'rest'} went on.`, '#/why')]
      : parts && parts === L.causes[0] ? [B('recommendation', `Look at what brings parts to ${solo ? `${name(solo)}: it` : 'the cells: they'} waited ${hrs(parts.now)} for them.`, '#/why')] : [];
    return out({ q, span: !!S, subject: solo?.id || (where.length ? (up ? grew : top).asset.id : null), blocks: [...first, ...(rise ? where : []), B('calculated', cause, lead.label === NO_REASON ? '#/why' : '#/intelligence'), ...(then.length ? [B('calculated', `After that: ${list(then.map(c => `${words(c.label)}, ${hrs(c.v)}`)).replace(/ and (?=[^,]*, [\d.]+ (?:hours?|minutes?)$)/, ', and ')}.`)] : []), ...(rise ? [] : where),
      ...(stops.n && lead.label !== 'Safety stops' ? [B('calculated', `${Pl(stops.n, 'safety stop')} cost ${stops.min < 1 ? 'less than a minute' : hrs(stops.min)}.`, '#/safety')] : []),
      ...(M.length && L.arms ? [B('fact', `Machine alarms may explain some of it: ${name(M[0])} had ${n0(M[0].alarms.n)}${S ? ' in the last 7 days' : ''}${M[0].alarms.top ? `, ${M[0].alarms.topN === M[0].alarms.n ? 'all' : 'most often'} "${M[0].alarms.top}"` : ''}.`, M[0].href)] : []),
      ...advice, ...(wait && wait.m >= 60 && L.causes[0].label === 'Waiting for work' ? [B('recommendation', solo ? 'Look at what it waits for, or give it a second job.' : W4[1]?.m > wait.m * 0.9 ? 'Look at what they wait for, or give them a second job.' : `${wait.r.id === top.asset.id ? '' : `${Name(wait.r)} waited the longest, ${hrs(wait.m)}. `}Look at what ${wait.r.id === top.asset.id ? `${name(wait.r)} waits` : 'it waits'} for, or give it a second job.`, wait.r.href)] : [])],
      chart: { unit: 'hours', decimals: 1, rows: L.causes.filter(c => c.now >= 3).slice(0, 6).map(c => ({ label: c.label, value: +(c.now / 60).toFixed(1), href: c.label === 'Safety stops' ? '#/safety' : c.label === NO_REASON || AT_CELL[c.label] ? '#/why' : '#/intelligence' })) }, next, follow });
  }
  // ---- The analysis answers ----------------------------------------------------------------------------------------------------------
  if (id === 'today') return { ...ask('today', ctx), subject: null, finding: null, follow: [askable('first'), askable('orders'), askable('found')] };
  const FOLLOW = { changed: ['output', 'downtime', 'orders'], output: ['downtime', 'first', 'invest'], cost: ['unitcost', 'weakest'], weakest: ['cost', 'util10'], downtime: ['first', 'faults', 'invest'], faults: ['first', 'maintenance'], unusual: ['first', 'found'],
    maintenance: ['due', 'spares'], unitcost: ['cost', 'power'], util10: ['invest', 'downtime'], line: ['output', 'orders'], invest: ['util10', 'weakest'] };
  if (FOLLOW[id]) { const a = ask(id, ctx, turn.assetId); return { ...a, subject: turn.assetId || null, finding: null, follow: [...(id === 'invest' && a.enough ? [askable('invest', null, ADD_Q, 'effect')] : []), ...FOLLOW[id].map(k => askable(k))] }; }
  return unknown(ctx);
}

// The questions closest to one George can't place, by the words it shares with the phrasings in george-phrases.mjs. This is
// only for "Did you mean": tried as a way to answer, it was wrong as often as it was right. Words that are in nearly every
// question count for nothing alone; a pair of words counts when one of them says something.
const COMMON = new Set('the a an of to is are be do does did we i you it that this our my your in on at for and or so me us with have has had was were will would can could should what which how who when where why there tell something'.split(' '));
const stem = w => w.replace(/(?:ing|ed|es|s|ly)$/, '').replace(/(.)\1$/, '$1');
const OFFER = { problem: 'found', todo: 'first', worth: 'downtime', person: 'found', asset: 'fleet' }, NEVER = new Set(['hello', 'thanks', 'who', 'cannot', 'since', 'sure', 'send', 'null', 'go']);
const marksOf = q => { const w = tidy(q).match(/[a-z0-9]+/g) || [], m = new Map(), add = (k, v) => m.set(k, (m.get(k) || 0) + v);
  w.forEach((x, i) => { const said = !COMMON.has(x); if (said) add(stem(x), 1); if (i && (said || !COMMON.has(w[i - 1]))) add(`${stem(w[i - 1])} ${stem(x)}`, 0.7); }); return m; };
let book = null;   // the phrasings as marks, worked out the first time they are needed
function lookup() {
  const list = PHRASES.map(p => ({ id: OFFER[p.ids[0]] || p.ids[0], m: marksOf(p.text) })), in_ = new Map(); for (const p of list) for (const k of p.m.keys()) in_.set(k, (in_.get(k) || 0) + 1);
  const rare = k => Math.log(1 + list.length / (in_.get(k) || 0.5)), size = m => Math.sqrt([...m].reduce((n, [k, v]) => n + (v * rare(k)) ** 2, 0)) || 1;
  for (const p of list) p.n = size(p.m); return { list, rare, size };
}
export function closest(text, n = 3) {
  book ||= lookup(); const m = marksOf(text), size = book.size(m), by = new Map();
  for (const p of book.list) { let s = 0; for (const [k, v] of m) if (p.m.has(k)) s += v * p.m.get(k) * book.rare(k) ** 2; if (s) by.set(p.id, [...(by.get(p.id) || []), s / size / p.n]); }
  const rank = [...by].map(([id, c]) => [id, c.sort((a, b) => b - a).slice(0, 3).reduce((t, v, i) => t + v / (1 + i), 0)]).sort((a, b) => b[1] - a[1]);
  // Nothing near enough, or much nearer to the things George shouldn't answer: no suggestion.
  const near = rank.filter(([id]) => !NEVER.has(id)), not = rank.find(([id]) => id === 'null')?.[1] || 0;
  return !near.length || near[0][1] < 0.2 || not > near[0][1] * 2 ? [] : near.slice(0, n).map(([id]) => id);
}
// A question George can't place, or one outside what the data holds: say so, and offer the closest it can answer.
export function unknown(ctx = {}, text = '') {
  const gone = stray(text, ctx);
  if (gone) {
    const all = [...(ctx.rows || []), ...(ctx.machines || [])], bots = all.filter(r => r.kind !== 'machine'), of = bots.length ? bots : all, names = of.map(r => sayName(r, all)), shown = names.slice(0, of.length > 6 ? 5 : 6), rest = names.length - shown.length;
    return { id: null, q: '', period: '', enough: false, blocks: [B('say', `There is no ${gone} on this site. ${of.length === 1 ? `Its one ${bots.length ? 'robot' : 'machine'} is ${names[0]}.${modelOnly(of[0]) ? ' Give it the name you use in Settings and I will know it by that.' : ''}` : `Its ${bots.length ? 'robots' : 'machines'} are ${rest ? `${shown.join(', ')} and ${rest} more` : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`}.`}`)],
      next: of.some(modelOnly) ? [{ text: 'Name your robots in Settings', href: '#/settings/setRobots' }] : [], follow: of.slice(0, 3).map(r => askable('asset', r.id, `How is ${sayName(r, all)} doing?`)), subject: null, finding: null };
  }
  const asked = tidy(text).replace(/[?.]+$/, ''), near = closest(text).filter(k => tidy(QUESTIONS[k] || '').replace(/[?.]+$/, '') !== asked), ids = [...new Set([...near, 'first', ctx.made ? 'made' : 'today', 'help', 'found'])].filter(k => tidy(QUESTIONS[k]).replace(/[?.]+$/, '') !== asked).slice(0, 3);
  return { id: null, q: '', period: '', enough: false, blocks: [B('say', near.length ? 'I\'m not sure what you mean. Did you mean one of these?' : 'I can\'t answer that from this site\'s data. I know about its robots, machines, parts, orders, repairs and costs.')], next: [], subject: null, finding: null, follow: ids.map(k => askable(k)) };
}

// What George says when first pressed on a page, and three questions that fit it. here: { assetId, finding }.
export function opening(ctx = {}, here = null) {
  const o = firstWords(ctx, here);
  return { ...o, ask: fits(o.ask, [...(ctx.rows || []), ...(ctx.machines || [])]) };
}
function firstWords(ctx, here) {
  const all = [...(ctx.rows || []), ...(ctx.machines || [])], F = ctx.findings || [], r = here?.assetId ? all.find(x => x.id === here.assetId) : null, N = r && sayName(r, all);
  if (r) {
    const open = F.filter(f => f.subject === r.id && f.open);
    if (open.length) return { text: `You're looking at ${N}. ${open[0].title}.`, ask: [askable('problem', r.id, `What is wrong with ${N}?`), askable('todo', r.id), askable('worth', r.id)] };
    return { text: `You're looking at ${N}. ${r.level === 'learning' ? learning([r], all, ctx.tz || 'UTC') : 'Every check is at its normal.'}`, ask: [askable('asset', r.id, `How is ${N} doing?`), r.kind === 'machine' ? askable('first') : askable('made', r.id, `How much did ${N} make?`), askable('fleet')] };
  }
  if (!all.length) return { text: 'No robot is connected yet. Once one is, I can tell you what it makes from its first hour, and what is wrong with it after its first 3 days.', ask: [askable('help'), askable('reads'), askable('who')] };
  const T = ctx.made?.today, unit = ctx.made?.unit || 'part', n = (ctx.issues || []).length, bits = [], young = all.filter(x => x.level === 'learning');
  if (T?.parts) bits.push(`${Pl(T.parts, unit)} so far today${T.last ? `, ${Math.abs(T.parts / T.last - 1) < 0.005 ? 'level with' : `${pc(Math.abs(T.parts / T.last - 1))} ${T.parts > T.last ? 'more' : 'fewer'} than`} this time last ${T.day || 'week'}` : ''}.`);
  else { const d = ctx.changed?.byAsset?.length ? Math.round(ctx.changed.total.now - ctx.changed.total.before) : null; if (d) bits.push(`Output is ${d > 0 ? 'up' : 'down'} ${n0(Math.abs(d))} units on last week.`); }
  if (n) bits.push(`${Pl(n, 'thing')} on the floor ${n === 1 ? 'needs' : 'need'} someone.`); else if (young.length < all.length) bits.push('Nothing on the floor needs anyone.');
  if (young.length) bits.push(learning(young, all, ctx.tz || 'UTC'));
  const old = ctx.since == null || !ctx.now || ctx.since <= ctx.now - 14 * DAY + HOUR;
  return { text: bits.join(' '), ask: [askable(n ? 'first' : 'today'), askable(ctx.orders?.rows?.length ? 'orders' : old ? 'changed' : 'made'), askable(F.some(f => f.steps?.done) ? 'repair' : F.length ? 'found' : 'downtime')] };
}
export { KIND_LABEL, sayName };
