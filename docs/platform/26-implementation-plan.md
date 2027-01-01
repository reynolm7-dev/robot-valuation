# Implementation plan: the factory is the interface

Stage 6 of the design discovery. It turns the approved direction ([25-design-direction.md](25-design-direction.md)) and the approved home-screen prototype into build phases for the app in `site/app/`, with the engine in `monitor/`.

## Checked against the full redesign brief

The founder re-sent the full redesign brief on 20 Dec 2026, after this plan was first written. Its Phases 1 and 2 were already done:

| Brief phase | Status | Where |
|---|---|---|
| 1. Audit: routes, pages, stack, state, data, demo | Done | [23-redesign-baseline.md](23-redesign-baseline.md) |
| 2. Research: three palettes, logo studies, library evaluation, directions | Done; the palette was later replaced by Uccello tempera in the discovery | [24-redesign-architecture.md](24-redesign-architecture.md), `docs/design-references/renaissance/` |
| 3 and 4. Design system and rebuild (Venetian look) | Shipped | Commits dd7b72e to 2984265 |
| 5. Simulated controls | Part 1 shipped | bd568ad |
| Discovery and direction | Done | [25-design-direction.md](25-design-direction.md) |

Four parts of the first draft of this plan conflicted with the brief's acceptance criteria. They are corrected below.

1. **Main headings are kept (criterion 14).** The lenses carry today's section and page names instead of new ones: Overview, Fleet, Production, Maintenance, Safety and Financials. The five sections (Agent, Tasks, Factory, Records, Settings) stay as the minimal expandable navigation. Intelligence is kept as the full list of findings and is not removed.
2. **The overview shows the 4 to 6 key indicators.** They appear as one quiet line of figures in plain type, with no boxes, and each one opens its full view. Everything else appears when you select something.
3. **The demo's simulated controls stay (brief section 8).** In the mixed-fleet demo, the card and panel carry the controls from doc 24 section 6: start and stop, assign task, parameters, availability, maintenance request, schedule, and accept recommendation. Each is labelled Simulated and recorded in the action history. On real sites the same place offers Make task for people, and `controlAdapter('real')` keeps refusing.
4. **Libraries follow doc 24's evaluation.**
   - Motion's vanilla `animate()` is vendored (about 3 KB). It is the one animation library; anything simpler uses CSS.
   - The Lucide icons we use are copied into one SVG sprite.
   - uPlot loads lazily, only for long time series.
   - No Recharts, since the app is not React, and no map library, since the floor is not geographic.
   - Doc 24's performance budgets apply, measured in every phase.

The palette follows the founder's later choice in the discovery: Uccello tempera, with lapis and dusty blue as its Venetian blues and muted green as its blue-green. It stays predominantly light.

## Rules for every phase

- **Small, shippable steps.** Each phase ends with `npm test`, `node tools/build-site.mjs`, `npm run check:site` and a browser walk-through at 1440, 1024, 768 and 390 px. Then it is committed and pushed. Pushing to `main` deploys the live site, so every phase must leave the app working.
- **Logic in the engine, drawing in the app.** New logic goes into pure modules in `monitor/` with tests, which are copied to `site/app/engine/` by the build. The app files only draw and wire events.
- **No new dependencies.** We write our own SVG, use the browser's Web Animations API, and keep the existing charts module. The content policy (`script-src 'self'`) stays as it is.
- **Honesty holds everywhere.**
  - Measured facts are plain type. Inferred and predicted content is italic, with its basis. Simulated content is dashed.
  - Real sites show the latest reading, never invented movement.
  - Approve, Try and Make task create tasks for people. Nothing sends a command to a robot.
- **Old links keep working.** Every hash that is removed redirects to its new place.
- **Nothing is lost.** Each current page keeps its content until its replacement is live and checked.

## Phases

### F0. Engine: layout, issues and plan model (size M)

There are no visible changes in this phase.

- `monitor/layout.mjs`: the floor model.
  - Areas have position and size, and robots and machines are placed inside them.
  - It uses the site's `areas` and `place` settings where they exist (the mixed demo already has `MIXED_AREAS`).
  - Otherwise it generates a tidy grid from the list of areas, so every site gets a floor. This is open decision 5's interim answer.
  - Robots are placed in fixed slots, not at live positions.
- `monitor/issues.mjs`: one ranked list of what needs attention.
  - The issues come from today's insights, fleet rows, service due and safety events.
  - Each issue has a severity (attention, warning, critical), its subject, its consequence (a line or order affected, where we can show the link), the reading, and Halberd's explanation with its basis.
  - Both "Needs you" and the floor marks read from this list.
- `monitor/planmodel.mjs`: what Try uses. It works out an area's rate from its robots against what it needs, built on `planner.mjs` and the phase 5 `sim.mjs` layer. It never mixes with readings.
- Tests for all three, including a site with no areas and a site with no issues.

### F1. Tempera tokens and the floor renderer (size M)

- `site/app/tempera.css`: the colours of the parchment ground, the floor, the walls, the four robot body colours, the severity marks, and lapis on parchment for plans.
  - It becomes the default look. Venetian and classic stay available from Settings until F8.
- `site/app/floor-view.js`: the renderer, grown from the prototype.
  - Slabs with low walls, robots as small solids by type, and area names on the floor.
  - Long grid lines run out to the edges of the screen.
  - Selection dims the rest of the floor.
  - Colours come from classes, so painting turns into drawing as a colour transition.
