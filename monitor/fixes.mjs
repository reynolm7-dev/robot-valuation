// Verified fixed: after someone marks a to-do done and says what they did, Halberd checks the same signal over the
// running hours after the fix, against the robot's own normal, and counts the parts made against the same number of
// running hours just before it. Pure functions, no I/O: the app runs this in the browser.
//   hours: the robot's hourly summary files ({ periodFrom, summary }), any order
//   fix:   { at (unix s), checks: ['Grip time', ...], l: 'act' | 'watch' } — what was flagged when it was marked done
import { fromWire, mergeSummaries, findings } from './rules.mjs';

const DAY = 86400;
const t = h => Date.parse(h.periodFrom) / 1000;
const RANK = { ok: 0, watch: 1, act: 2 };
// An hour counts as running when the robot sent data and finished at least one cycle in it.
const running = h => h.summary?.samples > 0 && h.summary.cycles?.length > 0;

// minHours: running hours after the fix before a verdict (a day of work). windowHours: the verdict uses the first this
// many running hours after the fix, so it settles and a later, new problem doesn't rewrite it.
export function checkFix(hours, fix, { baselineDays = 3, minHours = 24, windowHours = 48, partsPerCycle = 1 } = {}) {
  const all = hours.filter(running).sort((a, b) => t(a) - t(b));
  if (!all.length || !fix?.at) return { status: 'checking', ran: 0, need: minHours };
  const baseEnd = t(all[0]) + baselineDays * DAY;
  const after = all.filter(h => t(h) >= fix.at).slice(0, windowHours);
  if (after.length < minHours) return { status: 'checking', ran: after.length, need: minHours - after.length };
  const before = all.filter(h => t(h) < fix.at && t(h) >= baseEnd).slice(-after.length);
  const base = mergeSummaries(all.filter(h => t(h) < baseEnd).map(h => fromWire(h.summary)));
  const now = mergeSummaries(after.map(h => fromWire(h.summary)));
  const found = findings(base, now);
  // A joint current that's back to normal isn't listed on its own (only "Joint currents: ok"), so a missing check is ok.
  const checks = (fix.checks?.length ? fix.checks : []).map(check => {
    const f = found.find(x => x.check === check);
    return { check, level: f?.level ?? 'ok', detail: f?.detail ?? null };
  });
  const was = RANK[fix.l] ?? RANK.act;
  const status = !checks.length ? 'fixed'
    : checks.every(c => c.level === 'ok') ? 'fixed'
    : checks.every(c => RANK[c.level] < was) ? 'better' : 'still';
  const parts = list => list.reduce((n, h) => n + h.summary.cycles.length, 0) * partsPerCycle;
  // Parts gained: the hours after against the same number of running hours before. Only when there are as many before.
  const gain = before.length === after.length ? parts(after) - parts(before) : null;
  return { status, ran: after.length, need: 0, from: t(after[0]), to: t(after.at(-1)) + 3600, checks,
    partsAfter: parts(after), partsBefore: before.length === after.length ? parts(before) : null, gain };
}

// What the app says about a fix, in a few words.
export function fixLabel(c) {
  if (!c) return '';
  if (c.status === 'checking') return `Checking: ${c.need} more running hour${c.need === 1 ? '' : 's'} needed`;
  return { fixed: 'Fixed, checked', better: 'Better, still flagged', still: 'Still high' }[c.status];
}
