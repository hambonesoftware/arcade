# Builds Repo Rally's roadside scenery in Blender and exports it as one GLB.
#
#   blender -b --python tools/build_scenery.py -- [--only cottage_a tree_round ...] [--preview DIR] [--samples N]
#
# Cottages are assembled from beveled parts: a stone plinth, plaster walls with timber framing,
# layered shingle rows, an arched door, shuttered windows with flower boxes, a chimney and a
# stepping-stone path. Tree canopies, bushes and clouds are metaballs (puffy lobes that blend
# into one soft shape); pines are scalloped tiers; palms are ringed trunks with comb fronds.
#
# Every object carries a 'Col' vertex color layer that multiplies its material color: baked
# shading (darker under eaves and canopies, lighter on top) plus per-part tints. The game
# recolors materials named Wall, Roof, Shutter, Door and Fruit per instance.
#
# Same axes as build_cars.py: +X right, +Y forward (the game's -Z), +Z up. Each object's
# origin is its footprint center on the ground; cottages face -Y (toward the road in game).
import os
import sys
import random

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_cars import (bpy, bmesh, Vector, pi, sin, cos, radians, argparse, link, activate, apply_mods, apply_xf,
                        join, mat, lin, reset, sphere, cylinder, torus, rbox, tube, smooth, mesh_obj, set_mat, ray)
from build_chars import blob, sstep, mix
from mathutils import noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'assets', 'scenery', 'scenery.glb')
ITEMS = ['cottage_a', 'cottage_b', 'tree_round', 'tree_round2', 'tree_blossom', 'tree_fruit', 'pine', 'palm',
         'cloud_1', 'cloud_2', 'cloud_3']
FLOWERS = ['#ff7aa8', '#ffd34d', '#ffffff', '#e8464a', '#b07cff', '#ff9a3c']


def parse_args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument('--only', nargs='*', default=ITEMS)
    p.add_argument('--preview', default='')
    p.add_argument('--samples', type=int, default=12)
    return p.parse_args(a)


# ---------------------------------------------------------------- vertex color layer
def col_layer(ob):
    me = ob.data
    a = me.color_attributes.get('Col')
    if a is None:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        for d in a.data:
            d.color = (1.0, 1.0, 1.0, 1.0)
    return a


def tint(ob, c=(1.0, 1.0, 1.0)):
    """Fill the layer: c is an RGB triple, a gray value, or fn(co, normal) -> RGB/gray."""
    a = col_layer(ob)
    me = ob.data
    for v in me.vertices:
        k = c(v.co, v.normal) if callable(c) else c
        if isinstance(k, (int, float)):
            k = (k, k, k)
        a.data[v.index].color = (k[0], k[1], k[2], 1.0)
    return ob


def shade(ob, fns):
    """Multiply the layer by fn(co, normal) on faces whose material name is a key of fns."""
    me = ob.data
    a = col_layer(ob)
    names = [m.name if m else '' for m in me.materials]
    vm = {}
    for p in me.polygons:
        n = names[p.material_index] if p.material_index < len(names) else ''
        if n in fns:
            for v in p.vertices:
                vm[v] = fns[n]
    for vi, fn in vm.items():
        v = me.vertices[vi]
        k = fn(v.co, v.normal)
        if isinstance(k, (int, float)):
            k = (k, k, k)
        c = a.data[vi].color
        a.data[vi].color = (c[0] * k[0], c[1] * k[1], c[2] * k[2], 1.0)
    return ob


def finish(parts, name):
    parts = [p for p in parts if p]
    for p in parts:
        col_layer(p)
    ob = join(parts, name)
    me = ob.data
    try:
        me.color_attributes.active_color = me.color_attributes['Col']
        me.color_attributes.render_color_index = me.color_attributes.find('Col')
    except Exception:
        pass
    return ob


def nz(co, f=1.0, seed=0.0):
    return noise.noise(Vector((co.x * f + seed, co.y * f - seed * 0.7, co.z * f + seed * 0.3)))


# ---------------------------------------------------------------- materials
def mats():
    m = dict(
        wall=mat('Wall', '#f6ead3', rough=0.92),
        roof=mat('Roof', '#d0463c', rough=0.62),
        shutter=mat('Shutter', '#3f8fd6', rough=0.6),
        door=mat('Door', '#8a5a36', rough=0.6),
        trim=mat('Trim', '#f7f2e6', rough=0.6),
        timber=mat('Timber', '#6e4a30', rough=0.85),
        stone=mat('Stone', '#aaa293', rough=0.95),
        window=mat('Window', '#ffcf7a', rough=0.3, emit=1.0),
        brass=mat('Brass', '#ffd25a', rough=0.3, metal=1.0),
        leaf=mat('Leaf', '#ffffff', rough=0.9),
        flower=mat('Flower', '#ffffff', rough=0.6),
        bark=mat('Bark', '#7a5638', rough=0.95),
        needle=mat('Needle', '#ffffff', rough=0.9),
        palmbark=mat('PalmBark', '#a6845a', rough=0.95),
        frond=mat('Frond', '#ffffff', rough=0.75),
        fruit=mat('Fruit', '#ffffff', rough=0.4),
        nut=mat('Coconut', '#6a4a2a', rough=0.7),
        cloud=mat('Cloud', '#ffffff', rough=1.0),
    )
    m['frond'].use_backface_culling = False
    return m


