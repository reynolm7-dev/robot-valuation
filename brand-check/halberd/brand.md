# Halberd

Halberd is the factory's record and its eyes on the floor: robot and machine monitoring for small and mid-sized manufacturers, in a light tempera look (parchment, iron-gall ink, lapis, terre verte, vermilion for faults). This kit covers the app; see Gaps for the public website.

## Rules

**R1 · The ground is parchment.** must
Why: the app is 85% parchment `#F4ECDB` across four screens and 98% of page area (sources/app-*.png, app-styles.json); the owner replaced the charcoal look with a light one on 20 Dec 2026.
Check: measured; the largest colour in the asset is within ΔE 3 of parchment or vellum. A dark or white ground fails.

**R2 · Vermilion means a fault, and nothing else.** must
Why: vermilion is reserved for faults and Act now (docs/platform/25-design-direction.md); a red used elsewhere stops meaning "act now".
Check: measured and judged; any colour within ΔE 8 of vermilion sits on a fault, an Act now mark or an error. Red on a button, a logo or decoration fails.

**R3 · Lapis is for what you can act on, and little of it.** should
Why: lapis marks links, buttons, focus and selection (app-styles.json); 60-30-10 keeps the action findable.
Check: measured; lapis and its tints cover under 10% of the asset, and never a ground block.

**R4 · Two typefaces: Cormorant Garamond and Source Sans 3.** must
Why: the redesign chose them and dropped Grenze and Barlow (app-styles.json loaded fonts; venetian.css).
Check: judged; headings consistent with a high-contrast Garamond, everything else with a humanist sans. A third family, a blackletter, or a geometric or condensed sans fails.

**R5 · Sentence case and quiet labels.** should
Why: the owner's frontend rules: no all-caps eyebrows, no letter-spaced capitals, no middle dots joining metadata, no arrow on buttons.
Check: judged; read every label and button.

**R6 · Few boxes, hairlines between things.** should
Why: the brief asked for open layouts with far fewer boxes; rows are split by `#DDD1B9` hairlines (app-styles.json).
Check: judged; framed boxes only where a thing can be picked up, corners 4 to 8 px, shadows soft or none.

**R7 · Text is readable.** should
Why: the floor is read on phones and shop-floor TVs. Ink on parchment is 12.7:1, muted ink 5.6:1.
Check: measured where it can be; body text at least 4.5:1 against its ground and no text under 12 px.

**R8 · Simulated is labelled.** must
Why: the owner's rule against fake capability: simulated readings carry "Simulated" or a dashed mark, and no number is made up.
Check: judged; every figure, chart and reading either comes from real data or is labelled simulated.

**R9 · Machines are drawn, precisely.** should
Why: every machine type needs a picture of its own (the owner, 10 Dec 2026); robots appear as lapis line drawings on parchment (sources/app-robot-record.png).
Check: judged; no generic placeholder shapes, no stock or cartoon people, no copyrighted artwork reproduced.

**R10 · Claims stay true.** must
Why: the owner's claim rules.
Check: judged; no claim that Halberd monitors humanoids or AMRs today ("support in development"); no "read-only" claim and no promise it never commands robots; no "Shopify" or "pit crew"; a real maker's name carries a no-affiliation note.

## Layout

- Left aligned, one column of reading text up to 760 px; the floor or the drawing takes the width beside or above it (sources/app-overview.png, app-robot-record.png).
- Sections are separated by space and a hairline under the heading, not by cards (app-tasks.png).
- Navigation is a slim sidebar on the left; on phones a bar at the bottom (app screenshots; the owner, Dec 2026).
- Status shows as a shape and a word together: square OK, triangle Watch, octagon Act now (app screenshots).

## Imagery

- Fine lapis line drawings of robots and machines on a faint grid, like a draughtsman's plate (app-robot-record.png).
- An isometric model of the factory floor in flat dusty tempera colours (app-overview.png).
- Plans drawn in ink with dimensions (app-map.png).
- No photographs inside the app; art from Higgsfield is planned (see Gaps).

## Voice

- Plain, specific and calm, from the factory's side: what happened, what it cost or saved, what to do next.
- Lead with output and wins, then the to-dos with their payoff.
- Buttons start with a verb and say what happens: "Make it a task", "Dismiss", "Add a task".
- Short sentences, Irish and UK spelling, no exclamation marks.
- Never: "revolutionary", "seamless", "AI-powered", "game-changing", "Shopify", "pit crew".

## Gaps

- **The public website is on the old look.** sources/public-home.png and public-site-styles.json show charcoal `#1B1D20` (26% of the home page), Barlow and Grenze and amber `#F9A800`. It would fail R1 and R4. The owner's word on whether the site moves to the tempera look fills this.
- **Logo.** No rule for the crest and wordmark's size, place or clear space; a logo file or a decision fills it.
- **Future art.** The owner plans detailed art from Higgsfield when there is budget; its palette joins the kit once a few pieces exist.
- **Social posts and ads.** None yet, so no frame sizes or margins for social; six posts would fill it.
