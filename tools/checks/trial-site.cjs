// The app as a trial customer sees it: one robot, no machines, no orders and nothing typed into Settings, which no demo
// factory shows. Four stages (the account before any robot, the day after connecting, three weeks in, and settings filled
// in), on a desktop and a phone. Fails on a page error, a page with no heading, a value that isn't one ("NaN", "undefined",
// "Invalid Date"), a plural for one ("1 robots"), a computer's date (2026-12-22), sideways scrolling, words that need a
// second robot ("the last robot on the line"), or a George who doesn't open, answer or close. Nothing leaves this computer (trial-backend.cjs answers for the database).
// Run against a served site: node tools/checks/trial-site.cjs http://localhost:8130/
const { chromium } = require('playwright'); const { STAGES, signIn } = require('./trial-backend.cjs');
const BASE = process.argv[2] || 'http://localhost:8130/', ONLY = process.env.TRIAL_ONLY;   // one stage alone
let fails = 0, views = 0; const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };

const PAGES = ['overview', 'agent', 'agent/new', 'tasks', 'map', 'fleet', 'production', 'findings', 'finding/20225300417%3ASafety%20stops', 'maintenance', 'safety', 'intelligence', 'financials', 'money', 'line', 'today', 'periods', 'jobs', 'timeline',
  'scorecard', 'rules', 'apps', 'connections', 'explore', 'reports', 'parts', 'settings', 'connect', 'worklog', 'dayone', 'notes', 'why', 'robots', 'definitions',
  'orders', 'orders/try', 'orders/cells', 'orders/plan', 'orders/quotes', 'approvals', 'flow', 'flow/parts', 'flow/replay', 'profit', 'profit/parts', 'profit/next', 'dashboards', 'dashboards/compare', 'readers', 'readers/alerts', 'readers/team', 'stock', 'quality', 'people', 'robot/20225300417/logbook'];
const NOT_YET = /Could not find the function|could not be (?:read|loaded)/i;   // pages must not ask the live database for what it has not got
const BAD = [/\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|\bnull\b/, /(?<![\d.,])1 (?:robots|machines|orders|jobs|parts|days|hours|weeks|minutes|stops|findings|tasks|checks|reports|notes|alerts|times|people|things)\b|\ball 1\b/i, /\b20\d\d-\d\d-\d\d\b/];
// With one robot there is no line, no total beside its own figure, and the Line page only says that it needs two robots.
// The stage `answered` has two.
const ALONE = /last robot (?:on|in) the line|(?<!last one )\bon the line\b|\bthe Line page\b|\btwo robots\b(?! or more)|\ball (?:the )?robots\b|\bsum of the rows\b|\bbusiest area\b/i, ALONE_OK = ['line', 'connect', 'robot/20225300417/logbook'];
const bad = (t, list = BAD) => { for (const re of list) { const m = re.exec(t); if (m) return `"${m[0]}" in "${t.slice(Math.max(0, m.index - 50), m.index + 40).replace(/\s+/g, ' ').trim()}"`; } return ''; };

// CDD-4: what nobody measured or typed in is never a 0. A site with no robot has counts of nothing, but no measured figure at all.
// Three weeks in, the robot sent nothing on its weekends and nobody has logged any upkeep.
const MEASURED = /€0(?![\d.,]*[1-9])|(?<![\d.,])0(?:\.0+)?\s?(?:%|h|hours|kWh|min|minutes|s|seconds|A|°C)(?![\w.])/;
const zero = (stage, page, t) => stage === 'empty' ? MEASURED.exec(t)?.[0]
  : stage === 'trial' && page === 'explore' ? (/\b(?:Sat|Sun) \d+ \w+\s+No readings/.test(t) ? '' : 'a weekend with no readings')
  : stage === 'trial' && page === 'maintenance' ? (/None logged/.test(t) ? /€0\b/.exec(t)?.[0] : 'upkeep nobody logged') : '';

