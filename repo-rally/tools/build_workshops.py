"""Blender 4.5 -b -P tools/build_workshops.py. Metres, +Y points to the exit."""
import bpy, bmesh, random
from pathlib import Path
from math import pi, sin, cos
from mathutils import Matrix, Vector

out = Path(__file__).resolve().parents[1] / 'assets' / 'workshops'
out.mkdir(exist_ok=True)
themes = [('plaza','ff812a','164054'),('beach','22f0dd','64376e'),
          ('orchard','ffb743','853f26'),('cliff','72dcff','334151'),('airport','ff4937','365775')]

def mesh(key):
    return groups.setdefault(key,bmesh.new()) if key not in groups else groups[key]

def box(key,x,y,z,w,d,h,angle=0):
    mat=Matrix.Translation((x,y,z)) @ Matrix.Rotation(angle,4,'X') @ Matrix.Diagonal((w,d,h,1))
    bmesh.ops.create_cube(mesh(key),size=1,matrix=mat)

def rod(key,a,b,r,n=10):
    a,b=Vector(a),Vector(b)
    mat=Matrix.Translation((a+b)*.5) @ (b-a).to_track_quat('Z','Y').to_matrix().to_4x4()
    bmesh.ops.create_cone(mesh(key),cap_ends=True,segments=n,radius1=r,radius2=r,depth=(b-a).length,matrix=mat)

