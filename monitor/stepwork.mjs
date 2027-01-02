// app engine
// The steps of each order in the released plan, and what people report at them: the rules of supabase/stepwork.sql, for demos and for
// what a page shows. Both must give the same answers in the same words (supabase/tests/stepwork-same.mjs). Pure functions, no I/O.
//   work     [{ id, job, step (from 1), n (1, 2, 3 at that step), version, what, state, good, scrap, why, began, by, at }], every report ever kept
//   state    'waiting', 'going', 'blocked', 'checking' (finished by whoever did it, and not checked yet) or 'done'.
//   good, scrap and rework are totals so far at that step, never amounts to add. rework waits to be put right; mended is how many of the good came good after it.
//   method: the revision of the step's instruction its sender worked to (methods.mjs). found: what a check found. made: when a report made with no connection was made.
//   hours: people's hours at the step so far, all of them together, or null when nobody typed any. Whose they were is not asked.
//   person, setter, beside: who was doing it from the newest start or takeover on, who set it up, and who was there with them (ids in People), or null.
// What a person reports is never mixed with the parts a cell counts by itself, and finishing every step does not finish the order.
import { stopping, stopText } from './holds.mjs';
import { current, checksSaid } from './methods.mjs';
import { startNo } from './eligible.mjs';
import { byName } from './worktime.mjs';
const WHAT = ['start', 'count', 'mend', 'block', 'clear', 'done', 'pass', 'fail', 'reopen', 'hours', 'take'], WEEK = 7 * 86400;
// What has been taken on at a step: good, scrap, and what waits for rework.
export const taken = w => w ? w.good + w.scrap + (w.rework || 0) : 0;
const latest = plans => plans.reduce((a, p) => !a || p.version > a.version ? p : a, null);
export const isOpenJob = (jobs, id) => jobs.some(j => j.id === id && !j.finished && !j.sent);
export const nowOf = (work, job, step) => work.reduce((a, w) => w.job === job && w.step === step && (!a || w.n > a.n) ? w : a, null);

