// app engine
// Which occurrence of a problem a decision belongs to. An occurrence ends when the problem went back to normal, was
// answered or closed, or its repair was recorded: what comes after needs its own yes. Where the records cannot show that
// one ended, it has not. Pure functions, no I/O.
import { issueKey } from './steps.mjs';

const HOUR = 3600;

// key: "robot:check". runs: the problem's findings or stretches of readings, { from, last, cut (the readings start with it
// flagged), loose (only the week's check holds it, so its start moves), began (when it began, if that is not its start: null
// when the readings do not show it), old (a kept copy), repairs, left, wrong }. stored: the findings entries as saved, when runs are only readings.
// work, fixes: the site's lists. Returns a function from a moment to when the occurrence holding it began (0: as far back as
// the records go), so two moments are of one occurrence when it gives both the same.
export function occurrenceOf(key, { runs = [], stored = [], work = [], fixes = [] } = {}) {
  const k = issueKey(key), is = (subject, check) => issueKey(`${subject}:${check}`) === k;
  const all = [...runs.filter(r => r.subject === undefined || is(r.subject, r.check)),
    ...stored.filter(s => is(s.robot, s.check)).map(s => ({ old: true, stored: s, from: s.from, last: s.snap?.last ?? s.from, left: s.left, wrong: s.answer === 'wrong' ? { at: s.at } : null, repairs: s.snap?.done ? [s.snap.done] : [] }))];
  // A start that is only where the readings held, or the week, happens to begin says nothing about an ending. Nor does a
  // problem flagged now and then turning into one flagged all the time.
  const starts = all.filter(r => !r.old && !r.cut).map(r => r.loose || 'began' in r ? r.began : r.from).filter(Number.isFinite);
  const repaired = [...all.flatMap(r => (r.repairs || []).map(x => x.at)), ...fixes.filter(f => f.checks?.some(c => is(f.serial, c))).map(f => f.at)];
  const ends = [...repaired, ...all.flatMap(r => [r.left?.at, r.wrong?.at].filter(Number.isFinite))];
  // A run already there when the readings start may be an earlier one carrying on, unless that one is known to have ended.
  // A kept copy knows only if it says so: it stops being read when the readings drop it, not when the problem stops.
  for (const r of all) if (all.some(x => (x.cut || x.loose || 'began' in x) && !x.old && x.from > r.last) && (!r.old || ['gone', 'fixed'].includes(r.stored?.snap?.state))) ends.push(r.last);
  const mine = work.filter(w => w.issue && issueKey(w.issue) === k);
  for (const w of mine) {
    if (w.state === 'dismissed') ends.push(w.at);
    if (w.state !== 'done' || !Number.isFinite(w.closedAt)) continue;
    // Closed as its repair was written down is that repair. An old task tidied away once the problem is back, or once
    // someone has said yes again, ends nothing that is going on now.
    const tidied = starts.some(s => s > w.at && s <= w.closedAt) || mine.some(x => x.state !== 'dismissed' && x.at > w.at && x.at <= w.closedAt);
    if (!tidied && !repaired.some(at => Math.abs(at - w.closedAt) < HOUR)) ends.push(w.closedAt);
  }
  return at => Math.max(0, ...starts.filter(s => s <= at), ...ends.filter(e => e < at).map(e => e + 0.001));
}

// The finding a moment belongs to, of one problem's: the latest begun by then, or one already flagged when the readings
// start, if nothing ended in between. of: occurrenceOf that problem.
export const runFor = (at, runs, of) => runs.find(r => (r.cut || r.loose || 'began' in r) && !r.old && r.from > at && of(r.from) === of(at))
  || runs.filter(r => (r.from ?? 0) <= at).sort((a, b) => (b.from ?? 0) - (a.from ?? 0))[0] || null;
