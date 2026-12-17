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

## Page patterns in the command centre (since 13 Dec 2026)

- Every page runs Summary (KPI cards), then Analysis (the main chart), then Records (the table behind it). Plan and
  checklist: `docs/operating-platform-plan.md`.
- An `h2` inside a page's markup becomes a card around what follows it. For a label inside a card, use
  `<p class="fsec">`, not a heading.
- Don't add a `top` class to a card row: `.top` is the site header's class.
- Charts are inline SVG inside `<div class="tline">`. Draw them in a viewBox about 1000 wide so the text keeps its size
  once it is scaled to the card. Every mark is a link (`<a>` with a `<title>`) to the record behind it.
- Status is always `sigIcon` with a word (`stat` or `ptag2`). Figures say whether they are measured, calculated,
  estimated or projected with `basis(k)` (Financials, Intelligence). On Safety, colour is kept for emergency stops.
- The Safety page's checks only cover what Halberd can see in its own data and settings. Don't add any check it
  can't verify, such as risk assessments or training.
- Analytics was merged into Intelligence on 13 Dec 2026: `#/analytics` redirects, and the analysis half is
  `analysisHtml`/`analysisInit` in `command.js`, filtered by `anView` (`k` kind, `n` days, `m` measure).
- Card rows stretch so the cards in a row end level. Never put `top` on a `.cards` row: it picks up the header's
  border and stops the stretch. A hidden data table (`table.vh`) needs `display: block`, or the page grows to fit it.
- Map (`mapPage` in `command.js`): an area's type comes from `areaKind(a)` (its saved `kind`, else a guess from its
  name), so charging docks and restricted zones don't depend on how an area is named. The floor plan editor saves to
  settings `areas` (name, kind, x, y, w, h) and `place` (robot or machine key to area name). Mobile robots and humanoids
  still stand where their own software says. While editing, `mapView.draft` drives the plan, so the preview is live.
- `table.stack-sm` hides its `thead` (or a first row of `th`) on phones. Hiding plain `tr:first-child` used to drop
  the first data row from any table that has a `thead`.
- A robot that is still learning has no `outcome`, so `armRows` works out uptime and utilisation from the canonical
  `tally` for the window. Learning robots still get no findings, and the panel says so with `learnNote`.
- The weekly report's headline verdict must cover the wear trend and spares, not just this week's findings
  (`wearVerdict` in `monitor/wear.mjs`, passed to `renderReport`): a spare due within a week is Act now.
  The 404 inlines the Halberd lockup from `brand-kit/brand/` at build time; it used to carry the old ASSAY mark.

## Connections (since 16 Dec 2026)

- `#/connections` (`site/app/connections-page.js`) draws `monitor/connections.mjs`: one list of connections with a state
  (Live, Simulated, Disconnected, Needs setup, Planned), per-asset data-quality checks, and the equipment list CSV import.
- Demo sites are never Live. OPC UA and MQTT stay Planned until a gateway report appears in `data.gateway` or settings
  `gateway.connectors`. Webhooks are Needs setup unless settings `hooks` has them (never in a demo).
- The equipment list is kept in localStorage per site (`halberd.equipment.<site id>`): the Factory Workspace has no
  equipment store and is not linked to a monitoring site.
- Plain `<button>` with no class picks up the brass primary style: give filter buttons `ktab` (or another segmented class).

## Agent-first sidebar (since 17 Dec 2026)

- The rail is grouped Work, Factory, Understand, Configure (doc 15, section 5.2). `#/tasks` is work for people
  (`site/app/work-page.js`, logic in `monitor/work.mjs`); the robot task log moved to `#/worklog` (still `tasksPage`
  in `command.js`). Old in-app links to `#/tasks?robot=` were changed to `#/worklog`.
- A `section` with an `h2` gets the `win` frame on wide pages, so don't give a list inside it its own border.
- Breadcrumbs take the section name from the rail link's text nodes only, so a count badge (`.railn`) stays out.
- The Agent page (`site/app/agent-page.js`) is a two-column desk on the `wide` layout: `.ag-note` (paper colours in its
  own `--p*` variables, white in the light theme) and `.ag-side` (Ask Halberd). Both are excluded from the `win` frames in
  `frameSections`. Its jobs come from `jobSuggestions(kit)` in `work-page.js`, the same list as Tasks and the rail count:
  insights first, then Watch findings only up to three. A plain `<button>` with no class gets the primary style from
  `system.css` (`button:not([class])`), so give note buttons a class.
- Rules are called Routines in the interface; code, routes (`#/rules`) and the `rules` settings key keep the old name.
