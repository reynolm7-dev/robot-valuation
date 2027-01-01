// app engine
// The steps of each order in the released plan, and what people report at them: the rules of supabase/stepwork.sql, for demos and for
// what a page shows. Both must give the same answers in the same words (supabase/tests/stepwork-same.mjs). Pure functions, no I/O.
//   work     [{ id, job, step (from 1), n (1, 2, 3 at that step), version, what, state, good, scrap, why, began, by, at }], every report ever kept
//   state    'waiting', 'going', 'blocked' or 'done'. good and scrap are totals so far at that step, never amounts to add.
// What a person reports is never mixed with the parts a cell counts by itself, and finishing every step does not finish the order.
import { stopping, stopText } from './holds.mjs';
const WHAT = ['start', 'count', 'block', 'clear', 'done', 'reopen'];
const latest = plans => plans.reduce((a, p) => !a || p.version > a.version ? p : a, null);
export const isOpenJob = (jobs, id) => jobs.some(j => j.id === id && !j.finished && !j.sent);
export const nowOf = (work, job, step) => work.reduce((a, w) => w.job === job && w.step === step && (!a || w.n > a.n) ? w : a, null);

// One report, kept or refused. s: { jobs, plans, work, holds, inspections }. ask: { id, job, step, version, n (the last report they saw, 0 for none), what, good, scrap, why }.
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
  if (what !== 'block') {
    if (s.holds === null) no('holds could not be read, so whether this order is on hold is not known');
    const hold = stopping(s.holds || [], s.inspections || [], job); if (hold) no(`${order.name} is ${stopText(hold)}. Only a stop can be reported until the hold is cleared`);
  }
  const last = nowOf(s.work, job, step), now = last || { n: 0, state: 'waiting', good: 0, scrap: 0, why: null, began: null };
  if (ask.n !== now.n) no(last ? `there is a newer report on this step, by ${last.by}: look at it again` : 'nothing is reported on this step yet: look at it again');
  const before = step > 1 ? nowOf(s.work, job, step - 1) : null, after = nowOf(s.work, job, step + 1), next = { state: now.state, good: now.good, scrap: now.scrap, why: now.why, began: now.began };
  if (what === 'reopen') {
    if (now.state !== 'done') no('this step is not finished');
    if (after?.state === 'done') no(`step ${step + 1} is finished: open that one again first`);
    next.state = 'going';
  } else if (now.state === 'done') no('this step is finished: open it again to change it');
  else if (what === 'start') {
    if (now.began != null) no('this step has already begun');
    if (now.state === 'blocked') no('clear what is stopping it first');
    if (step > 1 && !(before?.good > 0)) no(`nothing good has come from step ${step - 1} yet`);
    next.state = 'going'; next.began = at;
  } else if (what === 'count') {
    const whole = v => Number.isInteger(v) && v >= 0 && v <= 1e6;
    if (now.began == null) no('start this step first');
    if (!whole(ask.good) || !whole(ask.scrap)) no('say how many are good and how many are scrap, as whole numbers');
    if (ask.good === now.good && ask.scrap === now.scrap) no('those are the figures already kept');
    if (step > 1 && ask.good + ask.scrap > (before?.good || 0)) no(`only ${before?.good || 0} good have come from step ${step - 1}`);
    if (after && after.good + after.scrap > ask.good) no(`step ${step + 1} has already taken ${after.good + after.scrap}`);
    next.good = ask.good; next.scrap = ask.scrap;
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
    if (now.good + now.scrap === 0) no('say how many were made first');
    if (step > 1 && before?.state !== 'done') no(`step ${step - 1} is not finished`);
    const left = step > 1 ? before.good - now.good - now.scrap : 0; if (left > 0) no(`${left} ${left === 1 ? 'is' : 'are'} still waiting at this step`);
    next.state = 'done';
  }
  return [{ id: ask.id, job, step, n: now.n + 1, version: plan.version, what, ...next, by, at }, ...s.work];
}

// One order's steps for a page. here: good parts from the step before that this one has not taken yet, null when it is the first step or
// nothing is reported before it. minutes: the work the plan holds at it, null when a part's time there is not known. ready: it can be worked on.
// held: the order is on quality hold, or whether it is could not be read, so no step of it is offered.
export function stepsOf(order, work, held = false) {
  return (order.steps || []).map((x, k) => {
    const n = k + 1, now = nowOf(work, order.job, n), before = k ? nowOf(work, order.job, k) : null, given = before?.began != null ? before.good : null;
    return { ...x, n, now, state: now?.state || 'waiting', good: now?.began != null ? now.good : null, scrap: now?.began != null ? now.scrap : null, here: !k || given == null ? null : given - (now ? now.good + now.scrap : 0),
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

// The steps a later version must keep as they are: each one of an open order that has work reported at it.
export function keptSteps({ jobs, plans, work }) {
  return (latest(plans)?.orders || []).filter(o => isOpenJob(jobs, o.job)).flatMap(o => (o.steps || []).flatMap((was, k) => nowOf(work || [], o.job, k + 1) ? [{ job: o.job, name: o.name, step: k + 1, was }] : []));
}

// A stopped step, for the inbox. work null: it could not be read, so nothing is said either way.
export function attention({ jobs, plans, work }) {
  const plan = work && latest(plans); if (!plan) return [];
  return plan.orders.filter(o => isOpenJob(jobs, o.job)).flatMap(o => stepsOf(o, work).filter(x => x.state === 'blocked').map(x => ({ id: `stepwork:${o.job}:${x.n}:${x.now.n}`, source: 'stepwork', sev: 'warn', name: o.name,
    title: 'A step of an order has stopped', fact: `Step ${x.n}, at ${x.place || x.station}: ${x.now.why}. Reported by ${x.now.by}.`, next: 'Clear what is stopping it', href: `#/orders/work/${encodeURIComponent(x.station)}` })));
}
