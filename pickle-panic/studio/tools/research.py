"""Reproducible candidate inventory. Metadata research is not visual acceptance."""
from pathlib import Path
import json, requests, concurrent.futures
ROOT=Path(__file__).resolve().parents[1]

def ph(asset,notes):
    j=requests.get('https://api.polyhaven.com/info/'+asset,timeout=60);j.raise_for_status();j=j.json()
    f=requests.get('https://api.polyhaven.com/files/'+asset,timeout=60).json()
    spec=f.get('gltf',{}).get('2k',{}).get('gltf',{})
    total=spec.get('size',0)+sum(x.get('size',0) for x in spec.get('include',{}).values())
    return {'name':j['name'],'source':'https://polyhaven.com/a/'+asset,'creator':j['authors'],
        'license':'CC0-1.0','licenseUrl':'https://polyhaven.com/license','polygonCountReported':j.get('polycount'),
        'maximumTextureResolution':j.get('max_resolution'),'candidateDownloadBytes2K':total or None,
        'dimensionsMM':j.get('dimensions'),'realism':'Professional source with PBR maps; unacquired candidates have not been rendered here.',
        'meshQuality':'Source metadata only until processed; UV and topology must pass inspection.',
        'mobileSuitability':'Needs measured LOD and texture budget; metadata is not a performance benchmark.',
        'fragmentationPotential':notes,'status':'acquired' if asset in ['wooden_crate_01','planter_pot_clay','metal_trash_can','boulder_01','potted_plant_02'] else 'candidate'}

def sf(uid,notes):
    response=requests.get('https://api.sketchfab.com/v3/models/'+uid,timeout=60);response.raise_for_status();j=response.json()
    lic=j.get('license') or {}
    return {'name':j['name'],'source':j['viewerUrl'] if 'viewerUrl' in j else 'https://sketchfab.com/3d-models/'+uid,
        'creator':j['user']['displayName'],'license':lic.get('fullName'),'licenseUrl':lic.get('url'),
        'trianglesReported':j.get('faceCount'),'verticesReported':j.get('vertexCount'),
        'textureResolution':None,'fileSize':None,'dimensions':None,
        'unknowns':'Texture resolution, source file size, UV quality and physical dimensions require the authorized source download.',
        'realism':'Listing and metadata screened; no local visual acceptance for this candidate.',
        'meshQuality':'Not inspected; source download authentication required.',
        'mobileSuitability':'Must be retopologized/decimated and measured after acquisition.' if j.get('faceCount',0)>100000 else 'Potentially suitable after texture and draw-call inspection.',
        'fragmentationPotential':notes,'status':'not acquired; official download requires authentication'}

def fab(uid,name,creator,polygons,resolution,notes):
    return {'name':name,'source':'https://www.fab.com/listings/'+uid,'creator':creator,
        'license':'Unresolved listing license selection; NOT cleared for public source redistribution',
        'licenseUrl':'https://www.fab.com/eula','polygonCountReported':polygons,'maximumTextureResolution':resolution,
        'fileSize':None,'dimensions':'Real-world scale claimed by listing; not measured',
        'realism':'Listing claims photogrammetry and PBR; vendor renders only, not accepted local evidence.',
        'meshQuality':'Vendor topology claims require source inspection.',
        'mobileSuitability':'8K/4K maps require optimization; no source acquired.',
        'fragmentationPotential':notes,'status':'not acquired; purchase/authentication and public redistribution clearance required'}

