# 09. UI/UX audit and design system proposal

December 2026. This is an audit only. Nothing in the app has been changed for it. The redesign starts only after this is reviewed.

## How it was done

- Every rail page, plus the older pages and the three asset pages, opened at 1440, 1280, 768 and 390 px in headless Chromium. That is 20 routes at four widths, 80 views in all, in the mixed demo and the machine-shop demo. Each view was screenshotted and measured: page height, sideways scroll, headings, controls, font sizes, small targets, contrast of DOM text, focus outline and console errors.
- Interactions tested by script: Fleet search, Jump to (`/`), keyboard focus, tooltips and page structure.
- Inventory taken of the CSS: `site/app/app.css` (1,538 lines, 395 top-level classes), `site/brand/assay.css` and `site/brand/halberd.css`.
- Read against `06-ux.md`, the existing UX spec.

Competitor products were **not** opened live. Most are behind logins, and the session's network blocks them. Section 9 describes their public design patterns from general knowledge, not from new research.

### What is already sound

- No console errors in 80 views.
- No sideways scroll at any width.
- No DOM text below contrast. SVG text was not checked.
- A visible 2 px focus outline everywhere.
- One `main` landmark per page and one visible `h1`.

The problems are structure, consistency and hierarchy, not broken pages.

---

## A. Executive assessment

Halberd already has a voice of its own: plain sentences, every number labelled as measured, calculated, estimated or projected, status shapes as well as colours, and drawings of the actual machines. That is rarer than any visual style, and it should survive the redesign intact.

What holds it back is that the app grew page by page. There are now two apps in one:

- **Ten command pages** in the rail.
- **About 24 older pages** (Robots, Line, Scorecard, Reports, Parts, Weeks, Jobs, Why, Rules, Explore, TV, Money, Notes, Handover, Month and more) that you reach only by links or Jump to.

Each layer has its own header pattern, tabs, tiles and tables. The cost to the user:

1. **They don't always know where they are.**
   - There is no breadcrumb beyond one link back.
   - The factory switch sits in the demo bar.
   - The period is never a control; it is a phrase in the subtitle, and it differs from tile to tile: 7 days, last reading, 28 days.
2. **The same thing looks different depending on how you reached it.**
   - An arm opens as `#/robot/<serial>` with 8 boxed tabs, the ledger and the to-do chips.
   - A humanoid opens as `#/fleet/<id>` with no tabs and no ledger.
   - A CNC lathe opens as `#/machine/<id>`.
3. **Some numbers disagree or mislead.**
   - The last, partial day is drawn as a full day, so every Overview sparkline and the Production chart ends in a cliff.
   - "Act now" is 2 on Map and Fleet, but Intelligence shows "Priority 0" and "Unusual 10, 6 to act on now".
4. **Pages are too long.** At 1440 px: Intelligence is 5,900 px, Financials 5,700 px and Maintenance 4,800 px. At 390 px, Maintenance is 19,500 px. Definitions are written into tiles (the Uptime tile on H-014 is nine lines long), so tiles stop being glanceable.
5. **The design system has drifted.**

   | Element | Variants found |
   |---|---|
   | Font sizes | 28 at 1440 |
   | Button classes | 12 |
   | Tab styles | 5 |
   | Table classes | 22 |
   | Card, tile and KPI classes | about 30 |
   | Token files | 2 (one is unused) |

   Worst of all, the brass accent (`#f9a800`) and the Watch amber (`#f2b233`) are almost the same colour. In the light theme they are exactly the same (`#8a5d00`). So "selected" and "warning" look alike.

**Verdict:** the content and the voice are ahead of the frame. Don't restyle the surface. Fix four things first, in this order:

1. one shell with a persistent context bar (factory, area or line, period);
2. one asset template;
3. one honest time axis;
4. one component set.

Done right, Halberd should read like an instrument panel that tells you what to do next: calm grey, colour only where something needs a person.

---

## B. Screen-by-screen audit

Priority key:

- **P0** misleads or blocks a task.
- **P1** costs time on every visit.
- **P2** consistency and polish.
- **P3** later.

### Shell (header, demo bar, rail, ledger)

- **Purpose:** frame every page and say where you are.
- **User:** everyone.
- **What it communicates:** the brand, Jump to, sign in, the theme, the demo and site, and the module.
- **What is missing:**
  - **P1.** A factory switcher for real accounts. The site select only exists in the demo bar.
  - **P1.** A period control.
  - **P1.** A location path (Site › Area › Asset).
  - **P1.** The ledger and the "To do" chips appear on arm pages in the machine-shop demo, but not on any command page. The most useful strip in the app is missing where people start.
  - **P0.** The phone bar hides Safety, Tasks, Production and Financials (`.nophone`), and offers no "More". On a phone those pages can be reached only through Jump to.
