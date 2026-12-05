# Adding a robot to the site

Robots for sale come from the **Listings** tab of the Google Sheet "Assay: contacts and demand log".
Only you edit it. One row is one robot. A row appears on the site within about a minute of ticking **Publish**,
once the sheet script is deployed (see the top of `tools/assay-sheet.gs`).

## Before you publish
The listing rule: photos, a photo of the data plate, and the seller's word on year, hours and condition are enough
to list a robot. Until the Health Check is done, leave **Health Check** as `pending`: the robot shows as
"coming soon" and can't be bought.

## The columns

| Column | What to put | Example |
|---|---|---|
| Publish | Tick to show it on the site. Untick to hide it. | ☑ |
| ID | AS- and four digits, never reused | AS-0001 |
| Catalogue model | The model's ID in `site/assets/catalog.js`, so the specs and task finder work. Leave empty if it isn't there yet | ur5e |
| Make, Model | As on the data plate | Universal Robots, UR5e |
| Kind | Cobot or Industrial arm | Cobot |
| Year, Hours | From the data plate and controller | 2021, 6200 |
| Location | County or country | Kildare, Ireland |
| Currency | EUR, GBP or USD | EUR |
| Price | The seller's price, numbers only | 18500 |
| Value low, mid, high | From the valuation desk. Leave all three empty if not valued yet | 16000, 18000, 20500 |
| Confidence | High, Medium or Low, from the desk | Medium |
| Includes | Commas between items | Teach pendant, Controller, Cables |
| Source | Where it came from | Factory surplus |
| Health Check | pending, passed or flagged | pending |
| Health Check date | The day it was done | 2027-01-10 |
| Health Check items | One check per line: `name \| pass or flag \| note` | `Alarms \| flag \| Two protective stops in 2026` |
| EU declaration, Manuals, Safety backup, Software and licences, Serial numbers | `provided`, `missing` or `requested`, then a colon and a note if needed | `missing: not exported yet` |
| Photos | One per line: `path or https link \| caption \| alt text \| card`. Paths are files in `site/photos/AS-0001/` in the repo, made by `tools/make-listing-photos.py`. The optional fourth part, on the first line only, is the copy with the background removed for the shop card | `photos/AS-0001/arm.jpg \| Full arm \| UR10e on a test stand \| photos/AS-0001/arm-card.jpg` |
| Notes | Shown on the robot page | Ex-packaging line, one shift |
| Private: seller, Private: contact, Private: notes | Never sent to the site | |

## If a robot doesn't appear
- Is **Publish** ticked?
- Open the browser console on the shop page: a skipped row says why, for example
  "Assay sheet: skipped listing AS-0003: year is missing or not a year".
- The site keeps a copy for 5 minutes in each browser, and the sheet script for 1 minute. Wait, then reload.

## When it sells
Untick **Publish**. Keep the row: it's the record of the sale.
