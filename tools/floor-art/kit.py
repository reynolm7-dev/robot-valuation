# The modelling kit for the factory floor's pictures: a few solids, the brand's paints, one light, one camera.
#
# Everything is built in metres at real size. X runs toward the lower right of the picture, -Y toward the lower left,
# Z up, so a machine's front faces -Y (the lit side) and its long side lies along X. The camera is true isometric, the
# same projection site/app/floor-view.js uses, so a picture drops onto the drawn floor at the model's origin.
#
# Runs on Blender's Python module (pip install bpy). Authoring only: nothing here runs on the site.
import math
import bpy
from mathutils import Matrix, Vector

# ---- Paints: the brand kit's tempera colours (site/brand/assay.css) and the ones a factory needs beside them.
PAINT = dict(
    cream='#F0E6D2', vellum='#F8F1E3', stone='#CFC3AB', clay='#A8937A', umber='#5A4736', ink='#33281F', rubber='#3B312A',
    ochre='#C99C4B', gold='#DDBD7C', brass='#B4873A', lapis='#2F4C9C', lapis2='#5C78B8',
    verte='#6F8052', verte2='#94A276', slate='#5F7896', slate2='#8CA0B8', rose='#C49A86', rose2='#AD7D69',
    steel='#B9B4A8', steel2='#8E897E', wood='#C79F66', wood2='#A87F4B', card='#CBAE88', card2='#D8C29E', tape='#E9DABB',
    gesso='#F6F0E4', cope='#DCD1BC', serena='#C3BDB2', serena2='#ADA69B', serena3='#D3CDBB', serena4='#C9C3B0', tondo='#3A57A6', pane='#DDE3E4', sage='#93A07C',
    cotto='#E6D0B4', cotto2='#DEC4A5', cotto3='#E9DAC0', glass='#40505A', dark='#2A221B', screen='#6E8FD0', lamp='#FFE9B8', sack='#D9CDB4',
)


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c) + (1,)


_mats = {}


