# Packs the pictures render.py made into the sheets the app loads, and writes what the map needs to know about each.
#
#   python pack.py <pictures dir> [--top <dir of the same seen from above>] [--quality 82]
#   python pack.py --george <dir>
#
# Sheets, by what is on a floor, so a page fetches only its own: hall (the arcade), tend, pack, join, fleet. Each is saved
# four ways in site/img/floor/: painted and inked, full size (96 pixels a metre) and half size (-s), all with the same
# layout, so changing between them is a change of file name. The painted sheets hold the shadows too.
# site/app/floor-art.js is written from the same data: where each picture is on its sheet, where the floor point it stands
# on falls, its outline for clicks and the box it fills on the floor.
# --top adds the sheet for the plan, everything seen from straight above with its shadow already under it: top.webp,
# top-s.webp and site/app/floor-top.js.
# --george packs George, Halberd's assistant, who stands in a niche at the foot of the app's menu. <dir> holds the six frames
# of George waking, at the open menu's size (l0 to l5) and the folded one's (s0 to s5), and the close-up (face). Saved in
# site/img/drawn/: george.webp and george-s.webp at rest, george-wake.webp and george-wake-s.webp with the other five
# frames in a row, and george-face.webp, the head that stands beside what George says.
import argparse
import hashlib
import json
import math
import os

import numpy as np
import scipy.ndimage as nd
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
IMG, JS, TOP = os.path.join(ROOT, 'site', 'img', 'floor'), os.path.join(ROOT, 'site', 'app', 'floor-art.js'), os.path.join(ROOT, 'site', 'app', 'floor-top.js')
C = math.cos(math.pi / 6)
BAY = 2.4                                  # one bay of the arcade, metres (models.py)
SHEETS = {
    'tend': ['arm-tend', 'lathe', 'mill', 'pallet-bars', 'pallet-totes'],
    'pack': ['arm-pack', 'arm-pallet', 'arm-deburr', 'belt', 'belt-2', 'rollers', 'rollers-2', 'palletiser', 'pallet-cartons'],
    'join': ['arm-weld', 'welder', 'arm', 'machine', 'pallet-steel'],
    'fleet': ['amr', 'amr-cart', 'amr-tote', 'amr-pallet', 'humanoid', 'humanoid-bench', 'humanoid-tote', 'rack', 'rack-side', 'charger', 'workbench'],
}
RAMP = 6                                   # pixels over which one bay of wall blends into the last


class Cut:
    """One picture to place on a sheet: its painted and inked pixels, or a shadow (half the pixels a metre)."""

    def __init__(self, key, img, ink, ax, ay):
        self.key, self.img, self.ink, self.ax, self.ay = key, img, ink, ax, ay

    def trim(self):
        a = np.asarray(self.img)[..., 3] if self.ink is None else np.maximum(np.asarray(self.img)[..., 3], np.asarray(self.ink)[..., 3])
        ys, xs = np.where(a > 2)
        x0, y0, x1, y1 = xs.min() // 2 * 2, ys.min() // 2 * 2, xs.max() + 1, ys.max() + 1
        x1, y1 = x0 + (x1 - x0 + 1) // 2 * 2, y0 + (y1 - y0 + 1) // 2 * 2

        def cut(i):
            c = Image.new('RGBA', (int(x1 - x0), int(y1 - y0)), (0, 0, 0, 0))
            c.paste(i.crop((int(x0), int(y0), min(int(x1), i.width), min(int(y1), i.height))), (0, 0))
            return c
        self.img, self.ink = cut(self.img), self.ink and cut(self.ink)
        self.ax, self.ay = self.ax - float(x0), self.ay - float(y0)
        return self


def load(d, name):
    i = json.load(open(f'{d}/{name}.json'))
    pic = [Image.open(f'{d}/{name}{s}.png').convert('RGBA') for s in ('', '.ink', '.shade')]
    pic[2] = tidy(pic[2])
    return i, pic


