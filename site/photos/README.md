# Listing photos

Real photos of the actual robot only: never stock images, manufacturer renders or photos of a different unit.
Buyers and lenders rely on them, and the Health Check refers to them.

## Folder
One folder per listing, named by its id: `photos/AS-0007/arm.jpg`. List the files in that listing's `photos` in
`../assets/listings.js`, in display order. The first one is the card photo.

## Required shots (taken during the Health Check)
The seller's version, with a framing drawing for each, is on the Health Checks guide (`resources/health-checks.html#photos`).
1. **Full arm:** the whole robot, base to tool, from a front corner at waist height, with a gap all round. This is the card photo.
2. **Controller and teach pendant:** the whole cabinet front, pendant beside it with its screen on. Show the hours screen if possible.
3. **Data plate:** square on, filling most of the photo, sharp enough to read the model, serial number and year.

## Preparing them
1. Put the seller's originals in `listing-photos/<listing id>/` at the repo root. That folder is not committed: originals can carry GPS.
2. Run `python3 tools/make-listing-photos.py AS-0007`. The first run writes `photos.json` there: set the order, captions and alt text, then run again.
3. Look at every sheet in `listing-photos/AS-0007/review/` (original, published, card) before publishing.
4. Paste the printed `photos: [...]` lines into the listing in `../assets/listings.js`.

The script levels (`"rotate"`, with a suggestion printed), crops to 4:3 (`"crop"`), corrects brightness and colour for the whole
photo, sizes it to 1600 x 1200 under 400 KB and saves it with no EXIF or GPS. It never retouches, paints or generates anything.

**Card image (optional, first photo only):** `"cutout": true` also makes `<name>-card.jpg`, the robot's own pixels on plain
grey, using rembg on this computer (`pip install "rembg[cpu]"`). The listing gets `card: "photos/AS-0007/arm-card.jpg"`; the
shop card shows it labelled "Background removed", and the robot's page shows the full photos. Don't use it if the review sheet
shows any part of the robot missing or see-through, or if the script warns that the robot touches the edge of the photo.
The cut-out uses rembg's BiRefNet-lite model (about 200 MB, downloaded once); in tests the smaller isnet model broke arm links
and kept objects beside the robot. The UR5e, LR Mate and UR16e example listings use cards made this way from their model photos. Commons had no clear photo of
an IRB 1200, a KR 210 or any other catalogue model, so those examples keep the drawing.

Optional: cables and accessories, any gripper or tooling included, and close-ups of any wear the Health Check notes.

## Format
- Landscape, 4:3, at least 1600 × 1200 px, JPEG at around 80% quality (aim for under 400 KB each).
- Daylight or even light. No people, no customer branding, no other companies' products in view.
- Remove location data (EXIF GPS) before publishing.
- Write `alt` text that describes what's in the photo, for example "UR10e arm on a test stand, controller to the left".

Manufacturer images of a *model* live in `../img/models/` and are listed in `MODEL_IMAGES` in `../assets/catalog.js`.
They appear only on model pages (capabilities, the task finder shortlist, checkout for a sourced model), labelled
"Manufacturer image" and credited, never as a listing photo. Confirm each manufacturer's press-image terms before launch.
