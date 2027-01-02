// Record keeping from end to end: the built app, with records on, against the real files of supabase/ on a real Postgres (real-backend.cjs).
// The bounded factory of the charter, simulated: a UR arm that sends readings, a CNC machine, an order from quote to sent, and four people.
//   npm run check:real-db                                         builds its own copy, makes its own database and removes both
//   node tools/checks/real-db.cjs [--shots folder] [--dir dist]    --dir: a copy already built with HALBERD_KEEPS=1, left as it is
const { chromium } = require('playwright'), { spawnSync } = require('node:child_process'), { rmSync, mkdirSync } = require('node:fs'), path = require('node:path');
const { makeDb } = require('./real-backend.cjs'), { STAGES } = require('./trial-backend.cjs');
const arg = k => { const i = process.argv.indexOf(k); return i < 0 ? null : process.argv[i + 1]; }, ROOT = path.resolve(__dirname, '../..'), DIR = arg('--dir') || 'dist-check-real', SHOTS = arg('--shots'); if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let bad = 0; const ok = (yes, what, saw = '') => { console.log(`${yes ? 'ok   ' : 'FAIL '} ${what}${yes ? '' : ` ${String(saw).replace(/\s+/g, ' ').slice(0, 900)}`}`); if (!yes) bad++; return yes; };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), ARM = 'Cell 3: deburr and pack';

// One person at one browser. do(): a step that must not be refused by the database, whatever the page says.
async function open(b, db, base, who, width = 1440) {
  const c = await b.newContext({ viewport: { width, height: 900 } }), p = await c.newPage(), errs = []; p.setDefaultTimeout(9000); p.setDefaultNavigationTimeout(20000);
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const net = await db.signIn(c, who), at = `${who} ${width}`;
  const text = async () => (await p.locator('#page').innerText().catch(() => 'reloading')).replace(/\s+/g, ' ');
  const go = async (hash, sel = '#page h1') => { await p.evaluate(h => { if (location.hash === h) dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = h; }, hash); await p.waitForSelector(sel, { state: 'visible' }).catch(async () => { throw new Error(`${hash} never showed ${sel}: ${(await text()).slice(0, 400)}`); }); await p.waitForTimeout(250); return text(); };
  const reload = async sel => { await p.reload(); await p.waitForSelector(sel || '#page h1', { state: 'visible', timeout: 20000 }); await p.waitForTimeout(500); return text(); };
  const until = async (re, what) => ok(await p.waitForFunction(([s, f]) => new RegExp(s, f).test((document.querySelector('#page')?.innerText || '').replace(/\s+/g, ' ')), [re.source, re.flags]).then(() => true, () => false), `${at}: ${what}`, await text());
  const yes = async () => { if (!await p.waitForSelector('dialog[open]', { timeout: 700 }).catch(() => null)) return; await p.locator('dialog[open] button[value="yes"]').click(); await p.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {}); };
  const looks = async what => { const s = await p.evaluate(() => ({ h: [...document.querySelectorAll('#page h1')].filter(x => x.checkVisibility()).length, w: document.documentElement.scrollWidth, odd: document.querySelector('#page').innerText.match(/.{0,30}(undefined|NaN|\[object|\bnull\b).{0,20}/)?.[0] || '' }));
    if (s.h !== 1 || s.w > width || s.odd) ok(false, `${at}: ${what} has one heading, fits and reads`, JSON.stringify(s)); if (SHOTS) await p.screenshot({ path: `${SHOTS}/${what.replace(/\W+/g, '-')}-${who}-${width}.png`, fullPage: true }); };
  // What the database turned down since the last time this was asked, unless it was meant to.
  const clean = what => { const no = net.refused.splice(0); ok(!no.length && !errs.length, `${at}: ${what}, and nothing was refused`, [...no, ...errs.splice(0)].join(' | ')); };
  await p.goto(`${base}app/#/overview`); await p.waitForSelector('#page h1', { state: 'visible', timeout: 20000 });
  return { who, c, p, net, at, text, go, reload, until, yes, looks, clean, errs, close: () => c.close() };
}

