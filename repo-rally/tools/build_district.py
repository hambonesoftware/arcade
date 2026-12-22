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

# Steel crossing with a walkable-width deck, riveted girders and open truss.
for side in (-1,1):
    x=side*5.18
    box(x,0,2.48,.83,3.25,4.96,'8c8478')
    box(x,0,.55,1.15,3.55,1.1,'6f6b66')
    box(x,0,4.75,1.55,3.66,.58,stone)
for y in (-1.68,1.68):
    box(0,y,5.52,15,.16,.88,'47575a')
    for z in (5.07,5.98,7.59):
        box(0,y,z,15,.32,.14,iron)
    for i in range(-5,6):
        box(i*1.46,y,5.52,.1,.29,.9,iron)
        box(i*1.46,y,6.78,.1,.13,1.58,iron)
        if i<5:
            box((i+.5)*1.46,y,6.78,2.14,.12,.12,'677377',(-1)**i*.818)
box(0,0,5.83,15,3.32,.25,iron)
for i in range(-6,7):
    box(i,0,5.38,.16,3.36,.5,iron)
finish('Crossing')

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
