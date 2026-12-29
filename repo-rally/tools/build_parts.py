# The upgrades you can see: three stages of each of the nine parts, and one signature part per
# garage. Everything is modelled on the FOX 07 (build_fleet.py) in its own coordinates, so the game
# only has to show the right node.
#
#   blender -b --factory-startup --python tools/build_parts.py -- [--only Engine_3 ...] [--check DIR] [--icons DIR]
#
# Writes assets/cars/parts.glb. --check renders the parts on the car, --icons the shop pictures.
# Nodes: Engine_1..3, Turbo_, Nitro_, Exhaust_, Gearbox_, Aero_ (on the body), Rim_1..3,
# Disc_0..3, Caliper_n, Coil_n (centred on a right-hand wheel, axle along X), and Sig_1..5.
import bpy, bmesh, os, sys, argparse, random
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_cars as B
import build_fleet as F
from build_cars import (mat, mesh_obj, set_mat, smooth, sphere, cylinder, torus, rbox, rod, tube, lathe,
                        text_mesh, join, apply_xf, apply_mods)

YF, YR, RF, RR, X, WF, WR = 1.06, -1.02, .282, .300, .632, .112, .134
SKIN = None                                        # the car's bodywork, to seat things on


def mats():
    M = F.palette('#b4121b', hero=True)
    M.update(
        red=mat('PartRed', '#b3160f', rough=.34, coat=.5),
        gold=mat('PartGold', '#b8862c', rough=.26, metal=.92),
        bronze=mat('PartBronze', '#7b5227', rough=.30, metal=.9),
        gun=mat('PartGun', '#40454c', rough=.32, metal=.88),
        blue=mat('PartBlue', '#0d58c8', rough=.24, metal=.35, coat=.6),
        teal=mat('PartTeal', '#12b7a2', rough=.35, metal=.1),
        yellow=mat('PartYellow', '#f0b414', rough=.42),
        cast=mat('PartCast', '#33302d', rough=.72, metal=.5),
        steel=mat('PartSteel', '#9aa0a6', rough=.36, metal=.9),
        ti1=mat('PartTi', '#a49684', rough=.24, metal=.95),
        ti2=mat('PartTiGold', '#b98a3e', rough=.22, metal=.95),
        ti3=mat('PartTiViolet', '#70408f', rough=.22, metal=.95),
        ti4=mat('PartTiBlue', '#2b62b8', rough=.22, metal=.95),
        ceramic=mat('PartCeramic', '#2b2c2f', rough=.46, metal=.25),
        glowb=mat('PartGlowTeal', '#3dffe0', rough=.4, emit=5.0),
        glowr=mat('PartGlowRed', '#ff3a22', rough=.4, emit=4.0),
        glowa=mat('PartGlowAmber', '#ffb13a', rough=.4, emit=4.0),
        olive=mat('PartOlive', '#4c5636', rough=.6),
    )
    return M


# ---------------------------------------------------------------- shapes the car builder never needed
def sweep(name, m, path, radius, n=40, seg=12, squash=1.0, up=Vector((0, 0, 1)), caps=True):
    """A tube whose radius changes along a path: volutes, runners, trumpets."""
    bm, rings = bmesh.new(), []
    pts = [Vector(path(i / n)) for i in range(n + 1)]
    for i, p in enumerate(pts):
        t = (pts[min(n, i + 1)] - pts[max(0, i - 1)]).normalized()
        a = t.cross(up)
        a = a.normalized() if a.length > 1e-4 else Vector((1, 0, 0))
        b = a.cross(t).normalized()
        r = radius(i / n)
        rings.append([bm.verts.new(p + a * r * cos(2 * pi * k / seg) + b * r * squash * sin(2 * pi * k / seg)) for k in range(seg)])
    for p, q in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((p[k], p[(k + 1) % seg], q[(k + 1) % seg], q[k]))
    if caps:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return smooth(set_mat(mesh_obj(name, bm), m), 50)


def move(ob, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    ob.rotation_euler, ob.location = rot, loc
    ob.scale = (scale,) * 3 if isinstance(scale, (int, float)) else scale
    apply_xf(ob)
    return ob


def turned(m, prof, loc, axis='z', segs=28, name='turned', closed=True):
    """Revolve (height, radius) pairs about an axis through loc."""
    ob = lathe(name, m, prof, segs=segs, closed=closed)
    return move(ob, loc, {'x': (0, 0, 0), 'y': (0, 0, pi / 2), 'z': (0, -pi / 2, 0)}[axis])


def bolts(P, m, n, r, loc, axis, size=.006, h=.006, a0=0.0):
    for i in range(n):
        a = a0 + i * 2 * pi / n
        c, s = r * cos(a), r * sin(a)
        d = {'x': (0, c, s), 'y': (c, 0, s), 'z': (c, s, 0)}[axis]
        rot = {'x': (0, pi / 2, 0), 'y': (pi / 2, 0, 0), 'z': (0, 0, 0)}[axis]
        P.append(cylinder('bolt', m, Vector(loc) + Vector(d), size, h, rot=rot, verts=6))


def deck(x, y):
    """Height of the bodywork here."""
    hit = SKIN.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))
    return hit[1].z if hit[0] else .65


def hose(m, pts, r, clamps=None):
    out = [tube('hose', m, pts, r, res=2)]
    if clamps:
        for i, j in ((0, 1), (-1, -2)):
            a, b = Vector(pts[i]), Vector(pts[j])
            d = (b - a).normalized()
            out.append(rod('clamp', clamps, a + d * .004, a + d * .016, r * 1.14, verts=14))
    return out


# ---------------------------------------------------------------- engine (rear deck, between the seats and the wing)
def bay(M, P, x=.235, y0=-.66, y1=-1.40):
    """The opening in the deck an engine sits in: a dark tray with a bright rolled edge."""
    z = deck(0, -1.0)
    P.append(rbox('tray', M['gap'], (2 * x, y0 - y1, .02), (0, (y0 + y1) / 2, z + .004), r=.02))
    P.append(tube('lip', M['carbon'], [(-x, y0, z + .012), (0, y0 + .006, z + .013), (x, y0, z + .012), (x + .004, (y0 + y1) / 2, z + .014),
                                       (x, y1, z + .012), (0, y1 - .006, z + .013), (-x, y1, z + .012), (-x - .004, (y0 + y1) / 2, z + .014), (-x, y0, z + .012)], .009))
    return z


def cam_covers(M, P, z, paint, coil):
    for s in (-1, 1):
        c = Vector((s * .135, -1.0, z + .055))
        P.append(rbox('cam', M[paint], (.105, .56, .055), c, rot=(0, s * .42, 0), r=.018))
        for k in range(7):                                                    # cooling ribs
            P.append(rbox('rib', M[paint], (.070, .010, .012), c + Vector((s * .008, -.225 + k * .075, .031)), rot=(0, s * .42, 0), r=.003, seg=1))
        for k in range(4):
            P.append(rbox('coil', M[coil], (.030, .040, .030), c + Vector((-s * .030, -.19 + k * .125, .040)), rot=(0, s * .42, 0), r=.006, seg=1))
            P.append(tube('lead', M['black'], [c + Vector((-s * .040, -.19 + k * .125, .050)), c + Vector((-s * .066, -.17 + k * .125, .062)), c + Vector((-s * .080, -.13 + k * .1, .045))], .005, res=1))
        for k in range(5):
            P.append(cylinder('stud', M['steel'], c + Vector((s * .050, -.25 + k * .125, .004)), .007, .012, rot=(0, s * .42, 0), verts=6))


