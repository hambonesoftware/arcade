# Shared Blender helpers (primitives, materials, booleans, projection, crumple, export) and the
# three props that aren't road cars: the repo copter, the roadblock barrier and the spike strip.
# The road cars are in build_fleet.py.
#
#   blender -b --python tools/build_cars.py -- [--only copter barrier spikes] [--preview DIR] [--samples N]
#
# Blender axes: +X right, +Y forward, +Z up. glTF export turns +Y into -Z, which is the direction
# the game's vehicles face. Node names the game relies on: Shell (the painted body, with a 'Crumple'
# shape key the game blends in as damage), Body (merged details), Wheel_FL/FR/RL/RR, SirenA/SirenB,
# Rotor/TailRotor (copter), Blink (barrier lamp) and Anchor_* empties: Driver, Smoke, ExhaustL/R,
# Light. The Paint material is recolored per car in traffic.
import bpy, bmesh, os, sys, argparse
from math import sin, cos, pi, copysign, radians, atan2
from mathutils import Vector, noise as mnoise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, 'assets', 'cars')
FONT = 'C:/Windows/Fonts/ariblk.ttf'


def parse_args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--only', nargs='*', default=['copter', 'barrier', 'spikes'])
    p.add_argument('--preview', default='')
    p.add_argument('--samples', type=int, default=10)
    return p.parse_args(a)


# ---------------------------------------------------------------- basics
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def activate(ob):
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)


def apply_mods(ob):
    activate(ob)
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


def apply_xf(ob):
    activate(ob)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def smooth(ob, angle=40, weighted=True):
    activate(ob)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=radians(angle))
    except Exception:
        bpy.ops.object.shade_smooth()
    if weighted:
        md = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        md.keep_sharp = True
        md.weight = 50
        apply_mods(ob)
    return ob


def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


def set_mat(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)
    return ob


def join(objs, name):
    objs = [o for o in objs if o]
    activate(objs[0])
    for o in objs[1:]:
        o.select_set(True)
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


# ---------------------------------------------------------------- materials
MATS = {}


