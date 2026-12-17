# Design system rules for Figma work

Read this before turning a Figma design into code for Halberd, or before sending a page to Figma.
It sums up how the site and app are built today (Dec 2026). The full reference is `docs/platform/10-design-system.md`, and the app's living version is the `#/system` page.

## 1. Frameworks and build

- **No framework, no bundler, no CSS tooling.** The site is plain HTML, CSS and native ES modules. There is no React, no Tailwind, no Sass and no npm build step for `site/`.
- **Build:** `node tools/build-site.mjs` copies `site/` to `dist/`. It also:
  - copies the analysis engine from `monitor/*.mjs` to `dist/app/engine/*.js`;
  - fills in the photo placeholders;
  - adds preview tags, icons and host files;
  - checks every link.

  It has no dependencies.
- **Deploy:** a push to `main` publishes `dist/` to GitHub Pages. Only `site/` is published. `docs/`, `offer/`, `data/` and `tools/` never go out.
- **Preview locally:** run `cd dist && python3 -m http.server 8765`. The demo factory is at `/app/?demo=1`.

```
site/
  index.html              home page (marketing)
  privacy.html, terms.html
  brand/assay.css         brand tokens + core components (load first)
  brand/*.svg             crest and hallmark
  assets/site.css         website layout and components
  assets/legal.css        privacy and terms pages
  assets/home.js          home page behaviour (module)
  assets/core.js, theme.js
  app/index.html          the app shell (rail, header, #page)
  app/app.css             app page layout and page-specific parts
  app/iso.css             isometric drawings
  app/system.css          app tokens + shared components (wins over app.css)
  app/agent.css           Agent page
  app/*.js                one module per page or feature (agent-page.js, work-page.js, ...)
  app/vendor/             iso-kit.js, lathe.js, tube.js (isometric drawing kit)
  img/                    photo/, drawn/, diagrams/, screens/, share/, types/, icons
```

## 2. Tokens

Tokens are CSS custom properties in three layers. Load order matters, and later files override earlier ones.

| Layer | File | Holds |
|---|---|---|
| Brand | `site/brand/assay.css` | Surfaces, ink, brass, status base, the 4px space scale, radius 0, font stacks, Google Fonts import, `.display-*`/`.label`/`.spec` type classes, `.as-btn`, `.as-hallmark`, `.as-status`, `.as-range` |
| App system | `site/app/system.css` §1 | Roles (`--accent`, `--select`, `--info`), status (`--st-*`), chart series, the app type scale (`--fs-*`), `--font-head`, layout, z-layers, motion |
| Signals | `site/app/app.css` line ~1047 | `--sig-ok/watch/act/blue/idle`, which the `--st-*` roles point to |

Themes: the dark theme is **Vault**, the default. The light theme is **Porcelain**, set with `data-theme="porcelain"` on `<html>` or on any one element. Every token is redefined under `[data-theme="porcelain"]`, so **never hard-code a hex in a component**.

```css
/* site/brand/assay.css (Vault) */
--ground: #1b1d20;  --surface: #25282c;  --surface-sunken: #141618;
--ink: #f2f2ef;     --ink-muted: #aab0b6;
--hairline: #3b3f45; --rule-strong: #6f747b;
--brass: #f9a800;   --on-brass: #000;  --steel: #8b98a5;  --flagged: #ff6b3d;
--space-1: 4px … --space-18: 72px;     /* 4, 8, 12, 16, 24, 32, 48, 72 */
--radius-xs … --radius-pill: 0;        /* square edges everywhere */

/* site/app/system.css */
--surface-raised: #2e3237;             /* table heads, menus, dialogs, tooltips */
--accent: var(--brass);                /* brand mark, primary action, rail "you are here" ONLY */
--select: var(--ink);  --focus: var(--ink);
--st-ok / --st-watch / --st-act / --st-info / --st-off
--series-1: #dfe3e6; --series-2: #8b98a5; --series-3: var(--sig-blue);
--fs-micro 12 · small 13 · table 14 · body 15 · lead 17 · h2 22 · metric 32 · display 44
--space-5: 20px; --gutter: 24px (16 under 720px); --content-max: 1600px
--ctl-h: 40px (44 on touch); --ctl-ms: 120ms; --panel-ms: 180ms; --ease: cubic-bezier(.2,0,0,1)
```

**Colour rules (option B from the UI audit):**
- Brass is for the brand and the primary action only.
- Selection, focus and "current" use ink.
- Status colours mean status only, and always come with a shape and a word.
- Charts use ink, steel and blue. Never use brass or a status colour for a plain series.

