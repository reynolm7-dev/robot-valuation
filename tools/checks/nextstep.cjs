// The same next step on every page (monitor/nextstep.mjs): a problem goes from the Overview to a recorded repair in six presses
// or fewer without leaving it; the card, the panel, the map, the robot's pages, Today and Tasks word the step the same way; each
// panel has one solid button; Escape steps back and focus returns. usage: node tools/checks/nextstep.cjs http://127.0.0.1:8130/ [2/3]
// 2/3 runs the second third of the named parts, so three can run side by side; without it every part runs.
const { chromium } = require('playwright'); const { STAGES, signIn } = require('./trial-backend.cjs');
const L = process.argv[2] || 'http://127.0.0.1:8130/', SHOP = '20225300417', ISSUE = `${SHOP}:Safety stops`;
let bad = 0, turn = 0; const ok = (c, m, extra = '') => { if (!c) bad++; console.log(`${c ? 'ok' : 'FAIL'}  ${m}${c ? '' : ` ${extra}`}`); };
(async () => {
  const b = await chromium.launch(), all = [];
  const open = async (demo = '1', width = 1440) => { const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, locale: 'en-IE', hasTouch: width < 700 }), p = await c.newPage(); p.errs = []; p.setDefaultTimeout(8000); all.push(p);
    p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.goto(`${L}app/?demo=${demo}#/overview`); await p.waitForSelector('#ovMargin .nyi'); await p.waitForTimeout(300); return p; };
  // A link to one robot opens its record; its panel beside the plan opens from the floor page, so that comes first.
  const go = async (p, h) => { if (/^robots\//.test(h) && !await p.locator('#vpanel').count()) { await go(p, 'robots'); await p.waitForSelector('#vpanel'); await p.evaluate(x => { location.hash = `#/${x}`; }, h); await p.waitForTimeout(400); return; } await p.evaluate(x => { if (location.hash === `#/${x}`) return; document.querySelector('#page h1')?.remove(); location.hash = `#/${x}`; }, h); await p.waitForSelector('#page h1'); await p.waitForTimeout(400); };
  // Buttons and links drawn solid (the accent colour behind them) inside a panel.
  const solid = (p, sel) => p.evaluate(s => { const probe = document.createElement('i'); probe.style.background = 'var(--accent)'; document.body.append(probe); const a = getComputedStyle(probe).backgroundColor; probe.remove();
    return [...document.querySelectorAll(`${s} button, ${s} a, ${s} summary`)].filter(e => e.getClientRects().length && getComputedStyle(e).backgroundColor === a).map(e => e.innerText.trim()); }, sel);
  // A missing element is one FAIL line, and the checks go on.
  const text = async (p, sel) => { try { return (await p.locator(sel).first().innerText({ timeout: 2000 })).trim(); } catch { ok(false, `nothing at ${sel}`); return ''; } };
  const focus = p => p.evaluate(() => { const e = document.activeElement; return `${e.closest('#ovCard') ? 'card ' : e.closest('#ovMargin') ? 'panel ' : ''}${e.id || e.className?.baseVal || e.className || e.tagName}`; });
  const PICK = `#ovMargin [data-pick="${SHOP}"]`, READ = 'Say if it is a real problem', REC = 'Record the repair';

  await Promise.all([1440, 390].map(async w => { const p = await open('1', w), t = `${w}px`; let n = 0; const press = async f => { await f(); n++; await p.waitForTimeout(350); };
    await press(() => p.click(PICK)); ok(await text(p, '#ovCard .nstep') === READ, `${t}: the card asks whether it is real`); ok((await solid(p, '#ovCard')).join() === READ, `${t}: and that is its one solid button`, await solid(p, '#ovCard'));
    await press(() => p.click('#ovCard .nstep')); ok(await p.locator('dialog[open] #realH').count() === 1, `${t}: the question opens over the Overview`);
    ok(/fixture|cable/.test(await p.locator('dialog[open]').innerText()), `${t}: it says what would be approved`); ok((await solid(p, 'dialog[open]')).join() === 'Yes, approve the repair', `${t}: one solid button in the question`, await solid(p, 'dialog[open]'));
    ok(await p.evaluate(() => document.activeElement.tagName !== 'BUTTON'), `${t}: no answer is chosen for them`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(/card.*nstep/.test(await focus(p)), `${t}: Escape leaves it, and focus goes back to the button`, await focus(p));
    await p.click('#ovCard .nstep'); await press(() => p.click('dialog [data-answer=right]')); ok(await text(p, '#ovCard .nstep') === REC, `${t}: next, record the repair`); ok((await solid(p, '#ovCard')).join() === REC, `${t}: still one solid button`, await solid(p, '#ovCard'));
    await press(() => p.click('#ovCard .nstep')); await press(() => p.locator('dialog.fixdlg input[name=what]').first().check()); await press(() => p.click('dialog.fixdlg [type=submit]'));
    ok(/checking the repair/.test(await text(p, '#ovCard .nstep')) && !(await solid(p, '#ovCard')).length, `${t}: then there is nothing to press while Halberd checks`, await text(p, '#ovCard'));
    ok(!(await p.locator('#undoBar').count()), `${t}: and no Undo is left that would take back only half`);
    ok(n <= 6, `${t}: ${n} presses to a recorded repair`); ok(await p.evaluate(() => location.hash) === '#/overview', `${t}: without leaving the Overview`);
    await go(p, `finding/${encodeURIComponent(ISSUE)}`); await p.waitForSelector('#fdSteps'); const is = await p.locator('#fdSteps > li').evaluateAll(e => e.map(x => `${x.dataset.step}:${x.dataset.is}`));
    ok(is.join() === 'found:done,confirmed:done,approved:done,done:done,checked:now', `${t}: the record keeps every step apart`, is.join()); }));

  // What can go wrong. These windows are not in the last "no errors": the failures made here are logged by the browser.
  const spare = async ({ width = 1440, demo = '1', trial = null, block = null } = {}) => { const c = await b.newContext({ viewport: { width, height: width < 700 ? 844 : 900 }, locale: 'en-IE', hasTouch: width < 700 });
    const row = trial && await signIn(c, trial); if (block) await c.route(block, r => r.abort()); const p = await c.newPage(); p.errs = []; p.row = row;   // row: the site as the pretend server has it
    p.setDefaultTimeout(8000); p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(`${L}app/${trial ? '' : `?demo=${demo}`}#/overview`); await p.waitForSelector('#ovMargin .nyi'); await p.waitForTimeout(600); return p; };
  const dialogs = p => p.locator('dialog[open]').count(), wait = p => p.waitForTimeout(500), [K, N] = (process.argv[3] || '1/1').split('/').map(Number), part = async (name, fn) => { if (turn++ % N !== K - 1) return; try { await fn(); } catch (e) { ok(false, name, e.message.split('\n')[0]); } };

  // Saving fails (the practice customer, with no way to the database's save).
  await part('saving fails', async () => {
    const f = await spare({ trial: await STAGES.trial(), block: '**/rpc/monitor_save_settings' }); await f.click(PICK); await f.click('#ovCard .nstep'); await f.click('dialog [data-answer=right]'); await wait(f);
    ok(await f.isVisible('#msg.bad') && /not saved/i.test(await text(f, '#msg')), 'a save that fails says so', await f.locator('#msg').textContent());
    ok(await text(f, '#ovCard .nstep') === READ && await f.isEnabled('#ovCard .nstep') && await f.locator('#ovCard .nstep[aria-busy]').count() === 0 && !(await f.locator('#undoBar').count()), 'nothing changes, and the button works again', await text(f, '#ovCard'));
    await f.click('#ovCard .nstep'); await wait(f); ok(await dialogs(f) === 1, 'pressing it asks again'); ok(!f.errs.length, 'and no uncaught error', f.errs[0]); await f.context().close();
  });

  // A robot with two problems: the card follows the worst, the other is one press away.
  await part('two problems', async () => {
    const m = await spare({ demo: 'mixed' }), OTHER = '#/finding/AMR-008%3AFailed%20tasks'; await m.click('#ovMargin [data-pick="AMR-008"]');
    const worst = await text(m, '#ovCard .fcfact b'); ok(/battery/i.test(worst), 'two problems: the card names the worst', worst);
    await m.click('#ovCardWhy'); ok(await m.locator(`#ovMargin .pfind a[href="${OTHER}"]`).count() === 1, '"Also found" links to the other\'s finding', await text(m, '#ovMargin'));
    ok(await m.locator('#ovMargin .pfind li').count() === 1, 'and does not list the worst twice');
    await m.click('#ovMargin .nstep'); await m.click('dialog [data-answer=right]'); await wait(m); ok(await text(m, '#ovMargin .nstep') === REC && await text(m, '#ovMargin .fpissue .fcfact b') === worst, 'the panel stays on that problem after approving', await text(m, '#ovMargin'));
    ok(/panel .*nstep/.test(await focus(m)), 'and focus is on its new button', await focus(m)); ok(!m.errs.length, 'no uncaught error', m.errs[0]); await m.context().close();
  });

  // The findings record cannot load, nor the question that writes in it.
  await part('the record cannot load', async () => {
    const g = await spare({ block: '**/chunks/{findings,repair}-*.js' }); ok(await g.locator('#ovFloor .fv-item').count() > 0, 'without the findings record the Overview is still drawn');
    await g.click(PICK); await g.click('#ovCard .nstep'); await wait(g); ok(await g.isVisible('#msg.bad') && /could not be opened/i.test(await text(g, '#msg')) && !(await dialogs(g)), 'and the main button says why it cannot go on', await g.locator('#msg').textContent());
    ok(await g.isEnabled('#ovCard .nstep'), 'and can be pressed again'); ok(!g.errs.length, 'no uncaught error', g.errs[0]); await g.context().close();
  });

  // A 60-character robot name on a phone.
  await part('a long name', async () => {
    const NAME = 'Deburr-and-pack-cell-beside-the-loading-door-on-line-number2', long = await STAGES.trial(); long.settings = { robots: { [SHOP]: { name: NAME } } };
    const n = await spare({ width: 390, trial: long }); await n.click(PICK); ok(NAME.length === 60 && await text(n, '#ovCardH') === NAME, 'a 60-character name is on the card', await text(n, '#ovCardH'));
    const spill = await n.evaluate(() => { const c = document.getElementById('ovCard'), r = c.getBoundingClientRect(); return [c.scrollWidth - c.clientWidth, ...[...c.querySelectorAll('h3, button, a')].map(e => Math.round(e.getBoundingClientRect().right - r.right))].filter(x => x > 0); });
    ok(!spill.length, 'and nothing runs off the card', spill.join()); await n.context().close();
  });

  // A double click makes one step: its second click does not land on the button that takes its place.
  await part('a double click', async () => {
    const d = await spare(); await d.click(PICK); await go(d, `finding/${encodeURIComponent(ISSUE)}`); await d.waitForSelector('#fdAnswer'); await d.check('#fdAnswer [value=right]'); await d.click('#fdAnswer [type=submit]'); await d.waitForSelector('#fdApprove');
    await go(d, 'overview'); await d.waitForTimeout(500); if (!(await d.locator('#ovCard').count())) await d.click(PICK); ok(await text(d, '#ovCard .nstep') === 'Approve the repair' && /What to do: \S/.test(await text(d, '#ovCard')), 'confirmed: the card asks to approve, and says what', await text(d, '#ovCard'));
    // A slow double click: by its second click the first has saved, and another button stands there.
    await d.click('#ovCard .nstep'); await d.waitForTimeout(150); const at = await d.locator('#ovCard .nstep').boundingBox();
    await d.mouse.move(at.x + 20, at.y + at.height / 2); await d.mouse.down({ clickCount: 2 }); await d.mouse.up({ clickCount: 2 }); await wait(d);
    ok(await text(d, '#ovCard .nstep') === REC && !(await dialogs(d)), 'a double click approves once, and opens nothing more', `${await dialogs(d)} dialogs`);
    ok(/card .*nstep/.test(await focus(d)), 'focus is on the new button', await focus(d)); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
  });

  // A service is booked, then marked done, or marked done from the panel at once. A mark only a lens draws keeps its own task.
  await part('services and lens marks', async () => {
    const s = await spare({ demo: 'mixed' }), pickOn = async p => { await p.evaluate(() => document.querySelector('#ovFloor .fv-item[data-id="AMR-005"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await p.waitForSelector('#ovCard'); };
    await pickOn(s); ok(await text(s, '#ovCard .nstep') === 'Book the service', 'a service due is booked from the card', await text(s, '#ovCard'));
    await s.click('#ovCard .nstep'); await wait(s); ok(await text(s, '#ovCard .nstep') === 'Mark done' && await s.locator('#undoBar').count() === 1, 'then marked done', await text(s, '#ovCard'));
    await s.click('#ovCard .nstep'); await wait(s); ok(await text(s, '#ovCard .nstep') === 'Open the full record' && !(await s.locator('#undoBar').count()), 'which closes it', await text(s, '#ovCard')); await s.context().close();
    const d = await spare({ demo: 'mixed' }); await pickOn(d); await d.click('#ovCardWhy'); await d.click('#ovMargin [data-next=settle]'); await wait(d);
    ok(await d.locator('#ovMargin .nstep, #ovMargin [data-next]').count() === 0 && /Open its record/.test(await text(d, '#ovMargin')) && /panel ovPanelH/.test(await focus(d)), '"Done" in the panel settles it, and leaves one way to the record', await focus(d)); ok(!d.errs.length && !s.errs.length, 'no uncaught error', d.errs[0] || s.errs[0]); await d.context().close();
    const l = await spare(); await go(l, 'overview?lens=safety'); await l.click(PICK); ok(await text(l, '#ovCard .nstep') === 'Make a task', 'a safety mark can still be made a task', await text(l, '#ovCard'));
    await l.click('#ovCard .nstep'); await wait(l); ok(await text(l, '#ovCard .nstep') === 'Open Tasks', 'and then leads to it', await text(l, '#ovCard')); ok(!l.errs.length, 'no uncaught error', l.errs[0]); await l.context().close();
  });

  // A button left over from before the findings record arrived still asks: the answer was given already, so nothing is made.
  await part('a button that is behind', async () => {
    const o = await spare(), c = o.context(); await go(o, `finding/${encodeURIComponent(ISSUE)}`); await o.waitForSelector('#fdAnswer'); await o.check('#fdAnswer [value=right]'); await o.click('#fdAnswer [type=submit]'); await o.waitForSelector('#fdApprove');
    let arrive; const held = new Promise(r => { arrive = r; }); await c.route('**/chunks/findings-*.js', async r => { await held; await r.continue(); });
    await o.evaluate(() => { location.hash = '#/overview'; }); await o.reload(); await o.waitForSelector('#ovMargin .nyi'); await wait(o); await o.click(PICK); ok(await text(o, '#ovCard .nstep') === READ, 'before the record arrives the card still asks', await text(o, '#ovCard'));
    await o.click('#ovCard .nstep'); await wait(o); const tasks = () => o.evaluate(() => Object.entries(localStorage).filter(([k]) => /work/.test(k)).flatMap(([, v]) => [JSON.parse(v)].flat()).filter(t => /safety stops/i.test(t?.issue || '')).length);
    ok(await tasks() === 0 && !(await o.locator('#undoBar').count()) && !(await dialogs(o)), 'pressing it approves nothing', `${await tasks()} tasks`); ok(/already answered/.test(await o.locator('#toast.on').textContent({ timeout: 1000 }).catch(() => '')), 'and says it was answered');
    arrive(); await o.waitForTimeout(900); ok(await text(o, '#ovCard .nstep') === 'Approve the repair', 'then the button asks to approve', await text(o, '#ovCard')); ok(!o.errs.length, 'no uncaught error', o.errs[0]); await c.close();
  });

  // A lost connection, in the repair form and on Undo, is said in words. And a busy quiet button shows that it is busy.
  await part('a lost connection after the question', async () => {
    const trial = await STAGES.trial(), r = await spare({ trial }), c = r.context(), lost = () => c.route('**/rpc/monitor_save_settings', x => x.abort());
    await r.click(PICK); await r.click('#ovCard .nstep'); await r.waitForSelector('dialog[open] #realH'); await wait(r); const behind = await r.evaluate(() => { const b = document.querySelector('#ovCard .nstep'); return [b.getAttribute('aria-busy'), getComputedStyle(b).color, getComputedStyle(b, '::after').content]; });
    ok(behind[0] === 'true' && behind[1] !== 'rgba(0, 0, 0, 0)' && behind[2] === 'none', 'behind the question the button keeps its words, with no spinner', behind.join(' | '));
    await r.click('dialog [data-answer=right]'); await r.waitForSelector('#undoBar'); await lost(); await r.click('#undoBar button'); await wait(r); ok(/Not saved\. Check the connection/.test(await text(r, '#msg')), 'a failed Undo says why', await r.locator('#msg').textContent());
    await r.click('#ovCard .nstep'); await r.locator('dialog.fixdlg input[name=what]').first().check(); await r.click('dialog.fixdlg [type=submit]'); await wait(r); ok(/Not saved\. Check the connection/.test(await text(r, 'dialog .fixerr')), 'and so does the repair form', await text(r, 'dialog'));
    ok(!r.errs.length, 'no uncaught error', r.errs[0]); await r.keyboard.press('Escape');
    for (const theme of ['porcelain', 'vault']) { const spin = await r.evaluate(t => { document.documentElement.dataset.theme = t; const b = document.querySelector('#ovCardWhy'); b.setAttribute('aria-busy', 'true'); const s = getComputedStyle(b, '::after').borderTopColor, i = document.createElement('i'); i.style.color = 'var(--ink)'; document.body.append(i); const ink = getComputedStyle(i).color; i.remove(); b.removeAttribute('aria-busy'); return [s, ink]; }, theme);
      ok(spin[0] === spin[1], `a busy quiet button's spinner shows, ${theme}`, spin.join(' | ')); }
    await c.close();
  });

  // Only a request or a module that never arrived is put in other words; a mistake in the program is left as it is.
  await part('the words for a lost connection', async () => {
    const { plain } = await import('../../site/app/api.js'), say = m => plain(new TypeError(m)).message;
    ok(['Failed to fetch', 'NetworkError when attempting to fetch resource.', 'Load failed'].every(m => /^Not saved/.test(say(m))), 'the three browsers\' words for a lost request');
    ok(['Failed to fetch dynamically imported module: x.js', 'error loading dynamically imported module: x.js', 'Importing a module script failed.'].every(m => /could not be opened/.test(say(m))), 'and for a lost module');
    const bug = new TypeError("Cannot read properties of undefined (reading 'module')"); ok(plain(bug) === bug, 'a programming error is not hidden');
  });

  // Today and Tasks: the same words on secondary buttons, one control for each thing, and rows that fit a phone.
  await part('today and tasks', async () => {
    const t = await spare(), at = sel => t.locator(sel).first(), shop = `.todo li:has(a[href*="${SHOP}"])`, open = '.wk-grp:has(#wkOpen)';
    const unfit = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].flatMap(li => { const right = li.getBoundingClientRect().right, b = [...li.querySelectorAll('button, .btn')].filter(e => e.checkVisibility());
      return [...(li.scrollWidth > li.clientWidth || document.documentElement.scrollWidth > innerWidth ? ['sideways'] : []), ...b.filter(e => e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().right > right + 1).map(e => `${e.innerText} ${Math.round(e.getBoundingClientRect().height)}px`)]; }), sel);
    const n = await spare({ width: 390 });
    for (const [h, sel] of [['today', '.todo li'], ['tasks', '.wk-row']]) { await go(n, h); const no = await unfit(n, sel); ok(await n.locator(`${sel} .nstep`).count() > 0 && !no.length, `390px: ${h} rows fit, with buttons 44px high`, no.join()); }
    await n.locator('.wk-row[data-item^="order:"] summary').first().click(); const box = await n.locator('.wk-approve[open] .wk-form').boundingBox(); ok(box.x >= 0 && box.x + box.width <= 390, '390px: the owner and due form opens on the screen', JSON.stringify(box));
    await n.context().close();

    await go(t, 'tasks'); ok(!(await solid(t, '.wk-list')).filter(Boolean).length, 'no solid button in a row of Tasks', await solid(t, '.wk-list'));   // a closed form's button has no words yet
    ok(await t.locator('.wk-row:has(.nstep)').evaluateAll(e => e.length > 0 && e.every(li => li.querySelectorAll('.nstep').length === 1)), 'one main button to a row');
    const order = at('.wk-row[data-item^="order:"]'); ok((await order.locator('summary').innerText()).trim() === 'Make a task', 'an order can still be made a task');
    // Opened, with the pointer elsewhere: nothing in the row itself is filled (the form it opens has its own solid button).
    await order.locator('summary').click(); await t.mouse.move(0, 0); await t.waitForTimeout(300);
    const filled = await order.evaluate(li => { const i = document.createElement('i'); li.append(i); const is = ['var(--accent)', 'var(--accent-hover)'].map(c => { i.style.background = c; return getComputedStyle(i).backgroundColor; }); i.remove();
      return [...li.querySelectorAll('.wk-acts > button, .wk-acts > a, summary')].filter(e => is.includes(getComputedStyle(e).backgroundColor)).map(e => e.innerText.trim()); });
    ok(!filled.length, 'nor in a row whose form is open', filled.join()); await order.locator('summary').click();
    await order.locator('.nstep').click(); await t.waitForSelector('#jobShareBtn'); ok(/#\/job\//.test(t.url()), '"Open the order" opens it');
    await go(t, 'tasks'); await order.locator('summary').click(); await order.locator('input[name=owner]').fill('Ben'); await order.locator('[type=submit]').click(); await wait(t);
    ok(/Owner: Ben/.test(await text(t, `${open} .wk-row`)) && await text(t, `${open} .nstep`) === 'Mark done', 'an owner typed on the row goes into the task', await text(t, open));
    ok(await t.evaluate(() => document.activeElement.matches('.nstep') && !!document.activeElement.closest('.wk-grp:has(#wkOpen)')), 'and focus is on its new button', await focus(t));
    await t.keyboard.press('Enter'); await wait(t); ok(await t.locator(`${open} .nstep`).count() === 0 && await t.evaluate(() => !!document.activeElement.closest('#wkOpen') && document.activeElement.tagName === 'H2'), 'once closed, focus goes to the heading', await focus(t));

    await go(t, 'today'); ok(!(await solid(t, '.todo')).length && !(await t.locator('.todo [data-st=taken]').count()), 'Today has no solid button and no second way to take one on', await solid(t, '.todo'));
    ok(await text(t, `${shop} .nstep`) === READ && await t.locator(`${shop} [data-st=done]`).count() === 1, 'Today words the step, and keeps Done');
    await t.click(`${shop} .nstep`); await t.waitForSelector('dialog[open] #realH'); await t.keyboard.press('Escape'); await wait(t); ok(await t.evaluate(() => document.activeElement.matches('.todo .nstep')), 'leaving the question, focus goes back', await focus(t));
    await t.click(`${shop} .nstep`); await t.click('dialog [data-answer=right]'); await wait(t);
    ok(!(await t.locator(shop).count()) && await t.evaluate(() => document.activeElement.textContent === 'Needs you'), 'answered, it leaves Today and focus goes to the heading', await focus(t));
    await go(t, 'tasks'); const one = `${open} .wk-row`; ok(/Owner: You/.test(await text(t, one)), 'and the task is in their name', await text(t, one));
    ok(await t.locator(`${one} .nstep[data-close]`).count() === 1 && await t.locator(`${one} [data-close]`).count() === 1 && await text(t, `${one} .nstep`) === REC, 'an open task about a problem has one button, to record the repair', await text(t, one));
    await t.click(`${one} .nstep`); await wait(t); ok(await dialogs(t) === 1, 'a press opens one question', `${await dialogs(t)}`);
    await t.keyboard.press('Escape'); await wait(t); ok(!(await dialogs(t)) && await t.evaluate(() => document.activeElement.matches('.nstep[data-close]')), 'and leaving it returns focus', await focus(t));
    ok(!t.errs.length, 'no uncaught error', t.errs[0]); await t.context().close();
  });

  // A row left over from before the findings record arrived: its press saves nothing and says so, and the row then moves on.
  await part('a row that is behind', async () => {
    const o = await spare(), c = o.context(), row = `.wk-row[data-item="${ISSUE}"]`; await go(o, `finding/${encodeURIComponent(ISSUE)}`); await o.waitForSelector('#fdAnswer'); await o.check('#fdAnswer [value=right]'); await o.click('#fdAnswer [type=submit]'); await o.waitForSelector('#fdApprove');
    let arrive; const held = new Promise(r => { arrive = r; }); await c.route('**/chunks/findings-*.js', async r => { await held; await r.continue(); });
    await o.evaluate(() => { location.hash = '#/overview'; }); await o.reload(); await o.waitForSelector('#ovMargin .nyi'); await go(o, 'tasks'); ok(await text(o, `${row} .nstep`) === READ, 'before the record arrives the row still asks', await text(o, row));
    const saved = () => o.evaluate(() => Object.entries(localStorage).filter(([k]) => /work|findings/.test(k)).sort().join()), was = await saved();
    await o.click(`${row} .nstep`); await wait(o); ok(await saved() === was && !(await dialogs(o)), 'pressing it saves nothing', await saved());
    ok(/already answered/.test(await o.locator('#toast.on').textContent({ timeout: 1000 }).catch(() => '')), 'and says it was answered');
    arrive(); await o.waitForTimeout(900); ok(await text(o, `${row} summary.nstep`) === 'Approve the repair', 'then the row asks to approve', await text(o, row)); ok(!o.errs.length, 'no uncaught error', o.errs[0]); await c.close();
  });

  // One wording on every page that shows the problem.
  const p = await open(), seen = {}; const word = async (h, sel) => { await go(p, h); seen[h] = await text(p, sel); };
  await p.click(PICK); await p.click('#ovCardWhy'); await p.waitForSelector('#ovPanelH'); seen.panel = await text(p, '#ovMargin .nstep'); ok((await solid(p, '#ovMargin')).length === 1, 'the panel has one solid button', await solid(p, '#ovMargin'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(/ovCardWhy/.test(await focus(p)), 'Escape closes the panel, and focus goes back to Why', await focus(p));
  await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await p.locator('#ovCard').count() === 0 && /fv-item/.test(await focus(p)), 'and again closes the card, back to the robot', await focus(p));
  await word('today', `.todo li:has(a[href*="${SHOP}"]) .nstep`); await word('tasks', `[data-item="${ISSUE}"] .nstep`); await word(`robots/${SHOP}`, '#vpanel .nstep'); ok((await solid(p, '#vpanel')).length === 1, 'the robot panel has one solid button', await solid(p, '#vpanel'));
  await word(`robot/${SHOP}/machine`, '.sg .nstep'); ok((await solid(p, '.sg')).length <= 1, 'the record has one solid button among its suggestions', await solid(p, '.sg'));
  await go(p, 'map'); await p.click(`#mapPanel [data-pick="${SHOP}"]`); await p.waitForTimeout(200); seen.map = await text(p, '#mapPanel .nstep'); ok((await solid(p, '#mapPanel')).length === 1, 'the map panel has one solid button', await solid(p, '#mapPanel'));
  ok(Object.values(seen).every(x => x === READ), 'every page asks for the same next step', JSON.stringify(seen));
  // From the map panel, as from the card: approve, then record.
  await part('from the map panel', async () => {
  await p.click('#mapPanel .nstep'); await p.click('dialog [data-answer=right]'); await p.waitForTimeout(400); ok(await text(p, '#mapPanel .nstep') === REC, 'the map panel goes on to the next step', await text(p, '#mapPanel'));
  for (const [h, sel] of [[`robots/${SHOP}`, '#vpanel .nstep'], [`robot/${SHOP}/machine`, '.sg .nstep'], ['tasks', '.wk-grp:has(#wkOpen) .nstep']]) { await go(p, h); ok(await text(p, sel) === REC, `${h} too`, await text(p, sel)); }
  });

  // Undo takes back the approval and the answer that came with it.
  const u = await open(); await u.click(PICK); await u.click('#ovCard .nstep'); await u.click('dialog [data-answer=right]'); await u.waitForSelector('#undoBar'); await u.click('#undoBar button'); await u.waitForTimeout(400);
  ok(await text(u, '#ovCard .nstep') === READ, 'Undo goes back to the question', await text(u, '#ovCard')); await go(u, `finding/${encodeURIComponent(ISSUE)}`); await u.waitForSelector('#fdSteps'); ok(await u.locator('#fdAnswer').count() === 1, 'and the finding is new again');
  // Confirmed on its page but not approved: the Overview asks for the approval, after a reload too.
  await u.check('#fdAnswer [value=right]'); await u.click('#fdAnswer [type=submit]'); await u.waitForSelector('#fdApprove'); await u.evaluate(() => { location.hash = '#/overview'; }); await u.reload(); await u.waitForSelector('#ovMargin .nyi'); await u.waitForTimeout(1200); await u.click(PICK);
  ok(await text(u, '#ovCard .nstep') === 'Approve the repair', 'a confirmed problem asks to approve the repair', await text(u, '#ovCard')); ok(/What to do/.test(await text(u, '#ovCard')), 'and says what is approved');

  // The other answers.
  const q = await open(); await q.click(PICK); await q.click('#ovCard .nstep'); await q.click('dialog [data-answer=wrong]'); await q.click('dialog [type=submit]'); ok(/Say why/.test(await text(q, 'dialog .fixerr')), '"No" needs a reason'); await q.click('dialog [data-back]'); ok(await q.isVisible('dialog [data-answer=right]'), 'and can be taken back');
  await q.click('dialog [data-answer=partly]'); await q.fill('dialog [name=cause]', 'A loose cable'); await q.click('dialog [type=submit]'); await q.waitForTimeout(400); ok(await text(q, '#ovCard .nstep') === REC, '"Partly" keeps the cause and approves');
  // An order, and a robot at its normal.
  // The order's own page, opened directly: make a task, finish it, and then sharing is the main thing again.
  await part('an order\'s page', async () => {
    const d = await open(); await go(d, 'tasks'); const id = (await d.locator('[data-item^="order:"]').first().getAttribute('data-item')).slice(6); await go(d, `job/${encodeURIComponent(id)}`);
    ok((await solid(d, '#page')).join() === 'Make a task', 'a late order\'s page asks for a task, once', await solid(d, '#page')); ok(!/Open the order/.test(await text(d, '#page')), 'and does not offer to open itself');
    await d.click('#page .nstep'); await d.waitForTimeout(400); ok(await text(d, '#page .nstep') === 'Mark done' && await d.locator('#undoBar').count() === 1 && /nstep/.test(await focus(d)), 'then to finish it, with Undo, and focus on it', await focus(d));
    await d.click('#page .nstep'); await d.waitForTimeout(400); await d.mouse.move(0, 0); await d.waitForTimeout(300); ok((await solid(d, '#page')).join() === 'Share with the customer' && !(await d.locator('#page .nstep').count()), 'and with nothing left, sharing is the main button', await solid(d, '#page'));
  });
  // A mobile robot's record, and the panels of one at its normal.
  await part('records in the mixed demo', async () => {
    const m = await open('mixed'), calm = await m.evaluate(() => [...document.querySelectorAll('#ovFloor .fv-item')].find(e => /^AMR-/.test(e.dataset.id) && !/Act now|Watch|Service|due/i.test(e.getAttribute('aria-label'))).dataset.id);
    await go(m, 'fleet/AMR-008'); ok((await solid(m, '#page .phead')).length === 1, 'a mobile robot with a problem has one solid button in its head', await solid(m, '#page .phead'));
    const head = () => text(m, '#page .phead'), BAT = 'The battery runs out sooner'; ok((await head()).includes(BAT), 'and says which problem the button is about', await head());
    await m.click('#page .phead .nstep'); await m.click('dialog [data-answer=right]'); await m.waitForTimeout(500); ok(await m.locator('#page .phead .nstep[data-item="AMR-008:Battery health"]').count() === 1 && await text(m, '#page .phead .nstep') === REC && (await head()).includes(BAT) && /nstep/.test(await focus(m)), 'answered, its head stays on that problem and goes on to the next step', await head());
    await go(m, 'map?sel=AMR-008'); ok(await m.locator('#mapPanel .nstep[data-item="AMR-008:Battery health"]').count() === 1, 'as the map does', await text(m, '#mapPanel'));
    await go(m, `fleet/${calm}`); ok(!(await solid(m, '#page .phead')).length && !(await m.locator('#page .phead .nstep').count()), 'one with no problem has none', await solid(m, '#page .phead'));
    await go(m, `map?sel=${calm}`); ok((await solid(m, '#mapPanel')).join() === 'Open the full record' && !/Open its record/.test(await text(m, '#mapPanel')), 'on the map, one way to its record', await text(m, '#mapPanel'));
    await go(m, 'robots/20235300901'); ok((await solid(m, '#vpanel')).join() === 'Open the full record' && (await text(m, '#vpanel')).match(/full record/gi).length === 1, 'and in the robot panel', await text(m, '#vpanel'));
  });
  // George's page.
  await part('George\'s page', async () => {
    const d = await open(), tasks = async () => { await go(d, 'tasks'); return d.locator('.wk-grp:has(#wkOpen) .wk-row').count(); }, before = await tasks(); await go(d, 'agent');
    const cards = await d.locator('.ax-card').count(); ok(cards > 1 && (await solid(d, '.ax-cards')).length === 1 && await d.locator('.ax-cards [data-job-no]').count() === cards, 'George\'s cards: one solid button among them, each can be dismissed', await solid(d, '.ax-cards'));
    await d.locator('.ax-card .nstep').first().click(); await d.waitForTimeout(200); if (await dialogs(d)) await d.click('dialog [data-answer=right]'); await d.waitForTimeout(500);
    ok(await d.locator('#undoBar').count() === 1, 'approving there offers Undo', await text(d, '.ax-thread'));
    ok(await tasks() === before + 1, 'and makes one task');
  });
  // A card whose step only leads somewhere can still be made a task, and the suggestion does not come back.
  await part('George\'s cards that lead somewhere', async () => {
    const d = await open('mixed'), tasks = async () => { await go(d, 'tasks'); return d.locator('.wk-grp:has(#wkOpen) .wk-row').count(); }, before = await tasks(); await go(d, 'agent');
    const linked = () => d.locator('.ax-card:has(a.nstep)'), n = await linked().count(), title = await linked().first().locator('strong').innerText();
    ok(n > 0 && await d.locator('.ax-card:has(a.nstep) button.nmore[data-next=take]').count() === n && await linked().first().locator('button.nmore').innerText() === 'Make a task', 'each has a quiet "Make a task"', await text(d, '.ax-cards'));
    ok((await solid(d, '.ax-cards')).length === 1, 'and still one solid button', await solid(d, '.ax-cards'));
    await linked().first().locator('button[data-next=take]').click(); await d.waitForTimeout(500);
    ok(await d.locator('#undoBar').count() === 1 && !(await d.locator('.ax-cards').innerText()).includes(title), 'pressing it takes the card away, with Undo', title);
    ok(await tasks() === before + 1 && await d.locator('.wk-grp:has(#wkApprove) .wk-row', { hasText: title }).count() === 0, 'one task, and Tasks does not suggest it again', title);
    await go(d, 'agent'); ok(!(await d.locator('.ax-cards').innerText()).includes(title), 'nor does George\'s page', title);
  });
  // Nothing to press while a repair is checked: the panel's buttons stay in their row.
  await part('the map panel while a repair is checked', async () => {
    for (const w of [1440, 390]) { const d = await open('1', w); await go(d, `map?sel=${SHOP}`); await d.click('#mapPanel .nstep'); await d.click('dialog [data-answer=right]'); await d.waitForTimeout(500);
      await d.click('#mapPanel .nstep'); await d.locator('dialog.fixdlg input[name=what]').first().check(); await d.click('dialog.fixdlg [type=submit]'); await d.waitForTimeout(700);
      ok(/checking the repair/.test(await text(d, '#mapPanel .nwait')), `${w}px: the map panel says it is being checked`);
      const row = await d.evaluate(() => { const r = document.querySelector('#mapPanel .prow'), b = [...document.querySelectorAll('#mapPanel :is(a.btn, button):not([data-next])')].filter(e => !e.closest('.pfind')); return { n: b.length, inside: b.filter(e => e.parentElement === r).length, gap: r && getComputedStyle(r).columnGap }; });
      ok(row.n === 3 && row.inside === 3 && row.gap === '8px', `${w}px: its three buttons stay in the row, with its gap`, JSON.stringify(row)); }
  });
  // Two open tasks on one problem: each row's button closes its own.
  await part('two tasks on one problem', async () => {
    const c = await b.newContext({ viewport: { width: 1440, height: 900 } }), two = ['First', 'Second'].map((title, k) => ({ id: `w${k}`, title, href: `#/robots/${SHOP}`, source: 'person', by: 'You', at: Math.floor(Date.now() / 1000), state: 'open', owner: '', due: '', issue: `${SHOP}:service` }));
    await c.addInitScript(t => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('halberd.demo.work.shop', JSON.stringify(t)); } }, two);
    const d = await c.newPage(); d.errs = []; all.push(d); d.setDefaultTimeout(8000); d.on('pageerror', e => d.errs.push(e.message)); await d.goto(`${L}app/?demo=1#/robot/${SHOP}/machine`); await d.waitForSelector('.sg .sg-open');
    await d.locator('.sg-open', { hasText: 'Second' }).locator('.nstep').click(); await d.waitForTimeout(600);
    const left = await d.locator('.sg-open b').allInnerTexts(); ok(left.join() === 'First', 'the second row\'s button closes the second task', left.join());
  });
  // Leaving while a question is open: the save goes through, and the page left is not drawn over the one now open.
  await part('leaving during a press', async () => {
    for (const [demo, h, sel] of [['1', `robots/${SHOP}`, '#vpanel .nstep'], ['mixed', 'fleet/AMR-008', '#page .phead .nstep']]) { const d = await open(demo); d.errs.length = 0; await go(d, h); await d.click(sel); await d.waitForSelector('dialog[open] #realH');
      await d.evaluate(() => { location.hash = '#/tasks'; }); await d.waitForTimeout(700); await d.click('dialog [data-answer=right]'); await d.waitForTimeout(800);
      ok(await d.locator('#wkOpen').count() === 1 && !d.errs.length, `left ${h} for Tasks: Tasks stays, with no error`, `${d.errs[0] || await text(d, '#page h1')}`); }
  });
  // A repair that did not hold: the step is a link to the finding, and it is the only one in the panel.
  await part('a repair that did not hold', async () => {
    // The repair is dated the day after the problem began, read from its page: the demo's stops move with the clock and the
    // weekday, and a repair older than the problem is rightly not this problem's.
    const d = await open(); await go(d, `finding/${encodeURIComponent(ISSUE)}`); const day = (await d.locator('#page').innerText()).match(/Since (\w+ \d+ \w+)/)[1].replace(',', '');
    const began = Array.from({ length: 15 }, (_, n) => Date.now() - n * 864e5).find(t => new Date(t).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') === day);
    await go(d, `map?sel=${SHOP}`); await d.click('#mapPanel .nstep'); await d.click('dialog [data-answer=right]'); await d.waitForTimeout(500);
    await d.click('#mapPanel .nstep'); await d.locator('dialog.fixdlg input[name=what]').first().check(); await d.locator('dialog.fixdlg [name=at]').evaluate((e, day) => { e.dataset.day = day; }, began);
    await d.locator('dialog.fixdlg [name=at]').evaluate(e => { const t = new Date(+e.dataset.day + 864e5); t.setHours(12, 0); e.value = new Date(t - t.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); }); await d.click('dialog.fixdlg [type=submit]'); await d.waitForTimeout(900);
    for (const [h, sel] of [[`map?sel=${SHOP}`, '#mapPanel'], [`robots/${SHOP}`, '#vpanel']]) { await go(d, h); const n = await d.locator(`${sel} a[href="#/finding/${encodeURIComponent(ISSUE)}"]`).count(); ok(await text(d, `${sel} .nstep`) === 'Decide again' && n === 1, `${sel}: one link to the finding`, `${n} links`); }
  });
  await part('a late order, from Tasks', async () => {
  await go(q, 'tasks'); const o = q.locator('[data-item^="order:"]').first(); ok((await o.locator('.nstep').innerText()).trim() === 'Open the order', 'a late order opens'); await o.locator('.nstep').click(); await q.waitForSelector('#jobShareBtn'); await q.waitForTimeout(200);
  ok((await solid(q, '#page')).join() === 'Make a task', 'and its own page asks for the next step, once', await solid(q, '#page')); await q.click('#page .nstep'); await q.waitForTimeout(400); ok(await text(q, '#page .nstep') === 'Mark done', 'which is then to finish it');
  });
  await go(q, 'overview'); await q.evaluate(() => { const has = new Set([...document.querySelectorAll('#ovMargin [data-pick]')].map(e => e.dataset.pick)); [...document.querySelectorAll('#ovFloor .fv-item')].find(e => !has.has(e.dataset.id) && !/Act now|Watch|Service|due/i.test(e.getAttribute('aria-label'))).dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await q.waitForSelector('#ovCard');
  await q.mouse.move(0, 0); await q.waitForTimeout(300);   // a button under the pointer has another colour
  ok((await solid(q, '#ovCard')).join() === 'Open the full record', 'one at its normal opens its record', await solid(q, '#ovCard'));
  // ---- What the last review found ------------------------------------------------------------------------------------------
  // Saves that take their time, so someone can move on before one is done. slow(): from now on, each takes this long.
  const slowSite = async () => { const s = await spare({ trial: await STAGES.trial() }); s.slow = (ms = 1500) => s.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, ms)); await r.fallback(); }); return s; };
  // Whether any other page was drawn over the map in the time given: one is enough, even if the map is put back at once.
  const mapStays = async (s, ms = 2300) => { await s.waitForFunction(() => document.querySelector('#page h1')?.textContent === 'Map'); return s.evaluate(t => new Promise(done => { let over = ''; const see = () => { const h = document.querySelector('#page h1')?.textContent; if (h !== 'Map') over ||= h || 'nothing'; }, o = new MutationObserver(see); o.observe(document.getElementById('page'), { childList: true, subtree: true }); setTimeout(() => { see(); o.disconnect(); done(over); }, t); }), ms); };
  const leave = (s, h) => s.evaluate(x => { location.hash = `#/${x}`; }, h), openTasks = async s => { await go(s, 'tasks'); return s.locator('.wk-grp:has(#wkOpen) .wk-row').count(); };
  const said = s => s.evaluate(() => [...document.querySelectorAll('#toast, #msg')].map(e => e.textContent).join(' ')), no = async s => { await s.waitForSelector('dialog[open] #realH'); if (await s.locator('dialog [data-answer=wrong]').isVisible()) await s.click('dialog [data-answer=wrong]'); await s.fill('dialog [name=cause]', 'We tested it'); await s.click('dialog [type=submit]'); await s.waitForTimeout(1200); };

  // "No, not a problem" takes the question off the record and George's page too.
  await part('no, on a record', async () => {
    const d = await spare(), opening = async () => { await go(d, 'agent'); return text(d, '.ax-say'); }, was = await opening(), name = await d.locator(`.ax-cards [data-item="${ISSUE}"], .ax-known`).count();
    await go(d, `robot/${SHOP}/machine`); const row = `.sg [data-item="${ISSUE}"]`; ok(await d.locator(row).count() > 0 && name > 0, 'the record suggests something for the problem', await text(d, '.sg'));
    await d.click(`${row}.nstep`); await no(d);
    ok(await d.locator(`#page [data-item="${ISSUE}"]`).count() === 0 && await d.locator('.sg .nstep[data-next=answer]').count() === 0, 'answered "No", the record asks no more', await text(d, '.sg'));
    ok(await d.evaluate(() => document.activeElement !== document.body), 'and focus has somewhere to go', await focus(d));
    // The palletiser's record: its only suggestion goes, and the heading takes the focus.
    await go(d, 'machine/m-pal/machine'); await d.locator('.sg .nstep').first().click(); await no(d); ok(await d.locator('.sg .nstep').count() === 0 && await d.evaluate(() => document.activeElement.matches('.sg h2')), 'with nothing left to suggest, focus goes to the heading', await focus(d));
    const now = await opening(); ok(/palletiser/i.test(was) && !/palletiser/i.test(await text(d, '.ax-say')) && !(await d.locator('.ax-thread', { hasText: 'more alarms than normal' }).count()), 'George\'s page drops it from its cards and its count', `${was} / ${now}`);
    ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
  });
  await part('focus after George\'s last card', async () => {
    const d = await spare(); await go(d, 'agent'); for (let k = 0; k < 9 && await d.locator('[data-job-no]').count(); k++) { await d.locator('[data-job-no]').first().click(); await d.waitForTimeout(400); }
    ok(!(await d.locator('.ax-card').count()) && await d.evaluate(() => document.activeElement !== document.body && !!document.activeElement.closest('.ax-thread')), 'every card dismissed, focus stays in the thread', await focus(d)); await d.context().close();
  });

  // A rule's to-do has no finding behind it: it is made a task or marked done, and a "No" about its problem takes it away.
  await part('a rule\'s to-do', async () => {
    const d = await spare(), grip = '.wk-row[data-item$=":Grip time"]', any = '.wk-row[data-item$=":Any check"]'; await go(d, 'tasks'); ok(await d.locator(grip).count() === 1, 'the slow gripper is on Tasks');
    await d.click(`${grip} [data-no]`); await no(d); ok(await d.locator(grip).count() === 0, 'answered "No", the demo\'s rule does not put it back', (await d.locator(grip).allInnerTexts()).join());
    await d.evaluate(() => localStorage.setItem('halberd.demo.rules.shop', JSON.stringify([{ id: 'any00001', name: 'Any trouble', on: true, when: { type: 'check', check: 'Any check', level: 'watch' }, if: {}, then: [{ type: 'todo', who: 'Maintenance' }] }]))); await d.reload(); await d.waitForSelector('#wkAction'); await wait(d);
    const n = await d.locator(any).count(); ok(n > 0 && await text(d, `${any} .nstep`) === 'Make a task' && await d.locator(`${any} [data-settle]`).count() === n && !(await d.locator(`${any} [data-no]`).count()), 'a rule on any check adds a to-do to make a task of, or mark done', (await d.locator(any).allInnerTexts()).join());
    await d.locator(`${any} summary`).first().click(); await d.locator(`${any} [type=submit]`).first().click(); await wait(d); const mine = '.wk-grp:has(#wkOpen) .wk-row'; ok(await d.locator(mine).count() === 1 && await text(d, `${mine} .nstep`) === 'Mark done', 'taken on, it is marked done', await text(d, mine));
    await d.click(`${mine} .nstep`); await wait(d); ok(!(await dialogs(d)) && await d.locator(mine).count() === 0, 'which asks nothing about a repair', `${await dialogs(d)} dialogs`); const left = await d.locator(any).count();
    if (left) { await d.locator(`${any} [data-settle]`).first().click(); await wait(d); } ok(await d.locator(any).count() === Math.max(0, left - 1), '"Done" takes one off the list'); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
  });
  await part('a task from a lens\'s mark', async () => {
    const d = await spare(); await go(d, 'overview?lens=safety'); await d.click(PICK); await d.click('#ovCard .nstep'); await wait(d); await go(d, 'tasks'); const mine = '.wk-grp:has(#wkOpen) .wk-row';
    ok(await text(d, `${mine} .nstep`) === 'Mark done', 'a task from a safety mark is marked done', await text(d, mine)); await d.click(`${mine} .nstep`); await wait(d); ok(!(await dialogs(d)) && await d.locator(mine).count() === 0, 'with no question about a repair'); await d.context().close();
  });

  // Someone moves on while a save is under way: the page they are on now stays, and only the count in the menu changes.
  await part('leaving Today and Tasks during a save', async () => {
    for (const [h, sel] of [['today', `.todo li:has(a[href*="${SHOP}"]) .nstep`], ['tasks', `.wk-row[data-item="${ISSUE}"] .nstep`]]) { const d = await slowSite(); await go(d, h); await d.waitForFunction(() => document.getElementById('railTasksN')?.textContent); const n = await text(d, '#railTasksN'); await d.click(sel); await d.waitForSelector('dialog[open] #realH'); await d.slow(); await d.click('dialog [data-answer=right]');
      await leave(d, 'map'); const over = await mapStays(d, 2600); ok(!over && await d.locator('#mapPanel').count() === 1 && !d.errs.length, `left ${h} for the map: the map stays`, d.errs[0] || over);
      ok(await d.evaluate(() => document.getElementById('railTasksN').textContent) !== n && /Task made/.test(await said(d)), 'what was done is said, and the menu\'s count follows', await said(d)); await d.context().close(); }
    // Every other save on Tasks.
    const d = await slowSite(); await go(d, 'tasks'); await d.slow();
    const go2 = async (what, press) => { await go(d, 'tasks'); await press(); await d.waitForTimeout(150); await leave(d, 'map'); const over = await mapStays(d); ok(!over, `left Tasks after ${what}: the map stays`, over); };
    await go2('adding a task', async () => { await d.click('#wkAddBtn'); await d.fill('#wkAdd [name=title]', 'Sweep up'); await d.click('#wkAdd [type=submit]'); });
    await go2('closing one', () => d.locator('.wk-grp:has(#wkOpen) [data-close]').first().click()); await go2('reopening it', () => d.locator('[data-reopen]').first().click());
    if (await (await go(d, 'tasks'), d.locator('[data-dismiss]')).count()) await go2('dismissing', async () => { await d.locator('[data-dismiss]').first().click(); await d.locator('.nysno[type=submit]').click(); });
    await go2('saying it is no problem', async () => { await d.locator('[data-no]').first().click(); await d.fill('dialog [name=cause]', 'Tested'); await d.click('dialog [type=submit]'); });
    ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
  });
  await part('leaving after Dismiss', async () => {
    for (const [h, press] of [[`robot/${SHOP}/machine`, async d => { await d.locator('[data-sgno]').first().click(); await d.click('.sg-form [type=submit]'); }], ['agent', d => d.locator('[data-job-no]').first().click()]]) { const d = await slowSite(); await go(d, h); await d.slow(); await press(d); await d.waitForTimeout(150);
      await leave(d, 'map'); const over = await mapStays(d); ok(!over && !d.errs.length, `dismissed on ${h}, then left: the map stays`, d.errs[0] || over); await d.context().close(); }
  });
  await part('another lens during a save', async () => {
    const d = await slowSite(); await d.click(PICK); await d.click('#ovCard .nstep'); await d.waitForSelector('dialog[open] #realH'); await d.slow(); await d.click('dialog [data-answer=right]'); await leave(d, 'overview?lens=maintenance'); await d.waitForTimeout(2600);
    ok(await d.locator('#undoBar').count() === 1 && await text(d, '#ovCard .nstep') === REC, 'the Overview is drawn again, with Undo', await text(d, '#ovMargin')); await d.context().close();
  });

  // A page drawn before a save was done has buttons that are behind: they say so, and never make a second task.
  await part('stale buttons', async () => {
    const confirmed = async () => { const d = await slowSite(); await go(d, `finding/${encodeURIComponent(ISSUE)}`); await d.waitForSelector('#fdAnswer'); await d.check('#fdAnswer [value=right]'); await d.click('#fdAnswer [type=submit]'); await d.waitForSelector('#fdApprove'); await go(d, 'overview'); await wait(d); if (!(await d.locator('#ovCard').count())) await d.click(PICK); return d; };
    const APP = 'Approve the repair', MOVED = /changed since/;
    for (const [h, press] of [[`map?sel=${SHOP}`, d => d.click('#mapPanel .nstep')], ['tasks', async d => { const r = `.wk-row[data-item="${ISSUE}"]`; await d.click(`${r} summary`); await d.click(`${r} [type=submit]`); }], [`robots/${SHOP}`, d => d.click('#vpanel .nstep')], [`robot/${SHOP}/machine`, d => d.locator('.sg .nstep').first().click()]]) {
      const d = await confirmed(); ok(await text(d, '#ovCard .nstep') === APP, `${h}: confirmed, so the card asks to approve`); await d.slow(); await d.click('#ovCard .nstep'); await go(d, h); await d.waitForTimeout(2300); await press(d); await d.waitForTimeout(2300);
      ok(MOVED.test(await said(d)), `${h}: approved already, its own Approve says things have changed`, await said(d)); const n = await openTasks(d); ok(n === 1, `${h}: and there is one task`, `${n}`); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close(); }
    const u = await confirmed(); await u.click('#ovCard .nstep'); await u.waitForSelector('#undoBar'); await u.slow(); await u.click('#undoBar button'); await go(u, `map?sel=${SHOP}`); ok(await text(u, '#mapPanel .nstep') === REC, 'Undo is still being saved, so the map asks for the repair'); await u.waitForTimeout(2300); await u.click('#mapPanel .nstep'); await wait(u);
    ok(MOVED.test(await said(u)) && !/undefined/.test(await said(u)) && !(await dialogs(u)), 'taken back, "Record the repair" says things have changed', await said(u)); ok(await text(u, '#mapPanel .nstep') === APP, 'and the button is put right', await text(u, '#mapPanel')); await u.context().close();
  });

  // An arm's and a machine's record asks in its head, where it is seen without scrolling, and nowhere else as loudly.
  await part('the head of a record', async () => {
    for (const w of [1440, 390]) { const d = await spare({ width: w });
      for (const h of [`robot/${SHOP}/machine`, 'machine/m-pal']) { await go(d, h); await wait(d); const at = await d.locator('#page .phead .nstep').first().boundingBox().catch(() => null), bar = await d.evaluate(() => Math.min(innerHeight, ...[...document.querySelectorAll('#tabs')].map(e => e.getBoundingClientRect()).filter(r => r.top > innerHeight / 2).map(r => r.top)));
        ok((await solid(d, '#page .phead')).join() === READ && at && at.y >= 0 && at.y + at.height <= bar, `${w}px ${h}: one solid button in the head, seen without scrolling`, `${await solid(d, '#page .phead')} ${JSON.stringify(at)} ${bar}`); ok(!(await solid(d, '.sg')).length && await d.locator('.sg button.nstep').count() > 0, `${w}px ${h}: and what George suggests is secondary`, await solid(d, '.sg'));
        ok(await d.evaluate(w0 => document.documentElement.scrollWidth <= w0 && [...document.querySelectorAll('.phead a, .phead button')].every(e => { const r = e.getBoundingClientRect(); return r.right <= w0 && (w0 > 700 || !e.matches('button, .btn') || Math.round(r.height) >= 44); }), w), `${w}px ${h}: nothing runs off, and presses are 44px high`); }
      await go(d, `robot/${SHOP}/machine`); await wait(d); ok(/Comment/.test(await text(d, '.phead')) && /Note a cause/.test(await text(d, '.phead')), 'Comment and Note a cause stay');
      await d.click('#page .phead .nstep'); await d.click('dialog [data-answer=right]'); await d.waitForTimeout(700); ok(await text(d, '#page .phead .nstep') === REC && await d.evaluate(() => !!document.activeElement.closest('.phead') && document.activeElement.matches('.nstep')), `${w}px: it goes on to the next step, with focus on it`, await focus(d)); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close(); }
    const m = await spare({ demo: 'mixed' }); await go(m, 'robot/20235300901'); await wait(m); ok(!(await m.locator('#page .phead .nstep').count()), 'one at its normal has none in its head', await text(m, '#page .phead')); await m.context().close();
  });

  // What to do is said once, on the record and on George's cards.
  await part('what to do, once', async () => {
    const d = await spare(); await go(d, `finding/${encodeURIComponent('m:m-pal:Alarms')}`); await d.waitForSelector('#fdAnswer'); await d.check('#fdAnswer [value=right]'); await d.click('#fdAnswer [type=submit]'); await d.waitForSelector('#fdApprove');
    for (const [h, li] of [['machine/m-pal/machine', '.sg-item'], ['agent', '.ax-card']]) { await go(d, h); await wait(d); const row = d.locator(li).filter({ has: d.locator('[data-next=approve]') }).first(), t = await row.innerText(); ok((t.match(/keeps coming up|comes up most/g) || []).length === 1, `${h}: what would be done is said once`, t); }
    await d.context().close();
  });

  // The old Undo goes as the next step starts. A fast double click on "Not a problem" opens one question.
  await part('Undo and a double click', async () => {
    const d = await spare(); await d.click(PICK); await d.click('#ovCard .nstep'); await d.click('dialog [data-answer=right]'); await d.waitForSelector('#undoBar'); await d.click('#ovCard .nstep'); await d.waitForSelector('dialog.fixdlg[open]'); ok(!(await d.locator('#undoBar').count()), 'the repair is being asked for: the old Undo has gone'); await d.context().close();
    const t = await spare(); await go(t, 'tasks'); await t.locator('[data-no]').first().dblclick(); await wait(t); ok(await dialogs(t) === 1, 'a double click on "Not a problem" opens one question', `${await dialogs(t)}`); ok(!t.errs.length, 'no uncaught error', t.errs[0]); await t.context().close();
  });

  // George's opening line is a sentence in every demo.
  await part('George\'s opening line', async () => {
    for (const demo of ['1', 'packing', 'welding', 'mixed']) { const d = await spare({ demo }); await go(d, 'agent'); const s = await text(d, '.ax-say'); ok(/George suggests (one job,|\w+ jobs, the first) (on .+ because [a-z]|because |about )|No job is/.test(s) && !/start with/.test(s), `${demo}: ${s.match(/George suggests.*/)?.[0] || s}`, s); await d.context().close(); }
  });

  // Presses that overlap with a save on its way. A press is worked out when its turn comes, so none is lost, and no press makes a
  // second open task for one problem.
  const rows = async (s, g = 'wkOpen') => { await go(s, 'tasks'); return s.locator(`.wk-grp:has(#${g}) .wk-row .wk-t`).allInnerTexts(); }, noSave = s => s.context().route('**/rpc/monitor_save_settings', r => r.abort()), FIND = `finding/${encodeURIComponent(ISSUE)}`;
  const answered = async s => { await go(s, FIND); await s.waitForSelector('#fdAnswer'); await s.check('#fdAnswer [value=right]'); await s.click('#fdAnswer [type=submit]'); await s.waitForSelector('#fdApprove'); };
  await part('two saves at once', async () => {
    const d = await slowSite(); await go(d, 'tasks'); await d.slow(); await d.click('#wkAddBtn'); await d.fill('#wkAdd [name=title]', 'Sweep up'); await d.click('#wkAdd [type=submit]'); await d.waitForTimeout(100);
    await d.locator(`.wk-row[data-item="${ISSUE}"] .nstep`).click(); await d.click('dialog [data-answer=right]'); await d.waitForTimeout(4200); const t = await rows(d); ok(t.length === 2 && t.some(x => /Sweep up/.test(x)), 'a task added while another press saves: both are kept', t.join(' | ')); ok(!d.errs.length, 'no uncaught error', d.errs[0]);
    await d.reload(); await d.waitForSelector('#page h1'); await wait(d); const again = await rows(d); ok(again.length === 2, 'and both are still there after a reload', again.join(' | ')); await d.context().close();
    const f = await slowSite(); await go(f, 'tasks'); let n = 0; await f.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 700)); await (n++ ? r.fallback() : r.abort()); });
    await f.click('#wkAddBtn'); await f.fill('#wkAdd [name=title]', 'Sweep up'); await f.click('#wkAdd [type=submit]'); await f.waitForTimeout(100); await f.locator(`.wk-row[data-item="${ISSUE}"] .nstep`).click(); await f.click('dialog [data-answer=right]'); await f.waitForTimeout(2600);
    const k = await rows(f); ok(k.length === 1 && !/Sweep up/.test(k[0]), 'a save that fails does not hold up or undo the next', k.join(' | ')); await f.context().close();
  });
  await part('one open task for one problem', async () => {
    const d = await slowSite(); await answered(d); await go(d, 'overview'); await wait(d); if (!(await d.locator('#ovCard').count())) await d.click(PICK); await d.slow(); await d.click('#ovCard .nstep'); await go(d, FIND); await d.waitForSelector('#fdApprove'); await d.waitForTimeout(2300);
    await d.click('#fdApprove [type=submit]'); await d.waitForTimeout(2300); ok(/already/.test(await said(d)) && !/Approved\. It is now/.test(await said(d)), 'approved on the card meanwhile: the finding\'s own Approve says a task is already open', await said(d)); ok(!(await d.locator('#fdApprove').count()) && await d.locator('#fdRepair').count() === 1, 'and shows what is next');
    const t = await rows(d); ok(t.length === 1, 'and there is one task', t.join(' | ')); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
    const at = Math.floor(Date.now() / 1000), site = await STAGES.trial(), task = { by: 'x', issue: ISSUE, source: 'person' }; site.settings.work = [{ ...task, id: 'wB', title: 'Second task', at: at - 7200, state: 'open' }, { ...task, id: 'wA', title: 'First task', at: at - 9 * 86400, state: 'done', closedAt: at - 8 * 86400, closedBy: 'x' }];
    const r = await spare({ trial: site }); await go(r, 'tasks'); await r.click('[data-reopen="wA"]'); await r.waitForTimeout(700); ok(/already an open task/.test(await said(r)), 'Reopen beside an open task says there is one', await said(r)); ok(await r.evaluate(() => document.activeElement.closest('.wk-row')?.innerText.includes('Second task')), 'and the focus is on it');
    const o = await rows(r); ok(o.length === 1 && /Second/.test(o[0]), 'and the done one stays done', o.join(' | ')); await r.context().close();
  });
  await part('the finding\'s page after it was left', async () => {
    const d = await slowSite(); await go(d, FIND); await d.waitForSelector('#fdAnswer'); await d.check('#fdAnswer [value=right]'); await d.slow(); await d.click('#fdAnswer [type=submit]'); await d.waitForTimeout(150); await leave(d, 'map'); const over = await mapStays(d);
    ok(!over, 'an answer saved slowly on the finding\'s page is not drawn over the map', over); ok(/Saved as a real problem/.test(await said(d)), 'and it still says it is saved', await said(d)); await d.context().close();
    const f = await slowSite(); await go(f, FIND); await f.waitForSelector('#fdAnswer'); await f.check('#fdAnswer [value=right]'); await f.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 900)); await r.abort(); }); await f.click('#fdAnswer [type=submit]'); await f.waitForTimeout(100); await leave(f, 'map'); await f.waitForTimeout(1600);
    ok(/Not saved/.test(await said(f)), 'and one that fails after the page was left says so', await said(f)); await f.context().close();
  });
  // Two arms of the shop on their own have work that George suggests, for "Done" and "Dismiss": the second is switched off for
  // every night shift, and its reader says so. (Nights with no readings would be left out, and suggest nothing.)
  const withNights = (hours, [all, days]) => { const own = hours.filter(h => h.robot.serial === days), has = new Set(own.map(h => h.periodFrom)), one = own[0];
    return [...hours, ...hours.filter(h => h.robot.serial === all && !has.has(h.periodFrom)).map(h => ({ ...one, periodFrom: h.periodFrom, periodTo: h.periodTo, summary: { ...one.summary, from: Date.parse(h.periodFrom) / 1000, to: Date.parse(h.periodTo) / 1000, poweredMinutes: 0, productiveShare: 0, maxTemperature: [], cycles: [], grips: [], stops: [], energyWh: 0, idleWh: 0 } }))].sort((x, y) => Date.parse(x.periodFrom) - Date.parse(y.periodFrom)); };
  const pair = async () => { const { demoSite } = await import('../../monitor/demo-site.mjs'), s = demoSite({ factory: 'shop' }), two = ['20235300101', '20235300102']; return { name: 'Trial site', settings: { eurPerPart: 3.5, shifts: s.settings?.shifts, timezone: 'Europe/Dublin' }, hours: withNights(s.hours.filter(h => two.includes(h.robot.serial)), two), events: s.events.filter(e => two.includes(e.robot?.serial)).slice(-40) }; };
  await part('Done on something taken on meanwhile', async () => {
    const d = await spare({ trial: await pair(), block: /\/areas-/ }); await d.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 1500)); await r.fallback(); }); await d.locator('[data-sok]').first().click(); await d.waitForTimeout(100); await leave(d, 'today');   /* the areas are held back: this site's missing readings would put the suggestion past Today's first three */ await d.waitForSelector('.todo li [data-todo^="h:"]'); await d.waitForTimeout(6000);
    await d.locator('.todo li [data-todo^="h:"]').first().click(); await d.waitForTimeout(2600); ok(/Closed: /.test(await said(d)), '"Done" on Today says which task it closed', await said(d)); const o = await rows(d), done = await rows(d, 'wkDone'); ok(!o.length && done.length === 1, 'and that task is done, not open', `${o.join(' | ')} / ${done.join(' | ')}`); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
  });
  await part('Dismiss that is not saved', async () => {
    const d = await spare({ trial: await pair() }); await go(d, 'tasks'); await noSave(d); await d.locator('[data-dismiss]').first().click(); await d.locator('.nysno[type=submit]').click(); await d.waitForTimeout(900);
    ok(/Not saved/.test(await said(d)), 'Dismiss on Tasks says when it is not saved', await said(d)); ok(!d.errs.length, 'and nothing is left uncaught', d.errs[0]); await d.context().close();
  });

  // A form drawn before a save landed, a window closed while it saves, a second press, and leaving with a save on its way.
  const kept = s => (s.row.settings.work || []).map(t => `${t.title}/${t.state}`), addOne = async (s, title) => { await s.click('#wkAddBtn'); await s.fill('#wkAdd [name=title]', title); await s.click('#wkAdd [type=submit]'); };
  await part('Settings drawn before a save landed', async () => {
    const d = await slowSite(); await go(d, 'tasks'); await d.slow(); await addOne(d, 'Sweep up'); await go(d, 'settings'); await d.waitForTimeout(2200); await d.fill('[name=priceEurPerKwh]', '0.31'); await d.locator('#settingsForm').evaluate(f => f.requestSubmit()); await d.waitForTimeout(2200);
    ok(kept(d).join() === 'Sweep up/open' && d.row.settings.priceEurPerKwh === 0.31, 'saving Settings keeps a task saved since the form was drawn', `${kept(d)} ${d.row.settings.priceEurPerKwh}`);
    await d.fill('[name=priceEurPerKwh]', ''); await d.locator('#settingsForm').evaluate(f => f.requestSubmit()); await d.waitForTimeout(2200); ok(d.row.settings.priceEurPerKwh === undefined && kept(d).length === 1, 'and a field put back as it was is saved too', `${d.row.settings.priceEurPerKwh}`);
    await go(d, 'settings'); await d.fill('[name=labourEurPerHour]', '41'); await d.locator('#settingsForm').evaluate(f => f.requestSubmit()); await d.waitForTimeout(100); await leave(d, 'money'); await d.click('dialog[open] [value=yes]'); await d.waitForSelector('#moneyForm'); const was = await d.inputValue('#moneyForm [name=labour]'); await d.waitForTimeout(2200);
    if (await d.locator('#moneyForm').count()) { await d.locator('#moneyForm').evaluate(f => f.requestSubmit()); await d.waitForTimeout(2200); ok(d.row.settings.labourEurPerHour === 41, 'nor does Money put back an old labour rate', `${was} ${d.row.settings.labourEurPerHour}`); } else ok(false, 'Money was left'); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
  });
  await part('a repair while it saves', async () => {
    const at = Math.floor(Date.now() / 1000), site = await STAGES.trial(); site.settings.work = [{ id: 'w1', title: 'Safety stops', issue: ISSUE, source: 'person', by: 'x', at: at - 600, state: 'open' }];
    const d = await spare({ trial: site }); await d.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 2500)); await r.fallback(); }); await go(d, 'tasks'); await d.locator('[data-close="w1"], .wk-row[data-item] .nstep').first().click(); await d.locator('dialog.fixdlg input[name=what]').nth(1).check(); await d.click('dialog.fixdlg [type=submit]'); await d.waitForTimeout(200);
    await d.locator('dialog.fixdlg .askrow .secondary').click({ force: true, timeout: 1000 }).catch(() => {}); for (let i = 0; i < 3; i++) { await d.keyboard.press('Escape'); await d.waitForTimeout(120); } ok(await dialogs(d) === 1, 'the repair\'s window stays open while it saves, whatever is pressed');
    await d.waitForTimeout(3000); ok(!(await dialogs(d)) && (d.row.settings.fixes || []).length === 1 && kept(d).join() === 'Safety stops/done', 'then it closes, with one repair', `${(d.row.settings.fixes || []).length} ${kept(d)}`); ok(!d.errs.length, 'no uncaught error', d.errs[0]); await d.context().close();
    const f = await spare(); await f.click(PICK); await f.click('#ovCard .nstep'); await f.click('dialog [data-answer=right]'); await wait(f); await f.click('#ovCard .nstep'); await f.waitForSelector('dialog.fixdlg[open]'); await f.keyboard.press('Escape'); await wait(f); ok(!(await dialogs(f)), 'Escape still closes it before it saves'); await f.context().close();
  });
  await part('a service marked done twice', async () => {
    const site = await STAGES.trial(); site.settings.service = { everyHours: 60 }; const d = await spare({ trial: site }), n = []; d.on('request', r => { if (/monitor_log_activity/.test(r.url()) && r.method() === 'POST') n.push(1); }); await d.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 2000)); await r.fallback(); });
    await go(d, 'today'); const id = await d.locator('.todo [data-todo$=":service"]').first().getAttribute('data-todo'); await d.click(`[data-todo="${id}"]`); await d.waitForTimeout(100); await go(d, 'tasks'); await d.locator(`.wk-row[data-item="${id}"]`).locator('[data-next=settle], [data-settle]').first().click(); await d.waitForTimeout(5500);
    ok(kept(d).length === 1 && n.length === 1, 'done on Today, then on Tasks while it saves: one entry, one line in the log', `${kept(d)} ${n.length}`); ok(/changed since/.test(await said(d)), 'and the second press says it has changed', await said(d)); await d.context().close();
  });
  await part('leaving while a save is on its way', async () => {
    const d = await slowSite(), asked = []; d.on('dialog', q => { asked.push(q.type()); q.dismiss(); }); const pick = v => d.evaluate(x => { const e = document.getElementById('sitePick'); e.value = x; e.dispatchEvent(new Event('change')); }, v);
    await go(d, 'tasks'); await d.slow(); await addOne(d, 'Sweep up'); await d.waitForTimeout(100); await d.locator(`.wk-row[data-item="${ISSUE}"] .nstep`).click(); await d.click('dialog [data-answer=right]'); await d.waitForTimeout(100);
    d.evaluate(() => location.reload()).catch(() => {}); await d.waitForTimeout(500); ok(asked.join() === 'beforeunload', 'a reload asks first', asked.join()); const mine = await d.evaluate(() => document.getElementById('sitePick')?.value); await pick('demo'); await d.waitForTimeout(500); ok(asked.length === 2, 'so does another factory', asked.join());
    ok(!/demo=/.test(d.url()) && mine !== 'demo' && await d.evaluate(() => document.getElementById('sitePick')?.value) === mine, 'and staying leaves the factory as it was', d.url()); await d.waitForTimeout(3600); ok(kept(d).length === 2, 'both saves then land', kept(d).join()); await d.reload(); await d.waitForSelector('#page h1'); ok(asked.length === 2, 'and nothing is asked once they have', asked.join()); await d.context().close();
    const two = await spare({ trial: await STAGES.trial() }), q = []; two.on('dialog', x => { q.push(1); x.accept(); }); await two.context().route('**/rest/v1/monitor_sites**', r => r.request().method() === 'OPTIONS' ? r.fallback() : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify([two.row, { ...two.row, id: 'site-2', name: 'Second site' }]) }));
    await two.reload(); await two.waitForSelector('#page h1'); await wait(two); await go(two, 'tasks'); await two.evaluate(() => { const e = document.getElementById('sitePick'); e.value = 'site-2'; e.dispatchEvent(new Event('change')); }); await two.waitForTimeout(2500); await two.waitForSelector('#page h1');
    ok(!q.length && await two.evaluate(() => `${document.getElementById('sitePick').value} ${localStorage.getItem('assay-site')} ${location.search}${location.hash}`) === 'site-2 site-2 #/tasks', 'another factory still opens, on the same page, with nothing asked', `${q.length} ${two.url()}`); await two.context().close();
  });
  await part('the TV board\'s refresh', async () => {
    const d = await spare({ trial: await STAGES.trial() }); await d.addInitScript(() => { const s = window.setInterval; window.setInterval = (f, ms, ...a) => s(f, ms === 3e5 ? 1200 : ms, ...a); }); await d.reload(); await d.waitForSelector('#page h1'); await wait(d);
    await go(d, 'tasks'); await addOne(d, 'Sweep up'); await wait(d); await go(d, 'tv'); await d.waitForTimeout(3000); ok(await d.locator('#tvClock').count() === 1, 'the board is still there after a refresh'); await go(d, 'tasks'); await addOne(d, 'Second'); await wait(d); ok(kept(d).length === 2, 'what was saved before the TV board refreshed is kept by the next save', kept(d).join()); ok(!d.errs.length, 'no uncaught error', d.errs[0]);
    await go(d, 'tv'); await d.context().route('**/rest/v1/monitor_uploads**', async r => { await new Promise(x => setTimeout(x, 900)); await r.fallback(); }); await d.waitForTimeout(1500); await leave(d, 'map'); const over = await mapStays(d, 2600); ok(!over, 'and a refresh that ends after the board was left is not drawn over the map', over); await d.context().close();
  });
  await part('Dismiss pressed twice', async () => {
    const d = await spare({ trial: await pair() }), n = []; d.on('request', r => { if (/monitor_log_activity/.test(r.url()) && r.method() === 'POST') n.push(1); }); await go(d, 'tasks'); await d.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 800)); await r.fallback(); });
    await d.locator('[data-dismiss]').first().click(); await d.locator('.nysno[type=submit]').evaluate(b => { b.click(); b.click(); }); await d.waitForTimeout(2600); ok(n.length === 1, 'Dismiss pressed twice is dismissed once', `${n.length}`); await d.context().close();
  });

  await part('a repair whose log line gets no answer', async () => {
    const at = Math.floor(Date.now() / 1000), site = await STAGES.trial(); site.settings.work = [{ id: 'w1', title: 'Safety stops', issue: ISSUE, source: 'person', by: 'x', at: at - 600, state: 'open' }];
    const d = await spare({ trial: site }); await d.context().route('**/rpc/monitor_log_activity', r => r.request().method() === 'POST' ? undefined : r.fallback()); await go(d, 'tasks'); await d.locator('[data-close="w1"], .wk-row[data-item] .nstep').first().click(); await d.locator('dialog.fixdlg input[name=what]').nth(1).check(); await d.click('dialog.fixdlg [type=submit]'); await d.waitForTimeout(3000);
    ok(!(await dialogs(d)) && (d.row.settings.fixes || []).length === 1, 'its window closes once it is saved', `${await dialogs(d)} ${(d.row.settings.fixes || []).length}`); ok(/Recorded/.test(await said(d)) && !/Not saved/.test(await said(d)), 'and it is said to be recorded', await said(d)); await d.context().close();
  });
  await part('a repair recorded on a timeline', async () => {
    const at = Math.floor(Date.now() / 1000), site = await STAGES.trial(); site.settings.work = [{ id: 'w1', title: 'Safety stops', issue: ISSUE, source: 'person', by: 'x', at: at - 600, state: 'open' }];
    const d = await spare({ trial: site }); await d.context().route('**/rpc/monitor_log_activity', async r => { await new Promise(x => setTimeout(x, 300)); await r.fallback(); }); await go(d, `robot/${SHOP}/timeline`);
    await d.locator('#page .nstep').first().click(); await d.locator('dialog.fixdlg input[name=what]').nth(1).check(); await d.click('dialog.fixdlg [type=submit]'); await d.waitForTimeout(1500);
    ok(/Repaired: /.test(await text(d, '#page')), 'a repair recorded on a robot\'s timeline shows there at once', (await text(d, '#page')).slice(0, 300)); await d.context().close();
  });
  await part('leaving the TV board', async () => {
    const d = await spare({ trial: await STAGES.trial() }), asked = []; d.on('dialog', q => { asked.push(q.type()); q.accept(); }); await d.addInitScript(() => { const s = window.setInterval; window.setInterval = (f, ms, ...a) => s(f, ms === 3e5 ? 800 : ms, ...a); }); await d.reload(); await d.waitForSelector('#page h1'); await wait(d);
    let reads = 0; await d.context().route(/monitor_sites\?select=settings/, async r => { reads++; await new Promise(x => setTimeout(x, 3000)); await r.fallback().catch(() => {}); }); await go(d, 'tv'); await d.click('#page h1'); await d.waitForTimeout(1800); await d.reload(); ok(reads && !asked.length, 'nothing is asked while it only reads', `${reads} ${asked.join()}`); await d.context().close();
  });
  await part('Settings saved twice after another page', async () => {
    const site = await STAGES.trial(); site.settings.labourEurPerHour = 35; const d = await spare({ trial: site }); await go(d, 'money'); await d.waitForSelector('#moneyForm'); await d.context().route('**/rpc/monitor_save_settings', async r => { await new Promise(x => setTimeout(x, 1200)); await r.fallback(); });
    await d.fill('#moneyForm [name=labour]', '41'); await d.locator('#moneyForm').evaluate(f => f.requestSubmit()); await d.waitForTimeout(80); await go(d, 'settings'); const drew = await d.inputValue('#settingsForm [name=labourEurPerHour]'); await d.waitForTimeout(1500);
    ok(await d.locator('#settingsForm').count() === 1, 'figures saved slowly on Money are not drawn over Settings'); ok(/Figures saved/.test(await said(d)), 'and are said to be saved', await said(d)); if (!(await d.locator('#settingsForm').count())) { await d.context().close(); return; }
    const save = async v => { await d.fill('[name=priceEurPerKwh]', v); await d.locator('#settingsForm').evaluate(f => f.requestSubmit()); await d.waitForTimeout(1700); return `${d.row.settings.labourEurPerHour} ${d.row.settings.priceEurPerKwh}`; };
    const one = await save('0.31'), two = await save('0.32'); ok(drew === '35' && one === '41 0.31' && two === '41 0.32', 'Settings saved twice keeps the labour rate set on Money', `${drew}, ${one}, ${two}`);
    await d.fill('[name=hookChat]', 'https://hooks.slack.com/services/x'); await d.click('#hookTest'); await d.waitForTimeout(1700); const three = await save('0.33'); ok(three === '41 0.33' && d.row.settings.hooks?.chat, 'and so does a save after "Send a test"', three); await d.context().close();
  });
  await part('signing out with a save that fails', async () => {
    const d = await spare({ trial: await STAGES.trial() }); d.on('dialog', q => q.accept()); await go(d, 'tasks'); let n = 0; await d.context().route('**/rpc/monitor_save_settings', async r => { n++; await new Promise(x => setTimeout(x, 1200)); await r.abort(); }); await addOne(d, 'Sweep up'); await d.waitForTimeout(80); await go(d, 'account'); await d.click('#signOut'); await d.waitForTimeout(2200);
    const inn = () => d.evaluate(() => !!JSON.parse(localStorage.getItem('assay-session'))); ok(n === 1 && await d.locator('#signOut').count() === 1 && /press Sign out again/.test(await said(d)), 'it stays on the page and says a change was not saved', await said(d)); ok(await inn(), 'still signed in');
    await d.evaluate(() => { window.stays = 1; }); if (await d.locator('#signOut').count()) await d.click('#signOut'); await d.waitForTimeout(1500); ok(!(await d.evaluate(() => window.stays)), 'pressing it again signs out'); await d.context().close();
  });

  const errs = all.flatMap(x => x.errs); ok(!errs.length, 'no errors', errs[0]);
  await b.close(); console.log(bad ? `${bad} FAILED` : 'next step: all fine'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
