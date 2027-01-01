// What the signed-in person may do, on a site whose roles are on (supabase/work.sql and team.sql). The database decides; this only
// keeps a page from offering what it would refuse. A demo, and a site without roles, is as ever: everyone may do everything.
import { rpc } from './api.js';
import { nextStep as anyStep, forRole } from './engine/nextstep.js';
// The site in use is handed over by app.js (useData): importing app.js here would make a loop, and change which file starts first.
let site = null;
export const setSite = data => { site = data; };
export const meOn = (data = site) => __TEAM__ && data && !data.demo && data.own ? data.own : null;
export const roleOn = data => meOn(data)?.role;
export const mayApprove = data => !__TEAM__ || !['technician', 'viewer'].includes(roleOn(data));
export const mayWork = data => !__TEAM__ || roleOn(data) !== 'viewer';
export const BOSS = 'An owner or a manager does this.';
// Prices and the factory's costs (team.sql monitor_sees_costs). Others are not sent them, so a page says who sees them: never that there are none.
export const seesCosts = mayApprove, COSTS_FOR = 'An owner or a manager of this site sees prices and costs.';
// The next step on an item, as this person may take it (engine/nextstep.js). Every page asks here.
export const nextStep = !__TEAM__ ? anyStep : (x, o) => forRole(anyStep(x, o), x, roleOn());

// What they may approve up to, where their role has a spending limit: only they are asked what a repair will cost. With no
// limit, no roles, a demo or no answer, nothing is asked and pages are as ever.
export async function myLimit(data) {
  if (data.demo) return null;
  if (__TEAM__) return roleOn(data) === 'manager' ? meOn(data).limit : null;
  try { const me = (await rpc('monitor_list_members', { p_site: data.id })).find(m => m.you); return me?.role === 'manager' ? me.approve_limit : null; }
  catch { return null; }
}
export const COST_FIELD = '<label>Cost in euro <input name="eur" type="text" inputmode="decimal" autocomplete="off" maxlength="12"></label>';
