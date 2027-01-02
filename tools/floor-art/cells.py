# The pictures for the page of one cell (site/app/cell-page.js): a robot with what it works beside, larger than on the floor,
# and the same cell opened up, so that a reading can be shown on the part it belongs to.
#
#   python cells.py <outdir> [name ...] [--samples 48] [--scale .4]   draws them
#   python cells.py --pack <outdir>                                 saves site/img/cell/ and writes site/app/cell-art.js
#
# The machines and robots are the floor's own (models.py). A cell has two pictures in one projection: shut, and open, without
# the covers of the robot's joints and the machine, which lies exactly over the first. With them go the points
# where the parts are (joints, gripper, tool, fixture, machine), worked out from the models, so a mark never has to be
# placed by hand. Needs the SimReady models (README.md).
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
import models
import render as R
from kit import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
# Pixels a metre, shut and open: what fills the page for a robot on its own, and for one with a machine.
SCALE = {'tend': (210, 500), 'one': (270, 560), 'arm': (370, 740)}
PAD = .3                                   # room round a picture for its shadow, in units of the picture plane
JOINT = ['j0', 'j1', 'j2', 'j3', 'j4', 'j5', 'grip']


def world(M, p):
    return M.stack[-1] @ Vector(p)


def sheds(M, since, gone):
    """Takes covers off: every part made since that gone(box) names, box being its lowest and highest corner."""
    keep = []
    inv = M.stack[-1].inverted()
    kit.bpy.context.view_layer.update()
    for i, o in enumerate(M.objs):
        if i >= since:
            c = [inv @ o.matrix_world @ Vector(q) for q in o.bound_box]
            lo, hi = Vector([min(p[k] for p in c) for k in range(3)]), Vector([max(p[k] for p in c) for k in range(3)])
            if gone(lo, hi):
                kit.bpy.data.objects.remove(o)
                continue
        keep.append(o)
    M.objs[:] = keep


def arm(name, tool=None):
    """One of the floor's robots at its own origin. tool: the part that is its tool, where it isn't a gripper."""
    def make(M, pts):
        M.spots = None
        models.MODELS[name](M)
        for k, p in zip(JOINT, M.spots):
            pts[tool if k == 'grip' and tool else k] = world(M, p)
    return make


TRAY = lambda lo, hi: abs(lo.z - .5) < .02 and hi.z < .6 and hi.x - lo.x > 1.2        # the chip tray, which would float


def mill(M, pts):
    n = len(M.objs)
    models.MODELS['mill'](M)
    if M.open:
        # The front, the right-hand cover and everything hung on them come off; so does the front of the spindle's head.
        M.box(-.74, -.62, .28, 1.1, 1.2, .29, 'stone', .02)
        sheds(M, n, lambda lo, hi: TRAY(lo, hi) or (lo.z > .05 and hi.y < -.7 and hi.z > .3) or (lo.x > .55) or (lo.y < -.85 and lo.z > .25 and hi.x < -.7) or (abs(hi.z - lo.z - .58) < .03 and hi.x - lo.x < .5) or (abs(lo.z - 1.66) < .02 and hi.x < .2))
        c = Vector((-.24, -.37, 0))
        st = kit.mat('steel', rough=.3, metal=.6)
        at = lambda z: c + Vector((0, 0, z))
        M.box(-.44, -.2, 1.5, .4, .34, .58, 'rose', .02)
        M.shell(at(1.5), at(2.08), .17, .15, models.SEEN, 170, 'rose')
        M.cyl(at(1.5), at(2.08), .035, st)
        for z in (1.53, 1.6, 1.86):
            M.cyl(at(z), at(z + .05), .13, 'steel2', c=.004)
            M.cyl(at(z + .012), at(z + .038), .135, st, c=.002)
        M.cyl(at(1.68), at(1.84), .105, 'umber')
        for i in range(14):
            a = 2 * np.pi * i / 14
            d = Vector((np.cos(a), np.sin(a), 0)) * .11
            M.capsule(at(1.7) + d, at(1.82) + d, .02, 'brass', n=10)
    pts.update(tool=world(M, (-.24, -.37, 1.24)), fixture=world(M, (-.3, -.5, 1.02)), machine=world(M, (-.24, .1, 2.0)) if M.open else world(M, (.85, -.9, 1.75)), spindle=world(M, (-.24, -.45, 1.7)))


