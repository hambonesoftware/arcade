# What the five showrooms (build_showrooms.py) are built with: shapes that go straight into one
# mesh, worn-in materials, and the bake. A showroom is only ever seen from the garage camera, so
# every surface it can't see is thrown away, texture space is shared out by how close a surface is
# to that camera, and the light, shadows and reflections are painted on from where it stands. In
# the game a whole room is then one unlit mesh and one picture.
from collections import Counter
import bpy, os, time
import numpy as np
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

FONT = 'C:/Windows/Fonts/ariblk.ttf'
# where the garage camera stands (render.js): landscape, portrait, and on its way in
EYES = [Vector(p) for p in ((2.9, 4.1, 1.2), (2.9, 5.3, 1.35), (1.4, 4.7, 1.55), (.2, 5.4, 1.85), (-.72, 5.9, 2.05))]
TARGET = Vector((0, 0, .78))


def lin(h):
    h = h.lstrip('#')
    return [(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))]


# ---------------------------------------------------------------- materials
class Mat:
    """Small node-tree builder: everything is mapped by position, so nothing needs its own UVs."""

    def __init__(s, name):
        s.m = bpy.data.materials.new(name)
        s.m.use_nodes = True
        s.t = s.m.node_tree
        s.b = s.t.nodes['Principled BSDF']
        s.pos = s.t.nodes.new('ShaderNodeNewGeometry')

    def node(s, kind, **k):
        n = s.t.nodes.new('ShaderNode' + kind)
        for a, v in k.items():
            if a.startswith('i_'):
                n.inputs[a[2:].replace('_', ' ')].default_value = v
            else:
                setattr(n, a, v)
        return n

    def wire(s, a, b):
        s.t.links.new(a, b)

    def coords(s, scale=(1, 1, 1), rot=(0, 0, 0)):
        n = s.node('Mapping')
        n.inputs['Scale'].default_value, n.inputs['Rotation'].default_value = scale, rot
        s.wire(s.pos.outputs['Position'], n.inputs['Vector'])
        return n.outputs[0]

    def noise(s, scale=4, detail=5, rough=.55, stretch=(1, 1, 1), lo=.35, hi=.65):
        n = s.node('TexNoise', i_Scale=scale, i_Detail=detail, i_Roughness=rough)
        s.wire(s.coords(stretch), n.inputs['Vector'])
        r = s.node('MapRange')
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = lo, hi
        s.wire(n.outputs[0], r.inputs['Value'])
        return r.outputs[0]

    def mix(s, f, a, b, mode='MIX'):
        n = s.node('Mix', data_type='RGBA', blend_type=mode, clamp_factor=True)
        for sock, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
            if hasattr(v, 'links'):
                s.wire(v, sock)
            elif isinstance(v, str):
                sock.default_value = (*lin(v), 1)
            else:
                sock.default_value = v
        return n.outputs[2]

    def math(s, op, a, b=0.0, c=None):
        n = s.node('Math', operation=op)
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if hasattr(v, 'links'):
                s.wire(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n.outputs[0]

    def set(s, color=None, rough=None, metal=None, bump=None, dist=.01, strength=1.0, coat=None, emit=None, power=1.0):
        for sock, v in (('Base Color', color), ('Roughness', rough), ('Metallic', metal), ('Coat Weight', coat), ('Emission Color', emit)):
            if v is None:
                continue
            if hasattr(v, 'links'):
                s.wire(v, s.b.inputs[sock])
            elif isinstance(v, str):
                s.b.inputs[sock].default_value = (*lin(v), 1)
            else:
                s.b.inputs[sock].default_value = v
        if emit is not None:
            s.b.inputs['Emission Strength'].default_value = power
        if bump is not None:
            n = s.node('Bump', i_Distance=dist, i_Strength=strength)
            s.wire(bump, n.inputs['Height'])
            s.wire(n.outputs[0], s.b.inputs['Normal'])
        return s.m

    def edges(s, lo=.52, hi=.60):
        """Where paint chips and dust gathers: Cycles' pointiness."""
        r = s.node('MapRange')
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = lo, hi
        s.wire(s.pos.outputs['Pointiness'], r.inputs['Value'])
        return r.outputs[0]

    def each(s):
        return s.pos.outputs['Random Per Island']


def paint(name, color, worn='#8d8a84', wear=.6, rough=.42, metal=.0, dirt=.20):
    """Painted metal that has been leaned on for years."""
    m = Mat(name)
    grime = m.noise(2.2, 6)
    base = m.mix(m.math('MULTIPLY', grime, dirt), color, m.mix(.6, color, '#15120f'))
    chip = m.math('MULTIPLY', m.edges(), m.noise(14, 3, lo=.42, hi=.62))
    col = m.mix(m.math('MULTIPLY', chip, wear), base, worn)
    return m.set(col, m.math('ADD', rough - .08, m.math('MULTIPLY', grime, .22)), metal)


def metal(name, color='#8f9499', rough=.32, streak=(1, 1, 1)):
    m = Mat(name)
    n = m.noise(6, 6, stretch=streak)
    return m.set(m.mix(m.math('MULTIPLY', n, .45), color, m.mix(.6, color, '#120f0c')), m.math('ADD', rough - .06, m.math('MULTIPLY', n, .20)), .92)


def wood(name, color, dark, grain=(1, 1, 1), rough=.6, gloss=0.0, scale=5):
    """Boards: a different tone each, with grain along them. `grain` squeezes the axis the boards run along."""
    m = Mat(name)
    tone = m.mix(m.each(), color, dark)
    g = m.noise(scale, 8, .65, grain, .30, .72)
    fine = m.noise(scale * 6, 4, .6, grain, .35, .7)
    col = m.mix(m.math('MULTIPLY', g, .55), tone, m.mix(.72, dark, '#0d0805'))
    col = m.mix(m.math('MULTIPLY', fine, .22), col, '#120a06')
    return m.set(col, m.math('ADD', rough - .1, m.math('MULTIPLY', g, .2)), 0.0, fine, .003, .5, coat=gloss or None)


def concrete(name, color='#6d6a66', dark='#3d3b39', rough=.5, scale=1.0, wet=0.0):
    m = Mat(name)
    a, b = m.noise(1.3 * scale, 8, .62), m.noise(9 * scale, 6, .6)
    col = m.mix(a, color, dark)
    col = m.mix(m.math('MULTIPLY', b, .30), col, '#1c1a18')
    v = m.node('TexVoronoi', feature='DISTANCE_TO_EDGE', i_Scale=.55 * scale)
    m.wire(m.coords(), v.inputs['Vector'])
    crack = m.math('LESS_THAN', v.outputs[0], .0035)
    col = m.mix(m.math('MULTIPLY', crack, .7), col, '#151312')
    pud = m.noise(.55 * scale, 3, .5, lo=.46, hi=.56)
    r = m.math('SUBTRACT', m.math('ADD', rough - .1, m.math('MULTIPLY', b, .25)), m.math('MULTIPLY', pud, wet))
    return m.set(col, r, 0.0, b, .004, .35)


def brick(name, a, b, mortar, axis='x'):
    """Laid brick for a wall facing along `axis`."""
    m = Mat(name)
    n = m.node('TexBrick', offset=.5, squash=1.0, i_Scale=1.0, i_Mortar_Size=.0085, i_Mortar_Smooth=.25, i_Bias=0.0, i_Brick_Width=.235, i_Row_Height=.078)
    n.inputs['Color1'].default_value, n.inputs['Color2'].default_value = (*lin(a), 1), (*lin(b), 1)
    n.inputs['Mortar'].default_value = (*lin(mortar), 1)
    m.wire(m.coords(rot=(0, -pi / 2, -pi / 2) if axis == 'x' else (pi / 2, 0, 0)), n.inputs['Vector'])
    if axis == 'x':                                                           # (y, z) onto the brick plane
        c = m.node('CombineXYZ')
        sp = m.node('SeparateXYZ')
        m.wire(m.pos.outputs['Position'], sp.inputs[0])
        m.wire(sp.outputs[1], c.inputs[0]), m.wire(sp.outputs[2], c.inputs[1])
        m.wire(c.outputs[0], n.inputs['Vector'])
    else:
        c = m.node('CombineXYZ')
        sp = m.node('SeparateXYZ')
        m.wire(m.pos.outputs['Position'], sp.inputs[0])
        m.wire(sp.outputs[0], c.inputs[0]), m.wire(sp.outputs[2], c.inputs[1])
        m.wire(c.outputs[0], n.inputs['Vector'])
    soot = m.noise(.8, 7, .6)
    col = m.mix(m.math('MULTIPLY', soot, .55), n.outputs[0], '#1d1210')
    col = m.mix(m.math('MULTIPLY', m.noise(22, 4), .35), col, '#2a1a15')
    h = m.math('SUBTRACT', 1.0, n.outputs[1])
    col = m.mix(m.math('MULTIPLY', m.math('SUBTRACT', 1.0, h), .45), col, '#0c0807')
    return m.set(col, .82, 0.0, h, .012, .9)


def plain(name, color, rough=.5, metal=0.0, coat=0.0):
    return Mat(name).set(color, rough, metal, coat=coat or None)


def light(name, color, power, seen=2.2):
    """Something that glows. `power` lights the bake, `seen` is how bright it looks in the game."""
    m = Mat(name).set('#000000', .5, emit=color, power=power)
    m['glow'] = seen
    m['tint'] = color
    return m


# ---------------------------------------------------------------- shapes, all into one mesh
class Room:
    """Plain lists of corners and faces: bmesh operators rescan the whole mesh for every shape."""

    def __init__(s):
        s.V, s.F, s.M, s.S = [], [], [], []
        s.mats, s.index = [], {}

    def mi(s, m):
        if m.name not in s.index:
            s.index[m.name] = len(s.mats)
            s.mats.append(m)
        return s.index[m.name]

    def put(s, m, verts, faces, smooth=False):
        o, i = len(s.V), s.mi(m)
        s.V += [tuple(v) for v in verts]
        for k, f in enumerate(faces):
            s.F.append(tuple(o + v for v in f))
            s.M.append(i)
            s.S.append(smooth[k] if isinstance(smooth, list) else smooth)

    def box(s, m, size, loc, rot=(0, 0, 0), r=.0, seg=1):
        mx = Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4()
        h = [v / 2 for v in size]
        r = min(r, min(size) * .45)
        if r <= 0:
            vs = [mx @ Vector((x * h[0], y * h[1], z * h[2])) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
            s.put(m, vs, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
            return
        vs, at = [], {}                                                       # each corner pulled in along two axes at a time
        for x in (0, 1):
            for y in (0, 1):
                for z in (0, 1):
                    c = (x, y, z)
                    for a in range(3):
                        q = [(2 * c[k] - 1) * (h[k] - (0 if k == a else r)) for k in range(3)]
                        at[(c, a)] = len(vs)
                        vs.append(mx @ Vector(q))
        fs = []
        for a in range(3):                                                    # sides
            b, c = (a + 1) % 3, (a + 2) % 3
            for e in (0, 1):
                loop = []
                for u, v in ((0, 0), (1, 0), (1, 1), (0, 1)):
                    k = [0, 0, 0]
                    k[a], k[b], k[c] = e, u, v
                    loop.append(at[(tuple(k), a)])
                fs.append(tuple(loop if e else loop[::-1]))
        for a in range(3):                                                    # chamfers along each axis
            b, c = (a + 1) % 3, (a + 2) % 3
            for u in (0, 1):
                for v in (0, 1):
                    k0, k1 = [0, 0, 0], [0, 0, 0]
                    k0[a], k0[b], k0[c], k1[a], k1[b], k1[c] = 0, u, v, 1, u, v
                    q = (at[(tuple(k0), b)], at[(tuple(k1), b)], at[(tuple(k1), c)], at[(tuple(k0), c)])
                    fs.append(q if u != v else q[::-1])
        for c in ((x, y, z) for x in (0, 1) for y in (0, 1) for z in (0, 1)):
            q = (at[(c, 0)], at[(c, 1)], at[(c, 2)])
            fs.append(q if sum(c) % 2 else q[::-1])
        s.put(m, vs, fs)

    def _rings(s, m, rings, closed_u=False, ends=(), smooth=True):
        """Skin between equal rings of points; `ends` caps the first and/or last."""
        n, vs, fs, sm = len(rings[0]), [v for r in rings for v in r], [], []
        N = len(rings)
        for i in range(N if closed_u else N - 1):
            a, b = i * n, (i + 1) % N * n
            for k in range(n):
                fs.append((a + k, a + (k + 1) % n, b + (k + 1) % n, b + k))
                sm.append(smooth)
        if 0 in ends:
            fs.append(tuple(range(n))[::-1]), sm.append(False)
        if 1 in ends:
            fs.append(tuple((N - 1) * n + k for k in range(n))), sm.append(False)
        s.put(m, vs, fs, sm)

    def rod(s, m, a, b, r, n=14, r2=None, caps=True):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u)
        r2 = r if r2 is None else r2
        ring = lambda c, q: [c + (u * cos(2 * pi * k / n) + v * sin(2 * pi * k / n)) * q for k in range(n)]
        s._rings(m, [ring(a, r), ring(b, r2)], ends=(0, 1) if caps else (), smooth=n > 6)

    def turn(s, m, prof, loc, axis=(0, 0, 1), n=24, closed=False):
        """Revolve (height, radius) pairs about an axis."""
        d = Vector(axis).normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u)
        c = Vector(loc)
        rings = [[c + d * h + (u * cos(2 * pi * k / n) + v * sin(2 * pi * k / n)) * r for k in range(n)] for h, r in prof]
        s._rings(m, rings + ([rings[0]] if closed else []))

    def ring(s, m, loc, R, r, axis=(0, 0, 1), n=28, k=8):
        s.turn(m, [(r * sin(2 * pi * i / k), R + r * cos(2 * pi * i / k)) for i in range(k)], loc, axis, n, True)

    def ball(s, m, loc, r, scale=(1, 1, 1), n=16, k=10, rot=(0, 0, 0)):
        mx = Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1))
        s._rings(m, [[mx @ Vector((r * sin(pi * j / k) * cos(2 * pi * i / n), r * sin(pi * j / k) * sin(2 * pi * i / n), -r * cos(pi * j / k))) for i in range(n)]
                     for j in [.02] + list(range(1, k)) + [k - .02]])

    def tube(s, m, pts, r, n=8, closed=False, steps=1, fn=None):
        """Along a list of points; `steps` > 1 rounds the corners off (Catmull-Rom)."""
        pts = [Vector(p) for p in pts]
        if steps > 1:
            out, N = [], len(pts)
            for i in range(N if closed else N - 1):
                p = [pts[(i + k) % N] if closed else pts[max(0, min(N - 1, i + k))] for k in (-1, 0, 1, 2)]
                for j in range(steps):
                    t = j / steps
                    out.append(.5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3))
            pts = out + ([] if closed else [pts[-1]])
        N, rings, a = len(pts), [], None
        for i, p in enumerate(pts):
            t = (pts[(i + 1) % N] - pts[i - 1]) if closed else (pts[min(N - 1, i + 1)] - pts[max(0, i - 1)])
            t.normalize()
            if a is None:
                a = t.orthogonal().normalized()
            a = (a - t * a.dot(t)).normalized()
            b = t.cross(a)
            rr = r * (fn(i / max(1, N - 1)) if fn else 1)
            rings.append([p + a * rr * cos(2 * pi * k / n) + b * rr * sin(2 * pi * k / n) for k in range(n)])
        s._rings(m, rings, closed, () if closed else (0, 1))

    def quad(s, m, a, b, c, d, nu=1, nv=1, hole=None, fn=None):
        """A flat (or bent, by fn) surface a-b-c-d cut into separate tiles, so near ones can be sharper."""
        a, b, c, d = map(Vector, (a, b, c, d))
        at = lambda u, v: (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
        for i in range(nu):
            for j in range(nv):
                us, vs = (i / nu, (i + 1) / nu), (j / nv, (j + 1) / nv)
                p = [at(us[0], vs[0]), at(us[1], vs[0]), at(us[1], vs[1]), at(us[0], vs[1])]
                if not (hole and hole(sum(p, Vector()) / 4)):
                    s.put(m, [fn(q) for q in p] if fn else p, [(0, 1, 2, 3)])

    def sheet(s, m, fn, nu, nv, smooth=True):
        """One bent surface, all of a piece: fn(u, v) -> point. One layer will do however you look at it:
        build() turns it to face the camera, and two in the same place would shade each other black."""
        vs = [fn(i / nu, j / nv) for i in range(nu + 1) for j in range(nv + 1)]
        k = nv + 1
        fs = [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(nu) for j in range(nv)]
        s.put(m, vs, fs, smooth)

    def text(s, m, words, size, loc, rot, depth=0.0, spread=1.05):
        cu = bpy.data.curves.new('t', 'FONT')
        cu.body, cu.size, cu.align_x, cu.align_y, cu.space_character = words, size, 'CENTER', 'CENTER', spread
        cu.font = bpy.data.fonts.load(FONT, check_existing=True)
        cu.resolution_u, cu.extrude = 3, depth
        ob = bpy.data.objects.new('t', cu)
        s.add(ob.to_mesh(), Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4(), [m])
        ob.to_mesh_clear()
        bpy.data.objects.remove(ob)

    def add(s, me, mx, mats=None):
        """Another mesh, with its own materials or a replacement set."""
        o = len(s.V)
        s.V += [tuple(mx @ v.co) for v in me.vertices]
        flip = mx.determinant() < 0
        ms = [s.mi(m) for m in (mats or list(me.materials))]
        for p in me.polygons:
            idx = [o + i for i in p.vertices]
            s.F.append(tuple(reversed(idx) if flip else idx))
            s.M.append(ms[min(p.material_index, len(ms) - 1)])
            s.S.append(p.use_smooth)


PARTS = {}


def load_parts(path):
    """The upgrade parts themselves (parts.glb), to stand on the shelves."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == 'MESH':
            PARTS[o.name] = o.data
        o.hide_render = True
        bpy.context.scene.collection.objects.unlink(o) if o.name in bpy.context.scene.collection.objects else None


def part(R, name, loc, rot=(0, 0, 0), scale=1.0, origin=(0, 0, 0)):
    """Set a part down with `origin` (a point on the car) at loc."""
    R.add(PARTS[name], Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Scale(scale, 4) @ Matrix.Translation(-Vector(origin)))


# ---------------------------------------------------------------- lamps for the bake
def lamp(kind, loc, energy, color='#ffffff', at=None, size=1.0, size_y=None, angle=60, blend=.5, soft=.1):
    l = bpy.data.lights.new('l', kind)
    l.energy, l.color = energy, lin(color)
    if kind == 'AREA':
        l.size = size
        if size_y:
            l.shape, l.size_y = 'RECTANGLE', size_y
    if kind == 'SPOT':
        l.spot_size, l.spot_blend, l.shadow_soft_size = radians(angle), blend, soft
    if kind == 'SUN':
        l.angle = soft
    if kind == 'POINT':
        l.shadow_soft_size = soft
    o = bpy.data.objects.new('l', l)
    o.location = loc
    if at is not None:
        o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def ripples(o, scale=5.0, color='#7fffe9', gain=6.0):
    """Turn a lamp into light that has come through moving water."""
    l = o.data
    l.use_nodes = True
    t = l.node_tree
    e = next(n for n in t.nodes if n.type == 'EMISSION')
    tc, v = t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeTexVoronoi')
    v.feature, v.inputs['Scale'].default_value = 'SMOOTH_F1', scale
    n, add = t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeVectorMath')
    n.inputs['Scale'].default_value = scale * .6
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = (.35, .35, .35)
    t.links.new(tc.outputs['Normal'], n.inputs['Vector'])
    t.links.new(n.outputs[1], add.inputs[0]), t.links.new(tc.outputs['Normal'], add.inputs[2])
    t.links.new(add.outputs[0], v.inputs['Vector'])
    p = t.nodes.new('ShaderNodeMath')
    p.operation = 'POWER'
    p.inputs[1].default_value = 3.0
    g = t.nodes.new('ShaderNodeMath')
    g.operation = 'MULTIPLY'
    g.inputs[1].default_value = gain
    t.links.new(v.outputs[0], p.inputs[0]), t.links.new(p.outputs[0], g.inputs[0]), t.links.new(g.outputs[0], e.inputs['Strength'])
    e.inputs['Color'].default_value = (*lin(color), 1)


# ---------------------------------------------------------------- finishing
def scene(samples, ambient='#20242c', level=.4):
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.device = 'CYCLES', 'CPU'
    sc.cycles.samples, sc.cycles.use_denoising = samples, True
    sc.cycles.max_bounces, sc.cycles.diffuse_bounces, sc.cycles.glossy_bounces = 5, 3, 2
    sc.cycles.caustics_reflective = sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 6
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*lin(ambient), 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = level
    sc.world = w
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    cam.location = EYES[0]
    cam.rotation_euler = (TARGET - EYES[0]).to_track_quat('-Z', 'Y').to_euler()
    cam.data.sensor_fit, cam.data.angle = 'VERTICAL', radians(47)
    cam.data.clip_start = .05
    sc.camera = cam
    return sc


def build(R, name, cull=True):
    """Three objects from the one mesh: Room (to be baked), Glow, and what no camera position can
    see, which still casts shadows and bounces light during the bake but never reaches the game.
    An open sheet seen from behind is turned round to face the camera."""
    V = [Vector(v) for v in R.V]
    tree = BVHTree.FromPolygons(V, R.F)
    glows = {i for i, m in enumerate(R.mats) if 'glow' in m}
    groups = {'Room': [], 'Glow': [], 'Hidden': []}
    turned = Counter()

    def clear(q, e):
        return tree.ray_cast(q, (e - q).normalized(), (e - q).length)[0] is None

    for i, f in enumerate(R.F):
        p = [V[k] for k in f]
        c = sum(p, Vector()) / len(p)
        n = (p[2] - p[0]).cross(p[-1] - p[1]) if len(p) > 3 else (p[1] - p[0]).cross(p[2] - p[0])
        n.normalize()
        seen = not cull
        spots = [c] + [c.lerp(v, .85) for v in p[:: max(1, len(p) // 4)]]
        off = .004 + 1.5 * max(abs((v - c).dot(n)) for v in p)                # a bent face mustn't hide itself
        for way in () if seen else (1, -1):
            m = n * way
            seen = any((e - c).dot(m) > 0 and any(clear(q + m * off, e) for q in spots) for e in EYES)
            if seen:
                if way < 0:
                    R.F[i] = tuple(f[::-1])
                    turned[R.mats[R.M[i]].name] += 1
                break
        groups['Hidden' if not seen else 'Glow' if R.M[i] in glows else 'Room'].append(i)
    out = []
    for label, ids in groups.items():
        used = sorted({v for i in ids for v in R.F[i]})
        new = {v: k for k, v in enumerate(used)}
        me = bpy.data.meshes.new(label)
        me.from_pydata([R.V[v] for v in used], [], [tuple(new[v] for v in R.F[i]) for i in ids])
        for m in R.mats:
            me.materials.append(m)
        me.polygons.foreach_set('material_index', [R.M[i] for i in ids])
        me.polygons.foreach_set('use_smooth', [bool(R.S[i]) for i in ids])
        me.update()
        ob = bpy.data.objects.new(label, me)
        bpy.context.scene.collection.objects.link(ob)
        out.append(ob)
    tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    print(f'[room] {name}: {len(R.F)} faces; {tri(out[0])} tris to bake, {tri(out[1])} glowing, {tri(out[2])} never seen; turned round: {dict(turned)}')
    return out


def unwrap(room):
    """Every surface gets texture space in proportion to how big it looks from the garage camera."""
    ctx = bpy.context
    for o in list(ctx.selected_objects):
        o.select_set(False)
    ctx.view_layer.objects.active = room
    room.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(62), island_margin=0, area_weight=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    from bpy_extras.mesh_utils import mesh_linked_uv_islands
    me = room.data
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers.active.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    fwd = (TARGET - EYES[0]).normalized()
    right = fwd.cross(Vector((0, 0, 1))).normalized()
    isles = []
    for isle in mesh_linked_uv_islands(me):
        loops = [l for p in isle for l in me.polygons[p].loop_indices]
        area3 = sum(me.polygons[p].area for p in isle)
        c = sum((me.polygons[p].center * me.polygons[p].area for p in isle), Vector()) / max(area3, 1e-9)
        near = min((me.vertices[v].co - EYES[0]).length for p in isle for v in me.polygons[p].vertices)
        d = (c - EYES[0])
        x, z = d.dot(right) / max(.3, d.dot(fwd)), d.z / max(.3, d.dot(fwd))
        w = 1 / max(1.6, near)
        if d.dot(fwd) < .3 or x < -1.05 or x > 1.45 or z > .75:               # only on screen in a sweep or in portrait
            w *= .45
        P = uv[loops]
        # square the island up on its longest edge, long side level
        best = max(isle, key=lambda p: me.polygons[p].area)
        ls = list(me.polygons[best].loop_indices)
        e = max((uv[b] - uv[a] for a, b in zip(ls, ls[1:] + ls[:1])), key=lambda v: float(v @ v))
        n = float(np.hypot(*e)) or 1.0
        co, si = float(e[0]) / n, float(e[1]) / n
        P = np.stack([P[:, 0] * co + P[:, 1] * si, P[:, 1] * co - P[:, 0] * si], 1)
        P = (P - P.min(0)) * w
        if P[:, 0].max() < P[:, 1].max():
            P = np.stack([P[:, 1].max() - P[:, 1], P[:, 0]], 1)
        isles.append((loops, P, P.max(0)))
    # shelves, tallest first; a long strip may be squeezed lengthwise, which nobody sees on a stripe or a beam
    isles.sort(key=lambda i: -i[2][1])
    size = np.array([i[2] for i in isles], np.float64)
    pad, cap = .0010, .30

    def shelve(k):
        x = y = tall = 0.0
        out = []
        for w, h in size:
            w, h = min(cap, w * k) + 2 * pad, min(cap, h * k) + 2 * pad
            if x + w > 1:
                x, y, tall = 0.0, y + tall, 0.0
            tall = max(tall, h)
            if y + tall > 1:
                return None
            out.append((x + pad, y + pad))
            x += w
        return out
    lo, hi = 0.0, 10.0
    for _ in range(26):
        k = (lo + hi) / 2
        lo, hi = (k, hi) if shelve(k) else (lo, k)
    for (loops, P, ext), (x, y) in zip(isles, shelve(lo)):
        f = [min(1, cap / max(1e-9, e * lo)) * lo for e in ext]
        uv[loops] = P * f + (x, y)
    me.uv_layers.active.data.foreach_set('uv', uv.reshape(-1))
    print(f'[room] {len(isles)} islands')


def bake(room, glow, size, samples, white=1.6):
    """Fine texture and soft light are baked apart: surface colour at full size, where it takes a few
    samples, and light and reflections at half size, where the noise is. Put back together they
    look the same as one long bake, in a twentieth of the time."""
    sc = bpy.context.scene
    sc.render.bake.view_from = 'ACTIVE_CAMERA'
    sc.render.bake.margin, sc.render.bake.margin_type = 3, 'EXTEND'
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    bpy.context.view_layer.objects.active = room
    room.select_set(True)
    slots = [m.node_tree.nodes.new('ShaderNodeTexImage') for m in room.data.materials]
    for m, n in zip(room.data.materials, slots):
        m.node_tree.nodes.active = n

    def run(kind, px, spp, filt=None, denoise=True):
        img = bpy.data.images.new(kind, px, px, float_buffer=True)
        img.colorspace_settings.name = 'Non-Color'
        for n in slots:
            n.image = img
        sc.cycles.samples, sc.cycles.use_denoising = spp, denoise
        t = time.time()
        bpy.ops.object.bake(type=kind, **({'pass_filter': filt} if filt else {}))
        a = np.empty(px * px * 4, np.float32)
        img.pixels.foreach_get(a)
        bpy.data.images.remove(img)
        a = a.reshape(px, px, 4)[..., :3]
        print(f'[room] {kind.lower()} {px} x{spp}: {time.time() - t:.0f}s, mean {a.mean():.3f}', flush=True)
        return a
    color = run('DIFFUSE', size, 4, {'COLOR'}, False)
    emit = run('EMIT', size, 1, None, False)
    for m in room.data.materials:                                             # relief is in the colour already
        for l in list(m.node_tree.links):
            if l.to_socket.name == 'Normal':
                m.node_tree.links.remove(l)
    lit = run('DIFFUSE', size // 2, samples, {'DIRECT', 'INDIRECT'})
    shine = run('GLOSSY', size // 2, samples, {'DIRECT', 'INDIRECT', 'COLOR'})

    def double(a):                                                            # bilinear, twice the size
        n = a.shape[0]
        x = (np.arange(n * 2) + .5) / 2 - .5
        i0 = np.clip(np.floor(x).astype(int), 0, n - 1)
        i1, f = np.clip(i0 + 1, 0, n - 1), np.clip(x - i0, 0, 1).astype(np.float32)
        a = a[i0] * (1 - f)[:, None, None] + a[i1] * f[:, None, None]
        return a[:, i0] * (1 - f)[None, :, None] + a[:, i1] * f[None, :, None]
    px = color * double(lit) + double(shine) + emit
    print(f'[room] together: mean {px.mean():.3f}, over white {(px.max(2) > white).mean():.3f}')
    px = px / white
    px = np.where(px > .8, 1 - .2 * np.exp(-(px - .8) / .2), px)               # roll highlights off instead of clipping them
    c = np.clip(px, 0, 1)
    c = np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
    out = bpy.data.images.new('Light', size, size, float_buffer=False)
    out.colorspace_settings.name = 'sRGB'
    out.pixels.foreach_set(np.concatenate([c, np.ones((*c.shape[:2], 1))], 2).astype(np.float32).reshape(-1))
    out.pack()
    return out


def export(room, glow, img, path, near=2.7):
    """Room = baked picture; Shine = the same, for the floor around the car, so its reflection can show."""
    m = bpy.data.materials.new('Room')
    m.use_nodes = True
    n = m.node_tree.nodes.new('ShaderNodeTexImage')
    n.image = img
    m.node_tree.links.new(n.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    m2 = m.copy()
    m2.name = 'Shine'
    me = room.data
    shine = [abs(p.center.z) < .03 and p.normal.z > .9 and abs(p.center.x) < near and abs(p.center.y) < near + 1.2 for p in me.polygons]
    me.materials.clear()
    me.materials.append(m), me.materials.append(m2)
    me.polygons.foreach_set('material_index', np.array(shine, np.int32))
    for g in glow.data.materials:
        if 'glow' in g:
            g.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = g['glow']
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    room.select_set(True), glow.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=False, export_normals=False,
                              export_animations=False, export_image_format='WEBP', export_image_quality=84)
    print('[room] wrote', os.path.basename(path), os.path.getsize(path) // 1024, 'KB')
