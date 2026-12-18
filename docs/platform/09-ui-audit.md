# 09. UI/UX audit and design system proposal

December 2026. The audit was reviewed and approved. The first batch of fixes is live: every P0 item, plus three quick
P1 items (Tasks colours, site switch keeps the page, task log opens on failed tasks). The design system (sections C and D)
is now in the app, without the global period control: see `10-design-system.md`. Next: the single asset page from the
mock-up in section 10 and the period control.

There have been two passes:

- **First pass:** every page at four widths, plus measurements.
- **Second pass:** the parts the first pass skipped.
  - Every page read in full.
  - Each module's links to assets tested.
  - The site switch, Ask Halberd and error states tried.
  - Keyboard order checked.
  - Annotated screenshots and a mock-up of the proposed asset page (section 10).
  - One correction to the first pass: Financials already has a waterfall, rankings and a scenario tool. Its problem is their order, and two capital figures that disagree.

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
   - "Act now" is counted three ways:
     - Overview: "5 to act on now", because it includes late orders;
     - Map and Fleet: 2;
     - Intelligence: "Priority 0", and "Unusual 10, 6 to act on now".
   - Financials gives two capital figures on one page. "€840,000 invested, payback 0.9 years" sits at the top, and "Capital invested €929,700, payback 1.0 years" further down. They come from two calculations: `c.invested` and `E.capital`, which also counts installation.
   - On Safety, the incident chart is titled "Last 7 days", but it plots 14 days, and its caption says so.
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

- **Purpose:** stops, emergency stops and zone entries; what needs a look, and whether it's getting worse.
- **User:** factory manager, safety lead.
- **What it communicates:**
  - four tiles: safety stops, emergency stops, zone entries, and days since the last emergency stop;
  - "Needs a look";
  - a five-item "Safety checks" list (Done or To do);
  - a dot plot of when each incident happened;
  - a 28-day trend with three tabs;
  - "Every incident" and "By robot" tables.
- **What is good:**
  - Emergency stops are always Act now, with a clear stated rule: "any emergency stop, or 5 protective stops on one robot in 7 days".
  - The checks list frames safety as things done, not only alarms.
  - Days since the last emergency stop is the right headline.
- **What is missing:**
  - **P1.** Each incident has no state: open, reason given or closed. Today "Find out who pressed it and why" cannot be recorded on this page. Arms have "Why the program stopped", but humanoids and mobile robots have no equivalent.
  - **P1.** The incident table has no area column and no duration.
  - **P2.** No filter by area or kind.
- **Problems:**
  - **P0.** The dot plot is labelled "Last 7 days" above the chart, but its axis runs from 30 Nov to 12 Dec and its caption says "the last 14 days".
  - **P2.** "Needs a look" stretches to the height of "Safety checks", which leaves about 300 px of empty panel under two items.
  - **P2.** Machines show "n/a" for zone entries and slowdowns. Show "—" with a note, or hide those columns when the asset has no safety field.
- **Never ambiguous:** red is used only for emergency stops and Act now here, which is right. The protective-stop triangle is grey on the dot plot, so it doesn't clash with Watch. Keep that.
- **On phones:** the page is missing from the bar (P0, see Shell).

### F. Tasks

- **Purpose:** what work is queued, running, done and failed, and which robot should take the next task.
- **What it communicates:**
  - five tiles: queued next hour, in progress, done, failed, average task;
  - a task timeline with a "Now" line (last hour recorded, next hour suggested);
  - "Why tasks failed" bars;
  - "Failing again and again";
  - a queue with a suggested plan and "Why this robot";
  - a paged 7-day task log.
- **What is good:** the timeline is the best chart in the app. It answers "what is happening and what comes next" at a glance. "Failing again and again" turns failures into to-dos.
- **Problems:**
  - **P1.** Queued and in-progress tasks use the Watch amber, both in the timeline and as the "Queued" dot. Amber should mean "needs attention". A queued task is normal, so use info blue or ink.
  - **P1.** The task log opens on all results (127 pages, almost all "Done"). Open it on Failed, with "All" one click away.
  - **P2.** Each "Why this robot" cell is a two-line sentence. Show the reason in one phrase ("Free now, already in Stores"), with the full sentence on hover.
  - **P2.** 9,700 px tall at 768 px.
- **Preserve:** the timeline, the suggested plan (suggest-only, never sending commands), and the failure reasons.

