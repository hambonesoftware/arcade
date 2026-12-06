"""Repair undefined tangent frames at collapsed source UVs without changing geometry.

Zero-length tangents have no valid shading direction. Use the orthogonal frame
derived from that vertex's existing normal. Normalize all other tangent vectors.
Positions, UVs, normals, topology and image data are preserved byte-for-byte.
"""
import json,math,struct,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def repair(path):
    raw=path.read_bytes();size=struct.unpack_from('<I',raw,12)[0];doc=json.loads(raw[20:20+size]);binary=bytearray(raw[28+size:]);fixed=[]
    seen=set()
    for mesh in doc.get('meshes',[]):
        for primitive in mesh['primitives']:
            attrs=primitive['attributes']
            if 'TANGENT' not in attrs:continue
            index=attrs['TANGENT']
            if index in seen:continue
            seen.add(index)
            accessor=doc['accessors'][index];view=doc['bufferViews'][accessor['bufferView']]
            assert accessor['componentType']==5126 and accessor['type']=='VEC4'
            normals=doc['accessors'][attrs['NORMAL']];nv=doc['bufferViews'][normals['bufferView']]
            for i in range(accessor['count']):
                offset=view.get('byteOffset',0)+accessor.get('byteOffset',0)+i*view.get('byteStride',16)
                x,y,z,w=struct.unpack_from('<4f',binary,offset);length=math.sqrt(x*x+y*y+z*z)
                if abs(length-1)<.00002 and w in (-1,1):continue
                if length<1e-10:
                    no=nv.get('byteOffset',0)+normals.get('byteOffset',0)+i*nv.get('byteStride',12)
                    normal=struct.unpack_from('<3f',binary,no);axis=min(range(3),key=lambda k:abs(normal[k]))
                    a=[0,0,0];a[axis]=1
                    x=normal[1]*a[2]-normal[2]*a[1];y=normal[2]*a[0]-normal[0]*a[2];z=normal[0]*a[1]-normal[1]*a[0]
                    length=math.sqrt(x*x+y*y+z*z)
                    assert length>1e-10,'Invalid source normal: cannot repair tangent'
                struct.pack_into('<4f',binary,offset,x/length,y/length,z/length,-1 if w<0 else 1)
                fixed.append({'accessor':index,'vertex':i})
    if fixed:
        # The binary length and JSON offsets are unchanged.
        path.write_bytes(raw[:28+size]+binary)
    return {'file':path.name,'framesNormalizedOrRebuilt':len(fixed),'sampleVertices':fixed[:24],'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

if __name__=='__main__':
    reports=[repair(p) for p in sorted((ROOT/'assets/models').glob('*.glb'))]
    (ROOT/'evidence/tangent-repair.json').write_text(json.dumps(reports,indent=2)+'\n')
    manifest_path=ROOT/'asset-manifest.json';manifest=json.loads(manifest_path.read_text())
    for record in manifest['assets']:
        for variant in record['processed']['variants'].values():
            data=(ROOT/variant['file']).read_bytes();variant['bytes']=len(data);variant['sha256']=hashlib.sha256(data).hexdigest()
        note='Repair zero tangent frames at collapsed UVs using the existing surface normal; normalize tangent vectors'
        if note not in record['processed']['history']:record['processed']['history'].append(note)
    manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
    print('Normalized or rebuilt',sum(r['framesNormalizedOrRebuilt'] for r in reports),'tangent frames across',len(reports),'GLBs')
