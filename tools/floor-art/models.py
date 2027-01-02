# Every machine, robot and fitting that can stand on the factory floor, built from the kit in real metres.
#
# A model stands on the floor (z = 0) with its origin where the map puts it, front toward -Y. No maker's marks: the
# robots, the CNC machines, the palletiser and the hall are our own drawings of ordinary equipment, not any maker's
# product. Racks, roller conveyors, chargers, welding sets, workbenches, pallets, cartons and totes are real models from
# NVIDIA SimReady Assets, repainted (simready.py).
import math
import os

from kit import Matrix, Vector, mat
from simready import put

MODELS = {}


def model(f):
    MODELS[f.__name__.rstrip('_').replace('_', '-')] = f
    return f


def rad(d):
    return d * math.pi / 180


# ---- Shared parts -----------------------------------------------------------------------------------------------
def feet(M, pts, h=.07, r=.045):
    for x, y in pts:
        M.cyl((x, y, 0), (x, y, .018), r, 'ink', c=.004, n=20)
        M.cyl((x, y, .014), (x, y, h + .02), r * .38, 'steel', c=.002, n=12)


def louvres(M, x, y, z, w, h, n, m='umber', axis='y', d=.012):
    """A row of vent slots on a face: axis is the way the face looks (-y or +x)."""
    for i in range(n):
        zz = z + h * i / n
        if axis == 'y':
            M.box(x, y - d, zz, w, d, h / n * .52, m, .003, 1)
        else:
            M.box(y, x, zz, d, w, h / n * .52, m, .003, 1)


def seam(M, x, y, z, w, h, m='umber', t=.006):
    """The thin dark gap round a door or panel on a front face."""
    for b in ((x, z, w, t), (x, z + h - t, w, t), (x, z, t, h), (x + w - t, z, t, h)):
        M.box(b[0], y - .003, b[1], b[2], .006, b[3], m, 0)


def handle(M, a, b, out, r=.011, m='steel'):
    a, b, o = Vector(a), Vector(b), Vector(out)
    M.tube([a, a + o, b + o, b], r, m, smooth=False)


def tower(M, x, y, z, h=.34):
    """A signal tower, its lamps unlit: the map's own marks say how a machine is."""
    M.cyl((x, y, z), (x, y, z + .02), .05, 'umber', n=20)
    M.cyl((x, y, z), (x, y, z + h * .45), .013, 'steel', n=12)
    z += h * .45
    for m in ('verte2', 'gold', 'rose2'):
        M.cyl((x, y, z), (x, y, z + .075), .036, mat(m, rough=.35, clear=.4), n=24)
        z += .078
    M.cyl((x, y, z), (x, y, z + .018), .037, 'umber', n=24)


def panel(M, w=.42, h=.5, screen=.5, keys=3):
    """A control panel standing in the x-z plane at the origin, facing -y: screen, keys, knobs."""
    M.box(-w / 2, 0, 0, w, .075, h, 'stone', .014)
    M.box(-w / 2 + .02, -.008, .02, w - .04, .012, h - .04, 'umber', .006)
    sh = h * screen
    M.box(-w / 2 + .045, -.016, h - .05 - sh * .8, w - .09, .012, sh * .8, mat('screen', rough=.25, emit=.55, mottle=.02, wash=0), .004)
    # what the screen shows: two lines and a small bar chart
    for i, (q, l) in enumerate(((.82, .5), (.68, .34))):
        M.box(-w / 2 + .07, -.019, h - .05 - sh * .8 + sh * .8 * q, (w - .14) * l, .005, .012, mat('vellum', emit=.5, wash=0), 0)
    for i, v in enumerate((.3, .5, .38, .6, .45)):
        M.box(-w / 2 + .07 + i * (w - .14) / 5, -.019, h - .05 - sh * .8 + .02, (w - .14) / 8, .005, sh * .8 * v * .7, mat('vellum', emit=.5, wash=0), 0)
    kw, base = (w - .1) / 6, .045
    for r in range(keys):
        for c in range(4):
            M.box(-w / 2 + .05 + c * kw, -.02, base + r * .042, kw * .72, .014, .028, 'vellum' if (r + c) % 3 else 'gold', .004, 1)
    M.cyl((w / 2 - .075, 0, base + .06), (w / 2 - .075, -.045, base + .06), .03, 'ink', n=20)
    M.box(w / 2 - .078, -.05, base + .06, .006, .008, .024, 'vellum', 0)


def carton(M, x, y, z, w=.36, d=.28, h=.24, turn=0, m='card'):
    with M.at(x, y, z, turn):
        put(M, 'warehouse_cardboardBox_sealed_d01', size=(d, w, h) if w >= d else (w, d, h), turn=90 if w >= d else 0, paints={'cardboard': m, 'trans': 'tape', 'metal': 'umber'})
        M.box(-w * .34, -d / 2 - .002, h * .28, w * .26, .003, h * .34, 'vellum', 0)


def pallet(M, x=0, y=0, w=1.2, d=.8, turn=0):
    """A wooden pallet, its top at z = .144."""
    put(M, 'pallet_a01', x, y, turn=turn, size=(w, d, .144))


def stack(M, x, y, z, nx, ny, nz, w=.38, d=.26, h=.24, seed=1, gap=.008, drop=0):
    """Cartons in tidy layers, each turned a hair; drop leaves the last few of the top layer off."""
    import random
    R = random.Random(seed)
    for k in range(nz):
        cells = [(i, j) for j in reversed(range(ny)) for i in range(nx)]
        if k == nz - 1 and drop:
            cells = cells[:-drop]
        for i, j in cells:
            carton(M, x + (i - (nx - 1) / 2) * (w + gap), y + (j - (ny - 1) / 2) * (d + gap), z + k * h, w, d, h - .004, R.uniform(-1.2, 1.2), R.choice(('card', 'card', 'card2')))


# ---- Opened up: what a joint and a link look like with the side toward the viewer cut away. Drawn when M.open is set, for the
# cell's own page (cells.py). Ordinary insides, no maker's: a toothed ring, copper windings, a brake and a reader disc.
SEEN = Vector((1, -1, 1)).normalized()


def works(M, a, b, r, paint):
    ax, L = (b - a).normalized(), (b - a).length
    face = SEEN - ax * SEEN.dot(ax)
    M.shell(a, b, r, r * .88, face, 150, paint)
    st, p = mat('steel', rough=.32, metal=.55), lambda k: a + ax * L * k
    M.cyl(p(.01), p(.99), r * .2, st, c=.002)
    if SEEN.dot(ax) < 0:                       # the gear stands at the end that is seen
        q = p
        p = lambda k: q(1 - k)
    M.cyl(p(.06), p(.3), r * .7, 'steel2', c=.003)
    u = ax.orthogonal().normalized()
    v = ax.cross(u)
    for i in range(26):
        w = 2 * math.pi * i / 26
        d = u * math.cos(w) + v * math.sin(w)
        M.cyl(p(.72) + d * r * .78, p(.98) + d * r * .78, r * .062, st, c=.001, n=8)
    M.cyl(p(.74), p(.96), r * .74, 'umber', c=.002)
    M.cyl(p(.7), p(1.0), r * .5, st, c=.003)
    for i in range(12):
        w = 2 * math.pi * i / 12
        d = u * math.cos(w) + v * math.sin(w)
        M.capsule(p(.38) + d * r * .6, p(.6) + d * r * .6, r * .15, 'brass', n=10)
    M.cyl(p(.35), p(.64), r * .46, 'umber', c=.002)
    M.cyl(p(.1), p(.16), r * .8, 'verte', c=.001)


def link(M, a, b, r, r2, paint):
    if not M.open:
        return M.cyl(a, b, r, paint, r2=r2, c=.002)
    ax = (b - a).normalized()
    face = SEEN - ax * SEEN.dot(ax)
    M.shell(a, b, r, r * .9, face, 120, paint, k=r2 / r)
    side = ax.cross(face).normalized()
    for i, m in enumerate(('ink', 'lapis', 'rose2')):
        o = side * (i - 1) * r * .42 - face.normalized() * r * .25
        M.cyl(a + o, b + o, r * .16, m, c=0, n=12)


# ---- The robot arm: a six-joint cobot with a published e-series arm's joint lengths, solved to put its tool on a point.
D1, A2, A3, D4, D5, D6 = .1807, .6127, .57155, .17415, .11985, .11655


def cobot(M, flange, tip=-90, base=(0, 0, .72), up=1, k=1.16, body='gold', joint='ochre', cap='lapis'):
    """Draw the arm with its flange at a world point and its tool at `tip` degrees from level, in the arm's own plane.
    Returns the frame at the flange: origin, tool direction, side direction."""
    B, F = Vector(base), Vector(flange)
    q = F - B
    R = math.hypot(q.x, q.y)
    rho = math.sqrt(max(R * R - D4 * D4, 1e-4))
    q1 = math.atan2(q.y, q.x) + math.atan2(D4, rho)
    u, n, z = Vector((math.cos(q1), math.sin(q1), 0)), Vector((math.sin(q1), -math.cos(q1), 0)), Vector((0, 0, 1))
    t2 = rad(tip)
    t, e = u * math.cos(t2) + z * math.sin(t2), u * -math.sin(t2) + z * math.cos(t2)
    S = B + z * D1
    w = F - n * D4 - t * D6 - e * D5 - S
    wx, wz = w.dot(u), w.z
    L = min(math.hypot(wx, wz), (A2 + A3) * .999)
    base_a = math.atan2(wz, wx)
    c = (A2 ** 2 + L ** 2 - A3 ** 2) / (2 * A2 * L)
    a2 = base_a + up * math.acos(max(-1, min(1, c)))
    d2 = u * math.cos(a2) + z * math.sin(a2)
    d3 = (u * wx + z * wz - d2 * A2).normalized()
    E, W = S + d2 * A2, S + d2 * A2 + d3 * A3
    # Links stand beside each other along the joint axis, as they do on the real arm.
    l2, l3 = .176, .042
    r = lambda v: v * k

    def housing(c0, axis, a, b, rr, cap_end=1, ends=(1, 0)):
        """A joint: a barrel along its axis from a to b, a dark ring where it turns, a lapis cap on its free end."""
        A, Bb = c0 + axis * a, c0 + axis * b
        if M.open:
            return works(M, A, Bb, r(rr), joint)
        M.cyl(A, Bb, r(rr), joint, c=.012)
        for s, on in ((1, ends[0]), (-1, ends[1])):
            if on:
                p = Bb if s > 0 else A
                M.turned([(r(rr) * .86, 0), (r(rr) * .86, .006), (r(rr) * .72, .016), (0, .019)], p, axis * s, mat(cap, rough=.45, clear=.3), 40, 40)
    # base and shoulder
    M.cyl(B, B + z * .016, r(.1), 'umber', n=48)
    M.bolts([B + Vector((math.cos(i * math.pi / 2 + .6), math.sin(i * math.pi / 2 + .6), 0)) * r(.088) + z * .014 for i in range(4)], (0, 0, 1), .009, .008)
    M.cyl(B + z * .016, B + z * .098, r(.083), joint, c=.008)
    M.cyl(B + z * .098, B + z * .108, r(.079), 'umber', c=.001)
    M.cyl(B + z * .108, S + z * .01, r(.079), joint, c=.002)
    housing(S, n, -.086, .088, .087, ends=(0, 0))
    M.cyl(S + n * .086, S + n * .096, r(.075), 'umber', c=.001)
    # upper arm
    P2, Q2 = S + n * l2, E + n * l2
    housing(P2, n, -.082, .082, .081, ends=(1, 0))
    link(M, P2 + d2 * .05, P2 + d2 * (A2 - .05), r(.057), r(.052), body)
    M.cyl(P2 + d2 * .083, P2 + d2 * .097, r(.0605), 'umber', c=.001)
    M.cyl(P2 + d2 * (A2 - .098), P2 + d2 * (A2 - .084), r(.0555), 'umber', c=.001)
    housing(Q2, n, -.066, .066, .068, ends=(1, 0))
    M.cyl(Q2 - n * .076, Q2 - n * .064, r(.062), 'umber', c=.001)
    # forearm
    P3, Q3 = E + n * l3, W + n * l3
    housing(P3, n, -.06, .06, .066, ends=(0, 1))
    link(M, P3 + d3 * .04, P3 + d3 * (A3 - .03), r(.0475), r(.041), body)
    M.cyl(P3 + d3 * .068, P3 + d3 * .08, r(.051), 'umber', c=.001)
    M.cyl(P3 + d3 * (A3 - .072), P3 + d3 * (A3 - .06), r(.0445), 'umber', c=.001)
    housing(Q3, n, -.05, .052, .047, ends=(0, 1))
    # wrists
    O4 = W + n * D4
    M.cyl(Q3 + n * .052, Q3 + n * .06, r(.043), 'umber', c=.001)
    housing(O4, n, -.076, .05, .047, ends=(1, 0))
    O5 = O4 + e * D5
    housing(O4, e, .0, .07, .045, ends=(0, 0))
    M.cyl(O4 + e * .066, O4 + e * .074, r(.042), 'umber', c=.001)
    housing(O5, e, -.047, .05, .047, ends=(1, 0))
    M.cyl(O5, O5 + t * (D6 - .028), r(.045), joint, c=.004)
    M.cyl(O5 + t * (D6 - .03), O5 + t * (D6 - .02), r(.041), 'umber', c=.001)
    M.cyl(O5 + t * (D6 - .02), O5 + t * D6, r(.039), 'steel', c=.003)
    O6 = O5 + t * D6
    M.joints = dict(S=S, E=E, W=W, n=n, l2=l2, l3=l3, z=z, d2=d2, d3=d3)
    # Where each joint is, for the readings that hang on it (cells.py).
    M.spots = [B + z * .06, P2, E + n * (l2 + l3) / 2, Q3, O4 + e * .03, O5 + t * .02, O6 + t * .16]
    return O6, t, n, e


