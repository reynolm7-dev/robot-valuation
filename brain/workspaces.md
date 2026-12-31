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