def tidy(shade):
    """A shadow without the few stray pixels the renderer sometimes leaves in a corner, which would make its cut far too big."""
    a = np.array(shade)
    areas, _ = nd.label(a[..., 3] > 1, np.ones((3, 3)))
    stray = np.bincount(areas.ravel()) < 100
    stray[0] = False
    a[stray[areas], 3] = 0
    return Image.fromarray(a, 'RGBA')


def strip(img, x0, x1, fade):
    """The upright slice x0..x1 of a picture, with RAMP pixels to spare each side; the edge `fade` ('l' or 'r') comes in
    gradually, so a slice laid over the end of the last one leaves no seam. Returns the slice and its left edge."""
    a, b = int(math.floor(x0 - RAMP / 2)), int(math.ceil(x1 + RAMP / 2))
    c = np.zeros((img.height, b - a, 4), np.float32)
    s0, s1 = max(a, 0), min(b, img.width)
    c[:, s0 - a:s1 - a] = np.asarray(img, np.float32)[:, s0:s1]
    x = np.arange(b - a) + .5
    k = np.clip(x / RAMP, 0, 1) if fade == 'l' else np.clip((b - a - x) / RAMP, 0, 1) if fade == 'r' else np.ones(b - a)
    c[..., 3] *= k
    return Image.fromarray((c + .5).astype(np.uint8), 'RGBA'), a


def shadow(img, x0, x1, left=True):
    """The same slice of a shadow, which is seen through: over each join one side comes in as the other goes, so that
    laid one over the other they are exactly as dark as the shadow is there. left: whether the left edge is a join too."""
    a, b = int(round(x0 - RAMP / 2)), int(round(x1 + RAMP / 2))
    c = np.zeros((img.height, b - a, 4), np.float32)
    s0, s1 = max(a, 0), min(b, img.width)
    c[:, s0 - a:s1 - a] = np.asarray(img, np.float32)[:, s0:s1]
    x, al = np.arange(b - a) + .5, c[..., 3] / 255
    if left:
        al = al * np.clip(x / RAMP, 0, 1)
    t = np.clip((x - (b - a - RAMP)) / RAMP, 0, 1)
    al = np.where(t > 0, 1 - (1 - al) / (1 - al * t + 1e-9), al)
    c[..., 3] = al * 255
    return Image.fromarray((c + .5).clip(0, 255).astype(np.uint8), 'RGBA'), a


def hall(d):
    """The arcade as a bay that repeats, its two ends and the corner pier; the shaded wall's shadow as a bay too."""
    out = []
    ix, (px, kx, _) = load(d, 'wall-x')
    iy, (py, ky, sy) = load(d, 'wall-y')
    ppm = ix['ppm']
    w = BAY * C * ppm
    for key, i, p, k, a, b, fade, ref in (
            ('x-bay', ix, px, kx, 1, 2, 'l', 1), ('x-end', ix, px, kx, 3, 9, 'l', 3),
            ('y-bay', iy, py, ky, -2, -1, 'r', 1), ('y-end', iy, py, ky, -9, -3, 'r', 3)):
        x0, x1 = max(-RAMP, i['ax'] + a * w), min(i['w'] + RAMP, i['ax'] + b * w)
        side = 1 if key[0] == 'x' else -1
        img, left = strip(p, x0, x1, fade)
        ink, _ = strip(k, x0, x1, fade)
        out.append(Cut(key, img, ink, i['ax'] + side * ref * w - left, i['ay'] + ref * BAY * .5 * ppm).trim())
    ic, (pc, kc, _) = load(d, 'corner')
    out.append(Cut('corner', pc, kc, ic['ax'], ic['ay']).trim())
    # The shaded wall's shadow runs to the right, a bay and a half long: far enough from the open end it repeats with the
    # wall. The end is a piece of its own, and takes the last bay and a half.
    s = iy['shade']
    ws = BAY * C * s['ppm']
    img, left = shadow(sy, s['ax'] - 1.5 * ws, s['ax'] - .5 * ws)
    out.append(Cut('y-bay.sh', img, None, s['ax'] - .5 * ws - left, s['ay'] + .5 * BAY * .5 * s['ppm']).trim())
    img, left = shadow(sy, 0, s['ax'] - 1.5 * ws, left=False)
    out.append(Cut('y-end.sh', img, None, s['ax'] - 3 * ws - left, s['ay'] + 3 * BAY * .5 * s['ppm']).trim())
    return out, {}


