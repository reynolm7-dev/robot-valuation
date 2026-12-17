// The opening sentence of the Agent page's shift note (site/app/agent-page.js): it leads with output against last week,
// names the asset that moved it most and why, then says how many jobs wait for a decision and which comes first.
// Pure, no DOM, so it runs in Node tests and the browser (copied to app/engine/brief.js by tools/build-site.mjs).

const n0 = v => Math.round(v).toLocaleString('en-IE');
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const count = n => n < WORDS.length ? WORDS[n] : n0(n);

// What moved a robot's output, in words, by the cause with the biggest share and the direction it went.
const HOW = { speed: ['running faster', 'running slower'], wait: ['waiting less for work', 'waiting more for work'], fault: ['fewer faults', 'more faults'],
  planned: ['more planned time', 'less planned time'], maint: ['less upkeep', 'more upkeep'], charge: ['less charging', 'more charging'], other: ['less lost time', 'more lost time'] };

// A job's title as it reads inside a sentence: "Cell 3: deburr and pack: safety stops" becomes
// "Cell 3: deburr and pack, safety stops"; a title with one colon or none stays as it is.
const inSentence = t => { t = String(t); const i = t.lastIndexOf(': '); return t.indexOf(': ') < i ? `${t.slice(0, i)}, ${t.slice(i + 2)}` : t; };

// The note's opening sentence, from the change against last week and the jobs waiting. Pure, so it can be tested.
// changed: explain() output or null; waiting: [{ title, kind }] in the order shown.
export function noteSummary({ changed, waiting = [] }) {
  const out = [];
  const C = changed;
  if (C?.byAsset?.length) {
    const d = Math.round(C.total.now - C.total.before);
    if (d === 0) out.push('Output is level with last week.');
    else {
      const lead = C.byAsset.filter(a => Math.sign(a.diff) === Math.sign(d)).sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff))[0];
      const how = lead?.top ? HOW[lead.top[0]]?.[d > 0 ? 0 : 1] : null;
      const where = lead ? `, most of it ${d > 0 ? 'from' : 'at'} ${lead.asset.name}${how ? ` (${how})` : ''}` : '';
      out.push(`Output is ${d > 0 ? 'up' : 'down'} ${n0(Math.abs(d))} units on last week${where}.`);
    }
  } else out.push('There is not a full week to compare yet, so this note starts with what needs a decision.');
  if (waiting.length) {
    const first = waiting.length > 1 ? `: start with ${inSentence(waiting[0].title)}` : `: ${inSentence(waiting[0].title)}`;
    out.push(`${count(waiting.length)} job${waiting.length > 1 ? 's are' : ' is'} waiting for your approval${first}.`);
  } else out.push('Nothing is waiting for your approval.');
  return out.join(' ');
}

