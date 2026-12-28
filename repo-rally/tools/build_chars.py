# Builds Repo Rally's characters in Blender and exports them as GLB.
#
#   blender -b --python tools/build_chars.py -- [--only fox raccoon] [--preview DIR] [--samples N]
#
# Bodies are metaballs: overlapping spheres, ellipsoids and capsules whose fields blend, so
# cheeks, snout, arms and tail flow into each other like a soft vinyl toy. Each blob is meshed,
# decimated, and painted with vertex colors from position (white muzzle, dark ear tips, the
# raccoon's mask). Faces are decals placed by ray-casting onto the head.
#
# comb() also paints how long the coat is at every point, which gfx/fur.js grows into hair.
#
# Same axes as build_cars.py: +X right, +Y forward, +Z up. The fox's parts sit exactly where
# the game's driver rig expects them (seat, steering wheel); node names the game animates:
# Head (with child Sprout), Tail, ScarfTail, FoxBody; RaccoonHead with material 'Cap'.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cars import (bpy, Vector, pi, sin, radians, argparse, link, activate, apply_mods, apply_xf, join,
                        mat, lin, reset, sphere, cylinder, rbox, rod, tube, leaf, ray, align_to, text_mesh)

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'assets', 'chars')
K = 0.575  # metaball surface radius / element radius (stiffness 2, threshold 0.6), measured


def parse_args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--only', nargs='*', default=['fox', 'raccoon'])
    p.add_argument('--preview', default='')
    p.add_argument('--samples', type=int, default=12)
    return p.parse_args(a)


# ---------------------------------------------------------------- blobs
def blob(name, elems, res=0.012, tris=5000):
    """elems: ('ball', center, r) | ('ell', center, half_extents) | ('cap', a, b, r) in real units."""
    mb = bpy.data.metaballs.new(name)
    mb.resolution = mb.render_resolution = res
    mb.threshold = 0.6
    ob = link(bpy.data.objects.new(name, mb))
    for e in elems:
        el = mb.elements.new()
        el.stiffness = 2.0
        if e[0] == 'ball':
            el.type, el.co, el.radius = 'BALL', e[1], e[2] / K
        elif e[0] == 'ell':
            el.type, el.co, el.radius = 'ELLIPSOID', e[1], 1.0
            el.size_x, el.size_y, el.size_z = (h / K for h in e[2])
        elif e[0] == 'cap':
            a, b = Vector(e[1]), Vector(e[2])
            d = b - a
            el.type, el.co, el.radius = 'CAPSULE', (a + b) / 2, e[3] / K
            el.size_x = d.length / 2
            el.rotation = Vector((1, 0, 0)).rotation_difference(d)
    activate(ob)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        md = ob.modifiers.new('d', 'DECIMATE')
        md.ratio = tris / n
        apply_mods(ob)
    activate(ob)
    bpy.ops.object.shade_smooth()
    return ob


def fur_mat(name='Fur', rough=0.85):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    return m


def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def mix(c1, c2, t):
    return [x + (y - x) * t for x, y in zip(c1, c2)]


def paint(ob, fn, fur_names=('Fur',)):
    """Vertex colors from position on fur faces; everything else stays white (no tint)."""
    me = ob.data
    attr = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    fur = {i for i, m in enumerate(me.materials) if m and m.name in fur_names}
    fv = set()
    for p in me.polygons:
        if p.material_index in fur:
            fv.update(p.vertices)
    for v in me.vertices:
        c = fn(v.co) if v.index in fv else (1.0, 1.0, 1.0)
        attr.data[v.index].color = (c[0], c[1], c[2], 1.0)
    for prop in ('active_color', 'render_color_index'):
        try:
            if prop == 'active_color':
                me.color_attributes.active_color = attr
            else:
                me.color_attributes.render_color_index = me.color_attributes.find('Col')
        except Exception:
            pass
    return ob


LONGEST = 0.2  # the coat length that U = 1 stands for; the same number as in gfx/fur.js


def comb(ob, fn, fur_names=('Fur',)):
    """Coat length from position, stored in the U coordinate of the fur faces; 0 elsewhere."""
    me = ob.data
    while me.uv_layers:                    # nothing here is textured: this is the only channel
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name='UVMap')
    fur = {i for i, m in enumerate(me.materials) if m and m.name.split('.')[0] in fur_names}
    for p in me.polygons:
        for li in p.loop_indices:
            n = fn(me.vertices[me.loops[li].vertex_index].co) if p.material_index in fur else 0.0
            uv.data[li].uv = (max(0.0, min(1.0, n / LONGEST)), 0.0)
    return ob


