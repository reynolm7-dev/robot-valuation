# 13. Implementation audit: current product vs factory platform

Audit date: 15 December 2026  
Scope: the current `main` branch, repository source and documentation. This is a source review, not a claim that the production site or a customer installation was independently tested in this audit.

## Executive finding

Halberd has a substantial **robot-monitoring and factory-operations prototype**. It is not yet a factory-creation platform. The existing code is a useful starting point because it already has a read-only Universal Robots connector, an operational data engine, an in-browser factory model, a Supabase-backed monitoring service, a multi-module dashboard and an agent-style question interface.

The biggest gap is not a missing dashboard page. It is the absence of a persistent, versioned factory lifecycle model and the workflows that create and manage a factory before it has connected equipment.

**Recommendation:** preserve the monitoring product and build the next milestone as a small, real Factory Workspace vertical slice. Start with a structured factory brief and a versioned profile stored against a site/workspace; make its assumptions explicit; then connect its product/process/capacity records to the existing asset model. Do not start with CAD, a marketplace, a general LLM agent or a full MES.

## 1. Repository and runtime architecture

| Layer | Verified implementation | Assessment |
|---|---|---|
| Public website | Static files in `site/`; `tools/build-site.mjs` copies and validates into `dist/` | Simple and low-cost; currently marketed around robot monitoring |
| App shell | Vanilla JavaScript ES modules; `site/app/app.js` owns routing, shell and many legacy pages | Functional, but a very large file (about 288 KB); avoid adding more unrelated page logic here |
| Command centre | `site/app/command.js` renders Overview, Map, Fleet, Safety, Tasks, Production, Maintenance, Intelligence and Financials | Feature-rich but large (about 195 KB); move domain logic into tested modules and keep UI rendering thin |
| Agent dock | `site/app/agent.js` mounts Ask Halberd on the app shell; navigation intents route to existing modules | Persistent interface exists, but its question engine is deterministic and monitoring-focused |
| Domain engine | `monitor/*.mjs`, copied to browser-compatible `app/engine/*.js` by the build | Strong reusable foundation: pure functions, shared calculations and Node tests |
| Data loading | `site/app/data.js` returns the same broad data shape for Supabase sites and generated demo sites | Useful abstraction, but the canonical shape is still monitoring-centric |
| Backend | Supabase Auth + Postgres + REST/RPC + Edge Function relay | No separate application server; database functions and RLS are important trust boundaries |
| Deployment | GitHub Actions tests, builds, browser-checks and publishes GitHub Pages from `main` | Automated pipeline exists; check CI results for each change rather than assuming success |

### Key source files

- `package.json`: `npm test`, `npm run build`, `npm run check:site`; Node >=20.
- `tools/build-site.mjs`: copies the public site and the selected `monitor/*.mjs` engine modules; validates links and builds the sample report.
- `.github/workflows/test.yml`: tests and browser checks on pull requests and non-main pushes.
- `.github/workflows/pages.yml`: same checks before deployment to GitHub Pages.
- `supabase/schema.sql`, `monitor.sql`, `online.sql`, `sites.sql`, `activity.sql`, `api.sql`, `rules.sql`: backend schema and permissions.
- `monitor/model.mjs`, `metrics.mjs`, `scorecard.mjs`: current canonical operational model and metric definitions.
- `site/app/command.js`, `agent.js`: current operational UI and agent dock.

## 2. What is genuinely reusable

### Reuse without redesigning the domain

1. **Operational calculations:** `scorecard.mjs`, `metrics.mjs`, `economics.mjs`, `anomaly.mjs`, `explain.mjs`, `planner.mjs`, `schedule.mjs` and their tests. These are valuable for Operate and the future factory business case.
2. **Operational factory model:** `model.mjs` already unifies arms, machines, fleet rows, hours and typed events for one loaded site. Keep it as the operational projection, but do not stretch it into the entire lifecycle database.
3. **UR connector:** `monitor/agent.mjs`, RTDE/Dashboard Server access, outbox, upload and status-check flows. This is the first real connector foundation. It is read-only.
4. **Supabase account and site security:** Auth, per-site membership, RLS, hashed upload tokens, activity and API-key functions.
5. **Dashboard modules and design system:** preserve the charcoal/steel/brass design language, navigation, responsive patterns, status semantics, chart helpers and drill-down behaviour.
6. **Evidence-first intelligence:** reuse the typed answer and metric functions as the deterministic foundation for future agent tools.
7. **Demo factories:** reuse generated sites for UI development, but keep the simulated-data banner and provenance labels.

### Reuse with boundaries

- `monitor/model.mjs` is built from currently loaded operational data. Its organisation object is effectively one organisation per site today. It is not a persistent multi-site factory hierarchy.
- `monitor/metrics.mjs` is primarily an operational/robot economics registry. It does not yet define the planning assumptions and financial model for a new manufacturing business.
- Site `settings` is JSONB and currently stores shifts, costs, layout and other configuration. It is not a substitute for versioned product, process, supplier, project or equipment records.
- The agent dock is an interaction shell; the current answer engine is not an autonomous planner, general-purpose LLM or multi-agent runtime.

