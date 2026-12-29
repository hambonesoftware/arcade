# The five hideout garages, as the parked camera sees them (tools/showroom_kit.py does the work).
#
#   blender -b --factory-startup --python tools/build_showrooms.py -- plaza [--preview DIR] [--size 2048] [--samples 40]
#
# Blender axes: the car stands at the origin facing +Y; the shutter it came in by is at y = -10.55.
# The camera is off its front-right corner (showroom_kit.EYES), so the left wall, the back wall and
# the floor between them are the picture; keep |x| < 3.2 clear for the car. Writes
# assets/showrooms/<zone>.glb: Room (baked), its Shine floor, and Glow (lamps, neon).
import bpy, os, sys, argparse, random
from math import sin, cos, pi, radians, sqrt, atan2
from mathutils import Vector, Euler, Matrix, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import showroom_kit as K
from showroom_kit import Room, Mat, paint, metal, wood, concrete, brick, plain, light, part, lamp

BACK, FRONT, DOOR, LINTEL = -10.55, 7.0, 3.56, 3.62


# ---------------------------------------------------------------- shared by more than one room
def shell(R, left, right, top, floor, walls, ceiling, tile=1.0, back=None):
    """Floor, ceiling, right-hand wall and the back wall around the shutter."""
    w, d = right - left, FRONT - BACK
    R.quad(floor, (left, BACK, 0), (right, BACK, 0), (right, FRONT, 0), (left, FRONT, 0), round(w / tile), round(d / tile))
    if ceiling:
        R.quad(ceiling, (left, FRONT, top), (right, FRONT, top), (right, BACK, top), (left, BACK, top), round(w / 1.6), round(d / 1.6))
    R.quad(walls, (right, BACK, 0), (right, FRONT, 0), (right, FRONT, top), (right, BACK, top), 8, 3)
    b = back or walls
    for x0, x1, z0, z1 in ((left, -DOOR, 0, top), (DOOR, right, 0, top), (-DOOR, DOOR, LINTEL, top)):
        if x1 - x0 > .05:
            R.quad(b, (x1, BACK, z0), (x0, BACK, z0), (x0, BACK, z1), (x1, BACK, z1), max(1, round((x1 - x0) / 1.1)), max(1, round((z1 - z0) / 1.1)))


def door_frame(R, m, stripe=None):
    for s in (-1, 1):
        R.box(m, (.26, .34, LINTEL + .1), (s * (DOOR + .06), BACK + .12, LINTEL / 2), r=.02)
        if stripe:
            for k in range(5):
                R.box(stripe, (.10, .02, .20), (s * (DOOR + .06), BACK + .295, .30 + k * .34), (0, .6, 0))
    R.box(m, (2 * DOOR + .5, .34, .24), (0, BACK + .12, LINTEL + .06), r=.02)


def drawers(R, body, handle, loc, w, h, d, rows=5, cols=1, yaw=0.0, top=None):
    """A tool chest; drawer fronts face its local +X."""
    q = Matrix.Rotation(yaw, 3, 'Z')
    c = Vector(loc)

    def b(m, size, p, r=.0):
        R.box(m, size, c + q @ Vector(p), (0, 0, yaw), r)
    b(body, (d, w, h - .10), (0, 0, .10 + (h - .10) / 2), .015)
    for i in range(cols):
        for j in range(rows):
            hh, ww = (h - .20) / rows, w / cols
            p = (d / 2 + .008, -w / 2 + (i + .5) * ww, .16 + (j + .5) * hh)
            b(body, (.022, ww - .025, hh - .018), p, .006)
            b(handle, (.030, ww * .62, .018), (p[0] + .012, p[1], p[2] + hh * .26), .005)
    if top:
        b(top, (d + .06, w + .06, .035), (0, 0, h + .015), .008)


def cans(R, ms, x0, x1, y, z, r=.055, h=.15, rows=2, axis='x'):
    n = int(abs(x1 - x0) / (r * 2.12))
    for j in range(rows):
        for i in range(n):
            a = x0 + (i + .5) * (x1 - x0) / n
            p = (a, y + j * r * 2.15, z) if axis == 'x' else (y + j * r * 2.15, a, z)
            R.rod(ms[(i * 7 + j * 3) % (len(ms) - 1)], (p[0], p[1], p[2] + .010), (p[0], p[1], p[2] + h - .010), r, 12)
            R.rod(ms[-1], p, (p[0], p[1], p[2] + h), r * .93, 12)


def gear(R, m, loc, r, thick, teeth, axis=(1, 0, 0), bore=None):
    prof = [(-thick / 2, r * .34), (-thick / 2, r * .90), (thick / 2, r * .90), (thick / 2, r * .34)]
    R.turn(m, prof, loc, axis, 28, True)
    ax = Vector(axis).normalized()
    u = ax.orthogonal().normalized()
    v = ax.cross(u)
    for i in range(teeth):
        a = i * 2 * pi / teeth
        d = u * cos(a) + v * sin(a)
        c = Vector(loc) + d * r * .95
        R.rod(m, c - ax * thick * .5, c + ax * thick * .5, r * 2.2 / teeth, 4)
    if bore:
        R.rod(bore, Vector(loc) - ax * thick * .9, Vector(loc) + ax * thick * .9, r * .30, 14)


def shade(R, shell_m, glow_m, loc, r=.30, drop=1.0, cord=None):
    """A factory pendant."""
    x, y, z = loc
    R.turn(shell_m, [(0, r), (.03, r * .99), (.15, r * .55), (.20, r * .22), (.30, r * .18), (.30, 0)], loc, n=24)
    R.turn(shell_m, [(.02, r * .97), (.14, r * .53)], loc, n=24)
    R.rod(glow_m, (x, y, z + .015), (x, y, z + .03), r * .80, 20)
    if cord:
        R.rod(cord, (x, y, z + .30), (x, y, z + .30 + drop), .012, 6)


def chain(R, m, a, b, r=.022):
    a, b = Vector(a), Vector(b)
    n = max(2, int((b - a).length / (r * 3.0)))
    d = (b - a).normalized()
    for i in range(n):
        c = a.lerp(b, (i + .5) / n)
        s = d.orthogonal().normalized()
        s = s if i % 2 else d.cross(s)
        R.tube(m, [c + d * r * 1.6, c + s * r, c - d * r * 1.6, c - s * r], r * .30, 5, True, 3)


