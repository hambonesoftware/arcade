"""Blender -b --factory-startup -P tools/build_district.py. Units in metres, frontage faces -Y."""
import bpy
import math
import random
from pathlib import Path

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(723)
verts, faces, colors = [], [], []
iron, zinc, stone, black = '354045', '869294', 'bcab91', '202932'


def solid(points, polygons, color):
    base = len(verts)
    verts.extend(points)
    rgb = [((int(color[i:i+2], 16)/255 + .055)/1.055)**2.4 for i in (0, 2, 4)]
    for p in polygons:
        faces.append(tuple(base+i for i in p))
        colors.extend([(*rgb, 1)]*len(p))


def box(x,y,z,w,d,h,c,angle=0):
    a,b = math.cos(angle), math.sin(angle)
    points = [(x+a*i*w-b*k*h,y+j*d,z+b*i*w+a*k*h)
              for k in (-.5,.5) for i,j in [(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)]]
    solid(points, [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)], c)


def drum(x,y,z,r,t,h,c,n=16):
    points = [(x+s*math.cos(2*math.pi*i/n),y+s*math.sin(2*math.pi*i/n),u)
              for u,s in [(z,r),(z+h,t)] for i in range(n)]
    solid(points, [tuple(reversed(range(n))),tuple(range(n,n*2))]+
          [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)], c)


def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    layer = mesh.color_attributes.new(name='Col',type='BYTE_COLOR',domain='CORNER')
    for v,c in zip(layer.data, colors):
        v.color = c
    ob = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(ob)
    print(name, len(mesh.loop_triangles))
    verts.clear()
    faces.clear()
    colors.clear()


# Brick lofts and corrugated machine shops. Recesses are dark even on the low shadow tier.
for index,(name,brick,floors) in enumerate([('Foundry','954d35',3),('Depot','726758',2),('Mill','713f34',4)]):
    h = 3.1*floors+1
    box(0,0,h/2,11.7,7,h,brick)
    box(0,0,.45,11.9,7.18,.9,'514943')
    for x in (-5.77,-2.89,0,2.89,5.77):
        box(x,-3.58,h*.5,.29,.34,h+.22,brick)
        box(x,-3.63,.55,.41,.44,1.1,stone)
        box(x,-3.61,h,.42,.44,.23,stone)
    for level in range(floors):
        z=1.92+level*3.1
        box(0,-3.55,z-1.28,11.8,.22,.13,'b69570')
        for x in (-4.34,-1.45,1.45,4.34):
            if level==0 and abs(x)<2:
                box(x,-3.57,1.47,2.55,.17,2.94,iron)
                for i in range(9):
                    box(x,-3.67,.23+i*.305,2.43,.05,.053,zinc)
                continue
            box(x,-3.54,z,2.18,.12,2.25,black)
            for i in (-1,0,1):
                for j in (-1,1):
                    col = rng.choice(['364753','59717a','364853','a37b4c' if j<0 else '73868b'])
                    box(x+.677*i,-3.607,z+.513*j,.61,.036,.936,col)
            box(x,-3.65,z-1.13,2.32,.36,.15,stone)
            box(x,-3.61,z+1.13,2.31,.23,.16,stone)
        for side in (-1,1):
            for y in (-2.3,0,2.3):
                box(side*5.86,y,z,.05,1.62,2.12,'394852')
                box(side*5.91,y,z,.07,1.68,.12,iron)
                box(side*5.91,y,z,.07,.11,2.14,iron)
                box(side*5.92,y,z-1.09,.21,1.85,.14,stone)
    box(0,-4.02,3.29,6.05,1.36,.19,iron)
    box(0,-4.7,3.26,6.08,.06,.22,'cd8735')
    for x in (-5.45,5.45):
        drum(x,-3.78,0,.075,.075,h,zinc,8)
    box(0,0,h,12,7.38,.3,stone)
    box(0,0,h+.18,12.06,7.44,.13,iron)
    box(2,.6,h+.76,3.36,2.8,1.16,'74695d')
    for x in (1,2,3):
        drum(x,.5,h+1.29,.31,.31,.52,iron)
        drum(x,.5,h+1.8,.42,.42,.12,zinc)
    if index==0:
        for z in range(5):
            drum(-3,.9,h+z*2,.79-z*.07,.72-z*.07,2,brick if z<3 or z==4 else stone)
            drum(-3,.9,h+z*2,.84-z*.07,.84-z*.07,.13,iron)
    if index==2:
        for x in (-4,-1.6):
            for y in (-.8,1.6):
                box(x,y,h+1.7,.17,.17,3.4,iron)
        for a in (-.82,.82):
            box(-2.8,-.8,h+1.68,3.45,.1,.11,iron,a)
        drum(-2.8,.4,h+3.1,1.84,1.84,3.6,'885943')
        for dz in (3.1,3.55,5,6.47):
            drum(-2.8,.4,h+dz,1.9,1.9,.13,iron)
        drum(-2.8,.4,h+6.7,2.05,.12,1.14,zinc)
    finish(name)