def near(p, x, y, z):
    """Distance to a point and its mirror image."""
    return Vector((abs(p.x) - x, p.y - y, p.z - z)).length


# ---------------------------------------------------------------- face decals
def on_face(head, x, z, direction=(0, -1, 0)):
    d = Vector(direction).normalized()
    return ray(head, Vector((x, 0, z)) - d * 2.0, d)


def eye(head, x, z, black, shine, white=None, size=(0.046, 0.068, 0.026)):
    loc, nrm = on_face(head, x, z)
    parts = []
    if white:
        parts.append(align_to(sphere('sclera', white, (0, 0, 0), 1.0, scale=(size[0] * 1.35, size[1] * 1.25, size[2]),
                                     seg=20, rings=10), nrm, loc - nrm * 0.004))
    parts.append(align_to(sphere('eye', black, (0, 0, 0), 1.0, scale=size, seg=20, rings=10), nrm,
                          loc + nrm * (0.004 if white else -0.006)))
    side = 1 if x > 0 else -1
    up = Vector((0, 0, 1))
    parts.append(sphere('shine', shine, tuple(loc + nrm * 0.022 + up * size[1] * 0.42 - Vector((side * size[0] * 0.3, 0, 0))),
                        size[0] * 0.36, seg=10, rings=6))
    parts.append(sphere('shine2', shine, tuple(loc + nrm * 0.02 - up * size[1] * 0.35 + Vector((side * size[0] * 0.25, 0, 0))),
                        size[0] * 0.16, seg=8, rings=4))
    return parts


def mouth(head, z, width, m, r=0.0065):
    pts = []
    for i in range(11):
        t = -1 + 2 * i / 10
        x = width * t
        zz = z - 0.016 * abs(sin(pi * t))
        loc, nrm = on_face(head, x, zz)
        if loc is not None:
            pts.append(tuple(loc + nrm * 0.003))
    return tube('mouth', m, pts, r)


def ear(name, m, loc, side, r1, h, flat, lean, back=0.12):
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=r1, radius2=r1 * 0.12, depth=h, location=(0, 0, h / 2))
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.scale = (1, flat, 1)
    apply_xf(ob)
    md = ob.modifiers.new('s', 'SUBSURF')
    md.levels = 2
    apply_mods(ob)
    ob.rotation_euler = (-back, side * lean, 0)
    ob.location = loc
    apply_xf(ob)
    ob.data.materials.append(m)
    activate(ob)
    bpy.ops.object.shade_smooth()
    return ob


