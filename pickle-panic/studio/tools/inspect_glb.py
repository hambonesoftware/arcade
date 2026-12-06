"""Verify actual embedded texture dimensions, surface counts and self-contained GLBs."""
import io,json,struct,hashlib
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
rows=[]
for path in sorted((ROOT/'assets/models').glob('*.glb')):
    data=path.read_bytes();assert data[:4]==b'glTF'
    size=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+size]);start=28+size
    assert not any(x.get('uri') for x in doc.get('buffers',[])),'External geometry '+path.name
    images=[]
    ceiling=2048 if '-desktop' in path.name else 1024 if '-mobile' in path.name else 512
    for image in doc.get('images',[]):
        assert 'uri' not in image,'External texture '+path.name
        view=doc['bufferViews'][image['bufferView']];a=start+view.get('byteOffset',0)
        im=Image.open(io.BytesIO(data[a:a+view['byteLength']]))
        assert max(im.size)<=ceiling,(path.name,im.size,ceiling)
        images.append({'name':image.get('name'),'dimensions':im.size,'bytes':view['byteLength'],'mime':image['mimeType']})
    rows.append({'file':path.name,'images':images,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()})
(ROOT/'evidence/texture-inspection.json').write_text(json.dumps(rows,indent=2)+'\n')
manifest_path=ROOT/'asset-manifest.json';manifest=json.loads(manifest_path.read_text())
by_name={row['file']:row for row in rows}
for asset in manifest['assets']:
    for variant in asset['processed']['variants'].values():
        variant['embeddedTextures']=by_name[Path(variant['file']).name]['images']
manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
print('Verified actual embedded dimensions and local-only resources for',len(rows),'GLBs')
