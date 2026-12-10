"""Draws the Halberd logo as SVG files. Run: python3 tools/halberd-logo.py path/to/GrenzeGotisch-Bold.ttf

Three marks, each in four inks (brass, the site's accent, for dark grounds; forge, the first orange; ink for light grounds
and print; bone for photographs):
  halberd-crest-*.svg     a heater shield with a halberd cut through it, inside a thin inner border (64 x 72)
  halberd-wordmark-*.svg  "Halberd" drawn from Grenze Gotisch Bold outlines, so it never depends on a font loading
  halberd-lockup-*.svg    the crest beside the wordmark, for headers and documents

The wordmark comes from Grenze Gotisch (Renata Polastri and Omnibus-Type, SIL Open Font License 1.1), which allows
drawing a logo from its outlines. Needs: pip install fonttools
Writes to brand-kit/brand/ and copies the forge crest to site/brand/ for the favicon.
"""
import sys, pathlib
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parent.parent
KIT, SITE = ROOT / "brand-kit" / "brand", ROOT / "site" / "brand"
INKS = {"brass": "#f9a800", "forge": "#e8823a", "ink": "#16171b", "bone": "#f4f0e8"}

# ---- The crest: a shield, a halberd cut out of it, a thin inner border cut out too ----------------------------
SHIELD = "M4 4H60V31C60 50 47 62 32 70C17 62 4 50 4 31Z"
INNER = "M7.5 7.5H56.5V31C56.5 47.5 45 58 32 65.5C19 58 7.5 47.5 7.5 31Z"   # drawn as a 1.4 stroke
HALBERD = [
    "M32 9L34.6 17H29.4Z",                                   # spike
    "M30.6 16.5H33.4V68H30.6Z",                              # shaft
    "M33.4 18.5L45 15C50.5 20.5 50.5 31.5 45 37L33.4 33.5Z",  # axe blade, curved edge to the right
    "M30.6 21L20 17.5L23.5 23.5L30.6 27Z",                    # back hook
    "M29.2 35.5H34.8V38H29.2Z",                              # collar
]

def crest_body(ink, uid):
    cut = "".join(f'<path d="{d}" fill="#000"/>' for d in HALBERD)
    return (f'<mask id="{uid}"><path d="{SHIELD}" fill="#fff"/><path d="{INNER}" fill="none" stroke="#000" stroke-width="1.4"/>{cut}</mask>'
            f'<path d="{SHIELD}" fill="{ink}" mask="url(#{uid})"/>')

def crest(ink):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 72" width="64" height="72" role="img" aria-label="Halberd"><title>Halberd</title>{crest_body(ink, "c")}</svg>\n'

# ---- The wordmark: glyph outlines from the font, kerned by its advance widths -----------------------------------
def wordmark_path(font_path, text="Halberd"):
    f = TTFont(font_path)
    gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
    upm, asc = f["head"].unitsPerEm, f["hhea"].ascent
    pen, x = SVGPathPen(gs), 0
    for ch in text:
        g = cmap[ord(ch)]
        gs[g].draw(TransformPen(pen, (1, 0, 0, -1, x, asc)))   # flip y: fonts go up, SVG goes down
        x += hmtx[g][0]
    # Tight box: measure with a bounds pen
    from fontTools.pens.boundsPen import BoundsPen
    bp, x2 = BoundsPen(gs), 0
    for ch in text:
        g = cmap[ord(ch)]; gs[g].draw(TransformPen(bp, (1, 0, 0, -1, x2, asc))); x2 += hmtx[g][0]
    x0, y0, x1, y1 = bp.bounds
    return pen.getCommands(), (x0, y0, x1 - x0, y1 - y0), upm

def main(font_path):
    KIT.mkdir(parents=True, exist_ok=True)
    d, (bx, by, bw, bh), upm = wordmark_path(font_path)
    for name, ink in INKS.items():
        (KIT / f"halberd-crest-{name}.svg").write_text(crest(ink))
        pad = bh * 0.04
        (KIT / f"halberd-wordmark-{name}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{bx - pad:.0f} {by - pad:.0f} {bw + 2 * pad:.0f} {bh + 2 * pad:.0f}" '
            f'width="{(bw + 2 * pad) / 10:.0f}" height="{(bh + 2 * pad) / 10:.0f}" role="img" aria-label="Halberd"><title>Halberd</title>'
            f'<path d="{d}" fill="{ink}"/></svg>\n')
        # Lockup: crest as tall as the wordmark's box, a gap of a quarter of that, then the word.
        s = bh / 72                                  # crest scale so its 72 units match the word's height
        gap = bh * 0.28
        cw = 64 * s
        W, H = cw + gap + bw, bh
        (KIT / f"halberd-lockup-{name}.svg").write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" width="{W / 10:.0f}" height="{H / 10:.0f}" role="img" aria-label="Halberd"><title>Halberd</title>'
            f'<g transform="scale({s:.4f})">{crest_body(ink, "l")}</g>'
            f'<path transform="translate({cw + gap - bx:.1f} {-by:.1f})" d="{d}" fill="{ink}"/></svg>\n')
    for name in ("forge", "brass"): (SITE / f"halberd-crest-{name}.svg").write_text((KIT / f"halberd-crest-{name}.svg").read_text())
    print("Wrote", len(INKS) * 3, "files to", KIT.relative_to(ROOT), "and the forge and brass crests to", SITE.relative_to(ROOT))

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "GrenzeGotisch-Bold.ttf")
