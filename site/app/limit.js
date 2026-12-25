// What the signed-in person may approve up to, where their role has a spending limit (supabase/team.sql): only they are
// asked what a repair will cost. With no limit, no roles, a demo or no answer, nothing is asked and pages are as ever.
import { rpc } from './api.js';
export async function myLimit(data) {
  if (data.demo) return null;
  try { const me = (await rpc('monitor_list_members', { p_site: data.id })).find(m => m.you); return me?.role === 'manager' ? me.approve_limit : null; }
  catch { return null; }
}
export const COST_FIELD = '<label>Cost in euro <input name="eur" type="text" inputmode="decimal" autocomplete="off" maxlength="12"></label>';
