// The findings record: one problem on one robot, kept from the first reading to the checked result. A check says what is
// high right now; a finding is the lasting record of it: what was seen and when, who agreed, what was done about it and
// what Halberd measured afterwards. Pure functions, no I/O: the app runs this in the browser.
//
// Found, confirmed, approved, done and checked are five separate steps, each with who and when. A step nobody recorded
// stays empty: approving a repair never makes it done, and marking it done never makes it checked.
//
// Four figures, each on its own and never added together:
//   estimated  worked out by Halberd: parts not made because cycles ran slower than normal while it was flagged, or the
//              seconds a repeated stop took
//   confirmed  the factory's own figure, typed in by a person with how they know
//   verified   measured after a repair that held: the faster pace over the running hours after it
//   credited   the share of the verified figure the factory agrees came from acting on the finding
//
// Everything that can be read from the site's data is worked out again each time (when it began, how long, the result of
// a repair). Only what a person says is stored, in the site settings as `findings`, with a small copy of the readings so
// the record outlives the hourly data.
import { occurrenceOf } from './occurrence.mjs';
import { fromWire, idleOf } from './rules.mjs';
import { textFor, issueKey, findingId, checkSlug } from './steps.mjs';
import { problemStep } from './nextstep.mjs';
import { stopStory } from './stops.mjs';
import { signalEpisodes, stopEpisodes, flagged, said, tally, STOPS, CLOSES } from './episodes.mjs';
import { checkRepair, wentAway, maybeAgain } from './fixes.mjs';

export const FINDINGS_MAX = 40;
const DAY = 86400, HOUR = 3600, RANK = { ok: 0, watch: 1, act: 2 };
const t = h => Date.parse(h.periodFrom) / 1000;
// Stops are the same problem only when both show the same known sign: where a sign isn't known, neither is whether they are.
// mayBe also takes in the ones that can't be told apart, where nothing is claimed by it.
const mayBe = (x, y) => !x?.cause || !y?.cause || (x.cause.sign === y.cause.sign && x.cause.joint === y.cause.joint);
const sameCause = (check, x, y) => check !== 'Safety stops' || (!!x?.cause && !!y?.cause && mayBe(x, y));
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export { findingId };

// Where a finding stands. open: still asks something of someone, or of Halberd.
export const STATES = {
  new: { label: 'New', open: true, says: 'Nobody has said yet whether this is a real problem.' },
  confirmed: { label: 'Confirmed', open: true, says: 'Someone at the factory agrees it is a real problem. No repair is approved yet.' },
  approved: { label: 'Approved', open: true, says: 'The repair is approved. Nobody has recorded that it was done.' },
  checking: { label: 'Checking the repair', open: true, says: 'The repair is recorded. Halberd is reading the hours after it.' },
  still: { label: 'Still there', open: true, says: 'The readings after the repair still show it, so it needs another decision.' },
  fixed: { label: 'Fixed, checked', open: false, says: 'The readings after the repair are back to normal.' },
  gone: { label: 'Back to normal', open: false, says: 'The readings went back to normal and no repair is recorded.' },
  back: { label: 'Came back', open: false, says: 'The problem came back after the repair, so the repair did not last. It is listed again as a later finding.' },
  unsure: { label: 'Not known if it held', open: false, says: 'The readings after the repair went back to normal, and Halberd can\'t say whether the repair is why or whether it lasted.' },
  left: { label: 'Left as it is', open: false, says: 'The factory decided to leave it.' },
  wrong: { label: 'Not a problem', open: false, says: 'The factory looked and says it is not a problem.' },
};
// A kept copy of a finding that had ended by itself or by a repair. What people closed (left, not a problem) is told by their
// answer, which they can take back.
const ended = snap => ['fixed', 'gone', 'back', 'unsure'].includes(snap?.state);
export const STEPS = ['found', 'confirmed', 'approved', 'done', 'checked'];

