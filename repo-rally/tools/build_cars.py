# Builds Repo Rally's vehicles in Blender and exports them as GLB.
#
#   blender -b --python tools/build_cars.py -- [--only kart van truck] [--preview DIR] [--samples N]
#
# Bodies are lofted shells (superellipse cross-sections along the car's length), with
# fender pods unioned on, wheel arches / cockpits / windows cut by exact booleans, and
# every hard seam beveled. Blender axes: +X right, +Y forward, +Z up. glTF export turns
# +Y into -Z, which is the direction the game's vehicles face.
#
# Node names the game relies on: Body (merged details), Shell (the painted body, with a
# 'Crumple' shape key the game blends in as damage), Wheel_FL/FR/RL/RR (+ Wheel_ML/MR on the
# truck), SirenA/SirenB, Rotor/TailRotor (copter), Blink (barrier lamp) and Anchor_* empties:
# Driver, Smoke (bonnet), ExhaustL/R (kart nitro), Light (copter searchlight).
# Material names: Paint (recolored for traffic), PaintTrim, Glass, Taillight (brake lights), ...
#
# Vehicles: kart, van, truck, bruiser (heavy, charges head-on), hatch + pickup (traffic),
# copter, barrier + spikes (roadblock pieces).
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
    p.add_argument('--only', nargs='*', default=['kart', 'van', 'truck', 'bruiser', 'hatch', 'pickup',
                                                  'copter', 'barrier', 'spikes'])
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


def pod(m, center, radii, zcut):
    s = sphere('pod', m, center, 1.0, scale=radii, seg=36, rings=18)
    return boolean(s, rbox('podCut', None, (2.0, 3.0, 2.0), (center[0], center[1], zcut - 1.0), r=0.01, seg=1))


def ground_trim(ob, z):
    c = rbox('trim', None, (6, 8, 2), (0, 0, z - 1), r=0.01, seg=1)
    return boolean(ob, c)


def arch(ob, x, y, R, inner=0.42):
    for sx in (-1, 1):
        c = cylinder('arch', None, (sx * (inner + 0.4), y, R), R, 0.8, rot=(0, pi / 2, 0), verts=48)
        boolean(ob, c)


# ---------------------------------------------------------------- placement helpers
def ray(target, origin, direction):
    ok, loc, nor, _ = target.ray_cast(Vector(origin), Vector(direction).normalized())
    return (loc, nor) if ok else (None, None)


def surf(target, x, y, z=6.0):
    loc, nor = ray(target, (x, y, z), (0, 0, -1))
    return loc, nor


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


def strip_decal(name, m, target, x0, x1, y0, y1, nx=4, ny=28, off=0.003):
    """A flat grid dropped onto the target from above: crisp-edged stripes and panels."""
    bm = bmesh.new()
    g = [[bm.verts.new((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 5.0)) for j in range(ny + 1)]
         for i in range(nx + 1)]
    for i in range(nx):
        for j in range(ny):
            bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
    ob = set_mat(mesh_obj(name, bm), m)
    project(ob, target, (0, 0, -1), off)
    smooth(ob, 60, weighted=False)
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


# ---------------------------------------------------------------- wheels
def wheel(name, loc, R, hw, rim_col, petal_col, flower=True):
    side_ = 1 if loc[0] >= 0 else -1
    rub = mat('Rubber', '#1e1e22', rough=0.85)
    rim = mat('Rim_' + rim_col, rim_col, rough=0.18, metal=0.85)
    q = [(-0.80, 0.64), (-0.97, 0.72), (-1.0, 0.82), (-0.97, 0.91), (-0.86, 0.965), (-0.68, 1.0),
         (-0.08, 1.0), (-0.04, 0.972), (0.04, 0.972), (0.08, 1.0),
         (0.68, 1.0), (0.86, 0.965), (0.97, 0.91), (1.0, 0.82), (0.97, 0.72), (0.80, 0.64)]
    tire = lathe(name + '_tire', rub, [(a * hw, r * R) for a, r in q], segs=32)
    # Tread blocks: shallow lugs across the crown.
    parts = [tire]
    for i in range(18):
        a = 2 * pi * (i + 0.5) / 18
        lug = rbox(name + '_lug', rub, (hw * 1.5, 0.05 * R, 0.035 * R),
                   (0, cos(a) * R * 0.995, sin(a) * R * 0.995), rot=(a, 0, 0), r=0.008, seg=1)
        parts.append(lug)
    p = [(-0.7, 0.66), (0.55, 0.66), (0.72, 0.62), (0.66, 0.56), (0.30, 0.46), (0.26, 0.30),
         (0.40, 0.22), (0.46, 0.12), (0.46, 0.06), (-0.7, 0.06)]
    parts.append(lathe(name + '_rim', rim, [(a * hw, r * R) for a, r in p], segs=28, smooth_angle=30))
    if flower:
        pet = mat('Petal_' + petal_col, petal_col, rough=0.35, coat=0.6)
        for i in range(5):
            a = 2 * pi * i / 5 + pi / 2
            ob = sphere(name + '_petal', pet, (0.40 * hw, cos(a) * 0.27 * R, sin(a) * 0.27 * R), 0.15 * R,
                        scale=(0.35, 0.62, 1.0), rot=(a - pi / 2, 0, 0), seg=10, rings=6)
            parts.append(ob)
        parts.append(sphere(name + '_cap', mat('PetalCenter', '#ffc93a', rough=0.3, coat=0.6),
                            (0.50 * hw, 0, 0), 0.12 * R, scale=(0.45, 1, 1), seg=12, rings=6))
    else:
        parts.append(sphere(name + '_cap', rim, (0.48 * hw, 0, 0), 0.16 * R, scale=(0.4, 1, 1), seg=12, rings=6))
        for i in range(5):
            a = 2 * pi * i / 5
            parts.append(sphere(name + '_nut', rim, (0.42 * hw, cos(a) * 0.3 * R, sin(a) * 0.3 * R), 0.035 * R,
                                seg=6, rings=4))
    w = join(parts, name)
    if side_ < 0:
        w.rotation_euler = (0, 0, pi)
        apply_xf(w)
    # Origin at the hub so the game can spin and steer it.
    w.location = loc
    return w


# ---------------------------------------------------------------- kart
def sprint_wheel(name, loc, radius, width):
    """Low profile tyre with paired grooves, recessed barrel and five forged spokes."""
    tire = mat('Rubber')
    alloy = mat('Alloy', '#cebd97', rough=0.22, metal=0.84)
    profile = [(-.85,.70),(-1,.81),(-.96,.94),(-.78,1),
               (-.4,1),(-.36,.955),(-.30,.955),(-.26,1),
               (.26,1),(.30,.955),(.36,.955),(.4,1),(.78,1),(.96,.94),(1,.81),(.85,.70)]
    parts = [lathe('rubber', tire, [(x*width,r*radius) for x,r in profile], segs=32),
             lathe('lip', alloy, [(x*width,r*radius) for x,r in
                   [(-.85,.72),(.94,.72),(.96,.65),(.78,.63),(-.85,.65)]], segs=32),
             cylinder('rotor', mat('Dark'), (0,0,0), radius*.59, .045, rot=(0,pi/2,0)),
             cylinder('hub', alloy, (.63*width,0,0), radius*.19, width*.52, rot=(0,pi/2,0))]
    for i in range(5):
        a = i*2*pi/5
        parts.append(rbox('spoke', alloy, (.036, radius*.61, .044),
                          (.69*width, .4*radius*cos(a), .4*radius*sin(a)),
                          rot=(a,0,.14), r=.006, seg=1))
    wheel_obj = join(parts, name)
    if loc[0] < 0:
        wheel_obj.rotation_euler.z = pi
        apply_xf(wheel_obj)
    wheel_obj.location = loc
    return wheel_obj


