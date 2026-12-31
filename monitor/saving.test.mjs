// How the app saves (site/app/data.js), run as it is against a pretend server: what a save on its way, a sign-in that has run out
// or a refresh does to the next one. The page's own part is checked in tools/checks/nextstep.cjs.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { addTask } from './work.mjs';

// The app's ./engine/x.js is monitor/x.mjs until the site is built.
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (s, c, next) => { const m = /^\\.\\/engine\\/(.+)\\.js$/.exec(s); return next(m ? new URL('../../monitor/' + m[1] + '.mjs', c.parentURL).href : s, c); };`)}`);

const store = new Map(), later = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason); }); });
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
let server, saves, renewal, limits, limit, log;   // saves: what happens to each save, in turn: { ms, fail, lost }
const answer = body => ({ ok: true, status: 200, json: async () => body }), never = signal => new Promise((ok, no) => signal?.addEventListener('abort', () => no(signal.reason)));
globalThis.fetch = async (url, { body, signal } = {}) => {
  if (url.includes('grant_type=refresh_token')) { if (renewal === 'lost') await never(signal); return answer({ access_token: 'b', refresh_token: 'r2', expires_in: 3600 }); }
  if (url.includes('monitor_save_settings')) { const p = saves.shift() || {}; if (p.lost) await never(signal); await later(p.ms ?? 2, signal); if (p.fail) throw new TypeError('Failed to fetch'); server.settings = JSON.parse(body).p_settings; return answer(null); }
  if (url.includes('monitor_sites')) { const row = structuredClone(server); await later(15, signal); return answer([row]); }
  if (log === 'lost' && /activity/.test(url)) await never(signal);
  return answer([]);
};
globalThis.__KEEPS__ = false;   // the build sets it: whether the database can keep records
globalThis.__REGISTER__ = false;   // the same, for the register of machines
globalThis.__TEAM__ = false;   // the same, for roles (saving-team.test.mjs)
const real = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = ms => { limits.push(ms); return real(limit); };
const { saveList, saveSettings, refreshSite, saving, saved } = await import('../site/app/data.js');

const signedIn = expires => store.set('assay-session', JSON.stringify({ access: 'a', refresh: 'r', expires, email: 'x@example.com' }));
const site = () => { const d = { id: 's1', name: 'Site', demo: false, settings: { work: [], eurPerPart: 3 }, activity: [], hours: [], events: [], reports: [] }; server = { id: 's1', name: 'Site', active: true, settings: structuredClone(d.settings) }; return d; };
const add = title => l => addTask(l, { title }, { by: 'Ana', now: 1_800_000_000 }), tasks = s => s.work.map(t => t.title);
const soon = { timeout: 5000 };   // a save that hangs fails its test, and does not hold up the rest
const alive = setInterval(() => {}, 1000); after(() => clearInterval(alive));
beforeEach(() => { saves = []; renewal = log = ''; limits = []; limit = 2000; signedIn(Date.now() + 36e5); });

test('settings saved while a task is on its way keep the task, whichever was pressed first', soon, async () => {
  const d = site(); saves = [{ ms: 20 }, {}, { ms: 20 }];
  await Promise.all([saveList(d, 'work', add('one')), saveSettings(d, { ...d.settings, eurPerPart: 4 })]);
  await Promise.all([saveSettings(d, { ...d.settings, eurPerPart: 5 }), saveList(d, 'work', add('two'))]);
  assert.deepEqual([tasks(server.settings), server.settings.eurPerPart], [['two', 'one'], 5]);
  assert.deepEqual(d.settings, server.settings);
});

test('a form drawn before a task landed, and saved after it, keeps the task', soon, async () => {
  const d = site(), drawn = d.settings; await saveList(d, 'work', add('one'));
  await saveSettings(d, { ...drawn, eurPerPart: 4 }, drawn);
  assert.deepEqual([tasks(server.settings), server.settings.eurPerPart], [['one'], 4]);
});

test('a save that gets no answer is given up after 30 seconds, and the next one goes', soon, async () => {
  const d = site(); limit = 30; saves = [{ lost: true }];
  const [first, second] = await Promise.allSettled([saveList(d, 'work', add('lost')), saveList(d, 'work', add('next'))]);
  assert.match(first.reason.message, /Not saved/); assert.equal(second.value, true);
  assert.equal(limits[0], 30000);
  assert.deepEqual(tasks(server.settings), ['next']);
});

