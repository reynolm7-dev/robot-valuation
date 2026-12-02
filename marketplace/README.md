# Robot Marketplace (v0, run by hand)

Describe a task, get a shortlist of robot models (plus the tooling and AI/vision software the job needs), and buy one:
from stock if a matching used robot is listed, or as a request we source from lenders, integrators and dealers.

A static page: open `index.html` in a browser, or put the `marketplace/` folder on any static host.
There's no database and no online payment. Orders and requests arrive by email and are closed by hand.

## Files
- `index.html`: task finder, listings, detail view and buy flow.
- `catalog.js`: robot models (payload, reach, cobot or not, typical tasks), task defaults, and AI/vision add-ons.
- `listings.js`: robots for sale, your contact email, and illustrative finance terms.

## Set up
1. Set `contactEmail` in `listings.js`. Buy, request and contact buttons open an email to it. Until it's set, the
   buy flow shows the order text to copy instead.
2. Replace the finance assumptions with a partner lender's real terms.
3. **Delete the four example listings before sharing the page publicly.**

## How the task finder works
- The description is read with simple rules (keywords and numbers such as "6 kg", "1.8 m", "next to operators",
  "budget 30k euro"). It isn't an AI model. The fields it fills can be corrected before searching.
- Required load = heaviest part + typical tool weight for the task. A model must keep 10% spare payload, enough reach,
  and be a cobot if people work next to it with no fence.
- Ranking prefers about 50% payload use, typical use for the task, spare reach, small industrial arms for high
  precision, robots in stock, and checked specs.
- It's a shortlist, not engineering sign-off: cycle time, layout and the safety risk assessment still need an integrator.

## Add a model
Add an entry to `ROBOT_CATALOG` in `catalog.js`. Set `specSource` honestly:
`datasheet` (checked against the manufacturer's figures), `model-name` (payload and reach are in the designation), or
`to-confirm`. Only fill `usedPrice` from actual sale data in `../data/`.

## Add a robot for sale
Copy an entry in `listings.js` and set `catalogId` to the matching catalogue `id`, so the task finder shows it as in stock.