def aero_kit(parts, M):
    """Rear light bridge, diffuser, aerofoil and chin spoiler. Blender +Y is forward."""
    dark, red, cream = M['dark'], M['paint'], M['trim']
    graphite = mat('Graphite', '#313342', rough=.28, metal=.48, coat=.45)
    # Packed twill swatch, tiled in object space at the same scale on every aero part.
    image = bpy.data.images.new('Twill', width=32, height=32, alpha=False)
    pixels = []
    for y in range(32):
        for x in range(32):
            strand = x if (x//4 + y//4) % 4 < 2 else y
            tone = (.15, .23, .25, .19)[strand % 4]
            pixels.extend((tone*.88, tone*.93, tone, 1))
    image.pixels[:] = pixels
    image.pack()
    nodes = graphite.node_tree
    tex = nodes.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nodes.links.new(tex.outputs['Color'], nodes.nodes['Principled BSDF'].inputs['Base Color'])
    lens = mat('Lens', '#850e20', rough=.16, coat=1)
    def panel(name, m, size, xyz, edge=.012, pitch=0):
        ob = rbox(name, m, size, xyz, r=edge, rot=(pitch,0,0))
        if m == graphite:
            uv = ob.data.uv_layers.active
            for face in ob.data.polygons:
                axis = max(range(3), key=lambda k: abs(face.normal[k]))
                for i in face.loop_indices:
                    v = ob.data.vertices[ob.data.loops[i].vertex_index].co
                    uv.data[i].uv = (v[(axis+1)%3]*5, v[(axis+2)%3]*5)
        parts.append(ob)
    panel('rear apron', red, (1.36,.23,.32), (0,-1.275,.39), .09)
    panel('lamp bridge', graphite, (1.10,.12,.196), (0,-1.354,.465), .055)
    panel('valance', dark, (1.07,.25,.146), (0,-1.305,.227), .046)
    panel('plate', cream, (.32,.016,.106), (0,-1.418,.46), .007)
    parts.append(text_mesh('plate letters','FOX 07',dark,.073,(0,-1.428,.46),(pi/2,0,0)))
    for x in (-.46,-.21,-.07,.07,.21,.46):
        panel('strake', graphite, (.018,.26,.11), (x,-1.32,.163), .006, -.14)
    for sign in (-1,1):
        for x, r in ((.424,.072),(.261,.057)):
            center = (sign*x,-1.42,.468)
            parts.append(cylinder('lens', lens, center, r, .025, rot=(pi/2,0,0)))
            parts.append(torus('tail ring', M['tail'], (sign*x,-1.436,.468),
                               r*.78,.012,rot=(pi/2,0,0),seg=24,mseg=6))
        x = sign*.333
        parts.append(cylinder('tip', M['chrome'], (x,-1.375,.232), .074,.2,rot=(pi/2,0,0)))
        parts.append(cylinder('bore', M['rubber'], (x,-1.477,.232), .060,.006,rot=(pi/2,0,0)))
        panel('pylon', graphite, (.042,.081,.288), (sign*.415,-1.328,.677), .012,.59)
        panel('end fence', red, (.031,.245,.112), (sign*.684,-1.423,.831), .014,-.14)
        panel('sill', graphite, (.162,1.16,.078), (sign*.668,.04,.145), .028)
        panel('canard', red, (.265,.21,.112), (sign*.437,1.464,.258), .042)
        panel('brake duct', dark, (.185,.033,.066), (sign*.437,1.565,.265), .016)
        panel('running light', M['head'], (.127,.016,.014), (sign*.437,1.583,.28), .005)
    panel('wing', graphite, (1.38,.202,.045), (0,-1.423,.818), .021,-.14)
    panel('wing piping', cream, (1.33,.021,.019), (0,-1.518,.837), .008)
    panel('lower intake', dark, (.73,.158,.084), (0,1.489,.244), .032)
    panel('splitter', graphite, (1.37,.258,.052), (0,1.465,.183), .023)


def build_kart():
    M = common_mats('#ce2531', '#fff1d6')
    leather = mat('Leather', '#292636', rough=0.55, coat=0.3)
    leafm = mat('Leaf', '#5fbf4a', rough=0.35, coat=0.5)
    Rf, Rr, hwf, hwr, X, YF, YR = .29, .325, .133, .154, .626, .93, -.845
    # A continuous shoulder runs from the wide tail to the low nose.
    body = loft('Body', -1.29, 1.555,
                top=[(-1.29,.57),(-.9,.698),(-.42,.665),(.4,.632),(.92,.663),(1.32,.51),(1.555,.39)],
                bot=.116, wid=[(-1.29,.79),(-.86,.81),(-.12,.70),(.44,.71),(.95,.817),(1.555,.74)],
                mats=[M['paint']], nst=84, nring=56, n=4.2, tumble=.085,
                pe_plan=6, pe_prof=5, zc_frac=.39)
    for v in body.data.vertices:
        x,y,z = v.co
        # Raise the quarters locally without lifting the bonnet or the beltline.
        ridge = max(0, 1-((abs(x)-.558)/.34)**2)**2
        v.co.z += ridge * max(0,(z-.34)/.32) * (
            .098*max(0,1-((y-YF)/.57)**2)**2 + .105*max(0,1-((y-YR)/.62)**2)**2)
    body.data.update()
    for y,r in [(YF,Rf),(YR,Rr)]:
        for sx in (-1,1):
            boolean(body, cylinder('well', M['rubber'], (sx*.81,y,r), r+.043,
                                   .81, rot=(0,pi/2,0), verts=48))
    boolean(body, rbox('cockpit', M['interior'], (0.78, 1.0, 0.9), (0, -0.2, 0.93), r=0.16, seg=4))
    ground_trim(body, .135)
    bevel_seams(body, 0.022)

    parts = [body]
    # Cream racing stripe, laid onto the hood and the rear deck.
    parts.append(strip_decal('stripeF', M['trim'], body, -0.1, 0.1, 0.69, 1.49))
    parts.append(strip_decal('stripeR', M['trim'], body, -0.1, 0.1, -1.225, -0.74, ny=12))
    # Seat
    parts.append(rbox('seat', leather, (0.66, 0.56, 0.13), (0, -0.36, 0.54), r=0.06))
    parts.append(rbox('seatBack', leather, (0.64, 0.15, 0.4), (0, -0.62, 0.74), rot=(-0.14, 0, 0), r=0.07))
    for x in (-0.2, 0, 0.2):
        parts.append(rbox('tuft', mat('LeatherDark', '#5c3520', rough=0.6), (0.012, 0.02, 0.28),
                          (x, -0.545, 0.75), rot=(-0.14, 0, 0), r=0.005, seg=1))
    # Paw centres in build_chars.build_fox sit at (+/- .17, .34, .80).
    hub = Vector((0,.34,.8))
    tilt = radians(53)
    parts.append(rod('column', M['dark'], (0,.479,.605), hub, .025))
    rim = torus('steer', M['dark'], hub, .16, .021, rot=(tilt,0,0))
    parts.append(rim)
    for angle in (0, pi, -pi/2):
        end = hub + .16*Vector((cos(angle), sin(angle)*cos(tilt), sin(angle)*sin(tilt)))
        parts.append(rod('spoke', M['dark'], hub, end, .014))
    parts.append(sphere('horn', M['chrome'], hub, .04, scale=(1,.5,1), rot=(tilt,0,0)))
    # Keep the entire pane ahead of the rim, even with the curved sides.
    nx, nv, rake, h = 18, 4, .128, .329
    bm = bmesh.new()
    grid = []
    top_pts = []
    for i in range(nx + 1):
        u = -1 + 2 * i / nx
        x, yb = u * .452, .675 - .048 * u * u
        base, _ = surf(body, x, yb)
        zb = (base.z if base else 0.62) - 0.01
        col = [bm.verts.new((x, yb - rake * v / nv, zb + h * v / nv)) for v in range(nv + 1)]
        grid.append(col)
        top_pts.append((x, yb - rake, zb + h))
    for i in range(nx):
        for v in range(nv):
            bm.faces.new((grid[i][v], grid[i + 1][v], grid[i + 1][v + 1], grid[i][v + 1]))
    ws = set_mat(mesh_obj('windshield', bm), M['glass'])
    md = ws.modifiers.new('s', 'SOLIDIFY')
    md.thickness = 0.01
    apply_mods(ws)
    smooth(ws, 60, weighted=False)
    windshield = ws
    clearance = min(v.co.y for v in ws.data.vertices) - max(v.co.y for v in rim.data.vertices)
    if clearance < .04:
        raise ValueError(f'Steering wheel too close to windshield: {clearance:.4f}')
    print(f'[cars] steering to glass longitudinal clearance: {clearance:.4f}')
    parts.append(tube('wsRail', M['chrome'], top_pts[::3], 0.016))
    for i in (0, nx):
        x, y, z = top_pts[i]
        parts.append(rod('wsPost', M['chrome'], (x, y + rake, z - h), top_pts[i], 0.016))
    aero_kit(parts, M)
    for sign in (-1, 1):
        parts.append(strip_decal('pinstripe', M['trim'], body, sign*.134-.01, sign*.134+.01, .69, 1.49, nx=1))
    # Swept dark headlamp beds with two narrow blades following the bonnet.
    for sx in (-1, 1):
        def lamp_strip(name, m, start, end, y0, y1, lift):
            ob = strip_decal(name, m, body, start, end, y0, y1, nx=10, ny=5, off=lift)
            for v in ob.data.vertices:
                v.co.y -= (abs(v.co.x)-.32)*.38
                v.co.x *= sx
                hit, normal = surf(body, v.co.x, v.co.y)
                if hit is not None:
                    v.co.z = hit.z + lift
            if sx < 0:
                ob.data.flip_normals()
            ob.data.update()
            parts.append(ob)
        lamp_strip('light bed', M['tint'], .297,.59,1.34,1.485,.006)
        for y in (1.376,1.43):
            lamp_strip('blade', M['head'], .317,.574,y,y+.021,.012)
        # Recessed louvres beside each hood stripe.
        for i in range(4):
            y = .77+i*.068
            parts.append(strip_decal('vent', M['dark'], body, sx*.301-.084, sx*.301+.084,
                                     y, y+.041, nx=5, ny=2, off=.006))
    # Hood leaf emblem
    loc, nrm = surf(body, 0, 1.13)
    parts.append(align_to(leaf('hoodLeaf', leafm, 0.34, 0.17), nrm, loc + nrm * 0.006))
    # Door roundels with a number, chrome side spears, mirror, fuel cap
    for sx in (-1, 1):
        loc, nrm = side(body, -0.12, 0.47, sx)
        parts.append(align_to(cylinder('roundel', M['white'], (0, 0, 0), 0.115, 0.012), nrm, loc + nrm * 0.004))
        num = text_mesh('num', '7', M['dark'], 0.17, (sx * 0.9, -0.12, 0.465),
                        (pi / 2, 0, sx * pi / 2))
        parts.append(project(num, body, (-sx, 0, 0), 0.018))
        spear = []
        for i in range(7):
            y = -0.42 + 0.66 * i / 6
            l2, _ = side(body, y, 0.33, sx)
            if l2 is not None:
                spear.append((l2.x + sx * 0.01, y, 0.33))
        parts.append(tube('spear', M['chrome'], spear, 0.011))
    base, _ = surf(body, -0.46, 0.42)
    mz = base.z if base else 0.6
    parts.append(rod('mirrorStalk', M['chrome'], (-0.44, 0.4, mz), (-0.52, 0.4, mz + 0.12), 0.012))
    parts.append(sphere('mirror', M['paint'], (-0.55, 0.4, mz + 0.14), 0.06, scale=(1.2, 0.5, 0.75)))
    parts.append(cylinder('mirrorGlass', M['chrome'], (-0.55, 0.37, mz + 0.14), 0.05, 0.01, rot=(pi / 2, 0, 0), scale=(1.2, 0.75, 1)))
    loc, nrm = surf(body, 0.3, -0.86)
    parts.append(align_to(cylinder('fuel', M['chrome'], (0, 0, 0), 0.05, 0.02), nrm, loc))

    shell = parts[0]
    shell.name = 'Shell'
    body = join(parts[1:], 'Body')
    crumple(shell, 0.07, 1.0)
    anchors = [anchor('Anchor_ExhaustL', (-.333,-1.48,.232)), anchor('Anchor_ExhaustR', (.333,-1.48,.232)),
               anchor('Anchor_Smoke', (0, 0.75, 0.62))]
    wheels = [sprint_wheel('Wheel_' + axle + side_name, (sx*X, y, radius), radius, width)
              for axle, y, radius, width in [('F', YF, Rf, hwf), ('R', YR, Rr, hwr)]
              for side_name, sx in [('L', -1), ('R', 1)]]
    return dict(objs=[shell, body, windshield] + anchors + wheels, center=(0, 0, 0.5), size=2.85)


# ---------------------------------------------------------------- van
def build_van():
    M = common_mats('#2f4f9a', '#f4f1ea')
    jacket = mat('Jacket', '#2f55b8', rough=0.8)
    X, YF, YR, R, hw = 0.64, 0.84, -0.82, 0.32, 0.14

    # Classic bus two-tone: white above the belt line, dipping into a V on the nose.
    def vmat(c, nrm):
        line = min(1.0, 0.74 + 0.54 * abs(c.x)) if c.y > 1.15 else 1.0
        return 1 if c.z > line else 0
    body = loft('Body', -1.34, 1.44,
                top=[(-1.34, 1.48), (-1.0, 1.57), (0.55, 1.57), (0.95, 1.52), (1.2, 1.3), (1.44, 1.02)],
                bot=0.26,
                wid=[(-1.34, 0.7), (1.0, 0.7), (1.44, 0.66)],
                mats=[M['paint'], M['trim']], matfn=vmat,
                nst=70, nring=48, n=4.5, tumble=0.1, pe_plan=6, pe_prof=4, zc_frac=0.45,
                cuts=[((0, 0, 1.0), (0, 0, 1)), ((0, 0, 0.74), (-0.54, 0, 1)), ((0, 0, 0.74), (0.54, 0, 1))])
    arch(body, X, YF, R + 0.05, inner=0.44)
    arch(body, X, YR, R + 0.05, inner=0.44)
    ground_trim(body, 0.25)
    # Cab: hollow it out, then open the windshield and the front side windows into it.
    boolean(body, rbox('cab', M['interior'], (1.18, 0.82, 0.82), (0, 0.62, 1.03), r=0.12))
    ang = 0.72
    boolean(body, rbox('wsCut', M['interior'], (1.12, 0.6, 0.3), (0, 1.1, 1.3), rot=(ang, 0, 0), r=0.07))
    for sx in (-1, 1):
        boolean(body, rbox('sideCut', M['interior'], (0.5, 0.48, 0.34), (sx * 0.62, 0.68, 1.2), r=0.08))
        for y in (-0.18, -0.8):
            boolean(body, rbox('cargoWin', M['tint'], (0.2, 0.5, 0.32), (sx * 0.73, y, 1.22), r=0.08))
    boolean(body, rbox('rearWin', M['tint'], (0.9, 0.2, 0.3), (0, -1.38, 1.2), r=0.08))
    bevel_seams(body, 0.02)

    parts = [body]
    # Pane tilted like the cutter, so its thin axis runs along the cutter's depth axis.
    glass = [rbox('wsGlass', M['glass'], (1.08, 0.012, 0.27), (0, 1.04, 1.25), rot=(ang, 0, 0), r=0.006, seg=1)]
    for sx in (-1, 1):
        glass.append(rbox('sideGlass', M['glass'], (0.012, 0.44, 0.3), (sx * 0.64, 0.68, 1.2), r=0.006, seg=1))
    # Cab interior: dash, wheel, driver's body
    parts.append(rbox('dash', M['dark'], (1.12, 0.16, 0.16), (0, 0.98, 0.98), r=0.05))
    parts.append(rod('column', M['dark'], (-0.25, 0.98, 0.95), (-0.25, 0.86, 1.02), 0.025))
    parts.append(torus('steer', M['dark'], (-0.25, 0.85, 1.03), 0.15, 0.024, rot=(radians(50), 0, 0)))
    parts.append(sphere('driverBody', jacket, (-0.25, 0.55, 0.84), 0.27, scale=(1, 0.85, 1.1)))
    parts.append(rbox('seats', mat('Seat', '#6b4a36', rough=0.6), (1.1, 0.2, 0.5), (0, 0.32, 0.92), r=0.07))
    # Face: big round headlights, chrome bumper, emblem
    for sx in (-1, 1):
        loc, _ = front(body, sx * 0.42, 0.72)
        y = loc.y if loc else 1.38
        parts.append(torus('lampBezel', M['chrome'], (sx * 0.42, y + 0.01, 0.72), 0.12, 0.025, rot=(pi / 2, 0, 0)))
        parts.append(sphere('lampLens', M['head'], (sx * 0.42, y - 0.005, 0.72), 0.11, scale=(1, 0.42, 1)))
    loc, _ = front(body, 0, 0.98)
    if loc is not None:
        parts.append(torus('emblem', M['chrome'], (0, loc.y + 0.005, 0.98), 0.08, 0.016, rot=(pi / 2, 0, 0)))
        parts.append(cylinder('emblemFace', M['dark'], (0, loc.y - 0.005, 0.98), 0.075, 0.02, rot=(pi / 2, 0, 0)))
    for sign, z in ((1, 0.36), (-1, 0.36)):
        loc, _ = front(body, 0, z, sign)
        y = loc.y if loc else sign * 1.4
        parts.append(rbox('bumper', M['chrome'], (1.46, 0.14, 0.16), (0, y + sign * 0.03, z), r=0.065))
    # Grille slats between the lights
    loc, _ = front(body, 0, 0.6)
    y = loc.y if loc else 1.4
    for z in (0.54, 0.6, 0.66):
        parts.append(rbox('slat', M['chrome'], (0.4, 0.03, 0.025), (0, y + 0.005, z), r=0.01, seg=2))
    # Rear: tall taillights and an "IOU" plate
    for sx in (-1, 1):
        loc, _ = front(body, sx * 0.55, 0.72, -1)
        y = loc.y if loc else -1.32
        parts.append(rbox('tail', M['tail'], (0.1, 0.05, 0.26), (sx * 0.55, y, 0.72), r=0.03))
    loc, _ = front(body, 0, 0.58, -1)
    y = loc.y if loc else -1.32
    parts.append(rbox('plate', M['white'], (0.36, 0.03, 0.16), (0, y - 0.01, 0.58), r=0.015, seg=2))
    parts.append(text_mesh('plateTxt', 'IOU', M['dark'], 0.1, (0, y - 0.03, 0.575), (pi / 2, 0, pi)))
    # Lettering on both flanks, wrapped onto the body
    for sx in (-1, 1):
        t = text_mesh('letters', 'REPO CREW', M['white'], 0.2, (sx * 0.8, -0.12, 0.78), (pi / 2, 0, sx * pi / 2))
        parts.append(project(t, body, (-sx, 0, 0), 0.006))
        stripe = []
        for i in range(9):
            y2 = -1.2 + 2.5 * i / 8
            l2, _ = side(body, y2, 1.0, sx)
            if l2 is not None:
                stripe.append((l2.x + sx * 0.012, y2, 1.0))
        parts.append(tube('belt', M['chrome'], stripe, 0.014))
        parts.append(rod('mirrorStalk', M['dark'], (sx * 0.66, 1.05, 1.08), (sx * 0.84, 1.08, 1.14), 0.018))
        parts.append(rbox('mirror', M['dark'], (0.06, 0.1, 0.18), (sx * 0.86, 1.08, 1.16), r=0.03))
        parts.append(rbox('handle', M['chrome'], (0.03, 0.14, 0.035), (sx * 0.71, 0.5, 0.92), r=0.012, seg=2))
    # Light bar
    parts.append(rbox('barBase', M['dark'], (1.04, 0.3, 0.08), (0, 0.42, 1.6), r=0.035))
    sirenA = rbox('SirenA', mat('SirenRed', '#ff3b2f', rough=0.25, emit=3.0), (0.44, 0.26, 0.15), (-0.25, 0.42, 1.69), r=0.065)
    sirenB = rbox('SirenB', mat('SirenBlue', '#3a6bff', rough=0.25, emit=3.0), (0.44, 0.26, 0.15), (0.25, 0.42, 1.69), r=0.065)

    shell = parts[0]
    shell.name = 'Shell'
    body = join(parts[1:], 'Body')
    crumple(shell, 0.1, 2.0)
    glass = join(glass, 'Glass')
    wheels = [wheel('Wheel_FL', (-X, YF, R), R, hw, '#9aa4b8', '#cfd8ff', flower=False),
              wheel('Wheel_FR', (X, YF, R), R, hw, '#9aa4b8', '#cfd8ff', flower=False),
              wheel('Wheel_RL', (-X, YR, R), R, hw, '#9aa4b8', '#cfd8ff', flower=False),
              wheel('Wheel_RR', (X, YR, R), R, hw, '#9aa4b8', '#cfd8ff', flower=False)]
    drv = anchor('Anchor_Driver', (-0.25, 0.58, 1.08))
    smk = anchor('Anchor_Smoke', (0, 1.2, 1.0))
    return dict(objs=[shell, body, glass, sirenA, sirenB, drv, smk] + wheels, center=(0, 0, 0.8), size=3.2)


# ---------------------------------------------------------------- tow truck
def build_truck():
    M = common_mats('#d9822b', '#f4f1ea')
    jacket = mat('Jacket', '#c4581f', rough=0.8)
    wood = mat('Wood', '#b98a4c', rough=0.75)
    X, YF, R, hw = 0.7, 1.45, 0.36, 0.16
    body = loft('Body', 0.02, 2.04,
                top=[(0.02, 1.72), (0.4, 1.8), (0.82, 1.78), (1.06, 1.36), (1.3, 1.14), (1.7, 1.1), (2.04, 0.98)],
                bot=0.42,
                wid=[(0.02, 0.8), (1.0, 0.8), (1.3, 0.72), (2.04, 0.68)],
                mats=[M['paint'], M['trim']],
                matfn=lambda c, nrm: 1 if c.z > 1.5 else 0,
                nst=64, nring=48, n=4.0, tumble=0.12, pe_plan=6, pe_prof=4, zc_frac=0.4,
                cuts=[((0, 0, 1.5), (0, 0, 1))])
    for sx in (-1, 1):
        boolean(body, pod(M['paint'], (sx * 0.62, YF, 0.6), (0.24, 0.58, 0.48), R + 0.02), 'UNION')
    arch(body, X, YF, R + 0.05, inner=0.48)
    ground_trim(body, 0.3)
    boolean(body, rbox('cab', M['interior'], (1.32, 0.7, 0.78), (0, 0.55, 1.28), r=0.12))
    ang = 0.54
    boolean(body, rbox('wsCut', M['interior'], (1.26, 0.6, 0.3), (0, 0.95, 1.55), rot=(ang, 0, 0), r=0.07))
    for sx in (-1, 1):
        boolean(body, rbox('sideCut', M['interior'], (0.5, 0.5, 0.36), (sx * 0.8, 0.55, 1.4), r=0.08))
    boolean(body, rbox('rearWin', M['tint'], (0.9, 0.2, 0.28), (0, -0.04, 1.45), r=0.08))
    bevel_seams(body, 0.022)

    parts = [body]
    glass = [rbox('sideGlass', M['glass'], (0.012, 0.46, 0.32), (sx * 0.8, 0.55, 1.4), r=0.006, seg=1) for sx in (-1, 1)]
    glass.append(rbox('wsGlass', M['glass'], (1.22, 0.012, 0.27), (0, 0.9, 1.52), rot=(ang, 0, 0), r=0.006, seg=1))
    parts.append(rbox('dash', M['dark'], (1.26, 0.14, 0.14), (0, 0.84, 1.08), r=0.05))
    parts.append(rod('column', M['dark'], (-0.3, 0.84, 1.08), (-0.3, 0.76, 1.18), 0.025))
    parts.append(torus('steer', M['dark'], (-0.3, 0.75, 1.19), 0.15, 0.024, rot=(radians(50), 0, 0)))
    parts.append(sphere('driverBody', jacket, (-0.3, 0.48, 1.02), 0.27, scale=(1, 0.85, 1.1)))
    parts.append(rbox('seats', mat('Seat', '#6b4a36', rough=0.6), (1.26, 0.2, 0.5), (0, 0.24, 1.1), r=0.07))
    # Face
    loc, _ = front(body, 0, 0.75)
    yf = loc.y if loc else 2.0
    parts.append(rbox('grilleFrame', M['chrome'], (0.86, 0.06, 0.46), (0, yf - 0.01, 0.76), r=0.05))
    parts.append(rbox('grille', M['dark'], (0.74, 0.06, 0.36), (0, yf + 0.012, 0.76), r=0.03))
    for z in (0.64, 0.7, 0.76, 0.82, 0.88):
        parts.append(rbox('slat', M['chrome'], (0.72, 0.02, 0.02), (0, yf + 0.045, z), r=0.008, seg=2))
    for sx in (-1, 1):
        loc, _ = front(body, sx * 0.62, 0.86)
        y = loc.y if loc else 1.95
        parts.append(sphere('lampPod', M['chrome'], (sx * 0.62, y - 0.02, 0.88), 0.13, scale=(1, 0.8, 1)))
        parts.append(sphere('lampLens', M['head'], (sx * 0.62, y + 0.07, 0.88), 0.11, scale=(1, 0.4, 1)))
    loc, _ = front(body, 0, 0.42)
    yb = loc.y if loc else 2.0
    parts.append(rbox('bumper', M['chrome'], (1.7, 0.16, 0.18), (0, max(yb, 1.98) + 0.06, 0.42), r=0.07))
    for sx in (-1, 1):
        t = text_mesh('letters', 'REPO CO.', M['white'], 0.15, (sx * 0.9, 0.5, 1.0), (pi / 2, 0, sx * pi / 2))
        parts.append(project(t, body, (-sx, 0, 0), 0.006))
        parts.append(rod('mirrorStalk', M['dark'], (sx * 0.78, 0.92, 1.3), (sx * 0.95, 0.95, 1.36), 0.018))
        parts.append(rbox('mirror', M['dark'], (0.06, 0.1, 0.2), (sx * 0.97, 0.95, 1.38), r=0.03))
    parts.append(cylinder('stack', M['chrome'], (0.66, -0.06, 1.55), 0.05, 1.1))
    parts.append(cylinder('stackCap', M['dark'], (0.66, -0.06, 2.11), 0.055, 0.03))
    # Chassis and flatbed
    parts.append(rbox('chassis', M['dark'], (1.0, 2.5, 0.2), (0, -0.55, 0.52), r=0.04))
    parts.append(rbox('deck', wood, (1.72, 2.1, 0.12), (0, -0.98, 0.78), r=0.03))
    for i in range(7):
        x = -0.72 + 1.44 * i / 6
        parts.append(rbox('plank', mat('WoodDark', '#8c6436', rough=0.8), (0.012, 2.08, 0.01), (x, -0.98, 0.842), r=0.004, seg=1))
    for sx in (-1, 1):
        parts.append(rbox('rail', M['paint'], (0.07, 2.1, 0.26), (sx * 0.83, -0.98, 0.96), r=0.03))
        for y in (-1.95, -1.3, -0.65, 0.0):
            parts.append(rbox('stake', M['dark'], (0.09, 0.08, 0.34), (sx * 0.83, y, 0.98), r=0.02))
        parts.append(rbox('mudflap', M['rubber'], (0.3, 0.03, 0.3), (sx * 0.72, -1.9, 0.48), r=0.02))
    parts.append(rbox('headboard', M['paint'], (1.72, 0.08, 0.5), (0, -0.04, 1.08), r=0.035))
    # Tow boom with hook
    boom = mat('Boom', '#f2c230', rough=0.45, coat=0.4)
    for sx in (-1, 1):
        parts.append(rod('post', boom, (sx * 0.3, -1.85, 0.84), (sx * 0.12, -1.95, 1.7), 0.05))
    parts.append(rod('boom', boom, (0, -1.9, 1.68), (0, -2.45, 1.55), 0.065))
    parts.append(cylinder('pulley', M['chrome'], (0, -2.48, 1.54), 0.08, 0.06, rot=(0, pi / 2, 0)))
    parts.append(rod('cable', M['dark'], (0, -2.52, 1.48), (0, -2.52, 1.1), 0.012, verts=8))
    hook = torus('hook', M['chrome'], (0, -2.52, 1.02), 0.07, 0.018, rot=(0, pi / 2, 0))
    parts.append(hook)
    # Repossessed cargo: an armchair, a crate and a floor lamp
    velvet = mat('Velvet', '#e98aa8', rough=0.9)
    parts.append(rbox('chairSeat', velvet, (0.6, 0.52, 0.18), (-0.32, -0.55, 0.94), r=0.07))
    parts.append(rbox('chairBack', velvet, (0.6, 0.16, 0.5), (-0.32, -0.8, 1.18), rot=(-0.12, 0, 0), r=0.07))
    for dx in (-0.29, 0.29):
        parts.append(rbox('chairArm', velvet, (0.12, 0.52, 0.3), (-0.32 + dx, -0.56, 1.06), r=0.05))
    parts.append(rbox('crate', wood, (0.52, 0.52, 0.5), (0.36, -1.3, 1.09), rot=(0, 0, 0.25), r=0.025))
    for dz in (-0.12, 0.12):
        parts.append(rbox('crateBand', mat('WoodDark', '#8c6436'), (0.535, 0.535, 0.05), (0.36, -1.3, 1.09 + dz), rot=(0, 0, 0.25), r=0.02))
    parts.append(rod('lampPole', M['chrome'], (0.34, -0.5, 0.84), (0.34, -0.5, 1.6), 0.02))
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.2, radius2=0.11, depth=0.22, location=(0.34, -0.5, 1.66))
    shade = bpy.context.view_layer.objects.active
    parts.append(_finish(shade, 'lampShade', mat('Shade', '#fff1c9', rough=0.7), 40))
    # Amber light bar
    parts.append(rbox('barBase', M['dark'], (1.1, 0.28, 0.08), (0, 0.42, 1.83), r=0.035))
    sirenA = rbox('SirenA', mat('SirenAmber', '#ffb21f', rough=0.25, emit=3.0), (0.46, 0.24, 0.15), (-0.26, 0.42, 1.92), r=0.065)
    sirenB = rbox('SirenB', mat('SirenOrange', '#ff6a1f', rough=0.25, emit=3.0), (0.46, 0.24, 0.15), (0.26, 0.42, 1.92), r=0.065)

    shell = parts[0]
    shell.name = 'Shell'
    body = join(parts[1:], 'Body')
    crumple(shell, 0.1, 3.0)
    glass = join(glass, 'Glass')
    wheels = []
    for nm, y in (('F', YF), ('M', -0.55), ('R', -1.3)):
        for sx, s in ((-1, 'L'), (1, 'R')):
            wheels.append(wheel('Wheel_%s%s' % (nm, s), (sx * X, y, R), R, hw, '#b0a090', '#ffe0b8', flower=False))
    drv = anchor('Anchor_Driver', (-0.3, 0.5, 1.3))
    smk = anchor('Anchor_Smoke', (0, 1.6, 1.2))
    return dict(objs=[shell, body, glass, sirenA, sirenB, drv, smk] + wheels, center=(0, -0.2, 0.9), size=4.6)