# ---------------------------------------------------------------- 1. Cannery Loft
def plaza(R):
    """A brick cannery at sunset: arched windows, a V8 on the hoist, tins on every shelf."""
    br, brb = brick('Brick', '#8a3f2a', '#6d2e20', '#a08c78', 'x'), brick('BrickBack', '#7d3a28', '#5f2a1e', '#94806c', 'y')
    floor = concrete('Floor', '#6b645b', '#3f3a35', .36, 1.0, .22)
    iron = paint('Iron', '#27424a', '#7d746a', .7)
    oak = wood('Beam', '#6a4527', '#432a17', (1, .12, 1), .75)
    steel, brass, dark = metal('Steel'), metal('Brass', '#b88a3c', .28), plain('Soot', '#17130f', .8)
    red, green, cream = paint('Red', '#a3261b', '#b9a08c', .7), paint('Green', '#2f5a44', '#a59b86', .7), paint('Cream', '#d8c9a4', '#7d6a50', .5)
    cast = metal('Cast', '#4b4a48', .50)
    neon, bulb, amber = light('Neon', '#ff6a1f', 7, 3.4), light('Bulb', '#ffd9a0', 22, 3.6), light('Pilot', '#ffb040', 5, 2.4)
    top, left, right = 5.2, -7.0, 4.7
    shell(R, left, right, top, floor, brb, oak, back=brb)
    door_frame(R, iron, cream)
    # the window wall
    wins, w, sill, spring = (-8.55, -5.35, -2.15, 1.05), 1.12, .95, 3.05
    edges = [BACK] + [e for c in wins for e in (c - w, c + w)] + [FRONT]
    for a, b in zip(edges[::2], edges[1::2]):
        R.quad(br, (left, a, 0), (left, b, 0), (left, b, top), (left, a, top), max(1, round((b - a) / 1.1)), 5)
    sky = Mat('Sunset')
    ramp = sky.node('ValToRGB')
    sp = sky.node('SeparateXYZ')
    sky.wire(sky.pos.outputs['Position'], sp.inputs[0])
    sky.wire(sky.math('DIVIDE', sp.outputs[2], 5.0), ramp.inputs[0])
    for p, c in ((.10, '#ff7a2e'), (.32, '#ffa24a'), (.60, '#f3b58a'), (1.0, '#7f86a8')):
        e = ramp.color_ramp.elements.new(p)
        e.color = (*K.lin(c), 1)
    sky.set('#000000', 1, emit=ramp.outputs[0], power=1.15)
    R.quad(sky.m, (left - 2.6, BACK - 6, -1), (left - 2.6, FRONT, -1), (left - 2.6, FRONT, 6.5), (left - 2.6, BACK - 6, 6.5), 6, 4)
    for y, h, k in ((-9.6, 3.4, 0), (-6.4, 2.1, 1), (-4.0, 3.9, 0), (-1.0, 1.9, 1), (1.4, 2.8, 0)):       # the docks outside
        R.box(dark, (.1, 1.5, h), (left - 2.3, y, h / 2 - .2))
        if not k:
            R.rod(dark, (left - 2.2, y, h - .3), (left - 2.2, y + 1.7, h + 1.0), .055, 5)
            R.rod(dark, (left - 2.2, y + 1.7, h + 1.0), (left - 2.2, y + 1.7, h - .2), .015, 4)
    for c in wins:
        R.quad(br, (left, c - w, 0), (left, c + w, 0), (left, c + w, sill), (left, c - w, sill), 2, 1)
        R.box(cream, (.46, 2 * w + .2, .09), (left - .10, c, sill + .02), r=.02)
        N = 12
        arc = [(c + w * cos(pi - pi * i / N), spring + w * sin(pi * i / N)) for i in range(N + 1)]
        for (y0, z0), (y1, z1) in zip(arc, arc[1:]):
            R.quad(br, (left, y0, z0), (left, y1, z1), (left, y1, top), (left, y0, top))
            R.quad(br, (left - .36, y0, z0), (left - .36, y1, z1), (left, y1, z1), (left, y0, z0))
        for i in range(N):                                                    # a ring of bricks on edge
            a = pi * (i + .5) / N
            R.box(br, (.10, .24, .26), (left + .02, c - (w + .11) * cos(a), spring + (w + .11) * sin(a)), (a - pi / 2, 0, 0), .012)
        for s in (-1, 1):
            q = (left - .36, c + s * w, sill), (left, c + s * w, sill), (left, c + s * w, spring), (left - .36, c + s * w, spring)
            R.quad(br, *(q if s < 0 else q[::-1]), 1, 2)
        for i in range(1, 5):                                                 # iron glazing bars
            y = c - w + 2 * w * i / 5
            R.box(iron, (.05, .035, spring + sqrt(w * w - (y - c) ** 2) - sill), (left - .22, y, (sill + spring + sqrt(w * w - (y - c) ** 2)) / 2))
        for j in range(1, 7):
            z = sill + j * .52
            half = w if z < spring else sqrt(max(0, w * w - (z - spring) ** 2))
            if half > .15:
                R.box(iron, (.05, 2 * half, .035), (left - .22, c, z))
    # iron columns, beams and the hoist rail
    for y in (-7.6, -4.6, 2.9):
        x = -3.95
        for e in (-1, 1):
            R.box(iron, (.05, .30, top), (x + e * .14, y, top / 2), r=.008)
        R.box(iron, (.26, .045, top), (x, y, top / 2))
        R.box(iron, (.46, .46, .09), (x, y, .045), r=.015)
        for z in (.3, .5, 2.2, 2.4, 4.0, 4.2):
            for e in (-1, 1):
                for q in (-.09, .09):
                    R.ball(iron, (x + .168, y + q, z), .020, n=6, k=4)
        R.box(cream, (.34, .34, .16), (x, y, 1.12), r=.01)
        R.box(red, (.345, .345, .05), (x, y, 1.24), r=.01)
        R.box(oak, (right - left, .28, .36), ((left + right) / 2, y, top - .18), r=.02)
        R.tube(iron, [(x + .1, y, top - 1.0), (x + .5, y, top - .55), (x + 1.0, y, top - .38)], .035, 6, steps=4)
    R.box(iron, (.10, 14, .30), (-4.55, -3.0, top - .50), r=.01)
    R.box(iron, (.26, 14, .035), (-4.55, -3.0, top - .66))
    # the engine on the hoist
    ex, ey, ez = -4.55, -.70, 1.72
    R.box(red, (.30, .44, .26), (ex, ey, top - .84), r=.03)
    R.rod(steel, (ex, ey, top - 1.00), (ex, ey, top - 1.16), .05, 10)
    chain(R, steel, (ex, ey, top - 1.16), (ex, ey, ez + 1.02), .034)
    R.ring(steel, (ex, ey, ez + .96), .055, .016, (0, 1, 0), 14, 6)
    R.box(red, (.09, 1.05, .10), (ex, ey, ez + .84), r=.015)
    for s in (-1, 1):
        chain(R, steel, (ex, ey + s * .46, ez + .80), (ex, ey + s * .42, ez + .34), .022)
    tilt = (.10, .62, .42)
    q = Euler(tilt)

    def on(p):
        v = Vector(p)
        v.rotate(q)
        return Vector((ex, ey, ez)) + v
    part(R, 'Engine_3', (ex, ey, ez), tilt, 2.3, (0, -1.0, .67))
    R.box(cast, (.62, 1.30, .46), on((0, 0, -.24)), tilt, .06, 2)
    R.box(cast, (.40, 1.10, .26), on((0, 0, -.56)), tilt, .05, 2)
    for s in (-1, 1):
        R.box(cast, (.34, 1.20, .32), on((s * .36, 0, -.02)), (0, tilt[1] + s * .75, tilt[2]), .04)
        for k in range(4):                                                    # headers
            y = -.45 + k * .30
            R.tube(metal('Ti' + str(s) + str(k), ('#a58d6c', '#8f6a8a', '#5f7fb0', '#a58d6c')[k], .24), [on((s * .50, y, -.02)), on((s * .72, y - .05, -.10)), on((s * .74, y * .6 - .1, -.40)), on((s * .60, -.30, -.66))], .048, 8, steps=5)
        R.rod(steel, on((s * .60, -.22, -.66)), on((s * .60, -.86, -.70)), .075, 14)
    for k, r in ((0, .16), (1, .11)):
        R.rod(steel, on((0 if k == 0 else .22, .66, -.18 + k * .22)), on((0 if k == 0 else .22, .74, -.18 + k * .22)), r, 22)
    # bench under the windows, with a vice, a gearbox laid open and tins
    bx = left + .50
    drawers(R, green, brass, (bx, -4.9, 0), 6.2, .92, .74, 4, 6, 0, oak)
    for k, (y, r, t) in enumerate(((-6.6, .17, .07), (-6.45, .12, .06), (-6.30, .15, .07), (-6.14, .10, .07), (-5.98, .135, .07))):
        gear(R, (brass, steel)[k % 2], (bx + .06, y, 1.18), r, t, 18, (0, 1, 0))
    R.rod(steel, (bx + .06, -6.8, 1.18), (bx + .06, -5.8, 1.18), .035, 14)
    for y in (-6.8, -5.8):
        R.box(cast, (.16, .05, .26), (bx + .06, y, 1.06), r=.01)
    R.box(red, (.16, .30, .14), (bx + .12, -3.6, 1.04), r=.03)
    R.box(steel, (.15, .10, .13), (bx + .12, -3.40, 1.15), r=.015), R.box(steel, (.15, .07, .13), (bx + .12, -3.68, 1.15), r=.015)
    R.rod(steel, (bx + .12, -3.85, 1.12), (bx + .12, -4.05, 1.12), .016, 8), R.rod(steel, (bx - .02, -4.04, 1.12), (bx + .26, -4.04, 1.12), .012, 8)
    label = [plain('Tin' + str(i), c, .45, .2) for i, c in enumerate(('#b5301f', '#e0a52c', '#2f6f7e', '#e6dcc0', '#d0662a'))] + [steel]
    cans(R, label, -5.6, -4.2, bx - .20, .965, axis='y')
    # cans on shelves by the shutter, floor to neon
    for j in range(4):
        z = .35 + j * .62
        R.box(oak, (2.5, .42, .05), (-5.35, BACK + .24, z), r=.008)
        cans(R, label[j % 3:] + label[:j % 3] if j % 3 == 0 else label[:-1][::-1] + [steel], -6.5, -4.2, BACK + .15, z + .025, .075, .20)
    for x in (-6.6, -5.35, -4.1):
        R.box(iron, (.05, .44, 2.6), (x, BACK + .24, 1.3), r=.006)
    # pendants, neon, exhaust rack
    for y in (-8.6, -1.6, 1.6):
        shade(R, green, bulb, (-5.3, y, 3.35), .34, 1.6, dark)
    for x in (-3.0, 2.2):
        shade(R, green, bulb, (x, -5.2, 3.9), .34, 1.1, dark)
    R.text(neon, 'CANNERY LOFT', .56, (-3.15, BACK + .16, 4.42), (pi / 2, 0, pi), .02)
    R.box(dark, (5.4, .08, .82), (-3.15, BACK + .06, 4.42), r=.02)
    for k in range(4):                                                        # pipes along the back wall
        R.tube(steel if k % 2 else brass, [(-6.8, BACK + .5 + k * .10, 3.20 + k * .15), (-6.4, BACK + .5 + k * .10, 3.20 + k * .15), (-6.1 - k * .1, BACK + .5 + k * .10, 3.35 + k * .15), (-6.1 - k * .1, BACK + .5 + k * .10, top)], .042, 8, steps=4)
    # a red chest and a rack of finished exhausts in the middle distance
    drawers(R, red, steel, (-5.6, -3.35, 0), 1.9, 1.05, .62, 6, 2, .12, dark)
    for k in range(4):
        x, y = -5.55 + (k % 2) * .16, -4.05 + k * .46
        R.tube(metal('Pipe' + str(k), ('#9a8a74', '#70609a', '#4d76b4', '#a88446')[k], .22), [(x, y, 1.12), (x + .02, y, 1.55), (x + .10, y + .06, 1.90), (x + .05, y + .02, 2.25)], .055, 12, steps=5)
        R.rod(dark, (x + .05, y + .02, 2.245), (x + .05, y + .02, 2.256), .049, 12)
    # floor paint
    for x in (-3.3, 3.3):
        R.box(cream, (.10, 15, .004), (x, -2.6, .002))
    lamp('SUN', (-20, -9, 9), 7.5, '#ff9c55', (0, -.6, 0), soft=.012)
    lamp('AREA', (-.6, -1.0, 4.7), 640, '#ffe2c0', (-1.2, -2, 0), 4.0, 6.0)
    lamp('AREA', (4.2, 4.5, 3.4), 700, '#ffd2a6', (-4.5, -4, 1.2), 2.4)
    for y in (-8.6, -1.6, 1.6):
        lamp('SPOT', (-5.3, y, 3.36), 130, '#ffcf92', (-5.3, y, 0), angle=120, soft=.2)
    lamp('SPOT', (-2.0, 1.6, 3.9), 620, '#fff0da', (ex, ey, ez), angle=46, soft=.25)
    return dict(ambient='#5a4a42', level=1.3)


