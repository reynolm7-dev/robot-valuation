// app engine
// An owner's copy of everything a site keeps, and what deleting the site would take. The database decides who may ask for either
// (supabase/team.sql); this puts the answers together. Used by site/app/site-data-page.js.

// ask(fn, args) asks the database. The files come a page at a time and go in under "files", in the order they were received. The parts returned
// make one JSON text when joined: a year of readings is too long to hold twice. Each question is asked once more before giving up, so one
// dropped connection near the end does not lose the whole copy. How many files to ask for next follows from how long the last ones were.
const ABOUT = 2e6;
export async function siteCopy(ask, { onFiles = () => {}, size = 100 } = {}) {
  const again = async (fn, args) => { try { return await ask(fn, args); } catch (e) { if (/only an owner|no such site|sign-in has expired/i.test(e.message)) throw e; return ask(fn, args); } };
  const copy = await again('monitor_export_site', {}); if (!copy?.site || !(copy.uploads >= 0)) throw new Error('The answer was not a whole copy.');
  const parts = [`${JSON.stringify(copy).slice(0, -1)},"files":[`];
  let after = 0, files = 0;
  for (;;) {
    onFiles(files, copy.uploads);
    const page = await again('monitor_export_uploads', { p_after: after, p_limit: size }); if (!Array.isArray(page)) throw new Error('The answer was not a whole copy.');
    if (!page.length) break;
    const last = page.at(-1).id; if (!(last > after)) throw new Error('The files came out of order.');
    const text = page.map(f => JSON.stringify(f)).join(','); parts.push((files ? ',' : '') + text); files += page.length; after = last;
    size = Math.round(Math.min(1000, Math.max(5, page.length * ABOUT / text.length)));
  }
  // Raw readings are kept for 7 days, so some may have gone while this was made. Fewer files than the site holds now is another matter.
  if (files < copy.uploads) { const now = (await again('monitor_delete_preview', {})).uploads; if (!(files >= now)) throw new Error(`Only ${files} of ${now} files came.`); }
  parts.push(']}'); return { parts, files };
}

// What the site holds, by the names the pages use. A count this list does not know is still shown, under its own name: nothing goes unsaid.
const NAMES = { people: ['person', 'people'], uploads: ['file of readings', 'files of readings'], records: ['record', 'records'], record_history: ['entry in the history of records', 'entries in the history of records'],
  work: ['answer, task or repair', 'answers, tasks and repairs'], work_history: ['entry in the history of work', 'entries in the history of work'], quotes: ['quote', 'quotes'], drawings: ['drawing', 'drawings'], plans: ['released plan', 'released plans'],
  reservations: ['promise of stock', 'promises of stock'], step_reports: ['report of a step', 'reports of steps'], machines: ['machine on the register', 'machines on the register'], reports: ['saved report', 'saved reports'], activity: ['line in the activity log', 'lines in the activity log'],
  api_keys: ['working API key', 'working API keys'], alerts: ['alert sent', 'alerts sent'], share_links: ['shared link', 'shared links'], invites: ['invite code', 'invite codes'] };
export const holds = seen => [...new Set([...Object.keys(NAMES), ...Object.keys(seen)])].filter(k => seen[k] > 0).map(k => ({ key: k, n: seen[k], name: (NAMES[k] || Array(2).fill(k.replace(/_/g, ' ')))[seen[k] === 1 ? 0 : 1] }));

// Robots go on sending while an owner reads the list, and raw readings go after 7 days, so those counts move by themselves and are no reason to
// ask again. Anything a person added or took is.
const MOVES = ['uploads', 'alerts'];
export const sameSite = (shown, now) => [...new Set([...Object.keys(shown), ...Object.keys(now)])].every(k => MOVES.includes(k) || now[k] === shown[k]);