# ---------------------------------------------------------------- shared bits for the newer vehicles
def round_lights(parts, body, M, xs, z, r, sign=1, lens=None):
    for sx in (-1, 1):
        loc, _ = front(body, sx * xs, z, sign)
        y = loc.y if loc else sign * 1.2
        rot = (pi / 2, 0, 0)
        parts.append(torus('lampBezel', M['chrome'], (sx * xs, y + sign * 0.01, z), r * 1.1, r * 0.2, rot=rot, seg=20, mseg=6))
        parts.append(sphere('lampLens', lens or M['head'], (sx * xs, y - sign * 0.005, z), r, scale=(1, 0.42, 1), seg=16, rings=8))


def tint_windows(body, M, cuts):
    """Recessed dark windows: each cutter carries the tint material onto the faces it opens."""
    for size, loc, rot in cuts:
        boolean(body, rbox('win', M['tint'], size, loc, rot=rot, r=0.07))


def mirrors(parts, M, x, y, z):
    for sx in (-1, 1):
        parts.append(rod('mirrorStalk', M['dark'], (sx * x, y, z), (sx * (x + 0.14), y + 0.02, z + 0.05), 0.016, verts=8))
        parts.append(rbox('mirror', M['paint'], (0.06, 0.09, 0.14), (sx * (x + 0.16), y + 0.02, z + 0.07), r=0.03))