def engine_1(M):
    """Cold-air box: a carbon plenum fed by two open cone filters."""
    P = []
    z = deck(0, -1.0)
    P.append(rbox('box', M['carbon'], (.34, .44, .085), (0, -1.09, z + .040), r=.032, seg=3))
    P.append(rbox('band', M['red'], (.345, .035, .088), (0, -1.09, z + .040), r=.012))
    P.append(text_mesh('word', 'COLD AIR', M['letter'], .042, (0, -1.195, z + .0845), (0, 0, 0)))
    for s in (-1, 1):
        P.append(rod('neck', M['steel'], (s * .098, -.88, z + .045), (s * .098, -.80, z + .045), .046, verts=20))
        P.append(torus('clip', M['chrome'], (s * .098, -.835, z + .045), .047, .005, rot=(pi / 2, 0, 0), seg=20, mseg=6))
        cone = [(0, .058), (.022, .062)]
        for k in range(12):                                                   # pleats
            u = .022 + k * .0095
            cone += [(u, .060 - k * .0016), (u + .0045, .050 - k * .0016)]
        cone += [(.140, .042), (.152, .036), (.152, 0), (0, 0)]
        P.append(move(lathe('filter', M['red'], cone, segs=22), (s * .098, -.80, z + .045), (0, 0, pi / 2)))
        P.append(cylinder('filterCap', M['chrome'], (s * .098, -.645, z + .045), .036, .014, rot=(pi / 2, 0, 0), verts=20))
    for x in (-.150, .150):
        for y in (-.90, -1.28):
            P.append(cylinder('screw', M['steel'], (x * .93, y, z + .084), .009, .006, verts=6))
    return P


def engine_2(M):
    """Race V8: the deck opens to show red cam covers under a carbon intake."""
    P = []
    z = bay(M, P)
    cam_covers(M, P, z, 'red', 'black')
    P.append(rbox('plenum', M['carbon'], (.115, .50, .060), (0, -1.0, z + .105), r=.026, seg=3))
    for k in range(4):
        for s in (-1, 1):
            y = -.80 - k * .125
            P.append(sweep('runner', M['steel'], lambda t, s=s, y=y: (s * (.035 + .080 * t), y, z + .105 - .055 * t * t), lambda t: .021, n=6, seg=10))
    P.append(rod('throttle', M['steel'], (0, -.75, z + .105), (0, -.68, z + .105), .040, verts=22))
    P.append(cylinder('butterfly', M['gold'], (0, -.682, z + .105), .034, .004, rot=(pi / 2, .5, 0), verts=20))
    for s in (-1, 1):
        P.append(rod('rail', M['blue'], (s * .060, -.77, z + .128), (s * .060, -1.24, z + .128), .008, verts=8))
    P.append(text_mesh('word', 'FOX V8', M['letter'], .056, (0, -1.0, z + .1355), (0, 0, pi / 2)))
    return P


def engine_3(M):
    """Supercharged: a ribbed blower on the V8, belt drive, and eight open trumpets."""
    P = []
    z = bay(M, P)
    cam_covers(M, P, z, 'gold', 'black')
    P.append(rbox('case', M['steel'], (.150, .42, .085), (0, -1.02, z + .105), r=.034, seg=3))
    for k in range(9):
        P.append(rbox('caseRib', M['steel'], (.158, .011, .090), (0, -.845 - k * .044, z + .106), r=.005, seg=1))
    # belt drive at the back, under the wing
    yb = -1.265
    P.append(cylinder('nose', M['steel'], (0, yb + .02, z + .105), .040, .05, rot=(pi / 2, 0, 0), verts=22))
    for x, h, r in ((0, .105, .052), (.092, .060, .034), (-.092, .060, .034)):
        P.append(turned(M['gold' if x == 0 else 'steel'], [(-.017, r), (-.012, r * .86), (.012, r * .86), (.017, r), (.017, r * .4), (-.017, r * .4)], (x, yb - .02, z + h), 'y', 22))
        P.append(cylinder('pulleyBolt', M['chrome'], (x, yb - .040, z + h), r * .25, .012, rot=(pi / 2, 0, 0), verts=6))
    belt = [(0, .159), (.050, .135), (.124, .072), (.118, .038), (.092, .026), (0, .030), (-.092, .026), (-.118, .038), (-.124, .072), (-.050, .135), (0, .159)]
    P.append(tube('belt', M['rubber'], [(x, yb - .02, z + h) for x, h in belt], .0075, res=1))
    # intake hat and trumpets
    P.append(rbox('hat', M['carbon'], (.128, .36, .028), (0, -1.0, z + .160), r=.012))
    for k in range(4):
        for s in (-1, 1):
            c = (s * .034, -.865 - k * .090, z + .170)
            P.append(turned(M['chrome'], [(0, .021), (.024, .022), (.036, .028), (.040, .037), (.043, .036), (.038, .024), (.024, .018), (0, .017)], c, 'z', 18, closed=False))
            P.append(cylinder('throat', M['gap'], (c[0], c[1], c[2] + .008), .018, .004, verts=14))
    for s in (-1, 1):
        P.append(tube('fuel', M['blue'], [(s * .070, -.80, z + .118), (s * .092, -.92, z + .126), (s * .092, -1.12, z + .126), (s * .070, -1.22, z + .118)], .008))
    return P


# ---------------------------------------------------------------- turbo (either side of the engine)
def snail(M, P, c, k, side, hot='cast', wheel='chrome'):
    """One turbocharger, its shaft along Y: bright compressor in front, dark turbine behind."""
    c = Vector(c)

    def volute(m, y, R, r0, r1, out):
        path = lambda t: c + Vector((side * R * sin(2 * pi * t * .92), y, R * cos(2 * pi * t * .92)))
        P.append(sweep('volute', m, path, lambda t: k * (r0 + (r1 - r0) * t), n=26, seg=10, up=Vector((0, 1, 0))))
        end = path(1)
        P.append(rod('outlet', m, end, end + Vector(out) * k, k * r1, verts=14))
        P.append(rod('flange', M['steel'], end + Vector(out) * k * .86, end + Vector(out) * k, k * r1 * 1.28, verts=14))
    volute(M['steel'], .030 * k, .052 * k, .014, .026, (side * .062, 0, .004))
    volute(M[hot], -.040 * k, .048 * k, .014, .024, (side * .040, -.012, -.040))
    P.append(cylinder('core', M['bronze'], c + Vector((0, -.004 * k, 0)), .030 * k, .050 * k, rot=(pi / 2, 0, 0), verts=18))
    P.append(cylinder('back', M['steel'], c + Vector((0, .020 * k, 0)), .056 * k, .012 * k, rot=(pi / 2, 0, 0), verts=24))
    P.append(turned(M['steel'], [(.030, .030), (.075, .036), (.086, .046), (.090, .045), (.080, .034), (.050, .027)], c, 'y', 24) if k == 1 else
             move(lathe('mouth', M['steel'], [(.030 * k, .030 * k), (.075 * k, .036 * k), (.086 * k, .046 * k), (.090 * k, .045 * k), (.080 * k, .034 * k), (.050 * k, .027 * k)], segs=24), c, (0, 0, pi / 2)))
    P.append(cylinder('dark', M['gap'], c + Vector((0, .046 * k, 0)), .030 * k, .004, rot=(pi / 2, 0, 0), verts=18))
    for i in range(9):
        a = i * 2 * pi / 9
        P.append(rbox('blade', M[wheel], (.0035 * k, .010 * k, .024 * k), c + Vector((cos(a) * .015 * k, .056 * k, sin(a) * .015 * k)), rot=(.5, -a + pi / 2, 0), r=.001, seg=1))
    P.append(sphere('nut', M['gold'], c + Vector((0, .064 * k, 0)), .0075 * k, seg=10, rings=6))
    P.append(cylinder('turbineCap', M[hot], c + Vector((0, -.062 * k, 0)), .040 * k, .020 * k, rot=(pi / 2, 0, 0), verts=22))


