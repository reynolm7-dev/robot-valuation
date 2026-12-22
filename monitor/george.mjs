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
//   approve), made { today, yesterday, week, before, unit, eurPerPart, day }, orders { rows, extraHours, done },
//   spares [{ id, name, href, joint, part, weeksLeft, leadTimeWeeks, orderInWeeks, urgent, priceEur }], safety [{ at, id,
//   type, what }], stopsOf(id) → stop stories, power [{ id, name, href, kwh, eur, perPartWh, basePerPartWh, unit }],
//   quality { good, scrap, days }, shift { name, from, to, parts, unit, good, scrap, by }
import { ask, withNotes, KIND_LABEL } from './ask.mjs';
import { METRIC_DEFS, fmtMetric } from './metrics.mjs';
import { findFinding, SURE } from './ledger.mjs';

const DAY = 86400;
const n0 = v => Math.round(v).toLocaleString('en-IE'), eur = v => `€${n0(v)}`, pc = v => `${Math.round(v * 100)}%`;
const pl = (n, one, many = `${one}s`) => `${n0(n)} ${n === 1 ? one : many}`;
// At the start of a sentence, small counts are words: "Three findings are open".
const NINE = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], Pl = (n, one, many = `${one}s`) => `${NINE[n] || n0(n)} ${n === 1 ? one : many}`;
const low = s => s ? s[0].toLowerCase() + s.slice(1) : s, cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const B = (kind, text, href) => ({ kind, text, ...(href ? { href } : {}) });
const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
verified credited estimated routine routines saved savings working uptime fault faults failures failed health handover`.split(/\s+/));
const PLAIN = new Set(`a about above after again against all also am an and another any anything are arent around as at away back be because been before being best better between both but buy by called came can cannot come could day days did do does doing done
down each early either else even ever every everyone everything fast faster few fewer for from get gets getting give given go goes going gone good got great had happen happened has have having he hello help her here hey hi high him his hour hours how
i if in into is it its just keep know last late later least less let like likely line lines little long look looking low made make many matter may maybe me mean might minute more most much must my name need needs never new next night no nobody not
nothing now number of off ok okay old on once only open or other our out over own past pay people per please put question quick quickly quite really right same saw say see seem seen send set she should show since slow slower small so some someone
something soon sort start started still such sure take talk tell than thank thanks that the their them then there these they thing things think this those though time times to together told too took top try turn two type under until up us use used
using very want was way we well went were what when where which while who whole why will with within without word words work works worked world worst would year years yes yet you your joke weather story poem president football play music write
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
  for (const r of rows) {
    take(r, tidy(r.name)); take(r, tidy(r.id));
    const s = shortOf(r); if (s && (r.kind === 'machine' ? count(rows, s) === 1 : count(bots, s) === 1)) take(r, s);
  }
  if (!best) for (const m of t.matchAll(/\b([a-z]{1,7})[\s-]?0*(\d{1,4})\b/g)) {
    const k = m[1] + +m[2], r = rows.filter(x => key(x.id) === k || key(x.name) === k || (shortOf(x) && key(shortOf(x)) === k && (x.kind !== 'machine' || count(rows, shortOf(x)) === 1)));
    if (r.length === 1) { best = r[0]; form = m[0]; at = { index: m.index, 0: m[0], 1: '' }; break; }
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
const TALK = [
  { id: 'cannot', q: 'Can you control a robot?', p: [[9, /^(?:(?:can|could|would|will) you |please |just |go and |george )*(?:start|stop|pause|restart|reset|reboot|jog|move|home|slow|speed|switch|shut|turn|power|run|unlock|override|disable|enable|make(?=.*\b(?:go|run|faster|slower|quicker|stop|start|move)\b)|set(?=.*\b(?:speed|to)\b)|change(?=.*\b(?:speed|program|settings?)\b)|(?:drop|lower|raise|increase|reduce)(?=.*\b(?:speed|pressure|force|pace)\b)|put(?=.*\b(?:manual|auto|automatic|remote|hold|standby)\b))\b(?!.*\b(?:why|when|how|what|which|did|does|has|happen)\b).*(?:@asset|\brobots?\b|\bmachines?\b|\bline\b|\bcells?\b|\barm\b|\bit\b|\bthem\b|\beverything\b|\bfaster\b|\bslower\b)/], [9, /\b(?:can|could|do|will) you (?:control|drive|operate|move|start|stop|run|fix|repair) (?:a |the |my |our |any )?(?:robots?|machines?|line|cells?|@asset|things|anything|stuff)/]] },
  { id: 'who', q: 'Who are you?', p: [[8, /\b(?:about|introduce) yourself\b|\b(?:do|can) you (?:learn|think|understand|make mistakes)\b|\bare you (?:ever )?wrong\b|\bwho are you\b|\bwhat are you\b|\byour name\b|\bwho is george\b|\bwhat is george\b/], [8, /\bare you (?:an? |the )?(?:real|ai|a\.i\.|robot|human|person|bot|chatbot|chatgpt|gpt|machine|language model|llm)\b/], [7, /\bwhy (?:are you )?(?:called )?george\b|\bsaint george\b|\blanguage model\b|\bartificial intelligence\b/], [8, /\b(?:chatgpt|gpt|openai|claude|gemini|copilot|llm|machine learning|neural)\b|\bwho (?:made|built|created|programmed|wrote|runs) (?:you|this|halberd)\b/]] },
  { id: 'help', q: 'What can you do?', p: [[8, /\bwhat (?:can|do|could) (?:you|i) (?:do|ask|answer|know|help)\b|\bwhat can i ask\b/], [8, /\bpoint of (?:you|this)\b|\bwhat are you for\b|\bwhat (?:is|are) (?:this|you) good (?:for|at)\b/], [6, /^help(?: me)?$|\bhow do i use\b|\bhow (?:do|does) (?:you|this|halberd) work\b(?! (?:that|it|this) out)|\bwhat (?:questions|things) can\b/]] },
  { id: 'reads', q: 'Where do your answers come from?', p: [[8, /\bhow (?:do|did) you (?:work|get|figure|calculate) (?:that|it|this)(?: out)?\b/], [8, /\bhow do you know\b|\bhow (?:accurate|reliable) (?:are|is)\b|\bwhere d(?:o|oes|id) (?:you|your|the|this|that|these|it)\b.*\b(?:come|get|from)\b|\bwhat (?:data|do you read|are you reading)\b|\bcan i trust\b|\bis (?:this|that|it) (?:real|accurate|right|true|simulated)\b|\b(?:data|numbers?|figures?|readings?)\b.*\b(?:real|live|accurate|right|true|simulated|correct|fake|made up|reliable)\b|\bis (?:this|it|that) (?:live|up to date|current)\b|\bhow (?:old|fresh|recent|up to date)\b|\blast (?:read|reading|update|updated)\b/], [4, /\byour (?:source|sources|data)\b/]] },
  { id: 'todo', q: 'What should we do about it?', p: [[9, /\bdo about\b/], [8, /\b(?:do|done) (?:about|with|for) (?:it|this|that|them|@asset)\b|\bhow (?:do|can|could|should) (?:i|we|you) (?:fix|solve|sort|stop|repair) (?:it|this|that|them|@asset)\b|\bhow (?:do|can|could|should) (?:i|we|you) (?:fix|solve|sort|repair)\b/], [6, /^(?:and |so |ok |okay )?(?:what now|now what|then what|what next|next step|next steps|what is next|what do (?:i|we) do|what should (?:i|we) do)(?: now)?\??$/], [6, /\bwhat (?:is|would be) the (?:next step|fix|solution)\b|\bwhat would you do\b|\bwhat do you (?:suggest|recommend|advise)\b/]] },
  { id: 'task', q: 'How do I give someone the job?', p: [[12, /\b(?:make|create|add|raise|log|give me|write|open) (?:me )?(?:an? |another |the )?(?:new )?(?:task|job|ticket|work order)\b|\b(?:assign|hand|give|pass)\b.*\bto (?:maintenance|the team|someone|somebody|the fitter|the lads|engineering)\b/]] },
  { id: 'send', q: 'Can you send or order things?', p: [[10, /^(?:(?:can|could|will|would) you |please )*(?:order (?:me|us|an?|the|some|more|another)|buy|book|call|ring|e-?mail|send|text|print|phone|remind|message|notify|tell)\b(?! me (?:about|what|how|why|when|if|which|a joke))/]] },
  { id: 'since', q: 'When did it start?', p: [[8, /\bsince when\b|\bwhen did (?:it|that|this|@asset) (?:start|begin|first|happen)\b|\bhow long (?:has|have|is) (?:it|this|that|@asset)\b.*/]] },
  { id: 'sure', q: 'How sure are you?', p: [[8, /\bhow (?:sure|certain|confident)\b|\bare you (?:sure|certain|confident|right)\b|^really\??$|\bhow do you know (?:it|that) is\b|\bguess(?:ing|work)?\b/]] },
  { id: 'person', q: 'Who is on it?', p: [[8, /\b(?:has|did|is|have) (?:anyone|anybody|someone|somebody|no ?one|nobody)\b.*\b(?:look|looked|looking|fix|fixed|fixing|on|check|checked|checking|working|assigned|seen|started)\b/], [8, /\bdid (?:maintenance|the lads|the team|they|he|she|engineering)\b.*\b(?:do|fix|look|check|get to|sort)\b/], [8, /\bwho (?:approved|fixed|did|confirmed|repaired|decided|owns|has|looked|closed|signed|changed)\b(?! the most)|\bwho is (?:on|doing|fixing|working on|looking)\b/]] },
  { id: 'first', q: 'What should I do first?', p: [[8, /\bwhat (?:should|do|must|can) (?:i|we) (?:need to |have to )?(?:do|look at|fix|start with|check|work on|tackle|sort)\b.*\b(?:first|next|today|now|this morning)\b/], [7, /\bwhere (?:should|do|would) (?:i|we|you) (?:start|begin|look)\b|\bmost (?:important|urgent)\b|\bpriorit\w*\b|\bneeds? (?:me|us|my|our|attention|someone|looking at|a look|doing)\b|\bneeds? to be done\b|\banything (?:urgent|i should know|to do|for me)\b|\bwhat is urgent\b|\bwhat matters\b|\bneeds? (?:work|fixing|help|care)\b|\bworr(?:y|ied|ying)\b|\bkeep an eye on\b|\blook out for\b|\bbiggest (?:problem|issue|worry|risk)\b/], [8, /\bneed to know\b|\bplan for (?:today|the day|this morning)\b|\bwhere (?:do|should) i (?:need to )?(?:be|go)\b|\bif you were me\b|\bwhat would you (?:look at|check|fix|tackle|start with|do first)\b/], [5, /\bwhat (?:should|do|does) (?:i|we|they|the (?:fitter|fitters|lads|team|crew|technician|engineer)) (?:do|look at|fix|worry about|bring|check|start with|work on)\b/]] },
  { id: 'repair', q: 'Did the last repair work?', p: [[9, /\b(?:is|are|still)\b.*\bhold(?:ing)?\b(?!.*\bback\b)|\b(?:fixing|repairing|replacing|changing)\b.*\b(?:get|got|give|gave|save|saved|bring|brought|worth)\b/], [9, /\b(?:after|since) (?:the|that|our|this|its) (?:repair|fix|service|work|new)\b/], [8, /\b(?:did|has|have|was|is)\b.*\b(?:repair|repairs|fix|fixes|fixed|repaired|replacement)\b.*\b(?:work|worked|working|hold|held|holding|help|helped|fixed|worth|good)\b/], [7, /\b(?:repair|repairs|fix|fixes|regulator)\b.*\b(?:worth|save|saved|give|gave|result|results|bring|brought|work|worked)\b/], [6, /\bhow much (?:did|have|has|do) (?:it|that|you|we|halberd|this|the (?:last )?(?:repair|fix)).*\b(?:save|saved|worth|gain|gained|make|made us)\b|\bwhat (?:did|have|has) (?:you|halberd|it)\b.*\b(?:save|saved|gain|gained|worth)\b/], [6, /\bis it fixed\b|\bdid it (?:work|help|hold)\b|\blast (?:repair|fix)\b/], [7, /\bdid\b.*\b(?:help|work|pay off|make (?:a|any) difference|do any good|make it better)\b/]] },
  { id: 'worth', q: 'What is it costing us?', p: [[8, /\bwhat (?:is|was|does|did|will|has) (?:it|this|that)(?: been)? (?:cost|costing|worth)\b|\bhow much (?:is|does|did|has|was) (?:it|this|that)\b.*\b(?:cost|costing|costs|worth|lose|losing|lost)\b/], [6, /@asset.*\b(?:costing|cost)\b.*\bus\b(?!.*\byear\b)|\bis (?:it|@asset) worth (?:fixing|doing|it|repairing)\b|\bworth (?:fixing|repairing) @asset\b/], [9, /\b(?:would|could|do|will) (?:i|we) (?:save|gain|get back|lose)\b|\bif (?:i|we) (?:fix|fixed|repair|repaired|sort|sorted|leave|left|ignore|ignored)\b/]] },
  { id: 'problem', q: 'What is wrong with it?', p: [[8, /\bwhat(?: is| are|'s)? (?:is )?(?:wrong|the matter|up|the problem|the issue|happening|going on)\b.*(?:@asset|\bit\b|\bthis\b|\bthat\b)/], [8, /\bwhy (?:is|does|are|has|was)\b.*@asset\b.*\b(?:slow|slower|red|amber|flagged|marked|bad|down|hot|watch|act|late|behind|up|high|higher|rising|low|lower|dropping)\b|\bwhy (?:is|are|does|has)\b.*\b(?:slow|slower|red|amber|flagged|bad|down|hot|up|high|higher|rising|low|lower|dropping)\b.*@asset|\bwhy (?:is|was) (?:it|this|that) (?:slow|slower|red|amber|flagged|marked|down|hot)\b/], [5, /@asset.*\b(?:wrong|problem|problems|issue|issues|broken|trouble|faulty)\b|\b(?:problem|problems|issue|issues|trouble|wrong)\b.*@asset/]] },
  { id: 'stops', q: 'What stopped this week?', p: [[8, /\b(?:someone|somebody|people|anyone|anybody|person|who is)\b.*\b(?:walk|walking|walks|stepping|stepped|going|getting) (?:into|in to|too close|near)\b/], [8, /\bwhy (?:did|does|do|is|has|have|was)\b.*\b(?:stop|stops|stopped|stopping|halt|halted|trip|tripping|tripped)\b/], [6, /\b(?:safety|protective|safeguard|emergency|e) ?stops?\b|\be-stops?\b/], [5, /\b(?:how many|how often|when|any|which|what)\b.*\b(?:stops|stopped|stop)\b/], [8, /\bkeeps? (?:on )?(?:stopping|tripping|cutting out|faulting|jamming)\b|\btripp(?:ed|ing)\b|\bcut(?:s|ting)? out\b/], [6, /@asset.*\bstopp(?:ed|ing)\b/], [4, /\bstopping\b|\bstops\b|\bsafety (?:events?|incidents?)\b|\bis (?:it|everyone|the floor) safe\b|\bhow safe\b/]] },
  { id: 'orders', q: 'Will the orders go out on time?', p: [[10, /\bdue out\b|\bgoing out\b|\b(?:take on|fit in|squeeze in|room for|time for)\b.*\b(?:job|jobs|order|orders|work|more)\b|\bovertime\b|\bextra hours\b|\b(?:work|run|open|come in) (?:on )?(?:saturdays?|sundays?|the weekend|weekends?|late)\b/], [8, /\borders?\b.*\b(?:late|time|due|finish|finished|done|ready|behind|ship|out|go)\b|\b(?:late|due|ship|shipping|deliver|delivery|deadline|deadlines)\b.*\borders?\b/], [6, /\bon time\b|\bdeadlines?\b|\bdeliver(?:y|ies)?\b|\bcustomers?\b.*\b(?:wait|get|order|late)\b|\bwaiting (?:on|for) (?:us|parts from us)\b|\blate\b.*\bcustomers?\b|\blate orders?\b|\b(?:going to be|running|be) late\b/], [5, /@order/], [5, /\bschedule\b/], [4, /\borders?\b/]] },
  { id: 'spares', q: 'Which spare parts should we order?', p: [[9, /\bneeds? (?:replacing|changing|swapping|a new)\b|\blead times?\b|\bhow long (?:has|have)\b.*\b(?:got|left)\b|\bspares?\b|\bspare parts?\b/], [8, /\b(?:order|buy|stock|need|needs)\b.*\b(?:parts?|gearbox|bearing|cups?|filter|joint|grease)\b(?!.*\bper\b)|\bparts? (?:to|should|do) .*\b(?:order|buy|stock)\b|\bwhat (?:should|do) (?:i|we) (?:order|buy|stock)\b|\bstock(?:ed|ing)?\b|\bin stock\b/], [8, /\bhow long (?:will|would|until|before|has|have|does)\b.*\b(?:last|left|fails?|goes|wears?)\b|\bwear(?:s|ing)?(?: out)?\b|\bworn\b|\bwhen will\b.*\b(?:joint|gearbox|elbow|shoulder|wrist|base|cups?|gripper|battery)\b/]] },
  { id: 'made', q: 'How many parts did we make?', p: [[9, /\bg[eo]t through\b|\bparts? (?:per|an|a|every) (?:hour|minute|shift|day)\b|\b(?:rate|speed|pace) (?:at the moment|right now|now|today)\b|\btoday's (?:parts|output|count|numbers)\b/], [8, /\bhit\b.*\b(?:number|numbers|target|targets|plan)\b/], [5, /\b(?:target|targets|goal|goals)\b/], [8, /\bhow (?:many|much)\b.*(?:\b(?:parts?|units?|pieces?|cycles?|did we|have we|are we|we)\b|@asset).*\b(?:make|made|making|produce|produced|producing|do|done|output|get out|got out|finish|finished|turn out|turned out|run|ran|ship|shipped)\b|\bhow (?:many|much) (?:parts?|units?|pieces?|output|production)\b(?!.*\b(?:lost|lose|scrap|bad|reject|order|spare|wait|energy)\b)/], [6, new RegExp(`\\b(?:parts?|units?|output|production|made|make|produced)\\b.*\\b${WHEN}\\b(?!.*\\b(?:down|drop|fell|why)\\b)`)], [7, new RegExp(`\\b(?:numbers?|figures?|count|total|totals)\\b.*\\b${WHEN}\\b`)], [7, /^how (?:is|was) (?:the )?(?:production|output)\b/], [5, /\bon (?:track|target|plan|schedule)\b|\bto plan\b|\bhit(?:ting)? (?:the |our )?target\b|\bahead\b/]] },
  { id: 'fleet', q: 'Which robots are working?', p: [[8, /\b(?:which|what|how many|are any|is any|any|are all|are the|is every|all)\b.*\b(?:robots?|machines?|cells?|arms?|anything|everything)\b.*\b(?:working|running|offline|stopped|idle|down|off|not working|up|on|charging|available)\b/], [7, /\bis (?:everything|anything|the line|the factory|the floor|all) (?:running|working|ok|okay|fine|up|down|offline|stopped|on)\b|\banything (?:down|offline|stopped|off)\b|\bwhat is (?:running|stopped|down|offline|idle|working|charging)\b|\bhow many robots?\b|\b(?:disconnected|lost connection|not connected|not reporting|gone quiet)\b|\brobots?\b.*\b(?:offline|stopped|working|running|idle)\b/]] },
  { id: 'power', q: 'How much energy do the robots use?', p: [[8, /\b(?:energy|electricity|electric|kwh|kilowatt|consumption)\b/], [8, /\b(?:use|uses|used|using|draw|draws|drawing)\b.*\bpower\b/], [6, /\bhow much power\b|\bpower (?:use|usage|bill|cost)\b/]] },
  { id: 'quality', q: 'How good is our quality?', p: [[8, /\b(?:quality|yield|scrap|scrapped|rejects?|rejected|defects?|defective|rework)\b/], [14, /\b(?:good|bad|scrap|scrapped|rejected|defective|faulty|wasted) (?:parts?|units?|pieces?|ones)\b/], [6, /\bfirst time right\b/]] },
  { id: 'shift', q: 'How did the last shift go?', p: [[8, /\b(?:last|previous|night|early|late|day|morning|evening|this|other)(?: night's)? shift\b|\bhand ?over\b|\bhanding over\b/], [4, /\bshifts?\b/], [8, /\bcrew\b|\bteam before\b|\bovernight\b|\b(?:good|bad|quiet|busy) night\b/], [10, /\bsign(?:ed)?[ -]?offs?\b/], [6, /\blast night\b(?!.*\b(?:stop|stopped)\b)/]] },
  { id: 'found', q: 'What have you found?', p: [[8, /\bout of (?:it|this|halberd|you)\b|\bworth (?:having|paying for)\b|\bwhat (?:has|have) (?:halberd|you|it) (?:done|given|brought)\b/], [8, /\bwhat (?:have|has|did|do) (?:you|halberd|george) (?:found|find|spot|spotted|notice|noticed|see|seen|caught|catch|flag|flagged)\b/], [7, /\bfindings?\b/], [5, /\b(?:any|what|which|open|new|how many|list)\b.*\b(?:problems?|issues?|warnings?|alerts?|alarms?|faults?)\b(?!.*\bmost\b)/], [6, /\beverything\b.*\bopen\b|\b(?:what|which|all)\b.*\bopen\b(?!.*\border)/], [5, /\bwhat is (?:broken|broke|faulty|playing up|acting up)\b/], [6, /\b(?:gone|went|going|go) wrong\b|\bbad news\b|\bhurting us\b/], [8, /\b(?:you|halberd|george|it)\b.*\b(?:find|found|catch|caught|spot|spotted|notice|noticed)\b/], [6, /\bgood news\b|\bwins\b/], [4, /\bwhat is wrong\b|\banything wrong\b|\bproblems?\b/]] },
  { id: 'due', q: 'When is the next service?', p: [[9, /\b(?:when|next|due|overdue|how long until|soon)\b.*\b(?:service|serviced|servicing)\b|\bservice\b.*\b(?:due|when|next|overdue|soon)\b/], [5, /\boverdue\b/]] },
  { id: 'define', q: 'What does that mean?', p: [[14, /\bdifference between\b/], [7, /\bwhat (?:does|do|is|are)\b.*\b(?:mean|means|stand for|meaning)\b|\bmeaning of\b|\bdefine\b|\bdefinition of\b|\bexplain\b|\bhow (?:is|are|do you|does)\b.*\b(?:worked out|work out|calculated|calculate|measured|measure)\b/]] },
  // The analysis questions, answered by ask.mjs.
  { id: 'today', q: "What's happening in the factory today?", p: [[8, /\bcraic\b|\bdid i miss\b|\bhave i missed\b|^(?:is )?(?:all|everything) (?:good|ok|okay|well|fine|grand)$|^how (?:is|are) (?:she|he|they|things) (?:running|doing|going|looking|getting on)\b|\bwhat is the (?:story|score|state of play|situation|latest|news)\b|\bwalking into\b|\b(?:tell|show) (?:my|the) (?:boss|manager|owner|director)\b|\bfor the (?:monday |morning |weekly )?meeting\b|\bbring me up to (?:date|speed)\b|\bfill me in\b/], [6, /\b(?:happening|briefing|brief me|summary|summarise|sum (?:it )?up|overview|status|update me|catch me up|what is new|any news)\b/], [6, /\bhow (?:are|is) (?:we|things|it|everything|the factory|the site|the floor|business|today) ?(?:doing|going|looking)?\b|\bhow (?:was|is) (?:today|yesterday|the day|the week)\b|\bwhat is going on\b/]] },
  { id: 'changed', q: 'What changed against last week?', p: [[8, /\bis (?:this|the) (?:week|month) (?:any )?(?:better|worse|up|down)\b|\btrend(?:s|ing)?\b|\b(?:getting|going) (?:better|worse)\b(?!.*@asset)/], [8, /\b(?:beat|better|worse|more|less|fewer|up|down)\b.*\b(?:than |on |against )?last week\b/], [7, /\bchanged\b|\bwhat (?:is|are) changing\b|\b(?:any|the|recent|big|biggest|main) changes?\b|\bdifferent\b|\bcompared?\b.*\b(?:week|before|month)\b|\b(?:against|than|versus|vs|since) last week\b/]] },
  { id: 'output', q: 'Why is output down?', p: [[9, /\bwhy\b.*\b(?:output|production|throughput|we|parts|numbers)\b.*\b(?:down|drop\w*|fall\w*|fell|fewer|less|lower|declin\w*|decreas\w*|slow\w*|behind|low|short|under)\b/], [7, /\b(?:output|production|throughput)\b.*\b(?:down|drop\w*|fall\w*|fell|fewer|less|lower|declin\w*|decreas\w*|behind|low)\b/], [6, /\b(?:behind|under|below|missed|missing) (?:the |our )?(?:target|plan)\b|\bwhat is slowing us\b/]] },
  { id: 'unitcost', q: 'What is our cost per unit?', p: [[14, /\b(?:cost|costs|price)\b.*\b(?:per|a|each|every|one)\b.{0,8}\b(?:unit|part|piece|cycle)\b|\b(?:unit|part) costs?\b/]] },
  { id: 'cost', q: 'Which robot costs us the most?', p: [[7, /\b(?:which|what)\b.*\b(?:costs?|costing|expensive|dearest)\b|\bmost expensive\b|\brunning costs?\b/], [4, /\bcosts?\b|\bspend(?:ing)?\b|\bmoney\b/]] },
  { id: 'weakest', q: 'Which assets are not paying back?', p: [[9, /\bwhich\b.*\b(?:replace|get rid of|retire|scrap|sell|drop)\b/], [8, /\broi\b|\bpay(?:ing|s)? (?:us )?back\b|\bpayback\b|\bpaid back\b|\breturn on\b|\bnot worth\b|\bwaste of money\b|\bearning\b/]] },
  { id: 'downtime', q: 'How much output did we lose to downtime?', p: [[12, /\bdamage in (?:euro|money)\b|\bdown in (?:money|euro)\b|\bhow much (?:are|have) we (?:down|lost|losing)\b/], [8, /\bdowntime\b|\blost (?:output|parts|time|hours|production|money)\b|\b(?:lost|lose|losing)\b.*\b(?:output|parts|time|money|production|stops?|waiting|faults?)\b/], [7, /\bhow (?:much|long|many)\b.*\b(?:lost|lose|losing|waiting|idle|not running|not working)\b/], [14, /\bstop(?:s|ping|ped)?\b.*\b(?:cost|costs|costing)\b|\b(?:cost|costs|costing)\b.*\bstops?\b/], [12, /\b(?:cost|costing|losing|lose|lost|wast\w+)\b.*\btime\b|\btime\b.*\b(?:lost|wasted)\b/]] },
  { id: 'faults', q: 'Which assets have the most faults?', p: [[8, /\b(?:most|many|which|what)\b.*\b(?:faults?|failures?|fails?|failed|failing|errors?|breaks? down|breakdowns?)\b/], [5, /\bfaults?\b|\bfailures?\b|\bfailed tasks?\b|\berrors?\b/]] },
  { id: 'unusual', q: 'Is anything unusual?', p: [[8, /\bunusual\b|\banomal\w+\b|\bstrange\b|\bodd\b|\bweird\b|\babnormal\b|\bout of the ordinary\b/]] },
  { id: 'maintenance', q: 'What maintenance comes first?', p: [[7, /\bmaintenance\b|\bmaintain\b|\bservicing\b|\binspect\w*\b|\bupkeep\b|\boverhaul\b|\brepairs? (?:first|needed|to do)\b/], [4, /\bservice\b|\brepairs?\b/]] },
  { id: 'util10', q: 'What if utilisation went up 10%?', p: [[8, /\bwhat if\b|\bif (?:we|utilisation|i)\b.*\b(?:more|up|increased?|10)\b|\butilisation\b.*\b(?:up|more|increase|raise)\b/]] },
  { id: 'compare', q: 'How do the robots compare?', p: [[9, /\b(?:which|what)\b.*\b(?:robot|machine|cell|arm)s?\b.*\b(?:best|worst|weakest|strongest|top|bottom|slowest|fastest|busiest|least)\b|\b(?:best|worst|top|weakest|busiest|slowest|fastest) (?:robot|machine|cell|arm|performer)\b|\bcompare\b.*\b(?:robots?|cells?|arms?|machines?)\b|\brank\b|\bhow do the (?:robots|cells) compare\b/]] },
  { id: 'line', q: 'Which line is doing worst?', p: [[8, /\b(?:which|what|worst|best) (?:line|area)\b|\blines?\b.*\b(?:worst|behind|best|slowest|furthest)\b/]] },
  { id: 'invest', q: 'Where should we add a robot?', p: [[8, /\b(?:add|buy|get|need|another|new|second|extra)\b.{0,12}\b(?:robot|arm|cobot)\b|\bbottleneck\b|\bcapacity\b|\bslowest (?:robot|cell|step)\b|\bwhat (?:is )?holding (?:us|the line) back\b|\bweakest link\b|\bslow(?:s|ing)\b.*\b(?:line|us|production|things)\b|\b(?:can|could) we\b.*\b(?:faster|quicker|more)\b|\bmake more\b/]] },
];
const GREET = /^(?:hi|hello|hey|hiya|howya|good (?:morning|afternoon|evening|day)|morning|afternoon|evening)(?: (?:there|george|all|again))*[.?]*$|^how are you(?: today| doing| george)*\??$/;
const THANKS = /^(?:ok |okay |great |perfect |lovely |brilliant )?(?:thanks|thank you|thank you very much|cheers|ta|nice one|good job|well done|great|perfect|brilliant|got it|ok|okay|grand|good)(?: (?:george|a lot|so much|for that|that is all|that is great|very much))*[.!]*$/;
export const QUESTIONS = Object.fromEntries([...TALK.map(t => [t.id, t.q]), ['hello', 'Hello'], ['thanks', 'Thanks']]);
// Questions about one robot or machine; and those that are about "it": the subject of the last answer, or of the page.
const ON_ASSET = new Set(['problem', 'todo', 'since', 'sure', 'person', 'repair', 'worth', 'stops', 'spares', 'made', 'due', 'power', 'task', 'define']);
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
  const it = /\b(?:it|its|that|this|here|he|she|him|them)\b/.test(q), thisOne = /\b(?:this|here)\b(?: (?:robot|machine|cell|one|arm))?/.test(q) && !/\bthis (?:week|month|morning|shift|year|afternoon|evening)\b/.test(q);
  const subject = row?.id || (thisOne && here?.assetId) || (it && last?.subject) || (it && here?.assetId) || null;
  const mk = (id, o = {}) => ({ id, assetId: ON_ASSET.has(id) || id === 'asset' ? subject : row?.id || null, ...(o.about ? { about: o.about } : {}), ...(order ? { order } : {}) });
  // Short follow-ups: "why?", "and Cell 2?".
  if (/^(?:but |and |so )?(?:why|how come|why is that|why so|why not|for what reason|what caused (?:it|that|this)|what is causing (?:it|that|this)|reason)$/.test(q) || (/^why\b/.test(q) && q.split(' ').length <= 4 && it && !row && last)) {
    if (last?.subject || here?.assetId) return { id: 'problem', assetId: last?.subject || here.assetId, about: 'why' };
    return last ? { id: ['made', 'output', 'today', 'line', 'orders'].includes(last.id) ? 'changed' : 'unusual', assetId: null } : null;
  }
  if (more && row && last?.id && (ON_ASSET.has(last.id) || last.id === 'asset') && /^(?:and|what about|how about|and what about|same for|and for|or)(?: for)?(?: the)? @asset$/.test(q)) return { id: last.id === 'found' ? 'problem' : last.id, assetId: row.id, ...(last.about ? { about: last.about } : {}) };
  if (more && last?.id === 'made' && whenIn(q)) return { id: 'made', assetId: null, about: whenIn(q) };

  let best = null, n = 0;
  for (const T of TALK) { let s = 0; for (const [w, re] of T.p) if (re.test(q)) s += w; if (s > n) { n = s; best = T.id; } }
  const fig = figureIn(q), word = wordIn(q);
  // What a word means: a figure or one of Halberd's own words. "What is OEE?" too: a question that is the word and
  // nothing else. "Our downtime" is not that: it asks for the week's figure, which has an answer of its own.
  const term = /^(?:what is|what are|define|explain|describe)( an?| the| our| my| your| its)? (.+)$/.exec(q), re = fig ? FIGURE.find(([k]) => k === fig)[1] : word ? WORDS[word].re : null;
  const alone = term && re && !term[2].replace(re, ' ').replace(/\b(?:here|exactly|then|now|right|today|this week|in halberd|for|on|of|at|figure|number|score|stops?|s)\b|@asset|'/g, ' ').trim();
  if (alone && ['volume', 'throughput'].includes(fig) && whenIn(q)) return mk('made', { about: whenIn(q) });
  if (best === 'define' || (alone && !(/our|my|the/.test(term[1] || '') && ['quality', 'power', 'downtime', 'unitcost', 'weakest', 'stops', 'found'].includes(best)))) {
    if (fig) return mk('define', { about: fig }); if (word) return mk('define', { about: word });
    if (best === 'define') best = null;
  }
  if (!best && fig && (row || /\b(?:our|we|what|how|is)\b/.test(q) || q.split(' ').length <= 3)) return mk('define', { about: fig });
  if (!best && word && q.split(' ').length <= 3) return mk('define', { about: word });
  if (subject && best && ABOUT_IT.has(best)) return mk(best);
  if (row) {
    if (best === 'cannot' || best === 'orders') return mk(best);
    if (['first', 'found', 'maintenance', 'faults', 'unusual'].includes(best)) return mk('problem');
    if (best === 'cost' || best === 'weakest' || best === 'unitcost') return { id: 'asset', assetId: row.id, about: 'cost' };
    if (best && ON_ASSET.has(best)) return mk(best, { about: best === 'made' ? whenIn(q) : null });
    if (fig && /\b(?:how|what)\b/.test(q)) return mk('define', { about: fig });
    return { id: 'asset', assetId: row.id };
  }
  if (!best) return n0Words(q) && it && subject ? { id: 'asset', assetId: subject } : null;
  // "What is wrong with it?" with nothing to be "it" is a question about the whole floor.
  if (best === 'todo' || best === 'problem') return { id: subject ? best : best === 'todo' ? 'first' : 'found', assetId: subject };
  if (ABOUT_IT.has(best) && !subject) return best === 'worth' ? { id: 'downtime', assetId: null } : best === 'person' ? { id: 'found', assetId: null, about: 'person' } : best === 'sure' ? { id: 'reads', assetId: null } : null;
  if (best === 'stops' && it && subject) return { id: 'stops', assetId: subject };
  if (best === 'made') return mk('made', { about: whenIn(q) || (/\bon (?:track|target|plan)\b|\bto plan\b/.test(q) ? 'plan' : null) });
  return mk(best);
}
const whenIn = q => /\byesterday\b/.test(q) ? 'yesterday' : /\blast week\b/.test(q) ? 'lastweek' : /\bweek\b/.test(q) ? 'week' : /\btoday\b|\bso far\b|\bthis morning\b|\bnow\b/.test(q) ? 'today' : null;
const n0Words = q => q.split(' ').length <= 6;

// ---- Answering -----------------------------------------------------------------------------------------------------------------
const askable = (id, assetId = null, q = null, about = null) => ({ id, assetId, ...(about ? { about } : {}), q: q || QUESTIONS[id] });
const shortName = n => { const i = String(n).search(SHORT); return i >= 3 ? n.slice(0, i) : n; };
// The name people use for it: "Cell 3" for "Cell 3: deburr and pack", unless a machine or another robot shares it.
export function sayName(row, rows = []) {
  if (!row) return 'it';
  const s = shortName(row.name); return s !== row.name && rows.filter(r => shortName(r.name) === s && (r.kind !== 'machine' || row.kind === 'machine')).length === 1 ? s : row.name;
}

export function reply(turn, ctx = {}) {
  const rows = ctx.rows || [], machines = ctx.machines || [], all = [...rows, ...machines], tz = ctx.tz || 'UTC';
  const id = turn?.id, asset = turn?.assetId ? all.find(r => r.id === turn.assetId) || null : null, F = ctx.findings || null;
  const day = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
  const dshort = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  const clock = t => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
  const name = r => sayName(r, all), per = ctx.period || 'in the last 7 days', page = f => `#/finding/${encodeURIComponent(f.id)}`;
  const out = o => ({ id, period: '', enough: true, blocks: [], next: [], follow: [], subject: asset?.id || null, finding: null, q: QUESTIONS[id] || '', ...o });
  const mine = asset && F ? F.filter(f => f.subject === asset.id) : [], openOnes = mine.filter(f => f.open);
  const lead = f => `${name(all.find(r => r.id === f.subject) || { name: f.name })}: ${low(f.title)}.`;
  const sure = f => f.sure === 'clear' ? 'The change in the readings is clear' : f.sure === 'likely' ? 'The readings have likely changed' : 'It is early: only a few readings show it';
  const stage = f => ({ new: 'Nobody has confirmed it yet.', confirmed: `${f.steps.confirmed?.by || 'Someone'} confirmed it. No repair is approved yet.`,
    approved: `${f.steps.approved?.by || 'Someone'} approved the repair on ${f.steps.approved ? dshort(f.steps.approved.at) : 'an earlier day'}${f.steps.approved?.owner ? ` and ${f.steps.approved.owner} has it` : ''}. Nobody has marked it done.`,
    checking: `${f.steps.done?.by || 'Someone'} marked it done on ${f.steps.done ? dshort(f.steps.done.at) : 'an earlier day'}. I need ${pl(f.result?.need || 1, 'more running hour')} to check it.`,
    still: 'It was repaired, but the readings still show it.' })[f.state] || '';
  const wrap = a => asset ? withNotes(a, ctx, asset.id) : a;

  if (id === 'hello') {
    const o = opening(ctx, null);
    return out({ q: 'Hello', blocks: [B('say', `Hello. ${o.text}`)], follow: o.ask });
  }
  if (id === 'thanks') return out({ q: 'Thanks', blocks: [B('say', 'You\'re welcome.')] });
  if (id === 'who') return out({ blocks: [B('say', 'I\'m George, Halberd\'s assistant. I read what the robots and machines on this site record, and I answer from it.'),
    B('say', 'I work from built-in rules and sums. I\'m not a language model, so when the data can\'t answer something I say so.'),
    B('say', 'I can suggest a job, but a person approves it. I can\'t start, stop or change a machine.'),
    B('say', 'The name is Saint George\'s. The armourers of Florence had him carved for a niche with his shield, which is why I stand in one.')], follow: [askable('help'), askable('reads')] });
  if (id === 'help') return out({ blocks: [B('say', 'Ask in your own words. From this site\'s data I can tell you about:'),
    B('say', 'Today: parts made, which robots are working, whether the orders go out on time and how the last shift went.'),
    B('say', 'Problems: what I found, what to do first, why a robot stopped and whether a repair worked.'),
    B('say', 'Money: what a robot costs, what stopped time costs and what a repair gave back.'),
    B('say', 'Any robot or machine by its name, and what a figure such as OEE means.')], follow: [askable('first'), askable('found'), askable('orders')] });
  if (id === 'reads') return out({ blocks: [B('say', 'Each robot is read 10 times a second and kept as one summary an hour. Machines send an hourly summary too.'),
    B('say', 'A robot\'s normal is its own first 3 days. I compare the last 7 days with that.'),
    B('say', 'Every line I give says what it is. A fact was read, calculated is worked out from readings, and an estimate has a price or a typical value in it.'),
    ...(ctx.site?.demo ? [B('say', 'This is the demo factory, so all of its data is simulated.')] : [])],
    next: [{ text: 'See how every figure is worked out', href: '#/definitions' }], follow: [askable('found'), askable('who')] });
  if (id === 'cannot') return out({ q: 'Can you control a robot?', blocks: [B('say', `I can't start, stop or change a machine. If ${asset ? name(asset) : 'something'} is unsafe, use the emergency stop beside it.`),
    B('say', 'What I can do is suggest the job. When someone approves it, it becomes a task with an owner and a due date.')], next: [{ text: 'Open Tasks', href: '#/tasks' }], follow: [askable('first'), askable('fleet')] });

  if (id === 'task') {
    const f = openOnes[0];
    return wrap(out({ q: asset ? `Give someone the job on ${name(asset)}` : QUESTIONS.task, finding: f?.id || null, blocks: [B('say', f ? `Open the finding "${low(f.title)}" and press Approve the repair: it becomes a task with an owner and a due date.` : 'I suggest a job from what I find, and it becomes a task once a person approves it. You can also write your own on Tasks.'),
      B('say', 'I don\'t make or send tasks myself.')], next: [f ? { text: 'Open the finding', href: page(f) } : { text: 'Open Tasks', href: '#/tasks' }], follow: [askable('first'), askable('found')] }));
  }

  if (id === 'send') return out({ blocks: [B('say', 'I can\'t send, print or order anything myself.'), B('say', 'The weekly report is on Reports, ready to print or send on. A routine can tell people by email, Teams or Slack when something happens on the floor.')],
    next: [{ text: 'Open Reports', href: '#/reports' }, { text: 'Open Routines', href: '#/rules' }], follow: [askable('today'), askable('spares')] });

  // ---- One robot or machine -----------------------------------------------------------------------------------------------------
  if (id === 'asset') {
    if (!asset) return out({ enough: false, q: 'That robot', blocks: [B('fact', 'There is no robot or machine by that name on this site.')], follow: [askable('fleet')] });
    if (turn.about === 'cost' && asset.kind !== 'machine') { const a = ask('asset', ctx, asset.id), money = a.blocks.filter(b => b.kind === 'estimate'); if (money.length) return wrap(out({ q: `What does ${name(asset)} cost us?`, blocks: money, next: [{ text: 'Open Financials', href: '#/financials' }], follow: [askable('cost'), askable('worth', asset.id, `What are its problems costing?`)] })); }
    const f = openOnes[0], blocks = [], r = asset, st = String(r.status || '').toLowerCase();
    const s = r.kind === 'machine' ? (r.level === 'act' || r.level === 'watch' ? 'needs a look' : r.level === 'learning' ? 'is still being learned' : 'is at its normal') : st ? `is ${st}` : 'is not reporting';
    blocks.push(B('fact', `${r.name} ${s}${openOnes.length ? `, with ${openOnes.length === 1 ? 'one thing' : `${openOnes.length} things`} to look at` : r.kind === 'machine' ? '' : ' and every check is at its normal'}.`, r.href));
    if (r.availability != null) blocks.push(B('calculated', `It ran for ${pc(r.availability)} of its planned time ${per}${r.oee != null ? `, with an OEE of ${pc(r.oee)}` : ''}.`));
    if (f) { blocks.push(B('fact', `${f.title}. ${f.now || f.fact}`, page(f))); for (const g of openOnes.slice(1, 3)) blocks.push(B('fact', `${g.title}.`, page(g))); blocks.push(B('recommendation', f.next, page(f))); }
    if (r.service?.days != null) blocks.push(B('prediction', r.service.overdue ? 'Its service is overdue.' : `Its next service is due in about ${pl(r.service.days, 'working day')}.`, '#/maintenance'));
    return wrap(out({ q: `How is ${name(r)} doing?`, period: '', blocks, finding: f?.id || null, next: [{ text: `Open ${name(r)}`, href: r.href }],
      follow: f ? [askable('todo', r.id), askable('worth', r.id), askable('since', r.id)] : [askable('made', r.id, `How many parts did ${name(r)} make?`), askable('due', r.id, `When is its next service?`)] }));
  }
  if (['problem', 'todo', 'since', 'sure', 'person', 'worth'].includes(id)) {
    if (!asset) return out({ enough: false, blocks: [B('say', 'Which robot or machine do you mean? Use its name, like "What is wrong with Cell 3?"')], follow: [askable('first'), askable('found')] });
    const f = openOnes[0] || mine.find(x => x.state === 'fixed') || mine[0], q = { problem: `What is wrong with ${name(asset)}?`, todo: `What should we do about ${name(asset)}?`, since: `When did it start on ${name(asset)}?`, sure: `How sure are you about ${name(asset)}?`, person: `Who is on ${name(asset)}?`, worth: `What is it costing us on ${name(asset)}?` }[id];
    if (!f || (id === 'problem' && !openOnes.length)) {
      const an = (ctx.anom?.list || []).filter(a => a.asset.id === asset.id), checked = F ? 'every check is at its normal' : 'no check is flagged';
      return wrap(out({ q, blocks: [B('fact', `Nothing I can see: ${checked}.`, asset.href), ...an.slice(0, 2).map(a => B('calculated', `One thing is unusual for it: ${a.text}`, asset.href)), ...(f ? [B('fact', `The last one was "${low(f.title)}", ${f.state === 'fixed' ? 'which was repaired and checked' : 'which went back to normal'}.`, page(f))] : [])],
        next: [{ text: `Open ${name(asset)}`, href: asset.href }], follow: [askable('asset', asset.id, `How is ${name(asset)} doing?`), askable('first')] }));
    }
    const more = openOnes.length > 1 ? [B('fact', `It has ${pl(openOnes.length - 1, 'other open finding')}: ${openOnes.slice(1, 3).map(g => low(g.title)).join('; ')}.`, page(openOnes[1]))] : [];
    const base = { q, finding: f.id, next: [{ text: 'Open the finding', href: page(f) }] };
    if (id === 'problem') return wrap(out({ ...base, blocks: [B('fact', `${f.title}. ${f.now || f.fact}`, page(f)), B('calculated', `It began on ${day(f.from)}${f.cut ? ' or before' : ''}. ${f.evidence}. ${sure(f)}; what causes it isn't known until someone looks.`),
      B('recommendation', `${f.next} ${f.why}`, page(f)), ...(stage(f) ? [B('fact', stage(f))] : []), ...more], follow: [askable('todo', asset.id), askable('worth', asset.id), ...(f.check === 'Safety stops' ? [askable('stops', asset.id, 'When did it stop?')] : [askable('sure', asset.id)])] }));
    if (id === 'todo') return wrap(out({ ...base, blocks: [...(f.open ? [B('recommendation', f.next, page(f))] : [B('fact', f.state === 'fixed' ? 'Nothing now: it was repaired and checked.' : 'Nothing now: it went back to normal.', page(f))]), ...(f.open && stage(f) ? [B('fact', stage(f))] : []),
      ...(f.open && ['new', 'confirmed', 'still'].includes(f.state) ? [B('say', 'Open the finding to confirm it and give someone the job. When they mark it done, I check the hours after it.')] : []), ...more], follow: [askable('worth', asset.id), askable('sure', asset.id), askable('first', null, 'What else needs doing?')] }));
    if (id === 'since') return wrap(out({ ...base, blocks: [B('fact', `${f.title}: it began on ${day(f.from)}${f.cut ? ', or before the data starts' : ''}.`, page(f)), B('calculated', `${f.evidence}. I could tell by ${day(f.found)}.`), ...(f.before ? [B('fact', 'It has happened before on this one.', `#/finding/${encodeURIComponent(f.before)}`)] : [])], follow: [askable('todo', asset.id), askable('worth', asset.id)] }));
    if (id === 'sure') return wrap(out({ ...base, blocks: [B('calculated', `${SURE[f.sure]}. ${f.evidence}, against this ${asset.kind === 'machine' ? 'machine' : 'robot'}'s own first days.`, page(f)), B('say', `${sure(f)}. That is about the reading only: what causes it isn't known until someone looks.`)], follow: [askable('todo', asset.id), askable('reads')] }));
    if (id === 'person') return wrap(out({ ...base, blocks: [B('fact', stage(f) || (f.steps.done ? `${f.steps.done.by} marked it done on ${dshort(f.steps.done.at)}.` : 'Nobody is on it: it went back to normal.'), page(f)), ...(f.steps.confirmed && f.state !== 'confirmed' ? [B('fact', `${f.steps.confirmed.by} confirmed it on ${dshort(f.steps.confirmed.at)}.`)] : [])], follow: [askable('todo', asset.id)] }));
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
    const I = ctx.issues || [], top = I[0], f = top && F ? findFinding(F, top.id) : null, W = ctx.waiting || [];
    const text = i => { const g = F ? findFinding(F, i.id) : null, r = all.find(x => x.id === i.subject); return `${name(r || { name: i.name })}: ${low(g ? g.title : i.title)}.`; };
    if (!top) return out({ blocks: [B('fact', `Nothing needs anyone: every check on ${pl(all.length, 'robot and machine', 'robots and machines')} is at its normal.`), ...(W.length ? [B('fact', `${pl(W.length, 'suggested job')} ${W.length === 1 ? 'waits' : 'wait'} for someone to approve ${W.length === 1 ? 'it' : 'them'}.`, '#/tasks')] : [])], follow: [askable('made'), askable('due')] });
    const r = all.find(x => x.id === top.subject);
    return out({ subject: top.subject, finding: f?.id || null, blocks: [B('recommendation', `Start with ${name(r || { name: top.name })}: ${low(f ? f.title : top.title)}.`, f ? page(f) : r?.href), B('fact', f?.now || f?.fact || top.fact, r?.href), ...(f ? [B('recommendation', f.next, page(f))] : []),
      ...(f && f.state !== 'new' && stage(f) ? [B('fact', stage(f))] : []), ...I.slice(1, 4).map(i => B('fact', `Then ${text(i)}`, F && findFinding(F, i.id) ? page(findFinding(F, i.id)) : all.find(x => x.id === i.subject)?.href)),
      ...(W.length ? [B('fact', `${pl(W.length, 'suggested job')} ${W.length === 1 ? 'waits' : 'wait'} for someone to approve ${W.length === 1 ? 'it' : 'them'}.`, '#/tasks')] : [])],
      next: [{ text: 'Open Findings', href: '#/findings' }], follow: [askable('worth', top.subject, `What is ${name(r || { name: top.name })} costing us?`), askable('since', top.subject), askable('found')] });
  }
  if (id === 'found') {
    if (!F) return out({ enough: false, blocks: [B('fact', 'There is no findings record yet: it starts after a robot\'s first 3 days.')], follow: [askable('today')] });
    const open = F.filter(f => f.open), fixed = F.filter(f => f.state === 'fixed'), won = fixed.find(f => f.value.verified?.parts > 0);
    const blocks = [B('fact', open.length ? `${Pl(open.length, 'finding')} ${open.length === 1 ? 'is' : 'are'} open on ${pl(new Set(open.map(f => f.subject)).size, 'robot or machine', 'robots and machines')}${fixed.length ? `, and ${fixed.length === 1 ? 'one repair has' : `${fixed.length} repairs have`} been checked and held` : ''}.` : fixed.length ? `Nothing is open. ${Pl(fixed.length, 'repair')} ${fixed.length === 1 ? 'has' : 'have'} been checked and held.` : 'Nothing: every check is at its normal.', '#/findings')];
    if (won) blocks.push(B('calculated', `The repair on ${name(all.find(r => r.id === won.subject) || { name: won.name })} gave back about ${pl(won.value.verified.parts, 'part')}${won.value.verified.eur ? `, worth ${eur(won.value.verified.eur)},` : ''} in the ${n0(won.value.verified.hours)} running hours after it.`, page(won)));
    if (turn.about === 'person') { const on = open.filter(f => f.steps.approved); blocks.push(...(on.length ? on.slice(0, 4).map(f => B('fact', `${lead(f)} ${stage(f)}`, page(f))) : [B('fact', 'Nobody has taken one on yet.')])); }
    else blocks.push(...open.slice(0, 4).map(f => B('fact', `${lead(f)} ${f.evidence}.`, page(f))));
    if (open.length > 4) blocks.push(B('fact', `And ${n0(open.length - 4)} more.`, '#/findings'));
    return out({ blocks, subject: open[0]?.subject || null, finding: open[0]?.id || null, next: [{ text: 'Open Findings', href: '#/findings' }], follow: [askable('first'), askable('repair'), askable('downtime')] });
  }
  if (id === 'repair') {
    const list = (asset ? mine : F || []).filter(f => f.steps.done).sort((a, b) => b.steps.done.at - a.steps.done.at), f = list[0];
    if (!f) return out({ q: asset ? `Did the repair on ${name(asset)} work?` : QUESTIONS.repair, blocks: [B('fact', `No repair is recorded${asset ? ` on ${name(asset)}` : ' yet'}, so there is nothing to check.`, asset?.href), B('say', 'When someone marks a job done, I read the running hours after it and say whether it held.')], next: [{ text: 'Open Tasks', href: '#/tasks' }], follow: [askable('first'), askable('found')] });
    const r = all.find(x => x.id === f.subject), d = f.steps.done, what = `${d.by || 'Someone'} ${d.what === 'Task closed' ? 'closed the job' : d.what === 'Replaced a part' ? 'replaced a part' : low(d.what || 'repaired it')} on ${name(r || { name: f.name })} on ${day(d.at)}${d.note ? `: ${low(d.note).replace(/\.$/, '')}` : ''}.`;
    const again = f.after && F.find(x => x.id === f.after && x.open), v = f.value.verified, blocks = [];
    if (f.state === 'fixed') blocks.push(B('calculated', `Yes, it held: ${low(f.check)} was back to normal in the ${pl(f.result?.ran || 24, 'running hour')} I checked after it.`, page(f)));
    else if (f.state === 'checking') blocks.push(B('calculated', `Too early to say. I need ${pl(f.result?.need || 1, 'more running hour')} before I can tell.`, page(f)));
    else blocks.push(B('calculated', `No. The readings after it still show ${low(f.check)} away from normal.`, page(f)));
    blocks.push(B('fact', what, page(f)));
    if (v?.parts > 0) blocks.push(B('calculated', `The faster pace gave back about ${pl(v.parts, 'part')}${v.eur ? `, worth ${eur(v.eur)},` : ''} in those hours.${f.cost?.eur != null || f.cost?.hours != null ? ` The repair took ${[f.cost.hours != null ? `${f.cost.hours} hours of work` : '', f.cost.eur != null ? `${eur(f.cost.eur)} of parts` : ''].filter(Boolean).join(' and ')}.` : ''}`, page(f)));
    if (again) blocks.push(B('fact', `But it is flagged again since ${day(again.from)}, so look at it once more.`, page(again)));
    return out({ q: asset ? `Did the repair on ${name(asset)} work?` : QUESTIONS.repair, subject: f.subject, finding: again ? again.id : f.id, blocks, next: [{ text: 'Open the finding', href: page(f) }], follow: again ? [askable('todo', f.subject, `What should we do about ${name(r || { name: f.name })} now?`), askable('found')] : [askable('found'), askable('first')] });
  }

  // ---- The floor -------------------------------------------------------------------------------------------------------------------
  if (id === 'stops') {
    const end = ctx.now || 0, q = asset ? `Why does ${name(asset)} stop?` : 'What stopped this week?';
    if (asset && asset.kind === 'machine') return reply({ id: 'problem', assetId: asset.id }, ctx);
    if (asset && ctx.stopsOf) {
      const s = ctx.stopsOf(asset.id).filter(x => x.at > end - 7 * DAY && !/program/i.test(x.kind)).sort((a, b) => b.at - a.at), f = openOnes.find(x => x.check === 'Safety stops');
      if (!s.length) return wrap(out({ q, period: 'in the last 7 days', blocks: [B('fact', `${name(asset)} had no safety stops in the last 7 days.`, asset.href)], follow: [askable('asset', asset.id, `How is ${name(asset)} doing?`), askable('downtime')] }));
      const secs = s.map(x => x.seconds).filter(v => v != null), known = secs.length ? ` They took ${n0(secs.reduce((a, b) => a + b, 0))} seconds in all.` : '';
      return wrap(out({ q, period: 'in the last 7 days', finding: f?.id || null, blocks: [...(f ? [B('fact', `${f.title}: ${f.fact.replace(/\.\s.*$/, '')}.`, page(f))] : [B('fact', `${name(asset)} stopped ${s.length === 1 ? 'once' : `${n0(s.length)} times`}. No one sign comes up each time.`, asset.href)]),
        B('fact', `The last was on ${day(s[0].at)} at ${clock(s[0].at)}.${known}`), ...(s[0].signs?.length ? [B('calculated', `Just before it: ${s[0].signs.map(x => x.text).join('; ')}.`)] : []), ...(f ? [B('recommendation', f.next, page(f))] : [])],
        next: [{ text: f ? 'Open the finding' : `Open ${name(asset)}`, href: f ? page(f) : asset.href }], follow: [askable('worth', asset.id), askable('todo', asset.id), askable('downtime')] }));
    }
    const S = (ctx.safety || []).filter(e => e.at > end - 7 * DAY);
    if (!ctx.safety) return ask('downtime', ctx);
    if (!S.length) return out({ q, period: 'in the last 7 days', blocks: [B('fact', 'No safety stops and nobody in a safety field in the last 7 days.', '#/safety')], follow: [askable('fleet'), askable('downtime')] });
    const by = new Map(); for (const e of S) by.set(e.id, (by.get(e.id) || 0) + 1);
    const rank = [...by].sort((a, b) => b[1] - a[1]), top = all.find(r => r.id === rank[0][0]), f = F?.find(x => x.open && x.check === 'Safety stops');
    return out({ q, period: 'in the last 7 days', subject: top?.id || null, finding: f?.id || null, blocks: [B('fact', `${Pl(S.length, 'safety event')}: ${rank.slice(0, 4).map(([k, n]) => `${n0(n)} on ${name(all.find(r => r.id === k) || { name: k })}`).join(', ')}.`, '#/safety'),
      B('fact', `The last was ${low(S[0].what)} on ${name(all.find(r => r.id === S[0].id) || { name: S[0].name || S[0].id })}, ${day(S[0].at)} at ${clock(S[0].at)}.`), ...(f ? [B('calculated', `${lead(f)} ${f.evidence}.`, page(f)), B('recommendation', f.next, page(f))] : [])], next: [{ text: 'Open Safety', href: '#/safety' }], follow: [...(top ? [askable('stops', top.id, `Why does ${name(top)} stop?`)] : []), askable('downtime')] });
  }
  if (id === 'fleet') {
    const bots = rows.filter(r => r.kind !== 'machine'); if (!bots.length) return out({ enough: false, blocks: [B('fact', 'No robot is connected yet.')], next: [{ text: 'Connect a robot', href: '#/connect' }] });
    const on = bots.filter(r => r.status === 'Working'), rest = new Map(); for (const r of bots) if (r.status !== 'Working') rest.set(r.status || 'Offline', [...(rest.get(r.status || 'Offline') || []), name(r)]);
    const bad = machines.filter(m => m.level === 'act' || m.level === 'watch');
    return out({ period: 'at the last reading', blocks: [B('fact', on.length === bots.length ? `All ${n0(bots.length)} robots are working.` : `${n0(on.length)} of ${pl(bots.length, 'robot')} ${on.length === 1 ? 'is' : 'are'} working.`, '#/fleet'), ...[...rest].map(([s, l]) => B('fact', `${s}: ${l.slice(0, 6).join(', ')}${l.length > 6 ? ` and ${n0(l.length - 6)} more` : ''}.`)),
      ...(machines.length ? [B('fact', bad.length ? `${n0(bad.length)} of ${pl(machines.length, 'machine')} ${bad.length === 1 ? 'needs' : 'need'} a look: ${bad.slice(0, 4).map(name).join(', ')}.` : `${machines.length === 1 ? 'The machine is' : `All ${n0(machines.length)} machines are`} at ${machines.length === 1 ? 'its' : 'their'} normal.`)] : [])],
      next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('first'), askable('made'), askable('downtime')] });
  }
  if (id === 'compare') {
    const L = rows.filter(r => r.kind !== 'machine' && (r.oee ?? r.availability) != null).map(r => ({ r, v: r.oee ?? r.availability })).sort((a, b) => b.v - a.v), what = rows.some(r => r.oee != null) ? 'OEE' : 'uptime';
    if (L.length < 2) return out({ enough: false, blocks: [B('fact', 'There are not two robots with a full week to compare yet.')], follow: [askable('fleet')] });
    const [a, z] = [L[0], L.at(-1)], mid = L.slice(1, -1);
    return out({ period: per, subject: z.r.id, blocks: [B('calculated', `${name(a.r)} did best, with ${what === 'OEE' ? 'an OEE' : 'an uptime'} of ${pc(a.v)}. ${name(z.r)} did worst, at ${pc(z.v)}.`, z.r.href), ...(mid.length ? [B('calculated', `Between them: ${mid.slice(0, 4).map(x => `${name(x.r)} ${pc(x.v)}`).join(', ')}${mid.length > 4 ? ` and ${n0(mid.length - 4)} more` : ''}.`)] : []),
      ...(F?.some(f => f.open && f.subject === z.r.id) ? [B('fact', `Open on ${name(z.r)}: ${low(F.find(f => f.open && f.subject === z.r.id).title)}.`, page(F.find(f => f.open && f.subject === z.r.id)))] : [])],
      next: [{ text: 'Open Fleet', href: '#/fleet' }], follow: [askable('problem', z.r.id, `What is wrong with ${name(z.r)}?`), askable('define', null, 'What is OEE?', 'oee'), askable('cost')] });
  }
  if (id === 'made') {
    const M = ctx.made, w = turn.about; if (asset) {
      const x = ctx.changed?.byAsset?.find(a => a.asset.id === asset.id);
      if (!x) return out({ enough: false, q: `How much did ${name(asset)} make?`, blocks: [B('fact', `${name(asset)} has no two full weeks of parts to count yet.`, asset.href)], follow: [askable('made')] });
      return wrap(out({ q: `How much did ${name(asset)} make?`, period: 'in the last 7 days', blocks: [B('fact', `${n0(x.now)} units, ${Math.abs(x.diff) < 1 ? 'the same as' : `${n0(Math.abs(x.diff))} ${x.diff > 0 ? 'more' : 'fewer'} than`} the week before.`, asset.href)], next: [{ text: `Open ${name(asset)}`, href: asset.href }], follow: [askable('made', null, 'And the whole site?'), askable('changed')] }));
    }
    if (!M) { const a = ask(ctx.lines?.length ? 'line' : 'changed', ctx); return { ...a, q: QUESTIONS.made, follow: [askable('output'), askable('orders')], subject: null, finding: null }; }
    const unit = M.unit || 'part', worth = v => v != null && M.eurPerPart > 0 ? `, worth ${eur(v * M.eurPerPart)}` : '', T = M.today, blocks = [];
    const today = () => T && [B('fact', `${Pl(T.parts, unit)} so far today${worth(T.parts)}.`, '#/production'), ...(T.last ? [B('calculated', `That is ${Math.abs(T.parts / T.last - 1) < 0.005 ? 'level with' : `${pc(Math.abs(T.parts / T.last - 1))} ${T.parts > T.last ? 'more' : 'fewer'} than`} the same time last ${T.day || 'week'}.`)] : [])];
    const yest = () => M.yesterday && [B('fact', `${Pl(M.yesterday.parts, unit)} yesterday${worth(M.yesterday.parts)}.`, '#/production'), ...(M.yesterday.last ? [B('calculated', `The same day a week earlier made ${n0(M.yesterday.last)}.`)] : [])];
    const week = () => M.week != null && [B('fact', `${Pl(M.week, unit)} in the last 7 days${worth(M.week)}.`, '#/production'), ...(M.before ? [B('calculated', `That is ${n0(Math.abs(M.week - M.before))} ${M.week >= M.before ? 'more' : 'fewer'} than the 7 days before (${n0(M.before)}).`)] : [])];
    const lines = (ctx.lines || []).filter(L => L.target).map(L => B('fact', `${L.id}: ${n0(L.done)} of ${n0(L.target)}, ${pc(L.share)} of target ${per}.`));
    blocks.push(...((w === 'yesterday' ? yest() : w === 'lastweek' ? M.before != null && [B('fact', `${Pl(M.before, unit)} in the 7 days before this week${worth(M.before)}.`, '#/production')] : w === 'week' ? week() : null) || [...(today() || []), ...(week() || [])]), ...lines);
    if (!blocks.length) return out({ enough: false, blocks: [B('fact', 'No parts counted yet.')] });
    if (w === 'plan' && ctx.orders?.rows?.length) { const late = ctx.orders.rows.filter(o => o.late).length; blocks.push(B('prediction', late ? `${Pl(late, 'order')} would finish late at this pace.` : 'Every open order finishes on time at this pace.', '#/production')); }
    return out({ q: w === 'yesterday' ? 'How many parts did we make yesterday?' : w === 'week' ? 'How many parts did we make this week?' : w === 'plan' ? 'Are we on plan?' : 'How many parts have we made today?', blocks, next: [{ text: 'Open Production', href: '#/production' }],
      follow: [askable('changed'), askable('orders'), w === 'week' ? askable('downtime') : askable('made', null, 'And this week?', 'week')] });
  }
  if (id === 'orders') {
    const O = ctx.orders; if (!O?.rows?.length) return out({ enough: false, blocks: [B('fact', O?.done ? 'Every order entered here is finished.' : 'No orders are entered, so I can\'t say when one will finish.')], next: [{ text: 'Add an order', href: '#/production' }], follow: [askable('made')] });
    const rowsO = turn.order ? O.rows.filter(o => o.name.toLowerCase() === turn.order.toLowerCase()) : O.rows, late = O.rows.filter(o => o.late);
    const line = o => `${o.name}: ${o.end ? `finishes ${dshort(o.end)}` : 'does not fit the next three weeks'}${o.due ? `, due ${dshort(o.due)}` : ', no due date'}${o.left ? `, ${n0(o.left)} still to make` : ''}.`;
    if (turn.order && !rowsO.length) return out({ q: `Will ${turn.order} be on time?`, blocks: [B('fact', `${turn.order} is finished or no longer open.`, '#/production')], follow: [askable('orders')] });
    return out({ q: turn.order ? `Will ${turn.order} be on time?` : QUESTIONS.orders, period: 'at the line\'s pace over the last 7 days', blocks: [turn.order ? B('prediction', `${rowsO[0].late ? 'No, at this pace it finishes late.' : 'Yes, at this pace.'} ${line(rowsO[0])}`, '#/production')
      : B('prediction', late.length ? `${n0(late.length)} of ${pl(O.rows.length, 'open order')} would finish late at this pace.` : `Yes: ${O.rows.length === 1 ? 'the open order finishes' : `all ${n0(O.rows.length)} open orders finish`} on time at this pace.`, '#/production'),
      ...(turn.order ? [] : O.rows.slice(0, 5).map(o => B('prediction', line(o)))), ...((turn.order ? rowsO[0].late : late.length) && O.extraHours ? [B('recommendation', `About ${pl(Math.ceil(O.extraHours), 'extra hour')} of running would bring ${late.length === 1 ? 'it' : 'them'} in on time.`, '#/production')] : [])],
      next: [{ text: 'Open Production', href: '#/production' }], follow: [askable('made'), askable('invest', null, 'What is holding the line back?')] });
  }
  if (id === 'spares') {
    const S = ctx.spares; if (!S?.length) return out({ blocks: [B('calculated', 'Nothing to order: no joint is on course to reach its limit.', '#/maintenance')], follow: [askable('due'), askable('maintenance')] });
    const wk = w => w < 1 ? 'under a week' : `about ${pl(Math.round(w), 'week')}`, own = asset ? S.filter(s => s.id === asset.id) : S, x = own[0];
    if (!x) return out({ q: `Does ${name(asset)} need spare parts?`, blocks: [B('calculated', `Nothing to order for ${name(asset)}: no joint on it is on course to reach its limit.`, asset.href)], follow: [askable('spares'), askable('due')] });
    return out({ subject: x.id, blocks: [...own.slice(0, 4).flatMap(s => [B('prediction', `${s.part} for ${s.name}: at its current rise the ${low(s.joint)} joint reaches its limit in ${wk(s.weeksLeft)}.`, s.href),
      ...(s.leadTimeWeeks != null ? [B('recommendation', `${s.urgent ? 'Order it now' : `Order it in ${wk(s.orderInWeeks)}`}: it takes ${pl(s.leadTimeWeeks, 'week')} to arrive${s.priceEur ? ` and costs about ${eur(s.priceEur)}` : ''}.`, '#/maintenance')] : [])])], next: [{ text: 'Open Maintenance', href: '#/maintenance' }], follow: [askable('problem', x.id, `What is wrong with ${name(all.find(r => r.id === x.id) || { name: x.name })}?`), askable('due')] });
  }
  if (id === 'due') {
    const D = (asset ? [asset] : rows).filter(r => r.service && (r.service.overdue || r.service.days != null)).sort((a, b) => (a.service.overdue ? -1 : a.service.days) - (b.service.overdue ? -1 : b.service.days));
    if (!D.length) return out({ enough: false, blocks: [B('fact', asset ? `No service interval is set for ${name(asset)}.` : 'No service interval is set.')], next: [{ text: 'Set the service interval', href: '#/settings' }], follow: [askable('maintenance')] });
    return out({ q: asset ? `When is ${name(asset)}'s next service?` : QUESTIONS.due, blocks: D.slice(0, 5).map(r => B('prediction', r.service.overdue ? `${r.name}: overdue by ${pl(Math.round(Math.abs(r.service.hours)), 'running hour')}.` : `${r.name}: in about ${pl(r.service.days, 'working day')} (${pl(Math.round(r.service.hours), 'running hour')}).`, r.href)), next: [{ text: 'Open Maintenance', href: '#/maintenance' }], follow: [askable('maintenance'), askable('spares')] });
  }
  if (id === 'power') {
    const P = (ctx.power || []).filter(p => !asset || p.id === asset.id); if (!P.length) return out({ enough: false, blocks: [B('fact', asset ? `${name(asset)} doesn't report its energy.` : 'No robot here reports its energy.')], follow: [askable('cost')] });
    const kwh = P.reduce((n, p) => n + p.kwh, 0), e = P.some(p => p.eur != null) ? P.reduce((n, p) => n + (p.eur || 0), 0) : null, up = P.filter(p => p.perPartWh && p.basePerPartWh).map(p => ({ p, d: p.perPartWh / p.basePerPartWh - 1 })).sort((a, b) => b.d - a.d)[0];
    return out({ period: 'in the last 7 days', blocks: [B('fact', `${P.length === 1 ? name(P[0]) : `The ${n0(P.length)} robot arms`} used ${kwh.toFixed(0)} kWh${e != null ? `, about ${eur(e)} of electricity` : ''}.`), ...(P.length > 1 ? [B('fact', P.sort((a, b) => b.kwh - a.kwh).slice(0, 4).map(p => `${name(p)} ${p.kwh.toFixed(0)} kWh`).join(', ') + '.')] : []),
      ...(up && Math.abs(up.d) >= 0.03 ? [B('calculated', `${name(up.p)} takes ${up.p.perPartWh.toFixed(1)} Wh for each ${up.p.unit}, ${pc(Math.abs(up.d))} ${up.d > 0 ? 'more' : 'less'} than in its first days.`, up.p.href)] : []), B('say', 'That is the arms only. The machines around them need their own meter.')], follow: [askable('cost'), askable('unitcost')] });
  }
  if (id === 'quality') {
    const Q = ctx.quality; if (!Q || !(Q.good + Q.scrap)) return out({ enough: false, blocks: [B('fact', 'No shift has been signed off this week, so I have no count of good and scrap parts.')], next: [{ text: 'Sign off a shift', href: '#/shifts' }], follow: [askable('made'), askable('shift')] });
    return out({ period: 'in the last 7 days', blocks: [B('fact', `${(Q.good / (Q.good + Q.scrap) * 100).toFixed(1)}% good: ${n0(Q.good)} good and ${n0(Q.scrap)} scrapped.`, '#/shifts'), B('say', 'Those are your team\'s own counts from the shift sign-offs, and tasks done first time on mobile robots.')], next: [{ text: 'Open shift sign-off', href: '#/shifts' }], follow: [askable('shift'), askable('found')] });
  }
  if (id === 'shift') {
    const S = ctx.shift; if (!S) return out({ enough: false, blocks: [B('fact', 'No shift has finished yet.')], next: [{ text: 'Open Shifts', href: '#/shifts' }] });
    const stops = (ctx.safety || []).filter(e => e.at >= S.from && e.at < S.to).length;
    return out({ q: 'How did the last shift go?', period: `${S.name ? `${S.name}, ` : ''}${dshort(S.from)}, ${clock(S.from)} to ${clock(S.to)}`, blocks: [B('fact', `${S.name ? `The ${S.name.toLowerCase()} shift` : 'The last shift'} made ${pl(S.parts, S.unit || 'part')}.`, '#/shifts'), B('fact', stops ? `${Pl(stops, 'safety event')} happened in it.` : 'It had no safety stops.', '#/safety'),
      S.good != null ? B('fact', `${S.by || 'Someone'} signed it off with ${n0(S.good)} good and ${n0(S.scrap)} scrapped.`) : B('recommendation', 'It isn\'t signed off yet. Enter the good and scrap counts so quality is right.', '#/shifts')], next: [{ text: 'Open Shifts', href: '#/shifts' }], follow: [askable('first'), askable('made')] });
  }
  if (id === 'define') {
    const m = METRIC_DEFS[turn.about], w = WORDS[turn.about]; if (!m && !w) return unknown(ctx);
    if (w) return out({ q: `What does "${w.name}" mean?`, blocks: [B('say', w.text)], follow: [askable('found'), askable('reads')] });
    const nm = m.name.replace(' (shown as Uptime)', ''), label = turn.about === 'availability' ? 'Uptime' : nm; let v = null;
    if (ctx.goalActual && (!asset || asset.kind !== 'machine')) v = ctx.goalActual({ subject: asset ? `robot:${asset.id}` : 'site', metric: turn.about, per: 'week' });
    const f = v != null && Number.isFinite(v) ? fmtMetric(turn.about, v).replace(/\.0(%| |$)/, '$1') : null;
    return out({ q: asset ? `What is ${name(asset)}'s ${low(label)}?` : `What is ${label === 'OEE' ? label : low(label)}?`, period: f ? per : '', blocks: [...(f ? [B(m.basis === 'measured' ? 'fact' : m.basis === 'calculated' ? 'calculated' : 'estimate', `${label} ${asset ? `on ${name(asset)}` : 'across the site'} is ${f} ${per}.`)] : []), B('say', m.what), B('say', `How: ${low(m.how)}`), ...(m.not ? [B('say', m.not)] : [])],
      next: [{ text: 'See every definition', href: `#/definitions#m-${turn.about}` }], follow: turn.about === 'oee' ? [askable('define', null, 'What is uptime?', 'availability'), askable('downtime')] : [askable('define', null, 'What is OEE?', 'oee'), askable('today')] });
  }

  // ---- The analysis answers ----------------------------------------------------------------------------------------------------------
  if (id === 'today') {
    const T = ctx.made?.today, a = ask('today', ctx), first = T ? reply({ id: 'made' }, ctx).blocks.slice(0, 2) : [], f = (ctx.issues || [])[0], g = f && F ? findFinding(F, f.id) : null;
    return { ...a, blocks: [...first, ...a.blocks], subject: f?.subject || null, finding: g?.id || null, follow: [askable('first'), askable('orders'), askable('found')] };
  }
  const FOLLOW = { changed: ['output', 'downtime', 'orders'], output: ['downtime', 'first', 'invest'], cost: ['unitcost', 'weakest'], weakest: ['cost', 'util10'], downtime: ['first', 'faults', 'invest'], faults: ['first', 'maintenance'], unusual: ['first', 'found'],
    maintenance: ['due', 'spares'], unitcost: ['cost', 'power'], util10: ['invest', 'downtime'], line: ['output', 'orders'], invest: ['util10', 'weakest'] };
  if (FOLLOW[id]) { const a = ask(id, ctx, turn.assetId); return { ...a, subject: turn.assetId || null, finding: null, follow: FOLLOW[id].map(k => askable(k)) }; }
  return unknown(ctx);
}

// Words that point towards a question without settling it, for "Did you mean".
const NEAR = { first: 'do priority job jobs today important help', found: 'problem wrong fault broken bad list open', repair: 'fix fixed worked saved result benefit value worth', stops: 'stop stopped safety halt gate guard person trip', orders: 'order customer late job finish deliver friday week booked', spares: 'spare buy stock joint bearing belt oil grease filter supplier',
  made: 'make parts output count target number rate many', fleet: 'robot robots running working on offline online connected', power: 'energy electric power bill carbon', quality: 'good bad scrap defect inspection measure tolerance', shift: 'shift night day team people operator hours', due: 'service next when hours', today: 'today news update summary now morning report',
  changed: 'change week month trend history before', cost: 'cost price money euro spend budget lease', weakest: 'return investment profit payback worth buy', downtime: 'time lost waiting idle minutes', maintenance: 'maintenance maintain inspect clean lubricate check', invest: 'more faster robot capacity add buy new speed', compare: 'best worst compare rank slow fast', define: 'mean what word figure oee uptime formula', reads: 'data real source sensor read', task: 'task job assign send remind email report' };
export function closest(text, n = 3) {
  const w = new Set((tidy(text).match(/[a-z]{3,}/g) || []).filter(x => !/^(?:the|and|what|which|how|who|when|where|why|are|you|for|can|could|would|does|did|with|this|that|there|our|your)$/.test(x)).flatMap(x => [x, x.replace(/(?:ing|ed|es|s)$/, '')]));
  return Object.entries(NEAR).map(([id, k]) => [id, k.split(' ').filter(x => w.has(x)).length]).filter(([, s]) => s).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => id);
}
// A question George can't place, or one outside what the data holds: say so, and offer the closest it can answer.
export function unknown(ctx = {}, text = '') {
  const near = closest(text), ids = [...new Set([...near, 'first', ctx.made ? 'made' : 'today', 'help'])].slice(0, 3);
  return { id: null, q: '', period: '', enough: false, blocks: [B('say', near.length ? 'I\'m not sure what you mean. Did you mean one of these?' : 'I can\'t answer that from this site\'s data. I know about its robots, machines, parts, orders, repairs and costs.')], next: [], subject: null, finding: null, follow: ids.map(k => askable(k)) };
}

// What George says when first pressed on a page, and three questions that fit it. here: { assetId, finding }.
export function opening(ctx = {}, here = null) {
  const all = [...(ctx.rows || []), ...(ctx.machines || [])], F = ctx.findings || [], r = here?.assetId ? all.find(x => x.id === here.assetId) : null, N = r && sayName(r, all);
  if (r) {
    const open = F.filter(f => f.subject === r.id && f.open);
    if (open.length) return { text: `You're looking at ${N}. ${open[0].title}.`, ask: [askable('problem', r.id, `What is wrong with ${N}?`), askable('todo', r.id), askable('worth', r.id)] };
    return { text: `You're looking at ${N}. Every check is at its normal.`, ask: [askable('asset', r.id, `How is ${N} doing?`), r.kind === 'machine' ? askable('first') : askable('made', r.id, `How much did ${N} make?`), askable('fleet')] };
  }
  const T = ctx.made?.today, unit = ctx.made?.unit || 'part', n = (ctx.issues || []).length, bits = [];
  if (T?.parts) bits.push(`${Pl(T.parts, unit)} so far today${T.last ? `, ${Math.abs(T.parts / T.last - 1) < 0.005 ? 'level with' : `${pc(Math.abs(T.parts / T.last - 1))} ${T.parts > T.last ? 'more' : 'fewer'} than`} this time last ${T.day || 'week'}` : ''}.`);
  else { const d = ctx.changed?.byAsset?.length ? Math.round(ctx.changed.total.now - ctx.changed.total.before) : null; if (d) bits.push(`Output is ${d > 0 ? 'up' : 'down'} ${n0(Math.abs(d))} units on last week.`); }
  bits.push(n ? `${Pl(n, 'thing')} on the floor ${n === 1 ? 'needs' : 'need'} someone.` : all.length ? 'Nothing on the floor needs anyone.' : 'No robot is connected yet.');
  return { text: bits.join(' '), ask: [askable(n ? 'first' : 'today'), askable(ctx.orders?.rows?.length ? 'orders' : 'changed'), askable(F.some(f => f.steps?.done) ? 'repair' : F.length ? 'found' : 'downtime')] };
}
export { KIND_LABEL };
