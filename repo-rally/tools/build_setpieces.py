"""The drawbridge and the rolling gate.

Blender -b --factory-startup -P tools/build_setpieces.py [-- --preview FOLDER]
Units in metres, x across the road, +y the way you drive, z up. Writes assets/scenery/setpieces.glb.
Parts whose names end in Glow are lamps and lit windows: the game gives them a glowing material.
"""
import bpy
import math
import sys
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
verts, faces, colors = [], [], []
IRON, ZINC, STONE, DARK = '354045', '869294', 'bcab91', '1b2226'
BRICK, BRICK2, COPPER, CREAM = '8a4a34', '713f34', '5f8f7c', 'e6dcc2'
ORANGE, YELLOW, RED, WHITE = 'd9792b', 'f0b323', 'c8321f', 'f1ede2'
ASPHALT, RUST = '3d4145', '7c4a33'
HALF = 6.6                                  # half the width of the deck
LEAF = 12                                   # and the length of one leaf


def solid(points, polygons, color):
    base = len(verts)
    verts.extend(points)
    rgb = [((int(color[i:i+2], 16)/255 + .055)/1.055)**2.4 for i in (0, 2, 4)]
    for p in polygons:
        faces.append(tuple(base+i for i in p))
        colors.extend([(*rgb, 1)]*len(p))


def box(x, y, z, w, d, h, c, angle=0, tip=0):
    """angle leans it across the road (about y), tip leans it along the road (about x)."""
    a, b, e, f = math.cos(angle), math.sin(angle), math.cos(tip), math.sin(tip)
    points = []
    for k in (-.5, .5):
        for i, j in [(-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5)]:
            px, py, pz = i*w, j*d, k*h
            px, pz = a*px-b*pz, b*px+a*pz
            py, pz = e*py-f*pz, f*py+e*pz
            points.append((x+px, y+py, z+pz))
    solid(points, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], c)


def drum(x, y, z, r, t, h, c, n=16):
    points = [(x+s*math.cos(2*math.pi*i/n), y+s*math.sin(2*math.pi*i/n), u)
              for u, s in [(z, r), (z+h, t)] for i in range(n)]
    solid(points, [tuple(reversed(range(n))), tuple(range(n, n*2))] +
          [(i, (i+1) % n, (i+1) % n+n, i+n) for i in range(n)], c)


def wheel(x, y, z, r, w, c, n=18):
    """A drum lying across the road's direction of travel, axle along y."""
    points = [(x+r*math.cos(2*math.pi*i/n), y+u, z+r*math.sin(2*math.pi*i/n)) for u in (-w/2, w/2) for i in range(n)]
    solid(points, [tuple(range(n)), tuple(reversed(range(n, n*2)))] +
          [(i+n, (i+1) % n+n, (i+1) % n, i) for i in range(n)], c)


def finish(name, bevel=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    layer = mesh.color_attributes.new(name='Col', type='BYTE_COLOR', domain='CORNER')
    for v, c in zip(layer.data, colors):
        v.color = c
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    if bevel:
        # every edge catches a little light; without it big flat parts look like cardboard
        m = ob.modifiers.new('Bevel', 'BEVEL')
        m.width, m.segments, m.limit_method = bevel, 1, 'ANGLE'
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='Bevel')
    ob.data.calc_loop_triangles()
    print('[setpieces]', name, len(ob.data.loop_triangles))
    verts.clear()
    faces.clear()
    colors.clear()
    return ob


