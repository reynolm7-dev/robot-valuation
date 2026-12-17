# Agent flow in Figma

The Figma board "Halberd Agent flow" shows the Agent page as eight screens from the demo factory (simulated data):

1. The morning note
2. Ask a question
3. Approve a job
4. The task in Tasks
5. Branch: keep as investigation
6. Fallback: agent paused
7. Phone: Agent
8. Phone: Tasks

The screens are editable Figma layers, not screenshots. They were made from the running app like this:

1. Build and serve the site: `node tools/build-site.mjs`, then `cd dist && python3 -m http.server 8765`.
2. Run `NODE_PATH=/opt/node-tools/node_modules node docs/platform/figma/capture.cjs <out-dir>`. It walks each state in Playwright. `inline.js` copies every element's computed style inline, so the page works without the app's CSS or scripts. It writes `figboard.html`, with one `.flow-frame` per state.
3. Send `figboard.html` to Figma's `html_to_figma` tool with the selector `.flow-frame`. Then place the frames into the board's section.

Gotchas:
- A `<div>` inside a `<p>` closes the paragraph when the HTML is parsed. So paragraphs and table parts are written out as divs.
- Hidden editors (closed owner and due date fields) need `checkVisibility()`. Wrappers with `display: contents` fail that check, so they are kept.
- The select arrow is a CSS gradient that Figma draws as a grey wedge. It is replaced with a small SVG caret.
- Fixed bars at the bottom of the screen, like the phone tab bar, are pinned to the bottom of the full-height frame.

# Home page flow in Figma

The same Figma file has a second page, "Home page flow", built the same way by `capture-home.cjs`:

1. The home page (laptop)
2. Try the demo factory (the demo's Overview)
3. The Agent page in the demo
4. Branch: a sample weekly report
5. Phone: home
6. Phone: demo
7. Proposal: home page redesign (`docs/platform/18-mock-site.html`; built into the site on 17 Dec 2026, so the board shows the old live home page beside it)
8. Proposal: phone

To remake it:

1. Serve the built site on port 8765 (as above) and the repo root on port 8766: `python3 -m http.server 8766` from the repo root.
2. Run `NODE_PATH=/opt/node-tools/node_modules node docs/platform/figma/capture-home.cjs <out-dir>`. It writes `homeboard.html`.
3. Send it to `html_to_figma` with the selector `.flow-frame`.

More gotchas:
- The capture runs with reduced motion, so the home page figures and the crest show their finished state.
- Lazy images are forced to load first. A hidden image, such as the light-theme picture, never loads, so the wait times out after 5 seconds.
- `::before` and `::after` with a CSS mask (the crest, the section arrows) are turned into inline SVGs. Otherwise Figma draws them as solid blocks.
- Single-line labels get `white-space: nowrap`, because Figma's text widths differ slightly and the words would wrap.

## Design items and the short-menu desktop demo (not built yet)

`design-items.figma.js` is a `use_figma` script. It adds a "Design items" page with a colour variable collection (Charcoal and Porcelain modes) and these components: rail icons, Menu item, Button, Status, Figure tile and Task row. On 17 Dec 2026 the Figma Starter plan's MCP call limit refused it, so nothing was created. Run it once the limit resets, or on a paid seat.

Then build a 1440×900 "Desktop demo, short menu" frame from those components. Until then, the HTML mock-up is `docs/platform/20-mock-short-menu.html` (screenshot `20-mock-short-menu-1440.png`; add `?p=agent`, `tasks`, `records` or `settings` to open another entry). The left menu drops from 14 entries to 5:

| New entry | Holds today's pages |
|---|---|
| Agent | Agent, Intelligence |
| Tasks | Tasks |
| Factory | Overview, Map, Fleet, Production |
| Records | Maintenance, Safety, Financials, Reports |
| Settings | Connections, Routines, Settings |

Each merged page becomes a tab at the top of its entry, so nothing is lost. The figures are the demo factory's, labelled "Simulated".
