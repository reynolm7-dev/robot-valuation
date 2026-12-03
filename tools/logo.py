"""Draws the Assay logo (the stamped name plate) and the square A plate.
Run from site/brand/: python3 ../../tools/logo.py. Writes the six SVGs and inline.json (for core.js and the pages)."""
import json
# Heavy plate-steel glyphs on a 14 x 24 grid. Counters are narrow slots, as if cut with a saw.
G = {
 "A": "M0 24V5L5 0H9L14 5V24H8V16.5H6V24ZM6 12.5H8V7L7 6L6 7Z",
 "S": "M3 0H11L14 3V7H5.5V9.2H11L14 12.2V21L11 24H3L0 21V17H8.5V14.8H3L0 11.8V3Z",
 "Y": "M0 0H6V8.5L7 9.5L8 8.5V0H14V11L11 14V24H3V14L0 11Z",
}
GAP = 2.2
def word(x0, y0):
    return "".join(f'<path transform="translate({x0 + i*(14+GAP):g} {y0:g})" d="{G[c]}"/>' for i, c in enumerate("ASSAY"))
def rivets(w, h, s=3, hole=1):
    out = ""
    for x in (0, w - s):
        for y in (0, h - s):
            m = (s - hole) / 2
            out += f'<path d="M{x:g} {y:g}h{s:g}v{s:g}h-{s:g}ZM{x+m:g} {y+m:g}v{hole:g}h{hole:g}v-{hole:g}Z"/>'
    return out
def frame(w, h, inset=1.5, t=1.1):
    a, b = inset, inset + t
    return f'<path d="M{a:g} {a:g}H{w-a:g}V{h-a:g}H{a:g}ZM{b:g} {b:g}V{h-b:g}H{w-b:g}V{b:g}Z"/>'
WW = 5*14 + 4*GAP          # word width 79
W, H = 93, 33
def lockup(color):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="Assay">'
            f'<g fill="{color}" fill-rule="evenodd">{frame(W,H)}{rivets(W,H)}{word((W-WW)/2, (H-24)/2)}</g></svg>')
def badge(color):
    s = 1.85
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" role="img" aria-label="Assay">'
            f'<g fill="{color}" fill-rule="evenodd">{frame(64,64,2.5,2)}{rivets(64,64,5.5,1.8)}'
            f'<path transform="translate({32-7*s:g} {32-12*s:g}) scale({s:g})" d="{G["A"]}"/></g></svg>')
def inline(svg, w, h):
    return svg.replace(' role="img" aria-label="Assay"', ' aria-hidden="true"').replace(' xmlns="http://www.w3.org/2000/svg"', '').replace(f' width="{w}" height="{h}"', '')
cols = {"brass": "#F9A800", "ink": "#000000", "bone": "#F0F0EE"}
for k, c in cols.items():
    open(f"assay-logo-{k}.svg", "w").write(lockup(c) + "\n")
    open(f"assay-hallmark-{k}.svg", "w").write(badge(c) + "\n")
json.dump({"lockup": inline(lockup("currentColor"), W, H), "badge": inline(badge("currentColor"), 64, 64)}, open("inline.json", "w"))