// One report, kept or refused. s: { jobs, plans, work, holds, inspections, methods }. ask: { id, job, step, version, n (the last report they saw, 0 for none), what, good, scrap, rework, why, method, found, made }.
// s.crew: what machines ask for and what people have (eligible.mjs ctx, with dayAt: a moment to its day at the site); null when it could not be read, left out when the
// site checks it and this page does not. s.times: the hours kept by name (worktime.mjs).
// Returns the reports as they are after, or throws and leaves them as they were.
export function report(s, ask, { by, at }) {
  const no = why => { throw new Error(why); }, { job, step, what } = ask;
  const same = s.work.find(w => w.id === ask.id); if (same) return same.job === job && same.step === step && same.what === what ? s.work : no('this report was already used for another step');
  const plan = latest(s.plans); if (!plan) no('no plan has been released yet');
  if (ask.version !== plan.version) no(`version ${plan.version} of the plan has been released since: read it first`);
  const order = plan.orders.find(o => o.job === job); if (!order) no('that order is not in the plan');
  if (!isOpenJob(s.jobs, job)) no(`${order.name} is no longer open`);
  if (!Number.isInteger(step) || !order.steps?.[step - 1]) no('that step is not in the plan');
  if (!WHAT.includes(what)) no('that is not something a step can be told');
  const told = typeof ask.made === 'number' && ask.made <= at ? Math.floor(ask.made) : null;
  if (told !== null && told < at - WEEK) no('this was reported more than 7 days ago: look at the step and report it again');
  let to = null;
  if (what !== 'block') {
    if (s.holds === null) no('holds could not be read, so whether this order is on hold is not known');
    const hold = stopping(s.holds || [], s.inspections || [], job); if (hold) no(`${order.name} is ${stopText(hold)}. Only a stop can be reported until the hold is cleared`);
    if (s.methods === null) no('the instructions could not be read, so what this step is worked to is not known');
    to = current(s.methods || [], order.part, step, order.steps[step - 1].station);
    if (to?.state === 'withdrawn') no('the instruction for this step was withdrawn. Only a stop can be reported until there is a new one');
    if (to && ask.method !== to.id) no(`revision ${to.n} of the instruction is the one to work to: read it first`);
  }
  const last = nowOf(s.work, job, step), now = { rework: 0, mended: 0, hours: null, person: null, setter: null, beside: null, ...(last || { n: 0, state: 'waiting', good: 0, scrap: 0, why: null, began: null }) };
  if (ask.n !== now.n) no(last ? `there is a newer report on this step, by ${last.by}: look at it again` : 'nothing is reported on this step yet: look at it again');
  const before = step > 1 ? nowOf(s.work, job, step - 1) : null, after = nowOf(s.work, job, step + 1), next = { state: now.state, good: now.good, scrap: now.scrap, rework: now.rework, mended: now.mended, why: now.why, began: now.began, found: null, hours: now.hours ?? null, person: now.person ?? null, setter: now.setter ?? null, beside: now.beside ?? null }, whole = v => Number.isInteger(v) && v >= 0 && v <= 1e6;
  if (what === 'reopen') {
    if (now.state !== 'done') no('this step is not finished');
    if (after?.state === 'done') no(`step ${step + 1} is finished: open that one again first`);
    next.state = 'going';
  } else if (now.state === 'done') no('this step is finished: open it again to change it');
  else if (what === 'pass' || what === 'fail') {
    if (now.state !== 'checking') no('this step is not waiting for a check');
    if (what === 'fail') {
      const why = typeof ask.why === 'string' ? ask.why.trim() : ''; if (!why || why.length > 200) no('say what is wrong, in up to 200 characters');
      next.state = 'going'; next.why = why;
    } else {
      const out = checksSaid(to?.checks || [], ask.found); if (out) no(out);
      next.state = 'done'; next.why = null; next.found = { values: ask.found, finished: now.by };
    }
  } else if (now.state === 'checking') no('this step waits for its check: pass it or send it back');
  else if (what === 'hours') {
    if (now.began == null) no('start this step first');
    if (byName(s.times, job, step)) no('the hours at this step are kept by name, so no total is typed');
    if (!(typeof ask.hours === 'number' && ask.hours > 0 && ask.hours <= 1e5 && Math.round(ask.hours * 100) / 100 === ask.hours)) no('say the hours spent at this step so far, above 0, to two decimals at most');
    if (ask.hours === now.hours) no('those are the hours already kept');
    next.hours = ask.hours;
  } else if (what === 'take') {
    if (now.began == null) no('start this step first');
    if (!ask.person) no('say who takes it over');
    if (ask.person === now.person && (ask.beside || null) === (now.beside ?? null)) no('that is who is doing it already');
  } else if (what === 'start') {
    if (now.began != null) no('this step has already begun');
    if (now.state === 'blocked') no('clear what is stopping it first');
    if (step > 1 && !(before?.good > 0)) no(`nothing good has come from step ${step - 1} yet`);
    next.state = 'going'; next.began = told ?? at;
  } else if (what === 'count') {
    const rework = ask.rework ?? now.rework;
    if (now.began == null) no('start this step first');
    if (!whole(ask.good) || !whole(ask.scrap) || !whole(rework)) no('say how many are good and how many are scrap, as whole numbers');
    if (ask.good === now.good && ask.scrap === now.scrap && rework === now.rework) no('those are the figures already kept');
    if (ask.good < now.mended) no(`${now.mended} came good after rework, so good can not be less`);
    if (step > 1 && ask.good + ask.scrap + rework > (before?.good || 0)) no(`only ${before?.good || 0} good have come from step ${step - 1}`);
    if (after && taken(after) > ask.good) no(`step ${step + 1} has already taken ${taken(after)}`);
    next.good = ask.good; next.scrap = ask.scrap; next.rework = rework;
  } else if (what === 'mend') {
    if (!now.rework) no('nothing is waiting for rework at this step');
    if (!whole(ask.good) || !whole(ask.scrap) || ask.good + ask.scrap === 0) no('say how many came good and how many are scrap, as whole numbers');
    if (ask.good + ask.scrap > now.rework) no(`only ${now.rework} ${now.rework === 1 ? 'is' : 'are'} waiting for rework`);
    next.good += ask.good; next.scrap += ask.scrap; next.rework -= ask.good + ask.scrap; next.mended += ask.good;
  } else if (what === 'block') {
    const why = typeof ask.why === 'string' ? ask.why.trim() : '';
    if (now.state === 'blocked') no('this step is already stopped');
    if (!why || why.length > 200) no('say what is stopping it, in up to 200 characters');
    next.state = 'blocked'; next.why = why;
  } else if (what === 'clear') {
    if (now.state !== 'blocked') no('this step is not stopped');
    next.state = now.began == null ? 'waiting' : 'going'; next.why = null;
  } else {
    if (now.began == null) no('start this step first');
    if (now.state === 'blocked') no('clear what is stopping it first');
    if (taken(now) === 0) no('say how many were made first');
    if (now.rework) no(`${now.rework} ${now.rework === 1 ? 'is' : 'are'} still waiting for rework`);
    if (step > 1 && before?.state !== 'done') no(`step ${step - 1} is not finished`);
    const left = step > 1 ? before.good - taken(now) : 0; if (left > 0) no(`${left} ${left === 1 ? 'is' : 'are'} still waiting at this step`);
    next.state = to?.checks.length ? 'checking' : 'done'; next.why = null;
  }
  // Who is doing it: asked when it begins and when someone takes it over, and looked at again when it goes on after a stop or after it was finished.
  if (['start', 'take', 'reopen'].includes(what) || what === 'clear' && now.began != null) {
    if (s.crew === null) no('what this machine asks for could not be read, so who may do it is not known');
    const named = ask.person || null; if (named || what === 'start') { next.person = named; next.beside = ask.beside || null; } if (what === 'start') next.setter = ask.setter || null;
    const at_ = order.steps[step - 1], out = s.crew && startNo(s.crew, { person: next.person, setter: next.setter, beside: next.beside, station: at_.station, setup: what === 'start' && at_.setup > 0, on: s.crew.dayAt?.(told ?? at) ?? s.crew.today });
    if (out) no(out);
  }
  return [{ id: ask.id, job, step, n: now.n + 1, version: plan.version, what, ...next, method: to?.id ?? null, made: told, by, at }, ...s.work];
}