## 3. What exists today vs the target platform

| Target capability | Current state | Decision |
|---|---|---|
| Organisation and multi-factory workspace | Profiles have factory/integrator roles; membership and RLS are per site. No first-class organisation portfolio model | Extend later, after a single-factory lifecycle workflow works |
| Factory brief | No dedicated structured brief workflow | Build first |
| Product and revision model | Not present as persistent first-class records | Build a minimal product record |
| Bill of materials | No persistent BOM model | Defer; start with product/process inputs needed for capacity |
| Process routing and operations | Some line planning and robot-cell what-if logic exists; no general product routing model | Build a minimal ordered process route |
| Capacity and demand assumptions | Operational targets and line planning exist; no versioned demand-to-capacity model for a new factory | Build as a tested domain module |
| Equipment comparison and procurement | Asset inventory and machine data exist; no supplier/quote/selection workflow | Build after requirements and capacity |
| Factory layout | Existing floor-plan editor and spatial presentation for an operating site | Reuse for concept-level blocks later; not CAD or certified engineering |
| Build project and commissioning | Tasks, work orders, service records and activity exist; no factory build project with dependencies, procurement and acceptance evidence | Defer until Blueprint is validated |
| Planned-to-installed asset continuity | Operational asset IDs exist, but no planned equipment identity lifecycle | Add after core factory brief |
| Industrial connectivity | UR RTDE path exists; OPC UA and MQTT are documented as planned | Harden UR deployment; add next connector only with hardware/customer evidence |
| Production and maintenance | Significant operational dashboard and calculations | Preserve and productise against real deployments |
| Quality and traceability | CSV-based parts/quality links exist; limited source coverage | Do not claim general MES-grade traceability |
| Financial model | Robot cost and ROI estimates exist; no full factory capex/opex/unit economics model | Build a separate, assumption-led factory model |
| Agent | Persistent deterministic monitoring assistant | Extend through typed domain tools and evidence; do not make an LLM the source of truth |
| Documents and evidence | Reports, activity, notes and uploaded records exist in limited workflows | Reuse; add structured evidence and versioning where needed |

## 4. Data architecture: the critical design decision

The current operational model is a projection constructed from a site's uploaded data. It is not the durable source of truth for a factory's entire lifecycle.

The current database centres on:
- `monitor_sites` and `monitor_uploads`;
- `monitor_site_members`, reports and shares;
- settings JSONB for configuration;
- activity, jobs, alerts, rules and API keys.

There are no first-class persistent records yet for factory products, revisions, routings, capacity scenarios, planned equipment, suppliers, quotes, procurement, factory build projects or commissioning acceptance.

### Recommended boundary

Create a **lifecycle domain** alongside the existing monitoring domain. Keep the existing operational model intact.

The first version can be a deliberately small, versioned Factory Profile:
- factory identity and industry;
- manufacturing stage and target launch;
- product family and product description;
- target demand and time basis;
- ordered process steps;
- shift/calendar assumptions;
- capacity assumptions and source/provenance;
- capital budget range and constraints;
- open questions and review status.

Every assumption should carry at least: value, unit, source (user-entered, document-derived or benchmark), confidence/basis, author and timestamp. Store a schema version. Never overwrite an approved profile without retaining its prior version.

**Persistence decision:** do not quietly overload arbitrary settings keys with an undocumented business model. Before implementation, define a dedicated factory-profile persistence contract and migration/RLS tests. The first release may use one versioned JSONB profile per workspace/site if the contract is explicit and size-bounded; split into relational product/process/scenario records when the workflow requires independent querying, permissions or history.

### Important naming boundary

The current `monitor_sites` table represents sites with monitoring upload tokens. A planned factory may not yet have a monitor installed. The first Workspace should make it possible to create and plan a factory without implying that equipment is connected. The UI must distinguish:
- Planned factory;
- Project in progress;
- Connected site;
- Simulated demo.

Do not label a planned factory as a connected monitoring site.

## 5. Security and production-readiness findings

Positive existing controls:
- The frontend uses a Supabase publishable key; no service-role key belongs in the browser.
- Upload tokens are hashed in the database; the connector can append uploads for its own site.
- RLS and explicit grants are used on database tables.
- The connector uses HTTPS outbound uploads and keeps raw high-frequency data on the factory PC.
- The app distinguishes simulated data from connected data.
- Browser checks are wired into the CI and Pages deployment workflows.

Gaps before wider factory lifecycle use:
1. Add organisation/workspace isolation before sharing lifecycle data across multiple factories or external partners.
2. Add explicit roles/permissions for founder, operations, engineering partner, supplier and read-only viewer before external collaboration.
3. Add lifecycle-record audit and version history; current site activity is not a complete design/procurement approval ledger.
4. Define document upload, malware scanning, size limits, retention, access and deletion before accepting sensitive factory plans and supplier quotations.
5. Add migrations and database/RLS tests for every new persistent entity. The current GitHub workflows do not run `supabase/tests/run.sh`; that suite requires local Postgres and is documented separately.
6. Verify real-factory installation, Windows service behaviour, network segmentation, credentials and recovery. The monitoring README explicitly says Windows setup is untested; earlier product audit notes first customer-factory installation remains pending.
7. Define backup/restore, incident response, data export and customer offboarding before treating the platform as production-critical.
8. Keep all machine writes and remote control out of scope.

