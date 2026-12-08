// Opens a report shared through a private link (F16). The token is in the #fragment, so it never reaches a server log.
import { rpc, when } from './api.js';

const token = new URLSearchParams(location.hash.slice(1)).get('t');
const note = document.getElementById('note');
if (!token) note.textContent = 'This link is incomplete. Ask whoever sent it for the full link.';
else rpc('monitor_shared_report', { p_token: token }).then(([r]) => {
  if (!r) { note.textContent = 'This link has expired or was ended by the factory. Ask them for a new one.'; return; }
  document.getElementById('title').textContent = `${r.title}, week to ${r.week_ending}`;
  note.textContent = `Shared with you by the factory through Halberd. The link works until ${when(r.expires_at)}.`;
  const f = document.getElementById('frame');
  f.srcdoc = r.html; f.hidden = false;
}).catch(e => { note.textContent = `The report couldn't be loaded: ${e.message}`; });
