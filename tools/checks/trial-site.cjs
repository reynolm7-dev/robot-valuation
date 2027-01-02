// The app as a trial customer sees it: one robot, no machines, no orders and nothing typed into Settings, which no demo
// factory shows. Four stages (the account before any robot, the day after connecting, three weeks in, and settings filled
// in), on a desktop and a phone. Fails on a page error, a page with no heading, a value that isn't one ("NaN", "undefined",
// "Invalid Date"), a plural for one ("1 robots"), a computer's date (2026-12-22), sideways scrolling, words that need a
// second robot ("the last robot on the line"), or a George who doesn't open, answer or close. Nothing leaves this computer (trial-backend.cjs answers for the database).
// Run against a served site: node tools/checks/trial-site.cjs http://localhost:8130/
const { chromium } = require('playwright'); const { STAGES, gappy, signIn } = require('./trial-backend.cjs');
const BASE = process.argv[2] || 'http://localhost:8130/', ONLY = process.env.TRIAL_ONLY;   // one stage alone
let fails = 0, views = 0; const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };

const PAGES = ['cell', 'overview', 'agent', 'agent/new', 'tasks', 'map', 'fleet', 'production', 'findings', 'finding/20225300417%3ASafety%20stops', 'maintenance', 'safety', 'intelligence', 'financials', 'money', 'line', 'today', 'periods', 'jobs', 'timeline',
  'scorecard', 'rules', 'apps', 'connections', 'explore', 'reports', 'parts', 'settings', 'connect', 'worklog', 'dayone', 'notes', 'why', 'robots', 'definitions',
  'orders', 'orders/try', 'orders/cells', 'orders/plan', 'orders/quotes', 'approvals', 'flow', 'flow/parts', 'flow/replay', 'profit', 'profit/parts', 'profit/next', 'dashboards', 'dashboards/compare', 'readers', 'readers/alerts', 'team', 'team/join', 'site-data', 'stock', 'quality', 'people', 'robot/20225300417/logbook', 'robot/20225300417/production'];
const NOT_YET = /Could not find the function|could not be (?:read|loaded)/i;   // pages must not ask the live database for what it has not got
const BAD = [/\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|\bnull\b/, /(?<![\d.,])1 (?:robots|machines|orders|jobs|parts|days|hours|weeks|minutes|stops|findings|tasks|checks|reports|notes|alerts|times|people|things)\b|\ball 1\b/i, /\b20\d\d-\d\d-\d\d\b/];
// With one robot there is no line, no total beside its own figure, and the Line page only says that it needs two robots.
// The stage `answered` has two.
const ALONE = /last robot (?:on|in) the line|(?<!last one )\bon the line\b|\bthe Line page\b|\btwo robots\b(?! or more)|\ball (?:the )?robots\b|\bsum of the rows\b|\bbusiest area\b/i, ALONE_OK = ['line', 'connect', 'robot/20225300417/logbook', 'robot/20225300417/production'];
const bad = (t, list = BAD) => { for (const re of list) { const m = re.exec(t); if (m) return `"${m[0]}" in "${t.slice(Math.max(0, m.index - 50), m.index + 40).replace(/\s+/g, ' ').trim()}"`; } return ''; };

// CDD-4: what nobody measured or typed in is never a 0. A site with no robot has counts of nothing, but no measured figure at all.
// Three weeks in, the robot sent nothing on its weekends and nobody has logged any upkeep.
const MEASURED = /€0(?![\d.,]*[1-9])|(?<![\d.,])0(?:\.0+)?\s?(?:%|h|hours|kWh|min|minutes|s|seconds|A|°C)(?![\w.])/;
const zero = (stage, page, t) => stage === 'empty' ? MEASURED.exec(t)?.[0]
  : stage === 'trial' && page === 'explore' ? (/\b(?:Sat|Sun) \d+ \w+\s+No readings/.test(t) ? '' : 'a weekend with no readings')
  : stage === 'trial' && page === 'maintenance' ? (/None logged/.test(t) ? /€0\b/.exec(t)?.[0] : 'upkeep nobody logged') : '';

async function visit(b, stage, phone) {
  const w = phone ? 390 : 1280, tag = `${stage}, ${phone ? 'phone' : 'desktop'}`, errs = [];
  const ctx = await b.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' }); await signIn(ctx, await STAGES[stage]());
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/monitor_list_members/.test(m.location().url) && errs.push(m.text()));   // who is on the site is asked, and its absence is caught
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
  await p.evaluate(() => { location.hash = '#/overview'; }); await p.waitForTimeout(200); await p.click('#wsGeorge'); await p.waitForSelector('#gpNow');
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