- **What is unnecessary:**
  - **P2.** The full-width dashed "simulated" notice repeats on every page, about 70 px each time. The demo bar already says "Demo factory", and assets already carry "Simulated" badges.
  - **P2.** "Light" as a bare text link reads as an adjective, not a control.
- **Hierarchy and layout:** the rail is good: icons with labels, groups separated by rules, and a clear active state.
- **Interactions:**
  - Jump to opens with `/` and works with arrows.
  - **P0.** Jump to does not index fleet assets. Typing "H-014" returns "Nothing by that name" (`app.js` `jumpItems()` lists `state.robots` and `state.machines` only).
  - **P2.** Jump to lists 34 pages, including duplicates: "Analytics" and "Intelligence" both go to `#/intelligence`.
- **Preserve:** the rail's grouping, the brand mark, `/` for Jump to, and the honest demo labelling, in compact form.

### A. Overview

![Overview at 1440](img/09/overview-1440.jpg)

- **Purpose:** in 10 seconds, tell me whether the site is OK and what needs me.
- **User:** factory manager, operations director.
- **What it communicates:** 4 KPIs with sparklines, priority issues, fleet status, production by area, and next steps.
- **What is missing:**
  - **P1.** Output against target. It is the factory manager's first question, and today it sits on Production.
  - **P1.** A comparison period stated once, for the whole page.
  - **P2.** Cost of downtime, shown only when the factory has set a value.
- **What is unnecessary:**
  - **P1.** "What to do next" repeats "Priority issues".
  - **P2.** "Active robots 11 of 11" is the lead tile, yet it rarely changes. OEE 81% and uptime 83% are pushed into a small text line beneath the tiles.
- **Hierarchy:** the tiles lead with counts, not outcomes. Reorder the tiles:
  1. Output against target.
  2. OEE or availability.
  3. Act now (count, linking to the list).
  4. Cost per task.

  Move "Active robots" into the fleet status strip.
- **Charts:**
  - **P0.** Each sparkline's last point is today's partial day, drawn as a full day. All four lines dive at the right edge, which reads as a collapse.
  - **P0.** The Production chart drops to about 380 for the same reason.

  Fix: the same clamp already used in `historyChart`. Draw today as a dashed "so far" segment, or leave it out of the trend.
- **Preserve:** the Priority issues list with status shapes, the status bar, and plain-language next steps (merged into one list).

### B. Map

![Map at 1440](img/09/map-1440.jpg)

- **Purpose:** where everything is and how it is.
- **User:** factory manager, maintenance.
- **What it communicates:** the floor plan with status glyphs, mobile robot routes, a Needs attention list, area utilisation and an area table.
- **What is missing:**
  - **P2.** Zoom and pan for larger plans.
  - **P2.** A hover card on an asset; today you must select it.
  - **P3.** An empty area (Assembly 1) looks identical to a quiet one. Grey it out with "No assets".
- **What is unnecessary:**
  - **P2.** "Areas by utilisation" (bars) and "Every area" (table) show the same five numbers. Keep the table and put the bar inside its cells.
  - **P2.** "The floor plan" panel is mostly empty; fold "Edit the floor plan" into the page header.
- **Layout:** the plan beside Needs attention is right. The legend sits below the fold of the plan; put it in the plan's frame.
- **Preserve:** the plan itself, the status glyphs, the route lines, keyboard selection, and the Plan/3D and Colour by toggles. This is the strongest page.

### C. Fleet

![Fleet at 1440](img/09/fleet-1440.jpg)

- **Purpose:** list and filter every asset.
- **User:** all roles.
- **What it communicates:** counts, kind filters, search, status, area, battery, utilisation, done, and health.
- **What is missing:**
  - **P1.** Machines show "n/a" for status and a blank area, although the Map places them in areas and the model has machine status (`machineStatus`). That is an inconsistency between pages.
  - **P2.** Column sorting by header.
  - **P2.** Saved views.
  - **P2.** Choice of columns.
- **What is unnecessary:**
  - **P2.** The tile captions are paragraphs. The Utilisation tile carries five lines of definition.
  - **P2.** "Battery n/a" on arms and machines. Hide the column when the filter has no battery assets.
- **Hierarchy:**
  - **P2.** The first column is headed "Robot" though it holds machines; call it "Asset".
  - **P2.** The page has no `h2`, so a screen-reader user hears one flat page.
- **Interactions:** search filters live (14 → 5 rows for "H-0"). The kind chips and the Status and Sort selects work.
- **Preserve:**
  - the kind chips with counts;
  - "Needs attention first" as the default sort;
  - the status-with-reason column ("Act now: Battery health");
  - inline utilisation bars;
  - the Simulated badges.

