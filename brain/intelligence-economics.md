# Intelligence and asset economics engines

Four pure modules in `monitor/`, copied to the app through the ENGINE list in `tools/build-site.mjs` (add any new engine module there or the app 404s on import). Specs: `docs/platform/03-intelligence-spec.md`, `04-financials-spec.md`.

- **Anomalies** (`anomaly.mjs`). Each robot's day is compared with its previous `BASE_DAYS` (14) working days, and needs at least `MIN_DAYS` (5) of them. The method uses the median and MAD × 1.4826, with a floor on the spread. Watch starts at z 2.5 and Act now at 3.5, and only changes in the bad direction count. Back-to-back days merge into one anomaly.
  - Use rates, not totals: output is per planned hour. A total flagged the partial current day as a fall.
  - Leave out the relative % on metrics already in % (a failure rate went from 0.1% to 3%, which showed as "+3263%").
- **What changed** (`explain.mjs`). The change in output splits exactly into planned time (planned × u0), lost time (−Δloss × u0) and speed (work₁ × Δu), and the parts add up to the total. Never print each robot's share of the total: robots that moved the opposite way push those shares over 100%. Say "other robots went the other way" instead.
- **Economics** (`economics.mjs`). Settings saves `costs[kind]` with price, installPct, lifeYears, residualPct, upkeepPerYear, softwarePerYear and people (installPct and residualPct are fractions; the form shows %). It also saves `labourEurPerHour`, `financeRatePct` and `marginPerPart` beside the existing `eurPerStoppedHour`. `ECON_TYPICAL` holds the defaults.
  - Lost output ≠ revenue. Price it only at the bottleneck of a line that missed its target, at the margin per part. If the site has set `eurPerStoppedHour`, use that instead. Anything else is "Recovered" or "Not priced".
- **Ask Halberd** (`ask.mjs`). `matchAsk` maps free text to one of 12 question ids by keyword (a robot's name gives 'asset'). `ask(id, ctx)` returns blocks, each tagged fact, calculated, estimate, prediction or recommendation, plus a chart and links. There is no language model. If one is added later, it may only choose the question id and must not write the numbers.
- Annual figures scale the last 7 days. With less data, the Financials header says how much data the figures rest on (`dataDays()`).
- Commercial strategy and the five-year model are private (Linear and Drive). Keep them out of `brain/` and `docs/`.
