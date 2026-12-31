// A page whose code comes late must not draw over the page the person has gone on to. Each page's code is held back two seconds when it is
// first asked for, and the person moves on before it is there. Found on the live site: Tasks drew over an open drawing.
const { chromium } = require('playwright');
const BASE = process.argv[2];
(async () => {
  const b = await chromium.launch(); let bad = 0;
  // Three at a time: ten pages opened at once left the checks beside this one waiting.
  const todo = ['tasks', 'findings', 'fleet', 'reports', 'approvals', 'agent', 'stock', 'orders/plan', 'orders/work', 'orders/drawings'], one = async first => {
    const next = first.startsWith('orders') ? 'orders/cells' : 'orders', p = await (await b.newContext()).newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); await p.addInitScript(() => localStorage.setItem('halberd-tour', 'done'));
    await p.goto(`${BASE}app/?demo=1#/${next}`); const there = `#page .od-tabs a[href="#/${next}"][aria-current]`; await p.waitForSelector(there, { timeout: 60000 });
    let held = 0; await p.route(/\/app\/.*\.js(\?.*)?$/, async r => { held++; await new Promise(x => setTimeout(x, 2000)); await r.continue().catch(() => {}); });
    await p.evaluate(h => { location.hash = `#/${h}`; }, first); await p.waitForTimeout(250); await p.evaluate(h => { location.hash = `#/${h}`; }, next);
    await p.waitForTimeout(6000); const ok = await p.locator(there).count() && !errs.length;
    if (!ok) bad++; console.log(`${ok ? 'ok   ' : 'FAIL '} ${first}, left before it came (${held} files held back): the page gone on to stays${ok ? '' : `. Saw ${await p.locator('#page h1').innerText().catch(() => 'nothing')} ${errs}`}`);
    await p.context().close();
  };
  await Promise.all([1, 2, 3].map(async () => { while (todo.length) await one(todo.shift()); }));
  await b.close(); process.exit(bad ? 1 : 0);
})();