### G. Production

- **Purpose:** finished parts against target, what each robot did, and when the open orders will finish.
- **What it communicates:**
  - four tiles: finished parts, robot cycles, line rate, open orders;
  - "Finished parts against target" (a line with a dashed target);
  - "Output by robot";
  - a suggested schedule (a Gantt chart with due markers);
  - an orders table with "Late by";
  - daily production records with % of target.
- **What is missing:**
  - **P1.** What held output up. The bottleneck, and the loss from planned time to good output, live on the older Line page (`#/line`), which this page doesn't link to. The factory manager's journey dead-ends here (section E).
  - **P1.** Performance by shift and by line.
- **Problems:**
  - **P0.** The partial-day cliff: Monday's 372 so far is plotted as a whole day. The target is pro-rated (432), so the dashed line falls too. The records table says 86% for a day that isn't over.
  - **P1.** "Output by robot" puts arm cycles and robot tasks on one bar scale (7,268 cycles beside 3,039 tasks). Those units don't compare. Split it into two groups, or show each robot's output against its own normal.
  - **P2.** Every bar in the schedule is red because all three orders are late. If the colour stays, add the late amount on the bar.
- **Preserve:**
  - the schedule with "Now" and due markers, and its honest note "Halberd does not change what the robots run";
  - the orders table;
  - the records table with status shapes.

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
- **The seven questions a finding should answer, checked against the cards today:**

  | Question | Today |
  |---|---|
  | What happened | Yes, in the title |
  | Which asset or line | Yes, in the title |
  | Why it matters | Partly: in "Impact" |
  | Evidence | Yes: "What the data shows", with a link to the metric and a certainty badge |
  | Operational impact | Yes |
  | Financial impact | **Missing** on maintenance findings. The figure exists on Financials ("Lost output") but is not carried onto the card. |
  | What to do next | Yes |

  Add a money line where Financials has a priced figure. Say "Not priced: add a margin in Settings" where it doesn't, as Financials already does.
- **Ask Halberd:**
  - **P1.** It sits in the middle of the Intelligence page, not in the rail or in Jump to, so most users won't find it.
  - **P1.** The answer appears below a list of 13 suggested questions, out of sight after you press Ask.
  - **P2.** It doesn't cover machines.
  - **P2.** The suggestions list repeats "Which robot costs us the most?" twice.

  Proposal: open Ask from Jump to (typing a question there falls through to Ask), and show the answer above the suggestions.
- **Alerts:**
  - Halberd has no alerts page. Alert rules, email, chat and work orders live in Settings and Rules. "Needs you" items appear only on arm pages in the ledger.
  - Under the four layers (section C), the Understand layer would hold a single list of open items (Act now, Watch, to-dos) with their state. That is a proposal for later (P3), not an existing feature.

### J. Financials

![Financials](img/09/financials-1440.jpg)

- **Purpose:** the cost to own and run, what it saves, and payback.
- **User:** financial manager, owner, integrator preparing a business case.
- **What it has, in order down the page:**
  1. Tiles: measured, then estimated, then projected.
  2. "Where the cost goes".
  3. "Labour saved against cost" by kind.
  4. A 7-day waterfall from labour saved to net saving.
  5. A payback curve.
  6. A "By robot" table.
  7. "Asset economics, a year": a "For managers" summary, five tiles, "Weakest returns", "Annual return by robot" (a ranking), and an "Every robot" table with capital, cost, ROI, payback and cost over life.
  8. "Lost output".
  9. "Try a decision": a scenario tool with a sensitivity chart.
  10. "Typical costs used".
  11. A "Robot marketplace, Planned" card.

  This covers almost everything the brief asks for: capital, operating cost, energy, labour saved, cost per unit and per hour, ROI, payback, total cost of ownership, waterfalls, rankings and scenarios. My first pass understated it.
