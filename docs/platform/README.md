# Halberd platform: audit, specifications and roadmap

These documents define the product and engineering direction for Halberd. Commercial strategy and the revenue model are maintained separately.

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
11. [Agent-first factory workspace](11-agent-first.md)
12. [The factory creation and operating platform](12-factory-platform.md)
13. [Implementation audit and first code milestone](13-implementation-audit.md)

## Changelog

### 15 December 2026: implementation audit and first code milestone
- Reviewed the current application, domain engine, Supabase schema/security, connector, agent dock and CI definitions against the full factory-platform target.
- Confirmed the current product is a substantial robot-monitoring / factory-operations prototype, not yet a persistent factory lifecycle platform.
- Identified missing first-class lifecycle records for products, routings, capacity scenarios, planned equipment, procurement, projects and commissioning.
- Recommended a versioned Factory Profile and a Factory Workspace that can exist before any equipment is connected.
- Recorded the implementation boundary, acceptance criteria, security requirements and audit limitations in [13-implementation-audit.md](13-implementation-audit.md).

### 15 December 2026: factory platform strategy and staged build plan
- Defined Halberd as the lifecycle software layer connecting factory planning, implementation, equipment connectivity and operations.
- Separated the commercial proof track (existing UR monitoring pilot) from the new-founder entry workflow (paid Factory Blueprint).
- Specified Design, Build, Connect, Operate and the agent layer, all backed by one versioned, provenance-aware factory model.
- Added feature-level acceptance criteria, non-functional requirements, release gates, exclusions and customer validation targets.
- This is a target specification. Planned features are not represented as implemented.

### 15 December 2026: agent-first workspace (first implementation)
- Persistent Ask Halberd dock added across factory modules, with factory context, suggested questions and direct module navigation.
- The dock reuses the existing deterministic Ask Halberd engine and preserves typed answers, evidence links and periods.
- Added explicit product boundaries: no generative AI, external tool-use, alerts or machine-control is implied by this phase.
- See [11-agent-first.md](11-agent-first.md).

### December 2026: design system (Phase 2)
- One token and component layer, `site/app/system.css`. It is documented in `10-design-system.md` and shown live in the app at `#/system`.
- Brass marks only the brand, the primary action and the current rail item. Selection and focus are ink, chart series are ink, steel and blue, and status colours only mean status.
- One set of status shapes everywhere (square OK, triangle Watch, octagon Act now). Before, two icon sets disagreed.
- 28 font sizes became 9 tokens, and all-caps labels were removed.
- The rail is grouped into Observe, Operate, Understand, Value and Configure. Every page has a breadcrumb, a route change moves focus to the title, and there is a skip link.
- Every text colour passes AA contrast in both themes. No calculation, data or route changed.

### 15 December 2026: Phase 1, data foundation
- **Second pass.**
  - Machines join the model, with their alarms as events.
  - Safety reads model events.
  - Maintenance gains a failures and repairs table: MTBF, MTTR and spend for every asset, with a site total.
  - Robot rows and the day-by-day production series use shift-planned time.
  - A shared chart module (`site/app/charts.js`), and a 28-day history chart on each asset profile.
  - Day figures stop at the end of the data. Before this, a part day counted its missing hours as down.
- **Unified model** (`monitor/model.mjs`). Organisation, site, line, asset, hours, task and typed events, built once per loaded site. Line and site figures are their assets' records added up.
- **Metric registry** (`monitor/metrics.mjs`). 32 operational and financial metrics with a unit, calculation, source, levels, period and basis.
- **Asset profile.** Robot pages have a Profile tab, and fleet asset pages show the same profile: identity, performance, maintenance, money and intelligence, then events.
- **One planned time.** The anomaly and "what changed" feed now counts shifts as planned time, the same as the scorecard.
- **Tests** (`monitor/model.test.mjs`): reconciliation rules, MTBF and MTTR, ids and definitions.

### 14 December 2026: intelligence and asset economics
- Anomalies, output-change explanations and asset economics added.
- Ask Halberd answers supported operational questions with typed statements, periods, charts and record links.
- Settings now includes robot-cost assumptions.

### 15 December 2026: component kit
- Buttons, fields, tabs and tables follow Halberd's own design system, kept in charcoal, brass and square edges.
