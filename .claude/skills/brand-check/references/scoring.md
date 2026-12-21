# Scoring: the findings file and how the script scores it

Write one findings file per asset to `brand-check/<brand>/checks/<date>-<asset>.json`, then run
`brandcheck.py score` on it. The script writes its result back into the same file under `result`.

```json
{
  "asset": "launch-post-v2.png",
  "asset_quality": "clear",
  "color_compare": "2026-12-15-launch-post-v2.colour.json",
  "categories": {
    "typography": {"token_score": 70, "saw": "display is a high-contrast serif in sentence case; body a grotesk, tracked wide"},
    "layout": {"token_score": 55, "saw": "margins about 3% of width; centred headline"},
    "imagery": {"token_score": 85, "saw": "side daylight on linen; matches"},
    "copy": {"token_score": 60, "saw": "headline in title case; 'game-changing' is on the never list"}
  },
  "rules": [
    {"id": "R1", "category": "color", "weight": "must", "result": "pass", "saw": "bone ground, ΔE 1.4"},
    {"id": "R3", "category": "layout", "weight": "must", "result": "fail",
     "saw": "logo top left at 14% of width", "fix": "move the wordmark bottom left at 12% of width"},
    {"id": "R7", "category": "copy", "weight": "should", "result": "partial",
     "saw": "headline title case", "fix": "\"Your skin, on schedule\""}
  ]
}
```

- `asset_quality`: `clear`, `soft` (low resolution, compressed) or `poor` (hard to read at all).
- `color_compare`: the `--out` file from `compare`, beside the findings. The script takes the colour token score
  from it, so colour is measured, never guessed. Without it, give `categories.color.token_score` and the
  confidence drops.
- `categories.<cat>.token_score`: 0 to 100, how closely the asset follows that group's tokens, judged. Leave a
  category out when the asset has nothing to judge in it (no words: no `copy`).
- Every rule in `brand.md` that applies gets a line. A rule that cannot apply (a logo rule on an asset with no
  logo slot) is left out, and the report says so.

## How the score is made

1. **Category score** = the mean of its rule score and its token score (whichever exist).
   Rule score: pass 1, partial 0.5, fail 0, with `must` rules counted twice.
2. **A failed `must` rule caps its category at 60**, and the overall at 84: an asset that breaks a `must` cannot
   be On brand, however good the rest is.
3. **Overall** = the category scores weighted colour 25, typography 20, layout 20, imagery 20, copy 15. Categories
   left out are dropped and the rest reweighted.
4. **Bands**: 85+ On brand · 70 to 84 Close · 50 to 69 Drifting · below 50 Off brand.

## Confidence

Starts High. Lowered by: an unapproved kit; tokens that are inferred or gaps (over 10% a half step, over 30% a
full step); a soft or poor asset; colour judged rather than measured; fewer than three categories scored. High,
Medium or Low, with the reasons, which the report prints. Confidence is about the read, not the asset: a Low
confidence 90 means "probably on brand, but onboard more to be sure".