// What a factory writes down first, by the owner: its machines, material, a part, a person, a customer and a drawing.
async function setUp(x, db, id) {
  const { p, go, until, yes, looks, clean } = x;
  // The machine that sends nothing, and the arm that does.
  await go('#/readers/register', '#rgStart'); await p.click('#rgStart'); await until(/Cell 3/, 'the arm is in the register');
  await p.locator('summary', { hasText: 'sends no readings yet' }).click(); await p.fill('#rgNew [name=name]', 'Mill 1'); await p.selectOption('#rgNew [name=kind]', 'cnc'); await p.click('#rgNew [type=submit]'); await until(/Mill 1/, 'so is the CNC machine'); await looks('register'); clean('the register is started');
  // Who it is bought from, approved with a reason, what it rests on and an end.
  await go('#/stock/suppliers', '#stSup'); await p.fill('#stSup [name=name]', 'Example Steel'); await p.click('#stSup [type=submit]'); await p.waitForSelector('#spSay'); await p.fill('#spSay [name=why]', 'Good deliveries'); await p.fill('#spSay [name=evidence]', 'Certificates seen'); await p.click('#spSay [type=submit]'); await until(/You can order from them until/, 'a supplier is approved'); await looks('a supplier');
  // Material, asked for, approved, ordered, written down when it comes, and checked.
  await go('#/stock/new', '#stItem'); await p.fill('#stItem [name=name]', 'Bar 40'); await p.fill('#stItem [name=unit]', 'm'); await p.fill('#stItem [name=cost]', '6'); await p.fill('#stItem [name=supplier]', 'Example Steel'); await p.click('#stItem [type=submit]'); await until(/Bar 40/, 'the material is kept');
  const [item] = await db.json(`select json_agg(id) from monitor_records where site_id = '${id}' and kind = 'item'`); await go(`#/stock/item/${item}`, '#stCount'); await p.fill('#stCount [name=qty]', '2'); await p.click('#stCount [type=submit]'); await until(/2 m/, 'and counted');
  await p.fill('#stAsk [name=qty]', '60'); await p.click('#stAsk [type=submit]'); await p.waitForTimeout(500);
  await go('#/stock/buying', 'a[href^="#/stock/quotes/"]'); await p.locator('a[href^="#/stock/quotes/"]').first().click(); await p.waitForSelector('#qtNew'); const inMonth = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  await p.fill('#qtNew [name=supplier]', 'Example Steel'); await p.fill('#qtNew [name=each]', '5.5'); await p.fill('#qtNew [name=delivery]', '12'); await p.fill('#qtNew [name=until]', inMonth); await p.click('#qtNew [type=submit]'); await until(/is the cheapest that can be compared, at €342\.00/, 'a quote is typed in and compared'); await looks('quotes'); await p.click('#qtPick [type=submit]'); await until(/Chosen from 1 quote/, 'and chosen'); clean('quoted');
  await p.locator('[data-approve]').first().click(); await p.waitForSelector('dialog[open]'); if (SHOTS) await p.screenshot({ path: `${SHOTS}/approve.png` });
  await p.locator('dialog[open] button', { hasText: /^Approve/ }).first().click(); await p.click('[data-ordered] [type=submit]'); await p.waitForSelector('[data-came]');
  // Ten more, with a reason: a second version, as the database keeps it.
  await p.locator('summary', { hasText: 'Change the order' }).click(); await p.fill('[data-change] [name=qty]', '64'); await p.fill('[data-change] [name=changed]', 'A bigger job'); await p.click('[data-change] [type=submit]'); await until(/Version 2: see what changed/, 'changed openly, it is a second version');
  await p.fill('[data-came] [name=batch]', 'Lot 7'); await p.click('[data-came] [type=submit]'); await p.waitForSelector('[data-check]'); await go(`#/stock/item/${item}`, '#stCount'); await until(/64 m came and waits for a check/, 'what came waits'); ok(/^2 m/.test(await p.locator('#page .plead').innerText()), `${x.at}: and is not stock`);
  await go('#/stock/goods', '[data-check]'); await p.fill('[data-check] [name=good]', '60'); await p.fill('[data-check] [name=saw]', 'Measured'); await p.fill('[data-check] [name=why]', 'Four are bent'); await p.click('[data-check] [type=submit]'); await until(/4 m of Bar 40.*The other 60 m went into stock/, 'sixty pass and four are set aside');
  await p.fill('[data-settle] [name=why]', 'Bent'); await p.click('[data-settle] [type=submit]'); await until(/4 m sent back/, 'and sent back'); await looks('goods in');

  await go(`#/stock/item/${item}`, '#stCount'); await until(/62 m/, 'the sixty that passed make 62'); await looks('stock item'); clean('bought and received');
  // The part: the CNC machine first if it can be a station, then the arm.
  await go('#/flow/parts', '#flAdd'); await p.click('#flAdd'); await p.fill('#flPart [name=name]', 'Bracket'); await p.click('[data-more=route]').catch(() => {});
  await p.selectOption('[data-step="0"] [name=station]', { label: 'Mill 1' }); await p.fill('[data-step="0"] [name=minutes]', '3'); await p.click('[data-more=route]'); await p.selectOption('[data-step="1"] [name=station]', { label: ARM }); await p.fill('[data-step="1"] [name=minutes]', '1');
  await p.click('[data-more=material]'); await p.selectOption('[data-mat="0"] [name=item]', { label: 'Bar 40 (m)' }).catch(() => p.selectOption('[data-mat="0"] [name=item]', { index: 1 })); await p.fill('[data-mat="0"] [name=qty]', '0.5');
  await p.click('#flPart [type=submit]'); await until(/Bracket.*Mill 1 3 min.*Cell 3/, 'the part is kept with its route through both machines, and its material'); await looks('part'); clean('the part');
  // A person who can run it, and a customer.
  await go('#/people', '.phacts [data-open=person]'); await p.click('.phacts [data-open=person]'); await p.fill('form[data-form=person] [name=name]', 'Tess'); for (const i of await p.locator('form[data-form=person] input[type=checkbox][value="run"], form[data-form=person] [name*=run]').all()) await i.check(); await p.click('form[data-form=person] [type=submit]'); await until(/Tess/, 'a person is listed'); await looks('people');
  await go('#/customers/new', '#cuNew'); await p.fill('#cuNew [name=name]', 'Example Pumps'); await p.click('#cuNew [type=submit]'); await until(/Nothing is open for them/, 'the customer is kept'); clean('people and customers');
  // A drawing, approved.
  await go('#/orders/drawings', '.od-tabs'); await p.locator('#page a', { hasText: 'Add a drawing' }).first().click(); await p.waitForSelector('#drForm'); await p.fill('[name=number]', 'BR-1'); await p.fill('[name=rev]', 'A'); await p.fill('[name=name]', 'Bracket'); await p.click('#drForm [type=submit]');
  await p.click('[data-drmove=review]'); await p.click('[data-drmove=approved]'); await yes(); await until(/Approved/, 'the drawing is approved'); await looks('drawing'); clean('the drawing');
  return item;
}
// From a request to a sent order. version: of the plan it will be released in.
async function sell(x, db, id, version = 1) {
  const { p, go, until, yes, looks, clean } = x;
  // A quote, approved, sent and accepted.
  await go('#/orders/quotes/new', '#quForm'); await p.fill('[name=customer]', 'Example Pumps'); await p.fill('[name=name]', 'Bracket'); await p.locator('[name=name]').blur(); await p.fill('[name=qty]', '40'); await p.fill('[name=delivery]', day(20)); await p.fill('[name=valid]', day(20)); await p.click('#quDraft'); await p.waitForTimeout(400);
  for (const i of await p.locator('[data-f=cents]').all()) if (!await i.inputValue()) await i.fill('10.10'); for (const i of await p.locator('[data-f=source]').all()) if (!await i.inputValue()) await i.fill('Typed for the check'); await p.fill('[name=each]', '40.05'); await looks('quote form'); await p.click('#quForm [type=submit]');
  for (const to of ['awaiting', 'approved', 'sent']) { await p.click(`[data-qumove=${to}]`); await yes(); await p.waitForTimeout(400); }
  await p.waitForSelector('#quAccept'); await looks('quote sent'); await p.click('#quAccept [type=submit]'); await yes(); await until(/Accepted/, 'the quote is accepted'); clean('the quote');
  const job = ((await db.json(`select settings->'jobs' from monitor_sites where id = '${id}'`)) || []).find(j => !j.finished && !j.sent); ok(job?.qty === 40 && !/4005/.test(JSON.stringify(job)), 'the order is made from it, with no price in it', JSON.stringify(job));
  // The plan, released, and the work reported.
  if (version === 1) await instruction(x);
  await go('#/orders/plan', '#plRelease'); await looks('plan'); await p.click('#plRelease'); await yes(); await until(new RegExp(`Version ${version}`), `version ${version} of the plan is released`); clean('the plan');
  const report = async (step, what, good, scrap) => { const k = `${job.id}|${step}`; await p.click(`[data-sw=${what}][data-swat="${k}"]`); if (what === 'count') { await p.fill('#swForm [name=good]', String(good)); await p.fill('#swForm [name=scrap]', String(scrap)); await p.click('#swForm [type=submit]'); await p.waitForSelector('#swForm', { state: 'detached' }); } await p.waitForTimeout(350); };
  await go('#/orders/work', '.sw-row'); await report(1, 'start'); await report(1, 'count', 42, 1); await report(2, 'start'); await report(2, 'count', 20, 1); await until(/42 good/, 'the counts at both machines are kept'); ok(!/by itself since/.test(await x.text()), `${x.at}: what people reported is not called the cell's own count`); await looks('work'); clean('work reported');
  await p.click(`[data-sw=hours][data-swat="${job.id}|1"]`); await p.fill('#swForm [name=hours]', '2.5'); await p.click('#swForm [type=submit]'); await until(/2\.5 hours of people.s time/, 'the hours people put into a step are kept'); ok(await db.sql(`select hours from monitor_step_reports where job = '${job.id}' and step = 1 order by n desc limit 1`) === '2.50', `${x.at}: and the database has them`); clean('the hours');
  // A failed check holds the order, and nothing but a stop can be reported until it is cleared.
  await go(`#/quality/order/${job.id}`, '#page h1'); await p.locator('summary', { hasText: 'Add a check by hand' }).click(); await p.fill('#qlAdd [name=batch]', 'Lot 7'); await p.fill('#qlAdd [name=good]', '18'); await p.fill('#qlAdd [name=scrap]', '2'); await p.fill('#qlAdd [name=why]', 'Burrs'); await p.click('#qlAdd button[type=submit]'); await p.waitForTimeout(500);
  await p.locator('summary', { hasText: 'Put on hold' }).first().click(); await p.locator('[data-hold] [name=why]').first().fill('Burrs on the last tray'); await p.locator('[data-hold] button').first().click(); await p.waitForSelector('.ql-hold'); await looks('on hold'); clean('the check and the hold');
  await go('#/orders/work', '.sw-row'); ok(!await p.locator(`[data-sw=count][data-swat^="${job.id}|"]`).count(), `${x.at}: held, no count can be reported`);
  await go(`#/quality/order/${job.id}`, '.ql-hold'); await p.fill('.ql-hold [name=why]', 'Deburred'); await p.fill('.ql-hold [name=evidence]', 'All 20 looked at'); await p.click('.ql-hold [data-clear] button'); await p.waitForSelector('.ql-hold', { state: 'detached' }); clean('the hold is cleared');
  await go('#/orders/work', '.sw-row');
  // A slow answer to one step must not close the form open at the next, or drop what is typed in it.
  const slow = async r => { await new Promise(done => setTimeout(done, 1200)); await r.fallback(); }; await p.route('**/rpc/monitor_report_step', slow);
  await p.click(`[data-sw=done][data-swat="${job.id}|1"]`); await p.click(`[data-sw=count][data-swat="${job.id}|2"]`); await p.fill('#swForm [name=good]', '39'); await p.waitForTimeout(2200);
  ok(await p.inputValue('#swForm [name=good]', { timeout: 500 }).catch(() => '') === '39', `${x.at}: a slow save leaves the next form open with what was typed`); await p.unroute('**/rpc/monitor_report_step', slow); if (await p.locator('#swForm').count()) await p.click('#swCancel');
  // Its instruction has a check, so finishing it waits for one. The report names the revision it was worked to.
  await p.click(`[data-sw=pass][data-swat="${job.id}|1"]`); await p.fill('#swForm input', '40.5'); await p.click('#swForm [type=submit]'); await p.waitForFunction(() => /outside its limits/.test(document.querySelector('#msg')?.textContent || '')); x.net.refused.length = 0; await p.fill('#swForm input', '40'); await p.click('#swForm [type=submit]'); await p.waitForSelector('#swForm', { state: 'detached' });
  ok((await db.json(`select to_jsonb(array_agg(what || ':' || state || ':' || coalesce(method, '-') order by n)) from monitor_step_reports where job = '${job.id}' and step = 1`)).slice(-2).join().replace(/[^,:]+\.1\.1/g, 'm') === 'done:checking:m,pass:done:m', `${x.at}: a step with a check is finished only once it has passed, under its revision`, await db.sql(`select string_agg(what || ':' || state || ':' || coalesce(method, '-'), ' ') from monitor_step_reports where job = '${job.id}'`));
  await report(2, 'count', 40, 2); await report(2, 'done'); await p.waitForTimeout(300); clean('the steps are finished');
  // Every page that says how it stands says the same, and the plan still has it until it is sent.
  await go('#/orders', '#page h1'); await until(/40 reported by/, 'Orders says it is made, as reported'); await go('#/business', '#page h1'); ok(!/Brackets? (is|will be) late/.test(await x.text()), `${x.at}: no page calls it late`);
  // Finished, sent, and its record.
  await go(`#/job/${job.id}`, '.jb-stages'); await until(/40 of 40 made, as reported at its last step/, 'its record counts what was reported'); await looks('job'); await p.click('.phead [data-odact=finish]'); await p.click('.phead [data-odact=send]'); await closed(x, 'finished and sent, it is Closed'); ok((await db.json(`select settings->'jobs' from monitor_sites where id = '${id}'`))?.some(j => j.id === job.id && j.sent?.by === x.who && j.finished?.good === 40), `${x.at}: and the database has it as sent, by them, with what was reported`); clean('sent');
  return job;
}

