"""Car bodies the way a studio lays them out: character lines first, then a smooth skin.

A body is a cage of cross-sections. Each row of the cage is one line you could draw along the side
of a real car (rocker, door tuck, crease, shoulder, belt, roof rail...), given as a curve over the
car's length. Subdivision turns the cage into a clean surface, creased only where a line should be
crisp. Everything after that (arch lips, shut lines, lamps, badges) is laid onto the real surface by
casting rays at it, so it follows the bodywork instead of floating near it.

Blender axes: +Y is the nose, +X the car's right-hand side as seen from behind... x is mirrored.
"""
from math import pi, sin, cos, radians
import bpy
import bmesh
from mathutils import Vector
from mathutils.geometry import tessellate_polygon

ROWS = 11


def spline(keys):
    """Smooth curve through (y, value) keys. Monotone, so it never overshoots a flat run."""
    if isinstance(keys, (int, float)):
        return lambda y: keys
    ks = sorted(keys)
    xs, vs = [k[0] for k in ks], [k[1] for k in ks]
    n = len(ks)
    d = [(vs[i + 1] - vs[i]) / (xs[i + 1] - xs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]] if n > 1 else [0]

    def f(y):
        if y <= xs[0]:
            return vs[0]
        if y >= xs[-1]:
            return vs[-1]
        i = max(k for k in range(n - 1) if xs[k] <= y)
        h = xs[i + 1] - xs[i]
        t = (y - xs[i]) / h
        return ((2 * t ** 3 - 3 * t * t + 1) * vs[i] + (t ** 3 - 2 * t * t + t) * h * m[i]
                + (-2 * t ** 3 + 3 * t * t) * vs[i + 1] + (t ** 3 - t * t) * h * m[i + 1])
    return f


def cage(name, stations, rows, mats, face_mat=None, tub=None, creases=None, station_creases=None,
         nose=0.0, tail=0.0, levels=2, cap_bulge=(0.0, 0.0)):
    """rows: 11 (x(y), z(y)) curve pairs from the underside centre line up to the roof centre line.

    nose / tail sweep the corners of the first and last sections back, in metres at full width.
    face_mat(i, j) -> material index for the face between stations i, i+1 and rows j, j+1.
    tub = (first station, last station, rim row, floor height, material) sinks an open cockpit into
    the body between those stations. The body stays watertight, which later cuts depend on."""
    curves = [(spline(x), spline(z)) for x, z in rows]
    bm = bmesh.new()
    crease = bm.edges.layers.float.new('crease_edge')
    n = len(stations)
    half = max(curves[5][0](y) for y in stations)
    L, R = [], []
    lo, hi = stations[0], stations[-1]
    for i, y in enumerate(stations):
        l, r = [], []
        # corners sweep back over the last stretch at each end, fading out toward the wheels
        f = max(0.0, (y - (hi - 0.42)) / 0.42) ** 2 * nose
        b = max(0.0, ((lo + 0.42) - y) / 0.42) ** 2 * tail
        for j in range(ROWS):
            x, z = curves[j][0](y), curves[j][1](y)
            if j in (0, ROWS - 1):
                x = 0.0
            yy = y - f * (x / half) ** 2 + b * (x / half) ** 2
            v = bm.verts.new((x, yy, z))
            r.append(v)
            l.append(v if x == 0.0 else bm.verts.new((-x, yy, z)))
        L.append(l)
        R.append(r)

    def quad(vs, mi):
        u = []
        for v in vs:
            if v not in u:
                u.append(v)
        if len(u) > 2:
            f = bm.faces.new(u)
            f.material_index = mi
    for i in range(n - 1):
        for j in range(ROWS - 1):
            if tub and tub[0] <= i < tub[1] and j >= tub[2]:
                continue
            mi = face_mat(i, j) if face_mat else 0
            quad([R[i][j], R[i + 1][j], R[i + 1][j + 1], R[i][j + 1]], mi)
            quad([L[i][j], L[i][j + 1], L[i + 1][j + 1], L[i + 1][j]], mi)
    if tub:
        a, b, rim, floor, tm = tub
        sunk = {}
        for i in range(a, b + 1):
            for tag, side in (('R', R), ('L', L)):
                c = side[i][rim].co
                sunk[i, tag] = bm.verts.new((c.x * .97, c.y + (.02 if i == a else -.02 if i == b else 0), floor))
        for i in range(a, b):
            quad([R[i][rim], sunk[i, 'R'], sunk[i + 1, 'R'], R[i + 1][rim]], tm)
            quad([L[i][rim], L[i + 1][rim], sunk[i + 1, 'L'], sunk[i, 'L']], tm)
            quad([sunk[i, 'R'], sunk[i, 'L'], sunk[i + 1, 'L'], sunk[i + 1, 'R']], tm)
        for i in (a, b):
            foot = bm.verts.new((0, (sunk[i, 'R'].co.y), floor))
            for tag, side in (('R', R), ('L', L)):
                edge = [side[i][j] for j in range(rim, ROWS)]
                quad(edge + [foot, sunk[i, tag]], tm)
        for i in range(a, b + 1):                       # keep the well square instead of melting into a bowl
            for tag, side in (('R', R), ('L', L)):
                for p, q in ((side[i][rim], sunk[i, tag]), (sunk[i, tag], sunk[i + 1, tag] if i < b else None)):
                    e = q and bm.edges.get((p, q))
                    if e:
                        e[crease] = .9
    # close the ends with a column of quads either side of a gently bowed centre line
    for i, sign, bulge in ((0, -1, cap_bulge[1]), (n - 1, 1, cap_bulge[0])):
        mid = [R[i][0]]
        for j in range(1, ROWS - 1):
            mid.append(bm.verts.new((0, R[i][0].co.y + sign * bulge * sin(pi * j / (ROWS - 1)), R[i][j].co.z)))
        mid.append(R[i][ROWS - 1])
        for j in range(ROWS - 1):
            for side in (R, L):
                quad([mid[j], side[i][j], side[i][j + 1], mid[j + 1]], 0)
    bm.edges.ensure_lookup_table()

    def set_crease(a, b, w):
        e = bm.edges.get((a, b))
        if e:
            e[crease] = max(e[crease], w)
    for j, w in (creases or {}).items():
        for i in range(n - 1):
            ww = w(stations[i]) if callable(w) else w
            for side in (R, L):
                set_crease(side[i][j], side[i + 1][j], ww)
    for i, spec in (station_creases or {}).items():
        a, b, w = spec
        for j in range(a, b):
            for side in (R, L):
                set_crease(side[i][j], side[i][j + 1], w)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for m in mats:
        me.materials.append(m)
    md = ob.modifiers.new('sub', 'SUBSURF')
    md.levels = md.render_levels = levels
    md.boundary_smooth = 'PRESERVE_CORNERS'
    return ob