### D. Asset detail (three templates today)

![Arm detail](img/09/arm-1440.jpg)
![Fleet asset detail](img/09/h014-1440.jpg)

- **Purpose:** everything about one asset: now, health, history, records and money.
- **User:** maintenance, the factory manager, integrators.
- **The problem (P0, structural).** Three different templates for one concept:

  | Route | What it has |
  |---|---|
  | `#/robot/<serial>` (arm) | Ledger, To do, "All robots" back link, a one-line verdict ("Something changed against its normal. See Health."), 8 boxed tabs: Health, Profile, Production, Wear and parts, Energy and stops, Reports, Timeline, Notes |
  | `#/fleet/<id>` (humanoid, mobile robot) | "Fleet" back link, 5 KPI tiles, Health list, drawing, no tabs |
  | `#/machine/<id>` | A third layout |

  Arm rows also link to `#/robots/<serial>`, which is a fourth address. An asset opened from Fleet, Production or Intelligence therefore looks different depending on its kind.
- **What is missing:**
  - **P1.** Breadcrumb Site › Area › Asset.
  - **P1.** A period control.
  - **P2.** "Open in Map".
- **What is unnecessary:** **P1.** the Uptime tile carries a nine-line definition. Use a "How it's worked out" link to Definitions instead.
- **Proposal:** one Asset template for every kind.
  - **Header:** name, status shape, kind and model, area, and the verdict sentence.
  - **Context strip:** now, battery or tool, and last seen.
  - **Fixed tabs:** Health, Performance, Maintenance, Energy, Records, Timeline, Notes. A tab the asset has no data for is hidden, not shown empty.
- **Preserve:**
  - the verdict sentence;
  - the Health list with "against its normal" evidence;
  - the drawings ("every machine type needs its own drawing");
  - Comment;
  - the reliability figures;
  - the 28-day history chart.

### E. Safety

- **Purpose:** stops, guards and zones; what happened and whether it's getting worse.
- **What it communicates:** incident counts and lists by cause (e-stop, guard, zone).
- **What is missing:**
  - **P1.** Trend against the previous period on the headline.
  - **P2.** Filter by area or line.
  - **P2.** An empty state that says "No safety stops in this period", stated as a win.
- **Preserve:** the cause categories from the model, and the exclusion of program stops.
- **On phones:** hidden from the bar (P0, see Shell).

### F. Tasks

- **Purpose:** what the robots did: tasks, cycles, failures.
- **Problem (P1):** at 768 px the page is 9,700 px tall. Long per-asset sections stack where one table with expandable rows would do.
- **Preserve:** the first-time success figures, and the failed-task reasons.

### G. Production

- **Purpose:** output against target by area and line, and what held it up.
- **What is missing:**
  - **P1.** Target lines drawn on the charts, not only in text.
  - **P1.** A loss breakdown (availability, performance, quality) as a single waterfall from planned time to good output.
- **Problem (P0):** the partial-day cliff in the chart, as on Overview.
- **Problem (P2):** area bars above 100% (Assembly 1 at 106%) need a marker at 100% so the overshoot reads as good.
- **Preserve:** the per-area breakdown and the recommendations.

### H. Maintenance

- **Purpose:** what to fix, when, what it costs, and how reliable each asset is.
- **Problem (P1):** 4,800 px at 1440 and 19,500 px at 390. "Every check, every robot" lists every check expanded.
- **Proposal:** lead with a work queue (Act now, Watch, Due this week). Then the reliability table, which is new and good. Then checks, collapsed per asset.
- **Preserve:** the reliability table with MTBF and MTTR and its site total, and service due dates.

### I. Intelligence

![Intelligence](img/09/intelligence-1440.jpg)

- **Purpose:** what changed, why, and what to do.
- **What it communicates:** five count tiles, the "Worth knowing" finding cards, and sub-tabs (Insights, Scorecard, Periods, Explore, Reports, Live view, Definitions).
- **Problems:**
  - **P0.** The counts disagree with the rest of the app:
    - "Priority 0" is defined as output short of target;
    - "Unusual 10, 6 to act on now";
    - Map and Fleet say 2 Act now.

    Halberd uses "act now" for three different things. One status vocabulary is needed: Act now, Watch and OK belong to assets only. Findings get kinds (Maintenance, Opportunity, Unusual) and a severity using the same scale.
  - **P1.** At 5,900 px, with 11 charts and 12 sections on one tab, this is a report, not a feed.
  - **P2.** The sub-tabs are a third tab style.