# ---------------------------------------------------------------- 2. Tidepool Pier
def beach(R):
    """A boathouse at night, lit by a sea tank the length of one wall."""
    deck = wood('Deck', '#5e4634', '#3a2a20', (1, .08, 1), .42, .55)
    board, teal = wood('Board', '#d5dcd4', '#a9b8b4', (1, .07, .8), .62), wood('TealBoard', '#1d6a6c', '#134a50', (1, .07, .8), .55)
    roof = wood('Roof', '#2f4a50', '#1f3439', (.08, 1, 1), .8)
    pile, rope = wood('Pile', '#6b5440', '#4a382a', (1, 1, .10), .85), wood('Rope', '#b89a68', '#8d7248', (1, 1, 6), .9, 0, 9)
    steel, brass, white = metal('Steel'), metal('Brass', '#c2954a', .24), paint('White', '#e4e6df', '#8f9d9c', .5)
    blue, black, coral = paint('Blue', '#0f55b5', '#c9d2d8', .4, .22), paint('Black', '#17191d', '#8b8f94', .5, .3), paint('Coral', '#e2604f', '#e8d8cc', .5)
    letter = plain('Letter', '#eef0ea', .5)
    aqua, pink, lantern = light('Aqua', '#37f5e0', 7, 3.2), light('Pink', '#ff4f8f', 7, 3.2), light('Lantern', '#ffc877', 20, 3.2)
    top, left, right = 5.0, -7.0, 4.7
    # deck boards run toward the shutter, each its own tone
    n = 46
    for i in range(n):
        x0, x1 = left + (right - left) * i / n, left + (right - left) * (i + 1) / n - .010
        y = BACK - (i * 1.37) % 2.6
        while y < FRONT:
            y1 = min(FRONT, y + 2.6)
            R.put(deck, [(x0, max(BACK, y), 0), (x1, max(BACK, y), 0), (x1, y1 - .008, 0), (x0, y1 - .008, 0)], [(0, 1, 2, 3)])
            y = y1
    R.quad(plain('Gap', '#07090a', 1), (left, BACK, -.03), (right, BACK, -.03), (right, FRONT, -.03), (left, FRONT, -.03), 4, 4)

    def boards(a, b, z0, z1, h=.21):
        """Lapped boards along a -> b."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        nrm = Vector((0, 0, 1)).cross(d) * -1
        k, L = 0, (b - a).length
        z = z0
        while z < z1 - .02:
            u = -((k * .83) % 2.2)
            while u < L:
                p, q = a + d * max(0, u), a + d * min(L, u + 2.19)
                m = teal if z < 1.05 else board
                t = min(z1, z + h)
                R.put(m, [p + nrm * .030 + Vector((0, 0, z)), q + nrm * .030 + Vector((0, 0, z)), q + Vector((0, 0, t)), p + Vector((0, 0, t))], [(0, 1, 2, 3)])
                R.put(m, [p + Vector((0, 0, z)), q + Vector((0, 0, z)), q + nrm * .030 + Vector((0, 0, z)), p + nrm * .030 + Vector((0, 0, z))], [(0, 1, 2, 3)])
                u += 2.2
            z += h
            k += 1
    boards((-DOOR, BACK, 0), (left, BACK, 0), 0, top)
    boards((DOOR, BACK, 0), (-DOOR, BACK, 0), LINTEL, top)
    boards((right, BACK, 0), (DOOR, BACK, 0), 0, top)
    boards((right, FRONT, 0), (right, BACK, 0), 0, top)
    R.quad(roof, (left, FRONT, top), (right, FRONT, top), (right, BACK, top), (left, BACK, top), 40, 3)
    for y in (-9.0, -6.2, -3.4, -.6, 2.2):
        R.box(pile, (right - left, .20, .30), ((left + right) / 2, y, top - .16), r=.03)
    door_frame(R, white, coral)
    # the tank
    ty0, ty1, z0, z1, gx, back = -7.9, 1.9, .82, 3.75, -6.1, -8.9
    water = Mat('Water')
    sp, ramp = water.node('SeparateXYZ'), water.node('ValToRGB')
    water.wire(water.pos.outputs['Position'], sp.inputs[0])
    water.wire(water.math('DIVIDE', water.math('SUBTRACT', sp.outputs[2], z0), z1 - z0), ramp.inputs[0])
    for p, c in ((0, '#04303c'), (.45, '#0a7486'), (.85, '#25bdbd'), (1, '#8af7e4')):
        ramp.color_ramp.elements.new(p).color = (*K.lin(c), 1)
    shaft = water.noise(1.0, 2, .5, (0, 2.2, .10), .40, .72)
    water.set('#000000', 1, emit=water.mix(water.math('MULTIPLY', shaft, .55), ramp.outputs[0], '#b8fff0'), power=.52)
    R.quad(water.m, (back, ty0, z0), (back, ty1, z0), (back, ty1, z1), (back, ty0, z1), 6, 3)
    R.quad(water.m, (gx - .1, ty0, z0), (back, ty0, z0), (back, ty0, z1), (gx - .1, ty0, z1), 2, 3)
    sand, rock = concrete('Sand', '#b9a67c', '#8f7d58', .9, 2.0), concrete('Reef', '#4d5c5e', '#2b3a40', .85, 2.4)
    R.sheet(sand, lambda u, v: (back + (gx - back) * u, ty0 + (ty1 - ty0) * v, z0 + .16 + .14 * noise.noise((u * 3, v * 7, 0))), 8, 26)
    rnd = random.Random(4)
    for k in range(13):
        y, x, r = ty0 + .5 + k * .74, rnd.uniform(back + .7, gx - .7), rnd.uniform(.28, .62)
        R.sheet(rock, lambda u, v, y=y, x=x, r=r, k=k: Vector((x, y, z0 + .10)) + Vector((sin(pi * v) * cos(2 * pi * u), sin(pi * v) * sin(2 * pi * u), -cos(pi * v))) * r * (1 + .5 * noise.noise((k * 3 + 1.4 * sin(pi * v) * cos(2 * pi * u), 1.4 * sin(pi * v) * sin(2 * pi * u), 1.4 * cos(pi * v)))), 14, 9)
        c = paint('Coral%d' % k, ('#ff6f59', '#ffb13d', '#e85a9c', '#c96bff', '#ff8f6b')[k % 5], '#ffe3c9', .7, .6)
        for j in range(5):                                                    # branching coral
            a = rnd.uniform(0, 6.28)
            p0 = Vector((x, y, z0 + r * .8))
            p1 = p0 + Vector((cos(a) * .16, sin(a) * .16, rnd.uniform(.16, .34)))
            p2 = p1 + Vector((cos(a + .5) * .14, sin(a + .5) * .14, rnd.uniform(.12, .26)))
            R.tube(c, [p0, p1, p2], .034, 6, steps=3, fn=lambda t: 1.25 - .55 * t)
            R.tube(c, [p1, p1 + Vector((-sin(a) * .13, cos(a) * .13, .17))], .026, 6, fn=lambda t: 1.1 - .5 * t)
    kelp = paint('Kelp', '#3c8a3a', '#a4c85a', .4, .5)
    for k in range(17):
        y, x, h, ph = ty0 + .3 + k * .58, rnd.uniform(back + .4, gx - .5), rnd.uniform(1.2, 2.5), rnd.uniform(0, 6)
        R.sheet(kelp, lambda u, v, y=y, x=x, h=h, ph=ph: (x + .10 * sin(v * 5 + ph), y + (u - .5) * .11 * (1 - v ** 3) + .16 * sin(v * 4 + ph) * v, z0 + .1 + h * v), 1, 12)
    for k in range(15):                                                       # fish
        y, x, z, r = rnd.uniform(ty0 + .8, ty1 - .8), rnd.uniform(gx - 1.6, gx - .35), rnd.uniform(z0 + .9, z1 - .4), rnd.uniform(.09, .17)
        f = paint('Fish%d' % (k % 4), ('#ff7a1c', '#ffd23e', '#f2f4ee', '#ff5470')[k % 4], '#ffffff', .3, .3)
        s = rnd.choice((-1, 1))
        R.ball(f, (x, y, z), r, (.42, 1.15, .72), 12, 8)
        R.put(f, [(x, y + s * r * 1.0, z), (x, y + s * r * 1.75, z + r * .62), (x, y + s * r * 1.5, z), (x, y + s * r * 1.75, z - r * .62)], [(0, 1, 2, 3), (3, 2, 1, 0)])
        for e in (-1, 1):
            R.ball(black, (x + e * r * .34, y - s * r * .75, z + r * .16), r * .12, n=6, k=4)
    # its frame: painted iron, brass bolts, roped piles
    for z, h in ((z0 / 2, z0 + .10), (z1 + (top - z1) / 2, top - z1 + .06)):
        R.box(teal if z < 1 else white, (.34, ty1 - ty0 + .4, h), (gx, (ty0 + ty1) / 2, z), r=.03)
    for z in (z0 + .06, z1 - .04):
        R.box(brass, (.40, ty1 - ty0 + .4, .07), (gx, (ty0 + ty1) / 2, z), r=.015)
    for k in range(5):
        y = ty0 + (ty1 - ty0) * k / 4
        R.rod(pile, (gx + .10, y, 0), (gx + .10, y, top), .17, 14)
        for j in range(7):
            R.ring(rope, (gx + .10, y, 1.02 + j * .052), .180, .028, n=16, k=6)
            R.ring(rope, (gx + .10, y, 3.30 + j * .052), .180, .028, n=16, k=6)
        for z in (z0 + .06, z1 - .04):
            R.ball(brass, (gx + .22, y + .30, z), .035, n=8, k=5), R.ball(brass, (gx + .22, y - .30, z), .035, n=8, k=5)
    # the nitro rack: dive bottles on a steel stand
    rx, ry = -4.35, -.75
    for s in (-1, 1):
        for d in (-1, 1):
            R.rod(steel, (rx + s * .32, ry + d * .92, 0), (rx + s * .32, ry + d * .92, 1.55), .028, 10)
        for z in (.12, .82, 1.50):
            R.rod(steel, (rx + s * .32, ry - .92, z), (rx + s * .32, ry + .92, z), .022, 10)
    for d in (-1, 1):
        for z in (.12, .82, 1.50):
            R.rod(steel, (rx - .32, ry + d * .92, z), (rx + .32, ry + d * .92, z), .022, 10)
    R.box(black, (.70, 1.90, .05), (rx, ry, .12), r=.01)
    for k in range(5):
        for j in range(2):
            c = Vector((rx - .15 + j * .31, ry - .72 + k * .36, .15))
            body = (blue, blue, black, blue, coral)[(k + j) % 5]
            R.turn(body, [(0, .10), (.02, .140), (.06, .150), (1.02, .150), (1.14, .128), (1.23, .075), (1.27, .050), (1.33, .050)], c, n=18)
            R.turn(letter, [(.42, .1515), (.74, .1515)], c, n=18)
            R.rod(brass, c + Vector((0, 0, 1.30)), c + Vector((0, 0, 1.42)), .034, 10)
            R.ring(coral, c + Vector((0, 0, 1.45)), .050, .013, n=12, k=6)
            R.rod(letter, c + Vector((.045, .02, 1.36)), c + Vector((.075, .03, 1.37)), .036, 14)
    part(R, 'Turbo_3', (rx + .02, ry + .06, 1.72), (0, 0, -.55), 1.45, (.375, -.90, .74))
    R.box(steel, (.72, 1.0, .035), (rx, ry + .06, 1.585), r=.01)
    # surfboards, a lifebelt and buoys by the shutter
    for k, m in enumerate((coral, white, blue, teal)):
        x = -6.55 + k * .62
        c = Vector((x, BACK + .34, 1.42))
        R.ball(m, c, 1.0, (.26, .035, 1.30), 14, 14, (.10, (k % 2 - .5) * .10, 0))
        R.box(letter, (.035, .01, 2.15), c + Vector((0, .055, 0)), (.10, (k % 2 - .5) * .10, 0))
    c = (-4.55, BACK + .16, 3.55)
    R.ring(letter, c, .36, .095, (0, 1, 0), 30, 10)
    for k in range(4):
        a = k * pi / 2 + .4
        R.ring(coral, Vector(c) + Vector((cos(a) * .36, 0, sin(a) * .36)), .100, .022, (-sin(a), 0, cos(a)), 14, 5)
    for x, y, z, r in ((-5.0, -5.8, 3.15, .20), (-4.7, -6.3, 2.75, .15), (-5.15, -3.4, 3.35, .16), (-3.9, -8.3, 3.2, .19), (-3.55, -7.9, 2.8, .13)):
        R.rod(rope, (x, y, z + r), (x, y, top - .1), .012, 5)
        R.ball(lantern, (x, y, z), r * .72, n=14, k=10)
        for k in range(6):                                                    # a net around each glass float
            a = k * pi / 6
            R.ring(rope, (x, y, z), r * .98, .0085, (cos(a), sin(a), 0), 18, 4)
        R.ring(rope, (x, y, z), r, .0085, n=18, k=4)
    # a rowing boat slung from the beams
    hull = lambda u, v: (-3.9 + .52 * sin(pi * min(1, .10 + u * .95)) ** .6 * cos(pi * v), -6.9 + 3.3 * u, 4.35 - .42 * sin(pi * v) ** .8 * sin(pi * min(1, .15 + u * .8)) ** .4 + .16 * (2 * u - 1) ** 2)
    R.sheet(white, hull, 16, 10)
    R.tube(coral, [hull(i / 14, 0) for i in range(15)] + [hull(i / 14, 1) for i in range(14, -1, -1)], .030, 6, True)
    R.text(aqua, 'TIDEPOOL', .62, (-2.35, BACK + .20, 4.45), (pi / 2, 0, pi), .02)
    R.text(pink, 'PIER', .40, (-2.35, BACK + .20, 3.98), (pi / 2, 0, pi), .02)
    R.tube(aqua, [(-.4 - i * .16, BACK + .18, 3.80 + .05 * sin(i * 1.55)) for i in range(26)], .017, 6, steps=2)
    R.box(black, (4.4, .06, 1.25), (-2.35, BACK + .08, 4.28), r=.03)
    lamp('AREA', (gx - 1.3, (ty0 + ty1) / 2, z1 - .05), 520, '#8dfff0', (gx - 1.3, (ty0 + ty1) / 2, 0), 1.8, 9.5)
    lamp('AREA', (gx + .25, (ty0 + ty1) / 2, 2.3), 340, '#27d8cf', (1, (ty0 + ty1) / 2, .6), 2.6, 9.0)
    K.ripples(lamp('SPOT', (-5.4, -1.2, 4.5), 900, '#8dfff0', (.6, -.6, 0), angle=100, soft=.02), 5.5)
    K.ripples(lamp('SPOT', (-5.2, -5.6, 4.5), 800, '#8dfff0', (-1.4, -9.5, 1.0), angle=95, soft=.02), 5.5)
    lamp('AREA', (4.0, 4.6, 3.6), 260, '#ffc6a2', (-4.4, -3, 1.0), 2.4)
    lamp('AREA', (-.4, -.6, 4.7), 230, '#d6f4ff', (-.6, -1, 0), 3.2, 5.0)
    lamp('SPOT', (-2.0, 1.8, 3.9), 520, '#fff2dd', (rx, ry, 1.0), angle=44, soft=.25)
    return dict(ambient='#1b3a44', level=.8)


# ---------------------------------------------------------------- 3. Cider Barn
def orchard(R):
    """A timber barn in the late afternoon: cider vats, a copper still, springs hung up like hams."""
    old, red = wood('Old', '#8a6a4a', '#5b432d', (1, 1, .07), .8), wood('RedBoard', '#7e2f22', '#571f18', (1, 1, .07), .75)
    floorb, beam = wood('FloorB', '#7d6146', '#4f3b29', (1, .07, 1), .68), wood('Post', '#6e4f33', '#4a3421', (1, 1, .10), .8)
    oak, dark = wood('Stave', '#9a6a3a', '#6e4826', (.10, 1, 1), .55, .15), plain('Soot', '#1a130d', .9)
    iron, copper, brass = metal('Iron', '#4a4744', .55), metal('Copper', '#c9713a', .20), metal('Brass', '#c2954a', .24)
    straw = wood('Straw', '#d8b45c', '#a9843a', (1, 1, 1), .95, 0, 22)
    apple, green, leafm = plain('Apple', '#c02318', .28, 0, .6), plain('AppleG', '#8fb52c', .3, 0, .6), plain('LeafG', '#3f7a2c', .6)
    cream, rubber = paint('CreamP', '#e9dcb8', '#7d5f3d', .8, .6), plain('Rubber', '#1b1b1d', .85)
    bulb, amber = light('Bulb', '#ffcf86', 26, 3.4), light('Marquee', '#ffae42', 10, 3.0)
    top, left, right = 5.4, -7.0, 4.7
    n = 34
    for i in range(n):                                                        # floorboards
        x0, x1 = left + (right - left) * i / n, left + (right - left) * (i + 1) / n - .014
        y = BACK - (i * 1.9) % 3.1
        while y < FRONT:
            R.put(floorb, [(x0, max(BACK, y), 0), (x1, max(BACK, y), 0), (x1, min(FRONT, y + 3.09), 0), (x0, min(FRONT, y + 3.09), 0)], [(0, 1, 2, 3)])
            y += 3.1
    R.quad(dark, (left, BACK, -.03), (right, BACK, -.03), (right, FRONT, -.03), (left, FRONT, -.03), 4, 4)

    def siding(a, b, z0, z1, m, w=.235, gap=.022):
        a, b = Vector(a), Vector(b)
        d, L = (b - a).normalized(), (b - a).length
        k = 0
        while k * w < L:
            p, q = a + d * k * w, a + d * min(L, (k + 1) * w - gap)
            for h0, h1 in ((z0, (z0 + z1) / 2), ((z0 + z1) / 2, z1)):
                R.put(m, [p + Vector((0, 0, h0)), q + Vector((0, 0, h0)), q + Vector((0, 0, h1)), p + Vector((0, 0, h1))], [(0, 1, 2, 3), (3, 2, 1, 0)])
            k += 1
    siding((left, BACK, 0), (left, FRONT, 0), 0, top, old)
    siding((left, BACK, 0), (-DOOR, BACK, 0), 0, top, red, .26, .012), siding((-DOOR, BACK, 0), (DOOR, BACK, 0), LINTEL, top, red, .26, .012), siding((DOOR, BACK, 0), (right, BACK, 0), 0, top, red, .26, .012)
    siding((right, BACK, 0), (right, FRONT, 0), 0, top, old, .30, .006)
    R.quad(old, (left, FRONT, top), (right, FRONT, top), (right, BACK, top), (left, BACK, top), 5, 34)
    glowsky = Mat('Outside').set('#000000', 1, emit='#ffb765', power=2.2)
    R.quad(glowsky, (left - .6, BACK - 1, 0), (left - .6, FRONT, 0), (left - .6, FRONT, top), (left - .6, BACK - 1, top), 6, 2)
    door_frame(R, beam, cream)
    # posts, braces and the hay loft
    for y in (-9.6, -6.6, -3.6, 2.6):
        R.box(beam, (.26, .26, top), (-4.7, y, top / 2), r=.025)
        R.box(beam, (right - left, .24, .30), ((left + right) / 2, y, top - .16), r=.025)
        for s in (-1, 1):
            R.box(beam, (.14, .16, 1.25), (-4.7, y + s * .44, 2.72), (s * -.80, 0, 0), r=.015)
        R.box(beam, (1.35, .16, .14), (-4.20, y, top - .75), (0, -.80, 0), r=.015)
        for z in (3.18, top - .34):
            for e in (-.05, .05):
                R.rod(iron, (-4.56, y + e, z), (-4.535, y + e, z), .018, 6)
    R.box(beam, (.24, 14.5, .24), (-4.7, -3.0, 3.10), r=.02)
    for k in range(24):
        R.box(old, (2.35, .55, .05), (-5.85, -9.9 + k * .58, 3.26), (0, 0, .01 * sin(k * 7)), .006)
    for k in range(10):
        R.box(beam, (2.3, .10, .17), (-5.85, -9.6 + k * 1.35, 3.14), r=.01)
    rnd = random.Random(9)
    for k in range(7):                                                        # bales
        y, z = -9.0 + k * 1.22 - (k > 4) * .1, 3.29 + .24 + (k % 3 == 1) * .47
        for zz in ([3.53] if k % 3 != 1 else [3.53, 4.0]):
            R.box(straw, (.62, 1.02, .46), (-5.35 + rnd.uniform(-.08, .08), y, zz), (0, 0, rnd.uniform(-.08, .08)), .06, 1)
            for e in (-.26, .26):
                R.box(dark, (.635, .014, .475), (-5.35, y + e, zz), r=.06)
    for k in range(230):                                                      # loose straw
        a, x, y = rnd.uniform(0, 3.14), rnd.uniform(left, -2.2) if k % 4 else rnd.uniform(-2, 4), rnd.uniform(-10, 1.5)
        L = rnd.uniform(.05, .13)
        R.put(straw, [(x - cos(a) * L, y - sin(a) * L, .006), (x + sin(a) * .006, y - cos(a) * .006, .006), (x + cos(a) * L, y + sin(a) * L, .010), (x - sin(a) * .006, y + cos(a) * .006, .007)], [(0, 1, 2, 3)])
    for s in (-.24, .24):                                                     # ladder
        R.rod(beam, (-3.95, -5.1 + s, 0), (-4.55, -5.1 + s, 3.75), .036, 8)
    for k in range(9):
        t = (k + .8) / 9.6
        R.rod(beam, (-3.95 - .60 * t, -5.36, 3.75 * t), (-3.95 - .60 * t, -4.84, 3.75 * t), .024, 8)

    def barrel(c, r, L, axis, m=oak, hoops=(.06, .22, .78, .94), n=30):
        prof = [(-L / 2 + .03, 0), (-L / 2 + .03, r * .80), (-L / 2, r * .80), (-L / 2, r * .86)] + [(L * (t / 10 - .5), r * (.86 + .14 * sin(pi * t / 10))) for t in range(1, 10)] + [(L / 2, r * .86), (L / 2, r * .80), (L / 2 - .03, r * .80), (L / 2 - .03, 0)]
        ax = Vector(axis).normalized()
        u = ax.orthogonal().normalized()
        v = ax.cross(u)
        c = Vector(c)
        for i in range(n):                                                    # stave by stave, so each has its own tone
            a0, a1 = 2 * pi * i / n, 2 * pi * (i + .97) / n
            pts = [c + ax * h + (u * cos(a) + v * sin(a)) * q for h, q in prof[3:-3] for a in (a0, a1)]
            R.put(m, pts, [(k, k + 1, k + 3, k + 2) for k in range(0, len(pts) - 2, 2)], True)
        for e in (0, -1):                                                     # heads
            hh = prof[1][0] if e == 0 else prof[-2][0]
            sg = -1 if e == 0 else 1
            for i in range(8):
                w = r * .80
                a, b = -w + 2 * w * i / 8, -w + 2 * w * (i + .96) / 8
                ya, yb = sqrt(max(0, w * w - a * a)), sqrt(max(0, w * w - b * b))
                q = [c + ax * hh + u * a - v * ya, c + ax * hh + u * b - v * yb, c + ax * hh + u * b + v * yb, c + ax * hh + u * a + v * ya]
                R.put(m, q, [(0, 1, 2, 3) if sg > 0 else (3, 2, 1, 0)])
            R.turn(m, [(hh, r * .80), (hh + sg * .035, r * .80), (hh + sg * .035, r * .87)], c, axis, n)
        for t in hoops:
            q = r * (.86 + .14 * sin(pi * t)) + .008
            R.turn(iron, [(L * (t - .5) - .035, q), (L * (t - .5) + .035, q)], c, axis, 30)
    for k, y in enumerate((-4.35, -7.05)):                                    # the vats
        barrel((-5.95, y, 1.42), 1.14, 1.9, (1, 0, 0))
        for d in (-.62, .62):
            R.box(beam, (.20, 2.1, .34), (-5.95 + d, y, .20), r=.02)
            for s in (-1, 1):
                R.box(beam, (.20, .30, .50), (-5.95 + d, y + s * .86, .48), (s * -.5, 0, 0), .02)
        R.rod(brass, (-4.98, y, .78), (-4.74, y, .78), .036, 12), R.rod(brass, (-4.80, y, .78), (-4.80, y, .62), .026, 10), R.rod(brass, (-4.86, y - .07, .87), (-4.86, y + .07, .87), .016, 8)
        R.text(cream, ('OLD PIPPIN', 'WINDFALL')[k], .25, (-4.985, y, 1.68), (pi / 2, 0, pi / 2))
    # copper still in the corner
    c = Vector((-3.95, -9.35, 0))
    R.rod(brick('Hearth', '#8a4a34', '#6a3526', '#a59580', 'y'), c, c + Vector((0, 0, .55)), .62, 22)
    R.turn(copper, [(.55, .50), (.62, .60), (.95, .66), (1.25, .60), (1.45, .42), (1.55, .26), (1.75, .22), (1.95, .30), (2.15, .28), (2.30, .13), (2.36, .09)], c, n=34)
    for z, r in ((.64, .615), (1.48, .385), (1.76, .235)):
        R.ring(brass, c + Vector((0, 0, z)), r, .022, n=30, k=6)
    R.tube(copper, [c + Vector((0, 0, 2.32)), c + Vector((-.05, 0, 2.62)), c + Vector((-.45, 0, 2.78)), c + Vector((-1.1, 0, 2.45)), c + Vector((-1.55, 0, 1.75)), c + Vector((-1.6, 0, 1.45))], .085, 12, steps=6, fn=lambda t: 1.1 - .5 * t)
    barrel(c + Vector((-1.62, .05, .72)), .46, 1.35, (0, 0, 1))
    # hero: three spring sets on butcher's hooks over a barrel top
    hx, hy = -4.3, -.75
    R.box(beam, (.20, 2.8, .22), (hx, hy, 3.06), r=.02)
    for s in (-1.25, 1.25):
        R.box(beam, (.18, .18, 3.0), (hx - .05, hy + s, 1.5), r=.02)
        R.box(beam, (.12, .12, .80), (hx - .02, hy + s * .76, 2.72), (s / 1.25 * .8, 0, 0), .012)
    for k in range(3):
        y = hy - .74 + k * .74
        R.tube(iron, [(hx, y, 2.98), (hx, y, 2.80), (hx + .07, y, 2.72), (hx, y, 2.64), (hx - .06, y, 2.70)], .014, 7, steps=5)
        part(R, 'Coil_%d' % (k + 1), (hx, y, 1.94), (0, 0, .9), 3.1, (-.165, 0, .085))
    barrel((hx, hy, .46), .50, .92, (0, 0, 1))
    part(R, 'Rim_1', (hx, hy, 1.06), (0, -pi / 2, .4), 1.05)
    # tyres, crates of apples, a wagon wheel
    for x, y, m in ((-5.75, -1.9, 4), (-5.35, .75, 3)):
        for k in range(m):
            R.turn(rubber, [(-.10, .22), (-.12, .30), (-.10, .37), (-.05, .395), (.05, .395), (.10, .37), (.12, .30), (.10, .22)], (x + .02 * sin(k * 5), y + .02 * cos(k * 5), .125 + k * .245), n=28, closed=True)
    for x, y, z, a in ((-3.55, -2.35, 0, .3), (-3.6, -3.0, 0, -.1), (-3.55, -2.65, .37, .1)):
        for s in (-1, 1):
            for j in range(3):
                q = Matrix.Rotation(a, 3, 'Z')
                R.box(old, (.52, .018, .095), Vector((x, y, z + .06 + j * .115)) + q @ Vector((0, s * .20, 0)), (0, 0, a), .004)
                R.box(old, (.018, .40, .095), Vector((x, y, z + .06 + j * .115)) + q @ Vector((s * .26, 0, 0)), (0, 0, a), .004)
        for k in range(22):
            q = Matrix.Rotation(a, 3, 'Z') @ Vector((-.20 + (k % 6) * .08, -.14 + (k // 6) * .09, 0))
            R.ball((apple, apple, green)[k % 3], Vector((x, y, z + .33 + .03 * sin(k * 3))) + q, .047, (1, 1, .9), 10, 7)
    w = Vector((-5.9, BACK + .12, 2.75))
    R.ring(beam, w, .68, .055, (0, 1, 0), 32, 6), R.ring(iron, w, .735, .018, (0, 1, 0), 32, 5)
    R.rod(beam, w - Vector((0, .06, 0)), w + Vector((0, .12, 0)), .12, 16)
    for k in range(10):
        a = k * pi / 5
        R.rod(beam, w + Vector((cos(a) * .10, 0, sin(a) * .10)), w + Vector((cos(a) * .66, 0, sin(a) * .66)), .024, 7)
    # the sign, ringed with bulbs, and a string of lights
    R.box(red, (4.3, .08, .86), (-2.25, BACK + .10, 4.42), r=.02)
    R.text(cream, 'CIDER BARN', .52, (-2.25, BACK + .16, 4.42), (pi / 2, 0, pi), .012)
    for k in range(15):
        for z in (4.03, 4.81):
            R.ball(amber, (-.16 - k * .299, BACK + .17, z), .035, n=8, k=6)
    for k in range(3):
        y0 = -9.0 + k * 3.3
        for j in range(11):
            t = (j + .5) / 11
            x, z = -4.6 + 8.6 * t, 4.35 - 1.6 * t * (1 - t)
            R.ball(bulb, (x, y0 + 1.2 * t, z - .10), .050, (1, 1, 1.25), 10, 8)
            R.rod(dark, (x, y0 + 1.2 * t, z - .05), (x, y0 + 1.2 * t, z), .022, 6)
        R.tube(dark, [(-4.6 + 8.6 * t / 12, y0 + 1.2 * t / 12, 4.35 - 1.6 * (t / 12) * (1 - t / 12)) for t in range(13)], .009, 5)
    lamp('SUN', (-14, -5, 7.0), 13, '#ffb468', (0, -1, 0), soft=.008)
    lamp('AREA', (-.4, -1.0, 4.9), 620, '#ffdcae', (-1.0, -2, 0), 4.0, 6.0)
    lamp('AREA', (4.1, 4.6, 3.4), 680, '#ffcf98', (-4.5, -4, 1.4), 2.4)
    lamp('SPOT', (-2.0, 1.8, 3.9), 560, '#fff0d6', (hx, hy, 1.7), angle=46, soft=.25)
    lamp('SPOT', (-2.6, -6.6, 3.8), 520, '#ffd9a4', (-4.4, -9.4, 1.2), angle=62, soft=.2)
    lamp('AREA', (-2.25, -8.7, 3.9), 95, '#ffe0ae', (-2.25, BACK, 4.45), 3.6, .5)
    return dict(ambient='#5e4a34', level=1.1)


# ---------------------------------------------------------------- 4. Slate Hollow
def cliff(R):
    """An old slate working: crystals, a still pool, and a brake disc hung in a ring of light."""
    stone = Mat('Slate')
    big, fine = stone.noise(.7, 8, .62), stone.noise(5, 8, .65, (1, 1, 2.8))
    sp = stone.node('SeparateXYZ')
    stone.wire(stone.pos.outputs['Position'], sp.inputs[0])
    beds = stone.noise(2.6, 5, .6, (.25, .25, 3.2), .38, .62)
    col = stone.mix(beds, '#66707c', '#343b45')
    col = stone.mix(stone.math('MULTIPLY', big, .5), col, '#6b6259')
    col = stone.mix(stone.math('MULTIPLY', fine, .45), col, '#171a1f')
    stone.set(col, stone.math('SUBTRACT', .72, stone.math('MULTIPLY', big, .38)), 0, fine, .03, .8)
    rockm = stone.m
    ground = concrete('Ground', '#4b4c4e', '#2b2d31', .42, 1.4, .30)
    timber, iron = wood('Prop', '#6a5139', '#453222', (1, 1, .1), .85), paint('IronP', '#3a4146', '#8a6a4c', .9, .5, .4)
    steel, rust, yellow = metal('Steel'), metal('Rust', '#6e4630', .7), paint('Yellow', '#d9a21e', '#4c4335', .8)
    ice, violet = light('Ice', '#45c4f5', 5, 1.5), light('Violet', '#8a58ff', 5, 1.5)
    halo, cage, neon = light('Halo', '#ffb45a', 12, 3.4), light('Cage', '#ffd08a', 24, 3.4), light('Neon', '#7fe3ff', 7, 3.2)
    top, left, right = 5.0, -7.2, 4.7
    R.quad(ground, (left - .6, BACK, 0), (right + .4, BACK, 0), (right + .4, FRONT, 0), (left - .6, FRONT, 0), 13, 18, hole=lambda c: c.x < -4.75 and -8.9 < c.y < -3.2)

    def crag(p, f=.55, amp=.55):
        q = Vector(p) * f
        return noise.fractal(q, .9, 2.1, 5) * amp + abs(noise.noise(q * 2.3)) * amp * .35

    def wall(u, v):
        """The cave's section, floor to floor, run back along the working."""
        y = BACK - .3 + (FRONT + .6 - BACK) * u
        a = pi * v
        cx, w = (left + right) / 2, (right - left) / 2
        sq = lambda t: copysign_pow(t, .55)
        p = Vector((cx + sq(cos(a)) * w, y, sq(sin(a)) * top))
        n = Vector((-cos(a), 0, -sin(a)))
        return p + n * (crag((p.x, y, p.z)) + .12) * min(1, .35 + 2 * sin(a))
    copysign_pow = lambda t, e: (abs(t) ** e) * (1 if t >= 0 else -1)
    for i in range(6):                                                        # in six lengths, so texture space goes where it's seen
        for j in range(5):
            R.sheet(rockm, lambda u, v, i=i, j=j: wall((i + u) / 6, (j + v) / 5), 13, 13)
    R.sheet(rockm, lambda u, v: Vector((-DOOR - .2 - (left + DOOR) * -1 * u if False else -DOOR - .1 - (-DOOR - left + .6) * u, BACK + .1 + .55 * crag((u * 5, 3, v * 5), .8, .8), top * 1.1 * v)), 16, 22)
    R.sheet(rockm, lambda u, v: Vector((right + .4 - (right + .5 - DOOR) * u, BACK + .1 + .3 * crag((u * 5, 9, v * 5), .8, .8), top * 1.1 * v)), 6, 16)
    R.sheet(rockm, lambda u, v: Vector((DOOR + .2 - (2 * DOOR + .4) * u, BACK + .1 + .4 * crag((u * 7, 5, v * 2), .8, .8), LINTEL + .1 + (top * 1.1 - LINTEL) * v)), 22, 8)
    # the shutter's timbering
    for s in (-1, 1):
        R.box(timber, (.36, .42, LINTEL + .2), (s * (DOOR + .10), BACK + .30, LINTEL / 2), r=.04)
        R.box(iron, (.40, .46, .10), (s * (DOOR + .10), BACK + .30, 1.0), r=.01), R.box(iron, (.40, .46, .10), (s * (DOOR + .10), BACK + .30, 2.8), r=.01)
    R.box(timber, (2 * DOOR + 1.1, .46, .38), (0, BACK + .30, LINTEL + .16), r=.04)
    rnd = random.Random(12)

    def crystals(c, n, h, m, lean=(0, 0, 1), spread=.5):
        body = Mat('Crystal' + m.name + str(round(c[0] * 100)) + str(round(c[1] * 100)))
        body.set('#8fd8ef' if m is ice else '#b69bff', .12, 0, emit=m['tint'], power=.30, coat=.8)
        for k in range(n):
            a, t = rnd.uniform(0, 6.28), rnd.uniform(0, 1) ** .6
            d = (Vector(lean).normalized() + Vector((cos(a), sin(a), rnd.uniform(-.3, .3))) * spread * t).normalized()
            L, r = h * rnd.uniform(.35, 1.0) * (1.15 - .5 * t), h * rnd.uniform(.07, .13)
            p = Vector(c) + Vector((cos(a), sin(a), 0)) * t * h * .42
            use = m if k % 5 == 0 else body.m
            R.rod(use, p - d * .1, p + d * L * .80, r, 6, r * .88, False)
            R.rod(use, p + d * L * .80, p + d * L, r * .88, 6, r * .06, True)
    crystals((-6.35, .55, .10), 19, 1.7, ice, (.35, .1, 1))
    crystals((-6.45, -2.7, .05), 17, 1.5, violet, (.45, -.1, 1))
    crystals((-4.55, -9.65, .05), 14, 1.5, ice, (.15, .25, 1))
    crystals((-6.7, -7.2, 2.4), 9, .8, violet, (1, .2, .15))
    crystals((-5.4, -4.9, 4.45), 10, .9, ice, (.1, .1, -1))
    crystals((-3.6, -8.0, 4.5), 7, .65, violet, (0, .2, -1))
    for k in range(18):                                                       # stalactites
        x, y = rnd.uniform(-6.2, -3.2), rnd.uniform(-9.8, .5)
        L = rnd.uniform(.35, 1.1)
        R.turn(rockm, [(0, .01), (L * .3, .035), (L * .7, .08), (L, .17)], (x, y, 4.55 - L), n=9)
    # the pool
    water = Mat('Pool')
    water.set('#062430', .03, 0, water.noise(3, 3), .01, .15, coat=1.0)
    R.quad(water.m, (left - .4, -9.2, -.10), (-4.5, -9.2, -.10), (-4.5, -2.9, -.10), (left - .4, -2.9, -.10), 3, 5)
    for k in range(26):
        t = k / 25
        x, y = (-4.72 + .12 * sin(k * 2.1), -9.0 + 6.0 * t) if k < 26 else (0, 0)
        r = rnd.uniform(.16, .34)
        R.sheet(rockm, lambda u, v, x=x, y=y, r=r, k=k: Vector((x, y, .02)) + Vector((sin(pi * v) * cos(2 * pi * u), sin(pi * v) * sin(2 * pi * u), -.62 * cos(pi * v))) * r * (1 + .55 * noise.noise((k + 1.3 * sin(pi * v) * cos(2 * pi * u), 1.3 * sin(pi * v) * sin(2 * pi * u), 1.3 * cos(pi * v)))), 10, 7, False)
    for k in range(5):
        R.sheet(rockm, lambda u, v, k=k: Vector((-5.2 - .35 * k, -3.0 + .25 * sin(k * 2.2), .02)) + Vector((sin(pi * v) * cos(2 * pi * u), sin(pi * v) * sin(2 * pi * u), -.6 * cos(pi * v))) * .30 * (1 + .5 * noise.noise((k * 9 + u, v, 0))), 10, 7, False)
    # hero: a brake disc a metre and a half across
    hx, hy, hz = -4.25, -.75, 1.62
    yaw = .72
    face = Vector((cos(yaw), sin(yaw), 0))
    part(R, 'Disc_3', (hx, hy, hz), (0, 0, yaw), 4.3)
    part(R, 'Caliper_3', (hx, hy, hz), (0, 0, yaw), 4.3)
    R.ring(iron, Vector((hx, hy, hz)) - face * .20, 1.12, .060, face, 48, 8)
    R.ring(halo, Vector((hx, hy, hz)) - face * .14, 1.03, .024, face, 48, 6)
    side = Vector((-sin(yaw), cos(yaw), 0))
    for s in (-1, 1):
        a = Vector((hx, hy, 0)) + side * s * .80 - face * .20
        R.box(iron, (.14, .12, 1.10), a + Vector((0, 0, .55)), (0, 0, yaw), .015)
        R.box(iron, (.80, .16, .10), a + Vector((0, 0, .06)) + face * .05, (0, 0, yaw), .015)
        R.box(yellow, (.15, .13, .18), a + Vector((0, 0, .72)), (0, 0, yaw), .015)
    R.rod(steel, Vector((hx, hy, hz)) - face * .30, Vector((hx, hy, hz)) + face * .06, .10, 18)
    R.box(iron, (.10, 2.0, .10), Vector((hx, hy, hz)) - face * .26, (0, 0, yaw), .015)
    # rails and a cart of castings
    for x in (-3.72, -3.22):
        R.box(rust, (.05, 8.2, .08), (x, -6.4, .06), r=.008), R.box(rust, (.10, 8.2, .02), (x, -6.4, .012))
    for k in range(11):
        R.box(timber, (.95, .15, .05), (-3.47, -10.0 + k * .74, .012), (0, 0, .03 * sin(k * 4)), .008)
    cy = -5.2
    for s in (-1, 1):
        R.quad(rust, *[(-3.47 + a * .5 + s * 0, b, z) for a, b, z in ((s * .75, cy - .62, .42), (s * .75, cy + .62, .42), (s * 1.0, cy + .78, 1.08), (s * 1.0, cy - .78, 1.08))][::s], 2, 1)
        R.quad(rust, *[(x, cy + s * d, z) for x, d, z in ((-3.47 + .375, .62, .42), (-3.47 - .375, .62, .42), (-3.47 - .5, .78, 1.08), (-3.47 + .5, .78, 1.08))][::s], 2, 1)
        for d in (-.36, .36):
            R.rod(iron, (-3.47 + s * .25, cy + d, .20), (-3.47 + s * .31, cy + d, .20), .15, 18)
        R.box(iron, (.06, 1.4, .09), (-3.47 + s * .30, cy, .38), r=.01)
    R.tube(iron, [(-3.97, cy - .78, 1.08), (-2.97, cy - .78, 1.08), (-2.97, cy + .78, 1.08), (-3.97, cy + .78, 1.08)], .028, 7, True)
    for k in range(7):
        part(R, 'Disc_%d' % (1 + k % 3), (-3.60 + .10 * (k % 3), cy - .5 + k * .16, 1.02 + .05 * (k % 2)), (.2 * sin(k), .35 + .2 * cos(k * 2), 1.4), 1.5)
    # props, cage lamps along the wall, the name in light on a girder
    for y in (-8.6, -4.2, 2.6):
        for x in (-6.55, 4.1):
            R.rod(timber, (x, y, 0), (x + .06, y, 3.9), .14, 12)
        if y > -8:                                                            # the last one would cross the sign
            R.rod(timber, (-6.8, y, 3.95), (4.4, y, 4.05), .15, 12)
        R.rod(timber, (-6.5, y, 3.1), (-5.6, y, 3.95), .09, 10)
    for k in range(5):
        y = -9.4 + k * 2.2
        x, z = -5.75, 3.25
        R.ball(cage, (x, y, z), .075, (1, 1, 1.3), 12, 9)
        R.rod(iron, (x, y, z + .10), (x, y, z + .20), .06, 12)
        for j in range(4):
            a = j * pi / 4
            R.ring(iron, (x, y, z), .125, .007, (cos(a), sin(a), 0), 16, 4)
        R.ring(iron, (x, y, z), .125, .007, n=16, k=4)
        R.tube(iron, [(x, y, z + .20), (x - .05, y + 1.1, z + .05), (x, y + 2.2, z + .20)], .011, 5, steps=5)
    R.box(iron, (5.2, .10, .14), (-2.35, BACK + 1.15, 3.98), r=.01), R.box(iron, (5.2, .10, .14), (-2.35, BACK + 1.15, 4.60), r=.01)
    for x in (-4.8, .1):
        R.rod(iron, (x, BACK + 1.15, 4.6), (x, BACK + 1.15, 5.4), .03, 8)
    for k in range(7):
        R.box(iron, (.06, .06, .66), (.1 - k * .82, BACK + 1.12, 4.29), (0, .5 * (-1) ** k, 0), .006)
    R.text(neon, 'SLATE HOLLOW', .47, (-2.35, BACK + 1.24, 4.29), (pi / 2, 0, pi), .02)
    lamp('POINT', (-6.0, .2, 1.3), 160, '#62d8ff', soft=.4), lamp('POINT', (-6.1, -2.5, 1.2), 140, '#9b6bff', soft=.4)
    lamp('POINT', (-4.4, -9.2, 1.7), 200, '#62d8ff', soft=.4), lamp('POINT', (-5.3, -4.9, 3.6), 150, '#62d8ff', soft=.4)
    lamp('AREA', (-.4, -1.0, 4.2), 260, '#cfe6ff', (-1.0, -2, 0), 3.4, 5.0)
    lamp('AREA', (4.0, 4.6, 3.2), 620, '#ffc58a', (-4.5, -3.5, 1.4), 2.0)
    lamp('SPOT', (-1.9, 1.9, 3.8), 620, '#ffe6c4', (hx, hy, hz), angle=46, soft=.25)
    for y in (-9.4, -7.2, -5.0, -2.8, -.6):
        lamp('POINT', (-5.55, y, 3.22), 42, '#ffc478', soft=.08)
    return dict(ambient='#26323f', level=.8)