# ---------------------------------------------------------------- laying things on the skin
VIEWS = {   # how a 2D drawing maps to the car: (point from (u, v), direction to look along)
    'side': (lambda u, v, s: Vector((s * 4.0, u, v)), lambda s: Vector((-s, 0, 0))),
    'top': (lambda u, v, s: Vector((s * u, v, 4.0)), lambda s: Vector((0, 0, -1))),
    'front': (lambda u, v, s: Vector((s * u, 6.0, v)), lambda s: Vector((0, -1, 0))),
    'rear': (lambda u, v, s: Vector((s * u, -6.0, v)), lambda s: Vector((0, 1, 0))),
}


def hit(target, view, u, v, s=1):
    make, look = VIEWS[view]
    ok, loc, nor, _ = target.ray_cast(make(u, v, s), look(s))
    if not ok:
        return None, None
    if nor.dot(look(s)) > 0:
        nor = -nor
    return loc, nor


def rounded(points, r=0.02, seg=4):
    """Round the corners of a 2D outline."""
    out, n = [], len(points)
    for i in range(n):
        p0, p1, p2 = (Vector(points[(i + k) % n]) for k in (-1, 0, 1))
        a, b = p0 - p1, p2 - p1
        rr = min(r, a.length * 0.45, b.length * 0.45)
        s, e = p1 + a.normalized() * rr, p1 + b.normalized() * rr
        for k in range(seg + 1):
            t = k / seg
            out.append(tuple((1 - t) ** 2 * s + 2 * t * (1 - t) * p1 + t * t * e))
    return out


def patch(name, m, target, outline, view, s=1, lift=0.002, res=0.055, r=0.02, depth=0.0):
    """A shape drawn in 2D and laid on the body. depth > 0 gives it a skirt down to the skin."""
    pts = rounded(outline, r) if r else list(outline)
    tris = tessellate_polygon([[Vector((p[0], p[1], 0)) for p in pts]])
    bm = bmesh.new()
    vs = [bm.verts.new((p[0], p[1], 0)) for p in pts]
    for t in tris:
        try:
            bm.faces.new([vs[k] for k in t])
        except ValueError:
            pass
    for _ in range(6):
        long = [e for e in bm.edges if e.calc_length() > res]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    look = VIEWS[view][1](s)
    dead = []
    for v in bm.verts:
        loc, nor = hit(target, view, v.co.x, v.co.y, s)
        if loc is None:
            dead.append(v)
        else:
            v.co = loc + nor * lift
    bmesh.ops.delete(bm, geom=dead, context='VERTS')
    bm.normal_update()
    # face outward whichever way the outline was drawn
    flip = [f for f in bm.faces if f.normal.dot(look) > 0]
    if len(flip) > len(bm.faces) / 2:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    if depth:
        edge = [e for e in bm.edges if e.is_boundary]
        ex = bmesh.ops.extrude_edge_only(bm, edges=edge)
        for v in (g for g in ex['geom'] if isinstance(g, bmesh.types.BMVert)):
            v.co += look * depth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def resample(points, step, closed=False):
    pts = [Vector(p) for p in points]
    if closed:
        pts.append(pts[0])
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        n = max(1, round((b - a).length / step))
        out += [a.lerp(b, k / n) for k in range(1, n + 1)]
    return out


