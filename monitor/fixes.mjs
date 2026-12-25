// Verified fixed: after someone marks a to-do done and says what they did, Halberd checks the same signal over the
// running hours after the fix, against the robot's own normal, and compares the pace: the parts made in each producing
// hour after the fix against the producing hours before it. Pure functions, no I/O: the app runs this in the browser.
//   hours: the robot's hourly summary files ({ periodFrom, summary }), any order
//   fix:   { at (unix s), checks: ['Grip time', ...], l: 'act' | 'watch', from } — what was flagged when it was marked
//          done; from (optional) is when the problem began, so normal hours before it don't count as "before the fix"
import { fromWire, mergeSummaries, findings, idleOf, ranOf, couldShow, NEEDS_CYCLES, LIMITS } from './rules.mjs';
import { stopEpisodes, said, flagged, OPENS, CLOSES, STOPS } from './episodes.mjs';

const DAY = 86400;
const t = h => Date.parse(h.periodFrom) / 1000;
const RANK = { ok: 0, watch: 1, act: 2 };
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

const sameStop = cause => s => s.kind === cause.kind && (s.signs || []).some(x => x.kind === cause.sign && (cause.joint == null || x.joint === cause.joint));
// Stops of this kind the hours tell of from before `since`, when the readings around a stop (its sign) are no longer held.
const unread = (hours, cause, since) => since == null ? [] : hours.flatMap(h => (h.summary?.stops || []).map(s => ({ kind: s.kind, at: s.at ?? t(h) }))).filter(s => s.kind === cause.kind && s.at < since).map(s => s.at);

// Safety stops are judged by their sign, not by how many there are an hour: four in a week is a low rate, and a quiet
// day proves little. Halberd waits until three more stops with that sign would have been due at the old rate.
//   stories: stopStory() of each stop; fix: { at, from } (from: when the repeated stops began); cause: { kind, sign, joint? }
//   since (optional): from when the stories are held; n (optional): how many such stops were seen before the repair, when
//   some of them no longer are. A stop of this kind after the repair whose sign isn't held proves nothing either way, so
//   the hours are then counted from when signs are held, and the result says so (unread).
export function checkStops(hours, stories, fix, cause, { since = null, n: seen = 0 } = {}) {
  const all = hours.filter(ranOf(hours)).sort((a, b) => t(a) - t(b)), same = sameStop(cause);
  const ranBefore = Math.max(1, all.filter(h => t(h) >= fix.from - 3600 && t(h) < fix.at).length), n = Math.max(1, seen, stories.filter(s => same(s) && s.at >= fix.from && s.at <= fix.at).length);
  const wait = Math.min(96, Math.max(24, Math.ceil(3 * ranBefore / n))), hoursFrom = at => all.filter(h => t(h) >= at).slice(0, wait), endOf = list => list.length ? t(list.at(-1)) + 3600 : fix.at;
  let start = fix.at, after = hoursFrom(start);
  const blind = unread(hours, cause, since).some(at => at > fix.at && at <= endOf(after));
  if (blind) { start = since; after = hoursFrom(start); }
  const to = endOf(after), again = stories.filter(s => same(s) && s.at > fix.at && s.at <= to).length;
  const few = again / Math.max(1, after.length) < n / ranBefore / 2, more = blind && { unread: true };
  // Two more with the same sign is an answer already; none, or one, needs the full wait.
  if (after.length < wait && (again < 2 || few)) return { status: 'checking', ran: after.length, need: wait - after.length, again, ...more };
  const status = !again ? 'fixed' : few ? 'better' : 'still';
  return { status, ran: after.length, need: 0, from: after.length ? t(after[0]) : fix.at, to, again, gain: null, ...more,
    checks: [{ check: 'Safety stops', level: !again ? 'ok' : status === 'better' || cause.sign !== 'current' ? 'watch' : 'act',
      detail: again ? `${again} more stop${again === 1 ? '' : 's'} with the same sign in the ${after.length} running hours after` : `No more stops with that sign in the ${after.length} running hours after` }] };
}

