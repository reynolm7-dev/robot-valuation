# The factory floor's pictures

The floor on the app's Overview and Map pages is made of pictures that come from code. Every machine, robot and fitting is modelled in real metres with Blender's Python module, lit once, rendered, and packed into a few sheets the app loads. The small niche at the foot of the app's menu is made the same way.

Authoring only: nothing here runs on the site or in the build. The results are committed, so you only need this to change a picture or add one.

| File | What it does |
|---|---|
| `models.py` | Each model, by name, built from the kit's solids. This is where a new machine goes. |
| `simready.py` | Real equipment from NVIDIA SimReady Assets (CC BY 4.0), set in our models and repainted. |
| `kit.py` | The solids, the paints (from `site/brand/assay.css`), the light and the camera. |
| `render.py` | Draws a model three times: painted, as an ink drawing for planning, and its shadow. |
| `pack.py` | Lays the pictures out on sheets, saves them in `site/img/floor/`, and writes `site/app/floor-art.js` and `site/app/floor-top.js`. Don't edit those two by hand. |
| `cells.py` | The larger pictures of one cell, shut and opened up, for the app's Cell page. Saves them in `site/img/cell/` and writes `site/app/cell-art.js`. |

## What is whose

Real models from [NVIDIA SimReady Assets](https://huggingface.co/datasets/nvidia/simready-assets): racks, roller conveyors, chargers, welding sets, workbenches, the packing table, pallets, cartons and totes (`ASSETS` in `simready.py`). Our own drawings of ordinary equipment, no maker's product: the robots, the CNC machines, the palletiser, the belt conveyor, the mobile robots, the humanoids and the hall. The app credits NVIDIA under the floor whenever one of its models shows ("About this drawing", `floorAbout` in `site/app/floor-view.js`).

Skip any asset with a maker's logo or readable brand text: CC BY doesn't cover trademarks. `powerTool_welding_station_b01` is one of them.

## Setting up

Python 3.11, in an environment of its own:

```bash
pip install bpy==4.5.18 pillow numpy scipy OpenEXR
```

The NVIDIA models aren't in this repository, because they run to hundreds of megabytes. Fetch the ones `ASSETS` lists into an empty folder and point `SIMREADY` at it:

```bash
mkdir -p simready/raw && cd simready/raw && python <repo>/tools/simready/dl.py rack_long_empty_a01 pallet_a01
```

## Making the pictures

```bash
export SIMREADY=/path/to/simready/raw
python render.py /path/to/iso --view iso --samples 96 --ppm 96
python render.py /path/to/top --view top --samples 96 --ppm 96
python pack.py /path/to/iso --top /path/to/top
```

Name models after the folder to render only those. `--samples 16 --ss 2` is enough for a quick look. Use whole paths for the folders: a relative one lands inside this folder. Pack only a full set, because a sheet holds every picture of its group.

George, Halberd's assistant, stands in the niche at the foot of the menu. The picture has two sizes, for the open and the folded menu, and six poses, from at rest to looking at you, set by `GEORGE` (0 to 1):

```bash
i=0; for w in 0 .15 .4 .65 .88 1; do
  GEORGE=$w python render.py /path/to/george/l$i george --view front --samples 32 --ss 3 --ppm 121
  GEORGE=$w python render.py /path/to/george/s$i george --view front --samples 32 --ss 3 --ppm 65
  i=$((i+1)); done
GEORGE=1 python render.py /path/to/george/face george --view front --samples 32 --ss 2 --ppm 300
python pack.py --george /path/to/george
```

The first pose is the picture you see. The other five are one strip that loads when someone first presses George. The close-up gives the head beside each answer.

## The cell pictures

The Cell page shows one robot with its machine, about twice as large as on the floor, and opens it up when someone presses a part. `cells.py` draws both from the same models: with `M.open` set, `models.py` leaves the covers off the robot's joints and shows what is inside, and `cells.py` takes the front off the machine. Both pictures lie exactly over each other. The points where the parts are (`j0` to `j5`, `grip`, `tool`, `spindle`, `fixture`, `machine`, `welder`) come from the models, so no mark is placed by hand.

```bash
python cells.py /path/to/cells --samples 32          # all of them, over an hour on four cores; name one to draw only that
python cells.py --pack /path/to/cells                # the pictures and site/app/cell-art.js
```

Use `--scale .45 --samples 12` for a quick look. A new kind of cell needs an entry in `CELLS`, and its name in `cellsOf` in `monitor/cell.mjs`.

## How the map uses them

- `monitor/stations.mjs` picks a picture for each robot and machine from its kind and its name (`pictureOf`), and says how much floor it needs (`roomOf`).
- `monitor/layout.mjs` places them in their areas, without overlaps.
- `site/app/floor-view.js` draws the isometric floor and `site/app/plan-view.js` the plan from above, both as one SVG with the sheets behind it.

To add a machine: write a function in `models.py`, add its name to a sheet in `pack.py`, let `pictureOf` choose it, render and pack. Then zoom in on it in both themes, and in planning mode.