- **Proposal:**
  - Insights becomes a filterable feed: kind, severity, asset and period.
  - Each card keeps "What the data shows / Impact / Next step".
  - The charts move to Explore and Periods, which already exist.
- **Preserve:**
  - the finding card anatomy;
  - the Measured, Calculated and Estimated badges on every line;
  - "no AI service, every answer can be checked".

  These are the most distinctive parts of Halberd.

### J. Financials

![Financials](img/09/financials-1440.jpg)

- **Purpose:** the cost to own and run, what it saves, and payback.
- **Problems:**
  - **P1.** The grids of tiles leave empty cells: 3 of 5 filled in the first row, 4 of 5 in the second, 2 of 5 in the third. The top rule stops partway, so the page looks unfinished.
  - **P2.** In "Labour saved", "628 h" is squeezed beside the Estimated badge.
  - **P1.** 5,700 px tall, with 14 tiles and 15 cards.
- **Proposal:**
  - **Top: one reconciliation**, as a waterfall: labour saved − running cost − maintenance = net saving, 7 days, every bar badged.
  - **Then:** payback and annual projection.
  - **Then:** cost per asset (a table), and assumptions (editable, linked to Settings).
  - **Grid:** the Measured / Estimated / Projected grouping is excellent; keep it as row headings, and let the tile grid fit the count (3, 4 or 2 columns).
- **Preserve:** the grouping by certainty, "€0" for a true zero, and the separate "Labour saved and parts value" view.

### K. Settings

![Settings](img/09/settings-1440.jpg)

- **Purpose:** what the analysis needs to know.
- **What works:** "Before the trial starts", a four-item checklist with Set and Missing. It is the best onboarding pattern in the app.
- **Problems:**
  - **P1.** 125 controls on one page; 32 are under 32 px tall.
  - **P2.** The sticky "Save settings" bar covers the shift table's rows as you scroll.
  - **P2.** The left section nav doesn't show which section you are in.
- **Proposal:**
  - One section per sub-page (Shifts, Output and cost, Robot costs, Line order, Spare parts, Alerts, Integrations, API).
  - Save per section.
  - Hit targets of 40 px or more.
- **Preserve:** the checklist, the plain explanations, and "In the demo, changes last until you reload".

### Older pages (Robots, Line, Scorecard, Reports, Parts, Weeks, Jobs, Why, Rules, Explore, TV, Money, Notes, Handover, Month…)

- **P1.** Each one should become either a tab of a command page or a view inside one:
  - Robots and Line become Fleet views.
  - Scorecard, Periods, Explore and Reports are already Intelligence tabs.
  - Money becomes Financials.
  - Parts goes to Maintenance.
  - Jobs and Handover go to Tasks.
  - Why, Notes and Timeline go to the Asset tabs.
  - TV stays separate, as a kiosk.

  Old URLs redirect. No functionality is removed.
- **P2.** The isometric figure frames use small monospace uppercase labels ("ELBOW CURRENT"), which breaks the house rule against all caps. Use sentence case.

---

## C. Navigation and information architecture

The hierarchy is: Organisation › Factory › Area or line › Asset › (Task, Event) › Finding › Financial impact.

