"""Non-destructive Hambone asset processor. Blender 4.5+ / 5.x.

blender -b --python tools/process_assets.py -- --all
blender -b --python tools/process_assets.py -- --input model.fbx --id prop --length 1.2
Optional --bake bakes a procedural base color to UVs; --render writes a real Eevee reference.
--sprites writes transparent orthographic billboards + assets/sprites/manifest.json for the 2D game canvas.
"""
import argparse, bpy, bmesh, json, math, sys, hashlib, numpy as np
from pathlib import Path
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'assets'/'models'
WORK=ROOT/'work'
SPRITES=ROOT.parent/'assets'/'sprites'
OUT.mkdir(parents=True,exist_ok=True)
WORK.mkdir(exist_ok=True)
SPRITES.mkdir(parents=True,exist_ok=True)

def activate(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def load(path):
    ext=path.suffix.lower()
    if ext=='.blend':
        with bpy.data.libraries.load(str(path),link=False) as (src,dst):
            dst.objects=src.objects
        for obj in dst.objects:
            if obj: bpy.context.collection.objects.link(obj)
    elif ext in ['.gltf','.glb']: bpy.ops.import_scene.gltf(filepath=str(path))
    elif ext=='.fbx': bpy.ops.import_scene.fbx(filepath=str(path))
    elif ext=='.obj': bpy.ops.wm.obj_import(filepath=str(path))
    else: raise ValueError('Unsupported source format: '+ext)
    meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
    if not meshes: raise ValueError('Source contains no meshes')
    # Resolve hierarchy into world transforms before discarding cameras/lights/empties.
    for obj in meshes:
        matrix=obj.matrix_world.copy()
        obj.parent=None
        obj.matrix_world=matrix
        activate(obj)
        bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    for obj in list(bpy.context.scene.objects):
        if obj.type!='MESH': bpy.data.objects.remove(obj,do_unlink=True)
    return meshes

def bounds(objects):
    coords=[o.matrix_world@Vector(v) for o in objects for v in o.bound_box]
    lo=Vector([min(p[i] for p in coords) for i in range(3)])
    hi=Vector([max(p[i] for p in coords) for i in range(3)])
    return lo,hi

def repair(objects):
    for obj in objects:
        bm=bmesh.new();bm.from_mesh(obj.data)
        # Preserve UV seams: only remove loose geometry, never merge close scan vertices.
        loose=[v for v in bm.verts if not v.link_edges]
        bmesh.ops.delete(bm,geom=loose,context='VERTS')
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(obj.data);bm.free()
        obj.data.validate(verbose=False)
        obj.data.update()
        for p in obj.data.polygons: p.use_smooth=True

def normalize(objects,length=None):
    lo,hi=bounds(objects)
    scale=length/max(hi-lo) if length else 1
    offset=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
    for obj in objects:
        for v in obj.data.vertices: v.co=(v.co-offset)*scale
    bpy.context.view_layer.update()

def image_node(nodes,path,color=False):
    node=nodes.new('ShaderNodeTexImage')
    node.image=bpy.data.images.load(str(path),check_existing=True)
    node.image.colorspace_settings.name='sRGB' if color else 'Non-Color'
    return node

def scan_material(folder):
    mat=bpy.data.materials.new('Brined scan skin · PBR')
    mat.use_nodes=True;n=mat.node_tree.nodes;l=mat.node_tree.links
    bs=n.get('Principled BSDF')
    col=image_node(n,next(folder.glob('*_Color.jpg')),True)
    # Brine treatment preserves the scan's real mottling, scars, ridges and UVs.
    hue=n.new('ShaderNodeHueSaturation');hue.inputs['Saturation'].default_value=.66
    hue.inputs['Hue'].default_value=.47;hue.inputs['Value'].default_value=.70
    l.new(col.outputs['Color'],hue.inputs['Color']);l.new(hue.outputs['Color'],bs.inputs['Base Color'])
    nor=image_node(n,next(folder.glob('*_NormalGL.jpg')))
    normal=n.new('ShaderNodeNormalMap');normal.inputs['Strength'].default_value=.8
    l.new(nor.outputs['Color'],normal.inputs['Color']);l.new(normal.outputs['Normal'],bs.inputs['Normal'])
    rough=image_node(n,next(folder.glob('*_Roughness.jpg')))
    mult=n.new('ShaderNodeMath');mult.operation='MULTIPLY_ADD'
    mult.inputs[1].default_value=.32;mult.inputs[2].default_value=.12
    l.new(rough.outputs['Color'],mult.inputs[0]);l.new(mult.outputs[0],bs.inputs['Roughness'])
    bs.inputs['IOR'].default_value=1.38
    bs.inputs['Coat Weight'].default_value=.32
    bs.inputs['Coat Roughness'].default_value=.18
    return mat

def bake_channel(objects,material,kind,size):
    """Bake arbitrary source shader base color, or roughness via emission, to UV image."""
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=1
    img=bpy.data.images.new('baked-'+kind,width=size,height=size)
    n=material.node_tree.nodes;l=material.node_tree.links
    target=n.new('ShaderNodeTexImage');target.image=img;n.active=target
    output=next(x for x in n if x.type=='OUTPUT_MATERIAL')
    bs=next(x for x in n if x.type=='BSDF_PRINCIPLED')
    emit=n.new('ShaderNodeEmission')
    source=bs.inputs[kind]
    if source.is_linked: l.new(source.links[0].from_socket,emit.inputs['Color'])
    else: emit.inputs['Color'].default_value=source.default_value if kind=='Base Color' else [source.default_value]*3+[1]
    l.new(emit.outputs[0],output.inputs['Surface'])
    for obj in objects:
        activate(obj);bpy.ops.object.bake(type='EMIT',margin=12)
    l.new(bs.outputs[0],output.inputs['Surface']);n.remove(emit)
    img.filepath_raw=str(WORK/('baked-'+kind.replace(' ','-')+'.png'))
    img.file_format='PNG';img.save()
    for link in list(source.links):l.remove(link)
    l.new(target.outputs['Color'],source)
    return img

def hero_geometry(objects):
    # Source OBJ includes both HQ and SQ surfaces in one file. Keep HQ only.
    best=max(objects,key=lambda o:len(o.data.polygons))
    for obj in list(objects):
        if obj!=best:
            objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    # Align the actual scan's longest principal extent along X; preserve all surface topology.
    lo,hi=bounds(objects);axis=max(range(3),key=lambda i:(hi-lo)[i])
    for obj in objects:
        for v in obj.data.vertices:
            c=v.co.copy()
            if axis==1: v.co=Vector((c.y,-c.x,c.z))
            elif axis==2:v.co=Vector((c.z,c.y,-c.x))
    normalize(objects,.18)
    lo,hi=bounds(objects);center=(lo+hi)*.5
    # Compress length into a believable gherkin proportion; subtle natural bend comes from scan.
    for obj in objects:
        for v in obj.data.vertices:
            v.co.y=center.y+(v.co.y-center.y)*1.65
            v.co.z=center.z+(v.co.z-center.z)*1.65
    normalize(objects,.18)

def add_pickle_bumps(objects):
    """Warty gherkin-skin displacement; the acquired scan is a smooth-ridged cucumber."""
    tex=bpy.data.textures.new('Gherkin warts','CLOUDS')
    tex.noise_type='SOFT_NOISE';tex.noise_scale=.09;tex.noise_depth=1
    for obj in objects:
        activate(obj)
        mod=obj.modifiers.new('Gherkin warts','DISPLACE')
        mod.texture=tex;mod.texture_coords='OBJECT';mod.direction='NORMAL'
        mod.mid_level=.5;mod.strength=.0007
        bpy.ops.object.modifier_apply(modifier=mod.name)
    repair(objects)

def flesh_material():
    m=bpy.data.materials.new('Exposed cucumber flesh');m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    # Anatomical cross-section PBR support material; not a scanned interior.
    size=1024
    y,x=np.mgrid[0:size,0:size].astype(np.float32);x=(x/size-.5)*2;y=(y/size-.5)*2
    r=np.sqrt(x*x+y*y);angle=np.arctan2(y,x)
    rng=np.random.default_rng(481)
    fibre=np.sin(r*240+np.sin(angle*39)*1.7)*.012+rng.normal(0,.008,x.shape)
    edge=np.clip((r-.65)*3,0,1)
    base=np.stack([.68-edge*.22+fibre,.73-edge*.13+fibre,.38-edge*.20+fibre],axis=-1)
    for a in [0,2*math.pi/3,4*math.pi/3]:
        u=x*math.cos(a)+y*math.sin(a);v=-x*math.sin(a)+y*math.cos(a)
        chamber=np.exp(-(((u-.27)/.33)**4+(v/.16)**4)*1.5)
        base=base*(1-chamber[...,None]*.3)+np.array([.43,.55,.21])*chamber[...,None]*.3
        for side in [-1,1]:
            for t in [.13,.28,.43,.56]:
                seed=((u-t)/(.053-t*.025))**2+((v-side*.075)/.024)**2
                mask=np.clip((1-seed)*5,0,1);border=np.exp(-((seed-1)*3)**2)*.12
                base-=border[...,None]
                base=base*(1-mask[...,None])+np.array([.82,.81,.56])*mask[...,None]
    rgba=np.concatenate([np.clip(base,0,1),np.ones((*r.shape,1))],axis=-1).astype(np.float32)
    img=bpy.data.images.new('procedural-flesh-cross-section',width=size,height=size)
    img.pixels.foreach_set(rgba.ravel());img.filepath_raw=str(WORK/'flesh-cross-section.png');img.file_format='PNG';img.save()
    node=m.node_tree.nodes.new('ShaderNodeTexImage');node.image=img
    m.node_tree.links.new(node.outputs['Color'],bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value=.36
    bs.inputs['Subsurface Weight'].default_value=.07
    bs.inputs['Subsurface Radius'].default_value=(.006,.01,.004)
    return m

def bisect_piece(obj,point,normal,clear_inner,clear_outer,cap_index):
    bm=bmesh.new();bm.from_mesh(obj.data)
    result=bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
        dist=0.000002,plane_co=point,plane_no=normal,clear_inner=clear_inner,clear_outer=clear_outer)
    edges=[e for e in result['geom_cut'] if isinstance(e,bmesh.types.BMEdge) and e.is_boundary]
    if edges:
        faces=bmesh.ops.holes_fill(bm,edges=edges,sides=0).get('faces',[])
        uv=bm.loops.layers.uv.verify()
        for face in faces:
            face.material_index=cap_index;face.smooth=False
            for loop in face.loops:
                c=loop.vert.co;loop[uv].uv=(.5+c.y/.062,.5+(c.z-.021)/.048)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(obj.data);bm.free();obj.data.update()

def damage(objects,state):
    """Deterministic real topology changes, from the acquired scan, with flesh caps."""
    if state==100:return
    flesh=flesh_material()
    for obj in objects: obj.data.materials.append(flesh)
    if state==75:
        # Abraded region is a shallow clipped patch, not a painted line.
        for obj in objects:
            lo,hi=bounds([obj]);p=Vector((0,hi.y*.94,hi.z*.72))
            bisect_piece(obj,p,Vector((.12,1,.7)),False,True,len(obj.data.materials)-1)
            tint=obj.data.color_attributes.new(name='DamageTint',type='FLOAT_COLOR',domain='POINT')
            obj.data.color_attributes.active_color=tint
            for v in obj.data.vertices:
                w=math.exp(-((v.co.x+.012)/.027)**2-((v.co.y-.014)/.018)**2-((v.co.z-.034)/.012)**2)
                tint.data[v.index].color=(1-w*.5,1-w*.67,1-w*.52,1)
    elif state in [50,25]:
        for obj in objects:
            lo,hi=bounds([obj]);p=Vector((.040 if state==50 else .009,0,0))
            bisect_piece(obj,p,Vector((1,.12,.15)),False,True,len(obj.data.materials)-1)
        if state==25:
            for obj in objects:
                lo,hi=bounds([obj]);p=Vector((-.028,hi.y*.35,hi.z*.58))
                bisect_piece(obj,p,Vector((-.2,1,.9)),False,True,len(obj.data.materials)-1)
    elif state==0:
        original=list(objects);objects.clear()
        for obj in original:
            # Five closed pieces of the actual scanned surface, with cut flesh interiors.
            for i in range(5):
                dup=obj.copy();dup.data=obj.data.copy();bpy.context.collection.objects.link(dup)
                a=-.091+i*.036;b=a+.036
                bisect_piece(dup,Vector((a,0,0)),Vector((1,0,0)),True,False,len(dup.data.materials)-1)
                bisect_piece(dup,Vector((b,0,0)),Vector((1,0,0)),False,True,len(dup.data.materials)-1)
                dup.location=Vector(((i-2)*.009,(i%2-.5)*.035,0))
                dup.rotation_euler=(0,(i-2)*.045,(i-2)*.14)
                dup.name=f'Flesh fragment {i+1}'
                objects.append(dup)
            bpy.data.objects.remove(obj,do_unlink=True)
    normalize(objects)

def texture_resize(objects,max_size):
    images=set()
    for o in objects:
        for mat in o.data.materials:
            if mat and mat.use_nodes:
                images.update(n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE' and n.image)
    for img in images:
        w,h=img.size
        if max(w,h)>max_size:img.scale(round(w*max_size/max(w,h)),round(h*max_size/max(w,h)))
        # Blender can reuse original file bytes when exporting a modified image.
        # Save and pack an independent runtime copy so the texture limit is real.
        directory=WORK/'textures'/str(max_size);directory.mkdir(parents=True,exist_ok=True)
        img.filepath_raw=str(directory/(bpy.path.clean_name(img.name)+'.jpg'))
        img.file_format='JPEG';img.save();img.pack()

def inspect(objects):
    lo,hi=bounds(objects)
    triangles=0;uv_missing=[];degenerate=0
    for o in objects:
        o.data.calc_loop_triangles();triangles+=len(o.data.loop_triangles)
        if not o.data.uv_layers:uv_missing.append(o.name)
        degenerate+=sum(t.area<1e-14 for t in o.data.loop_triangles)
    return {'triangles':triangles,'meshes':len(objects),'dimensionsMeters':list(hi-lo),
        'missingUV':uv_missing,'degenerateTriangles':degenerate}

def export(objects,path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
        if any(len(p.vertices)>3 for p in o.data.polygons):
            bm=bmesh.new();bm.from_mesh(o.data)
            bmesh.ops.triangulate(bm,faces=list(bm.faces))
            bm.to_mesh(o.data);bm.free();o.data.update()
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
        export_apply=True,export_image_format='JPEG',export_jpeg_quality=90,
        export_texcoords=True,export_normals=True,export_tangents=True,export_yup=True,
        export_vertex_color='ACTIVE',
        export_extras=True,export_cameras=False,export_lights=False)

def collision(objects,path):
    # Actual convex hull from source vertices; never included in beauty-render scene.
    bm=bmesh.new()
    for o in objects:
        for v in o.data.vertices:bm.verts.new(o.matrix_world@v.co)
    result=bmesh.ops.convex_hull(bm,input=list(bm.verts),use_existing_faces=False)
    remove=[g for g in result.get('geom_interior',[])+result.get('geom_unused',[]) if isinstance(g,bmesh.types.BMVert)]
    bmesh.ops.delete(bm,geom=list(set(remove)),context='VERTS')
    mesh=bpy.data.meshes.new('collision-hull');bm.to_mesh(mesh);bm.free()
    obj=bpy.data.objects.new('COLLISION',mesh);bpy.context.collection.objects.link(obj)
    activate(obj);mod=obj.modifiers.new('Collision simplification','DECIMATE');mod.ratio=min(1,128/max(1,len(mesh.polygons)))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj['purpose']='Convex collision proxy; not a visual mesh'
    export([obj],path);bpy.data.objects.remove(obj,do_unlink=True)

def reference_render(objects,path):
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=32
    scene.render.resolution_x=1000;scene.render.resolution_y=750;scene.render.resolution_percentage=100
    scene.world=bpy.data.worlds.new('Reference world');scene.world.use_nodes=True
    scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.12,.12,.12,1)
    lo,hi=bounds(objects);center=(lo+hi)*.5;size=max(hi-lo)
    bpy.ops.object.camera_add(location=center+Vector((size*1.3,-size*1.5,size*.9)))
    camera=bpy.context.object;camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='PERSP';camera.data.lens=52;scene.camera=camera
    bpy.ops.object.light_add(type='AREA',location=center+Vector((-size,-size,size*2)))
    light=bpy.context.object;light.data.energy=1000*size*size;light.data.shape='DISK';light.data.size=size*1.8
    scene.render.film_transparent=True;scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)