- It replaces the drawing in `floor.js` and in the Map page, and the old 2D map plan (task #111 is superseded).
- Checks: snapshot tests of the SVG for the three demo sites, and redrawing within the performance budget for 50 objects.

### F2. The new home: horizon bar, floor, Needs you, timeline (size L)

- **Navigation:** the five-section expandable sidebar stays: Agent, Tasks, Factory, Records, Settings. On the floor it starts collapsed to a thin strip, so the floor gets the width.
- **Horizon bar:** holds the site and shift, the lenses (named after today's pages: Overview, Fleet, Production, Maintenance, Safety, Financials), Plan, and Ask or jump (⌘K).
- **Overview becomes the floor.** The Overview heading stays, and `#/map` opens the same floor, full screen.
- **No KPI cards:**
  - One line of 4 to 6 key indicators in plain type: robots working, output against plan, availability, lost output today, open tasks. Each figure opens its full view.
  - "Needs you" sits in the margin.
  - The timeline strip runs along the bottom, built from `timeline-ui.js`.
- Clicking a mark selects it on the floor. The page openings and the drop-cap lead are removed from the home.

### F3. Card, panel and command bar (size M)

- **Card:** attached to the robot, with the reading, Halberd's explanation with its basis, the main action and Why.
- **Panel:** docks on the right and the floor glides aside, keeping the consequence in view. It shows the evidence chart (from `charts.js`), the explanation, the actions and what the task does.
- **Actions create tasks** in the existing Tasks store (`work-page.js`, `agentKit`), with Undo. The task is tracked until the readings confirm it.
- **Mixed-fleet demo controls:** the card and panel also carry the simulated controls from doc 24 section 6. Each one is labelled Simulated, consequential ones show what will change before they apply, and each can be undone. They are recorded in the action history, and their effects reach every page through `sim.mjs`.
  - The existing side panel (`sim-panel.js`) moves into this panel.
- **Recommendations:** they appear on the floor once, and Why expands their evidence. You can accept them (in the demo, a simulated action; on a real site, a task), dismiss them with a reason, or change them before accepting.
- **Command bar:** joins today's Jump to and the Agent's ask. It finds robots, areas, lenses, rooms and actions, and a question opens a conversation beside the evidence.
- **Keyboard:** Escape steps back, arrow keys move between marks, and focus always returns to where you were.

### F4. Lenses and their full views (size M)

- **Financials:** lost output per area, from `economics.mjs` and `business.mjs`. Its full view is today's Financials page.
- **Maintenance:** service-due notes. Its full view is today's Maintenance page.
- **Safety:** arm zones and the day's stops. Its full view is today's Safety page.
- **Fleet and Production:** robot states, and output against plan by area. Their full views are today's Fleet and Production pages.
- **Every full view is rebuilt in the new system:**
  - open sections, with no grids of identical cards
  - tables in a light frame with hairlines
  - charts from `charts.js`, with uPlot where the series is long.
- **Lens switch:** a crossfade of no more than 250 ms, and the selection is kept.

### F5. Robot workspace: Machine, Day, Record (size L)

- **Machine:** a large lapis drawing for each robot type: arm, mobile robot, humanoid, CNC machine and conveyor.
  - They are restyled from `ur-arm.js` and `machine-art.js`, with joints and readings on the drawing and faults hatched in vermilion.
  - This is open decision 6: one drawing per type first.
- **Day:** the shift story as bands, plus one measurement against its limit.
- **Record:** maintenance, faults, costs and configuration.
- **Linked views:** selecting a joint shows its readings, and selecting an event moves the timeline.
- **Routes:** this replaces the `#/robot` and `#/machine` pages, and the old hashes redirect.
- **Labels:** real maker models carry the no-affiliation note.

### F6. Planning: painting becomes drawing (size L)

- Plan, or pressing and holding on empty floor, turns the floor into lapis on parchment in under 0.5 s. A live view stays in the corner and shows any new critical fault.
- Drag changes the proposal. Try runs `planmodel.mjs` against tonight and shows the result in dashed italic. Make task sends the plan for review and assignment.
- **Plans for the whole floor:** moving robots, changing the schedule and changing a workflow are drawn as proposals here. Single-robot controls stay on the card (F3).
- **Finishing task #110:**
  - Move to front on orders.
  - `.simtag` becomes the dashed provenance style.
  - `orderFirst` is either used for the schedule or removed.
- Planning is not offered on phones.

### F7. Remaining pages and clean-up (size M)

- **Remaining pages, rebuilt in the new system under their current sections and headings:** Agent (still opening on a new conversation), Tasks, Reports, Connections, Routines and Settings.
- **Intelligence:** kept as the full list of findings, which are the same issues shown as marks on the floor. Each finding opens its robot on the floor.
- **Factory Workspace:** gets the drawing look as the fleet design workspace's first step. Adding robots, cells and routes comes later, as its own piece of work.
- **Old code:** section tabs and breadcrumbs that no longer apply, the old floor and map drawings, and unused CSS are deleted. The expandable sidebar stays.

### F8. Phone, accessibility, performance and QA (size M)

This phase is also phase 6 QA.

- **Phone:** Needs you first, the floor below, and the card as a bottom sheet.
- **Contrast:**
  - text always sits on a paper plate
  - every mark has an ink edge and a shape
  - the contrast check covers both looks.
- **Keyboard and screen readers:** a full keyboard walk-through, and screen reader names for every mark and robot.
- **Performance budgets** (doc 24 section 7), measured in every phase:
  - LCP 2.5 s or less on a mid phone
  - INP 200 ms or less
  - CLS 0.05 or less
  - start-up JavaScript 180 KB or less
  - selection on the floor within 100 ms.
- **The brief's 18 acceptance criteria and six evaluation criteria:** checked page by page against the baseline in doc 23, so no capability is silently removed.
- **The old looks:** decide whether venetian and classic stay. This goes with open decision 1, the dark theme.
- **Docs:** update the design system docs (`10-design-system.md` and the in-app System page) to the new components.

## Progress

- **F0 done (20 Dec 2026).** `monitor/layout.mjs` (the floor plan and where each robot stands; the generated plan for sites without one), `monitor/issues.mjs` (one ranked list, critical, warning and attention, with fact apart from explanation) and `monitor/planmodel.mjs` (Try's rates, always marked simulated), with tests. The Map page's placement now runs on `layout.mjs`.
- **F1 done (20 Dec 2026).** `site/app/tempera.css` is the default palette over the Venetian components (`?look=stone` keeps the stone palette). `site/app/floor-view.js` draws the isometric tempera floor with marks by shape, selection ring and lances, and a plan mode in lapis; it replaced the Map page's 3D drawing, and Floor is now the Map's first view, with the panel beside it. Tested in `monitor/floorview.test.mjs` on the mixed-fleet and generated layouts. `floor.js` stays until F2 moves the Overview onto the floor.
- **F2 done (20 Dec 2026).** The Overview is the floor. A horizon bar holds the title, site, shift and time, the six lenses (linking to today's pages until F4), Plan (the floor as a lapis drawing with each area's width) and Ask or jump (⌘K or Ctrl+K anywhere opens Jump to). Five key figures in plain type each open their page. Needs you in the margin lists the floor's issues (each selects its robot and shows its details; Escape steps back), then late orders and lines under target. The last 24 hours run along the bottom from the site's event log; a mark on a robot selects it. The menu starts folded on the floor and keeps your choice elsewhere; the section tabs give way to the lenses there. The old Overview's chart, fleet table and suggestions stay on Production, Fleet and Intelligence. The tour's first step and the site checks follow the new home.
- **F3 done (20 Dec 2026).** Selecting a robot or machine on the floor opens a card beside it: the issue's title and reading, Halberd's explanation with its basis, the main action (Make a task, or Book the service for service due) and Why. Why docks the panel on the right; the floor narrows and stays in view while it scrolls. The panel holds the issue, what it feeds (the line and its output), the last 14 days of availability and utilisation (`charts.js`), the facts, other findings and, in a demo, the simulated controls: `sim-panel.js` now draws into the panel (`mountSim`), Stop and Take out of service first say what would change, and every control keeps its Undo and its log. Make a task writes to the Tasks store with the issue's id (`work.mjs` `addTask` `issue`), with Undo for ten seconds; once the readings no longer show the issue, Needs you offers to close the task (`fixedTasks`, not within the first hour). Halberd's suggestions sit in Needs you with Accept, Change (edit, then accept) and Dismiss (a reason is asked and kept), each with Undo; Why opens the evidence. Accepting makes a task in the demo as on a real site: a suggestion is not a machine command, so there is no simulated action to take for it. Ask or jump now finds areas and common actions too, and anything typed can go to Halberd as a question (`#/agent?q=`). Escape steps back from the panel to the card to the floor, with focus returning to where you were; arrow keys move between robots on the floor. A stopped line in the demo now counts every unfinished order as late (it was counted as on time).
- **F4 done (20 Dec 2026).** The horizon bar's lenses (Fleet, Production, Maintenance, Safety, Financials) now repaint the Overview floor in place: the selection, the scroll and the focus stay, the hash becomes `#/overview?lens=<name>` (deep links work), and the change takes about 200 ms with a 120 ms fade-in (none under reduced motion). Each lens puts its own notes on the areas, its own issues on the robots and its own margin beside the floor, ending with a link to the full view: Fleet shows what is working per area and dims the machines; Production shows line output against target and late orders; Maintenance shows service due, overdue and open requests; Safety shows the last 24 hours of events and a hatched 2.2 m zone round each arm; Financials shows lost output per area and the net figure, marked as estimated. The full views (Fleet, Production, Maintenance, Safety, Financials) get a lens row under the breadcrumbs with Show on the floor, their key figures are set as open type instead of tiles, and the section's own tabs are not repeated under it. uPlot was evaluated and not added: `charts.js` draws these series well enough and adds nothing to download. A lens switch first took 1.9 s; the profile showed the local-time helpers building a formatter on every call, so `dayStartOf` and `localHour` now cache per zone and quarter hour. The demo's data-quality window is 72 hours, since the shop demo's arms stop at weekends (a time-dependent test failed on Sunday nights). At the user's request the large first letter of each page's lead sentence (the drop cap) is removed everywhere.

- **F5 done (20 Dec 2026).** Every robot and machine page is one workspace with three views. **Machine** is a large lapis drawing of the robot's type (arm, humanoid, mobile robot, or the machine's own kind) with each joint or part ringed and named on the drawing, its latest reading beside it; a part past its limit is hatched in vermilion and one near it gets a dashed gold ring. Choosing a part shows its reading against its normal, the reason for its level (the worst of its last 16 hours, so a part that crossed its limit and came back still says so), 14 days of history with normal and limit lines, and what to do. **Day** shows the shift as coloured bands (working, idle, charging, blocked, starved, fault, maintenance, off) with the day's events marked, then the part chosen on Machine across that day against its limit; picking an event moves a cursor to it on both. **Record** holds maintenance, faults, costs, configuration, notes, timeline and reports. The parts, limits and events come from a new pure engine module, `monitor/workspace.mjs`, with tests. The old robot tabs redirect: health to Machine, profile and production to Day, wear to Maintenance, energy to Faults, records to Reports; `#/robot`, `#/machine` and `#/fleet` keep their addresses. The drawings are the existing ur-arm, fleet and machine art, restyled in lapis on parchment and given named anchor points. Real maker models carry a note that Halberd is not affiliated with the maker. Humanoid and mobile robot pages say their support is in development and that the robot shown is simulated.
- **F6 done (21 Dec 2026).** Planning turns the painted floor into a drawing. Plan opens from the horizon bar's Plan button, from Escape's reverse path, or by pressing and holding empty floor for 650 ms; it is a wide-screen tool (900 px and up) and the button is hidden on phones. In plan the floor loses its colour and issues, mobile robots and humanoids can be dragged to another area (or moved with the To list in the margin, for keyboards), and each move leaves a dashed trace from the old spot to the new one. The margin lists the plan with Take back on each move; **Try** runs the plan through `monitor/planmodel.mjs` (`moveLayout` and `tryPlan`) and says, labelled Simulated, how each area's capacity against its needs changes; **Make task** saves the plan as a task (with an undo) and nothing is sent to a robot. A small inset keeps the live critical count and flags anything new since plan opened, with Back to live. In the demo the Production orders table has Move to the front, which reorders the simulated schedule. Simulated results carry the dashed-square provenance mark. The unused `orderFirst` in `monitor/sim.mjs` was removed. Schedule and workflow proposals beyond Move to the front are left for later. Also: the sign-in plate's caption, the plate's A to D letters, the landing plate's caption and the small "Factory" under the logo were removed.
- **F7 done (21 Dec 2026).** **Intelligence** stays the full list of findings, now with the floor's marks (vermilion diamond for act now, terracotta triangle to watch, gold ring for an opportunity) in place of coloured card edges, and each finding has **See it on the floor**, which opens the overview with that robot's card pinned (`#/overview?sel=`). `insights()` in `monitor/intel.mjs` now gives each finding its robot (`at`) and mark (`sev`), with a test. **Section tabs** that no longer apply are gone: the Insights, Scorecard, Periods, Explore, Reports, Live view and Definitions strip (`anNav`) is removed; those pages stay reachable from the sidebar, Reports and Jump to. **Connections** uses quiet underline tabs for its filter (the selected count was unreadable before) and the dashed Simulated mark. **Agent** loses its boxes: the side notes and the suggested questions sit under fine rules. Tasks, Reports, Routines and Settings already matched the system and were left as they are. **Factory Workspace** is drawn: the process steps appear as stations in lapis ink on parchment, in order, with cycle time and yield, and the slowest step ringed in gold with the most good units an hour it allows (derived, and said so); the drawing follows as steps are typed. The demo now has its own in-memory plans starting from one example, so it no longer calls the server and fails with "Your sign-in has expired"; Factory workspaces is in the header and Jump to in the demo. The all-caps labels, numbered section markers, middle dots and arrows on those pages are gone. **Old code:** about 280 CSS rules for classes no page renders any more (the old agent desk, robot tabs, map pieces, cell cards and more) were deleted, and the old ledger strip no longer sticks to every page after the Line page has been opened. **Kept, on purpose:** the old floor drawing (`floor.js`, `line-figure.js`) still draws the Robots and Line pages, which hold the 3D view and the line what-if tools that the new floor does not have yet; it goes once those move. Breadcrumbs stay, as the sidebar stays. The venetian and classic looks stay until F8, as the open decisions table says.
- **F8 done (21 Dec 2026).** **Phone home:** below 720 px Needs you comes first and the floor below it, and a robot's card opens as a sheet above the tab bar (it slides up, and stays still under reduced motion), with a 44 px close button; the header keeps to one line (Jump to stays on the page as Ask or jump; Factory workspaces, which is not offered on phones, leaves the header there). **Accessibility:** every robot and machine on the floor was already a named button that reads its kind, status and issue, and every mark has an ink edge and a shape. A new contrast sweep over 16 routes in light and dark (WCAG AA, resolving opacity and layered backgrounds) found four failures, all fixed: the faded help circles on the lens pages, the 3D plate's small labels, the plan names in the dark theme and white on light vermilion in the dark theme. A scripted keyboard walk of the overview reaches every control with a visible focus ring, and opens the card from the floor with Enter and closes it with Escape. **Every route** (46 routes, in the mixed-fleet and machine-shop demos) renders with a heading and no errors, so no capability in doc 23's list was removed. **Performance:** `tools/checks/budgets.cjs` now runs in `npm run check:site` and measures doc 24's budgets on the demo overview on a throttled mid phone (150 ms, 1.6 Mbps, 4x CPU). Within budget: layout shift 0.03, slowest interaction about 60 ms, floor selection about 10 ms, the longest frame or timer callback under 1 ms, 2 font files (65 KB). Over budget: start-up JavaScript 428 KB gzipped (budget 180), app.js alone 94 KB (60), CSS 62 KB (35), 84 requests at start (30), and the largest paint about 14 s on that profile (2.5 s). The app loads about 80 ES modules, one after another, before the first page. F8 took the cheap gains (the sign-in plate no longer loads in the demo; Design system, Factory Workspace and Connections load when first opened). The check fails if any figure gets worse than this baseline. Reaching the budgets needs the modules bundled into a few files and the pages split so only the overview loads at start; that is a build change, and the "no new dependencies" rule above means a decision first. **Design system:** `#/system` and doc 10 now describe tempera, the floor marks and the phone layout.
- **Bundled (21 Dec 2026, approved by the founder as an exception to "no new dependencies").** `tools/build-site.mjs` bundles the app with esbuild 0.28.2, a build-time dev dependency only (MIT, one native binary, nothing of it ships). Each page's modules become one minified file, pages opened later are separate chunks named by content hash, the start chunks are named in the HTML with `modulepreload`, and the app's CSS is minified. The 3D drawings (robot workspace, line and gauge figures and their kit) load behind `art.js` only on the Robots, Line, robot, machine and fleet record pages; Design system, Factory Workspace, Connections and the tour load on first visit. In the engine, `fromWire` now works out its two medians when first read, and `median` sorts a typed array; the overview's start work fell from about 1.0 s to 0.6 s at full CPU, with every test unchanged. The check server compresses as GitHub Pages does. On the throttled mid phone: start-up JS 247 KB gzipped (was 428), requests 22 (was 84, budget 30, now met), CSS 50 KB (was 62), the largest paint about 5 s (was 14). Still over budget: start-up JS (180), the largest file (60) and CSS (35), because app.js and command.js are each one large module; splitting them by page is the next step, and retiring the old looks would cut the CSS. `tools/checks/budgets.cjs` holds the new figures as its ceilings. **Also:** the key figures line up as a grid (one row of equal columns, each value over its label; two even columns on a phone), and the phone tab bar marks the current tab with a blue bar along its bottom edge, with the other tabs in ink.
- **Split by page (21 Dec 2026).** `command.js` keeps Overview and the helpers every page shares; Fleet and the asset profile, Tasks, Maintenance, Intelligence, Safety, Production, Financials, the map and Definitions moved to `command-pages.js`. `app.js` keeps the shell, routing and shared helpers; its 28 other pages moved to `app-pages.js`. The Agent page loads on first visit, and the `?agent=off` flag moved to `agent-flag.js` so other pages can read it without loading the Agent page. Both page modules import the shared helpers from their parent, and each route waits for its module as the 3D drawings already do. Every route on both demos renders with no errors. On the throttled mid phone: start-up JS 152 KB gzipped (was 247, budget 180, now met), the largest file 51 KB (was 104, budget 60, now met), requests 27 (budget 30). Still over budget: CSS (50 KB against 35; retiring the old looks would cut it) and the largest paint (about 5 s against 2.5 s). The budget ceilings now sit just above these figures. **Also:** the brand drawing on the landing band and on sign-in is now a faint ground in the empty half of the page instead of a framed plate, without the corner ornaments (`plate-ground.svg`, drawn by `tools/make-plate.mjs` beside the plate). In the app, on wide screens, the same drawing sits faint at the lower right behind every page and the arm (`plate-arm.svg`, lapis ink; since 22 December 2026 a painted niche, `niche.webp`) at the foot of the sidebar; both show only in blank space and are quieter, inverted, in the dark theme.

## Order and checkpoints

F0 and F1 can go out together, since nothing changes for users until F2. After F2 and F3, the new home replaces the old one. That is the first point where I'll ask you to look at the live site. F4 to F7 follow in order, each one live when done. F8 closes the work.

## Decisions needed, and when

| Decision | Needed before | Proposal |
|---|---|---|
| Dark theme | F8 | Tempera at evening, or light only |
| Keep the venetian and classic looks | F8 | Decided: retired on 22 December 2026 |
| Real customer layouts | F0 (interim) | Generated from areas; drawn in the design workspace later |
| Robot drawings | F5 | One per type first |
| Motion timings | F2 and F6 | Start from the direction's numbers and tune on the live floor |

## Out of scope

- The public website images (task #112) stay a separate task.
- Real robot control.
- The full fleet design workspace (adding robots, cells and routes).

### Map layers (21 Dec 2026)

The Plan view of the Map has a row of layer switches: Robots, Machines, Areas, Product flow, Routes, Robot reach and Names, each with its count; a layer with nothing in it is left out. A switch hides its layer with a class on the plan, without a redraw, and the choice is remembered in the browser. Product flow is new: an arrow from each station of the site's line (settings `line`) to the next, drawn square like a conveyor, and only between stations of the same line (settings `lineOf`). Floor view and the plan editor are unchanged.

### Robot activity list (21 Dec 2026)

The Machine view of a robot or machine now ends with the activity of the latest day that had any (looking back a week): its events newest first, as dots on a line, coloured by level. Each opens the Day view on that day with the event picked. Simulated data is labelled.

### What we suggest, on the robot record (21 Dec 2026)

The Machine view of a robot or machine lists what Halberd suggests for it: the site's suggestions about it and its own Watch and Act now findings, shown once each. Each has its next step (U2), such as "Say if it is a real problem" or "Approve the repair", and approving makes a task for a person, the same as on Tasks; Dismiss asks why (already handled, not a problem here, not now, or the person's words) and can be undone. They use the same keys and the same stored `work` list as Tasks, so a decision taken on either page holds on both. Open tasks about the asset show as "Being looked into". Nothing is sent to the machine.

## Public site on the brand kit (21 Dec 2026)

The public site (home, legal pages, sample weekly report) moved to the approved brand kit (`brand-check/halberd`):
parchment ground, Cormorant Garamond headings and wordmark, Source Sans 3 for text, lapis buttons, ochre marks, open
columns with hairlines, and lapis line drawings of the arm, mobile robot and humanoid (`tools/make-plate.mjs` now also
writes `plate-amr.svg` and `plate-humanoid.svg`). Light is the default everywhere; Dark is the opt-in ("vault").
Brand check of the home page: 53 Drifting before, 92 On brand after. The connection diagram is now an inline lapis drawing with live labels (`site/app/connect-art.js`).

## The whole app on the brand kit (21 Dec 2026)

- `tools/checks/brand-sweep.cjs` checks 43 pages against the kit: the public pages, sign-in, every app route in the demo, the robot tabs and the mixed demo (humanoid, mobile robot, machine). Per page it reads colour from a screenshot with the brand-check skill, and reads fonts, uppercase, letter spacing, middle dots, arrow buttons, text under 12 px and drawings from the page itself. With `--save` it writes findings and `summary.md` to `brand-check/halberd/checks/sweep-<date>/` (since 23 December 2026; without it, to a temporary folder); the screenshots stay local (ignored).
- It runs in `tools/checks/run-all.mjs` and fails any page under 85 (On brand). Monospace inside code, pre, textarea and pasted share text is allowed: that is code, not voice.
- First run: average 89, robot page 75. Fixes: figure corner labels, isometric face text and keys moved from IBM Plex Mono caps to Source Sans 3 at 12 px; chart labels pointed at `--font-sans` (they named an undefined `--font-body` and fell back to generic sans-serif); chart legends and axes raised to 12 px.
- The connection chain drawing now lives in `site/app/connect-art.js`. The public Connections page draws it at build time (`chainHtml` in `tools/site-figures.mjs`) and the app's Connect a robot page uses the same drawing.
- Now: average 98, lowest 96 (robot page, where colour is 91 because charts carry more ink).

## SimReady equipment on the factory floor (21 Dec 2026)

*Replaced on 22 December 2026 by modelled pictures, see the end of this page.*

The floor view (home and Map page) now draws real equipment where an honest model exists, traced from NVIDIA SimReady Assets (CC BY 4.0) by `tools/simready/art.cjs`: conveyors (roller conveyor), welding stations (with cables) and the racks in store areas. CNC machines and palletisers stay as drawn boxes. The paths live in `site/img/drawn/floor-art.svg`, fetched once and placed with `<use>`, so start-up JS stays at 153 KB gzipped (budget 180). A credit line sits under the floor whenever a drawing shows. Checked on the machine-shop, packing and welding demos; 277 tests pass.

## Still picture for the mixed-fleet demo map (21 Dec 2026)

*Since 22 December 2026 the map opens on the modelled floor, and this picture is the third view, Painting.*

The Map page's floor for the mixed-fleet demo (`?demo=mixed`) now shows a still picture of the plant (`site/img/still/mixed-fleet.webp`, generated in ChatGPT from prompt 7 in `brand-check/halberd/prompts/chatgpt-art.md`) with the live marks laid over it at hand-placed points (`site/app/still-map.js`). Selecting works as on the drawn floor, and a link under it switches back to the drawn floor. The caption says it is an AI-generated illustration of the simulated plant, not to scale. Known gap: the picture shows people at the assembly benches and in Stores, where the demo has humanoid robots; to be regenerated.

## Landing and sign-in paintings (21 Dec 2026)

The owner's ChatGPT paintings from prompts 1 and 2 replace the faint drawings: the landing band shows Saint George and the cable dragon behind the headline, with a parchment veil on the left for the words; the sign-in page shows George reading a report beside a robot arm, next to the form. Both are WebP with a phone size, and captioned as made with AI in the manner of Uccello and Raphael.

## The floor as pictures made from code, and one stylesheet (22 Dec 2026)

- **The map.** The drawn boxes and traced lines are gone. Every machine, robot and fitting is modelled in real metres and rendered by `tools/floor-art/` (Blender's Python module), with real equipment from NVIDIA SimReady Assets set in it. The live floor uses the painted pictures, planning uses the same models in lapis line. The floor is drawn by `site/app/floor-view.js`, and `monitor/stations.mjs` chooses each picture from the equipment's kind and name.
- **A plan from above.** The Map page has a Floor view and a Plan view (`site/app/plan-view.js`), with layers for robots, machines, areas, product flow, reach and names.
- **Labels.** Only what needs someone is labelled, and labels keep off each other and off marked machines. On very crowded floors one mark can stand without its label; its name shows when it is pointed at, and in Needs you.
- **One stylesheet.** Six sheets became `site/app/app.css`, and the classic and stone looks are retired. See the last section of [10-design-system.md](10-design-system.md).
- **Phones.** Every wide table reads as a list, and opening Details on the Overview gives the panel the full width.
- **Fixed on the way.** In Settings, a tap on a working day changed the next day, because the tick boxes lay over each other. `tools/checks/sweep.cjs` now checks that each one takes its own tap.
- **For everyone.** axe was run on 89 pages and states, in both themes, at 1440 and 390: about 400 faults a run came down to one kind, since fixed. Drawings and charts with links inside can now be reached by a screen reader, the demo bar and the side panels are named regions, text on the heat map reads on every tint, and a chart that scrolls sideways takes keyboard focus.
- **Measured on the Overview, phone:** 27 requests, 151.6 KB of scripts and 36.4 KB of styles at the start (was 48.7 KB of styles). The largest paint is still over its budget and is the next thing to work on for speed.

## Connected work: from "Needs you" to a checked repair (23 Dec 2026)

Status: proposed, except where a phase below says it is built.

F0 to F8 made the factory the interface. This part makes the work connect: a manager sees what needs them, acts on it and
sees the result, on one path. It extends the pages that exist. It is not a second redesign, and it adds no second navigation.

### What a walk through the app showed

On 23 December 2026 one demo problem (Cell 3, protective stops after a current jump on the elbow) was followed through the app at 1440 px.

- **Three lists of the same thing.** `needHtml` in `site/app/command.js` (Overview), `todoItems` in `site/app/app.js` (Today) and
  `workState` in `site/app/work-page.js` (Tasks) each work out what needs a person. They read different sources and keep their
  marks apart (`settings.todo` and `settings.work`). The Overview listed 6 problems, Findings 6, and the Tasks badge said 2.
- **Two names.** Findings uses the title from `textFor` in `monitor/steps.mjs`. The other pages show the check's name, "Safety stops".
- **Seven pages, three ways in.** Only Findings, the robot panel and the robot's record link straight to the finding.
- **Nine presses** from the Overview to a recorded repair.
- **A step can be skipped.** Approving on Tasks marks a new finding approved, though nobody said the problem is real.

### Keep unchanged

The factory floor as the centre of the Overview, the parchment and lapis kit, George, the five menu groups (George, Tasks,
Factory, Records, Settings), the six lenses, planning, all four demos, every route and every existing record. "Found, confirmed,
approved, done, checked" stay separate steps, each with who and when (`monitor/ledger.mjs`).

### Rules for these phases, on top of the ones above

- **Only real sources.** An inbox source, a record type or an approval kind appears when its data exists. No empty stock,
  purchasing or quality pages, and no sample items on a real site.
- **Approve means one thing.** Approving a suggestion makes a task for a person. It never spends money, changes a schedule or
  touches a machine.
- **Start-up size.** `app.js`, `command.js` and `work-page.js` are start-up code, so nothing they import may pull in `ledger.mjs`,
  `findings.js` or `repair.js` (load those on demand). The limit stays 180 KB.
- **Test first.** Each new rule starts with a failing test in `monitor/`.

### U1. One inbox, one name, one count (size M)

**On the live site since 23 Dec 2026.**

`monitor/inbox.mjs` is pure and makes the list. `siteInbox()` in `site/app/command.js` gives it what the site knows. The
Overview, Today, Tasks and the count in the menu all read that one list.

| Group | What goes in it | Counted |
|---|---|---|
| To act on | Act now problems, orders late within a week, lines under 85% of target, overdue service | Yes |
| To review | Watch problems, orders late further out, lines under 95%, service due within 14 days, rules' to-dos, tasks whose problem has gone | Yes |
| To approve | George's suggestions that are about no problem in the list | Yes |
| In hand | A problem somebody has taken, with who, or whose repair Halberd is checking | No |
| When there is time | Reasons to give, a shift to sign off | No |

- **One item per problem.** A suggestion about a listed problem joins that item, and so does a note about it in the factory notes.
- **One name.** `sayCheck()` in `monitor/steps.mjs` names a check as its finding is named. The drawing of the floor and the
  tables of every check keep the check's short name.
- **One way to take a problem on.** `takeOn()` in `work-page.js` is behind every button that makes a task (the words are U2's), and it
  never makes a second open task for one problem. The Tasks page itself is in `tasks-page.js`, which loads when it is opened. A new
  problem first asks "Is it a real problem?", and the answer and the task are saved as one change.
- **An item leaves when what is under it changes.** "Not a problem" keeps the reason and takes the mark off the floor. Done on an
  order or a line hides it for a week, or until it gets worse. Dismiss is only for George's own suggestions, because
  dismissing a suggestion says nothing about a problem. "Put back" on a task returns its problem to the list.
- `settings.todo`, the separate marks Today kept, is no longer read or written.

**Checked by** `monitor/inbox.test.mjs` and `tools/checks/inbox.cjs`, which is part of `npm run check:site`: the same counts on
all four demos, one name and a link to the finding on eight pages, and the question before a new problem is approved.

### U2. The same next step in every card and panel (size M)

**Built on the branch `claude/ux-next-step`, 24 Dec 2026. Not yet on main.**

`monitor/nextstep.mjs` is pure. `nextStep(item)` gives an item of the inbox its one main action and the quiet ones beside it.
`stepHtml()` in `work-page.js` draws them and `runStep()` carries them out. The finding's own page takes its words from the same
table, through `nextOf()` in `monitor/ledger.mjs`.

| What it is | Main action |
|---|---|
| A new finding | Say if it is a real problem |
| Confirmed | Approve the repair |
| Approved, or a task made for it | Record the repair |
| Repair recorded | Nothing to press: "Halberd is checking the repair" |
| Still there after the repair | Decide again, on the finding |
| George's suggestion | Approve |
| A task whose problem has gone | Close task |
| Any other task, such as one made from a rule's to-do or from a mark only a lens draws | Mark done |
| A service due | Book the service |
| An order or a line | Open the order, or Open Production. A late order's own page shows "Make a task" |
| A rule's to-do | Make a task, with "Done" beside it |
| Anything else listed | Make a task |
| A robot or machine with nothing wrong | Open the full record |

- **Where a problem stands.** `standingOf()` in `monitor/inbox.mjs` takes it from the findings record alone, the newest open
  record of each problem. In the list, an open task reads as approved and a repair being checked as checking, ahead of that.
  Until the record has loaded, a problem with neither reads as new.
- **One press answers the question.** "Yes, approve the repair" saves confirmed and approved as two entries in one change.
  "Partly" and "No, not a problem" ask for a few words first. No answer is chosen in advance. An owner and a due date can be set.
- **A button that is behind approves nothing.** The item is looked up again at each press. When it no longer asks for that step, nothing
  is saved, the page says it has changed and is drawn again. "Someone has already answered this" is said only when there is an
  answer, and only for answers this browser has loaded: one saved elsewhere since then is not seen until the site is read again.
- **Undo** takes back the task and the answer together, for ten seconds. It is offered on the Overview, the map, the robots panel,
  the records, orders and George's page, and goes when the next step starts. Today and Tasks have none; Tasks has "Put back".
- **A page someone has moved to is not drawn over.** `ifHere()` in `command.js` draws a page again after a save only if it is still
  the page shown. Another lens on the Overview is the same page.
- **A "No" holds everywhere.** A problem closed as no problem leaves the list, the record's suggestions, George's cards and count, and
  a rule does not bring it back.
- **The question stayed a dialog over the page**, and so did the repair form. The plan had them in the panel. Escape, focus
  return and the phone layout already work in the dialog, and every page can use it.
- **Pages that show the step:** the Overview's card and panel; the map, the robots panel, the robot, machine and mobile robot
  records, orders and George's page; Today and Tasks. Panels have one solid button. Lists use the secondary one.
  A record has the step in its head, above the drawing, and what George suggests below it is then secondary.
- A mark that only a lens draws is not in the inbox. It keeps "Make a task" or "Book the service", then "Open Tasks".

**Checked by** `monitor/nextstep.test.mjs` and `tools/checks/nextstep.cjs`, which is part of `npm run check:site`: six presses or
fewer from the Overview to a recorded repair at desktop and phone width, one solid button in each panel, Escape and focus, and
the same words on every page that shows the problem.

### U3. Every stage of a job (size M)

A task stores facts, and its stage follows from them, so a stage can't claim something nobody recorded.

| Stage | Follows from |
|---|---|
| New | Suggested, or added and not approved |
| Approved | `approved: { at, by }` |
| Assigned | It has an owner |
| In progress | `started: { at, by }` |
| Awaiting verification | Reported done, and the readings have not settled it |
| Completed | The readings held, or a person checked it |

- **Change:** `monitor/work.mjs` (`stageOf`, `startTask`, `checkTask`, plus priority, checklist, safety note and parts used), `work-page.js`
  (one list with a stage filter), `repair.js` (asks if the machine was tested).
- Jobs tied to a problem are checked by the readings (`fixes.mjs`). Other jobs are checked by a person, or completed at once when no check was asked for.
- Tasks saved before this keep their meaning: open stays open, done is Completed.
- **Watch the size.** Settings hold at most 64,000 bytes and 60 tasks, so photos and documents wait for file storage.

**Accepted when:** unit tests cover every move and refuse the ones that skip a step; old saved tasks read right; a job goes from New
to Completed without leaving Tasks; "done" never reads as "checked".

### U4. Approvals with rules (size M)

**New `monitor/approvals.mjs`, pure.** `levelOf(kind, { eur }, rules)` gives one of three levels.

| Level | What it covers now |
|---|---|
| Automatic | Sorting faults, writing reports, reminders, updating records |
| Needs approval | Repairs, and later spending, schedules and people's time |
| Not offered | Machine settings, safety settings, any command to a machine |

- An unknown kind needs approval. Nothing in the third group can be approved in Halberd, by anyone.
- A request shows what, why, what it affects, cost and effect with their basis, the evidence, who may approve, and earlier decisions.
  The actions are Approve, Reject and Request changes; the last two ask why.
- **Change:** `work-page.js`, `command.js`, `findings-page.js`, one approval form in place of three.

**Accepted when:** tests cover each level, the money limit at its edge and an unknown kind; the three places that approve use one form; no text says a machine will act.

Until U6 every member of a site may approve, and the form says so. A limit nobody enforces must not look like a control.

### U5. One history (size S)

**New `monitor/history.mjs`, pure:** joins findings, tasks, repairs and the activity log into one list for a robot, an order, a task or a
finding: what happened, who, when, and whether a person or Halberd recorded it. Shown in the panel and on each record, replacing the separate lists.

**Accepted when:** the Cell 3 problem shows found, confirmed, approved, assigned, repaired and checked, in order, in every place, and nothing is listed twice.

The live log keeps the last 1,000 changes, 120 characters each, for a robot, an order or the site. Keeping more needs U6.

### U6. Team, roles and lasting approvals (size L, changes the live database)

Settings are saved whole, so when two people save at once the last one wins, and any member can write any of them. That is fine for one
person and not for approvals. So tasks and approvals move to tables of their own, with invites, roles (owner, manager, technician, viewer), spending limits and row-level security.

- **Change:** a new file in `supabase/`, `site/app/data.js`, Settings. Each change to the live database needs the founder's go-ahead.
- **Accepted when:** `supabase/tests/` shows that a technician can't approve, a manager can't go over their limit, nobody can edit a past decision, no site can read another's, and two people working at once lose nothing.

### U7. New modules, each when it is real

Stock and spares, purchasing, quality inspections and changes to operating cost. Each joins the inbox, the panel, the approvals and
the history through the four modules above, and gets a menu entry only when a factory can use it.

### Order

U1 and U2 first: they need no new data. U3 next, before approvals, because a decision needs a job to act on and a trial starts with one person on the site.
U4 and U5 follow. U6 comes before a second person joins a site. Each phase is shown on a branch first and goes live when the founder says so.
