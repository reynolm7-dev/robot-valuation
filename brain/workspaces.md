# The four workspaces

Command, Work, Site and Infrastructure. On in the normal build, live since 1 January 2027. `HALBERD_WORKSPACES=0` builds the earlier menu, which `pages/oldmenu.cjs` keeps tested.

- `site/app/workspaces.js` holds the menus and which workspace an address belongs to. Add a new page there as well as in the usual menu ([[site-layout]]).
- Use `__WORKSPACES__` itself in `app.js`. Through a const, the bundler keeps the lazy pages in the off build.
- `start()` in `app.js` touches `#factoriesLink`, so the header hides it and never removes it.
- `.top svg` rules do not reach the new buttons: give a new header icon its own size.
- The page names in sentences and buttons are changed for the new menu at build time by `tools/page-names.mjs`. Write the earlier name in the source, and add a new one there.
- Jump to is `site/app/jump.js` and loads when it is first opened. A new page goes in its list by being in a menu.
- In a check, an item's buttons are in the Inbox's panel: use `tools/checks/inbox-row.cjs` (`show`, `viaMenu`). Infrastructure's key is `infra`.
- After pressing a workspace, wait for `#wsSwitch` to name it: the old menu stays for a moment and gives false passes. See [[checks]].
- Keep code for the four workspaces in its own module and choose with `__WORKSPACES__ ? a : b`. A local function used only when it is on stays in the off build.
- `pages/spacepages.cjs` checks how the first pages read. Wait for the figures before `whole()`: the loading page has a title too.
- Look at the pictures of the failing states as well. Every check passed while a warning mark filled the page, and while a type size that does not exist (`--fs-h1`) made the main figures the smallest.
- The Inbox is `inbox-view.js`: short rows, with each item's full Tasks row in the side panel, so `tasks-page.js` binds both. Look rows up by `.ib-row`: the open item's id is on the page twice.
- An item that has gone must leave the address too, or Undo brings it back with its panel open.
- What the header's count needs is start-up code. Keep it in a module that imports nothing large (`inbox-jobs.mjs`), and measure start-up after every slice (`budgets.cjs`).
- How fresh a reading is comes from `monitor/freshness.mjs` only. Pages use `fresh.js`; never compare a reading with the newest one on the site, or a lone silent robot looks fine.
- A check that ages readings must move the times inside each summary as well as its period, or records show the old clock.
- When the shared file passes 60 KB, give a module its own file with `APART` in `tools/build-site.mjs`. Measure requests too: a module that imports others adds several.
- The side menu is `workspace-bar.js`. Its sections are `groups` in `workspaces.js`, its icons are symbols in `site/app/menu.svg` named by the page's address (a slash becomes a dash). A new page needs both, and `monitor/spaces.test.mjs` fails without a section.
- The numbers beside pages come from `page-counts.js`: urgent (Act now) items only, as the owner chose, adding up to what the Inbox has to act on. A new area in `areas.js` needs a line there, or its items land on Maintenance. They show only once every area is in.
- The workspace switch is moved by script between the menu (wide) and the header (720px and under). In a check, read `#wsSwitch .ws-name`, and `#tabs .ws-items [aria-current]` for the open page, as the switch's own menu has an `aria-current` too.
- Start-up code is at its ceiling. `BUNDLE_META=file npm run build` shows what each start file holds; `machine-words.js` is split from `machines-ui.js` for this.
