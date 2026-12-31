// Records the newer pages keep: stock counts, inspections, approvals and so on. Each is one entry of its own, so two people
// saving at once can't undo each other's work, unlike the settings, which are saved whole. Loaded with the pages that use it.
//   A record is { id, ...what the page keeps }; kind says which list it is in. by, at and rev are set when it is saved.
// On a real site they are in the table of supabase/records.sql. In a demo they stay in this browser, on top of the example
// records of examples.js, and nothing is sent anywhere.
import { rpc } from './api.js';
import { logActivity } from './data.js';
import { checkRefusal, holdRefusal } from './engine/holds.js';
import { sayWhoSaved, mergeSeed, refusal, FIXED } from './engine/records.js';

const KEY = data => `halberd.demo.records.${data.factory}`;
const kept = data => { try { return JSON.parse(localStorage.getItem(KEY(data))) || {}; } catch { return {}; } };
const mine = data => data.records ||= {};

// The records of these kinds, read once and then held in data.records; one read or saved meanwhile stays. seed: { [kind]: [record] }, examples only this page has.
export async function loadRecords(data, kinds, seed = {}) {
  const want = kinds.filter(k => !mine(data)[k]); if (!want.length) return data.records;
  if (data.demo) {
    const made = await (await import('./examples.js')).examples(data, want), saved = kept(data);
    for (const k of want) data.records[k] ||= mergeSeed(seed[k] || made[k] || [], saved[k] || {});
    return data.records;
  }
  const rows = await rpc('monitor_list_records', { p_site: data.id, p_kinds: want });
  for (const k of want) data.records[k] ||= rows.filter(r => r.kind === k).map(r => ({ ...r.body, id: r.id, by: r.by, at: r.at, rev: r.rev }));
  return data.records;
}
// The same read again now, for what someone else may have changed since the page was opened: a hold, say. On a real site the lists
// are replaced once all have arrived; a failed read leaves them and says so. A demo has nobody else.
export async function freshRecords(data, kinds) {
  if (data.demo) return loadRecords(data, kinds);
  const fresh = { ...data, records: {} }; await loadRecords(fresh, kinds);
  return Object.assign(mine(data), fresh.records);
}
export const recordsOf = (data, kind) => mine(data)[kind] || [];

// Saves one. note and subject go to the activity log, as with settings. Someone else having saved it first is refused with
// their name, and nothing is lost. Returns the record as saved.
export async function saveRecord(data, kind, rec, { note = null, subject = null, by = 'You' } = {}) {
  const { id = newId(), by: _b, at: _a, rev = 0, ...body } = rec;
  let out; const old = recordsOf(data, kind).find(r => r.id === id), no = refusal(old, { kind, id, body, rev }) || kind === 'inspection' && checkRefusal(old, body, recordsOf(data, 'hold'));
  if (no && data.demo) throw sayWhoSaved(new Error(no)); else if (/too long/.test(no)) throw new Error(no);
  if (data.demo) { out = { ...body, id, by, at: Math.floor(Date.now() / 1000), rev: rev + 1 }; const saved = kept(data); (saved[kind] ||= {})[id] = out; keep(data, saved); }
  else { try { const r = await rpc('monitor_save_record', { p_site: data.id, p_kind: kind, p_id: id, p_body: body, p_rev: rev }); out = { ...body, id, by: r.by, at: r.at, rev: r.rev }; } catch (e) { throw sayWhoSaved(e); } }
  mine(data)[kind] = [out, ...recordsOf(data, kind).filter(r => r.id !== id)];
  await logActivity(data, note, subject);
  return out;
}
export async function removeRecord(data, kind, id, { note = null, subject = null } = {}) {
  const was = recordsOf(data, kind).find(r => r.id === id);
  if (data.demo) { if (FIXED.includes(kind)) throw new Error('This record can’t be removed.');
    const no = kind === 'hold' ? holdRefusal(was, null) : kind === 'inspection' && checkRefusal(was, null, recordsOf(data, 'hold')); if (no) throw new Error(no); const saved = kept(data); (saved[kind] ||= {})[id] = null; keep(data, saved); }
  else await rpc('monitor_remove_record', { p_site: data.id, p_kind: kind, p_id: id, p_rev: was?.rev || 0 }).catch(e => { throw sayWhoSaved(e); });
  mine(data)[kind] = recordsOf(data, kind).filter(r => r.id !== id);
  await logActivity(data, note, subject);
}
const keep = (data, saved) => { try { localStorage.setItem(KEY(data), JSON.stringify(saved)); } catch { /* private window */ } };
export const newId = () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
