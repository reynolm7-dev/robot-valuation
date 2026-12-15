# Halberd: the factory creation and operating platform

Status: product direction and staged build specification. This document defines the target platform; it does not claim that the planned capabilities are implemented.

## 1. Product definition

**Positioning:** The operating platform for the next generation of industry.

**Promise:** Plan. Build. Connect. Operate.

Halberd helps a qualified industrial founder turn a product and a manufacturing ambition into a planned, commissioned, connected and improving factory. It owns the persistent factory model, the workflow connecting lifecycle decisions, the equipment/data integration layer and the operational intelligence built on top.

Halberd is software and decision-support infrastructure. It is not a construction company, certified engineering office, robot manufacturer, machine-control system or turnkey integrator. Qualified engineering and installation partners remain responsible for regulated design, physical works and specialist commissioning.

### Strategic customer

Primary: funded industrial founders and hardware/robotics startups with a real product, evidence of demand, committed capital and a credible production launch.

Secondary: established manufacturers opening a facility, adding a line or standardising multiple sites.

Initial process focus: precision engineering, CNC tending and metal fabrication, with hardware startups as a cross-industry customer segment. Food, medical devices, electronics and battery production are later verticals because their process, validation and compliance requirements are materially different.

### Strategic product decision

The ambition is full lifecycle, but execution is deliberately narrow:

- **Commercial proof track:** continue the existing Universal Robots / CNC monitoring pilot. It produces real equipment data, customer evidence and a route to early recurring revenue.
- **New-factory entry track:** validate and deliver a tightly scoped, paid **Factory Blueprint** for qualified founders. Initially this is software-assisted and human-reviewed; it is not represented as certified engineering.
- **Platform build track:** create one shared factory model and build lifecycle modules on top of it in dependency order.

Connectivity remains the first deep technical capability. Factory planning is the first new-founder workflow. This avoids waiting for a greenfield factory project to mature before learning from real operating equipment.

## 2. Product architecture

One workspace, one factory model, lifecycle-specific workspaces and one agent interface.

### A. Workspace and command centre

- Organisation, users, roles and invitations.
- Multiple factories/sites under an organisation.
- Factory switcher and persistent context.
- Lifecycle home showing plan, project, connectivity and operations status.
- Global search across assets, products, processes, suppliers, documents and events.
- Ask Halberd available in every workspace.
- Notifications and activity feed, with source and severity.
- Clear data mode: simulated, imported, connected or manually entered.

### B. HALBERD DESIGN — plan the factory

**Purpose:** Turn a manufacturing objective into a traceable, assumption-led factory blueprint.

1. Business and production brief
   - Product family, variants, target market and launch date.
   - Demand forecast and ramp assumptions.
   - Target units per day/week/month, shifts and working calendar.
   - Budget range, site constraints and operational priorities.
   - User-provided assumptions, evidence links and confidence.
2. Product and process model
   - Product, revision, components and bill of materials (initially lightweight).
   - Process routing: operation sequence, workstation, cycle-time assumption and yield.
   - Make/buy and outsourced-process decisions.
   - Labour, material, energy and quality assumptions.
3. Capacity planning
   - Required good output and gross output after yield/scrap assumptions.
   - Takt time, cycle time, availability, performance and planned shifts.
   - Workstation and line capacity; identify the constraint.
   - What-if scenarios for demand, shifts, yield and equipment count.
   - Explicit sensitivity ranges; no false precision.
4. Equipment planning
   - Equipment requirements derived from process capability and capacity.
   - Machine/robot/vendor records, specifications and constraints.
   - Compare options against requirements, not a generic ranking.
   - Quote, lead-time, service, integration and lifecycle-cost records.
   - Human decision log and selected option with rationale.
5. Factory concept
   - Site/building/zone/line/cell hierarchy.
   - Simple 2D block layout and material-flow sequence.
   - Workstation adjacency, buffers and material movement.
   - Utility, safety and environmental requirements as checklists for expert review.
   - No CAD replacement, structural design or certified plant layout.
6. Business case
   - Capex, installation, tooling, software and commissioning assumptions.
   - Labour, material, energy, maintenance and overhead assumptions.
   - Unit cost, gross margin, capacity utilisation and payback scenarios.
   - Versioned assumptions and source/provenance for every important number.
7. Blueprint output
   - Requirements brief, process map, capacity model, equipment schedule.
   - Concept layout, preliminary capex/opex, connectivity architecture.
   - Risks, open decisions, dependencies and implementation roadmap.
   - Exportable, versioned report with limitations and review status.