def lathe(M, pts):
    n = len(M.objs)
    models.MODELS['lathe'](M)
    if M.open:
        M.box(-.56, -.24, .27, 1.3, .56, .32, 'stone', .02)
        sheds(M, n, lambda lo, hi: TRAY(lo, hi) or (hi.y < -.62 and lo.z > .25) or (hi.x < -.54 and lo.z > .25) or (lo.x > .7 and lo.z > .25 and hi.x < 1.5) or (lo.z > 1.5) or (lo.y < -.5 and hi.y > .5 and hi.z > 1.5) or (lo.y < -.68 and lo.z > .45 and hi.z < 1.7 and lo.x > .1))
        st = kit.mat('steel', rough=.3, metal=.6)
        c = Vector((-.56, -.2, 1.06))
        at = lambda d: c + Vector((d, 0, 0))
        M.box(-1.24, -.5, .27, .68, 1.1, .42, 'stone', .02)                 # the headstock's foot
        M.shell(at(-.62), at(-.02), .24, .205, models.SEEN, 160, 'stone')
        M.cyl(at(-.68), at(.02), .07, st)
        for d in (-.58, -.16, -.08):
            M.cyl(at(d), at(d + .06), .19, 'steel2', c=.004)
            M.cyl(at(d + .015), at(d + .045), .197, st, c=.002)
        M.cyl(at(-.46), at(-.22), .13, 'umber')
        for i in range(14):
            a = 2 * np.pi * i / 14
            d = Vector((0, np.cos(a), np.sin(a))) * .15
            M.capsule(at(-.44) + d, at(-.24) + d, .028, 'brass', n=10)
    pts.update(tool=world(M, (.4, -.12, 1.22)), fixture=world(M, (-.33, -.3, 1.12)), machine=world(M, (-.9, -.2, 1.4)) if M.open else world(M, (-.95, -.6, 1.45)), spindle=world(M, (-.85, -.3, 1.15)))


def plain(name, spot, **more):
    def make(M, pts):
        models.MODELS[name](M)
        pts['machine'] = world(M, spot)
        for k, p in more.items():
            pts[k] = world(M, p)
    return make


def put(make, x=0, y=0):
    return lambda M, pts: _at(make, M, pts, x, y)


def _at(make, M, pts, x, y):
    with M.at(x, y):
        make(M, pts)


def prop(name, x, y):
    return ('prop', put(lambda M, pts: models.MODELS[name](M), x, y))


# A cell: what stands in it, each with where it stands in metres. X runs to the lower right, -Y to the lower left. A prop
# has no reading of its own.
CELLS = {
    'tend-mill': [mill, put(arm('arm-tend'), -.5, -1.9), prop('pallet-totes', 1.45, -2)],
    'tend-lathe': [lathe, put(arm('arm-tend'), -1, -1.9), prop('pallet-bars', 1.5, -2.05)],
    'tend-machine': [plain('machine', (.5, -.6, 1.3)), put(arm('arm-tend'), -.3, -1.75), prop('pallet-totes', 1.6, -1.8)],
    'deburr': [arm('arm-deburr', 'tool')],
    'weld': [arm('arm-weld', 'tool'), ('prop', put(plain('welder', (0, 0, .7)), -1.55, .5))],
    'pack': [arm('arm-pack')],
    'pallet': [arm('arm-pallet')],
    'arm': [arm('arm')],
    'mill': [mill], 'lathe': [lathe], 'machine': [plain('machine', (.5, -.6, 1.3))],
    'belt': [plain('belt', (1.0, -.3, .6))], 'rollers': [plain('rollers', (1.0, -.3, .6))],
    'palletiser': [plain('palletiser', (.1, 0, 2.3))], 'welder': [plain('welder', (0, 0, .7))],
}
FIX = {'deburr': (.6, -.55, .87), 'weld': (.35, -.5, .95), 'pack': (.66, -.42, .9), 'pallet': (1.05, -.8, .5), 'arm': (.7, -.5, .87)}
OPEN = ['tend-mill', 'tend-lathe', 'tend-machine', 'deburr', 'weld', 'pack', 'pallet', 'arm', 'mill', 'lathe']