def turbo_1(M):
    """Street single: one turbo on the right of the deck, a grille on the left."""
    P = []
    z = deck(.36, -.92)
    P.append(rbox('pad', M['carbon'], (.21, .40, .014), (.365, -.98, z + .006), r=.02))
    snail(M, P, (.36, -.90, z + .082), 1.0, 1)
    P += hose(M['black'], [(.36, -.95, z + .03), (.375, -1.05, z + .045), (.36, -1.14, z + .010)], .022, M['steel'])
    zl = deck(-.36, -1.0)
    P.append(rbox('grille', M['carbon'], (.20, .32, .014), (-.36, -.98, zl + .006), r=.02))
    for k in range(7):
        P.append(rbox('fin', M['steel'], (.165, .012, .010), (-.36, -.86 - k * .040, zl + .016), rot=(.5, 0, 0), r=.002, seg=1))
    return P


def turbo_2(M):
    """Twin set: a turbo each side, joined to the engine by blue silicone pipes."""
    P = []
    for s in (-1, 1):
        z = deck(s * .36, -.92)
        P.append(rbox('pad', M['carbon'], (.21, .46, .014), (s * .365, -1.0, z + .006), r=.02))
        snail(M, P, (s * .36, -.88, z + .086), 1.06, s)
        P += hose(M['blue'], [(s * .425, -.845, z + .092), (s * .445, -.98, z + .070), (s * .40, -1.13, z + .060), (s * .30, -1.19, z + .052)], .024, M['chrome'])
        P.append(cylinder('actuator', M['gold'], (s * .315, -1.03, z + .050), .024, .036, verts=18))
        P.append(rod('actRod', M['chrome'], (s * .315, -1.00, z + .050), (s * .335, -.93, z + .060), .004, verts=6))
    return P


def turbo_3(M):
    """Big twins: gold-wrapped turbines and titanium screamer pipes straight up."""
    P = []
    for s in (-1, 1):
        z = deck(s * .37, -.92)
        P.append(rbox('pad', M['carbon'], (.23, .56, .014), (s * .375, -1.02, z + .006), r=.02))
        snail(M, P, (s * .375, -.86, z + .102), 1.32, s, hot='gold', wheel='red')
        P += hose(M['red'], [(s * .445, -.82, z + .110), (s * .465, -.97, z + .085), (s * .40, -1.15, z + .070), (s * .285, -1.21, z + .060)], .028, M['chrome'])
        base = Vector((s * .33, -1.04, z + .03))                              # heat-blued pipe, in bands
        for m, a, b in (('ti1', 0, .035), ('ti2', .035, .060), ('ti3', .060, .085), ('ti4', .085, .128)):
            P.append(rod('scream', M[m], base + Vector((0, -a * .55, a)), base + Vector((0, -b * .55, b)), .025, verts=18))
        P.append(rod('bore', M['gap'], base + Vector((0, -.0705, .1282)), base + Vector((0, -.071, .1295)), .021, verts=18))
        P.append(torus('band', M['chrome'], base + Vector((0, -.019, .035)), .026, .004, rot=(.5, 0, 0), seg=18, mseg=6))
        P.append(cylinder('gate', M['red'], (s * .43, -1.10, z + .050), .028, .040, verts=20))
        P.append(cylinder('gateTop', M['chrome'], (s * .43, -1.10, z + .074), .020, .010, verts=20))
    return P


# ---------------------------------------------------------------- nitro (passenger side)
def bottle(M, P, base, top, r, body, collar='chrome', gauge=True):
    a, b = Vector(base), Vector(top)
    d = (b - a)
    L = d.length
    prof = [(0, r * .55), (.012, r * .92), (.035, r), (L * .72, r), (L * .82, r * .86), (L * .90, r * .46), (L * .93, r * .34), (L * .93, 0), (0, 0)]
    q = Vector((1, 0, 0)).rotation_difference(d)

    def put(ob):
        ob.rotation_mode = 'QUATERNION'
        ob.rotation_quaternion, ob.location = q, a
        apply_xf(ob)
        P.append(ob)
    put(lathe('bottle', M[body], prof, segs=26))
    put(lathe('band', M['letter'], [(L * .30, r * 1.006), (L * .52, r * 1.006), (L * .52, r * .9), (L * .30, r * .9)], segs=26))
    for u in (.20, .62):
        put(lathe('strap', M['steel'], [(L * u, r * 1.05), (L * u + .016, r * 1.05), (L * u + .016, r * .9), (L * u, r * .9)], segs=26))
    put(lathe('valve', M[collar], [(L * .92, r * .38), (L * .98, r * .38), (L * .985, r * .26), (L * 1.04, r * .26), (L * 1.04, 0), (L * .92, 0)], segs=14))
    n = d.normalized()
    tip = a + n * L * 1.06
    P.append(torus('knob', M['red'], tip, r * .34, r * .10, rot=q.to_euler() if False else (0, 0, 0), seg=16, mseg=6))
    if gauge:
        g = a + n * L * .955 + Vector((0, .035, .012))
        P.append(cylinder('gauge', M['letter'], g, .019, .010, rot=(pi / 2.6, 0, 0), verts=18))
        P.append(torus('gaugeRim', M['chrome'], g, .019, .0035, rot=(pi / 2.6, 0, 0), seg=18, mseg=6))
    return tip


def nitro_1(M):
    P = []
    bottle(M, P, (.255, -.02, .335), (.255, -.18, .845), .078, 'blue')
    P.append(rbox('cradle', M['black'], (.20, .16, .05), (.255, -.02, .345), r=.02))
    return P


def nitro_2(M):
    P = []
    tips = [bottle(M, P, (x, -.02, .335), (x, -.18, .845), .070, 'blue') for x in (.178, .332)]
    P.append(rbox('cradle', M['black'], (.33, .17, .05), (.255, -.02, .345), r=.02))
    for t, s in zip(tips, (1, -1)):
        P.append(tube('braid', M['steel'], [t, t + Vector((s * .02, .04, .02)), Vector((.255, -.10, .86)), Vector((.13, -.02, .60)), Vector((.05, .06, .42))], .0075))
    return P


def nitro_3(M):
    P = []
    tips = [bottle(M, P, (x, -.02, .335), (x, -.19, .875), .076, 'carbon', 'gold') for x in (.172, .338)]
    P.append(rbox('cradle', M['gold'], (.35, .18, .05), (.255, -.02, .345), r=.02))
    P.append(rbox('panel', M['carbon'], (.17, .02, .10), (.255, .10, .545), rot=(-.5, 0, 0), r=.01))
    for k in range(3):
        P.append(cylinder('lamp', M['glowb'], (.205 + k * .05, .088, .553), .011, .008, rot=(pi / 2 - .5, 0, 0), verts=14))
    for t, s in zip(tips, (1, -1)):
        P.append(tube('braid', M['steel'], [t, t + Vector((s * .02, .04, .02)), Vector((.255, -.10, .89)), Vector((.13, -.02, .60)), Vector((.05, .06, .42))], .0085))
    for s in (-1, 1):                                                         # purge jets ahead of the screen
        z = deck(s * .40, .74)
        P.append(rbox('purgeFoot', M['carbon'], (.05, .06, .012), (s * .40, .74, z + .005), r=.005))
        P.append(rod('purge', M['chrome'], (s * .40, .75, z + .010), (s * .40, .715, z + .060), .011, verts=12))
        P.append(rod('purgeTip', M['glowb'], (s * .40, .715, z + .060), (s * .40, .712, z + .065), .008, verts=12))
    return P