# ---------------------------------------------------------------- one leaf, hinged at y = 0
# The deck is cut into slices so that it follows the bend of the road like everything else does.
SLICES = 8
S = LEAF/SLICES
for i in range(SLICES):
    y = (i+.5)*S
    plate = i in (0, SLICES-1)              # open steel grating between a solid heel and tip
    box(0, y, .0, HALF*2, S, .1, ASPHALT if not plate else '4b5358')
    if not plate:
        for x in (-5.0, -3.6, -2.2, -.8, .8, 2.2, 3.6, 5.0):
            box(x, y, .055, .05, S, .03, '565d61')
    for x in (-5.95, 5.95):
        box(x, y, .056, .16, S, .02, YELLOW)
    for x in (-2.8, 0, 2.8):
        if i % 2 or x == 0:
            box(x, y, .057, .15 if x else .2, S*.92, .02, WHITE if x else YELLOW)
    # kerb girders, with a rail on posts outside them
    for side in (-1, 1):
        box(side*(HALF+.08), y, .06, .3, S, .74, IRON)
        box(side*(HALF+.08), y, .45, .42, S, .08, ZINC)
        box(side*(HALF+.12), y, .74, .1, .1, .6, IRON)
        box(side*(HALF+.12), y, 1.04, .09, S, .09, ORANGE if i % 2 else CREAM)
        for u in (-S/3, 0, S/3):
            box(side*(HALF-.09), y+u, .1, .06, .07, .5, '4d585d')
# the bones, which is what you see of the far leaf as it rears up
for x in (-5.4, -1.8, 1.8, 5.4):
    for i in range(SLICES):
        y, deep = (i+.5)*S, 1.15-.62*(i+.5)/SLICES
        box(x, y, -.05-deep/2, .16, S, deep, RUST)
        box(x, y, -.05-deep, .5, S, .09, '8f5a40')
        box(x, y+S*.3, -.05-deep/2, .26, .08, deep*.9, '6b4030')
for i in range(SLICES+1):
    y, deep = min(LEAF-.12, max(.12, i*S)), .95-.55*i/SLICES
    box(0, y, -.05-deep/2, HALF*2-.1, .14, deep, IRON)
for i in range(SLICES):
    for x, a in ((-3.6, 1), (0, -1), (3.6, 1)):
        box(x, (i+.5)*S, -.42, 3.9, .09, .09, '5d686c', 0, 0)
# a hazard-striped lip, its stripes leaning in to the middle
n = 14
for k in range(n):
    x = -HALF+(k+.5)*HALF*2/n
    box(x, LEAF-.2, .062, HALF*2/n, .4, .03, YELLOW if k % 2 else DARK)
    box(x, LEAF+.01, -.17, HALF*2/n, .06, .42, YELLOW if k % 2 else DARK)
finish('BridgeLeaf')
for x in (-HALF-.12, HALF+.12):
    box(x, LEAF-.15, 1.24, .24, .24, .3, 'ff3a22')
for x in (-4.4, 0, 4.4):
    box(x, LEAF+.05, -.17, .5, .05, .13, 'ff3a22')
finish('BridgeLeafGlow')

# ---------------------------------------------------------------- the towers at the corners
def tower(high):
    box(0, 0, .55, 3.3, 3.3, 1.5, 'a89a83')
    box(0, 0, 1.36, 3.5, 3.5, .16, STONE)
    for i in range(3):
        box(0, 0, -.02+i*.46, 3.36, 3.36, .05, '8f826e')
    h = high-1.4
    box(0, 0, 1.4+h/2, 2.6, 2.6, h, BRICK)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for i in range(int(h/.62)):
                w = .62 if i % 2 else .42
                box(sx*(1.33-w/2), sy*(1.33-w/2), 1.75+i*.62, w, w, .44, STONE)
    for i in range(1, int(h/.31)):
        box(0, 0, 1.4+i*.31, 2.625, 2.625, .035, BRICK2)
    # a tall window each side, with a stone arch over it
    for ax in (0, 1):
        for s in (-1, 1):
            for z in (3.3, high-1.75):
                if z > high-1.2 or (z == 3.3 and high < 6):
                    continue
                for dx, dz, w, hh, c, out in [(0, 0, .86, 1.5, DARK, 0), (-.5, 0, .14, 1.7, STONE, .05), (.5, 0, .14, 1.7, STONE, .05),
                                              (0, .86, 1.24, .2, STONE, .07), (0, -.84, 1.3, .16, STONE, .1), (0, 0, .06, 1.5, CREAM, .02), (0, .15, .86, .06, CREAM, .02)]:
                    p = s*(1.31+out)
                    if ax:
                        box(p, dx, z+dz, .1, w, hh, c)
                    else:
                        box(dx, p, z+dz, w, .1, hh, c)
    box(0, 0, high+.08, 3.0, 3.0, .2, STONE)
    box(0, 0, high+.28, 3.3, 3.3, .22, CREAM)
    for sx in (-1, 1):
        for k in range(5):
            for ax in (0, 1):
                u = -1.2+k*.6
                box(*((sx*1.5, u) if ax else (u, sx*1.5)), high-.1, .18, .18, .3, STONE)


