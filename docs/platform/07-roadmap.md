# 7. Technical roadmap

The order follows customer value, then feasibility, then commercial importance. Each step ships with tests, passes
`npm test` and `check:site`, and is checked live.

| Stage | Milestone | Engineering tasks | Depends on | Status |
|---|---|---|---|---|
| 1 Foundation | One calculation for every figure | `scorecard.mjs` used everywhere; `HEADLINE` definitions | – | Done (13 Dec) |
| 1 | Asset profiles and the floor plan | Profile pages, areas, placement | – | Done (14 Dec) |
| 2 Financial intelligence | Asset economics | `economics.mjs`: total cost of ownership, ROI, payback, cost per unit; lost output priced at the constraint; the weakest five with reasons; Settings for installation, residual value, finance rate, margin | costs | This release |
| 2 | Scenarios | Utilisation, downtime, add, replace, extend hours; sensitivity bars | economics | This release |
| 3 Operational intelligence | Anomalies | `anomaly.mjs`: robust baseline (median and MAD) per asset and metric; Intelligence table | hours | This release |
| 3 | What changed | `explain.mjs`: week-on-week change split by asset and by cause | hours, lines | This release |
| 3 | Automated reports | Weekly and monthly reports carry the anomalies and the changes | anomaly, explain | Next |
| 4 Ask Halberd | Typed answers | `ask()` returns typed blocks, period, chart and enough; 12 questions; asset names understood | economics, anomaly, explain | This release |
| 4 | A language model to read free text | Free text turned into a question and its arguments; the answer still comes from the engine | funding | Later (paid) |
| 5 Predictive | Calibration | Store predictions; compare them with outcomes; show a calibration table | real sites with months of data | After the first trials |
| 5 | Capacity forecast | Orders against capacity, weeks ahead | schedule | Next |
| 6 Enterprise | Organisations | `monitor_orgs`, membership, RLS over sites; a portfolio view for integrators | database | After 3 paying sites |
| 6 | Second connector | OPC UA and MQTT; FANUC, ABB or KUKA as customers ask | hardware access | After the first trials |
| 6 | Permissions and audit log | Roles per site; an audit table | organisations | Later |

## Rules every stage keeps
- **Read before changing.** Keep what works.
- **Logic goes in `monitor/` with tests.** Pages only render.
- **No new runtime dependencies.** No chart library is needed.
- **No integration is called "working" until it has been tested on real equipment.**
- **Nothing sends commands to robots or controllers.** Any such feature needs the owner's approval first.
- **The changelog** in [README](README.md) records every release.
