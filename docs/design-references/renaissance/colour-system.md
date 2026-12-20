# Halberd colour system: Venetian stone (proposal, December 2026)

Status: **built as a preview (phase 3, 20 December 2026)** in `site/app/venetian.css`. It applies wherever `data-look="venetian"` is set: always on the design system page (`#/system`), and across the app on a device that opened it with `?look=venetian` (`?look=off` turns it off). The charcoal-and-brass look stays the default until the rollout in phase 4. The research behind it is in [README.md](README.md) and [board.html](board.html).

Direction: *Venetian Renaissance meets modern industrial intelligence.* Warm light grounds, restrained Venetian blue, sophisticated neutral surfaces, fine separators. The paintings give the relationships between colours, never pictures for the interface.

## Where each colour comes from

| Token | Light | Night | Source |
|---|---|---|---|
| `--ground` | `#F1EEE7` | `#161B21` | Warm plaster and Istrian stone: the Creation of Adam fresco ground (sampled `#ccc4bd`) and the Annunciation's stone (`#d2caba`), lifted to a page tone |
| `--surface` | `#FAF8F4` | `#1E242B` | Lightest highlight of the same stone; raised panels, menus, dialogs |
| `--sunken` | `#E7E2D8` | `#11151A` | Shadowed stone; table heads, wells |
| `--rule` | `#D6CFC2` | `#323A43` | Fine separators, the thin incised lines of the Laurentian Library's pietra serena on plaster |
| `--ink` | `#1E2630` | `#ECE8DF` | Iron-gall ink, cooled towards lagoon blue so text stays neutral on a warm ground |
| `--muted` | `#5E5A54` | `#ABA69C` | Umber wash of the notebook drawings |
| `--accent` (Venetian blue) | `#24497A` | `#8DB0DD` | Ultramarine (lapis): the Virgin's mantle in the Virgin of the Rocks, Bacchus and Ariadne's sky, Uccello's dusk sky (`#4e556f`, `#566174` sampled), darkened for text |
| `--support` (verdigris green) | `#486A58` | `#8FBBA0` | Muted greens: Uccello's meadow (`#515854`, `#63706d`), the Annunciation's cypresses |
| `--gold` (text) | `#765819` | `#D4B06A` | Gold leaf and lead-tin yellow, darkened to read as text |
| `--gold-mark` (marks only) | `#9C7A36` | `#C9A55E` | The crest, one highlight per screen, never body text |
| `--terracotta` | `#9E4A2C` | `#E39A78` | Venetian roofs in the Procession in Piazza San Marco; red chalk; Uccello's harness. Decorative accent and one chart series only |
| `--st-ok` | `#3B6A44` | `#86C597` | Status: healthy (always with a square and a word) |
| `--st-watch` | `#875800` | `#E3B355` | Status: watch (triangle and a word) |
| `--st-act` | `#A8321F` | `#F08A6E` | Status: act now, vermilion (octagon and a word) |
| `--st-off` | `#5E5C58` | `#A3A09A` | Status: off, no data, pending |

## Rules

1. **60 / 30 / 10.** Ground and surface carry about 60% of a screen, stone neutrals (sunken, rules, muted text) about 30%, Venetian blue and status about 10%. Blue is for actions, links, focus and the current page only.
2. **Gold is precious.** The crest and at most one highlight per screen. Gold never marks status and never fills an area.
3. **Terracotta is not a status.** It appears in charts and illustration only. "Act now" is vermilion with an octagon and a word, so the two are never confused.
4. **Separators before boxes.** A 1px `--rule` line separates groups. A raised surface is used only for things that float (menus, dialogs, the asset panel), with a shadow of at most `0 1px 3px rgba(30,38,48,.06)`.
5. **Night is the same palette after dark,** not a different brand: deep lagoon ink instead of black, stone becomes ink, and blue lightens to keep contrast.
6. **No painting behind data.** Artwork never sits behind numbers, charts or tables.

## Chart series (in this order, never cycled)

| Slot | Light | Night | Name |
|---|---|---|---|
| 1 | `#2F64A8` | `#5B8FD0` | Ultramarine |
| 2 | `#C0882A` | `#C0882A` | Lead-tin gold |
| 3 | `#14958A` | `#14958A` | Verdigris |
| 4 | `#B4503A` | `#B4503A` | Terracotta |

A target line is `--muted`, dashed. One-hue ramps (heat, density) run from `--surface` to ultramarine. Five or more series fold into "Other" or small multiples.

## Contrast results

Checked with the WCAG 2 formula (script: `tools/checks` will get a `contrast` check in phase 3).

- **Light, on ground:** ink 13.2, muted 5.9, blue 7.8, green 5.2, gold 5.7, terracotta 5.2, ok 5.4, watch 5.3, act now 5.8, off 5.8, gold mark 3.5 (marks only). Surface text on a blue button 8.6.
- **Night, on ground:** ink 14.2, muted 7.1, blue 7.7, green 8.1, gold 8.4, terracotta 7.6, ok 8.6, watch 8.9, act now 7.1, off 6.6. Button text 7.0.
- **All 66 checks pass** on ground, surface and sunken in both themes: ink at least 7:1, every text and status colour at least 4.5:1, gold marks at least 3:1.
- **Chart series** pass the colour-vision validator (lightness band, chroma floor, adjacent-pair separation for protan, deutan and tritan, normal-vision floor, 3:1 on surface) in light mode. In night mode slot 1 uses the lighter ultramarine. Every chart keeps direct labels or a legend, so colour is never the only cue.

## Alternatives considered

| Name | Ground | Accent | Why not first |
|---|---|---|---|
| Istrian stone (cool) | `#EDEFEA` | `#1D4A73` | Cooler than the brief's "warm light backgrounds" |
| Leonardo parchment | `#F2ECDF` | `#2C4F7C` with red chalk `#8F3F26` | Most painterly, but yellow paper tires the eye on dense tables |
| Uccello lapis | `#F4F3EF` / white | `#22407C` | Crisp and graphic, but loses the warmth the brief asks for |

All three alternatives also pass 90 of 90 checks. Their full values are in the review page.
