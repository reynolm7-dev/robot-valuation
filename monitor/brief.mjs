// The opening sentence of the Agent page's shift note (site/app/agent-page.js): it leads with output against last week,
// names the asset that moved it most and why, then says how many jobs wait for a decision and which comes first.
// Pure, no DOM, so it runs in Node tests and the browser (copied to app/engine/brief.js by tools/build-site.mjs).

import { METRIC_DEFS, fmtMetric } from './metrics.mjs';
import { ADDITIVE } from './factnotes.mjs';
import { came } from './explain.mjs';

const n0 = v => Math.round(v).toLocaleString('en-IE');
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const count = n => n < WORDS.length ? WORDS[n] : n0(n);

// What moved a robot's output, in words, by the cause with the biggest share and the direction it went.
const HOW = { speed: ['running faster', 'running slower'], wait: ['waiting less for work', 'waiting more for work'], fault: ['fewer faults', 'more faults'],
  planned: ['more planned time', 'less planned time'], maint: ['less upkeep', 'more upkeep'], charge: ['less charging', 'more charging'], other: ['less lost time', 'more lost time'] };

// A job's title as it reads inside a sentence: "Cell 3: deburr and pack: safety stops" becomes
// "Cell 3: deburr and pack, safety stops"; a title with one colon or none stays as it is.
const inSentence = t => { t = String(t); const i = t.lastIndexOf(': '); return t.indexOf(': ') < i ? `${t.slice(0, i)}, ${t.slice(i + 2)}` : t; };

// Why a job is suggested, to follow "George suggests one job,". A finding says what is wrong and on what; an order, a line or
// spare time has a title that is a sentence already; any other title is only named.
const reason = j => j.says && j.name ? `on ${j.name} because ${/^[A-Z][^a-z ]/.test(j.says) ? j.says : j.says[0].toLowerCase() + j.says.slice(1)}`
  : ['priority', 'order', 'opportunity'].includes(j.kind) ? `because ${j.title}` : `about ${inSentence(j.title)}`;

// The note's opening sentence, from the change against last week and the jobs waiting. Pure, so it can be tested.
// changed: explain() output or null; waiting: [{ title, kind, says?, name? }] in the order shown.
const figName = m => m === 'availability' ? 'Uptime' : METRIC_DEFS[m]?.name || m;
const midName = m => { const n = figName(m); return n === n.toUpperCase() ? n : n.toLowerCase(); };
const fig = (m, v) => fmtMetric(m, v).replace(/\.0(%| |$)/, '$1');
const dayMonth = sec => new Date(sec * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' });

// One sentence on the site's goals (compareGoals() output, each with an optional `about`: the robot or line name).
// It names the goal furthest from its target; if none is short it says the goals are met. '' when nothing has data.
export function goalSentence(goals = []) {
  const short = goals.filter(g => g.state === 'short'), met = goals.filter(g => g.state === 'met');
  if (short.length) {
    const { goal: G, actual, about } = short[0], add = ADDITIVE.has(G.metric), per = add ? ` a ${G.per}` : '';
    const now = add ? (G.per === 'day' ? `averages ${fig(G.metric, actual)} a day` : `was ${fig(G.metric, actual)} in the last 7 days`) : `is ${fig(G.metric, actual)}`;
    const more = short.length > 1 ? ` ${count(short.length - 1)} other goal${short.length > 2 ? 's are' : ' is'} short too.` : '';
    return `${figName(G.metric)}${about ? ` on ${about}` : ''} ${now} against your goal of ${fig(G.metric, G.target)}${per} (set by ${G.by || 'someone'} on ${dayMonth(G.at)}).${more}`;
  }
  if (met.length === 1) { const { goal: G, actual, about } = met[0]; return `You are meeting your goal for ${midName(G.metric)}${about ? ` on ${about}` : ''}: ${fig(G.metric, actual)} against ${fig(G.metric, G.target)}.`; }
  if (met.length) return `You are meeting ${met.length === 2 ? 'both' : `all ${count(met.length).toLowerCase()}`} of your goals that have data.`;
  return '';
}

// One sentence on decisions whose review date has passed (dueForReview() output), or '' when there are none.
export function reviewSentence(due = []) {
  if (!due.length) return '';
  return due.length === 1 ? `One decision is due to be looked at again: "${due[0].text}".`
    : `${count(due.length)} decisions are due to be looked at again, starting with "${due[0].text}".`;
}

// Finished parts this week against the week before, and why the robot that counts them made more or fewer.
function partsSentence({ week, before, id }, C) {
  const d = Math.round(week - before), said = `You made ${n0(week)} parts in the last 7 days`;
  if (Math.abs(d) < before * 0.005 || !d) return `${said}, level with the week before.`;
  const a = C?.byAsset?.find(x => x.asset.id === id), t = a && Math.sign(a.diff) === Math.sign(d) ? a.top : null;
  const why = t ? `, ${Math.abs(t[1]) >= Math.abs(a.diff) / 2 ? 'most of it' : 'the largest part'} from ${came(t[0], d > 0)}` : '';
  return `${said}, ${n0(Math.abs(d))} ${d > 0 ? 'more' : 'fewer'} than the week before${why}.`;
}

// made: { week, before, id }, the finished parts of the last 7 days and of the 7 before, counted at the robot with this id.
// Without it the note falls back to every robot's units, which count one part once at each robot it passes.
// early: what can be said before there are two weeks to compare (George's opening words).
export function noteSummary({ changed, made = null, early = '', waiting = [], goals = [], reviews = [] }) {
  const out = [];
  const C = changed;
  if (made?.before) out.push(partsSentence(made, C));
  else if (C?.byAsset?.length) {
    const d = Math.round(C.total.now - C.total.before);
    if (d === 0) out.push('Output is level with last week.');
    else {
      const lead = C.byAsset.filter(a => Math.sign(a.diff) === Math.sign(d)).sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff))[0];
      const how = lead?.top ? HOW[lead.top[0]]?.[d > 0 ? 0 : 1] : null;
      const where = lead ? `, most of it ${d > 0 ? 'from' : 'at'} ${lead.asset.name}${how ? ` (${how})` : ''}` : '';
      out.push(`Output is ${d > 0 ? 'up' : 'down'} ${n0(Math.abs(d))} units on last week${where}.`);
    }
  } else out.push(early || 'There is not a full week to compare yet, so this note starts with what needs a decision.');
  const g = goalSentence(goals); if (g) out.push(g);
  const r = reviewSentence(reviews); if (r) out.push(r);
  if (waiting.length) {
    out.push(`George suggests ${count(waiting.length).toLowerCase()} job${waiting.length > 1 ? 's, the first' : ','} ${reason(waiting[0])}.`);
  } else out.push('No job is suggested right now.');
  return out.join(' ');
}

