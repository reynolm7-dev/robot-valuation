// Quotes: read, saved, moved on and turned into an order. On a real site supabase/quotes.sql decides and keeps them. In a demo the same
// rules (engine/quote.js) are kept in this browser.
import { rpc } from './api.js';
import { logActivity, saveList, refreshSite } from './data.js';
import { myName, state } from './app.js';
import { mayApprove } from './limit.js';
import { save, move, accept, stateOf, agreedPrice } from './engine/quote.js';

// What a quote started from a customer's page begins with. Read once, by the form.
export const start = { customer: null, terms: '', name: '', qty: '' };
const KEY = data => `halberd.demo.quotes.${data.factory}`;
export const canQuote = data => !!(data.demo || data.keeps);
export const localDay = t => new Date(t * 1000).toLocaleDateString('sv-SE', { timeZone: state.site.timezone });
// The list the inbox reads (needs-quotes.js), read again after a change on a real site. null: it could not be, so it is not known.
const again = async data => { if (!data.demo && data.quotes !== undefined) data.quotes = await rpc('monitor_list_quotes', { p_site: data.id }).catch(() => null); };
const now = () => Math.floor(Date.now() / 1000), me = () => ({ by: myName(), at: now(), today: localDay(now()) }), us = data => ({ ...me(), drawings: data.drawings });
const read = data => { try { return JSON.parse(localStorage.getItem(KEY(data))); } catch { return null; } };
const keep = (data, quotes) => { data.quotes = quotes; try { localStorage.setItem(KEY(data), JSON.stringify(quotes)); } catch { /* private window */ } };

// Every quote, newest first; throws when they can't be read. example: () => a demo's first quote, made when it has none kept.
export async function loadQuotes(data, example) {
  if (!data.demo) return data.quotes = await rpc('monitor_list_quotes', { p_site: data.id });
  const held = data.quotes || read(data), kept = held?.length ? held : save([], 'example', 0, example(), { by: 'Halberd', at: now(), drawings: data.drawings });
  data.quotes = kept;
  return kept.map(q => ({ ...q, state: stateOf(q, me().today) }));
}
// The quotes there are, for the inbox: a demo that has none kept gets no example made for it.
export async function heldQuotes(data) {
  if (data.demo) data.quotes ||= read(data) || [];
  else if (canQuote(data) && mayApprove()) await loadQuotes(data, null);
  else data.quotes = [];
}
// What figures() (needs-profit.js) needs before it can price an order that came from a quote: that quote. Asked for only when an order on the
// list needs it, by someone who may read quotes, and once however many ask. A failure leaves the price not known.
let asking = null;
export async function readPrices(data) {
  const lacks = () => (data.settings.jobs || []).some(j => j.quote && agreedPrice(j, data.quotes).why);
  if (!canQuote(data) || !mayApprove(data) || !lacks()) return;
  if (asking?.data !== data) { const mine = asking = { data, done: heldQuotes(data).catch(() => {}).finally(() => { if (asking === mine) asking = null; }) }; }
  await asking.done;
}
// One quote with all its versions and steps, or null.
export async function loadQuote(data, id, example) {
  if (!data.demo) return (await rpc('monitor_list_quotes', { p_site: data.id, p_id: id }))[0] || null;
  return (await loadQuotes(data, example)).find(q => q.id === id) || null;
}
export async function saveQuote(data, id, was, body) {
  let said;
  if (data.demo) { keep(data, save(data.quotes, id, was, body, us(data))); said = data.quotes.find(q => q.id === id); }
  else said = await rpc('monitor_save_quote', { p_site: data.id, p_id: id, p_was: was, p_body: body });
  await again(data);
  await logActivity(data, `Saved quote ${said.number}, version ${said.version}`, 'site');
  return said;
}
const DONE = { awaiting: 'Asked for approval of', approved: 'Approved', costed: 'Sent back', sent: 'Marked sent:', lost: 'Marked lost:', declined: 'Declined to quote:' };
export async function moveQuote(data, q, to, note = null) {
  if (data.demo) keep(data, move(data.quotes, q.id, q.version, to, note, us(data)));
  else await rpc('monitor_move_quote', { p_site: data.id, p_id: q.id, p_version: q.version, p_to: to, p_note: note });
  await again(data);
  await logActivity(data, `${DONE[to]} quote ${q.number}, version ${q.version}`, 'site');
}
// The quote is accepted and its order is on the list, both or neither. Returns the order's id.
export async function acceptQuote(data, q, { robot, start }) {
  const what = `Quote ${q.number} accepted: its order is on the list`;
  if (!data.demo) {
    const { job } = await rpc('monitor_accept_quote', { p_site: data.id, p_id: q.id, p_version: q.version, p_robot: robot, p_start: start });
    await logActivity(data, what, `job:${job}`); await refreshSite(data); await again(data);
    return job;
  }
  const out = accept(data.quotes, data.settings.jobs || [], q.id, q.version, { robot, start }, us(data));
  if (out.order) await saveList(data, 'jobs', list => [out.order, ...list], what, `job:${out.job}`);
  keep(data, out.quotes);
  return out.job;
}
