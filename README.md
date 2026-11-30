# Robot Valuation Desk (v0)

Indicative desk valuations for used robots: industrial arms, cobots, AMRs and humanoids.
Open `index.html` in any browser. There's nothing to install and no server.

## How to make a report
1. Fill in the subject robot: category, make, model, year, hours, price when new, condition and brand.
2. Paste real comparables into the box, one per line: `description, year, price, price when new, sold|asking`.
   Mark each one `sold` (an actual sale price) or `asking` (a listing price). If the last field is left out, it's
   treated as asking. Asking prices are reduced by the discount setting (30% by default) and count half as much as sales.
3. Click **Print / save as PDF**.

## Important
- The depreciation rates in `CATEGORIES` (top of the script in `index.html`) are **placeholders**.
  Replace them with rates fitted to real listings (Linear STA-20), and log every listing in
  `comparables-template.csv` together with its source.
- Reports are indicative, not formal appraisals.

## Roadmap
- v0: calculator and printable report (STA-19)
- Calibrate rates from 10+ comparables per category (STA-20)
- Show a sample report to 3 lenders and get a price (STA-21)
- Next: robot financing broker (STA-5), using these valuations in deal files