# ---------------------------------------------------------------- cottage features
# Built in a canonical frame: the wall surface is the plane y=0 with its outside toward -Y;
# x runs along the wall, z is height above the ground. mount() turns them onto a wall.
def window_parts(m, x, z, w=0.6, h=0.62, shutters=True, box=True, seed=0):
    rng = random.Random(seed)
    P = [rbox('wframe', m['trim'], (w + 0.14, 0.1, h + 0.14), (x, -0.03, z), r=0.03, seg=1),
         rbox('wglass', m['window'], (w, 0.06, h), (x, -0.05, z), r=0.012, seg=1),
         rbox('mull', m['trim'], (0.05, 0.1, h), (x, -0.08, z), r=0.015, seg=1),
         rbox('mull', m['trim'], (w, 0.1, 0.05), (x, -0.08, z), r=0.015, seg=1),
         rbox('sill', m['trim'], (w + 0.28, 0.22, 0.07), (x, -0.1, z - h / 2 - 0.08), r=0.025, seg=1)]
    if shutters:
        sw = w * 0.5
        for s in (-1, 1):
            cx = x + s * (w / 2 + 0.08 + sw / 2)
            P.append(rbox('shutter', m['shutter'], (sw, 0.05, h + 0.1), (cx, -0.04, z), r=0.02, seg=1))
            P.append(tint(rbox('rail', m['shutter'], (sw * 0.8, 0.05, 0.06), (cx, -0.07, z), r=0.012, seg=1), 0.8))
    if box:
        bz = z - h / 2 - 0.22
        P.append(rbox('fbox', m['timber'], (w + 0.2, 0.26, 0.2), (x, -0.17, bz), r=0.03, seg=1))
        P.append(tint(sphere('fleaf', m['leaf'], (x, -0.17, bz + 0.11), 1.0, scale=(w * 0.55, 0.12, 0.08), seg=10, rings=5),
                      lin('#3f8a3a')))
        for i in range(5):
            fx = x - w / 2 + (i + 0.5) * w / 5
            P.append(tint(sphere('flw', m['flower'], (fx + rng.uniform(-0.03, 0.03), -0.2 + rng.uniform(-0.05, 0.04),
                                                      bz + 0.2 + rng.uniform(0, 0.05)), 0.062, seg=7, rings=4),
                          lin(rng.choice(FLOWERS))))
    return P


def door_parts(m, x, w=0.72, h=1.2, z0=0.25):
    rh = h - w / 2
    return [rbox('dframe', m['trim'], (w + 0.16, 0.1, rh + 0.06), (x, -0.03, z0 + rh / 2), r=0.03),
            cylinder('darchf', m['trim'], (x, -0.03, z0 + rh), w / 2 + 0.08, 0.098, rot=(pi / 2, 0, 0), verts=28),
            rbox('door', m['door'], (w, 0.1, rh), (x, -0.06, z0 + rh / 2), r=0.02),
            cylinder('darch', m['door'], (x, -0.06, z0 + rh), w / 2, 0.098, rot=(pi / 2, 0, 0), verts=28),
            tint(rbox('plank', m['door'], (0.025, 0.02, rh + w * 0.3), (x - w / 6, -0.115, z0 + (rh + w * 0.3) / 2),
                      r=0.008, seg=1), 0.6),
            tint(rbox('plank', m['door'], (0.025, 0.02, rh + w * 0.3), (x + w / 6, -0.115, z0 + (rh + w * 0.3) / 2),
                      r=0.008, seg=1), 0.6),
            sphere('knob', m['brass'], (x + w * 0.3, -0.14, z0 + rh * 0.55), 0.04, seg=10, rings=6),
            cylinder('dwin', m['window'], (x, -0.112, z0 + rh + 0.02), w * 0.17, 0.02, rot=(pi / 2, 0, 0), verts=16),
            torus('dwinf', m['brass'], (x, -0.115, z0 + rh + 0.02), w * 0.17, 0.018, rot=(pi / 2, 0, 0), seg=16, mseg=5),
            rbox('step', m['stone'], (w + 0.4, 0.5, 0.14), (x, -0.25, z0 - 0.07 + 0.02), r=0.04)]


def round_window(m, x, z, r=0.22):
    return [torus('rwf', m['trim'], (x, -0.05, z), r, 0.045, rot=(pi / 2, 0, 0), seg=18, mseg=4),
            cylinder('rwg', m['window'], (x, -0.03, z), r, 0.04, rot=(pi / 2, 0, 0), verts=24),
            rbox('rwm', m['trim'], (0.035, 0.06, 2 * r), (x, -0.06, z), r=0.01, seg=1),
            rbox('rwm', m['trim'], (2 * r, 0.06, 0.035), (x, -0.06, z), r=0.01, seg=1)]


