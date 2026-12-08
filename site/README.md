# The Assay website

Static pages, published as they are laid out here (`npm run build` copies them into `dist/`; `.md` files are left out).

- `index.html`: the landing page. Robot monitoring: what the weekly report checks, an example finding, the free trial.
  The trial buttons are `mailto:` links written into the page.
- `monitoring/sample-report.html`: the sample report. When `monitor/sample/simulated-ur5-report.html` changes, copy it
  here again and keep the extra head tags (title, description, CSP, icon link) and the line back to the home page.
- `privacy.html`, `terms.html`: for the website and monitoring.
- `assets/core.js`: header, nav, footer and theme switch on every page that loads it. `assets/site.css`: styles.
- `brand/`: the Assay brand tokens and logos. `img/`: icons, link-preview cards, robot drawings and the photo library
  (`img/photo/`, credits in `img/photo/credits.js`). The landing hero is `img/photo/cell.jpg`; its credit is written in
  `index.html`.

The used-robot marketplace was removed on 7 December 2026 (it is in the git history).
- The brand kit isn't part of the site: it lives in `brand-kit/` and builds into `dist-brand-kit/` (open `dist-brand-kit/press/index.html` after `npm run build`).