# Steel crossing over the four-lane road: riveted girders and an open truss.
for side in (-1,1):
    x=side*7.95
    box(x,0,2.48,.83,3.25,4.96,'8c8478')
    box(x,0,.55,1.15,3.55,1.1,'6f6b66')
    box(x,0,4.75,1.55,3.66,.58,stone)
for y in (-1.68,1.68):
    box(0,y,5.52,20.6,.16,.88,'47575a')
    for z in (5.07,5.98,7.59):
        box(0,y,z,20.6,.32,.14,iron)
    for i in range(-7,8):
        box(i*1.46,y,5.52,.1,.29,.9,iron)
        box(i*1.46,y,6.78,.1,.13,1.58,iron)
        if i<7:
            box((i+.5)*1.46,y,6.78,2.14,.12,.12,'677377',(-1)**i*.818)
box(0,0,5.83,20.6,3.32,.25,iron)
for i in range(-9,10):
    box(i,0,5.38,.16,3.36,.5,iron)
finish('Crossing')

# Pursuit breakers. Both stand on the shoulder with their road-side legs at x = -1.5 (mirrored
# in the game for the other side) and topple across the road when a leg is clipped.
rust, cream, orange = '8a5236', 'e6dcc2', 'd9792b'
for y in (-1.25,1.25):
    for side in (-1,1):
        box(side*1.22,y,3.1,.2,.2,6.25,iron,-side*.09)
        box(side*1.5,y,.12,.62,.62,.24,'8c8478')
    for z,w in ((1.1,2.72),(3.2,2.4),(5.2,2.05)):
        box(0,y,z,w,.1,.12,zinc)
    for z,a in ((2.15,.72),(2.15,-.72),(4.2,.76),(4.2,-.76)):
        box(0,y,z,2.95,.05,.06,'5d686c',a)
for side in (-1,1):
    for z in (1.1,3.2,5.2):
        box(side*(1.36-.1*(z-1.1)),0,z,.1,2.5,.1,zinc)
drum(0,0,6.16,2.2,2.2,.16,iron,20)
drum(0,0,6.32,1.92,1.92,2.75,rust,24)
for z,c in ((6.7,'6d3f2a'),(7.35,cream),(7.62,orange),(7.89,cream),(8.75,'6d3f2a')):
    drum(0,0,z,1.955,1.955,.13 if c in (cream,orange) else .07,c,24)
drum(0,0,7.35,1.97,1.97,.67,cream,24)
drum(0,0,7.53,1.99,1.99,.3,orange,24)
drum(0,0,9.07,2.12,.22,.95,'6b7478',24)
drum(0,0,9.98,.22,.03,.5,iron,8)
for i in range(16):
    a=2*math.pi*i/16
    box(2.1*math.cos(a),2.1*math.sin(a),6.75,.05,.05,.86,zinc)
drum(0,0,.2,.13,.13,6.1,zinc,8)
for i in range(18):
    box(1.98,-.02,.8+i*.45,.05,.5,.05,zinc)
for y in (-.26,.24):
    box(1.98,y,4.7,.06,.05,8.6,zinc)
finish('WaterTower')

for side in (-1,1):
    for y in (-.75,.75):
        box(side*1.5,y,2.3,.16,.16,4.6,iron)
        box(side*1.5,y,.1,.5,.5,.2,'8c8478')
    box(side*1.5,0,1.5,.1,1.5,.1,zinc)
    box(side*1.5,0,3.2,.1,1.5,.1,zinc)
for y in (-.75,.75):
    for a in (.72,-.72):
        box(0,y,2.2,4.0,.06,.07,'5d686c',a)
box(0,0,4.5,7.4,1.9,.14,'6b5a45')
for i in range(-7,8):
    box(i*.5,-.98,4.95,.05,.05,.9,zinc)
box(0,-.98,5.4,7.4,.06,.06,zinc)
box(0,.1,6.75,7.5,.2,3.5,'30383c')
box(0,-.02,6.75,7.2,.1,3.2,cream)
for x in (-3.72,3.72):
    box(x,.1,6.75,.14,.34,3.74,orange)
for z in (4.98,8.52):
    box(0,.1,z,7.58,.34,.14,orange)
for x in (-2.6,0,2.6):
    box(x,-.85,8.75,.09,1.5,.09,iron)
    box(x,-1.5,8.68,.55,.24,.2,iron)
for x in (-2.4,0,2.4):
    box(x,.55,6.4,.12,.12,3.9,iron)
finish('Billboard')

drum(0,0,0,.19,.14,.82,iron,8)
drum(0,0,.8,.092,.052,5.3,'59636a',8)
box(.75,0,6.22,1.64,.096,.103,iron,.18)
box(1.75,0,6.36,.89,.38,.135,iron)
box(1.77,0,6.27,.72,.31,.065,'fff6bf')
for z in (.22,.53):
    drum(0,0,z,.185,.183,.11,'eb951e',8)
finish('LightPole')

bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[1]/'assets/scenery/district.glb'),
                          export_format='GLB',export_vertex_color='ACTIVE',export_yup=True)
