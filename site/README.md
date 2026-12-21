# The Halberd website

Plain HTML, CSS and small scripts. `npm run dev` builds the site and serves it at http://127.0.0.1:8130/. `npm run build` only builds it, into `dist/`.

## One frame for every page

A page file holds only its own content. The build puts it into the frame, so a change to the menu or footer is made once.

| File | Holds |
|---|---|
| `_layout.html` | The frame: head, header, menu, footer |
| `_site.json` | The words and links the pages share: name, contact address, emails the buttons open, menu, footer, what works today (`status`), and words we don't use (`banned`) |
| `_parts/*.html` | Pieces used on more than one page (the mark, the closing "try it" band) |
| `assets/site.css` | Every shared style: header, buttons, sections, rows, tables, statuses, footer |
| `assets/<page>.css` | Styles for one page |
| `assets/site.js`, `theme.js`, `chart.js` | The phone menu, Light and Dark, and the gripper chart |
| `brand/assay.css`, `brand/fonts/` | Colours, type, spacing and our own font files. Nothing is fetched from Google |

## Add a page

1. Make a folder with an `index.html`, for example `site/pricing/index.html`, and start it with its settings:

   ```html
   <!--page
   title: Pricing
   description: What Halberd costs and what is in each plan.
   nav: pricing
   styles: pricing
   -->
   ```

   `title` and `description` are required. `share` is a shorter title for link previews, `nav` marks the current item in the menu, `styles` and `scripts` name files in `assets/`, `class` goes on the page, and `robots: noindex` keeps it out of search.
2. Write the content under it: one `h1`, then `<section class="sec">` blocks with a `<div class="wrap">` inside. Every image needs `alt`, `width` and `height`.
3. Add it to the menu or footer in `_site.json`.
4. `npm run dev`, look at it at 1440, 900 and 390 wide in both themes, then `npm run check:site`.

In a page you can write:

- `href="/robots/"`: links start at the site's root, and the build makes them relative.
- `{{contact}}`, `{{mail.trial}}`, `{{briefing.lost}}`: values from `_site.json` and from `tools/site-figures.mjs`.
- `<!--status mqtt-->`: Today, In testing, Planned or Support in development. Change it in `_site.json` and every page follows.
- `<!--part try-->`: a piece from `_parts/`, or one drawn at build time (`tools/site-figures.mjs`).

The build stops on a name it doesn't know, a broken link, a missing title, a second `h1`, an image without a size, or a banned word.

## Where the figures come from

`tools/site-figures.mjs` works out every figure, chart and table on the public pages from the demo factory (`monitor/demo-site.mjs`) with the product's own code, and the pages say they are simulated. The limits on How it works are read from `monitor/rules.mjs`, so the page can't disagree with the product.

`monitoring/sample-report.html` is a real weekly report for the demo factory, made at build time.

## Not published

- `_layout.html`, `_site.json`, `_parts/` and `.md` files.
- The brand kit. It lives in `brand-kit/` and builds into `dist-brand-kit/` (open `dist-brand-kit/press/index.html`).