def dress(M, f, r=.02, start=.06, m='ink', out=(-.3, .42), low=.05, tail=None):
    """A hose along the arm: from the tool up the forearm, over the elbow, down the upper arm, strapped at three places,
    then off the shoulder to the floor."""
    o, t, n, e = f
    J = M.joints
    k = J['n'] * -.1                                   # it rides on the side away from the joints' caps
    W, E, S, d3, d2 = J['W'] + J['n'] * J['l3'], J['E'] + J['n'] * J['l3'], J['S'] + J['n'] * J['l2'], J['d3'], J['d2']
    up3 = J['n'].cross(d3).normalized()
    up3 = up3 if up3.z > 0 else -up3
    a, b, c = W - d3 * .06 + up3 * .075, E + d3 * .16 + up3 * .075, E + up3 * .09 - d3 * .02 + k * .4
    q = J['S'] + J['z'] * .16 + k * 1.2
    pts = [o + t * start - e * .02, o + e * .13 + up3 * .03, a, (a + b) / 2, b, c, J['E'] - d2 * .08 + k * 1.1, J['E'] - d2 * .24 + k * 1.25, (J['E'] + J['S']) / 2 + k * 1.1, q,
           (out[0] * .62, out[1] * .62, .5), (out[0], out[1], low)] + (tail or [])
    M.tube(pts, r, m)
    for p, d in ((a, d3), ((a + b) / 2, d3)):
        M.ring(p - up3 * .03, d, .058, .007, 'steel2', 28)


def fingers(M, f, open_=.05, hold=None):
    """A two-finger electric gripper on the flange; hold: (radius, length, paint) of a round part in its fingers."""
    o, t, n, e = f
    M.cyl(o, o + t * .02, .045, 'umber', c=.003)
    M.cyl(o + t * .02, o + t * .11, .044, 'ink', c=.01)
    M.cyl(o + t * .105, o + t * .118, .052, 'steel', c=.003)
    for s in (-1, 1):
        a = o + t * .112 + e * s * .028
        b = o + t * .155 + e * s * (.048 + open_ * .5)
        c = o + t * .225 + e * s * (.012 + open_ * .5)
        M.tube([a, b, c], .012, 'steel', smooth=False, n=8)
        M.capsule(b, b + n * .001, .017, 'umber', n=16)
        q = c + e * s * .006
        M.cyl(q - t * .03, q + t * .03, .013, 'rubber', c=.004, n=16)
    if hold:
        r, L, m = hold
        p = o + t * .235
        M.cyl(p - n * L / 2, p + n * L / 2, r, m, c=.004)


def suction(M, f, w=.32, d=.22):
    """A vacuum gripper: a plate with foam and a hose."""
    o, t, n, e = f
    M.cyl(o, o + t * .05, .04, 'umber', c=.004)
    M.cyl(o + t * .03, o + t * .07, .055, 'steel', c=.004)
    ang = math.degrees(math.atan2(n.y, n.x))
    with M.at(*(o + t * .11), ang):
        M.cbox(0, 0, -.0, w, d, .035, 'steel', .008)
        M.cbox(0, 0, -.03, w * .97, d * .96, .03, 'rubber', .004)
        M.cbox(0, 0, .034, w * .4, d * .5, .04, 'umber', .008)
        for i in (-1, 1):
            for j in (-1, 1):
                M.cyl((i * w * .38, j * d * .34, .03), (i * w * .38, j * d * .34, .05), .014, 'brass', n=12)
    return o + t * .14


def pedestal(M, h=.72, w=.24):
    M.cbox(0, 0, 0, .54, .54, .022, 'steel2', .006)
    M.bolts([(x, y, .02) for x in (-.22, .22) for y in (-.22, .22)], (0, 0, 1), .017, .016)
    M.cbox(0, 0, .02, w, w, h - .045, 'stone', .014)
    for a in range(4):
        with M.at(turn=a * 90):
            M.prism([(w / 2 - .004, .022), (w / 2 + .1, .022), (w / 2 - .004, .24)], 'y', -.009, .009, 'stone', .003)
    M.cbox(0, 0, h - .026, .33, .33, .026, 'steel', .006)
    M.bolts([(x, y, h) for x in (-.14, .14) for y in (-.14, .14)], (0, 0, 1), .011, .008)
    # an access plate on the front face with four screws
    M.box(-.075, -w / 2 - .006, h * .42, .15, .008, .2, 'cream', .004)
    M.bolts([(x, -w / 2 - .005, z) for x in (-.06, .06) for z in (h * .42 + .016, h * .42 + .184)], (0, -1, 0), .006, .005)


def controller(M, x, y, turn=0):
    """The robot's controller on a stand, its teach pendant hung on the front."""
    with M.at(x, y, 0, turn):
        for i in (-.2, .2):
            for j in (-.12, .12):
                M.cbox(i, j, 0, .035, .035, .3, 'steel2', .004, 1)
        M.cbox(0, 0, .27, .5, .31, .03, 'steel2', .005)
        M.cbox(0, 0, .3, .48, .28, .44, 'cream', .014)
        M.box(-.22, -.147, .33, .44, .008, .38, 'vellum', .005)
        louvres(M, -.2, -.147, .345, .13, .11, 5)
        M.cyl((.18, -.147, .5), (.18, -.165, .5), .018, 'umber', n=16)
        louvres(M, -.1, .24, .36, .2, .18, 6, axis='x')
        with M.at(-.03, -.155, .47, 0), M.tilt((0, 0, 0), (1, 0, 0), 8):
            M.box(-.16, -.045, 0, .32, .045, .22, 'ink', .016)
            M.box(-.125, -.05, .025, .25, .008, .17, mat('screen', rough=.25, emit=.6, mottle=.02, wash=0), .004)
            M.box(-.1, -.053, .15, .11, .004, .016, mat('vellum', emit=.5, wash=0), 0)
            M.box(-.1, -.053, .06, .2, .004, .05, mat('slate2', emit=.35, wash=0), 0)


def tray_table(M, x, y, w=.9, d=.62, h=.78, nx=6, ny=4, done=9, r=.034, turn=0):
    """A steel table with a grid tray of turned parts: blanks in brass, finished ones bright."""
    with M.at(x, y, 0, turn):
        for i in (-1, 1):
            for j in (-1, 1):
                px, py = i * (w / 2 - .035), j * (d / 2 - .035)
                M.cbox(px, py, .02, .045, .045, h - .04, 'steel2', .005, 1)
                M.cyl((px, py, 0), (px, py, .02), .03, 'ink', c=.003, n=16)
        for j in (-1, 1):
            M.cbox(0, j * (d / 2 - .035), .2, w - .1, .03, .035, 'steel2', .004, 1)
        M.cbox(0, 0, .235, w - .1, d - .09, .014, 'stone', .003, 1)
        M.cbox(0, 0, h - .03, w, d, .03, 'steel', .006)
        M.cbox(0, 0, h, w - .08, d - .08, .02, 'verte', .005)
        k = 0
        for j in range(ny):
            for i in range(nx):
                px, py = (i - (nx - 1) / 2) * (w - .15) / nx * 1.02, (j - (ny - 1) / 2) * (d - .13) / ny * 1.04
                M.cyl((px, py, h + .02), (px, py, h + .026), r * 1.25, 'umber', c=.001, n=20)
                k += 1
                if k % 7 == 3:
                    continue
                fin = k <= done
                M.cyl((px, py, h + .026), (px, py, h + (.075 if fin else .1)), r, mat('steel', rough=.32, metal=.55) if fin else 'brass', c=.004, n=24)
                if fin:
                    M.cyl((px, py, h + .074), (px, py, h + .115), r * .58, mat('steel', rough=.32, metal=.55), c=.004, n=20)
        # a crate on the shelf
        M.cbox(-.12, 0, .25, .42, .34, .17, 'slate', .01)
        M.cbox(-.12, 0, .4, .37, .29, .022, 'umber', .002, 1)


@model
def arm_tend(M):
    """A cobot tending a machine: it carries a finished part from the door to the tray beside it."""
    pedestal(M)
    f = cobot(M, (.22, .66, 1.16), tip=-8)
    fingers(M, f, .07, (.04, .16, mat('steel', rough=.3, metal=.6)))
    tray_table(M, .98, -.12, turn=90)
    controller(M, -.8, -.18, 0)
    M.tube([(-.6, -.06, .4), (-.5, .02, .06), (-.3, .05, .03), (-.13, .06, .2), (-.12, .03, .5), (-.06, .02, .74)], .014, 'ink')
    return dict(foot=[2.6, 1.7])


# ---- Machines ---------------------------------------------------------------------------------------------------
@model
def lathe(M):
    """A slant-bed turning centre, its door slid back to show the chuck, the part and the turret."""
    body, trim, dark = 'cream', 'rose', 'umber'
    feet(M, [(x, y) for x in (-1.15, -.4, .4, 1.15) for y in (-.62, .66)])
    M.box(-1.3, -.72, .07, 2.6, 1.46, .2, dark, .02)
    # the slanted outline of the covers, side on: (y, z)
    side = [(-.8, .27), (-.8, .86), (-.44, 1.72), (.7, 1.72), (.7, .27)]
    M.prism(side, 'x', -1.3, -.56, body, .022)                 # headstock cover
    M.prism(side, 'x', .74, 1.3, body, .022)                   # tail end cover
    M.box(-.57, -.8, .27, 1.32, .12, .5, body, .016)           # the front under the door
    M.prism([(-.8, .74), (-.8, .86), (-.76, .955), (-.70, .955), (-.70, .74)], 'x', -.57, .75, body, .008)
    M.prism([(-.51, 1.55), (-.44, 1.72), (.7, 1.72), (.7, 1.6), (-.3, 1.6)], 'x', -.57, .75, body, .01)   # lintel and roof
    M.box(-.57, .3, .27, 1.32, .4, 1.36, 'umber', .01)         # back of the cutting space
    M.box(-.57, -.7, .5, 1.32, 1.0, .08, 'dark', .01)          # chip tray
    M.prism([(-.18, .58), (.32, 1.42), (.32, .58)], 'x', -.56, .74, 'clay', .01)     # the slant bed
    for o in (.12, .30):
        p, q = Vector((0, -.18 + .5 * (o + .1), .58 + .84 * (o + .1))), Vector((0, -.04, .06)).normalized()
        M.box(-.5, p.y - .05, p.z - .01, 1.2, .05, .045, mat('steel', rough=.35, metal=.5), .006)
    M.box(-.5, -.42, 1.565, 1.2, .05, .022, mat('lamp', emit=7, mottle=0, wash=0), .004)      # the lamp inside
    st = mat('steel', rough=.3, metal=.6)
    c = Vector((-.56, -.2, 1.06))                              # spindle nose, chuck, jaws, part
    M.cyl(c, c + Vector((.06, 0, 0)), .205, 'umber')
    M.cyl(c + Vector((.05, 0, 0)), c + Vector((.19, 0, 0)), .185, st, c=.012)
    for i in range(3):
        a = 2 * math.pi * i / 3 + .5
        with M.tilt((c.x, c.y, c.z), (1, 0, 0), math.degrees(a)):
            M.box(c.x + .185, c.y - .035, c.z + .06, .07, .07, .105, 'steel2', .006)
    M.cyl(c + Vector((.19, 0, 0)), c + Vector((.42, 0, 0)), .062, 'brass', c=.006)
    M.cyl(c + Vector((.42, 0, 0)), c + Vector((.52, 0, 0)), .04, st, c=.005)
    t = Vector((.34, .04, 1.27))                               # turret with its tools
    M.cyl(t + Vector((.0, 0, 0)), t + Vector((.13, 0, 0)), .165, 'steel2', c=.012, n=12)
    M.cyl(t + Vector((.13, 0, 0)), t + Vector((.3, 0, 0)), .12, 'clay')
    for i in range(10):
        a = 2 * math.pi * i / 10 + .2
        with M.tilt(tuple(t), (1, 0, 0), math.degrees(a)):
            M.box(t.x + .015, t.y - .032, t.z + .15, .1, .064, .06, 'umber', .006)
            M.box(t.x + (.03 if i % 2 else .05), t.y - .014, t.z + .2, .03, .028, .07, st, .003)
    # the door, slid to the right, with its window
    q = [(-.812, .9), (-.842, .915), (-.555, 1.6), (-.525, 1.585)]
    M.prism(q, 'x', .18, .98, trim, .006)
    q2 = [(-.808, 1.02), (-.822, 1.026), (-.643, 1.454), (-.629, 1.448)]
    M.prism([(y - .022, z + .008) for y, z in q2], 'x', .27, .82, mat('glass', rough=.12, spec=.6, mottle=.03, wash=.1), .004)
    M.tube([(.235, -.83, 1.04), (.235, -.88, 1.06), (.235, -.735, 1.41), (.235, -.685, 1.39)], .014, st, smooth=False)
    # headstock cover: a band, louvres, a plate; the end face too
    M.box(-1.302, -.806, .56, .74, .01, .085, trim, .003)
    M.box(.742, -.806, .56, .56, .01, .085, trim, .003)
    seam(M, -1.2, -.8, .3, .52, .235)
    louvres(M, -1.12, -.802, .335, .36, .15, 5)
    M.box(-.44, -.806, .33, .34, .01, .12, 'vellum', .004)
    M.box(-.41, -.81, .365, .2, .006, .02, 'umber', 0)
    M.box(-.41, -.81, .405, .28, .006, .02, 'umber', 0)
    # the control panel on its swing arm
    M.tube([(1.16, -.3, 1.74), (1.16, -.3, 1.86), (1.16, -.74, 1.86), (1.16, -.82, 1.7)], .024, 'steel2', smooth=False)
    with M.at(1.16, -.95, 1.06, 12), M.tilt((0, 0, 0), (1, 0, 0), 10):
        panel(M, .46, .64, .5, 4)
    # tail end: cabinet door, isolator, louvres on the face that looks right
    M.box(1.298, -.3, .42, .008, .82, 1.16, 'vellum', .004)
    M.box(1.302, -.25, .47, .008, .72, 1.06, body, .004)
    louvres(M, -.2, 1.306, .55, .5, .3, 8, axis='x')
    M.cyl((1.3, .3, 1.25), (1.335, .3, 1.25), .045, 'umber', n=24)
    M.box(1.33, .292, 1.21, .02, .016, .08, 'gold', .003)
    M.box(1.302, -.12, 1.33, .012, .2, .12, 'gold', .003)
    # chip conveyor: out at the end, up and over a bin
    M.box(1.2, -.42, .1, .5, .4, .2, 'steel2', .012)
    M.prism([(1.55, .1), (1.72, .1), (2.12, .98), (2.12, 1.14), (1.96, 1.14), (1.52, .3)], 'y', -.42, -.02, 'steel2', .012)
    M.prism([(1.66, .32), (1.7, .3), (2.02, 1.0), (1.98, 1.02)], 'y', -.432, -.418, 'umber', .002)
    M.box(1.98, -.38, .9, .24, .32, .2, 'umber', .01)
    with M.at(2.16, -.22, 0):
        for i in (-.14, .14):
            for j in (-.18, .18):
                M.cyl((i, j - .012, .035), (i, j + .012, .035), .035, 'ink', c=.004, n=20)
        M.prism([(-.17, .07), (.17, .07), (.24, .5), (-.24, .5)], 'y', -.25, .25, 'verte', .01)
        M.prism([(-.21, .47), (.21, .47), (.215, .485), (-.215, .485)], 'y', -.225, .225, 'dark', 0)
        for i in range(26):
            a, b = math.sin(i * 12.9) * .17, math.cos(i * 7.7) * .19
            M.ring((a, b, .49 + .02 * math.sin(i * 3)), (math.sin(i), math.cos(i * 2), .7), .03, .005, st, 10)
    # roof: mist extractor, cable duct, signal tower
    M.cyl((-.95, .25, 1.72), (-.95, .25, 2.06), .15, 'stone', c=.02)
    M.cyl((-.95, .25, 1.8), (-.95, .25, 1.82), .153, 'umber', c=.001)
    M.cyl((-.95, .25, 2.06), (-.95, .25, 2.1), .1, 'umber', c=.01)
    M.tube([(-.82, .25, 1.92), (-.6, .25, 1.92), (-.42, .27, 1.88), (-.4, .3, 1.72)], .05, 'steel2')
    M.box(-.2, .36, 1.72, 1.2, .12, .07, 'umber', .008)
    M.bolts([(x, y, 1.72) for x in (-1.22, -.64, .8, 1.22) for y in (-.36, .62)], (0, 0, 1), .014, .01)
    tower(M, .62, .1, 1.72, .36)
    return dict(foot=[3.7, 1.6])