def build():
    rows=[]
    def add(kind,candidates):rows.append({'requiredObject':kind,'candidates':candidates})
    add('Whole dill pickle',[
        {'name':'3D Cucumber 001','source':'https://ambientcg.com/view?id=3DCucumber001','creator':'Lennart Demes / ambientCG','license':'CC0-1.0','status':'acquired and rendered; fresh cucumber scan adapted, not a true dill scan','realism':'Real photogrammetry; ridges dominate over gherkin bumps. Final hero likeness not approved.','meshQuality':'50,000-triangle HQ surface selected; source OBJ also contained an SQ duplicate. UVs validated.','maximumTextureResolution':4096,'dimensionsMM':[300,50,50],'candidateDownloadBytes':70394096,'mobileSuitability':'22,500 triangle / 1K derivative measured on desktop GPU only.','fragmentationPotential':'Source-surface bisect with closed flesh caps; five geometric damage states.'},
        sf('eb4bd06db59b4c1686b0461051b2a1ca','Jar arrangement; inspect whether whole cucumbers are modeled separately, rather than represented through jar textures.'),
        fab('2eb93f85-a83f-43e3-bed3-582de5f1990a','Pickled Cucumber 01 – 3D Scanned','3dror',5782,4096,'Strong true-dill candidate if a redistribution-compatible license is obtained.'),
        fab('5c97a919-7ab3-4494-ab65-b6f28c27a874','Pickled Cucumber','strubedigital',None,8192,'Whole pickle plus three slices; valuable authentic interior source, but not cleared.')])
    add('Pickle slices and interior flesh',[
        fab('6d11dce2-d459-4a1f-a618-10d6f1454d4e','Pickle Slice – 3D Scanned','3dror',6591,4096,'High-quality seed cross-section candidate.'),
        fab('5c97a919-7ab3-4494-ab65-b6f28c27a874','Pickled Cucumber + three slices','strubedigital',None,8192,'Three source slices could supply natural cap materials.'),
        {'name':'Local scan-derived closed cross sections','source':'https://ambientcg.com/view?id=3DCucumber001','license':'CC0-1.0','status':'rendered development derivative','realism':'Procedural flesh and seed pattern, not an acquired interior scan; requires improvement and visual approval.'}])
    add('Terracotta flower pot with plants',[ph('potted_plant_02','Separate foliage, soil and pot components; ceramic requires fracture processing.'),ph('potted_plant_01','Plant and pot material separation; more geometry than the selected plant.'),ph('planter_pot_clay','Thick ceramic rim and shell; good candidate for capped shard fracture.')])
    add('Weathered wooden crate',[ph('wooden_crate_01','Board construction, rope handles and lid; separate boards before fracture.'),ph('wooden_crate_02','Alternative timber construction and graphics; detach boards and nails.')])
    add('Wooden picket fence',[sf('f2ed9f555ff64eae95b408409cbff602','Fence pack with individual plank potential; screen realism carefully, low-poly label is not acceptance.'),{'name':'Basic Wooden Fence','source':'https://opengameart.org/content/basic-wooden-fence','status':'research candidate only; license and PBR quality not cleared','realism':'Likely requires replacement materials; do not ship as a stand-in.'}])
    add('Galvanized metal trash can',[ph('metal_trash_can','Selected galvanized assembly; remove alternate rust variant. Detachable lid and handles already present.'),ph('Barrel_01','Rejected as a trash-can replacement: convincing metal, but wrong construction and silhouette.')])
    add('Natural boulder',[ph('boulder_01','Scanned exterior; generate sealed interior caps for physical fragments.'),ph('namaqualand_boulder_02','Alternative scanned rock; mobile LOD and texture bake required.')])
    add('Realistic deciduous tree',[ph('jacaranda_tree','Branch hierarchy and leaf geometry need detachable clusters and instanced foliage.'),ph('tree_small_02','Inspect species and leaf silhouette before selection; trunk versus foliage separation.')])
    add('Automobile',[sf('b97884f0730d42a68c1a6a9a9874159d','Authentic exterior scan; fused body needs separate wheels, glazing and panels.'),ph('covered_car','Rejected for gameplay destruction: cover hides panels, windows and wheels. Useful scenery only.')])
    add('Garden shed',[sf('b29c16aae11f4bd99ed6a06a5cdfbbd3','Dense real scan; needs component reconstruction and texture rebaking.'),sf('ca3426b2afbf450b963d014fea791107','Blueprint construction has useful joinery but lacks accepted realistic PBR surfaces.')])
    add('Farm barn',[sf('ad7e09068f894858b8193616dbab2f10','Drone scan; retopology and separate board/roof components needed.'),sf('55b72929dd804e9b8d7be5acaf420225','Scan includes reconstructed roof; raw data public but too large for runtime.')])
    add('Stone tower',[sf('f5e2c1f6bda344c2ba6d8e1ad8d8ac5e','Excellent scan density; reconstruct masonry interiors before fracture.'),sf('5eecb2d6d9084b2c93a0477066a1112a','Millions of triangles; distant scenery candidate after severe optimization.')])
    add('Residential houses',[sf('e6edcb46771b4fd1b068c86359b18a43','Real clapboard structure; needs roof, siding and window components rebuilt for destruction.'),sf('5dffa5e845a64e4b97763b094dd7adb0','Dense exterior scan; inspect holes and glass, rebake to mobile materials.')])
    add('Mailboxes',[sf('132c790ac74c42a0bb1a5fc7e3d43d7e','Mailbox shell, door and post should detach; realistic texture inspection still required.'),sf('e4fc2f46453a40509628ee0a21e9023f','Weathered alternative; check backing and shell thickness.')])
    add('Farm equipment',[sf('e9e844f2f9364044a181ce8f38a83dc3','Modeled tractor with Substance materials; inspect detached wheels and panels. NoAI tag does not prohibit ordinary game use; do not use for generative input.'),sf('2a693f16478f4e1b810755f01ed22264','Dense tractor alternative; substantial reduction and panel separation needed.')])
    add('Grass and vegetation',[ph('grass_medium_01','Alpha foliage; instance clumps, avoid rigid-body simulation per blade.'),ph('grass_medium_02','Alternate clumps for variation; alpha overdraw is the primary mobile risk.')])
    add('Natural ground clutter',[ph('rock_moss_set_01','Individual small rocks useful for instancing; limit debris bodies.'),ph('dead_tree_trunk','Real wood form; fracture large trunk and use pooled light splinters.')])
    return {'researchedAt':'2026-12-06','caveat':'Candidate screening is not acquisition or visual approval. Null measurements are deliberately unknown. Only asset-manifest.json identifies acquired and locally validated files. No non-redistributable asset was downloaded.','librariesSearched':[
      {'library':'Poly Haven','source':'https://polyhaven.com/models','result':'Primary prop/HDR source, CC0; five model acquisitions.'},
      {'library':'ambientCG','source':'https://ambientcg.com/view?id=3DCucumber001','result':'4K photogrammetry cucumber acquired under CC0.'},
      {'library':'Sketchfab','source':'https://sketchfab.com','result':'CC BY candidates independently checked with official public metadata API; official file downloads require sign-in.'},
      {'library':'BlenderKit / Blendkit','source':'https://www.blendkit.com/get-blendkit/c0443ddb-3d76-4863-81a4-33fa4e73b3b5/','result':'Cucumber model candidate found; listing availability is not proof of public redistribution. No download or assumption of license.'},
      {'library':'Fab','source':'https://www.fab.com/eula','result':'Supplied pickle models and scanned slice inspected; no public source redistribution clearance verified, not acquired.'},
      {'library':'OpenGameArt','source':'https://opengameart.org/content/free-scanned-3d-models','result':'ShareTextures CC0 scan collection found; useful alternate scan source. Generic low-poly assets not adopted.'},
      {'library':'ShareTextures','source':'https://www.sharetextures.com/textures/other/cucumber-texture-1','result':'CC0 cucumber surface material found; material alone does not supply hero geometry.'}],
      'requiredObjects':rows}

if __name__=='__main__':
    result=build();(ROOT/'asset-research.json').write_text(json.dumps(result,indent=2)+'\n');print('Researched',len(result['requiredObjects']),'required object classes')
