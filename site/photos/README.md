# Listing photos

Real photos of the actual robot only: never stock images, manufacturer renders or photos of a different unit.
Buyers and lenders rely on them, and the Health Check refers to them.

## Folder
One folder per listing, named by its id: `photos/AS-0007/arm.jpg`. List the files in that listing's `photos` in
`../assets/listings.js`, in display order. The first one is the card photo.

## Required shots (taken during the Health Check)
1. **Full arm:** the whole robot, in its normal pose, against a plain background. This is the card photo.
2. **Controller and teach pendant:** both visible. Show the pendant's hours screen if possible.
3. **Data plate:** sharp enough to read the model, serial number and year.

Optional: cables and accessories, any gripper or tooling included, and close-ups of any wear the Health Check notes.

## Format
- Landscape, 4:3, at least 1600 × 1200 px, JPEG at around 80% quality (aim for under 400 KB each).
- Daylight or even light. No people, no customer branding, no other companies' products in view.
- Remove location data (EXIF GPS) before publishing.
- Write `alt` text that describes what's in the photo, for example "UR10e arm on a test stand, controller to the left".

Manufacturer images of a *model* live in `../img/models/` and are listed in `MODEL_IMAGES` in `../assets/catalog.js`.
They appear only on model pages (capabilities, the task finder shortlist, checkout for a sourced model), labelled
"Manufacturer image" and credited, never as a listing photo. Confirm each manufacturer's press-image terms before launch.