// The stage an order is at. Every stage's name is on its page, so reading the page for "Closed" says nothing.
const closed = (x, what) => x.p.waitForFunction(() => document.querySelector('.jb-stages [aria-current=step]')?.textContent === 'Closed').then(() => ok(true, `${x.at}: ${what}`), async () => ok(false, `${x.at}: ${what}`, (await x.text()).slice(0, 300)));

// Everything kept is still there after the page is read again from nothing.
async function again(x, job, item) {
  await x.go(`#/job/${job.id}`, '.jb-stages'); await x.reload('.jb-stages'); await closed(x, 'after a reload the order is still Closed');
  for (const [hash, re, what] of [[`#/stock/item/${item}`, /62 m/, 'the stock'], ['#/flow/parts', /Bracket.*Mill 1 3 min/, 'the part'], ['#/people', /Tess/, 'the person'], ['#/customers', /Example Pumps/, 'the customer'], ['#/orders/drawings', /BR-1/, 'the drawing'], ['#/orders/quotes', /Accepted/, 'the quote'], ['#/quality', /Burrs/, 'the check'], ['#/readers/register', /Mill 1/, 'the register']]) { await x.go(hash); await x.until(re, `and ${what}`); }
  x.clean('read again');
}

// The job's money, by the owner: a budget started from its quote, a yes, a change, the supplier's invoice beside what came, and the customer's. Every sum
// is done here again by hand, from what the database keeps.
async function money(x, db, id, job) {
  const { p, go, until, yes, looks, clean } = x, two = v => `€${v.toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, body = (kind, rid) => db.json(`select body from monitor_records where site_id = '${id}' and kind = '${kind}' and id like '${rid}'`);
  const lines = (await db.json(`select body->'lines' from monitor_quote_versions where site_id = '${id}' and quote = '${job.quote.id}' order by version desc limit 1`)), quoted = lines.reduce((n, l) => n + l.cents, 0);
  await go(`#/profit/budgets/job.${job.id}`, '#bgForm'); await until(/The amounts start from quote/, 'a budget starts from the quote'); await p.click('#bgForm [type=submit]'); await p.waitForSelector('#bgYes'); await looks('budget draft'); await p.click('#bgYes'); await yes(); await p.waitForSelector('#bgAsk');
  let b = await body('budget', `job.${job.id}`); ok(b.state === 'approved' && b.n === 1 && b.lines.reduce((n, l) => n + l.cents, 0) === quoted && b.approvedBy === x.who && b.madeBy === x.who, `${x.at}: the budget is the quote's costs to the cent, and says who approved it`, JSON.stringify([b, quoted]));
  await p.click('#bgAsk'); await p.fill('#bgForm [name=material]', '200'); await p.fill('#bgForm [name=why]', 'A dearer bar'); await p.click('#bgForm [type=submit]'); await p.waitForSelector('#bgYes'); ok((await body('budget', `job.${job.id}`)).lines.reduce((n, l) => n + l.cents, 0) === quoted, `${x.at}: until the change has its yes the first budget holds`); await p.click('#bgYes'); await yes(); await p.waitForSelector('#bgAsk');
  b = await body('budget', `job.${job.id}`); ok(b.n === 2 && b.lines.find(l => l.kind === 'material').cents === 20000 && b.versions.length === 1 && b.versions[0].lines.reduce((n, l) => n + l.cents, 0) === quoted, `${x.at}: then it is version 2, and version 1 is kept as it was`, JSON.stringify(b)); await looks('budget'); clean('the budget');
  // 64 m ordered at €5.50 with €12.00 delivery is €364.00. 60 m passed its check: €342.00.
  const [po] = await db.json(`select json_agg(id) from monitor_records where site_id = '${id}' and kind = 'purchase'`); await go(`#/profit/invoices/new.order.${po}`, '#ivForm'); ok(await p.inputValue('#ivForm [name=party]') === 'Example Steel', `${x.at}: an invoice for an order has its supplier`); await p.fill('#ivForm [name=number]', 'S-1'); await p.fill('#ivForm [name=date]', day(0)); await p.fill('#ivForm [name=net]', '364'); await p.click('#ivForm [type=submit]');
  await until(/€22\.00 more was billed than has come.*Ordered €364\.00, came €342\.00, billed €364\.00/, 'what was billed and not come is the four metres sent back'); await looks('invoices'); await p.fill('[data-accept] [name=why]', 'A credit note is coming'); await p.click('[data-accept] button'); await until(/Differences that were accepted \(1\)/, 'accepted with a reason, it is kept'); ok((await body('invoice', '%')).whyBy === x.who, `${x.at}: with who accepted it`);
  await go(`#/profit/invoices/new.job.${job.id}`, '#ivForm'); ok(await p.inputValue('#ivForm [name=way]') === 'out' && await p.inputValue('#ivForm [name=party]') === 'Example Pumps', `${x.at}: an invoice for a job is to its customer`); await p.fill('#ivForm [name=number]', '1001'); await p.fill('#ivForm [name=date]', day(0)); await p.fill('#ivForm [name=net]', '1602'); await p.click('#ivForm [type=submit]'); await until(/1001/, 'and is kept'); clean('the invoices');
  await go(`#/job/${job.id}/costs`, '.jb-margin'); await until(/Where each comes from/, 'the costs of the job open'); const t = await x.text(), rows = await p.$$eval('#page table', l => [...l[0].rows].map(r => [...r.cells].map(c => c.innerText.trim())));
  const col = k => rows[0].indexOf(k), at = (r, k) => rows.find(v => v[0] === r)?.[col(k)]; ok(at('All costs', 'Quoted') === two(quoted / 100) && at('Material', 'Budget') === '€200.00', `${x.at}: the quote and the budget stand side by side`, JSON.stringify(rows)); ok(/€1,602\.00 of its €1,602\.00 price is invoiced/.test(t), `${x.at}: and its price is invoiced`, t); await looks('job costs');
  // 40 good and 2 scrap at the last step, half a metre of bar each. Labour is the hours typed, at the rate for an hour.
  // 40 good, at half a metre of bar each and €6.00 a metre: €120.00. Hours typed: 2.5, at the rate an hour the page names, and none at step 2, so at least that.
  const how = (await (async () => { await go(`#/profit/order/${job.id}`); await until(/How it is worked out/, 'Profit says how each cost is worked out'); return x.text(); })()), rate = +(how.match(/2\.5 h typed at its steps × €([\d.]+) an hour/) || [])[1]; ok(at('Material', 'Actual') === '€120.00' && rate > 0 && at('Labour', 'Actual') === `At least ${two(2.5 * rate)}`, `${x.at}: what it took in material and hours is the sum by hand`, JSON.stringify([rows, rate, how])); ok(!/^€/.test(at('All costs', 'Actual')), `${x.at}: and with machine costs not entered, the whole is not called known`, at('All costs', 'Actual'));
  if (process.env.SAY) console.log(JSON.stringify(rows)); clean('the costs of the job');
  for (const re of [/budget/i, /invoice/i]) ok(!/€|\d{3,}\.\d\d/.test(await db.sql(`select coalesce(string_agg(what, ' | '), '') from monitor_activity where site_id = '${id}' and what ~* '${re.source}'`)), `${x.at}: the activity log, which everyone reads, names no amount of a ${re.source}`);
}
// A technician reports work and holds it, and is turned down, in words, for what is not theirs.
async function technician(x, db, id, item) {
  const { p, go, until, clean, net } = x;
  await go(`#/stock/item/${item}`, '#stUsed'); const had = +(await x.text()).match(/(\d+) m in stock/)[1]; await p.fill('#stUsed [name=qty]', '2'); await p.click('#stUsed [type=submit]'); await until(new RegExp(`${had - 2} m in stock`), 'records what was used'); clean('stock');
  if (x.p.viewportSize().width === 1440) await handover(x, db, id);
  await go('#/orders/quotes'); ok(!/40\.05|1,602/.test(await x.text()), `${x.at}: sees no price`, await x.text()); await until(/only an owner or a manager/, 'and is told who can'); net.refused.splice(0); clean('quotes');
  for (const [fn, body] of [['monitor_save_record', { p_site: id, p_kind: 'cost', p_id: 'c1', p_body: { month: '2026-12' }, p_rev: 0 }], ['monitor_export_site', { p_site: id }]]) { const r = await db.ask(x.who, fn, body); ok(r.status === 403, `${x.at}: ${fn} is refused by the database`, r.body); }
  for (const [kind, rid, body] of [['budget', 'month.2027-01', { about: 'month', ref: '2027-01', n: 1, state: 'draft', lines: [{ kind: 'rent', cents: 100 }] }], ['invoice', 'iv1', { way: 'in', number: '1', party: 'X', date: '2026-12-01', net: 100, cur: 'EUR' }]]) { const r = await db.ask(x.who, 'monitor_save_record', { p_site: id, p_kind: kind, p_id: rid, p_body: body, p_rev: 0 }); ok(r.status === 403, `${x.at}: saving a ${kind} is refused by the database`, r.body); }
  const all = (await db.ask(x.who, 'monitor_read_records', { p_site: id, p_kinds: null })).body; ok(!/"(budget|invoice)"/.test(all) && !/A credit note is coming|S-1/.test(all), `${x.at}: and the database sends them no budget and no invoice`);
  await go('#/profit/budgets'); ok(/An owner or a manager of this site sees prices and costs/.test(await x.text()) && !await p.locator('#page table, #page form').count(), `${x.at}: Budgets says who sees them`);
  net.refused.length = 0;
}
// The instruction a step is worked to: written, sent, and approved by whoever may.
async function instruction({ p, go, until, yes, looks, clean }) {
  await go('#/orders/instructions', '.me-table'); await p.locator('.me-table a').first().click(); await p.waitForSelector('#meEdit'); await p.click('#meEdit'); await p.fill('#meForm [name=title]', 'Mill the slot'); await p.fill('#meForm [name=lines]', 'Load it against the stop.\nMill the slot.');
  await p.click('#meMore'); await p.fill('.me-check [name=what]', 'Slot width'); await p.fill('.me-check [name=unit]', 'mm'); await p.fill('.me-check [name=low]', '39.9'); await p.fill('.me-check [name=high]', '40.1'); await p.click('#meForm [type=submit]');
  await p.click('[data-memove=review]'); await p.click('[data-memove=approved]'); await yes(); await until(/Work to revision 1\./, 'an instruction is written, sent and approved'); await looks('instruction'); clean('the instruction');
}
// One shift signs over and the next takes over, both as the database keeps it.
async function handover({ p, go, until, looks, clean }, db, id) {
  await go('#/handover', '[data-ho=give]'); await p.fill('[data-ho=give] [name=who]', 'Ann'); await p.fill('[data-ho=give] [name=note]', 'Coolant is low'); await p.click('[data-ho=give] [type=submit]'); await p.waitForSelector('[data-ho=take]'); await looks('handover given');
  await p.fill('[data-ho=take] [name=who]', 'Ben'); await p.click('[data-ho=take] [type=submit]'); await until(/Taken over by Ben/, 'a handover is signed by both'); await looks('handover taken'); clean('the handover');
  const h = await db.json(`select body from monitor_records where site_id = '${id}' and kind = 'handover'`); ok(h?.state === 'taken' && h.giver === 'Ann' && h.taker === 'Ben' && Array.isArray(h.open), 'the database keeps both names and what was open', JSON.stringify(h));
}
// A viewer reads every page and changes nothing.
async function viewer(x, db, id, item, job) {
  await x.go(`#/job/${job.id}`, '.jb-stages'); await x.until(/40 of 40 made, as reported at its last step/, 'the first order still has its count after a second plan'); await x.go('#/quality'); await x.until(/18 of 20 checked, of 40 made.*18 of 20 checked, of 40 made/, 'and on Quality'); await x.go('#/tasks'); ok(!/could not be checked/.test(await x.text()), `${x.at}: the inbox blames no fault for what the role may not see`);
  for (const h of ['stock', `stock/item/${item}`, 'people', 'customers', 'orders', 'orders/quotes', 'orders/plan', 'orders/work', 'orders/instructions', 'handover', 'orders/drawings', 'quality', 'flow/parts', 'readers/register', 'profit', 'approvals', 'tasks']) { await x.go(`#/${h}`); await x.looks(`viewer ${h}`); if (/work|instructions|handover/.test(h)) { await x.p.waitForTimeout(300); ok(!await x.p.locator('[data-sw], #meEdit, [data-ho]').count(), `${x.at}: ${h} offers no change`); } }
  
  x.net.refused = x.net.refused.filter(t => !/^rpc\/monitor_list_quotes/.test(t)); x.clean('every page opens');
  const r = await db.ask(x.who, 'monitor_save_record', { p_site: id, p_kind: 'item', p_id: 'nope', p_body: { name: 'x' }, p_rev: 0 }); ok(r.status === 403, `${x.at}: saving is refused by the database`, r.body); x.net.refused.length = 0;
}