def frame(i):
    # Raised service rails flank a tiled epoxy floor. Split slabs follow the bank.
    for k in range(-10,11):
        box('floor',0,k,.012,7.24,.992,.019)
        for s in [-1,1]:
            box('trim',s*1.36,k,.027,.065,.99,.009)
            box('dark',s*2.21,k,.027,.34,.99,.009)
            for t in range(6):
                box('metal',s*2.21,k+(t-2.5)/6,.035,.32,.032,.01)
            if k%2==0: box('white',s*1.53,k,.032,.22,.07,.01)
    for s in [-1,1]:
        for y in (-8.35,-2.72,2.72,8.35):
            x=s*3.38
            box('base',x,y,2.2,.37,.42,4.4)
            box('trim',x-s*.2,y,.6,.045,.43,1.2)
            rod('base',(x,y,3.15),(x*.67,y,4.34),.14,6)
            box('lamp',x-s*.2,y,2.56,.05,.11,1.95)
            box('base',0,y,4.29,6.7,.25,.31)
            for j in range(5):
                a=-2.6+j*1.04
                rod('metal',(a,y,4.11),(a+.52,y,3.89),.036)
                rod('metal',(a+.52,y,3.89),(a+1.04,y,4.11),.036)
            rod('dark',(-2.75,y,3.88),(2.75,y,3.88),.06)
        # Rolling tool chests below each pegboard, drawer pulls and worktop tools.
        for j,y in enumerate((-5.45,0,5.45)):
            x=s*3.16
            box('base',x,y,.62,.73,3.84,1.08)
            box('metal',x,y,1.19,.82,4,.08)
            for dy in (-1.25,0,1.25):
                for n in range(4):
                    box('trim' if j==1 else 'dark',s*2.78,y+dy,.27+n*.24,.043,1.19,.215)
                    box('metal',s*2.744,y+dy,.336+n*.24,.044,.78,.032)
            for n in range(4):
                a=y+1.45-n*.19
                rod('trim' if n%2 else 'white',(x,a,1.23),(x,a,1.51),.074)
                rod('dark',(x,a,1.51),(x,a,1.56),.055)
        for y in (-9.38,9.38):
            x=s*3.12
            if i==0: # riveted yard tanks with pressure dials
                rod('base',(x,y,.12),(x,y,2.79),.46,24)
                for h in (.22,1.57,2.66): rod('trim',(x,y,h),(x,y,h+.086),.486,24)
                rod('metal',(x,y,2.8),(x,y,4.2),.12)
                rod('white',(x,y,2.12),(s*2.62,y,2.12),.2,24)
                rod('dark',(s*2.60,y,2.12),(s*2.60,y+.1,2.21),.015)
            elif i==1: # striped surfboards
                for j in (-1,1):
                    bm=mesh('trim' if j==1 else 'white')
                    mat=Matrix.Translation((x,y+j*.32,1.68)) @ Matrix.Rotation(j*.12,4,'X') @ Matrix.Diagonal((.115,.28,1.6,1))
                    bmesh.ops.create_uvsphere(bm,u_segments=10,v_segments=14,radius=1,matrix=mat)
                    box('base',x-s*.11,y+j*.32,1.68,.025,.044,2.31,j*.12)
            elif i==2: # orchard crates
                for n in range(4):
                    for t in range(4): box('wood' if t%2 else 'base',x,y,.12+n*.6+t*.134,.8,1.24,.113)
                    for dy in (-.51,.51): box('wood',s*2.68,y+dy,.32+n*.6,.09,.125,.59)
                    box('trim',s*2.65,y,.32+n*.6,.07,1.1,.084,.39)
            elif i==3:
                for n in range(7):
                    mat=Matrix.Translation((x,y,.24+n*.6)) @ Matrix.Diagonal((random.uniform(.58,.88),.94,.79,1))
                    bmesh.ops.create_icosphere(mesh('base' if n%2 else 'dark'),subdivisions=1,radius=1,matrix=mat)
            else: # turbine on a stand
                box('base',x,y,.8,.6,.67,1.6)
                rod('metal',(x,y,2),(s*2.68,y,2),.69,32)
                for n in range(18):
                    a=n*pi/9
                    box('dark',s*2.61,y+.368*cos(a),2+.368*sin(a),.135,.54,.088,a+.27)
                rod('trim',(s*2.7,y,2),(s*2.47,y,2),.18,20)
        if i==2:
            for n in range(40): box('wood' if n%2 else 'base',s*3.61,n*.52-10.14,2.2,.045,.51,4.3)
        elif i==0:
            for n in range(3): rod('trim' if n==1 else 'metal',(s*(2.94-n*.22),-10,3.95),(s*(2.94-n*.22),10,3.95),.084)
        elif i==1:
            for n in range(3): box('lamp' if n!=1 else 'base',s*3.27,0,3.67+n*.16,.08,20,.056)
        elif i==3:
            for y in range(-9,10,2): rod('metal',(s*3.58,y,3.4),(s*2.2,y,4.36),.14,6)
        else:
            for n in range(-9,10): box('white',s*1.97,n,.034,.12,.59,.01)

for i,(name,accent,base) in enumerate(themes):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(7)
    groups={}
    frame(i)
    palette=dict(trim=accent,base=base,dark='152028',floor='323c45',metal='879599',white='ebefe5',wood='c78142',lamp=accent)
    for key,bm in groups.items():
        data=bpy.data.meshes.new(key)
        bm.to_mesh(data)
        bm.free()
        obj=bpy.data.objects.new(key,data)
        bpy.context.collection.objects.link(obj)
        mat=bpy.data.materials.new(name+'_'+key)
        mat.use_nodes=True
        node=mat.node_tree.nodes.get('Principled BSDF')
        rgb=[(v/255)**2.2 for v in bytes.fromhex(palette[key])]+[1]
        node.inputs['Base Color'].default_value=rgb
        node.inputs['Metallic'].default_value=.62 if key=='metal' else .18
        node.inputs['Roughness'].default_value=.29 if key=='floor' else .43
        if key=='lamp':
            node.inputs['Emission Color'].default_value=rgb
            node.inputs['Emission Strength'].default_value=2.4
        data.materials.append(mat)
        if key in ('base','wood','trim'):
            mod=obj.modifiers.new('Edge highlights','BEVEL')
            mod.width=.012
            mod.segments=1
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')),export_format='GLB',export_apply=True,export_texcoords=False)
