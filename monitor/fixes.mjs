// Verified fixed: after someone marks a to-do done and says what they did, Halberd checks the same signal over the
// running hours after the fix, against the robot's own normal, and compares the pace: the parts made in each producing
// hour after the fix against the producing hours before it. Pure functions, no I/O: the app runs this in the browser.
//   hours: the robot's hourly summary files ({ periodFrom, summary }), any order
//   fix:   { at (unix s), checks: ['Grip time', ...], l: 'act' | 'watch', from } — what was flagged when it was marked
//          done; from (optional) is when the problem began, so normal hours before it don't count as "before the fix"
import { fromWire, mergeSummaries, findings } from './rules.mjs';
import { stopEpisodes } from './episodes.mjs';

const DAY = 86400;
const t = h => Date.parse(h.periodFrom) / 1000;
const RANK = { ok: 0, watch: 1, act: 2 };
// An hour counts as running when the robot sent data and finished at least one cycle in it.
const running = h => h.summary?.samples > 0 && h.summary.cycles?.length > 0;
// The hours a robot spent producing in a list of summaries: switched on and with its program running.
export const producingHours = list => list.reduce((m, h) => m + (h.summary?.productiveShare ?? 0) * (h.summary?.poweredMinutes ?? 0), 0) / 60;
const MIN_BEFORE = 8;   // running hours before the fix (a shift) needed to know the pace then

// minHours: running hours after the fix before a verdict (a day of work). windowHours: the verdict uses the first this
// many running hours after the fix, so it settles and a later, new problem doesn't rewrite it.
// stories (optional): stopStory() of each recorded stop, so a repair for repeated stops is judged by their sign.
export function checkFix(hours, fix, opts = {}) {
  const stories = fix?.at && fix.checks?.includes('Safety stops') ? opts.stories : null;
  const ep = stories ? stopEpisodes(stories.filter(s => s.at <= fix.at), fix.at).filter(e => e.open).at(-1) : null;
  if (!ep) return checkSignals(hours, fix, opts);
  const stops = checkStops(hours, stories, { ...fix, from: ep.from }, ep.cause), rest = fix.checks.filter(c => c !== 'Safety stops');
  if (!rest.length) return stops;
  // A repair for several checks is only as good as the worst of them, and is judged once all of them can be.
  const sig = checkSignals(hours, { ...fix, checks: rest }, opts), both = [stops, sig];
  const status = ['still', 'checking', 'better', 'fixed'].find(s => both.some(c => c.status === s));
  return { ...sig, status, need: status === 'checking' ? Math.max(stops.need, sig.need) : 0, checks: [...(stops.checks || []), ...(sig.checks || [])], again: stops.again };
}

// Safety stops are judged by their sign, not by how many there are an hour: four in a week is a low rate, and a quiet
// day proves little. Halberd waits until three more stops with that sign would have been due at the old rate.
//   stories: stopStory() of each stop; fix: { at, from } (from: when the repeated stops began); cause: { kind, sign, joint? }
export function checkStops(hours, stories, fix, cause) {
  const all = hours.filter(running).sort((a, b) => t(a) - t(b));
  const same = s => s.kind === cause.kind && s.signs.some(x => x.kind === cause.sign && (cause.joint == null || x.joint === cause.joint));
  const ranBefore = Math.max(1, all.filter(h => t(h) >= fix.from - 3600 && t(h) < fix.at).length), n = Math.max(1, stories.filter(s => same(s) && s.at >= fix.from && s.at <= fix.at).length);
  const wait = Math.min(96, Math.max(24, Math.ceil(3 * ranBefore / n)));
  const after = all.filter(h => t(h) >= fix.at).slice(0, wait), to = after.length ? t(after.at(-1)) + 3600 : fix.at;
  const again = stories.filter(s => same(s) && s.at > fix.at && s.at <= to).length;
  const few = again / Math.max(1, after.length) < n / ranBefore / 2;
  // Two more with the same sign is an answer already; none, or one, needs the full wait.
  if (after.length < wait && (again < 2 || few)) return { status: 'checking', ran: after.length, need: wait - after.length, again };
  const status = !again ? 'fixed' : few ? 'better' : 'still';
  return { status, ran: after.length, need: 0, from: after.length ? t(after[0]) : fix.at, to, again, gain: null,
    checks: [{ check: 'Safety stops', level: !again ? 'ok' : status === 'better' || cause.sign !== 'current' ? 'watch' : 'act',
      detail: again ? `${again} more stop${again === 1 ? '' : 's'} with the same sign in the ${after.length} running hours after` : `No more stops with that sign in the ${after.length} running hours after` }] };
}

function checkSignals(hours, fix, { baselineDays = 3, minHours = 24, windowHours = 48, partsPerCycle = 1 } = {}) {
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
  // Parts gained is counted by pace, over the producing time after the fix. Counting all the parts made instead let
  // anything else in those days decide the figure: in the demo, two days short of material moved it from -286 to +661
  // for the same repair, where the pace moves between +3% and +6%.
  const slow = all.filter(h => t(h) < fix.at && t(h) >= Math.max(baseEnd, fix.from ?? 0)).slice(-windowHours);
  const was1 = producingHours(slow), now1 = producingHours(after);
  const gain = slow.length >= MIN_BEFORE && was1 > 0 && now1 > 0 ? Math.round((parts(after) / now1 - parts(slow) / was1) * now1) : null;
  return { status, ran: after.length, need: 0, from: t(after[0]), to: t(after.at(-1)) + 3600, checks,
    partsAfter: parts(after), partsBefore: before.length === after.length ? parts(before) : null, gain };
}

// What the app says about a fix, in a few words.
export function fixLabel(c) {
  if (!c) return '';
  if (c.status === 'checking') return `Checking: ${c.need} more running hour${c.need === 1 ? '' : 's'} needed`;
  return { fixed: 'Fixed, checked', better: 'Better, still flagged', still: c.again ? 'Still happening' : 'Still high' }[c.status];
}