- **Problems:**
  - **P0.** Two capital figures and two paybacks. The top says "€840,000 invested, 0.9 years"; asset economics says "€929,700, 1.0 years". A financial manager who sees both stops trusting both. Use one capital figure (price plus installation) and one payback definition, and state it once.
  - **P1.** The best answers are low on the page. "Weakest returns" and "Annual return by robot" start at about 2,300 px, and "Try a decision" at about 4,900 px.
  - **P1.** "Cash saved a year €923,239" and "Annual return €774,689" are two annual figures with different definitions, and their names don't say how they differ.
  - **P1.** The tile grids leave empty cells (3 of 5, 4 of 5, 2 of 5), and the top rule stops partway.
  - **P2.** The "Robot marketplace, Planned, not yet built" card is a placeholder on a working page. Move it to the roadmap or the website.
  - **P2.** In "Labour saved", "628 h" is squeezed beside the Estimated badge.
  - **P2.** "Lost output" says "Not priced" on 9 of 11 rows. Collapse those rows into one line ("9 robots not priced: add a margin in Settings").
- **Proposal:** keep all the content and reorder it into three tabs:
  - **Summary:** payback, net saving, the waterfall, weakest returns.
  - **Assets:** the every-robot table with the ranking as an in-cell bar; cost per hour and per unit.
  - **Scenarios:** Try a decision, sensitivity, typical costs.
- **Preserve:**
  - the grouping by certainty, which is excellent;
  - the waterfall;
  - "For managers";
  - Try a decision;
  - "€0" for a true zero;
  - the separate "Labour saved and parts value" view.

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
- **Sections today:**
  - Shifts
  - Output and cost
  - Robot costs
  - Robots and line order
  - Spare parts
  - Alert email
  - Alerts to chat and work orders
  - API keys
  - Activity
- **What the brief expects and is not there:**
  - organisation;
  - users and roles;
  - permissions;
  - factory details (name, time zone, areas; areas are edited on the Map);
  - integrations status.

  The app code has no invite or team-members screen. This audit did not sign in, so it didn't test the Account page; that needs checking with a real account.
- **Proposed structure:**
  - **Organisation:** name, factories, users and roles, billing.
  - **Factory:** details, shifts, areas and floor plan, lines and order, costs, spare parts.
  - **Connections:** robots and machines, chat, work orders, API.
  - **Notifications:** rules, email.
  - **Activity.**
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
│ Map  │ H-014  ⊖ Act now   Humanoid, heavy payload                            │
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

**Rail, grouped by the four layers**
- Today the rail groups are: Overview, Map, Fleet, Safety | Tasks, Production, Maintenance | Intelligence | Financials | Settings. Tasks sits with Operate, although it answers "what is happening".
- Proposed groups, still separated by rules:
  - **Observe:** Overview, Map, Fleet, Safety, Tasks.
  - **Operate:** Production, Maintenance.
  - **Understand:** Intelligence, with tabs for Insights, Unusual, Scorecard, Periods, Explore and Ask.
  - **Value:** Financials.
  - Settings.
- The layer names appear as group tooltips and in Jump to, not as visible labels. The rail is too narrow for labels, and a user needs the page names, not the framework.
- On a phone: Overview, Map, Fleet, Maintenance and More. More opens a sheet with the rest. Never hide a page.

**Breadcrumb** on every detail page, built from the model: Fleet › Area › Asset.

**Scope persists in the URL** (`?site=…&from=…&to=…&area=…`), so a link shared to a colleague shows the same thing.

**Switching factory keeps your place.** Today, switching the demo site from Maintenance returns you to Overview (tested). Switching should keep the page, and keep the asset if the new factory has one with the same id.

**One asset address.** Each module links to assets in up to three forms. Tested:

| Module | Address forms used |
|---|---|
| Fleet | `#/fleet/<id>`, `#/robots/<serial>`, `#/machine/<id>` |
| Maintenance | `#/fleet/<id>`, `#/robots/<serial>`, `#/machine/<id>` |
| Production | `#/fleet/<id>`, `#/robots/<serial>` |
| Intelligence | `#/fleet/<id>`, `#/robots/<serial>` |
| Safety | `#/fleet/<id>`, `#/robots/<serial>` |
| Overview | `#/fleet/<id>`, `#/robots/<serial>` |
| Map | `#/fleet/<id>` |
| Tasks | `#/fleet/<id>` |

Proposal: `#/asset/<id>/<tab>` everywhere. Links from a finding carry the context (`#/asset/H-014/health?finding=joint-temp`), so the asset opens on the right tab with the finding highlighted. Old forms redirect.

**Unknown addresses.** An unknown page (`#/nonsense`) silently shows Overview. An unknown asset gives two different messages: "No robot called NOPE on this site" and "That robot isn't on this site". Use one not-found state, with Jump to open.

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

