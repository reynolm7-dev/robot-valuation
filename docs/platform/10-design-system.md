# 10. Design system

December 2026, Phase 2. This puts the approved UI audit (`09-ui-audit.md`, sections C and D) into the app. The system
lives in the code and is shown live in the app at `#/system`; this file explains it.

> **Since 22 December 2026 the last section is the one that holds: [One stylesheet, one look](#one-stylesheet-one-look-22-december-2026).**
> The sections before it are the history of how the look got there. The files they name (`system.css`, `iso.css`,
> `agent.css`, `venetian.css`, `tempera.css`, `look.js`) are gone; their rules are in `site/app/app.css`.
> The short version for building a page is [figma/design-system-rules.md](figma/design-system-rules.md).

- **One file of tokens and shared components:** `site/app/system.css`, loaded after `app.css` and `iso.css`.
- **Page layouts and page-only parts** stay in `site/app/app.css`.
- **Brand surfaces and fonts** stay in `site/brand/assay.css`, shared with the public website.
- **The reference page:** `site/app/system-page.js`, at `#/system`. It is linked from Settings and from Jump to. It
  renders every token and component with the same CSS and helpers the pages use, so it cannot drift from them. Its
  values are labelled as examples.

## Before and after

![Overview, before and after](img/10/ba-overview.jpg)
![Fleet, before and after](img/10/ba-fleet.jpg)
![An asset page, before and after](img/10/ba-fleet-H-014.jpg)
![Financials, before and after](img/10/ba-financials.jpg)
![Tasks, before and after](img/10/ba-tasks.jpg)
![Overview on a phone, before and after](img/10/ba-overview-390.jpg)

What changed on screen:
- Rail groups and a breadcrumb.
- Brass only on the logo, the primary action and the rail's "you are here" bar.
- Series and selection in ink.
- One shape per status, in every table.
- Sentence case throughout.
- One type scale.

Same data, same pages, same routes.

## 1. Colour

The rule is option B from the audit:
- **Brass:** the brand and the primary action, nothing else.
- **Ink:** selection, focus and "current".
- **Status colours:** only ever state, always with a shape and a word.
- **Charts:** ink, steel and blue, never brass.

The rail's "you are here" bar is the one other place brass appears.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--ground` | #1b1d20 | #e6e7e5 | page (L0) |
| `--surface` | #25282c | #ffffff | panels, tables, tiles (L1) |
| `--surface-raised` | #2e3237 | #f4f4f2 | table heads, menus, dialogs, tooltips (L2) |
| `--surface-sunken` | #141618 | #d9dad7 | inputs, the rail |
| `--hairline` | #3b3f45 | #c4c6c3 | row and cell dividers |
| `--rule-strong` | #6f747b | #74777b | panel frames, totals |
| `--ink` | #f2f2ef | #000000 | text; also `--select` and `--focus` |
| `--ink-muted` | #aab0b6 | #4f5256 | captions, units, labels |
| `--accent` | #f9a800 | #6b4e14 | brand mark, primary action |
| `--st-ok` | #5fbf8a | #1a6b40 | healthy, operational, completed |
| `--st-watch` | #f2b233 | #8a5d00 | warning, attention |
| `--st-act` | #ff6b4a | #b4321a | critical, fault, unsafe |
| `--st-info` | #4d9bff | #1f5fbf | informational, charging, suggestions |
| `--st-off` | #98a4b0 | #4a5866 | inactive, offline, no data, learning, pending |
| `--series-1..3` | #dfe3e6, #8b98a5, blue | #1d2125, #5d6b78, blue | chart series in that order |

Other role tokens:
- `--select-wash`: selected rows and pressed toggles.
- `--info` and `--seq`: suggestions and one-hue ramps.
- `--arc`: the weld arc in the machine drawings, a physical colour.

**Contrast, checked with the WCAG formula:**
- Every text token is at least 4.5:1 on ground, surface and raised, in both themes.
- Two tokens were raised to pass:
  - light OK, #1f7a4a to #1a6b40;
  - dark inactive, #8b98a5 to #98a4b0.
- Frames (`--rule-strong`) are at least 3:1 on the surface.

**Light theme:** the accent is darker than in the audit table (#6b4e14 rather than #8a5d00). #8a5d00 is exactly the light Watch colour.

**How the brass was split.** The 141 brass uses in `app.css` and `iso.css` were reassigned by role:

| Role | Token |
|---|---|
| Watch status | `--sig-watch` |
| Selection, current, focus | `--select` |
| Chart series | `--series-1` |
| One-hue ramp (the map lens) | `--seq` |
| Good news (wins, "fixed", on time) | `--sig-ok` |
| Suggestions, insights, comments, the "projected" badge | `--info` |
| Brand and primary action | `--accent` |

## 2. Type

**Faces**
- Grenze for page, panel and metric titles.
- Barlow for text, data and controls.
- IBM Plex Mono for codes and raw values.

**Scale**

Before, the app used 28 font sizes; there are now 9 tokens.

| Token | Size | Use |
|---|---|---|
| `--fs-display` | 44 (32 on a phone) | page title |
| `--fs-metric` | 32 (28 on a phone) | KPI value |
| `--fs-metric-s` | 28 | metric value in tight places |
| `--fs-h2` | 22 | panel and section title |
| `--fs-lead` | 17 | card title, a page's purpose line |
| `--fs-body` | 15 | text, controls |
| `--fs-table` | 14 | table cells, dense lists |
| `--fs-small` | 13 | captions, secondary table text |
| `--fs-micro` | 12 | badges, axis labels (the minimum) |

**Rules**
- Line height is 1.45 for text and 1.15 for display.
- Tables, metrics, deltas and times use tabular figures.
- Sentence case everywhere: the 13 all-caps label styles were removed. The TV view keeps capitals for distance reading.

## 3. Space and layout

**Spacing**
- A 4 px base: `--space-1..18` = 4, 8, 12, 16, 24, 32, 48, 72, plus `--space-5` = 20.
- Panels pad 16 px.
- Table cells are 8 × 10 px, or 5 × 8 px with `.dense`.

**Layout**
- Gutters are 24 px, or 16 px on a phone.
- Content is capped at 1600 px.

**Sizes**
- Header: 60 px.
- Rail: 88 px.
- Outliner: 264 px.
- Controls: 40 px, or 44 px on touch.

**Layers**
- Sticky 5, rail 20, tooltip 30, sheet 40, dialog 70, bar 80, toast 90.

## 4. Shell and navigation

**Rail** (since 17 Dec 2026, from mock-up `20-mock-short-menu.html`)
- Five entries: Agent (Agent, Intelligence), Tasks, Factory (Overview, Map, Fleet, Production), Records (Maintenance,
  Safety, Financials, Reports) and Settings (Connections, Routines, Settings).
- The pages inside an entry show as tabs (`.sectabs`) under the breadcrumb; `RAIL_GROUPS` in `site/app/app.js` lists them.
- With the earlier menu only (`HALBERD_WORKSPACES=0`): Overview, Fleet and Production carry one row of links under the breadcrumb (`.lensrow`), the same on all three; on Overview they are buttons that change the floor. The nine Records pages, Maintenance, Safety and Financials among them, carry the Records bar instead. `tools/checks/old-rows.cjs` compares them. With the four workspaces, a page's neighbours are in the menu of its workspace.
- On a phone the bottom bar shows all five entries; there is no More sheet any more.

**Breadcrumb on every page**
- The form is site › section › record, for example "Mixed-fleet plant › Fleet › H-014".
- It replaces the old single back link.
- It is built in `page()` (`site/app/app.js`) from the site name, the rail section and the page title, so every page has it without changes to the pages.

**Focus**
- A route change moves focus to the page's `h1`, so keyboard and screen-reader users start at the top.
- Once the user acts on the page, later redraws leave focus alone.
- A skip link ("Skip to the page") is the first tab stop.

**Header**
- Logo, Jump to, site or demo switch, account and theme.
- Switching site keeps the current page.
- The factory and period scope sits in the breadcrumb and each page's purpose line. See Known limits for the global period control.

## 5. Components

All of these are in `system.css` and shown at `#/system`.

| Component | Classes | Notes |
|---|---|---|
| Button | plain `button`, `.btn`; `.secondary`, `.quiet`, `.danger`, `.small` | primary is brass fill; disabled keeps its label; `aria-busy="true"` shows a spinner |
| Icon button | `.iconbtn` with `aria-label` and `data-tip` | square; the tooltip shows on hover and keyboard focus, never `title` |
| Page and detail tabs | `.subnav`, `.rtabs`, `.vptabs` | one underline style, ink underline on the current tab; `.vptabs` is the compact one for side panels |
| Segmented control | `.ktab`, `.viewtog`, `.lenses`, `.whybtns`, `.viewtabs`, `.seg` | one boxed style; pressed is an ink wash with an ink rule |
| Panel | `.fpanel`, `.vpanel`, `.win`, `.mpanel` | L1 with the double rule; one style replaces four |
| Metric | `kpi()` in `command.js` | label, value, status word with shape, then a one-line note; rows fill their width whatever the count |
| Table | `table`, `.tablewrap`; `.dense`, `.sticky` | raised head, hairline rows, numbers right-aligned, totals in `tfoot` |
| Status | `sigIcon()` and `H.mark()`, `.status`, `.lvl`, `.stdot` | see below |
| Data basis | `.basis.b-measured`, `b-calculated`, `b-estimated`, `b-projected`, `b-rec` | solid, dotted, dashed, dashed blue, solid ink |
| Banner | `.banner.info`, `.watch`, `.act`, `.ok` | inline, inside the panel it concerns |
| Dialog and sheet | `dialog`, `.railsheet` | L2 with the double rule, a short fade-in, Esc closes |
| Tooltip | `.tip`, `.tipx`, `.iconbtn[data-tip]` | L2 with a 1 px rule |
| Toast | `.toast` | L2 |
| Empty state | `.empty` | inside the frame of its pattern: a fact, then the next action |
| Loading | `.skel`, `loadingHtml()` in `app.js` | a frame-shaped placeholder, named for screen readers; no shimmer under reduced motion |
| Fields | `input`, `select`, `textarea`, `.hint`, `.chk` | ink ring on focus, a clear invalid state |
| Breadcrumb | `.crumbs` | built by `page()` |

**Status shapes: one set.**
- Before, the two icon sets disagreed. `sigIcon` drew a circle for OK and a square for Act now, while the approved `mark` drew a square for OK and an octagon for Act now.
- Both now use the approved shapes:
  - square OK;
  - triangle Watch;
  - octagon with a bar for Act now;
  - diamond for informational (Charging);
  - open circle for inactive.
- Table status dots take the same shapes.
- Charging is now informational blue, not Watch.

## 6. Charts and tables

**Charts**
- The shared line chart (`charts.js`) and every hand-drawn SVG chart use `--series-1..3` and a dashed muted target.
- Each chart has a title that asks its question, units on the axis, a legend for two or more series, a tooltip on every point and a table behind it.
- The last partial period is dashed and marked "so far" (Phase 2 batch 1).

**Tables**
- The identity column comes first, then status with its reason, then numbers right-aligned with the unit in the head.
- Rows have one hover wash.
- `.sticky` keeps the head in view inside a scrolling wrapper.

## 7. Responsive

Checked at 1440, 1280, 768 and 390 px on every module, the asset page and `#/system`. No page scrolls sideways.

| Width | Behaviour |
|---|---|
| 1440 and 1280 | rail with labels and groups; metric rows fill the width |
| 768 | the same rail; panels stack |
| 390 | bottom bar with the five entries; metrics 2 by 2; tabs scroll sideways; the type scale steps down |

## 8. Accessibility

**Already in place**
- Status always has a shape, a word and a colour.
- Every icon button has a name.
- Charts have tables behind them.

**New in this phase**
- A skip link.
- Focus moves to the title on a route change.
- Labelled rail groups.
- A breadcrumb in a labelled `nav`.
- AA contrast on every text token.
- An ink focus ring on every control.
- Loading states named with `role="status"`.
- Reduced motion turns off the spinner, the shimmer and the dialog fade.

## 9. Files

- **New:**
  - `site/app/system.css`;
  - `site/app/system-page.js`;
  - this file;
  - `docs/platform/img/10/`.
- **Changed:**
  - `site/app/app.css`: brass split by role, type tokens, all-caps removed, duplicated tab and control rules removed, the control kit moved out;
  - `site/app/iso.css`: role tokens;
  - `site/app/index.html`: stylesheet, five-entry rail, skip link;
  - `site/app/app.js`: breadcrumb, focus, loading state, `#/system` route, Jump to and Settings links, skip link;
  - `site/app/command.js`: one set of status shapes, Charging as informational.
- **Removed:** `site/brand/halberd.css`, an unused second token set.

No calculations, data or routes were changed.

## 10. Known limits and Phase 3

**Known limits**
- **No global period control yet.** Every module works out its own 7 days. A shared period would change the
  calculations, which this phase was told not to touch, so it waits for Phase 3 with the metric registry
  (`monitor/metrics.mjs`).
- **No organisation level.** The data has one site per view; the switcher covers sites.
- **Some older pages keep their own layout classes.** These are Robots, Line, Reports, Money, TV and Handover. They
  inherit the tokens, type, buttons, tabs and status shapes, but not the panel layouts.
- **Some metrics still explain themselves in a `title` attribute.** The audit asks for a real tooltip.
- **One address per asset** (`#/asset/<id>/<tab>`) is not in place yet. The breadcrumb hides the difference.

**Phase 3**
- The single asset page from the approved mock-up (`09-mock-asset.html`).
- The global period and comparison control.
- One asset address.
- Tooltips in place of `title`.
- Folding the older pages' layouts into the shared panels.

## Venetian stone (redesign phase 3, 20 December 2026)

The redesign's design system is built as a preview beside the current one. Nothing changes for anyone who has not
turned it on.

- **Tokens and components:** `site/app/venetian.css`, loaded last. Every rule is scoped to `[data-look="venetian"]`,
  so the file does nothing until that attribute is set. It maps the old token names (`--ground`, `--brass`, `--sig-*`,
  `--map-*`, `--font-head` and so on) to the new palette, so every existing page takes the look without page changes.
- **Turning it on:** `site/app/look.js` reads `?look=venetian` or `?look=off`, remembers the choice on the device and
  loads the two fonts (Cormorant Garamond and Source Sans 3, variable, from Google Fonts) only when the look is on.
  In the look, light is the default and `data-theme="vault"` is night.
- **The reference page:** `#/system` always renders in the new look and documents it: rules, colour (light and night),
  type, the halberd mark, space and motion, provenance labels, the figure strip, the needs-attention list with its side
  panel, the open table, charts, controls and status. A button on the page turns the preview on or off for the app.
- **New components:** `.v-sec` (section header), `.v-figures` (figure strip), `.prov` (observed, simulated,
  predicted, suggestion), `.v-todo` (needs attention), `.v-side` (the side panel), `.v-record`, `.v-table`, `.v-bar`
  and `.v-mark`. The mark is also `site/brand/halberd-mark.svg`.
- **What it changes on existing components:** panels lose their frames (a title, a rule and space instead), the KPI and
  metric strips become figure strips, tables lose their frame and column lines, issue lists become open rows,
  buttons turn Venetian blue with a 4 px radius, and the rail, header and outliner sit on the page.
- **Known gaps for phase 4:** the Agent page keeps its own note palette (`agent.css`), charts still scale their
  labels with their width, and the header still uses the Grenze Gotisch wordmark.
- **Checks:** every text colour passes WCAG AA on ground, surface and sunken in both themes; `npm test` and
  `npm run check:site` pass with the current default look.

## Venetian stone becomes the default (redesign phase 4, 20 December 2026)

- **Default look.** `site/app/look.js` sets `data-look="venetian"` on the app unless the device chose the classic look (`?look=classic`, or the button on `#/system`; stored as `halberd-look`). Light is the default; Dark sets `data-theme="vault"`. The favicon is the same mark on every page since 21 December 2026.
- **Header lockup.** The halberd mark with "Halberd" in Cormorant and "Factory" below it replaces the plate in the app header.
- **Expandable sidebar.** At 1280 px and wider the rail opens into a 224 px sidebar: the five groups with labels, a chevron on each group that shows its pages, the current page marked with a blue bar. "Fold the menu" folds it back to icons (stored as `halberd-nav`). Narrower screens keep the icon rail and the phone bar; the section tabs show only when the sidebar does not.
- **Agent page.** Brass became the accent; the factory notes sit on stone with no paper edge.
- **Fewer boxes.** Insight entries, report and routine starters are open rows on a hairline with a thin status rule. The measured, calculated, estimated and projected tags became marks (a filled dot, dotted, dashed, blue) instead of outlined boxes. Help buttons are small circles.
- **Still to do (phase 5 and 6).** The shared state store, the simulator whose controls change figures across pages, provenance on every figure, the context side panel on all pages, and the printable pages and other HTML pages in the new look.

## Uccello tempera: the factory is the interface (redesign F1 to F8, December 2026)

The current system. Plan and decisions: [25-design-direction.md](25-design-direction.md) and [26-implementation-plan.md](26-implementation-plan.md). The reference page is `#/system`.

- **Palette.** `site/app/tempera.css`, loaded last, over the Venetian components. `look.js` sets `data-palette="tempera"` by default. Parchment ground (`--ground` #f4ecdb), iron-gall ink, lapis (`--accent` #2b4590) for anything you can act on, terre verte for suggestions and gains, and vermilion (`--st-act`) kept for faults and act now alone. Overrides use `[data-palette="tempera"] .x`, so they win over `venetian.css` without `!important`.
- **The floor.** `site/app/floor-view.js` draws the site as an isometric floor in Uccello's manner: ruled areas, solid robots and machines, and a mark only where a person is needed. Each robot is a focusable button whose name, kind, status and issue are read out together.
- **Marks.** Three shapes, each with an ink edge, so none relies on colour: act now is a vermilion diamond, watch a terracotta triangle, worth a look a gold ring (`MARKS` in `floor-view.js`, `mkSvg` in `command.js`). Intelligence findings carry the same mark and a link to the robot on the floor.
- **Reading conventions.** Measured facts are plain type. Inferred and predicted content is italic with its basis. Simulated content has a dashed mark (`.prov.simulated`).
- **Home.** A horizon bar with the lenses (Overview, Fleet, Production, Maintenance, Safety, Financials), one quiet line of 4 to 6 key figures, the floor with Needs you beside it, and the last 24 hours. Choosing a robot opens its card on the floor; Why opens the panel beside it.
- **Phones (F8).** Below 720 px, Needs you comes first and the floor below it, and the card opens as a sheet above the tab bar, with a 44 px close button. The header keeps to one line: Jump to stays on the page as Ask or jump, and planning is not offered.
- **Planning (F6) and Factory Workspace (F7).** In plan mode the painting becomes a drawing: area widths, robots you can drag to propose a move. Factory Workspace draws the planned line as stations on a lapis-ruled sheet, with the slowest step ringed in gold.
- **Checks (F8).** A text contrast sweep of 16 routes in light and dark (WCAG AA, with opacity and layered backgrounds resolved) found and fixed four failures. A scripted keyboard walk reaches every control, with a visible focus ring, and opens and closes the card from the floor. `tools/checks/budgets.cjs` runs in `npm run check:site` and measures doc 24's budgets on the demo overview on a throttled phone. Layout shift, interaction, floor selection and frame time are within budget. Start-up JavaScript, request count, CSS and the largest paint are not: the app loads about 80 unbundled modules. The check fails if any of them gets worse than the F8 baseline, and the way to the budget is in doc 26.
- **Still kept on purpose.** The Venetian stone palette (`?look=stone`) and the classic look (`?look=classic`) remain as device choices until the founder decides to retire them. The Robots and Line pages keep their 3D view and line what-if tools.

## One stylesheet, one look (22 December 2026)

- **One file.** `site/app/app.css` holds every rule for the app, over the brand sheet `site/brand/assay.css`. It replaces six sheets that corrected each other. It runs in one order: tokens, base, frame, sign-in, controls, statuses, shared parts, charts, drawings, then one part per page. A rule belongs with the part it styles, once.
- **One look, light and dark.** The classic and stone looks, their switch (`look.js`, `?look=`) and the button on `#/system` are retired. Light parchment is the default; Dark is `data-theme="vault"`.
- **One set of marks.** `site/app/marks.js`: square OK, triangle Watch, octagon Act now, and quieter ones for information, no data, learning and to do. The floor's marks are the same shapes, larger and with an ink edge. What a robot is doing is a coloured dot and a word, kept apart from its health.
- **One of each control.** Buttons (solid, outlined, text), one switch (`.seg`) for every choice of view or filter, underlined tabs for pages.
- **One figure row.** `kpi()` and `kpis()` in `site/app/kpi.js`: the number, its label, then its state or a line of context. How a figure is worked out sits behind the (i).
- **One table.** Hairlines, figures on the right. On a phone a table marked `stack-sm` reads as a list: the first cell heads the row and every other cell stands beside its own heading. `headTables()` in `app.js` writes those headings from the table's head, for rows that arrive later too.
- **The floor is made of pictures.** Machines, robots and the hall are modelled and rendered from code in `tools/floor-art/`, painted for the live floor and in line for planning. The Map page has the plan from straight above as well (`site/app/plan-view.js`).
- **George.** Halberd's assistant stands at the foot of the menu: a robot arm with a camera for an eye and a shield, in a stone niche, modelled with the same tools. Pressing George opens a panel on any page to ask a question; on a phone George is the first button of the bar. It wakes when pointed at, and stands still where the visitor asks for less motion.
- **Still on their own styles:** printed reports and the standalone robot report, the TV board's capitals, and most charts, whose labels shrink with the chart on a phone.