def wall_lamp(m, x, z):
    return [rbox('lampb', m['timber'], (0.06, 0.14, 0.06), (x, -0.07, z + 0.12), r=0.015, seg=1),
            rbox('lampc', m['timber'], (0.16, 0.16, 0.04), (x, -0.16, z + 0.15), r=0.015, seg=1),
            rbox('lampg', m['window'], (0.12, 0.12, 0.18), (x, -0.16, z + 0.04), r=0.02, seg=1),
            rbox('lampd', m['timber'], (0.15, 0.15, 0.03), (x, -0.16, z - 0.065), r=0.01, seg=1)]


def bush(m, loc, r, seed):
    rng = random.Random(seed)
    x, y, z = loc
    el = [('ell', (x, y, z + r * 0.4), (r * 0.7, r * 0.65, r * 0.55))]
    for cnt, rf, zf, sz in ((6, 0.62, 0.35, 0.42), (3, 0.28, 0.85, 0.4)):
        off = rng.uniform(0, 2 * pi)
        for i in range(cnt):
            a = off + 2 * pi * i / cnt + rng.uniform(-0.25, 0.25)
            el.append(('ball', (x + cos(a) * r * rf, y + sin(a) * r * rf * 0.9, z + r * zf), r * sz * rng.uniform(0.9, 1.12)))
    ob = blob('bush', el, res=r * 0.07, tris=380)
    set_mat(ob, m['leaf'])
    base, light, dark = lin('#3f8a3a'), lin('#7fbd52'), lin('#1f4a22')

    def f(co, no):
        t = sstep(z, z + r * 1.3, co.z)
        c = mix(dark, base, sstep(0.0, 0.5, t))
        c = mix(c, light, sstep(0.55, 1.0, t) * 0.7)
        k = 1 + 0.15 * nz(co, 4.0, seed)
        return [v * k for v in c]
    return tint(ob, f)


def mount(parts, face, W, D):
    th, c = {'-y': (0, (0, -D / 2)), '+y': (pi, (0, D / 2)), '+x': (pi / 2, (W / 2, 0)),
             '-x': (-pi / 2, (-W / 2, 0))}[face]
    for p in parts:
        p.rotation_euler = (0, 0, th)
        p.location = (c[0], c[1], 0)
        apply_xf(p)
    return parts


