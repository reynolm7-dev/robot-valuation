"""Draws the Halberd logo as SVG files. Run from the repo root: python3 tools/halberd-logo.py  (needs: pip install fonttools brotli)

  halberd-logo.svg   the halberd beside the name, in ink with the lapis and ochre mark, for light backgrounds
  halberd-mark.svg   the halberd alone, for small spaces
  Each also comes as -on-dark, for dark backgrounds, and as -ink, in one colour for print and stamps.

The mark is the header's own drawing (site/_parts/mark.html). The name is drawn from the outlines of Cormorant Garamond
SemiBold (the Cormorant Project Authors, SIL Open Font License 1.1), so a logo file never waits for a font.
Writes to brand-kit/brand/, and the mark to site/brand/halberd-mark.svg.
"""
import pathlib, re
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

ROOT = pathlib.Path(__file__).resolve().parent.parent
KIT, SITE = ROOT / "brand-kit" / "brand", ROOT / "site"
FONT = SITE / "brand" / "fonts" / "cormorant-garamond-latin.woff2"
# name, the halberd's blue, its two gold bands, the word (brand/assay.css: the light theme, the dark theme, ink alone)
INKS = [("", "#2B4590", "#8A5A12", "#2F251E"), ("-on-dark", "#9DB1E8", "#E0B46A", "#F4ECDB"), ("-ink", "#2F251E", "#2F251E", "#2F251E")]

part = (SITE / "_parts" / "mark.html").read_text()
BLUE = "".join(re.findall(r'<path d="([^"]+)"', part))
GOLD = re.search(r'class="g" d="([^"]+)"', part).group(1)

def mark(blue, gold): return f'<path fill="{blue}" d="{BLUE}"/><path fill="{gold}" d="{GOLD}"/>'

def kern(font, left, right):
    """The font's own spacing between two letters: the first pair rule that covers them."""
    gpos = font["GPOS"].table
    looks = {i for fr in gpos.FeatureList.FeatureRecord if fr.FeatureTag == "kern" for i in fr.Feature.LookupListIndex}
    for i in sorted(looks):
        for sub in gpos.LookupList.Lookup[i].SubTable:
            sub = getattr(sub, "ExtSubTable", sub)
            if sub.LookupType != 2 or left not in sub.Coverage.glyphs: continue
            if sub.Format == 1:
                for pair in sub.PairSet[sub.Coverage.glyphs.index(left)].PairValueRecord:
                    if pair.SecondGlyph == right: return getattr(pair.Value1, "XAdvance", 0) or 0
            else:
                a, b = sub.ClassDef1.classDefs.get(left, 0), sub.ClassDef2.classDefs.get(right, 0)
                v = sub.Class1Record[a].Class2Record[b].Value1
                if v is not None and getattr(v, "XAdvance", 0): return v.XAdvance
    return 0

def word(text="Halberd", weight=600):
    font = instantiateVariableFont(TTFont(FONT), {"wght": weight})
    glyphs, cmap, widths = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    pen, box, x, last = SVGPathPen(glyphs, ntos=lambda v: f"{v:.1f}".rstrip("0").rstrip(".")), BoundsPen(glyphs), 0, None
    for ch in text:
        g = cmap[ord(ch)]
        if last: x += kern(font, last, g)
        for p in (pen, box): glyphs[g].draw(TransformPen(p, (1, 0, 0, -1, x, 0)))   # the baseline is y = 0; fonts go up, SVG goes down
        x, last = x + widths[g][0], g
    return pen.getCommands(), box.bounds, font["OS/2"].sCapHeight

def svg(w, h, body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}" role="img" aria-label="Halberd"><title>Halberd</title>{body}</svg>\n'

def main():
    d, (x0, y0, x1, y1), cap = word()
    # As in the header: letters at 27 px beside a mark 31 px tall. In the drawing the word is set at 60 units to the em.
    em = 60; s = em / 1000; k = em * 31 / 27 / 72
    # The mark's own ink runs from x 19.5 to 51.5 and y 3 to 69 of its 64 x 72 box; the word starts a third of an em after it.
    mw, mh = 32 * k, 66 * k; gap = em * .2; W, H = round(mw + gap + (x1 - x0) * s, 1), round(mh, 1)
    base = H / 2 + cap * s / 2   # the capital's middle on the mark's middle
    KIT.mkdir(parents=True, exist_ok=True)
    for name, blue, gold, ink in INKS:
        (KIT / f"halberd-logo{name}.svg").write_text(svg(W, H, f'<g transform="translate({-19.5 * k:.2f} {-3 * k:.2f}) scale({k:.4f})">{mark(blue, gold)}</g>'
            f'<path fill="{ink}" transform="translate({mw + gap - x0 * s:.2f} {base:.2f}) scale({s:g})" d="{d}"/>'))
        (KIT / f"halberd-mark{name}.svg").write_text(svg(64, 72, mark(blue, gold)))
    (SITE / "brand" / "halberd-mark.svg").write_text((KIT / "halberd-mark.svg").read_text())
    print(f"6 files in {KIT.relative_to(ROOT)}, and the mark in site/brand; the logo is {W:g} x {H:g}")

if __name__ == "__main__": main()
