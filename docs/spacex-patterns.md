# What spacex.com does well, and what Assay takes from it

December 2026. A read-only walk through www.spacex.com and its Rideshare booking flow at 1440 px, to find
patterns worth using on Assay. We take the patterns, not the look: Assay keeps its own type, colours and voice.

## The site

| Page | What's on it |
|---|---|
| Home | A stack of full-screen photo and video sections. Each has a short headline, one sentence and one outline button ("Watch", "Explore", "Reserve your ride"). The top section is the latest event, with its date. |
| Falcon 9, Dragon, Starship | The name and a one-line claim. Counters (missions, landings, reflights). One spec table in metric and imperial. Tabs to switch the table (overview, engines, legs). Photo carousel, flight video, a link to Rideshare, and "Download user's guide". |
| Rideshare | The page opens with a search bar, not a headline: orbit, earliest date, payload mass, and a **live estimated price** before you commit to anything. Then two plain promises (how often flights leave, what happens to your money if you rebook), a five-step "how it works" strip, fixed-size packages with the mass included, and the user guide as a PDF. |
| Launches | A countdown to the next launch. An upcoming table and a completed table with search and paging. |
| Careers, mission | The same pattern as Home: one idea per screen. |

Navigation is a short list of products plus Shop. The header sits on top of the photo and is not sticky. The footer is small.

## The Rideshare booking flow

1. Rideshare page: choose orbit and date, type the payload mass. The estimated price updates as you type (150 kg to SSO: about $1.05 M).
2. Press the arrow. The search opens on rideshare.spacex.com with the choices in the address
   (`/search?orbitClassification=2&launchDate=2027-04-05&payloadMass=150`), so it can be bookmarked or shared.
3. A step bar across the top names every stage: available flights, plate selection, add-ons, deposit, flight review, submission.
   The search bar stays at the top so you can change your answer without going back.
4. We stopped at the first step: no account, no personal details.

Where it slips: the flight list showed "An error occurred. Please try again." with no reason and no other route.
Assay's errors already say what happened and what to do instead; keep it that way.

## What Assay takes from it

| Pattern | On Assay | Status |
|---|---|---|
| A live price before any commitment (Rideshare search bar) | **Quick price check** at the top of Selling with Assay: make and model, year, hours, and an estimated range at once, from that model's own prices. Says plainly when there are too few prices, and that it is a quick check, not our valuation. | Done (`assets/quickvalue.js`) |
| The search carries into the next step, and lives in the address | "Use these details" copies the answers into the seller form and moves to the first empty field. The form also reads `?make=&model=&year=&hours=`, so a link in an email can open a filled-in form. | Done |
| Download the user's guide | The seller one-pager is on Selling with Assay as a PDF (`resources/assay-seller-guide.pdf`), to pass on to a colleague. | Done |
| A step bar that names every stage | Checkout already has one; Selling with Assay already has the four steps. | Already had |
| Plain promises in two lines (schedule certainty, rebooking) | The seller FAQ already says what it costs, who sets the price and what happens with faults. A buyer-side promise (what happens if a robot isn't as described on delivery) needs a decision on policy before we write it. | For you to decide |
| One idea and one button per screen | Home and the guides already lead with one action each. | Already had |
| Counters (missions, landings) | Worth it once there are real numbers: robots listed, robots sold, prices tracked. Showing "0 sold" would hurt, so not yet. | Later |
| Upcoming and completed tables (Launches) | A "Coming soon" and "Sold" list on the shop, once robots have sold. | Later |
| Specs in two unit systems | Not needed: Ireland and the UK both use metric for machinery. | Not taken |
| Full-screen video, transparent header | Needs real footage of robots we've checked. The Health Check run-test videos could become this. | Later |

## Photography

What SpaceX's photos have in common: one subject, a lot of black around it, one hard light from the side or behind,
the subject off-centre so the headline sits in the dark part, and scale from a horizon or a tower. People appear in
profile, hands on the equipment. Their photos are theirs, so we use none of them; we take the rules.

For Assay that means: robots at work, robots shrink-wrapped and waiting to ship (our story, not theirs), and the details
a buyer checks (joints, cables, the controller). All black and white, like the home page hero.

- **Library:** 13 openly licensed photos from Wikimedia Commons in `site/img/photo/`, listed in `tools/photos.json`
  and made by `tools/make-photos.py` (download, tone, crop, size limit, credits). Each has a phone size.
- **On the site:** two full-width bands on the home page (one headline, one line, one button each) and a photo strip
  under the header of six guides. The build writes every credit into the page from `site/img/photo/credits.js`.
- **Brand kit:** a Photography section in the brand kit (`brand-kit/press.html`, not published) with the rules, every photo, its use, download and credit.
- **Rules:** never stand in for a listing photo; no faces, customer names or customer data; keep the credit with the
  photo wherever it's used. A photo whose label showed a person's name was dropped rather than blurred.
- **Listing photos:** `tools/make-listing-photos.py` levels, crops and colour-corrects a seller's photos (never retouching the robot) and can make a
  card copy with the background toned to the site, labelled "Background toned" in the shop. The shot guide on Health Checks shows the framing for each photo.
- **Next:** our own photos from Health Check visits near Dublin, shot to the same rules, should replace these over time.

## Checks

- `node tools/checks/quick-value.cjs` fails if the quick check's depreciation rates drift from the valuation desk's.
