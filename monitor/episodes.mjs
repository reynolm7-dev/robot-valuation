// When a problem starts and when it ends. The monitor judges every hour on its own, and one flagged hour is often
// nothing: a single stop, a slow hour after a break. A problem is a run of them. Pure functions, no I/O.
//
// Signals (cycle time, joint current, temperature, grip, vacuum): a problem opens at the first of 4 flagged hours that
// fall within 12 hours of running, and closes after 24 hours of running back at normal.
// Safety stops: one stop is an event, not a problem. It becomes one when 3 stops within 7 days show the same sign
// before them, and it closes when 7 days pass without another and the robot ran for 24 hours of them.
// Time producing is left out: lost hours have their own page, where people give each one a reason.
import { stopStory } from './stops.mjs';
import { judgedNormal, idleOf, ranOf } from './rules.mjs';

export const OPENS = { hits: 4, within: 12 }, CLOSES = 24, STOPS = { hits: 3, days: 7 };
const DAY = 86400, HOUR = 3600;
const t = h => Date.parse(h.periodFrom) / 1000;
const RANK = { ok: 0, watch: 1, act: 2 };
export const flagged = f => f?.level === 'watch' || f?.level === 'act';
const CURRENT = / joint current$/;
const LEFT_OUT = new Set(['Time producing', 'Safety stops']);
// How far from normal a reading was, from the check's own words: "(+51%)" or "at 61.6 °C". Orders readings of one level.
const size = d => Math.abs(parseFloat((/\(([+-]?[\d.]+)%\)/.exec(d) || /at ([\d.]+) °C/.exec(d) || [])[1]) || 0);

// What an hour said about a check, or null if it couldn't judge it. An uploaded hour lists only what it flagged
// (judgedNormal). A joint's current is listed only while it is high, so an hour that judged the currents and doesn't name
// the joint found it normal.
export const said = (h, check) => h.findings?.find(f => f.check === check)
  || (judgedNormal(h, check) || (CURRENT.test(check) && h.findings?.some(f => f.check === 'Joint currents' || CURRENT.test(f.check))) ? { level: 'ok' } : null);

// How many hours flagged a check, of those that judged it: { hours, judged, act, idle }. Both count running hours only, and
// idle is how many more were flagged while the robot stood still. Time producing counts every hour switched on.
// still: idleOf() of all the robot's hours, where hours is only a part of them.
export function tally(hours, check, still = idleOf(hours)) {
  const out = { hours: 0, judged: 0, act: 0, idle: 0 };
  for (const h of hours) {
    const f = said(h, check); if (!f) continue;
    if (f.level === 'act') out.act++;
    if (still(h)) { if (flagged(f)) out.idle++; if (check !== 'Time producing') continue; }
    out.judged++; if (flagged(f)) out.hours++;
  }
  return out;
}