// ---- What was seen --------------------------------------------------------------------------------------------------------
// How sure the readings are that something changed. It says nothing about the cause: that is known once someone looks.
export function sureness(e) {
  const share = e.judged ? e.hours / e.judged : null;
  if (e.stops) return e.stops.length >= 4 ? 'clear' : 'likely';
  if (e.days != null) return e.days >= 5 ? 'clear' : e.days >= 2 ? 'likely' : 'early';
  if ((e.hours >= 24 && share >= 0.6) || e.act >= 8) return 'clear';
  return e.hours >= 8 && share >= 0.3 ? 'likely' : 'early';
}
export const SURE = { clear: 'Clear', likely: 'Likely', early: 'Early' };
export function evidence(e) {
  const n = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`;
  if (e.stops) return `${n(e.stops.length, 'stop')} with the same sign`;
  if (e.days != null) return `Flagged on ${n(e.days, 'day')}`;
  if (e.idle && e.check === 'Time producing') return `Flagged in ${e.hours} of ${n(e.judged, 'hour')} switched on`;
  if (e.idle && !e.hours) return `Flagged in ${n(e.idle, 'hour')} while the robot was not running`;
  return e.judged ? `Flagged in ${e.hours} of ${n(e.judged, 'running hour')}` : 'Flagged this week';
}

// A problem only the week's check holds starts wherever the week does. When it really began shows only where the readings
// have a week without it before this stretch, with a day of running at normal in that week. null when they do not.
function beganAfterQuiet(hours, check) {
  const held = hours.filter(h => said(h, check)).sort((a, b) => t(a) - t(b));
  let began = null, last = held.length ? t(held[0]) : 0, normal = 0;
  for (const h of held) {
    if (!flagged(said(h, check))) { normal++; continue; }
    if (t(h) - last >= 7 * DAY && normal >= CLOSES) began = t(h);
    last = t(h); normal = 0;
  }
  return began;
}

// One arm's problems, oldest first: the hourly episodes, the repeated stops, and anything this week's check flags that
// neither of them holds, so a robot that shows as Watch or Act now always has a record. A week goes on averaging in the hours
// of a problem that has closed: that is the same one, not a new problem. Where someone answered or repaired it (told), lag says that
// there is nothing left to ask; until then the floor and the inbox go on asking about it.
function armProblems(a, now, told = () => false) {
  const stories = a.stories || (a.events || []).map(e => ({ ...stopStory(e), id: e.id ?? null }));
  const eps = [...signalEpisodes(a.hours), ...stopEpisodes(stories, now, a.hours)];
  for (const e of eps) if (!e.stops) e.act = a.hours.filter(h => t(h) >= e.from && t(h) < e.last && h.findings?.some(f => f.check === e.check && f.level === 'act')).length;
  for (const f of (a.weekly || []).filter(flagged)) {
    const open = eps.find(e => e.open && e.check === f.check);
    if (open) { open.level = f.level; open.detail = f.detail; if (RANK[f.level] > RANK[open.worst] || !open.worstDetail) { open.worst = f.level; open.worstDetail = f.detail; } continue; }
    const shut = eps.findLast(e => !e.stops && e.check === f.check && e.last > now - 7 * DAY);
    if (shut) { shut.lag = told(shut); continue; }
    const week = a.hours.filter(h => t(h) >= now - 7 * DAY && said(h, f.check));
    const hit = week.filter(h => h.findings.some(x => x.check === f.check && flagged(x)));
    const from = hit.length ? t(hit[0]) : now - 7 * DAY, { hours, judged, act, idle } = tally(week, f.check, idleOf(a.hours));
    eps.push({ check: f.check, from, last: hit.length ? t(hit.at(-1)) + HOUR : now, found: from + HOUR, hours, judged, act, ...(idle && { idle }),
      worst: f.level, worstDetail: f.detail, level: f.level, detail: f.detail, open: true, cut: false, loose: true, began: beganAfterQuiet(a.hours, f.check) });
  }
  return { eps, stories };
}
// The same for a machine or a mobile robot, judged once a day. days: [{ at, findings }], oldest first. A problem opens on
// the first flagged day and closes after two days back at normal.
export function dailyProblems(days = [], now = Infinity) {
  const out = [], live = new Map();
  days.forEach((d, i) => {
    const by = new Map((d.findings || []).map(f => [f.check, f]));
    for (const [check, e] of live) if (!flagged(by.get(check)) && i - e.i >= 2) { e.open = false; live.delete(check); }
    for (const f of by.values()) {
      if (!flagged(f) || f.check === 'Service') continue;
      let e = live.get(f.check);
      if (!e) { e = { check: f.check, from: d.at, found: Math.min(now, d.at + DAY), days: 0, hours: null, worst: 'ok', worstDetail: '', open: true, cut: i === 0 }; live.set(f.check, e); out.push(e); }
      e.days++; e.last = Math.min(now, d.at + DAY); e.i = i; e.level = f.level; e.detail = f.detail;
      if (RANK[f.level] >= RANK[e.worst]) { e.worst = f.level; e.worstDetail = f.detail; }
    }
  });
  return out.map(({ i, ...e }) => e);
}

// Parts not made while it was flagged: each flagged hour's cycles, had they run at the robot's normal pace. Hours a
// little quicker than normal count against it, so ordinary scatter comes to about nothing; under 1% is not a loss.
export function lostParts(a, e, partsPerCycle = 1) {
  const normal = a.base?.cycleSeconds;
  if (!normal) return null;
  if (e.stops) { const s = e.stops.map(x => x.seconds).filter(v => v != null); return s.length ? { parts: s.reduce((n, v) => n + v, 0) / normal * partsPerCycle, slower: null, seconds: s.reduce((n, v) => n + v, 0), known: s.length } : null; }
  let made = 0, short = 0;
  for (const h of a.hours) {
    if (t(h) < e.from || t(h) >= e.last || !h.findings?.some(f => f.check === e.check && flagged(f))) continue;
    const s = fromWire(h.summary).cycles.reduce((n, c) => n + c.seconds, 0), n = h.summary.cycles.length;
    made += n; short += s / normal - n;
  }
  if (!made) return null;
  const slower = short / made;
  return { parts: slower >= 0.01 ? short * partsPerCycle : 0, slower: Math.max(0, slower) };
}

// ---- The record -------------------------------------------------------------------------------------------------------------
// arms:   [{ id, name, area, hours, events, stories?, stopsSince?, weekly (analyseRobot().findings), base (its baseline) }]
//         stopsSince: from when its stops are held with the readings around them (none: all of them are); hoursSince: from when its
//         hours are held (none: from the first one)
// others: [{ id, name, area, kind, days: [{ at, findings }] }] (machines and mobile robots, simulated in the demo)
// work, fixes, stored: the site settings' lists. Returns every finding, those that ask for something first.
export function ledger({ arms = [], others = [], work = [], fixes = [], stored = [], now, partsPerCycle = 1, eurPerPart = null }) {
  const out = [], used = new Set();
  const take = (subject, e, a = null) => {
    const id = findingId(subject, e.check, e.from), mine = stored.filter(x => !used.has(x) && x.robot === subject && x.check === e.check && x.from <= e.last), last = x => x.snap?.last ?? x.from;
    // The same record: its own id, or one on this check whose time overlaps (the start moves when old hours drop off), or
    // one that was open and that nothing read since shows back to normal before this began. The hours held must reach back to when
    // that one was last seen, give or take a weekend: without them, whether it went away isn't known, and this is a finding of its own.
    const s = stored.find(x => x.id === id && !used.has(x)) || mine.find(x => last(x) >= e.from - DAY)
      || (a && mine.find(x => !x.left && x.answer !== 'wrong' && !ended(x.snap) && (sameCause(e.check, x.snap, e) || (!x.snap?.cause && !e.cause)) && heldFrom(a) <= last(x) + 3 * DAY && !wentAway(a, { check: x.check, cause: x.snap?.cause, last: last(x) }, e.from).normal));
    if (s) used.add(s);
    return s || null;
  };
  for (const a of arms) {
    const mine = fixes.filter(f => f.serial === a.id);
    const { eps, stories } = armProblems(a, now, e => stored.some(s => s.robot === a.id && s.check === e.check && s.answer && s.from <= e.last && (s.snap?.last ?? s.from) >= e.from - DAY) || repairsOf(mine, tasksFor(work, a.id, e, Infinity, { runs: [e], stored, fixes }), e, Infinity).length > 0);
    for (const e of eps) {
      const later = eps.filter(x => x.check === e.check && x.from > e.from && mayBe(x, e)).sort((p, q) => p.from - q.from)[0];
      const to = later ? later.from : Infinity;
      const s = take(a.id, e, { ...a, stories }), began = Math.min(e.from, s?.from ?? Infinity), whole = { ...e, from: began }, tasks = tasksFor(work, a.id, whole, to, { runs: eps.filter(x => x.check === e.check), stored, fixes });
      const done = repairsOf(mine, tasks, whole, to), result = repairResult({ ...a, stories }, whole, s?.snap, done.at(-1), partsPerCycle);
      const lost = lostParts(a, e, partsPerCycle);
      const perHour = a.base?.cycleSeconds ? HOUR / a.base.cycleSeconds * partsPerCycle : null;
      out.push(build({ subject: a.id, name: a.name, area: a.area, kind: 'arm', e, s, began, tasks, done, result, lost, perHour, eurPerPart }));
    }
  }
  for (const o of others) for (const [k, e, eps] of dailyProblems(o.days, now).map((e, k, eps) => [k, e, eps])) {
    const to = eps.slice(k + 1).find(x => x.check === e.check)?.from ?? Infinity, s = take(o.id, e), tasks = tasksFor(work, o.id, e, to, { runs: eps.filter(x => x.check === e.check), stored, fixes }), done = repairsOf(fixes.filter(f => f.serial === o.id), tasks, e, to);
    out.push(build({ subject: o.id, name: o.name, area: o.area, kind: o.kind, e, s, tasks, done, result: dailyResult(o.days, e, done.at(-1)), lost: null, perHour: null, eurPerPart }));
  }
  // Records whose readings have dropped out of the hourly data keep what was stored with them.
  for (const s of stored) if (!used.has(s)) {
    const later = [...out, ...stored.map(x => ({ subject: x.robot, check: x.check, from: x.from, cause: x.snap?.cause }))].filter(x => x.subject === s.robot && x.check === s.check && x.from > s.from && mayBe(x, s.snap));
    out.push(fromStored(s, [...arms, ...others].find(x => x.id === s.robot), eurPerPart, { work, fixes, to: Math.min(Infinity, ...later.map(x => x.from)), next: Math.min(Infinity, ...later.filter(x => sameCause(s.check, x, s.snap)).map(x => x.from)), partsPerCycle }));
  }
  // The same problem on the same robot again: each record points at the one before and the one after it. Stops with another
  // sign are another problem, so they are not the one that came back.
  for (const f of out) {
    const mine = sameAs(f, out), i = mine.indexOf(f);
    f.before = mine[i - 1]?.id || null; f.after = mine[i + 1]?.id || null;
    settleRepair(f, out);
  }
  const order = { new: 0, still: 0, confirmed: 1, approved: 2, checking: 3 };
  return out.sort((a, b) => (b.open - a.open) || (a.open ? RANK[b.level] - RANK[a.level] || order[a.state] - order[b.state] : 0) || b.from - a.from);
}
// The one rule for what a repair came to, once Halberd's check of it is in. The report, the Findings pages, George, the weekly note
// and the scorecard all read it. It has no time limit, on purpose: that errs on the side of claiming less.
//   returned: { at } (null: when isn't known): the same problem was seen again after it, in the same record or as a later one with the
//             same cause that nobody called wrong. The repair did not hold, so it gained nothing.
//   unsure:   { at, why }: it may have. why 'sign': stops came after it with no sign known or none held any more, or its own never had
//             one. why 'hours': the hours right after it are no longer held, and no copy of a check of them was kept.
// While a later record is known it decides; the copy kept with this one is read only for what no record tells any more.
const sameSubject = (f, x) => x.id !== f.id && x.subject === f.subject && x.check === f.check;
const sameAs = (f, list) => list.filter(x => x.id === f.id || (sameSubject(f, x) && sameCause(f.check, x, f))).sort((a, b) => a.from - b.from);
function verdict(f, list) {
  const fix = f.steps.done, none = { returned: null, unsure: null }; if (!fix) return none;
  const others = list.filter(x => sameSubject(f, x)), real = others.filter(x => x.from > f.from && x.from >= fix.at && x.state !== 'wrong').sort((a, b) => a.from - b.from);
  // Told by another record: called no problem, or stops with a sign of their own.
  const told = at => at != null && others.some(x => x.from < at + DAY && x.last >= at && (x.state === 'wrong' || (f.cause && x.cause && !mayBe(x, f))));
  const kept = f.old && sameRepair(f.stored.snap, fix) ? f.stored.snap : {}, signed = f.check !== 'Safety stops' || !!f.cause, lost = !!f.result?.lost, same = signed && !lost && real.find(x => sameCause(f.check, x, f));
  if (signed && f.back) return { ...none, returned: { at: null } };
  if (same) return { ...none, returned: { at: same.from } };
  if (kept.back !== undefined && !told(kept.back)) return { ...none, returned: { at: kept.back } };
  // Its hours are gone and the same is found later: whether that is the same one still, or a new one, isn't known.
  if (lost && real.some(x => !signed || sameCause(f.check, x, f))) return { ...none, unsure: { at: null, why: 'hours' } };
  if (!['fixed', 'checking'].includes(f.result?.status)) return none;
  const more = (f.result.more || []).filter(at => !told(at)), again = more.length >= STOPS.hits ? more[0] : signed ? null : real[0]?.from;
  return { ...none, unsure: again != null ? { at: again, why: 'sign' } : kept.unsure && !told(kept.unsure.at) ? kept.unsure : lost ? { at: null, why: 'hours' } : null };
}
function settleRepair(f, list) {
  Object.assign(f, verdict(f, list));
  if ((f.returned || f.unsure) && (f.state === 'fixed' || f.state === 'checking' || (f.unsure?.why === 'hours' && f.state === 'still'))) Object.assign(f, { state: f.returned ? 'back' : 'unsure', open: false, level: 'ok', value: { ...f.value, verified: null, credited: null } });
}
// The same rule for a repair as it was written down, for the lists that start from repairs: 'back', 'unsure' or false.
export const repairCameBack = (list, fix) => { const f = list.find(f => (f.returned || f.unsure) && f.subject === fix.serial && fix.checks.includes(f.check) && Math.abs(f.steps.done.at - fix.at) < HOUR); return f ? (f.returned ? 'back' : 'unsure') : false; };
// From when a robot's hours are held.
const heldFrom = a => a.hoursSince ?? Math.min(...a.hours.map(t));
const sameRepair = (snap, fix) => !!snap?.done && !!fix && Math.abs(snap.done.at - fix.at) < HOUR;
// What Halberd's check says of the last repair. One that was shown to hold, and kept, isn't asked to prove it again.
function repairResult(a, e, snap, fix, partsPerCycle) {
  if (!fix) return null;
  const kept = snap?.checked?.status === 'fixed' && sameRepair(snap, fix) ? { status: 'fixed', need: 0, ran: snap.ran ?? null, to: snap.checked.at, gain: snap.gain ?? null } : null;
  const now = !a ? null : a.days ? dailyResult(a.days, e, fix) : a.hours?.length ? checkRepair(a, { ...fix, checks: [e.check], from: e.from }, { cause: e.cause, seen: parseInt(snap?.evidence, 10) || 0, partsPerCycle }) : null;
  const result = kept && !(now?.status === 'fixed' && now.gain != null) ? kept : now;
  if (!result || !a?.hours?.length) return result;
  // What came after a check that held, and whether the hours right after the repair were there to check.
  return { ...result, lost: !kept && fix.at < heldFrom(a), more: result.status === 'fixed' && e.check === 'Safety stops' ? maybeAgain(a, e.cause, result.to ?? fix.at) : null };
}
function tasksFor(work, id, e, to, records) {
  const of = occurrenceOf(`${id}:${e.check}`, { ...records, work });
  return work.filter(w => issueKey(w.issue) === `${id}:${e.check}` && w.state !== 'dismissed' && (w.at >= e.from || of(w.at) === of(e.from)) && w.at < to && (e.open || w.at <= e.last + 14 * DAY)).sort((p, q) => p.at - q.at);
}
// Every repair recorded for a problem, oldest first: what someone wrote down, and tasks closed without a word. A task
// closed as its repair was written down is that repair, not a second one.
function repairsOf(mine, tasks, e, to) {
  const told = mine.filter(f => f.checks?.includes(e.check) && f.at >= e.from && f.at < to && (e.open || f.at <= e.last + 14 * DAY));
  return [...told.map(f => ({ at: f.at, by: f.by, what: f.what, note: f.note || '', labourH: f.labourH ?? null, partsEur: f.partsEur ?? null, l: f.l, ...(f.task && { task: f.task }) })),
    ...tasks.filter(w => w.state === 'done' && !told.some(f => f.task === w.id || Math.abs(f.at - w.closedAt) < HOUR)).map(w => ({ at: w.closedAt, by: w.closedBy, what: 'Task closed', note: w.title, l: e.worst, task: w.id }))].sort((p, q) => p.at - q.at);
}
// A machine's repair is judged on whole days: two normal days after it, or it is still there.
function dailyResult(days, e, fix) {
  if (!fix) return null;
  const after = days.filter(d => d.at >= fix.at), bad = after.filter(d => (d.findings || []).some(f => f.check === e.check && flagged(f))).length;
  return after.length < 2 ? { status: 'checking', ran: after.length * 24, need: (2 - after.length) * 24 } : { status: bad ? 'still' : 'fixed', ran: after.length * 24, need: 0, gain: null };
}

function build({ subject, name, area, kind, e, s, began = e.from, tasks, done, result, lost, perHour, eurPerPart }) {
  const text = textFor(e.check, { cause: e.cause, stops: e.stops?.length, detail: e.detail });
  const go = tasks.at(-1) || null, fix = done.at(-1) || null;
  const steps = {
    found: { at: e.found, by: 'Halberd' },
    confirmed: s?.answer && s.answer !== 'wrong' ? { at: s.at, by: s.by, note: s.cause || '', partly: s.answer === 'partly' } : null,
    approved: go ? { at: go.at, by: go.by, owner: go.owner || '', due: go.due || '', task: go.id } : null,
    done: fix ? { at: fix.at, by: fix.by, what: fix.what, note: fix.note, labourH: fix.labourH ?? null, partsEur: fix.partsEur ?? null } : null,
    checked: result && result.status !== 'checking' ? { at: result.to ?? fix.at, status: result.status, by: 'Halberd' } : null,
  };
  // A repair that held for its two days of running, with the reading flagged again since: it came back.
  const back = result?.status === 'fixed' && e.open && (e.check === 'Safety stops' && !e.cause ? !!result.more?.length : e.last > (result.to ?? 0));
  // Approved again after a repair that was recorded: the work is asked for once more.
  const again = !!fix && go?.state === 'open' && go.at > fix.at;
  const state = s?.answer === 'wrong' ? 'wrong' : s?.left ? 'left'
    : again ? 'approved' : result ? (result.status === 'checking' ? 'checking' : result.status === 'fixed' && !back ? 'fixed' : 'still')
    : !e.open ? 'gone' : go && go.state === 'open' ? 'approved' : steps.confirmed ? 'confirmed' : 'new';
  const eur = v => v == null || !(eurPerPart > 0) ? null : Math.round(v * eurPerPart);
  const parts = lost ? Math.round(lost.parts) : null, gain = state === 'fixed' && result?.gain > 0 ? result.gain : null;
  const verified = gain == null ? null : { parts: gain, eur: eur(gain), hours: result.ran };
  const f = {
    id: began < e.from ? s.id : findingId(subject, e.check, e.from), subject, name, area: area || null, kind, check: e.check, title: text.title, why: text.why, next: text.next,
    from: began, found: e.found, last: e.last, cut: !!e.cut, ...(e.loose && { loose: true }), ...('began' in e && { began: e.began }), level: e.open ? e.level : 'ok', worst: e.worst, fact: e.worstDetail || e.detail || (e.stops ? evidence(e) : ''), now: e.detail || '',
    seen: e.open, lag: !!e.lag, state, open: STATES[state].open, back, sure: sureness(e), evidence: evidence(e), hours: e.hours, judged: e.judged ?? null, stops: e.stops || null, cause: e.cause || null, days: e.days ?? null,
    steps, repairs: done, result: result ? { status: result.status, need: result.need, ran: result.ran, to: result.to ?? null, gain: result.gain ?? null, again: result.again ?? null, unread: !!result.unread, lost: !!result.lost, more: result.more || null, checks: result.checks || [] } : null,
    cost: fix && (fix.partsEur != null || fix.labourH != null) ? { eur: fix.partsEur ?? null, hours: fix.labourH ?? null } : null,
    value: {
      estimated: kind !== 'arm' ? null : { parts, eur: eur(parts), slower: lost?.slower ?? null, seconds: lost?.seconds ?? null },
      confirmed: s?.worth ? { eur: s.worth.eur, how: s.worth.how, by: s.worth.by, at: s.worth.at } : null,
      verified,
      credited: verified?.eur != null && s?.credit ? { eur: Math.round(verified.eur * s.credit.share), share: s.credit.share, by: s.credit.by, at: s.credit.at } : null,
    },
    stake: perHour ? { parts: Math.round(perHour * 8), eur: eur(perHour * 8) } : null,
    left: s?.left || null, wrong: s?.answer === 'wrong' ? { why: s.cause || '', by: s.by, at: s.at } : null, same: s?.same || null, stored: s || null, old: false,
  };
  return f;
}

// A finding someone answered that the hours and stops held no longer show as one: what was stored with it, and the tasks and
// repairs recorded since. What is held after it was last seen decides where it stands, where that is enough: back to normal,
// or its repair checked. Where it isn't, it keeps the state people gave it, and stays open if it was; waits says why.
function fromStored(s, asset, eurPerPart, { work, fixes, to, next, partsPerCycle }) {
  const p = s.snap || {}, text = textFor(s.check, { cause: p.cause, detail: p.fact }), last = p.last ?? s.from, shut = ended(p);
  const a = asset?.days ? asset : asset?.hours ? { ...asset, stories: asset.stories || (asset.events || []).map(e => ({ ...stopStory(e), id: e.id ?? null })) } : null;
  const e = { check: s.check, from: s.from, last, open: !shut, worst: p.worst || 'watch', cause: p.cause || null };
  const tasks = tasksFor(work, s.robot, e, to), seen = repairsOf(fixes.filter(f => f.serial === s.robot), tasks, e, to), go = tasks.at(-1) || null;
  const repairs = p.done && !seen.some(r => Math.abs(r.at - p.done.at) < HOUR) ? [p.done, ...seen].sort((a, b) => a.at - b.at) : seen, fix = repairs.at(-1) || null;
  const result = repairResult(a, e, p, fix, partsPerCycle);
  const since = !a ? { normal: false, last, need: null } : a.days ? dayAway(a.days, s.check, last) : wentAway(a, { check: s.check, cause: p.cause, last }, s.check === 'Safety stops' && !p.cause ? to : next);
  const confirmed = s.answer && s.answer !== 'wrong' ? { at: s.at, by: s.by, note: s.cause || '', partly: s.answer === 'partly' } : null, asked = go?.state === 'open' && (!fix || go.at > fix.at);
  const state = s.answer === 'wrong' ? 'wrong' : s.left ? 'left' : fix ? (asked ? 'approved' : !result || result.status === 'checking' ? 'checking' : result.status === 'fixed' ? 'fixed' : 'still')
    : shut || since.normal ? 'gone' : asked ? 'approved' : confirmed ? 'confirmed' : 'new';
  const open = STATES[state].open, approved = go ? { at: go.at, by: go.by, owner: go.owner || '', due: go.due || '', task: go.id } : p.approved || null;
  // The readings it was seen in: a stop's are held a short while, the hours longer.
  const from = !a || a.days ? null : s.check === 'Safety stops' && p.cause ? a.stopsSince ?? null : Math.min(...a.hours.map(t)), again = since.last > last;
  const gain = state === 'fixed' && result?.gain > 0 ? result.gain : null, verified = gain == null ? null : { parts: gain, eur: eurPerPart > 0 ? Math.round(gain * eurPerPart) : null, hours: result.ran || null };
  const checked = result && result.status !== 'checking' ? { at: result.to ?? fix.at, status: result.status, by: 'Halberd' } : null;
  return { id: s.id, subject: s.robot, name: asset?.name || p.name || s.robot, area: asset?.area || null, kind: asset?.kind || 'arm', check: s.check, title: text.title, why: text.why, next: text.next,
    from: s.from, found: p.found ?? s.from, last: Math.max(last, since.last), cut: false, level: open ? p.worst || 'watch' : 'ok', worst: p.worst || 'watch', fact: p.fact || '', now: '', seen: false, state, open, back: false, sure: p.sure || 'early', evidence: p.evidence || '',
    hours: null, judged: null, stops: null, cause: p.cause || null, days: null,
    waits: open && !fix ? { held: from == null ? !!a : last > from, again, need: since.need ?? null, later: next < Infinity } : null,
    steps: { found: { at: p.found ?? s.from, by: 'Halberd' }, confirmed, approved, done: fix, checked },
    repairs, result: result ? { status: result.status, need: result.need ?? 0, ran: result.ran ?? null, to: result.to ?? null, gain: result.gain ?? null, again: result.again ?? null, unread: !!result.unread, lost: !!result.lost, more: result.more || null, checks: result.checks || [] } : fix ? { status: 'checking', need: null, ran: 0, to: null, gain: null, again: null, checks: [] } : null, cost: null,
    value: { estimated: p.parts == null ? null : { parts: p.parts, eur: eurPerPart > 0 ? Math.round(p.parts * eurPerPart) : null, slower: p.slower ?? null, seconds: p.seconds ?? null }, confirmed: s.worth || null, verified,
      credited: verified?.eur != null && s.credit ? { ...s.credit, eur: Math.round(verified.eur * s.credit.share) } : null },
    stake: null, left: s.left || null, wrong: s.answer === 'wrong' ? { why: s.cause || '', by: s.by, at: s.at } : null, same: s.same || null, stored: s, old: true };
}
// The same for a machine: two days in a row back at normal, as its problems close.
function dayAway(days, check, last) {
  let n = 0;
  for (const d of days) if (d.at >= last) { if ((d.findings || []).some(f => f.check === check && flagged(f))) { n = 0; last = d.at + DAY; } else if (++n >= 2) return { normal: true, last, need: 0 }; }
  return { normal: false, last, need: null };
}
// Why an answered finding is still open although the readings don't show it now: one line for its page, the inbox, George and
// the report. '' for any other. dateOf: how the reader writes a day.
export function waitsLine(f, dateOf) {
  const w = f.waits; if (!w) return '';
  if (w.later && !w.again) return `${w.held ? '' : 'The readings it was seen in are no longer held. '}It was found again later, as a finding of its own.`;
  const read = w.need ? `Halberd needs about ${w.need} more running hour${w.need === 1 ? '' : 's'} to say whether it still happens.` : 'There are too few days of readings since then to say whether it still happens.';
  if (w.again) return `${w.held ? '' : 'The readings it was first seen in are no longer held. '}It was seen again on ${dateOf(f.last - 1)}, so it isn't back to normal.`;
  return w.held ? `The readings since ${dateOf(f.last)} have not shown it, but there are too few to call it normal. ${read}` : `The readings it was seen in are no longer held. ${read}`;
}

