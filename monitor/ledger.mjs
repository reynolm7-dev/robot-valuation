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
import { fromWire } from './rules.mjs';
import { stopStory } from './stops.mjs';
import { signalEpisodes, stopEpisodes, flagged } from './episodes.mjs';
import { checkFix, checkStops } from './fixes.mjs';

export const FINDINGS_MAX = 40;
const DAY = 86400, HOUR = 3600, RANK = { ok: 0, watch: 1, act: 2 };
const t = h => Date.parse(h.periodFrom) / 1000;
const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const low = s => s ? s[0].toLowerCase() + s.slice(1) : s;
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ymd = at => new Date(at * 1000).toISOString().slice(0, 10).replace(/-/g, '');
export const findingId = (subject, check, from) => `${subject}:${slug(check)}:${ymd(from)}`;

// Where a finding stands. open: still asks something of someone, or of Halberd.
export const STATES = {
  new: { label: 'New', open: true, says: 'Nobody has said yet whether this is a real problem.' },
  confirmed: { label: 'Confirmed', open: true, says: 'Someone at the factory agrees it is a real problem. No repair is approved yet.' },
  approved: { label: 'Approved', open: true, says: 'The repair is approved. Nobody has recorded that it was done.' },
  checking: { label: 'Checking the repair', open: true, says: 'The repair is recorded. Halberd is reading the hours after it.' },
  still: { label: 'Still there', open: true, says: 'The readings after the repair still show it, so it needs another decision.' },
  fixed: { label: 'Fixed, checked', open: false, says: 'The readings after the repair are back to normal.' },
  gone: { label: 'Back to normal', open: false, says: 'The readings went back to normal and no repair is recorded.' },
  left: { label: 'Left as it is', open: false, says: 'The factory decided to leave it.' },
  wrong: { label: 'Not a problem', open: false, says: 'The factory looked and says it is not a problem.' },
};
export const STEPS = ['found', 'confirmed', 'approved', 'done', 'checked'];

// ---- What each check means: a title, why it matters and the practical next step ----------------------------------------
const CURRENT = / joint current$/;
const SAFETY = { current: j => `Look at what the ${low(j || 'arm')} meets just before it stops: a fixture, a part out of place or a cable.`,
  speed: () => 'Find out who steps in and why, and move that work so they don\'t need to.', hot: () => 'Give the hot joint slower moves or a short rest, and check the air around the robot.' };