The five journeys from the brief, walked in the mixed demo. Each gives today's route, where it breaks, and the proposed route.

### Journey 1: factory manager

**Path:** Overview → underperformance → Production → bottleneck → asset → cause → recommended action.

**Today:**
1. Overview: the sparklines suggest a collapse that is really the partial day. The real signal, "5 to act on now", mixes late orders with asset faults.
2. Production: it shows the shortfall (3 orders late) but not the cause. There is no bottleneck panel and no link to the Line page, where the bottleneck lives.
3. The user has to find the asset from "Output by robot". That list is ranked by volume, not by what held the line up.
4. The asset page differs by kind, and the cause (Health) is on its own tab or list.

**It breaks at step 2:** a dead end.

**Proposed:**
1. Overview "Output vs target" links to Production.
2. Production leads with the loss waterfall and the bottleneck (moved from Line), each loss linking to the asset.
3. The asset opens on Health with the finding highlighted, and the next step and money line are on the card.

Four clicks, each with the period visible.

### Journey 2: maintenance manager

**Path:** Maintenance → overdue → asset → fault history → operational impact → maintenance cost.

**Today:**
1. Mobile robots and humanoids have service dates (Overview shows "Service: AMR-005, due in about 6 days"). The arms in this demo have no service interval set: Safety's checks list says so, but Maintenance doesn't say it at the top.
2. Fault history is in the reliability table (good), but it sits below the long checks list.
3. The impact is on the Intelligence card ("2,464 tasks a week fall to the rest of the line").
4. Maintenance cost is on Financials, under "Where the cost goes", as one site figure. No asset page shows its own maintenance spend.

**Proposed:**
1. Maintenance opens on a work queue: Overdue, Due this week, Act now findings. Where no interval is set, the first line says so, with a link to set it.
2. The asset's Maintenance tab holds its fault history (MTBF, MTTR), its service record and its upkeep cost, with a certainty badge.
3. The impact line comes from the finding.

### Journey 3: financial manager

**Path:** Financials → expenditure → compare assets → poor performers → cost drivers → improvement opportunities.

**Today:** the content is all there: Where the cost goes, Every robot, Weakest returns with reasons, Try a decision. But:
- it runs in a different order (the answers are 2,300 to 4,900 px down);
- the two capital figures disagree.

**Proposed:** the three Financials tabs:
1. Summary: payback, net saving, weakest returns.
2. Assets: ranking and cost per unit.
3. Scenarios: try a decision.

Weakest returns links to the asset's Money tab. Fix the capital figure first.

### Journey 4: operations director

**Path:** Overview → compare factories → underperforming site → Production → Intelligence → financial impact.

**Today:** not possible. The app holds one site per account. The demo's site switch loads separate demo factories one at a time, with no comparison.

**Proposed:**
1. An organisation Overview, a table of factories (output vs target, OEE, Act now, net saving), shown only to organisations with more than one site.
2. Select a row; the app rescopes; then Journey 1 applies.

This is P3: it needs multi-site data first.

### Journey 5: integrator

**Path:** select customer factory → fleet health → asset issues → performance → service or customer report.

**Today:**
- Partly possible. A factory can share a weekly report with its integrator by private link (Reports).
- The sign-up form asks whether you are "a factory that runs the robots" or "an integrator that services them".
- This audit found no integrator view across customers, and didn't test signed-in integrator accounts.

**Proposed:**
1. For integrator accounts, the organisation switcher lists customer factories.
2. Fleet health and asset pages work as for the factory.
3. "Prepare report" on the asset or factory produces the existing weekly report for that scope.

This is P3; it depends on account roles.

---

## F. Data-visualisation recommendations

