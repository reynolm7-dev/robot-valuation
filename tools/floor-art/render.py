# Renders one model as cut-out pictures: painted (for the live floor), inked (for plans) and its shadow on the floor.
#
#   python render.py <outdir> [name ...] [--samples 96] [--ppm 110] [--view iso|top]
#
# Each model gives <name>.png (painted), <name>.ink.png, <name>.shade.png and <name>.json: size, pixels a metre, where
# the model's origin falls, and an outline to click on. Drawn at twice the size and brought down, so lines stay fine.
# --view top looks straight down, for the floor plan, with the light from the top left as on a printed plan.
import json
import math
import os
import sys
import tempfile
import time

import bpy
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
from scipy.spatial import ConvexHull

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
import models

SS = 3                                     # drawn this many times larger, then brought down (--ss 2 for a quick look)
INK, LAPIS = np.array([51, 36, 26]) / 255, np.array([43, 69, 144]) / 255
SHADE = np.array([58, 41, 28]) / 255


def srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= .0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - .055)


def exr(path):
    import OpenEXR
    with OpenEXR.File(path) as f:
        return {k: np.array(c.pixels) for k, c in f.channels().items()}


def shoot(path, passes=False):
    sc = bpy.context.scene
    s = sc.render.image_settings
    s.file_format, s.color_mode, s.color_depth = 'OPEN_EXR_MULTILAYER', 'RGBA', '32'
    vl = sc.view_layers[0]
    vl.use_pass_normal = vl.use_pass_z = vl.use_pass_object_index = passes
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return exr(path)


def pick(ch, *names):
    for k, v in ch.items():
        if any(k.endswith(n) for n in names):
            return v
    raise KeyError(f'{names} not in {list(ch)}')


def rgba(ch):
    for k, v in ch.items():
        if k.endswith('Combined') and v.ndim == 3:
            return v
    return np.dstack([pick(ch, f'Combined.{c}') for c in 'RGBA'])


def xyz(ch):
    for k, v in ch.items():
        if k.endswith('Normal') and v.ndim == 3:
            return v
    return np.dstack([pick(ch, f'Normal.{c}') for c in 'XYZ'])


def lines(ch, ppm):
    """Two weights of ink: outlines where the depth jumps, fine lines where a part or a face ends."""
    z = np.minimum(pick(ch, 'Depth.V', 'Depth.Z', 'Depth'), 1e4).astype(np.float32)
    if z.ndim == 3:
        z = z[..., 0]
    N = xyz(ch)
    ix = pick(ch, 'IndexOB.X', 'IndexOB.V', 'IndexOB', 'Object Index.X', 'Object Index.V')
    if ix.ndim == 3:
        ix = ix[..., 0]
    a = rgba(ch)[..., 3]
    away = np.where(z > 1e3, 200., z)

    def step(f):
        out = np.zeros(z.shape, np.float32)
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            q = np.roll(f, (-dy, -dx), (0, 1))
            d = np.abs(q - f)
            out = np.maximum(out, d if d.ndim == 2 else np.sqrt((d ** 2).sum(-1)))
        return out
    # Depth along a sloping face changes evenly; an outline is where that slope breaks.
    lap = np.zeros(z.shape, np.float32)
    for dy, dx in ((0, 1), (1, 0)):
        lap = np.maximum(lap, np.abs(np.roll(away, (-dy, -dx), (0, 1)) + np.roll(away, (dy, dx), (0, 1)) - 2 * away))
    out = np.clip((lap - .035) / .10, 0, 1)
    part = (step(ix.astype(np.float32)) > .5).astype(np.float32)
    crease = np.clip((step(N) - .28) / .5, 0, 1)
    fine = np.maximum(part * .8, crease * .75)
    big = nd.grey_dilation(out, footprint=nd.generate_binary_structure(2, 2))
    return np.clip(nd.gaussian_filter(big, .9) * 1.15, 0, 1), nd.gaussian_filter(nd.grey_dilation(fine, footprint=nd.generate_binary_structure(2, 1)), .8), a


def down(img):
    h, w = img.shape[:2]
    return Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA').resize((w // SS, h // SS), Image.LANCZOS)


def over(col, ink, k):
    return col * (1 - k[..., None]) + ink * k[..., None]