async function visit(b, stage, phone) {
  const w = phone ? 390 : 1280, tag = `${stage}, ${phone ? 'phone' : 'desktop'}`, errs = [];
  const ctx = await b.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' }); await signIn(ctx, await STAGES[stage](), { refuseTeam: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/monitor_list_members/.test(m.location().url) && errs.push(m.text()));   // who is on the site is asked, and its absence is caught
  await p.goto(`${BASE}app/#/overview`, { waitUntil: 'networkidle' });
  for (const page of PAGES) {
    await p.evaluate(h => { document.querySelector('main')?.setAttribute('data-was', ''); location.hash = h; }, `#/${page}`);
    // Drawn once the page has a heading and nothing in it is still being fetched or worked out.
    await p.waitForFunction(() => { const m = document.querySelector('main'); return m?.querySelector('h1') && !m.querySelector('[aria-busy="true"], .loading, .skel'); }).catch(() => {}); await p.waitForTimeout(160);
    const r = await p.evaluate(vw => ({ h1: document.querySelector('main h1')?.innerText.trim(), text: document.body.innerText, over: document.documentElement.scrollWidth - vw }), w); views++;
    ok(r.h1, `${tag} ${page}: has a heading`); ok(!bad(r.text), `${tag} ${page}: ${bad(r.text)}`); ok(!NOT_YET.test(r.text), `${tag} ${page}: ${NOT_YET.exec(r.text)?.[0]}`);
    const none = zero(stage, page, r.text); ok(!none, `${tag} ${page}: ${none} shown as a measured 0`);
    if (!ALONE_OK.includes(page) && stage !== 'answered') ok(!bad(r.text, [ALONE]), `${tag} ${page}, for one robot: ${bad(r.text, [ALONE])}`);
    const drawn = /Stops per day[^:]*: (\d+)/.exec(r.text), said = /\nStops\n(\d+)/.exec(r.text); if (drawn && said) ok(drawn[1] === said[1], `${tag} ${page}: ${said[1]} stops, but ${drawn[1]} drawn by day`); ok(r.over <= 0, `${tag} ${page}: ${r.over}px too wide`);
    if (errs.length) { ok(false, `${tag} ${page}: ${errs.join(' | ').slice(0, 300)}`); errs.length = 0; }
  }
  // The page asking why the program stopped names the page that then shows where the time went: that page has to show it.
  if (stage === 'trial' || stage === 'settled') {
    await p.evaluate(() => { location.hash = '#/why'; }); await p.click('main .lead a'); const went = p.locator('main h2', { hasText: 'Where the time went' });
    ok(await went.first().waitFor({ timeout: 4000 }).then(() => true, () => false), `${tag}: "The robot's own page" shows where the time went`);
  }
  // George: opens on any page, says something about this site, answers what was typed, and closes.
  await p.evaluate(() => { location.hash = '#/overview'; }); await p.waitForTimeout(200); await p.click(phone ? '.railask' : '.gniche'); await p.waitForSelector('#gpNow');
  const hello = await p.innerText('#gpNow'); ok(hello.length > 40 && !bad(hello), `${tag} George opens: ${bad(hello) || hello.slice(0, 80)}`);
  for (const q of ['What should I do first?', 'How many parts did we make?', 'What do the robots save us?']) {
    const n = await p.locator('.gt').count(); await p.fill('#gpQ', q); await p.keyboard.press('Enter'); await p.waitForFunction(k => document.querySelectorAll('.gt').length > k, n);
    const a = await p.innerText('.gt:last-child .gans'); ok(a.length > 20 && !bad(a), `${tag} George on "${q}": ${bad(a) || a.slice(0, 80)}`);
  }
  await p.keyboard.press('Escape'); await p.waitForTimeout(350); ok(!(await p.isVisible('#georgePanel')), `${tag}: Escape closes George`); ok(!errs.length, `${tag} George: ${errs.join(' | ').slice(0, 300)}`); await ctx.close();
}

// Settings left before its API keys have come: the late answer finds another page, and has nothing to say there.
async function late(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }), errs = []; await signIn(ctx, await STAGES.empty());
  let asked, answered; const came = new Promise(r => asked = r), go = new Promise(r => answered = r);
  await ctx.route('**/rpc/monitor_list_api_keys', async route => { if (route.request().method() !== 'OPTIONS') { asked(); await go; } await route.fallback(); });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}app/#/settings`); await p.waitForSelector('#apiList'); await came;
  await p.evaluate(() => { location.hash = '#/connect'; }); await p.waitForFunction(() => !document.querySelector('#apiList'));
  const done = p.waitForResponse(r => /monitor_list_api_keys/.test(r.url()) && r.request().method() !== 'OPTIONS'); answered(); await done; await p.waitForTimeout(200);
  ok(!errs.length, `Settings left before its keys came: ${errs.join(' | ')}`); await ctx.close();
}

(async () => {
  const b = await chromium.launch(), todo = Object.keys(STAGES).filter(s => !ONLY || s === ONLY).flatMap(s => [[s, false], [s, true]]);
  await Promise.all([0, 1, 2].map(async () => { while (todo.length) { const [s, phone] = todo.shift(); await visit(b, s, phone).catch(e => ok(false, `${s}, ${phone ? 'phone' : 'desktop'}: ${e.message.split('\n')[0]}`)); } }));
  if (!ONLY || ONLY === 'empty') await late(b).catch(e => ok(false, `late keys: ${e.message.split('\n')[0]}`));
  await b.close(); console.log(fails ? `${fails} failed` : `trial site: ${views} views, all fine`); process.exit(fails ? 1 : 0);
})();
