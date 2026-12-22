# Halberd

Halberd is the factory's record and its eyes on the floor: robot and machine monitoring for small and mid-sized manufacturers, in a light tempera look (parchment, iron-gall ink, lapis, terre verte, vermilion for faults). This kit covers the app and the public website.

## Lineage

Halberd is the renaissance of manufacturing, and its house picture is Saint George and the Dragon: the knight against the beast, as the factory against its faults. Two paintings lead.

- **Paolo Uccello, *Saint George and the Dragon*** (National Gallery, London, c. 1470; an earlier version in the Musée Jacquemart-André, Paris, c. 1430 to 1435). Uccello gives Halberd its geometry: a floor laid out in perspective like a measured plan, the lance as one hard diagonal from the knight to the dragon's eye, flat fields of dusty colour, and a few saturated figures against them. In the app: the isometric floor, the fine red line from a fault to its consequence, flat tempera grounds with saturated robot bodies.
- **Raphael, *Saint George and the Dragon*** (National Gallery of Art, Washington, c. 1506; a smaller version in the Louvre, Paris, c. 1503 to 1505). Raphael gives Halberd its calm: a clear composition, an open landscape, the danger drawn small and certain, everything in its place. In the app: open layouts with few boxes, one thing to look at, a calm tone even when something is wrong.
- **The pigments.** The tokens are named for the painters' materials: parchment and vellum for the ground, iron-gall ink, lapis (ultramarine) for what you can act on, terre verte for good news, ochre for watch, and vermilion, the dragon's red, for faults alone. The names and their roles come from the paintings; the exact colours are lighter and were set for screens (see Gaps).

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
Why: the redesign chose them and dropped Grenze and Barlow (app-styles.json loaded fonts; site/brand/assay.css).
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

**R11 · Renaissance by its geometry, never by copies.** should
Why: the brand comes from Uccello's and Raphael's Saint George and the Dragon (see Lineage); the owner's rule is never to embed reproductions of artworks in the product, and the rejected drawn remake (21 Dec 2026) showed that pastiche does not land.
Check: judged; the Saint George idea shows through perspective, the diagonal, flat fields with one saturated figure, the pigment palette and a calm composition. A reproduced painting, a costumed knight, a cartoon dragon or a faux-antique texture inside the product fails.

## Layout

- Left aligned, one column of reading text up to 760 px; the floor or the drawing takes the width beside or above it (sources/app-overview.png, app-robot-record.png).
- Sections are separated by space and a hairline under the heading, not by cards (app-tasks.png).
- Navigation is a slim sidebar on the left; on phones a bar at the bottom (app screenshots; the owner, Dec 2026).
- Status shows as a shape and a word together: square OK, triangle Watch, octagon Act now (app screenshots).

## Imagery

- Composition from the two Saint Georges: one hard diagonal (Uccello's lance) from the cause to the thing it hits; the problem drawn small and exact (Raphael's dragon), never a scene of alarm.
- Perspective as structure: the floor reads as a measured plan in perspective, like Uccello's meadow laid out in fields.
- Fine lapis line drawings of robots and machines on a faint grid, like a draughtsman's plate (app-robot-record.png).
- An isometric model of the factory floor: real equipment and our own machines, modelled in 3D and painted in the kit's dusty tempera colours, with one light and soft shadows (tools/floor-art/, 22 Dec 2026).
- Plans drawn in ink with dimensions (app-map.png).
- No photographs inside the app; art from Higgsfield is planned (see Gaps).

## Voice

- The story under the words: Saint George and the dragon. The factory is the hero, the fault is the dragon, Halberd is the weapon in its hand. Told through what the factory did, never as knights and dragons in the copy.
- Plain, specific and calm, from the factory's side: what happened, what it cost or saved, what to do next.
- Lead with output and wins, then the to-dos with their payoff.
- Buttons start with a verb and say what happens: "Make it a task", "Dismiss", "Add a task".
- Short sentences, Irish and UK spelling, no exclamation marks.
- Never: "revolutionary", "seamless", "AI-powered", "game-changing", "Shopify", "pit crew".

## Gaps

- **The paintings' own colours.** The Paris Uccello measured off every token (sources/uccello-paris.colour.json, closest ΔE 9); the London Uccello's sampled palette (docs/design-references/renaissance/colour-system.md) comes closest at ink, ΔE 4.8, then ochre and hairline near ΔE 7.6. The tokens are lighter screen colours named for the pigments, not samples. Raphael's Washington painting has not been measured: Wikimedia Commons was rate-limiting downloads on 21 Dec 2026; its file is linked in sources.md.
- **The public website.** Moved to the kit on 21 Dec 2026 at the owner's word (checks/2026-12-21-public-home-restyled.json). On the same day it got one shared frame and pages of its own for How it works, Robots, Connections, Free trial and About (site/README.md).
- **Logo.** The mark and wordmark exist as files since 21 Dec 2026 (brand-kit/brand/halberd-logo*.svg, halberd-mark*.svg: lapis, on dark, ink). Still no rule for their smallest size, place or clear space.
- **Future art.** The owner plans detailed art from Higgsfield when there is budget; its palette joins the kit once a few pieces exist.
- **Social posts and ads.** None yet, so no frame sizes or margins for social; six posts would fill it.