**Recommendation: rail plus context bar plus breadcrumb.** No second sidebar.

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Halberd  [Acme Group ▾] › [Cork plant ▾]   Last 7 days ▾  vs previous   [/] ◐ │ top bar
├──────┬────────────────────────────────────────────────────────────────────────┤
│ rail │ 2 Act now  3 Watch  9 OK   Running 91%   Data to 14 Dec 12:00          │ context bar (ledger)
│      ├────────────────────────────────────────────────────────────────────────┤
│ Over │ Fleet › Assembly 2 › H-014                                             │ breadcrumb
│ Map  │ H-014  ⊖ Act now   Humanoid, Apptronik Apollo                         │
│ Flt  │ [Health] [Performance] [Maintenance] [Energy] [Records] [Timeline]     │
│ …    │                                                                        │
└──────┴────────────────────────────────────────────────────────────────────────┘
```

**Top bar**
- Organisation and factory switchers, hidden when there is one of each, so one small site sees just its name.
- The global period: Today so far, 7 days, 28 days, a month, or custom.
- The comparison: the previous period or the same period last year.
- Jump to and the theme switch.

**Context bar (the existing ledger, made global)**
- Status counts linking to the filtered Fleet, and the data timestamp, on every page.
- The "To do" chips collapse into the Act now count.

**Rail**
- Keep the four groups: Overview, Map, Fleet, Safety | Tasks, Production, Maintenance | Intelligence | Financials | Settings.
- On a phone: Overview, Map, Fleet, Maintenance and More. More opens a sheet with the rest. Never hide a page.

**Breadcrumb** on every detail page, built from the model: Fleet › Area › Asset.

**Scope persists in the URL** (`?site=…&from=…&to=…&area=…`), so a link shared to a colleague shows the same thing.

**Jump to** indexes every asset, machine, area, finding and page, with duplicates removed and old pages mapped to their new place.

**Scaling to many sites**
- At organisation level, Overview becomes a table of factories: OEE, Act now, output against target and cost. Selecting a row sets the factory.
- All other pages stay per-factory.

This follows the existing journey in `06-ux.md` (site → line → asset → finding → Intelligence → money). It adds the scope controls that make each step visible.

---

## D. Design system spec

The spec evolves the approved look, not a new one:

- charcoal ground and a raised surface;
- the brass accent;
- Grenze headings and Barlow text;
- square edges and double-rule panels;
- status shapes: square OK, triangle Watch, octagon Act now.

### D1. Colour

| Role | Dark | Light | Use |
|---|---|---|---|
| Ground (L0) | `#1b1d20` | `#e6e7e5` | page |
| Surface (L1) | `#25282c` | `#ffffff` | panels, tables, tiles |
| Raised (L2) | `#2e3237` (new) | `#f4f4f2` (new) | header rows, menus, dialogs |
| Sunken | `#141618` | `#d9dad7` | inputs, plot areas |
| Hairline | `#3b3f45` | `#c4c6c3` | row and cell dividers |
| Rule strong | `#6f747b` | `#74777b` | panel frame, table head, totals |
| Ink | `#f2f2ef` | `#000000` | text |
| Ink muted | `#aab0b6` | `#4f5256` | captions, units |
| **Accent (brass)** | `#f9a800` → **`#d9a441`** | `#8a5d00` → **`#6b4e14`** | selection, focus, primary action, the "you are here" mark. Never status. |
| OK | `#5fbf8a` | `#1f7a4a` | status only |
| **Watch** | `#f2b233` → **`#f0c419`** | `#8a5d00` → **`#7a6400`** | status only |
| Act now | `#ff6b4a` | `#b4321a` | status only |
| Info | `#4d9bff` | `#1f5fbf` | routes, live, informational |
| Inactive | `#8b98a5` | `#4a5866` | offline, no data, learning |

The brass/amber clash is the main fix, and it is the hardest colour decision in this audit. The mock-up should compare two options:

- **Option A (in the table):** the accent becomes a darker, browner brass, and Watch becomes a cleaner yellow. They stay close in hue, so this relies on shape and saturation.
- **Option B:** brass is kept only for the brand mark and the one primary button. Selection and focus move to ink (a white underline or outline). Watch keeps the amber. Brass and Watch then never appear in the same role.

Option B is recommended: it removes the clash rather than narrowing it. Shape still carries status, so colour is never the only signal. Any new values must pass the contrast and colour-vision checks (`dataviz` validator, AA 4.5:1 for text) before they ship.

Other colour rules:
- The rule from ISA-101 for operator screens applies: grey by default, colour only for abnormal state. Sparklines and chart series use ink and a muted series colour, not brass.
- Delete the unused `site/brand/halberd.css` token set, or merge it, so there is one source.

### D2. Type

Replace the 28 font sizes with 7. Line height is 1.45 for text and 1.15 for display.

| Token | Size | Face | Use |
|---|---|---|---|
| display | 44 / 32 on phone | Grenze 700 | page title |
| h2 | 22 | Grenze 600 | panel title |
| h3 | 17 | Barlow 600 | card title |
| metric | 32 | Barlow 600, tabular | KPI value |
| body | 15 | Barlow 400 | text |
| small | 13 | Barlow 400 | captions, table secondary |
| micro | 12 | Barlow 500 | badges, axis labels (minimum) |

Numbers always use `font-variant-numeric: tabular-nums`. Use sentence case everywhere, including figure labels.

### D3. Spacing and layout

- Spacing is on a 4 px base, with steps of 4, 8, 12, 16, 24, 32, 48 and 64.
- Content is capped at a maximum width of 1600 px.
- The grid has 12 columns at 1440 px and 1280 px, 8 at 768 px and 4 at 390 px, with 24, 24, 16 and 16 px gutters.
- **Page anatomy** is fixed, following `06-ux.md`:
  1. header (breadcrumb, title, one-line purpose, page actions);
  2. summary (at most 4 KPIs);
  3. analysis (charts);
  4. records (tables).

  The demo notice goes into the context bar.

### D4. Components (one of each)

