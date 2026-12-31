// Drawings and their revisions: read, saved and moved on. On a real site supabase/drawings.sql decides and keeps them. In a demo the same
// rules (engine/drawing.js) are kept in this browser. data.drawings is the list, or null when it could not be read: not known, not none.
import { rpc } from './api.js';
import { logActivity } from './data.js';
import { myName } from './app.js';
import { recordsOf } from './records.js';
import { save, move } from './engine/drawing.js';

const KEY = data => `halberd.demo.drawings.${data.factory}`, me = () => ({ by: myName(), at: Math.floor(Date.now() / 1000) });
const read = data => { try { return JSON.parse(localStorage.getItem(KEY(data))); } catch { return null; } };
const keep = (data, list) => { data.drawings = list; try { localStorage.setItem(KEY(data), JSON.stringify(list)); } catch { /* private window */ } };
export const EXAMPLE = 'example';
// A demo's first drawing: of its first part, with one revision replaced by the next.
function example(data) {
  const who = { by: 'Halberd', at: me().at }, p = recordsOf(data, 'part')[0], of = (rev, note) => ({ number: 'Example drawing', rev, name: p?.name || 'Bracket', part: p?.id || null, note });
  const pass = l => ['review', 'approved'].reduce((x, to) => move(x, EXAMPLE, x[0].version, x[0].revisions[0].n, to, null, who), l);
  return pass(save(pass(save([], EXAMPLE, 0, of('A', 'First issue'), who)), EXAMPLE, 3, of('B', 'Hole moved 2 mm'), who));
}
// Every drawing, by number; throws when they can't be read. The parts have to be loaded first.
export async function loadDrawings(data) {
  if (!data.demo) { data.drawings = null; return data.drawings = await rpc('monitor_list_drawings', { p_site: data.id }); }
  const held = data.drawings || read(data);
  return data.drawings = held?.length ? held : example(data);
}
// For the inbox: a demo that has none kept gets no example made for it.
export async function heldDrawings(data) {
  if (data.demo) data.drawings ||= read(data) || [];
  else if (data.keeps) await loadDrawings(data);
  else data.drawings = [];
}
export async function saveDrawing(data, id, was, body) {
  if (data.demo) keep(data, save(data.drawings, id, was, body, me()));
  else { await rpc('monitor_save_drawing', { p_site: data.id, p_id: id, p_was: was, p_body: body }); await loadDrawings(data).catch(() => {}); }
  await logActivity(data, `Saved drawing ${body.number}, revision ${body.rev}, as a draft`, 'site');
}
const DONE = { review: 'Sent for approval:', draft: 'Sent back:', approved: 'Approved', withdrawn: 'Withdrew' };
export async function moveDrawing(data, d, r, to, note = null) {
  if (data.demo) keep(data, move(data.drawings, d.id, d.version, r.n, to, note, me()));
  else { await rpc('monitor_move_drawing', { p_site: data.id, p_id: d.id, p_version: d.version, p_n: r.n, p_to: to, p_note: note }); await loadDrawings(data).catch(() => {}); }
  await logActivity(data, `${DONE[to]} drawing ${d.number}, revision ${r.rev}`, 'site');
}
