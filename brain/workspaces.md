# The four workspaces

Command, Work, Site and Infrastructure. Built with `HALBERD_WORKSPACES=1`, off by default.

- `site/app/workspaces.js` holds the menus and which workspace an address belongs to. Add a new page there as well as in the usual menu ([[site-layout]]).
- Use `__WORKSPACES__` itself in `app.js`. Through a const, the bundler keeps the lazy pages in the off build.
- `start()` in `app.js` touches `#factoriesLink`, so the header hides it and never removes it.
- `.top svg` rules do not reach the new buttons: give a new header icon its own size.
- `pages/workspaces.cjs` builds its own site with the switch on. After pressing a workspace, wait for `#wsSwitch` to name it: the old menu stays for a moment and gives false passes. See [[checks]].
