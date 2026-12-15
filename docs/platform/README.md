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

## Changelog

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

### 15 December 2026: Factory Design calculation foundation
- Added pure production-capacity calculations using demand, operating calendar, ordered routing, cycle time, yield and setup assumptions.
- Added BOM material roll-up for scrap-adjusted quantities and fully priced single-currency cost totals.
- Outputs expose calculation basis and warnings; missing inputs and incomplete costs remain unknown rather than being inferred.
- See [15-factory-design-calculations.md](15-factory-design-calculations.md). This calculation engine is not yet wired to the Factory Workspace UI or profile persistence.

- [16. Equipment and workstation planning](16-equipment-and-workstation-planning.md)
- [17. Factory layout and infrastructure planning](17-factory-layout-infrastructure.md)
- [18. Factory utilities and engineering requirements](18-factory-utilities-engineering.md)
- [19. Factory procurement and supplier planning](19-factory-procurement-supplier-planning.md)
- [20. Factory project execution and commissioning](20-factory-project-execution-commissioning.md)
- [21. Factory operational readiness and production launch](21-factory-operational-readiness-production-launch.md)
- [22. Factory operations and production management](22-factory-operations-production-management.md)


### 15 December 2026: Factory layout and infrastructure planning
- Added a first-pass 2D footprint with rectangular workstation/zone placement, bounds and overlap validation, assigned/remaining area and utilisation.
- Added process-order straight-line distances between placed workstation centres.
- Added an infrastructure register for electrical, compressed air, water, ventilation, network and other requirements, with optional sourced values.
- Layout is persisted under `site.layout` in the versioned Factory Workspace profile.
- No CAD/BIM, safety/egress, engineering load calculations, route simulation or certified construction output is implied. See [17-factory-layout-infrastructure.md](17-factory-layout-infrastructure.md).


### 15 December 2026: Factory utilities and engineering requirements
- Added a user-evidenced utility schedule covering electrical, compressed air, water, drainage, ventilation, extraction, cooling, network/data, fire/life safety and structural/floor loading.
- Added same-system/same-unit aggregation, user-entered demand factors and an indicative three-phase current calculation when voltage and power factor are supplied.
- Unknown requirements remain blank; evidence status and source are stored with each row.
- Persisted under `site.utilities` in the versioned Factory Workspace profile. See [18-factory-utilities-engineering.md](18-factory-utilities-engineering.md).


### 15 December 2026: Factory procurement and supplier planning
- Added procurement lines for equipment, utility packages, integration and services with quantities, price basis, required-on-site date and purchasing status.
- Added multiple supplier offers per line, quotation references, price/currency, lead time, expiry, evidence type, source and commercial notes; one preferred offer per line.
- Added extended costs and a preferred-offer CapEx total only when every line is priced and all preferred offers share a currency.
- Persisted under `site.procurement` in the versioned Factory Workspace profile. Supplier evidence is user-entered and not verified. See [19-factory-procurement-supplier-planning.md](19-factory-procurement-supplier-planning.md).


### 15 December 2026: Factory project execution and commissioning
- Added work packages for site preparation, delivery, installation, utilities, integration, safety, testing, training and handover with owners, supplier references, planned/actual dates and dependencies.
- Added milestones and commissioning checks; passed checks require evidence, checker and date, and accepted packages require a named approver and date.
- Added conservative progress, dependency-blocker and review-readiness summaries. No critical-path scheduling or statutory certification is claimed.
- Persisted under `site.project` in the versioned Factory Workspace profile. See [20-factory-project-execution-commissioning.md](20-factory-project-execution-commissioning.md).


### 15 December 2026: Factory operational readiness and production launch
- Added readiness gates for site, equipment, utilities, people, materials, process, quality, safety, maintenance and documentation.
- Ready gates require an owner and evidence; waived gates require a reason and named approver. Any unresolved gate keeps the launch review status not ready.
- Added pilot trial records with descriptive first-pass yield, good units/hour and target attainment calculations.
- Added dated production ramp milestones with simple actual-versus-target attainment.
- Persisted under `site.readiness` in the versioned Factory Workspace profile. See [21-factory-operational-readiness-production-launch.md](21-factory-operational-readiness-production-launch.md).
- Readiness is an internal checklist only; it is not legal approval, safety certification or production authorisation.


### 15 December 2026: Factory Operations and Production Management
- Added versioned production orders, work-centre schedules, shift production records, quality checks and shift handovers.
- Added descriptive output, scrap, first-pass yield, good-units-per-run-hour, downtime, quality-defect and order-attainment summaries.
- Records persist under `site.operations` in the Factory Workspace profile and use the existing authenticated save/version boundary.
- No machine control, live telemetry, ERP integration or validated MES/OEE capability is implied. See [22-factory-operations-production-management.md](22-factory-operations-production-management.md).


