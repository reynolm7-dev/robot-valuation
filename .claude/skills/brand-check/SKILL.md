---
name: brand-check
description: Builds a brand kit (design tokens plus 8 to 12 rules) from a website, posts, ads or a guidelines file, then scores any new asset against it out of 100 with a breakdown, a confidence and a fix for each broken rule. Use when asked to onboard a brand, check whether something is on brand, or change a brand rule.
---

# Brand check

One folder per brand at `brand-check/<brand>/` in the project:

```
tokens/color.tokens.json, type.tokens.json, layout.tokens.json   W3C Design Tokens, each value with $extensions.brand {role, source, confidence}
tokens/tokens.css   the same values as CSS variables
brand.md            the rules (must or should, measured or judged, why, how checked), the voice, the scoring
sources.md          what the kit was read from, and the gaps
checks/             one report per asset
```

Scripts (Node; they use the Playwright and Chromium already installed, nothing is uploaded and no keys are needed):

- `scripts/read-site.mjs <url> [--out f.json] [--wait ms]`: a live page's colours, typefaces, sizes, weights, radius and spacing, weighted by area or text length, plus its `:root` custom properties and loaded fonts.
- `scripts/measure.mjs <brand-dir> <image> [--tolerance 6]`: an image's colours with their share, the nearest token and its OKLab distance (x100; 2 is just visible, 6 is the default "on palette" limit), `onPalettePct`, `byToken` and the off-palette colours.
- `scripts/color.mjs`: OKLab distance, WCAG contrast, the flat palette of a tokens file.

## Phase 1: onboard

1. Make `brand-check/<brand>/`. Run `read-site.mjs` on each page given (home and two or three inner pages beat one); read any stylesheet or guidelines file; for posts and ads, run `measure.mjs` against an empty palette or read their colours by eye.
2. Write the tokens. Every value gets a role, a source (page, file, image) and a confidence: high when read from styles or a guidelines file, medium from several images, low from one image or a guess. A typeface named from an image is low until a site or guidelines confirm it.
3. Write 8 to 12 rules in `brand.md`, each with must or should, measured or judged, why, and how it is checked. Keep musts few. Add the voice from the copy. Write `sources.md` with the gaps: what was guessed and which source would settle it. Note where sources disagree instead of averaging them.
4. Mark `brand.md` as a draft, show the owner the palette, type, layout and rules and the gaps, and **wait for approval**. Change any rule they ask for, then set the status line to approved with the date.

## Phase 2: check an asset

Only against an approved kit.

1. Measure: `measure.mjs` for images; `read-site.mjs` for a live page (then compare its colours and fonts with the tokens). For copy alone, skip to judging.
2. Judge the rest against each rule, by eye, and say which rules were judged.
3. Score per `brand.md` (category weights; a failed must caps the total at 59). Confidence: high when most points were measured, medium when about half, low when most were judged from a picture.
4. Write `checks/<YYYY-MM-DD>-<asset-name>.md`: score, the score per category, confidence, the measurements, then each broken rule with a specific fix (the token to use, the text to change), musts first. Reply with the score, the breakdown, the confidence and the fixes.

## Phase 3: change and re-check

When a rule changes, edit `brand.md`, note the date, and re-check the assets the owner names. Keep old reports; they show whether the work is getting closer.

A score is a read against the approved rules, not a legal or trademark opinion.
