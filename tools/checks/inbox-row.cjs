// The Inbox's rows are short: the rest of an item (its owner and due form, checklist, Done, Not a problem, Dismiss, Put back, Reopen) is in
// the side panel that its title opens. show(page, row): opens it if it isn't open, and gives the item's full row there.
exports.show = async (p, row) => {
  const li = (typeof row === 'string' ? p.locator(row) : row).first(), t = li.locator('.ib-t');
  await li.evaluate(e => { const d = e.closest('details'); if (d) d.open = true; });
  if (await t.getAttribute('aria-expanded') !== 'true') await t.click();
  await p.waitForSelector('#ibPanel .wk-row'); return p.locator('#ibPanel .wk-row');
};
// Presses a page in the menu of the workspace that is open. On a phone the last ones are behind More.
exports.viaMenu = async (p, page) => { const a = p.locator(`#tabs a[data-page="${page}"]:visible`); if (!await a.count()) await p.click('#wsRest'); await a.first().click(); };
