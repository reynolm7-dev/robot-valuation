# 24. Redesign architecture: proposal (20 Dec 2026)

Status: **proposal for review**. Nothing here is built yet. It follows the baseline in [23-redesign-baseline.md](23-redesign-baseline.md) and the colour system in [../design-references/renaissance/colour-system.md](../design-references/renaissance/colour-system.md).

Halberd is infrastructure for autonomous systems; Halberd Factory is its first product. Every major screen answers three questions: **what is happening, what needs attention, what can I do.**

## 1. Decisions

| Question | Decision | Why |
|---|---|---|
| Framework | Stay with plain ES modules, no React | About 470 KB of working app code and 50 engine modules; a rewrite would delay every visible gain. The engine is already pure functions that any UI can call. |
| Build step | Keep none for now; split code by section with dynamic `import()` | Cuts start-up JavaScript from 417 KB to a target of 180 KB gzipped without adding a bundler. |
| Animation | Motion, vanilla `animate()` (small WAAPI build, about 3 KB gzipped), vendored | Panel opens, list changes, number transitions; respects reduced motion. Framer Motion needs React. |
| Icons | Lucide, only the icons used, copied into one SVG sprite (about 15 KB) | No runtime script; ISC licence. |
| Charts | Keep `charts.js` (SVG) for small charts; add uPlot (21 KB gzipped, MIT) lazily for long time series | Recharts needs React; Chart.js and ECharts are heavier for the same job. |
| Components | Build a small set in the design system | Shoelace or Web Awesome bring their own look and shadow DOM, which fight the tokens. |
| Maps | Keep the custom SVG floor plan; add pan and zoom | The map is a factory floor, not geography. MapLibre and Leaflet would add 200 KB or more for nothing. |

## 2. Layers

```
site/app/
  core/          store.js (state, select, subscribe), events.js (typed event log), router.js, lazy.js
  ui/            design-system components: figure strip, open table, section, record layout,
                 action form, provenance tag, status, chart wrappers, plan view, side panel
  modules/       agent/, tasks/, factory/, records/, settings/  (each loaded on first visit)
  sim/           demo simulator: actions, consequences, clock          (demo only)
  integration/   api.js (Supabase), connection status                  (real sites)
monitor/         pure engine: model, metrics, fleet, work, ask, brief, planner, money ...
```

Rules:

- **UI never calls integration or sim directly.** Modules dispatch actions to the store; the store asks the active *source* (simulator in demos, integration for real sites) and records the result as events.
- **sim/ cannot import integration/ or the gateway connectors,** and the reverse. A test checks the import graph.
- **The engine stays pure.** Derived views (`buildModel`, metrics, findings, brief) are recomputed from events, so one change reaches every page.
- **One data model:** organisation, factory, line or area, asset (arm, mobile robot, humanoid, machine), task, event, order, note, recommendation. The model in `monitor/model.mjs` already covers the first four.

## 3. Store and events

The store holds raw data (assets, hours, events, tasks, orders, notes, settings) and caches derived views keyed by a version number. Every change is an event:

```js
{ id, at, kind: 'robot.stopped', subject: 'asset:H-02', by: 'You', source: 'simulated',
  before: { state: 'working', task: 'T-118' }, after: { state: 'stopped', task: null }, reason: 'Manual stop' }
```

`subscribe(selector, fn)` re-renders only the parts whose selected slice changed, so a stop updates the asset row, the plan marker, the figure strip and the brief without redrawing the page.

## 4. Provenance: four kinds of information, always labelled

| Kind | Meaning | Look |
|---|---|---|
| Observed | Read from a real connection | No tag (the default on real sites) |
| Simulated | Produced by the demo simulator | "Simulated" tag, on every demo figure and record |
| Predicted | Worked out forward from history (wear trend, finish date, service due) | "Predicted" with the range and the basis on hover |
| Recommendation | Suggested by Halberd's analysis | "Suggestion", with the evidence it cites and Approve or Dismiss |

Halberd's analysis is built-in rules and calculations on the site's own data. It is not presented as a large language model. A model-based assistant is a later, funded step and would be labelled as such.

## 5. Interconnection

Every asset, task, alert, order and recommendation is a link that opens a **side panel** with its context, without leaving the page:

- Asset: state, current task, today's output, open alerts, maintenance due, cost this week, related notes and decisions, and recommendations about it.
- Alert or finding: the evidence (chart of the readings), affected assets, the production and money effect, suggested actions.
- Task: who and what it is for, the asset, its effect on the schedule, history.
- Recommendation: the data it cites, the predicted outcome, what approving it would change.

The panel has an "Open full record" link for depth. Breadcrumbs follow factory, line or area, asset.

## 6. Simulated controls in the mixed-fleet demo

Requested by the founder on 20 Dec 2026 for the demo. Demo only (`?demo=`), labelled "Simulation" on every control and record, and unable to reach real equipment.

| Action | Consequences |
|---|---|
| Start or stop a robot | Asset state; its task is paused and re-queued or moved to another robot; output rate and the figure strip; area utilisation on the plan; a finding if a line falls behind target |
| Assign, reprioritise or complete a task | Robot's queue and state; schedule finish times; orders' on-time status |
| Change an operating parameter (speed, payload limit, charge threshold) | Cycle time and output; wear and joint temperature trend; energy cost; a watch finding if outside the safe range |
| Create a maintenance request | Work order in Records; planned downtime on the schedule; service due updated when done |
| Simulate a fault | Asset goes to fault; protective stop or alarm event; task blocked; act-now finding; brief and Tasks updated |
| Simulate recovery | Asset back to working; downtime recorded; follow-up task to note the cause |
| Change the production schedule | Order finish dates, late orders, suggested schedule, labour and cost figures |
| Accept or dismiss a recommendation | The suggested action runs as a simulated action, or is recorded as dismissed with a reason |

Every simulated action needs a confirm step when it is consequential (stop, fault, schedule change), shows what will change before it is applied, can be undone within the session, and appears in the action history on the asset and in Records.

Real sites: unchanged. Connections read only in the first release. Any future real control needs a separate, explicitly authorised and safety-validated control system; the agent never controls machinery directly.

## 7. Performance budgets

| Measure | Budget |
|---|---|
| Largest contentful paint | 2.5 s or less on a mid phone over 4G |
| Interaction to next paint | 200 ms or less; feedback within 100 ms for every control |
| Layout shift | 0.05 or less |
| JavaScript at start | 180 KB gzipped or less; each module 60 KB or less |
| CSS | 35 KB gzipped or less |
| Fonts | two families plus mono, four files or fewer, 120 KB or less |
| Requests at start | 30 or fewer |
| Simulation tick | 8 ms or less of main-thread work per tick at the mixed demo's size |

The sweep gets a budget check that fails the build when one is broken.

## 8. Quality checks before calling a phase done

Screenshots at 390, 768, 1280 and 1440 in both themes for every page; keyboard and screen reader pass; loading, empty and error states for every module; data consistency check (the same figure on Overview, the asset panel and Records); the 245-view sweep and all tests green; budgets met. Review the screenshots, fix, repeat.