// One order's steps for a page. here: good parts from the step before that this one has not taken yet, null when it is the first step or
// nothing is reported before it. minutes: the work the plan holds at it, null when a part's time there is not known. ready: it can be worked on.
// held: the order is on quality hold, or whether it is could not be read, so no step of it is offered.
export function stepsOf(order, work, held = false) {
  return (order.steps || []).map((x, k) => {
    const n = k + 1, now = nowOf(work, order.job, n), before = k ? nowOf(work, order.job, k) : null, given = before?.began != null ? before.good : null;
    return { ...x, n, now, state: now?.state || 'waiting', good: now?.began != null ? now.good : null, scrap: now?.began != null ? now.scrap : null, rework: now?.rework || 0, here: !k || given == null ? null : given - taken(now),
      held, ready: !held && (!k || given > 0), minutes: x.minutes == null || order.left == null ? null : x.minutes * order.left };
  });
}

// The newest plan an order is in. A later one leaves out an order that is finished, and what was done to it is still told by its own.
export const planWith = (plans, job) => latest(plans.filter(p => p.orders.some(o => o.job === job)));
// What was last reported at the last step of each order, by the newest plan it is in: { [order]: { good, at, done } }. One with nothing there is left out.
export function lastSteps({ plans, work }) {
  const newest = new Map([...plans].sort((a, b) => a.version - b.version).flatMap(p => p.orders.map(o => [o.job, o])));
  return Object.fromEntries([...newest.values()].flatMap(o => { const w = nowOf(work || [], o.job, (o.steps || []).length); return w ? [[o.job, { good: w.good, at: w.at, done: w.state === 'done' }]] : []; }));
}

// When people say an order began: the earliest start at any of its steps, or null.
export const beganAt = (work, job) => (work || []).reduce((t, w) => w.job === job && w.began != null && (t == null || w.began < t) ? w.began : t, null);
// The steps a later version must keep as they are: each one of an open order that has work reported at it.
export function keptSteps({ jobs, plans, work }) {
  return (latest(plans)?.orders || []).filter(o => isOpenJob(jobs, o.job)).flatMap(o => (o.steps || []).flatMap((was, k) => nowOf(work || [], o.job, k + 1) ? [{ job: o.job, name: o.name, step: k + 1, was }] : []));
}

// A stopped step, for the inbox. work null: it could not be read, so nothing is said either way.
export function attention({ jobs, plans, work }) {
  const plan = work && latest(plans); if (!plan) return [];
  const all = plan.orders.filter(o => isOpenJob(jobs, o.job)).flatMap(o => stepsOf(o, work).map(x => ({ o, x })));
  const checks = all.filter(({ x }) => x.state === 'checking').map(({ o, x }) => ({ id: `stepwork:check:${o.job}:${x.n}:${x.now.n}`, source: 'stepwork', sev: 'warn', name: o.name, title: 'A finished step waits for its check',
    fact: `Step ${x.n}, at ${x.place || x.station}. Finished by ${x.now.by}.`, next: 'Check it, then pass it or send it back', href: `#/orders/work/${encodeURIComponent(x.station)}` }));
  return [...all.filter(({ x }) => x.state === 'blocked').map(({ o, x }) => ({ id: `stepwork:${o.job}:${x.n}:${x.now.n}`, source: 'stepwork', sev: 'warn', name: o.name,
    title: 'A step of an order has stopped', fact: `Step ${x.n}, at ${x.place || x.station}: ${x.now.why}. Reported by ${x.now.by}.`, next: 'Clear what is stopping it', href: `#/orders/work/${encodeURIComponent(x.station)}` })), ...checks];
}
