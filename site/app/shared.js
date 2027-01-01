// Opens what a factory shared through a private link: a weekly report (#t=<token>, F16) or one customer job
// (#j=<token>, supabase/jobs.sql). The token is in the #fragment, so it never reaches a server log.
import { ownFonts } from './own-fonts.js';
import { rpc, when, esc } from './api.js';
import { kpi, kpis } from './kpi.js';

const params = new URLSearchParams(location.hash.slice(1)), token = params.get('t'), job = params.get('j');
const note = document.getElementById('note'), title = document.getElementById('title');
const num = v => Math.round(v).toLocaleString('en-IE');
const day = v => new Date(v).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
const STATUS = { ontime: 'On time', behind: 'Behind', done: 'Done', waiting: 'Not started' };

if (job) {
  document.title = 'Order progress: Halberd';
  title.textContent = 'Order progress';
  rpc('monitor_shared_job', { p_token: job }).then(j => {
    if (!j) { note.textContent = 'This link has expired or was ended by the factory. Ask them for a new one.'; return; }
    title.textContent = j.name;
    note.textContent = `${j.customer ? `${j.customer}, from` : 'From'} ${j.factory}. Counted by the robot making it, updated every hour.`;
    const share = j.qty ? Math.min(1, j.made / j.qty) : 0;
    const box = document.createElement('section'); box.className = 'jobshare';
    box.innerHTML = `${kpis([kpi({ k: `of ${num(j.qty)} made`, v: num(j.made) }), kpi({ k: 'Against its due date', v: esc(STATUS[j.status] || j.status), flag: { behind: 'act', ontime: 'ok', done: 'ok' }[j.status] })])}
<div class="meter ${esc(j.status)}" role="progressbar" aria-valuemin="0" aria-valuemax="${j.qty}" aria-valuenow="${j.made}" aria-label="Parts made"><span style="width:${share * 100}%"></span></div>
<dl class="hkv">${j.due ? `<dt>Due</dt><dd>${esc(day(j.due))}</dd>` : ''}${j.status !== 'done' && j.eta ? `<dt>Done about</dt><dd>${esc(day(j.eta))}</dd>` : ''}${j.rate ? `<dt>Making about</dt><dd>${num(j.rate)} a day</dd>` : ''}<dt>Started</dt><dd>${esc(day(j.start))}</dd><dt>Count up to</dt><dd>${esc(when(j.updated))}</dd></dl>
<p class="small muted">"Done about" is at the rate of the last 3 days. This link works until ${esc(when(j.expires_at))}. Questions about the order go to ${esc(j.factory)}.</p>`;
    note.after(box);
  }).catch(e => { note.textContent = `The order couldn't be loaded: ${e.message}`; });
} else if (!token) note.textContent = 'This link is incomplete. Ask whoever sent it for the full link.';
else rpc('monitor_shared_report', { p_token: token }).then(([r]) => {
  if (!r) { note.textContent = 'This link has expired or was ended by the factory. Ask them for a new one.'; return; }
  title.textContent = `${r.title}, week to ${day(`${r.week_ending}T12:00:00Z`)}`;
  note.textContent = `Shared with you by the factory through Halberd. The link works until ${when(r.expires_at)}.`;
  const f = document.getElementById('frame');
  f.srcdoc = ownFonts(r.html); f.hidden = false;
}).catch(e => { note.textContent = `The report couldn't be loaded: ${e.message}`; });