| Component | Spec | Replaces |
|---|---|---|
| Button | 40 px tall (44 on touch). **Primary:** brass fill with dark text. **Secondary:** 1 px ink-muted border. **Quiet:** text only. **Danger:** act border. States: hover (border to ink), focus (2 px accent outline, 2 px offset), active (inset), disabled (40% opacity, `not-allowed`, keeps its label). | `.btn`, `.as-btn*`, `.linkbtn`, `.linkBtn`, `.sortBtn`, `.chipbtn`, `.figbtn`, `.pinbtn`, `.whybtns`, `.tourbtns` |
| Icon button | Square, 40 px. Real tooltip on hover and focus, with an `aria-label`. | `.themebtn`, `.jumpbtn` |
| Tabs | One style: underline, 2 px accent under the selected tab, 44 px tall, scrolls sideways on a phone | `.rtabs` (boxed), `.viewtabs`, `.vptabs`, `.ktabs`, `.vtab` |
| Panel | L1 surface, strong rule frame, double rule under the title bar, title h2 | `.panel`, `.mpanel`, `.vpanel`, `.fpanel`, `.card` |
| KPI tile | Label (small, muted), value (metric) with unit, then **one** line: change against comparison plus a certainty badge. A definition is a "?" that opens a tooltip linking to Definitions. No paragraphs. | `.kpi`, `.tile`, `.stat`, `.pstat`, `.tvtile`, `.moneycards` |
| Table | L1 frame, raised header row, hairline rows, right-aligned numbers, sortable headers (an arrow shows the state), a sticky header past 20 rows, totals in a `tfoot` above a strong rule | 22 `*table` classes (keep them as modifiers) |
| Status | Shape plus word plus colour, always all three: ■ OK, ▲ Watch, ⯃ Act now, ○ Inactive, ◇ Learning | the same, unified |
| Certainty badge | Measured (solid), Calculated (dotted), Estimated (dashed), Projected (dashed with accent) | keep: it is distinctive |
| Banner | Inline, inside the panel it concerns. Info or Watch or Act tone with a shape. The global demo notice lives in the context bar only. | repeated full-width demo notice |
| Select / dropdown | 40 px, sunken fill, custom caret, the label above. The list shows a checkmark on the selected item. | native selects with mixed widths |
| Search | Magnifier, a clear button, the result count to the right ("5 of 14") | the same, made standard |
| Tooltip | Opens after 150 ms on hover and at once on focus. L2 surface, 1 px rule. Value, unit, period and certainty. Never the `title` attribute. | 8 `title` tips, SVG `<title>` |
| Modal / sheet | L2, 1 px rule frame, focus trapped, Esc closes. A bottom sheet on a phone. | `.jumpdlg`, the auth card |
| Empty state | Inside the frame of its pattern. One sentence that states the fact as a win where possible ("No safety stops in the last 7 days"), plus the next action. | ad hoc |
| Loading | A frame-shaped skeleton after 300 ms; nothing before that | ad hoc |
| Date / period selector | In the top bar: presets plus custom, then the comparison | none today |
| Asset selector | Jump to, plus a breadcrumb dropdown on each level | none |

### D5. Charts

- **Every chart states:**
  - the question it answers, as its title ("Did we make target each day?");
  - the units on the axis;
  - the period;
  - the comparison;
  - certainty, when it is not measured.
- **The last partial period** is dashed and labelled "so far", or left out. This rule is P0.
- **Target lines** are a 1 px ink-muted dashed rule with a label.
- **Series colours:** ink, steel and info blue. Status colours appear only for status, and brass never appears.
- **Hover:** a crosshair and tooltip on line charts, a per-bar tooltip on bars. A table view is always available; `lineChart` already does this with a hidden `table.vh`, so extend it to all charts.
- **Never** pie, dual axes or 3D bars, as `06-ux.md` already says.

### D6. Tables

- **Columns:** the identity column first, with its status shape; then status with a reason; then numbers, right-aligned with units in the header.
- **Rows:**
  - the whole row is clickable, and a resting chevron shows it;
  - zebra striping is off; hairlines are on.
- **Totals** go in a `tfoot`.
- **On a phone:**
  - keep the first two columns and the key number;
  - the other columns go into an expandable row;
  - never scroll the page sideways.

### D7. Responsive rules

| Width | Rail | Grid | Behaviour |
|---|---|---|---|
| 1440 | Icon plus label | 12 | Full analysis plus records side by side where useful |
| 1280 | Icon plus label | 12 | The same; KPI rows of 4 |
| 768 | Icon only (labels on hover) | 8 | Panels stack; tables keep 4 to 5 columns; Map full width with Needs attention below |
| 390 | Bottom bar with 4 items plus More | 4 | KPIs 2×2; charts full width at 200 px height; tables in expandable rows; sections collapsed after the first two |

Targets:
- Page length at 390 px: no more than 4 screens before the records section. Today Maintenance is 23 screens.
- Hit targets: at least 44 px on touch and at least 32 px on desktop.

