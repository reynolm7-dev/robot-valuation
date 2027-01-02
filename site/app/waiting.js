// Reports that found no connection: kept on this device, in order, and sent when it is back. The rules are in engine/waiting.js. The site checks each one
// again when it arrives. One it refuses stays here with the reason until a person drops it: nothing that was reported goes without a word.
// They are sent only under the account that made them. A demo has nobody to send to, so it never has any.
import { rpc, session } from './api.js';
import { myName } from './app.js';
import { logActivity } from './data.js';
import { mine, settle } from './engine/waiting.js';
import { TOLD } from './plans.js';

const KEY = data => `halberd.waiting.${data.id}`, who = () => session()?.email || '';
const all = data => { if (data.demo) return []; try { return JSON.parse(localStorage.getItem(KEY(data))) || []; } catch { return []; } };
const put = (data, list) => { if (list.length) localStorage.setItem(KEY(data), JSON.stringify(list)); else localStorage.removeItem(KEY(data)); };
export const waiting = data => mine(all(data), who()), others = data => all(data).length - waiting(data).length;
// A device that keeps nothing (a private window, or full) is said, as the report is then not kept anywhere.
export function keepWaiting(data, ask, text) {
  try { put(data, [...all(data), { ask: { ...ask, made: Math.floor(Date.now() / 1000) }, user: who(), by: who() || myName(), text }]); }
  catch { throw new Error('There is no connection, and this browser can not keep it until there is. Write it down and report it again'); }
}
export const dropWaiting = (data, id) => put(data, all(data).filter(x => x.ask.id !== id));

// What the database says when it refuses (running.sql, stepwork.sql, team.sql). Anything else, no answer among it, leaves the report waiting.
const REFUSED = ['22023', '40001', '42501'];
let sending = null;
// Sends what waits, oldest first, and stops at the first with no answer. Returns how many were kept.
export const sendWaiting = data => sending ||= (async () => {
  let kept = 0;
  for (let x; (x = waiting(data).find(w => !w.no));) {
    try { await rpc('monitor_report_step', { p_site: data.id, p_ask: x.ask }); }
    catch (e) { if (!REFUSED.includes(e.code)) break; put(data, settle(all(data), x.ask.id, e.message)); continue; }
    put(data, settle(all(data), x.ask.id)); kept++;
    if (TOLD.includes(x.ask.what)) await logActivity(data, x.text, `job:${x.ask.job}`).catch(() => {});
  }
  return kept;
})().finally(() => { sending = null; });