# ---------------------------------------------------------------- cottage shell
def cottage(kind):
    m = mats()
    rng = random.Random(11 if kind == 'a' else 23)
    Z0 = 0.25
    if kind == 'a':   # long side to the road, low roof
        W, D, H, slope = 3.1, 2.5, 1.85, radians(36)
    else:             # gable end to the road, steep roof (built ridge-along-X, turned at the end)
        W, D, H, slope = 3.0, 2.6, 1.7, radians(47)
    rise = (D / 2) * sin(slope) / cos(slope)
    Zt = Z0 + H
    Zr = Zt + rise
    P = []
    P.append(rbox('plinth', m['stone'], (W + 0.2, D + 0.2, 0.3), (0, 0, 0.15), r=0.05))
    for i in range(14):  # fieldstones set into the plinth
        side = rng.choice(('-y', '+y', '-x', '+x', '-y', '-y'))
        u = rng.uniform(-0.5, 0.5)
        if side in ('-y', '+y'):
            px, py = u * W, (D / 2 + 0.1) * (-1 if side == '-y' else 1)
        else:
            px, py = (W / 2 + 0.1) * (-1 if side == '-x' else 1), u * D
        s = rng.uniform(0.09, 0.15)
        P.append(tint(sphere('fs', m['stone'], (px, py, rng.uniform(0.08, 0.22)), 1.0, scale=(s * 1.4, s * 1.4, s * 0.8),
                             rot=(0, 0, rng.uniform(0, pi)), seg=7, rings=4), rng.uniform(0.78, 1.08)))
    P.append(rbox('walls', m['wall'], (W, D, H), (0, 0, Z0 + H / 2), r=0.04))
    for sx in (-1, 1):
        for sy in (-1, 1):
            P.append(rbox('post', m['timber'], (0.15, 0.15, H), (sx * W / 2, sy * D / 2, Z0 + H / 2), r=0.025, seg=1))
    P.append(rbox('beam', m['timber'], (W + 0.08, D + 0.08, 0.13), (0, 0, Zt - 0.04), r=0.025))
    P.append(rbox('belt', m['timber'], (W + 0.04, D + 0.04, 0.08), (0, 0, Z0 + 0.04), r=0.02, seg=1))
    # attic gable prism
    bm = bmesh.new()
    tri = []
    for x in (-W / 2 + 0.005, W / 2 - 0.005):
        tri.append([bm.verts.new((x, -D / 2, Zt)), bm.verts.new((x, D / 2, Zt)), bm.verts.new((x, 0, Zr))])
    bm.faces.new(tri[0][::-1])
    bm.faces.new(tri[1])
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((tri[0][i], tri[0][j], tri[1][j], tri[1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    P.append(set_mat(mesh_obj('gable', bm), m['wall']))
    # gable timbers: a pair of braces leaning in on each end
    for sx in (-1, 1):
        x = sx * (W / 2 + 0.02)
        for sy in (-1, 1):
            P.append(rbox('brace', m['timber'], (0.06, 0.1, rise * 0.5), (x, sy * D * 0.3, Zt + rise * 0.22),
                          rot=(sy * 0.75, 0, 0), r=0.015, seg=1))
    # roof: layered shingle rows on each slope
    over, n = 0.38, 6
    L = (D / 2 + over) / cos(slope)
    for s in (-1, 1):
        down = Vector((0, s * cos(slope), -sin(slope)))
        nrm = Vector((0, s * sin(slope), cos(slope)))
        for i in range(n):
            d = (i + 0.5) * L / n
            c = Vector((0, 0, Zr)) + down * d + nrm * (0.05 + 0.014 * (n - i))
            row = rbox('shingles', m['roof'], (W + 0.72 + rng.uniform(-0.03, 0.03), L / n * 1.32, 0.07),
                       tuple(c), rot=(-s * (slope + radians(4)), 0, rng.uniform(-0.012, 0.012)), r=0.03, seg=2)
            P.append(tint(row, rng.uniform(0.82, 1.0)))
        for sx in (-1, 1):  # barge boards
            c = Vector((sx * (W / 2 + over), 0, Zr)) + down * (L / 2) + nrm * 0.01
            P.append(rbox('barge', m['trim'], (0.08, L + 0.05, 0.16), tuple(c), rot=(-s * slope, 0, 0), r=0.025, seg=1))
    P.append(tint(cylinder('ridge', m['roof'], (0, 0, Zr + 0.1), 0.12, W + 0.85, rot=(0, pi / 2, 0), verts=16), 0.75))
    # chimney (back slope)
    cx, cy = W * 0.27, D * 0.22
    P.append(rbox('chimney', m['stone'], (0.5, 0.5, 1.5), (cx, cy, Zr - 0.15), r=0.04))
    P.append(tint(rbox('chimcap', m['stone'], (0.62, 0.62, 0.1), (cx, cy, Zr + 0.62), r=0.03), 0.7))
    P.append(tint(rbox('chimpot', m['timber'], (0.2, 0.2, 0.2), (cx, cy, Zr + 0.75), r=0.04, seg=1), 0.9))

    if kind == 'a':
        dx = -0.72
        P += mount(door_parts(m, dx), '-y', W, D)
        P += mount(window_parts(m, 0.75, Z0 + 1.05, seed=1), '-y', W, D)
        P += mount(wall_lamp(m, dx + 0.7, Z0 + 1.2), '-y', W, D)
        # door canopy
        cz = Z0 + 1.38
        canopy = [tint(rbox('canopy', m['roof'], (1.15, 0.62, 0.07), (dx, -0.3, cz + 0.05), rot=(0.32, 0, 0), r=0.025), 0.92),
                  rbox('cbr', m['timber'], (0.06, 0.4, 0.06), (dx - 0.48, -0.2, cz - 0.12), rot=(-0.75, 0, 0), r=0.01, seg=1),
                  rbox('cbr', m['timber'], (0.06, 0.4, 0.06), (dx + 0.48, -0.2, cz - 0.12), rot=(-0.75, 0, 0), r=0.01, seg=1)]
        P += mount(canopy, '-y', W, D)
        P += mount(window_parts(m, 0, Z0 + 1.05, seed=2), '+x', W, D)
        P += mount(window_parts(m, 0, Z0 + 1.05, seed=3), '-x', W, D)
        P += mount(window_parts(m, -0.5, Z0 + 1.05, box=False, seed=4), '+y', W, D)
        P += mount(round_window(m, 0, Zt + rise * 0.42, 0.19), '+x', W + 0.06, D)
        P += mount(round_window(m, 0, Zt + rise * 0.42, 0.19), '-x', W + 0.06, D)
        bushes = [((-W / 2 - 0.1, -D / 2 - 0.45, 0), 0.42), ((W / 2 + 0.05, -D / 2 - 0.4, 0), 0.5),
                  ((W / 2 + 0.45, D * 0.2, 0), 0.4)]
        path_x, path_y0 = dx, -D / 2
    else:
        # front is the -x gable end; it is turned to face -Y at the end
        P += mount(door_parts(m, 0, w=0.74), '-x', W, D)
        P += mount(window_parts(m, -0.82, Z0 + 1.05, w=0.38, h=0.55, shutters=False, seed=5), '-x', W, D)
        P += mount(window_parts(m, 0.82, Z0 + 1.05, w=0.38, h=0.55, shutters=False, seed=6), '-x', W, D)
        P += mount(round_window(m, 0, Zt + rise * 0.4, 0.26), '-x', W + 0.06, D)
        P += mount(round_window(m, 0, Zt + rise * 0.4, 0.22), '+x', W + 0.06, D)
        for face, seed in (('-y', 7), ('+y', 8)):
            P += mount(window_parts(m, -0.65, Z0 + 1.05, seed=seed), face, W, D)
            P += mount(window_parts(m, 0.75, Z0 + 1.05, box=False, seed=seed + 10), face, W, D)
        P += mount(window_parts(m, 0, Z0 + 1.05, box=False, seed=9), '+x', W, D)
        # porch: posts and a little gabled roof over the door
        pz = Z0 + 1.55
        porch = [rbox('ppost', m['timber'], (0.11, 0.11, pz - 0.1), (sx * 0.62, -0.82, (pz - 0.1) / 2 + 0.05), r=0.02, seg=1)
                 for sx in (-1, 1)]
        porch.append(rbox('pdeck', m['stone'], (1.6, 0.95, 0.16), (0, -0.5, 0.08), r=0.04))
        porch.append(rbox('pbeam', m['timber'], (1.4, 0.12, 0.12), (0, -0.82, pz), r=0.02, seg=1))
        for sx in (-1, 1):
            porch.append(tint(rbox('proof', m['roof'], (0.92, 1.1, 0.07), (sx * 0.4, -0.45, pz + 0.3), rot=(0, sx * 0.62, 0),
                                   r=0.025), 0.92))
        porch.append(tint(cylinder('pridge', m['roof'], (0, -0.45, pz + 0.6), 0.07, 1.16, rot=(pi / 2, 0, 0), verts=12), 0.75))
        porch.append(set_mat(mesh_obj('pgable', _tri_prism((-0.62, pz + 0.06), (0.62, pz + 0.06), (0, pz + 0.52), -1.0, -0.9)),
                             m['wall']))
        porch += wall_lamp(m, 0, Z0 + 1.4)
        P += mount(porch, '-x', W, D)
        bushes = [((-W / 2 - 0.4, -D / 2 - 0.1, 0), 0.45), ((-W / 2 - 0.4, D / 2 + 0.05, 0), 0.4),
                  ((W * 0.1, D / 2 + 0.45, 0), 0.45)]
        path_x, path_y0 = None, None
    for i, (loc, r) in enumerate(bushes):
        P.append(bush(m, loc, r, 31 + i + (0 if kind == 'a' else 10)))
    ob = finish(P, 'Cottage_A' if kind == 'a' else 'Cottage_B')
    if kind == 'b':
        ob.rotation_euler = (0, 0, pi / 2)
        apply_xf(ob)
    # stepping-stone path toward the road
    stones = []
    px = path_x if kind == 'a' else 0.0
    py = (-D / 2 if kind == 'a' else -W / 2 - 0.7)
    for i in range(4):
        y = py - 0.75 - i * 0.62
        s = cylinder('pstone', m['stone'], (px + rng.uniform(-0.12, 0.12), y, 0.025), rng.uniform(0.22, 0.28), 0.06, verts=12,
                     scale=(1.25, 1.0, 1.0))
        stones.append(tint(s, rng.uniform(0.85, 1.0)))
    ob = finish([ob] + stones, ob.name)
    shade(ob, {
        'Wall': lambda co, no: (0.74 + 0.26 * sstep(Z0, Z0 + 0.9, co.z)) * (1 - 0.14 * sstep(Zt - 0.4, Zt, co.z) * (co.z < Zt + 0.02))
        * (1 + 0.05 * nz(co, 3.0, 2)),
        'Stone': lambda co, no: 0.86 + 0.16 * nz(co, 6.0, 5),
        'Timber': lambda co, no: 0.9 + 0.12 * nz(Vector((co.x * 0.3, co.y * 0.3, co.z * 4)), 3.0, 9),
        'Roof': lambda co, no: 0.94 + 0.08 * nz(co, 2.5, 4),
    })
    return ob


def _tri_prism(a, b, c, y0, y1):
    """Triangle (x,z) a-b-c extruded along y from y0 to y1."""
    bm = bmesh.new()
    r0 = [bm.verts.new((p[0], y0, p[1])) for p in (a, b, c)]
    r1 = [bm.verts.new((p[0], y1, p[1])) for p in (a, b, c)]
    bm.faces.new(r0)
    bm.faces.new(r1[::-1])
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((r0[i], r1[i], r1[j], r0[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------------------------------------------------------------- trees
def trunk(m, h, r0, r1, bend=(0.12, 0.05), segs=12, seed=0, name='trunk'):
    bm = bmesh.new()
    prof = [(0.0, r0 * 1.8), (0.07, r0 * 1.38), (0.2, r0 * 1.1)]
    prof += [(0.2 + (h - 0.2) * t, r0 + (r1 - r0) * t) for t in (0.25, 0.5, 0.75, 1.0)]
    rings = []
    for z, r in prof:
        t = z / h
        ox, oy = bend[0] * t * t, bend[1] * t * t
        lob = 0.22 * (1 - min(1.0, z / 0.28))
        rings.append([bm.verts.new((ox + r * (1 + lob * sin(5 * 2 * pi * i / segs + seed)) * cos(2 * pi * i / segs),
                                    oy + r * (1 + lob * sin(5 * 2 * pi * i / segs + seed)) * sin(2 * pi * i / segs), z))
                      for i in range(segs)])
    for j in range(len(rings) - 1):
        for i in range(segs):
            k = (i + 1) % segs
            bm.faces.new((rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]))
    ob = set_mat(mesh_obj(name, bm), m)
    smooth(ob, 80, weighted=False)
    return tint(ob, lambda co, no: 0.78 + 0.22 * (0.5 + 0.5 * nz(Vector((co.x * 6, co.y * 6, co.z * 0.8)), 1.0, seed)))


def canopy(m, rng, cz, R, flat=1.0, lobes=7, colors=('#4c9a40', '#8cc85a', '#22512a'), seed=0, tris=1700):
    # a core plus rings of leafy puffs: lower skirt, wide middle, shoulders, crown
    el = [('ell', (0, 0, cz), (R * 0.72, R * 0.72, R * 0.6 * flat))]
    for zf, rf, cnt, sz in ((-0.5, 0.5, 5, 0.38), (-0.05, 0.74, lobes + 1, 0.4), (0.4, 0.55, 6, 0.38), (0.72, 0.2, 3, 0.36)):
        off = rng.uniform(0, 2 * pi)
        for i in range(cnt):
            a = off + 2 * pi * i / cnt + rng.uniform(-0.22, 0.22)
            el.append(('ball', (cos(a) * R * rf, sin(a) * R * rf, cz + (zf * flat + rng.uniform(-0.07, 0.07)) * R),
                       R * sz * rng.uniform(0.88, 1.14)))
    ob = blob('canopy', el, res=R * 0.045, tris=tris)
    set_mat(ob, m)
    base, light, dark = (lin(c) for c in colors)

    def f(co, no):
        t = sstep(cz - R * 0.95 * flat, cz + R * 1.0 * flat, co.z)
        c = mix(dark, base, sstep(0.0, 0.55, t))
        c = mix(c, light, sstep(0.55, 1.0, t) * 0.8)
        c = mix(c, dark, 0.35 * max(0.0, -no.z))                      # undersides in shade
        k = 1 + 0.16 * nz(co, 2.6, seed) + 0.06 * nz(co, 9.0, seed + 3)  # leafy clumps
        return [v * k for v in c]
    return tint(ob, f)


def leafy_tree(name, seed, R=1.15, h=1.55, flat=1.0, colors=('#4c9a40', '#8cc85a', '#22512a'), fruit=False, tris=1700):
    m = mats()
    rng = random.Random(seed)
    bend = (rng.uniform(-0.15, 0.15), rng.uniform(-0.1, 0.1))
    t = trunk(m['bark'], h + 0.4, 0.17, 0.1, bend=bend, seed=seed)
    top = Vector((bend[0], bend[1], h))
    br = [tube('branch', m['bark'], [tuple(top - Vector((0, 0, 0.35))), tuple(top + Vector((cos(a) * 0.35, sin(a) * 0.35, 0.3))),
                                    tuple(top + Vector((cos(a) * 0.65, sin(a) * 0.65, 0.75)))], 0.055, res=1)
          for a in (rng.uniform(0, 2 * pi), rng.uniform(0, 2 * pi))]
    for b in br:
        tint(b, 0.85)
    cz = h + R * 0.82 * flat
    can = canopy(m['leaf'], rng, cz, R, flat=flat, colors=colors, seed=seed, tris=tris)
    can.location = (bend[0], bend[1], 0)
    apply_xf(can)
    P = [t, can] + br
    if fruit:
        for i in range(11):
            a = 2 * pi * i / 11 + rng.uniform(-0.2, 0.2)
            e = rng.uniform(-0.35, 0.55)
            d = Vector((cos(a) * cos(e), sin(a) * cos(e), sin(e)))
            c0 = Vector((bend[0], bend[1], cz))
            loc, nrm = ray(can, c0 + d * 4.0, -d)
            if loc is None:
                continue
            P.append(sphere('fruit', m['fruit'], tuple(loc + nrm * 0.07), 0.12, scale=(1, 1, 0.92), seg=10, rings=6))
            P.append(tint(sphere('fleaf', m['leaf'], tuple(loc + nrm * 0.12 + Vector((0.05, 0, 0.1))), 0.05,
                                 scale=(1.6, 0.7, 0.4), rot=(0, 0.6, a), seg=8, rings=4), lin('#3f8a3a')))
    return finish(P, name)


def pine(name='Pine', seed=5):
    m = mats()
    rng = random.Random(seed)
    P = [trunk(m['bark'], 1.0, 0.14, 0.09, bend=(0, 0), seed=seed)]
    tiers = [(0.55, 1.2, 1.2), (1.25, 0.98, 1.05), (1.85, 0.76, 0.95), (2.4, 0.52, 0.85)]
    base, light, dark = lin('#2f6b3a'), lin('#5f9c4c'), lin('#16361f')
    for ti, (z0, R, hh) in enumerate(tiers):
        bm = bmesh.new()
        segs, ph = 40, rng.uniform(0, 2 * pi)
        lobes = 7 + ti % 2
        prof = [(0.0, z0 + hh), (0.22, z0 + hh * 0.72), (0.5, z0 + hh * 0.42), (0.8, z0 + hh * 0.16), (1.0, z0 + 0.02),
                (0.92, z0 - 0.05), (0.55, z0 + 0.12), (0.15, z0 + 0.25)]
        rings = []
        for rr, z in prof:
            ring = []
            for i in range(segs):
                a = 2 * pi * i / segs
                w = cos(lobes * a + ph)
                rad = R * rr * (1 + 0.11 * w * min(1.0, rr * 1.6))
                zz = z - 0.09 * w * rr * rr
                ring.append(bm.verts.new((rad * cos(a), rad * sin(a), zz)))
            rings.append(ring)
        for j in range(len(rings) - 1):
            for i in range(segs):
                k = (i + 1) % segs
                bm.faces.new((rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]))
        bm.faces.new(rings[-1][::-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = set_mat(mesh_obj('tier', bm), m['needle'])
        smooth(ob, 70, weighted=False)

        def f(co, no, z0=z0, hh=hh, ti=ti):
            t = sstep(z0, z0 + hh, co.z)
            c = mix(dark, base, sstep(-0.4, 0.5, no.z))
            c = mix(c, light, 0.45 * t * max(0.0, no.z) + 0.12 * ti)
            k = 1 + 0.14 * nz(co, 4.0, seed + ti)
            return [v * k for v in c]
        P.append(tint(ob, f))
    return finish(P, name)


def palm(name='Palm', seed=9):
    m = mats()
    rng = random.Random(seed)
    Ht, lean, segs, nseg = 3.6, 0.7, 12, 11
    bm = bmesh.new()
    rings = []
    for s in range(nseg):
        for k, (f, rf) in enumerate(((0.0, 1.0), (0.45, 1.07), (0.85, 0.94))):
            t = (s + f) / nseg
            c = Vector((lean * t ** 1.7, 0, Ht * t))
            r = (0.2 - 0.075 * t) * rf * (1.25 if s == 0 and k == 0 else 1)
            rings.append(([bm.verts.new(c + Vector((r * cos(2 * pi * i / segs), r * sin(2 * pi * i / segs), 0)))
                            for i in range(segs)], k))
    for j in range(len(rings) - 1):
        A, B = rings[j][0], rings[j + 1][0]
        for i in range(segs):
            q = (i + 1) % segs
            bm.faces.new((A[i], A[q], B[q], B[i]))
    trunk_ob = set_mat(mesh_obj('palmtrunk', bm), m['palmbark'])
    smooth(trunk_ob, 60, weighted=False)
    tint(trunk_ob, lambda co, no: 0.72 + 0.28 * sstep(0.2, 0.8, (co.z / Ht * nseg) % 1.0) * (0.9 + 0.1 * nz(co, 8, 3)))
    top = Vector((lean, 0, Ht))
    P = [trunk_ob]
    base, tip, dark = lin('#4f9a3c'), lin('#a5c84e'), lin('#2c5a24')
    nf = 9
    for k in range(nf):
        phi = 2 * pi * k / nf + rng.uniform(-0.15, 0.15)
        e0 = rng.uniform(0.35, 0.65)
        Lf = rng.uniform(1.8, 2.2)
        side = Vector((-sin(phi), cos(phi), 0))
        bmf = bmesh.new()
        n = 22
        p = top.copy()
        spine = []
        for i in range(n + 1):
            t = i / n
            e = e0 - 1.7 * t
            d = Vector((cos(phi) * cos(e), sin(phi) * cos(e), sin(e)))
            spine.append((p.copy(), d))
            p += d * (Lf / n)
        for i in range(1, n):
            pt, d = spine[i]
            t = i / n
            w = 0.48 * sin(pi * min(1.0, t * 1.05)) ** 0.6
            for s in (-1, 1):
                a0 = bmf.verts.new(pt)
                a1 = bmf.verts.new(spine[i + 1][0])
                tipv = bmf.verts.new(pt + side * s * w + d * 0.16 - Vector((0, 0, 0.12 + 0.1 * w)))
                bmf.faces.new((a0, a1, tipv) if s < 0 else (a1, a0, tipv))
        fr = set_mat(mesh_obj('frond', bmf), m['frond'])
        smooth(fr, 70, weighted=False)

        def f(co, no, top=top, Lf=Lf):
            t = min(1.0, (co - top).length / Lf)
            c = mix(dark, base, sstep(0.0, 0.35, t))
            return mix(c, tip, sstep(0.55, 1.0, t))
        P.append(tint(fr, f))
        P.append(tint(tube('rib', m['frond'], [tuple(spine[0][0]), tuple(spine[n // 2][0]), tuple(spine[n][0])], 0.018, res=0),
                      lin('#6b8a3a')))
    for i in range(3):
        a = 2 * pi * i / 3 + 0.4
        P.append(sphere('nut', m['nut'], tuple(top + Vector((cos(a) * 0.15, sin(a) * 0.15, -0.16))), 0.12, seg=10, rings=6))
    return finish(P, name)


# ---------------------------------------------------------------- clouds
def cloud(name, seed, w=12.0):
    m = mats()
    rng = random.Random(seed)
    el = []
    n = rng.randint(5, 7)
    for i in range(n):
        x = (i / (n - 1) - 0.5) * w * 0.8 + rng.uniform(-0.4, 0.4)
        el.append(('ell', (x, rng.uniform(-1.0, 1.0), 1.1), (rng.uniform(1.7, 2.3), rng.uniform(1.5, 2.0), 1.25)))
    for i in range(rng.randint(3, 4)):
        x = rng.uniform(-0.32, 0.32) * w
        el.append(('ball', (x, rng.uniform(-0.5, 0.5), rng.uniform(2.2, 3.1)), rng.uniform(1.7, 2.5)))
    ob = blob(name, el, res=0.32, tris=1400)
    set_mat(ob, m['cloud'])
    for v in ob.data.vertices:   # flat cumulus base
        if v.co.z < 0.35:
            v.co.z = 0.35 - (0.35 - v.co.z) * 0.08
    ob.data.update()
    under, top = lin('#aeb0c4'), (1.0, 1.0, 1.0)
    tint(ob, lambda co, no: mix(under, top, sstep(0.3, 3.4, co.z) * (0.75 + 0.25 * max(0.0, no.z))))
    return finish([ob], name)


BUILD = {
    'cottage_a': lambda: cottage('a'),
    'cottage_b': lambda: cottage('b'),
    'tree_round': lambda: leafy_tree('Tree_Round', 3),
    'tree_round2': lambda: leafy_tree('Tree_Round2', 17, R=1.25, h=1.7, flat=0.9, colors=('#58a345', '#9ccf62', '#285a2c')),
    'tree_blossom': lambda: leafy_tree('Tree_Blossom', 7, R=1.2, h=1.65, flat=0.92,
                                       colors=('#ffb3cc', '#ffe3ee', '#c97a98')),
    'tree_fruit': lambda: leafy_tree('Tree_Fruit', 13, R=1.05, h=1.3, colors=('#4c9a40', '#8cc85a', '#22512a'), fruit=True, tris=1300),
    'pine': lambda: pine(),
    'palm': lambda: palm(),
    'cloud_1': lambda: cloud('Cloud_1', 1),
    'cloud_2': lambda: cloud('Cloud_2', 2, w=14.0),
    'cloud_3': lambda: cloud('Cloud_3', 3, w=10.0),
}


def export(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in list(bpy.context.selected_objects):
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_texcoords=False,
              export_normals=True, export_yup=True, export_cameras=False, export_lights=False)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)


def preview(objs, outdir, samples):
    """Lay everything out in a row and render a couple of wide shots."""
    for o in objs:   # show the baked vertex shading in the preview materials
        for ms in o.material_slots:
            mt = ms.material
            if not mt or mt.get('_vc'):
                continue
            nt = mt.node_tree
            b = nt.nodes.get('Principled BSDF')
            if b.inputs['Base Color'].is_linked:
                continue
            vc = nt.nodes.new('ShaderNodeVertexColor')
            vc.layer_name = 'Col'
            mx = nt.nodes.new('ShaderNodeMix')
            mx.data_type = 'RGBA'
            mx.blend_type = 'MULTIPLY'
            ins = {i.identifier: i for i in mx.inputs}
            ins['Factor_Float'].default_value = 1.0
            ins['A_Color'].default_value = b.inputs['Base Color'].default_value
            nt.links.new(vc.outputs['Color'], ins['B_Color'])
            out = {o2.identifier: o2 for o2 in mx.outputs}['Result_Color']
            nt.links.new(out, b.inputs['Base Color'])
            mt['_vc'] = 1
    x = 0.0
    spots = []
    for o in objs:
        w = o.dimensions.x
        if o.name.startswith('Cloud'):
            continue
        o.location = (x + w / 2, 0, 0)
        spots.append(o)
        x += w + 1.2
    clouds = [o for o in objs if o.name.startswith('Cloud')]
    for i, o in enumerate(clouds):
        o.location = (i * 16 - 8, 30, 14 + i * 2)
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    scn.render.resolution_x, scn.render.resolution_y = 1280, 560
    wld = bpy.data.worlds.new('w')
    scn.world = wld
    try:
        wld.use_nodes = True
    except Exception:
        pass
    bg = wld.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (*lin('#b9d4ee'), 1)
    bg.inputs[1].default_value = 0.8
    sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')))
    sun.data.energy = 4.0
    sun.data.angle = radians(5)
    sun.rotation_euler = (radians(55), radians(8), radians(150))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 0))
    set_mat(bpy.context.view_layer.objects.active, mat('Ground', '#9fb98a', rough=0.95))
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
    cam.data.lens = 35
    scn.camera = cam
    mid = x / 2
    for tag, loc, look in (('scenery-row', (mid, -x * 0.85, 5.0), (mid, 0, 1.6)),
                           ('scenery-close', (5.0, -6.5, 2.4), (3.2, 0, 1.4))):
        cam.location = loc
        cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(outdir, tag + '.png')
        bpy.ops.render.render(write_still=True)


def main():
    args = parse_args()
    reset()
    objs = []
    for name in args.only:
        ob = BUILD[name]()
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        print('[scenery] %s: %d tris' % (ob.name, tris))
        objs.append(ob)
    export(objs, OUT)
    print('[scenery] -> %s' % OUT)
    if args.preview:
        preview(objs, args.preview, args.samples)


if __name__ == '__main__':
    main()