| Chart (where) | Question it answers | Verdict | Change |
|---|---|---|---|
| KPI sparklines (Overview) | Is it trending? | **Retain, fix** | Dash or remove the partial day (P0); one muted colour, not brass; give the previous period as a number |
| Production by day (Overview, Production) | Did we make target each day? | **Retain, fix** | Partial day (P0). The target line already exists; use bars instead of a line for daily totals. |
| Area bars (Overview, Production) | Which area is behind? | **Retain** | 100% marker; sorted worst first |
| Status bar (Overview) | How is the fleet split? | **Retain** | Label counts on the segments; shapes in the legend |
| Areas by utilisation (Map) | Busiest area | **Simplify** | Merge into the "Every area" table as in-cell bars |
| Fleet utilisation bars (Fleet) | Which assets are idle? | **Retain** | — |
| 28-day availability and utilisation (asset profile) | Is this asset getting worse? | **Retain** | Add the comparison band (its first 28 days) |
| Elbow current figure (arm Health) | Is the joint drifting from its normal? | **Retain** | Sentence-case labels; show the normal band and the limit numerically |
| Intelligence charts (11 on Insights) | Various | **Move** | To Explore and Periods; Insights becomes a feed |
| Financial tiles (Financials) | Do savings exceed cost? | **Simplify** | The waterfall already exists lower down: move it to the top and cut the tiles to payback and net saving |
| Payback curve (Financials) | When are we paid back? | **Retain, fix** | One capital figure; remove the brass frame around the chart |
| Annual return by robot (Financials) | Which asset earns least? | **Retain** | Move it up; merge it into the every-robot table as an in-cell bar |
| Try a decision and sensitivity (Financials) | What if we change X? | **Retain** | Its own tab; label every output Projected (it already is) |
| Incident dot plot (Safety) | When and on which robot? | **Retain, fix** | The title says 7 days but it plots 14 (P0) |
| Safety trend, 28 days (Safety) | Getting better or worse? | **Retain** | Mark the previous 7 days' total as a reference line |
| Task timeline (Tasks) | What is running and what is next? | **Retain** | Queued and in-progress in info blue, not Watch amber |
| Why tasks failed (Tasks) | What causes failures? | **Retain** | Already a sorted bar; add a link from each cause to its tasks |
| Output by robot (Production) | Who did the work? | **Replace** | Cycles and tasks on one scale don't compare: two groups, or against each robot's normal |
| Suggested schedule (Production) | Will orders finish on time? | **Retain** | Late amount on the bar |
| OEE (several places, as numbers) | Where is time lost? | **Introduce** | A loss waterfall from planned time through availability, performance and quality losses to good output |
| Downtime by cause | What stops us most? | **Introduce/standardise** | A sorted horizontal bar (Pareto) with cumulative % in the table view |
| Hour × day utilisation | When are we idle? | **Introduce** | A heatmap (7 × 24), one sequential hue, on Production |
| Reliability (Maintenance) | Which asset fails most and takes longest to fix? | **Introduce** | A scatter of MTBF against MTTR, one dot per asset, with quadrant labels. Keep the table. |

---

## G. Roadmap

### P0: trust and wayfinding (first, small, no new look needed)

1. **Financials:** one capital figure and one payback definition (today €840,000 and 0.9 years against €929,700 and 1.0 years on the same page).
2. **Safety:** the dot plot's title matches its 14 days.

3. Partial-day handling in every chart and sparkline (Overview, Production, Tasks): dashed "so far" or excluded. Extend the `historyChart` clamp, and add a test.
4. One status vocabulary. Act now, Watch and OK apply to assets only, from one function, so Map, Fleet, Overview, Intelligence and the ledger give the same counts. Intelligence tiles are renamed by finding kind.
5. Jump to indexes fleet assets (humanoids, mobile robots) and areas; remove duplicate pages.
6. A "More" item on the phone bar, so no page is unreachable.
7. Fleet shows machine status and area from the model, not "n/a".

### P1: one shell, one asset page

8. The top bar gets factory and period controls; scope goes into the URL. The period control drives every module.
9. The ledger becomes a global context bar; the demo notice is folded into it.
10. A breadcrumb on every detail page.
11. One Asset template for arms, fleet robots and machines. Old routes redirect.
12. Accent and Watch colours separated (validated); a single token file.
13. KPI tiles lose their paragraphs; "?" links to Definitions.
14. Overview reordered (output against target first); duplicate next-steps removed.
15. Maintenance opens on the work queue; Intelligence Insights becomes a feed; Financials opens on the waterfall.
16. Settings split into sub-pages, with targets of 40 px or more.

### P2: one component set

17. Type scale cut to 7 steps; tabular numbers.
18. Buttons, tabs, panels, tiles and tables merged into the components above (CSS refactor, no layout change).
19. A real tooltip component; table views for every chart.
20. The older pages folded into tabs of the command pages, with redirects.
21. Sortable table headers; saved Fleet views.

### P3: later