const TEXT = {
  'Cycle time': { title: 'Cycles are slower than normal', why: 'Each part takes longer than this robot\'s normal, so the cell makes fewer parts in the same hours.',
    next: 'Watch one full cycle and look for a wait on a sensor, a gripper or a door.' },
  'Joint temperature': { title: 'A joint is running hot', why: 'A hot joint wears its grease faster, and the arm stops itself when a joint passes its limit.',
    next: 'Check the air around the robot, and give that joint slower moves or a short rest in the hot hours.' },
  'Grip time': { title: 'The gripper is slow to close', why: 'Every cycle waits for the gripper, and a slow grip can be the first sign of lost air or worn fingers.',
    next: 'Check the gripper\'s air pressure, regulator and hoses, then its fingers.' },
  'Vacuum at pick': { title: 'The vacuum is weaker at the pick', why: 'A weak vacuum drops parts before it fails outright.', next: 'Check the cups, the filter and the hoses, and change worn cups.' },
  'Time producing': { title: 'It is producing for less of its time', why: 'The robot is on but working less, so the cell makes fewer parts.',
    next: 'Give each lost hour a reason and see what it waited for most.' },
  'Battery health': { title: 'The battery runs out sooner', why: 'It works fewer hours on a charge, so it spends more of the shift charging.', next: 'Plan a battery change, and share its work out until then.' },
  'Failed tasks': { title: 'More of its tasks fail', why: 'Each failed task is done again or left for someone, and the line it feeds waits.', next: 'Look at the most common reason first, where it happens.' },
  'Time running': { title: 'The machine runs for less of its time', why: 'The machine is on but running less than in its first days.', next: 'Look at what it was doing in the hours it wasn\'t running.' },
  Blocked: { title: 'It waits for the next machine', why: 'It is ready but the machine after it isn\'t taking parts.', next: 'Look at the machine after it.' },
  'Waiting for parts': { title: 'It waits for parts', why: 'It is ready but nothing arrives from the machine before it.', next: 'Look at the machine before it.' },
  Alarms: { title: 'It raises more alarms than normal', why: 'Each alarm stops the machine until someone clears it.', next: 'Start with the alarm that comes up most.' },
};
const SIGNS = { current: j => `a current jump on the ${low(j || 'joint')}`, speed: () => 'someone slows it down', hot: () => 'a joint gets hot' };
export function textFor(check, { cause = null, stops = 0, detail = '' } = {}) {
  if (check === 'Safety stops') return { title: cause ? `It keeps stopping after ${SIGNS[cause.sign]?.(cause.joint) || 'the same sign'}` : 'It stops more than normal',
    why: 'Each stop ends the cycle and needs a person to clear it. The same sign before each one points to one cause.', next: SAFETY[cause?.sign]?.(cause?.joint) || 'Read what each stop had just before it, and find the cause once.' };
  if (CURRENT.test(check)) { const j = check.replace(CURRENT, ''); return { title: `The ${low(j)} joint draws more current`,
    why: 'The joint uses more current to do the same work. A worn gearbox, a dragging brake, a heavier payload or a stiff cable can show this way first.',
    next: 'Check the payload set in the program and the cable at that joint. If both are right, ask your integrator to inspect the joint.' }; }
  if (TEXT[check]) return TEXT[check];
  // A machine's own signal (spindle load, motor current): its check already ends with what to look at.
  const advice = String(detail).match(/\(([+−-]?\d+%)\)\.\s*(.+)$/)?.[2];
  return { title: `${check} is away from normal`, why: 'It has moved away from the machine\'s own first days, which is often the first sign of wear.', next: advice || 'Look at it before the next shift.' };
}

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
  return e.judged ? `Flagged in ${e.hours} of ${n(e.judged, 'running hour')}` : 'Flagged this week';
}