**Mapping Figma to tokens.** Match a Figma colour to the nearest token by role, not by hex. For example, `#25282c` maps to `--surface` and `#f9a800` maps to `--accent`. A Figma value with no token is a question for the user, not a new hex.

## 3. Type

| Role | Font | Token / class |
|---|---|---|
| App page titles, `h1`/`h2` | Grenze 600/700 | `--font-head` |
| Body, controls, `h3` | Barlow 400/500/600 | `--font-sans` |
| Codes, raw values, axis labels | IBM Plex Mono 400/500 | `--font-mono`, `.mono` |
| Website buttons and display classes | Barlow Condensed 600, uppercase | `--font-display` |

- Fonts come from one Google Fonts `@import` at the top of `assay.css`. Fallback `@font-face` rules there are sized so the layout doesn't jump when the fonts load.
- Numbers in tables, KPIs and times use `font-variant-numeric: tabular-nums`. `system.css` §2 already applies this.

## 4. Components

There is no component library or Storybook. Components are **CSS classes plus HTML strings built in JS**.

- Brand components in `assay.css`, BEM-style with an `as-` prefix: `.as-btn--primary/--secondary/--quiet`, `.as-status--verified/--flagged/--pending`, `.as-hallmark`, `.as-range`.
- App components in `system.css` §5 onwards:
  - buttons, tabs, panels, KPI, tables, status shapes;
  - tooltip (`[data-tip]`, handled by `tip.js`), dialog, toast, empty and loading states.

  See them live at `#/system` (`system-page.js`).
- Website components in `assets/site.css`: `.wrap`, `.btn`, `.chip`, `.box`, `.meter`, sections.
- Pages are modules that return template strings and escape all data with `esc()` from `api.js`:

```js
// site/app/agent-page.js
import { esc } from './api.js';
const jobRow = (j, k) => `<li><span class="agn-shape ${shapeOf(j.kind)}" role="img" aria-label="${TAG[j.kind] || 'Job'}"></span>
  <div><strong>${esc(j.title)}</strong>${j.action ? `<p>${esc(j.action)}</p>` : ''}</div></li>`;
```

- **Factory notes** (Agent page right column, `agent-page.js` + `agent.css`, classes `ax-notes`, `ax-fh`, `ax-flist`, `ax-fform`, `ax-closed`, `ax-ex`):
  - One panel, grouped under To review (decisions past their date), Goals and targets, Known problems, Decisions and why, then From Settings.
  - Each note: its text, its kind's extra line (target, or why and review date), then a muted line with the robot, who and when. Edit, Close or Reopen and Delete are quiet text buttons.
  - One form adds or edits, in place of the Add a note button. Kind is three radio buttons; only the fields for that kind show.
  - Closed problems fold into a "N closed" disclosure, struck through. Demo notes carry a dashed "Example note" tag.
  - "Already known or decided" (`ax-known` in the brief, `wk-row known` on Tasks): a job that matches an open known problem, or that a decision still in force covers, shown with the note instead of Approve and Dismiss. A decided job says when it will come back (the review date).
- **Figure strip** (`kpi()` in `command.js`, classes `kpis` > `kpi kc`): the summary row at the top of a page.
  - Each figure is the number then its label on one line, with a square (i) button whose tooltip says how it is worked out. No explanation line under the figure.
  - A second muted line only when it adds something (a status word, "and 3 machines", a basis tag).
  - A count of 0 (or "None") reads as a muted "None" in body text, not a big zero.
  - Only a figure that needs attention has a coloured top edge: `act` or `watch`, from the status word or `edge`.
  - Don't add a figure that only counts the list below it.
- **Where a figure comes from** (`.basis` tags in answers and on `#/system`): Measured, Calculated, Estimated, Projected, Recommended, and **Note** (`b-note`, solid muted border) for a line quoted from the factory notes, followed by who and when on its own line.
- Routing is by hash (`#/agent`, `#/tasks`, `#/overview`, …) in `app.js`, which imports one module per page.
- Each feature gets a class prefix: `agent-`/`agn-` for the Agent page, `fl-` for the floor plan, `rail` for navigation.
- **Building a Figma frame in code:**
  1. Reuse the existing classes and tokens.
  2. Put a new page's styles in its own `site/app/<page>.css`, linked from `app/index.html` after `system.css`.
  3. Never add a new generic component to a page file. Shared parts go in `system.css` and on `#/system`.

## 5. Styling approach

- Plain global CSS. There are no CSS Modules and no CSS-in-JS. The cascade is:
  `assay.css` → `site.css` (site) or `app.css` → `iso.css` → `system.css` → page CSS (app).