def render(name, out, samples=96, ppm=110, view='iso', shade=True):
    t0 = time.time()
    sc = kit.studio(samples, view)
    M = kit.Model(name)
    meta = models.MODELS[name](M) or {}
    F = kit.frame(M.objs, view, ppm * SS)
    tmp = tempfile.mkdtemp()
    # The floor is there for its light, out of the camera's sight.
    import bmesh
    me = bpy.data.meshes.new('ground')
    g = bpy.data.objects.new('ground', me)
    s = 60
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    me.materials.append(kit.mat('#E9DDC4', mottle=0, wash=0))
    sc.collection.objects.link(g)
    g.visible_camera = False
    ch = shoot(os.path.join(tmp, 'a.exr'), True)
    C = rgba(ch)
    al = np.clip(C[..., 3], 0, 1)
    rgb = srgb(C[..., :3] / np.maximum(al, 1e-4)[..., None])
    big, fine, _ = lines(ch, ppm * SS)
    rng = np.random.default_rng(7)
    grain = nd.gaussian_filter(rng.standard_normal(al.shape), 1.1)
    grain = 1 + grain / grain.std() * .012
    painted = over(over(rgb * grain[..., None], INK, fine * .42), INK, big * .62)
    # An outline sits half outside the shape, so it needs its own cover.
    cover = np.maximum(al, big * .62 * (nd.grey_dilation(al, 3) > .02))
    down(np.dstack([painted, cover])).save(f'{out}/{name}.png')
    # Inked: the same drawing in lapis line on paper, with three quiet tones for the way each face looks.
    N = xyz(ch)
    tone = .955 + .045 * np.clip(N[..., 2], 0, 1) - .05 * np.clip(N[..., 0], 0, 1)
    paper = np.array([250, 245, 233]) / 255 * tone[..., None]
    inked = over(over(paper, LAPIS, fine * .62), LAPIS, big * .95)
    down(np.dstack([inked, np.maximum(al, big * .95)])).save(f'{out}/{name}.ink.png')
    info = dict(name=name, w=F['w'] // SS, h=F['h'] // SS, ppm=ppm, ax=round(F['ax'] / SS, 1), ay=round(F['ay'] / SS, 1))
    hull = ConvexHull(np.array(F['pts']))
    H = [np.array(F['pts'][i]) / SS for i in hull.vertices]
    while len(H) > 9:                      # drop the corners that matter least
        area = [abs(np.cross(H[i] - H[i - 1], H[(i + 1) % len(H)] - H[i - 1])) for i in range(len(H))]
        H.pop(int(np.argmin(area)))
    info['hull'] = [[round(float(p[0]), 1), round(float(p[1]), 1)] for p in H]
    info.update(meta)
    W = [o.matrix_world @ kit.Vector(c) for o in M.objs for c in o.bound_box]
    info['box'] = [round(v, 2) for v in (min(p.x for p in W), -max(p.y for p in W), max(p.x for p in W), -min(p.y for p in W), max(p.z for p in W))]
    # The shadow alone: the model hidden from the camera, its shadow caught on the floor. Soft, so half the size will do.
    if shade:
        for o in M.objs:
            o.visible_camera = False
        g.visible_camera, g.is_shadow_catcher = True, True
        r, u, back, k = kit.VIEWS[view]
        reach = max(v.z for o in M.objs for v in [o.matrix_world @ kit.Vector(c) for c in o.bound_box]) * .95
        xs = [p[0] for p in F['pts']]
        # A wider picture that holds the shadow's reach to the right and behind.
        ext = reach * ppm / 2
        W0, H0 = F['w'] / SS / 2, F['h'] / SS / 2
        padl, padt, padr, padb = 26, 26, int(ext * 1.15) + 26, 26 if view == 'iso' else int(ext * .8) + 26
        w, h = int(W0 + padl + padr) // 2 * 2, int(H0 + padt + padb) // 2 * 2
        cam = sc.camera
        sx = ppm / 2 / k
        cam.data.ortho_scale = w / sx
        ax, ay = F['ax'] / SS / 2 + padl, F['ay'] / SS / 2 + padt
        cx, cy = (w / 2 - ax) / sx, (ay - h / 2) / sx
        c = r * cx + u * cy + back * 60
        cam.matrix_world = kit.Matrix.Translation(c) @ kit.Matrix(((r.x, u.x, back.x, 0), (r.y, u.y, back.y, 0), (r.z, u.z, back.z, 0), (0, 0, 0, 1)))
        sc.render.resolution_x, sc.render.resolution_y = w, h
        sc.cycles.samples = 64
        S = np.clip(rgba(shoot(os.path.join(tmp, 'b.exr')))[..., 3], 0, 1)
        S = nd.gaussian_filter(S, .7)
        S = np.clip((S - .03) / .97, 0, 1)            # nothing where the light barely changes, with no edge to it
        Image.fromarray((np.dstack([np.broadcast_to(SHADE, S.shape + (3,)), S * .78]) * 255 + .5).astype(np.uint8), 'RGBA').save(f'{out}/{name}.shade.png')
        info['shade'] = dict(w=w, h=h, ax=round(ax, 1), ay=round(ay, 1), ppm=ppm / 2)
    json.dump(info, open(f'{out}/{name}.json', 'w'))
    print(f'{name}: {info["w"]}x{info["h"]}, {len(M.objs)} parts, {time.time() - t0:.0f} s', flush=True)
    return info


if __name__ == '__main__':
    a = sys.argv[1:]
    opt = {}
    for k, cast in (('--samples', int), ('--ppm', int), ('--view', str), ('--ss', int)):
        if k in a:
            i = a.index(k)
            opt[k[2:]] = cast(a[i + 1])
            del a[i:i + 2]
    SS = opt.pop('ss', SS)
    out, names = a[0], a[1:] or list(models.MODELS)
    os.makedirs(out, exist_ok=True)
    for n in names:
        render(n, out, **opt)
