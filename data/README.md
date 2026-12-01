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

- `arm-comparables-2026-12-01.csv`: industrial arm data collected on 1 Dec 2026 (95 rows).
  - **Sold (62 rows), Harmonic Range / eBay:** the year is only the page's manufacturing-year range, never
    the year of the robot sold. Identical repeat records with the same price and date were removed, but some
    remaining repeats (same price, no date) may still be the same robot. The `usable` column flags
    likely parts (`no`) and likely full cells or systems (`check`).
  - **Asking (33 rows), resale.info:** each listing has its own year where one is stated. Parts, cells,
    cobots and duplicates were removed.
  - **Not enough to fit an arm depreciation rate.** There's no reliable price-when-new for arms, sales have
    no individual years, and there are too few same-model listings at different ages. Use the rows as
    same-model comparables instead. For those, the new price cancels out.

## Price when new (estimates from third-party guides; Universal Robots does not publish list prices)
| Model | Estimated new price (USD) | Sources |
|---|---|---|
| UR3e | ~23,000–38,000 | standardbots.com, unanswered.io |
| UR5e (now UR7e) | ~30,000–48,000, reseller quotes ~34,500–37,250 | grabarobot.com, cobotcost.pages.dev |
| UR10e (now UR12e) | ~45,000–65,000 | standardbots.com, grabarobot.com |
