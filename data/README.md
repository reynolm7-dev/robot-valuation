# Comparables data

- `cobot-comparables-verified-2026-11-30.csv`: **checked** cobot data, read directly from the source pages on
  30 Nov 2026. It records both real selling prices (`sold`) and asking prices (`asking`). Use sold prices for
  calibration wherever possible.

- `cobot-leads-2026-11-30.csv`: cobot listings found by web search on 30 Nov 2026. Details come from
  search-result snippets, because the listing sites were not reachable from the build environment.
  **Every row is unverified, and the file is superseded by the checked file above.** Open each source, confirm the year, hours, price and what's included, then
  move confirmed rows into `../comparables-template.csv`.
- Aggregate reference: harmonicrange.com reports 7 verified used UR10e prices, average $20,994,
  range $14,995 to $30,000 (latest data Feb 2026). https://www.harmonicrange.com/prices/universal-robots-ur10e

## Price when new (estimates from third-party guides; Universal Robots does not publish list prices)
| Model | Estimated new price (USD) | Sources |
|---|---|---|
| UR3e | ~23,000–38,000 | standardbots.com, unanswered.io |
| UR5e (now UR7e) | ~30,000–48,000, reseller quotes ~34,500–37,250 | grabarobot.com, cobotcost.pages.dev |
| UR10e (now UR12e) | ~45,000–65,000 | standardbots.com, grabarobot.com |
