# Sources for Halberd

One line each: what it is, where it came from, the date read.

- Live app, computed styles by area and loaded fonts, `app/?demo=1#/overview` (app-styles.json), 21 Dec 2026.
- Live app stylesheets, `app/` (site.json, brandcheck.py site), 21 Dec 2026. Counts include every look the app ships, so used only alongside the screenshots.
- Four app screenshots at 1440x900: overview, robot record, map, tasks (sources/app-*.png), 21 Dec 2026.
- Public website home page, screenshot and computed styles (sources/public-home.png, public-site-styles.json), 21 Dec 2026.
- `site/app/tempera.css` and `site/app/venetian.css`, the app's tokens, 21 Dec 2026.
- `docs/platform/25-design-direction.md`, the owner's design decisions, Dec 2026.
- The owner's standing rules for copy, claims and the frontend, Dec 2026.
- Paolo Uccello, *Saint George and the Dragon*, Musée Jacquemart-André, Paris, c. 1430 to 1435: local copy in docs/design-references/renaissance/images/uccello-st-george-paris.jpg (public domain, PD-Art), measured with `compare` (sources/uccello-paris.colour.json), 21 Dec 2026.
- Paolo Uccello, *Saint George and the Dragon*, National Gallery, London, c. 1470: palette sampled earlier in docs/design-references/renaissance/colour-system.md; file https://commons.wikimedia.org/wiki/File:Paolo_Uccello_Heiliger_Georg_und_der_Drachen_1_470.jpg (public domain, PD-Art). Download rate-limited on 21 Dec 2026.
- Raphael, *Saint George and the Dragon*, National Gallery of Art, Washington, c. 1506: https://commons.wikimedia.org/wiki/File:Raphael_-_Saint_George_and_the_Dragon_-_Google_Art_Project.jpg (public domain). Not yet downloaded or measured (rate-limited, 21 Dec 2026). Named by the owner as a lead reference, 21 Dec 2026.

## NVIDIA SimReady Assets (21 Dec 2026)

- https://huggingface.co/datasets/nvidia/simready-assets, CC BY 4.0 (checked on the dataset card and in each asset's `.metadata/LICENSE.txt`).
- Used as 3D geometry only, redrawn as lapis line art by `tools/simready/`: rack_large_empty_a01, pallet_a01, vehicle_forklift_orange_a01, warehouse_conveyorBelt_a05, palletJack_heavyDuty_a01, powerTool_welding_station_a01, warehouse_cardboardBox_sealed_b01 and _d01, warehouse_klt_small_a01, warehouse_barrel_plastic_a01. No textures, renders or logos are used.
- Credit shown under each drawing: "Drawn from NVIDIA SimReady Assets, CC BY 4.0, redrawn as line art."
- The factory floor in the app (home floor and Map page) draws conveyors, welding stations and store racks from warehouse_conveyorBelt_a05, powerTool_welding_station_a01 and rack_large_empty_a01, in umber line (`site/img/drawn/floor-art.svg`). Credit under the floor: "Equipment drawn from NVIDIA SimReady Assets, CC BY 4.0, redrawn as line art."
