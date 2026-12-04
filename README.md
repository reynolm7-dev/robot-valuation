# Assay: the used-robot marketplace and valuation desk

The website is in `site/`, laid out exactly as it is published:

| Page | File | What it does |
|---|---|---|
| Landing | `site/index.html` | Full-bleed photo hero with measured facts, robots for sale, how it works, resources, and a bottom "describe the job" prompt |
| Shop | `site/shop/index.html` | Task finder (describe a job, get 3 models) and all robots for sale |
| Robot page | `site/shop/robot.html?id=…` | Photos, price against valuation, Health Check, compliance pack, Buy and Save |
| Checkout | `site/checkout/` | Add-ons, pay in full or monthly, details, request sent |
| Resources | `site/resources/` | Hub with the tools (valuation desk, robot capabilities, finance calculator) and six guides: `how-we-value.html`, `health-checks.html`, `compliance.html`, `finance.html`, `sell.html`, `lenders.html`. Old links like `resources/#sell` redirect to the new pages |
| Sign in, account | `site/login/`, `site/account/` | Accounts, saved robots, request status, profile, delete account |

Shared code is in `site/assets/`: `core.js` (header, footer, theme, prompt dock), `market.js` (listing cards and photos),
`backend.js` (sign-in and data), `site.css`, and the data files `listings.js` and `catalog.js`.
Run it locally with `npm run dev`, then open http://localhost:3000/.

**Accounts and data** use Supabase (free plan): see `supabase/README.md` to switch them on. Until then the site works
without accounts and requests open an email.

The valuation desk (`site/resources/valuation/`) makes indicative desk valuations for used robots: industrial arms,
cobots, AMRs and humanoids.

## Brand
Every page uses the Assay brand from `site/brand/assay.css` and the logos in `site/brand/`. We use our own design
system (not a third-party UI kit), so the site stays consistent with the brand book. The look is industrial: black ground, steel greys, one signal yellow (RAL 1003) for verification and focus, square corners, Barlow Condensed capitals for headlines. The desk is in the dark Vault theme. The report itself is a light Porcelain document, which
is also how it prints. Brand book: https://claude.ai/artifact/35umaz2Mnr4ar9EvKbp9Ca

## How to make a report
1. Search for the model under **Which robot?**. The form fills in, and the robot's real sale and asking prices
   appear on a chart and in a table. Each price can be switched on or off; the buttons pick all dated prices, sales
   only, or prices within 4 years of the robot's age.
2. Check the year, hours, condition and price when new. The price when new is estimated from the prices in use
   until you type a quote in; for the same model it cancels out of the comparables anyway.
3. Optional: under **Add your own prices**, paste more, one per line: `description, year, price, price when new, sold|asking`.
   Leave the price when new empty for the same model. Asking prices are reduced by the discount (30% by default) and
   count half as much as sales.
4. Click **Print or save as PDF**, or **Copy link** to share the same set-up.

## Price data
- `data/comparables.csv`: 979 used-robot prices for 235 models (Harmonic Range, RobotPricer, resale.info, collected
  December 2026), with a `flag` column for likely parts and outliers. See `data/README.md`.
- The desk reads `site/assets/comps.js`, generated from the CSV: `python3 tools/comps_site.py`.
- To refresh: download the source pages again, run the parsers in `tools/scrape/`, then
  `python3 tools/merge_comps.py hr.json rp.json rs.json` and `python3 tools/comps_site.py`.

## Important
- **Cobot rate: 19.5% a year, fitted to 7 actual sales** (UR3e and UR5e, US eBay, Nov 2025 to Feb 2026).
  Plausible range 17.5–21.5%. To refit after adding sales to the CSV:
  `python3 tools/fit_rate.py data/cobot-comparables-verified-2026-11-30.csv --as-of 2026`
- The arm, AMR and humanoid rates in `CATEGORIES` (top of `site/assets/valuation.js`) are still **placeholders**.
  `python3 tools/fit_rates.py` compares same-model prices at different ages; see `data/README.md` for what it shows so far.
- Reports are indicative, not formal appraisals.

## Roadmap
- v0: calculator and printable report (STA-19)
- Calibrate rates from 10+ comparables per category (STA-20)
- Show a sample report to 3 lenders and get a price (STA-21)
- Next: robot financing broker (STA-5), using these valuations in deal files

## Website (live)
`npm run build` (`tools/build-site.mjs`) copies `site/` into `dist/`, adds the host files (404 page, security headers) and
fails if any link points to a missing file. Data, docs, the offer, server code and database files are not published.

- **Host now:** GitHub Pages, free. Every push to `main` runs the tests, builds the site and publishes it (`.github/workflows/pages.yml`).
  URL: https://reynolm7-dev.github.io/robot-valuation/
- **Before real robots are sold through the site:** move to Cloudflare Pages (free, commercial use allowed), because GitHub Pages
  is not meant for commercial sites. In Cloudflare: Workers & Pages, Create, Pages, Connect to Git, pick this repo,
  build command `node tools/build-site.mjs`, output folder `dist`. The `_headers` file adds security headers there.
  Then update the host named in the privacy notice.
- The AI task reader stays off on both: static hosting has no server, and no API key is used.