// CDD-4 on a busy site: a day nothing came for is "no readings" wherever days stand side by side, and never a 0, in the words on the
// page and in the names and titles of its charts. Every page is read; the ones in DAYS must name the day.
// Pages that show uptime, utilisation or OEE say how many hours are missing from them.
const SAYS = ['robot/20225300417/production', 'overview', 'fleet', 'today', 'intelligence', 'line', 'periods', 'scorecard'];
const DAYS = { robots: 1, periods: 1, safety: 1, intelligence: 1, explore: 1 };
async function gaps(b) {
  const site = await gappy(), at = new Date(`${site.lost}T12:00:00Z`), wd = at.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }), d = at.getUTCDate();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }), errs = []; await signIn(ctx, site);
  const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.setDefaultNavigationTimeout(20000); p.on('pageerror', e => errs.push(e.message));
  await p.goto(`${BASE}app/#/overview`, { waitUntil: 'networkidle' });
  // "to Fri 25 Dec" ends a chart's range, and the 0 after it is the axis.
  const zeroDay = new RegExp(`(?<!to )\\b${wd} ${d}(?: \\w{3,9})?[:,\\s]+(?:0(?:\\.0+)?(?:%| |$|\\t)|€0)`, 'm'), noDay = new RegExp(`\\b${wd} ${d}(?: \\w{3,9})?[:,\\s]+(?:no readings)`, 'i');
  for (const page of PAGES) {
    await p.evaluate(h => { document.querySelector('main')?.setAttribute('data-was', ''); location.hash = h; }, `#/${page}`);
    await p.waitForFunction(() => { const m = document.querySelector('main'); return m?.querySelector('h1') && !m.querySelector('[aria-busy="true"], .loading, .skel'); }).catch(() => {}); await p.waitForTimeout(160); views++;
    const r = await p.evaluate(() => ({ text: `${document.querySelector('main')?.innerText}\n${[...document.querySelectorAll('main title, main [aria-label]')].map(e => e.getAttribute('aria-label') || e.textContent).join('\n')}`,
      grid: [...document.querySelectorAll('main table.heatmap')].map(t => ({ head: [...t.querySelectorAll('thead th')].map(x => x.innerText), rows: [...t.querySelectorAll('tbody tr')].map(x => [...x.children].map(c => c.innerText)) })) }));
    const hit = zeroDay.exec(r.text); ok(!hit, `gappy ${page}: the day with no readings shows "${hit?.[0].trim()}"`); ok(!bad(r.text), `gappy ${page}: ${bad(r.text)}`);
    if (page === 'intelligence') {
      const g = r.grid[0], col = g?.head.findIndex(h => new RegExp(`\\b${d}$`).test(h)); ok(col > 0 && g.rows.every(x => /no readings/i.test(x[col])), `gappy intelligence: uptime that day is ${g?.rows.map(x => x[col]).join(', ')}, not "no readings"`);
      const unusual = /Unusual in the last 7 days([\s\S]*?)\n(?:Trend|Uptime by day)/.exec(r.text)?.[1] || ''; ok(!new RegExp(`\\b${wd} ${d}\\b`).test(unusual), 'gappy intelligence: a day with no readings is listed as unusual');
    } else if (page in DAYS) ok(noDay.test(r.text), `gappy ${page}: the day with no readings isn't said to have none`);
    if (SAYS.includes(page)) ok(/No readings came for \d+ planned hours/.test(r.text), `gappy ${page}: says how many hours are missing from its figures`);
    // Each stop is drawn on the day the list gives it.
    if (page === 'safety') { const bars = new Map([...r.text.matchAll(/^((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)) \d+ \w+: (\d+|no readings)$/gm)].slice(-7).map(m => [m[1], m[2]])), when = [...new Set([...(/Every incident, last 7 days([\s\S]*?)By robot, last 7 days/.exec(r.text)?.[1] || '').matchAll(/^(\w{3}) \d\d:\d\d/gm)].map(m => m[1]))]; ok(bars.size === 7 && when.length && when.every(x => +bars.get(x) > 0), `gappy safety: a stop is drawn on another day, ${when} against ${[...bars].join(' ')}`); }
    if (page === 'periods') ok(!/Counted by Halberd\s+0\b/.test(r.text), 'gappy periods: parts at a robot that sent nothing are not known');
    if (errs.length) { ok(false, `gappy ${page}: ${errs.join(' | ').slice(0, 300)}`); errs.length = 0; }
  }
  await ctx.close();
}

(async () => {
  if (ONLY && ONLY !== 'gappy' && !STAGES[ONLY]) { console.log(`FAIL no stage called ${ONLY}`); process.exit(1); }
  const b = await chromium.launch(), todo = Object.keys(STAGES).filter(s => !ONLY || s === ONLY).flatMap(s => [[s, false], [s, true]]);
  if (!ONLY || ONLY === 'gappy') todo.push(['gappy']);
  await Promise.all([0, 1, 2].map(async () => { while (todo.length) { const [s, phone] = todo.shift(); await (s === 'gappy' ? gaps(b) : visit(b, s, phone)).catch(e => ok(false, `${s}, ${phone ? 'phone' : 'desktop'}: ${e.message.split('\n')[0]}`)); } }));
  if (!ONLY || ONLY === 'empty') await late(b).catch(e => ok(false, `late keys: ${e.message.split('\n')[0]}`));
  await b.close(); console.log(fails ? `${fails} failed` : `trial site: ${views} views, all fine`); process.exit(fails ? 1 : 0);
})();