// Two people with the same page open: the second save is refused with the first one's name, and what they typed is still there. Then the line drops.
async function together(b, db, base) {
  const id = await db.site({ name: 'Two people' }, 'ann'); await db.add(id, 'bo', 'manager');
  const ask = (who, kind, rid, body, rev = 0) => db.ask(who, 'monitor_save_record', { p_site: id, p_kind: kind, p_id: rid, p_body: body, p_rev: rev }); await ask('ann', 'item', 'bar', { name: 'Bar 20', unit: 'm', kind: 'material' });
  const [a, c] = await Promise.all([open(b, db, base, 'ann'), open(b, db, base, 'bo')]);
  await Promise.all([a, c].map(x => x.go('#/stock/item/bar', '#stItem'))); await a.p.fill('#stItem [name=place]', 'Rack 1'); await a.p.click('#stItem [type=submit]'); await a.p.waitForTimeout(600); a.clean('the first save is kept');
  await c.p.fill('#stItem [name=place]', 'Rack 2'); await c.p.click('#stItem [type=submit]'); await c.p.waitForTimeout(700); const said = await c.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); ok(/ann/.test(said) && /changed|saved/i.test(said), 'the second save is refused, naming who was first', said.slice(-500));
  ok(await c.p.inputValue('#stItem [name=place]') === 'Rack 2', 'and what was typed is still there', await c.p.inputValue('#stItem [name=place]')); ok((await db.json(`select body->'place' from monitor_records where site_id = '${id}' and id = 'bar'`)) === 'Rack 1', 'and the first save stands'); if (SHOTS) await c.p.screenshot({ path: `${SHOTS}/refused.png` });
  c.net.refused.length = 0; c.errs.length = 0;
  // No connection while saving: said so, nothing lost, and the same press works once it is back.
  await a.go('#/customers/new', '#cuNew'); await a.p.fill('#cuNew [name=name]', 'Example Valves'); a.net.down = true; await a.p.click('#cuNew [type=submit]'); await a.p.waitForTimeout(900);
  const off = await a.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')); ok(/connection|not saved|not kept|couldn't|could not/i.test(off), 'a dropped connection is said', off.slice(0, 500)); ok(await a.p.inputValue('#cuNew [name=name]').catch(() => null) === 'Example Valves', 'and what was typed is still there'); if (SHOTS) await a.p.screenshot({ path: `${SHOTS}/offline.png` });
  a.net.down = false; a.errs.length = 0; await a.p.click('#cuNew [type=submit]'); await a.until(/Nothing is open for them/, 'and saving again keeps it once'); ok(+await db.sql(`select count(*) from monitor_records where site_id = '${id}' and kind = 'customer'`) === 1, 'not twice');
  await a.close(); await c.close();
}