**Design acceptance:** A user can create a factory brief, model at least one product route and demand target, compare candidate equipment against explicit requirements, see a capacity constraint and produce a blueprint in which every estimate exposes its assumptions. The result is a planning document, not certified engineering.

### C. HALBERD BUILD — establish the factory

**Purpose:** Carry the approved blueprint into an accountable implementation project.

- Convert blueprint decisions into project scope, work packages and milestones.
- Supplier and integrator directory, contacts, quote and contract records.
- Procurement tracker: requested, quoted, selected, ordered, delivered.
- Equipment register created from selected equipment; retain planned-vs-actual identity.
- Installation and commissioning tasks with owners, due dates and dependencies.
- Document register: manuals, drawings, certificates and vendor deliverables.
- Issue, risk, change and decision logs.
- Readiness checklists by site, line, cell and asset.
- Commissioning evidence: test result, date, responsible party and document.
- Acceptance status and handover into Connect and Operate.
- Project budget, committed spend, actual spend and forecast variance.

**Build acceptance:** A blueprint can become a project without re-keying its factory, line and equipment records. Each planned asset can be marked ordered, delivered, installed and accepted with evidence. Project progress and budget reconcile to their underlying records.

Halberd coordinates and documents implementation; qualified partners perform physical installation and sign off regulated work.

### D. HALBERD CONNECT — connect the factory

**Purpose:** Create a reliable, vendor-neutral operational data foundation.

- Asset discovery and equipment inventory.
- Edge gateway registration and health.
- Protocol and connector registry.
- Initial supported routes: Universal Robots RTDE, OPC UA, MQTT and CSV import; add equipment-specific APIs after validation.
- Tag/signal discovery, mapping and semantic naming.
- Machine identity, hierarchy and connection-to-asset mapping.
- Event and time-series ingestion with timestamps, units and source.
- Normalisation and contextualisation to the factory model.
- Local buffering, reconnect and data-gap visibility.
- Data-quality checks: freshness, missing values, invalid ranges, clock drift and duplicate events.
- Read-only integrations to ERP/MES/CMMS where practical.
- API and export.
- Connection status, audit log, access control and credential rotation.
- Site-level deployment checklist and commissioning record.

**Connect acceptance:** A supported physical asset can be registered, connected read-only, mapped to a canonical asset and metric, and show fresh data with source, unit, timestamp and data-quality status. Disconnect/reconnect and missing-data behaviour are tested. No machine-control writes are possible in this phase.

### E. HALBERD OPERATE — run the factory

Extend the existing operational dashboard rather than replacing it.

- Overview: shift/site health, exceptions and priorities.
- Map: site, building, line, cell and asset location.
- Fleet: machine and robot profiles, status, performance and history.
- Safety: recorded safety events and inspection records; not a safety-rated control system.
- Tasks: operational task queue and outcomes.
- Production: orders, target vs actual, throughput, cycle time, yield and traceability.
- Maintenance: asset condition, failures, repairs, MTBF, MTTR, work orders and service history.
- Quality: inspection results, defects, scrap, rework and lot traceability (later, once data and validation support it).
- Materials: inventory and material movement (later, via integrations).
- Financials: cost per unit, labour, energy, maintenance, downtime impact and scenario analysis.
- Multi-line and multi-site comparisons.
- Shift, period and product filters.
- Summary / Analysis / Records / Context pattern in every module.

**Operate acceptance:** Every displayed KPI has one registered definition, unit, period, calculation basis and source. Charts reconcile to records. A user can drill from a KPI to the assets, orders, events or costs behind it. Simulated data is never labelled connected.

### F. HALBERD INTELLIGENCE — the agent layer

The agent is the primary interaction surface, but specialist workspaces remain available for inspection and control.

- Understand current organisation, site, lifecycle stage and active filters.
- Search the factory model, project records, documents and operational records.
- Answer with cited records, metric definitions, periods and data basis.
- Distinguish measured, calculated, estimated, projected and recommended outputs.
- Ask follow-up questions while retaining explicit scope and period.
- Generate charts, tables, comparisons and draft reports.
- Explain capacity gaps and bottlenecks from process/capacity models.
- Compare equipment using user-approved criteria and source documents.
- Identify commissioning blockers and missing evidence.
- Explain operational deviations and maintenance priorities from connected data.
- Draft project tasks, work orders, reports and decisions for human review.
- Keep an audit trail of questions, evidence and approved changes.
- Abstain when data is missing, conflicting, stale or outside supported capability.

**Agent acceptance:** Every factual answer identifies its source and scope; every estimate exposes assumptions; every recommendation is distinguishable from fact. The agent cannot create supplier commitments, approve purchases, alter production plans or write to machine controls without a separate explicit permission and approval design. Initial agent tools are read-only.