# ---------------------------------------------------------------- fox
def build_fox():
    fur = fur_mat()
    black = mat('EyeBlack', '#17141a', rough=0.08, coat=1.0)
    shine = mat('EyeShine', '#ffffff', rough=0.2, emit=1.5)
    pink = lin('#ff8fa0')
    inner = mat('EarInner', '#ffe1c8', rough=0.8)
    nose = mat('Nose', '#241a1c', rough=0.15, coat=1.0)
    scarf = mat('Scarf', '#5cbf4f', rough=0.85)
    scarf2 = mat('ScarfStripe', '#f3eed8', rough=0.85)
    cord = mat('Cord', '#f6f1e6', rough=0.7)
    orange, white, dark = lin('#ef7d2c'), lin('#fff3e1'), lin('#3a2a22')
    teal, navy = lin('#3fb3a6'), lin('#33436f')

    # Head, built around its own pivot (the game rolls and turns it).
    H = Vector((0, -0.24, 1.24))
    head = blob('Head', [
        ('ell', (0, -0.01, 0.04), (0.35, 0.31, 0.3)),
        ('ell', (0.23, 0.03, -0.1), (0.17, 0.14, 0.12)),
        ('ell', (-0.23, 0.03, -0.1), (0.17, 0.14, 0.12)),
        ('ell', (0, 0.24, -0.09), (0.12, 0.13, 0.09)),
        ('ball', (0, 0.1, -0.15), 0.11),
    ], res=0.011, tris=6000)
    head.data.materials.append(fur)
    parts = [head]
    for sx in (-1, 1):
        parts.append(ear('ear', fur, (sx * 0.18, -0.04, 0.2), sx, 0.15, 0.36, 0.5, 0.36))
        parts.append(ear('earIn', inner, (sx * 0.185, 0.0, 0.23), sx, 0.085, 0.24, 0.32, 0.36))
    for sx in (-1, 1):
        parts += eye(head, sx * 0.135, 0.03, black, shine)
    eye_at, _ = on_face(head, 0.135, 0.03)
    cheek_at, _ = on_face(head, 0.235, -0.07)
    loc, nrm = on_face(head, 0, -0.05)
    parts.append(align_to(sphere('nose', nose, (0, 0, 0), 1.0, scale=(0.05, 0.034, 0.032), seg=16, rings=8), nrm, loc - nrm * 0.006))
    parts.append(mouth(head, loc.z - 0.055, 0.042, nose))
    head = join(parts, 'Head')

    def head_col(p):
        w = sstep(-0.0, -0.06, p.z) * sstep(-0.17, -0.06, p.y)
        c = mix(orange, white, w)
        c = mix(c, pink, 0.75 * sstep(0.085, 0.03, near(p, *cheek_at)))
        return mix(c, dark, sstep(0.45, 0.51, p.z))
    paint(head, head_col)

    def head_coat(p):
        n = 0.052 + 0.055 * sstep(0.05, -0.1, p.z) * sstep(0.17, 0.3, abs(p.x))   # a ruff on the cheeks
        inside = sstep(-0.075, -0.045, p.y + (p.z - 0.2) * 0.12)                     # of the ears: nearly bare
        n = n + (0.024 - 0.021 * inside - n) * sstep(0.24, 0.3, p.z) * sstep(0.06, 0.12, abs(p.x))
        n = n + (0.014 - n) * sstep(0.17, 0.27, p.y)                                # muzzle
        n *= sstep(0.05, 0.13, near(p, *eye_at)) * sstep(0.03, 0.075, near(p, *loc))
        return n * (0.25 + 0.75 * sstep(0.03, 0.08, (p - Vector((0, loc.y, loc.z - 0.055))).length))
    comb(head, head_coat)

    # Sprout on top, its own node so it can sway.
    top, _ = ray(head, (0, 0, 2), (0, 0, -1))
    sp = [rod('stem', mat('Leaf', '#62c24c', rough=0.5), (0, 0, 0), (0, 0, 0.13), 0.012, verts=8)]
    for sx in (-1, 1):
        lf = leaf('leaf', mat('Leaf', '#62c24c'), 0.2, 0.1, thick=0.01)
        lf.location = (0, 0.1, 0)
        apply_xf(lf)
        lf.rotation_euler = (pi / 2, sx * 0.95, 0)
        lf.location = (0, 0, 0.12)
        apply_xf(lf)
        sp.append(lf)
    sprout = join(sp, 'Sprout')
    sprout.location = (0, 0, top.z - 0.02)
    head.location = H
    sprout.parent = head

    # Body: hoodie torso, arms reaching to the kart's wheel rim, paws, legs in the footwell.
    S, Hd = (0.25, -0.3, 0.95), (0.17, 0.34, 0.8)
    elems = [('ell', (0, -0.3, 0.78), (0.26, 0.21, 0.28)),
             ('ball', (0, -0.25, 0.64), 0.22),
             ('ball', (0, -0.29, 1.0), 0.13),
             ('ball', (0, -0.47, 1.0), 0.12)]
    for sx in (-1, 1):
        s = (sx * S[0], S[1], S[2])
        h = (sx * Hd[0], Hd[1], Hd[2])
        elbow = (sx * 0.27, 0.05, 0.78)
        elems += [('cap', s, elbow, 0.078), ('cap', elbow, h, 0.07), ('ball', h, 0.075),
                  ('cap', (sx * 0.12, -0.3, 0.55), (sx * 0.14, 0.06, 0.64), 0.1),
                  ('cap', (sx * 0.14, 0.06, 0.64), (sx * 0.14, 0.2, 0.47), 0.085)]
    body = blob('FoxBody', elems, res=0.014, tris=6000)
    body.data.materials.append(fur)
    hands = [Vector((sx * Hd[0], Hd[1], Hd[2])) for sx in (-1, 1)]

    def body_col(p):
        c = mix(teal, navy, sstep(0.62, 0.56, p.z) * sstep(-0.18, -0.05, p.y))
        hd = min((p - h).length for h in hands)
        cuff = sstep(0.13, 0.11, hd) * sstep(0.08, 0.1, hd)
        c = mix(c, lin('#f6f1e6'), cuff * 0.9)
        return mix(c, orange, sstep(0.1, 0.075, hd))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.205, minor_radius=0.07, major_segments=32, minor_segments=12,
                                          location=(0, -0.28, 1.01))
    ring = bpy.context.view_layer.objects.active
    ring.name = 'scarf'
    ring.data.materials.append(scarf)
    activate(ring)
    bpy.ops.object.shade_smooth()
    bparts = [body, ring]
    for sx in (-1, 1):
        pts = []
        for i in range(5):
            z = 0.97 - 0.13 * i / 4
            loc, nrm = ray(body, (sx * 0.065, 1.0, z), (0, -1, 0))
            if loc is not None:
                pts.append(tuple(loc + nrm * 0.008))
        if len(pts) > 1:
            bparts.append(tube('cord', cord, pts, 0.009))
            bparts.append(sphere('aglet', cord, pts[-1], 0.016, seg=10, rings=6))
    body = join(bparts, 'FoxBody')
    paint(body, body_col)
    comb(body, lambda p: 0.02 * sstep(0.1, 0.07, min((p - h).length for h in hands)))

    # Scarf tail streaming behind, pivoting at the knot.
    st = [rbox('scarfA', scarf, (0.14, 0.4, 0.035), (0, -0.18, 0), r=0.016),
          rbox('scarfB', scarf, (0.12, 0.3, 0.035), (-0.09, -0.13, -0.04), rot=(0.1, 0, 0.35), r=0.016),
          rbox('stripeA', scarf2, (0.145, 0.05, 0.04), (0, -0.3, 0), r=0.012),
          rbox('stripeB', scarf2, (0.125, 0.05, 0.04), (-0.13, -0.22, -0.04), rot=(0.1, 0, 0.35), r=0.012)]
    scarf_tail = join(st, 'ScarfTail')
    scarf_tail.location = (0.12, -0.5, 0.98)

    # Bushy tail with a white tip, pivoting at its base.
    tail = blob('Tail', [('ball', (0.04, -0.04, 0.04), 0.12), ('ball', (0.17, -0.2, 0.18), 0.19),
                         ('ball', (0.26, -0.29, 0.35), 0.2), ('ball', (0.3, -0.31, 0.52), 0.14),
                         ('ball', (0.31, -0.31, 0.62), 0.07)], res=0.012, tris=2500)
    tail.data.materials.append(fur)
    paint(tail, lambda p: mix(orange, white, sstep(0.46, 0.54, p.z)))
    comb(tail, lambda p: 0.05 + 0.085 * sstep(0.02, 0.2, p.z))
    tail.location = (0.12, -0.58, 0.55)
    return dict(objs=[body, head, sprout, scarf_tail, tail], center=(0, -0.15, 0.95), size=1.3)