// More than one answer's worth: stock right past 1,000 moves, and a site with four years of them still opens.
async function long(b, db, base) {
  const id = await db.site({ name: 'Long lists' }, 'len'), fill = (n, from = 1) => db.sql(`with by_hand as materialized (select set_config('halberd.goods', txid_current()::text, true)) insert into monitor_records (site_id, kind, id, body, who, at) select '${id}', 'stock-move', 'm' || n, jsonb_build_object('item', 'bar', 'qty', 1, 'why', 'received', 'day', '2026-12-01'), 'len', now() - (60000 - n) * interval '1 minute' from by_hand, generate_series(${from}, ${n}) n`), checks = n => db.sql(`insert into monitor_records (site_id, kind, id, body, who, at) select '${id}', 'inspection', 'c' || n, jsonb_build_object('order', 'o' || n % 400, 'part', 'Bracket', 'at', extract(epoch from now())::bigint - n * 60, 'good', 9, 'scrap', 1, 'rework', 0, 'reasons', '[]'::jsonb), 'len', now() - n * interval '1 minute' from generate_series(1, ${n}) n`);
  await db.ask('len', 'monitor_save_record', { p_site: id, p_kind: 'item', p_id: 'bar', p_body: { name: 'Bar 20', unit: 'm', kind: 'material' }, p_rev: 0 });
  await db.ask('len', 'monitor_save_record', { p_site: id, p_kind: 'stock-move', p_id: 'start', p_body: { item: 'bar', qty: 0, why: 'count', day: '2026-01-01' }, p_rev: 0 }); await db.sql(`update monitor_records set at = now() - interval '200 days' where site_id = '${id}' and id = 'start'`);
  await fill(1500); const x = await open(b, db, base, 'len'); await x.go('#/stock/item/bar', '#stCount'); await x.until(/1,500 m/, '1,500 moves are all counted');
  await fill(50000, 1501); const t = Date.now(); await x.reload('#stCount'); await x.until(/50,000 m/, '50,000 moves are all counted'); const s = (Date.now() - t) / 1000; ok(s < 12, `a site with 50,000 moves opens in time (${s.toFixed(1)} s here)`); await x.looks('long list');
  await checks(50000); for (const [h, re] of [['#/quality', /1,125 of 1,250/], ['#/quality/trace', /./], ['#/tasks', /./], ['#/overview', /./]]) { const u = Date.now(); await x.go(h); await x.reload(); await x.until(re, `${h} reads 50,000 checks too`); const v = (Date.now() - u) / 1000; ok(v < 12, `${h} opens in time with them (${v.toFixed(1)} s here)`); await x.looks(`long ${h}`); } x.clean('the long lists'); await x.close();
}