### 15 December 2026: authoritative factory operations data
- Added material stock snapshots, BOM-based material demand, WIP records, planned-versus-actual schedule variance and rough-cut work-centre capacity.
- Added validated CSV preview/import for production orders, execution actuals, material snapshots and WIP, with source/file/row/external-ID provenance and duplicate detection.
- Unmatched imported execution and WIP remain visible and reconcile when an exact matching production order is imported.
- Data persists under `site.operations` in the existing versioned workspace. No live ERP/MES, OPC UA, MQTT or machine telemetry connection is claimed.
- See [23-factory-authoritative-operations-data.md](23-factory-authoritative-operations-data.md).


### 15 December 2026: canonical factory identity
- Added Halberd-owned stable IDs for factory, site, product, material, operation, planned equipment, work centre, production order and registered assets.
- Added explicit source-system external-ID mappings with type checks, idempotency and reassignment conflict protection.
- Added conservative unit conversions for common count, mass, volume, length and time units; unknown or incompatible units remain unresolved.
- Canonical identity is persisted under `site.masterData` in the existing versioned workspace profile. No connector credentials or live ERP/MES connections are included.
- See [24-canonical-factory-identity.md](24-canonical-factory-identity.md).


### 15 December 2026: read-only OData connector engine
- Added a protocol adapter for HTTPS OData v4 sources with GET-only requests, explicit field mappings, page/delta cursors and incremental watermarks.
- Added normalization for production orders, execution actuals, material snapshots and WIP, with canonical reference resolution and unmatched/conflict states.
- Added same-service pagination checks, redirect rejection, retry classification and bounded backoff.
- This is the adapter engine only: per-workspace credential storage, connection UI, scheduled sync and imported-record persistence remain separate implementation gates. See [25-read-only-odata-connector.md](25-read-only-odata-connector.md).


### 15 December 2026: secure OData source connections
- Added Vault-backed per-workspace source credentials, role-gated create/rotate/delete RPCs and service-role-only secret retrieval.
- Added source connection, sync-run and staged-record tables with workspace RLS, composite integrity constraints and one-active-sync locking.
- Added an authenticated Edge Function for public HTTPS OData GET sync, bounded pagination/retries, canonical mapping and idempotent source staging.
- Imported records remain staged; matched identifiers do not by themselves certify physical production truth. The migration and Edge Function are not deployed by this PR.
- See [26-secure-source-connectors.md](26-secure-source-connectors.md).


### 15 December 2026: equipment event pipeline
- Added canonical-asset-bound device identities with one-time hashed bearer tokens, rotation and revocation.
- Added append-only event ingestion, idempotent event IDs, contiguous sequence processing and gap recovery.
- Added deterministic verification gates for clock quality, canonical order/work-centre/operation mappings and unit conversion.
- Accepted cycle-completion events can create verified production actuals transactionally; counters, machine states, alarms and quality events are stored as informational data only in this release.
- Actuals are not yet merged into the Factory Operations dashboard, and no OPC UA/MQTT edge gateway is deployed. See [27-equipment-event-pipeline.md](27-equipment-event-pipeline.md).


### 15 December 2026: Factory Connect workspace UI
- Added OData v4 connection setup, source-field mapping, Vault credential provisioning/rotation, manual sync and connection deletion.
- Added canonical-asset-bound event-device provisioning, one-time token display, rotation and revocation.
- Added a verified production actuals table sourced from the event pipeline.
- UI permissions are backed by RLS and role-gated RPCs; no secrets are stored in the factory profile.
- Source reconciliation UI, OPC UA/MQTT gateway, and integration into planned-versus-actual calculations remain later steps. See [28-factory-connect-ui.md](28-factory-connect-ui.md).

### 15 December 2026: Universal Robots RTDE Factory Connect bridge
- Added a read-only Node gateway that subscribes to the existing Universal Robots RTDE client and forwards canonical machine-state events plus allowlisted telemetry to the same equipment-event ingestion endpoint used by connected equipment.
- Added a durable, fsynced local event spool, monotonic sequence persistence, reconnect behavior, bearer-token delivery and single-process spool locking.
- Added a hardened systemd unit and gateway installation runbook for persistent Linux deployment.
- Telemetry remains informational and clock quality is explicitly unknown; no production quantity or production actual is inferred from RTDE snapshots.
- The bridge is ready for simulated-controller and customer-network acceptance testing once the Factory Connect database schema and Edge Function are deployed. See [29-ur-rtde-factory-connect.md](29-ur-rtde-factory-connect.md).