def lin(hexc):
    hexc = hexc.lstrip('#')
    c = [int(hexc[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def mat(name, color='#ffffff', rough=0.5, metal=0.0, coat=0.0, coat_rough=0.06, emit=0.0, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF')
    col = (*lin(color), 1.0)
    b.inputs['Base Color'].default_value = col
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = coat_rough
    if emit:
        b.inputs['Emission Color'].default_value = col
        b.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        for attr, val in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
            try:
                setattr(m, attr, val)
                break
            except Exception:
                pass
    m.diffuse_color = col
    MATS[name] = m
    return m


def common_mats(paint, trim):
    return dict(
        paint=mat('Paint', paint, rough=0.32, coat=1.0),
        trim=mat('PaintTrim', trim, rough=0.32, coat=1.0),
        chrome=mat('Chrome', '#e6e8ee', rough=0.12, metal=1.0),
        rubber=mat('Rubber', '#1e1e22', rough=0.85),
        dark=mat('Dark', '#2a2b31', rough=0.55),
        interior=mat('Interior', '#3a3330', rough=0.8),
        glass=mat('Glass', '#2a3c4a', rough=0.04, metal=0.1, alpha=0.4),
        tint=mat('GlassDark', '#1c2a36', rough=0.06, metal=0.2),
        head=mat('Headlight', '#fff3cf', rough=0.2, emit=4.0),
        tail=mat('Taillight', '#ff3b2f', rough=0.25, emit=3.0),
        white=mat('Letter', '#f6f2e8', rough=0.4),
    )


# ---------------------------------------------------------------- primitives
def _finish(ob, name, m, smooth_angle):
    ob.name = name
    if m:
        set_mat(ob, m)
    apply_xf(ob)
    if smooth_angle:
        smooth(ob, smooth_angle, weighted=False)
    return ob


def sphere(name, m, loc, r, scale=(1, 1, 1), rot=(0, 0, 0), seg=24, rings=12):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=r, location=loc, rotation=rot)
    ob = bpy.context.view_layer.objects.active
    ob.scale = scale
    return _finish(ob, name, m, 80)


def cylinder(name, m, loc, r, depth, rot=(0, 0, 0), scale=(1, 1, 1), verts=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    ob = bpy.context.view_layer.objects.active
    ob.scale = scale
    return _finish(ob, name, m, 40)


def torus(name, m, loc, R, r, rot=(0, 0, 0), scale=(1, 1, 1), seg=28, mseg=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=mseg,
                                     location=loc, rotation=rot)
    ob = bpy.context.view_layer.objects.active
    ob.scale = scale
    return _finish(ob, name, m, 80)


def rbox(name, m, size, loc, rot=(0, 0, 0), r=0.05, seg=2):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    ob = bpy.context.view_layer.objects.active
    ob.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    ob.name = name
    activate(ob)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    md = ob.modifiers.new('bev', 'BEVEL')
    md.width = max(0.002, min(r, min(size) / 2 - 0.002))
    md.segments = seg
    md.limit_method = 'NONE'
    apply_mods(ob)
    if m:
        set_mat(ob, m)
    apply_xf(ob)
    smooth(ob, 35, weighted=True)
    return ob


def rod(name, m, a, b, r, verts=16):
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=(a + b) / 2)
    ob = bpy.context.view_layer.objects.active
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = d.to_track_quat('Z', 'Y')
    return _finish(ob, name, m, 40)


def tube(name, m, pts, r, res=2, caps=True):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.use_fill_caps = caps
    cu.resolution_u = 4
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    for bp, p in zip(sp.bezier_points, pts):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    ob = link(bpy.data.objects.new(name, cu))
    activate(ob)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.view_layer.objects.active
    set_mat(ob, m)
    smooth(ob, 60, weighted=False)
    return ob


def lathe(name, m, profile, segs=40, closed=True, smooth_angle=35):
    """Revolve (axial, radius) points around the X axis."""
    bm = bmesh.new()
    rings = [[bm.verts.new((a, r * cos(2 * pi * i / segs), r * sin(2 * pi * i / segs))) for a, r in profile]
             for i in range(segs)]
    n = len(profile)
    for i in range(segs):
        A, B = rings[i], rings[(i + 1) % segs]
        for j in range(n if closed else n - 1):
            k = (j + 1) % n
            bm.faces.new((A[j], A[k], B[k], B[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = set_mat(mesh_obj(name, bm), m)
    smooth(ob, smooth_angle, weighted=False)
    return ob


def text_mesh(name, txt, m, size, loc, rot):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = txt
    cu.font = bpy.data.fonts.load(FONT, check_existing=True)
    cu.size = size
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.space_character = 1.05
    cu.resolution_u = 2
    ob = link(bpy.data.objects.new(name, cu))
    ob.location = loc
    ob.rotation_euler = rot
    activate(ob)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.view_layer.objects.active
    set_mat(ob, m)
    apply_xf(ob)
    return ob


def leaf(name, m, L, W, thick=0.012):
    N = 28
    pts = []
    for i in range(N + 1):
        t = i / N
        pts.append((W / 2 * sin(pi * t) ** 0.75 * (1 - 0.3 * t), -L / 2 + L * t))
    for i in range(N - 1, 0, -1):
        t = i / N
        pts.append((-W / 2 * sin(pi * t) ** 0.75 * (1 - 0.3 * t), -L / 2 + L * t))
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, 0)) for x, y in pts])
    ob = set_mat(mesh_obj(name, bm), m)
    md = ob.modifiers.new('s', 'SOLIDIFY')
    md.thickness = thick
    md.offset = 1
    apply_mods(ob)
    smooth(ob, 50, weighted=False)
    return ob


# ---------------------------------------------------------------- body loft
def curve(keys):
    if isinstance(keys, (int, float)):
        return lambda y: keys
    ks = sorted(keys)

    def f(y):
        if y <= ks[0][0]:
            return ks[0][1]
        if y >= ks[-1][0]:
            return ks[-1][1]
        i = 0
        while not (ks[i][0] <= y <= ks[i + 1][0]):
            i += 1
        p0, p1, p2, p3 = ks[max(i - 1, 0)][1], ks[i][1], ks[i + 1][1], ks[min(i + 2, len(ks) - 1)][1]
        t = (y - ks[i][0]) / (ks[i + 1][0] - ks[i][0])
        return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
    return f


def loft(name, y0, y1, top, bot, wid, mats, matfn=None, nst=80, nring=64, n=3.0, tumble=0.1,
         pe_plan=3.0, pe_prof=3.0, zc_frac=0.4, cuts=()):
    top, bot, wid = curve(top), curve(bot), curve(wid)
    bm = bmesh.new()
    rings = []
    ym, hl = (y0 + y1) / 2, (y1 - y0) / 2

    def frame(y, u):
        fp = (1 - u ** pe_plan) ** (1 / pe_plan)
        fz = (1 - u ** pe_prof) ** (1 / pe_prof)
        t, b, w = top(y), bot(y), wid(y)
        zc = b + (t - b) * zc_frac
        return zc, zc + (t - zc) * fz, zc - (zc - b) * fz, w * fp

    for i in range(nst):
        s = sin(-pi / 2 + pi * (i + 0.5) / nst)
        y = ym + hl * s
        zc, tt, bb, w = frame(y, abs(s))
        ring = []
        for j in range(nring):
            th = 2 * pi * j / nring
            c, sn = cos(th), sin(th)
            xe = copysign(abs(c) ** (2 / n), c)
            ze = copysign(abs(sn) ** (2 / n), sn)
            z = zc + ze * (tt - zc) if ze >= 0 else zc + ze * (zc - bb)
            ring.append(bm.verts.new((w * xe * (1 - tumble * max(0.0, ze) ** 2), y, z)))
        rings.append(ring)
    for i in range(nst - 1):
        A, B = rings[i], rings[i + 1]
        for j in range(nring):
            k = (j + 1) % nring
            bm.faces.new((A[j], A[k], B[k], B[j]))
    for ring, yend in ((rings[0], y0), (rings[-1], y1)):
        zc = frame(yend, 0.0)[0]
        cz = sum(v.co.z for v in ring) / len(ring)
        c = bm.verts.new((0, yend, (zc + cz) / 2))
        for j in range(nring):
            bm.faces.new((ring[j], ring[(j + 1) % nring], c))
    # Paint splits follow exact planes, so two-tone lines come out straight instead of stair-stepped.
    for co, no in cuts:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(name, bm)
    for m in mats:
        ob.data.materials.append(m)
    if matfn:
        for p in ob.data.polygons:
            p.material_index = matfn(p.center, p.normal)
    return ob


def boolean(ob, cutter, op='DIFFERENCE'):
    """Exact boolean that checks its own result: if the mesh collapses (a known exact-solver
    failure on near-coincident geometry), restore it and retry with a more tolerant solver."""
    before = len(ob.data.polygons)
    backup = ob.data.copy()
    for solver, tolerant in (('EXACT', False), ('EXACT', True), ('MANIFOLD', False), ('FLOAT', False)):
        md = ob.modifiers.new('b', 'BOOLEAN')
        md.operation = op
        md.object = cutter
        try:
            md.solver = solver
        except Exception:
            ob.modifiers.remove(md)
            continue
        if solver == 'EXACT':
            md.use_hole_tolerant = tolerant
            try:
                md.material_mode = 'TRANSFER'
            except Exception:
                pass
        apply_mods(ob)
        after = len(ob.data.polygons)
        if os.environ.get('CARS_DEBUG'):
            print('[bool] %s %s %s (%s%s): %d -> %d faces' % (ob.name, op, cutter.name, solver,
                                                             '+tol' if tolerant else '', before, after))
        if after >= max(50, before * 0.15):
            break
        print('[cars] boolean %s on %s collapsed (%d -> %d) with %s; retrying' % (cutter.name, ob.name, before, after, solver))
        old = ob.data
        ob.data = backup.copy()
        bpy.data.meshes.remove(old)
    bpy.data.meshes.remove(backup)
    bpy.data.objects.remove(cutter, do_unlink=True)
    return ob


def bevel_seams(ob, width=0.02, angle=30, seg=2):
    md = ob.modifiers.new('bev', 'BEVEL')
    md.width = width
    md.segments = seg
    md.limit_method = 'ANGLE'
    md.angle_limit = radians(angle)
    md.harden_normals = False
    apply_mods(ob)
    smooth(ob, 48, weighted=True)
    return ob


def arch(ob, x, y, R, inner=0.42):
    for sx in (-1, 1):
        c = cylinder('arch', None, (sx * (inner + 0.4), y, R), R, 0.8, rot=(0, pi / 2, 0), verts=48)
        boolean(ob, c)


# ---------------------------------------------------------------- placement helpers
def ray(target, origin, direction):
    ok, loc, nor, _ = target.ray_cast(Vector(origin), Vector(direction).normalized())
    return (loc, nor) if ok else (None, None)


def front(target, x, z, sign=1):
    loc, nor = ray(target, (x, sign * 6.0, z), (0, -sign, 0))
    return loc, nor


def side(target, y, z, sign=1):
    loc, nor = ray(target, (sign * 6.0, y, z), (-sign, 0, 0))
    return loc, nor


def project(ob, target, direction, off):
    """Drop every vertex of a (transform-applied) decal onto target along direction."""
    d = Vector(direction).normalized()
    for v in ob.data.vertices:
        loc, _ = ray(target, v.co - d * 0.6, d)
        if loc is not None:
            v.co = loc - d * off
    ob.data.update()
    return ob


def align_to(ob, normal, loc):
    ob.rotation_mode = 'QUATERNION'
    ob.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(normal))
    ob.location = loc
    apply_xf(ob)
    return ob


def anchor(name, loc):
    e = link(bpy.data.objects.new(name, None))
    e.location = loc
    e.empty_display_size = 0.1
    return e


# Dent sites as fractions of the shell's bounding box: (x, y, z, radius / longest side, strength).
# +Y is the nose, so the first two are the front corners that take most ramming.
DENTS = [(0.18, 1.0, 0.55, 0.30, 1.0), (0.82, 0.98, 0.5, 0.22, 0.75), (0.5, 0.0, 0.5, 0.26, 0.8),
         (0.0, 0.42, 0.45, 0.24, 0.9), (1.0, 0.62, 0.5, 0.22, 0.7), (0.5, 0.62, 1.0, 0.2, 0.45)]


def crumple(ob, depth, seed=0.0):
    """Give the painted shell a 'Crumple' shape key (a glTF morph target): dents pressed in
    along the surface normal around DENTS, roughened with noise. The game blends it in as
    a vehicle takes damage."""
    me = ob.data
    lo = Vector((min(v.co.x for v in me.vertices), min(v.co.y for v in me.vertices), min(v.co.z for v in me.vertices)))
    hi = Vector((max(v.co.x for v in me.vertices), max(v.co.y for v in me.vertices), max(v.co.z for v in me.vertices)))
    size = hi - lo
    big = max(size)
    sites = [(lo + Vector((size.x * u, size.y * v, size.z * w)), r * big, a) for u, v, w, r, a in DENTS]
    ob.shape_key_add(name='Basis')
    sk = ob.shape_key_add(name='Crumple', from_mix=False)
    off = Vector((seed, seed * 1.7, seed * 2.3))
    for i, v in enumerate(me.vertices):
        d = 0.0
        for c, r, a in sites:
            dist = (v.co - c).length
            if dist < r:
                d += a * (1 - dist / r) ** 2
        if d <= 0:
            continue
        n = mnoise.noise(v.co * 6.0 + off)
        sk.data[i].co = v.co - v.normal * depth * min(d, 1.4) * (0.7 + 0.6 * n)
    return ob


def tint_windows(body, M, cuts):
    """Recessed dark windows: each cutter carries the tint material onto the faces it opens."""
    for size, loc, rot in cuts:
        boolean(body, rbox('win', M['tint'], size, loc, rot=rot, r=0.07))


# ---------------------------------------------------------------- repo copter
def build_copter():
    M = common_mats('#2f4f9a', '#f4f1ea')
    body = loft('Body', -1.05, 1.1,
                top=[(-1.05, 0.3), (-0.55, 0.62), (0.3, 0.66), (0.8, 0.42), (1.1, 0.04)],
                bot=[(-1.05, -0.12), (-0.45, -0.55), (0.55, -0.55), (1.1, -0.16)],
                wid=[(-1.05, 0.34), (-0.3, 0.66), (0.5, 0.62), (1.1, 0.3)],
                mats=[M['paint'], M['trim']], matfn=lambda c, nrm: 1 if c.z < -0.22 else 0,
                nst=48, nring=44, n=2.3, tumble=0.05, pe_plan=2.2, pe_prof=2.2, zc_frac=0.45,
                cuts=[((0, 0, -0.22), (0, 0, 1))])
    tint_windows(body, M, [((1.3, 0.7, 0.5), (0, 0.85, 0.3), (0.55, 0, 0))] +
                 [((0.3, 0.7, 0.42), (sx * 0.6, 0.3, 0.2), (0, 0, 0)) for sx in (-1, 1)])
    bevel_seams(body, 0.02)
    parts = [body]
    parts.append(rod('boom', M['paint'], (0, -0.85, 0.2), (0, -2.75, 0.42), 0.13, verts=20))
    parts.append(rod('boomTip', M['paint'], (0, -2.6, 0.4), (0, -2.9, 0.46), 0.08, verts=16))
    parts.append(rbox('fin', M['paint'], (0.07, 0.42, 0.62), (0, -2.8, 0.7), rot=(-0.3, 0, 0), r=0.03))
    parts.append(rbox('stab', M['paint'], (0.86, 0.24, 0.06), (0, -2.5, 0.38), r=0.02))
    for sx in (-1, 1):
        t = text_mesh('letters', 'REPO', M['white'], 0.16, (sx * 0.14, -1.85, 0.34), (pi / 2, 0, sx * pi / 2))
        parts.append(t)
        parts.append(tube('skid', M['dark'], [(sx * 0.56, -0.95, -0.82), (sx * 0.56, 0.6, -0.82), (sx * 0.56, 0.98, -0.72)], 0.04))
        for y in (-0.45, 0.4):
            parts.append(rod('strut', M['dark'], (sx * 0.56, y, -0.82), (sx * 0.32, y, -0.45), 0.03, verts=8))
    parts.append(cylinder('mast', M['dark'], (0, 0.0, 0.78), 0.07, 0.3))
    parts.append(rbox('engine', M['paint'], (0.6, 0.8, 0.22), (0, -0.3, 0.68), r=0.1))
    # Searchlight under the nose
    parts.append(sphere('searchPod', M['chrome'], (0, 0.75, -0.48), 0.11, scale=(1, 1, 0.8), seg=16, rings=8))
    parts.append(cylinder('searchLens', M['head'], (0, 0.75, -0.58), 0.08, 0.03))
    sa = rbox('SirenA', mat('SirenRed', '#ff3b2f', rough=0.25, emit=3.0), (0.3, 0.22, 0.1), (-0.22, 0.2, -0.6), r=0.04)
    sb = rbox('SirenB', mat('SirenBlue', '#3a6bff', rough=0.25, emit=3.0), (0.3, 0.22, 0.1), (0.22, 0.2, -0.6), r=0.04)
    blades = mat('Blade', '#25262b', rough=0.5)
    rotor = [sphere('hub', M['chrome'], (0, 0, 0.94), 0.1, seg=14, rings=8)]
    for k in range(4):
        a = k * pi / 2
        rotor.append(rbox('blade', blades, (1.9, 0.17, 0.03), (cos(a) * 0.98, sin(a) * 0.98, 0.95), rot=(0.06, 0, a), r=0.012, seg=1))
    rotor = join(rotor, 'Rotor')
    tail = [sphere('thub', M['chrome'], (0.12, -2.86, 0.62), 0.05, seg=10, rings=6)]
    for k in range(2):
        tail.append(rbox('tblade', blades, (0.02, 0.07, 0.62), (0.13, -2.86, 0.62), rot=(k * pi / 2, 0, 0), r=0.008, seg=1))
    tail = join(tail, 'TailRotor')
    for ob, o in ((rotor, (0, 0, 0.94)), (tail, (0.12, -2.86, 0.62))):
        bpy.context.scene.cursor.location = o
        activate(ob)
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = (0, 0, 0)
    body = join(parts, 'Body')
    return dict(objs=[body, rotor, tail, sa, sb, anchor('Anchor_Light', (0, 0.75, -0.6))], center=(0, -0.8, 0.1), size=4.2)


# ---------------------------------------------------------------- roadblock pieces
def build_barrier():
    orange = mat('StripeA', '#ff7a22', rough=0.45, coat=0.4)
    white = mat('StripeB', '#f8f4ea', rough=0.45, coat=0.4)
    legm = mat('Leg', '#e9e2d0', rough=0.6)
    dark = mat('Dark', '#2a2b31', rough=0.55)
    parts = []
    for z in (0.95, 0.58):
        for i in range(8):
            x = -0.84 + 0.24 * i
            parts.append(rbox('stripe', orange if i % 2 == 0 else white, (0.24, 0.05, 0.2), (x + 0.12, 0, z), r=0.012, seg=1))
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(rod('leg', legm, (sx * 0.72, 0, 1.0), (sx * 0.8, sy * 0.34, 0.02), 0.035, verts=10))
            parts.append(rbox('foot', dark, (0.12, 0.12, 0.05), (sx * 0.8, sy * 0.34, 0.025), r=0.02))
        parts.append(rod('brace', legm, (sx * 0.78, -0.18, 0.42), (sx * 0.78, 0.18, 0.42), 0.025, verts=8))
    parts.append(cylinder('lampBase', dark, (0.62, 0, 1.12), 0.07, 0.1))
    body = join(parts, 'Body')
    blink = sphere('Blink', mat('BlinkAmber', '#ffb21f', rough=0.25, emit=3.0), (0.62, 0, 1.23), 0.085, scale=(1, 1, 1.1), seg=16, rings=10)
    return dict(objs=[body, blink], center=(0, 0, 0.6), size=1.9)


def build_spikes():
    yellow = mat('StripeA', '#ffd21f', rough=0.45, coat=0.3)
    black = mat('Dark', '#2a2b31', rough=0.55)
    steel = mat('Chrome', '#e6e8ee', rough=0.15, metal=1.0)
    parts = []
    n = 12
    for i in range(n):
        x = -1.5 + 3.0 * (i + 0.5) / n
        rz = 0.35 if i % 2 else -0.35
        parts.append(rbox('plate', yellow if i % 2 else black, (0.27, 0.2, 0.035), (x, 0, 0.03), rot=(0, 0, rz), r=0.01, seg=1))
        for k in (-1, 0, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.022, radius2=0.0, depth=0.1, location=(x + k * 0.07, k * 0.05, 0.095))
            parts.append(_finish(bpy.context.view_layer.objects.active, 'spike', steel, 0))
    for sx in (-1, 1):
        parts.append(rbox('end', black, (0.1, 0.26, 0.07), (sx * 1.54, 0, 0.04), r=0.02))
    body = join(parts, 'Body')
    return dict(objs=[body], center=(0, 0, 0.1), size=3.2)


# ---------------------------------------------------------------- export & preview
def export(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_texcoords=True, export_normals=True, export_yup=True, export_extras=True,
                              export_cameras=False, export_lights=False)


def preview(name, info, outdir, samples):
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    scn.render.resolution_x, scn.render.resolution_y = 720, 480
    w = bpy.data.worlds.new('w')
    scn.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = w.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (*lin('#b9d4ee'), 1)
    bg.inputs[1].default_value = 0.9
    sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')))
    sun.data.energy = 4.0
    sun.data.angle = radians(6)
    sun.rotation_euler = (radians(50), radians(10), radians(140))
    fill = link(bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'AREA')))
    fill.data.energy = 400
    fill.data.size = 4
    fill.location = (-4, 3, 4)
    fill.rotation_euler = (Vector((0, 0, 0.5)) - fill.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    ground = bpy.context.view_layer.objects.active
    set_mat(ground, mat('Ground', '#9fb98a', rough=0.95))
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
    cam.data.lens = 50
    scn.camera = cam
    c = Vector(info['center'])
    for tag, d in (('front', Vector((1.0, 1.1, 0.55))), ('rear', Vector((-1.0, -1.2, 0.5))), ('side', Vector((1.0, 0.05, 0.25)))):
        cam.location = c + d.normalized() * info['size'] * 2.2
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(outdir, '%s-%s.png' % (name, tag))
        bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    builders = dict(copter=build_copter, barrier=build_barrier, spikes=build_spikes)
    for name in args.only:
        reset()
        info = builders[name]()
        path = os.path.join(OUT, name + '.glb')
        export(info['objs'], path)
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in info['objs'] if o.type == 'MESH')
        print('[cars] %s -> %s (%d tris)' % (name, path, tris))
        if args.preview:
            preview(name, info, args.preview, args.samples)


if __name__ == '__main__':
    main()