// What is said of a repair Halberd can't call held or not (f.unsure).
export const unsureLine = f => f.unsure.why === 'sign' ? 'The robot stopped more than normal again after the repair. No sign is known for these stops, so Halberd can\'t say whether it is the same problem or whether the repair held.'
  : 'The hours right after the repair are no longer held, so Halberd can\'t say whether it held.';

// Findings still open that this week's readings no longer flag, in the shape of the floor's issues (issues.mjs), so the inbox
// and George go on naming them. One being checked asks nothing of anyone.
export function keptOpen(list, dateOf) {
  return list.filter(f => f.open && f.old && f.state !== 'checking' && !f.waits?.later).map(f => ({ id: `${f.subject}:${f.check}`, subject: f.subject, name: f.name, area: f.area, sev: f.worst === 'act' ? 'crit' : 'warn',
    title: f.check, says: f.title, next: f.next, fact: waitsLine(f, dateOf) || STATES[f.state].says, cause: f.cause, findings: 1 }));
}

// What a finding asks for next, one thing at a time, and of whom: a decision (you), the work (them) or nothing yet, while
// Halberd reads on. null once it is closed, or found again later: the later finding asks then.
export function nextOf(f) {
  if (f.waits?.later) return null;
  const a = f.steps.approved, n = f.result?.need;
  const s = problemStep(f.state); if (!s) return null;
  if (f.state === 'approved') return { who: 'them', ...s, owner: a?.owner || '', due: a?.due || '' };
  if (f.state === 'checking') return { who: 'halberd', do: null, text: n ? `Halberd reads ${n} more running hour${n === 1 ? '' : 's'}` : 'Halberd reads the running hours after the repair' };
  return { who: 'you', ...s, ...(f.state === 'still' && { text: `${s.text}: it ${f.returned ? 'came back' : 'is still there'}` }) };
}