// hours: one robot's hourly summaries ({ periodFrom, summary, findings }), any order. Returns, oldest first:
//   { check, from, last, found, hours, judged, idle?, worst, worstDetail, level, detail, open, cut }
//   from: start of the first flagged hour; last: end of the latest one; found: when the run became a problem;
//   hours of judged: flagged hours among the running hours that judged the check since it began; idle: flagged hours the
//   robot stood still in, where there are any; level, detail: the latest flagged hour; cut: it was already there when these hours begin, so it
//   may have started earlier.
//   began: only when hours were already flagged now and then before the run, never 24 normal ones in a row between them:
//   the first of those, or null when they reach back to the start of these hours. It is one occurrence since then.
export function signalEpisodes(hours) {
  const hs = hours.filter(h => h.findings?.length || (h.findings && h.baseline)).sort((a, b) => t(a) - t(b)), out = [];
  const standing = idleOf(hours), checks = new Set(hs.flatMap(h => h.findings.filter(flagged).map(f => f.check)));
  for (const check of checks) {
    if (LEFT_OUT.has(check)) continue;
    let ep = null, hits = [], i = -1, odd = null;
    const add = (i, at, f, still) => {
      ep[still ? 'idle' : 'hours']++; ep.last = at + HOUR; ep.judged = i - ep.i0 + 1; ep.iLast = i; ep.level = f.level; ep.detail = f.detail;
      if (RANK[f.level] > RANK[ep.worst] || (f.level === ep.worst && size(f.detail) >= size(ep.worstDetail))) { ep.worst = f.level; ep.worstDetail = f.detail; }
    };
    for (const h of hs) {
      const f = said(h, check); if (!f) continue;
      const at = t(h), still = standing(h); if (still && !flagged(f)) continue;
      if (!still) i++;
      if (ep && !flagged(f)) { if (i - ep.iLast >= CLOSES) { ep.open = false; out.push(ep); ep = null; hits = []; } continue; }
      if (!flagged(f)) continue;
      odd = odd && i - odd.last <= CLOSES ? { ...odd, last: i } : { i, at, last: i };
      if (ep) { add(i, at, f, still); continue; }
      hits = [...hits.filter(x => i - x.i < OPENS.within), { i, at, f, still }];
      if (hits.length < OPENS.hits) continue;
      ep = { check, from: hits[0].at, found: at + HOUR, hours: 0, idle: 0, worst: 'ok', worstDetail: '', open: true, i0: hits[0].i + (hits[0].still ? 1 : 0), cut: hits[0].i < OPENS.hits,
        ...(odd.at < hits[0].at && { began: odd.i < OPENS.hits ? null : odd.at }) };
      for (const x of hits) add(x.i, x.at, x.f, x.still);
    }
    if (ep) out.push(ep);
  }
  return out.map(({ i0, iLast, idle, ...e }) => idle ? { ...e, idle } : e).sort((a, b) => a.from - b.from);
}

// stories: stopStory() of each recorded stop, any order. now: seconds. hours: the robot's hourly summaries, so that days it
// stood still don't count as days without a stop. Returns, oldest first:
//   { check: 'Safety stops', from, last, found, hours: null, stops, cause: { kind, sign, joint? }, worst, level, open, cut }
// A current jump before the stops means something keeps being hit or jammed, so those are Act now; other signs are Watch.
export function stopEpisodes(stories, now, hours = null) {
  const by = new Map(), out = [];
  for (const s of [...stories].sort((a, b) => a.at - b.at)) for (const x of s.signs || []) {
    if (x.kind === 'moving') continue;      // an arm is nearly always moving when it stops: not a cause
    const key = `${s.kind}|${x.kind}|${x.joint ?? ''}`;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(s);
  }
  const gap = STOPS.days * DAY, runs = hours?.filter(ranOf(hours)).map(t), quiet = (a, b) => b - a > gap && (!runs || runs.filter(x => x >= a && x < b).length >= CLOSES);
  for (const [key, list] of by) {
    const [kind, sign, joint] = key.split('|'), level = sign === 'current' ? 'act' : 'watch';
    let ep = null, win = [];
    for (const s of list) {
      if (ep && quiet(ep.last, s.at)) { ep.open = false; ep = null; win = []; }
      if (ep) { ep.stops.push(s); ep.last = s.at; continue; }
      win = [...win.filter(x => s.at - x.at <= gap), s];
      if (win.length < STOPS.hits) continue;
      ep = { check: 'Safety stops', from: win[0].at, last: s.at, found: s.at, hours: null, stops: win, cause: { kind, sign, ...(joint ? { joint } : {}) }, worst: level, level, open: true, cut: false };
      out.push(ep);
    }
    if (ep && quiet(ep.last, now)) ep.open = false;
  }
  // The same stops can show two signs (a current jump and a hot joint): keep one record of them, by the clearer sign.
  const kept = [];
  for (const e of out.sort((a, b) => (b.cause.sign === 'current') - (a.cause.sign === 'current') || b.stops.length - a.stops.length)) {
    const mine = e.stops.filter(s => kept.some(k => k.stops.includes(s))).length;
    if (mine * 2 < e.stops.length) kept.push(e);
  }
  return kept.sort((a, b) => a.from - b.from);
}

// Every problem on one robot arm, oldest first. events: its recorded stop windows.
export function problems({ hours = [], events = [], now }) {
  const stories = events.map(e => ({ ...stopStory(e), id: e.id ?? null }));
  return [...signalEpisodes(hours), ...stopEpisodes(stories, now, hours)].sort((a, b) => a.from - b.from);
}
