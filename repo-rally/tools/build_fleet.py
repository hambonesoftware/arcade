"""The road cars: the player's FOX 07 spyder, the repo crew's cars and civilian traffic.

    blender -b --python tools/build_fleet.py -- [--only fox07 cruiser ...] --preview <dir>

Proportions come from real cars at 0.82 scale, which keeps a 1.9 m wide car at 1.5 m on the game's
2.8 m lanes. Bodies are drawn with autobody.py; everything exports to assets/cars/*.glb with the
node names the game looks for (Shell + Crumple, Wheel_*, SirenA/B, Anchor_*).
"""
import argparse
import os
import sys
from math import pi, sin, cos, radians
import bpy
import bmesh
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_cars as B
from build_cars import (mat, rbox, rod, tube, torus, cylinder, sphere, lathe, boolean, join, anchor,
                        crumple, text_mesh, apply_mods, apply_xf, smooth, mesh_obj, set_mat)
import autobody as A
from autobody import patch, line, arch_lip, hit, spline, repaint


def palette(paint, trim='#e9e4d8', hero=False):
    """The game merges plain materials whose roughness and metalness round to the same quarter and
    half, so everyday parts are kept to a few families: that is what lets four cruisers surround
    you without hundreds of draw calls. Only the player's car gets lacquer on its small parts."""
    k = 1.0 if hero else 0.0
    return dict(
        paint=mat('Paint', paint, rough=0.28, coat=1.0, coat_rough=0.03),
        trim=mat('PaintTrim', trim, rough=0.3, coat=1.0, coat_rough=0.04),
        carbon=mat('Carbon', '#17181b', rough=0.32, metal=0.2, coat=0.7 * k),
        black=mat('Dark', '#101114', rough=0.88),
        gap=mat('Gap', '#050506', rough=0.95),
        rubber=mat('Rubber', '#141416', rough=0.88),
        chrome=mat('Chrome', '#d9dde3', rough=0.1, metal=1.0),
        satin=mat('Satin', '#8d9298', rough=0.3, metal=0.9),
        alloy=mat('Alloy', '#c3c7cc', rough=0.24, metal=0.92),
        disc=mat('Disc', '#777b80', rough=0.3, metal=0.9),
        caliper=mat('Caliper', '#c81e1a' if hero else '#2a2c30', rough=0.35 if hero else 0.88, coat=0.6 * k),
        cabin=mat('Interior', '#1d1c20', rough=0.85),
        leather=mat('Leather', '#3a2420', rough=0.6 if hero else 0.88),
        glass=mat('Glass', '#1b2730', rough=0.03, metal=0.1, alpha=0.38),
        tint=mat('GlassDark', '#0b1016', rough=0.04, metal=0.3, coat=k, coat_rough=0.02),
        lamp=mat('LampGlass', '#0e1216', rough=0.05, metal=0.55, coat=k, coat_rough=0.02),
        head=mat('Headlight', '#eef4ff', rough=0.2, emit=5.0),
        tail=mat('Taillight', '#ff1c12', rough=0.25, emit=3.0),
        redlens=mat('Lens', '#5a0509', rough=0.1, coat=k),
        amber=mat('Amber', '#ff8a1c', rough=0.45),
        letter=mat('Letter', '#f3f1ea', rough=0.45),
        ink=mat('Ink', '#16181c', rough=0.5),
    )


