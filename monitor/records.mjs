// app engine
// The parts of saving a record (site/app/records.js) that need no browser.

import { holdRefusal } from './holds.mjs';

// The demo's example records with what was saved over them in this browser: { [id]: record, or null when removed }.
export function mergeSeed(seed, saved) {
  const ids = new Set(seed.map(r => r.id));
  return [...Object.entries(saved).filter(([id, r]) => r && !ids.has(id)).map(([, r]) => r).sort((a, b) => b.at - a.at),
    ...seed.filter(r => saved[r.id] !== null).map(r => saved[r.id] || r)];
}
// The database refuses a save made from an old copy with "changed by <name>": say what that means and what to do.
export function sayWhoSaved(e) {
  const who = /^changed by (.{1,40})$/.exec(e?.message || '')?.[1];
  return who ? new Error(`Not saved. ${who} changed this after you opened it. Reload the page to see their change, then make yours.`) : e;
}
// Why the database would refuse this save, or ''. A demo asks this too, so it keeps the same rules as supabase/records.sql.
export const FIXED = ['approval', 'stock-move', 'acceptance'];   // added, never changed or removed
export function refusal(old, { kind, id, body, rev = 0 }) {
  if (!/^[a-z][a-z-]{1,30}$/.test(kind)) return `no such kind of record: ${kind}`;
  if (!/^[A-Za-z0-9._:-]{1,80}$/.test(id)) return `this id can not be used: ${id}`;
  if (new TextEncoder().encode(JSON.stringify(body)).length > 15000) return 'This is too long to keep as one record.';   // jsonb text has spaces, so a little under its 16,000
  if (old && FIXED.includes(kind)) return 'this record can not be changed';
  if (old && (old.rev || 0) !== rev) return `changed by ${old.by || 'someone'}`;
  if (!old && rev) return 'this record was removed';
  if (kind === 'stock-move' && body.why === 'received') return 'what came is written down at Goods in';
  return kind === 'hold' ? holdRefusal(old, body) : '';
}