def line(name, m, target, points, view, s=1, width=0.008, lift=0.0015, closed=False, r=0.0, step=0.025):
    """A ribbon following a 2D path across the skin: shut lines, seams, trim, pinstripes."""
    pts = resample(rounded(points, r) if r and closed else points, step, closed)
    at = [hit(target, view, p[0], p[1], s) for p in pts]
    runs, run = [], []
    for loc, nor in at:
        if loc is None or (run and (loc - run[-1][0]).length > step * 5):
            if len(run) > 1:
                runs.append(run)
            run = [] if loc is None else [(loc, nor)]
        else:
            run.append((loc, nor))
    if len(run) > 1:
        runs.append(run)
    bm = bmesh.new()
    for run in runs:
        prev = None
        for i, (loc, nor) in enumerate(run):
            t = run[min(i + 1, len(run) - 1)][0] - run[max(i - 1, 0)][0]
            side = nor.cross(t).normalized() * width / 2
            pair = [bm.verts.new(loc + side + nor * lift), bm.verts.new(loc - side + nor * lift)]
            if prev:
                bm.faces.new((prev[0], prev[1], pair[1], pair[0]))
            prev = pair
    bm.normal_update()
    look = VIEWS[view][1](s)
    if bm.faces and sum(1 for f in bm.faces if f.normal.dot(look) > 0) > len(bm.faces) / 2:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def arch_lip(name, m, target, y, z, R, s=1, a0=-8, a1=188, out=0.012, w=0.03, seg=30):
    """The rolled edge of a wheel arch: sits proud of the body just outside the cut."""
    bm = bmesh.new()
    prev = None
    for k in range(seg + 1):
        a = radians(a0 + (a1 - a0) * k / seg)
        c, sn = cos(a), sin(a)
        loc, _ = hit(target, 'side', y + (R + w * 0.9) * c, z + (R + w * 0.9) * sn, s)
        if loc is None:
            prev = None
            continue
        x = abs(loc.x)
        ring = [Vector((s * xx, y + rr * c, z + rr * sn)) for xx, rr in
                ((x - 0.10, R), (x + out * 0.6, R), (x + out, R + w * 0.35), (x + out * 0.7, R + w * 0.8), (x - 0.004, R + w * 1.25))]
        ring = [bm.verts.new(p) for p in ring]
        if prev:
            for p, q, u, v in zip(prev, prev[1:], ring, ring[1:]):
                bm.faces.new((p, q, v, u))
        prev = ring
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.faces:
        f = max(bm.faces, key=lambda f: abs(f.calc_center_median().x))
        if f.normal.x * s < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def repaint(ob, m, outline, view, sides=(1, -1), within=0.62):
    """Change the material inside a convex 2D outline, cutting the skin exactly along its edges.

    Unlike a patch this adds nothing on top of the body, so it can't flicker and it dents with it.
    `within` drops faces turned away from the view (the far side, the underside)."""
    me = ob.data
    names = [x.name if x else '' for x in me.materials]
    if m.name not in names:
        me.materials.append(m)
        names.append(m.name)
    slot, paint = names.index(m.name), [i for i, n in enumerate(names) if n in ('Paint', 'PaintTrim')]
    bm = bmesh.new()
    bm.from_mesh(me)
    make, look = VIEWS[view]
    for s in sides:
        d = look(s)
        pts = [Vector(make(u, v, s)) for u, v in outline]
        centre = sum(pts, Vector()) / len(pts)
        flat = lambda p: p - d * p.dot(d)
        planes = []
        for a, b in zip(pts, pts[1:] + pts[:1]):
            n = (b - a).cross(d).normalized()
            if n.dot(centre - a) < 0:
                n = -n
            planes.append((a, n))
        lo = [min(flat(p)[k] for p in pts) - .02 for k in range(3)]
        hi = [max(flat(p)[k] for p in pts) + .02 for k in range(3)]

        def near(f):
            c = flat(f.calc_center_median())
            r = max((v.co - f.calc_center_median()).length for v in f.verts)
            return f.normal.dot(d) < -.05 and all(lo[k] - r <= c[k] <= hi[k] + r for k in range(3))
        for a, n in planes:
            faces = [f for f in bm.faces if f.material_index in paint and near(f)]
            geom = set(faces)
            for f in faces:
                geom.update(f.edges)
                geom.update(f.verts)
            bmesh.ops.bisect_plane(bm, geom=list(geom), dist=1e-5, plane_co=a, plane_no=n)
        for f in bm.faces:
            if f.material_index in paint and f.normal.dot(d) < -(1 - within):
                c = f.calc_center_median()
                if all((c - a).dot(n) > 0 for a, n in planes):
                    f.material_index = slot
    bm.to_mesh(me)
    bm.free()
    return ob