def mat(name, rough=.72, metal=0., spec=.28, emit=0., mottle=.05, clear=0., alpha=1., wash=.38):
    """A paint: the colour with a slow mottle and a fine grain like tempera on gesso, and a darker wash in the corners."""
    key = (name, rough, metal, spec, emit, mottle, clear, alpha, wash)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt, L = m.node_tree, m.node_tree.links
    b = nt.nodes['Principled BSDF']
    col = lin(PAINT.get(name, name))
    new = nt.nodes.new
    geo = new('ShaderNodeNewGeometry')
    n1, n2 = new('ShaderNodeTexNoise'), new('ShaderNodeTexNoise')
    n1.inputs['Scale'].default_value, n1.inputs['Detail'].default_value, n1.inputs['Distortion'].default_value = 3.2, 6, .6
    n2.inputs['Scale'].default_value, n2.inputs['Detail'].default_value = 60, 2
    L.new(geo.outputs['Position'], n1.inputs['Vector'])
    L.new(geo.outputs['Position'], n2.inputs['Vector'])
    ramp = new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value, ramp.inputs['From Max'].default_value = .3, .7
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 1 - mottle, 1 + mottle
    L.new(n1.outputs['Fac'], ramp.inputs['Value'])
    fine = new('ShaderNodeMapRange')
    fine.inputs['From Min'].default_value, fine.inputs['From Max'].default_value = .3, .7
    fine.inputs['To Min'].default_value, fine.inputs['To Max'].default_value = 1 - mottle * .35, 1 + mottle * .35
    L.new(n2.outputs['Fac'], fine.inputs['Value'])
    k = new('ShaderNodeMath')
    k.operation = 'MULTIPLY'
    L.new(ramp.outputs[0], k.inputs[0])
    L.new(fine.outputs[0], k.inputs[1])
    ao = new('ShaderNodeAmbientOcclusion')
    ao.samples, ao.inputs['Distance'].default_value = 6, .22
    w = new('ShaderNodeMapRange')
    w.inputs['From Min'].default_value, w.inputs['From Max'].default_value = .25, 1
    w.inputs['To Min'].default_value, w.inputs['To Max'].default_value = 1 - wash, 1
    L.new(ao.outputs['AO'], w.inputs['Value'])
    k2 = new('ShaderNodeMath')
    k2.operation = 'MULTIPLY'
    L.new(k.outputs[0], k2.inputs[0])
    L.new(w.outputs[0], k2.inputs[1])
    mul = new('ShaderNodeVectorMath')
    mul.operation = 'SCALE'
    mul.inputs[0].default_value = col[:3]
    L.new(k2.outputs[0], mul.inputs['Scale'])
    L.new(mul.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec
    b.inputs['Coat Weight'].default_value = clear
    if emit:
        b.inputs['Emission Color'].default_value = col
        b.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
    _mats[key] = m
    return m


# ---- The model being built: a stack of transforms and the objects made so far.
class Model:
    def __init__(s, name):
        s.name, s.stack, s.objs, s.n, s.key, s.keys, s.open = name, [Matrix()], [], 0, None, {}, False

    def at(s, x=0, y=0, z=0, turn=0, k=1):
        """with M.at(...): parts placed inside are moved, turned (degrees about z) and scaled together."""
        return _At(s, Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(k, 4))

    def tilt(s, p, axis, deg):
        """Turn what is built inside about an axis through the point p."""
        return _At(s, Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis)) @ Matrix.Translation([-v for v in p]))

    def one(s, key):
        """with M.one('wall'): parts made inside are drawn as one piece, with no line where they meet."""
        return _One(s, key)

    def index(s):
        if s.key is None:
            return s.n % 30000
        return s.keys.setdefault(s.key, 30001 + len(s.keys))

    def mesh(s, verts, faces, m, angle=32):
        s.n += 1
        me = bpy.data.meshes.new(f'{s.name}{s.n}')
        me.from_pydata([tuple(v) for v in verts], [], faces)
        me.validate()
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(angle))
        me.materials.append(m if not isinstance(m, str) else mat(m))
        o = bpy.data.objects.new(me.name, me)
        o.matrix_world = s.stack[-1].copy()
        o.pass_index = s.index()
        bpy.context.scene.collection.objects.link(o)
        s.objs.append(o)
        return o

    # -- solids
    def box(s, x, y, z, w, d, h, m, b=.012, seg=2):
        """A box from its low corner, with softened edges."""
        import bmesh
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            v.co = (x + (v.co.x + .5) * w, y + (v.co.y + .5) * d, z + (v.co.z + .5) * h)
        b = min(b, w * .45, d * .45, h * .45)
        if b > 0:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=.5, affect='EDGES')
        vs = [v.co.copy() for v in bm.verts]
        bm.verts.index_update()
        fs = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        return s.mesh(vs, fs, m, 25)

    def cbox(s, cx, cy, z, w, d, h, m, b=.012, seg=2):
        """A box centred on (cx, cy), standing at height z."""
        return s.box(cx - w / 2, cy - d / 2, z, w, d, h, m, b, seg)

    def cbox_on(s, p, up, face, w, d, h, m, b=.012):
        """A box centred on p whose height runs along up and whose depth runs along face."""
        up, face = Vector(up).normalized(), Vector(face).normalized()
        side = up.cross(face).normalized()
        o = s.box(-w / 2, -d / 2, -h / 2, w, d, h, m, b)
        o.matrix_world = s.stack[-1] @ Matrix.Translation(p) @ Matrix(((side.x, face.x, up.x, 0), (side.y, face.y, up.y, 0), (side.z, face.z, up.z, 0), (0, 0, 0, 1)))
        return o

    def prism(s, pts, axis, a, b, m, bev=.012):
        """A flat outline pushed along an axis from a to b. pts are (p, q) in the plane: x: (y, z), y: (x, z), z: (x, y)."""
        def P(p, t):
            return {'x': (t, p[0], p[1]), 'y': (p[0], t, p[1]), 'z': (p[0], p[1], t)}[axis]
        n = len(pts)
        import bmesh
        bm = bmesh.new()
        lo, hi = [bm.verts.new(P(p, a)) for p in pts], [bm.verts.new(P(p, b)) for p in pts]
        bm.faces.new(lo)
        bm.faces.new(hi[::-1])
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bev:
            bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .5], offset=bev, segments=2, profile=.5, affect='EDGES')
        bm.verts.index_update()
        vs = [v.co.copy() for v in bm.verts]
        fs = [[v.index for v in f.verts] for f in bm.faces]
        bm.free()
        return s.mesh(vs, fs, m, 25)

    def turned(s, profile, p, axis, m, n=44, angle=32):
        """A turned part: profile [(radius, distance along axis)] spun about the axis through p."""
        ax = Vector(axis).normalized()
        t = Vector((0, 0, 1)) if abs(ax.z) < .9 else Vector((1, 0, 0))
        e1 = ax.cross(t).normalized()
        e2 = ax.cross(e1)
        vs, fs, rings = [], [], []
        for r, h in profile:
            c = Vector(p) + ax * h
            if r < 1e-6:
                rings.append([len(vs)])
                vs.append(c)
            else:
                rings.append(list(range(len(vs), len(vs) + n)))
                vs += [c + e1 * (r * math.cos(2 * math.pi * i / n)) + e2 * (r * math.sin(2 * math.pi * i / n)) for i in range(n)]
        for A, B in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                if len(A) == 1 and len(B) == 1:
                    break
                if len(A) == 1:
                    fs.append((A[0], B[j], B[i]))
                elif len(B) == 1:
                    fs.append((A[i], A[j], B[0]))
                else:
                    fs.append((A[i], A[j], B[j], B[i]))
        for R in (rings[0], rings[-1]):
            if len(R) > 1:
                fs.append(R)
        return s.mesh(vs, fs, m, angle)

    def cyl(s, a, b, r, m, r2=None, c=.006, n=44):
        """A round bar from point a to point b with a small chamfer at both ends."""
        a, b = Vector(a), Vector(b)
        L, r2 = (b - a).length, r if r2 is None else r2
        c = min(c, r * .4, r2 * .4, L * .3)
        return s.turned([(r - c, 0), (r, c), (r2, L - c), (r2 - c, L)], a, b - a, m, n)

    def shell(s, a, b, R, r, face, gap, m, k=1., n=40):
        """A round casing from a to b, R outside and r inside, with gap degrees of it cut away on the side that looks
        along face. k: how much narrower it is at b. The cut edges show its thickness."""
        a, b, ax = Vector(a), Vector(b), (Vector(b) - Vector(a)).normalized()
        e1 = Vector(face).normalized()
        e2 = ax.cross(e1)
        g = math.radians(gap) / 2
        vs, fs = [], []
        for i in range(n + 1):
            w = g + (2 * math.pi - 2 * g) * i / n
            d = e1 * math.cos(w) + e2 * math.sin(w)
            vs += [a + d * R, b + d * R * k, b + d * r * k, a + d * r]
        for i in range(n):
            p, q = i * 4, i * 4 + 4
            fs += [(p + j, q + j, q + (j + 1) % 4, p + (j + 1) % 4) for j in range(4)]
        fs += [(0, 1, 2, 3), (4 * n + 3, 4 * n + 2, 4 * n + 1, 4 * n)]
        return s.mesh(vs, fs, m, 30)

    def ball(s, p, r, m, k=(1, 1, 1), n=32):
        prof = [(r * math.sin(math.pi * i / 16), -r * math.cos(math.pi * i / 16)) for i in range(17)]
        prof[0], prof[-1] = (0, -r), (0, r)
        o = s.turned(prof, (0, 0, 0), (0, 0, 1), m, n, 60)
        o.matrix_world = s.stack[-1] @ Matrix.Translation(p) @ Matrix.Diagonal((*k, 1))
        return o

    def capsule(s, a, b, r, m, r2=None, n=36):
        """A limb: a round bar with domed ends."""
        a, b = Vector(a), Vector(b)
        L, r2 = (b - a).length, r if r2 is None else r2
        q = [i * math.pi / 16 for i in range(9)]
        prof = [(r * math.sin(t), -r * math.cos(t)) for t in q] + [(r2 * math.cos(t), L + r2 * math.sin(t)) for t in q]
        prof[0], prof[-1] = (0, -r), (0, L + r2)
        return s.turned(prof, a, b - a, m, n, 60)

    def tube(s, pts, r, m, smooth=True, closed=False, n=10):
        """A cable, hose or bent rail through the points."""
        P = [Vector(p) for p in pts]
        if smooth and len(P) > 2:
            out = []
            for i in range(len(P) - 1):
                p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
                for k in range(8):
                    t = k / 8
                    out.append(.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
            P = out + [P[-1]]
        s.n += 1
        cu = bpy.data.curves.new(f'{s.name}{s.n}', 'CURVE')
        cu.dimensions, cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = '3D', r, 4, True
        sp = cu.splines.new('POLY')
        sp.points.add(len(P) - 1)
        for q, p in zip(sp.points, P):
            q.co = (*p, 1)
        sp.use_cyclic_u, sp.use_smooth = closed, True
        cu.materials.append(m if not isinstance(m, str) else mat(m))
        o = bpy.data.objects.new(cu.name, cu)
        o.matrix_world = s.stack[-1].copy()
        o.pass_index = s.index()
        bpy.context.scene.collection.objects.link(o)
        s.objs.append(o)
        return o

    def ring(s, p, axis, R, r, m, n=40):
        """A hoop of radius R and thickness r."""
        ax = Vector(axis).normalized()
        t = Vector((0, 0, 1)) if abs(ax.z) < .9 else Vector((1, 0, 0))
        e1 = ax.cross(t).normalized()
        e2 = ax.cross(e1)
        return s.tube([Vector(p) + e1 * (R * math.cos(2 * math.pi * i / n)) + e2 * (R * math.sin(2 * math.pi * i / n)) for i in range(n)], r, m, False, True)

    def bolts(s, pts, axis, r=.011, h=.009, m='steel2'):
        for p in pts:
            a = Vector(p)
            s.cyl(a, a + Vector(axis).normalized() * h, r, m, c=.002, n=12)


class _At:
    def __init__(s, M, T):
        s.M, s.T = M, T

    def __enter__(s):
        s.M.stack.append(s.M.stack[-1] @ s.T)
        return s.M

    def __exit__(s, *a):
        s.M.stack.pop()


class _One:
    def __init__(s, M, key):
        s.M, s.k = M, key

    def __enter__(s):
        s.was, s.M.key = s.M.key, s.k
        return s.M

    def __exit__(s, *a):
        s.M.key = s.was


# ---- Light and camera, the same for every picture.
SUN_FROM = Vector((-.62, -.60, .98))        # from the upper left of the picture, so fronts are lit and shadows fall right


def studio(samples=96, view='iso'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = 'CPU', samples, True, .02
    c.use_denoising, c.denoiser = True, 'OPENIMAGEDENOISE'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces = 5, 3, 3, 12
    c.film_exposure = 1.0
    sc.render.film_transparent = True
    sc.render.threads_mode = 'AUTO'
    sc.view_settings.view_transform, sc.view_settings.look = 'Standard', 'None'
    w = bpy.data.worlds.new('sky')
    sc.world, w.use_nodes = w, True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value, bg.inputs[1].default_value = lin('#EFECE6'), .76
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.angle, sun.color = 2.9, math.radians(8), lin('#FFF7EA')[:3]
    so = bpy.data.objects.new('sun', sun)
    from_ = dict(iso=SUN_FROM, top=Vector((-.62, .55, 1.25)), front=Vector((-.60, -.95, .92)))[view]
    so.rotation_euler = (-from_).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(so)
    cam = bpy.data.cameras.new('cam')
    cam.type, cam.sensor_fit, cam.clip_end = 'ORTHO', 'HORIZONTAL', 400
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    return sc


# The camera's axes on the picture plane: right, up and toward the viewer. front: level with it, looking down a little.
TILT = math.radians(9)
VIEWS = {
    'iso': (Vector((1, 1, 0)).normalized(), Vector((-1, 1, 2)).normalized(), Vector((1, -1, 1)).normalized(), math.sqrt(2 / 3)),
    'top': (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)), 1.),
    'front': (Vector((1, 0, 0)), Vector((0, math.sin(TILT), math.cos(TILT))), Vector((0, -math.cos(TILT), math.sin(TILT))), 1.),
}


