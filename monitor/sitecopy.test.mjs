import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { siteCopy, holds, sameSite } from './sitecopy.mjs';

const files = n => Array.from({ length: n }, (_, i) => ({ id: (i + 1) * 3, name: `f${i}`, body: { text: 'a "quoted", ünï, [line]\n' } }));
const base = (all, { count = all.length, now = count, fail = () => false } = {}) => { let asked = 0; const ask = async (fn, a) => { if (fail(++asked)) throw new Error('No connection. Check it and try again.');
  return fn === 'monitor_export_site' ? { site: { name: 'Works' }, records: [{ id: 1 }], uploads: count } : fn === 'monitor_delete_preview' ? { uploads: now } : all.filter(f => f.id > a.p_after).slice(0, a.p_limit); }; return ask; };

test('the copy is one JSON text with every file once, in order', async () => {
  for (const n of [0, 1, 200, 201, 450]) { const all = files(n), steps = [], r = await siteCopy(base(all), { onFiles: (a, b) => steps.push([a, b]) }), back = JSON.parse(r.parts.join('')); assert.deepEqual(back.files, all); assert.equal(r.files, n); assert.deepEqual(back.records, [{ id: 1 }]); assert.deepEqual(steps.at(-1), [n, n]); }
});
test('files that arrive while it is made are in it too', async () => assert.equal((await siteCopy(base(files(5), { count: 3 }))).files, 5));
test('one dropped connection is tried again, two in a row are an error', async () => {
  assert.equal((await siteCopy(base(files(450), { fail: n => n === 3 }))).files, 450); await assert.rejects(siteCopy(base(files(450), { fail: n => n === 3 || n === 4 })), /No connection/);
});
test('long files are asked for a few at a time, short ones many', async () => {
  const sizes = [], long = files(300).map(f => ({ ...f, body: 'x'.repeat(100000) })), ask = (all, a = base(all)) => (fn, x) => { if (x.p_limit) sizes.push(x.p_limit); return a(fn, x); };
  assert.equal((await siteCopy(ask(long))).files, 300); assert.deepEqual([sizes[0], sizes[1]], [100, 20]); sizes.length = 0; assert.equal((await siteCopy(ask(files(2500)))).files, 2500); assert.equal(sizes[1], 1000);
});
test('a refusal is not asked twice', async () => { let n = 0; await assert.rejects(siteCopy(async () => { n++; throw new Error('only an owner can do that'); }), /only an owner/); assert.equal(n, 1); });
test('a short or strange answer is never called a copy', async () => {
  await assert.rejects(siteCopy(base(files(2), { count: 5 })), /Only 2 of 5/); assert.equal((await siteCopy(base(files(2), { count: 5, now: 2 }))).files, 2, 'readings past their 7 days'); await assert.rejects(siteCopy(async () => []), /not a whole copy/); await assert.rejects(siteCopy(async () => null), /not a whole copy/);
  await assert.rejects(siteCopy(async (fn, a) => fn === 'monitor_export_site' ? { site: {}, uploads: 1 } : [{ id: 1 }]), /out of order/);
});
test('everything the database counts has a name, and one it adds later is still shown', () => {
  const sql = readFileSync(new URL('../supabase/team.sql', import.meta.url), 'utf8').split('function public.monitor_delete_preview(p_site uuid) returns')[1].split('end $$')[0], keys = [...sql.matchAll(/^\s+'(\w+)', \(select/gm)].map(m => m[1]); assert.ok(keys.length >= 18);
  const all = holds(Object.fromEntries(keys.map(k => [k, 2]))); assert.equal(all.length, keys.length); for (const h of all) assert.ok(!/_/.test(h.name) && (h.name !== h.key.replace(/_/g, ' ') || ['records', 'quotes', 'drawings', 'people'].includes(h.key)), h.key);
  assert.deepEqual(holds({ people: 1, quotes: 0, new_thing: 4 }).map(h => `${h.n} ${h.name}`), ['1 person', '4 new thing']);
});
test('readings that go on arriving are no reason to ask again, a person\'s change is', () => {
  const was = { people: 2, uploads: 10, alerts: 1, records: 5 }; assert.ok(sameSite(was, { ...was, uploads: 12, alerts: 2 })); assert.ok(!sameSite(was, { ...was, records: 6 })); assert.ok(sameSite(was, { ...was, uploads: 9 }), 'raw readings go after 7 days'); assert.ok(!sameSite(was, { ...was, new_thing: 1 }));
});