def spire(z, r, h, c=COPPER):
    points = [(-r, -r, z), (r, -r, z), (r, r, z), (-r, r, z), (0, 0, z+h)]
    solid(points, [(3, 2, 1, 0), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], c)
    for i in range(1, 5):
        k = 1-i/5.5
        for sx, sy in ((0, -1), (1, 0), (0, 1), (-1, 0)):
            box(sx*r*k, sy*r*k, z+h*(1-k)+.02, r*2*k if sx == 0 else .08, .08 if sx == 0 else r*2*k, .07, '4e7a69')


tower(7.4)
spire(7.8, 1.8, 2.1)
drum(0, 0, 9.8, .09, .05, .9, IRON, 8)
drum(0, 0, 10.6, .13, .02, .3, YELLOW, 8)
finish('BridgeTower')
# the operator sits up here, behind glass, pulling the lever
tower(5.2)
box(0, 0, 5.7, 3.4, 3.4, .2, IRON)
for sx in (-1, 1):
    for sy in (-1, 1):
        box(sx*1.5, sy*1.5, 6.75, .16, .16, 2.0, CREAM)
for ax in (0, 1):
    for s in (-1, 1):
        for z, c in ((5.98, ORANGE), (7.68, CREAM)):
            box(*((s*1.5, 0) if ax else (0, s*1.5)), z, *((.14, 3.0) if ax else (3.0, .14)), .42 if z < 6 else .16, c)
        for u in (-.5, .5):
            box(*((s*1.5, u) if ax else (u, s*1.5)), 6.9, .08, .08, 1.5, CREAM)
box(0, 0, 7.86, 3.9, 3.9, .16, IRON)
spire(7.94, 2.05, 1.5)
drum(0, 0, 9.35, .07, .04, 1.5, IRON, 8)
box(.95, .3, 6.35, .5, .4, .9, IRON)
finish('BridgeCabin')
box(0, 0, 6.88, 2.84, 2.84, 1.42, 'ffd58a')
finish('BridgeCabinGlow')

# ---------------------------------------------------------------- the warning signal beside the road
box(0, 0, .15, .8, .8, .3, STONE)
drum(0, 0, .3, .13, .1, 4.3, IRON, 10)
for i in range(5):
    drum(0, 0, .5+i*.5, .137, .134, .25, YELLOW if i % 2 else DARK, 10)
box(0, 0, 4.0, 1.9, .16, .2, IRON)
for x in (-.72, .72):
    drum(x, 0, 3.52, .02, .02, .01, IRON, 6)
    wheel(x, .02, 4.0, .46, .16, DARK)
    wheel(x, -.1, 4.0, .37, .05, '3a1510')
    box(x, -.3, 4.42, .8, .5, .06, DARK)
box(0, 0, 4.9, 2.5, .08, .62, WHITE)
box(0, -.02, 4.9, 2.36, .07, .5, RED)
drum(0, 0, 5.3, .3, .1, .26, YELLOW, 14)
finish('BridgeSignal')
for x in (-.72, .72):
    wheel(x, -.14, 4.0, .33, .05, 'ff3a22')
    finish('BridgeSignalGlowA' if x < 0 else 'BridgeSignalGlowB')

# ---------------------------------------------------------------- the quay: one side, half the river
for i in range(9):
    x = 3.4+i*6.8
    box(x, 0, .28, 6.7, .9, .66, 'a89a83' if i % 2 else 'a09279')
    box(x, 0, .66, 6.8, 1.1, .12, STONE)
    drum(x+3.2, -.1, .7, .16, .2, .42, DARK, 10)
    if i < 5:
        for u in (-2.2, 0, 2.2):
            box(x+u, .5, -.2, .34, .22, 1.1, '5d5142')
finish('Quay')

