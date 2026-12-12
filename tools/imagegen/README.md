# Visual assets

Three sources, each used for what it is good at:

| Asset | Tool | Output |
|---|---|---|
| Photos of factory floors, cells and details | `tools/imagegen/` (Gemini) | `site/img/gen/` |
| The product itself | `tools/make-screens.cjs` (real screenshots of the demo) | `site/img/screens/` |
| How it works | `tools/diagrams/` (SVG in the brand, rendered to PNG) | `site/img/diagrams/` |

Product imagery is never generated: it is always a real screenshot, captioned "demo factory, simulated data".

## Generated photos

1. Add `GEMINI_API_KEY` as an environment variable in the cloud environment settings, then start a new session. The key is read from the environment only and never written to a file.
2. List the assets and make candidates (a few cents an image):

   ```bash
   node tools/imagegen/gen.mjs --list
   node tools/imagegen/gen.mjs                    # 2 candidates for every asset that has none
   node tools/imagegen/gen.mjs hero-hall --n 4    # more of one
   ```

3. Open `tools/imagegen/out/index.html` to compare them with their prompts.
4. Pick one. This tones it to the site's warm black and white, writes a 1920 and a 960 wide JPG to `site/img/gen/`, and records it in `site/img/gen/manifest.json` as AI-generated:

   ```bash
   python3 tools/imagegen/pick.py hero-hall 2
   ```

Prompts and the shared style are in `prompts.json`. Change the style there, not per asset, so the library stays one look. `GEMINI_IMAGE_MODEL` picks another model.

## Private assets

Private prompts live in `tools/imagegen/private/prompts.json` and their images in `tools/imagegen/private/`. That folder is git-ignored: this repo is public and deploys to the website. `pick.py` refuses private assets. Keep a copy of the private folder somewhere outside this repo.

## Screenshots and diagrams

```bash
node tools/build-site.mjs && (cd dist && python3 -m http.server 8765 &)
NODE_PATH=/opt/node-tools/node_modules node tools/make-screens.cjs
NODE_PATH=/opt/node-tools/node_modules node tools/diagrams/render.cjs
```

`tools/diagrams/diagrams.html?d=connect|loop&theme=dark|light` shows each diagram in the browser. The site uses the 1600 wide JPGs; the 3200 wide PNGs are for decks and print.