// The record a link means: its id (or the one running that day, when its start has moved since the link was made), else the
// one that asks for something on that robot and check ("robot:check", as the floor's issues are named), else the latest.
export function findFinding(list, id) {
  const exact = list.find(f => f.id === id); if (exact) return exact;
  const i = String(id).lastIndexOf(':'), dated = /^\d{8}$/.test(id.slice(i + 1)), key = dated ? id.slice(0, i) : id, j = key.lastIndexOf(':');
  // The app says 'Blocked by the next machine' for a machine's check Blocked.
  const subject = key.slice(0, j), check = checkSlug(key.slice(j + 1)).replace(/^blocked-by-the-next-machine$/, 'blocked');
  const mine = list.filter(f => f.subject === subject && checkSlug(f.check) === check).sort((a, b) => b.from - a.from), day = dated && Date.parse(id.slice(i + 1).replace(/(....)(..)(..)/, '$1-$2-$3')) / 1000;
  return (dated && mine.find(f => f.from < day + 2 * DAY && f.last > day - DAY)) || mine.find(f => f.open) || mine[0] || null;
}

// ---- What people say about a finding: each returns a new list to save ---------------------------------------------------------
const snapOf = f => ({ name: clean(f.name, 60), found: f.found, last: f.last, worst: f.worst, state: f.state, fact: clean(f.fact, 160), sure: f.sure, evidence: clean(f.evidence, 60),
  ...(f.cause && { cause: f.cause }), ...(f.value.estimated?.parts != null && { parts: f.value.estimated.parts, ...(f.value.estimated.slower != null && { slower: f.value.estimated.slower }), ...(f.value.estimated.seconds != null && { seconds: f.value.estimated.seconds }) }), ...(f.result?.gain != null && { gain: f.result.gain, ran: f.result.ran }),
  ...(f.steps.approved && { approved: (({ task, ...x }) => x)(f.steps.approved) }), ...(f.steps.done && { done: { ...f.steps.done, note: clean(f.steps.done.note, 120) } }), ...(f.steps.checked && { checked: f.steps.checked }), ...(f.returned && { back: f.returned.at }), ...(f.unsure && { unsure: f.unsure }) });
