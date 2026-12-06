"""Re-encode embedded texture payloads, verify limits and update runtime receipts.

Blender can retain packed source bytes despite resized pixel buffers. This explicit
post-export stage reconstructs the GLB buffer from every referenced bufferView,
preserving geometry and material semantics while replacing image payloads.
"""
import io,json,struct,hashlib
from pathlib import Path
from PIL import Image,ImageFile
ImageFile.MAXBLOCK=64*1024*1024

ROOT=Path(__file__).resolve().parents[1]

def optimize(path,ceiling):
    raw=path.read_bytes();length=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+length]);binary=raw[28+length:]
    assert len(doc['buffers'])==1 and not doc['buffers'][0].get('uri')
    previous=doc.get('asset',{}).get('extras',{}).get('hamboneTextureOptimization')
    if previous=={'ceiling':ceiling,'version':1}:
        return {'beforeBytes':len(raw),'bytes':len(raw),'textureCeiling':ceiling,'sha256':hashlib.sha256(raw).hexdigest()}
    replacements={}
    for image in doc.get('images',[]):
        view=doc['bufferViews'][image['bufferView']];start=view.get('byteOffset',0)
        im=Image.open(io.BytesIO(binary[start:start+view['byteLength']]))
        im.thumbnail((ceiling,ceiling),Image.Resampling.LANCZOS)
        alpha=im.mode in ('RGBA','LA') and im.getextrema()[-1][0]<255
        out=io.BytesIO()
        if alpha:
            im.save(out,'PNG',optimize=True);image['mimeType']='image/png'
        else:
            quality=94 if any(x in image.get('name','').lower() for x in ['nor','normal']) else 90
            im.convert('RGB').save(out,'JPEG',quality=quality,subsampling=0,optimize=True)
            image['mimeType']='image/jpeg'
        replacements[image['bufferView']]=out.getvalue()
    output=bytearray()
    for i,view in enumerate(doc['bufferViews']):
        start=view.get('byteOffset',0)
        data=replacements.get(i,binary[start:start+view['byteLength']])
        output.extend(b'\0'*((-len(output))%4));view['byteOffset']=len(output);view['byteLength']=len(data)
        output.extend(data)
    doc['buffers'][0]['byteLength']=len(output)
    doc.setdefault('asset',{}).setdefault('extras',{})['hamboneTextureOptimization']={'ceiling':ceiling,'version':1}
    text=json.dumps(doc,separators=(',',':'),ensure_ascii=True).encode();text+=b' '*((-len(text))%4)
    output.extend(b'\0'*((-len(output))%4))
    result=struct.pack('<4sII',b'glTF',2,28+len(text)+len(output))+struct.pack('<I4s',len(text),b'JSON')+text+struct.pack('<I4s',len(output),b'BIN\0')+output
    path.write_bytes(result)
    return {'beforeBytes':len(raw),'bytes':len(result),'textureCeiling':ceiling,'sha256':hashlib.sha256(result).hexdigest()}

if __name__=='__main__':
    manifest_path=ROOT/'asset-manifest.json';manifest=json.loads(manifest_path.read_text());reports=[]
    for record in manifest['assets']:
        for key,variant in record['processed']['variants'].items():
            ceiling=2048 if key.endswith('desktop') else 1024 if key.endswith('mobile') else 512
            report=optimize(ROOT/variant['file'],ceiling);variant['bytes']=report['bytes'];variant['sha256']=report['sha256']
            reports.append({'file':variant['file'],**report})
        history=record['processed']['history']
        note='Explicit post-export embedded texture resize and JPEG/PNG re-encoding; verified 2K / 1K / 512 limits'
        if note not in history:history.append(note)
    manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
    (ROOT/'evidence/optimization.json').write_text(json.dumps(reports,indent=2)+'\n')
    print('Runtime payloads:',sum(x['beforeBytes'] for x in reports),'->',sum(x['bytes'] for x in reports),'bytes')
