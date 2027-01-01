# Halberd platform: audit, specifications and roadmap

These documents are the product and engineering half of the operating-intelligence brief from 14 December 2026. The
commercial strategy and the five-year revenue model are kept private: they are in Linear and Google Drive, not in this
public repository.

1. [Audit of the existing app](01-audit.md)
2. [Product specification](02-product-spec.md)
3. [Intelligence specification](03-intelligence-spec.md)
4. [Financials specification](04-financials-spec.md)
5. [Unified data model](05-data-model.md)
6. [UX and design](06-ux.md)
7. [Technical roadmap](07-roadmap.md)
8. [Phase 1: data foundation](08-foundation.md)
9. [UI/UX audit and design system proposal](09-ui-audit.md)
10. [Design system (Phase 2)](10-design-system.md)
11. [Agent-first workspace (first implementation)](11-agent-first.md)
12. [The factory creation and operating platform](12-factory-platform.md)
13. [Implementation audit](13-implementation-audit.md)
14. [Factory Workspace interface](14-factory-workspace-ui.md)
15. [Agent-first redesign: Town walkthrough and proposal](15-agent-first-redesign.md), with a [mock-up](15-mock-agent.html)
16. [Halberd Connect product requirements](16-connect-prd.md) and [capability audit](16-capability-audit.md)
17. [Technical roadmap: Halberd Connect and the five layers](17-technical-roadmap.md)
25. [Design direction: the factory is the interface](25-design-direction.md)
26. [Implementation plan for the new direction](26-implementation-plan.md)
27. [Implementation ledger: each requirement, its code and its evidence](27-implementation-ledger.md)
31. [Keeping records for real sites: the switch, backup and restore](31-keeping-records.md)

## Changelog

### 23 December 2026: George answers, and every problem has its own page
On the live site from 23 December 2026.
- **George.** Press the robot at the foot of the menu, on any page, and ask in your own words. George answers from the site's
  own data, says of each line whether it is a fact, a calculation, a prediction, an estimate or a recommendation, and says
  so when it can't tell. It works from written rules, not a language model, and only suggests.
- George answers a factory manager's questions: what is stopping us from meeting today's target, which robot costs the most
  and which gives the best return, what to make tomorrow, what needs maintenance, where spare robots would help, why a named
  day was low, what caused the lost time, which robots are under-used, and what another robot would add.
- **Findings.** Each problem has a page of its own, from its first reading, through what was decided and done, to whether the
  repair held. Closing a task asks what was done. The trial's page counts these findings.
- **One set of money figures.** Financials and Money use the same costs, and an hour a robot runs counts as half an hour of a
  person's work until the site says otherwise.
- **Planned time.** An unattended shift counts only for the robots that run it. With no shifts set, planned time is the hours
  a robot usually runs, not every hour on the clock.
- **Late orders** are judged one way on every page.
- **A month is a month.** Asked about this month, last month or November, George adds up that month for parts and lost time.
  For anything else it says that it can only answer for the last 7 days.
- **A site with one robot** is no longer told about "the last robot on the line", or sent to a page that needs two.
- **Periods have one name each.** "7 days to today" counts whole dates with today so far; "the last 7 days" is 7 times 24
  hours up to the latest reading.
- On a phone, the small links in George's answers and on its page take a press over a larger area.
- **The Line page** counts what the robots made and simulates only what a change would add. Robots whose counts differ are read
  as separate cells; Settings can say that they are one line.
- **Fixed:** a robot's page froze where there is no graphics card, because the 3D view opened by itself. It now opens by
  itself only where a card draws it.
- **Fixed:** on GitHub the brand check read colours from the first page only. It now reads every page.
- The brain has notes on [George](../../brain/george.md), the [line model](../../brain/line-model.md), the
  [findings record](../../brain/findings-record.md) and [checking the app](../../brain/checks.md).

### 22 December 2026: the floor in pictures, one stylesheet
- The factory floor on Overview and Map is made of pictures modelled and rendered from code (`tools/floor-art/`), and the Map page has a plan from above.
- The app has one stylesheet, `site/app/app.css`, and one look in light and dark. The classic and stone looks are retired.
- One set of status marks, buttons, switches, figure rows and tables on every page. On phones, tables read as lists.
- Fixed: in Settings, a tap on a working day changed the next day.
- See the end of [26-implementation-plan.md](26-implementation-plan.md) and of [10-design-system.md](10-design-system.md).