### D8. Accessibility

- Status is never shown by colour alone. Halberd already meets this.
- Every chart has a table view.
- Every icon control has a name and a tooltip.
- Fleet and the other pages get `h2` sections.
- Contrast is checked on SVG text, which this audit did not cover.
- `prefers-reduced-motion` stops the map routes and figure animation.
- Focus order follows the visual order. Focus moves to the `h1` after a route change.

---

## E. User journeys

Each journey gives today's clicks, then the proposal.

1. **Factory manager: "are we OK today, and what do I do?"**
   - **Today:** Overview → read 4 tiles and the misleading sparklines → scroll to Priority issues → click an asset. It lands on one of three templates.
   - **Proposed:** the context bar shows 2 Act now on every page → Overview leads with output against target and the Act now list → one click to the asset, which always looks the same. Three steps, no doubt about the period.
2. **Maintenance manager: "what do I fix this week?"**
   - **Today:** Maintenance → scroll 4,800 px past the checks to reach the reliability table.
   - **Proposed:** Maintenance opens on the work queue (Act now, Watch, Due) → open an asset's Health tab → Comment, or a work order to the connected system → the reliability table is second on the page.
3. **Financial manager: "is this paying back?"**
   - **Today:** Financials → 14 tiles over 5,700 px. The answer, 0.9 years, is in the third row.
   - **Proposed:** Financials opens with payback and the 7-day net saving waterfall, every bar badged → expand an assumption → it links to the Settings field it comes from.
4. **Operations director (several sites): "which site needs attention?"**
   - **Today:** not possible; the switch exists only for demo sites.
   - **Proposed:** the organisation's Overview is a table of factories → select one, and the whole app rescopes; the breadcrumb shows it.
5. **Integrator: "is the data arriving and correct?"**
   - **Today:** Settings → API, connect, and Definitions are in separate places.
   - **Proposed:** a Settings › Integrations section with the connection status and last message for each asset, linked from the timestamp in the context bar. Definitions is linked from every metric's "?".

---

## F. Data-visualisation recommendations

| Chart (where) | Question it answers | Verdict | Change |
|---|---|---|---|
| KPI sparklines (Overview) | Is it trending? | **Retain, fix** | Dash or remove the partial day (P0); one muted colour, not brass; give the previous period as a number |
| Production by day (Overview, Production) | Did we make target each day? | **Retain, fix** | Partial day (P0); add the target line; bars instead of a line for daily totals |
| Area bars (Overview, Production) | Which area is behind? | **Retain** | 100% marker; sorted worst first |
| Status bar (Overview) | How is the fleet split? | **Retain** | Label counts on the segments; shapes in the legend |
| Areas by utilisation (Map) | Busiest area | **Simplify** | Merge into the "Every area" table as in-cell bars |
| Fleet utilisation bars (Fleet) | Which assets are idle? | **Retain** | — |
| 28-day availability and utilisation (asset profile) | Is this asset getting worse? | **Retain** | Add the comparison band (its first 28 days) |
| Elbow current figure (arm Health) | Is the joint drifting from its normal? | **Retain** | Sentence-case labels; show the normal band and the limit numerically |
| Intelligence charts (11 on Insights) | Various | **Move** | To Explore and Periods; Insights becomes a feed |
| Financial tiles (Financials) | Do savings exceed cost? | **Replace** | Waterfall: labour saved → running cost → maintenance → net |
| OEE (several places, as numbers) | Where is time lost? | **Introduce** | A loss waterfall from planned time through availability, performance and quality losses to good output |
| Downtime by cause | What stops us most? | **Introduce/standardise** | A sorted horizontal bar (Pareto) with cumulative % in the table view |
| Hour × day utilisation | When are we idle? | **Introduce** | A heatmap (7 × 24), one sequential hue, on Production |
| Reliability (Maintenance) | Which asset fails most and takes longest to fix? | **Introduce** | A scatter of MTBF against MTTR, one dot per asset, with quadrant labels. Keep the table. |

---

## G. Roadmap

### P0: trust and wayfinding (first, small, no new look needed)

1. Partial-day handling in every chart and sparkline (Overview, Production, Tasks): dashed "so far" or excluded. Extend the `historyChart` clamp, and add a test.
2. One status vocabulary. Act now, Watch and OK apply to assets only, from one function, so Map, Fleet, Overview, Intelligence and the ledger give the same counts. Intelligence tiles are renamed by finding kind.
3. Jump to indexes fleet assets (humanoids, mobile robots) and areas; remove duplicate pages.
4. A "More" item on the phone bar, so no page is unreachable.
5. Fleet shows machine status and area from the model, not "n/a".

