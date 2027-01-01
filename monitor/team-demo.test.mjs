import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pretendTeam, demoTeam } from './team-demo.mjs';

const T = 1_800_000_000, team = (me = 'a', more = {}) => pretendTeam({ site: 'Works', me, now: () => T, members: [{ user_id: 'a', name: 'ann', role: 'owner', added_at: 1 }, { user_id: 'b', name: 'bo', role: 'technician', added_at: 2 }], ...more });

test('only an owner changes who is on the site, and the only owner stays', () => {
  const t = team(), b = team('b');
  for (const [fn, args] of [['monitor_set_role', { p_user: 'a', p_role: 'viewer' }], ['monitor_remove_member', { p_user: 'a' }], ['monitor_create_invite', { p_role: 'viewer' }], ['monitor_list_invites', {}], ['monitor_cancel_invite', { p_id: 1 }]])
    assert.throws(() => b.ask(fn, args), /only an owner can do that/, fn);
  assert.throws(() => t.ask('monitor_remove_member', { p_user: 'a' }), /the only owner of Works cannot leave/);
  assert.throws(() => t.ask('monitor_set_role', { p_user: 'a', p_role: 'manager' }), /the only owner of Works cannot leave/);
  t.ask('monitor_set_role', { p_user: 'b', p_role: 'owner' }); t.ask('monitor_remove_member', { p_user: 'a' });
  assert.throws(() => t.ask('monitor_list_members'), /no such site/);
});
test('a limit belongs to a manager alone', () => {
  const t = team(); t.ask('monitor_set_role', { p_user: 'b', p_role: 'manager', p_limit: 500 }); assert.equal(t.members[1].approve_limit, 500);
  t.ask('monitor_set_role', { p_user: 'b', p_role: 'viewer', p_limit: 500 }); assert.equal(t.members[1].approve_limit, null);
});
test('a code is shown once, works once however it is typed, and a cancelled one not at all', () => {
  const t = team(), made = t.ask('monitor_create_invite', { p_role: 'viewer', p_days: 1 }); assert.match(made.code, /^([0-9A-F]{5}-){3}[0-9A-F]{5}$/); assert.equal(made.expires_at, T + 86400);
  assert.ok(!('code' in t.ask('monitor_list_invites')[0]));
  assert.throws(() => t.ask('monitor_redeem_invite', { p_code: made.code }), /already on this site/);
  t.as('c'); assert.equal(t.ask('monitor_redeem_invite', { p_code: made.code.toLowerCase().replace(/-/g, ' ') }).role, 'viewer');
  t.as('d'); assert.throws(() => t.ask('monitor_redeem_invite', { p_code: made.code }), /not valid/);
  t.as('a'); const two = t.ask('monitor_create_invite', { p_role: 'viewer' }); t.ask('monitor_cancel_invite', { p_id: two.id }); t.as('d'); assert.throws(() => t.ask('monitor_redeem_invite', { p_code: two.code }), /not valid/);
});
// The pages read these words, so they have to be the database's.
test('it refuses in the words of team.sql', () => {
  const sql = readFileSync(new URL('../supabase/team.sql', import.meta.url), 'utf8');
  for (const s of ['only an owner can do that', 'they are not on this site', 'no such role', 'a code lasts 1 to 14 days', 'there are 20 codes waiting: cancel one first', 'that code is not valid: it may be used or out of date', 'you are already on this site', 'cannot leave or be demoted: make someone else an owner first, or delete the site']) assert.ok(sql.includes(s), s);
  assert.equal(demoTeam(T).ask('monitor_list_members').length, 4);
});
