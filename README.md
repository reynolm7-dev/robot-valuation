# Assay: the used-robot marketplace and valuation desk

Since 7 December 2026 Assay's first product is **robot monitoring**: a read-only prototype that reads a Universal
Robots arm's live data and writes a health report is in `monitor/` (see `monitor/README.md`). The marketplace below
stays live as a feature.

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
- The data (921 used-robot prices for 235 models, the raw source pages and older hand-checked files) is in the
  **private** repo `reynolm7-dev/robot-valuation-data`. Clone it next to this repo; see `data/README.md`.
- The desk reads `site/assets/comps.js`, generated from that data: `python3 tools/comps_site.py`.
- Refresh steps, with the parsers in `tools/scrape/`, are in the data repo's README.

## Important
- **Fitted rates (December 2026), in `CATEGORIES` at the top of `site/assets/valuation.js`:**
  cobots 13.5% a year (11 used prices, 8 of them sales, of UR3e, UR5e and UR10e) and industrial arms 9.4% a year
  (31 used prices, 15 of them sales, of 7 FANUC, Yaskawa and ABB models). Both compare used prices with
  estimated prices when new from third-party guides (`data/new-prices-2026-12.csv` in the data repo). Plausible
  ranges, from the lowest and highest new-price estimates: cobots 11–16.5%, arms 6–12.5%. Refit with
  `python3 tools/fit_rates.py`. These replace the earlier 19.5% cobot rate (7 sales, some of them counted twice)
  and the 12% arm placeholder.
- Mobile robot (22%) and humanoid (35%) rates are still **placeholders**.
- Reports are indicative, not formal appraisals.

## Roadmap
- v0: calculator and printable report (STA-19)
- Calibrate rates from 10+ comparables per category (STA-20)
- Show a sample report to 3 lenders and get a price (STA-21)
- Next: robot financing broker (STA-5), using these valuations in deal files

## Website (live)
`npm run build` (`tools/build-site.mjs`) copies `site/` into `dist/`, adds the host files (404 page, security headers) and
fails if any link points to a missing file. Data, docs, the offer, server code and database files are not published.

- **Host now:** GitHub Pages, free. Every push to `main` runs the tests, builds the site, runs the browser checks and publishes it only if they all pass (`.github/workflows/pages.yml`). Pushes to other branches and pull requests run the same checks without publishing (`test.yml`).
- **Browser checks:** `npm run check:site` builds the site and runs everything in `tools/checks/` against it: every page on desktop and phone in both themes (no errors, no "NaN" or "undefined", no sideways scrolling), every listing, the task-finder examples, filters and empty state, Tell me when ready, checkout, the valuation desk, the sell form, sheet listings and the account flows (with a mocked Supabase). Needs Playwright with Chromium.
  URL: https://reynolm7-dev.github.io/robot-valuation/
- **Before real robots are sold through the site:** move to Cloudflare Pages (free, commercial use allowed), because GitHub Pages
  is not meant for commercial sites. In Cloudflare: Workers & Pages, Create, Pages, Connect to Git, pick this repo,
  build command `node tools/build-site.mjs`, output folder `dist`. The `_headers` file adds security headers there.
  Then update the host named in the privacy notice.
- The AI task reader stays off on both: static hosting has no server, and no API key is used.
- **The Assay sheet** (private Google Sheet, through one free Google Apps Script web app, `tools/assay-sheet.gs`):
  - **Listings:** robots ticked "Publish" on its "Listings" tab appear on the site within about a minute. How to add
    one: `docs/listings-sheet.md`. Example listings stay until 3 real robots are published, then disappear.
  - **Demand log:** each task-finder search, request and selling enquiry adds one anonymous row (no names, emails or
    phone numbers) to its "Site log" tab.
  - **Seller intake:** the form on `resources/sell.html` adds each robot offered, with the seller's name and email, to
    its "Seller intake" tab and emails you a copy to reply to. Photos come by email, quoting the SL- reference.
  - All three are off until `sheetEndpoint` in `site/assets/config.js` is set; set-up steps are at the top of
    `tools/assay-sheet.gs`. If the sheet can't be reached, the site uses the last copy it saw, then `assets/listings.js`.

## Site assets

Every image the site uses is drawn from the brand SVGs in `site/brand/`. Each one can be made again with a script; run them from the repo root:

| What | Where | Script |
|---|---|---|
| Favicons, phone icons, app manifest icons | `site/favicon.ico`, `site/img/favicon.svg`, `site/img/icon-*.png` | `node tools/make-icons.cjs` |
| Robot drawings by kind (cobot, six-axis, palletiser, SCARA, delta, mobile, humanoid) | `site/img/types/` | `python3 tools/make-type-drawings.py` |
| Link-preview cards, one per main page | `site/img/share/` | `node tools/make-share-cards.cjs` (needs the robot drawings) |
| PNG logos, the "Listed on Assay" badge, social images | `site/brand/png/`, `site/brand/badge/`, `site/brand/social/` | `node tools/make-brand-assets.cjs` (needs the robot drawings) |
| Photo library: openly licensed robot photos, toned black and white, with credits | `site/img/photo/` | `python3 tools/make-photos.py` (list in `tools/photos.json`; the build adds each credit to the page) |
| Listing photos: a seller's originals levelled, cropped, colour-corrected and stripped of GPS, plus an optional card copy with the background toned to the site | `site/photos/<id>/` | `python3 tools/make-listing-photos.py AS-0007` (originals in `listing-photos/<id>/`, not committed; see `site/photos/README.md`) |

The build adds the icons, the manifest and each page's preview card to every page. It also writes `sitemap.xml` and `robots.txt`. Everything is listed for download at `/press/`.
