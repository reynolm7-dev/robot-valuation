// Stock promised to orders, and released plans: read, asked for and released. On a real site supabase/plan.sql decides, with the item
// locked, so what a page shows can never promise the same stock twice. In a demo the same rules (engine/reserve.js) are kept in this browser.
import { rpc } from './api.js';
import { logActivity } from './data.js';
import { myName } from './app.js';
import { recordsOf, newId } from './records.js';
import { hold, takeBack, freeClosed, release } from './engine/reserve.js';

const KEY = data => `halberd.demo.plan.${data.factory}`;
export const canPlan = data => !!(data.demo || data.keeps);
const jobs = data => data.settings.jobs || [];
const rules = data => ({ items: recordsOf(data, 'item'), moves: recordsOf(data, 'stock-move'), jobs: jobs(data), drawings: data.drawings, ...data.plan });
const me = () => ({ by: myName(), at: Math.floor(Date.now() / 1000), seq: Date.now() });
const keep = (data, plan) => { data.plan = plan; try { localStorage.setItem(KEY(data), JSON.stringify(plan)); } catch { /* private window */ } };

// { plans, promises }, or null when they could not be read: not known, which is not none. Read again each time a page opens.
export async function loadPlan(data) {
  if (!canPlan(data)) return data.plan = { plans: [], promises: [] };
  if (data.demo) {
    let kept = null; try { kept = JSON.parse(localStorage.getItem(KEY(data))); } catch { /* nothing kept */ }
    const plan = { plans: kept?.plans || [], promises: kept?.promises || [] }, promises = freeClosed(plan.promises, jobs(data), { ...me(), by: 'Halberd' });
    if (promises.some((p, k) => p !== plan.promises[k])) keep(data, { ...plan, promises }); else data.plan = plan;
    return data.plan;
  }
  try { const r = await rpc('monitor_list_plan', { p_site: data.id }); return data.plan = { plans: r.plans, promises: r.reservations }; }
  catch { return data.plan = null; }
}
// Promises stock to an order. Refused with what is free, as an error to say.
export async function promise(data, { item, job, qty }, name) {
  const ask = { id: newId(), job, item: item.id, qty, unit: item.unit, needed: null };
  let said;
  if (data.demo) { const out = hold(rules(data), ask, me()); said = out.said; if (said.state === 'held') keep(data, { ...data.plan, promises: out.promises }); }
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
  if (data.demo) keep(data, release(rules(data), next, me()));
  else await rpc('monitor_release_plan', { p_site: data.id, p_version: next.version, p_key: next.key, p_plan: { orders: next.orders, out: next.out }, p_asks: next.asks });
  await logActivity(data, `Released version ${next.version} of the plan, ${next.orders.length} ${next.orders.length === 1 ? 'order' : 'orders'}`, 'site');
}
