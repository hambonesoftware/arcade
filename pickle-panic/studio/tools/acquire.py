"""Download unmodified CC0 sources; no authenticated endpoints or viewer extraction.

python tools/acquire.py
Source downloads stay separate from runtime assets. Re-running verifies existing files.
"""
from pathlib import Path
import concurrent.futures, hashlib, json, requests, zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'source-assets'
SOURCE.mkdir(exist_ok=True)
RECORDS = []

def get_json(url):
    response=requests.get(url,timeout=90)
    response.raise_for_status()
    return response.json()

def download(url, path, md5=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        response=requests.get(url,timeout=180)
        response.raise_for_status()
        path.write_bytes(response.content)
    data = path.read_bytes()
    if md5 and hashlib.md5(data).hexdigest() != md5:
        raise ValueError(f'Checksum mismatch: {path}')
    return {'path':path.relative_to(ROOT).as_posix(), 'url':url, 'bytes':len(data), 'sha256':hashlib.sha256(data).hexdigest()}

def poly_model(asset):
    meta = get_json('https://api.polyhaven.com/info/'+asset)
    files = get_json('https://api.polyhaven.com/files/'+asset)
    folder = SOURCE / asset
    spec = files['gltf']['2k']['gltf']
    entries = [(spec['url'],folder/(asset+'.gltf'),spec.get('md5'))]
    entries += [(v['url'],folder/k,v.get('md5')) for k,v in spec['include'].items()]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        receipts = list(pool.map(lambda args:download(*args), entries))
    record = {'id':asset, 'name':meta['name'], 'source':'https://polyhaven.com/a/'+asset,
        'creator':meta['authors'], 'license':'CC0-1.0', 'licenseUrl':'https://polyhaven.com/license',
        'sourceDimensionsMM':meta.get('dimensions'), 'sourcePolygonCount':meta.get('polycount'),
        'sourceTextureResolution':2048, 'metadata':meta, 'downloads':receipts,
        'input':(folder/(asset+'.gltf')).relative_to(ROOT).as_posix()}
    print('Acquired',asset,flush=True)
    return record

def cucumber():
    asset='3DCucumber001'
    meta=get_json('https://ambientcg.com/api/v2/full_json?id='+asset+'&include=downloadData,dimensionsData')['foundAssets'][0]
    specs=meta['downloadFolders']['default']['downloadFiletypeCategories']['zip']['downloads']
    spec=next(x for x in specs if x['attribute']=='HQ-4K-JPG')
    receipt=download(spec['downloadLink'],SOURCE/spec['fileName'])
    with zipfile.ZipFile(SOURCE/spec['fileName']) as archive:
        target=(SOURCE/asset).resolve()
        for name in archive.namelist():
            if not (target/name).resolve().is_relative_to(target):
                raise ValueError('Unsafe ZIP path')
        archive.extractall(target)
    print('Acquired scanned cucumber',flush=True)
    return {'id':'hero-pickle','name':'Scan-derived hero pickle', 'source':'https://ambientcg.com/view?id='+asset,
        'creator':'Lennart Demes / ambientCG', 'license':'CC0-1.0','licenseUrl':'https://docs.ambientcg.com/license/',
        'sourceDimensionsMM':[300,50,50], 'sourceTextureResolution':4096,
        'qualification':'Fresh cucumber photogrammetry, adapted proportions and brined color. Not a scanned dill pickle. Requires art approval.',
        'metadata':meta,'downloads':[receipt], 'input':next((SOURCE/asset).rglob('*.obj')).relative_to(ROOT).as_posix()}

def environment(asset):
    meta=get_json('https://api.polyhaven.com/info/'+asset)
    spec=get_json('https://api.polyhaven.com/files/'+asset)['hdri']['1k']['hdr']
    receipt=download(spec['url'],ROOT/'assets'/'environments'/(asset+'.hdr'),spec.get('md5'))
    print('Acquired HDR',asset,flush=True)
    return {'id':asset,'source':'https://polyhaven.com/a/'+asset, 'creator':meta['authors'],
        'license':'CC0-1.0','licenseUrl':'https://polyhaven.com/license','downloads':[receipt]}

if __name__=='__main__':
    jobs=[cucumber]+[lambda a=a:poly_model(a) for a in ['wooden_crate_01','planter_pot_clay','metal_trash_can','boulder_01','potted_plant_02']]
    # Keep API load modest; individual asset dependencies download concurrently.
    for job in jobs: RECORDS.append(job())
    envs=[environment(a) for a in ['studio_small_09','kloofendal_48d_partly_cloudy_puresky','overcast_soil_puresky','qwantani_dusk_2_puresky','small_empty_room_1']]
    (ROOT/'asset-manifest.json').write_text(json.dumps({'schemaVersion':1,'acquiredAt':'2026-12-06','assets':RECORDS,'environments':envs},indent=2)+'\n')
