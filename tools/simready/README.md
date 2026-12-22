# SimReady line drawings

Turns NVIDIA SimReady 3D models (https://huggingface.co/datasets/nvidia/simready-assets, CC BY 4.0) into lapis line drawings in the brand kit's isometric style. Output: `site/img/drawn/floor-simready.svg` (home page, Try it on one robot) and `site/img/drawn/rack-simready.svg` (app, Parts and quality). Every use carries the credit line "Drawn from NVIDIA SimReady Assets, CC BY 4.0, redrawn as line art."

Authoring only; nothing here runs on the site. Needs `usd-core` and `numpy` (pip, in a throwaway venv) and `three@0.170.0` (npm, next to `trace.html`), plus Playwright.

1. `python dl.py <asset> ...` downloads each asset's USD files into `raw/` (skips files over 60 MB).
2. `python export.py <asset> ...` writes `<asset>.json`: every visible mesh as world-space triangles, Y up, metres.
3. Serve the folder holding `tracer/trace.html` and the JSON files on port 8770, then `node scene.cjs out.svg "$(cat floor.json)"`.

`trace.html` draws creases (over `crease` degrees), silhouettes and open edges from an isometric camera, removes hidden lines against a depth buffer, joins and simplifies the runs (`minLen`, `tol`) and returns SVG paths: fine lines for creases, bold for outlines. In a scene, `s` is metres along screen-right, `d` toward the viewer, `x`/`z` world offsets, `lift` height above the floor, `turn` degrees about the vertical.

Skip assets with maker logos or readable brand text: CC BY does not license trademarks.

## On the factory floor (the map)

The map no longer uses these line drawings. Its pictures are modelled and rendered in `tools/floor-art/`, with SimReady models set in them; `dl.py` here fetches the models for that too. See `tools/floor-art/README.md`.
