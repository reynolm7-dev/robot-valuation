// Stock promised to orders, and released plans: read, asked for and released. On a real site supabase/plan.sql decides, with the item
// locked, so what a page shows can never promise the same stock twice. In a demo the same rules (engine/reserve.js) are kept in this browser.
import { rpc } from './api.js';
import { logActivity } from './data.js';
import { myName } from './app.js';
import { recordsOf, loadRecords, newId } from './records.js';
import { hold, takeBack, freeClosed, release } from './engine/reserve.js';
import { report, lastSteps } from './engine/stepwork.js';
import { waiting, keepWaiting, sendWaiting } from './waiting.js';

// The plan as read, and for every order what was last reported at its last step: what it has made where no cell counts it (orderPlan in app.js).
const seen = (data, plan) => { data.reported = plan ? lastSteps(plan) : null; return data.plan = plan; };
export const TOLD = ['block', 'clear', 'done', 'pass', 'fail', 'reopen'];   // the reports that go in the order's history
const KEY = data => `halberd.demo.plan.${data.factory}`;
export const canPlan = data => !!(data.demo || data.keeps);
const jobs = data => data.settings.jobs || [];
// In a demo: what the rules ask, holds and the checks that tie an order to a batch among it.
const rules = async data => { await loadRecords(data, ['item', 'stock-move', 'hold', 'inspection', 'method']);
  return { items: recordsOf(data, 'item'), moves: recordsOf(data, 'stock-move'), holds: recordsOf(data, 'hold'), inspections: recordsOf(data, 'inspection'), methods: recordsOf(data, 'method'), jobs: jobs(data), drawings: data.drawings, ...data.plan }; };
const me = () => ({ by: myName(), at: Math.floor(Date.now() / 1000), seq: Date.now() });
const keep = (data, plan) => { seen(data, plan); try { localStorage.setItem(KEY(data), JSON.stringify(plan)); } catch { /* private window */ } };

// { plans, promises, work (what people reported at the steps) }, or null when they could not be read: not known, which is not none. Read again each time a page opens.
// keep: with no connection, the plan as it was last read, and data.planAsOf says when that was (Work only, which goes on with no connection).
export async function loadPlan(data, { keep: asRead = false } = {}) {
  data.planAsOf = null;
  if (!canPlan(data)) return seen(data, { plans: [], promises: [], work: [] });
  if (data.demo) {
    let kept = null; try { kept = JSON.parse(localStorage.getItem(KEY(data))); } catch { /* nothing kept */ }
    const plan = { plans: kept?.plans || [], promises: kept?.promises || [], work: kept?.work || [] }, promises = freeClosed(plan.promises, jobs(data), { ...me(), by: 'Halberd' });
    if (promises.some((p, k) => p !== plan.promises[k])) keep(data, { ...plan, promises }); else seen(data, plan);
    return data.plan;
  }
  try { const [r, work] = await Promise.all([rpc('monitor_list_plan', { p_site: data.id }), rpc('monitor_list_steps', { p_site: data.id })]); data.planRead = { at: Math.floor(Date.now() / 1000), plan: { plans: r.plans, promises: r.reservations, work } }; return seen(data, data.planRead.plan); }
  catch (e) { if (asRead && e instanceof TypeError && data.planRead) { data.planAsOf = data.planRead.at; return seen(data, data.planRead.plan); } return seen(data, null); }
}
// Promises stock to an order. Refused with what is free, as an error to say.
export async function promise(data, { item, job, qty }, name) {
  const ask = { id: newId(), job, item: item.id, qty, unit: item.unit, needed: null };
  let said;
  if (data.demo) { const out = hold(await rules(data), ask, me()); said = out.said; if (said.state === 'held') keep(data, { ...data.plan, promises: out.promises }); }
  else { said = await rpc('monitor_reserve', { p_site: data.id, p_ask: ask }); await loadPlan(data); }
  if (said.state !== 'held') throw new Error(`Not promised: ${said.why}.`);
  await logActivity(data, `Promised ${qty} ${item.unit} of ${item.name} to ${name}`, `job:${job}`);
}
export async function endPromise(data, r, what) {
  if (data.demo) keep(data, { ...data.plan, promises: takeBack(data.plan.promises, r.id, me()) });
  else { await rpc('monitor_end_reservation', { p_site: data.id, p_id: r.id }); await loadPlan(data); }
  await logActivity(data, `Took back ${what}`, `job:${r.job}`);
}
// next: releaseOf()'s answer. All of it is kept, or none. The key goes with it, so pressing again after a lost answer releases it once.
export async function releasePlan(data, next) {
  if (data.demo) keep(data, { ...data.plan, ...release(await rules(data), next, me()) });
  else await rpc('monitor_release_plan', { p_site: data.id, p_version: next.version, p_key: next.key, p_plan: { orders: next.orders, out: next.out }, p_asks: next.asks });
  await logActivity(data, `Released version ${next.version} of the plan, ${next.orders.length} ${next.orders.length === 1 ? 'order' : 'orders'}`, 'site');
}
// One report at a step (engine/stepwork.js), read afresh first so that another tab's report is seen. The ask keeps its ID, so one sent again is kept once.
// On a real site one that finds no connection waits on this device (waiting.js), and so does one made while others wait: they go in order. Returns whether it waits.
export async function reportStep(data, ask, text) {
  if (data.demo) { await loadPlan(data); keep(data, { ...data.plan, work: report(await rules(data), ask, me()) }); }
  else {
    const wait = () => keepWaiting(data, ask, text);
    if (waiting(data).some(x => !x.no)) { wait(); await sendWaiting(data); await loadPlan(data, { keep: true }); return waiting(data).some(x => x.ask.id === ask.id); }
    try { await rpc('monitor_report_step', { p_site: data.id, p_ask: ask }); } catch (e) { if (!(e instanceof TypeError)) throw e; wait(); await loadPlan(data, { keep: true }); return true; }
    await loadPlan(data, { keep: true });
  }
  if (TOLD.includes(ask.what)) await logActivity(data, text, `job:${ask.job}`).catch(e => { if (!(e instanceof TypeError)) throw e; });   // the report is kept, whatever becomes of its line in the history
  return false;
}