// A site with nothing in it: every page opens, fits and says something.
async function empty(b, db, base, width) {
  const x = await open(b, db, base, 'eve', width);
  for (const h of PAGES) { await x.go(`#/${h}`); await x.looks(`empty ${h}`); } x.clean('every page of an empty site opens'); await x.close();
}

// The same from the page: an owner downloads the copy, then deletes the site by typing its name. More files than one question brings, some long.
async function siteData(b, db, base) {
  const name = "Kay's Works", id = await db.site({ name }, 'kay'), put = (k, n, len) => db.sql(`insert into monitor_uploads (site_id, kind, name, body, bytes) select '${id}', 'event', '${k}' || g, jsonb_build_object('n', g, 'text', repeat('ü', ${len})), ${len} from generate_series(1, ${n}) g`); await put('a', 130, 30000); await put('b', 1500, 20);
  await db.add(id, 'lou', 'manager'); const l = await open(b, db, base, 'lou', 390); await l.go('#/site-data', '#page h1'); await l.until(/Only an owner can copy or delete/, 'a manager is told who can'); await l.close();
  const { p, go, until, looks, clean, net, close } = await open(b, db, base, 'kay'); await go('#/site-data', '#sdCopy'); await until(/2 people.*1,630 files of readings/, 'what the site holds'); await looks('site data');
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 40000 }), p.click('#sdCopy')]), copy = JSON.parse(require('fs').readFileSync(await d.path(), 'utf8')), ids = await db.json(`select json_agg(id order by id) from monitor_uploads where site_id = '${id}'`);
  ok(JSON.stringify(copy.files.map(f => f.id)) === JSON.stringify(ids) && copy.files[0].body.text.length === 30000, 'the downloaded copy has every file, in order', `${copy.files.length} of ${ids.length}`); ok(copy.site.name === name && copy.members.length === 2 && !/token_sha256/.test(JSON.stringify(copy)), 'the site and its people, and no token'); clean('the copy');
  const del = async n => { await p.fill('#sdDelete [name=name]', n); await p.click('#sdDelete [type=submit]'); }, there = async () => +await db.sql(`select count(*) from monitor_sites where id = '${id}'`);
  await until(/The copy is made/, 'says the copy is made'); await p.waitForTimeout(500); await del('Kays Works'); await until(/Type the name exactly/, 'a wrong name is asked about'); await db.ask('lou', 'monitor_log_activity', { p_site: id, p_what: 'Looked in' }); await del(name); await until(/Someone has changed the site/, 'a change by someone else stops it'); ok(await there() === 1, 'and the site is there');
  await put('c', 3, 5); await del(name); await until(/Welcome to Halberd/, 'then it is deleted, though readings arrived'); ok(await there() === 0 && +await db.sql(`select count(*) from monitor_uploads where site_id = '${id}'`) === 0, 'and nothing is left'); ok(+await db.sql(`select count(*) from auth.users where id = '${db.people.lou.id}'`) === 1, 'the accounts stay'); 
  // A list the page was still reading in the background as the site went is told there is no such site. Only that is let through.
  net.refused = net.refused.filter(t => !/^rpc\/monitor_(?:list|read)_\w+: .*no such site/.test(t)); clean('deleting'); net.refused.length = 0; await close();
}

