// The scrolling island: a ring of road chunks that recycle from behind the camera to beyond the
// horizon. Each chunk is dressed for the zone it will be in when it comes back into view.
import * as THREE from 'three';
import * as T from './textures.js';
import * as Mo from './models.js';
import { CHUNK, HALF, SPUR, LAP, RUNWAY, passingWidth, tunnelAt, viaductAt, bypassAt, curvature, BRIDGE } from '../route.js';
import { tunnelBay } from './tunnel.js';
import { makeStreets } from './streets.js';
import { wetRoad } from './weather.js';
import { zoneAt, ZONES } from '../core.js';

// Collapse a chunk's freshly placed props into a few merged meshes (static once placed).
function bakeProps(props, out) {
  for (const m of out.children) m.geometry.dispose();
  out.clear();
  Mo.bakeStatic(props, [], out);
}

export { CHUNK };
// Layer 1 holds ground cover and the distant backdrop: the main camera draws it, the
// rearview mirror (layer 0 only) skips it, which roughly halves the mirror's cost.
export const SCENERY_LAYER = 1;
const COUNT = 7, RING = CHUNK * COUNT, BEHIND = 24;
// Bends tighter than this get chevron boards on the outside edge.
const CHEVRON_CURVE = .0045;
function chevronMaterial(dir) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#16171a'; g.fillRect(0, 0, 128, 96);
  g.fillStyle = '#ffcf2e';
  for (const off of [-26, 14]) {
    g.beginPath();
    const x = 64 + off * dir, w = 22 * dir;
    g.moveTo(x - w, 14); g.lineTo(x + w * .2, 14); g.lineTo(x + w * 1.4, 48); g.lineTo(x + w * .2, 82); g.lineTo(x - w, 82); g.lineTo(x + w * .2, 48);
    g.closePath(); g.fill();
  }
  g.strokeStyle = '#ffcf2e'; g.lineWidth = 5; g.strokeRect(3, 3, 122, 90);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .42, roughness: .5 });
}
// Roadside pieces were laid out against a 3.5 m half-width; OUT carries them to today's edge.
const ROAD_W = HALF * 2, CURB = HALF, OUT = HALF - 3.5;

const SPEC = {
  plaza: { ground: 'concrete', curb: ['#afa696','#9d9589'], grass:['#998648',0], flowers:0, pebbles:0, bushes:0 },
  beach: { ground: 'sand', curb: ['#c6bcaa', '#aca99e'], grass: ['#a9b86a', 320], flowers: 30, pal: ['#ffffff', '#ffd34d'], pebbles: 26, bushes: 4, ocean: 9.5 },
  orchard: { ground: 'grassRich', curb: null, grass: ['#4d9638', 1300], flowers: 220, pal: ['#ffffff', '#ffd34d', '#ff8a1c', '#e8464a'], pebbles: 14, bushes: 14 },
  cliff: { ground: 'grassDry', curb: ['#a29d92', '#86817a'], grass: ['#7f8c50', 600], flowers: 70, pal: ['#ffffff', '#b07cff', '#ffd34d'], pebbles: 50, bushes: 8, ocean: 8 },
  airport: { ground: 'grassShort', curb: ['#f2c230', '#2a2a2e'], grass: ['#7a9862', 450], flowers: 12, pal: ['#ffffff'], pebbles: 8, bushes: 2 },
};

function tuftGeo() {
  const pos = [], col = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + i, r = 0.04 + (i % 3) * 0.03, h = 0.22 + (i % 4) * 0.07, lean = 0.08 + (i % 2) * 0.06;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r, px = -Math.sin(a) * 0.035, pz = Math.cos(a) * 0.035;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + Math.cos(a) * lean, h, bz + Math.sin(a) * lean);
    col.push(0.7, 0.75, 0.65, 0.7, 0.75, 0.65, 1.25, 1.25, 1.05);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function flowerGeo() {
  const parts = [];
  // Low-poly on purpose (~40 tris): there are thousands of these on screen.
  const stem = new THREE.CylinderGeometry(0.012, 0.012, 0.24, 3, 1, true).translate(0, 0.12, 0);
  parts.push([stem, [0.35, 0.55, 0.3]]);
  parts.push([new THREE.IcosahedronGeometry(0.085, 0).scale(1, 0.3, 1).translate(0, 0.25, 0), [1, 1, 1]]);
  parts.push([new THREE.OctahedronGeometry(0.032, 0).translate(0, 0.275, 0), [1.6, 1.2, 0.2]]);
  const geos = parts.map(([g, c]) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  let total = 0; for (const g of geos) total += g.attributes.position.count;
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), C = new Float32Array(total * 3);
  let o = 0;
  for (const g of geos) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return out;
}


