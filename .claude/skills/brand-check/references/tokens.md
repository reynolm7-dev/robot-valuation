# The token files: Design Tokens (DTCG) format

The kit's tokens are written in the **Design Tokens Community Group format** (W3C DTCG, Format Module 2025.10,
https://www.designtokens.org/tr/2025.10/format/), the universal format Figma, Tokens Studio, Style Dictionary and
the Agentic Brand System all read. One file per thing, in `brand-check/<brand>/tokens/`:

| File | Holds |
|---|---|
| `color.tokens.json` | Every brand colour |
| `type.tokens.json` | The font families, and the text styles built from them |
| `layout.tokens.json` | Margins, spacing, radius, logo size |
| `tokens.css` | Built from the three by `brandcheck.py build` (and on approve). Never edited by hand |

`kit.json` beside them holds the kit's name and whether it is approved. Anything the standard has no type for
(alignment, density, type on images, imagery) goes in `brand.md` under **Layout** and **Imagery**, not in a
token file.

## The rules every token follows

- `$type`, `$value`, and a `$description` saying what the token is for, in a line.
- The brand's own notes go in `$extensions` > `brand`. **Every token has `source` and `confidence` there**:

| confidence | Means | Example |
|---|---|---|
| `stated` | Written in the brand's own guidelines | "Primary: #0B3D2E" in the PDF |
| `observed` | Read from code or measured from pixels | a hex in the site's CSS used 40 times; a colour on 9 of 10 posts |
| `inferred` | Judged by eye, or from too few examples | a font named from a post image; a margin from two posts |
| `gap` | Nothing to read it from yet | |

- Names are lower case with hyphens. A token's CSS name is its path: `color.ember` is `--color-ember`.
- An alias points at another token: `"$value": "{color.ink}"`, also across files.

## color.tokens.json

Write the hex; `build` and `approve` fill `components` from it, so every colour carries both as the standard asks.

```json
{
  "color": {
    "bone": {
      "$type": "color",
      "$value": {"colorSpace": "srgb", "components": [0.949, 0.9373, 0.9137], "hex": "#F2EFE9"},
      "$description": "The ground of every post and page",
      "$extensions": {"brand": {"role": "background", "share": 0.46, "source": "site.json; 9 of 10 posts", "confidence": "observed"}}
    },
    "ember": {
      "$type": "color",
      "$value": {"colorSpace": "srgb", "hex": "#D4572A"},
      "$description": "Buttons and one word per headline, never a ground",
      "$extensions": {"brand": {"role": "accent", "share": 0.04, "source": "site.json; posts 2, 5, 7", "confidence": "observed"}}
    }
  }
}
```

`role` is one of `background`, `ink`, `primary`, `secondary`, `accent`, `neutral`. `share` is the colour's part of
the measured area (from `colors`) or of uses in the CSS (from `site`); say which in `source`. Five to eight colours
is normal.

## type.tokens.json

Families under `font`, text styles under `text`. Sizes are px at a 1080-wide frame for social, or at the site's
size for web; say which in `made_for`.

```json
{
  "font": {
    "display": {
      "$type": "fontFamily",
      "$value": ["Canela", "serif"],
      "$description": "Headlines and the wordmark",
      "$extensions": {"brand": {"name": "Canela", "category": "serif, high contrast", "weights": [300],
                                "source": "site.json font_faces", "confidence": "observed"}}
    },
    "body": {
      "$type": "fontFamily",
      "$value": ["Inter", "sans-serif"],
      "$description": "Body copy and captions",
      "$extensions": {"brand": {"name": "unknown", "category": "neo-grotesk sans", "candidates": ["Inter", "Neue Haas Grotesk"],
                                "weights": [400, 500], "source": "posts 1-6", "confidence": "inferred"}}
    }
  },
  "text": {
    "headline": {
      "$type": "typography",
      "$value": {"fontFamily": "{font.display}", "fontSize": {"value": 88, "unit": "px"}, "fontWeight": 300,
                 "letterSpacing": {"value": -1.76, "unit": "px"}, "lineHeight": 1.05},
      "$description": "The headline of a feed post",
      "$extensions": {"brand": {"css": {"tracking": "-0.02em"}, "case": "sentence", "made_for": "social, at 1080 wide",
                                "source": "posts 1-8", "confidence": "inferred"}}
    }
  }
}
```

A family named from a picture is `inferred`, names its `category` with certainty and two `candidates`
without, so a check can say "consistent with a neo-grotesk" instead of claiming a font a picture cannot prove.
Where the brand writes a figure the standard cannot hold (tracking in em), `$value` holds the px figure and
`$extensions.brand.css` the brand's.

## layout.tokens.json

Dimensions take `px` or `rem` only. A relative figure, which is how most social layout is measured, goes in
`$extensions.brand.relative`, with the px at the frame it was measured on.

```json
{
  "margin": {
    "frame": {
      "$type": "dimension",
      "$value": {"value": 76, "unit": "px"},
      "$description": "The margin on every side of a post",
      "$extensions": {"brand": {"relative": "7% of the frame's width", "frame": "1080 x 1350", "source": "posts 1-8", "confidence": "observed"}}
    }
  },
  "radius": {
    "none": {
      "$type": "dimension",
      "$value": {"value": 0, "unit": "px"},
      "$description": "Square corners on buttons and images",
      "$extensions": {"brand": {"source": "site.json", "confidence": "observed"}}
    }
  },
  "logo": {
    "width": {
      "$type": "dimension",
      "$value": {"value": 130, "unit": "px"},
      "$description": "The wordmark's width on a post, bottom left",
      "$extensions": {"brand": {"relative": "12% of the frame's width", "frame": "1080 x 1350", "source": "posts 1-8", "confidence": "observed"}}
    }
  }
}
```

Keep it small: this is the kit a check is run against, not a full design system. A site's own spacing scale can
come across whole when `site` finds one in its CSS variables.