# ---------------------------------------------------------------- 5. Hangar Five
def airport(R):
    """White and very bright: a turbofan on its stand, a wind tunnel mouth, a tail fin over it all."""
    floor = Mat('Epoxy')
    scuff = floor.noise(2.2, 7, .6)
    floor.set(floor.mix(floor.math('MULTIPLY', scuff, .07), '#c9cdcf', '#7f868b'), floor.math('ADD', .10, floor.math('MULTIPLY', scuff, .14)), 0, coat=.6)
    skin, rib = paint('Skin', '#dfe3e4', '#a7adb0', .3, .45, dirt=.03), paint('Rib', '#b9c0c4', '#7f878c', .4, .4)
    red, navy, dark = paint('RedP', '#c8201a', '#e6e0d8', .35, .3), paint('Navy', '#1c2f46', '#8d99a5', .4, .4), plain('Dark', '#15181c', .5)
    steel, chrome, ti = metal('Steel'), metal('Chrome', '#dfe4e8', .10), metal('Titan', '#7d766c', .30, (1, 8, 1))
    carbon = Mat('CarbonW')
    chk = carbon.node('TexChecker', i_Scale=60)
    carbon.wire(carbon.pos.outputs['Position'], chk.inputs['Vector'])
    carbon.set(carbon.mix(carbon.math('MULTIPLY', chk.outputs[1], .5), '#101215', '#2a2e33'), .25, .2, coat=.8)
    white, cool, redl, sky = light('Strip', '#f2f8ff', 14, 3.2), light('Cool', '#58b8ff', 12, 3.0), light('RedL', '#ff3322', 9, 3.0), None
    top, left, right = 6.4, -7.6, 4.9
    R.quad(floor.m, (left, BACK, 0), (right, BACK, 0), (right, FRONT, 0), (left, FRONT, 0), 7, 10)
    for x in range(7):                                                        # expansion joints
        R.box(dark, (.012, FRONT - BACK, .003), (left + (x + 1) * (right - left) / 7.0 - .001, (FRONT + BACK) / 2, .001))
    # curved shell and its ribs
    N = 14
    cx, w = (left + right) / 2, (right - left) / 2
    arc = lambda t: (cx - w * abs(cos(pi * t)) ** .72 * (1 if t < .5 else -1), 1.2 + (top - 1.2) * sin(pi * t) ** .80)
    bays = [BACK + k * (FRONT - BACK) / 8 for k in range(9)]
    for y0, y1 in zip(bays, bays[1:]):
        R.quad(skin, (left, y0, 0), (left, y1, 0), (left, y1, 1.2), (left, y0, 1.2)), R.quad(skin, (right, y1, 0), (right, y0, 0), (right, y0, 1.2), (right, y1, 1.2))
        for i in range(N):
            (xa, za), (xb, zb) = arc(i / N), arc((i + 1) / N)
            glass = i == 2
            R.quad(skin, (xa, y0, za), (xa, y1, za), (xb, y1, zb), (xb, y0, zb), 2, 1)
            if glass and y1 < 3:                                              # clerestory
                m = Mat('Day') if 'Day' not in bpy.data.materials else None
                day = m.set('#000000', 1, emit='#bfe0ff', power=2.4) if m else bpy.data.materials['Day']
                q = Vector((.03, 0, -.01))
                a, b = Vector((xa, 0, za)).lerp(Vector((xb, 0, zb)), .12), Vector((xa, 0, za)).lerp(Vector((xb, 0, zb)), .88)
                R.put(day, [Vector((a.x, y0 + .30, a.z)) + q, Vector((a.x, y1 - .30, a.z)) + q, Vector((b.x, y1 - .30, b.z)) + q, Vector((b.x, y0 + .30, b.z)) + q], [(0, 1, 2, 3)])
    for y in bays[:-1]:
        pts = [(left + .10, y, 0), (left + .10, y, 1.2)] + [(arc(i / 20)[0] + (.10 if i < 10 else -.10), y, arc(i / 20)[1] - .10) for i in range(1, 20)] + [(right - .10, y, 1.2), (right - .10, y, 0)]
        for e in (-.10, .10):
            R.tube(rib, [(x, yy + e, z) for x, yy, z in pts], .045, 6)
        R.tube(rib, [(x * .985, yy, z * .965) for x, yy, z in pts], .045, 6)
        for k in range(len(pts) - 1):                                         # lattice
            a, b = Vector(pts[k]), Vector(pts[k + 1])
            R.rod(rib, a + Vector((0, -.10, 0)), Vector((b.x * .985, b.y, b.z * .965)), .018, 5), R.rod(rib, a + Vector((0, .10, 0)), Vector((b.x * .985, b.y, b.z * .965)), .018, 5)
    R.quad(skin, (-DOOR, BACK, 0), (left, BACK, 0), (left, BACK, top), (-DOOR, BACK, top), 4, 6), R.quad(skin, (right, BACK, 0), (DOOR, BACK, 0), (DOOR, BACK, top), (right, BACK, top), 1, 5), R.quad(skin, (DOOR, BACK, LINTEL), (-DOOR, BACK, LINTEL), (-DOOR, BACK, top), (DOOR, BACK, top), 6, 3)
    door_frame(R, rib, red)
    for x in (-3.3, 3.3):                                                     # floor lines
        R.box(red, (.14, FRONT - BACK, .004), (x, (FRONT + BACK) / 2, .002)), R.box(dark, (.05, FRONT - BACK, .004), (x + (.16 if x < 0 else -.16), (FRONT + BACK) / 2, .002))
    # hexagons of light overhead
    for y in range(-4, 2):
        for x in range(-2, 2):
            c = Vector((-1.2 + x * 1.56, -2.2 + y * 1.80 + (x % 2) * .90, 4.75))
            for k in range(6):
                a, b = k * pi / 3, (k + 1) * pi / 3
                R.rod(white, c + Vector((cos(a), sin(a), 0)) * .98, c + Vector((cos(b), sin(b), 0)) * .98, .030, 6)
    # the wind tunnel in the back wall
    t = Vector((-5.35, BACK + .05, 1.95))
    R.turn(navy, [(.55, 1.62), (.50, 1.72), (.30, 1.76), (.0, 1.76)], t, (0, 1, 0), 44), R.turn(steel, [(.55, 1.62), (.35, 1.50), (.02, 1.46)], t, (0, 1, 0), 44)
    R.ring(cool, t + Vector((0, .42, 0)), 1.535, .028, (0, 1, 0), 48, 6)
    R.turn(dark, [(.01, 1.47), (.01, 0)], t, (0, 1, 0), 40)
    for k in range(9):
        a = k * 2 * pi / 9
        R.sheet(carbon.m, lambda u, v, a=a: t + Vector((cos(a + .30 * u + (v - .5) * .34 * (1 - .4 * u)) * (.26 + 1.16 * u), .20 + .16 * (v - .5) * (1 - .5 * u), sin(a + .30 * u + (v - .5) * .34 * (1 - .4 * u)) * (.26 + 1.16 * u))), 7, 3)
    R.turn(red, [(.10, .30), (.30, .26), (.42, .15), (.46, 0)], t, (0, 1, 0), 24)
    for k in range(6):
        a = k * pi / 3 + .2
        R.rod(steel, t + Vector((cos(a) * .3, .44, sin(a) * .3)), t + Vector((cos(a) * 1.52, .44, sin(a) * 1.52)), .012, 5)
    for r in (.62, .92, 1.22):
        R.ring(steel, t + Vector((0, .44, 0)), r, .008, (0, 1, 0), 36, 4)
    # hero: a turbofan, turned to the camera
    e, d = Vector((-4.55, -.95, 1.55)), Vector((.80, .60, 0)).normalized()
    s = Vector((-d.y, d.x, 0))
    R.turn(chrome, [(.62, 1.02), (.70, 1.07), (.68, 1.13), (.58, 1.17)], e, d, 48), R.turn(skin, [(.58, 1.17), (.20, 1.21), (-.40, 1.19), (-.95, 1.05)], e, d, 48)
    R.turn(red, [(.32, 1.212), (.18, 1.216)], e, d, 48)
    R.turn(dark, [(.62, 1.02), (.30, .985), (.02, .98), (.02, 0)], e, d, 44)
    R.turn(ti, [(-.95, 1.05), (-.95, .80), (-1.25, .62), (-1.60, .50), (-1.60, .44)], e, d, 36), R.turn(ti, [(-1.35, .36), (-1.80, .22), (-2.05, .03)], e, d, 26)
    up = Vector((0, 0, 1))
    for k in range(20):
        a = k * 2 * pi / 20

        def blade(u, v, a=a):
            q, tw = .24 + .73 * u, a + .55 * u ** 1.4 + (v - .5) * (.34 - .12 * u)
            return e + d * (.24 + .16 * (v - .5) * (1.4 - u)) + (s * cos(tw) + up * sin(tw)) * q
        R.sheet(ti, blade, 8, 3)
    R.turn(dark, [(.20, .27), (.36, .23), (.52, .12), (.58, .0)], e, d, 28)
    R.tube(plain('Swirl', '#f2f2ee', .4), [e + d * (.225 + .36 * i / 26) + (s * cos(i * .42) + up * sin(i * .42)) * (.262 * (1 - (i / 26) ** 2.2) + .004) for i in range(26)], .011, 5)
    R.ring(redl, e + d * .60, .99, .012, d, 48, 5)
    for k in (-.55, .35):                                                     # the stand
        for m in (-1, 1):
            R.rod(red, e + d * k + s * m * .62 - up * .98, Vector((0, 0, .16)) + (e + d * k * 1.25 + s * m * .95) * Vector((1, 1, 0)).length * 0 + Vector(((e + d * k * 1.25 + s * m * .95).x, (e + d * k * 1.25 + s * m * .95).y, 0)), .045, 10)
        a, b = e + d * k * 1.25 + s * .95, e + d * k * 1.25 - s * .95
        R.rod(red, (a.x, a.y, .18), (b.x, b.y, .18), .045, 10)
        for q in (a, b):
            R.rod(dark, Vector((q.x, q.y, .09)) - s * .05, Vector((q.x, q.y, .09)) + s * .05, .09, 14)
    # a tail fin across the corner, wings on a rack, cases, "05" on the wall
    fin = [(-6.7, -7.9, 0.9), (-6.7, -4.7, 0.9), (-6.7, -5.35, 4.55), (-6.7, -6.55, 4.55)]
    R.text(red, '05', 2.5, (left + .34, -3.3, 2.05), (pi / 2, 0, pi / 2), .012)
    for k in range(3):
        z, y = 1.95 + k * .62, -7.35
        prof = [(cos(q / 9 * pi) * .5, sin(q / 9 * pi) * .06 * (1 - .4 * cos(q / 9 * pi))) for q in range(10)]
        R.sheet((carbon.m, red, carbon.m)[k], lambda u, v, z=z, y=y: (left + .75 + prof[min(9, int(round(v * 9)))][0] * .42, y - 1.35 + 2.7 * u, z + prof[min(9, int(round(v * 9)))][1] + .05 * (2 * u - 1) ** 2), 10, 9)
        for q in (-1, 1):
            R.box(steel, (.5, .03, .03), (left + .45, y + q * .8, z - .05))
            R.box((red, carbon.m, red)[k], (.46, .02, .20), (left + .75, y + q * 1.36, z + .05), r=.02)
    drawers(R, red, chrome, (-6.75, -2.2, 0), 2.6, 1.05, .70, 5, 3, 0, dark)
    drawers(R, navy, chrome, (-6.75, -7.4, 0), 3.0, 1.05, .70, 5, 3, 0, dark)
    for k, (x, y, z) in enumerate(((-6.4, -4.75, .28), (-6.5, -4.7, .82), (-5.9, -5.3, .28))):
        R.box(dark, (.9, 1.0, .50), (x, y, z), (0, 0, .1 * k), .03)
        for q in (-1, 1):
            R.box(chrome, (.92, .03, .52), (x, y + q * .40, z), (0, 0, .1 * k), .01)
    part(R, 'Exhaust_3', (-6.45, -4.7, 1.24), (0, 0, pi - .5), 1.5, (.245, -1.74, .335))
    R.text(redl, 'HANGAR FIVE', .55, (-2.3, BACK + .16, 4.55), (pi / 2, 0, pi), .03)
    R.box(navy, (4.9, .08, .98), (-2.3, BACK + .06, 4.52), r=.03)
    R.tube(redl, [(-.1, BACK + .14, 4.13), (-4.5, BACK + .14, 4.13)], .018, 6)
    lamp('AREA', (-1.2, -2.0, 4.55), 390, '#f4f9ff', (-1.2, -2.0, 0), 5.5, 9.5)
    lamp('AREA', (left + 1.2, -4.0, 4.3), 170, '#cfe6ff', (0, -4, .4), 1.6, 12)
    lamp('AREA', (4.2, 4.8, 3.6), 210, '#fff2e2', (-4.5, -3, 1.4), 2.6)
    lamp('SPOT', (-1.8, 2.0, 4.2), 330, '#ffffff', e, angle=48, soft=.3)
    lamp('POINT', t + Vector((0, .9, 0)), 90, '#58b8ff', soft=.5)
    return dict(ambient='#8fa2b3', level=.42, samples=96)


