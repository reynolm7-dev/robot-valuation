# App design system

- **Where it lives:** `site/app/system.css` holds the tokens and shared components. It loads last, after `app.css` and `iso.css`. `app.css` is for page layout only.
- **Live reference:** `#/system` (`site/app/system-page.js`). Values shown there are labelled as examples.
- **Colour by role, never by hue.**
  - `--accent` (brass): brand and primary action only.
  - `--select` (ink): selection, current and focus.
  - `--series-1..3`: chart series.
  - `--st-*` / `--sig-*`: status only.
  - `--info`: suggestions.
  - Do not write `var(--brass)` in app CSS. Light Watch (#8a5d00) equals the old light brass, which is why the light `--accent` is darker.
- **Status shapes:** square OK, triangle Watch, octagon Act now, diamond info, open circle inactive. The same in `sigIcon()` (`command.js`), `MARK` (`app.js`) and `.stdot`. Never add a third icon set.
- **Type:** only `--fs-*` tokens (12, 13, 14, 15, 17, 22, 28, 32, 44). Sentence case: no `text-transform: uppercase` except the TV view.
- **Shell:** `page()` in `app.js` adds the breadcrumb from the rail section and the `h1`, and focuses the `h1` after a hash change. A new page gets both for free if it uses `pageHead` and a rail tab.
- **Router:** don't use `href="#id"` anchors in the app. The hash is the router, so in-page jumps go through script (see the skip link).
- More: `docs/platform/10-design-system.md`.