// Who is on a site, by its owner: two people join with codes, a role is changed, an owner hands over, and someone removed can no longer read anything.
async function team(b, db, base) {
  const id = await db.site({ name: 'Team site' }, 'olga'), role = who => db.sql(`select role || coalesce(' ' || approve_limit, '') from monitor_site_members where site_id = '${id}' and user_id = '${db.people[who].id}'`);
  const o = await open(b, db, base, 'olga'), { p, go, until, yes, looks, clean } = o, pick = async who => { await p.click(`[aria-label="Change ${who}"]`); await p.waitForSelector('#tmEdit'); };
  const code = async r => { await p.selectOption('#tmInvite [name=role]', r); const was = await p.locator('#tmCode').textContent({ timeout: 100 }).catch(() => ''); await p.click('#tmInvite [type=submit]'); await p.waitForFunction(x => (document.querySelector('#tmCode')?.textContent || x) !== x, was); return p.locator('#tmCode').innerText(); };
  const use = async (x, c) => { await x.go('#/team/join', '#tmJoin'); await x.p.fill('#tmJoin [name=code]', c); await x.p.click('#tmJoin [type=submit]'); };
  await go('#/team', '#tmInvite'); await until(/You are the only owner\. One person is on this site/, 'starts alone'); const one = await code('technician'), two = await code('viewer'); await looks('team codes'); clean('two codes are made');
  ok(!(await db.sql(`select string_agg(i::text, ' ') from monitor_invites i where site_id = '${id}'`)).includes(one.replace(/-/g, '')), 'the database keeps neither code');
  const r = await open(b, db, base, 'ray', 390); await r.until(/Join with a code/, 'someone with no site is offered a way in'); await use(r, one.toLowerCase().replace(/-/g, '')); await r.until(/You are a technician\. Two people are on this site/, 'joins with the code, typed plainly'); await r.looks('team joined'); r.clean('joining');
  const s = await open(b, db, base, 'sue'); await use(s, one); await s.until(/That code does not work/, 'a used code opens nothing'); s.net.refused.length = 0; ok(await role('sue') === '', 'and nobody was added'); await use(s, two); await s.until(/You are a viewer/, 'the second code works'); s.clean('joining');
  await go('#/overview'); await go('#/team', '#tmInvite'); await until(/Three people.*No code is waiting/, 'sees both of them, and no code left'); await pick('ray'); await p.selectOption('#tmEdit [name=role]', 'manager'); await p.fill('#tmEdit [name=limit]', '500'); await p.click('#tmEdit [type=submit]'); await until(/Manager, approves up to €500/, 'makes one a manager with a limit'); ok(await role('ray') === 'manager 500', 'and the database has it', await role('ray'));
  await r.reload(); await r.until(/You are a manager/, 'their page says so'); ok(!await r.p.locator('#tmInvite').count(), 'and offers them no codes to make'); for (const [fn, body] of [['monitor_create_invite', { p_site: id, p_role: 'owner' }], ['monitor_set_role', { p_site: id, p_user: db.people.ray.id, p_role: 'owner' }], ['monitor_remove_member', { p_site: id, p_user: db.people.sue.id }]]) { const a = await db.ask('ray', fn, body); ok(a.status === 403, `a manager asking by hand for ${fn} is refused`, a.body); }
  await pick('sue'); await p.click('#tmRemove'); await yes(); await until(/Two people are on this site/, 'removes the other'); clean('changes and a removal'); ok(await role('sue') === '', 'and they are off it'); await s.reload(); await s.until(/Welcome to Halberd/, 'whose page then shows no site'); ok(JSON.parse((await db.ask('sue', 'monitor_list_members', { p_site: id })).body).message === 'no such site', 'and who can read nothing of it');
  await pick('ray'); await p.selectOption('#tmEdit [name=role]', 'owner'); await p.click('#tmEdit [type=submit]'); await yes(); await until(/You are an owner/, 'makes another owner'); await p.click('#tmLeave'); await yes(); await until(/Welcome to Halberd/, 'and may then leave'); clean('handing over'); await r.reload(); await r.until(/You are the only owner\. One person/, 'who is the only one left'); ok(!await r.p.locator('#tmLeave').count() && /cannot leave/.test((await db.ask('ray', 'monitor_remove_member', { p_site: id, p_user: db.people.ray.id })).body), 'and can not leave it with nobody'); r.net.refused.length = 0;
  const log = await db.sql(`select string_agg(what, ' | ' order by id) from monitor_activity where site_id = '${id}'`); ok(/Made an invite code for a technician.*Removed a member.*Left the site/.test(log), 'and the activity log tells it', log); await o.close(); await r.close(); await s.close();
}

// A backup of everything is put into an empty database: the same rows, the same rules, and the site's people can carry on in it.
async function restore(db, id) {
  const was = await db.ask('pat', 'monitor_read_records', { p_site: id, p_kinds: null }); let same = false, kept = '', refused = false;
  const r = await db.restored(async ask => {
    same = JSON.stringify(JSON.parse(await ask('pat', `select to_json(public.monitor_read_records('${id}', null))`))) === JSON.stringify(JSON.parse(was.body));
    kept = await ask('pat', `select public.monitor_log_activity('${id}', 'Checked after the restore', 'site'); select json_agg(l) from public.monitor_site_activity('${id}', 20) l`).catch(e => e.message);
    refused = !+(await ask('ann', `select count(*) from public.monitor_sites where id = '${id}'`));
  });
  const tables = Object.entries(r.before).filter(([k]) => /\./.test(k)), rows = tables.reduce((n, [, v]) => n + parseInt(v), 0);
  ok(!r.differs.length && tables.length > 20 && rows > 50000, `a backup put into an empty database brings back every row and rule: ${tables.length} tables, ${rows.toLocaleString('en-IE')} rows, ${r.mb.toFixed(1)} MB, ${r.took[0].toFixed(1)} s to take and ${r.took[1].toFixed(1)} s to put back`, r.differs.join(', '));
  ok(same, 'the restored site answers its owner with the same records'); ok(/after the restore/.test(kept), 'takes new entries', kept); ok(refused, 'and still shows nothing to someone from another site');
}