// A kept copy says what the repair came to by the answers as they are now, this one included, so it can't go stale. One that went
// back to normal stays so, also once the hours that showed it are gone.
function copyOf(f, list, { back, unsure, ...snap }) {
  if (!f.steps.done) return { ...snap, ...(f.state === 'gone' && { state: 'gone' }) };
  const v = verdict(f, list), held = ['fixed', 'checking', 'back', 'unsure'].includes(f.state) || v.unsure?.why === 'hours';
  return { ...snap, ...(held && { state: v.returned ? 'back' : v.unsure ? 'unsure' : f.steps.checked?.status === 'fixed' ? 'fixed' : 'checking', ...(f.steps.checked && { checked: f.steps.checked, done: snap.done || f.steps.done }) }), ...(v.returned && { back: v.returned.at }), ...(v.unsure && { unsure: v.unsure }) };
}
// Writes one person's entry, and refreshes the kept copy of the readings on every stored record we can still read.
function put(list, f, change, all = []) {
  const old = list.find(x => x.id === f.stored?.id) || { id: f.id, robot: f.subject, check: f.check, from: f.from };
  const entry = { ...old, ...change, snap: snapOf(f) };
  for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
  const now = all.map(z => (z.id !== f.id ? z : { ...z, state: entry.answer === 'wrong' ? 'wrong' : z.state === 'wrong' ? 'new' : z.state }));
  const rest = list.filter(x => x.id !== old.id).map(x => { const y = now.find(z => z.stored?.id === x.id); return !y ? x : y.old ? { ...x, snap: copyOf(y, now, x.snap || {}) } : { ...x, snap: copyOf(y, now, snapOf(y)) }; });
  return [entry, ...rest].slice(0, FINDINGS_MAX);
}
const who = by => clean(by, 80) || 'Someone';
export const ANSWERS = { right: 'Yes, it is a real problem', partly: 'Partly: something else is behind it', wrong: 'No, it is not a problem' };
export function answerFinding(list, f, { answer, cause = '', by, now }, all) {
  if (!ANSWERS[answer]) throw new Error('Say whether this is a real problem.');
  if (answer === 'wrong' && !clean(cause, 200)) throw new Error('Say why it is not a problem, so Halberd\'s record makes sense later.');
  return put(list, f, { answer, cause: clean(cause, 200), by: who(by), at: now, left: undefined }, all);
}
export function leaveFinding(list, f, { why, by, now }, all) {
  if (!clean(why, 200)) throw new Error('Say why you are leaving it, so the next person knows.');
  return put(list, f, { left: { why: clean(why, 200), by: who(by), at: now } }, all);
}
export function reopenFinding(list, f, all) { return put(list, f, { left: undefined, ...(f.stored?.answer === 'wrong' && { answer: undefined, cause: undefined, by: undefined, at: undefined }) }, all); }
export function worthFinding(list, f, { eur, how, by, now }, all) {
  const v = Number(eur);
  if (eur === '' || eur == null || !Number.isFinite(v) || v < 0 || v > 1e7) throw new Error('Give the figure in euro, 0 or more.');
  if (!clean(how, 200)) throw new Error('Say how you know, for example "two hours of overtime saved".');
  return put(list, f, { worth: { eur: Math.round(v), how: clean(how, 200), by: who(by), at: now } }, all);
}
export function creditFinding(list, f, { share, by, now }, all) {
  if (!f.value.verified) throw new Error('Only a checked result can be credited.');
  const v = Number(share);
  if (!Number.isFinite(v) || v < 0 || v > 1) throw new Error('Give a share from 0 to 100%.');
  return put(list, f, { credit: { share: Math.round(v * 100) / 100, by: who(by), at: now } }, all);
}
export function sameFinding(list, f, other, all) { return put(list, f, { same: other || undefined }, all); }

