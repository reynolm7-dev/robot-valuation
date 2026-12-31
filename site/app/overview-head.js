// The top of Site's Overview with the four workspaces on (UI-02 screen 2): one sentence that says how the site is going and names what to
// start with, four figures, and what the floor shows, chosen beside the floor. command.js draws the rest of the page.
import { esc, num, pc, sigOf, robotFig, orderPlan, lateRow } from './command.js';
import { mkSvg } from './marks.js';
import { inboxRead } from './work-page.js';
import { siteLead, missedText } from './engine/lead.js';
import { shortName } from './engine/say.js';
import { freshSite, freshHtml } from './fresh.js';

const VIEWS = [['overview', 'Problems'], ['fleet', 'Status'], ['production', 'Production'], ['maintenance', 'Maintenance'], ['safety', 'Safety'], ['financials', 'Cost']];
// A sentence of parts (engine/lead.js), and what could not be read, as both first pages say them.
export const leadHtml = parts => parts.map(x => x.href ? `<a href="${esc(x.href)}">${esc(x.t)}</a>` : esc(x.t)).join('');
export const missedNote = list => list.length ? `<p class="small ws-missed">${mkSvg('warn')} ${esc(missedText(list))}</p>` : '';
export const looking = '<span class="ws-wait" data-redraw>Looking</span>';

// head: over the page. floor: over the floor. H: app.js's helpers.
export function spaceHead({ all, box, out, target, end, where, plan, lens, note, H }) {
  const robots = all.rows, open = orderPlan().S.rows, late = open.filter(lateRow).length, learning = robots.length > 0 && robots.every(r => r.level === 'learning'), whole = inboxRead.whole(), total = box.counts.total;
  const fig = (k, href, v, t, how, act = false) => `<a class="kf${act ? ' act' : ''}" data-fig="${k}" href="${href}" data-tip="${esc(how)}"><b>${v}</b><span>${t}</span></a>`;
  // A change against normal is a claim about now, so it goes when no machine's readings are fresh.
  const fresh = freshSite(all), old = fresh.old; if (old) out = null;
  const lead = siteLead({ out, target, late, top: [...box.action, ...box.review, ...box.approval][0] || null, quiet: old ? [] : robots.filter(r => r.fresh?.old).map(r => shortName(r.name)),
    last: old ? fresh.at : '', learning, whole, missed: box.missed });
  const figs = [out == null ? fig('parts', '#/production', learning && !old ? 'Learning' : 'Not known', 'parts against a normal week', old ? 'Readings have stopped, so there is nothing to set against a normal week.' : 'Shown once a normal week is known.')
    : fig('parts', '#/production', pc(out), target ? 'output against target, 7 days' : 'parts against a normal week', target ? 'Units from the last robot on each line against its target, over the last 7 days.' : 'Parts made against its normal days.', sigOf(out, 0.95, 0.85) === 'act'),
  robotFig((...a) => fig('robots', ...a), robots),
  fig('orders', '#/orders', open.length ? `${num(late)} of ${num(open.length)}` : 'None', open.length ? `open order${open.length === 1 ? '' : 's'} at risk` : 'open orders', 'Open orders that will be late on the current plan.', late > 0),
  fig('need', '#/tasks', whole ? num(total) : looking, whole && box.missed.length ? 'or more items need someone' : whole && total === 1 ? 'item needs someone' : 'items need someone', 'Everything in the Inbox to act on, review or approve.')].join('');
  return { head: `<div class="ov-head">${H.pageHead({ title: 'Overview', lead: leadHtml(lead), sub: `${where.replace(/, at [^,]*(, [^,]*)?$/, '')}. ${freshHtml(fresh, { top: true })}`, actions: `<button type="button" class="secondary hzplan" id="hzPlan" aria-pressed="${plan}">Plan</button>` })}${missedNote(box.missed)}</div>`,
    floor: `<div class="kfigs" role="group" aria-label="Key figures">${figs}</div>${note}<div class="floor-by" role="group" aria-label="Show on the floor"><span class="small muted">Show on the floor</span>${VIEWS.map(([k, w]) => `<button type="button" class="hz-lb" data-lens="${k}" aria-pressed="${k === lens}">${w}</button>`).join('')}</div>` };
}