def frame(objs, view='iso', ppm=220, pad=.05):
    """Aim the camera so the picture just holds the objects. Returns the picture's size in pixels and the pixel the
    model's origin falls on. ppm: pixels for a metre along a floor axis."""
    r, u, back, k = VIEWS[view]
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    xs, ys = [], []
    pts2 = []
    for o in objs:
        e = o.evaluated_get(dg)
        me = e.to_mesh()
        W = e.matrix_world
        for v in me.vertices:
            p = W @ v.co
            xs.append(p.dot(r))
            ys.append(p.dot(u))
            pts2.append((xs[-1], ys[-1]))
        e.to_mesh_clear()
    s = ppm / k                               # pixels a unit on the picture plane
    x0, x1, y0, y1 = min(xs) - pad, max(xs) + pad, min(ys) - pad, max(ys) + pad
    w, h = math.ceil((x1 - x0) * s / 4) * 4, math.ceil((y1 - y0) * s / 4) * 4
    x1, y0 = x0 + w / s, y1 - h / s
    sc = bpy.context.scene
    cam = sc.camera
    cam.data.ortho_scale = w / s
    c = r * ((x0 + x1) / 2) + u * ((y0 + y1) / 2) + back * 60
    cam.matrix_world = Matrix((r.to_4d(), u.to_4d(), back.to_4d(), (0, 0, 0, 1))).transposed()
    cam.matrix_world = Matrix.Translation(c) @ Matrix((( r.x, u.x, back.x, 0), (r.y, u.y, back.y, 0), (r.z, u.z, back.z, 0), (0, 0, 0, 1)))
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    return dict(w=w, h=h, ax=-x0 * s, ay=y1 * s, pts=[((x - x0) * s, (y1 - y) * s) for x, y in pts2])
