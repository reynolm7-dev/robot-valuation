# The factory floor's pictures

The floor on Overview and Map is made of pictures modelled and rendered from code. How to make them:
`tools/floor-art/README.md`. The code that places them: `monitor/stations.mjs`, `monitor/layout.mjs`,
`site/app/floor-view.js`, `site/app/plan-view.js`.

- `site/app/floor-art.js` and `floor-top.js` are written by `pack.py`. Don't edit them by hand.
- A machine's picture is chosen by its name (`pictureOf`), so renaming equipment in a demo can change its picture.
- The founder rejected flat line drawings and drawn boxes on the map ("it is terrible"). New equipment gets a model of
  its own, looked at zoomed in, never a generic shape.
- Clearing a mesh's materials in Blender also forgets which face had which: `_fill()` in `simready.py` puts it back.
- Stray shadow pixels make a cut-out far too large. `tidy()` in `pack.py` drops them.
- Give `render.py` whole paths for its output folder.
- NVIDIA's SimReady models are CC BY 4.0: the credit stays under the floor. Skip any with a maker's logo or words.
- `floor-view.js` and `plan-view.js` run in Node tests too, so they may only import `floor-art.js`, `floor-top.js` and
  `marks.js`, which import nothing.
