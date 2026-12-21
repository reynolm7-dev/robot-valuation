# Halberd: robot health monitoring

Since 7 December 2026 Halberd's product is **robot monitoring**: weekly health reports for the robots already
in a factory. The monitor is in `monitor/` (see `monitor/README.md`).

The website is in `site/`, laid out exactly as it is published:

| Page | File | What it does |
|---|---|---|
| Landing | `site/index.html` | The service behind your robots: plans (Watch, Guarantee, Partners), every feature with its status, an example finding, and the free trial (buttons open an email) |
| Sample report | `dist/monitoring/sample-report.html` | Made at build time: the demo factory's weekly report for Cell 2, from the same code as real reports |
| Brand assets | `site/press/` | Logo, colours, fonts, photos, drawings, social images |
| Privacy, terms | `site/privacy.html`, `site/terms.html` | For the website and monitoring |

Shared code is in `site/assets/`: `core.js` (header, footer, theme switch) and `site.css`.

**Accounts and data** use Supabase (free plan): see `supabase/README.md`. The monitor uploads hourly summaries there
(`supabase/monitor.sql`).

The used-robot marketplace and valuation desk were removed on 7 December 2026. They are in the git history (last in
commit 3365228, folder `marketplace/`) if any code is needed again.

## Brand
Every page uses the Halberd brand from `site/brand/assay.css` and the logos in `site/brand/`. We use our own design
system (not a third-party UI kit), so the site stays consistent with the brand book. The look is industrial: black ground, steel greys, one signal yellow (RAL 1003) for verification and focus, square corners, Barlow Condensed capitals for headlines. The weekly report is a light Porcelain document, which is also how it prints. Brand book: https://claude.ai/artifact/35umaz2Mnr4ar9EvKbp9Ca

## Website (live)
`npm run build` (`tools/build-site.mjs`) copies `site/` into `dist/`, adds the host files (404 page, security headers) and
fails if any link points to a missing file. Data, docs, the offer, server code and database files are not published.

- **Host now:** GitHub Pages, free. Every push to `main` runs the tests, builds the site, runs the browser checks and publishes it only if they all pass (`.github/workflows/pages.yml`). Pushes to other branches and pull requests run the same checks without publishing (`test.yml`).
- **Browser checks:** `npm run check:site` builds the site and runs `tools/checks/` against it: every page on desktop and phone in both themes (no errors, no "NaN" or "undefined", no sideways scrolling), the phone menu, and the trial buttons. Needs Playwright with Chromium.
  URL: https://reynolm7-dev.github.io/robot-valuation/
- **Before the first paid customer:** move to Cloudflare Pages (free, commercial use allowed), because GitHub Pages
  is not meant for commercial sites. In Cloudflare: Workers & Pages, Create, Pages, Connect to Git, pick this repo,
  build command `node tools/build-site.mjs`, output folder `dist`. The `_headers` file adds security headers there.
  Then update the host named in the privacy notice.

## Site assets

Every image the site uses is drawn from the brand SVGs in `site/brand/`. Each one can be made again with a script; run them from the repo root:

| What | Where | Script |
|---|---|---|
| Favicons, phone icons, app manifest icons | `site/favicon.ico`, `site/img/favicon.svg`, `site/img/icon-*.png` | `node tools/make-icons.cjs` |
| Robot drawings by kind (cobot, six-axis, palletiser, SCARA, delta, mobile, humanoid) | `site/img/types/` | `python3 tools/make-type-drawings.py` |
| Link-preview cards, one per main page | `site/img/share/` | `node tools/make-share-cards.cjs` (uses the paintings in `site/img/still/`) |
| PNG logos, social images | `site/brand/png/`, `site/brand/badge/`, `site/brand/social/` | `node tools/make-brand-assets.cjs` (uses the paintings in `site/img/still/`) |
| Photo library: openly licensed robot photos, toned black and white, with credits | `site/img/photo/` | `python3 tools/make-photos.py` (list in `tools/photos.json`; the build adds each credit to the page) |

The build adds the icons, the manifest and each page's preview card to every page. It also writes `sitemap.xml` and `robots.txt`. Everything is listed for download at `/press/`.