def project(p, F, ss):
    r, u, back, k = kit.VIEWS['iso']
    s = F['s']
    return [(p.dot(r) - F['x0']) * s / ss, (F['y1'] - p.dot(u)) * s / ss]


def draw(name, out, samples, scale=1, shut=None):
    """One picture of a cell. shut: what the first picture said, for the open one, which is laid over it."""
    R.SS = ss = 1 if shut else 2
    sc = kit.studio(samples, 'iso')
    M, pts = kit.Model(name), {}
    M.open = bool(shut)
    for part in CELLS[name]:
        if isinstance(part, tuple):
            got = {}
            part[1](M, got)
            pts.update({'welder': got['machine']} if 'machine' in got else {})
        else:
            part(M, pts)
    if name in FIX:
        pts['fixture'] = Vector(FIX[name])
    kind = 'tend' if name.startswith('tend') or name == 'palletiser' else 'arm' if name in FIX or name == 'welder' else 'one'
    ppm = int(SCALE[kind][1 if shut else 0] * scale)
    F = kit.frame(M.objs, 'iso', ppm * ss, PAD)
    k = kit.VIEWS['iso'][3]
    s = ppm * ss / k                       # kit.frame's own scale
    F.update(s=s, x0=-F['ax'] / s, y1=F['ay'] / s)
    me = kit.bpy.data.meshes.new('ground')
    g = kit.bpy.data.objects.new('ground', me)
    me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(kit.mat('#E9DDC4', mottle=0, wash=0))
    sc.collection.objects.link(g)
    g.visible_camera = False
    import tempfile
    from scipy import ndimage as nd
    tmp = tempfile.mkdtemp()
    ch = R.shoot(os.path.join(tmp, 'a.exr'), True)
    C = R.rgba(ch)
    al = np.clip(C[..., 3], 0, 1)
    rgb = R.srgb(C[..., :3] / np.maximum(al, 1e-4)[..., None])
    big, fine, _ = R.lines(ch, ppm * ss)
    painted = R.over(R.over(rgb, R.INK, fine * .42), R.INK, big * .62)
    cover = np.maximum(al, big * .62 * (nd.grey_dilation(al, 3) > .02))
    tag = f'{name}{".open" if shut else ""}'
    R.down(np.dstack([painted, cover])).save(f'{out}/{tag}.png')
    # ax, ay: where the cell's own floor point falls in the picture.
    info = dict(w=F['w'] // ss, h=F['h'] // ss, ppm=ppm, ax=F['ax'] / ss, ay=F['ay'] / ss, pts={a: project(p, F, ss) for a, p in pts.items()})
    W = [o.matrix_world @ Vector(c) for o in M.objs for c in o.bound_box]
    info['box'] = [min(p.x for p in W), min(p.y for p in W), max(p.x for p in W), max(p.y for p in W)]
    # Its shadow on the floor, caught at a quarter of the size.
    for o in M.objs:
        o.visible_camera = False
    g.visible_camera, g.is_shadow_catcher = True, True
    sc.render.resolution_percentage = 25
    sc.cycles.samples = 16            # denoised, and a shadow is soft
    S = nd.gaussian_filter(np.clip(R.rgba(R.shoot(os.path.join(tmp, 'b.exr')))[..., 3], 0, 1), .7)
    S = np.clip((S - .03) / .97, 0, 1)
    Image.fromarray((np.dstack([np.broadcast_to(R.SHADE, S.shape + (3,)), S * .78]) * 255 + .5).astype(np.uint8), 'RGBA').save(f'{out}/{tag}.shade.png')
    json.dump(info, open(f'{out}/{tag}.json', 'w'))
    print(tag, info['w'], info['h'], flush=True)
    return info


def stand(d, tag):
    """A picture with its shadow under it, the shadow fading out before the picture's edge, which would cut it straight."""
    pic, sh = Image.open(f'{d}/{tag}.png').convert('RGBA'), Image.open(f'{d}/{tag}.shade.png').convert('RGBA')
    w, h = pic.size
    r = .34 * json.load(open(f'{d}/{tag}.json'))['ppm']
    ease = lambda n: np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / r, 0, 1)
    fade = np.minimum(ease(h)[:, None], ease(w)[None])
    px = np.array(sh.resize(pic.size, Image.LANCZOS))
    px[..., 3] = (px[..., 3] * fade * fade * (3 - 2 * fade)).astype('uint8')
    full = Image.fromarray(px)
    full.alpha_composite(pic)
    return full


