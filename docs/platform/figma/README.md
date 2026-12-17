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
