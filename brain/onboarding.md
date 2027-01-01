# Onboarding

`#/connect/<step>` in `site/app/connect-page.js`: site, robot, pc, check, start. Welcome (`startPage()` in `app.js`) leads to it. Check: `tools/checks/pages/connect.cjs`.

- The settings file's key is shown once by the database and can't be made again. It lives in the page's memory only. Never store, log or put it in the address.
- A new account has no `state.data`, so `#/overview` shows Welcome again until the page is loaded with `./?site=<id>`. The last step links that way.
- The steps past the file work from what has arrived (`setupStatus`), so they can be picked up on another day or computer.
- The Windows steps in `monitor/README.md` are untested on a real factory PC. Halberd hands over the `monitor` folder itself: there is no download for it yet.
