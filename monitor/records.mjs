// app engine
// The parts of saving a record (site/app/records.js) that need no browser.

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
