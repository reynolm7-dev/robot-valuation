// A small Supabase client for the online view: sign-in through Supabase Auth and reads through its REST API.
// The key below is the project's publishable key, which is public by design: what each user can read is decided by
// the security rules in supabase/online.sql, not by this file.
export const SUPABASE_URL = 'https://uwouctuodptedoccymea.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_LNhLPolzo8Dg4q6GwGGyIg_34cbeRYy';
const STORE = 'assay-session';

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)); } catch { return null; } };
const save = s => { try { s ? localStorage.setItem(STORE, JSON.stringify(s)) : localStorage.removeItem(STORE); } catch {} };

async function auth(path, body) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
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

async function token() {
  let s = load();
  if (!s) return null;
  if (Date.now() > s.expires) {
    try { s = keep({ ...(await auth('token?grant_type=refresh_token', { refresh_token: s.refresh })), user: { email: s.email } }); }
    catch { save(null); return null; }
  }
  return s.access;
}

export async function setPassword(password) {
  const t = await token();
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { method: 'PUT', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).msg || 'Could not set the password');
}

// GET from the REST API as the signed-in user (or as a visitor, for public functions).
export async function rest(path, { method = 'GET', body } = {}) {
  const t = await token();
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${t || SUPABASE_KEY}`,
    'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (r.status === 401) { save(null); throw new Error('Your sign-in has expired. Sign in again.'); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `The server answered ${r.status}`);
  return r.status === 204 ? null : r.json();
}
export const rpc = (fn, args = {}) => rest(`rpc/${fn}`, { method: 'POST', body: args });

// Invoke a Supabase Edge Function as the signed-in user. Device-ingestion endpoints use their own bearer token.
export async function invokeFunction(name, body = {}) {
  const t = await token();
  if (!t) throw new Error('Sign in to use factory integrations.');
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${encodeURIComponent(name)}`, {
    method: 'POST', headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const result = await r.json().catch(() => ({}));
  if (r.status === 401) { save(null); throw new Error('Your sign-in has expired. Sign in again.'); }
  if (!r.ok) throw new Error(result.detail || result.error || result.message || `The integration service answered ${r.status}`);
  return result;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const when = t => new Date(t).toLocaleString('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