# ---------------------------------------------------------------- one arm of the rolling gate
# From its leading edge at x = 0 out to x = 6.6, facing traffic at -y.
W = 6.6
for z in (.32, 1.0, 1.72):
    box(W/2, 0, z, W, .12, .1, IRON)
for i in range(7):
    box(min(W-.05, max(.05, i*W/6)), 0, 1.0, .1, .14, 1.5, IRON)
for i in range(6):
    x = (i+.5)*W/6
    box(x, .02, 1.0, 1.0, .05, 1.26, '20272b')
    for k in range(3):
        box(x, -.03-.004*k, .56+k*.44, 1.22, .035, .2, RED if (i+k) % 2 else WHITE, .52)
for x in (.5, W/2, W-.5):
    box(x, 0, .2, .3, 1.5, .1, IRON)
    for y in (-.62, .62):
        wheel(x, y, .17, .17, .12, DARK, 14)
    for y in (-1, 1):
        box(x, y*.36, .62, .08, .08, 1.05, ZINC, 0, y*.62)
box(.02, 0, 1.0, .16, .24, 1.62, YELLOW)
for i in range(4):
    box(.02, -.005, .4+i*.4, .17, .25, .18, DARK)
box(W/2, -.05, 2.02, 2.7, .08, .46, DARK)
finish('GateArm', .01)
for x in (.02, 2.2, 4.4, W-.1):
    box(x, 0, 1.92, .26, .22, .22, 'ffffff')
finish('GateArmGlow')

out = Path(__file__).resolve().parents[1]/'assets/scenery/setpieces.glb'
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', export_vertex_color='ACTIVE', export_yup=True)
print('[setpieces] wrote', out.name, round(out.stat().st_size/1024), 'KB')

# ---------------------------------------------------------------- a look at them
if '--preview' in sys.argv:
    folder = Path(sys.argv[sys.argv.index('--preview')+1])
    folder.mkdir(parents=True, exist_ok=True)
    mat = bpy.data.materials.new('Paint')
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeVertexColor')
    node.layer_name = 'Col'
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = .7
    mat.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    ob = bpy.data.objects
    for o in ob:
        o.data.materials.append(mat)

    def put(name, x, y, z=0, rx=0, rz=0, sx=1):
        for n in [o.name for o in ob if o.name == name or o.name.startswith(name+'Glow')]:
            c = ob[n].copy()
            c.location, c.rotation_euler, c.scale = (x, y, z), (rx, 0, rz), (sx, 1, 1)
            bpy.context.collection.objects.link(c)
    kit = list(ob)
    put('BridgeLeaf', 0, -12, 0, .42)
    put('BridgeLeaf', 0, 12, 0, .42, math.pi)
    put('BridgeCabin', 9.2, -13.6)
    for x, y in ((-9.2, -13.6), (-9.2, 13.6), (9.2, 13.6)):
        put('BridgeTower', x, y)
    for s in (-1, 1):
        put('BridgeSignal', s*7.6, -19)
        put('Quay', 7.4 if s > 0 else -7.4, -12.4, 0, 0, 0, s)
        put('Quay', 7.4 if s > 0 else -7.4, 12.4, 0, 0, 0, s)
    put('GateArm', 1.3, -40)
    put('GateArm', -1.3, -40, 0, 0, 0, -1)
    for o in kit:
        o.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, -.35))
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy, sun.angle = 3.2, .06
    so = bpy.data.objects.new('Sun', sun)
    so.rotation_euler = (.85, .25, .6)
    bpy.context.collection.objects.link(so)
    world = bpy.data.worlds.new('W')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, .85, 1)
    scene = bpy.context.scene
    scene.world = world
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = 12, False
    scene.render.resolution_x, scene.render.resolution_y = 960, 540
    from mathutils import Vector
    for name, at, to, lens in (('bridge', (6, -37, 6), (0, -4, 3), 32), ('gate', (3, -48, 2.4), (0, -40, 1), 32)):
        cam.location = at
        cam.rotation_euler = (Vector(to)-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens
        scene.render.filepath = str(folder/(name+'.png'))
        bpy.ops.render.render(write_still=True)
