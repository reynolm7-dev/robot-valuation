# Comparables data

## `comparables.csv`: the main file (December 2026)
979 prices of used robots for 235 models, merged by `tools/merge_comps.py` from three public sources:

| Source | Rows | What it is |
|---|---|---|
| Harmonic Range (harmonicrange.com) | 372 | Verified sold and asking prices (eBay, dealers, auctions). Most records have their own year of manufacture. |
| RobotPricer (robotpricer.com) | 557 | Live listings tracked from eBay, HGR and other dealers, mostly in the US. A year only where the title states one. |
| resale.info | 50 | European dealer listings in euro, many with a year in the description. |

Columns: `model_key` joins the same robot across sources; `price_type` is `sold`, `asking` or `new` (a new unit
offered for sale); prices are in their original currency; `source_url` is the page the price came from.

Left out completely: parts and "for parts" units, consumer robots (vacuums, toy dogs, hobby arms), whole cells and
systems, prices on request. Kept but **flagged** (`flag` column) and not used by the desk: prices under 1,000, and
prices under a quarter or over three times the median of the same model (for models with 4 or more prices).
The desk (`site/assets/comps.js`, built by `tools/comps_site.py`) uses only unflagged `sold` and `asking` rows: 822 rows.

Limits:
- 331 rows have a year. RobotPricer listings mostly don't.
- "New" listings on eBay are often surplus or grey-market units priced below used ones (a "new" UR10 below a used one),
  so they are not a reliable price when new.
- Exchange rates in the desk are approximate (1 EUR = 1.16 USD = 0.87 GBP), set in `tools/comps_site.py`.
- Data rights: individual prices are facts, but the EU database right protects a substantial extract of a database.
  Before using this commercially, ask the sources for permission or a data licence, or keep only what's needed.

### What the data says about depreciation rates (`tools/fit_rates.py`)
Comparing the same model at different ages (so the price when new drops out):
- Arms: about 3% a year (80% range 0–6%), from 161 prices of 35 models.
- Cobots: no clear slope, from 33 prices of 7 models.
- Mobile robots and humanoids: not enough same-model prices at different ages.

The slopes are much flatter than the desk's curves (arm 12%, cobot 19.5%). The likely reason: most of the loss happens
between new and the first resale, and after that a working robot's price moves slowly with age. Ages in these
samples are also bunched, so the slope is weak evidence. **The desk's rates are not changed yet.** The next step is
real prices when new for the most-traded models, to fit the drop at first resale separately from the yearly slope.

## Older files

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