No secret value was reproduced in this audit. The publishable key is intentionally public; secret/service-role credentials must remain outside source control and browser code.

## 6. Engineering risks

| Risk | Evidence | Response |
|---|---|---|
| Monolithic UI files | `app.js` ~288 KB; `command.js` ~195 KB | New domain logic in pure modules with tests; new UI in focused modules |
| Monitoring-centric schema | Existing tables and model are site/upload oriented | Add lifecycle domain alongside monitoring; do not mutate monitoring semantics |
| Settings JSON sprawl | Settings stores several configuration families | Explicit versioned profile contract, validation and size bounds; normalise as requirements grow |
| Demo data mistaken for real | Many fleet, machine, task and order scenarios are simulated | Provenance on every record and visible mode in every workspace |
| False capacity precision | Planning needs assumptions not present in monitoring data | Show formula, units, source, confidence and sensitivity; never invent equipment performance |
| Premature AI complexity | Existing agent is deterministic and useful | Build typed query/domain functions first; LLM later only for intent and synthesis |
| Industrial safety/liability | Planning and machine operations have physical consequences | Decision support only; engineering partner sign-off; read-only connectors |

## 7. Recommended first code milestone: Factory Workspace Foundation

### User outcome

A funded founder can create a planned factory workspace, record what they intend to manufacture, enter target demand and constraints, define a first process route and save a versioned factory brief—without connecting a robot or pretending a factory is already operational.

### Scope

**Workspace shell**
- Factory name, industry, manufacturing stage, target launch and status.
- Clear Planned / In progress / Connected / Simulated state.
- A factory overview with completion and unresolved assumptions.
- Navigation for Overview, Factory brief, Products & processes, Capacity and Equipment (future sections visibly marked as planned, not fake live pages).

**Factory brief**
- What the business manufactures and at what level of product detail.
- Demand target, unit and time period.
- Shift pattern / operating days.
- Budget range and key constraints.
- Site/facility status and target production start.
- Assumptions with source and confidence.

**First process model**
- Ordered process steps with operation name, workstation type, cycle-time estimate, yield assumption and notes.
- Each estimate labelled as user assumption or sourced evidence.
- No unsupported supplier recommendations or machine performance claims.

**Persistence**
- Explicit, schema-versioned profile contract.
- Create, read, update and version operations.
- Tenant/site access enforced server-side.
- Activity record for profile changes.
- Demo mode seeded separately and visibly simulated.

### Out of scope for this milestone
- CAD, BIM or certified factory layout.
- Full BOM/ERP/MES.
- Vendor marketplace or automated procurement.
- Supplier portal and partner permissions.
- Advanced simulation or optimisation.
- LLM agent, autonomous actions or machine control.
- Full capex/opex model before input definitions are agreed.

### Acceptance criteria
1. A user can create a **planned** factory without any robot, monitor token deployment or connected data.
2. Required fields validate; optional fields can be saved as incomplete.
3. Demand values always include unit and time basis.
4. Process steps have stable IDs and an explicit order.
5. Cycle time and yield assumptions show provenance and are not represented as measured facts.
6. A user can edit the brief and inspect its revision history.
7. Switching between demo and signed-in workspace never leaks data or changes the displayed provenance.
8. The existing demo, monitoring, reports, account flows and routes remain functional.
9. New domain calculations/validation have unit tests; Supabase policies and migrations have database tests.
10. `npm test`, `npm run build`, `npm run check:site` and the database security suite pass before merge. If the database suite cannot be run in CI, document a reproducible local run and add it to CI before production launch.

### Definition of done

This milestone is not done when a form appears. It is done when a founder can create and revise a real planned-factory brief, trust the meaning and provenance of its assumptions, and return to it later without any connected equipment.

## 8. Next implementation sequence

1. **This audit and product boundary** — record the current state and agree what is real.
2. **Factory Profile contract** — define the versioned schema, validation, IDs, provenance and persistence/RLS tests.
3. **Factory Workspace UI** — create, edit, review and revise the brief.
4. **Process and capacity domain module** — calculate first-pass theoretical capacity from route, cycle time, yield, shifts and demand; add sensitivity and warnings.
5. **Equipment requirements** — derive capability requirements from the process model; comparison comes later.
6. **Build handoff** — turn approved plan records into a project without re-keying.
7. **Connect handoff** — reconcile planned assets with delivered/connected assets.
8. **Operate and intelligence** — compare actual performance with the approved plan and cite the underlying data.

## 9. Audit limitations

- Source files and repository documentation were reviewed through the GitHub repository connection.
- No local checkout was available in this audit session, so `npm test`, `npm run build`, `npm run check:site` and the Postgres suite were **not executed here**.
- GitHub workflow definitions were inspected, but a green workflow run was not independently verified.
- No real factory network, UR controller, Supabase production project or customer account was accessed.
- The audit describes code and documented behaviour, not a warranty of deployment readiness.