ROOMS = dict(plaza=plaza, beach=beach, orchard=orchard, cliff=cliff, airport=airport)


def main():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('zone')
    p.add_argument('--preview', default='')
    p.add_argument('--count', action='store_true', help='only say what would be kept')
    p.add_argument('--portrait', action='store_true')
    p.add_argument('--size', type=int, default=2048)
    p.add_argument('--samples', type=int, default=16)
    a = p.parse_args(a)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(7)
    K.load_parts(os.path.join(os.path.dirname(HERE), 'assets', 'cars', 'parts.glb'))
    import time
    t = time.time()
    say = lambda what: print(f'[room] {what} at {time.time() - t:.0f}s', flush=True)
    R = Room()
    sky = ROOMS[a.zone](R)
    say('modelled')
    room, glow, hidden = K.build(R, a.zone, not a.preview)
    say('culled')
    sc = K.scene(a.samples, sky['ambient'], sky['level'])
    if a.count:
        return
    if a.preview:
        bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(HERE), 'assets', 'cars', 'kart.glb'))
        sc.render.resolution_x, sc.render.resolution_y = (300, 480) if a.portrait else (640, 360)
        if a.portrait:
            sc.camera.location = K.EYES[1]
            sc.camera.data.angle = radians(63)
            sc.camera.data.shift_y = -.2
        else:
            sc.camera.data.shift_x = .22
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
        sc.render.filepath = os.path.join(os.path.abspath(a.preview), f'room-{a.zone}{"-tall" if a.portrait else ""}.png')
        bpy.ops.render.render(write_still=True)
        say('pictured')
        return
    K.unwrap(room)
    say('unwrapped')
    img = K.bake(room, glow, a.size, max(a.samples, sky.get('samples', 0)))
    say('baked')
    out = os.path.join(os.path.dirname(HERE), 'assets', 'showrooms')
    os.makedirs(out, exist_ok=True)
    K.export(room, glow, img, os.path.join(out, a.zone + '.glb'))


if __name__ == '__main__':
    main()
