# Design system rules for Figma work

Read this before turning a Figma design into code for Halberd, or before sending a page to Figma.
It sums up how the site and app are built today (22 December 2026). The approved brand kit is in `brand-check/halberd/`, and the app shows its own parts live at `#/system`.

## 1. Frameworks and build

- **No framework and no CSS tooling.** The site is plain HTML, CSS and native ES modules. There is no React, no Tailwind and no Sass.
- **Build:** `npm run build` (`tools/build-site.mjs`) turns `site/` into `dist/`. It puts each public page into the shared frame, works out the figures the pages show, copies the analysis engine from `monitor/*.mjs` to `dist/app/engine/`, bundles the app with esbuild, minifies the CSS and checks every link.
- **Preview:** `npm run dev` builds and serves the site at http://127.0.0.1:8130/. The demo factory is at `/app/?demo=1`, the mixed fleet at `/app/?demo=mixed`.
- **Deploy:** a push to `main` runs the tests and publishes `dist/` to GitHub Pages. `docs/`, `offer/`, `data/` and `tools/` never go out.

```
site/
  _layout.html, _site.json, _parts/   the public pages' frame, shared words and shared pieces (site/README.md)
  index.html, robots/, trial/, …      public pages: only their own content
  brand/assay.css, brand/fonts/       colours, type, spacing and our own font files (load first)
  assets/site.css, <page>.css         public pages' styles
  app/index.html                      the app's shell: header, menu, #page
  app/app.css                         the app's one stylesheet
  app/*.js                            one module per page or shared part
  img/                                drawn/, floor/, photo/, screens/, share/, still/, icons
```

## 2. Tokens

CSS custom properties, in two layers.

| Layer | File | Holds |
|---|---|---|
| Brand | `site/brand/assay.css` | Ground, surfaces, inks, rules, lapis, status colours, focus, the 4px space scale, corner sizes, the two fonts |
| App | the first part of `site/app/app.css` | What each colour is for in the app, the type scale, controls, layout, layers and motion |

Light is the default. Dark is the reader's choice: `data-theme="vault"` on `<html>`. `data-theme="porcelain"` keeps one element light inside a dark page. Every token has a value in both, so **never write a colour in a component**.

```css
/* site/brand/assay.css, light then dark */
--ground: #f4ecdb | #231c16;          --surface: #fbf7ee | #2f261e;      --surface-sunken: #ece0c5 | #1a1511;
--ink: #2f251e | #f4ecdb;             --ink-muted: #6a5b4b | #c9bba2;
--hairline: #ddd1b9 | #4a3d31;        --rule-strong: #b9aa8c | #7a6a56;
--brass: #2b4590 | #9db1e8;           /* lapis. The token kept its first name */
--verified: #55683f | #a9bd8a;        --watch: #8a5a12 | #e0b46a;        --flagged: #c0262d | #f0837f;
--space-1 … --space-18: 4, 8, 12, 16, 24, 32, 48, 72px;   --radius-sm: 4px;  --radius-md: 8px;

/* site/app/app.css */
--accent, --accent-hover, --on-accent, --accent-wash      /* lapis: links, buttons, focus, what is selected */
--st-ok, --st-watch, --st-act, --st-info, --st-off        /* status only, always with a shape and a word */
--data, --data-fill, --data-soft                          /* a chart's line, its bars, the period before */
--do-work, --do-idle, --do-charge, --do-blocked, --do-starved, --do-maint, --do-fault   /* what a robot was doing */
--fs-micro 12 · small 13 · table 14 · body 15 · lead 17 · h3 21 · h2 26 · metric-s 28 · metric 33 · display 41
--ctl-h: 40px (44 on touch);  --ctl-h-s: 32px (40);  --header-h: 60px;  --content-max: 1600px;  --gutter: 24px
--ctl-ms, --panel-ms, --ease                              /* motion; 0 when the reader asks for less of it */
```

**Colour rules.** Parchment is the ground. Lapis is for what you can act on, under a tenth of any page and never a ground. Vermilion is for faults and Act now, and nothing else. Ochre is Watch. A plain chart is lapis on parchment, never a status colour.

**From Figma to tokens.** Match a colour by its job, not by its hex. A Figma value with no token is a question for the user, not a new hex.

## 3. Type

| Role | Font | Token |
|---|---|---|
| Headings, large figures | Cormorant Garamond 600 | `--font-display` |
| Everything else | Source Sans 3, 400 to 700 | `--font-sans` |
| Code a person copies | the system's monospace | `--font-code` |

- Both fonts are served from `site/brand/fonts/`. Pages fetch nothing from Google. (Printed reports and the live 3D line on the Robots page still do, until they move over.)
- Nothing under 12px. Figures in tables line up (`tabular-nums`), and all figures are lining figures.
- The files hold Latin letters only and no non-breaking hyphen: write `<span class="nb">e-Series</span>`.