## 3. Shared factory data model

The factory model is the platform's durable core. Modules must read and write through shared domain services rather than maintain competing copies.

### Core entities

- Organisation, user, role, permission.
- Factory, site, building, zone, line, cell, workstation.
- Product, product revision, component, bill of materials.
- Process, operation, routing, work centre.
- Demand plan, production target, shift calendar, capacity assumption, scenario.
- Equipment model, vendor, supplier, quote, purchase, planned asset.
- Asset, asset identity, capability, specification, location, lifecycle status.
- Project, work package, milestone, task, dependency, issue, risk, change, decision.
- Document, document revision, evidence, approval and sign-off.
- Connector, gateway, endpoint, tag/signal, mapping, data-quality observation.
- Time-series observation, event, alarm, production order, output, quality result.
- Maintenance event, work order, spare part, labour, energy and cost record.
- KPI definition, calculation, report, agent interaction and recommendation.

### Non-negotiable model rules

1. Stable IDs: planned equipment retains a traceable identity through purchase, installation, connection and operation. If the delivered asset differs, record the substitution; never silently overwrite history.
2. Provenance: every important value records source, author/system, timestamp, unit, method and confidence/basis.
3. Versioning: product routes, capacity assumptions, layouts, quotes and plans are versioned. Actual performance is compared with the approved plan version.
4. Time: store event time and ingestion time; preserve timezone and shift calendar.
5. Units: canonical units internally, explicit conversions at boundaries.
6. Tenant isolation: organisation and site ownership are enforced server-side.
7. Data quality: missing or invalid values remain missing/invalid; never silently impute operational facts.
8. Audit: important edits, approvals and exports are attributable.
9. Reconciliation: site and line aggregates reconcile to their constituent assets/records.
10. Simulated, imported, manually entered and connected data have distinct provenance labels.

## 4. Platform capabilities and non-functional requirements

### Security and trust
- Organisation-level tenant isolation and role-based permissions.
- Least privilege and secure secret storage.
- Outbound-only edge connectivity by default.
- Encryption in transit and at rest.
- Audit trails for access, changes, exports and approvals.
- Data retention, export and deletion policies.
- No machine-control pathway in the initial platform.
- Threat modelling and security review before production customer deployments.

### Reliability and observability
- Connector health, ingestion lag, data freshness and data-gap monitoring.
- Retry and buffering behaviour with bounded storage.
- Idempotent ingestion and duplicate handling.
- Structured application logs and error reporting.
- Backups and tested restore process for customer data.
- Clear service status and support boundaries.

### UX and accessibility
- Preserve the Halberd charcoal/steel/brass design system.
- Desktop-first dense workspaces; responsive read and triage on mobile.
- Consistent Summary / Analysis / Records / Context pattern.
- Keyboard access, focus management, semantic labels and AA contrast.
- Clear empty, loading, error, stale and simulated states.
- Avoid decorative dashboards: every chart should answer a decision question.

### Integration boundaries
- First-party connector contracts must be versioned and testable.
- External systems remain sources of truth for their respective records until an explicit sync contract is agreed.
- Begin with read-only data exchange; avoid bidirectional sync until conflict handling, ownership and audit are designed.

## 5. Build sequence and release gates

Build order follows dependencies, not the order of the four product names.

### Step 0 — Baseline audit and product boundary
- Map existing pages, routes, data flows, auth, database, build and tests.
- Identify reusable robot-monitoring capabilities and simulated-only modules.
- Record current technical debt and production-readiness gaps.
- Define the first ICP, workflow and paid pilot evidence.
- Keep the live landing-page promise accurate.

**Gate:** approved current-state map, no broken routes, tests/build/site checks green, and a written list of what is real vs simulated.

### Step 1 — Platform foundation
- Organisation/site/factory identity and access boundaries.
- Extend the existing canonical model with lifecycle entities.
- Provenance, versioning, units, audit and data-mode semantics.
- Domain service and API contracts.
- Seed/demo data for one CNC + UR cell and one planned greenfield factory.

**Gate:** a single factory model can represent both a planned factory and an operating demo without duplicate asset identities or false live status.

### Step 2 — Design MVP / Factory Blueprint
- Guided factory brief.
- Product/process routing and capacity calculator.
- Equipment requirements and comparison.
- Simple concept layout/material flow.
- Capex/opex assumptions and scenario model.
- Versioned blueprint export.

**Gate:** at least one target customer can complete a blueprint workflow and explain/review every important assumption. Validate with paid engagements before broadening scope.