- Square corners (radius 0). Use 1px `--hairline` or `--rule-strong` borders for depth, not shadows.
- Responsive design:
  - mobile-first is not required, but every layout must work from 390px to 1440px;
  - main breakpoints are `720px` (the rail becomes a bottom tab bar, and `--gutter` and type shrink), `600px` and `900px`/`980px` for grids;
  - `@media (pointer: coarse)` raises control heights to 44px;
  - grids use `repeat(auto-fit, minmax(…, 1fr))`.
- Motion is for state changes only. Use the `--ctl-ms` and `--panel-ms` tokens. `prefers-reduced-motion` sets them to 0.
- Focus: `:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px }`.

## 6. Icons

- There is no icon font or sprite. Icons are **inline SVG on a 24×24 viewBox**, line style, drawn with `stroke: currentColor` and no fill, with `aria-hidden="true"`. They are written straight into the HTML or JS, as in the rail in `site/app/index.html`:

```html
<a href="#/tasks" data-tab="tasks"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">
  <rect x="5" y="4" width="14" height="17"/><path d="M9 2.5h6v3H9zM8 11l2 2 4-4M8 17h8"/></svg></span>Tasks</a>
```

- The `.ic` wrapper (`app.css` ~287) draws the square frame. The current item gets `--select`.
- Status uses CSS shapes, not icons: `.agn-shape`, `.as-status::before`.
- Brand marks are in `site/brand/` (`halberd-crest-brass.svg`, `halberd-crest-forge.svg`, `assay-hallmark-brass.svg`). Favicons and app icons are generated by `node tools/make-icons.cjs`. Don't edit the PNGs by hand.
- Naming: file names are kebab-case and describe the thing (`ur-arm.svg`, `halberd-crest-brass.svg`).
- **Importing a Figma icon:** export it as SVG on 24×24, strip fills and colours so it uses `currentColor`, and inline it.

## 7. Assets

- Photos are in `site/img/photo/`. Each comes at full size plus `-960.jpg`, and credits are in `credits.js`. Pages use placeholders that the build fills:

```html
<img data-photo="weld-hall" class="…">   <p class="pcredit" data-photo="weld-hall"></p>
```

  New photos go through `tools/make-photos.py` (`tools/photos.json`), which writes the sizes and the credit.
- Drawings: `site/img/drawn/*.svg`, preloaded where they are the hero. Isometric figures are drawn in JS with `app/vendor/iso-kit.js` (`figures.js`, `machine-art.js`, `ur-arm.js`).
- Share cards, screens and type drawings are generated by `tools/make-share-cards.cjs`, `make-screens.cjs` and `make-type-drawings.py`.
- Lazy loading uses `loading="lazy"` below the fold. There is no CDN and no image pipeline beyond these scripts. GitHub Pages serves everything, and the only external host is Google Fonts.
- Figma assets: download them into the right `site/img/` folder. Never hot-link Figma asset URLs.

## 8. Content and visual rules (always apply)

- Charcoal `#1b1d20` ground, `#25282c` surface, brass `#f9a800` accent, Grenze headings, Barlow body, square edges.
- No all-caps eyebrows, no middle dots as separators, no `→` on buttons, and no numbered markers unless the content really is a sequence.
- Never invent numbers. Demo data is labelled "Simulated".
- Don't claim Halberd monitors humanoids or AMRs today; say "support in development". Real maker names need a no-affiliation note.
- The app should feel positive and "required": output, money, wins and jobs to do, not just alarms.
- Show a mock-up (`docs/platform/NN-mock-*.html`) before any larger restyle.

## 9. Figma round trip

- **Code to Figma:** `docs/platform/figma/capture.cjs` (Agent flow) and `capture-home.cjs` (home flow) capture live pages with Playwright. `inline.js` turns them into self-contained HTML for `html_to_figma`. See `README.md` in this folder.
- **Figma to code:** use the Figma node as a reference and rebuild it with the tokens and classes above. Don't paste Figma's absolute positions or raw hex values.
- **Check the result:** screenshot at 1440 and 390 in both themes, using Playwright with `NODE_PATH=/opt/node-tools/node_modules`.

## Known inconsistencies

- `assay.css` sets `--focus` to brass and says brass is for verification. `system.css` overrides `--focus` with ink in the app, so the app follows the system.css rule.
- The website (`site.css`) uses uppercase Barlow Condensed buttons. The app uses sentence-case Barlow. Keep each surface consistent with itself.
- `agent.css` uses `border-radius: 2px` on its input. Everywhere else the radius is 0.