# ---------------------------------------------------------------- raccoon
def build_raccoon():
    fur = fur_mat()
    black = mat('EyeBlack', '#17141a', rough=0.08, coat=1.0)
    shine = mat('EyeShine', '#ffffff', rough=0.2, emit=1.5)
    sclera = mat('Sclera', '#fbf7ee', rough=0.4)
    nose = mat('Nose', '#1d1a1f', rough=0.15, coat=1.0)
    capm = mat('Cap', '#2f55b8', rough=0.75)
    capw = mat('CapBadge', '#f6f1e6', rough=0.6)
    earin = mat('EarInnerDark', '#3b3640', rough=0.8)
    grey, dark, light = lin('#8f9199'), lin('#2c2c33'), lin('#f1eee7')

    head = blob('RaccoonHead', [
        ('ell', (0, -0.01, 0.03), (0.29, 0.26, 0.25)),
        ('ell', (0.22, 0.02, -0.08), (0.15, 0.12, 0.1)),
        ('ell', (-0.22, 0.02, -0.08), (0.15, 0.12, 0.1)),
        ('ell', (0.33, -0.01, -0.1), (0.07, 0.06, 0.045)),
        ('ell', (-0.33, -0.01, -0.1), (0.07, 0.06, 0.045)),
        ('ell', (0, 0.22, -0.07), (0.095, 0.12, 0.075)),
    ], res=0.019, tris=20000)
    head.data.materials.append(fur)
    parts = [head]
    for sx in (-1, 1):
        e = sphere('ear', fur, (0, 0, 0), 1.0, scale=(0.1, 0.045, 0.11), seg=20, rings=10)
        e.rotation_euler = (0, sx * 0.42, 0)
        e.location = (sx * 0.2, -0.06, 0.37)
        apply_xf(e)
        parts.append(e)
        ei = sphere('earIn', earin, (0, 0, 0), 1.0, scale=(0.062, 0.02, 0.07), seg=16, rings=8)
        ei.rotation_euler = (0, sx * 0.42, 0)
        ei.location = (sx * 0.203, -0.032, 0.372)
        apply_xf(ei)
        parts.append(ei)
        parts += eye(head, sx * 0.12, 0.035, black, shine, white=sclera, size=(0.036, 0.05, 0.022))
    loc, nrm = on_face(head, 0, -0.045)
    parts.append(align_to(sphere('nose', nose, (0, 0, 0), 1.0, scale=(0.045, 0.03, 0.03), seg=16, rings=8), nrm, loc - nrm * 0.006))
    parts.append(mouth(head, loc.z - 0.05, 0.036, nose, r=0.006))

    def col(p):
        c = grey
        front = sstep(0.0, 0.1, p.y)
        mask = sstep(-0.075, -0.04, p.z) * sstep(0.12, 0.08, p.z) * front * sstep(0.31, 0.25, abs(p.x))
        brow = sstep(0.08, 0.11, p.z) * sstep(0.18, 0.15, p.z) * front * sstep(0.22, 0.16, abs(p.x))
        cheek = sstep(-0.05, -0.1, p.z) * sstep(0.14, 0.24, abs(p.x))
        muzzle = sstep(-0.035, -0.06, p.z) * sstep(0.08, 0.15, p.y)
        chin = sstep(-0.12, -0.17, p.z)
        c = mix(c, light, max(brow, cheek, chin))
        c = mix(c, dark, mask)
        return mix(c, light, muzzle)
    eye_at, _ = on_face(head, 0.12, 0.035)
    head = join(parts, 'RaccoonHead')
    paint(head, col)

    def coat(p):
        n = 0.036 + 0.05 * sstep(0.02, -0.07, p.z) * sstep(0.16, 0.3, abs(p.x))     # cheek ruffs
        n = n + (0.012 - n) * sstep(0.13, 0.22, p.y)                                 # muzzle
        n *= sstep(0.06, 0.12, near(p, *eye_at)) * sstep(0.03, 0.07, (p - loc).length)
        n *= 0.25 + 0.75 * sstep(0.03, 0.08, (p - Vector((0, loc.y, loc.z - 0.05))).length)
        n *= sstep(0.16, 0.1, p.z)                                                    # pressed flat by the cap
        return max(n, 0.018 * sstep(0.12, 0.09, near(p, 0.215, -0.06, 0.4)))          # ears
    comb(head, coat)

    # Repo crew cap: dome, front brim, button and a badge. Material 'Cap' is recolored per crew.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.3, location=(0, -0.04, 0.15))
    dome = bpy.context.view_layer.objects.active
    dome.name = 'dome'
    dome.scale = (1.04, 1.04, 0.82)
    apply_xf(dome)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(dome.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.165), plane_no=(0, 0, 1),
                           clear_inner=True)
    bm.to_mesh(dome.data)
    bm.free()
    md = dome.modifiers.new('s', 'SOLIDIFY')
    md.thickness = 0.02
    apply_mods(dome)
    dome.data.materials.append(capm)
    activate(dome)
    bpy.ops.object.shade_smooth()
    cap = [dome,
           cylinder('brim', capm, (0, 0.17, 0.175), 0.19, 0.022, rot=(0.18, 0, 0), scale=(1.0, 0.62, 1), verts=32),
           sphere('button', capm, (0, -0.04, 0.41), 0.03, scale=(1, 1, 0.6), seg=12, rings=6)]
    loc, nrm = ray(dome, (0, 2, 0.27), (0, -1, 0))
    if loc is not None:
        cap.append(align_to(cylinder('badge', capw, (0, 0, 0), 0.06, 0.01, verts=24), nrm, loc + nrm * 0.004))
        t = text_mesh('badgeR', 'R', nose, 0.075, (0, 0, 0), (0, 0, pi))
        cap.append(align_to(t, nrm, loc + nrm * 0.011))
    head = join([head] + cap, 'RaccoonHead')
    return dict(objs=[head], center=(0, 0, 0.05), size=0.75)