### Step 3 — Build MVP
- Project generated from an approved blueprint.
- Supplier/quote and procurement tracker.
- Milestones, dependencies, risks, issues and documents.
- Planned-to-delivered asset reconciliation.
- Commissioning/readiness evidence.

**Gate:** project status and asset register reflect actual evidence, not manually inferred completion.

### Step 4 — Connect hardening
- Connector framework and gateway identity.
- UR RTDE and OPC UA/MQTT paths with test fixtures.
- Tag mapping, time-series/event ingestion and data quality.
- Secure outbound edge deployment, buffering and recovery.
- Read-only integrations and operational monitoring.

**Gate:** repeatable installation on a real cell, documented recovery behaviour and customer-approved data/security boundaries.

### Step 5 — Operate productisation
- Standardise modules and drill-downs.
- Production, maintenance, quality and financial records.
- Multi-line and multi-site workflows.
- KPI registry, reconciliation and customer reporting.

**Gate:** recurring usage and customer evidence of measurable value; operational metrics reconcile to source records.

### Step 6 — Intelligence and workflow automation
- Typed query planner over the factory model.
- Retrieval with record-level citations.
- Charts, comparisons and report generation.
- Draft tasks/work orders/project actions.
- Human approval and audit for all writes.

**Gate:** evaluation set demonstrates answer correctness, citation coverage, abstention quality and safe permission behaviour.

### Step 7 — Scale and ecosystem
- Industry templates.
- More connectors and partner integrations.
- Supplier/integrator network.
- Multi-factory benchmarking with consent and anonymisation.
- Advanced simulation and optimisation only where customer evidence justifies investment.

**Gate:** repeatable deployments, retention, partner delivery quality and defensible data rights.

## 6. Explicitly out of scope until separately justified

- Full CAD/BIM or certified factory engineering.
- Structural, electrical, fire, environmental or safety certification.
- Building construction or physical turnkey integration.
- Full ERP or full MES replacement.
- Unsupervised equipment procurement or supplier payments.
- Direct PLC/robot control, safety interlocks or remote operation.
- Predictive maintenance claims without adequate labelled history and validation.
- Marketplace before there is real supply, demand and trusted transaction data.
- Cross-customer benchmarking without consent, privacy controls and a defensible aggregation method.

## 7. Competitive quality bar

Use Siemens Tecnomatix as a reference for spatial factory context, process/layout modelling and simulation workflows; Opcenter as a reference for production execution, scheduling, quality and traceability; and Industrial Edge as a reference for industrial connectivity and edge operations. Use Tulip and specialist connectivity/data platforms as additional references.

The benchmark is workflow clarity, traceability, depth, reliability and professional presentation—not visual imitation or a claim of feature parity. Halberd should win initially on a coherent founder workflow, transparent assumptions, lifecycle continuity and a faster path to a useful first deployment.

For every benchmarked feature, record:
- competitor capability and exact product/module;
- user problem and workflow;
- Halberd equivalent (now, planned or deliberately excluded);
- evidence required to claim implementation;
- gap and build priority.

## 8. Product and commercial validation

Do not infer willingness to pay from positive interviews. For each target founder, capture stage, product, demand evidence, funding/committed capital, target launch, expected capex, current advisors/tools, decisions already made and active pain.

Validation targets for the first 30-day discovery cycle:
- 15 substantive interviews across funded founders, hardware startups, manufacturers and delivery partners.
- 5 independently describe a repeated planning, coordination or integration problem.
- 3 qualified prospects request a scoped proposal.
- 1 paid Factory Blueprint or paid planning engagement.
- 2 identify a credible route to ongoing operational software.

The Blueprint should have a fixed scope, explicit exclusions, named deliverables, assumptions register, customer review points and a clear boundary between software decision support and qualified engineering sign-off.

Keep the existing UR monitoring pilot separate and honest: simulated demo data is not customer data; only verified production capabilities are sold; no unsupported uptime, failure-prediction, SLA or savings guarantees.

## 9. Definition of done for the platform

Halberd is approaching the intended platform position when a customer can:

1. Create a manufacturing brief and model demand, products and processes.
2. Turn that brief into a traceable capacity and equipment plan.
3. Record supplier choices, quotes, project milestones and commissioning evidence.
4. Carry planned equipment identity into the delivered and connected asset.
5. Connect supported equipment read-only and trust the freshness and provenance of its data.
6. Monitor production, maintenance, quality and costs against the approved plan.
7. Ask Halberd questions and receive evidence-backed answers with explicit assumptions.
8. Expand a line or site without losing the lifecycle history.

The platform is not done because every screen exists. It is done when a real customer can complete the workflow, trust the records and continue using Halberd after commissioning.
