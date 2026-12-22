# App design system

- **Where it lives:** one stylesheet, `site/app/app.css`, over the brand sheet `site/brand/assay.css`. Its head says the
  order (tokens, base, frame, controls, statuses, shared parts, charts, drawings, then one part per page). A rule belongs
  with the part it styles, once: don't add a second rule further down to correct the first.
- **Live reference:** `#/system` (`site/app/system-page.js`). Values shown there are labelled as examples.
- **Colour by its job, never by hue.** `--accent` (lapis) is for what you can act on; `--st-*` for status only; `--data*`
  for charts; `--do-*` for what a robot was doing. The brand sheet's `--brass` is lapis: the token kept its first name.
- **Status marks:** `mark(level)` in `site/app/marks.js`, one set for the app and the floor. Square OK, triangle Watch,
  octagon Act now, always with the word. Never draw another set. What a robot is doing is `doing()`, a dot and a word.
- **Figures:** `kpi()` and `kpis()` in `site/app/kpi.js`. **Switches:** `.seg` for every choice of view, period or filter.
- **Type:** only `--fs-*` tokens, nothing under 12px, sentence case.
- **Shell:** `page()` in `app.js` adds the breadcrumb from the rail section and the `h1`, and focuses the `h1` after a hash
  change. A new page gets both for free if it uses `pageHead` and a rail tab.
- **Router:** don't use `href="#id"` anchors in the app. The hash is the router, so in-page jumps go through script (see
  the skip link).
- Traps in the stylesheet: [[app-css-traps]]. More: `docs/platform/10-design-system.md` (last section) and
  `docs/platform/figma/design-system-rules.md`.