# ---------------------------------------------------------------- shared parts
def plate(name, m, outline, z0, z1, bevel=0.006):
    """A flat blade cut to an (x, y) half outline and mirrored: splitters, skirts, diffusers."""
    pts = [(x, y) for x, y in outline] + [(-x, y) for x, y in reversed(outline) if abs(x) > 1e-6]
    bm = bmesh.new()
    low = [bm.verts.new((x, y, z0)) for x, y in pts]
    high = [bm.verts.new((x, y, z1)) for x, y in pts]
    bm.faces.new(low[::-1])
    bm.faces.new(high)
    for i in range(len(pts)):
        k = (i + 1) % len(pts)
        bm.faces.new((low[i], low[k], high[k], high[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = set_mat(mesh_obj(name, bm), m)
    if bevel:
        md = ob.modifiers.new('b', 'BEVEL')
        md.width, md.segments, md.limit_method = bevel, 2, 'ANGLE'
        apply_mods(ob)
    return smooth(ob, 40)


def wing_blade(name, m, half, y, z, chord, thick, pitch=-0.12, camber=0.02, sweep=0.0, drop=0.0, seg=14):
    """An aerofoil section swept across the car."""
    prof = []
    N = 12
    for k in range(N + 1):
        u = k / N
        t = thick * 5 * (0.2969 * u ** 0.5 - 0.126 * u - 0.3516 * u ** 2 + 0.2843 * u ** 3 - 0.1036 * u ** 4)
        prof.append((u, -camber * 4 * u * (1 - u), t))
    loop = [(u, c + t) for u, c, t in prof] + [(u, c - t) for u, c, t in reversed(prof[1:-1])]
    bm = bmesh.new()
    rings = []
    for i in range(seg + 1):
        x = -half + 2 * half * i / seg
        k = (x / half) ** 2
        ring = []
        for u, w in loop:
            yy, zz = -(u - 0.5) * chord, w * chord
            ring.append(bm.verts.new((x, y - sweep * k + yy * cos(pitch) - zz * sin(pitch),
                                      z - drop * k + yy * sin(pitch) + zz * cos(pitch))))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(len(loop)):
            k = (i + 1) % len(loop)
            bm.faces.new((a[i], a[k], b[k], b[i]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return smooth(set_mat(mesh_obj(name, bm), m), 50)


def road_wheel(name, loc, R, hw, M, style='split', rim=None):
    """Low-profile tyre, stepped barrel, spokes that taper and dish, bolts, disc and centre cap."""
    alloy = rim or M['alloy']
    rr = 0.755 if style != 'steel' else 0.66         # rim radius as a fraction of the tyre's
    tyre = [(-.80, rr), (-.97, rr + .05), (-1.0, .86), (-.93, .955), (-.80, .992), (-.50, 1), (-.47, .972),
            (-.40, .972), (-.37, 1), (-.06, 1), (-.045, .972), (.045, .972), (.06, 1), (.37, 1), (.40, .972),
            (.47, .972), (.50, 1), (.80, .992), (.93, .955), (1.0, .86), (.97, rr + .05), (.80, rr)]
    barrel = [(-.84, rr + .01), (.90, rr + .015), (.94, rr - .012), (.86, rr - .035), (.62, rr - .05), (-.84, rr - .07)]
    parts = [lathe('tyre', M['rubber'], [(x * hw, r * R) for x, r in tyre], segs=36),
             lathe('barrel', alloy, [(x * hw, r * R) for x, r in barrel], segs=36),
             cylinder('disc', M['disc'], (0.02 * hw, 0, 0), R * rr * .80, .02, rot=(0, pi / 2, 0), verts=36),
             cylinder('bell', M['black'], (0.12 * hw, 0, 0), R * rr * .42, .03, rot=(0, pi / 2, 0), verts=24)]
    inner, outer = R * rr * .16, R * (rr - .03)
    face = .74 * hw

    def spoke(a, w0, w1, dish, lean=0.0):
        """A tapered bar from hub to rim, dished in the middle, with a raised spine."""
        bm = bmesh.new()
        rings = []
        for k in range(6):
            t = k / 5
            rad = inner + (outer - inner) * t
            w = w0 + (w1 - w0) * t
            x = face - dish * (1 - t) ** 1.6 - .012 * t
            aa = a + lean * t
            ey, ez = Vector((0, cos(aa), sin(aa))), Vector((0, -sin(aa), cos(aa)))
            c = ey * rad
            section = ((-.035, -w * .8), (0, -w), (.009, -w * .45), (.009, w * .45), (0, w), (-.035, w * .8))
            rings.append([bm.verts.new(Vector((x + dx, 0, 0)) + c + ez * dz) for dx, dz in section])
        for p, q in zip(rings, rings[1:]):
            for i in range(6):
                k = (i + 1) % 6
                bm.faces.new((p[i], p[k], q[k], q[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return smooth(set_mat(mesh_obj('spoke', bm), alloy), 32)
    s = R / .3
    if style == 'split':                                         # five twin spokes
        for i in range(5):
            a = i * 2 * pi / 5
            parts += [spoke(a - .10, .022 * s, .017 * s, .034, -.10), spoke(a + .10, .022 * s, .017 * s, .034, .10)]
    elif style == 'mesh':
        for i in range(10):
            parts.append(spoke(i * 2 * pi / 10, .017 * s, .013 * s, .028, .12 if i % 2 else -.12))
    elif style == 'five':
        for i in range(5):
            parts.append(spoke(i * 2 * pi / 5, .045 * s, .034 * s, .022))
    else:                                                        # pressed steel: a dished plate with slots
        dish = ((face - .03, .01), (face - .03, inner * 1.5), (face - .005, inner * 2.2), (face - .04, outer * .82),
                (face - .02, outer), (face - .05, outer), (face - .07, outer * .8), (face - .05, .01))
        parts.append(lathe('steelie', alloy, list(dish), segs=36))
        for i in range(10):
            a = i * 2 * pi / 10
            parts.append(cylinder('slot', M['gap'], (face - .022, cos(a) * outer * .74, sin(a) * outer * .74), .021, .02,
                                  rot=(0, pi / 2, 0), verts=10))
    parts.append(cylinder('hub', alloy, (face - .012, 0, 0), inner * 1.35, .05, rot=(0, pi / 2, 0), verts=24))
    parts.append(cylinder('cap', M['black'], (face + .015, 0, 0), inner * .72, .012, rot=(0, pi / 2, 0), verts=20))
    for i in range(5):
        a = i * 2 * pi / 5 + pi / 5
        parts.append(cylinder('bolt', M['satin'], (face + .014, cos(a) * inner * 1.02, sin(a) * inner * 1.02), .008, .014,
                              rot=(0, pi / 2, 0), verts=6))
    w = join(parts, name)
    if loc[0] < 0:
        w.rotation_euler.z = pi
        apply_xf(w)
    w.location = loc
    return w


def wheels_for(M, X, YF, YR, RF, RR, WF, WR, style, rim=None):
    return [road_wheel('Wheel_' + ax + sd, (s * X, y, r), r, w, M, style, rim)
            for ax, y, r, w in (('F', YF, RF, WF), ('R', YR, RR, WR)) for sd, s in (('L', -1), ('R', 1))]


def wells(body, M, axles, inner=0.48, gap=0.030):
    for y, r in axles:
        for s in (-1, 1):
            boolean(body, cylinder('well', M['black'], (s * (inner + .45), y, r + .006), r + gap, .9,
                                   rot=(0, pi / 2, 0), verts=56))


def calipers(parts, M, X, axles):
    for y, r in axles:
        for s in (-1, 1):
            parts.append(rbox('caliper', M['caliper'], (.05, .055, .12), (s * (X + .012), y - r * .46, r + .01), r=.014))


def mirror(parts, M, x, y, z, s, m=None, k=1.0):
    """Door mirror: a teardrop housing on a thin arm, glass at the back."""
    parts.append(rod('mArm', M['black'], (s * (x - .03), y, z - .035), (s * (x + .055), y - .01, z), .010 * k, verts=8))
    h = sphere('mShell', m or M['paint'], (s * (x + .10 * k), y, z + .012), 1.0,
               scale=(.072 * k, .060 * k, .043 * k), seg=20, rings=12)
    boolean(h, rbox('mCut', M['black'], (.4, .1, .3), (s * (x + .1), y - .073 * k, z), r=.002, seg=1))
    parts.append(smooth(h, 40))
    parts.append(rbox('mGlass', M['chrome'], (.118 * k, .004, .064 * k), (s * (x + .10 * k), y - .026 * k, z + .012), r=.0015, seg=1))


def number_plate(parts, M, text, y, z, face=-1, w=.30, h=.075):
    parts.append(rbox('plate', M['letter'], (w, .010, h), (0, y, z), r=.004, seg=1))
    parts.append(text_mesh('plateText', text, M['ink'], h * .74, (0, y + face * .008, z), (pi / 2, 0, 0 if face < 0 else pi)))


def exhaust(parts, M, x, y, z, r, L=.16):
    t = lathe('tip', M['satin'], [(0, r), (L, r), (L, r * .84), (.03, r * .80), (0, r * .80)], segs=28)
    t.rotation_euler = (0, 0, pi / 2)
    apply_xf(t)
    t.location = (x, y, z)
    apply_xf(t)
    parts.append(t)
    parts.append(cylinder('bore', M['gap'], (x, y + .05, z), r * .82, .01, rot=(pi / 2, 0, 0), verts=24))


def slats(parts, m, x0, x1, y, z0, z1, n, r=.005):
    for i in range(n):
        z = z0 + (z1 - z0) * (i + .5) / n
        parts.append(rod('slat', m, (x0, y, z), (x1, y, z), r, verts=6))


def mesh_grille(parts, m, x0, x1, y, z0, z1, step=.028, r=.003):
    """Crossed diagonal wires, clipped to a rectangle."""
    w, h = x1 - x0, z1 - z0
    for i in range(1, int((w + h) / step)):
        d = i * step
        a, b = (min(d, w), max(0.0, d - w)), (max(0.0, d - h), min(d, h))
        if abs(a[0] - b[0]) < 1e-4:
            continue
        for flip in (False, True):
            X = (lambda u: x1 - u) if flip else (lambda u: x0 + u)
            parts.append(rod('wire', m, (X(a[0]), y, z0 + a[1]), (X(b[0]), y, z0 + b[1]), r, verts=4))


def screen(name, m, frame, x0, x1, y0, y1, z0, z1, bow=.12, crown=.012, nx=20, nv=6, r=.013, posts=True):
    """A windscreen: raked, curved in plan, in a black frame. Returns the glass and its frame parts."""
    bm = bmesh.new()
    grid = []
    for i in range(nx + 1):
        u = -1 + 2 * i / nx
        col = []
        for v in range(nv + 1):
            t = v / nv
            col.append(bm.verts.new((u * (x0 + (x1 - x0) * t), y0 + (y1 - y0) * t - bow * abs(u) ** 2.4 * (1 if y1 < y0 else -1) - crown * sin(pi * t),
                                     z0 + (z1 - z0) * t + crown * sin(pi * t) - crown * u * u * (1 - t))))
        grid.append(col)
    for i in range(nx):
        for v in range(nv):
            bm.faces.new((grid[i][v], grid[i + 1][v], grid[i + 1][v + 1], grid[i][v + 1]))
    top, low = ([tuple(grid[i][k].co) for i in range(nx + 1)] for k in (nv, 0))
    sides = [[tuple(v.co) for v in grid[i]] for i in (0, nx)]
    glass = smooth(set_mat(mesh_obj(name, bm), m), 60, weighted=False)
    parts = [tube('frameTop', frame, top[::2], r), tube('frameLow', frame, low[::2], r * .85)]
    if posts:
        parts += [tube('framePost', frame, sd[::2], r * 1.25) for sd in sides]
    return glass, parts


def letter_on(text, skin, direction, res=.035, lift=.0025):
    """Lay lettering on the bodywork, divided finely enough to follow the panel under it."""
    bm = bmesh.new()
    bm.from_mesh(text.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    for _ in range(5):
        long = [e for e in bm.edges if e.calc_length() > res]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(text.data)
    bm.free()
    return B.project(text, skin, direction, lift)


def keep_skin(body):
    """An uncut copy to lay details on: rays at it never fall into a hole."""
    skin = body.copy()
    skin.data = body.data.copy()
    bpy.context.scene.collection.objects.link(skin)
    bpy.context.view_layer.update()
    return skin


# ---------------------------------------------------------------- FOX 07: open mid-engined two-seater
def build_fox07():
    M = palette('#b4121b', hero=True)
    YF, YR, RF, RR, X = 1.06, -1.02, .282, .300, .632
    W = [(-1.70, .620), (-1.55, .692), (-1.30, .738), (-1.02, .750), (-.70, .728), (-.35, .702), (.10, .690),
         (.60, .700), (1.06, .728), (1.35, .704), (1.55, .640), (1.72, .520)]

    def off(d):
        return [(y, w - (d(y) if callable(d) else d)) for y, w in W]
    tuck = spline([(-1.7, 0), (-1.1, 0), (-.55, .030), (.1, .038), (.65, .022), (1.06, 0), (1.72, 0)])
    under = [(-1.70, .235), (-1.40, .130), (-1.0, .100), (1.40, .100), (1.72, .130)]
    rows = [
        (0, under),
        ([(-1.70, .42), (-1.2, .50), (1.3, .50), (1.72, .34)], under),
        (off(.045), [(-1.70, .270), (-1.45, .170), (-1.0, .125), (1.2, .125), (1.55, .140), (1.72, .160)]),
        (off(.012), [(-1.70, .340), (-1.40, .250), (-.60, .205), (.70, .205), (1.72, .205)]),
        (off(tuck), [(-1.70, .430), (-1.0, .400), (0, .365), (1.0, .365), (1.72, .262)]),
        (W, [(-1.70, .545), (-1.02, .578), (-.40, .532), (.40, .518), (1.06, .560), (1.45, .440), (1.72, .325)]),
        (off(.042), [(-1.70, .600), (-1.35, .655), (-1.02, .674), (-.60, .634), (-.20, .600), (.30, .592), (.70, .634),
                     (1.02, .668), (1.35, .582), (1.58, .446), (1.72, .368)]),
        (off(.165), [(-1.70, .628), (-1.35, .668), (-1.02, .664), (-.60, .645), (-.20, .612), (.46, .608), (.75, .634),
                     (1.02, .652), (1.35, .556), (1.60, .432), (1.72, .384)]),
        ([(-1.70, .40), (-1.0, .37), (-.46, .34), (.46, .40), (1.06, .33), (1.72, .28)],
         [(-1.70, .642), (-1.30, .655), (-.90, .676), (-.62, .706), (-.46, .722), (.46, .656), (.80, .620), (1.20, .548),
          (1.50, .468), (1.72, .394)]),
        ([(-1.70, .20), (-.46, .13), (.46, .20), (1.72, .14)],
         [(-1.70, .646), (-1.10, .648), (-.62, .676), (-.46, .688), (.46, .674), (.80, .640), (1.20, .572), (1.50, .486), (1.72, .400)]),
        (0, [(-1.70, .647), (-1.10, .644), (-.62, .668), (-.46, .680), (.46, .680), (.80, .648), (1.20, .580), (1.50, .490), (1.72, .402)]),
    ]
    st = [-1.70, -1.63, -1.46, -1.24, -1.02, -.80, -.62, -.46, -.25, 0, .24, .46, .62, .84, 1.06, 1.28, 1.46, 1.60, 1.69, 1.72]
    a, b = st.index(-.46), st.index(.46)
    body = A.cage('Body', st, rows, [M['paint'], M['black']], tub=(a, b, 7, .19, 1),
                  creases={2: .7, 5: lambda y: .55 if -1.5 < y < 1.3 else .3, 7: lambda y: .9 if -.47 <= y <= .47 else .15},
                  station_creases={a: (7, 10, .9), b: (7, 10, .9), 0: (1, 10, .75)}, nose=.20, tail=.13, cap_bulge=(.012, .010))
    apply_mods(body)
    skin = keep_skin(body)

    wells(body, M, [(YF, RF), (YR, RR)])
    # intakes: a wide mouth, two brake ducts, scoops behind the doors
    boolean(body, rbox('mouth', M['black'], (.66, .34, .098), (0, 1.70, .208), r=.03))
    for y0, y1 in ((.47, 1.69), (-1.66, -.47)):
        for a0, a1 in ((.022, .105),):
            repaint(body, M['trim'], [(a0, y0), (a1, y0), (a1, y1), (a0, y1)], 'top')
    repaint(body, M['black'], [(-.54, .236), (.54, .236), (.56, .300), (.44, .372), (-.44, .372), (-.56, .300)], 'rear', (1,))
    for s in (-1, 1):
        boolean(body, rbox('duct', M['black'], (.21, .30, .105), (s * .475, 1.60, .222), rot=(0, 0, s * -.42), r=.03))
        boolean(body, rbox('scoop', M['black'], (.16, .22, .20), (s * .735, -.585, .43), rot=(.32, 0, s * .16), r=.03))
        boolean(body, rbox('deckVent', M['black'], (.20, .26, .06), (s * .335, -1.18, .69), r=.018))
    B.bevel_seams(body, .007, angle=38, seg=2)

    P = [body]
    for y, r in ((YF, RF), (YR, RR)):
        for s in (-1, 1):
            P.append(arch_lip('lip', M['paint'], skin, y, r + .006, r + .030, s, out=.010, w=.022))
    # carbon: splitter, skirts, diffuser, canards
    P.append(plate('splitter', M['carbon'], [(0, 1.765), (.26, 1.755), (.44, 1.70), (.58, 1.585), (.675, 1.44), (.70, 1.33),
                                             (.62, 1.30), (0, 1.30)], .092, .112))
    for s in (-1, 1):
        P.append(rbox('skirt', M['carbon'], (.085, 1.36, .030), (s * .675, .02, .108), r=.008))
        P.append(rbox('skirtFin', M['carbon'], (.012, .34, .075), (s * .712, -.50, .138), r=.004))
        P.append(rbox('canard', M['carbon'], (.17, .16, .010), (s * .655, 1.45, .305), rot=(-.22, s * .10, s * -.5), r=.004, seg=1))
    P.append(plate('diffuser', M['carbon'], [(0, -1.735), (.50, -1.735), (.56, -1.66), (.56, -1.34), (0, -1.34)], .150, .168))
    for x in (-.42, -.28, -.14, 0, .14, .28, .42):
        P.append(rbox('fin', M['carbon'], (.010, .36, .115), (x, -1.565, .150), rot=(.20, 0, 0), r=.003, seg=1))
    # tail: a full-width lamp, flush with the skin and wrapped round the corners, twin round
    # exhausts in a black valance, plate
    for s in (-1, 1):
        P.append(patch('lampFrame', M['gap'], skin, [(0, .562), (.610, .566), (.622, .470), (0, .458)], 'rear', s, lift=.0015, r=.012))
        P.append(patch('tailLens', M['redlens'], skin, [(0, .555), (.600, .558), (.610, .478), (0, .466)], 'rear', s, lift=.005, r=.010))
        for z in (.541, .482):
            P.append(line('tailBar', M['tail'], skin, [(0, z), (.36, z + .001), (.592, z + .003)], 'rear', s, width=.008, lift=.008))
        for k in range(4):
            x = .565 - k * .058
            P.append(patch('tailCell', M['tail'], skin, [(x - .042, .527), (x, .528), (x, .498), (x - .042, .497)], 'rear', s, lift=.008, r=.006))
        P.append(line('reverse', M['head'], skin, [(.22, .512), (.29, .512)], 'rear', s, width=.012, lift=.008))
        exhaust(P, M, s * .165, -1.70, .305, .052)
        exhaust(P, M, s * .285, -1.70, .305, .044)
        g_rear = [(0, .448), (.50, .452), (.60, .440)]
        P.append(line('gap', M['gap'], skin, g_rear, 'rear', s, width=.006))
    number_plate(P, M, 'FOX 07', -1.728, .418)
    # wing on two swan necks
    P.append(wing_blade('wing', M['carbon'], .69, -1.585, .808, .235, .11, pitch=-.13, sweep=.03, drop=.012))
    for s in (-1, 1):
        P.append(rbox('endPlate', M['carbon'], (.010, .270, .105), (s * .693, -1.610, .795), r=.004))
        P.append(rbox('pylon', M['carbon'], (.014, .125, .190), (s * .36, -1.545, .712), rot=(.30, 0, 0), r=.005))
    # lamps: a swept dark lens, two projectors and a running-light blade along its upper edge
    lampshape = [(.335, 1.475), (.455, 1.452), (.585, 1.330), (.655, 1.170), (.628, 1.150), (.545, 1.235), (.430, 1.355), (.330, 1.425)]
    for s in (-1, 1):
        bed = [(x + (.006 if x > .5 else -.004), y + .006) for x, y in lampshape]
        P.append(patch('lampBed', M['gap'], skin, bed, 'top', s, lift=.0012, r=.02))
        P.append(patch('lamp', M['lamp'], skin, lampshape, 'top', s, lift=.0045, r=.018))
        P.append(line('drl', M['head'], skin, [(.350, 1.462), (.452, 1.438), (.572, 1.322), (.640, 1.182)], 'top', s, width=.010, lift=.008))
        for x, y in ((.452, 1.392), (.528, 1.312)):
            loc, nor = hit(skin, 'top', x, y, s)
            P.append(B.align_to(cylinder('proj', M['chrome'], (0, 0, 0), .030, .006, verts=24), nor, loc + nor * .006))
            P.append(B.align_to(cylinder('projIn', M['head'], (0, 0, 0), .019, .008, verts=20), nor, loc + nor * .007))
        slats(P, M['carbon'], s * .39, s * .56, 1.575, .180, .265, 3, .006)
        P.append(line('drlLow', M['head'], skin, [(.40, .300), (.56, .312)], 'front', s, width=.008, lift=.004))
    mesh_grille(P, M['carbon'], -.31, .31, 1.655, .165, .252)

    # shut lines
    def g(pts, view, s=1, w=.0075, **k):
        P.append(line('gap', M['gap'], skin, pts, view, s, width=w, **k))
    for s in (-1, 1):
        g([(.47, .600), (.485, .50), (.47, .36), (.42, .225), (.30, .172), (-.22, .172), (-.33, .24), (-.40, .36), (-.415, .50), (-.36, .615)], 'side', s)
        g([(1.345, .60), (1.36, .48), (1.375, .30), (1.36, .14)], 'side', s)
        g([(-1.36, .70), (-1.365, .52), (-1.35, .36), (-1.35, .20)], 'side', s)
        g([(0, 1.435), (.24, 1.425), (.36, 1.36), (.505, 1.17), (.535, .95), (.525, .60), (.49, .50)], 'top', s)
        g([(0, -.60), (.20, -.60), (.46, -.70), (.545, -1.0), (.535, -1.40), (.44, -1.50), (0, -1.52)], 'top', s)
        if s > 0:
            g([(-.92, .600), (-.82, .600), (-.82, .520), (-.92, .520)], 'side', s, .005, closed=True, r=.02)
        P.append(patch('handle', M['gap'], skin, [(-.30, .515), (-.18, .515), (-.19, .492), (-.29, .492)], 'side', s, lift=.002, r=.01))
        P.append(line('handleBar', M['paint'], skin, [(-.295, .512), (-.185, .512)], 'side', s, width=.012, lift=.008))
        for k in range(4):                                # fender louvres over the front wheels
            d = k * .052
            P.append(patch('louvre', M['gap'], skin, [(.535, 1.075 - d), (.625, 1.095 - d), (.625, 1.070 - d), (.535, 1.050 - d)], 'top', s, lift=.002, r=.006))
        for k in range(5):                                # engine cover slats
            P.append(rbox('ventSlat', M['carbon'], (.17, .020, .006), (s * .335, -1.075 - k * .048, .668), rot=(.55, 0, 0), r=.002, seg=1))
        P.append(patch('hoodVent', M['gap'], skin, [(.13, .955), (.285, .93), (.27, .80), (.12, .82)], 'top', s, lift=.0022, r=.015))
        for k in range(3):
            P.append(line('hoodSlat', M['carbon'], skin, [(.135, .925 - k * .038), (.275, .902 - k * .038)], 'top', s, width=.012, lift=.008))
        mirror(P, M, .685, .40, .690, s)
        t = text_mesh('num', '07', M['trim'], .20, (s * .9, .06, .40), (pi / 2, 0, s * pi / 2))
        P.append(letter_on(t, skin, (-s, 0, 0)))

    ws, frame = screen('windshield', M['glass'], M['black'], .550, .455, .545, .205, .648, .896, bow=.075)
    P += frame
    P.append(rbox('rearView', M['black'], (.13, .02, .036), (0, .285, .862), r=.012))
    # cabin
    for s in (-1, 1):
        P.append(rbox('doorCard', M['cabin'], (.05, .94, .42), (s * .545, 0, .39), r=.02))
        P.append(rbox('doorTop', M['leather'], (.07, .92, .035), (s * .535, 0, .598), r=.015))
    P.append(rbox('dash', M['cabin'], (1.05, .26, .17), (0, .405, .570), rot=(.12, 0, 0), r=.05))
    P.append(rbox('dashTop', M['leather'], (1.03, .20, .02), (0, .400, .655), rot=(.05, 0, 0), r=.01))
    P.append(rbox('binnacle', M['black'], (.25, .13, .075), (-.255, .345, .664), r=.03))
    P.append(rbox('tunnel', M['cabin'], (.17, .84, .22), (0, -.02, .29), r=.04))
    P.append(rbox('screen', M['lamp'], (.16, .012, .10), (0, .285, .575), rot=(-.35, 0, 0), r=.006))
    P.append(cylinder('shifter', M['satin'], (0, .10, .44), .010, .10))
    P.append(sphere('knob', M['black'], (0, .10, .50), .022, seg=12, rings=8))
    for x in (-.255, .255):
        P.append(rbox('seat', M['leather'], (.35, .38, .11), (x, -.08, .275), rot=(.12, 0, 0), r=.045))
        P.append(rbox('seatBack', M['leather'], (.36, .10, .44), (x, -.335, .485), rot=(-.24, 0, 0), r=.045))
        for e in (-1, 1):
            P.append(rbox('bolster', M['cabin'], (.055, .13, .40), (x + e * .165, -.300, .470), rot=(-.24, 0, 0), r=.025))
        P.append(rbox('headrest', M['cabin'], (.20, .07, .12), (x, -.400, .745), rot=(-.2, 0, 0), r=.03))
        P.append(tube('hoop', M['satin'], [(x - .125, -.475, .70), (x - .12, -.475, .835), (x - .07, -.475, .882),
                                           (x + .07, -.475, .882), (x + .12, -.475, .835), (x + .125, -.475, .70)], .014))
    # wheel for the driver, on the left
    hub, tilt = Vector((-.255, .235, .575)), radians(62)
    P.append(rod('column', M['black'], (-.255, .36, .52), hub, .020))
    P.append(torus('rim', M['black'], hub, .115, .012, rot=(tilt, 0, 0), seg=32, mseg=8))
    for ang in (0, pi, -pi / 2):
        P.append(rod('spoke', M['satin'], hub, hub + .112 * Vector((cos(ang), sin(ang) * cos(tilt), sin(ang) * sin(tilt))), .009, verts=8))
    P.append(cylinder('boss', M['black'], hub, .030, .022, rot=(tilt, 0, 0)))
    calipers(P, M, X - .06, [(YF, RF), (YR, RR)])
    bpy.data.objects.remove(skin, do_unlink=True)

    anchors = [anchor('Anchor_ExhaustL', (-.225, -1.78, .305)), anchor('Anchor_ExhaustR', (.225, -1.78, .305)),
               anchor('Anchor_Smoke', (0, .95, .66)), anchor('Anchor_Driver', (-.255, .065, .170))]
    return finish(P, ws, .06, 1.0, anchors, wheels_for(M, X, YF, YR, RF, RR, .112, .134, 'split'),
                  center=(0, 0, .42), size=2.55, out='kart', driver=('fox', .50, (-.255, .065, .170)))


# ---------------------------------------------------------------- closed cars
def closed_body(M, st, W, under, rock, low, mid, shoulder, belt, edge, top, crown, roof, glass, inset=(.030, .085),
                tuck=.02, tub=None, nose=.16, tail=.10, bulge=(.012, .012), sill=.045, levels=2, crease5=.45):
    """A car with a roof. Rows as in autobody.cage; `glass` maps names to (from y, to y) spans.

    edge: z of the bonnet edge / bottom of the side glass.  top: (x keys, z keys) for the line that is
    the bonnet's outer third in front, then climbs the A pillar to become the roof rail.
    crown and roof: z of the lines inboard of it, up to the centre line."""
    def off(d):
        f = spline(d) if isinstance(d, list) else (lambda y: d)
        return [(y, w - f(y)) for y, w in W]
    rows = [(0, under), ([(y, w * .68) for y, w in W], under), (off(sill), rock), (off(.012), low),
            (off(tuck), mid), (W, shoulder), (off(inset[0]), belt), (off(inset[1]), edge), top, crown, (0, roof)]

    def face(i, j):
        a, b = st[i], st[i + 1]
        inside = lambda span: a >= span[0] - 1e-6 and b <= span[1] + 1e-6
        if j >= 8 and any(inside(glass[k]) for k in ('front', 'rear') if k in glass):
            return 2
        if j == 7 and any(inside(s) for s in glass['side']):
            return 2
        if j == 7 and any(inside(s) for s in glass.get('black', ())):
            return 1
        return 0
    ends = [y for k in ('front', 'rear') if k in glass for y in glass[k]]
    body = A.cage('Body', st, rows, [M['paint'], M['black'], M['glass']], face_mat=face,
                  tub=tub and (st.index(tub[0]), st.index(tub[1]), 7, tub[2], 1),
                  creases={2: .6, 5: crease5, 7: lambda y: .7 if min(ends) <= y <= max(ends) else (.9 if tub and tub[0] <= y <= tub[1] else .2),
                           8: lambda y: .55 if min(ends) <= y <= max(ends) else .1},
                  station_creases={st.index(y): (8, 10, .75) for y in ends}, nose=nose, tail=tail, cap_bulge=bulge, levels=levels)
    apply_mods(body)
    return body, keep_skin(body)


def split_glass(body, M):
    """Lift the glass faces off into their own see-through object."""
    k = [m.name for m in body.data.materials].index('Glass')
    B.activate(body)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    panes = [f for f in bm.faces if f.material_index == k]
    dup = bmesh.new()
    seen = {}
    for f in panes:
        dup.faces.new([seen.setdefault(v, dup.verts.new(v.co)) if v not in seen else seen[v] for v in f.verts])
    bmesh.ops.delete(bm, geom=panes, context='FACES')
    bm.to_mesh(body.data)
    bm.free()
    g = smooth(set_mat(mesh_obj('Glass', dup), M['glass']), 50, weighted=False)
    return g


def lamp(P, skin, M, shape, view, s, drl=None, projectors=(), bed=.006, glass='lamp'):
    cx = sum(p[0] for p in shape) / len(shape)
    cy = sum(p[1] for p in shape) / len(shape)
    grow = [(x + (bed if x > cx else -bed), y + (bed if y > cy else -bed)) for x, y in shape]
    P.append(patch('lampBed', M['gap'], skin, grow, view, s, lift=.0012, r=.016, res=.06))
    P.append(patch('lamp', M[glass], skin, shape, view, s, lift=.0045, r=.012, res=.05))
    if drl:
        P.append(line('drl', M['head'], skin, drl, view, s, width=.011, lift=.008))
    for x, y, r in projectors:
        loc, nor = hit(skin, view, x, y, s)
        if loc is not None:
            P.append(B.align_to(cylinder('proj', M['chrome'], (0, 0, 0), r, .008, verts=20), nor, loc + nor * .005))
            P.append(B.align_to(cylinder('projIn', M['head'], (0, 0, 0), r * .68, .010, verts=16), nor, loc + nor * .006))


def seams(P, skin, M, side=(), top=(), front=(), rear=(), w=.0075):
    for view, group in (('side', side), ('top', top), ('front', front), ('rear', rear)):
        for pts in group:
            for s in (-1, 1):
                P.append(line('gap', M['gap'], skin, pts, view, s, width=w, step=.04))


def handles(P, skin, M, spots, chrome=False):
    for y, z in spots:
        for s in (-1, 1):
            P.append(patch('recess', M['gap'], skin, [(y - .055, z + .020), (y + .055, z + .020), (y + .055, z - .020), (y - .055, z - .020)], 'side', s, lift=.0015, r=.014))
            loc, nor = hit(skin, 'side', y, z, s)
            if loc is not None:
                P.append(rbox('handle', M['chrome' if chrome else 'paint'], (.018, .120, .017), loc + nor * .012, r=.006))


def finish(P, glass, depth, seed, extra, wheels, **info):
    shell = P[0]
    shell.name = 'Shell'
    if os.environ.get('FLEET_DEBUG'):
        count = {}
        for o in P:
            if o:
                k = o.name.split('.')[0]
                count[k] = count.get(k, 0) + sum(len(f.vertices) - 2 for f in o.data.polygons)
        print('[fleet] tris by part:', sorted(count.items(), key=lambda t: -t[1])[:14])
    rest = join([p for p in P[1:] if p], 'Body')
    crumple(shell, depth, seed)
    return dict(objs=[shell, rest, glass] + list(extra) + wheels, **info)


def cabin(P, M, y0, y1, z, w, dash):
    """What you see through the glass: a dark tub up to the belt line, seat backs, dash, wheel."""
    P.append(rbox('tub', M['cabin'], (w * 2, y1 - y0, .10), (0, (y0 + y1) / 2, z - .05), r=.02, seg=1))
    for x in (-.27, .27):
        P.append(rbox('seatBack', M['cabin'], (.34, .09, .34), (x, dash - .66, z + .10), rot=(-.2, 0, 0), r=.04))
        P.append(rbox('headrest', M['cabin'], (.19, .06, .10), (x, dash - .72, z + .30), rot=(-.2, 0, 0), r=.025))
    P.append(rbox('dash', M['black'], (w * 1.9, .20, .07), (0, dash, z + .02), r=.03))
    P.append(torus('rim', M['black'], (-.27, dash - .17, z + .06), .11, .011, rot=(radians(65), 0, 0), seg=24, mseg=6))


def siren_bar(M, y, z, w):
    """A slim LED bar on two feet. The two lit halves are separate so the game can flash them."""
    parts = [rbox('barFoot', M['black'], (.05, .10, .06), (s * w * .36, y, z - .02), r=.01) for s in (-1, 1)]
    parts.append(rbox('barBase', M['black'], (w, .17, .022), (0, y, z + .012), r=.009))
    parts.append(rbox('barMid', M['black'], (.10, .16, .062), (0, y, z + .046), r=.014))
    out = []
    for name, m, s in (('SirenA', mat('SirenRed', '#ff1d14', rough=.2, emit=3.0), -1), ('SirenB', mat('SirenBlue', '#1a4dff', rough=.2, emit=3.0), 1)):
        out.append(rbox(name, m, (w * .5 - .07, .155, .058), (s * (w * .25 + .022), y, z + .047), r=.016))
    return parts, out


def push_bar(P, M, y, z0, z1, w):
    for s in (-1, 1):
        P.append(tube('bar', M['black'], [(s * w, y - .10, z0), (s * w, y, z0 + .02), (s * w, y, z1 - .03), (s * w * .96, y - .05, z1)], .017))
        P.append(rbox('barPad', M['rubber'], (.035, .030, (z1 - z0) * .72), (s * w, y + .016, (z0 + z1) / 2), r=.010))
    for z in (z0 + .06, (z0 + z1) / 2, z1 - .05):
        P.append(rod('barX', M['black'], (-w, y, z), (w, y, z), .013, verts=10))


def name_on(P, skin, M, text, tz, ty, size, ink='paint'):
    for s in (-1, 1):
        t = text_mesh('name', text, M[ink], size, (s * 2, ty, tz), (pi / 2, 0, s * pi / 2))
        P.append(letter_on(t, skin, (-s, 0, 0)))


def drive(kind='raccoon', scale=.46, x=-.27, y=0.0, z=.8):
    return (kind, scale, (x, y, z))


SALOON = dict(
    st=[-2.0, -1.94, -1.76, -1.52, -1.36, -1.12, -.80, -.50, -.17, -.07, .24, .55, .86, 1.04, 1.24, 1.46, 1.70, 1.88, 1.97, 2.0],
    W=[(-2.0, .650), (-1.80, .732), (-1.20, .768), (-.40, .744), (.40, .742), (1.24, .770), (1.65, .738), (1.90, .665), (2.0, .600)],
    under=[(-2.0, .270), (-1.6, .160), (1.6, .150), (2.0, .200)],
    rock=[(-2.0, .300), (-1.5, .190), (1.5, .185), (2.0, .235)], low=[(-2.0, .380), (-1.5, .275), (1.5, .270), (2.0, .315)],
    mid=[(-2.0, .540), (-1.2, .490), (0, .450), (1.24, .480), (2.0, .440)], tuck=[(-2.0, 0), (-1.2, 0), (-.5, .024), (.5, .024), (1.24, 0), (2.0, 0)],
    shoulder=[(-2.0, .700), (-1.2, .722), (0, .662), (1.24, .684), (1.75, .625), (2.0, .565)],
    belt=[(-2.0, .772), (-1.2, .806), (-.4, .772), (.5, .764), (1.24, .770), (1.75, .706), (2.0, .632)],
    edge=[(-2.0, .800), (-1.3, .828), (-.6, .806), (.80, .800), (1.24, .790), (1.75, .726), (2.0, .650)],
    top=([(-2.0, .48), (-1.36, .565), (-.80, .500), (-.2, .508), (.24, .495), (.86, .585), (1.30, .43), (2.0, .34)],
         [(-2.0, .812), (-1.36, .846), (-.80, 1.108), (-.25, 1.146), (.24, 1.118), (.86, .816), (1.30, .804), (1.80, .738), (2.0, .662)]),
    crown=([(-2.0, .24), (-1.36, .30), (-.80, .27), (.24, .27), (.86, .30), (1.30, .19), (2.0, .16)],
           [(-2.0, .816), (-1.36, .856), (-.80, 1.128), (-.25, 1.168), (.24, 1.140), (.86, .826), (1.30, .822), (1.80, .756), (2.0, .668)]),
    roof=[(-2.0, .818), (-1.36, .858), (-.80, 1.133), (-.25, 1.174), (.24, 1.146), (.86, .829), (1.30, .820), (1.80, .752), (2.0, .670)],
    glass=dict(front=(.24, .86), rear=(-1.36, -.80), side=[(-.80, -.17), (-.07, .55)], black=[(-.17, -.07)]),
)


def saloon(M, police, paints=()):
    YF, YR, R, X = 1.24, -1.14, .290, .655
    body, skin = closed_body(M, **SALOON)
    wells(body, M, [(YF, R), (YR, R)], inner=.50)
    boolean(body, rbox('grille', M['black'], (.80, .20, .115), (0, 1.985, .520), r=.022))
    boolean(body, rbox('intake', M['black'], (.98, .22, .100), (0, 1.975, .300), r=.022))
    repaint(body, M['black'], [(-.56, .275), (.56, .275), (.52, .350), (-.52, .350)], 'rear', (1,))
    repaint(body, M['black'], [(-.30, .655), (.30, .655), (.30, .738), (-.30, .738)], 'rear', (1,))
    for outline in paints:
        repaint(body, M['trim'], outline, 'side')
    B.bevel_seams(body, .006, angle=38, seg=1)
    glass = split_glass(body, M)
    P = [body]
    for y in (YF, YR):
        for s in (-1, 1):
            P.append(arch_lip('lip', M['paint'], skin, y, R + .006, R + .028, s, out=.009, w=.022, seg=22))
    slats(P, M['chrome' if not police else 'black'], -.39, .39, 1.945, .468, .572, 4, .006)
    mesh_grille(P, M['black'], -.47, .47, 1.930, .255, .345, step=.045)
    P.append(plate('lipF', M['black'], [(0, 2.012), (.40, 1.975), (.62, 1.86), (.70, 1.70), (.60, 1.66), (0, 1.66)], .158, .178))
    for s in (-1, 1):
        lamp(P, skin, M, [(.420, .592), (.640, .628), (.672, .602), (.640, .535), (.430, .515)], 'front', s,
             drl=[(.430, .586), (.560, .608), (.655, .610)], projectors=((.490, .553, .025), (.565, .568, .025)))
        P.append(patch('fog', M['gap'], skin, [(.52, .345), (.61, .355), (.60, .255), (.52, .250)], 'front', s, lift=.002, r=.012))
        P.append(line('fogLed', M['head'], skin, [(.535, .325), (.595, .332)], 'front', s, width=.012, lift=.006))
        P.append(rbox('skirt', M['black'], (.05, 1.72, .045), (s * .705, .05, .172), r=.012))
        lamp(P, skin, M, [(.300, .738), (.632, .748), (.655, .700), (.640, .655), (.300, .650)], 'rear', s, glass='redlens')
        for z in (.722, .672):
            P.append(line('tailBar', M['tail'], skin, [(.315, z), (.628, z + .004)], 'rear', s, width=.010, lift=.008))
        P.append(line('reverse', M['head'], skin, [(.33, .697), (.41, .698)], 'rear', s, width=.022, lift=.008))
        exhaust(P, M, s * .42, -1.985, .262, .045)
        mirror(P, M, .705, .60, .850, s, k=1.05)
        P.append(line('sideRepeater', M['amber'], skin, [(1.62, .545), (1.68, .543)], 'side', s, width=.018, lift=.004))
    number_plate(P, M, 'REPO 7' if police else 'B4 NOW', -2.022, .505)
    seams(P, skin, M,
          side=[[(.62, .775), (.655, .60), (.640, .36), (.60, .235), (-.10, .235), (-.10, .79)],
                [(-.12, .235), (-.72, .235), (-.86, .40), (-.92, .60), (-.88, .80)], [(1.60, .74), (1.63, .55), (1.62, .24)], [(-1.62, .80), (-1.60, .55), (-1.58, .28)]],
          top=[[(0, 1.80), (.36, 1.77), (.56, 1.60), (.615, 1.24), (.610, .92)], [(0, -1.42), (.50, -1.42), (.545, -1.60), (.52, -1.93)]])
    handles(P, skin, M, [(-.02, .700), (-.70, .715)])
    for s in (-1, 1):                                            # window surrounds
        P.append(line('surround', M['black'], skin, [(-.92, .818), (-.4, .800), (.4, .796), (.80, .812)], 'side', s, width=.016, lift=.003, step=.05))
    for x in (-.20, .16):                                        # wipers
        P.append(rod('wiper', M['black'], (x, .845, .846), (x + .30, .770, .888), .006, verts=6))
    cabin(P, M, -1.05, .70, .800, .60, .62)
    calipers(P, M, X - .05, [(YF, R), (YR, R)])
    return P, skin, glass, (X, YF, YR, R)


def build_cruiser():
    M = palette('#16284f', '#eef0f2')
    doors = [(.632, .790), (.650, .60), (.638, .36), (.60, .240), (-.70, .240), (-.845, .40), (-.905, .60), (-.880, .800)]
    P, skin, glass, (X, YF, YR, R) = saloon(M, True, [doors])
    name_on(P, skin, M, 'REPO CREW', .505, -.13, .150)
    for s in (-1, 1):
        P.append(line('gold', mat('Gold', '#d8a53a', rough=.45), skin, [(1.55, .628), (1.24, .650), (.70, .632)], 'side', s, width=.014, lift=.002))
        P.append(line('gold', mat('Gold'), skin, [(-.95, .668), (-1.2, .688), (-1.62, .682)], 'side', s, width=.014, lift=.002))
        t = text_mesh('unit', '7', M['trim'], .20, (s * 2, -1.46, .50), (pi / 2, 0, s * pi / 2))
        P.append(letter_on(t, skin, (-s, 0, 0)))
    roof = text_mesh('roofNo', '07', M['trim'], .34, (0, -.42, 3), (0, 0, 0))
    P.append(letter_on(roof, skin, (0, 0, -1)))
    boot = text_mesh('boot', 'PAY UP', M['trim'], .10, (0, -1.72, 3), (0, 0, 0))
    P.append(letter_on(boot, skin, (0, 0, -1)))
    bar, lights = siren_bar(M, .02, 1.180, .92)
    P += bar
    push_bar(P, M, 2.085, .24, .66, .27)
    P.append(rod('aerial', M['black'], (.30, -.72, 1.13), (.30, -.78, 1.44), .005, verts=6))
    P.append(cylinder('spot', M['chrome'], (-.70, .70, .905), .040, .06, rot=(pi / 2, 0, 0), verts=16))
    bpy.data.objects.remove(skin, do_unlink=True)
    return finish(P, glass, .08, 2.0, lights + [anchor('Anchor_Smoke', (0, 1.4, .86)), anchor('Anchor_Driver', (-.27, .04, .86))],
                  wheels_for(M, X, YF, YR, R, R, .112, .112, 'steel', M['black']), center=(0, 0, .58), size=2.85, driver=drive(y=.04, z=.86))


def build_sedan():
    M = palette('#5b6b78')
    P, skin, glass, (X, YF, YR, R) = saloon(M, False)
    bpy.data.objects.remove(skin, do_unlink=True)
    return finish(P, glass, .08, 3.0, [anchor('Anchor_Smoke', (0, 1.4, .86))], wheels_for(M, X, YF, YR, R, R, .108, .108, 'mesh'),
                  center=(0, 0, .58), size=2.85, out='sedan')


def hazard(m, x, y, z, w, h, lean=.10):
    """One slanted block of a warning stripe."""
    bm = bmesh.new()
    vs = [bm.verts.new((x + dx, y, z + dz)) for dx, dz in ((-w / 2 - lean / 2, -h / 2), (w / 2 - lean / 2, -h / 2), (w / 2 + lean / 2, h / 2), (-w / 2 + lean / 2, h / 2))]
    bm.faces.new(vs[::-1])
    return set_mat(mesh_obj('hazard', bm), m)


def build_bruiser():
    """The heavy: a full-size armoured 4x4 with a ram bar."""
    M = palette('#101b36', '#eef0f2')
    orange = mat('Hazard', '#ff7a1c', rough=.45)
    YF, YR, R, X = 1.33, -1.22, .365, .690
    st = [-2.1, -2.05, -1.88, -1.70, -1.40, -1.10, -.72, -.62, -.25, .02, .12, .42, .74, 1.02, 1.33, 1.60, 1.85, 2.02, 2.08, 2.1]
    body, skin = closed_body(
        M, st,
        W=[(-2.1, .765), (-1.9, .805), (-1.2, .822), (-.3, .806), (.5, .806), (1.33, .824), (1.8, .808), (2.02, .770), (2.1, .730)],
        under=[(-2.1, .370), (-1.7, .300), (1.7, .300), (2.1, .350)], rock=[(-2.1, .400), (-1.6, .330), (1.6, .330), (2.1, .390)],
        low=[(-2.1, .500), (-1.6, .430), (1.6, .430), (2.1, .480)], mid=[(-2.1, .700), (0, .660), (2.1, .660)], tuck=[(-2.1, 0), (-1.2, 0), (-.4, .014), (.6, .014), (1.33, 0), (2.1, 0)],
        shoulder=[(-2.1, .920), (-1.2, .935), (0, .905), (1.33, .925), (1.9, .900), (2.1, .860)],
        belt=[(-2.1, .980), (0, .985), (1.33, 1.000), (1.9, .972), (2.1, .925)],
        edge=[(-2.1, 1.000), (0, 1.010), (1.02, 1.016), (1.6, 1.012), (1.95, .985), (2.1, .940)],
        top=([(-2.1, .690), (-1.88, .690), (.42, .665), (1.02, .700), (1.33, .560), (2.1, .500)],
             [(-2.1, 1.030), (-2.05, 1.180), (-1.88, 1.440), (-.6, 1.485), (.42, 1.450), (1.02, 1.035), (1.33, 1.045), (1.9, 1.010), (2.1, .950)]),
        crown=([(-2.1, .36), (.42, .36), (1.02, .38), (2.1, .26)],
               [(-2.1, 1.034), (-2.05, 1.190), (-1.88, 1.462), (-.6, 1.508), (.42, 1.472), (1.02, 1.045), (1.33, 1.066), (1.9, 1.032), (2.1, .956)]),
        roof=[(-2.1, 1.036), (-2.05, 1.192), (-1.88, 1.466), (-.6, 1.512), (.42, 1.476), (1.02, 1.047), (1.33, 1.064), (1.9, 1.030), (2.1, .958)],
        glass=dict(front=(.42, 1.02), rear=(-2.05, -1.88), side=[(-1.70, -.72), (-.62, .02), (.12, .74)], black=[(-.72, -.62), (.02, .12)]),
        nose=.09, tail=.05, inset=(.022, .070), crease5=.7)
    wells(body, M, [(YF, R), (YR, R)], inner=.52, gap=.045)
    boolean(body, rbox('grille', M['black'], (.92, .16, .170), (0, 2.08, .800), r=.02))
    boolean(body, rbox('intake', M['black'], (1.10, .18, .100), (0, 2.08, .500), r=.02))
    repaint(body, M['trim'], [(.79, 1.002), (.835, .72), (.79, .435), (-.65, .435), (-.77, .62), (-.70, 1.000)], 'side')
    B.bevel_seams(body, .007, angle=38, seg=1)
    glass = split_glass(body, M)
    P = [body]
    for y in (YF, YR):                                           # bolt-on arch flares
        for s in (-1, 1):
            P.append(arch_lip('flare', M['black'], skin, y, R + .006, R + .042, s, out=.050, w=.060, seg=22))
    for k in range(6):
        P.append(rbox('tooth', M['black'], (.050, .05, .160), (-.35 + k * .14, 2.045, .800), r=.008, seg=1))
    mesh_grille(P, M['black'], -.53, .53, 2.03, .455, .545, step=.05)
    for s in (-1, 1):
        lamp(P, skin, M, [(.500, .870), (.700, .872), (.712, .820), (.700, .735), (.500, .735)], 'front', s,
             drl=[(.512, .858), (.692, .860), (.694, .748)], projectors=((.565, .790, .036), (.640, .790, .030)))
        lamp(P, skin, M, [(.655, 1.000), (.752, 1.000), (.752, .760), (.655, .760)], 'rear', s, glass='redlens')
        P.append(line('tailBar', M['tail'], skin, [(.704, .980), (.704, .780)], 'rear', s, width=.040, lift=.008))
        P.append(rbox('step', M['black'], (.11, 1.50, .045), (s * .800, .05, .335), r=.012))
        mirror(P, M, .770, .80, 1.095, s, m=M['black'], k=1.45)
        P.append(line('surround', M['black'], skin, [(-1.75, 1.012), (0, 1.014), (.95, 1.020)], 'side', s, width=.020, lift=.004, step=.06))
        P.append(rbox('rail', M['black'], (.035, 1.95, .035), (s * .610, -.72, 1.545), r=.012))
    seams(P, skin, M,
          side=[[(.80, 1.00), (.84, .72), (.80, .42), (.07, .42), (.07, 1.00)], [(.05, .42), (-.66, .42), (-.78, .62), (-.70, 1.00)], [(1.78, .99), (1.80, .70), (1.79, .42)]],
          top=[[(0, 1.90), (.60, 1.88), (.69, 1.70), (.70, 1.06)]], rear=[[(0, .56), (.60, .56), (.60, 1.02)]])
    handles(P, skin, M, [(.16, .915), (-.56, .915)])
    name_on(P, skin, M, 'REPO', .70, .04, .25)
    for s in (-1, 1):
        P.append(patch('band', orange, skin, [(1.0, .585), (1.0, .520), (-1.0, .520), (-1.0, .585)], 'side', s, lift=.003, r=0, res=.09))
        P.append(rod('barLeg', M['black'], (s * .34, 2.05, .42), (s * .34, 2.21, .45), .028, verts=10))
    # ram bar, bonnet scoop, roof lamps, spare wheel
    P.append(rbox('ram', M['black'], (1.44, .10, .20), (0, 2.215, .520), r=.035))
    for k in range(7):
        P.append(hazard(orange if k % 2 else M['black'], -.60 + k * .20, 2.267, .520, .20, .19))
    P.append(tube('hoop', M['black'], [(-.56, 2.20, .60), (-.54, 2.215, .92), (-.46, 2.20, 1.00), (.46, 2.20, 1.00), (.54, 2.215, .92), (.56, 2.20, .60)], .026))
    P.append(rbox('hoodScoop', M['black'], (.44, .34, .050), (0, 1.45, 1.080), rot=(.05, 0, 0), r=.02))
    for x in (-.45, -.15, .15, .45):
        P.append(cylinder('rally', M['black'], (x, .46, 1.535), .062, .07, rot=(pi / 2, 0, 0), verts=18))
        P.append(cylinder('rallyIn', M['head'], (x, .498, 1.535), .050, .006, rot=(pi / 2, 0, 0), verts=16))
    P.append(cylinder('spare', M['rubber'], (.10, -2.17, .78), .33, .17, rot=(pi / 2, 0, 0), verts=32))
    P.append(cylinder('spareCap', M['black'], (.10, -2.262, .78), .20, .012, rot=(pi / 2, 0, 0), verts=24))
    number_plate(P, M, 'NO MERCY', -2.115, .47, w=.36)
    bar, lights = siren_bar(M, .10, 1.530, 1.02)
    P += bar
    cabin(P, M, -1.75, .85, 1.005, .66, .76)
    bpy.data.objects.remove(skin, do_unlink=True)
    return finish(P, glass, .07, 5.0, lights + [anchor('Anchor_Smoke', (0, 1.5, 1.10)), anchor('Anchor_Driver', (-.27, .13, 1.10))],
                  wheels_for(M, X, YF, YR, R, R, .150, .150, 'five', M['black']), center=(0, 0, .78), size=3.1, driver=drive(y=.13, z=1.10))


def build_hatch():
    M = palette('#7fc8a9')
    YF, YR, R, X = 1.05, -1.06, .270, .605
    st = [-1.68, -1.63, -1.50, -1.30, -1.06, -.72, -.62, -.30, -.05, .05, .34, .60, .84, 1.05, 1.28, 1.46, 1.58, 1.65, 1.68]
    body, skin = closed_body(
        M, st,
        W=[(-1.68, .600), (-1.50, .682), (-1.06, .715), (-.3, .690), (.4, .690), (1.05, .716), (1.40, .680), (1.60, .590), (1.68, .515)],
        under=[(-1.68, .260), (-1.3, .160), (1.3, .155), (1.68, .205)], rock=[(-1.68, .290), (-1.3, .190), (1.3, .190), (1.68, .240)],
        low=[(-1.68, .380), (-1.2, .285), (1.2, .285), (1.68, .320)], mid=[(-1.68, .540), (0, .470), (1.05, .490), (1.68, .440)],
        tuck=[(-1.68, 0), (-1.0, 0), (-.3, .024), (.4, .024), (1.05, 0), (1.68, 0)],
        shoulder=[(-1.68, .760), (-1.06, .760), (0, .690), (1.05, .700), (1.68, .565)], belt=[(-1.68, .820), (-1.06, .836), (0, .800), (1.05, .780), (1.50, .690), (1.68, .620)],
        edge=[(-1.68, .845), (-1.06, .860), (0, .832), (.84, .820), (1.05, .800), (1.50, .706), (1.68, .635)],
        top=([(-1.68, .52), (-1.30, .505), (-.3, .500), (.34, .480), (.84, .560), (1.10, .43), (1.68, .32)],
             [(-1.68, .865), (-1.63, .900), (-1.30, 1.155), (-.4, 1.215), (.34, 1.165), (.84, .836), (1.10, .815), (1.50, .722), (1.68, .645)]),
        crown=([(-1.68, .27), (-.3, .27), (.34, .26), (.84, .29), (1.10, .20), (1.68, .15)],
               [(-1.68, .868), (-1.63, .905), (-1.30, 1.172), (-.4, 1.238), (.34, 1.186), (.84, .846), (1.10, .830), (1.50, .738), (1.68, .650)]),
        roof=[(-1.68, .870), (-1.63, .907), (-1.30, 1.177), (-.4, 1.244), (.34, 1.192), (.84, .849), (1.10, .833), (1.50, .740), (1.68, .652)],
        glass=dict(front=(.34, .84), rear=(-1.63, -1.30), side=[(-1.06, -.72), (-.62, -.05), (.05, .60)], black=[(-.72, -.62), (-.05, .05)]), nose=.15, tail=.10)
    wells(body, M, [(YF, R), (YR, R)], inner=.46)
    boolean(body, rbox('intake', M['black'], (.86, .20, .130), (0, 1.66, .330), r=.03))
    repaint(body, M['black'], [(-.54, .270), (.54, .270), (.50, .360), (-.50, .360)], 'rear', (1,))
    B.bevel_seams(body, .006, angle=38, seg=1)
    glass = split_glass(body, M)
    P = [body]
    for y in (YF, YR):
        for s in (-1, 1):
            P.append(arch_lip('lip', M['black'], skin, y, R + .006, R + .026, s, out=.012, w=.030, seg=20))
    mesh_grille(P, M['black'], -.41, .41, 1.615, .270, .390, step=.045)
    P.append(line('gribar', M['chrome'], skin, [(-.33, .545), (0, .540), (.33, .545)], 'front', 1, width=.022, lift=.004))
    P.append(patch('badge', M['chrome'], skin, [(-.045, .572), (.045, .572), (.045, .512), (-.045, .512)], 'front', 1, lift=.008, r=.028))
    for s in (-1, 1):
        lamp(P, skin, M, [(.350, .612), (.545, .665), (.590, .640), (.560, .555), (.360, .530)], 'front', s,
             drl=[(.365, .545), (.460, .556), (.555, .568)], projectors=((.440, .588, .028),))
        lamp(P, skin, M, [(.500, .860), (.615, .855), (.625, .700), (.520, .680)], 'rear', s, glass='redlens')
        P.append(line('tailBar', M['tail'], skin, [(.520, .845), (.600, .838), (.606, .715), (.530, .702)], 'rear', s, width=.012, lift=.008))
        mirror(P, M, .652, .58, .872, s)
        P.append(line('surround', M['black'], skin, [(-1.15, .852), (0, .834), (.78, .826)], 'side', s, width=.014, lift=.003, step=.05))
        P.append(rbox('skirt', M['black'], (.05, 1.45, .05), (s * .655, 0, .172), r=.012))
    exhaust(P, M, .34, -1.665, .275, .036)
    number_plate(P, M, 'SLOW 1', -1.702, .560)
    seams(P, skin, M, side=[[(.60, .800), (.640, .62), (.600, .24), (-.02, .24), (-.02, .82)], [(-.04, .24), (-.62, .24), (-.76, .42), (-.74, .84)], [(1.36, .72), (1.38, .55), (1.37, .24)]],
          top=[[(0, 1.44), (.34, 1.40), (.52, 1.20), (.545, .88)]], rear=[[(0, .455), (.56, .455), (.57, .86)]])
    handles(P, skin, M, [(.06, .735), (-.62, .765)])
    P.append(rbox('spoiler', M['paint'], (.98, .16, .024), (0, -1.355, 1.172), rot=(-.16, 0, 0), r=.010))
    P.append(rod('wiper', M['black'], (-.15, .835, .862), (.16, .760, .905), .006, verts=6))
    cabin(P, M, -1.35, .70, .828, .55, .62)
    bpy.data.objects.remove(skin, do_unlink=True)
    return finish(P, glass, .08, 4.0, [anchor('Anchor_Smoke', (0, 1.2, .86))], wheels_for(M, X, YF, YR, R, R, .098, .098, 'mesh'), center=(0, 0, .6), size=2.5)


def build_pickup():
    M = palette('#f2c94c')
    YF, YR, R, X = 1.36, -1.30, .325, .660
    st = [-2.17, -2.12, -2.02, -1.80, -1.55, -1.30, -1.00, -.70, -.58, -.50, -.10, 0, .30, .58, .90, 1.10, 1.36, 1.62, 1.88, 2.08, 2.15, 2.17]
    body, skin = closed_body(
        M, st,
        W=[(-2.17, .735), (-1.9, .775), (-1.3, .795), (-.5, .775), (.5, .775), (1.36, .796), (1.8, .770), (2.08, .705), (2.17, .650)],
        under=[(-2.17, .330), (-1.7, .260), (1.7, .255), (2.17, .310)], rock=[(-2.17, .360), (-1.6, .290), (1.6, .285), (2.17, .340)],
        low=[(-2.17, .470), (-1.6, .390), (1.6, .385), (2.17, .430)], mid=[(-2.17, .660), (0, .600), (2.17, .580)], tuck=[(-2.17, 0), (-1.3, 0), (-.4, .018), (.6, .018), (1.36, 0), (2.17, 0)],
        shoulder=[(-2.17, .850), (-1.3, .858), (0, .815), (1.36, .830), (1.9, .790), (2.17, .720)],
        belt=[(-2.17, .905), (-1.3, .915), (0, .905), (1.36, .908), (1.9, .858), (2.17, .782)],
        edge=[(-2.17, .925), (-1.3, .932), (0, .935), (.90, .936), (1.36, .925), (1.9, .875), (2.17, .798)],
        top=([(-2.17, .55), (-.70, .60), (-.58, .600), (-.50, .575), (-.1, .575), (.30, .560), (.90, .635), (1.20, .50), (2.17, .42)],
             [(-2.17, .930), (-.70, .945), (-.58, .985), (-.50, 1.300), (-.1, 1.335), (.30, 1.305), (.90, .952), (1.20, .945), (1.9, .892), (2.17, .808)]),
        crown=([(-2.17, .28), (-.58, .31), (.30, .31), (.90, .33), (2.17, .20)],
               [(-2.17, .932), (-.70, .948), (-.58, .990), (-.50, 1.322), (-.1, 1.358), (.30, 1.328), (.90, .962), (1.20, .964), (1.9, .910), (2.17, .812)]),
        roof=[(-2.17, .933), (-.70, .949), (-.58, .992), (-.50, 1.327), (-.1, 1.363), (.30, 1.333), (.90, .965), (1.20, .962), (1.9, .908), (2.17, .813)],
        glass=dict(front=(.30, .90), rear=(-.58, -.50), side=[(-.50, -.10), (0, .58)], black=[(-.10, 0)]), tub=(-2.02, -.70, .52), nose=.11, tail=.03, crease5=.6)
    wells(body, M, [(YF, R), (YR, R)], inner=.52, gap=.038)
    boolean(body, rbox('grille', M['black'], (.86, .18, .190), (0, 2.14, .650), r=.03))
    boolean(body, rbox('intake', M['black'], (.90, .18, .080), (0, 2.14, .420), r=.02))
    B.bevel_seams(body, .006, angle=38, seg=1)
    glass = split_glass(body, M)
    P = [body]
    for y in (YF, YR):
        for s in (-1, 1):
            P.append(arch_lip('lip', M['black'], skin, y, R + .006, R + .036, s, out=.022, w=.036, seg=20))
    for z in (.615, .690):
        P.append(rbox('gribar', M['chrome'], (.84, .025, .030), (0, 2.095, z), r=.010))
    P.append(rbox('bumperF', M['chrome'], (1.34, .10, .11), (0, 2.150, .500), r=.03))
    P.append(rbox('bumperR', M['chrome'], (1.42, .11, .12), (0, -2.215, .460), r=.03))
    for s in (-1, 1):
        lamp(P, skin, M, [(.462, .770), (.640, .765), (.655, .660), (.630, .575), (.462, .575)], 'front', s,
             drl=[(.475, .755), (.630, .750)], projectors=((.545, .680, .034), (.545, .615, .024)))
        lamp(P, skin, M, [(.640, .885), (.715, .885), (.715, .640), (.640, .640)], 'rear', s, glass='redlens')
        P.append(line('tailBar', M['tail'], skin, [(.678, .870), (.678, .660)], 'rear', s, width=.034, lift=.008))
        mirror(P, M, .735, .66, 1.010, s, k=1.35)
        P.append(line('surround', M['black'], skin, [(-.56, .938), (0, .938), (.85, .942)], 'side', s, width=.016, lift=.003, step=.05))
    number_plate(P, M, 'EGGS', -2.275, .470, w=.24)
    t = text_mesh('tailgate', 'ORCHARD CO', M['trim'], .13, (0, -3, .72), (pi / 2, 0, 0))
    P.append(letter_on(t, skin, (0, 1, 0)))
    seams(P, skin, M, side=[[(.66, .925), (.70, .70), (.66, .38), (-.06, .38), (-.06, .93)], [(-.62, .93), (-.64, .38)], [(1.76, .87), (1.78, .60), (1.77, .38)]],
          top=[[(0, 1.98), (.50, 1.96), (.63, 1.76), (.655, .96)]], rear=[[(.60, .92), (.60, .56), (0, .56)]])
    handles(P, skin, M, [(.03, .830)], chrome=True)
    cabin(P, M, -.48, .72, .935, .62, .66)
    crate = mat('Wood', '#a5763f', rough=.9)
    for x, y, col in ((-.27, -1.02, '#c8372d'), (.27, -1.10, '#e39a2b'), (-.05, -1.62, '#7fa83a')):
        P.append(rbox('crate', crate, (.46, .46, .30), (x, y, .69), r=.012, seg=1))
        fruit = mat('Fruit' + col[1:], col, rough=.45)
        for i in range(7):
            P.append(sphere('fruit', fruit, (x - .15 + (i % 3) * .15, y - .14 + (i // 3) * .14, .865 + (i % 2) * .02), .075, seg=10, rings=7))
    bpy.data.objects.remove(skin, do_unlink=True)
    return finish(P, glass, .07, 6.0, [anchor('Anchor_Smoke', (0, 1.55, .98))], wheels_for(M, X, YF, YR, R, R, .122, .122, 'five'), center=(0, 0, .68), size=3.05)


def build_truck():
    """The wrecker: a heavy-duty cab in front, a steel recovery body, boom, winch and a towed sofa."""
    M = palette('#c4511c', '#f1ede2')
    steel, amber = mat('Steel', '#6f777d', rough=.3, metal=.8), mat('Strap', '#ff9a1c', rough=.45)
    YF, YR, R, X = 1.86, -1.35, .385, .735
    st = [-.32, -.30, -.24, -.10, .22, .55, .65, .98, 1.26, 1.50, 1.62, 1.86, 2.10, 2.34, 2.54, 2.61, 2.63]
    body, skin = closed_body(
        M, st,
        W=[(-.32, .840), (0, .860), (1.0, .858), (1.86, .880), (2.30, .858), (2.54, .800), (2.63, .740)],
        under=[(-.32, .400), (2.2, .400), (2.63, .440)], rock=[(-.32, .430), (2.2, .430), (2.63, .480)], low=[(-.32, .560), (2.2, .560), (2.63, .600)],
        mid=[(-.32, .840), (2.63, .790)], tuck=[(-.32, .01), (.8, .016), (1.86, 0), (2.63, 0)],
        shoulder=[(-.32, 1.090), (1.0, 1.080), (1.86, 1.090), (2.63, 1.000)], belt=[(-.32, 1.160), (1.0, 1.170), (1.86, 1.180), (2.40, 1.140), (2.63, 1.070)],
        edge=[(-.32, 1.185), (1.0, 1.200), (1.86, 1.200), (2.40, 1.160), (2.63, 1.088)],
        top=([(-.32, .690), (-.24, .690), (.98, .665), (1.50, .735), (1.86, .600), (2.63, .520)],
             [(-.32, 1.250), (-.30, 1.500), (-.24, 1.720), (.20, 1.775), (.98, 1.735), (1.50, 1.225), (1.86, 1.235), (2.40, 1.190), (2.63, 1.100)]),
        crown=([(-.32, .36), (.98, .36), (1.50, .39), (2.63, .27)],
               [(-.32, 1.252), (-.30, 1.510), (-.24, 1.745), (.20, 1.800), (.98, 1.758), (1.50, 1.236), (1.86, 1.262), (2.40, 1.216), (2.63, 1.106)]),
        roof=[(-.32, 1.253), (-.30, 1.512), (-.24, 1.750), (.20, 1.805), (.98, 1.763), (1.50, 1.239), (1.86, 1.266), (2.40, 1.220), (2.63, 1.108)],
        glass=dict(front=(.98, 1.50), side=[(-.10, .55), (.65, 1.26)], black=[(.55, .65)]), nose=.10, tail=.0, inset=(.022, .075), crease5=.7)
    wells(body, M, [(YF, R)], inner=.56, gap=.045)
    boolean(body, rbox('grille', M['black'], (.96, .16, .300), (0, 2.61, .900), r=.03))
    repaint(body, M['trim'], [(1.27, 1.04), (1.31, .90), (1.26, .54), (-.10, .54), (-.10, 1.04)], 'side')
    B.bevel_seams(body, .007, angle=38, seg=1)
    glass = split_glass(body, M)
    P = [body]
    for s in (-1, 1):
        P.append(arch_lip('flare', M['black'], skin, YF, R + .006, R + .042, s, out=.045, w=.055, seg=22))
        lamp(P, skin, M, [(.560, 1.020), (.730, 1.015), (.742, .930), (.730, .800), (.560, .800)], 'front', s,
             drl=[(.572, 1.005), (.722, 1.000)], projectors=((.645, .925, .042), (.645, .845, .030)))
        mirror(P, M, .815, 1.28, 1.330, s, m=M['chrome'], k=1.7)
        P.append(rbox('step', M['chrome'], (.14, .95, .05), (s * .860, .45, .420), r=.015))
        P.append(rod('stack', M['chrome'], (s * .78, -.44, .55), (s * .78, -.44, 2.02), .052, verts=18))
        P.append(rbox('tank', M['chrome'], (.26, .62, .28), (s * .70, -.72, .50), r=.10))
    for z in (.815, .900, .985):
        P.append(rbox('gribar', M['chrome'], (.94, .030, .036), (0, 2.575, z), r=.012))
    P.append(rbox('bumperF', M['chrome'], (1.70, .16, .22), (0, 2.655, .560), r=.05))
    for x in (-.5, .5):
        P.append(cylinder('fog', M['head'], (x, 2.740, .560), .050, .012, rot=(pi / 2, 0, 0), verts=18))
    seams(P, skin, M, side=[[(1.30, 1.18), (1.34, .90), (1.28, .52), (.62, .52), (.62, 1.19)], [(-.12, 1.18), (-.12, .52), (.58, .52)]], top=[[(0, 2.46), (.58, 2.44), (.72, 2.20), (.74, 1.56)]])
    handles(P, skin, M, [(.72, 1.080)], chrome=True)
    for s in (-1, 1):
        t = text_mesh('name', 'REPO CO.', M['paint'], .235, (s * 2, .60, .72), (pi / 2, 0, s * pi / 2))
        P.append(letter_on(t, skin, (-s, 0, 0)))
        P.append(line('surround', M['black'], skin, [(-.14, 1.200), (.6, 1.202), (1.44, 1.212)], 'side', s, width=.020, lift=.004, step=.06))
    # recovery body
    P.append(rbox('frame', M['black'], (.80, 3.0, .16), (0, -1.15, .50), r=.02, seg=1))
    P.append(rbox('deck', steel, (1.62, 2.20, .07), (0, -1.52, .860), r=.015, seg=1))
    for s in (-1, 1):
        for y0, y1 in ((-.95, -.44), (-2.60, -1.80)):
            P.append(rbox('locker', M['paint'], (.24, y1 - y0, .44), (s * .73, (y0 + y1) / 2, .66), r=.022))
            P.append(rbox('lockerDoor', steel, (.010, y1 - y0 - .07, .35), (s * .853, (y0 + y1) / 2, .66), r=.004, seg=1))
            P.append(rbox('latch', M['chrome'], (.018, .07, .030), (s * .862, (y0 + y1) / 2, .73), r=.005, seg=1))
        P.append(tube('mudguard', M['black'], [(s * .735, YR + .50 * cos(a), .385 + .47 * sin(a)) for a in [pi * k / 8 for k in range(9)]], .035))
        P.append(rbox('tailLamp', M['tail'], (.16, .03, .07), (s * .62, -2.640, .62), r=.012))
        P.append(rod('mast', steel, (s * .34, -.70, .88), (s * .10, -1.10, 1.70), .045, verts=12))
    P.append(rbox('headboard', M['black'], (1.50, .06, .62), (0, -.48, 1.20), r=.015, seg=1))
    for k in range(6):
        P.append(rod('guard', steel, (-.62 + k * .25, -.44, .92), (-.62 + k * .25, -.44, 1.50), .012, verts=6))
    P.append(rbox('boom', mat('Boom', '#e2a01f', rough=.45), (.17, 2.05, .20), (0, -1.75, 1.62), rot=(-.30, 0, 0), r=.025))
    P.append(rbox('boomIn', steel, (.11, .70, .13), (0, -2.90, 1.975), rot=(-.30, 0, 0), r=.015))
    P.append(cylinder('ram', M['chrome'], (0, -1.55, 1.25), .045, .95, rot=(.75, 0, 0), verts=16))
    P.append(cylinder('winch', steel, (0, -.92, 1.02), .13, .42, rot=(0, pi / 2, 0), verts=22))
    P.append(rod('cable', M['black'], (0, -3.18, 2.03), (0, -3.18, 1.42), .012, verts=6))
    P.append(torus('hook', M['chrome'], (0, -3.18, 1.34), .065, .018, rot=(0, pi / 2, 0), seg=18, mseg=6))
    P.append(rbox('stinger', steel, (.14, .80, .12), (0, -2.80, .42), r=.02, seg=1))
    P.append(rbox('crossbar', steel, (1.20, .12, .10), (0, -3.18, .40), r=.02, seg=1))
    # last month's repossession, strapped down
    pink = mat('Sofa', '#b8516b', rough=.9)
    P.append(rbox('sofaBase', pink, (1.02, .46, .24), (0, -2.10, 1.02), r=.06))
    P.append(rbox('sofaBack', pink, (1.02, .15, .44), (0, -2.33, 1.22), rot=(.12, 0, 0), r=.06))
    for s in (-1, 1):
        P.append(rbox('sofaArm', pink, (.15, .48, .36), (s * .50, -2.10, 1.10), r=.06))
    P.append(rbox('strap', amber, (1.12, .05, .012), (0, -2.05, 1.150), r=.003, seg=1))
    number_plate(P, M, 'PAST DUE', -2.655, .50, w=.36)
    bar, lights = siren_bar(M, .42, 1.800, 1.16)
    P += bar
    cabin(P, M, -.20, 1.30, 1.200, .66, 1.24)
    bpy.data.objects.remove(skin, do_unlink=True)
    ws = [road_wheel('Wheel_F' + sd, (s * X, YF, R), R, .135, M, 'five') for sd, s in (('L', -1), ('R', 1))]
    for sd, s in (('L', -1), ('R', 1)):                          # twin rear wheels
        ws.append(road_wheel('Wheel_R' + sd, (s * .705, YR, R), R, .165, M, 'five'))
    return finish(P, glass, .07, 7.0, lights + [anchor('Anchor_Smoke', (0, 2.1, 1.30)), anchor('Anchor_Driver', (-.29, .60, 1.32))], ws,
                  center=(0, -.2, .95), size=3.7, driver=drive(x=-.29, y=.60, z=1.32, scale=.50))


BUILDERS = dict(fox07=build_fox07, cruiser=build_cruiser, bruiser=build_bruiser, truck=build_truck, sedan=build_sedan, hatch=build_hatch, pickup=build_pickup)


def studio(name, info, outdir, samples, w=960, h=560, driver=None):
    """Preview in a dim studio with soft boxes: reflections show whether a surface is really clean."""
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    scn.render.resolution_x, scn.render.resolution_y = w, h
    world = bpy.data.worlds.new('w')
    scn.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (.32, .33, .36, 1)
    bg.inputs[1].default_value = .55
    for loc, size, power in (((0, 0, 5), (3, 6), 420), ((-5, 1, 2.2), (1.2, 6), 260), ((5, -1, 2.2), (1.2, 6), 260),
                             ((0, 6, 2), (5, 1), 160), ((0, -6, 2), (5, 1), 160)):
        li = bpy.data.lights.new('l', 'AREA')
        li.shape, li.size, li.size_y, li.energy = 'RECTANGLE', size[0], size[1], power
        ob = bpy.data.objects.new('l', li)
        scn.collection.objects.link(ob)
        ob.location = loc
        ob.rotation_euler = (Vector((0, 0, .4)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.mesh.primitive_plane_add(size=60)
    set_mat(bpy.context.view_layer.objects.active, mat('Ground', '#33353a', rough=.35))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scn.collection.objects.link(cam)
    cam.data.lens = 60
    scn.camera = cam
    if driver:
        name_, scale, at = driver
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=os.path.join(B.ROOT, 'assets', 'chars', name_ + '.glb'))
        root = bpy.data.objects.new('driver', None)
        scn.collection.objects.link(root)
        for o in set(bpy.data.objects) - before:
            if o is not root and o.parent is None:
                o.parent = root
        root.scale = (scale,) * 3
        root.location = at
    c = Vector(info['center'])
    views = dict(front=(1.0, 1.35, .48), rear=(-.95, -1.35, .55), side=(1.0, .02, .16), top=(.25, -.75, 1.5))
    for tag, d in views.items():
        cam.location = c + Vector(d).normalized() * info['size'] * 2.35
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(outdir, '%s-%s.png' % (name, tag))
        bpy.ops.render.render(write_still=True)


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--only', nargs='*', default=list(BUILDERS))
    p.add_argument('--preview', default='')
    p.add_argument('--samples', type=int, default=24)
    p.add_argument('--dry', action='store_true', help='preview only, leave assets alone')
    args = p.parse_args(a)
    for name in args.only:
        B.reset()
        info = BUILDERS[name]()
        tris = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in info['objs'] if o.type == 'MESH')
        if not args.dry:
            B.export(info['objs'], os.path.join(B.OUT, info.get('out', name) + '.glb'))
        print('[fleet] %s: %d tris' % (name, tris))
        if args.preview:
            studio(name, info, args.preview, args.samples, driver=info.get('driver'))


if __name__ == '__main__':
    main()
