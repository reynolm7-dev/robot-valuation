# SimReady line drawings

Turns NVIDIA SimReady 3D models (https://huggingface.co/datasets/nvidia/simready-assets, CC BY 4.0) into lapis line drawings in the brand kit's isometric style. Output: `site/img/drawn/floor-simready.svg` (home page, Try it on one robot) and `site/img/drawn/rack-simready.svg` (app, Parts and quality). Every use carries the credit line "Drawn from NVIDIA SimReady Assets, CC BY 4.0, redrawn as line art."

Authoring only; nothing here runs on the site. Needs `usd-core` and `numpy` (pip, in a throwaway venv) and `three@0.170.0` (npm, next to `trace.html`), plus Playwright.

1. `python dl.py <asset> ...` downloads each asset's USD files into `raw/` (skips files over 60 MB).
2. `python export.py <asset> ...` writes `<asset>.json`: every visible mesh as world-space triangles, Y up, metres.
3. Serve the folder holding `tracer/trace.html` and the JSON files on port 8770, then `node scene.cjs out.svg "$(cat floor.json)"`.

`trace.html` draws creases (over `crease` degrees), silhouettes and open edges from an isometric camera, removes hidden lines against a depth buffer, joins and simplifies the runs (`minLen`, `tol`) and returns SVG paths: fine lines for creases, bold for outlines. In a scene, `s` is metres along screen-right, `d` toward the viewer, `x`/`z` world offsets, `lift` height above the floor, `turn` degrees about the vertical.

Skip assets with maker logos or readable brand text: CC BY does not license trademarks.

## On the factory floor (the map)

`art.cjs` traces three models for the app's floor view (home floor and Map page), in umber line with a filled silhouette so they sit with the drawn robots:

| Key | SimReady model | Used for |
|---|---|---|
| conveyor | warehouse_conveyorBelt_a05 | machines of kind conveyor |
| welder | powerTool_welding_station_a01 | machines of kind welder |
| rack | rack_large_empty_a01 | the racks in a store, stock or warehouse area |

CNC machines and palletisers stay as drawn boxes: SimReady has no model that honestly matches them.

Run with the tracer server on 8770 (see trace.html): `node art.cjs <repo root>`. It writes the paths to `site/img/drawn/floor-art.svg` (one `<g id="fa-KEY">` each, fetched once and cached, so they stay out of the start-up JS) and each drawing's size, units per metre and footprint centre to `site/app/floor-art.js`. `site/app/floor-view.js` places them with `<use>` at the item's floor point, scaled by `ART_SCALE`. Colours come from CSS variables (`--fva`, `--fv-line`), which reach inside `<use>`. The floor shows the credit line under it whenever a drawing is on screen.