// ---- The whole list in figures ---------------------------------------------------------------------------------------------------
// The four figures over a list, each on its own, with how many findings each one covers. They measure different things,
// so nothing here adds them up.
export function totals(list) {
  const real = list.filter(f => f.state !== 'wrong' && !f.same), sum = k => { const x = real.filter(f => f.value[k] && (f.value[k].parts > 0 || f.value[k].eur > 0));
    return { n: x.length, parts: x.reduce((n, f) => n + (f.value[k].parts || 0), 0), eur: x.some(f => f.value[k].eur != null) ? x.reduce((n, f) => n + (f.value[k].eur || 0), 0) : null }; };
  return { open: list.filter(f => f.open).length, closed: list.filter(f => !f.open).length, fixed: list.filter(f => f.state === 'fixed').length, waiting: list.filter(f => f.state === 'new' || f.state === 'still').length,
    estimated: sum('estimated'), confirmed: sum('confirmed'), verified: sum('verified'), credited: sum('credited') };
}

// The trial's own test for a finding (offer/trial-terms.html): about the agreed robots, backed by the readings, with why
// it matters and a practical next step, and distinct: the same check on the same robot counts once, and so do two that
// share one cause. Not a problem, or gone before anyone agreed, doesn't count.
export const TRIAL_FINDINGS = 3;
export function trialCount(list, robots = null) {
  const seen = new Map(), tests = f => f.state !== 'wrong' && !f.same && (!robots || robots.includes(f.subject)) && (f.sure !== 'early' || !!f.steps.confirmed) && !(f.state === 'gone' && !f.steps.confirmed) && !!f.why && !!f.next;
  for (const f of [...list].sort((a, b) => a.from - b.from)) {
    if (!tests(f)) continue;
    const k = `${f.subject}:${f.check}`, cur = seen.get(k);
    if (!cur) seen.set(k, { ...f, times: 1 }); else { cur.times++; if (f.steps.confirmed) cur.steps = { ...cur.steps, confirmed: f.steps.confirmed }; }
  }
  const findings = [...seen.values()];
  return { needed: TRIAL_FINDINGS, count: findings.length, confirmed: findings.filter(f => f.steps.confirmed).length, met: findings.length >= TRIAL_FINDINGS, findings };
}

