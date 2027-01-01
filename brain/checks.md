# Checking the app

- **While working, run only what you touched:** `node --test monitor/<file>.test.mjs`, then `node tools/checks/run-all.mjs readers`
  (names match a check's title or file). The full set runs on GitHub when the branch is pushed, on six machines at once, and costs
  nothing here. Before anything goes to `main`, all of it must be green there.
- `npm test` (about a minute), `npm run build`, then `node tools/checks/run-all.mjs` (about ten minutes, three checks at a time;
  speed and the 3D view run alone at the end). Don't rebuild `dist/` while it runs.
- Pushing any branch but `main` runs the same on GitHub ("Test") and publishes nothing. Only `main` publishes.
- **GitHub's machine isn't this one:** no graphics card, slower, and its Python has no Pillow. Read its log, not only its tick: until 23 Dec 2026
  the brand check there measured one page and quietly used old readings for the rest.
- The 3D view opens by itself only where a graphics card draws it (`site/app/graphics.js`). Without one, a frame took up to
  four seconds and the page froze.
- The brand sweep writes to a temporary folder. `--save` keeps a dated record in `brand-check/`.
- esbuild doesn't notice a name that was never imported. Open every page after moving code.
- Read a page's heading with `#page h1`: the hidden sign-in form has an `h1` of its own.
- See the app as a new customer does with `tools/checks/trial-backend.cjs`: signed in, one robot, no shifts set, at four
  stages (no robot yet, day one, three weeks, settled). Most mistakes a demo hides show there.
- That check also refuses words that need a second robot ("the last robot on the line", "all robots"). Use `countedAt`
  (`say.mjs`) for where parts are counted, and `stopDays` (`stops.mjs`) for stops drawn by day, so bars and count agree.
- Overflow, labels and sizes can be measured; a wrong period, a cut placeholder or "0.0" can't. Look at the pictures too.
- A small link keeps its size and takes a press over a larger area: the `::after` rule beside `.linkbtn` in `app.css`.
- A chart in a narrow column needs `class="tline fits"`, or it keeps its 640 px and scrolls.
- Short dates have no comma after the weekday: "Fri 11 Dec, 08:00".
- A check never assumes one order size or date gives the same plan every weekday: the orders check tries several sizes.
- A check never dates something "five days ago" in the demo: its stops move with the clock and the weekday (the problem began four to six days back). Read the date from the page. A fixed age passed at 07:30 and stopped a release at 11:37 on the same code (25 Dec 2026).
- A page check that passes on this computer can fail on the live site, where the later code arrives later: on 31 December 2026 the page was drawn again over a "why" box someone had just opened. A new form or box that opens on a page goes in the list in `inUse` (`site/app/app.js`). It is looked at when a redraw starts and again when the page is written, because a redraw waits for records in between. `pages/openbox.cjs` presses in that gap on a slowed browser.
- The sample data changes with the hour: at 16:00 UTC a trial site also holds a problem that went back to normal by itself. A check reads the row it means, never only a count of one. To see a check at another hour, load a script before it that moves `Date` in Node and in the page.
- A button under the mouse pointer has another colour. Move the pointer away before asking which button is the solid one.
- Just after a shift changes, the newest shift is an hour or two long: a check that plays or counts through one picks a finished shift.
- A check works out "this month" and "last month" from the clock: December 2026 written into the profit check would have stopped every release from 1 January 2027.
- Before writing a new file, look whether its name is taken: `monitor/steps.mjs` was overwritten once and had to come back from git.
- On the live site a page's code comes slower than here, so a page left before it came drew over the next one. `still()` in `app.js` stops that; `tools/checks/late.cjs` holds the code back to test it. A check that passes here and fails live: look for what draws, and when.
- With the earlier menu (`HALBERD_WORKSPACES=0`), a page keeps the bar of the section it belongs to. Maintenance, Safety and Financials belong to Records, so the Records bar (`.sectabs.keep`) stays over them at every width; only Overview, Fleet and Production have the row of six lenses. A bar that changes when you press it hides the other pages. `old-rows.cjs`, run by `pages/oldmenu.cjs`, presses through all nine.
- A check that needs a page to be behind (an old button after a save elsewhere) lets the rest of the site load first. On a slow runner it arrived after the save, the page was drawn again and was right, and the old button was gone.
- To repeat a failure that only a slow computer has: hold back a file with `route()`, or slow the browser with `Emulation.setCPUThrottlingRate`. Running it again and hoping hides a fault a person with a slow laptop meets.
- In the first hour of a month the demo has no readings in that month yet, and pages say so. A check that reads a month's figures has to allow for it.
- Adding a check changes which checks share a machine, so an old one can run short of time. On 1 January 2027 that made the open-box check wait too long, and its browser stayed open, so the run hung with no message. `run-all.mjs` now stops a check after 6 minutes and names it. A check's last `catch` calls `process.exit(1)`, and it opens at most two slowed-down pages at once.
- A check that opens the 3D floor goes in `ALONE` in `run-all.mjs`. Beside two other checks on GitHub's machine, opening it took over 20 seconds, and so did a click on the page next to it.
- The pretend site with a missing day (`trial-backend.cjs`) moves with the calendar. A failure there on one weekday may be real: split days at local midnight (`dayStartOf`), never at the hour the data ends.