# ---------------------------------------------------------------- exhaust
def tip(M, P, x, y, z, r, L, bands, tilt=0.0, mesh=False):
    """A rolled tip built from coloured bands, bore pointing backwards (-Y)."""
    n = len(bands)
    d = Vector((0, -cos(tilt), sin(tilt)))
    a = Vector((x, y, z))
    for i, m in enumerate(bands):
        P.append(rod('band', M[m], a + d * L * i / n, a + d * L * (i + 1) / n, r, verts=26))
    end = a + d * L
    P.append(torus('roll', M[bands[-1]], end, r * .94, r * .10, rot=(pi / 2 - tilt, 0, 0), seg=26, mseg=8))
    P.append(cylinder('bore', M['gap'], end + d * .0015, r * .88, .003, rot=(pi / 2 - tilt, 0, 0), verts=24))
    if mesh:
        for k in range(-2, 3):
            h = (1 - (k / 3) ** 2) ** .5 * r * .84
            P.append(rod('m', M['steel'], end + d * .003 + Vector((k * r * .3, 0, -h)), end + d * .003 + Vector((k * r * .3, 0, h)), .0025, verts=5))


def exhaust_1(M):
    P = []
    for s in (-1, 1):
        P.append(rbox('surround', M['gap'], (.25, .02, .13), (s * .225, -1.712, .305), r=.05, seg=3))
        tip(M, P, s * .225, -1.70, .305, .066, .115, ['chrome', 'chrome'], mesh=True)
    return P


def exhaust_2(M):
    P = []
    for s in (-1, 1):
        P.append(rbox('surround', M['carbon'], (.29, .024, .145), (s * .225, -1.712, .305), r=.05, seg=3))
        for dx, r in ((-.062, .054), (.062, .054)):
            tip(M, P, s * .225 + dx, -1.70, .305, r, .150, ['ti1', 'ti1', 'ti2', 'ti3', 'ti4'])
    return P


def exhaust_3(M):
    """Stacked cannons: two a side, one above the other, in a carbon shroud."""
    P = []
    for s in (-1, 1):
        P.append(rbox('shroud', M['carbon'], (.190, .06, .275), (s * .245, -1.735, .335), r=.06, seg=3))
        P.append(rbox('shroudRim', M['gold'], (.172, .064, .257), (s * .245, -1.736, .335), r=.055, seg=3))
        P.append(rbox('shroudIn', M['gap'], (.160, .070, .245), (s * .245, -1.736, .335), r=.05, seg=3))
        for dz in (-.060, .060):
            tip(M, P, s * .245, -1.72, .335 + dz, .058, .185, ['ti1', 'ti1', 'ti2', 'ti3', 'ti4', 'ti4'], tilt=.10)
    return P


# ---------------------------------------------------------------- gearbox (between the seats)
def gearbox_1(M):
    P = [rbox('boot', M['leather'], (.10, .13, .05), (0, .09, .415), r=.022),
         rod('stick', M['chrome'], (0, .10, .42), (0, .085, .555), .010, verts=12),
         sphere('knob', M['steel'], (0, .083, .575), .029, seg=18, rings=10),
         torus('collar', M['chrome'], (0, .092, .44), .032, .006, seg=20, mseg=6)]
    return P