@model
def mill(M):
    """A vertical machining centre, both doors slid apart: table, vice, part and spindle in the light."""
    st = mat('steel', rough=.3, metal=.6)
    feet(M, [(x, y) for x in (-.95, 0, .95) for y in (-.78, .8)])
    M.box(-1.1, -.88, .07, 2.2, 1.78, .22, 'umber', .02)
    M.box(-1.1, -.9, .28, .36, 1.8, 1.72, 'cream', .022)            # left and right of the opening, open above
    M.box(.6, -.9, .28, .5, 1.8, 1.72, 'cream', .022)
    M.box(-.75, -.9, .28, 1.36, .1, .6, 'cream', .014)              # apron
    M.box(-.75, -.9, .86, 1.36, .16, .05, 'stone', .012)
    M.box(-.75, -.9, 1.86, 1.36, .1, .14, 'cream', .014)            # lintel
    M.box(-.75, .84, .28, 1.36, .06, 1.72, 'cream', .01)            # back panel
    M.box(-.75, -.82, .5, 1.36, 1.14, .06, 'dark', .004)
    M.box(-.7, -.79, 1.83, 1.26, .06, .03, mat('lamp', emit=6, mottle=0, wash=0), .004)
    with M.at(-.24, -.12):
        M.box(-.36, .26, .28, .72, .56, 2.12, 'stone', .02)             # the column inside, rising above the covers
        M.box(-.24, .235, 1.3, .1, .03, 1.02, st, .004)                 # its rails
        M.box(.14, .235, 1.3, .1, .03, 1.02, st, .004)
        for i in range(9):
            M.box(-.3, .262, 1.0 + i * .1, .6, .04, .075, 'steel2', .006, 1)      # way covers
        M.box(-.34, -.42, .56, .68, .6, .26, 'stone', .014)             # saddle
        M.box(-.44, -.5, .84, .88, .5, .1, st, .008)                   # table with slots
        for y in (-.4, -.26, -.12):
            M.box(-.44, y, .938, .88, .026, .006, 'umber', 0)
        M.box(-.2, -.38, .94, .4, .26, .07, 'steel2', .008)             # vice, part, tool
        M.box(-.2, -.4, 1.0, .4, .06, .08, 'umber', .006)
        M.box(-.2, -.16, 1.0, .4, .06, .08, 'umber', .006)
        M.box(-.13, -.34, 1.01, .26, .18, .11, 'brass', .006)
        M.cyl((0, -.25, 1.12), (0, -.25, 1.124), .05, 'umber', n=24)
        M.box(-.2, -.44, 1.5, .4, .7, .58, 'rose', .03)                 # head and spindle
        M.box(-.15, -.446, 1.66, .3, .012, .3, 'vellum', .006)
        M.cyl((0, -.25, 1.51), (0, -.25, 1.38), .1, 'steel2', r2=.08)
        M.cyl((0, -.25, 1.38), (0, -.25, 1.28), .055, st, r2=.042)
        M.cyl((0, -.25, 1.28), (0, -.25, 1.17), .018, st, n=16)
        for a, b in (((.1, -.38, 1.5), (.04, -.3, 1.22)), ((-.1, -.38, 1.5), (-.04, -.3, 1.22))):
            M.tube([a, b], .01, 'gold', smooth=False)
        M.cyl((0, -.25, 2.08), (0, -.25, 2.14), .13, 'umber', c=.01)    # spindle motor with its fins
        M.cyl((0, -.25, 2.14), (0, -.25, 2.46), .105, 'clay')
        for i in range(8):
            M.cyl((0, -.25, 2.17 + i * .034), (0, -.25, 2.183 + i * .034), .122, 'umber', c=.002)
        M.cyl((0, -.25, 2.46), (0, -.25, 2.5), .09, 'umber', c=.01)
        M.tube([(.14, -.1, 2.1), (.24, .0, 2.38), (.3, .3, 2.5), (.3, .5, 2.42)], .032, 'ink')
    # doors with windows and long handles
    for s in (-1, 1):
        x0 = .52 if s > 0 else -1.08
        M.box(x0, -.945, .9, .56, .035, 1.1, 'rose', .01)
        M.box(x0 + .09, -.953, 1.14, .38, .014, .7, mat('glass', rough=.12, spec=.6, mottle=.03, wash=.1), .006)
        hx = x0 + .045 if s > 0 else x0 + .515
        handle(M, (hx, -.945, 1.2), (hx, -.945, 1.72), (0, -.05, 0), .013)
    M.box(-1.1, -.915, .86, 2.2, .03, .03, 'steel2', .004)          # rails
    M.box(-1.1, -.915, 1.985, 2.2, .03, .03, 'steel2', .004)
    # below: coolant tank, label, louvres, a band
    M.box(-.98, -1.04, .05, 1.96, .2, .2, 'stone', .014)
    M.box(-.9, -1.046, .11, .3, .012, .07, 'umber', .004)
    M.cyl((.7, -.95, .25), (.7, -.95, .42), .055, 'steel2')
    M.cyl((.7, -.95, .42), (.7, -.95, .45), .045, 'umber')
    M.tube([(.7, -.95, .36), (.86, -.95, .36), (.92, -.93, .3), (1.0, -.9, .34)], .016, 'ink')
    louvres(M, -1.02, -.902, .5, .3, .2, 6)
    M.box(-.3, -.906, .5, .42, .01, .13, 'vellum', .004)
    M.box(-.27, -.91, .54, .26, .006, .02, 'umber', 0)
    M.box(-.27, -.91, .58, .34, .006, .02, 'umber', 0)
    # control panel hung at the right front corner, clear of the opening
    M.tube([(1.0, -.5, 1.98), (1.0, -.5, 2.12), (1.36, -.8, 2.12), (1.42, -.84, 1.5)], .026, 'steel2', smooth=False)
    with M.at(1.4, -.92, 1.2, 24), M.tilt((0, 0, 0), (1, 0, 0), 10):
        panel(M, .48, .7, .5, 4)
    # right side: tool magazine drum, cabinet door, isolator
    M.cyl((1.09, -.1, 1.42), (1.24, -.1, 1.42), .44, 'stone', c=.02, n=64)
    M.cyl((1.23, -.1, 1.42), (1.25, -.1, 1.42), .36, 'rose', c=.006, n=64)
    M.cyl((1.245, -.1, 1.42), (1.27, -.1, 1.42), .07, 'umber')
    M.bolts([(1.236, -.1 + .4 * math.cos(a * math.pi / 4 + .2), 1.42 + .4 * math.sin(a * math.pi / 4 + .2)) for a in range(8)], (1, 0, 0), .014, .008)
    M.box(1.098, .42, .4, .012, .42, 1.5, 'vellum', .004)
    louvres(M, .48, 1.11, .5, .3, .26, 7, axis='x')
    M.cyl((1.11, .76, 1.2), (1.145, .76, 1.2), .045, 'umber', n=24)
    M.box(1.14, .752, 1.16, .02, .016, .08, 'gold', .003)
    M.box(1.108, .5, 1.5, .012, .2, .12, 'gold', .003)
    louvres(M, -.78, 1.102, .5, .5, .28, 8, axis='x')
    # on top: the column's motor, an extractor, the tower
    M.cbox(-.24, .42, 2.4, .3, .3, .05, 'umber', .008)
    M.cyl((-.24, .42, 2.45), (-.24, .42, 2.66), .09, 'umber')
    M.cyl((-.24, .42, 2.66), (-.24, .42, 2.69), .07, 'stone', c=.008)
    M.cyl((-.85, .45, 2.0), (-.85, .45, 2.28), .13, 'stone', c=.02)
    M.cyl((-.85, .45, 2.07), (-.85, .45, 2.09), .133, 'umber', c=.001)
    M.cyl((-.85, .45, 2.28), (-.85, .45, 2.31), .09, 'umber', c=.008)
    M.bolts([(x, y, 2.0) for x in (-1.02, -.68, .68, 1.02) for y in (-.82, .82)], (0, 0, 1), .014, .01)
    tower(M, .85, .5, 2.0, .36)
    return dict(foot=[2.5, 2.1])


