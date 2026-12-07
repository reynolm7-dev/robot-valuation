# The used-robot marketplace (not published)

Since 7 December 2026 the website is about robot monitoring only. Everything that made up the used-robot marketplace
and the valuation desk was taken off the site on that day and kept here, unchanged:

- `site/`: the marketplace's pages and scripts, at the same paths they had under `site/`: the shop and task finder,
  robot pages, checkout, sign-in and account, the resources hub and guides, the valuation desk, the listings and
  catalogue data, example listing photos, robot model images and the pages' link-preview cards.
  `site/brand-badge/` is the "Listed on Assay" badge (it was `site/brand/badge/`).
- `site/index.html`, `site/assets/home.js`, `site/assets/core.js`, `site/privacy.html`, `site/terms.html`: the
  marketplace versions of the landing page, header and footer, and legal pages, as they were before monitoring led.
- `tools/checks/`: the marketplace's browser checks (shop, checkout, accounts, sell form, desk, sheet listings), the
  full-site sweep and the check runner as they were.
- `tools/make-share-cards.cjs`: the link-preview card list for the marketplace pages.

Tools that write marketplace data now write here: `tools/comps_site.py` (valuation comparables) and
`tools/make-listing-photos.py` (listing photos).

The supporting pieces outside this folder stay where they are and still work: `supabase/` (accounts, requests, leads
and the email alerts), `server/` (the AI task reader, off), `tools/assay-sheet.gs`, `data/`, `docs/` and `offer/`.

## Putting it back on the site
1. `cp -r marketplace/site/. site/` and `mv site/brand-badge site/brand/badge`.
2. `cp marketplace/tools/checks/* tools/checks/` and `cp marketplace/tools/make-share-cards.cjs tools/`.
3. In `tools/build-site.mjs`, restore the `PRIVATE` pages and `robots.txt` lines (see git history before 7 Dec 2026).
4. Point `tools/comps_site.py` and `tools/make-listing-photos.py` back at `site/`.
5. `npm run check:site`, then decide how the landing page should combine monitoring and the marketplace.
