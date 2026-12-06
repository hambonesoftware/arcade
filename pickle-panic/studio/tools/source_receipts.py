"""Record individual unmodified source file receipts, not just archive downloads."""
from pathlib import Path
import hashlib,json
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
path=ROOT/'asset-manifest.json';manifest=json.loads(path.read_text())
for asset in manifest['assets']:
    folder=(ROOT/asset['input']).parent
    files=[]
    for file in sorted(folder.rglob('*')):
        if not file.is_file():continue
        raw=file.read_bytes();record={'path':file.relative_to(ROOT).as_posix(),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
        if file.suffix.lower() in ['.png','.jpg','.jpeg']:
            with Image.open(file) as image:record['dimensionsPixels']=image.size
        files.append(record)
    asset['unmodifiedSourceFiles']=files
    if asset['id']=='hero-pickle':
        asset['adaptations']=['Selected the HQ mesh; excluded duplicate SQ surface','Normalized source to 18 cm; broadened cross section',
            'Brined color and wet roughness treatment, plus clearcoat','Procedural displacement added to the scanned surface',
            'Cut and fragmented source geometry; procedural interior material; bruising vertex colors']
    if asset['id']=='metal_trash_can':asset['adaptations']=['Selected galvanized can, lid and two handles; excluded alternate rust assembly']
path.write_text(json.dumps(manifest,indent=2)+'\n')
print('Recorded unmodified file receipts for',len(manifest['assets']),'acquired model sources')
