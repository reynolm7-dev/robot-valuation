// Customers: read, saved, joined and removed. The rules are engine/customers.js and supabase/customers.sql; a demo keeps them here.
import { rpc } from './api.js';
import { state, jobRows, myName } from './app.js';
import { freshRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { heldQuotes } from './quotes.js';
import { mayApprove } from './limit.js';
import * as C from './engine/customers.js';

export const KINDS = ['customer', 'contact', 'sent'];
const LOG = data => `halberd.demo.customerlog.${data.factory}`, demoLog = data => { try { return JSON.parse(localStorage.getItem(LOG(data))) || []; } catch { return []; } };
export const dayIs = t => new Date(t * 1000).toLocaleDateString('sv-SE', { timeZone: state.site.timezone });
const now = () => Math.floor(Date.now() / 1000);
const said = e => { const m = String(e?.message || 'Not saved'); return new Error(/[.!?]$/.test(m) ? m : `${m[0].toUpperCase()}${m.slice(1)}.`); };

// Everything the pages need. quotes: null when they can't be had; why: 'role' (only owners and managers may) or 'unread'.
export async function loadCustomers(data) {
  let why = null;
  const quotes = async () => { if (!mayApprove(data)) { why = 'role'; return null; } try { await heldQuotes(data); return data.quotes; } catch { why = 'unread'; return null; } };
  const [, q] = await Promise.all([freshRecords(data, KINDS), quotes()]);
  const all = recordsOf(data, 'customer'), rows = jobRows(), jobs = data.settings.jobs || [], sent = C.allSent(jobs, recordsOf(data, 'sent'));
  const used = [...jobs.map(j => ({ name: j.customer, from: 'order' })), ...sent.filter(s => !jobs.some(j => j.id === s.id)).map(s => ({ name: s.customer, from: 'order' })), ...(q || []).map(x => ({ name: x.versions[0].body.customer, from: 'quote' }))];
  const { list, byId } = C.resolve(all), at = { rows, quotes: q, sent, now: now(), dayOf: dayIs };
  return { all, list, byId, why, sent, contacts: recordsOf(data, 'contact'), loose: C.unlinked(used, all), stand: c => C.standing(c, at) };
}
const noted = (data, id, body) => { if (data.demo) try { const log = demoLog(data); localStorage.setItem(LOG(data), JSON.stringify([{ id, rev: log.filter(x => x.id === id).length + 2, body, by: myName(), at: now() }, ...log].slice(0, 200))); } catch { /* private window */ } };
const check = (data, kind, id, body) => { if (!data.demo) return; const all = recordsOf(data, 'customer'); const no = kind === 'customer' ? C.customerRefusal(all, id, body, recordsOf(data, 'contact')) : body && C.contactRefusal(all, body); if (no) throw said({ message: no }); };
export async function saveOne(data, kind, rec, note) {
  const { id, by, at, rev, ...body } = rec;
  check(data, kind, id, body);
  const out = await saveRecord(data, kind, rec, { by: myName(), note, subject: 'site' }).catch(e => { throw said(e); });
  if (kind === 'customer') noted(data, id, body);
  return out;
}
export async function removeOne(data, kind, id, note) {
  check(data, kind, id, null);
  await removeRecord(data, kind, id, { note, subject: 'site' }).catch(e => { throw said(e); });
  if (kind === 'customer') noted(data, id, null);
}
// What changed, newest first, for the customer and those joined to it.
export async function history(data, c) {
  const all = recordsOf(data, 'customer'), names = Object.fromEntries(all.map(x => [x.id, x.name]));
  const log = data.demo ? [...demoLog(data), ...C.demoCustomers({ now: now() }).customer.map(({ id, by, at, rev, ...body }) => ({ id, by, at, rev, body }))] : await rpc('monitor_customer_history', { p_site: data.id, p_ids: c.ids });
  return c.ids.flatMap(id => C.changes(log.filter(x => x.id === id), names).map(x => ({ ...x, of: id === c.id ? null : names[id] }))).sort((a, b) => b.at - a.at);
}
