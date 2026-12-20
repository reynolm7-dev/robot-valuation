# Implementation plan: the factory is the interface

Stage 6 of the design discovery. It turns the approved direction ([25-design-direction.md](25-design-direction.md)) and the approved home-screen prototype into build phases for the app in `site/app/`, with the engine in `monitor/`.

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

- The horizon bar replaces the left rail (`buildRail`, `RAIL_GROUPS` in `app.js`, and `index.html`). It holds:
  - Halberd
  - the site and shift
  - the lenses Live, Money, Maintenance and Safety, plus Plan
  - Ask or jump (⌘K)
  - a small menu for the rooms
- A new `#/floor` route becomes the home. `#/overview`, `#/map` and `#/today` redirect to it.
- The page has no KPI cards: "Needs you" sits in the margin, and the timeline strip runs along the bottom (built from `timeline-ui.js`).
- Clicking a mark selects it on the floor. The page openings and the drop-cap lead are removed from the home.

### F3. Card, panel and command bar (size M)

- **Card:** attached to the robot, with the reading, Halberd's explanation with its basis, the main action and Why.
- **Panel:** docks on the right and the floor glides aside, keeping the consequence in view. It shows the evidence chart (from `charts.js`), the explanation, the actions and what the task does.
- **Actions create tasks** in the existing Tasks store (`work-page.js`, `agentKit`), with Undo. The task is tracked until the readings confirm it.
- **Command bar:** joins today's Jump to and the Agent's ask. It finds robots, areas, lenses, rooms and actions, and a question opens a conversation beside the evidence.
- **Keyboard:** Escape steps back, arrow keys move between marks, and focus always returns to where you were.

### F4. Lenses and their full views (size M)

- **Money:** lost output per area, from `economics.mjs` and `business.mjs`. Its full view is today's Financials page.
- **Maintenance:** service-due notes. Its full view is today's Maintenance page.
- **Safety:** arm zones and the day's stops. Its full view is today's Safety page.
- **Live:** its full views are today's Fleet and Production pages.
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
- The phase 5 simulated controls move here, which finishes task #110:
  - Stop, speed and Move to front become proposal actions.
  - `.simtag` becomes the dashed provenance style.
  - `orderFirst` is removed if it is still unused.
- Planning is not offered on phones.

### F7. Rooms and clean-up (size M)

- **Rooms behind the small menu:** Reports, Conversations (today's Agent page, still opening on a new conversation), Connections, Routines and Settings.
- **Intelligence:** the page is removed. Its findings now live as marks and annotations, and `#/intelligence` redirects to the floor.
- **Factory Workspace:** gets the drawing look as the fleet design workspace's first step. Adding robots, cells and routes comes later, as its own piece of work.
- **Old code:** the rail, section tabs, breadcrumbs that no longer apply, and unused CSS are deleted.

### F8. Phone, accessibility, performance and QA (size M)

This phase is also phase 6 QA.

- **Phone:** Needs you first, the floor below, and the card as a bottom sheet.
- **Contrast:**
  - text always sits on a paper plate
  - every mark has an ink edge and a shape
  - the contrast check covers both looks.
- **Keyboard and screen readers:** a full keyboard walk-through, and screen reader names for every mark and robot.
- **Performance budgets:** the home is interactive within 1.5 s on a mid laptop, and selection responds within 100 ms.
- **The old looks:** decide whether venetian and classic stay. This goes with open decision 1, the dark theme.
- **Docs:** update the design system docs (`10-design-system.md` and the in-app System page) to the new components.

## Order and checkpoints

F0 and F1 can go out together, since nothing changes for users until F2. After F2 and F3, the new home replaces the old one. That is the first point where I'll ask you to look at the live site. F4 to F7 follow in order, each one live when done. F8 closes the work.

## Decisions needed, and when

| Decision | Needed before | Proposal |
|---|---|---|
| Dark theme | F8 | Tempera at evening, or light only |
| Keep the venetian and classic looks | F8 | Remove them once the new home has been live a week |
| Real customer layouts | F0 (interim) | Generated from areas; drawn in the design workspace later |
| Robot drawings | F5 | One per type first |
| Motion timings | F2 and F6 | Start from the direction's numbers and tune on the live floor |

## Out of scope

- The public website images (task #112) stay a separate task.
- Real robot control.
- The full fleet design workspace (adding robots, cells and routes).
