# Robot Marketplace (v0, run by hand)

Describe a task, get a shortlist of robot models (plus the tooling and AI/vision software the job needs), and buy one:
from stock if a matching used robot is listed, or as a request we source from lenders, integrators and dealers.

Static pages plus one small server function for the AI task reader (see below). Without it, the finder uses keyword
rules. There's no online payment: orders are saved to the database (when Supabase is set up, see `../supabase/README.md`)
or arrive by email, and are closed by hand.

## Brand
Styled in the **Assay** brand: tokens and components in `brand/assay.css`, logos in `brand/`, the brand book in the
Assay design system (https://claude.ai/artifact/35umaz2Mnr4ar9EvKbp9Ca). Vault (dark) is the default theme; the header
button switches to Porcelain (light), and the choice is remembered in the browser.

## Files
- `shop/index.html` + `assets/shop.js`: task finder and listings. `shop/robot.html` + `assets/robot.js`: robot page.
- `checkout/` + `assets/checkout.js`: checkout. `login/`, `account/`: accounts.
- `assets/catalog.js`: robot models (payload, reach, cobot or not, typical tasks), task defaults, and AI/vision add-ons.
- `assets/listings.js`: robots for sale, your contact email, and illustrative finance terms.
- `assets/config.js`: the Supabase project URL and public key (empty = accounts off).
- `img/`: the landing hero (an openly licensed photo, toned black and white; its credit is written in `index.html`), and `img/photo/`, the photo library (credits in `img/photo/credits.js`, made by `tools/make-photos.py`).

## Set up
1. `contactEmail` in `assets/listings.js` receives requests by email (also the fallback when the database is down).
2. Replace the finance assumptions with a partner lender's real terms.
3. **Delete the five example listings before sharing the site publicly.**

## How the task finder works
1. **Reading the description: AI (Claude).** The page sends the description to `/api/parse-task`
   (`server/parse-task.mjs`). That asks Claude (`claude-opus-5-5`) to return the task fields in a fixed JSON format
   (structured outputs): task type, heaviest part, reach, people nearby, precision, budget in EUR, and varied items.
   It also returns a one-line summary, the assumptions it made, and up to 2 questions. The page shows these
   above the results, and the user can still edit every field.
   - If the AI reader isn't reachable (page opened as a file, no API key, error or timeout), the page falls back to
     the keyword rules and says so.
2. **Matching: rules, not AI.** The required load is the heaviest part plus a typical tool weight for the task. A model
   must keep 10% spare payload, have enough reach, and be a cobot if people work next to it with no fence. The
   ranking treats 30–80% payload use as equally good and then prefers the smaller robot, typical use for the task, spare reach, small industrial arms for high
   precision, robots in stock, and checked specs. Keeping this step rule-based makes every result explainable.
3. It's a shortlist, not engineering sign-off: cycle time, layout and the safety risk assessment still need an integrator.

## AI task reader: run and deploy
- **Off by default** (`aiEndpoint: ""` in `assets/listings.js`), because the Anthropic API is paid. With it off, the page reads
  descriptions with free keyword rules and labels them that way. To switch it on, set `aiEndpoint: "/api/parse-task"` and
  add the key below.
- **API key:** the server reads `ANTHROPIC_API_KEY` from its environment. It's never sent to the browser.
  Don't commit it.
- **Run locally:**
  ```bash
  npm install
  ANTHROPIC_API_KEY=your-key npm run dev
  ```
  Then open http://localhost:3000/shop/
- **Deploy on Vercel:** import the GitHub repo, add `ANTHROPIC_API_KEY` under Project Settings, then Environment Variables,
  and deploy. `api/parse-task.mjs` becomes the `/api/parse-task` function, and the site is served as static files.
- **Tests:** `npm test` runs the reader's tests with a stand-in for Claude. No key or cost.
- **Cost:** one Claude call per new description, at low effort. Roughly a cent or two each (estimate; check your usage).
- **Abuse limits:** descriptions are capped at 1,500 characters, and each IP gets 20 reads an hour per server instance
  (best-effort). Add a shared rate limit before heavy public traffic.
- **Safety:** if Claude's safety classifiers decline a description, the request is re-run on Anthropic's recommended
  fallback model (`fallbacks: "default"`). If that also declines, the page uses the keyword rules.

## Add a model
Add an entry to `ROBOT_CATALOG` in `assets/catalog.js`. Set `specSource` honestly:
`datasheet` (checked against the manufacturer's figures), `model-name` (payload and reach are in the designation), or
`to-confirm`. Only fill `usedPrice` from actual sale data in `../data/`.

## Add a robot for sale
Add real photos of that robot in `photos/<listing id>/` and list them in its `photos` field (first = card photo).
Required shots and format: `photos/README.md`. Without photos, the card shows a branded "Photos after Health Check" /
"Photos on request" panel. Never use stock images or manufacturer renders.

Copy an entry in `assets/listings.js` and set `catalogId` to the matching catalogue `id`, so the task finder shows it as in stock.