def light_bar(parts, M, y, z, w, a_col, b_col, names=('SirenRed', 'SirenBlue')):
    parts.append(rbox('barBase', M['dark'], (w, 0.28, 0.08), (0, y, z), r=0.035))
    a = rbox('SirenA', mat(names[0], a_col, rough=0.25, emit=3.0), (w * 0.43, 0.24, 0.15), (-w * 0.24, y, z + 0.09), r=0.065)
    b = rbox('SirenB', mat(names[1], b_col, rough=0.25, emit=3.0), (w * 0.43, 0.24, 0.15), (w * 0.24, y, z + 0.09), r=0.065)
    return a, b


def finish_car(parts, glass, depth, seed, wheels, extra=()):
    shell = parts[0]
    shell.name = 'Shell'
    body = join(parts[1:], 'Body')
    crumple(shell, depth, seed)
    objs = [shell, body] + list(extra) + wheels
    if glass:
        objs.append(join(glass, 'Glass'))
    return objs


# ---------------------------------------------------------------- repo bruiser (heavy, charges head-on)
def build_bruiser():
    M = common_mats('#27335e', '#ff8a2a')
    X, YF, YR, R, hw = 0.8, 1.2, -1.12, 0.43, 0.2
    body = loft('Body', -1.78, 1.9,
                top=[(-1.78, 1.78), (-1.5, 1.88), (0.45, 1.88), (0.8, 1.8), (1.05, 1.3), (1.9, 1.2)],
                bot=0.42,
                wid=[(-1.78, 0.9), (1.0, 0.9), (1.9, 0.86)],
                mats=[M['paint'], M['trim']], matfn=lambda c, nrm: 1 if 0.96 < c.z < 1.1 else 0,
                nst=56, nring=44, n=6.0, tumble=0.08, pe_plan=7, pe_prof=5, zc_frac=0.45,
                cuts=[((0, 0, 0.96), (0, 0, 1)), ((0, 0, 1.1), (0, 0, 1))])
    for sx in (-1, 1):
        for y in (YF, YR):
            boolean(body, pod(M['paint'], (sx * 0.8, y, 0.62), (0.22, 0.62, 0.5), R + 0.03), 'UNION')
    arch(body, X, YF, R + 0.06, inner=0.5)
    arch(body, X, YR, R + 0.06, inner=0.5)
    ground_trim(body, 0.36)
    boolean(body, rbox('cab', M['interior'], (1.42, 0.86, 0.8), (0, 0.58, 1.42), r=0.1))
    ang = 0.5
    boolean(body, rbox('wsCut', M['interior'], (1.34, 0.6, 0.3), (0, 1.0, 1.6), rot=(ang, 0, 0), r=0.06))
    tint_windows(body, M, [((0.3, 0.6, 0.36), (sx * 0.88, 0.55, 1.5), (0, 0, 0)) for sx in (-1, 1)] +
                 [((0.3, 0.9, 0.36), (sx * 0.88, -0.75, 1.5), (0, 0, 0)) for sx in (-1, 1)] +
                 [((1.2, 0.3, 0.34), (0, -1.78, 1.5), (0, 0, 0))])
    bevel_seams(body, 0.024)

    parts = [body]
    glass = [rbox('wsGlass', M['glass'], (1.3, 0.012, 0.27), (0, 0.96, 1.57), rot=(ang, 0, 0), r=0.006, seg=1)]
    parts.append(rbox('dash', M['dark'], (1.36, 0.16, 0.16), (0, 0.9, 1.18), r=0.05))
    parts.append(torus('steer', M['dark'], (-0.32, 0.78, 1.3), 0.16, 0.026, rot=(radians(50), 0, 0)))
    parts.append(sphere('driverBody', mat('Jacket', '#27335e', rough=0.8), (-0.32, 0.5, 1.12), 0.28, scale=(1, 0.85, 1.1)))
    # Push bar: a heavy black frame bolted ahead of the grille.
    loc, _ = front(body, 0, 0.7)
    yb = (loc.y if loc else 1.9) + 0.14
    bar = mat('BullBar', '#1b1c21', rough=0.4, metal=0.6)
    for x in (-0.62, -0.22, 0.22, 0.62):
        parts.append(rod('barUp', bar, (x, yb, 0.36), (x, yb - 0.04, 1.05), 0.045, verts=12))
    for z in (0.48, 0.8, 1.04):
        parts.append(rod('barX', bar, (-0.78, yb - (0.03 if z > 1 else 0), z), (0.78, yb - (0.03 if z > 1 else 0), z), 0.05, verts=12))
    for sx in (-1, 1):
        parts.append(rod('barBrace', bar, (sx * 0.62, yb, 0.5), (sx * 0.62, yb - 0.3, 0.55), 0.035, verts=8))
    # Face: square grille between round lamps, a chunky bumper
    loc, _ = front(body, 0, 0.85)
    yf = loc.y if loc else 1.88
    parts.append(rbox('grille', M['dark'], (0.86, 0.05, 0.34), (0, yf + 0.01, 0.86), r=0.03))
    for z in (0.76, 0.84, 0.92, 1.0):
        parts.append(rbox('slat', M['chrome'], (0.82, 0.02, 0.025), (0, yf + 0.04, z), r=0.008, seg=1))
    round_lights(parts, body, M, 0.64, 0.88, 0.12)
    parts.append(rbox('bumper', M['dark'], (1.84, 0.2, 0.2), (0, yf + 0.08, 0.46), r=0.05))
    for sx in (-1, 1):
        loc, _ = front(body, sx * 0.62, 0.8, -1)
        y = loc.y if loc else -1.78
        parts.append(rbox('tail', M['tail'], (0.14, 0.05, 0.3), (sx * 0.66, y, 0.86), r=0.03))
    parts.append(rbox('bumperR', M['dark'], (1.84, 0.2, 0.2), (0, -1.86, 0.5), r=0.05))
    parts.append(cylinder('spare', M['rubber'], (0, -1.9, 1.08), 0.36, 0.22, rot=(pi / 2, 0, 0), verts=24))
    parts.append(cylinder('spareHub', M['chrome'], (0, -2.01, 1.08), 0.16, 0.03, rot=(pi / 2, 0, 0)))
    for sx in (-1, 1):
        t = text_mesh('letters', 'REPO', M['white'], 0.26, (sx * 0.95, 0.15, 0.78), (pi / 2, 0, sx * pi / 2))
        parts.append(project(t, body, (-sx, 0, 0), 0.006))
        parts.append(rbox('step', M['dark'], (0.16, 1.6, 0.05), (sx * 0.95, 0.0, 0.42), r=0.02))
    mirrors(parts, M, 0.88, 1.0, 1.42)
    parts.append(tube('snorkel', M['dark'], [(0.86, 1.1, 0.9), (0.9, 0.95, 1.4), (0.86, 0.82, 1.95), (0.86, 0.9, 2.02)], 0.05))
    for x in (-0.5, 0.5):
        parts.append(cylinder('roofLamp', M['chrome'], (x, 0.88, 1.95), 0.09, 0.1, rot=(pi / 2, 0, 0)))
        parts.append(cylinder('roofLens', M['head'], (x, 0.94, 1.95), 0.075, 0.02, rot=(pi / 2, 0, 0)))
    sa, sb = light_bar(parts, M, 0.25, 1.92, 1.2, '#ff3b2f', '#3a6bff')
    wheels = [wheel('Wheel_%s%s' % (f, s), (sx * X, y, R), R, hw, '#3a3d48', '#cfd8ff', flower=False)
              for f, y in (('F', YF), ('R', YR)) for sx, s in ((-1, 'L'), (1, 'R'))]
    extra = [sa, sb, anchor('Anchor_Driver', (-0.32, 0.55, 1.38)), anchor('Anchor_Smoke', (0, 1.45, 1.35))]
    return dict(objs=finish_car(parts, glass, 0.1, 4.0, wheels, extra), center=(0, 0, 0.95), size=4.0)


