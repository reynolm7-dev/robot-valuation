// A small Supabase client for the online view: sign-in through Supabase Auth and reads through its REST API.
// The key below is the project's publishable key, which is public by design: what each user can read is decided by
// the security rules in supabase/online.sql, not by this file.
export const SUPABASE_URL = 'https://uwouctuodptedoccymea.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_LNhLPolzo8Dg4q6GwGGyIg_34cbeRYy';
const STORE = 'assay-session';

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
const save = s => { try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch {} };

async function auth(path, body, signal) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || j.message || `Sign-in service answered ${r.status}`);
  return j;
}
const keep = j => { const s = { access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in - 60) * 1000, email: j.user?.email }; save(s); return s; };

export const session = () => load();
export const signIn = async (email, password) => keep(await auth('token?grant_type=password', { email, password }));
export const signOut = () => save(null);
export const signUp = (email, password, data, redirect) => auth(`signup?redirect_to=${encodeURIComponent(redirect)}`, { email, password, data });
export const resetPassword = (email, redirect) => auth(`recover?redirect_to=${encodeURIComponent(redirect)}`, { email });

// After the confirmation or reset email, Supabase sends the user back with the session in the address's #fragment.
export function takeSessionFromUrl() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('access_token')) return null;
  const s = keep({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: +h.get('expires_in') || 3600 });
  history.replaceState(null, '', location.pathname + location.search);
  return { ...s, type: h.get('type') };
}

const NO_LINE = 'No connection. Check it and try again.';
async function token(signal) {
  let s = load();
  if (!s) return null;
  if (Date.now() > s.expires) {
    try { s = keep({ ...(await auth('token?grant_type=refresh_token', { refresh_token: s.refresh }, signal)), user: { email: s.email } }); }
    catch (e) { if (signal?.aborted) throw e; if (e instanceof TypeError) throw new TypeError(NO_LINE); save(null); return null; }   // slow is not signed out, and neither is no connection
  }
  return s.access;
}

export async function setPassword(password) {
  const t = await token();
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { method: 'PUT', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).msg || 'Could not set the password');
}

// GET from the REST API as the signed-in user (or as a visitor, for public functions).
export async function rest(path, { method = 'GET', body, signal } = {}) {
  const t = await token(signal);
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${t || SUPABASE_KEY}`,
    'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal }).catch(e => { throw e instanceof TypeError ? new TypeError(NO_LINE) : e; });   // each browser has its own words for it
  if (r.status === 401) { save(null); throw new Error('Your sign-in has expired. Sign in again.'); }
  if (!r.ok) { const no = await r.json().catch(() => ({})); throw Object.assign(new Error(no.message || `The server answered ${r.status}`), { code: no.code }); }   // code: the database's own, when it refused
  return r.status === 204 ? null : r.json();
}
export const rpc = (fn, args = {}, signal) => rest(`rpc/${fn}`, { method: 'POST', body: args, signal });

// What to say when a request or a module never arrived: each browser has its own words for it. Any other error, a mistake in
// the program among them, is handed back as it is.
export function plain(e) {
  const lost = () => new Error('Not saved. Check the connection and try again.');
  if (/^(Timeout|Abort)Error$/.test(e.name)) return lost();
  if (!(e instanceof TypeError)) return e;
  if (/dynamically imported module|^importing a module script failed/i.test(e.message)) return new Error('That could not be opened. Check the connection, then reload the page.');
  return /^(no connection\.|failed to fetch$|networkerror when attempting to fetch|load failed|the network connection was lost|the internet connection appears to be offline)/i.test(e.message) ? lost() : e;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const when = t => new Date(t).toLocaleString('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