def crown(img, name):
    """Where the pole of a mark meets a picture. A robot arm's own highest point, found by its ochre paint: its stand,
    screen or parts can be taller. The top of a humanoid's head. Anything else: its outline above its middle."""
    a = np.asarray(img, np.float32)
    r, g, b, solid = a[..., 0], a[..., 1], a[..., 2], a[..., 3] > 200
    if name.startswith('arm') or name.startswith('humanoid'):
        part = solid & (r > 170) & (r - b > 70) & (r - g > 22) & (r - g < 80) if name.startswith('arm') else solid
        y = int(np.argmax(part.sum(1) >= 5))
        return float(np.where(part[y])[0].mean()), float(y)
    x = int(np.where(solid.any(0))[0][[0, -1]].mean())
    return float(x), float(np.argmax(solid[:, x - 2:x + 3].sum(1) >= 3))


def pictures(d, names):
    out, info = [], {}
    for n in names:
        i, (p, k, s) = load(d, n)
        c = Cut(n, p, k, i['ax'], i['ay'])
        c.trim()
        dx, dy = i['ax'] - c.ax, i['ay'] - c.ay
        info[n] = dict(hull=[[round(x - dx), round(y - dy)] for x, y in i['hull']], box=[round(v, 2) for v in i['box']])
        x, y = crown(p, n)
        info[n]['top'] = [round(x - dx), round(y - dy)]
        out += [c, Cut(n + '.sh', s, None, i['shade']['ax'], i['shade']['ay']).trim()]
    return out, info


def shelve(cuts, gap=4):
    """Tallest first on shelves, at the sheet width that wastes least."""
    cuts = sorted(cuts, key=lambda c: (-c.img.height, -c.img.width))
    best = None
    for W in range(max(c.img.width for c in cuts) + 2 * gap, 1500, 16):
        x, y, h, at, wide = gap, gap, 0, [], 0
        for c in cuts:
            if x + c.img.width + gap > W:
                x, y, h = gap, y + h + gap, 0
            at.append((x, y))
            x += c.img.width + gap
            x += x % 2
            h = max(h, c.img.height + c.img.height % 2)
            wide = max(wide, x)
        H = y + h + gap
        if H <= 2000 and (best is None or wide * H + 40 * abs(wide - H) < best[0]):
            best = (wide * H + 40 * abs(wide - H), wide + wide % 2, H + H % 2, at)
    return best[1], best[2], list(zip(cuts, best[3]))


def above(d, names):
    """The same things seen from straight above, each laid over its own shadow."""
    out = []
    for n in names:
        i, (p, _, s) = load(d, n)
        r, ds = i['ppm'] / i['shade']['ppm'], i['shade']
        x, y = i['ax'] - ds['ax'] * r, i['ay'] - ds['ay'] * r
        w, h = round(ds['w'] * r), round(ds['h'] * r)
        x0, y0 = math.floor(min(0, x)), math.floor(min(0, y))
        c = Image.new('RGBA', (math.ceil(max(i['w'], x + w)) - x0, math.ceil(max(i['h'], y + h)) - y0), (0, 0, 0, 0))
        c.paste(s.resize((w, h), Image.BICUBIC), (round(x) - x0, round(y) - y0))
        c.alpha_composite(p, (-x0, -y0))
        out.append(Cut(n, c, None, i['ax'] - x0, i['ay'] - y0).trim())
    return out