def sprite_render(objects,path,size=640):
    """Transparent orthographic billboard for the 2D gameplay canvas; not a 3D render."""
    scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.samples=48
    scene.render.resolution_x=size;scene.render.resolution_y=size;scene.render.resolution_percentage=100
    scene.world=bpy.data.worlds.new('Sprite world');scene.world.use_nodes=True
    scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.12,.12,.12,0)
    lo,hi=bounds(objects);center=(lo+hi)*.5;extent=max(hi-lo);ortho_scale=extent*1.55
    bpy.ops.object.camera_add(location=center+Vector((extent*1.3,-extent*1.6,extent*.95)))
    camera=bpy.context.object;camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO';camera.data.ortho_scale=ortho_scale;scene.camera=camera
    bpy.ops.object.light_add(type='AREA',location=center+Vector((-extent,-extent,extent*2.2)))
    key=bpy.context.object;key.data.energy=900*extent*extent;key.data.shape='DISK';key.data.size=extent*2
    fill=bpy.data.objects.new('Sprite fill',bpy.data.lights.new('Sprite fill','AREA'));scene.collection.objects.link(fill)
    fill.location=center+Vector((extent*1.4,extent*1.1,extent*.5));fill.data.energy=260*extent*extent;fill.data.size=extent*2.4
    scene.render.film_transparent=True;scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)
    return ortho_scale/size

