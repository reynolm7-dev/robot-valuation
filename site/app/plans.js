// Stock promised to orders, and released plans: read, asked for and released. On a real site supabase/plan.sql decides, with the item
// locked, so what a page shows can never promise the same stock twice. In a demo the same rules (engine/reserve.js) are kept in this browser.
import { rpc } from './api.js';
import { logActivity } from './data.js';
import { myName } from './app.js';
import { recordsOf, loadRecords, newId } from './records.js';
import { hold, takeBack, freeClosed, release } from './engine/reserve.js';
import { report, lastSteps } from './engine/stepwork.js';

// The plan as read, and for every order what was last reported at its last step: what it has made where no cell counts it (orderPlan in app.js).
const seen = (data, plan) => { data.reported = plan ? lastSteps(plan) : null; return data.plan = plan; };
const KEY = data => `halberd.demo.plan.${data.factory}`;
export const canPlan = data => !!(data.demo || data.keeps);
const jobs = data => data.settings.jobs || [];
// In a demo: what the rules ask, holds and the checks that tie an order to a batch among it.
const rules = async data => { await loadRecords(data, ['item', 'stock-move', 'hold', 'inspection']);
  return { items: recordsOf(data, 'item'), moves: recordsOf(data, 'stock-move'), holds: recordsOf(data, 'hold'), inspections: recordsOf(data, 'inspection'), jobs: jobs(data), drawings: data.drawings, ...data.plan }; };
const me = () => ({ by: myName(), at: Math.floor(Date.now() / 1000), seq: Date.now() });
const keep = (data, plan) => { seen(data, plan); try { localStorage.setItem(KEY(data), JSON.stringify(plan)); } catch { /* private window */ } };

// { plans, promises, work (what people reported at the steps) }, or null when they could not be read: not known, which is not none. Read again each time a page opens.
export async function loadPlan(data) {
  if (!canPlan(data)) return seen(data, { plans: [], promises: [], work: [] });
  if (data.demo) {
    let kept = null; try { kept = JSON.parse(localStorage.getItem(KEY(data))); } catch { /* nothing kept */ }
    const plan = { plans: kept?.plans || [], promises: kept?.promises || [], work: kept?.work || [] }, promises = freeClosed(plan.promises, jobs(data), { ...me(), by: 'Halberd' });
    if (promises.some((p, k) => p !== plan.promises[k])) keep(data, { ...plan, promises }); else seen(data, plan);
    return data.plan;
  }
  try { const [r, work] = await Promise.all([rpc('monitor_list_plan', { p_site: data.id }), rpc('monitor_list_steps', { p_site: data.id })]); return seen(data, { plans: r.plans, promises: r.reservations, work }); }
  catch { return seen(data, null); }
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
export async function reportStep(data, ask, text) {
  if (data.demo) { await loadPlan(data); keep(data, { ...data.plan, work: report(await rules(data), ask, me()) }); }
  else { await rpc('monitor_report_step', { p_site: data.id, p_ask: ask }); await loadPlan(data); }
  if (['block', 'clear', 'done', 'reopen'].includes(ask.what)) await logActivity(data, text, `job:${ask.job}`);
}