def gearbox_2(M):
    P = [rbox('gate', M['steel'], (.115, .150, .014), (0, .09, .412), r=.006)]
    for x in (-.030, 0, .030):
        P.append(rbox('slot', M['gap'], (.010, .105, .004), (x, .09, .4205), r=.001, seg=1))
    P.append(rbox('cross', M['gap'], (.070, .010, .004), (0, .09, .4205), r=.001, seg=1))
    P += [rod('stick', M['chrome'], (.030, .125, .42), (.026, .100, .600), .009, verts=12),
          turned(M['carbon'], [(0, .016), (.012, .023), (.045, .026), (.062, .021), (.070, .010), (.070, 0), (0, 0)], (.0255, .098, .590), 'z', 20),
          cylinder('cap', M['red'], (.0255, .098, .661), .012, .004, verts=16)]
    for k in range(4):
        P.append(cylinder('screw', M['black'], ((-.049, .049)[k % 2], .09 + (-.066, .066)[k // 2], .420), .005, .003, verts=6))
    return P


def gearbox_3(M):
    P = [rbox('tower', M['carbon'], (.095, .20, .10), (0, .07, .440), r=.022, seg=3),
         rod('stick', M['gold'], (0, .10, .48), (0, .060, .660), .011, verts=12),
         rbox('grip', M['carbon'], (.036, .046, .125), (0, .052, .690), rot=(.22, 0, 0), r=.015, seg=3),
         rbox('trigger', M['red'], (.020, .010, .055), (0, .080, .690), rot=(.22, 0, 0), r=.004),
         rbox('display', M['gap'], (.080, .012, .055), (0, .205, .700), rot=(-.25, 0, 0), r=.006),
         text_mesh('gear', '6', M['glowa'], .055, (0, .197, .700), (pi / 2 - .25, 0, 0)),
         rbox('mount', M['black'], (.02, .03, .06), (0, .220, .660), r=.006)]
    for k in range(5):                                                        # shift lights over the dash
        P.append(sphere('light', M[('glowb', 'glowb', 'glowa', 'glowr', 'glowr')[k]], (-.036 + k * .018, .199, .735), .0065, seg=8, rings=6))
    for s in (-1, 1):                                                         # paddles behind the wheel
        P.append(rbox('paddle', M['gold'], (.045, .008, .070), (-.255 + s * .078, .262, .600), rot=(-.45, 0, s * .15), r=.004))
    return P


# ---------------------------------------------------------------- body kit
def aero_1(M):
    """Street kit: a front lip and side blades, edged in red."""
    P = []
    P.append(F.plate('lip', M['carbon'], [(0, 1.835), (.36, 1.800), (.62, 1.660), (.735, 1.40), (.690, 1.385), (.56, 1.45), (0, 1.52)], .078, .096))
    P.append(tube('lipEdge', M['red'], [(-.735, 1.402, .087), (-.622, 1.662, .087), (-.36, 1.803, .087), (0, 1.838, .087), (.36, 1.803, .087), (.622, 1.662, .087), (.735, 1.402, .087)], .0062, res=1))
    for s in (-1, 1):
        P.append(rbox('skirt', M['carbon'], (.105, 1.36, .018), (s * .742, .02, .094), r=.006))
        P.append(rod('skirtEdge', M['red'], (s * .795, .69, .094), (s * .795, -.65, .094), .0062, verts=8))
        P.append(rbox('skirtFin', M['carbon'], (.012, .20, .085), (s * .786, -.58, .134), r=.004))
    return P


def aero_2(M):
    """Track kit: dive planes, a finned diffuser and a louvred bonnet on top of the street parts."""
    P = aero_1(M)
    for s in (-1, 1):
        for k, (y, z, L) in enumerate(((1.545, .245, .26), (1.500, .335, .22))):
            pl = F.plate('canard', M['carbon'], [(0, L * .5), (.075, -L * .12), (.080, -L * .5), (0, -L * .5)], -.005, .005, .002)
            for v in pl.data.vertices:                                        # one side only, then hang it on the wing
                v.co.x = abs(v.co.x)
            P.append(move(pl, (s * .598, y, z), (-.30, 0, 0), (s, 1, 1)))
        P.append(rbox('bonnetVent', M['gap'], (.17, .30, .012), (s * .25, 1.16, deck(s * .25, 1.16) - .001), rot=(-.085, 0, 0), r=.02))
        for k in range(5):
            y = 1.275 - k * .056
            P.append(rbox('bonnetFin', M['carbon'], (.155, .036, .007), (s * .25, y, deck(s * .25, y) + .012), rot=(.38, 0, 0), r=.002, seg=1))
    P.append(F.plate('diffuser', M['carbon'], [(0, -1.42), (.52, -1.42), (.56, -1.86), (0, -1.90)], .118, .132))
    for x in (-.45, -.27, -.09, .09, .27, .45):
        P.append(rbox('fin', M['carbon'], (.010, .42, .085), (x, -1.66, .092), rot=(-.10, 0, 0), r=.003, seg=1))
    P.append(rod('diffEdge', M['red'], (-.55, -1.875, .126), (.55, -1.875, .126), .006, verts=8))
    return P


def aero_3(M):
    """Race kit: everything so far under a tall two-plane wing."""
    P = aero_2(M)
    P.append(F.wing_blade('main', M['carbon'], .800, -1.660, 1.010, .270, .11, pitch=-.16, camber=.035, sweep=.02, drop=-.015))
    P.append(F.wing_blade('flap', M['red'], .790, -1.815, 1.085, .115, .11, pitch=-.52, camber=.035, drop=-.012))
    for s in (-1, 1):
        P.append(rbox('endPlate', M['carbon'], (.012, .40, .235), (s * .806, -1.715, 1.030), r=.05, seg=3))
        P.append(rbox('endStripe', M['red'], (.014, .30, .022), (s * .806, -1.720, .955), r=.004, seg=1))
        P.append(sweep('neck', M['carbon'], lambda t, s=s: (s * .300, -1.44 - .20 * t + .10 * sin(pi * t), .640 + .425 * t ** .85), lambda t: .017 + .013 * (1 - t), n=12, seg=8, up=Vector((1, 0, 0)), squash=.55))
        P.append(rbox('neckFoot', M['steel'], (.05, .11, .012), (s * .300, -1.42, .652), r=.004))
    return P


# ---------------------------------------------------------------- wheels, brakes, springs (axle along X, face outwards at +X)
def wheel(M, R, hw, stage):
    rr = (.755, .775, .795)[stage - 1]
    tyre = [(-.80, rr), (-.97, rr + .05), (-1.0, .87), (-.93, .955), (-.80, .992)]
    grooves = {1: (-.44, -.02, .40), 2: (-.52, -.18, .18, .52), 3: (-.22, .22)}[stage]
    for g in grooves:
        tyre += [(g - .035, 1), (g - .022, .966), (g + .022, .966), (g + .035, 1)]
    tyre += [(.80, .992), (.93, .955), (1.0, .87), (.97, rr + .05), (.80, rr)]
    P = [lathe('tyre', M['rubber'], [(x * hw, r * R) for x, r in tyre], segs=34)]
    face, inner, outer = .76 * hw, R * rr * .16, R * (rr - .035)
    metal = M[('gun', 'gold', 'alloy')[stage - 1]]
    lip = M[('gun', 'chrome', 'red')[stage - 1]]
    P.append(lathe('barrel', metal, [(x * hw, r * R) for x, r in ((-.84, rr + .01), (.70, rr + .012), (.62, rr - .05), (-.84, rr - .07))], segs=34))
    P.append(lathe('lip', lip, [(x * hw, r * R) for x, r in ((.66, rr + .012), (.92, rr + .016), (.96, rr - .008), (.90, rr - .030), (.66, rr - .042))], segs=34))
    if stage < 3:                                                             # raised lettering, front and back of the tyre wall
        for i in range(2):
            t = text_mesh('wall', ('ACORN GT', 'ACORN RS')[stage - 1], M['letter'], R * .115, (0, 0, 0), (0, 0, 0))
            for v in t.data.vertices:
                a, rad = v.co.x / (R * .885), R * .885 + v.co.y
                v.co = Vector((hw * 1.003, rad * sin(a), rad * cos(a)))
            P.append(move(t, (0, 0, 0), (i * pi, 0, 0)))
    else:
        P.append(lathe('stripe', M['yellow'], [(x * hw, r * R) for x, r in ((.975, .945), (1.004, .925), (1.004, .895), (.97, .895))], segs=34))

    def spoke(a, w0, w1, dish, lean=0.0, m=metal, x0=0.0):
        bm, rings = bmesh.new(), []
        for k in range(6):
            t = k / 5
            rad, w = inner + (outer - inner) * t, w0 + (w1 - w0) * t
            x, aa = face + x0 - dish * (1 - t) ** 1.6 - .010 * t, a + lean * t
            ey, ez = Vector((0, cos(aa), sin(aa))), Vector((0, -sin(aa), cos(aa)))
            rings.append([bm.verts.new(Vector((x + dx, 0, 0)) + ey * rad + ez * dz) for dx, dz in ((-.030, -w * .8), (0, -w), (.008, -w * .4), (.008, w * .4), (0, w), (-.030, w * .8))])
        for p, q in zip(rings, rings[1:]):
            for i in range(6):
                bm.faces.new((p[i], p[(i + 1) % 6], q[(i + 1) % 6], q[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        P.append(smooth(set_mat(mesh_obj('spoke', bm), m), 32))
    s = R / .3
    if stage == 1:                                                            # ten straight blades
        for i in range(10):
            spoke(i * 2 * pi / 10, .013 * s, .010 * s, .026)
    elif stage == 2:                                                          # crossed mesh and an exposed bolt ring
        for i in range(12):
            a = i * 2 * pi / 12
            spoke(a, .0085 * s, .0065 * s, .030, .27)
            spoke(a, .0085 * s, .0065 * s, .030, -.27, x0=-.003)
        bolts(P, M['chrome'], 24, R * (rr - .022), (hw * .93, 0, 0), 'x', .0052, .007)
    else:                                                                     # five deep Y blades and a centre lock
        for i in range(5):
            a = i * 2 * pi / 5
            spoke(a, .030 * s, .016 * s, .040, -.17)
            spoke(a, .030 * s, .016 * s, .040, .17)
    P.append(cylinder('hub', metal, (face - .022, 0, 0), inner * 1.35, .046, rot=(0, pi / 2, 0), verts=22))
    if stage == 3:
        P.append(cylinder('lockBase', M['black'], (face + .006, 0, 0), inner * .95, .016, rot=(0, pi / 2, 0), verts=20))
        P.append(cylinder('lock', M['red'], (face + .020, 0, 0), inner * .74, .028, rot=(0, pi / 2, 0), verts=6))
        P.append(cylinder('lockPin', M['chrome'], (face + .036, 0, 0), inner * .30, .008, rot=(0, pi / 2, 0), verts=14))
    else:
        bolts(P, M['chrome'], 5, inner * .90, (face + .004, 0, 0), 'x', .0075, .012)
        P.append(cylinder('cap', M['red' if stage == 1 else 'black'], (face + .004, 0, 0), inner * .52, .012, rot=(0, pi / 2, 0), verts=16))
    return P


def disc(M, n):
    r = (.168, .178, .186, .194)[n]
    m = M['ceramic'] if n == 3 else M['disc']
    x = .012
    P = [lathe('disc', m, [(x - .011, r), (x + .011, r), (x + .011, r * .56), (x - .011, r * .56)], segs=36),
         lathe('hat', M[('black', 'black', 'red', 'gold')[n]], [(x - .006, r * .60), (x + .013, r * .60), (x + .026, r * .50), (x + .026, .02), (x - .006, .02)], segs=26)]
    if n in (1, 3):                                                           # cross-drilled spirals
        for i in range(12):
            for k in range(3):
                a, q = i * 2 * pi / 12 + k * .17, r * (.68 + k * .115)
                P.append(cylinder('hole', M['gap'], (x + .0113, cos(a) * q, sin(a) * q), .0062, .001, rot=(0, pi / 2, 0), verts=7))
    if n >= 2:                                                                # slots
        for i in range(8):
            a = i * 2 * pi / 8 + .2
            P.append(rbox('slot', M['gap'], (.0012, r * .32, .0045), (x + .0116, cos(a) * r * .78, sin(a) * r * .78), rot=(a + .5, 0, 0), r=.0005, seg=1))
    if n >= 1:
        bolts(P, M['chrome'], 8, r * .56, (x + .015, 0, 0), 'x', .0045, .006)
    return P


def caliper(M, n):
    """Hangs behind the axle, straddling the disc. More pistons and more colour with each stage."""
    m = M[(None, 'red', 'yellow', 'gold')[n]]
    r, L, q = (.0, .150, .158, .166)[n], (0, .125, .150, .178)[n], (0, 2, 3, 4)[n]
    P = []
    bm = bmesh.new()                                                          # an arc-shaped block
    rings = []
    N = 8
    for i in range(N + 1):
        a = (-.5 + i / N) * L / r
        for_y, for_z = -cos(a), sin(a)
        ease = 1 - .16 * (abs(2 * i / N - 1) ** 4)
        ring = []
        for dx, rad in ((-.030, r - .042), (.040 * ease, r - .042), (.046 * ease, r - .020), (.040 * ease, r + .024), (-.030, r + .030)):
            ring.append(bm.verts.new((dx, for_y * rad, for_z * rad)))
        rings.append(ring)
    for p, qv in zip(rings, rings[1:]):
        for i in range(5):
            bm.faces.new((p[i], p[(i + 1) % 5], qv[(i + 1) % 5], qv[i]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    body = set_mat(mesh_obj('caliper', bm), m)
    md = body.modifiers.new('b', 'BEVEL')
    md.width, md.segments, md.limit_method = .005, 2, 'ANGLE'
    apply_mods(body)
    P.append(smooth(body, 35))
    for k in range(q):
        a = (-.5 + (k + .5) / q) * L * .84 / r
        P.append(cylinder('piston', M['chrome' if n > 1 else 'steel'], (.047, -cos(a) * r * .985, sin(a) * r * .985), .0125, .006, rot=(0, pi / 2, 0), verts=14))
    P.append(tube('line', M['blue' if n > 1 else 'black'], [(0, -cos(.5) * (r + .02), sin(.5) * (r + .02)), (-.05, -r - .01, .10), (-.12, -r + .03, .12)], .005, res=1))
    return P


def coil(M, n):
    """Spring and damper just inboard of the wheel, seen when the wheels come off."""
    x, z0, z1 = -.165, -.10, .27
    spring = M[(None, 'red', 'yellow', 'gold')[n]]
    turns, wire = (0, 5.5, 7, 8)[n], (0, .0085, .0095, .011)[n]
    P = [sweep('spring', spring, lambda t: (x + .043 * cos(2 * pi * turns * t), .043 * sin(2 * pi * turns * t), z0 + .06 + (z1 - z0 - .10) * t), lambda t: wire, n=int(turns * 12), seg=7),
         cylinder('damper', M['black' if n == 1 else 'steel'], (x, 0, z0 + .10), .025, .22, verts=16),
         cylinder('rod', M['chrome'], (x, 0, z1 - .08), .010, .20, verts=12),
         cylinder('seat', M['steel'], (x, 0, z0 + .055), .052, .010, verts=20),
         cylinder('seatTop', M['steel'], (x, 0, z1 - .032), .050, .012, verts=20),
         cylinder('eye', M['black'], (x, 0, z0 - .015), .020, .034, rot=(0, pi / 2, 0), verts=14)]
    for a, b in (((x, 0, z0), (.02, .02, z0 + .02)), ((x - .02, .12, z0 + .02), (.02, .02, z0 + .02))):   # wishbone
        P.append(rod('arm', M['gun'], a, b, .012, verts=10))
    if n >= 2:
        for k in range(5):
            P.append(torus('thread', M['chrome'], (x, 0, z0 + .07 - k * .006), .0265, .0016, seg=16, mseg=5))
    if n == 3:
        P.append(cylinder('tank', M['blue'], (x - .02, -.085, z0 + .14), .020, .13, verts=16))
        P.append(tube('tankLine', M['steel'], [(x - .02, -.085, z0 + .075), (x - .01, -.05, z0 + .035), (x, -.02, z0 + .05)], .006, res=1))
        P.append(cylinder('dial', M['red'], (x - .02, -.085, z0 + .212), .013, .014, verts=12))
    return P


# ---------------------------------------------------------------- one signature part from each garage
def sig_1(M):
    """Cannery Loft: the ram bar."""
    P = []
    y = 1.86
    P.append(tube('hoop', M['steel'], [(-.50, 1.56, .200), (-.47, y - .06, .215), (-.42, y, .300), (-.34, y + .010, .405), (0, y + .028, .420), (.34, y + .010, .405), (.42, y, .300), (.47, y - .06, .215), (.50, 1.56, .200)], .024, res=3))
    P.append(tube('low', M['steel'], [(-.44, y - .01, .235), (0, y + .03, .240), (.44, y - .01, .235)], .024, res=3))
    P.append(rbox('ram', M['cast'], (.62, .035, .105), (0, y + .040, .322), r=.018, seg=2))
    P.append(rbox('ramFace', M['yellow'], (.58, .012, .072), (0, y + .060, .322), r=.004, seg=1))
    for k in range(6):
        P.append(rbox('chev', M['gap'], (.040, .004, .085), (-.235 + k * .094, y + .0665, .322), rot=(0, .55, 0), r=.001, seg=1))
    for s in (-1, 1):
        P.append(rod('upright', M['steel'], (s * .20, y + .022, .235), (s * .20, y + .022, .412), .019, verts=14))
        for k in range(2):
            P.append(cylinder('rivet', M['steel'], (s * .272, y + .070, .296 + k * .052), .010, .008, rot=(pi / 2, 0, 0), verts=8))
        P.append(rod('brace', M['cast'], (s * .30, y - .01, .300), (s * .30, 1.62, .260), .020, verts=12))
    return P


def sig_2(M):
    """Tidepool Pier: the riptide kit, light under the sills and a purge line along each flank."""
    P = []
    for s in (-1, 1):
        P.append(rod('tube', M['glowb'], (s * .700, .72, .070), (s * .700, -.70, .070), .010, verts=10))
        P.append(rbox('tray', M['carbon'], (.030, 1.46, .012), (s * .705, .01, .084), r=.004, seg=1))
        z = deck(s * .47, -.62)
        P.append(rod('jet', M['chrome'], (s * .47, -.60, z + .004), (s * .485, -.67, z + .060), .014, verts=14))
        P.append(rod('jetTip', M['glowb'], (s * .485, -.67, z + .060), (s * .4858, -.6735, z + .063), .011, verts=14))
        P.append(rbox('jetFoot', M['teal'], (.055, .075, .012), (s * .47, -.60, z + .004), r=.005))
    P.append(rod('front', M['glowb'], (-.42, 1.50, .070), (.42, 1.50, .070), .010, verts=10))
    P.append(rod('back', M['glowb'], (-.42, -1.45, .080), (.42, -1.45, .080), .010, verts=10))
    return P


def sig_3(M):
    """Cider Barn: run-flats. Armoured flaps behind every wheel, and a ring that goes on each tyre."""
    P = []
    for s in (-1, 1):
        for y, z in ((.70, .20), (-1.385, .22)):
            P.append(rbox('flap', M['rubber'], (.17, .016, .24), (s * .655, y, z), rot=(.10, 0, 0), r=.006, seg=1))
            P.append(rbox('flapPlate', M['yellow'], (.150, .020, .032), (s * .655, y - .004, z - .085), rot=(.10, 0, 0), r=.004, seg=1))
    return P


def ring(M):
    """The run-flat ring itself, sized for a wheel of radius 1."""
    P = [lathe('armour', M['yellow'], [(.99, .930), (1.035, .925), (1.050, .895), (1.035, .862), (.99, .858)], segs=36)]
    for i in range(12):
        a = i * 2 * pi / 12
        P.append(cylinder('stud', M['steel'], (1.045, cos(a) * .895, sin(a) * .895), .017, .022, rot=(0, pi / 2, 0), verts=8))
    return P


def sig_4(M):
    """Slate Hollow: the blackout kit. Smoked covers on the lamps and a matt deck over the stripes."""
    P = []
    for s in (-1, 1):
        pts = [(.345, 1.468), (.460, 1.445), (.580, 1.325), (.648, 1.172), (.622, 1.150), (.545, 1.232), (.430, 1.352), (.336, 1.425)]
        bm = bmesh.new()
        vs = [bm.verts.new((s * x, y, deck(s * x, y) + .017)) for x, y in pts]
        bm.faces.new(vs if s < 0 else vs[::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces:
            if f.normal.z < 0:
                f.normal_flip()
        ob = set_mat(mesh_obj('smoke', bm), M['tint'])
        md = ob.modifiers.new('s', 'SOLIDIFY')
        md.thickness = .010
        apply_mods(ob)
        P.append(smooth(ob, 40))
        P.append(rbox('tailCover', M['tint'], (.40, .012, .085), (s * .395, -1.735, .513), rot=(0, 0, s * .10), r=.020))
    bm, grid = bmesh.new(), []                                                # a matt panel that follows the bonnet
    for i in range(13):
        y = .66 + i * .063
        half = .30 - .10 * (i / 12) ** 2
        grid.append([bm.verts.new((half * (j / 4 - 1), y, deck(half * (j / 4 - 1), y) + .007)) for j in range(9)])
    for a, b in zip(grid, grid[1:]):
        for j in range(8):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    P.append(smooth(set_mat(mesh_obj('panel', bm), M['black']), 60))
    P.append(tube('edge', M['ceramic'], [(-.30, .66, deck(-.30, .66) + .008), (-.285, 1.03, deck(-.285, 1.03) + .008), (-.20, 1.416, deck(-.20, 1.416) + .008), (0, 1.425, deck(0, 1.425) + .008), (.20, 1.416, deck(.20, 1.416) + .008), (.285, 1.03, deck(.285, 1.03) + .008), (.30, .66, deck(.30, .66) + .008)], .006, res=1))
    return P


def sig_5(M):
    """Hangar Five: the radar scrambler, a spinning-dish look and two whip aerials on the roll hoops."""
    P = []
    c = Vector((.255, -.475, .905))
    P.append(rbox('box', M['carbon'], (.17, .10, .040), c, r=.012))
    P.append(cylinder('mast', M['steel'], c + Vector((0, 0, .035)), .011, .05, verts=12))
    dish = lathe('dish', M['letter'], [(.000, .070), (-.014, .056), (-.022, .030), (-.024, .004), (-.030, .004), (-.028, .032), (-.019, .060), (-.004, .074)], segs=26, closed=True)
    P.append(move(dish, c + Vector((0, -.012, .098)), (0, -.35, -pi / 2)))
    P.append(rod('horn', M['red'], c + Vector((0, -.020, .100)), c + Vector((0, -.066, .115)), .006, verts=8))
    P.append(sphere('hornTip', M['glowr'], c + Vector((0, -.068, .116)), .010, seg=10, rings=6))
    for k, m in enumerate(('glowr', 'glowa', 'glowb')):
        P.append(sphere('led', M[m], c + Vector((-.045 + k * .045, -.052, .004)), .008, seg=8, rings=6))
    for s in (-1, 1):
        z = deck(s * .50, -.80)
        P.append(cylinder('base', M['black'], (s * .50, -.80, z + .010), .017, .028, verts=14))
        P.append(rod('whip', M['black'], (s * .50, -.80, z + .02), (s * .515, -.90, z + .34), .0036, verts=6))
        P.append(sphere('ball', M['red'], (s * .515, -.90, z + .345), .011, seg=8, rings=6))
    return P


BODY = dict(Engine=(engine_1, engine_2, engine_3), Turbo=(turbo_1, turbo_2, turbo_3), Nitro=(nitro_1, nitro_2, nitro_3),
            Exhaust=(exhaust_1, exhaust_2, exhaust_3), Gearbox=(gearbox_1, gearbox_2, gearbox_3), Aero=(aero_1, aero_2, aero_3),
            Sig=(sig_1, sig_2, sig_3, sig_4, sig_5))


def catalogue(M, only=()):
    """Every node in parts.glb: name -> joined object at the origin."""
    out = {}

    def add(name, fn):
        if only and not any(name.startswith(o) for o in only):
            return
        ob = join(fn(), name)
        out[name] = ob
    for kind, stages in BODY.items():
        for i, fn in enumerate(stages):
            add(f'{kind}_{i + 1}', lambda fn=fn: fn(M))
    for n in (1, 2, 3):
        add(f'Rim_{n}', lambda: wheel(M, RR, WR, n))                          # the game scales it to each axle
        add(f'Caliper_{n}', lambda: caliper(M, n))
        add(f'Coil_{n}', lambda: coil(M, n))
    for n in (0, 1, 2, 3):
        add(f'Disc_{n}', lambda: disc(M, n))
    add('Ring', lambda: ring(M))
    return out


def load_car():
    """The finished car, for seating parts on its bodywork and for test pictures."""
    global SKIN
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(B.OUT, 'kart.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    shell = next(o for o in new if o.type == 'MESH' and o.name.startswith('Shell'))
    vs = [shell.matrix_world @ v.co for v in shell.data.vertices]
    tree = BVHTree.FromPolygons(vs, [tuple(p.vertices) for p in shell.data.polygons])

    class Skin:
        def ray_cast(self, o, d):
            loc, nor, i, dist = tree.ray_cast(o, d)
            return (loc is not None, loc)
    SKIN = Skin()
    return new


# ---------------------------------------------------------------- pictures
def light_rig(sc, strength=1.0, size=1.0):
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.045, .055, .075, 1)
    sc.world = w
    for loc, e, s, col in (((2.6, 2.2, 3.4), 170, 2.2, (1, .93, .82)), ((-3.2, 1.0, 1.8), 90, 1.6, (.62, .80, 1)), ((.2, -3.0, 2.2), 130, 1.4, (1, .80, .62))):
        l = bpy.data.lights.new('l', 'AREA')
        l.energy, l.size, l.color = e * strength * size * size, s * size, col
        o = bpy.data.objects.new('l', l)
        o.location = Vector(loc) * size
        o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)


def setup(w, h, samples):
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.device = 'CYCLES', 'CPU'
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.cycles.max_bounces = 5
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, cam


def aim(cam, pos, at, lens=50):
    cam.location = pos
    cam.rotation_euler = (Vector(at) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens


def icons(outdir, samples, only):
    """One small picture per upgrade, on nothing, from the exported file. The car stands in for scale, in grey."""
    car = load_car()
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(B.OUT, 'parts.glb'))
    parts = {o.name: o for o in bpy.data.objects if o not in before and o.type == 'MESH'}
    grey = mat('Stand-in', '#74808a', rough=.45, metal=.2)
    for o in car:
        if o.type == 'MESH':
            for i in range(len(o.data.materials)):
                o.data.materials[i] = grey
    sc, cam = setup(240, 150, samples)
    sc.render.film_transparent = True
    sc.view_settings.exposure = .7
    light_rig(sc, 1.0, 1.0)
    # what to look at, from where, how much of it, and whether the car is there
    V = dict(Engine=((0, -1.0, .72), (.75, -1.0, .95), .86, 0), Turbo=((.38, -.97, .73), (.85, .75, .75), .56, 0), Nitro=((.27, -.06, .60), (.8, 1.0, .35), 1.02, 0),
             Exhaust=((.245, -1.80, .33), (.18, -1.0, .30), .43, 0), Gearbox=((0, .09, .58), (.8, -.9, .50), .64, 0), Aero=((0, .1, .45), (1.0, 1.25, .62), 3.9, 1),
             Rim=((0, 0, 0), (1.0, .55, .22), .74, 0), Disc=((0, 0, 0), (1.0, -.75, .25), .46, 0), Coil=((-.12, 0, .08), (.65, 1.0, .25), .54, 0))
    S = {1: ((0, 1.72, .32), (.7, 1.2, .42), 1.5, 1), 2: ((.5, -.1, .3), (1.0, -.7, .32), 2.5, 1), 3: ((0, 0, 0), (1.0, .55, .22), .74, 0),
         4: ((0, 1.1, .5), (-.75, 1.2, .80), 1.8, 1), 5: ((.2, -.65, .84), (.75, -1.0, .45), .95, 1)}
    jobs = [(f'{k}_{n}', V[k]) for k in ('Engine', 'Turbo', 'Exhaust', 'Gearbox', 'Nitro', 'Rim', 'Coil', 'Disc', 'Aero') for n in (1, 2, 3)] + [(f'Sig_{n}', S[n]) for n in S]
    for name, (at, d, span, body) in jobs:
        if only and not any(name.startswith(o) for o in only):
            continue
        show = {name}
        if name.startswith('Disc'):
            show.add(name.replace('Disc', 'Caliper'))
        if name.startswith('Rim'):
            show.add('Disc_' + name[-1])
        if name == 'Sig_3':
            show = {'Ring', 'Rim_1', 'Disc_0'}
        for n, o in parts.items():
            o.hide_render = n not in show
            if n == 'Ring':
                o.scale = (WR, RR, RR)
        for o in car:
            o.hide_render = not body
        dv = Vector(d).normalized()
        aim(cam, Vector(at) + dv * span * 2.55, at, 85)
        sc.render.filepath = os.path.join(outdir, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('[icon]', name)
    if only:
        return
    # one picture for the shop, in the order of ICONS in stock.js
    import numpy as np
    order = [f'{k}_{n}' for k in ('Engine', 'Rim', 'Nitro', 'Disc', 'Coil', 'Aero', 'Turbo', 'Gearbox', 'Exhaust') for n in (1, 2, 3)] + [f'Sig_{n}' for n in range(1, 6)]
    sheet = np.zeros((6 * 150, 6 * 240, 4), np.float32)
    for i, name in enumerate(order):
        img = bpy.data.images.load(os.path.join(outdir, name + '.png'))
        a = np.empty(240 * 150 * 4, np.float32)
        img.pixels.foreach_get(a)
        r, c = 5 - i // 6, i % 6
        sheet[r * 150:(r + 1) * 150, c * 240:(c + 1) * 240] = a.reshape(150, 240, 4)
    out = bpy.data.images.new('shop', 6 * 240, 6 * 150, alpha=True)
    out.pixels.foreach_set(sheet.reshape(-1))
    out.file_format = 'WEBP'
    out.filepath_raw = os.path.join(HERE, '..', 'assets', 'shop.webp')
    out.save(quality=86)


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--only', nargs='*', default=[])
    p.add_argument('--check', default='')
    p.add_argument('--stage', type=int, default=3)
    p.add_argument('--views', nargs='*', default=['rear', 'front'])
    p.add_argument('--icons', default='')
    p.add_argument('--samples', type=int, default=12)
    p.add_argument('--no-export', action='store_true')
    a = p.parse_args(a)
    a.check, a.icons = (os.path.abspath(d) if d else '' for d in (a.check, a.icons))
    B.reset()
    if a.icons:
        return icons(a.icons, a.samples, a.only)
    M = mats()
    car = load_car()
    parts = catalogue(M, a.only)
    total = 0
    for n, o in parts.items():
        t = sum(len(q.vertices) - 2 for q in o.data.polygons)
        total += t
        print(f'[parts] {n:12s} {t:6d} tris')
    print('[parts] total', total)
    if not a.no_export and not a.only:
        for o in list(bpy.context.selected_objects):
            o.select_set(False)
        for o in parts.values():
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(B.OUT, 'parts.glb'), export_format='GLB', use_selection=True, export_apply=True,
                                  export_texcoords=False, export_animations=False)
        print('[parts] wrote parts.glb', os.path.getsize(os.path.join(B.OUT, 'parts.glb')))
    if a.check:
        n = a.stage
        for name, o in parts.items():
            keep = name in [f'{k}_{n}' for k in BODY if k != 'Sig'] or name.startswith('Sig')
            o.hide_render = not keep
        for o in car:
            if o.name.startswith('Wheel_'):
                o.hide_render = True
        for ax, y, r in (('F', YF, RF), ('R', YR, RR)):
            for s in (-1, 1):
                for kind in (f'Rim_{n}', f'Disc_{n}', f'Caliper_{n}'):
                    if kind in parts:
                        c = parts[kind].copy()
                        c.hide_render = False
                        bpy.context.scene.collection.objects.link(c)
                        c.location = (s * X, y, r)
                        c.scale.x = s
        bpy.ops.mesh.primitive_plane_add(size=30)
        set_mat(bpy.context.object, mat('Floor', '#3a3d42', rough=.35))
        sc, cam = setup(800, 450, a.samples)
        light_rig(sc, 1.0, 1.25)
        for v in a.views:
            pos, at = {'rear': ((1.9, -3.5, 1.75), (0, -.35, .45)), 'front': ((-2.2, 3.6, 1.25), (0, .2, .42)), 'top': ((.9, -2.3, 2.3), (0, -.8, .6)),
                       'chase': ((0, -4.6, 1.5), (0, 0, .7))}[v]
            aim(cam, pos, at, 45)
            sc.render.filepath = os.path.join(a.check, f'parts-{n}-{v}.png')
            bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    main()
