# Halberd: robot health monitoring

Since 7 December 2026 Halberd's product is **robot monitoring**: weekly health reports for the robots already
in a factory. The monitor is in `monitor/` (see `monitor/README.md`).

The website is in `site/`. Every page below shares one frame (`site/_layout.html`), one stylesheet and one theme:

| Page | File | What it does |
|---|---|---|
| Home | `site/index.html` | What Halberd is, a morning's briefing (simulated), the robots, what it connects to, the free trial |
| How it works | `site/how-it-works/` | One slow gripper over four weeks, every check and its limits, and who hears about it |
| Robots | `site/robots/` | Arms today; mobile robots and humanoids marked as support in development |
| Connections | `site/connections/` | What connects, where each connection stands, and what an IT team needs |
| Free trial | `site/trial/` | Four weeks on one robot (buttons open an email) |
| About | `site/about/` | Who it is for, where it stands, what you can hold us to |
| Sample report | `site/monitoring/sample-report.html` | The demo factory's weekly report for Cell 2, made at build time by the same code as real reports |
| Privacy, terms, 404 | `site/privacy.html`, `site/terms.html`, `site/404.html` | For the website and monitoring |
| The app | `site/app/` | Sign-in and the working product, with the demo factories |

How to add or change a page: `site/README.md`. The brand kit is not published: it lives in `brand-kit/`.

**Accounts and data** use Supabase (free plan): see `supabase/README.md`. The monitor uploads hourly summaries there
(`supabase/monitor.sql`).

The used-robot marketplace and valuation desk were removed on 7 December 2026. They are in the git history (last in
commit 3365228, folder `marketplace/`) if any code is needed again.

## Brand
Every page uses the brand from `site/brand/assay.css` (colours, type, spacing and our own font files). The approved kit and its rules are in `brand-check/halberd/brand.md`: parchment ground, iron-gall ink, lapis for what you can act on, vermilion for faults only, Cormorant Garamond for headings and Source Sans 3 for everything else. Light is the default and Dark is a choice. `tools/checks/brand-sweep.cjs` scores every page against the kit and fails one under 85.

## Website (live)
`npm run build` (`tools/build-site.mjs`) puts each page into the site's frame, copies the rest of `site/` into `dist/`, adds the host files
(security headers, sitemap) and fails if any link points to a missing file. `npm run dev` builds and serves it at http://127.0.0.1:8130/. Data, docs, the offer, server code and database files are not published.

- **Host now:** GitHub Pages, free. Every push to `main` runs the tests, builds the site, runs the browser checks and publishes it only if they all pass (`.github/workflows/pages.yml`). Pushes to other branches and pull requests run the same checks without publishing (`test.yml`).
- **Browser checks:** `npm run check:site` builds the site and runs `tools/checks/` against it: every page on desktop and phone in both themes (no errors, no "NaN" or "undefined", no sideways scrolling), the phone menu, and the trial buttons. Needs Playwright with Chromium.
  URL: https://reynolm7-dev.github.io/robot-valuation/
- **Before the first paid customer:** move to Cloudflare Pages (free, commercial use allowed), because GitHub Pages
  is not meant for commercial sites. In Cloudflare: Workers & Pages, Create, Pages, Connect to Git, pick this repo,
  build command `node tools/build-site.mjs`, output folder `dist`. The `_headers` file adds security headers there.
  Then update the host named in the privacy notice.

## Site assets

Each of these can be made again with a script. Run them from the repo root:

| What | Where | Script |
|---|---|---|
| Logo and mark: lapis, on dark, ink | `brand-kit/brand/halberd-logo*.svg`, `halberd-mark*.svg`, `site/brand/halberd-mark.svg` | `python3 tools/halberd-logo.py` |
| Favicons, phone icons, app manifest icons | `site/favicon.ico`, `site/img/favicon.svg`, `site/img/icon-*.png` | `node tools/make-icons.cjs` |
| Robot drawings by kind (cobot, six-axis, palletiser, SCARA, delta, mobile, humanoid) | `site/img/types/` | `python3 tools/make-type-drawings.py` |
| Link-preview cards, one per main page | `site/img/share/` | `node tools/make-share-cards.cjs` (uses the paintings in `site/img/still/`) |
| PNG logos, LinkedIn banner and profile picture | `brand-kit/brand/png/`, `brand-kit/brand/social/` | `node tools/make-brand-assets.cjs` (uses the paintings in `site/img/still/`) |
| Robot line drawings on the public site | `site/img/drawn/plate*.svg` | `node tools/make-plate.mjs` |
| Photo library: openly licensed robot photos, toned black and white, with credits | `site/img/photo/` | `python3 tools/make-photos.py` (list in `tools/photos.json`; the build adds each credit to the page) |

The build adds the icons, the manifest and each page's preview card to every page. It also writes `sitemap.xml` and `robots.txt`. The brand kit page (`dist-brand-kit/press/`) lists the logos and social images for download; it is not published.