def plan(d, q):
    names = [n for v in SHEETS.values() for n in v]
    W, H, placed = shelve(above(d, names))
    full, small = Image.new('RGBA', (W, H), (0, 0, 0, 0)), Image.new('RGBA', (W // 2, H // 2), (0, 0, 0, 0))
    at = {}
    for c, (x, y) in placed:
        full.paste(c.img, (x, y))
        small.paste(c.img.resize((max(1, round(c.img.width / 2)), max(1, round(c.img.height / 2))), Image.LANCZOS), (x // 2, y // 2))
        at[c.key] = [x, y, c.img.width, c.img.height, round(c.ax, 1), round(c.ay, 1)]
    sizes = [save(im, f'{IMG}/top{t}.webp', q) for im, t in ((full, ''), (small, '-s'))]
    v = hashlib.sha256(b''.join(open(f'{IMG}/top{t}.webp', 'rb').read() for t in ('', '-s'))).hexdigest()[:8]
    rows = ',\n'.join(f"  '{k}': {json.dumps(a, separators=(',', ':'))}" for k, a in sorted(at.items()))
    open(TOP, 'w').write(f"""// Generated by tools/floor-art/pack.py: do not edit. What stands on the factory floor, seen from straight above, for the
// plan on the Map page. The sheet is site/img/floor/top.webp (and top-s.webp at half size), {json.load(open(f'{d}/arm.json'))['ppm']} pixels a metre, as in
// floor-art.js: x, y, width, height on the sheet, then where the picture's own floor point falls in it.
export const TOP_SHEET = [{W}, {H}, '{v}'];
export const TOP = {{
{rows},
}};
""")
    print(f'top: {W}x{H}, {len(placed)} pictures, KB {sizes[0] / 1024:.0f} and {sizes[1] / 1024:.0f}; {os.path.getsize(TOP) / 1024:.1f} KB of data')


def save(sheet, path, q):
    sheet.save(path, 'WEBP', quality=q, alpha_quality=90, method=6, exact=False)
    return os.path.getsize(path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir', nargs='?')
    ap.add_argument('--top')
    ap.add_argument('--george')
    ap.add_argument('--quality', type=int, default=82)
    o = ap.parse_args()
    if o.george:
        george(o.george)
    if not o.dir:
        return
    os.makedirs(IMG, exist_ok=True)
    meta, art, total = {}, {}, 0
    for sheet, names in {'hall': None, **SHEETS}.items():
        cuts, info = hall(o.dir) if names is None else pictures(o.dir, names)
        W, H, placed = shelve(cuts)
        full, ink = Image.new('RGBA', (W, H), (0, 0, 0, 0)), Image.new('RGBA', (W, H), (0, 0, 0, 0))
        small, sink = Image.new('RGBA', (W // 2, H // 2), (0, 0, 0, 0)), Image.new('RGBA', (W // 2, H // 2), (0, 0, 0, 0))
        for c, (x, y) in placed:
            half = (max(1, round(c.img.width / 2)), max(1, round(c.img.height / 2)))
            full.paste(c.img, (x, y))
            small.paste(c.img.resize(half, Image.LANCZOS), (x // 2, y // 2))
            at = [x, y, c.img.width, c.img.height, round(c.ax, 1), round(c.ay, 1)]
            if c.ink:
                ink.paste(c.ink, (x, y))
                sink.paste(c.ink.resize(half, Image.LANCZOS), (x // 2, y // 2))
                art.setdefault(c.key, {}).update(s=sheet, at=at, **info.get(c.key, {}))
            else:
                art.setdefault(c.key[:-3], {}).update(sh=at)
        sizes = [save(im, f'{IMG}/{sheet}{tag}.webp', o.quality) for im, tag in ((full, ''), (small, '-s'), (ink, '-ink'), (sink, '-ink-s'))]
        total += sum(sizes)
        v = hashlib.sha256(b''.join(open(f'{IMG}/{sheet}{t}.webp', 'rb').read() for t in ('', '-s', '-ink', '-ink-s'))).hexdigest()[:8]
        meta[sheet] = [W, H, v]
        print(f'{sheet}: {W}x{H}, {len(placed)} pictures, KB painted {sizes[0] / 1024:.0f} and {sizes[1] / 1024:.0f}, inked {sizes[2] / 1024:.0f} and {sizes[3] / 1024:.0f}')

    def js(v):
        return json.dumps(v, separators=(',', ':'))
    rows = ',\n'.join(f"  '{k}': {{ s: '{a['s']}', at: {js(a['at'])}" + (f", sh: {js(a['sh'])}" if 'sh' in a else '')
                      + (f", box: {js(a['box'])}, hull: {js(a['hull'])}" if 'box' in a else '') + (f", top: {js(a['top'])}" if 'top' in a else '') + ' }' for k, a in sorted(art.items()))
    open(JS, 'w').write(f"""// Generated by tools/floor-art/pack.py: do not edit. The factory floor's pictures, modelled and rendered from code
// (tools/floor-art/). Sheets are in site/img/floor/: [width, height, version].
//   at: x, y, width, height on the sheet, then where the picture's own floor point falls in it
//   sh: the same for its shadow, drawn at half the pixels a metre
//   box: the room it takes on the floor, metres from that point: left, back, right, front, height
//   hull: its outline, for clicks; top: where the pole of a mark meets it
export const PPM = {ppm_of(o.dir)};
export const BAY = {BAY};
export const SHEETS = {js(meta)};
export const ART = {{
{rows}
}};
""")
    print(f'{total / 1024:.0f} KB in all; {os.path.getsize(JS) / 1024:.1f} KB of data')
    if o.top:
        plan(o.top, o.quality)


def george(d):
    """George at rest, the waking frames in a row, all cut to one box so nothing shifts, and the head on its own."""
    out = os.path.join(IMG, '..', 'drawn')
    for size, tag in (('l', ''), ('s', '-s')):
        ims = [Image.open(f'{d}/{size}{i}/george.png').convert('RGBA') for i in range(6)]
        a = np.max([np.asarray(im)[..., 3] for im in ims], 0)
        ys, xs = np.where(a > 2)
        x0, y0, x1, y1 = int(xs.min()) // 2 * 2, int(ys.min()) // 2 * 2, int(xs.max()) + 1, int(ys.max()) + 1
        w, h = (x1 - x0 + 1) // 2 * 2, (y1 - y0 + 1) // 2 * 2
        cut = [im.crop((x0, y0, x0 + w, y0 + h)) for im in ims]
        row = Image.new('RGBA', (w * 5, h), (0, 0, 0, 0))
        for i, im in enumerate(cut[1:]):
            row.paste(im, (i * w, 0))
        a, b = save(cut[0], f'{out}/george{tag}.webp', 86), save(row, f'{out}/george-wake{tag}.webp', 80)
        print(f'george{tag}: {w}x{h}, {a / 1024:.1f} KB at rest, {b / 1024:.1f} KB waking')
    f = Image.open(f'{d}/face/george.png').convert('RGBA')
    k = json.load(open(f'{d}/face/george.json'))['ppm'] / 300
    x, y, r = 308 * k, 256 * k, 74 * k                       # the middle of the camera head, awake
    f = f.crop((round(x - r), round(y - r), round(x + r), round(y + r))).resize((112, 112), Image.LANCZOS)
    print(f'face: 112x112, {save(f, f"{out}/george-face.webp", 88) / 1024:.1f} KB')


def ppm_of(d):
    return json.load(open(f'{d}/arm.json'))['ppm']


if __name__ == '__main__':
    main()