### 16 December 2026: Connect requirements and capability audit
- `16-connect-prd.md` sets the requirements for Halberd Connect's read-only first release: users, founder workflow,
  UR, OPC UA, MQTT and CSV connectors, the common state model, gateway targets and the phase 1 exit criteria.
- `16-capability-audit.md` grades 57 capabilities from production-ready to planned, and lists where earlier docs
  claim more than the code shows.

### 16 December 2026: technical roadmap
- `17-technical-roadmap.md` sets out the five layers (equipment, connectivity and edge, factory model, intelligence,
  applications) for the connectivity-first strategy, with the current architecture, the target per layer, security against
  ISA/IEC 62443, testing, phases with exit criteria, and what runs on free tiers today versus what needs funding.
- It supersedes parts of `07-roadmap.md`; the differences are listed in the document.

### 16 December 2026: Agent page
- Halberd now opens on the Agent page: this week's briefing, what is worth attention, and a thread of questions answered from
  the site's own data. A thread can be kept as an investigation with follow-ups.
- `?agent=off` shows how Halberd behaves when the agent is unavailable: questions pause, and every page still works.
- Decisions: open on Agent, keep the top strip, and plan a paid language model once funded. See section 5 of
  `15-agent-first-redesign.md`.

### 16 December 2026: agent-first redesign proposal
- A walkthrough of Town's public product pages (assistant, threads, tasks, memory, integrations, routines, documents and
  approvals), with what to adopt, adapt or avoid.
- A proposed structure: Agent, Tasks, Factories, Intelligence, Routines, Connections and Reports, built on the existing
  Ask Halberd engine and the agent dock from 15 December. It uses no AI service, and Halberd never controls equipment.
- A static mock-up of eight screens (`15-mock-agent.html`, screenshots in `img/15/`) using real packing demo answers. The app
  is not changed yet; the build waits for review.
- Also deployed: real tooltips on hover and keyboard focus in place of browser `title` tooltips, and a phone bar that fits.

### 15 December 2026: agent-first workspace (first implementation)
- Persistent Ask Halberd dock added across factory modules, with factory context, suggested questions and direct module navigation.
- The dock reuses the existing deterministic Ask Halberd engine and preserves typed answers, evidence links and periods.
- Added explicit product boundaries: no generative AI, external tool-use, alerts or machine-control is implied by this phase.
- See [11-agent-first.md](11-agent-first.md).

### December 2026: design system (Phase 2)
- One token and component layer, `site/app/system.css`. It is documented in `10-design-system.md` and shown live in
  the app at `#/system`.
- Brass now marks only the brand, the primary action and the current rail item. Selection and focus are ink, chart series are
  ink, steel and blue, and status colours only mean status.
- One set of status shapes everywhere (square OK, triangle Watch, octagon Act now). Before, two icon sets disagreed.
- 28 font sizes became 9 tokens, and all-caps labels were removed.
- The rail is grouped into Observe, Operate, Understand, Value and Configure. Every page has a breadcrumb, a route change moves
  focus to the title, and there is a skip link.
- Every text colour passes AA contrast in both themes. No calculation, data or route changed.

### December 2026: UI/UX audit
- Audit of every page at 1440, 1280, 768 and 390 px, with a navigation proposal, design system spec, journeys,
  chart recommendations and a P0 to P3 roadmap. Nothing in the app was changed; the redesign waits for review.
- Second pass: every page read in full, drill-down links, site switch, Ask Halberd and error states tested; the five
  journeys from the brief; annotated screenshots and an asset page mock-up (`09-mock-asset.html`). Corrects the first
  pass on Financials, and adds two P0 findings (two capital figures; Safety chart label).
- First fixes from the audit, deployed: Financials shows one capital figure and one payback; "Act now" counts assets
  the same way on Overview, Map and Fleet; today's partial day is drawn dashed and marked "so far" with no status;
  the Safety chart says it covers 14 days; Jump to finds fleet robots and areas; a More menu on phones reaches
  Safety, Tasks, Production, Financials and Settings; Fleet shows each machine's area and what it did. Also: queued
  tasks no longer use the Watch colour, switching site keeps your page, and the task log opens on failed tasks.