// The owner takes a copy, then deletes the site: every row kept about it is in the copy, and none is left.
async function leave(db, id) {
  const tables = await db.json(`select json_agg(table_name::text) from information_schema.columns where table_schema = 'public' and column_name = 'site_id'`), rows = async () => Object.fromEntries(await Promise.all(tables.map(async t => [t, +await db.sql(`select count(*) from ${t} where site_id = '${id}'`)])));
  const had = await rows(), out = JSON.parse((await db.ask('pat', 'monitor_export_site', { p_site: id })).body), got = { monitor_records: out.records, monitor_record_log: out.record_log, monitor_work: out.work, monitor_work_log: out.work_log, monitor_quotes: out.quotes, monitor_quote_versions: out.quotes.flatMap(q => q.versions), monitor_quote_events: out.quotes.flatMap(q => q.events), monitor_drawings: out.drawings, monitor_drawing_revisions: out.drawings.flatMap(d => d.revisions || []), monitor_drawing_events: out.drawings.flatMap(d => d.events || (d.revisions || []).flatMap(r => r.events || [])), monitor_plans: out.plans, monitor_reservations: out.reservations, monitor_step_reports: out.step_reports, monitor_machines: out.machines, monitor_machine_log: out.machine_log, monitor_machine_links: out.machines.flatMap(m => m.links), monitor_machine_places: out.machines.flatMap(m => m.places), monitor_activity: out.activity, monitor_site_members: out.members };
  let after = 0, sent = 0; for (;;) { const page = JSON.parse((await db.ask('pat', 'monitor_export_uploads', { p_site: id, p_after: after, p_limit: 500 })).body); if (!page.length) break; sent += page.length; after = page.at(-1).id; } got.monitor_uploads = Array(sent);
  const short = Object.entries(had).filter(([t, n]) => n && (got[t]?.length ?? -1) < n && !(t === 'monitor_activity' && got[t]?.length >= n - 1)); ok(!short.length, 'every row the site keeps is in the copy', short.map(([t, n]) => `${t}: ${got[t]?.length ?? 'left out'} of ${n}`).join(', '));
  const seen = JSON.parse((await db.ask('pat', 'monitor_delete_preview', { p_site: id })).body), no = await db.ask('mo', 'monitor_delete_site', { p_site: id, p_confirm: 'Example Works', p_seen: seen }); ok(no.status === 403, 'a manager can not delete it', no.body);
  const gone = await db.ask('pat', 'monitor_delete_site', { p_site: id, p_confirm: 'Example Works', p_seen: seen }); ok(gone.status < 300, 'the owner can', gone.body); const left = Object.entries(await rows()).filter(([, n]) => n); ok(!left.length, 'and nothing about it is left', JSON.stringify(left));
}

const PAGES = (process.env.PAGES || 'overview business approvals financials profit profit/parts money intelligence reports orders jobs customers customers/new customers/bring orders/quotes orders/quotes/new orders/plan orders/drawings orders/try orders/calendar stock stock/material stock/buying stock/goods stock/suppliers stock/count stock/import team team/join site-data people people/training people/safety quality quality/read quality/trace quality/measure quality/certificates flow flow/parts production maintenance safety shifts fleet map connections readers readers/register factories tasks settings george dashboards').split(' ');

(async () => {
  const t0 = Date.now(), { serve } = await import('../serve.mjs');
  if (!arg('--dir')) { const built = spawnSync(process.execPath, ['tools/build-site.mjs'], { cwd: ROOT, env: { ...process.env, HALBERD_OUT: DIR, HALBERD_KEEPS: '1' }, encoding: 'utf8' }); ok(built.status === 0, 'it builds with records', built.stderr?.slice(-300)); }
  const srv = await serve(0, { dist: path.join(ROOT, DIR), base: '/' }), db = await makeDb(), b = await chromium.launch();
  try {
    for (const who of ['pat', 'mo', 'tess', 'vic', 'ann', 'bo', 'len', 'eve', 'olga', 'ray', 'sue', 'kay', 'lou']) await db.person(who);
    const part = (what, go) => go().catch(e => ok(false, `${what} went to the end`, e.stack.split('\n').filter(l => /Error|real-db|waiting|never/.test(l)).slice(0, 5).join(' ')));
    // Six at once: the factory, told from first record to last, and five that don't depend on it.
    let id; const factory = async () => {
      id = await db.site({ ...await STAGES.settled(), name: 'Example Works' }, 'pat'); await db.add(id, 'mo', 'manager', 100000); await db.add(id, 'tess', 'technician'); await db.add(id, 'vic', 'viewer');
      const x = await open(b, db, srv.url, 'pat'), item = await setUp(x, db, id), job = await sell(x, db, id, 1); await again(x, job, item); await part('money', () => money(x, db, id, job)); await x.close();
      const as = (who, width, go) => part(`${who} ${width}`, async () => { const y = await open(b, db, srv.url, who, width); await go(y, db, id, item, job); await y.close(); });
      await as('mo', 390, (y, d, i) => sell(y, d, i, 2)); await Promise.all([as('pat', 390, (y, d, i, it, j) => again(y, j, it)), as('vic', 1440, viewer), as('vic', 390, viewer)]); await as('tess', 1440, technician); await as('tess', 390, technician);
    };
    await db.site({ name: 'New site' }, 'eve');
    await Promise.all([part('the factory', factory), part('two people', () => together(b, db, srv.url)), part('long lists', () => long(b, db, srv.url)), part('a team', () => team(b, db, srv.url)), part('site data', () => siteData(b, db, srv.url)), part('an empty site', async () => { await empty(b, db, srv.url, 1440); await empty(b, db, srv.url, 390); })]);
    await part('a restore', () => restore(db, id)); await part('leaving', () => leave(db, id));
  } catch (e) { ok(false, 'started', e.stack); }
  await b.close(); await db.drop(); if (!arg('--dir')) for (const d of [DIR, `${DIR}-brand-kit`]) rmSync(path.join(ROOT, d), { recursive: true, force: true });
  console.log(`${bad ? `real database: ${bad} failed` : 'real database: all fine'}, ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(bad ? 1 : 0);
})();