// When a repair that held may have been followed by the same stops, with no sign to tell it by. from: when the check ended. Returns
// the times of the stops that make it so, oldest first: three within a week whose signs are no longer held (of its own kind, where
// that is known), and for stops that never had a sign also as many as flag an hour or a week.
export function maybeAgain(a, cause, from) {
  const hs = a.hours.filter(h => h.summary && t(h) + 3600 > from).sort((p, q) => t(p) - t(q)), all = hs.flatMap(h => (h.summary.stops || []).map(s => ({ kind: s.kind, at: s.at ?? t(h) }))).filter(s => s.at > from).sort((p, q) => p.at - q.at), out = new Set();
  const u = a.stopsSince == null ? [] : all.filter(s => s.at < a.stopsSince && (!cause || s.kind === cause.kind));
  u.forEach((s, i) => { if (u[i + STOPS.hits - 1]?.at - s.at <= STOPS.days * DAY) u.slice(i, i + STOPS.hits).forEach(x => out.add(x.at)); });
  if (!cause) {
    const hot = hs.filter(h => flagged(said(h, 'Safety stops'))), on = a.hours.filter(h => h.summary?.poweredMinutes);
    hot.forEach((h, i) => { if (t(hot[i + OPENS.hits - 1] || {}) - t(h) < OPENS.within * 3600) for (const x of hot.slice(i, i + OPENS.hits)) out.add(Math.max(from + 1, t(x))); });
    for (const end of new Set(all.map(s => Math.ceil(s.at / DAY) * DAY))) {
      const start = end - STOPS.days * DAY, week = all.filter(s => s.at > start && s.at <= end), hours = on.reduce((n, h) => t(h) >= start && t(h) < end ? n + h.summary.poweredMinutes / 60 : n, 0);
      if (hours && week.length / hours >= LIMITS.stopsPerHour[0]) week.forEach(s => out.add(s.at));
    }
  }
  return [...out].sort((p, q) => p - q);
}

// Whether a problem has gone, told from what is held after it was last seen: by the same running a finding needs to close
// (episodes.mjs), and for the checks judged on a whole week by the last week's readings, once a day of running is in them.
//   a: { hours, stories, stopsSince, base }; last: when it was last seen; to: judged up to then.
// Returns { normal, last, at, need }: last moves on when it was seen again; at: when it was called normal; need: running
// hours still wanted, or null when it is days without a stop that are wanted.
export function wentAway(a, { check, cause = null, last }, to = Infinity) {
  const running = ranOf(a.hours), still = idleOf(a.hours), hs = a.hours.filter(h => t(h) >= last && t(h) < to).sort((p, q) => t(p) - t(q)), ranIn = (x, y) => hs.filter(h => running(h) && t(h) >= x && t(h) < y).length;
  if (check === 'Safety stops' && cause) {
    const end = Math.min(to, hs.length ? t(hs.at(-1)) + 3600 : last), at = s => s.at > last && s.at < end, gap = STOPS.days * DAY;
    const seen = (a.stories || []).filter(s => sameStop(cause)(s) && at(s)).map(s => s.at), marks = [...seen, ...unread(hs, cause, a.stopsSince).filter(x => x > last && x < end)].sort((p, q) => p - q);
    let from = last, was = last;
    for (const x of [...marks, end]) { if (x - from > gap && ranIn(from, x) >= CLOSES) return { normal: true, last: was, at: x, need: 0 }; from = x; if (seen.includes(x)) was = x; }
    const quiet = marks.at(-1) ?? last;
    return { normal: false, last: was, at: null, need: end - quiet > gap ? Math.max(1, CLOSES - ranIn(quiet, end)) : null };
  }
  if (check === 'Time producing' || check === 'Safety stops') {
    // Last seen in the hours that go on from there. Once a day of running shows none, the week up to the next one is what is judged:
    // what comes later is another time.
    let quiet = 0, i = 0;
    for (; i < hs.length && quiet < CLOSES; i++) { if (flagged(said(hs[i], check))) { quiet = 0; last = t(hs[i]) + 3600; } else if (running(hs[i])) quiet++; }
    const next = hs.slice(i).find(h => flagged(said(h, check))), end = next ? t(next) : hs.length ? t(hs.at(-1)) + 3600 : last, week = hs.filter(h => t(h) < end).filter(h => h.summary?.samples && t(h) >= end - 7 * DAY), n = week.filter(running).length;
    if (n < CLOSES) return { normal: false, last, at: null, need: CLOSES - n };
    if (end - Math.min(...a.hours.map(t)) < 3 * DAY) return { normal: false, last, at: null, need: null };   // its normal isn't learned yet
    const f = findings(a.base, mergeSummaries(week.map(h => fromWire(h.summary)))).find(x => x.check === check), bad = flagged(f);
    return { normal: !bad, last, at: bad ? null : end, need: bad ? null : 0 };
  }
  let n = 0;
  for (const h of hs) {
    const f = said(h, check); if (!f || (still(h) && !flagged(f))) continue;
    if (flagged(f)) { n = 0; last = t(h) + 3600; } else if (++n >= CLOSES) return { normal: true, last, at: t(h) + 3600, need: 0 };
  }
  return { normal: false, last, at: null, need: CLOSES - n };
}