# ---------------------------------------------------------------- civilian traffic
def build_hatch():
    M = common_mats('#7fc8a9', '#fbf4e4')
    X, YF, YR, R, hw = 0.6, 0.78, -0.76, 0.3, 0.13
    body = loft('Body', -1.18, 1.22,
                top=[(-1.18, 1.12), (-0.92, 1.36), (0.25, 1.42), (0.7, 1.12), (0.95, 0.84), (1.22, 0.72)],
                bot=0.24,
                wid=[(-1.18, 0.7), (0.0, 0.74), (1.22, 0.66)],
                mats=[M['paint'], M['trim']], matfn=lambda c, nrm: 1 if c.z > 1.24 else 0,
                nst=56, nring=44, n=3.2, tumble=0.16, pe_plan=3.2, pe_prof=3.0, zc_frac=0.4,
                cuts=[((0, 0, 1.24), (0, 0, 1))])
    arch(body, X, YF, R + 0.05, inner=0.44)
    arch(body, X, YR, R + 0.05, inner=0.44)
    ground_trim(body, 0.22)
    tint_windows(body, M, [((1.0, 0.4, 0.3), (0, 0.68, 1.16), (0.75, 0, 0)), ((1.0, 0.3, 0.26), (0, -1.15, 1.16), (-0.5, 0, 0))] +
                 [((0.3, 0.5, 0.26), (sx * 0.72, 0.2, 1.18), (0, 0, 0)) for sx in (-1, 1)] +
                 [((0.3, 0.42, 0.24), (sx * 0.7, -0.5, 1.18), (0, 0, 0)) for sx in (-1, 1)])
    bevel_seams(body, 0.02)
    parts = [body]
    round_lights(parts, body, M, 0.44, 0.66, 0.1)
    for sign, z in ((1, 0.36), (-1, 0.38)):
        loc, _ = front(body, 0, z, sign)
        y = loc.y if loc else sign * 1.2
        parts.append(rbox('bumper', M['chrome'], (1.34, 0.12, 0.13), (0, y + sign * 0.03, z), r=0.055))
    for sx in (-1, 1):
        loc, _ = front(body, sx * 0.5, 0.74, -1)
        y = loc.y if loc else -1.16
        parts.append(sphere('tail', M['tail'], (sx * 0.5, y - 0.01, 0.74), 0.07, scale=(1, 0.45, 1.3), seg=14, rings=8))
        parts.append(rbox('handle', M['chrome'], (0.03, 0.12, 0.03), (sx * 0.73, 0.0, 0.92), r=0.012, seg=1))
    loc, _ = front(body, 0, 0.5)
    y = loc.y if loc else 1.2
    parts.append(cylinder('grille', M['dark'], (0, y - 0.01, 0.5), 0.12, 0.04, rot=(pi / 2, 0, 0), scale=(1.8, 0.5, 1)))
    mirrors(parts, M, 0.7, 0.5, 1.02)
    wheels = [wheel('Wheel_%s%s' % (f, s), (sx * X, y, R), R, hw, '#e8e4da', '#ffffff', flower=False)
              for f, y in (('F', YF), ('R', YR)) for sx, s in ((-1, 'L'), (1, 'R'))]
    return dict(objs=finish_car(parts, None, 0.08, 5.0, wheels), center=(0, 0, 0.7), size=2.6)