# ---------------------------------------------------------------- export & preview
def export(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_normals=True, export_yup=True, export_cameras=False, export_lights=False)


def preview(name, info, outdir, samples):
    from build_cars import preview as car_preview
    if name == 'fox':
        kart = os.path.join(os.path.dirname(HERE), 'assets', 'cars', 'kart.glb')
        if os.path.exists(kart):
            bpy.ops.import_scene.gltf(filepath=kart)
    if name == 'raccoon':  # the head is modeled around its center; lift it off the ground
        for o in info['objs']:
            o.location.z += 0.4
        info = dict(info, center=(0, 0, 0.45))
    car_preview(name, info, outdir, samples)


def build_lite():
    """The crew's driver as seen through a cruiser's glass: the same head at a tenth of the
    triangles, every colour baked into the vertices so it draws in one go."""
    import bmesh
    import json
    import struct
    out = os.path.join(OUT, 'raccoon.glb')
    with open(out, 'rb') as f:             # importing hides plain colours behind a mix node: read them here
        size = struct.unpack('<12xI4x', f.read(20))[0]
        plain = {m['name']: m.get('pbrMetallicRoughness', {}).get('baseColorFactor', (1, 1, 1))[:3]
                 for m in json.loads(f.read(size))['materials']}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=out)
    for ob in [o for o in bpy.data.objects if o.type == 'MESH']:
        activate(ob)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.separate(type='MATERIAL')
        bpy.ops.object.mode_set(mode='OBJECT')
    parts = [o for o in bpy.data.objects if o.type == 'MESH' and o.data.polygons]
    for ob in parts:
        activate(ob)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        if n > 60:
            md = ob.modifiers.new('d', 'DECIMATE')
            md.ratio = max(.1, min(1, 40 / n)) if n < 700 else .16
            apply_mods(ob)
        me = ob.data
        used = me.materials[me.polygons[0].material_index]
        furry = bool(used) and used.name.split('.')[0] == 'Fur'
        if not furry:
            comb(ob, lambda p: 0.0)
        cap = bool(used) and used.name.split('.')[0] == 'Cap'
        tint = [plain.get(m.name.split('.')[0], (1, 1, 1)) if m else (1, 1, 1) for m in me.materials]
        old = me.color_attributes[0] if me.color_attributes else None
        read = (lambda li, vi: old.data[li if old.domain == 'CORNER' else vi].color[:3]) if old else (lambda li, vi: (1, 1, 1))
        cols = [(1, 1, 1)] * len(me.loops)
        for p in me.polygons:
            t = tint[p.material_index] if tint else (1, 1, 1)
            for li in p.loop_indices:
                c = read(li, me.loops[li].vertex_index)
                cols[li] = c if furry else tuple(t)   # eyes, nose and badge keep their own colour
        for a in list(me.color_attributes):
            me.color_attributes.remove(a)
        layer = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
        for d, c in zip(layer.data, cols):
            d.color = (1, 1, 1, 1) if cap else (*c, 1)
        me.materials.clear()
        ob['cap'] = cap
    caps = [o for o in parts if o['cap']]
    head = join([o for o in parts if not o['cap']], 'Head')
    for old in list(bpy.data.materials):   # so the new cap is 'Cap', the name the game tints
        bpy.data.materials.remove(old)
    m = fur_mat('Lite', .9)                # reads 'Col', which puts it in the file as COLOR_0
    c = bpy.data.materials.new('Cap')
    c.use_nodes = True
    c.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .9
    keep = [head] + ([join(caps, 'CapLite')] if caps else [])
    for ob, mm in zip(keep, (m, c)):
        ob.data.materials.append(mm)
        for p in ob.data.polygons:
            p.use_smooth = True
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    activate(head)
    for o in keep:
        o.select_set(True)
    path = os.path.join(OUT, 'raccoon_lite.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True)
    print('[chars] raccoon_lite -> %d tris' % sum(len(p.vertices) - 2 for o in keep for p in o.data.polygons))


def main():
    args = parse_args()
    builders = dict(fox=build_fox, raccoon=build_raccoon)
    for name in args.only:
        if name == 'lite':
            build_lite()
            continue
        reset()
        info = builders[name]()
        path = os.path.join(OUT, name + '.glb')
        export(info['objs'], path)
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in info['objs'] if o.type == 'MESH')
        print('[chars] %s -> %s (%d tris)' % (name, path, tris))
        if args.preview:
            preview(name, info, args.preview, args.samples)
        if name == 'raccoon':
            build_lite()


if __name__ == '__main__':
    main()
