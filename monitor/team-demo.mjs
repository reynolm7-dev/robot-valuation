// app engine
// A pretend team: what the demo and the site checks ask in place of the database. It answers the functions of supabase/team.sql that the
// Team page calls, with the same rules and the same words when it refuses. Nothing here is a permission: on a real site the database decides.
const ROLES = ['owner', 'manager', 'technician', 'viewer'], DAY = 86400;
const no = text => { throw new Error(text); };
const plain = code => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// members: [{ user_id, name, role, approve_limit, added_at }]; me: the user_id of whoever asks. rand: a number from 0 to 1, for the codes.
export function pretendTeam({ site = 'This site', members, me, invites = [], now = () => Math.floor(Date.now() / 1000), rand = Math.random }) {
  const t = { members: members.map(m => ({ approve_limit: null, ...m })), invites: invites.map(x => ({ approve_limit: null, ...x })), me };
  const mine = () => t.members.find(m => m.user_id === t.me) || no('no such site'), gate = () => { if (mine().role !== 'owner') no('only an owner can do that'); };
  const open = x => !x.used && x.expires_at > now(), role = r => ROLES.includes(r) ? r : no('no such role'), cap = (r, limit) => r === 'manager' ? limit ?? null : null;
  const keepsOwner = m => { if (m.role === 'owner' && !t.members.some(x => x !== m && x.role === 'owner')) no(`the only owner of ${site} cannot leave or be demoted: make someone else an owner first, or delete the site`); };
  const fns = {
    monitor_list_members: () => { mine(); return t.members.map(m => ({ ...m, you: m.user_id === t.me })); },
    monitor_set_role: ({ p_user, p_role, p_limit = null }) => { gate(); role(p_role); const m = t.members.find(x => x.user_id === p_user) || no('they are not on this site');
      if (p_role !== 'owner') keepsOwner(m); m.role = p_role; m.approve_limit = cap(p_role, p_limit); return null; },
    monitor_remove_member: ({ p_user }) => { if (p_user === t.me) mine(); else gate(); const m = t.members.find(x => x.user_id === p_user); if (m) { keepsOwner(m); t.members = t.members.filter(x => x !== m); } return null; },
    monitor_create_invite: ({ p_role, p_limit = null, p_days = 7 }) => { gate(); role(p_role); if (!(p_days >= 1 && p_days <= 14)) no('a code lasts 1 to 14 days');
      if (t.invites.filter(open).length >= 20) no('there are 20 codes waiting: cancel one first');
      const raw = Array.from({ length: 20 }, () => '0123456789ABCDEF'[Math.floor(rand() * 16)]).join(''), id = Math.max(0, ...t.invites.map(x => x.id)) + 1;
      t.invites.push({ id, code: raw, role: p_role, approve_limit: cap(p_role, p_limit), created_at: now(), expires_at: now() + p_days * DAY });
      return { id, code: raw.replace(/(.{5})(?=.)/g, '$1-'), expires_at: now() + p_days * DAY }; },
    monitor_list_invites: () => { gate(); return t.invites.filter(open).map(({ code, used, ...x }) => x); },
    monitor_cancel_invite: ({ p_id }) => { gate(); t.invites = t.invites.filter(x => x.id !== p_id || x.used); return null; },
    monitor_redeem_invite: ({ p_code }) => { const x = t.invites.find(i => open(i) && i.code === plain(p_code)) || no('that code is not valid: it may be used or out of date');
      if (t.members.some(m => m.user_id === t.me)) no('you are already on this site');
      x.used = true; t.members.push({ user_id: t.me, name: 'customer', role: x.role, approve_limit: x.approve_limit, added_at: now() }); return { site: 'site', name: site, role: x.role }; },
  };
  return { ...t, get members() { return t.members; }, get invites() { return t.invites; }, as: id => { t.me = id; }, ask: (fn, args = {}) => structuredClone((fns[fn] || no(`no ${fn} here`))(args)) };
}

// The example team of a demo factory. The person looking is its owner.
export const demoTeam = now => pretendTeam({ site: 'the demo factory', me: 'you', now: () => now, members: [
  { user_id: 'you', name: 'You', role: 'owner', added_at: now - 210 * DAY }, { user_id: 'd1', name: 'example.manager', role: 'manager', approve_limit: 1500, added_at: now - 180 * DAY },
  { user_id: 'd2', name: 'example.technician', role: 'technician', added_at: now - 95 * DAY }, { user_id: 'd3', name: 'example.visitor', role: 'viewer', added_at: now - 20 * DAY }],
  invites: [{ id: 1, code: 'NOTAREALCODE', role: 'technician', created_at: now - 2 * DAY, expires_at: now + 5 * DAY }] });