// One repair of one problem, however old: { at, from, l, checks: [check] }. A problem that was there in the first three days held, or
// before them, can't be compared with them, so its repair is judged by what each hour after it said.
export function checkRepair(a, fix, { cause = null, seen = 0, partsPerCycle = 1 } = {}) {
  const [check] = fix.checks;
  if (check === 'Safety stops' && cause) return checkStops(a.hours, a.stories || [], fix, cause, { since: a.stopsSince ?? null, n: seen });
  const running = ranOf(a.hours), first = Math.min(...a.hours.filter(running).map(t));
  if ((NEEDS_CYCLES.test(check) ? fix.from ?? fix.at : fix.at) >= first + 3 * DAY || check === 'Time producing' || check === 'Safety stops') return checkFix(a.hours, fix, { partsPerCycle });
  const w = wentAway(a, { check, last: fix.at }), after = a.hours.filter(h => running(h) && t(h) >= fix.at && said(h, check)).length;
  if (w.normal) return { status: 'fixed', ran: CLOSES, need: 0, to: w.at, gain: null };
  return after >= 2 * CLOSES ? { status: 'still', ran: after, need: 0, to: w.last, gain: null } : { status: 'checking', ran: CLOSES - w.need, need: w.need };
}

function checkSignals(hours, fix, { baselineDays = 3, minHours = 24, windowHours = 48, partsPerCycle = 1 } = {}) {
  // Only hours that could have shown every one of the checks count, before the repair and after it.
  const still = idleOf(hours), wants = fix?.checks?.length ? fix.checks : ['Safety stops'];
  const all = hours.filter(h => h.summary?.samples > 0 && h.summary.cycles && wants.every(c => couldShow(h, c, still, { cycles: 1, grips: 1 }))).sort((a, b) => t(a) - t(b));
  if (!all.length || !fix?.at) return { status: 'checking', ran: 0, need: minHours };
  const baseEnd = t(all[0]) + baselineDays * DAY;
  const after = all.filter(h => t(h) >= fix.at).slice(0, windowHours);
  if (after.length < minHours) return { status: 'checking', ran: after.length, need: minHours - after.length };
  const before = all.filter(h => t(h) < fix.at && t(h) >= baseEnd).slice(-after.length);
  const base = mergeSummaries(all.filter(h => t(h) < baseEnd).map(h => fromWire(h.summary)));
  const now = mergeSummaries(after.map(h => fromWire(h.summary)));
  const found = findings(base, now);
  // A joint current that's back to normal isn't listed on its own (only "Joint currents: ok"), so a missing one is ok. Any other check
  // that needs cycles and isn't listed couldn't be compared, and nothing is said of it.
  const judged = c => !NEEDS_CYCLES.test(c) || found.some(f => f.check === c || (/ joint current$/.test(c) && /^Joint currents$| joint current$/.test(f.check)));
  if (!wants.every(judged)) return { status: 'checking', ran: after.length, need: null };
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
  if (c.status === 'back') return 'Came back';
  if (c.status === 'unsure') return 'Not known if it held';
  if (!c) return '';
  if (c.status === 'checking') return c.need == null ? 'Checking' : `Checking: ${c.need} more running hour${c.need === 1 ? '' : 's'} needed`;
  return { fixed: 'Fixed, checked', better: 'Better, still flagged', still: c.again ? 'Still happening' : 'Still high' }[c.status];
}
