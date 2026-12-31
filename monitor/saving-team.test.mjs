// The app on a site whose answers, tasks and repairs have rows of their own (HALBERD_TEAM): what it sends, and what it does when someone else was first.
// The pretend server keeps the lists with acts.mjs, whose rules supabase/tests/work-same.mjs holds to the database's.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { play } from './acts.mjs';
import { addTask, closeTask, openFor, recordRepair } from './work.mjs';

register(`data:text/javascript,${encodeURIComponent(`export const resolve = (s, c, next) => { const m = /^\\.\\/engine\\/(.+)\\.js$/.exec(s); return next(m ? new URL('../../monitor/' + m[1] + '.mjs', c.parentURL).href : s, c); };`)}`);
const store = new Map(), T = 1_800_000_000;
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
Object.assign(globalThis, { __KEEPS__: false, __REGISTER__: false, __TEAM__: true });
let lists, revs, seen, settings, sent, role, prev;
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body), text: async () => JSON.stringify(body) });
const state = () => ({ role, limit: null, seen, revs: { ...revs }, ...lists });
// Someone's press on the server: all of it or none.
function press(acts, me, r = role) {
  let next = lists; const back = acts.filter(a => a.do === 'back'), rest = acts.filter(a => a.do !== 'back');
  next = play(next, rest, { me, role: r, limit: null, now: T });
  for (const a of back) next = { ...next, [a.in]: next[a.in].map(x => x.id === a.id ? prev[`${a.in} ${a.id}`] : x) };
  for (const l of ['work', 'findings', 'fixes']) for (const x of next[l]) { const k = `${l} ${x.id}`, o = lists[l].find(y => y.id === x.id); if (JSON.stringify(o) !== JSON.stringify(x)) { prev[k] = o; revs[k] = (revs[k] || 0) + 1; } }
  lists = next; seen++;
}
globalThis.fetch = async (url, { body } = {}) => {
  const b = body && JSON.parse(body), p = /rpc\/(\w+)/.exec(url)?.[1];
  if (p === 'monitor_list_work') return answer(state());
  if (p === 'monitor_do_work') { sent.push(b);
    if (b.p_seen !== seen) return answer({ code: '40001', message: 'changed by Bo' }, 500);
    try { press(b.p_acts, 'Ana'); return answer(state()); } catch (e) { return answer({ code: '42501', message: e.message }, 403); } }
  if (p === 'monitor_save_settings') { settings = b.p_settings; return answer(null); }
  if (url.includes('monitor_sites')) return answer([{ id: 's1', name: 'Site', active: true, settings }]);
  return answer([]);
};
const { loadSite, refreshSite, saveList, saveLists, saveSettings } = await import('../site/app/data.js');
beforeEach(() => { store.set('assay-session', JSON.stringify({ access: 'a', refresh: 'r', expires: Date.now() + 36e5, email: 'ana@example.com' })); lists = { work: [], findings: [], fixes: [] }; revs = {}; prev = {}; seen = 1; sent = []; role = 'owner'; settings = { eurPerPart: 3 }; });
const by = { by: 'Ana', now: T }, add = (title, more = {}) => l => addTask(l, { title, ...more }, by), open = () => loadSite({ id: 's1', name: 'Site', settings }), titles = d => d.settings.work.map(t => t.title);

test('the lists come from their rows, and a press sends what it did', async () => {
  press([{ do: 'add', in: 'work', id: 'w1', title: 'Old', source: 'person' }], 'Bo'); const d = await open(); assert.deepEqual(titles(d), ['Old']); assert.equal(d.settings.eurPerPart, 3);
  assert.equal(await saveList(d, 'work', l => closeTask(l, 'w1', by)), true);
  assert.deepEqual(sent.map(s => s.p_acts), [[{ do: 'done', in: 'work', id: 'w1', rev: 1 }]]); assert.equal(sent[0].p_seen, 2); assert.equal(d.settings.work[0].state, 'done');
});
test('a save of the settings never carries the lists', async () => {
  const d = await open(); await saveList(d, 'work', add('One')); await saveSettings(d, { ...d.settings, eurPerPart: 4 }); await saveList(d, 'facts', () => [{ id: 'n' }]);
  assert.deepEqual(settings, { eurPerPart: 4, facts: [{ id: 'n' }] }); assert.deepEqual(titles(d), ['One']);
});
test('someone else was first: the press is made again on what stands now', async () => {
  const d = await open(); press([{ do: 'add', in: 'work', id: 'b', title: 'Theirs', source: 'person', issue: 'order:1' }], 'Bo');
  assert.equal(await saveList(d, 'work', add('Mine')), true); assert.deepEqual(titles(d), ['Mine', 'Theirs']); assert.equal(sent.length, 2);
  press([{ do: 'add', in: 'work', id: 'c', title: 'Taken', source: 'person', issue: 'order:2' }], 'Bo');
  assert.equal(await saveList(d, 'work', l => openFor(l, { issue: 'order:2' }) ? null : add('Taken too', { issue: 'order:2' })(l)), false); assert.deepEqual(titles(d), ['Taken', 'Mine', 'Theirs']);
});
test('a refusal says why, and nothing changes', async () => {
  const d = await open(); role = 'viewer'; await assert.rejects(saveList(d, 'work', add('No')), /can look but not change/); assert.deepEqual(titles(d), []); assert.deepEqual(settings, { eurPerPart: 3 });
});
test('a repair and its task go together, and taking a press back is one action', async () => {
  const d = await open(), r = { serial: 'R1', checks: ['Grip time'], what: 'Valve', at: T - 60 }; await saveList(d, 'work', add('Grip', { issue: 'R1:Grip time' }));
  const was = d.settings.work[0]; await saveLists(d, s => recordRepair({ work: s.work, fixes: s.fixes }, r, by)); assert.deepEqual(sent.at(-1).p_acts.map(a => a.do), ['repair']);
  assert.equal(d.settings.fixes[0].task, was.id); assert.equal(d.settings.work[0].state, 'done');
  await saveList(d, 'work', l => l.map(t => t.id === was.id ? was : t)); assert.deepEqual(sent.at(-1).p_acts, [{ do: 'back', in: 'work', id: was.id, rev: 2 }]); assert.deepEqual(d.settings.work[0], was);
});
test('a refresh brings in what others did', async () => {
  const d = await open(); press([{ do: 'add', in: 'work', id: 'b', title: 'Theirs', source: 'person' }], 'Bo'); await refreshSite(d); assert.deepEqual(titles(d), ['Theirs']);
  await saveList(d, 'work', add('Mine')); assert.equal(sent.length, 1);
});