def conveyor(M, L=3.6, H=.82, W=.5, rollers=False, load=()):
    """A straight conveyor along x: belt or rollers, legs, drive, side guides, a sensor and a start box."""
    x0, x1 = -L / 2, L / 2
    n = max(2, round(L / 1.45) + 1)
    for i in range(n):
        x = x0 + .3 + i * (L - .6) / (n - 1)
        for s in (-1, 1):
            y = s * (W / 2 + .035)
            M.cyl((x, y, 0), (x, y, .016), .05, 'ink', c=.004, n=20)
            M.cyl((x, y, .014), (x, y, .1), .014, 'steel', n=12)
            M.cbox(x, y, .09, .06, .05, H - .22, 'steel2', .006, 1)
        M.cbox(x, 0, .24, .045, W + .06, .045, 'steel2', .005, 1)
        M.cbox(x, 0, H - .2, .05, W + .06, .05, 'steel2', .005, 1)
    for s in (-1, 1):                                      # side channels, with a slot line
        y = s * (W / 2 + .03)
        M.box(x0, y - .022, H - .14, L, .044, .15, 'stone', .008)
        M.box(x0 + .02, y + s * .0215 - .002, H - .085, L - .04, .004, .02, 'umber', 0)
    if rollers:
        k = round(L / .105)
        for i in range(k):
            x = x0 + .05 + i * (L - .1) / (k - 1)
            M.cyl((x, -W / 2 + .008, H - .012), (x, W / 2 - .008, H - .012), .034, mat('steel', rough=.34, metal=.45), c=.004, n=20)
        M.box(x0 + .02, -W / 2, H - .13, L - .04, W, .02, 'umber', 0)
    else:
        R = .055
        q = [(x0 + R + .0 + R * math.cos(a), H - .05 + R * math.sin(a)) for a in [math.pi / 2 + i * math.pi / 8 for i in range(9)]]
        q += [(x1 - R + R * math.cos(a), H - .05 + R * math.sin(a)) for a in [-math.pi / 2 + i * math.pi / 8 for i in range(9)]]
        M.prism(q, 'y', -W / 2 + .012, W / 2 - .012, 'rubber', 0)
        for i in range(int(L / .3)):                       # seams across the belt
            M.box(x0 + .16 + i * .3, -W / 2 + .014, H + .0045, .012, W - .028, .002, 'ink', 0)
        for x in (x0 + R, x1 - R):
            for s in (-1, 1):
                M.cyl((x, s * (W / 2 + .05), H - .05), (x, s * (W / 2 + .075), H - .05), .04, 'umber', n=24)
    for s in (-1, 1):                                      # guide rails
        y = s * (W / 2 + .02)
        for i in range(n):
            x = x0 + .3 + i * (L - .6) / (n - 1)
            M.tube([(x, y + s * .03, H - .05), (x, y + s * .05, H + .06), (x, y + s * .012, H + .1)], .009, 'steel', n=8)
        M.tube([(x0 + .12, y, H + .1), (x1 - .12, y, H + .1)], .012, 'steel', smooth=False)
    # drive under the far end
    M.cbox(x1 - .42, -.02, H - .42, .22, .24, .22, 'rose2', .02)
    M.cyl((x1 - .42, -.14, H - .32), (x1 - .42, -.42, H - .32), .085, 'rose', c=.012)
    for i in range(6):
        M.cyl((x1 - .42, -.19 - i * .034, H - .32), (x1 - .42, -.204 - i * .034, H - .32), .094, 'rose2', c=.002)
    M.cyl((x1 - .42, -.415, H - .32), (x1 - .42, -.44, H - .32), .075, 'umber', c=.01)
    # sensor and reflector; start box with a cable
    x = x0 + L * .62
    for s in (-1, 1):
        M.box(x - .012, s * (W / 2 + .06) - .012, H - .06, .024, .024, .2, 'steel2', .003, 1)
        M.cbox(x, s * (W / 2 + .06), H + .13, .05, .04, .07, 'ink' if s < 0 else 'gold', .008)
    M.box(x0 + .24, -W / 2 - .13, .46, .13, .08, .22, 'vellum', .012)
    for i, m in enumerate(('verte', 'umber')):
        M.cyl((x0 + .305, -W / 2 - .13, .52 + i * .09), (x0 + .305, -W / 2 - .155, .52 + i * .09), .024, m, n=20)
    M.tube([(x0 + .3, -W / 2 - .09, .46), (x0 + .3, -W / 2 - .06, .2), (x0 + .34, -W / 2, .12)], .008, 'ink')
    for x, w, d, h, t in load:
        carton(M, x, 0, H + .008, w, d, h, t)


RUN = 2.72                                 # one length of conveyor: the real roller conveyor's own


@model
def belt(M):
    """One length of belt conveyor carrying cartons."""
    conveyor(M, RUN, .82, .56, False, [(-.82, .44, .34, .3, 2), (.44, .44, .34, .3, -2)])
    return dict(foot=[2.8, 1.0])


@model
def belt_2(M):
    """The next length of the same belt, with one carton further on."""
    conveyor(M, RUN, .82, .56, False, [(-.2, .52, .38, .24, 1)])
    return dict(foot=[2.8, 1.0])


def roller_line(M):
    put(M, 'warehouse_conveyorBelt_a08', turn=180, paints={'paintedblue': 'rose2', 'conveyorbelt': 'vellum', '__gray|yellow': 'ochre', 'plastic__blue': 'ink'})


@model
def rollers(M):
    """One length of roller conveyor carrying a carton and a tote."""
    roller_line(M)
    carton(M, -.74, .02, .812, .6, .42, .36, 2)
    with M.at(.52, 0, .812, -2):
        tote(M, .6, .42, .3, 'slate')
    return dict(foot=[2.8, 1.2])


@model
def rollers_2(M):
    """The next length of the same roller conveyor, with two cartons."""
    roller_line(M)
    carton(M, -.5, -.02, .812, .52, .4, .3, -2)
    carton(M, .66, .02, .812, .6, .42, .36, 1)
    return dict(foot=[2.8, 1.2])


def tote(M, w=.5, d=.36, h=.26, m='slate', fill='parts'):
    """An open plastic tote, parts inside."""
    put(M, 'warehouse_klt_small_a01', size=(d, w, h) if w >= d else (w, d, h), turn=90 if w >= d else 0, paints={'plastic': m, 'paper': 'vellum'})
    M.cbox(0, 0, h * .16, w * .84, d * .84, h * .34, 'dark', 0)
    if fill == 'parts':
        import random
        R = random.Random(int(w * 1000))
        for i in range(5):
            for j in range(3):
                M.cyl((-w * .34 + i * w * .17, -d * .27 + j * d * .27, h * .5), (-w * .34 + i * w * .17 + R.uniform(-.01, .01), -d * .27 + j * d * .27, h * .72), min(w, d) * .075, mat(R.choice(('steel', 'steel2', 'brass')), rough=.36, metal=.4), c=.004, n=20)


def totes(M, z, high, k=0):
    """Totes on a pallet, four a layer, two of the four stacks one lower."""
    for i, x in enumerate((-.29, .29)):
        for j, y in enumerate((-.2, .2)):
            n = high if (i + j + k) % 2 else max(1, high - 1)
            for l in range(n):
                with M.at(x, y, z + l * .24):
                    tote(M, .55, .38, .23, ('slate', 'verte', 'rose2', 'slate')[(i + j * 2 + l + k) % 4], 'parts' if l == n - 1 else None)


def mesh_panel(M, a, b, z0, z1, m='umber', n=None):
    """A guard panel between two floor points: a frame with thin bars."""
    a, b = Vector((*a, 0)), Vector((*b, 0))
    L, z = (b - a).length, Vector((0, 0, 1))
    n = n or max(4, round(L / .11))
    M.tube([a + z * z0, b + z * z0, b + z * z1, a + z * z1], .013, m, smooth=False, closed=True, n=8)
    for i in range(1, n):
        p = a + (b - a) * i / n
        M.tube([p + z * z0, p + z * z1], .0045, m, smooth=False, n=6)
    for k in range(1, 4):
        zz = z0 + (z1 - z0) * k / 4
        M.tube([a + z * zz, b + z * zz], .0045, m, smooth=False, n=6)


@model
def palletiser(M):
    """A layer palletiser: a gantry lowers a whole layer of cartons onto the pallet; cases arrive on rollers."""
    st = mat('steel', rough=.34, metal=.5)
    x0, x1, y0, y1, H = -1.0, 1.0, -.72, .78, 2.75
    M.box(x0 - .16, y0 - .12, 0, 2.32, 1.74, .05, 'stone', .012)
    for x in (x0, x1):
        for y in (y0, y1):
            M.cbox(x, y, .05, .15, .15, H - .062, 'cream', .014)
            M.cbox(x, y, .05, .24, .24, .03, 'steel2', .005)
            M.bolts([(x + i * .095, y + j * .095, .08) for i in (-1, 1) for j in (-1, 1)], (0, 0, 1), .013, .01)
    for y in (y0, y1):
        M.cbox(0, y, H - .16, 2.17, .17, .16, 'cream', .012)
    for x in (x0, x1):
        M.cbox(x, .03, H - .15, .13, 1.32, .14, 'cream', .012)
    M.cbox(0, 0, H - .02, .5, 1.62, .08, 'rose', .014)
    for x in (x0, x1):                                     # guides on the posts, chains, counterweights
        M.box(x - .02, y1 - .1, .4, .04, .03, H - .7, st, .004)
        M.box(x - .02, y0 + .075, .4, .04, .03, H - .7, st, .004)
    # hoist: motor, gearbox and shaft across the top
    M.cbox(-.1, .1, H + .06, .3, .3, .2, 'rose2', .02)
    M.cyl((-.26, .1, H + .17), (-.62, .1, H + .17), .1, 'rose', c=.014)
    for i in range(7):
        M.cyl((-.3 - i * .042, .1, H + .17), (-.316 - i * .042, .1, H + .17), .11, 'rose2', c=.002)
    M.cyl((.06, .1, H + .17), (.98, .1, H + .17), .025, st)
    for x in (.94,):
        M.cyl((x - .03, .1, H + .17), (x + .03, .1, H + .17), .1, 'umber', c=.006)
    for x in (-.55, .55):
        M.tube([(x, .1, H), (x, .1, 1.98)], .012, 'ink', smooth=False)
        M.cyl((x - .02, .1, H + .08), (x + .02, .1, H + .08), .07, 'umber')
    # the layer head with a layer in its clamps
    M.cbox(0, .03, 1.86, 1.86, 1.36, .09, 'gold', .014)
    M.cbox(0, .03, 1.95, 1.2, .3, .07, 'umber', .014)
    for s in (-1, 1):
        M.cbox(0, .03 + s * .5, 1.55, 1.24, .035, .34, 'steel', .006)
        M.cbox(s * .68, .03, 1.55, .035, .9, .34, 'steel', .006)
        M.cyl((s * .4, .03 + s * .52, 1.76), (s * .4, .03 + s * .66, 1.76), .032, 'steel2')
    stack(M, 0, .03, 1.555, 3, 3, 1, .4, .29, .25, 5)
    pallet(M, 0, .03)
    stack(M, 0, .03, .146, 3, 3, 3, .4, .29, .25, 2)
    # infeed rollers from the left, two cases waiting
    with M.at(-1.72, .03):
        for i in range(9):
            M.cyl((-.42 + i * .105, -.3, 1.0), (-.42 + i * .105, .3, 1.0), .034, st, c=.004, n=20)
        for s in (-1, 1):
            M.box(-.48, s * .33 - .02, .9, .96, .04, .14, 'stone', .008)
        for x in (-.36, .36):
            for s in (-1, 1):
                M.cbox(x, s * .33, 0, .06, .05, .92, 'steel2', .006, 1)
        carton(M, -.2, 0, 1.036, .4, .29, .25, 3)
    # cabinet with its panel, and a guard on the open side
    M.box(1.28, -.1, .06, .42, .8, 1.72, 'cream', .016)
    M.box(1.28, -.1, 0, .42, .8, .07, 'umber', .004)
    M.box(1.302, -.108, .16, .376, .012, 1.52, 'vellum', .004)
    handle(M, (1.64, -.112, .8), (1.64, -.112, 1.0), (0, -.03, 0), .009)
    M.box(1.35, -.13, 1.24, .26, .025, .2, 'ink', .008)
    M.box(1.365, -.136, 1.258, .23, .01, .164, mat('screen', rough=.25, emit=.6, mottle=.02, wash=0), .003)
    louvres(M, .02, 1.702, .3, .5, .26, 7, axis='x')
    M.box(1.7, .1, 1.45, .012, .2, .12, 'gold', .003)
    tower(M, 1.5, .3, 1.78, .36)
    M.cbox(-1.0, -.98, 0, .06, .06, 1.2, 'gold', .006)
    M.cbox(1.0, -.98, 0, .06, .06, 1.2, 'gold', .006)
    mesh_panel(M, (-.96, -.98), (-.06, -.98), .12, 1.12)
    mesh_panel(M, (0, -.98), (.96, -.98), .12, 1.12)
    M.cbox(-.03, -.98, 0, .05, .05, 1.2, 'gold', .006)
    return dict(foot=[4.2, 2.1])


@model
def welder(M):
    """A welding power source on its cart, with its gas bottle."""
    put(M, 'powerTool_welding_station_d01', turn=-90, k=1.12, paints={'plastic__green': 'rose2', 'paintedworn': 'verte', 'darkred': 'umber', 'powder': 'umber', 'trans': 'screen'})
    return dict(foot=[.7, 1.2])