## 4. Components

Components are CSS classes plus HTML strings built in JS. Look at `#/system` first: it is built from the same functions the pages use.

| Part | Where | Notes |
|---|---|---|
| Button | `button`, `.btn`; `.secondary`, `.quiet`, `.linkbtn`, `.danger`, `.small` | Plain is solid lapis, `.secondary` is outlined, `.quiet` and `.linkbtn` are text. Every new button needs a class |
| Switch | `.seg` | One look for every choice of view, period or filter: `aria-pressed` or `aria-checked` on the chosen button |
| Page tabs | `.subnav` | Underlined, the current one in lapis (`aria-current="page"`) |
| Figure row | `kpi()`, `kpis()` in `kpi.js` | The number, its label under it, then its state or one line. How it is worked out sits behind the (i) |
| Status mark | `mark(level)` in `marks.js` | Square OK, triangle Watch, octagon Act now, diamond information, circle no data, dashed square still learning. Always with its word (`.lvl`) |
| What it is doing | `doing(status)` in `marks.js` | A coloured dot and a word. It isn't health |
| Table | `table` in `.tablewrap`; `.stack-sm` | Hairlines, figures on the right. On a phone `.stack-sm` reads as a list, and each cell gets its heading by itself |
| Tooltip | `data-tip` | Shown on hover and on focus by `tip.js`. Never `title` |
| Dialog, empty and loading states, notes | `app.css`, "Shared parts" and "Statuses, tags and notes" | One quiet note box for every message |
| The floor | `floorView()` in `floor-view.js`, `planView()` in `plan-view.js` | Pictures from `tools/floor-art/` |

Pages are modules that return template strings, and escape all data with `esc()`:

```js
import { mark } from './marks.js';
const row = r => `<li>${mark(r.level)}<span><b>${esc(r.name)}</b><span class="small muted">${esc(r.note)}</span></span></li>`;
```

Routes are hashes (`#/agent`, `#/tasks`, `#/overview`) in `app.js`. Pages load when they are first opened.

**Building a Figma frame in code**
1. Use the parts and tokens above.
2. Put a page's own rules in its part of `app.css`. The order is written at the top of the file: a rule belongs with the part it styles, once.
3. A part used on two pages goes under "Shared parts" and on `#/system`.

## 5. Layout

- Few boxes: sections are set apart by space and a hairline under the heading. Corners are 4px on controls and 8px at most. Shadows only on what floats.
- Every layout works from 390 to 1440px. Under 720px the menu becomes a bar at the bottom of the screen, at 721 to 1000px the side menu is narrow, with each icon over its word.
- `(pointer: coarse)` raises controls to 44px.
- Focus is a 2px lapis ring, always visible.
- Every page runs from a summary, to the analysis, to the records behind it.

## 6. Icons and images

- Icons are inline SVG on a 24×24 viewBox, drawn in line with `stroke: currentColor`, `aria-hidden="true"`. There is no icon font. The side menu's icons are the one sprite, `site/app/menu.svg`. To bring one in from Figma: export it on 24×24, strip its colours and paste it in.
- Status uses `mark()`, not icons.
- The brand's mark and wordmark are in `site/brand/`. Favicons and app icons come from `node tools/make-icons.cjs`; don't edit the PNGs.
- The floor's pictures and George, the assistant at the foot of the menu, come from `tools/floor-art/`, the lapis line drawings in `site/img/drawn/` from `tools/make-plate.mjs` and `tools/simready/`.
- The app and the public pages use pictures and drawings made in code, and two paintings made with AI that say so. The older photographs in `site/img/photo/` are not in use.
- Download Figma assets into the right `site/img/` folder. Never link to them.

## 7. Content and visual rules (always apply)

- Sentence case. No all-caps labels, no middle dots between words, no arrows on buttons, no numbered markers unless the content is a sequence.
- Never invent numbers. Demo data is labelled as simulated.
- Don't claim Halberd monitors humanoids or mobile robots today; say "support in development". Real maker names need a no-affiliation note.
- Lead with output, money, wins and jobs to do, not with alarms.
- Show a mock-up before any larger restyle.

## 8. Figma round trip

- **Code to Figma:** `docs/platform/figma/capture.cjs` (Agent flow) and `capture-home.cjs` (home flow) capture pages with Playwright, and `inline.js` turns them into self-contained HTML for `html_to_figma`. See `README.md` in this folder.
- **Figma to code:** rebuild the node with the parts and tokens above. Don't paste Figma's positions or hex values.
- **Check the result:** screenshots at 1440 and 390 in both themes, then `npm run check:site`.

## Known inconsistencies

- Printed reports (handover, monthly summary, trial scorecard, service record), the standalone robot report and the live 3D line (`app/factory.html`) keep their own styles and Google Fonts.
- The TV board still writes its statuses in capitals.
- Most chart labels shrink with the chart on a phone.