// The list as rows for a CSV file, one a finding, so the factory can keep its record.
export function ledgerRows(list, dateOf = at => at == null ? '' : new Date(at * 1000).toISOString().slice(0, 10)) {
  const v = (f, k) => f.value[k]?.eur ?? '';
  return [['Finding', 'Robot', 'Check', 'What was read', 'Began', 'Found', 'State', 'How sure', 'Confirmed by', 'Confirmed on', 'What they said', 'Approved by', 'Approved on', 'Owner', 'Done by', 'Done on', 'What was done', 'Checked on', 'Result',
    'Estimated EUR', 'Confirmed EUR', 'How they know', 'Verified EUR', 'Credited EUR'],
  ...list.map(f => { const s = f.steps; return [f.title, f.name, f.check, f.fact, dateOf(f.from), dateOf(f.found), STATES[f.state].label, SURE[f.sure], s.confirmed?.by || '', dateOf(s.confirmed?.at), s.confirmed?.note || f.wrong?.why || f.left?.why || '',
    s.approved?.by || '', dateOf(s.approved?.at), s.approved?.owner || '', s.done?.by || '', dateOf(s.done?.at), [s.done?.what, s.done?.note].filter(Boolean).join(': '), dateOf(s.checked?.at), f.result && f.result.status !== 'checking' ? STATES[f.state].label : '',
    v(f, 'estimated'), v(f, 'confirmed'), f.value.confirmed?.how || '', v(f, 'verified'), v(f, 'credited')]; })];
}
