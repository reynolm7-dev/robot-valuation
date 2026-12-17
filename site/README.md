# The Halberd website

Static pages, published as they are laid out here (`npm run build` copies them into `dist/`; `.md` files are left out).

- `index.html`: the landing page, built from the design in `docs/platform/18-mock-site.html` (Dec 2026): the morning
  briefing (simulated demo figures), how a reading becomes a job, the robots, what it connects to, and the free trial.
  Styles are in `assets/home.css` (classes start with `hm-`). The trial buttons are `mailto:` links written into the page.
- `monitoring/sample-report.html` is not here: `tools/build-site.mjs` makes it from the demo factory (`monitor/demo-site.mjs`) with the same code as real weekly reports.
- `privacy.html`, `terms.html`: for the website and monitoring.
- `assets/core.js`: header, nav, footer and theme switch on every page that loads it. `assets/site.css`: styles.
- `brand/`: the Halberd brand tokens and logos. `img/`: icons, link-preview cards, robot drawings and the photo library
  (`img/photo/`, credits in `img/photo/credits.js`).

The used-robot marketplace was removed on 7 December 2026 (it is in the git history).
- The brand kit isn't part of the site: it lives in `brand-kit/` and builds into `dist-brand-kit/` (open `dist-brand-kit/press/index.html` after `npm run build`).
