# Assay: valuation desk and marketplace

Indicative desk valuations for used robots: industrial arms, cobots, AMRs and humanoids.
Open `index.html` in any browser. There's nothing to install and no server.

## Brand
Both the valuation desk (`index.html`) and the marketplace (`marketplace/`) use the Assay brand from `brand/assay.css`
and the logos in `brand/`. The desk is in the dark Vault theme. The report itself is a light Porcelain document, which
is also how it prints. Brand book: https://claude.ai/artifact/35umaz2Mnr4ar9EvKbp9Ca

## How to make a report
1. Fill in the subject robot: category, make, model, year, hours, price when new, condition and brand.
2. Paste real comparables into the box, one per line: `description, year, price, price when new, sold|asking`.
   Mark each one `sold` (an actual sale price) or `asking` (a listing price). If the last field is left out, it's
   treated as asking. Asking prices are reduced by the discount setting (30% by default) and count half as much as sales.
   For a comparable of the **same model** as the robot being valued, leave the price when new empty
   (`LR Mate 200iD sale, 2014-2019, 16000, , sold`): the subject's new price is used, so it cancels out.
   The year can be a range (`2014-2019`), in which case the midpoint is used. This is how to use the arm data in `data/`.
3. Click **Print / save as PDF**.

## Important
- **Cobot rate: 19.5% a year, fitted to 7 actual sales** (UR3e and UR5e, US eBay, Nov 2025 to Feb 2026).
  Plausible range 17.5–21.5%. To refit after adding sales to the CSV:
  `python3 tools/fit_rate.py data/cobot-comparables-verified-2026-11-30.csv --as-of 2026`
- The arm, AMR and humanoid rates in `CATEGORIES` (top of the script in `index.html`) are still **placeholders**.
  Log every listing with its source, and prefer actual sales over asking prices.
- Reports are indicative, not formal appraisals.

## Roadmap
- v0: calculator and printable report (STA-19)
- Calibrate rates from 10+ comparables per category (STA-20)
- Show a sample report to 3 lenders and get a price (STA-21)
- Next: robot financing broker (STA-5), using these valuations in deal files