### P1: one shell, one asset page

6. The top bar gets factory and period controls; scope goes into the URL. The period control drives every module.
7. The ledger becomes a global context bar; the demo notice is folded into it.
8. A breadcrumb on every detail page.
9. One Asset template for arms, fleet robots and machines. Old routes redirect.
10. Accent and Watch colours separated (validated); a single token file.
11. KPI tiles lose their paragraphs; "?" links to Definitions.
12. Overview reordered (output against target first); duplicate next-steps removed.
13. Maintenance opens on the work queue; Intelligence Insights becomes a feed; Financials opens on the waterfall.
14. Settings split into sub-pages, with targets of 40 px or more.

### P2: one component set

15. Type scale cut to 7 steps; tabular numbers.
16. Buttons, tabs, panels, tiles and tables merged into the components above (CSS refactor, no layout change).
17. A real tooltip component; table views for every chart.
18. The older pages folded into tabs of the command pages, with redirects.
19. Sortable table headers; saved Fleet views.

### P3: later

20. An organisation-level multi-site Overview.
21. The new charts: OEE loss waterfall, cause Pareto, utilisation heatmap, MTBF/MTTR scatter.
22. Zoom and pan on the Map; hover cards.
23. Integrations status page.

Each item is a separate, reviewable change.

---

## H. Visual direction

**"A calm instrument that tells you what to do next."**

- **Ground:** charcoal, not black. Panels are one step up, framed by a strong rule with a double rule under the title. The panels are what make Halberd look like Halberd; keep them.
- **Colour economy:**
  - About 60% ground, 30% panel and 10% everything else.
  - Brass marks "you are here" and the one primary action per page, nothing more.
  - Status colours appear only where something is abnormal. A healthy page is mostly grey with green squares, and that should feel good, not empty: say so ("All 14 assets OK").
- **Type:**
  - Grenze for page and panel titles only: the one historical, forged note.
  - Barlow for everything else; numbers tabular.
  - No all caps, no monospace labels.
- **Density:** high but quiet. Tables over cards, one-line captions, definitions one click away. Long explanations live on Definitions, where they are already well written.
- **Drawings:** the machine drawings are Halberd's signature. Use them where they explain something:
  - asset headers;
  - the Map;
  - empty states ("Connect your first robot", with its drawing).

  Not as decoration.
- **Positive framing:** each page leads with what went well and what to do, using the "Needs you" chips and the wins (target met, no safety stops), and keeps warnings in proportion.

**Not copied:** no other product's layout, iconography or colours. The patterns borrowed (section 9) are generic: a global time picker, a command palette, object pages and an operator-screen colour discipline.

---

## 9. Competitive patterns (from public knowledge, not inspected live)

| Product | Pattern worth learning | Where it applies |
|---|---|---|
| Grafana, Datadog | A global time range and template variables (site, line) in the top bar; everything rescopes | Top bar period and factory (C) |
| Linear | A command palette indexing every object, not just pages; keyboard first | Jump to (P0 #3) |
| Stripe Dashboard | Every number paired with its comparison period and a link to how it is worked out | KPI tile (D4) |
| Palantir Foundry, Samsara | Object-centric: one object view per type, the same header and tabs wherever you came from | One asset template (P1 #9) |
| Augury | Asset health as evidence, then diagnosis, then recommended action, with confidence | Already Halberd's finding card; keep it |
| Siemens, Rockwell (ISA-101 operator screens) | Grey by default, colour reserved for abnormal | Colour economy (H) |
| ABB, Universal Robots | Fleet → asset drill-down with a live status header | Breadcrumb and context bar |
| Tulip | Simple shop-floor views for operators; a TV and kiosk mode kept apart from the analysis | Keep TV separate |

---

## Evidence

- **Screenshots:**
  - a selection is in `docs/platform/img/09/`;
  - the full set (80 views plus 20 full-page) was captured locally and not committed.
- **Measured:**

  | Measure | Result |
  |---|---|
  | Font sizes at 1440 | 28 |
  | Settings controls | 125, of which 32 under 32 px |
  | `.sortBtn` height | 17 px |
  | `.linkbtn` height | 20–21 px |
  | Jump to "H-014" | "Nothing by that name" |
  | Brass and Watch colours | `#f9a800` and `#f2b233` (light theme: both `#8a5d00`) |
  | `h2` sections on Fleet | 0 |

- **Page heights:**

  | Page | 1440 px | 390 px |
  |---|---|---|
  | Intelligence | 5,927 | 14,811 |
  | Financials | 5,726 | 17,869 |
  | Maintenance | 4,801 | 19,497 |
  | Tasks | 4,474 | — |
  | Fleet asset | 4,311 | 9,221 |