test('the limit covers renewing the sign-in, which is not thrown away for being slow', soon, async () => {
  const d = site(); limit = 30; renewal = 'lost'; signedIn(0);
  const first = saveList(d, 'work', add('lost')); await assert.rejects(first, /Not saved/);
  assert.ok(store.get('assay-session'), 'still signed in'); renewal = '';
  assert.equal(await saveList(d, 'work', add('next')), true);
  assert.deepEqual(tasks(server.settings), ['next']);
});

test('saving() says whether a save is waiting or on its way, and stops when the last has ended, well or badly', soon, async () => {
  const d = site(); assert.equal(saving(), false);
  saves = [{ ms: 5 }, { ms: 5, fail: true }]; const a = saveList(d, 'work', add('one')), b = saveList(d, 'work', add('two')); assert.equal(saving(), true);
  await a; assert.equal(saving(), true, 'one is still waiting'); await assert.rejects(b); assert.equal(saving(), false);
});

test('a refresh reads the settings as they are now, someone else\'s changes among them', soon, async () => {
  const d = site(); await saveList(d, 'work', add('mine')); server.settings = { ...server.settings, eurPerPart: 9 };
  await refreshSite(d); assert.deepEqual([tasks(d.settings), d.settings.eurPerPart], [['mine'], 9]);
  await saveList(d, 'work', add('second')); assert.deepEqual([tasks(server.settings), server.settings.eurPerPart], [['second', 'mine'], 9]);
});

test('a refresh does not undo a save that is waiting, before it or after it', soon, async () => {
  const d = site(); saves = [{ ms: 8 }, { ms: 5 }];   // the first lands while the settings are being read, which takes 15
  const a = saveList(d, 'work', add('before')), r = refreshSite(d); await later(4); const b = saveList(d, 'work', add('during')); await Promise.all([a, r, b]);
  assert.deepEqual(tasks(server.settings), ['during', 'before']); assert.deepEqual(d.settings, server.settings);
});

test('a refresh that fails leaves the settings as they were', soon, async () => {
  const d = site(); await saveList(d, 'work', add('mine')); const was = d.settings; server = undefined;
  await assert.rejects(refreshSite(d)); assert.equal(d.settings, was);
});

test('an activity log that does not answer is given up, and the save it was about still counts as saved', soon, async () => {
  const d = site(); limit = 30; log = 'lost';
  assert.equal(await saveList(d, 'work', add('one'), 'Added the task one'), true); assert.deepEqual(tasks(server.settings), ['one']);
  assert.ok(limits.length >= 2 && limits.every(ms => ms === 30000));
});

test('reading the site again is not a save, so nothing asks before leaving; a save waiting behind it is', soon, async () => {
  const d = site(), r = refreshSite(d); assert.equal(saving(), false); await later(5); assert.equal(saving(), false);
  const a = saveList(d, 'work', add('one')); assert.equal(saving(), true); await Promise.all([r, a]); assert.equal(saving(), false);
});

test('a second save from one form keeps what another page changed, when the form is measured by what it last saved', soon, async () => {
  const d = site(); d.settings = { ...d.settings, labourEurPerHour: 35 }; const drawn = d.settings; await saveSettings(d, { ...d.settings, labourEurPerHour: 41 });
  const one = { ...drawn, eurPerPart: 4 }; await saveSettings(d, one, drawn); await saveSettings(d, { ...one, eurPerPart: 3 }, one);
  assert.deepEqual([server.settings.labourEurPerHour, server.settings.eurPerPart], [41, 3]);
});

test('saved() waits for every save ahead of it and says whether all of them were saved', soon, async () => {
  const d = site(), all = p => Promise.allSettled(p); assert.equal(await saved(), true);
  saves = [{ ms: 5, fail: true }, { ms: 5 }]; const two = all([saveList(d, 'work', add('one')), saveList(d, 'work', add('two'))]); assert.equal(await saved(), false); await two;
  assert.equal(await saved(), true, 'one that failed before is not told again');
});