@model
def machine(M):
    """An enclosed process machine, for equipment whose kind Halberd has no drawing of: a lit window, a hopper, a panel."""
    st = mat('steel', rough=.34, metal=.5)
    feet(M, [(x, y) for x in (-.85, .85) for y in (-.5, .5)])
    M.box(-1.0, -.62, .07, 2.0, 1.24, .16, 'umber', .016)
    M.box(-1.0, -.62, .23, 2.0, 1.24, .56, 'cream', .02)                   # lower cabinet
    M.box(-1.0, -.62, 1.62, 2.0, 1.24, .2, 'cream', .02)                   # top
    M.box(-.9, .3, .78, 1.26, .31, .86, 'clay', .01)                        # back of the chamber
    for x, w in ((-1.0, .12), (.34, .66)):
        M.box(x, -.62, .78, w, 1.24, .86, 'cream', .014)
    M.box(-.88, -.5, .78, 1.22, .8, .05, 'dark', .004)
    M.box(-.86, -.52, 1.585, 1.18, .06, .025, mat('lamp', emit=7, mottle=0, wash=0), .004)
    for i, x in enumerate((-.66, -.3, .06)):                               # three stations on a table inside
        M.cyl((x, -.12, .83), (x, -.12, .9), .13, st, c=.006)
        M.cyl((x, -.12, .9), (x, -.12, 1.0), .07, 'brass', c=.006)
        M.cyl((x, -.12, 1.6), (x, -.12, 1.24 - .06 * (i == 1)), .055, 'steel2', c=.004)
        M.cyl((x, -.12, 1.25 - .06 * (i == 1)), (x, -.12, 1.1 - .06 * (i == 1)), .028, st, c=.004)
    M.box(-.9, -.632, .76, 1.26, .016, .05, 'rose', .004)                  # the window's frame and one glazed door
    M.box(-.9, -.632, 1.6, 1.26, .016, .05, 'rose', .004)
    for x in (-.9, -.3, .31):
        M.box(x, -.632, .8, .05, .016, .82, 'rose', .004)
    handle(M, (-.26, -.63, 1.08), (-.26, -.63, 1.34), (0, -.04, 0), .011)
    M.box(-1.002, -.628, .56, 2.004, .01, .07, 'rose', .003)
    louvres(M, -.88, -.622, .3, .42, .18, 5)
    seam(M, -.36, -.62, .28, .64, .25)
    M.box(.42, -.63, .3, .34, .01, .13, 'vellum', .004)
    M.box(.45, -.634, .35, .2, .006, .02, 'umber', 0)
    with M.at(.68, -.7, 1.0), M.tilt((0, 0, 0), (1, 0, 0), 8):
        panel(M, .42, .52, .5, 3)
    M.box(.998, -.4, .32, .01, .8, 1.2, 'vellum', .004)                    # right side: a door, louvres, isolator
    louvres(M, -.3, 1.008, .42, .58, .28, 8, axis='x')
    M.cyl((1.0, .26, 1.3), (1.035, .26, 1.3), .045, 'umber', n=24)
    M.box(1.03, .252, 1.26, .02, .016, .08, 'gold', .003)
    # on top: a hopper, a duct, the tower
    M.prism([(-.86, 1.82), (-.44, 1.82), (-.3, 2.2), (-1.0, 2.2)], 'y', -.2, .4, 'stone', .01)
    M.prism([(-.98, 2.17), (-.32, 2.17), (-.32, 2.215), (-.98, 2.215)], 'y', -.18, .38, 'dark', 0)
    M.cyl((.1, .3, 1.82), (.1, .3, 2.1), .12, 'steel2', c=.01)
    M.cyl((.1, .3, 2.1), (.1, .3, 2.13), .15, 'umber', c=.008)
    tower(M, .8, .3, 1.82, .36)
    return dict(foot=[2.2, 1.4])


# ---- Robot stations ---------------------------------------------------------------------------------------------
def bench(M, x, y, w=1.5, d=.7, h=.88, turn=0, top='wood'):
    """A heavy workbench with a shelf under it, its top at h."""
    put(M, 'warehouse_packingTable_heavyDuty_c02', x, y, turn=turn, size=(w, d, h), paints={'wood': top, 'metal|plastic': 'stone'})


@model
def arm(M):
    """A cobot at a work table, for a robot whose job Halberd isn't told."""
    pedestal(M)
    f = cobot(M, (.62, -.34, 1.16), tip=-90)
    fingers(M, f, .06, (.032, .14, 'brass'))
    bench(M, .86, -.42, 1.0, .72, .8, 0, 'stone')
    for i in range(3):
        for j in range(2):
            M.cyl((.62 + i * .2, -.56 + j * .2, .8), (.62 + i * .2, -.56 + j * .2, .87), .034, 'steel' if i else 'brass', c=.004, n=24)
    controller(M, -.78, -.1)
    M.tube([(-.55, .0, .4), (-.46, .04, .06), (-.3, .05, .03), (-.13, .06, .2), (-.12, .03, .5), (-.06, .02, .74)], .014, 'ink')
    return dict(foot=[2.5, 1.7])


def open_case(M, x, y, z, w=.5, d=.38, h=.28, turn=0, full=5):
    """A carton with its flaps open, bottles standing in it."""
    with M.at(x, y, z, turn):
        t = .008
        M.cbox(0, 0, 0, w, d, .01, 'card2', 0)
        for s in (-1, 1):
            M.cbox(0, s * (d / 2 - t / 2), 0, w, t, h, 'card', .001, 1)
            M.cbox(s * (w / 2 - t / 2), 0, 0, t, d, h, 'card', .001, 1)
            with M.tilt((0, s * d / 2, h), (1, 0, 0), -s * 128):
                M.box(-w / 2, (0 if s < 0 else -d * .42) + (0 if s < 0 else d * .42) , h, w, d * .42 * (1 if s < 0 else 1) * 1, .006, 'card2', 0) if s < 0 else M.box(-w / 2, s * d / 2 - d * .42, h, w, d * .42, .006, 'card2', 0)
            with M.tilt((s * w / 2, 0, h), (0, 1, 0), s * 128):
                M.box(s * w / 2 - (w * .3 if s > 0 else 0), -d / 2, h, w * .3, d, .006, 'card2', 0)
        k = 0
        for i in range(4):
            for j in range(3):
                k += 1
                if k > full:
                    continue
                bottle(M, (i - 1.5) * w * .235, (j - 1) * d * .3, .01)


def bottle(M, x, y, z, r=.045, h=.2, m='verte2'):
    M.turned([(0, 0), (r, 0), (r, h * .68), (r * .45, h * .86), (r * .42, h * .95)], (x, y, z), (0, 0, 1), m, 20, 40)
    M.cyl((x, y, z + h * .93), (x, y, z + h), r * .5, 'vellum', c=.003, n=16)
    M.cyl((x, y, z + h * .2), (x, y, z + h * .56), r * 1.02, 'vellum', c=0.0005, n=20)


@model
def arm_pack(M):
    """A cobot packing: it lowers bottles into an open case on a short roller table; flat cartons wait beside it."""
    pedestal(M)
    f = cobot(M, (.66, -.4, 1.42), tip=-90)
    p = suction(M, f, .3, .2)
    ang = math.degrees(math.atan2(f[2].y, f[2].x))
    with M.at(p.x, p.y, p.z - .17, ang):
        for i in (-1, 0, 1):
            for j in (-.5, .5):
                bottle(M, i * .1, j * .1, 0, .043, .18)
    # the roller table with the case being filled and one closed
    with M.at(.86, -.42):
        for i in range(12):
            M.cyl((-.6 + i * .11, -.3, .7), (-.6 + i * .11, .3, .7), .036, mat('steel', rough=.34, metal=.45), c=.004, n=20)
        for s in (-1, 1):
            M.box(-.68, s * .33 - .02, .6, 1.34, .04, .14, 'stone', .008)
        for x in (-.52, .5):
            for s in (-1, 1):
                M.cbox(x, s * .33, .015, .06, .05, .6, 'steel2', .006, 1)
                M.cyl((x, s * .33, 0), (x, s * .33, .018), .042, 'ink', n=16)
            M.cbox(x, 0, .2, .04, .64, .04, 'steel2', .005, 1)
        open_case(M, -.2, .0, .74, .5, .38, .26, 0, 6)
        carton(M, .42, 0, .74, .36, .4, .26, 0)
    # magazine of flat cartons
    with M.at(-.12, -.86, 0, 0):
        M.cbox(0, 0, .0, .62, .4, .04, 'umber', .006)
        for s in (-1, 1):
            M.cbox(s * .29, .17, .04, .035, .035, .75, 'steel2', .004, 1)
        for i in range(12):
            M.cbox(.01 * math.sin(i * 5), .01 * math.cos(i * 3), .045 + i * .024, .54, .34, .02, 'card' if i % 3 else 'card2', .001, 1)
    controller(M, -.86, -.06)
    M.tube([(-.62, .04, .4), (-.5, .06, .06), (-.3, .06, .03), (-.13, .06, .2), (-.12, .03, .5), (-.06, .02, .74)], .014, 'ink')
    return dict(foot=[2.6, 1.7])


@model
def arm_pallet(M):
    """A cobot palletising: on a lifting column, it sets a carton on the third layer of a pallet."""
    M.cbox(0, 0, 0, .7, .6, .03, 'steel2', .008)
    M.bolts([(x, y, .03) for x in (-.3, .3) for y in (-.25, .25)], (0, 0, 1), .018, .016)
    M.cbox(0, 0, .03, .3, .3, .78, 'stone', .014)
    M.cbox(0, 0, .8, .24, .24, .34, 'steel', .01)
    M.cbox(0, 0, 1.1, .34, .34, .03, 'steel2', .006)
    M.box(-.08, -.156, .3, .16, .01, .3, 'cream', .004)
    f = cobot(M, (.92, -.3, 1.5), tip=-90, base=(0, 0, 1.13))
    p = suction(M, f, .36, .26)
    ang = math.degrees(math.atan2(f[2].y, f[2].x))
    carton(M, p.x, p.y, p.z - .3, .42, .3, .26, ang)
    pallet(M, 1.05, -.42)
    stack(M, 1.05, -.42, .146, 3, 2, 3, .39, .38, .27, 3, drop=2)
    # a sheet of corner board, and a short infeed at the back with the next carton
    with M.at(.55, .66):
        for i in range(9):
            M.cyl((-.44 + i * .11, -.24, .66), (-.44 + i * .11, .24, .66), .034, mat('steel', rough=.34, metal=.45), c=.004, n=20)
        for s in (-1, 1):
            M.box(-.5, s * .27 - .02, .57, 1.0, .04, .13, 'stone', .008)
        for x in (-.4, .4):
            for s in (-1, 1):
                M.cbox(x, s * .27, 0, .055, .05, .58, 'steel2', .006, 1)
        carton(M, .2, 0, .695, .42, .3, .26, 2)
        carton(M, -.3, 0, .695, .42, .3, .26, -2)
    controller(M, -.82, -.1)
    M.tube([(-.58, .0, .4), (-.48, .05, .06), (-.3, .06, .03), (-.17, .06, .2), (-.17, .03, .8), (-.07, .02, 1.14)], .014, 'ink')
    return dict(foot=[2.8, 2.0])


@model
def arm_weld(M):
    """A welding cobot at a fixture table, its torch at the joint of a bracket, curtains behind."""
    pedestal(M, .6)
    f = cobot(M, (.6, -.3, 1.28), tip=-62, base=(0, 0, .6))
    o, t, n, e = f
    M.cyl(o, o + t * .05, .04, 'umber', c=.004)
    M.cyl(o + t * .04, o + t * .14, .03, 'ink', c=.006)
    a = o + t * .14
    b, c, d = a + t * .1, a + t * .19 - e * .02, a + t * .27 - e * .075
    M.tube([a, b, c, d], .015, 'brass')
    M.cyl(c + (d - c) * .5, d, .023, 'brass', r2=.017)
    M.tube([d, d + (d - c).normalized() * .03], .004, 'steel', smooth=False)
    tip = d + (d - c).normalized() * .035
    M.ball(tip, .016, mat('lamp', emit=9, mottle=0, wash=0))
    dress(M, f, .02, .06, 'ink', (-.34, .46), .03, [(-.6, .5, .025), (-.9, .44, .025)])
    # the table: a slotted plate with clamps and the bracket
    with M.at(.82, -.42):
        for i in (-1, 1):
            for j in (-1, 1):
                M.cbox(i * .5, j * .28, 0, .09, .09, .74, 'umber', .008)
        M.cbox(0, 0, .74, 1.2, .76, .08, 'steel2', .01)
        for i in range(7):
            for j in range(4):
                M.cyl((-.51 + i * .17, -.27 + j * .18, .819), (-.51 + i * .17, -.27 + j * .18, .8215), .017, 'dark', c=0, n=14)
        M.box(-.38, -.2, .82, .62, .32, .022, 'steel', .003)
        M.box(-.38, .05, .84, .62, .022, .26, 'steel', .003)
        for x in (-.3, .12):
            M.prism([(.05, .842), (-.15, .842), (.05, 1.05)], 'x', x, x + .02, 'steel', .001)
        for x, y in ((-.45, -.1), (.31, -.06)):
            M.cbox(x, y, .82, .07, .07, .12, 'rose2', .008)
            M.box(x - .09 if x > 0 else x - .02, y - .02, .92, .11, .04, .024, 'rose2', .004)
            M.cyl((x, y, .94), (x, y, 1.0), .012, 'steel', n=12)
            M.tube([(x - .04, y, 1.0), (x + .04, y, 1.0)], .008, 'steel', smooth=False, n=8)
    # curtains in frames, behind and to the left
    cur = mat('sage', rough=.5, spec=.3, mottle=.03, wash=.25)
    for (x0, y0, x1, y1) in ((-.62, .86, .42, .86), (.5, .86, 1.54, .86)):
        for x, y in ((x0, y0), (x1, y1)):
            M.cbox(x, y, 0, .045, .045, 1.52, 'umber', .005, 1)
            M.cbox(x, y, 0, .1, .42, .03, 'umber', .005, 1)
        M.tube([(x0, y0, 1.5), (x1, y1, 1.5)], .016, 'umber', smooth=False)
        for i in range(6):
            w = (x1 - x0 - .08) / 6
            M.box(x0 + .04 + i * w, y0 - .012 + (.014 if i % 2 else 0), .16, w * 1.08, .008, 1.3, cur, 0)
            M.cyl((x0 + .04 + (i + .5) * w, y0 - .02, 1.44), (x0 + .04 + (i + .5) * w, y0 + .02, 1.44), .012, 'steel', n=12)
    controller(M, -.84, -.14)
    M.tube([(-.6, -.04, .4), (-.48, .02, .06), (-.3, .04, .03), (-.13, .06, .2), (-.12, .03, .45), (-.06, .02, .62)], .014, 'ink')
    return dict(foot=[2.8, 2.0])


