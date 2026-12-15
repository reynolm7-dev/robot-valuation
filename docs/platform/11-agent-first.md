# Agent-first factory workspace

Status: first implementation in `feat/agent-first-command-centre`.

## Product intent

Halberd is an industrial command centre with an agent as the primary entry point and specialist modules as the detailed workspace. The agent should reduce the time required to find a fact, understand an operational issue and navigate to the record behind it. The dashboard remains available for users who prefer structured analysis, tables, charts and maps.

This is an evolution of the current demo, not a replacement. Preserve the existing charcoal / steel / brass design language, the shared factory model, the current modules and all route semantics.

## Experience

### Persistent agent entry point

The application shell presents Ask Halberd above the active module:
- current factory name and whether the data is simulated or connected;
- a natural-language question field;
- suggested questions for common operational jobs;
- direct navigation to each module;
- an evidence-backed answer panel;
- clear indication of what the agent can and cannot currently do.

The agent is available from every operational module, not only Intelligence. It must not obscure the module's own controls or records.

### Agent interaction contract

The first implementation deliberately reuses `monitor/ask.mjs` through `command.js`:
- answers are computed from the current loaded site's rows, events, scorecard, anomalies and economics;
- supported questions return the same typed statements as Intelligence (Fact, Calculated, Estimate, Prediction, Recommendation);
- answers retain their period and links to the underlying records;
- unsupported questions say what is not supported and offer valid question families;
- commands such as "open Fleet" are navigation intents, not machine commands.

The current implementation is a deterministic data assistant, not a generative AI model. The label and UI must not imply that an LLM, autonomous agent, external tool-use, live alerts or machine-control is connected.

## Module system

Keep the existing modules as the structured workspace:
- Overview — current operational state and priorities.
- Map — physical layout, zones and asset locations.
- Fleet — robots, machines and asset profiles.
- Safety — incidents, events and checks.
- Tasks — task queue, outcomes and failure patterns.
- Production — orders, capacity and output.
- Maintenance — condition, service, repairs and work orders.
- Intelligence — findings, trends, explanations, scorecard and reports.
- Financials — cost, savings, return, scenarios and assumptions.
- Settings — factory configuration and data assumptions.

Every module should follow the same interaction pattern:
1. Summary: the key decision metrics and status.
2. Analysis: the chart, timeline, map or comparison that explains the summary.
3. Records: the traceable rows and events behind the analysis.
4. Context: data basis, time period, definition and assumptions.

## Data principles

- The unified `monitor/model.mjs` remains the canonical factory model.
- Uptime, utilisation and OEE remain sourced from `monitor/scorecard.mjs`.
- Metric definitions and units remain in `monitor/metrics.mjs`.
- The agent must call existing domain functions rather than reimplementing calculations.
- All answers must distinguish recorded, calculated, estimated, projected and recommended content.
- Missing data is a first-class state. Do not fabricate values or manufacture findings.
- Demo data remains visibly labelled as simulated browser-generated data.
- Machines, AMRs and humanoids must not be presented as live-connected where the source is simulated.
- Machine commands and consequential actions are outside this phase. Read-only remains the rule.

## Siemens benchmark

Use Siemens Tecnomatix and Opcenter as quality and capability references, not as UI templates:
- Tecnomatix is a reference for spatial factory context, production-line modelling, simulation and digital-twin workflows.
- Opcenter is a reference for manufacturing operations, scheduling, execution, quality and traceability.
- Halberd should aim for the clarity and depth of a professional industrial demo while retaining a faster, founder-friendly workflow and a coherent factory model.

Do not claim parity with Siemens product breadth, certified simulation, MES execution, digital twin fidelity or production integrations unless implemented and validated.

## Acceptance criteria for the first agent-dock phase

- Dock appears on all supported factory modules and not on sign-in or TV mode.
- Current site name and demo/connected status are accurate after switching factories.
- Suggested prompts call the existing deterministic engine.
- Typed answer labels, evidence links and periods are retained.
- Unsupported questions are explicit and useful.
- Navigation intents route to the right module.
- No machine command or external action is possible.
- Existing routes, data calculations, site switching, demo switching and page navigation remain unchanged.
- Keyboard access, visible focus, screen-reader labels and mobile overflow are checked.
- `npm test`, `npm run build` and `npm run check:site` pass.

## Next development phases

### Phase 2 — shared module workspace
- Standardise each module around Summary / Analysis / Records / Context.
- Add a global period and comparison control backed by the canonical data model.
- Add saved dashboard layouts and user-selected widgets only after the widget contract is stable.
- Make every chart/table drill into the exact asset, order, task or event.

### Phase 3 — data-aware agent
- Introduce a typed query planner over the canonical model and metric registry.
- Support follow-up questions with explicit scope and period.
- Cite the exact data records and calculations used in every answer.
- Add structured output cards and chart/table responses.
- Keep a deterministic fallback and abstain where evidence is insufficient.

### Phase 4 — tool-assisted workflows
- Read-only integrations first: equipment connectivity, ERP/MES/CMMS and document sources.
- Agent may draft schedules, work orders, maintenance plans and reports.
- Human approval required before creating or changing customer records.
- Any eventual machine-control capability requires a separate safety, security, permission and validation programme.

### Phase 5 — factory lifecycle
- Carry one factory model from planning and equipment selection through procurement, commissioning, connection and operations.
- Preserve identity and provenance of assets and configuration across the lifecycle.
