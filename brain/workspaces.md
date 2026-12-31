# The four workspaces

Command, Work, Site and Infrastructure. Built with `HALBERD_WORKSPACES=1`, off by default.

- `site/app/workspaces.js` holds the menus and which workspace an address belongs to. Add a new page there as well as in the usual menu ([[site-layout]]).
- Use `__WORKSPACES__` itself in `app.js`. Through a const, the bundler keeps the lazy pages in the off build.
- `start()` in `app.js` touches `#factoriesLink`, so the header hides it and never removes it.
- `.top svg` rules do not reach the new buttons: give a new header icon its own size.
- `pages/workspaces.cjs` builds its own site with the switch on. After pressing a workspace, wait for `#wsSwitch` to name it: the old menu stays for a moment and gives false passes. See [[checks]].
- Keep code for the switched-on build in its own module and choose with `__WORKSPACES__ ? a : b`. A local function used only when it is on stays in the off build.
- `pages/spacepages.cjs` checks how the first pages read. Wait for the figures before `whole()`: the loading page has a title too.
- Look at the pictures of the failing states as well. Every check passed while a warning mark filled the page, and while a type size that does not exist (`--fs-h1`) made the main figures the smallest.
- The Inbox is `inbox-view.js`: short rows, with each item's full Tasks row in the side panel, so `tasks-page.js` binds both. Look rows up by `.ib-row`: the open item's id is on the page twice.
- An item that has gone must leave the address too, or Undo brings it back with its panel open.
- What the header's count needs is start-up code. Keep it in a module that imports nothing large (`inbox-jobs.mjs`), and measure the off build after every slice: it must match `main`.
- How fresh a reading is comes from `monitor/freshness.mjs` only. Pages use `fresh.js`; never compare a reading with the newest one on the site, or a lone silent robot looks fine.
- A check that ages readings must move the times inside each summary as well as its period, or records show the old clock.
- When the shared file passes 60 KB, give a module its own file with `APART` in `tools/build-site.mjs`. Measure requests too: a module that imports others adds several.