@model
def arm_deburr(M):
    """A cobot finishing castings with a spindle, then packing them in a carton beside the bench."""
    pedestal(M)
    f = cobot(M, (.6, -.3, 1.38), tip=-72)
    o, t, n, e = f
    M.cyl(o, o + t * .05, .042, 'umber', c=.004)
    M.cyl(o + t * .04, o + t * .2, .042, 'steel', c=.008)
    M.cyl(o + t * .2, o + t * .24, .022, 'umber', c=.003)
    M.cyl(o + t * .24, o + t * .31, .008, 'steel', n=12)
    M.turned([(0, 0), (.022, .004), (.026, .02), (.012, .045), (0, .05)], o + t * .29, t, 'brass', 24, 40)
    dress(M, f, .012, .1, 'ink', (-.26, .3), .03, [(-.5, .3, .02), (-.7, .1, .02)])
    # the bench: fixture, casting with bores and ribs, two done
    bench(M, .82, -.42, 1.3, .74, .82, 0, 'stone')

    def casting(x, y, z, s=1., m='steel'):
        with M.at(x, y, z, 8, s):
            M.cbox(0, 0, 0, .34, .24, .035, m, .012)
            M.cyl((-.06, 0, .03), (-.06, 0, .15), .075, m, c=.008)
            M.cyl((-.06, 0, .148), (-.06, 0, .152), .048, 'dark', c=0)
            M.cyl((.1, 0, .03), (.1, 0, .09), .045, m, c=.006)
            M.cyl((.1, 0, .088), (.1, 0, .092), .024, 'dark', c=0)
            M.prism([(-.02, .035), (.09, .035), (-.02, .12)], 'y', -.01, .01, m, .002)
            M.bolts([(x_, y_, .035) for x_ in (-.14, .14) for y_ in (-.09, .09)], (0, 0, 1), .014, .002, 'dark')
    M.cbox(.6, -.4, .82, .42, .34, .05, 'rose2', .01)
    casting(.6, -.4, .87)
    casting(1.16, -.58, .82, .9, 'steel2')
    casting(1.16, -.28, .82, .9, 'steel')
    carton(M, 1.6, -.9, 0, .5, .4, .32, 6)
    open_case(M, 1.0, -1.1, 0, .54, .42, .3, -4, 0)
    casting(1.0, -1.1, .02, .9, 'steel')
    controller(M, -.8, -.12)
    M.tube([(-.57, -.02, .4), (-.46, .03, .06), (-.3, .05, .03), (-.13, .06, .2), (-.12, .03, .5), (-.06, .02, .74)], .014, 'ink')
    return dict(foot=[2.8, 2.0])


# ---- Mobile robots ----------------------------------------------------------------------------------------------
def rounded(w, d, r, n=7):
    P = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        P += [(cx + r * math.cos(rad(a0 + 90 * i / n)), cy + r * math.sin(rad(a0 + 90 * i / n))) for i in range(n + 1)]
    return P


def amr_base(M, w=1.0, d=.68):
    """A low autonomous mobile robot: scanners at two corners, a light band, a deck that lifts."""
    M.prism(rounded(w - .08, d - .08, .1), 'z', .025, .09, 'ink', .004)
    for x in (-.26, .26):
        for s in (-1, 1):
            M.cyl((x, s * (d / 2 - .1), .055), (x, s * (d / 2 - .03), .055), .055, 'ink', c=.008, n=28)
    M.prism(rounded(w, d, .13), 'z', .075, .235, 'verte', .018)
    M.prism(rounded(w + .006, d + .006, .132), 'z', .168, .186, mat('vellum', emit=.25, wash=0), .002)
    M.prism(rounded(w - .03, d - .03, .12), 'z', .235, .262, 'verte2', .008)
    M.prism(rounded(w - .2, d - .16, .05), 'z', .262, .285, 'umber', .006)
    for y in (-.14, .14):
        M.cbox(0, y, .285, w - .3, .05, .008, 'rubber', .002, 1)
    for x, y in ((-w / 2 + .07, -d / 2 + .07), (w / 2 - .07, d / 2 - .07), (w / 2 - .07, -d / 2 + .07)):
        M.cyl((x, y, .1), (x, y, .15), .075, 'dark', c=.004, n=28)
        M.cyl((x, y, .112), (x, y, .138), .0765, mat('glass', rough=.15, spec=.6), c=.002, n=28)
    M.box(-.09, -d / 2 - .006, .196, .18, .012, .03, 'umber', .003)
    M.cyl((-w / 2 + .12, d / 2 - .12, .26), (-w / 2 + .12, d / 2 - .12, .295), .028, 'gold', n=24)
    M.box(w / 2 - .003, -.12, .1, .008, .24, .05, 'umber', .003)


@model
def amr(M):
    """A mobile robot with an empty deck."""
    amr_base(M)
    return dict(foot=[1.1, .8])


@model
def amr_cart(M):
    """A mobile robot under a shelf cart of parts totes."""
    amr_base(M)
    for x in (-.4, .4):
        for y in (-.25, .25):
            M.cbox(x, y, .29, .035, .035, .82, 'steel', .004, 1)
    for i, z in enumerate((.3, .68, 1.06)):
        M.cbox(0, 0, z, .86, .56, .024, 'stone', .005)
        M.cbox(0, -.27, z + .02, .86, .014, .035, 'stone', .003, 1)
    with M.at(-.2, 0, .326):
        tote(M, .38, .44, .22, 'slate')
    with M.at(.21, 0, .326):
        tote(M, .38, .44, .22, 'verte')
    with M.at(-.2, 0, .706):
        tote(M, .38, .44, .22, 'rose2')
    with M.at(.21, 0, .706):
        tote(M, .38, .44, .22, 'slate')
    carton(M, -.18, .02, 1.085, .36, .36, .2, 3)
    return dict(foot=[1.1, .8])


@model
def amr_tote(M):
    """A mobile robot carrying two totes on a low rack."""
    amr_base(M)
    M.cbox(0, 0, .29, .84, .54, .03, 'stone', .006)
    for s in (-1, 1):
        M.tube([(s * .41, -.24, .31), (s * .41, -.24, .48), (s * .41, .24, .48), (s * .41, .24, .31)], .013, 'steel', smooth=False)
    with M.at(-.2, 0, .32):
        tote(M, .37, .46, .26, 'slate')
    with M.at(.2, 0, .32):
        tote(M, .37, .46, .26, 'verte')
    return dict(foot=[1.1, .8])


@model
def amr_pallet(M):
    """A larger mobile robot carrying a pallet of cartons."""
    amr_base(M, 1.26, .84)
    with M.at(0, 0, .285):
        pallet(M)
    stack(M, 0, 0, .43, 3, 2, 3, .39, .385, .25, 8, drop=1)
    return dict(foot=[1.4, 1.0])


# ---- Humanoids: a demonstration only, support is in development -------------------------------------------------------
def person(M, hands, walk=0., look=0., body='slate2', trim='slate'):
    """A humanoid robot about 1.7 m tall, facing -y, its hands at the two points given (left, right)."""
    J = 'ink'
    hip, z0 = .1, .9
    for s, sw in ((-1, walk), (1, -walk)):
        H, K, A = Vector((s * hip, 0, z0)), Vector((s * hip * 1.05, -.05 - sw * .5, .49)), Vector((s * hip * 1.08, .02 - sw, .1 + max(0, -sw) * .15))
        M.ball(H, .072, J)
        M.capsule(H + (K - H) * .14, H + (K - H) * .86, .078, body, r2=.06)
        M.ball(K, .056, J)
        M.cyl(K - Vector((.062, 0, 0)), K + Vector((.062, 0, 0)), .04, trim, c=.01)
        M.capsule(K + (A - K) * .2, K + (A - K) * .84, .058, body, r2=.042)
        M.ball(A, .04, J)
        M.box(A.x - .052, A.y - .17, A.z - .1, .104, .27, .062, trim, .026)
        M.box(A.x - .05, A.y - .165, A.z - .1, .1, .26, .018, J, .008)
    M.cbox(0, 0, .86, .27, .19, .14, trim, .05)
    M.cyl((0, 0, .98), (0, 0, 1.1), .088, J, c=.01)
    for i in range(3):
        M.cyl((0, 0, 1.0 + i * .03), (0, 0, 1.016 + i * .03), .096, trim, c=.003)
    # chest: a shell that widens to the shoulders, a plate, a back pack
    M.prism([(-.14, 1.09), (.14, 1.09), (.205, 1.3), (.185, 1.46), (-.185, 1.46), (-.205, 1.3)], 'y', -.12, .11, body, .045)
    M.prism([(-.085, 1.16), (.085, 1.16), (.13, 1.32), (.115, 1.41), (-.115, 1.41), (-.13, 1.32)], 'y', -.131, -.118, 'vellum', .006)
    M.cyl((0, -.13, 1.33), (0, -.139, 1.33), .026, mat('screen', emit=.6, wash=0), n=28)
    M.cbox(0, .14, 1.14, .26, .1, .28, trim, .03)
    # head: a smooth shell with a dark visor, no face
    with M.at(0, 0, 0, look):
        M.cyl((0, 0, 1.45), (0, 0, 1.53), .045, J, c=.004)
        M.cbox(0, -.01, 1.52, .18, .21, .225, body, .075, 4)
        M.cbox(0, -.085, 1.575, .155, .075, .11, mat('dark', rough=.15, spec=.6, wash=0), .03, 3)
        for s in (-1, 1):
            M.cyl((s * .088, 0, 1.63), (s * .1, 0, 1.63), .034, trim, c=.005, n=28)
    # arms: shoulder, elbow found so the hand lands on its point, forearm, hand
    for s, h in zip((-1, 1), hands):
        S, T = Vector((s * .245, -.005, 1.405)), Vector(h)
        U, F = .29, .28
        v = T - S
        L = min(v.length, (U + F) * .995)
        d = v.normalized()
        out = Vector((s * .55, .35, -.75))
        out = (out - d * out.dot(d)).normalized()
        c = (U * U + L * L - F * F) / (2 * U * L)
        E = S + d * (U * c) + out * (U * math.sqrt(max(0, 1 - c * c)))
        M.ball(S, .07, J)
        M.cyl(S - Vector((s * .02, 0, 0)), S + Vector((s * .068, 0, 0)), .062, trim, c=.02)
        M.capsule(S + (E - S) * .24, S + (E - S) * .82, .052, body, r2=.045)
        M.ball(E, .045, J)
        M.capsule(E + (T - E) * .18, E + (T - E) * .78, .047, body, r2=.036)
        M.ball(E + (T - E) * .9, .03, J)
        g = (T - E).normalized()
        M.capsule(T - g * .015, T + g * .025, .036, trim, r2=.03)


@model
def humanoid(M):
    """A humanoid standing ready."""
    person(M, ((-.33, -.1, .9), (.33, -.1, .9)), 0, 0)
    return dict(foot=[.9, .6])


@model
def humanoid_bench(M):
    """A humanoid at an assembly bench, fitting a bracket to a housing."""
    with M.at(0, .3):
        person(M, ((-.15, -.44, 1.05), (.17, -.45, 1.06)), 0, 6)
    bench(M, 0, -.32, 1.6, .7, .88)
    M.cbox(.02, -.22, .88, .5, .34, .016, 'verte', .003)                # mat, housing, bracket
    M.cbox(.0, -.16, .896, .3, .18, .11, 'steel', .014)
    M.cyl((-.06, -.16, 1.0), (-.06, -.16, 1.03), .05, 'steel2')
    M.cyl((.08, -.16, 1.0), (.08, -.16, 1.02), .035, 'steel2')
    M.prism([(-.02, 1.006), (.12, 1.006), (.12, 1.02), (0, 1.02), (0, 1.1), (-.02, 1.1)], 'y', -.23, -.18, 'brass', .002)
    for i, m in enumerate(('slate', 'rose2', 'verte')):                  # small totes of fixings
        with M.at(-.64 + i * .21, -.42, .88):
            tote(M, .19, .28, .11, m)
    carton(M, .58, -.2, .88, .32, .3, .2, 4)
    M.cyl((.4, -.52, .88), (.4, -.52, .9), .03, 'umber', n=16)           # driver on its stand
    M.capsule((.4, -.52, .93), (.4, -.52, 1.06), .022, 'gold', n=20)
    M.cyl((.4, -.52, 1.06), (.4, -.52, 1.12), .008, 'steel', n=12)
    return dict(foot=[1.7, 1.4])


@model
def humanoid_tote(M):
    """A humanoid carrying a tote."""
    person(M, ((-.27, -.36, 1.06), (.27, -.36, 1.06)), .16, 4)
    with M.at(0, -.38, .98):
        tote(M, .52, .36, .25, 'rose2')
    return dict(foot=[.9, .9])


# ---- What stands round them -------------------------------------------------------------------------------------
@model
def workbench(M):
    """An assembly bench with drawers, a back board and bins of fixings."""
    put(M, 'furniture_workbench_standard_e01', turn=-90, k=1.3, paints={'wood': 'wood', 'painted_black': 'umber', 'painted_gray': 'cream', 'plastic__blue': 'slate'})
    M.cbox(-.3, -.06, .872, .42, .3, .014, 'verte', .003)
    M.cbox(-.3, -.04, .886, .24, .15, .09, 'steel', .012)
    M.cyl((-.34, -.04, .974), (-.34, -.04, 1.0), .04, 'steel2')
    with M.at(.16, -.1, .872, 6):
        tote(M, .3, .2, .13, 'rose2')
    carton(M, .62, .02, .872, .3, .24, .18, -5)
    return dict(foot=[2.1, .9])


