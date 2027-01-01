// Your site's data (#/site-data): an owner takes a copy of everything the site keeps, or deletes the site. The database decides who may
// (supabase/team.sql, monitor_owner_gate) and refuses a deletion if the site is no longer what the owner was shown. A demo has neither.
import { page, pageHead, state, say, busy, num } from './app.js';
import { mark } from './marks.js';
import { esc, rpc } from './api.js';
import { saved } from './data.js';
import { siteCopy, holds, sameSite } from './engine/sitecopy.js';

const $ = id => document.getElementById(id), call = (fn, args = {}) => rpc(fn, { p_site: state.data.id, ...args }, AbortSignal.timeout(60000));
const SAID = [[/only an owner can do that/, 'Only an owner can do that, and your role has changed. Reload the page.'], [/no such site/, 'You are no longer on this site. Reload the page.'], [/^(Timeout|Abort)Error|signal timed out|timeout/i, 'The answer took too long. Try again.']];
const inWords = e => SAID.find(([re]) => re.test(`${e.name} ${e.message}`) || re.test(e.message))?.[1] || e.message;
const sec = (id, title, body) => `<div class="rd-sec"><h2 id="${id}">${title}</h2>${body}</div>`;
const head = o => pageHead({ title: 'Your site\'s data', ...o }), crumb = '<p class="small"><a href="#/team">Who is on the site</a></p>';
const fileName = name => `halberd-${name.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'site'}-${new Date().toISOString().slice(0, 10)}.json`;
let making = null;   // the site a copy is being made of: leaving the page does not stop it, and it is not started twice

