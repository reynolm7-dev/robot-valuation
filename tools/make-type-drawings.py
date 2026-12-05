"""Line drawings of each kind of robot, for pages that need a picture of a type rather than a model.
Writes site/img/types/<kind>.svg, and <kind>-small.svg for thumbnails. Mid-grey lines read on both the dark and light themes.
Run from the repo root: python3 tools/make-type-drawings.py"""
import math, os

INK = "#8E9196"
W, H = 240, 180
GROUND = 158


def tube(pts, w):
    """A link drawn as an outlined bar between joint centres, like the listing drawings."""
    out = []
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        a = math.atan2(y2 - y1, x2 - x1)
        dx, dy = -math.sin(a) * w / 2, math.cos(a) * w / 2
        out.append(f'<path d="M{x1+dx:.1f} {y1+dy:.1f}L{x2+dx:.1f} {y2+dy:.1f}M{x1-dx:.1f} {y1-dy:.1f}L{x2-dx:.1f} {y2-dy:.1f}"/>')
    return "".join(out)


def joint(x, y, r):
    return f'<circle cx="{x}" cy="{y}" r="{r}"/><circle cx="{x}" cy="{y}" r="{max(1.5, r/3):.1f}"/>'


def box(x, y, w, h):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}"/>'


def line(x1, y1, x2, y2):
    return f'<path d="M{x1} {y1}L{x2} {y2}"/>'


def ground():
    return f'<path d="M16 {GROUND}H224"/>' + "".join(f'<path d="M{x} {GROUND}l-6 8"/>' for x in range(28, 224, 14))


ROBOTS = {
    # A collaborative arm: slim links, round joints, tool pointing down
    "cobot": ("Collaborative robot (cobot)",
              box(96, 140, 32, 18) + tube([(112, 140), (112, 62)], 14) + tube([(112, 62), (176, 62)], 12)
              + tube([(176, 62), (176, 96)], 10) + joint(112, 128, 9) + joint(112, 62, 10) + joint(176, 62, 8)
              + joint(176, 98, 6) + line(176, 104, 176, 118) + line(170, 118, 182, 118)),
    # A six-axis industrial arm: heavy base and turret, angled upper arm, forearm forward
    "industrial": ("Six-axis industrial robot",
                   box(84, 146, 52, 12) + box(94, 128, 32, 18) + tube([(110, 122), (132, 52)], 20)
                   + tube([(132, 52), (196, 64)], 14) + joint(110, 122, 12) + joint(132, 52, 10)
                   + box(194, 56, 12, 16) + line(206, 64, 218, 64) + line(218, 58, 218, 70)),
    # A palletiser: four axes, parallelogram arm, the tool always hangs level over the pallet
    "palletiser": ("Palletising robot",
                   box(60, 146, 50, 12) + box(70, 124, 30, 22) + tube([(85, 118), (100, 50)], 16)
                   + tube([(100, 50), (178, 50)], 12) + line(95, 118, 116, 58) + joint(85, 118, 10)
                   + joint(100, 50, 9) + joint(178, 50, 7) + line(178, 57, 178, 96) + box(164, 96, 28, 8)
                   + box(150, 124, 56, 34) + line(150, 141, 206, 141) + line(178, 124, 178, 158)),
    # A SCARA: a column with two arms that swing flat, and a quill that moves up and down
    "scara": ("SCARA robot",
              box(70, 136, 40, 22) + box(80, 64, 20, 72) + tube([(90, 64), (148, 64)], 16)
              + tube([(148, 64), (196, 64)], 14) + joint(90, 64, 10) + joint(148, 64, 9)
              + line(196, 46, 196, 120) + line(190, 46, 202, 46) + line(190, 120, 202, 120)),
    # A delta: three parallel arms hanging from a frame, for fast light picking
    "delta": ("Delta robot",
              line(40, 30, 200, 30) + box(84, 30, 72, 16) + tube([(96, 46), (72, 76)], 8) + tube([(144, 46), (168, 76)], 8)
              + tube([(120, 46), (120, 72)], 8) + line(72, 76, 108, 120) + line(80, 76, 112, 120) + line(168, 76, 132, 120)
              + line(160, 76, 128, 120) + line(118, 72, 116, 120) + line(122, 72, 124, 120) + box(104, 120, 32, 8)
              + line(120, 128, 120, 140) + box(52, 140, 136, 18)),
    # A mobile robot: a low base on wheels, here carrying a small arm
    "mobile": ("Mobile robot",
               box(52, 112, 136, 34) + line(52, 124, 188, 124) + joint(76, 148, 9) + joint(164, 148, 9)
               + box(100, 100, 28, 12) + tube([(114, 100), (114, 58)], 10) + tube([(114, 58), (158, 58)], 9)
               + joint(114, 100, 6) + joint(114, 58, 7) + joint(158, 58, 6) + line(158, 64, 158, 80)),
    # A humanoid: torso, head and two arms, standing
    "humanoid": ("Humanoid robot",
                 box(106, 18, 28, 26) + line(106, 30, 134, 30) + box(100, 48, 40, 52) + tube([(100, 54), (82, 96)], 10)
                 + tube([(140, 54), (158, 96)], 10) + joint(100, 54, 5) + joint(140, 54, 5)
                 + tube([(110, 100), (106, 156)], 12) + tube([(130, 100), (134, 156)], 12) + joint(110, 128, 5) + joint(130, 128, 5)),
}


def svg(name, label, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="Line drawing of a {label.lower()}">'
            f'<g fill="none" stroke="{INK}" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter">{ground()}{body}</g></svg>\n')


def icon(label, body):
    """The same drawing for small sizes: cropped to the robot, heavier lines, no hatching under the ground line."""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="30 8 196 160" width="196" height="160" role="img" aria-label="Line drawing of a {label.lower()}">'
            f'<g fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="square" stroke-linejoin="miter"><path d="M30 {GROUND}H226"/>{body}</g></svg>\n')


os.makedirs("site/img/types", exist_ok=True)
for name, (label, body) in ROBOTS.items():
    with open(f"site/img/types/{name}.svg", "w") as f:
        f.write(svg(name, label, body))
    with open(f"site/img/types/{name}-small.svg", "w") as f:
        f.write(icon(label, body))
print(len(ROBOTS), "drawings written")
