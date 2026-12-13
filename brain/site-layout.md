# Site layout (since 7 Dec 2026)

- The published site (`site/`) is monitoring only: landing, sample report, brand assets, privacy, terms.
- The marketplace, valuation desk, task finder (`server/`, `api/`) and price tools were deleted on 7 Dec 2026. They
  are in git history (commit 3365228). Don't bring them back unless asked.
- The build injects preview tags at the page's `<link rel="icon">`: every published page needs one, or the build fails.
- Python's `http.server` keeps serving a deleted `dist/` after a rebuild: restart it before taking screenshots, and
  write each screenshot to a new file name (a re-read of the same path can show the old image).

## The app's command centre (since 13 Dec 2026)

- The rail has ten sections plus Settings. Their pages live in `site/app/command.js` (`commandPages(helpers)`);
  `app.js` passes its helpers in and spreads the result into `ROUTES`.
- Old routes still work: `#/home` redirects to `#/overview`, the old Home page is `#/today`, old analytics is
  `#/periods`. `page()` maps old tab names onto the rail so the right section lights up.
- `?demo=mixed` is the mixed-fleet demo. Humanoids and mobile robots in it are simulated (`monitor/fleet.mjs`), and
  every page that shows them carries the simulated note: Halberd reads UR arms only today.
- The humanoid and AMR drawings come from `tools/make-fleet-art.mjs` (Anatomy kit); screenshots for the landing page
  from `tools/make-screens.cjs` (serve `dist/` on 8765 first).
- `npm run check:site` takes several minutes: run it in the background and don't rebuild `dist/` while it runs.