@model
def rack(M):
    """Pallet racking with two decks of cartons and totes."""
    put(M, 'rack_long_empty_a01', paints={'.': 'slate'}, where=lambda c, was: 'slate' if abs(c.x) > 1.86 else 'stone' if abs(c.y) < .47 else 'ochre')
    k = 0
    for z, row in ((.51, ('carton', 'tote', 'carton')), (2.51, ('tote', 'carton', 'carton'))):
        for x, what in zip((-1.23, 0, 1.23), row):
            k += 1
            with M.at(x, 0, z):
                pallet(M, 0, 0, 1.16, .82)
                if what == 'carton':
                    stack(M, 0, 0, .146, 3, 2, 3 if z < 1 else 2, .375, .39, .3 if z < 1 else .25, 20 + k, drop=k % 3)
                else:
                    totes(M, .146, 3 if z < 1 else 2, k)
    return dict(foot=[4.1, 1.2])


@model
def rack_side(M):
    """The same racking along a side wall, so it hides nothing that stands behind it."""
    with M.at(turn=90):
        rack(M)
    return dict(foot=[1.2, 4.1])


@model
def charger(M):
    """A charging post for mobile robots, with its pad on the floor."""
    put(M, 'equipment_robot_charger_a01', turn=-90, only='(charger|glass)_02', paints={'trans': 'slate', 'plastic__equipment': 'cream', 'white': 'vellum'},
        where=lambda c, was: None if c.x < -.54 else 'screen' if 1.02 < c.z < 1.3 and abs(c.y) < .2 and c.x > -.3 else was)
    return dict(foot=[.9, 1.8])


@model
def pallet_cartons(M):
    pallet(M)
    stack(M, 0, 0, .146, 3, 2, 3, .39, .385, .26, 11, drop=1)
    return dict(foot=[1.3, .9])


@model
def pallet_bars(M):
    """Bar stock on a pallet: round bars in three layers between bearers."""
    pallet(M, 0, 0, 1.5, .8)
    k = 0
    for z in range(3):
        for y in (-.34, .34):
            M.cbox(-.55 if y < 0 else .55, 0, .146 + z * .115, .05, .72, .02, 'wood2', .003, 1)
        for i in range(7):
            k += 1
            j = .03 * math.sin(k * 2.3)
            M.cyl((-.74 + j, -.3 + i * .1, .212 + z * .115), (.74 + j, -.3 + i * .1, .212 + z * .115), .046, mat(('steel', 'brass', 'steel2')[(k * 7) % 3], rough=.36, metal=.4), c=.005, n=24)
    for x in (-.4, .4):
        M.tube([(x, -.36, .15), (x, -.36, .5), (x, .36, .5), (x, .36, .15)], .008, 'ink', smooth=False)
    return dict(foot=[1.6, .9])


@model
def pallet_totes(M):
    pallet(M)
    totes(M, .146, 3, 0)
    return dict(foot=[1.3, .9])


@model
def pallet_steel(M):
    """Cut steel for welding: plates, angles and box section on a pallet."""
    pallet(M, 0, 0, 1.5, .8)
    for i in range(6):
        M.cbox(-.38, .02 + .006 * math.sin(i * 3), .148 + i * .022, .62, .56, .018, 'steel2' if i % 2 else 'steel', .002, 1)
    for k in range(2):
        for i in range(5):
            y, z = -.26 + i * .13, .148 + k * .1
            M.cbox(.36, y, z, .7, .09, .09, 'steel', .008)
            M.box(.71, y - .033, z + .012, .003, .066, .066, 'dark', 0)
    return dict(foot=[1.6, .9])


@model
def swarf_bin(M):
    """A wheeled bin of swarf."""
    with M.at():
        for i in (-.18, .18):
            for j in (-.22, .22):
                M.cyl((i, j - .015, .045), (i, j + .015, .045), .045, 'ink', c=.004, n=20)
        M.prism([(-.24, .09), (.24, .09), (.33, .7), (-.33, .7)], 'y', -.3, .3, 'verte', .012)
        M.prism([(-.3, .66), (.3, .66), (.305, .69), (-.305, .69)], 'y', -.27, .27, 'dark', 0)
        for i in range(34):
            a, b = math.sin(i * 12.9) * .25, math.cos(i * 7.7) * .23
            M.ring((a, b, .7 + .02 * math.sin(i * 3)), (math.sin(i), math.cos(i * 2), .7), .036, .006, 'steel', 10)
        M.tube([(-.3, -.2, .72), (-.44, -.2, .82), (-.44, .2, .82), (-.3, .2, .72)], .014, 'steel', smooth=False)
    return dict(foot=[.8, .7])


@model
def cabinet(M):
    """A power cabinet with a small monitor PC on top: the kind of PC that reads the robots."""
    M.cbox(0, 0, 0, .8, .45, .08, 'umber', .005)
    M.cbox(0, 0, .08, .8, .45, 1.4, 'cream', .016)
    for s in (-1, 1):
        M.box(-.385 if s < 0 else .005, -.232, .12, .38, .012, 1.32, 'vellum', .004)
    handle(M, (-.03, -.236, .72), (-.03, -.236, .92), (0, -.03, 0), .009)
    handle(M, (.05, -.236, .72), (.05, -.236, .92), (0, -.03, 0), .009)
    louvres(M, -.33, -.232, .2, .28, .18, 5)
    louvres(M, .06, -.232, .2, .28, .18, 5)
    louvres(M, -.14, .402, .3, .28, .3, 7, axis='x')
    M.box(-.3, -.24, 1.2, .16, .012, .1, 'gold', .003)
    M.cbox(.1, .02, 1.48, .3, .24, .07, 'ink', .01)
    M.cyl((.2, -.1, 1.51), (.2, -.107, 1.51), .008, mat('verte2', emit=2, wash=0), n=12)
    M.cbox(-.2, .06, 1.48, .16, .12, .012, 'ink', .004)
    M.cbox(-.2, .08, 1.49, .03, .03, .12, 'ink', .003, 1)
    M.cbox(-.2, .06, 1.56, .4, .03, .26, 'ink', .008)
    M.box(-.385, .038, 1.578, .37, .008, .225, mat('screen', rough=.25, emit=.6, mottle=.02, wash=0), .002)
    for i, v in enumerate((.3, .5, .42, .7, .56, .8)):
        M.box(-.36 + i * .056, .034, 1.6, .036, .004, .16 * v, mat('vellum', emit=.5, wash=0), 0)
    return dict(foot=[.9, .6])


FENCE = 1.5


@model
def fence(M):
    """One guard panel along x, a post at each end; panels share posts when set side by side."""
    for x in (0, FENCE):
        M.cbox(x, 0, 0, .06, .06, 1.32, 'gold', .006)
        M.cbox(x, 0, 0, .16, .16, .016, 'steel2', .004)
        M.cbox(x, 0, 1.31, .066, .066, .02, 'umber', .004)
    mesh_panel(M, (.045, 0), (FENCE - .045, 0), .14, 1.26, 'umber', 11)
    return dict(foot=[FENCE, .2])


@model
def fence_y(M):
    """The same panel along y, going back from the origin."""
    with M.at(turn=90):
        fence(M)
    return dict(foot=[.2, FENCE])


# ---- The hall: a Florentine arcade as a cut-away wall. White plaster, grey stone arches on engaged columns, a glazed
# roundel over each column, and a factory's steel windows inside. One bay repeats: hall.py renders a run of bays and
# cuts out the middle one and the end one.
BAY, WALL_H, WALL_T = 2.4, 2.7, .3


def wmat(name, **k):
    return mat(name, mottle=.012, **k)


def column(M, x, y=0., spring=1.32):
    """An engaged column on the wall's face: base, shaft, capital, impost block."""
    st, st2 = wmat('serena'), wmat('serena2')
    M.box(x - .15, y - .15, 0, .3, .16, .16, st2, .006)
    M.turned([(.0, 0), (.115, 0), (.125, .02), (.115, .045), (.098, .055), (.104, .075), (.085, .095), (.0, .095)], (x, y - .02, .16), (0, 0, 1), st, 40, 40)
    M.turned([(0, 0), (.083, 0), (.086, .3), (.076, .82), (0, .82)], (x, y - .02, .25), (0, 0, 1), st, 40, 60)
    z = 1.06
    M.turned([(0, 0), (.09, 0), (.094, .012), (.09, .024), (.08, .03), (.082, .07), (.115, .13), (.125, .15), (0, .15)], (x, y - .02, z), (0, 0, 1), st, 40, 40)
    for i in range(7):                                     # leaves on the capital
        a = math.pi * (1 + (i + .5) / 7)
        M.capsule((x + .083 * math.cos(a), y - .02 + .083 * math.sin(a), z + .04), (x + .118 * math.cos(a), y - .02 + .118 * math.sin(a), z + .125), .013, st2, r2=.019, n=10)
    M.box(x - .15, y - .15, z + .15, .3, .16, .05, st2, .006)
    M.box(x - .13, y - .12, z + .2, .26, .13, spring - z - .2, st, .004)


def tondo(M, x, z=2.06, r=.15):
    """A glazed roundel, blue with a white wreath, in a stone frame."""
    M.turned([(r * .82, 0), (r + .035, 0), (r + .035, .02), (r + .01, .045), (r * .86, .03), (r * .82, 0)], (x, .0, z), (0, -1, 0), wmat('serena'), 48, 40)
    M.cyl((x, .005, z), (x, -.016, z), r * .9, wmat('tondo', rough=.3, clear=.5), c=.002, n=48)
    M.ring((x, -.018, z), (0, 1, 0), r * .5, .014, wmat('gesso', rough=.4, clear=.4), 36)
    M.ball((x, -.014, z), .026, wmat('gesso', rough=.4, clear=.4))