22. An organisation-level multi-site Overview.
23. The new charts: OEE loss waterfall, cause Pareto, utilisation heatmap, MTBF/MTTR scatter.
24. Zoom and pan on the Map; hover cards.
25. Integrations status page.

Added in the second pass:

- **P1**
  - Tasks: queued and in-progress move off the Watch amber. The task log opens on Failed.
  - Production links to the bottleneck and the loss waterfall (moved from Line).
  - Switching factory keeps the page.
  - One asset address (`#/asset/<id>/<tab>`), with the finding context in the link.
  - A financial impact line on Intelligence findings where Financials has a priced figure.
  - Ask Halberd reachable from Jump to, with the answer above the suggestions.
  - Safety incidents get a state (open, reason given, closed), an area and a duration.
  - Financials reordered into three tabs: Summary, Assets, Scenarios.
- **P2**
  - A skip link.
  - One not-found state.
  - The marketplace placeholder removed from Financials.
  - Settings regrouped into Organisation, Factory, Connections, Notifications and Activity.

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
| Bloomberg Terminal | Density with a strict grammar: every screen has the same command line, the same function keys and the same table behaviour, so a dense page is still predictable | One component set; Jump to as the command line |
| Apple | One primary action per screen, generous but exact spacing, and text that explains in one sentence | One brass button per page; one-line captions |
| Siemens, Rockwell (ISA-101 operator screens) | Grey by default, colour reserved for abnormal | Colour economy (H) |
| ABB, Universal Robots | Fleet → asset drill-down with a live status header | Breadcrumb and context bar |
| Tulip | Simple shop-floor views for operators; a TV and kiosk mode kept apart from the analysis | Keep TV separate |

---

## 10. Illustrated: current problems and the proposed fix

### Current app, annotated

The colour of each box gives the priority:

- red: P0;
- amber: P1;
- blue: P2.

The labels are the audit's findings.

![Overview, annotated](img/09/annot-overview.jpg)

On Overview, "5 to act on now" counts late orders as well as assets. Map and Fleet say 2 for the same moment.

![Financials top, annotated](img/09/annot-financials.jpg)
![Financials asset economics, annotated](img/09/annot-financials-econ.jpg)
![Fleet, annotated](img/09/annot-fleet.jpg)
![Safety, full page](img/09/safety-1440-full.jpg)

### Proposed asset page, mock-up

![Asset page mock-up at 1440](img/09/mock-asset-1440.jpg)
![Asset page mock-up at 390](img/09/mock-asset-390.jpg)

The HTML of the mock-up is [09-mock-asset.html](09-mock-asset.html). It is a static file, not wired into the app.

**What it shows:**
- **Top bar:** organisation › factory, and the period with its comparison.
- **Context bar:** one shared status count, the output headline and the data time. The demo notice is a small tag.
- **The rest:**
  - the Observe / Operate / Understand / Value rail groups;
  - a breadcrumb;
  - one asset header with a verdict sentence;
  - one tab style;
  - four tiles without paragraphs, each with a "?" and a certainty badge;
  - a Health panel whose finding carries evidence, next step and impact;
  - option B colour (selection in ink, brass only on the logo and the primary action);
  - on a phone, a bottom bar with More.

**Where the figures come from:**
- The asset figures are H-014's demo figures from the current app.
- The status counts are Map's 2 Act now and 1 Watch.
- The finished-parts figure is Production's.
- The 28-day chart is drawn only to show the style, and the mock-up says so.

**Not in the mock-up:** the machine drawing on the asset page. It stays, in the header or a side panel; it was left out only to keep the mock-up small.

---

## Evidence

- **Screenshots:**
  - a selection is in `docs/platform/img/09/`, with annotated ones and the mock-up from the second pass;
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
  | Address forms used for assets | 3 (`#/fleet`, `#/robots`, `#/machine`), plus `#/robot` |
  | Site switch from Maintenance | lands on Overview |
  | Unknown page `#/nonsense` | shows Overview, no message |
  | Skip link | none |
  | Users, roles and permissions screens | none in the app code |

- **Page heights:**

  | Page | 1440 px | 390 px |
  |---|---|---|
  | Intelligence | 5,927 | 14,811 |
  | Financials | 5,726 | 17,869 |
  | Maintenance | 4,801 | 19,497 |
  | Tasks | 4,474 | — |
  | Fleet asset | 4,311 | 9,221 |
