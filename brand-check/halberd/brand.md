# Halberd brand

Status: **draft, waiting for approval.** Nothing is checked against this kit until the owner approves it.

The look is tempera: a parchment ground, iron-gall ink, lapis for what you can act on, terre verte for good, and vermilion kept for faults alone. Headings are Cormorant Garamond, everything else Source Sans 3. Open layouts with few boxes; the factory itself is the interface. Tokens are in `tokens/`.

## Rules

Each rule is a **must** (failing it caps the score at 59) or a **should**. "Measured" rules are checked by `measure.mjs`; "judged" rules are read by eye and say so in the report.

1. **Parchment is the ground.** (must, measured) A screen or asset sits on the parchment or surface colours; no dark or black grounds, no white. *Why:* the light tempera look replaced the charcoal one on 20 Dec 2026. *Check:* the largest colour is within 6 of a `ground` token.
2. **Vermilion means a fault.** (must, measured and judged) `status.act` red appears only on faults, Act now and errors; never as decoration, a brand accent or a button. *Why:* a red that shows up elsewhere stops meaning "act now". *Check:* any red within 6 of `#c0262d` sits on a fault mark; red over 3% of an asset with no fault in it fails.
3. **Lapis is for action, and little of it.** (should, measured) Lapis marks links, buttons, focus and selection, and covers no more than about 10% of a screen. *Why:* 60-30-10: the eye should find what it can act on. *Check:* lapis share, and no lapis ground blocks.
4. **Every colour is from the palette.** (should, measured) At least 85% of an interface asset is within 6 of a token; art and photographs are judged under rule 10 instead. *Why:* stray colours read as a different product. *Check:* `onPalettePct`.
5. **Two typefaces.** (must, judged) Cormorant Garamond for headings and big figures (500 to 700), Source Sans 3 for everything else. No Grenze, Barlow or a third family. *Why:* the redesign replaced Grenze; two families keep the page calm. *Check:* by eye from the asset; from the computed styles on a live page.
6. **Sentence case, no shouting.** (must, judged) No all-caps labels or eyebrows, no letter-spaced capitals, no "→" on buttons, no middle dots joining metadata. *Why:* owner's standing frontend rules. *Check:* read every label.
7. **Few boxes.** (should, judged) Hairlines and space separate things; cards only where a thing can be picked up. No heavy shadows (shadow alpha under 0.08), radius 2 to 8 px. *Why:* "far fewer boxes"; the redesign brief. *Check:* count framed boxes; look for hard drop shadows.
8. **Text is readable.** (must, measured where it can be) Body text at least 4.5:1 against its ground (ink on parchment is 12.7:1, muted ink 5.6:1); nothing smaller than 12 px. *Why:* the floor is read on phones and TVs. *Check:* contrast of text colours against the ground.
9. **Simulated is labelled.** (must, judged) Any figure, chart or reading that is not from a real robot carries "Simulated" or a dashed treatment; no invented numbers presented as real. *Why:* the owner's rule against fake capability. *Check:* look for figures without a source or label.
10. **Drawings, not decoration.** (should, judged) Robots and plans are drawn as precise line drawings in lapis ink, or as detailed art the owner approved; no generic placeholder shapes, no copyrighted reproductions, no cartoon people. *Why:* every machine needs a picture of its own; artwork rights. *Check:* by eye.
11. **Claims stay true.** (must, judged) Never say Halberd monitors humanoids or AMRs today ("support in development"); no "read-only" claim in marketing and no promise it never commands robots; no "Shopify", no "pit crew"; real maker names carry a no-affiliation note. *Why:* the owner's standing claim rules. *Check:* read all copy.

## Voice

Plain, specific and calm, from the factory's side: what happened, what it cost or saved, what to do next. Lead with output and wins, then the to-dos with their payoff. Verbs first on buttons ("Make it a task", "Dismiss"). Short sentences, Irish/UK spelling, no exclamation marks, no hype words ("revolutionary", "seamless", "AI-powered").

## Scoring

Colour 30 (measured: rules 1 to 4), Type 20 (rules 5, 6, 8), Layout 20 (rule 7 and spacing against `layout.tokens.json`), Imagery 15 (rule 10), Copy 15 (rules 6, 9, 11 and the voice). A failed must caps the total at 59. Confidence: high when most of the score was measured or read from styles, medium when half was judged, low when most was judged from a picture.