// One arm's problems, oldest first: the hourly episodes, the repeated stops, and anything this week's check flags that
// neither of them holds, so a robot that shows as Watch or Act now always has a record.
function armProblems(a, now) {
  const stories = a.stories || (a.events || []).map(e => ({ ...stopStory(e), id: e.id ?? null }));
  const eps = [...signalEpisodes(a.hours), ...stopEpisodes(stories, now)];
  for (const e of eps) if (!e.stops) e.act = a.hours.filter(h => t(h) >= e.from && t(h) < e.last && h.findings?.some(f => f.check === e.check && f.level === 'act')).length;
  for (const f of (a.weekly || []).filter(flagged)) {
    const open = eps.find(e => e.open && e.check === f.check);
    if (open) { open.level = f.level; open.detail = f.detail; if (RANK[f.level] > RANK[open.worst] || !open.worstDetail) { open.worst = f.level; open.worstDetail = f.detail; } continue; }
    const week = a.hours.filter(h => t(h) >= now - 7 * DAY && h.findings?.some(x => x.check === f.check));
    const hit = week.filter(h => h.findings.some(x => x.check === f.check && flagged(x)));
    const from = hit.length ? t(hit[0]) : now - 7 * DAY;
    eps.push({ check: f.check, from, last: hit.length ? t(hit.at(-1)) + HOUR : now, found: from + HOUR, hours: hit.length, judged: week.length, act: hit.filter(h => h.findings.some(x => x.check === f.check && x.level === 'act')).length,
      worst: f.level, worstDetail: f.detail, level: f.level, detail: f.detail, open: true, cut: false });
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
// arms:   [{ id, name, area, hours, events, stories?, weekly (analyseRobot().findings), base (its baseline) }]
// others: [{ id, name, area, kind, days: [{ at, findings }] }] (machines and mobile robots, simulated in the demo)
// work, fixes, stored: the site settings' lists. Returns every finding, those that ask for something first.
export function ledger({ arms = [], others = [], work = [], fixes = [], stored = [], now, partsPerCycle = 1, eurPerPart = null }) {
  const out = [], used = new Set();
  const take = (subject, e) => {
    const id = findingId(subject, e.check, e.from);
    // The same record: its own id, or one on this check whose time overlaps (the start moves when old hours drop off).
    const s = stored.find(x => x.id === id && !used.has(x)) || stored.find(x => !used.has(x) && x.robot === subject && x.check === e.check && x.from <= e.last && (x.snap?.last ?? x.from) >= e.from - DAY);
    if (s) used.add(s);
    return s || null;
  };
  for (const a of arms) {
    const { eps, stories } = armProblems(a, now);
    const mine = fixes.filter(f => f.serial === a.id);
    for (const e of eps) {
      const later = eps.filter(x => x.check === e.check && x.from > e.from && sameCause(x, e)).sort((p, q) => p.from - q.from)[0];
      const to = later ? later.from : Infinity;
      const s = take(a.id, e), tasks = tasksFor(work, a.id, e, to);
      const done = [...mine.filter(f => f.checks?.includes(e.check) && f.at >= e.from && f.at < to && (e.open || f.at <= e.last + 14 * DAY)).map(f => ({ at: f.at, by: f.by, what: f.what, note: f.note || '', labourH: f.labourH ?? null, partsEur: f.partsEur ?? null, l: f.l })),
        ...tasks.filter(w => w.state === 'done').map(w => ({ at: w.closedAt, by: w.closedBy, what: 'Task closed', note: w.title, l: e.worst }))].sort((p, q) => p.at - q.at);
      const last = done.at(-1), fix = last && { ...last, checks: [e.check], from: e.from };
      const result = !fix ? null : e.cause ? checkStops(a.hours, stories, fix, e.cause) : checkFix(a.hours, fix, { partsPerCycle });
      const lost = lostParts(a, e, partsPerCycle);
      const perHour = a.base?.cycleSeconds ? HOUR / a.base.cycleSeconds * partsPerCycle : null;
      out.push(build({ subject: a.id, name: a.name, area: a.area, kind: 'arm', e, s, tasks, done, result, lost, perHour, eurPerPart }));
    }
  }
  for (const o of others) for (const e of dailyProblems(o.days, now)) {
    const s = take(o.id, e), tasks = tasksFor(work, o.id, e, Infinity);
    const done = tasks.filter(w => w.state === 'done').map(w => ({ at: w.closedAt, by: w.closedBy, what: 'Task closed', note: w.title, l: e.worst }));
    out.push(build({ subject: o.id, name: o.name, area: o.area, kind: o.kind, e, s, tasks, done, result: dailyResult(o.days, e, done.at(-1)), lost: null, perHour: null, eurPerPart }));
  }
  // Records whose readings have dropped out of the hourly data keep what was stored with them.
  for (const s of stored) if (!used.has(s)) out.push(fromStored(s, [...arms, ...others].find(x => x.id === s.robot), eurPerPart));
  // The same check on the same robot again: each record points at the one before and the one after it.
  for (const f of out) {
    const mine = out.filter(x => x.subject === f.subject && x.check === f.check).sort((a, b) => a.from - b.from), i = mine.indexOf(f);
    f.before = mine[i - 1]?.id || null; f.after = mine[i + 1]?.id || null;
  }
  const order = { new: 0, still: 0, confirmed: 1, approved: 2, checking: 3 };
  return out.sort((a, b) => (b.open - a.open) || (a.open ? RANK[b.level] - RANK[a.level] || order[a.state] - order[b.state] : 0) || b.from - a.from);
}
const sameCause = (x, y) => !x.cause || !y.cause || (x.cause.sign === y.cause.sign && x.cause.joint === y.cause.joint);
const tasksFor = (work, id, e, to) => work.filter(w => w.issue === `${id}:${e.check}` && w.state !== 'dismissed' && (w.closedAt || w.at) >= e.from && w.at < to && (e.open || w.at <= e.last + 14 * DAY)).sort((p, q) => p.at - q.at);
// A machine's repair is judged on whole days: two normal days after it, or it is still there.
function dailyResult(days, e, fix) {
  if (!fix) return null;
  const after = days.filter(d => d.at >= fix.at), bad = after.filter(d => (d.findings || []).some(f => f.check === e.check && flagged(f))).length;
  return after.length < 2 ? { status: 'checking', ran: after.length * 24, need: (2 - after.length) * 24 } : { status: bad ? 'still' : 'fixed', ran: after.length * 24, need: 0, gain: null };
}

function build({ subject, name, area, kind, e, s, tasks, done, result, lost, perHour, eurPerPart }) {
  const text = textFor(e.check, { cause: e.cause, stops: e.stops?.length, detail: e.detail });
  const go = tasks[0] || null, fix = done.at(-1) || null;
  const steps = {
    found: { at: e.found, by: 'Halberd' },
    confirmed: s?.answer && s.answer !== 'wrong' ? { at: s.at, by: s.by, note: s.cause || '', partly: s.answer === 'partly' } : null,
    approved: go ? { at: go.at, by: go.by, owner: go.owner || '', due: go.due || '', task: go.id } : null,
    done: fix ? { at: fix.at, by: fix.by, what: fix.what, note: fix.note, labourH: fix.labourH ?? null, partsEur: fix.partsEur ?? null } : null,
    checked: result && result.status !== 'checking' ? { at: result.to ?? fix.at, status: result.status, by: 'Halberd' } : null,
  };
  // A repair that held for its two days of running, with the reading flagged again since: it came back.
  const back = result?.status === 'fixed' && e.open && e.last > (result.to ?? 0);
  const state = s?.answer === 'wrong' ? 'wrong' : s?.left ? 'left'
    : result ? (result.status === 'checking' ? 'checking' : result.status === 'fixed' && !back ? 'fixed' : 'still')
    : !e.open ? 'gone' : go && go.state === 'open' ? 'approved' : steps.confirmed ? 'confirmed' : 'new';
  const eur = v => v == null || !(eurPerPart > 0) ? null : Math.round(v * eurPerPart);
  const parts = lost ? Math.round(lost.parts) : null, gain = state === 'fixed' && result?.gain > 0 ? result.gain : null;
  const verified = gain == null ? null : { parts: gain, eur: eur(gain), hours: result.ran };
  const f = {
    id: findingId(subject, e.check, e.from), subject, name, area: area || null, kind, check: e.check, title: text.title, why: text.why, next: text.next,
    from: e.from, found: e.found, last: e.last, cut: !!e.cut, level: e.open ? e.level : 'ok', worst: e.worst, fact: e.worstDetail || e.detail || (e.stops ? evidence(e) : ''), now: e.detail || '',
    seen: e.open, state, open: STATES[state].open, back, sure: sureness(e), evidence: evidence(e), hours: e.hours, judged: e.judged ?? null, stops: e.stops || null, cause: e.cause || null, days: e.days ?? null,
    steps, repairs: done, result: result ? { status: result.status, need: result.need, ran: result.ran, to: result.to ?? null, gain: result.gain ?? null, again: result.again ?? null, checks: result.checks || [] } : null,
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

function fromStored(s, asset, eurPerPart) {
  const p = s.snap || {}, text = textFor(s.check, { cause: p.cause, detail: p.fact });
  const state = s.answer === 'wrong' ? 'wrong' : s.left ? 'left' : p.state && !STATES[p.state].open ? p.state : 'gone';
  const verified = p.gain > 0 && state === 'fixed' ? { parts: p.gain, eur: eurPerPart > 0 ? Math.round(p.gain * eurPerPart) : null, hours: p.ran || null } : null;
  return { id: s.id, subject: s.robot, name: asset?.name || p.name || s.robot, area: asset?.area || null, kind: asset?.kind || 'arm', check: s.check, title: text.title, why: text.why, next: text.next,
    from: s.from, found: p.found ?? s.from, last: p.last ?? s.from, cut: false, level: 'ok', worst: p.worst || 'watch', fact: p.fact || '', now: '', seen: false, state, open: false, back: false, sure: p.sure || 'early', evidence: p.evidence || '',
    hours: null, judged: null, stops: null, cause: p.cause || null, days: null,
    steps: { found: { at: p.found ?? s.from, by: 'Halberd' }, confirmed: s.answer && s.answer !== 'wrong' ? { at: s.at, by: s.by, note: s.cause || '', partly: s.answer === 'partly' } : null,
      approved: p.approved || null, done: p.done || null, checked: p.checked || null },
    repairs: p.done ? [p.done] : [], result: p.checked ? { status: p.checked.status, need: 0, ran: p.ran ?? null, to: p.checked.at, gain: p.gain ?? null, again: null, checks: [] } : null, cost: null,
    value: { estimated: p.parts == null ? null : { parts: p.parts, eur: eurPerPart > 0 ? Math.round(p.parts * eurPerPart) : null, slower: null, seconds: null }, confirmed: s.worth || null, verified,
      credited: verified?.eur != null && s.credit ? { ...s.credit, eur: Math.round(verified.eur * s.credit.share) } : null },
    stake: null, left: s.left || null, wrong: s.answer === 'wrong' ? { why: s.cause || '', by: s.by, at: s.at } : null, same: s.same || null, stored: s, old: true };
}

// The record a link means: its id, else the one that asks for something on that robot and check ("robot:check", as the
// floor's issues are named), else the latest on them.
export function findFinding(list, id) {
  const exact = list.find(f => f.id === id); if (exact) return exact;
  const i = String(id).lastIndexOf(':'), dated = /^\d{8}$/.test(id.slice(i + 1)), key = dated ? id.slice(0, i) : id, j = key.lastIndexOf(':');
  const subject = key.slice(0, j), check = slug(key.slice(j + 1));
  const mine = list.filter(f => f.subject === subject && slug(f.check) === check);
  return mine.find(f => f.open) || mine.sort((a, b) => b.from - a.from)[0] || null;
}

// ---- What people say about a finding: each returns a new list to save ---------------------------------------------------------
const snapOf = f => ({ name: clean(f.name, 60), found: f.found, last: f.last, worst: f.worst, state: f.state, fact: clean(f.fact, 160), sure: f.sure, evidence: clean(f.evidence, 60),
  ...(f.cause && { cause: f.cause }), ...(f.value.estimated?.parts != null && { parts: f.value.estimated.parts }), ...(f.result?.gain != null && { gain: f.result.gain, ran: f.result.ran }),
  ...(f.steps.approved && { approved: (({ task, ...x }) => x)(f.steps.approved) }), ...(f.steps.done && { done: { ...f.steps.done, note: clean(f.steps.done.note, 120) } }), ...(f.steps.checked && { checked: f.steps.checked }) });
// Writes one person's entry, and refreshes the kept copy of the readings on every stored record we can still read.
function put(list, f, change, all = []) {
  const old = list.find(x => x.id === f.stored?.id) || { id: f.id, robot: f.subject, check: f.check, from: f.from };
  const entry = { ...old, ...change, snap: snapOf(f) };
  for (const k of Object.keys(entry)) if (entry[k] === undefined) delete entry[k];
  const rest = list.filter(x => x.id !== old.id).map(x => { const y = all.find(z => z.stored?.id === x.id && !z.old); return y ? { ...x, snap: snapOf(y) } : x; });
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
