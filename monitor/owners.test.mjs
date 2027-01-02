import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// CDD-1: every table and every kind of record has one owner, the subsystem (01 to 11) whose rules it follows. A new one fails
// here until someone says whose it is. Add it to the data dictionary too.
const TABLES = {
  '01': ['profiles', 'monitor_sites', 'monitor_site_members', 'monitor_invites', 'monitor_api_keys', 'monitor_uploads', 'monitor_refused', 'monitor_activity', 'monitor_records', 'monitor_record_log', 'monitor_work', 'monitor_work_log',
    'monitor_reports', 'monitor_shares', 'monitor_job_shares', 'monitor_machines', 'monitor_machine_links', 'monitor_machine_places', 'monitor_machine_log'],
  '02': ['monitor_alerts', 'monitor_hook_outbox'],
  '04': ['monitor_plans'],
  '05': ['monitor_step_reports'],
  '06': ['monitor_reservations'],
  '07': ['monitor_quotes', 'monitor_quote_versions', 'monitor_quote_events'],
  '09': ['factory_workspaces', 'factory_workspace_members', 'factory_workspace_revisions',
    'monitor_drawings', 'monitor_drawing_revisions', 'monitor_drawing_events'],
};
const KINDS = {
  '02': ['equipment'],
  '03': ['finding', 'dashboard', 'measure-def', 'limit', 'escalation', 'routine'],
  '04': ['part', 'closure'],
  '05': ['inspection', 'measure', 'inspection-plan', 'hold', 'certificate', 'acceptance', 'assessment', 'incident', 'instruction', 'tooling', 'life', 'method', 'handover'],
  '06': ['item', 'stock-move', 'purchase', 'supplier', 'offer', 'receipt'],
  '07': ['cost', 'agreement', 'case', 'customer', 'contact', 'sent', 'budget', 'invoice'],
  '08': ['person'],
  'the owner of what is approved': ['approval'],
};
const once = (owners, what) => { const all = Object.values(owners).flat(); assert.equal(new Set(all).size, all.length, `${what} with two owners`); return new Set(all); };
const read = (dir, re) => fs.readdirSync(new URL(dir, import.meta.url)).filter(f => re.test(f)).map(f => [f, fs.readFileSync(new URL(dir + f, import.meta.url), 'utf8')]);

test('CDD-1: every table has one owner', () => {
  const owned = once(TABLES, 'a table'), made = new Set(read('../supabase/', /\.sql$/).flatMap(([, s]) => [...s.matchAll(/create table (?:if not exists )?public\.(\w+)/g)].map(m => m[1])));
  assert.deepEqual([...made].filter(t => !owned.has(t)), [], 'tables nobody owns'); assert.deepEqual([...owned].filter(t => !made.has(t)), [], 'owners of tables that are gone');
});
test('CDD-1: every kind of record the app saves or reads has one owner', () => {
  const owned = once(KINDS, 'a kind'), used = new Set();
  for (const [, s] of read('../site/app/', /\.js$/)) {
    for (const m of s.matchAll(/(?:recordsOf|saveRecord|removeRecord)\(\s*[\w.]+,\s*'([a-z-]+)'/g)) used.add(m[1]);
    for (const m of s.matchAll(/(?:loadRecords|freshRecords)\(\s*[\w.]+,\s*\[([^\]]*)\]|KINDS = \[('[^\]]*)\]/g)) for (const k of (m[1] || m[2] || '').matchAll(/'([a-z-]+)'/g)) used.add(k[1]);
  }
  assert.ok(used.size >= 15, `the search still finds them (${used.size})`);
  assert.deepEqual([...used].filter(k => !owned.has(k)), [], 'kinds nobody owns');
});
