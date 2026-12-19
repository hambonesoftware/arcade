"""Build the self-contained game pack from licensed sources and lab meshes."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import json,requests,hashlib,shutil
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"studio/tools"))
from optimize_glb import optimize,ROOT
out=ROOT.parent/'assets'/'hill'
out.mkdir(exist_ok=True)
catalog={m['slug']:m for m in requests.get('https://tevy.dev/models.json',timeout=60).json()['models']}
lab=json.loads((ROOT/'asset-manifest.json').read_text())
def download(url,path,sha=None):
    data=requests.get(url,timeout=90)
    data.raise_for_status()
    if sha and hashlib.sha256(data.content).hexdigest()!=sha: raise ValueError(url)
    path.write_bytes(data.content)
def build(item):
    name,slug=item
    path=out/(name+'.glb')
    if slug in catalog:
        m=catalog[slug]
        assert m['license']=='CC0-1.0'
        f=m['files'][2 if name in ('treeFar','carFar','grass') else 1 if name.endswith('Far') or name in ('grass','tractor') else 0]
        url='https://tevy.dev'+f['path']
        download(url,path,f['sha256'])
        record=dict(source=url,creator='Tevy',license=m['license'],dimensionsMeters=m['dimensions'],**f)
    else:
        m=next(m for m in lab['assets'] if m['id']==slug)
        variant=name[4:]+'-mobile' if name.startswith('hero') else 'distant' if name.endswith('Far') or name=='plant' else 'mobile'
        v=m['processed']['variants'][variant]
        shutil.copy(ROOT/v['file'],path)
        record={k:m[k] for k in ('creator','source','license')}
        record.update({k:v[k] for k in ('dimensionsMeters','triangles','file')})
    record['runtime']=dict(bytes=f['bytes'],compression='KTX2 + meshopt') if slug in catalog else optimize(path,1024 if name.startswith('hero') else 384 if name.endswith('Far') else 512)
    print(name,record['runtime']['bytes'],flush=True)
    return name,record
def ground(slug):
    d=requests.get('https://api.polyhaven.com/files/'+slug,timeout=40).json()
    for prop in ['Diffuse','nor_gl','Rough']:
        f=d[prop]['1k']['jpg']
        download(f['url'],out/(slug+'-'+prop+'.jpg'))
    return dict(source='https://polyhaven.com/a/'+slug,license='CC0',creator='Poly Haven',maps=['Diffuse','nor_gl','Rough'],resolution=1024)
items=dict(tree='apple-tree',grass='meadow-grass-patch',fence='roundpole-fence',car='family-sedan',shed='tool-shed',barn='hay-barn',tower='round-tower',house='village-house',mail='mailbox',tractor='farm-tractor',rock='boulder_01',pot='planter_pot_clay',crate='wooden_crate_01',bin='metal_trash_can',plant='potted_plant_02')
items.update({k+'Far':items[k] for k in ('tree','car','rock','house','tower','barn')})
items.pop('house')
items.update({'hero'+str(n):'hero-pickle' for n in range(0,101,25)})
with ThreadPoolExecutor(5) as pool:
    maps={k:pool.submit(ground,k) for k in ('brown_mud_leaves_01','grass_path_2')}
    records=dict(pool.map(build,items.items()))
    records.update({k:v.result() for k,v in maps.items()})
shutil.copy(next((ROOT/'assets/environments').glob('kloof*.hdr')),out/'sky.hdr')
records['sky']=dict(source='https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky',license='CC0',creator='Poly Haven')
(out/'sources.json').write_text(json.dumps(records,indent=2)+'\n')