def build_pickup():
    M = common_mats('#e8a23a', '#fbf4e4')
    wood = mat('Wood', '#b98a4c', rough=0.75)
    X, YF, YR, R, hw = 0.68, 1.22, -0.98, 0.34, 0.15
    body = loft('Body', -1.78, 2.02,
                top=[(-1.78, 1.0), (-0.32, 1.0), (-0.2, 1.62), (0.7, 1.66), (1.05, 1.14), (2.02, 1.0)],
                bot=0.32,
                wid=[(-1.78, 0.78), (1.0, 0.78), (2.02, 0.72)],
                mats=[M['paint'], M['trim']], matfn=lambda c, nrm: 1 if c.z > 1.5 else 0,
                nst=60, nring=44, n=4.6, tumble=0.1, pe_plan=5, pe_prof=4, zc_frac=0.42,
                cuts=[((0, 0, 1.5), (0, 0, 1))])
    for sx in (-1, 1):
        boolean(body, pod(M['paint'], (sx * 0.64, YF, 0.58), (0.22, 0.56, 0.46), R + 0.02), 'UNION')
    arch(body, X, YF, R + 0.05, inner=0.48)
    arch(body, X, YR, R + 0.05, inner=0.48)
    ground_trim(body, 0.3)
    boolean(body, rbox('bed', M['interior'], (1.36, 1.46, 0.9), (0, -1.03, 1.18), r=0.06))
    tint_windows(body, M, [((1.3, 0.5, 0.3), (0, 0.85, 1.4), (0.6, 0, 0)), ((1.2, 0.3, 0.3), (0, -0.24, 1.42), (0, 0, 0))] +
                 [((0.3, 0.6, 0.32), (sx * 0.78, 0.25, 1.4), (0, 0, 0)) for sx in (-1, 1)])
    bevel_seams(body, 0.02)
    parts = [body]
    round_lights(parts, body, M, 0.56, 0.8, 0.11)
    loc, _ = front(body, 0, 0.76)
    yf = loc.y if loc else 2.0
    parts.append(rbox('grille', M['chrome'], (0.66, 0.05, 0.3), (0, yf, 0.78), r=0.04))
    for sign, z in ((1, 0.4), (-1, 0.44)):
        y = yf + 0.04 if sign > 0 else -1.84
        parts.append(rbox('bumper', M['chrome'], (1.6, 0.14, 0.15), (0, y, z), r=0.06))
    for sx in (-1, 1):
        parts.append(rbox('tail', M['tail'], (0.1, 0.05, 0.22), (sx * 0.7, -1.8, 0.82), r=0.03))
    mirrors(parts, M, 0.8, 0.75, 1.25)
    # Fruit crates in the bed
    fruit = [mat('Apple', '#e8322c', rough=0.4, coat=0.5), mat('Orange', '#ff8a1c', rough=0.45, coat=0.4),
             mat('Pear', '#c9d86a', rough=0.45, coat=0.4)]
    for i, (x, y, rz) in enumerate(((-0.3, -0.6, 0.1), (0.32, -0.7, -0.15), (0.0, -1.35, 0.05))):
        parts.append(rbox('crate', wood, (0.56, 0.5, 0.32), (x, y, 0.92), rot=(0, 0, rz), r=0.02))
        for k in range(6):
            fx, fy = (k % 3 - 1) * 0.15, (k // 3 - 0.5) * 0.17
            c, s_ = cos(rz), sin(rz)
            parts.append(sphere('fruit', fruit[(i + k) % 3], (x + fx * c - fy * s_, y + fx * s_ + fy * c, 1.12), 0.08, seg=10, rings=6))
    wheels = [wheel('Wheel_%s%s' % (f, s), (sx * X, y, R), R, hw, '#e8e4da', '#ffffff', flower=False)
              for f, y in (('F', YF), ('R', YR)) for sx, s in ((-1, 'L'), (1, 'R'))]
    return dict(objs=finish_car(parts, None, 0.09, 6.0, wheels), center=(0, 0, 0.8), size=3.8)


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
    builders = dict(kart=build_kart, van=build_van, truck=build_truck, bruiser=build_bruiser, hatch=build_hatch,
                    pickup=build_pickup, copter=build_copter, barrier=build_barrier, spikes=build_spikes)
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