def pack(d):
    """Saves each cell shut (its shadow under it) and open, and writes what the page needs to know of them."""
    import hashlib
    to = os.path.join(ROOT, 'site', 'img', 'cell')
    os.makedirs(to, exist_ok=True)
    rows = []
    for name in CELLS:
        if not os.path.exists(f'{d}/{name}.json'):
            print('not drawn yet:', name)
            continue
        a = json.load(open(f'{d}/{name}.json'))
        full = stand(d, name)
        full.save(f'{to}/{name}.webp', quality=84, method=6)
        v = hashlib.sha1(open(f'{to}/{name}.webp', 'rb').read()).hexdigest()[:8]
        n1 = lambda x: round(x, 1)
        row = f"  '{name}': {{ w: {a['w']}, h: {a['h']}, ppm: {a['ppm']}, at: [{n1(a['ax'])}, {n1(a['ay'])}], box: {json.dumps([round(x, 2) for x in a['box']])}, v: '{v}', pts: {json.dumps({k: [n1(x) for x in p] for k, p in a['pts'].items()})}"
        if os.path.exists(f'{d}/{name}.open.json'):
            b = json.load(open(f'{d}/{name}.open.json'))
            stand(d, f'{name}.open').save(f'{to}/{name}-open.webp', quality=82, method=6)
            k = a['ppm'] / b['ppm']
            row += f", open: {json.dumps([n1(a['ax'] - b['ax'] * k), n1(a['ay'] - b['ay'] * k), n1(b['w'] * k), n1(b['h'] * k)])}, openPts: {json.dumps({q: [n1(a['ax'] + (p[0] - b['ax']) * k), n1(a['ay'] + (p[1] - b['ay']) * k)] for q, p in b['pts'].items()})}"
        rows.append(row + ' },')
    open(os.path.join(ROOT, 'site', 'app', 'cell-art.js'), 'w').write(f"""// Generated by tools/floor-art/cells.py: do not edit. The pictures of a cell, shut and opened up, in site/img/cell/.
//   w, h: the picture's size; at: where the cell's own floor point falls; box: the floor it takes in metres (x0, y0, x1, y1)
//   pts: where its parts are; open: where the open picture lies over it; openPts: where the parts are once it is open
export const CELL = {{
""" + '\n'.join(rows) + '\n};\n')


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == '--pack':
        pack(a[1])
        sys.exit()
    opt = {'samples': 48, 'scale': 1.}
    for k, cast in (('samples', int), ('scale', float)):
        if f'--{k}' in a:
            i = a.index(f'--{k}')
            opt[k] = cast(a[i + 1])
            del a[i:i + 2]
    only = [x for x in ('--shut', '--open') if x in a]
    a = [x for x in a if x not in only]
    os.makedirs(a[0], exist_ok=True)
    for n in a[1:] or CELLS:
        if '--open' not in only:
            draw(n, a[0], **opt)
        if n in OPEN and '--shut' not in only:
            draw(n, a[0], shut=True, **opt)
