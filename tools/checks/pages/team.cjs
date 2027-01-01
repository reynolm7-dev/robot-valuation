// Team (#/team) and joining with a code (#/team/join): an owner adds, changes and removes people; everyone else reads and may leave. In a
// demo, and signed in against the pretend backend. The database's own side of it is in supabase/tests/team.test.sql and real-db.cjs.
//   node tools/checks/pages/team.cjs <site url> [picture folder]
const { chromium } = require('playwright'), { signIn, STAGES } = require('../trial-backend.cjs');
const BASE = process.argv[2], SHOTS = process.argv[3];
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${String(saw).replace(/\s+/g, ' ').slice(0, 400)}`}`); if (!yes) bad++; };
const now = Math.floor(Date.now() / 1000), PAT = { user_id: 'u2', name: 'pat', role: 'technician', added_at: now - 86400 }, BO = { user_id: 'u3', name: 'bo', role: 'owner', added_at: now - 9e6 };
// Every window of one browser shares one clipboard, and the owner runs go side by side: one copies and reads before the next.
let clip = Promise.resolve(); const aloneWithClipboard = f => (clip = clip.then(f, f));
async function open(b, width, { dark, site, as, at = 'team', demo } = {}) {
  const c = await b.newContext({ viewport: { width, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000); p.setDefaultNavigationTimeout(20000);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/status of [45]/.test(m.text())) errs.push(m.text()); });
  await c.addInitScript(d => { localStorage.setItem('halberd-tour', 'done'); if (d) localStorage.setItem('assay-theme', 'vault'); }, !!dark);
  const row = site && await signIn(c, site, as); await p.goto(`${BASE}app/${demo ? `?demo=${demo}` : ''}#/${at}`); await p.waitForSelector(site || demo ? '#page h1' : '#signInView', { timeout: 30000 });
  const text = async () => (await p.locator('#page').innerText()).replace(/\s+/g, ' '), yes = async () => { await p.locator('dialog[open] button[value=yes]').click(); await p.waitForSelector('dialog[open]', { state: 'detached' }); };
  const until = (re, what) => p.waitForFunction(([s, f]) => new RegExp(s, f).test((document.body?.innerText || '').replace(/\s+/g, ' ')), [re.source, re.flags]).then(() => ok(true, what), async () => ok(false, what, await p.evaluate(() => document.body?.innerText || 'reloading')));
  const looks = async what => { const s = await p.evaluate(() => { const on = x => x.checkVisibility(), low = [...document.querySelectorAll('.tm button, .tm input, .tm select, .tm summary')].filter(x => on(x) && x.getBoundingClientRect().height < 32).length;
      return { h: [...document.querySelectorAll('#page h1')].filter(on).length, w: document.documentElement.scrollWidth, odd: document.querySelector('#page').innerText.match(/.{0,20}(undefined|NaN|\[object|\bnull\b).{0,20}/)?.[0] || '', solid: [...document.querySelectorAll('#page button')].filter(x => on(x) && !x.matches('.secondary, .linkbtn, .danger')).length, low }; });
    ok(s.h === 1 && s.w <= width && !s.odd && s.solid <= 1 && !s.low, `${width}: ${what} has one heading, fits, one solid button and nothing too small to press`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${width}${dark ? '-dark' : ''}.png`, fullPage: true }); };
  const edit = async name => { await p.click(`[aria-label="Change ${name}"]`); await p.waitForSelector('#tmEdit'); };
  return { c, p, errs, row, text, yes, until, looks, edit, end: async what => { ok(!errs.length, `${what}: no errors`, errs.join(' | ')); await c.close(); } };
}
async function owner(b, site, width, dark) {
  const x = await open(b, width, { dark, site, as: { who: [PAT] } }), { p, row, until, looks, yes, text, edit } = x, pat = () => row.team.members.find(m => m.name === 'pat');
  await until(/You are the only owner\. Two people are on this site/, `${width}: who is on it, and that you are the only owner`); await looks('owner');
  ok(!await p.locator('#tmLeave').count() && !await p.locator('[aria-label="Change customer"]').count(), `${width}: the only owner is not offered a way out the database would refuse`); ok(/make someone else an owner first/.test(await text()), `${width}: and is told what to do first`);
  // A role, with a limit, and a limit that is no number.
  await edit('pat'); ok(!await p.locator('#tmEdit [name=limit]').isVisible(), `${width}: a technician has no limit to set`); await p.selectOption('#tmEdit [name=role]', 'manager'); await p.fill('#tmEdit [name=limit]', '1,500'); await looks('changing a role');
  await p.click('#tmEdit [type=submit]'); await until(/Write the limit as a number, such as 1500/, `${width}: 1,500 is asked about, not read as one and a half`); ok(pat().role === 'technician' && await p.inputValue('#tmEdit [name=limit]') === '1,500', `${width}: nothing was saved, and what was typed is still there`);
  await p.fill('#tmEdit [name=limit]', '1500'); await p.click('#tmEdit [type=submit]'); await until(/Manager, approves up to €1,500/, `${width}: a manager with a limit`); ok(pat().approve_limit === 1500, `${width}: kept as 1500`, JSON.stringify(pat()));
  // Making an owner is asked about first.
  await edit('pat'); await p.selectOption('#tmEdit [name=role]', 'owner'); await p.click('#tmEdit [type=submit]'); await p.waitForSelector('dialog[open]'); ok(/pat/.test(await p.locator('dialog[open]').innerText()) && /remove you/.test(await p.locator('dialog[open]').innerText()), `${width}: another owner is asked about, and what they could do`); await p.locator('dialog[open] button[value=no]').click(); ok(pat().role === 'manager', `${width}: no changes nothing`);
  // A code: shown once, copied, listed as waiting, cancelled.
  await p.selectOption('#tmInvite [name=role]', 'viewer'); await p.click('#tmInvite [type=submit]'); await p.waitForSelector('#tmCode'); const code = await p.locator('#tmCode').innerText(); ok(/^([0-9A-F]{5}-){3}[0-9A-F]{5}$/.test(code), `${width}: the code is shown`, code); await looks('a new code');
  const said = await aloneWithClipboard(async () => { await p.click('#tmCopy'); await until(/Copied/, `${width}: and can be copied`); return p.evaluate(() => navigator.clipboard.readText()); }); ok(said.includes(code) && said.includes('#/team/join') && /viewer/.test(said) && /once/.test(said), `${width}: with where to use it`, said);
  ok(await p.locator('#tmWaiting li').count() === 1 && /Viewer/.test(await p.locator('#tmWaiting').innerText()), `${width}: it is listed as waiting`);
  await p.click('#tmHide'); await p.waitForSelector('#tmCode', { state: 'detached' }); await p.reload(); await p.waitForSelector('#tmWaiting li'); ok(!(await p.content()).includes(code), `${width}: and never shown again`);
  await p.click('#tmWaiting button'); await yes(); await until(/No code is waiting/, `${width}: cancelled`); ok(!row.team.invites.length, `${width}: in the database too`);
  // Removing someone names them and says what it does.
  await edit('pat'); await p.click('#tmRemove'); await p.waitForSelector('dialog[open]'); ok(/Remove pat/.test(await p.locator('dialog[open]').innerText()), `${width}: removing is asked about by name`); await yes(); await until(/One person is on this site/, `${width}: removed`); ok(!pat(), `${width}: in the database too`); await looks('alone');
  await x.end(`owner ${width}`);
}
// Somebody changed it first: the database's refusal is said in words, and the list is read again.
async function late(b, site) {
  const x = await open(b, 1440, { site, as: { who: [PAT, BO] } }), { p, row, until, edit, yes } = x; await until(/You are an owner\. Three people/, 'late: two owners');
  await edit('pat'); row.team.as('u3'); row.team.ask('monitor_remove_member', { p_user: 'u2' }); row.team.as('u1'); await p.selectOption('#tmEdit [name=role]', 'viewer'); await p.click('#tmEdit [type=submit]'); await until(/They are no longer on this site/, 'late: someone already removed is said to be gone'); ok(!await p.locator('[aria-label="Change pat"]').count(), 'late: and the list shows it');
  row.team.as('u3'); row.team.ask('monitor_set_role', { p_user: 'u1', p_role: 'manager' }); row.team.as('u1'); await p.click('#tmInvite [type=submit]'); await until(/Only an owner can do that/, 'late: no longer an owner'); ok(!await p.locator('#tmInvite').count(), 'late: and the forms are gone');
  row.team.as('u3'); row.team.ask('monitor_remove_member', { p_user: 'u1' }); row.team.as('u1'); await p.click('#tmLeave'); await yes(); await until(/You are no longer on this site/, 'late: removed meanwhile'); await x.end('late');
  // Your own role, and leaving.
  const y = await open(b, 1440, { site, as: { who: [BO] } }); await y.edit('customer'); await y.p.selectOption('#tmEdit [name=role]', 'viewer'); await y.p.click('#tmEdit [type=submit]'); await y.p.waitForSelector('dialog[open]'); ok(/your own role/.test(await y.p.locator('dialog[open]').innerText()), 'own role: asked about first');
  await y.yes(); await y.until(/You are a viewer/, 'own role: changed, and the page is a viewer\'s'); ok(!await y.p.locator('#tmInvite').count() && await y.p.evaluate(() => document.body.dataset.role) === 'viewer', 'own role: the whole app follows'); await y.p.click('#tmLeave'); await y.yes(); await y.until(/Welcome to Halberd/, 'leaving: back at the start'); await y.end('leaving');
}
async function others(b, site, role, width) {
  const x = await open(b, width, { site, as: { team: { role, limit: role === 'manager' ? 500 : null }, who: [BO, PAT] } }); await x.until(new RegExp(`You are a ${role}\\. Three people`), `${role} ${width}: who is on it`);
  ok(!await x.p.locator('#tmInvite, #tmWaiting, [aria-label^="Change "]').count(), `${role} ${width}: nothing to change`); ok(/An owner adds and removes people: bo/.test(await x.text()), `${role} ${width}: who does`, await x.text()); await x.looks(role); await x.end(`${role} ${width}`);
}
async function join(b, site, width, dark) {
  const x = await open(b, width, { dark, site, as: { out: true, who: [BO] }, at: 'overview' }), { p, row, until, looks } = x; row.team.as('u3'); const code = row.team.ask('monitor_create_invite', { p_role: 'technician' }).code; row.team.as('u1');
  await until(/Join a site/, `join ${width}: offered to someone with no site`); await looks('start'); await p.evaluate(() => { location.hash = '#/team/join'; }); await p.waitForSelector('#tmJoin'); await looks('joining');
  await p.click('#tmJoin [type=submit]'); await until(/Type the code you were given/, `join ${width}: an empty code is asked for`); await p.fill('#tmJoin [name=code]', 'AAAAA-AAAAA-AAAAA-AAAAA'); await p.click('#tmJoin [type=submit]'); await until(/That code does not work/, `join ${width}: a wrong code says what may have happened`);
  await p.fill('#tmJoin [name=code]', ` ${code.toLowerCase().replace(/-/g, ' ')} `); await p.click('#tmJoin [type=submit]'); await until(/You are a technician\. Two people/, `join ${width}: joined, and the site is open`); ok(row.team.members.some(m => m.user_id === 'u1' && m.role === 'technician'), `join ${width}: in the database too`);
  await p.evaluate(() => { location.hash = '#/team/join'; }); await p.waitForSelector('#tmJoin'); await p.fill('#tmJoin [name=code]', code); await p.click('#tmJoin [type=submit]'); await until(/That code does not work/, `join ${width}: it works once`); await x.end(`join ${width}`);
}
async function demo(b, width, dark, factory) {
  const x = await open(b, width, { dark, demo: factory }), { p, until, looks, text, edit, yes } = x; await until(/Four people are on this site/, `demo ${factory} ${width}: an example team`); ok(/Simulated/.test(await text()) && /Nobody here is real/.test(await text()), `demo ${factory} ${width}: said to be one`); await looks('demo');
  await edit('example.visitor'); await p.click('#tmRemove'); await yes(); await until(/Three people are on this site/, `demo ${factory} ${width}: it can be tried`); await p.click('#tmInvite [type=submit]'); await p.waitForSelector('#tmCode'); ok(/opens nothing/.test(await text()), `demo ${factory} ${width}: its codes are said to open nothing`);
  await p.evaluate(() => { location.hash = '#/readers/team'; }); await p.waitForFunction(() => location.hash === '#/team'); ok(true, `demo ${factory} ${width}: the old address comes here`); await x.end(`demo ${factory} ${width}`);
}
(async () => {
  const b = await chromium.launch(), site = { ...await STAGES.settled(), name: 'Example Works' }, all = [[demo, 1440, false, '1'], [demo, 390, true, 'mixed'], [demo, 900, false, 'welding'], [owner, site, 1440], [owner, site, 390], [owner, site, 900, true], [late, site], [others, site, 'viewer', 1440], [others, site, 'manager', 390], [others, site, 'technician', 1440], [join, site, 1440], [join, site, 390, true],
    // What a site without roles is told, and a list that will not load, which is not the same.
    ...[[404, 'Could not find the function public.monitor_list_members(p_site) in the schema cache', /Roles aren't available yet/], [500, 'the database is busy', /could not be loaded.*not known just now: the database is busy/]].map(([status, message, re]) => [async function refused(b) { const x = await open(b, 1440, { site }); await x.p.waitForSelector('#tmInvite');
      await x.c.route('**/rpc/monitor_list_members', r => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ message }) })); await x.p.reload(); await x.until(re, `${status}: said so`); ok(!await x.p.locator('.tm form, .rd-roles').count(), `${status}: and no role is claimed`);
      if (status === 500) { await x.c.unroute('**/rpc/monitor_list_members'); await x.p.click('#tmAgain'); await x.until(/You are the only owner/, '500: trying again shows it'); } await x.end(String(status)); }]),
    [async b => { const x = await open(b, 1440, { at: 'team/join' }); await x.p.waitForSelector('#signInView:not([hidden])').catch(() => {}); ok(await x.p.locator('#signInView').isVisible(), 'signed out: sign in first'); await x.end('signed out'); }]];
  await Promise.all([0, 1, 2, 3].map(async () => { while (all.length) { const [f, ...a] = all.shift(); await f(b, ...a).catch(e => ok(false, `${f.name} ${a.filter(v => typeof v !== 'object').join(' ')} went to the end`, e.message)); } }));
  await b.close(); console.log(bad ? `team: ${bad} FAILED` : 'team: all fine'); process.exit(bad ? 1 : 0);
})();