export async function siteDataPage() {
  const data = state.data, hash = location.hash;
  if (data.demo) return page(`${head({ lead: 'This is a demo, so there is nothing to copy or delete.' })}<p>On your own site, an owner can download a copy of everything Halberd keeps about it here, or delete the site.</p>${crumb}`, 'team');
  let seen = null, failed = null;
  try { seen = await call('monitor_delete_preview'); if (!(seen?.people > 0)) throw new Error('the answer was empty'); } catch (e) { if (/only an owner can do that/.test(e.message)) failed = 'owner'; else failed = inWords(e); }
  if (location.hash !== hash || state.data !== data) return;
  if (failed === 'owner') return page(`${head({ lead: 'Only an owner can copy or delete this site\'s data.' })}<p>The <a href="#/team">Team</a> page says who the owners are. Ask one of them.</p>`, 'team');
  if (failed) { page(`${head({ lead: 'What this site holds could not be loaded.' })}<p class="banner">${mark('watch')} ${esc(failed.replace(/\.$/, ''))}.</p><p><button type="button" class="secondary" id="sdAgain">Try again</button></p>`, 'team'); $('sdAgain').onclick = e => busy(e.currentTarget, () => siteDataPage()); return; }

  page(`${head({ lead: 'Take a copy of everything Halberd keeps about this site, or delete it.', sub: 'Only owners can do either.' })}
<div class="tm rd">
${sec('sdCopyH', 'Take a copy', `<p>One file with the site's settings, people, records and their history, and every file of readings. It is JSON, a plain text format that other software can read.</p>
<p>It leaves out keys, tokens and private links. It does hold names and your customers' contact details, so keep it somewhere safe.</p>
<div class="rd-acts"><button type="button" id="sdCopy">Download a copy</button></div><p class="small muted" id="sdStep" role="status"></p><p class="fderr tm-err" id="sdCopyErr" role="alert"></p>`)}
${sec('sdHoldsH', 'What the site holds', `<ul class="sd-holds" id="sdHolds"></ul>`)}
${sec('sdDeleteH', 'Delete the site', `<p>This deletes everything listed above, for everyone on the site, at once. It can't be undone. Take a copy first.</p>
<ul><li>Shared links stop working, and everyone on the site loses it. Their Halberd accounts stay.</li><li>The Halberd program on your factory's computer can no longer send anything. Stop it there, or it keeps trying.</li><li>Alert emails already sent are not deleted from the inboxes they went to. Halberd and its email supplier also hold copies: ask Halberd to clear them.</li></ul>
<form id="sdDelete" class="rd-form" novalidate><label>Type the site's name to delete it: <b>${esc(data.name)}</b> <input name="name" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="200"></label>
<div class="rd-acts"><button type="submit" class="danger secondary">Delete this site</button></div><p class="fderr tm-err" role="alert"></p></form>`)}
${crumb}</div>`, 'team');
  const list = () => { if ($('sdHolds')) $('sdHolds').innerHTML = holds(seen).map(h => `<li data-k="${esc(h.key)}"><b>${num(h.n)}</b> ${esc(h.name)}</li>`).join(''); };
  list();
  const step = text => { if (state.data === data && $('sdStep')) $('sdStep').textContent = text; }, err = text => { if (state.data === data && $('sdCopyErr')) $('sdCopyErr').textContent = text; };
  if (making === data.id) { $('sdCopy').disabled = true; step('A copy is being made.'); }

  $('sdCopy').onclick = async e => {
    if (making) return; const b = e.currentTarget; b.disabled = true; making = data.id; err(''); step('Reading the records.');
    try {
      if (!await saved()) throw new Error('A change was not saved, so it would be missing from the copy. Save it again first.');
      const ask = (fn, args) => rpc(fn, { p_site: data.id, ...args }, AbortSignal.timeout(60000));
      const r = await siteCopy(ask, { onFiles: (n, all) => step(all ? `Reading the files: ${num(Math.min(n, all))} of ${num(all)}. Keep this page open.` : 'Reading the files.') });
      const { downloadFile } = await import('./download.js'), blob = new Blob(r.parts, { type: 'application/json' }); downloadFile(fileName(data.name), blob, 'application/json');
      const size = blob.size < 1e6 ? 'under 1 MB' : `${num(Math.round(blob.size / 1e6))} MB`, done = `The copy is made: ${fileName(data.name)}, ${size}. Check that it is in your downloads.`; step(done); if (!$('sdStep')) say(done);
      // Taking a copy is itself a line in the log, so what the site holds is read again.
      try { const now = await ask('monitor_delete_preview', {}); if (state.data === data) { seen = now; list(); } } catch { /* the list stays; deleting looks again */ }
    } catch (x) { step(''); const text = `No copy was made. ${inWords(x)}`; if ($('sdCopyErr')) err(text); else say(text, true); }
    finally { making = null; if ($('sdCopy')) $('sdCopy').disabled = false; }
  };
  const f = $('sdDelete'), tell = text => { f.querySelector('.tm-err').textContent = text; };
  f.onsubmit = e => { e.preventDefault(); tell(''); busy(e.submitter, async () => { try {
    if (making) throw new Error('A copy is still being made. Wait until it is done.');
    if (f.elements.name.value.trim() !== data.name.trim()) throw new Error(`Type the name exactly as it is written: ${data.name}`);
    const now = await call('monitor_delete_preview');
    if (!sameSite(seen, now)) { seen = now; list(); throw new Error('Someone has changed the site since you opened this page. What it holds is up to date above now. Read it again, then delete.'); }
    seen = now; list(); await call('monitor_delete_site', { p_confirm: data.name, p_seen: now });
  } catch (x) { return tell(/has changed since/.test(x.message) && !/Someone/.test(x.message) ? 'Something arrived at that moment, so nothing was deleted. Press it again.' : inWords(x)); }
  // Gone. What this browser kept about it goes too, and the app starts again.
  try { for (const k of Object.keys(localStorage)) if (k === 'assay-site' || k.includes(data.id)) localStorage.removeItem(k); sessionStorage.setItem('halberd-deleted', data.name); } catch { /* private window */ }
  history.replaceState(null, '', `${location.pathname}#/`); location.reload(); }); };
}