### 15 December 2026: Phase 1, data foundation
- **Second pass.**
  - Machines join the model, with their alarms as events.
  - Safety reads model events.
  - Maintenance gains a failures and repairs table: MTBF, MTTR and spend for every asset, with a site total.
  - Robot rows and the day-by-day production series use shift-planned time.
  - A shared chart module (`site/app/charts.js`), and a 28-day history chart on each asset profile.
  - Day figures stop at the end of the data. Before this, a part day counted its missing hours as down.
- **Unified model** (`monitor/model.mjs`). Organisation, site, line, asset, hours, task and typed events, built once
  per loaded site. Line and site figures are their assets' records added up.
- **Metric registry** (`monitor/metrics.mjs`). 32 operational and financial metrics with a unit, calculation, source,
  levels, period and basis. The new Definitions page lists them.
- **Asset profile.** Robot pages have a Profile tab, and fleet asset pages show the same profile: identity,
  performance, maintenance (failures, MTBF, MTTR, maintenance cost from records), money and intelligence, then events.
- **One planned time.** The anomaly and "what changed" feed now counts shifts as planned time, the same as the
  scorecard.
- **Tests** (`monitor/model.test.mjs`): the 7 reconciliation rules, plus MTBF and MTTR, ids and definitions.
  See [08-foundation.md](08-foundation.md).

### 14 December 2026: intelligence and asset economics
- **Anomalies** (`monitor/anomaly.mjs`). Each robot's day is checked against its previous 14 working days, using the
  median and the median absolute deviation, for five metrics:
  - utilisation of planned time;
  - cycle or task time;
  - failure rate;
  - energy per unit;
  - output per planned hour.

  Intelligence lists each anomaly with its observed and expected values, the difference, a sparkline of the days
  before and its severity.
- **What changed** (`monitor/explain.mjs`). This week against last, the change in output is split by robot and by
  cause (planned time, faults, waiting, charging, upkeep, other lost time, running speed), and the parts add up to the
  change.
- **Asset economics** (`monitor/economics.mjs`). For each robot: capital, depreciation, finance, cost a year, labour
  value, annual return, ROI, payback, cost per unit and cost over its life.
  - Lost output is priced only at the bottleneck of a line that missed its target, at the margin per part, or at the
    factory's own figure per stopped hour.
  - The weakest five robots are listed, each with the drivers that put them there.
  - "Try a decision" models five changes: raise utilisation, cut downtime, add a robot, replace one, or extend hours.
    It shows the result before and after, with a sensitivity check.
  - A "For managers" summary sits at the top of the asset economics section on Financials.
- **Ask Halberd** (`monitor/ask.mjs`). It answers 12 questions, plus questions about a robot by its name. Each answer
  is a set of statements, each tagged Fact, Calculated, Estimate, Prediction or Recommendation. Answers include the
  period, a ranked chart and links to the records. When the data can't answer a question, the answer says so.
- **Settings: Robot costs.** You can set price, installation, life, value at the end, upkeep, software and people for
  each kind of robot, plus labour cost, finance rate and margin per part. Financials linked to "Add your own" before,
  but Settings had no form for it.
- 18 new unit tests (140 in all).

### 15 December 2026: component kit
- Buttons, fields, tabs and tables follow BoardUI's sizing and states, kept in Halberd's charcoal, brass and square edges.
  The code is Halberd's own; no BoardUI code or dependencies are used.
  - Controls are 40px tall, or 44px on touch screens. Small buttons are 32px.
  - Buttons have hover, pressed and disabled states. Primary buttons turn brass on hover.
  - Fields have quiet borders and a brass ring on focus, plus a red invalid state.
  - Selects have a brass chevron, and checkboxes are brass instead of the browser's default blue.
  - Tables have a sans-serif header, row hover, and edge fades when they scroll sideways on a phone.

### 15 December 2026: Factory Workspace interface
- First lifecycle-side workspace interface: create a planned factory and maintain a persistent profile before equipment is connected.
- Captures factory identity, product, demand, ordered process steps, assumptions and their provenance/confidence.
- Uses the authenticated Supabase client and versioned workspace RPCs; no service-role key is exposed.
- Available at `#/factories`; profile editor at `#/factories/<uuid>`. See [14-factory-workspace-ui.md](14-factory-workspace-ui.md).
- This is a planning brief, not engineering certification, a construction package or a live monitoring site.