export function makeWorld(scene,beacon) {
  // --- per-zone materials ---
  const mats = {};
  const {stone,surface} = T.pavement();
  const shortcutMap=T.bypassTex(stone);
  const shortcutMat=new THREE.MeshStandardMaterial({map:shortcutMap,roughness:.74,
    emissiveMap:shortcutMap,emissive:0xffffff,emissiveIntensity:.36});
  const passingMat=wetRoad(new THREE.MeshStandardMaterial({
    name:'Pavement',map:T.bypassTex(stone,true),roughness:.8,envMapIntensity:.62
  }));
  const deckMap=T.labelTex('DOCK  07','#144b57','#fbf3d7',456,108);
  const deckSign=new THREE.MeshStandardMaterial({map:deckMap,emissiveMap:deckMap,emissive:0xffffff,emissiveIntensity:.7});
  const signs = {};
  const chevrons = { [-1]: chevronMaterial(-1), [1]: chevronMaterial(1) };
  const chevronGeo = new THREE.PlaneGeometry(.92, .69);
  const shopSigns = [['TURBO','#ab3418'],['TIRES','#1b343c'],['OIL  07','#be6514']].map(([word,color])=>{
    const map=T.labelTex(word,color,'#fff3d2',456,144);
    return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.88});
  });
  const streets = makeStreets(chevrons, shopSigns,beacon);
  const destinations = {plaza:'Docklands', beach:'Coast Hwy', orchard:'Orchard', cliff:'Cliffside', airport:'Airfield'};
  for (const z of ZONES) {
    const s = SPEC[z.id];
    const route = ZONES.indexOf(z)+1;
    const rt = T.roadTex(z.id,stone,route*113);
    const map = T.routeSign(destinations[z.id],'0'+route);
    signs[z.id] = new THREE.MeshStandardMaterial({map, emissiveMap:map, emissive:0xffffff, emissiveIntensity:.44});
    const gt = T.groundTex(s.ground, 1 + z.id.length); gt.repeat.set(60 / 6, CHUNK / 6);
    mats[z.id] = {
      road: wetRoad(new THREE.MeshStandardMaterial({
        name:'Pavement', map:rt, roughnessMap:surface, roughness:z.id==='orchard'?1:.8,
        bumpMap:surface, bumpScale:.009, envMapIntensity:.62,
      })),
      ground: new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }),
    };
  }
  for(const id of ['plaza','orchard','cliff']){
    const covered=wetRoad(mats[id].road.clone(),.55);      // dry under the roof, bar what cars carry in
    covered.envMapIntensity=.09;
    covered.emissiveMap=T.pools(id);
    covered.emissive.set(0xffffff);
    covered.emissiveIntensity=.42;
    mats[id].tunnel=covered;
  }
  const roadGeo = new THREE.PlaneGeometry(ROAD_W, CHUNK, 1, 12).rotateX(-Math.PI / 2).translate(0, 0, -CHUNK / 2);
  // Mirror the wear on alternating sections without duplicating the textures.
  const reverseWear = roadGeo.clone();
  const uv = reverseWear.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setX(i,1-uv.getX(i));
  const groundGeo = new THREE.PlaneGeometry(60, CHUNK, 6, 12).rotateX(-Math.PI / 2).translate(0, 0, -CHUNK / 2);
  // A narrower ground strip whose UVs keep the same texel density as the 60-wide one.
  const narrowGeo = (w) => Mo.geo('narrow' + w, () => {
    const g = new THREE.PlaneGeometry(w, CHUNK, 2, 12).rotateX(-Math.PI / 2).translate(0, 0, -CHUNK / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 60);
    return g;
  });
  // The river under the drawbridge: the two chunks that meet there stop halfway, so the ground and
  // the road really are missing between the banks.
  const RIVER = BRIDGE.leaf, bank = (section) => {
    const d = ((section * CHUNK) % LAP + LAP) % LAP;
    return d === BRIDGE.at - CHUNK ? 'near' : d === BRIDGE.at ? 'far' : null;
  };
  const wetAt = (which, z) => which === 'near' ? z < RIVER - CHUNK + .8 : which === 'far' ? z > -RIVER - .8 : false;
  const halved = (g, which) => which ? Mo.geo('half' + which + g.uuid, () => {
    const h = g.clone(), p = h.attributes.position, uv = h.attributes.uv, off = which === 'far' ? 1 : 0;
    for (let i = 0; i < p.count; i++) { p.setZ(i, p.getZ(i) / 2 - off * CHUNK / 2); uv.setY(i, uv.getY(i) / 2 + off / 2); }
    return h;
  }) : g;
  const shoreGeo =new THREE.PlaneGeometry(5, CHUNK, 4, 12).rotateX(-Math.PI / 2).translate(2.5, 0, -CHUNK / 2);
  const sandShore = new THREE.MeshStandardMaterial({ color: '#d9c391', roughness: 0.6, metalness: 0 });
  const cliffMat = Mo.M('#8a8478', { roughness: 0.95 });
  const curbGeo = Mo.rbox(0.34, 0.16, 0.96, 0.05, 2);
  const curbMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });

  const tuftG = tuftGeo(), flowerG = flowerGeo();
  const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  const flowerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const pebbleMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: true });

  // --- ocean, hills, clouds (global, not chunked) ---
  const waterN = T.waterNormal();
  waterN.repeat.set(14, 14);
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(420, 320, 1, 120).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#1f8fae', roughness: 0.12, metalness: 0.1, normalMap: waterN, normalScale: new THREE.Vector2(0.18, 0.18), envMapIntensity: 1.1 }));
  ocean.position.set(218, -0.55, -140); ocean.receiveShadow = true; ocean.layers.set(SCENERY_LAYER); scene.add(ocean);

  const R = T.rng(77);
  const far = new THREE.Group(); scene.add(far);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const h = Mo.makeHill(R, ['#5f9a62', '#6aa06a', '#7aa58a', '#5b8f6e'][i % 4]);
    h.position.set(side * (40 + R() * 110), -6, -170 - R() * 120);
    far.add(h);
  }
  // A distant roofline between the hills, with clustered towers and utility roofs.
  const block = Mo.geo('city-box',()=>new THREE.BoxGeometry());
  const flyover=Mo.makePlane(T.rng(47));
  flyover.name='Runway approach';
  flyover.scale.setScalar(2.45);
  flyover.rotation.set(.09,-Math.PI/2,-.09,'YXZ');
  flyover.visible=false;
  scene.add(flyover);
  let flight=0;
  // A middle row of waterfront offices provides parallax between the shops
  // and skyline. Keep the ground floor at street scale.
  const offices=['#b18678','#748892','#b39e7e'].map(color=>Mo.M(color,{
    ...T.waterfront(),emissive:'#fff3dc',emissiveIntensity:.84
  }));
  for(let i=0;i<43;i++){
    const x=(i-21)*6.2, h=19+R()**2*46, z=-165-R()*52, w=6+R()*10;
    const facade = Mo.M(['#41454a','#4d4846','#40464a','#393f45'][i%4],{emissiveMap:T.windowsTex(),emissive:'#ffffff',emissiveIntensity:1.5});
    far.add(Mo.mk(block,facade,x,h/2-9,z,{s:[w,h,12],cast:false}));
    far.add(Mo.mk(block,facade,x,h-7,z,{s:[w*.6,4,7],cast:false}));
    if(i%3===0)far.add(Mo.mk(block,facade,x,h-3,z,{s:[.36,13,.36],cast:false}));
  }
  Mo.bakeStatic(far);
  far.traverse(o => o.layers.set(SCENERY_LAYER));

  // --- chunks ---
  const chunks = [];
  for (let i = 0; i < COUNT; i++) {
    const group = new THREE.Group(); scene.add(group);
    const road = new THREE.Mesh(roadGeo, mats.plaza.road); road.receiveShadow = true;
    const gl = new THREE.Mesh(groundGeo, mats.plaza.ground); gl.receiveShadow = true; gl.position.x = -(CURB + 30);
    const gr = new THREE.Mesh(groundGeo, mats.plaza.ground); gr.receiveShadow = true; gr.position.x = CURB + 30;
    const shore = new THREE.Mesh(shoreGeo, sandShore); shore.receiveShadow = true; shore.rotation.z = -0.2;
    const cliff = new THREE.Mesh(Mo.geo('cliffFace', () => new THREE.BoxGeometry(1.2, 3, CHUNK, 1, 1, 12).translate(0, -1.5, -CHUNK / 2)), cliffMat);
    cliff.receiveShadow = true; cliff.castShadow = false;
    const curbs = new THREE.InstancedMesh(curbGeo, curbMat, CHUNK * 2); curbs.receiveShadow = true; curbs.castShadow = false;
    curbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CHUNK * 2 * 3), 3);
    const grass = new THREE.InstancedMesh(tuftG, tuftMat, 1400); grass.receiveShadow = true; grass.castShadow = false; grass.frustumCulled = false;
    grass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1400 * 3), 3);
    const flowers = new THREE.InstancedMesh(flowerG, flowerMat, 320); flowers.receiveShadow = true; flowers.castShadow = false; flowers.frustumCulled = false;
    flowers.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(320 * 3), 3);
    const pebbles = new THREE.InstancedMesh(Mo.noisyIco(0.18, 1, 0.3, 3), pebbleMat, 60); pebbles.receiveShadow = true; pebbles.frustumCulled = false;
    pebbles.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(60 * 3), 3);
    const bushes = new THREE.InstancedMesh(Mo.bushGeo(), bushMat, 20); bushes.receiveShadow = true; bushes.castShadow = true; bushes.frustumCulled = false;
    bushes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(20 * 3), 3);
    for (const m of [grass, flowers, pebbles]) m.layers.set(SCENERY_LAYER);
    const props = new THREE.Group(), baked = new THREE.Group();
    group.add(road, gl, gr, shore, cliff, curbs, grass, flowers, pebbles, bushes, props, baked);
    chunks.push({ group, road, gl, gr, shore, cliff, curbs, grass, flowers, pebbles, bushes, props, baked, phase: i * CHUNK, last: null });
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c3 = new THREE.Color();
  // Ground-cover density: slow GPUs thin the grass, flowers and pebbles (see render.js).
  let detail = 1;
  function setDetail(f) { detail = f; for (const ch of chunks) ch.last = null; }
  function setInst(mesh, i, x, y, z, ry, s, sy = s, color, jitter = 0.15, Rr) {
    q.setFromEuler(e.set(0, ry, 0)); sc.set(s, sy, s); m4.compose(v.set(x, y, z), q, sc); mesh.setMatrixAt(i, m4);
    c3.set(color); const f = 1 - jitter + Rr() * jitter * 2; c3.multiplyScalar(f); mesh.setColorAt(i, c3);
  }

  const bounds = new THREE.Box3();
  function dress(ch, zoneId, section) {
    const s = SPEC[zoneId], m = mats[zoneId], R = T.rng(37 + section*101);
    const cut=bypassAt((section+.5)*CHUNK), lane=streets.near(section), river=bank(section);
    const start=((section*CHUNK)%LAP+LAP)%LAP;
    const wide=side=>passingWidth(start+CHUNK/2,side)>0;
    const extra=(side,z)=>side===cut?.side ? (bypassAt(start-z)?.width||0) : passingWidth(start-z,side);
    ch.zoneId = zoneId;
    ch.road.name = 'Road_'+zoneId;
    ch.road.geometry = halved(section%2 ? reverseWear : roadGeo, river);
    ch.gl.geometry = halved(groundGeo, river); ch.shore.geometry = halved(shoreGeo, river);
    ch.road.material = m.road; ch.gl.material = m.ground; ch.gr.material = m.ground;
    const oceanEdge = s.ocean ? CURB + s.ocean : null;
    if (oceanEdge) { ch.gr.geometry = halved(narrowGeo(s.ocean), river); ch.gr.position.x = CURB + s.ocean / 2; } else { ch.gr.geometry = halved(groundGeo, river); ch.gr.position.x = CURB + 30; }
    ch.shore.visible = zoneId === 'beach'; ch.shore.position.x = oceanEdge || 0;
    ch.cliff.visible = zoneId === 'cliff'; ch.cliff.position.x = (oceanEdge || 0) + 0.6;

    // curbs
    if (s.curb) {
      ch.curbs.visible = true;
      for (let i = 0; i < CHUNK; i++) for (const side of [0, 1]) {
        const k = i * 2 + side, gone = wetAt(river, -(i + .5)) || lane && lane.side === (side ? 1 : -1) && lane.open(-(i + .5));
        setInst(ch.curbs, k, (side?1:-1)*(CURB+extra(side?1:-1,-i-.5)), gone ? -1 : 0.08, -(i + 0.5), 0, 1, 1, s.curb[i % 2], 0.04, R);
      }
      ch.curbs.instanceMatrix.needsUpdate = true; ch.curbs.instanceColor.needsUpdate = true;
    } else ch.curbs.visible = false;

    const xRange = (side) => side < 0 ? [-(CURB + 0.5), -34] : [CURB + 0.5, oceanEdge ? oceanEdge - 0.4 : 34];
    const scatter = (mesh, n, cb) => {
      let k = 0;
      for (let i = 0; i < n; i++) {
        const side = R() < 0.5 ? -1 : 1; const [a, b] = xRange(side);
        const t = Math.pow(R(), 1.6); const x = a + (b - a) * t; const z = -R() * CHUNK;
        if (lane?.inside(x, z, .6) || wetAt(river, z)) continue;
        cb(k++, x+Math.sign(x)*extra(Math.sign(x),z), z);
      }
      mesh.count = k; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    scatter(ch.grass, Math.round(s.grass[1] * detail), (i, x, z) => setInst(ch.grass, i, x, 0, z, R() * 6.3, 0.8 + R() * 0.9, 0.7 + R() * 1.0, s.grass[0], 0.2, R));
    scatter(ch.flowers, Math.round(s.flowers * detail), (i, x, z) => setInst(ch.flowers, i, x, 0, z, R() * 6.3, 0.9 + R() * 0.6, 0.8 + R() * 0.6, s.pal[Math.floor(R() * s.pal.length)], 0.05, R));
    scatter(ch.pebbles, Math.round(s.pebbles * detail), (i, x, z) => setInst(ch.pebbles, i, x, 0.02, z, R() * 6.3, 0.5 + R() * 1.4, 0.4 + R() * 0.6, zoneId === 'beach' ? '#d8cbb0' : '#8f897c', 0.15, R));
    scatter(ch.bushes, s.bushes, (i, x, z) => { const sz = 0.6 + R() * 0.9; setInst(ch.bushes, i, Math.sign(x) * Math.max(Math.abs(x), CURB + 1.4), 0.2 * sz, z, R() * 6.3, sz, sz * 0.8, zoneId === 'cliff' ? '#6f9a45' : '#4f9e44', 0.2, R); });

    // props
    while (ch.props.children.length) ch.props.remove(ch.props.children[0]);
    const place = (obj, x, z, faceRoad = false) => {
      obj.position.set(x, oceanEdge && x > oceanEdge ? -.66 : 0, z);
      if (faceRoad) obj.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; else obj.rotation.y = R() * Math.PI * 2;
      ch.props.add(obj);
    };
    const near = (side) => side * (CURB + 1.2 + R() * 1.2);

    const put = (obj,x,z,yaw=0)=>{
      obj.position.set(x,0,z); obj.rotation.y=yaw; ch.props.add(obj);
    };
    const box = (material,x,y,z,w,h,d,cast=true) =>
      ch.props.add(Mo.mk(block,material,x,y,z,{s:[w,h,d],cast}));
    const steel=Mo.M('#465057'), cement=Mo.M('#999286'), yellow=Mo.M('#e6a031');
    // Freight cross streets and a transverse runway. Keep the side roads
    // closed to traffic while making a clear sightline across the course.
    if(start===264||start===480||start+CHUNK/2===RUNWAY){
      const runway=zoneId==='airport',paint=Mo.M('#f7ebce');
      ch.curbs.visible=false;
      ch.grass.count=ch.flowers.count=ch.bushes.count=ch.pebbles.count=0;
      for(const side of [-1,1]){
        box(Mo.M('#494b50'),side*(HALF+25),.005,-12,50,.035,runway?20:13,false);
        for(const dz of [-1,1]){
          box(paint,side*(HALF+25),.035,-12+dz*(runway?9:6),50,.02,.14,false);
          const x=side*(HALF+.92),z=-12+dz*(runway?10:7);
          if(runway){
            for(let k=0;k<7;k++)box(Mo.glow('#7ad8ff',3),x+side*5*k,.15,z,.32,.28,.32,false);
          }else{
            box(steel,x,2.7,z,.23,5.4,.23);
            box(steel,x-side*1.6,5.4,z,3.4,.2,.2);
            box(steel,x-side*3,4.94,z,.56,1.22,.46);
            box(Mo.glow('#78ffd5',3),x-side*3,4.59,z+.25,.32,.32,.06,false);
          }
        }
        for(let k=0;k<8;k++){
          box(yellow,side*(HALF+6),.062,-17.25+k*1.5,.24,.05,.8,false);
          if(!runway)box(paint,side*(.4+.73*k),.029,-4,.42,.018,1.92,false);
        }
        if(!runway)box(cement,side*(HALF+6),.39,-12,.5,.74,12);
      }
      bakeProps(ch.props,ch.baked);
      return;
    }
    if(zoneId==='plaza'||zoneId==='beach'){
      const blocks=T.rng(430+start);
      for(const side of [-1,1]){
        if((zoneId==='beach'&&side>0)||blocks()<.09)continue;
        const x=side*(lane?.side===side?45:zoneId==='beach'?21:27);
        const h=(zoneId==='beach'?18:30)+Math.floor(blocks()*10)*3;
        const facade=offices[Math.floor(blocks()*3)];
        const tower=Mo.geo('waterfront-'+h,()=>{
          const g=new THREE.BoxGeometry(),uv=g.attributes.uv;
          for(let i=0;i<uv.count;i++)uv.setY(i,uv.getY(i)*h/18);
          return g;
        });
        ch.props.add(Mo.mk(tower,facade,x,h/2,-12,{s:[13,h,20],cast:false}));
        box(steel,x,h,-12,13.6,.6,20.6,false);
        box(cement,x,h+1.2,-13,6,2.4,8,false);
        for(let y=6;y<h-2;y+=6)box(steel,x,y,-12,13.35,.22,20.35,false);
        for(const z of [-2,-7,-17,-22])box(cement,x-side*6.5,h/2,z,.48,h,.42,false);
      }
    }
    const tunnel=tunnelAt((section+.5)*CHUNK);
    if(tunnel){
      ch.road.material=m.tunnel;
      ch.grass.count=ch.flowers.count=ch.bushes.count=ch.pebbles.count=0;
      const entry=!tunnelAt(section*CHUNK-1);
      const exit=!tunnelAt((section+1)*CHUNK+1);
      if(zoneId==='orchard'){
        const oak=Mo.M('#82402a'),trim=Mo.M('#e3bb82');
        for(const side of [-1,1]){
          const x=side*(HALF+.48);
          box(oak,x,.6,-12,.36,1.2,24);
          box(oak,x,4.95,-12,.45,.8,24);
          const roof=Mo.mk(block,Mo.M('#474f48'),side*3.66,6.23,-12,{s:[7.8,.28,24],r:[0,0,-side*.29]});
          ch.props.add(roof);
          for(let i=0;i<6;i++){
            const z=-2-i*4;
            box(trim,x,2.7,z+1.92,.32,5.4,.3);
            ch.props.add(Mo.mk(block,oak,x,2.85,z,{s:[.26,.3,5.2],r:[i%2?.75:-.75,0,0]}));
          }
        }
        for(const z of [-.3,-8,-16,-23.7]){
          box(trim,0,5.1,z,14,.44,.3);
          box(Mo.glow('#ffd87e',3),0,4.82,z,1.4,.15,.27,false);
        }
      }else tunnelBay(ch.props,zoneId,entry,exit);
      bakeProps(ch.props,ch.baked);
      return;
    }
    function ribbon(side,material){
      const lane=Mo.geo('shoulder-'+side+'-'+start,()=>{
        const geo=new THREE.PlaneGeometry(1,CHUNK,1,12).rotateX(-Math.PI/2).translate(0,.012,-CHUNK/2);
        const {position,uv}=geo.attributes;
        for(let i=0;i<position.count;i++){
          const width=extra(side,position.getZ(i));
          const outer=position.getX(i)*side>0;
          // Cover the painted shoulder line where the passing lane opens.
          const inset=material===passingMat ? Math.min(.58,width) : 0;
          position.setX(i,side*(CURB+(outer?width:-inset)));
          uv.setX(i,outer?1:1-width/SPUR);
        }
        return geo;
      });
      ch.props.add(Mo.mk(lane,material,0,0,0,{cast:false}));
    }
    if(cut){
      const side=cut.side;
      ribbon(side,shortcutMat);
      const mint=Mo.glow('#35ffab',2.2);
      for(let z=-1.5;z>-CHUNK;z-=3){
        const x=side*(3.96+OUT+extra(side,z));
        box(steel,x,.43,z,.145,.86,.145);
        box(mint,x,.79,z,.177,.2,.177,false);
      }
      if(cut.local===CHUNK*1.5){
        const x=side*(5.125+OUT);
        // Cantilever the gate so a late change of lane never crosses a post.
        box(steel,x+side*1.8,2,-12,.12,4,.18);
        box(mint,x+side*1.8,2,-11.9,.074,3.64,.05,false);
        box(steel,x,4.06,-12,3.87,.29,.28);
        box(mint,x,4.02,-11.84,3.68,.081,.04,false);
      }
    }
    const crossing = !cut && !wide(-1) && !lane && section%4===1;
    if(crossing) {
      const bridge = (zoneId==='plaza'||zoneId==='cliff') && Mo.district('Crossing');
      if(bridge) put(bridge,0,-12);
      else {
        for(const sx of [-1,1])box(steel,sx*(4.16+OUT),2.59,-12,.16,5.18,.18);
        box(steel,0,5.12,-12,8.66+OUT*2,.21,.24);
        box(steel,0,4.54,-12,8.66+OUT*2,.14,.24);
      }
      const panel=Mo.geo('route-panel',()=>new THREE.PlaneGeometry(5.2,1.08));
      ch.props.add(Mo.mk(panel,signs[zoneId],0,bridge?5.48:4.93,
                         bridge?-10.12:-11.85,{cast:false}));
    }
    for(const side of [-1,1]) {
      if(side===cut?.side)continue;
      if(zoneId!=='orchard' && zoneId!=='airport'){
        const pole=Mo.district('LightPole');
        const z=side<0?-3:-19;
        if(pole) {
          put(pole,side*(4.01+OUT),z,side<0?0:Math.PI);
          box(Mo.glow('#ffe19e',3),side*(2.24+OUT),6.22,z,.72,.063,.29,false);
        }
      }
      if(zoneId!=='airport'){
        for(let z=-2;z>-CHUNK;z-=6){
          box(steel,side*(3.79+OUT),.385,z,.11,.77,.13,false);
          box(yellow,side*(3.79+OUT),.66,z+.01,.12,.165,.145,false);
        }
      }
    }
    // Chevron boards on the outside of tight bends point the way and whip past at speed.
    const bend = curvature((section + .5) * CHUNK);
    if (Math.abs(bend) > CHEVRON_CURVE) {
      const side = -Math.sign(bend);
      if (side !== cut?.side) {
        const x = side * (4.72 + OUT);
        for (let z = -5; z > -CHUNK; z -= 6) {
          box(steel, x, .62, z, .08, 1.24, .08, false);
          ch.props.add(Mo.mk(chevronGeo, chevrons[-side], x, 1.42, z + .05, { cast: false }));
        }
      }
    }
    if (zoneId === 'plaza') {
      for(const side of [-1,1]){
        // Set the near pavement above the ground but below the curb edge.
        const offset=OUT+(side===cut?.side?SPUR:0);
        box(cement,side*(5.5+offset),.044,-12,3.76,.09,23.99,false);
        for(let k=0;k<2;k++){
          const z=-6-12*k, bay=section*2+k, x=side*(11.7+offset+R()*1.7);
          // Alternate enclosed blocks with open goods yards to let the low sun through.
          if(!crossing && (bay+side+10)%5<2){
            box(steel,side*(16+OUT),1.04,z,.24,2.08,11.6);
            for(let n=0;n<2;n++){
              const tx=side*(9.5+offset+n*3), tz=z+(n?1.85:-1.5);
              const paint=Mo.M(['#894535','#39616b','#b57a34'][(bay+n+10)%3]);
              box(paint,tx,1.23,tz,2.42,2.46,6);
              for(let l=-2.8;l<3;l+=.4)box(paint,tx-side*1.22,1.22,tz+l,.09,2.32,.14);
              for(const dx of [-.86,-.39,.39,.86])box(cement,tx+dx,1.22,tz+3.03,.05,2.32,.06);
            }
            continue;
          }
          const name=['Mill','Foundry','Depot'][Math.floor(R()*3)];
          const shop=Mo.district(name);
          if(shop){
            shop.scale.y=1.18+R()*.43;
            put(shop,x,z,-side*Math.PI/2);
            if((bay+side+10)%3===0){
              const sx=x-side*4.9;
              box(steel,sx,5.04,z,2.86,1.18,.24);
              box(steel,sx,5.78,z,3.28,.12,.12);
              const board=Mo.geo('shop-panel',()=>new THREE.PlaneGeometry(2.77,1.05));
              ch.props.add(Mo.mk(board,shopSigns[(section+9)%3],sx,5.04,z+.13,{cast:false}));
            }
          } else place(Mo.makeHouse(R),side*(10+offset),z,true);
        }
        for(let k=0;k<3;k++){
          const z=-4-8*k;
          if(crossing && k===1)continue;
          const x=side*(6.27+offset);
          if(R()<.45){
            box(steel,x,.63,z,1.28,1.19,2.17);
            box(Mo.M('#30393a'),x,1.25,z,1.39,.15,2.22);
            for(const dz of [-.76,0,.76]) box(Mo.M("#818582"),x-side*.65,.63,z+dz,.046,1.04,.064);
          } else {
            box(cement,x,.3,z,.67,.61,2.87);
            for(let n=-2;n<=2;n++)box(yellow,x-side*.344,.36,z+n*.53,.027,.28,.24,false);
          }
        }
      }
    } else if (zoneId === 'beach') {
      put(Mo.makeGuardRail(CHUNK),4.38+OUT,0);
      for (let z = -2; z > -CHUNK; z -= 5 + R() * 4) { const side = R() < 0.5 ? -1 : 1; const f = [Mo.makeUmbrella, Mo.makeBeachChair, Mo.makeSurfboard, Mo.makeRock][Math.floor(R() * 4)]; place(f(R), side < 0 ? near(-1) : CURB + 1.5 + R() * (s.ocean - 3), z, true); }
      for (let k = 0; k < 4; k++) place(Mo.makePalm(R), -(7 + OUT + R() * 18), -R() * CHUNK);
      for (let k = 0; k < 2; k++) place(Mo.makePalm(R), CURB + 3 + R() * (s.ocean - 4), -R() * CHUNK);
      for (let k = 0; k < 2; k++) place(Mo.makeRock(R, '#7d776c'), oceanEdge + 4 + R() * 30, -R() * CHUNK);
    } else if (zoneId === 'orchard') {
      for (const side of [-1, 1]) {
        const offset=side===cut?.side?SPUR:0;
        const f = Mo.makeFenceRun(CHUNK); f.position.set(side * (CURB + offset + 1.0), 0, 0); ch.props.add(f);
        for (let z = -3; z > -CHUNK; z -= 7) for (let row = 0; row < 3; row++) place(Mo.makeFruitTree(R), side * (7.5 + OUT + offset + row * 5 + R()), z - R() * 2);
        if (R() < 0.5) place(Mo.makeHayBale(R), side * (CURB + offset + 2.2), -R() * CHUNK);
      }
      if (R() < 0.58) {
        const barn=Mo.makeBarn();barn.scale.multiplyScalar(1.33);
        place(barn,(R()<.5?-1:1)*(20+OUT),-CHUNK/2,true);
      }
    } else if (zoneId === 'cliff') {
      for(let k=0;k<4;k++){
        const crag=Mo.makeRock(R,'#827462');
        crag.scale.set(4.8,11+R()*12,5.8);
        place(crag,-14-OUT-R()*3,-3-k*6,true);
      }
      const gr = Mo.makeGuardRail(CHUNK); gr.position.set(CURB + 0.9, 0, 0); ch.props.add(gr);
      for (let z = -1; z > -CHUNK; z -= 5 + R() * 4) place(Mo.makeRock(R), -(CURB + 2 + R() * 3), z);
      for (let k = 0; k < 5; k++) place(Mo.makePine(R), -(8 + OUT + R() * 20), -R() * CHUNK);
      for (let k = 0; k < 3; k++) place(Mo.makeRock(R, '#6f695e'), oceanEdge + 3 + R() * 26, -R() * CHUNK);
      if (R() < 0.3) place(Mo.makeLighthouse(), oceanEdge + 16 + R() * 10, -CHUNK / 2);
      else if (R() < 0.4) place(Mo.makeMuseum(), -15 - OUT, -CHUNK / 2, true);
    } else if (zoneId === 'airport') {
      for (let z = -1; z > -CHUNK; z -= 3) for (const side of [-1, 1]) { const l = Mo.makeRunwayLight(side < 0 ? '#5aa0ff' : '#ffd23a'); l.position.set(side * (CURB + (side===cut?.side?extra(side,z):0) + 0.8), 0, z); ch.props.add(l); }
      const side=cut ? -cut.side : (section%2?1:-1);
      box(steel,side*(6+OUT),4.5,-6,.17,9,.17);
      box(steel,side*(6+OUT),9,-6,2.2,1.05,.22);
      for(const dx of [-.75,-.25,.25,.75])
        box(Mo.glow('#fff0c4',2.6),side*(6+OUT)+dx,9,-5.86,.39,.87,.1,false);
      const r = R();
      if (r < 0.35) place(Mo.makeHangar(), -16 - OUT, -CHUNK / 2, true);
      else if (r < 0.55) place(Mo.makeTower(), 14 + OUT, -CHUNK / 2);
      else if (r < 0.8) place(Mo.makePlane(R), (R() < 0.5 ? -1 : 1) * (11 + OUT), -CHUNK / 2);
      if (R() < 0.5) place(Mo.makeWindsock(), (R() < 0.5 ? -1 : 1) * (CURB + 3), -R() * CHUNK);
    }
    // Long buildings and fences need full clearance even on a taper.
    if(wide(-1)){
      for(const obj of ch.props.children){
        const side=Math.sign(obj.position.x);
        if(side && wide(side))obj.position.x+=side*SPUR;
      }
      for(const side of [-1,1])if(wide(side)){
        ribbon(side,passingMat);
        for(let z=-2;z>-CHUNK;z-=4){
          const x=side*(CURB+extra(side,z)+.22);
          box(steel,x,.35,z,.1,.7,.12,false);
          box(Mo.glow('#ffb541',1.6),x,.69,z,.14,.16,.15,false);
        }
      }
    }
    // Cantilevered freight deck. Only the outside edge has pillars so a
    // driver can dive under cover or pull back out anywhere along the lane.
    if(start>=48 && start<120){
      const x=-CURB-SPUR-.42;
      box(cement,x+.4,5,-12,8,.52,24);
      box(steel,-CURB+.37,4.72,-12,.26,.58,24);
      for(const z of [-3,-9,-15,-21]){
        box(cement,x,2.4,z,.65,4.8,.72);
        box(yellow,x,1,z,.7,.72,.76);
        box(steel,x+1.9,4.6,z,4.3,.32,.3);
        box(Mo.glow('#a8faff',3),x+2,4.41,z,2.6,.07,.18,false);
        box(steel,-CURB+.37,5.7,z,.09,1,.09);
      }
      for(const y of [5.58,6.08])box(steel,-CURB+.37,y,-12,.1,.1,24);
      if(start===48)ch.props.add(Mo.mk(Mo.geo('dock-panel',()=>new THREE.PlaneGeometry(3.8,.9)),deckSign,x+2,4.91,.04,{cast:false}));
    }
    // Assemble after shoulder widening. The whole span bridges both lanes
    // and any passing taper, with no supports in the playable corridor.
    if(viaductAt(start+12)){
      const girder=Mo.M(zoneId==='plaza'?'#713c2e':'#305761');
      const lamps=Mo.glow('#ffe1a5',3);
      const pier=HALF+1.35+(wide(-1)?SPUR:0);
      box(cement,0,6.36,-12,36,.65,8);
      for(const side of [-1,1]){
        const x=side*pier,z=-12+side*3.8;
        box(cement,x,3,-12,.85,6,5.6);
        box(steel,x,5.66,-12,2.3,.75,6.6);
        box(yellow,x,1,-12,.94,.45,5.8);
        box(girder,0,6.1,z,36,1,.46);
        for(const y of [5.6,6.65,8.65])box(steel,0,y,z,36,.15,.62);
        for(let i=-6;i<6;i++){
          const brace=Mo.mk(block,girder,3*i+1.5,7.65,z,{s:[.2,3.55,.24]});
          brace.rotation.z=(i%2?1:-1)*.98;
          ch.props.add(brace);
        }
        for(const dx of [-4,0,4])box(lamps,dx,5.95,-12+side*2,2.4,.14,.27,false);
      }
      for(let x=-6;x<=6;x+=3)box(steel,x,5.86,-12,.22,.36,7.5);
    }
    if (lane) { lane.clear(ch.props); lane.dress(ch.props, R); }
    // nothing left standing in the river or in the way of the bridge towers
    if (river) for (const prop of [...ch.props.children]) {
      const b = bounds.setFromObject(prop), edge = 3.6;
      const [a, c] = river === 'near' ? [-CHUNK, RIVER - CHUNK + edge] : [-RIVER - edge, 0];
      if (b.min.z - ch.group.position.z < c && b.max.z - ch.group.position.z > a) ch.props.remove(prop);
    }
    bakeProps(ch.props, ch.baked);
  }

  function update(distance, dt) {
    const runway=RUNWAY-((distance%LAP+LAP)%LAP);
    if(runway>130||runway< -24)flight=0;
    else flight+=dt;
    flyover.visible=runway<=130&&runway>=-24&&flight<4.8;
    if(flyover.visible)flyover.position.set(-74+flight*37,6+flight*1.55,-runway);
    for (const ch of chunks) {
      const local = ((ch.phase - distance) % RING + RING) % RING;
      const gameZ = local - BEHIND - CHUNK; // nearest chunk always starts at or behind -BEHIND
      ch.group.position.z = -gameZ;
      // Key by absolute section so resets and jumps cannot leave stale geometry.
      const section = Math.round((distance+gameZ)/CHUNK);
      if (section !== ch.last) {
        dress(ch,zoneAt((section+.5)*CHUNK).id,section);
        ch.last = section;
      }
    }
    waterN.offset.x += dt * 0.012; waterN.offset.y += dt * 0.02;
  }

  // one dressed sample of every zone, for shader warm-up
  function warmupGroup() {
    const g = new THREE.Group(); const R = T.rng(5);
    g.add(new THREE.Mesh(roadGeo,mats.plaza.tunnel));
    g.add(streets.warmup());
    g.add(Mo.mk(Mo.geo('route-panel',()=>new THREE.PlaneGeometry(5.2,1.08)),signs.plaza));
    for (const f of [Mo.makeLamp, Mo.makePlanter, Mo.makeCafe, Mo.makeBench, Mo.makeHouse, Mo.makeBlossomTree, Mo.makeRoundTree, Mo.makeFruitTree,
      Mo.makeUmbrella, Mo.makeBeachChair, Mo.makeSurfboard, Mo.makeRock, Mo.makePalm, Mo.makeHayBale, Mo.makePine, Mo.makeHangar, Mo.makeTower, Mo.makePlane,
      Mo.makeWindsock, Mo.makeLighthouse, Mo.makeMuseum, Mo.makeBarn]) g.add(f(R));
    g.add(Mo.makeFenceRun(4), Mo.makeGuardRail(4), Mo.makeRunwayLight('#ffd23a'), Mo.mk(chevronGeo, chevrons[1], 0, 1, 0));
    for (const z of ZONES) { const a = new THREE.Mesh(roadGeo, mats[z.id].road), b = new THREE.Mesh(groundGeo, mats[z.id].ground); g.add(a, b); }
    g.traverse((o) => { o.frustumCulled = false; });
    g.position.z = -10;
    return g;
  }

  // Hide everything lying flat on the ground, for drawing the reflection that shows through it.
  function setGround(on) {
    for (const ch of chunks) {
      ch.road.visible = ch.gl.visible = ch.gr.visible = on;
      for (const m of ch.baked.children) if (m.material.name === 'Pavement' || m.material === shortcutMat) m.visible = on;
    }
    ocean.visible = on;
  }
  // every road surface, including zones that are not in view yet
  const roads = [passingMat, ...Object.values(mats).flatMap((m) => m.tunnel ? [m.road, m.tunnel] : [m.road])];
  return { update, warmupGroup, ocean, setDetail, setGround, roads };
}