SPRITE_MANIFEST_PATH=SPRITES/'manifest.json'
sprite_manifest=json.loads(SPRITE_MANIFEST_PATH.read_text()) if SPRITE_MANIFEST_PATH.exists() else {}

def save_sprite(asset_id,label,path,meters_per_pixel,size):
    sprite_manifest.setdefault(asset_id,{})[label]={'file':'assets/sprites/'+path.name,'metersPerPixel':meters_per_pixel,'pixelSize':size}
    SPRITE_MANIFEST_PATH.write_text(json.dumps(sprite_manifest,indent=2)+'\n')

def process(record,args):
    reset();objects=load(ROOT/record['input'])
    if record['id']=='metal_trash_can':
        for obj in list(objects):
            if '_rust' in obj.name:
                objects.remove(obj);bpy.data.objects.remove(obj,do_unlink=True)
    repair(objects)
    is_hero=record['id']=='hero-pickle'
    if is_hero:
        hero_geometry(objects)
        add_pickle_bumps(objects)
        mat=scan_material((ROOT/record['input']).parent)
        for obj in objects:obj.data.materials.clear();obj.data.materials.append(mat)
        bake_channel(objects,mat,'Base Color',2048)
        bake_channel(objects,mat,'Roughness',2048)
    else:normalize(objects,args.length)
    if args.bake and not is_hero:
        for mat in set(m for o in objects for m in o.data.materials if m):
            bake_channel([o for o in objects if mat in list(o.data.materials)],mat,'Base Color',2048)
    for o in objects:
        o['source']=record.get('source','local');o['license']=record.get('license','unverified')
    source_stats=inspect(objects)
    # Editable high quality derivative. Downloaded source is never overwritten.
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK/(record['id']+'-master.blend')))
    master=WORK/(record['id']+'-master.blend')
    variants={}
    for tier,ratio,tex in [('desktop',1,2048),('mobile',.45,1024),('distant',.12,512)]:
        bpy.ops.wm.open_mainfile(filepath=str(master))
        objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
        if ratio<1:
            for o in objects:
                if len(o.data.polygons)<256:continue
                activate(o);mod=o.modifiers.new('LOD '+tier,'DECIMATE');mod.ratio=ratio
                mod.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier=mod.name)
        texture_resize(objects,tex)
        if is_hero:
            state_master=WORK/('tier-'+tier+'.blend');bpy.ops.wm.save_as_mainfile(filepath=str(state_master))
            for state in [100,75,50,25,0]:
                bpy.ops.wm.open_mainfile(filepath=str(state_master))
                current=[o for o in bpy.context.scene.objects if o.type=='MESH'];damage(current,state)
                texture_resize(current,tex)
                name=f'hero-pickle-{state}-{tier}.glb';export(current,OUT/name)
                variants[f'{state}-{tier}']={**inspect(current),'file':'assets/models/'+name,'bytes':(OUT/name).stat().st_size}
                if args.sprites and tier=='desktop':
                    sprite_path=SPRITES/f'hero-pickle-{state}.png'
                    meters_per_pixel=sprite_render(current,sprite_path)
                    save_sprite('hero-pickle',str(state),sprite_path,meters_per_pixel,640)
        else:
            name=record['id']+'-'+tier+'.glb';export(objects,OUT/name)
            variants[tier]={**inspect(objects),'file':'assets/models/'+name,'bytes':(OUT/name).stat().st_size}
            if args.sprites and tier=='desktop':
                sprite_path=SPRITES/f"{record['id']}.png"
                meters_per_pixel=sprite_render(objects,sprite_path)
                save_sprite(record['id'],'default',sprite_path,meters_per_pixel,640)
    bpy.ops.wm.open_mainfile(filepath=str(master))
    objects=[o for o in bpy.context.scene.objects if o.type=='MESH']
    collision(objects,OUT/(record['id']+'-collision.glb'))
    if args.render:reference_render(objects,WORK/(record['id']+'-reference.png'))
    record['processed']={'blenderVersion':bpy.app.version_string,'sourceInspection':source_stats,'variants':variants,
        'history':['Apply source transforms and hierarchy','Remove loose geometry; recalculate normals',
        'Ground origin; preserve UVs',
        ('Procedural gherkin wart displacement; scan color and roughness baking' if is_hero else 'Preserve source PBR textures'),
        'Independent LOD decimation 100% / 45% / 12%','Texture limits 2K / 1K / 512; JPEG quality 90',
        'Convex collision hull export; GLB export']}
    return record

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--all',action='store_true');parser.add_argument('--id')
    parser.add_argument('--input');parser.add_argument('--length',type=float);parser.add_argument('--bake',action='store_true');parser.add_argument('--render',action='store_true')
    parser.add_argument('--sprites',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    manifest_path=ROOT/'asset-manifest.json';manifest=json.loads(manifest_path.read_text())
    if args.input:
        if not args.id:parser.error('--input requires --id')
        record={'id':args.id,'input':str(Path(args.input).resolve()),'license':'unverified','source':'local'}
        result=process(record,args)
        (WORK/(args.id+'-report.json')).write_text(json.dumps(result,indent=2))
    else:
        for i,record in enumerate(manifest['assets']):
            if args.id and args.id!=record['id']:continue
            manifest['assets'][i]=process(record,args)
            manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
    print('Asset processing complete',flush=True)