def arch_bay(M, x, first=False):
    """One bay from x to x + BAY, its face on y = 0 and the wall behind. Each carries the column on its right; the first
    carries the one on its left too. What runs through from bay to bay is drawn as one piece."""
    w, H, t = BAY, WALL_H, WALL_T
    pier, spring, sill = .3, 1.32, .5
    r = w / 2 - pier
    cx, n, top = x + w / 2, 32, H - .26
    pl, st, st2 = wmat('gesso'), wmat('serena'), wmat('serena2')
    arc = lambda q, a, b, z=spring: [(cx - q * math.cos(math.pi * i / n), z + q * math.sin(math.pi * i / n)) for i in range(a, b + 1)]
    R = r + .01                                            # the plaster stands back a little, so the stone covers its edge
    left = arc(R, 0, n // 2)
    right = [(2 * cx - p, q) for p, q in left]
    with M.one('plaster'):
        M.prism([(x, 0), (cx, 0), (cx, sill - .02), (cx - R, sill - .02)] + left + [(cx, top), (x, top)], 'y', 0, t, pl, 0)
        M.prism([(x + w, 0), (cx, 0), (cx, sill - .02), (cx + R, sill - .02)] + right + [(cx, top), (x + w, top)], 'y', 0, t, pl, 0)
        M.box(x, -.012, top + .008, w, t + .02, .1, pl, 0)
    # the arch and its reveal in stone, the jambs under it and the block it springs from
    with M.one(f'arch{x:.1f}'):
        M.prism(arc(r + .075, 0, n) + arc(r, 0, n)[::-1], 'y', -.028, t * .52, st, 0)
        for s in (-1, 1):
            M.box(cx + r if s > 0 else cx - r - .075, -.028, sill, .075, .028 + t * .52, spring - sill, st, 0)
    M.prism(arc(r + .125, 0, n) + arc(r + .078, 0, n)[::-1], 'y', -.05, -.002, st2, 0)
    for s in (-1, 1):
        M.box(cx + (r - .012 if s > 0 else -r - .125), -.056, spring - .06, .137, .056 + t * .53, .06, st2, .004)
    M.prism([(cx - .055, spring + r - .02), (cx + .055, spring + r - .02), (cx + .08, spring + r + .16), (cx - .08, spring + r + .16)], 'y', -.085, -.002, st2, .005)
    # the window: milky daylight behind steel bars, with a fan above the springing
    M.prism([(cx - r, sill)] + arc(r, 0, n) + [(cx + r, sill)], 'y', t * .62, t * .66, wmat('pane', rough=.35, wash=.1, emit=.16), 0).visible_shadow = False
    bar = wmat('steel2')
    with M.one(f'bars{x:.1f}'):
        for i in range(1, 4):
            px = cx - r + 2 * r * i / 4
            M.box(px - .011, t * .5, sill, .022, .036, spring - sill, bar, 0)
        for z in (sill + .4, spring - .011):
            M.box(cx - r, t * .5, z, r * 2, .036, .022, bar, 0)
        M.prism(arc(r * .5 + .011, 0, n) + arc(r * .5 - .011, 0, n)[::-1], 'y', t * .5, t * .62, bar, 0)
        for d in (45, 90, 135):
            c, q = math.cos(rad(d)), math.sin(rad(d))
            M.prism([(cx + c * r * .5 - q * .011, spring + q * r * .5 + c * .011), (cx + c * r - q * .011, spring + q * r + c * .011),
                     (cx + c * r + q * .011, spring + q * r - c * .011), (cx + c * r * .5 + q * .011, spring + q * r * .5 - c * .011)], 'y', t * .5, t * .62, bar, 0)
    # sill, plinth, string course
    M.box(cx - r - .08, -.065, sill - .07, 2 * r + .16, .065 + t * .6, .075, st2, .006)
    with M.one('plinth'):
        M.box(x, -.045, 0, w, .05, .2, st, 0)
    with M.one('string'):
        M.box(x, -.03, .2, w, .035, .035, st2, 0)
    # entablature: architrave, plain frieze, dentils, cornice, and the plain top where the wall is cut away
    with M.one('architrave'):
        M.box(x, -.04, top - .05, w, .05, .06, st, 0)
    k = 15
    for i in range(k):
        M.box(x + (i + .22) * w / k, -.075, top + .105, w / k * .56, .08, .045, st, 0)
    with M.one('bed'):
        M.box(x, -.02, top + .1, w, t + .04, .055, st2, 0)
    with M.one('corona'):
        M.box(x, -.115, top + .15, w, t + .17, .05, st, 0)
    with M.one('cyma'):
        M.box(x, -.15, top + .2, w, t + .2, .045, st2, 0)
    with M.one('cope'):
        M.box(x, -.12, top + .24, w, t + .16, .02, wmat('cope'), 0)
    for px in ((x, x + w) if first else (x + w,)):
        column(M, px, 0, spring)
        tondo(M, px)


def wall(M, bays, turn=0):
    """A run of bays: along x, or (turn 90) along y with its face toward +x, ending at the origin."""
    with M.at(0, -bays * BAY if turn else 0, 0, turn):
        for i in range(bays):
            arch_bay(M, i * BAY, first=i == 0)


@model
def wall_x(M):
    """Three bays, enough for one with neighbours on both sides: pack.py cuts the repeating strip and the end from it."""
    wall(M, 3)


@model
def wall_y(M):
    wall(M, 3, 90)


@model
def corner(M):
    """The pier in the hall's corner, where the two walls meet."""
    st, st2 = wmat('serena'), wmat('serena2')
    a, top = .2, WALL_H - .26
    M.box(-.02, -a - .03, 0, a + .05, a + .05, .2, st2, .006)
    M.box(-.02, -a - .015, .2, a + .035, a + .035, .05, st, .004)
    M.box(-.02, -a, .25, a + .02, a + .02, top - .5, st, .006)
    for i in range(3):                                      # flutes on both faces
        M.box(.036 + i * .052, -a - .001, .34, .026, .004, top - .72, st2, 0)
        M.box(a - .003, -.062 - i * .052, .34, .004, .026, top - .72, st2, 0)
    for z, o, h, m in ((top - .25, .012, .03, st2), (top - .22, .004, .1, st), (top - .12, .022, .03, st2), (top - .09, .04, .045, st)):
        M.box(-.02, -a - o, z, a + .02 + o, a + .02 + o, h, m, .004)


def paving(M, n=3):
    """The hall's floor, n bays each way: a band of grey stone on the lines of the columns, warm tiles between."""
    import random
    R = random.Random(4)
    band = .16
    m = [mat(c, mottle=.05, wash=.3) for c in ('cotto', 'cotto2', 'cotto3')]
    b = [mat(c, mottle=.05, wash=.3) for c in ('serena3', 'serena4')]
    tint = {(i, j): R.random() for i in range(6) for j in range(6)}
    for a in range(n):
        for c in range(n):
            with M.at(a * BAY, c * BAY):
                q = (BAY - band) / 5
                for i in range(5):
                    for j in range(5):
                        M.box(band / 2 + i * q + .004, band / 2 + j * q + .004, -.05, q - .008, q - .008, .05, m[0 if (i + j) % 2 else 1] if tint[i, j] < .86 else m[2], .005, 1)
                for i in range(4):
                    L = (BAY - band) / 4
                    M.box(band / 2 + i * L + .004, -band / 2 + .004, -.05, L - .008, band - .008, .05, b[i % 2], .005, 1)
                    M.box(-band / 2 + .004, band / 2 + i * L + .004, -.05, band - .008, L - .008, .05, b[(i + 1) % 2], .005, 1)
                M.box(-band / 2 + .004, -band / 2 + .004, -.05, band - .008, band - .008, .05, mat('serena2', mottle=.03), .005, 1)
    M.box(-1, -1, -.09, n * BAY + 2, n * BAY + 2, .05, 'umber', 0)


@model
def floor(M):
    paving(M)


# ---- For the foot of the app's menu (--view front).
@model
def george(M):
    """George, Halberd's assistant, at the foot of the app's menu: a robot arm with a camera for an eye, in a shell niche in
    a stone frame, with a shield in front. After Donatello's Saint George, carved for the niche of the armourers of
    Florence. The niche's face is on y = 0 and it stands on z = 0. GEORGE=0 to 1 in the environment poses the arm, from at
    rest (0) to looking at you with its eye lit (1)."""
    st, st2, wall = wmat('serena'), wmat('serena2'), mat(NICHE['wall'], mottle=.03, wash=.55)
    r, spring, n, deep = .60, 1.62, 72, .86
    M.stack.append(M.stack[-1] @ Matrix.Translation((0, 0, .14)))      # the ledge's foot is on the ground
    at = lambda q, f, z=spring: (-q * math.cos(math.pi * f), z + q * math.sin(math.pi * f))
    arc = lambda q, a=0., b=1., k=n: [at(q, a + (b - a) * i / k) for i in range(k + 1)]
    # the hollow: a half drum, and over it a half dome fluted like a shell, its flutes opening from the back
    with M.one('hollow'):
        V = [(-r * math.cos(math.pi * i / n), r * deep * math.sin(math.pi * i / n), z) for z in (0, spring) for i in range(n + 1)]
        M.mesh(V, [(i, i + 1, i + n + 2, i + n + 1) for i in range(n)], wall, 60)
        V, F, a, b, k = [], [], 216, 26, 9
        for j in range(b + 1):
            t = math.pi / 2 * j / b
            for i in range(a + 1):
                f = math.pi * i / a
                q = r * (1 + .15 * max(0, math.cos(t)) ** .6 * abs(math.sin(k * f)) ** .7)
                V.append((-q * math.cos(t) * math.cos(f), r * deep * math.sin(t), spring + q * math.cos(t) * math.sin(f)))
        for j in range(b):
            for i in range(a):
                p = j * (a + 1) + i
                F.append((p, p + 1, p + a + 2, p + a + 1))
        M.mesh(V, F, mat(NICHE['shell'], mottle=.03, wash=.55), 24)
    M.prism([(-r * math.cos(math.pi * i / n), r * deep * math.sin(math.pi * i / n)) for i in range(n + 1)], 'z', -.03, .004, st, 0)
    # a moulding round the hollow where the shell begins
    M.tube([((-r + .012) * math.cos(math.pi * i / 40), (r - .012) * deep * math.sin(math.pi * i / 40), spring - .015) for i in range(41)], .02, st, False)
    # the frame: jambs, arch, imposts, keystone
    with M.one('arch'):
        M.prism(arc(r + .13) + arc(r - .012)[::-1], 'y', -.05, .03, st, 0)
        for s in (-1, 1):
            M.box(r - .012 if s > 0 else -r - .13, -.05, 0, .142, .08, spring, st, 0)
    M.prism(arc(r + .165) + arc(r + .105)[::-1], 'y', -.085, -.045, st2, .004)
    for s in (-1, 1):
        M.box(r + .105 if s > 0 else -r - .165, -.085, 0, .06, .04, spring, st2, .004)
        x = r - .03 if s > 0 else -r - .19
        M.box(x, -.11, spring - .075, .22, .15, .035, st2, .006)
        M.box(x + .012, -.1, spring - .11, .196, .14, .035, st, .004)
        M.box(x - .012, -.075, 0, .244, .12, .13, st2, .006)
    M.prism([(-.06, spring + r - .035), (.06, spring + r - .035), (.095, spring + r + .215), (-.095, spring + r + .215)], 'y', -.14, -.04, st, .008)
    # the sill it stands on
    M.box(-r - .27, -.2, -.075, 2 * r + .54, .34, .075, st, .008)
    M.box(-r - .22, -.15, -.13, 2 * r + .44, .2, .055, st2, .006)
    # George on a turned drum, posed between at rest and awake
    P = {k: (tuple(a + (b - a) * WAKE for a, b in zip(v, GEORGE_AWAKE[k])) if isinstance(v, tuple) else v + (GEORGE_AWAKE[k] - v) * WAKE) for k, v in GEORGE_REST.items()}
    with M.at(-.06, .22, 0, 0, NICHE['k']):
        M.turned([(0, 0), (.2, 0), (.2, .035), (.172, .05), (.165, .07), (.165, .2), (.178, .215), (.195, .225), (.195, .25), (0, .25)], (0, 0, 0), (0, 0, 1), st2, 56, 30)
        o, t, n_, e = cobot(M, P['flange'], P['tip'], base=(0, 0, .25), k=NICHE['fat'])
        a = rad(P['turn'])
        eye(M, o, t, n_ * math.cos(a) + e * math.sin(a), P['light'])
    with M.tilt((.34, 0, 0), (0, 1, 0), 7):
        shield(M, .335, .07)
    M.stack.pop()


def eye(M, o, t, look, light, q=1.17):
    """A camera with a ring light, on the flange at o with the tool direction t, its lens along look. q: its size."""
    s = t.cross(look).normalized()
    M.cyl(o, o + t * .022, .052, 'umber', c=.003)
    M.cbox_on(o + t * .05, t, look, .075, .07, .07, 'steel', .012)
    c = o + t * (.073 + .152 * q)
    R = .152 * q
    P = lambda *pts: [(r * q, h * q) for r, h in pts]
    # the housing: a round body, a brass bezel, a dark face with the lights set in it, and the lens
    M.turned(P((.07, -.105), (.1, -.1), (.14, -.05), (.152, -.03), (.152, .026), (.144, .034), (0, .034)), c, look, 'ochre', 56, 34)
    M.turned(P((.16, .012), (.164, .018), (.164, .036), (.152, .046), (.132, .046), (.132, .03)), c, look, 'brass', 56, 34)
    M.turned(P((.132, .036), (.132, .04), (.074, .04), (.074, .036)), c, look, 'dark', 56, 34)
    lamp = mat('lamp', rough=.4, emit=.2 + 2.6 * light, mottle=0, wash=0) if light > .3 else mat('stone', rough=.4, mottle=.02)
    for i in range(12):
        a = math.pi * 2 * (i + .5) / 12
        at = c + (t * math.cos(a) + s * math.sin(a)) * .103 * q
        M.cyl(at + look * .036 * q, at + look * .05 * q, .0172 * q, lamp, c=.004, n=18)
    M.turned(P((.074, .03), (.074, .07), (.068, .078), (.06, .078), (.057, .066)), c, look, 'steel2', 48, 34)
    M.turned(P(*[(.059 * math.cos(k * math.pi / 16), .058 + .03 * math.sin(k * math.pi / 16)) for k in range(9)]), c, look, mat('lapis' if light > .4 else 'glass', rough=.12, clear=1., mottle=0, wash=0, emit=.35 * light), 40, 60)
    # a glint, so the eye is alive
    M.ball(c + look * .088 * q + (t * .021 - s * .019) * q, .0105 * q, mat('gesso', emit=.6 + light, mottle=0, wash=0), n=14)


def shield(M, x, y, h=.47, w=.36):
    """George's shield, standing on its point: ivory with a plain cross and a brass rim."""
    half = lambda v: w / 2 * (min(1, v / .5) ** .62 * (1 - .07 * max(0, v - .5) * 2))      # half its width, v up from the point
    n = 26
    out = [(half(i / n), i / n * h) for i in range(n + 1)]
    a = half(1)
    top = [(a * math.cos(math.pi * k / 16), h + .04 * math.sin(math.pi * k / 16)) for k in range(1, 16)]
    P = [(px + x, pz + .014) for px, pz in out + top + [(-q, z) for q, z in out[::-1]][:-1]]
    c, foot = .027, next(z for q, z in out if q > .05)
    with M.tilt((x, y, 0), (1, 0, 0), -9):
        M.prism(P, 'y', y - .018, y + .018, 'vellum', .006)
        M.prism([(x - c, foot), (x + c, foot), (x + c, h + .045), (x - c, h + .045)], 'y', y - .026, y - .016, 'lapis', .003)
        z0, z1 = h * .6, h * .6 + 2 * c
        M.prism([(x - half(.62) + .01, z0), (x + half(.62) - .01, z0), (x + half(.74) - .01, z1), (x - half(.74) + .01, z1)], 'y', y - .0265, y - .0165, 'lapis', .003)
        M.tube([(px, y - .016, pz) for px, pz in P], .0125, 'brass', smooth=False, closed=True)


NICHE = dict(wall='serena3', shell='tondo', k=1.04, fat=1.45)
GEORGE_REST = dict(flange=(.2, -.12, 1.15), tip=54., turn=-50., light=0.)
GEORGE_AWAKE = dict(flange=(.13, -.19, 1.32), tip=82., turn=2., light=1.)
WAKE = float(os.environ.get('GEORGE', 0))
for _n, _d in (('NICHE', NICHE), ('REST', GEORGE_REST), ('AWAKE', GEORGE_AWAKE)):
    if os.environ.get(_n):
        _d.update(eval(os.environ[_n]))
