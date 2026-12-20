// The scrolling island: a ring of road chunks that recycle from behind the camera to beyond the
// horizon. Each chunk is dressed for the zone it will be in when it comes back into view.
import * as THREE from 'three';
import * as T from './textures.js';
import * as Mo from './models.js';
import { zoneAt, ZONES } from '../core.js';

// Collapse a chunk's freshly placed props into a few merged meshes (static once placed).
function bakeProps(props, out) {
  for (const m of out.children) m.geometry.dispose();
  out.clear();
  Mo.bakeStatic(props, [], out);
}

export const CHUNK = 24;
const COUNT = 7, RING = CHUNK * COUNT, BEHIND = 20;
const ROAD_W = 7, CURB = 3.5;

const SPEC = {
  plaza: { road: 'cobble', ground: 'grass', curb: ['#e6e0d2', '#c4bdac'], grass: ['#5e9c45', 1000], flowers: 300, pal: ['#ffffff', '#ffd34d', '#ff7aa8', '#e8464a', '#b07cff'], pebbles: 10, bushes: 10 },
  beach: { road: 'asphaltLight', ground: 'sand', curb: ['#ffffff', '#3f8fd6'], grass: ['#a9b86a', 320], flowers: 30, pal: ['#ffffff', '#ffd34d'], pebbles: 26, bushes: 4, ocean: 9.5 },
  orchard: { road: 'dirt', ground: 'grassRich', curb: null, grass: ['#4d9638', 1300], flowers: 220, pal: ['#ffffff', '#ffd34d', '#ff8a1c', '#e8464a'], pebbles: 14, bushes: 14 },
  cliff: { road: 'asphalt', ground: 'grassDry', curb: ['#a29d92', '#86817a'], grass: ['#7f8c50', 600], flowers: 70, pal: ['#ffffff', '#b07cff', '#ffd34d'], pebbles: 50, bushes: 8, ocean: 8 },
  airport: { road: 'runway', ground: 'grassShort', curb: ['#f2c230', '#2a2a2e'], grass: ['#7a9862', 450], flowers: 12, pal: ['#ffffff'], pebbles: 8, bushes: 2 },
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

export function makeWorld(scene) {
  // --- per-zone materials ---
  const mats = {};
  for (const z of ZONES) {
    const s = SPEC[z.id];
    const rt = T.roadTex(s.road, 3 + z.id.length); rt.repeat.set(1, CHUNK / 8);
    const gt = T.groundTex(s.ground, 1 + z.id.length); gt.repeat.set(60 / 6, CHUNK / 6);
    mats[z.id] = {
      road: new THREE.MeshStandardMaterial({ map: rt, roughness: s.road === 'cobble' ? 0.75 : 0.92 }),
      ground: new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }),
    };
  }
  const roadGeo = new THREE.PlaneGeometry(ROAD_W, CHUNK, 1, 12).rotateX(-Math.PI / 2).translate(0, 0, -CHUNK / 2);
  const groundGeo = new THREE.PlaneGeometry(60, CHUNK, 6, 12).rotateX(-Math.PI / 2).translate(0, 0, -CHUNK / 2);
  // A narrower ground strip whose UVs keep the same texel density as the 60-wide one.
  const narrowGeo = (w) => Mo.geo('narrow' + w, () => {
    const g = new THREE.PlaneGeometry(w, CHUNK, 2, 12).rotateX(-Math.PI / 2).translate(0, 0, -CHUNK / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 60);
    return g;
  });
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
  ocean.position.set(218, -0.55, -140); ocean.receiveShadow = true; scene.add(ocean);

  const R = T.rng(77);
  const far = new THREE.Group(); scene.add(far);
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const h = Mo.makeHill(R, ['#5f9a62', '#6aa06a', '#7aa58a', '#5b8f6e'][i % 4]);
    h.position.set(side * (40 + R() * 110), -6, -170 - R() * 120);
    far.add(h);
  }
  Mo.bakeStatic(far);
  const clouds = new THREE.Group(); scene.add(clouds);
  for (let i = 0; i < 12; i++) {
    const c = Mo.makeCloud(R); c.position.set((R() - 0.5) * 320, 38 + R() * 26, -150 - R() * 140);
    clouds.add(c);
  }
  Mo.bakeStatic(clouds);
  for (const m of clouds.children) m.receiveShadow = false;
  let cloudT = 0;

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
    const props = new THREE.Group(), baked = new THREE.Group();
    group.add(road, gl, gr, shore, cliff, curbs, grass, flowers, pebbles, bushes, props, baked);
    chunks.push({ group, road, gl, gr, shore, cliff, curbs, grass, flowers, pebbles, bushes, props, baked, phase: i * CHUNK, last: null, seed: i * 101 + 7 });
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c3 = new THREE.Color();
  function setInst(mesh, i, x, y, z, ry, s, sy = s, color, jitter = 0.15, Rr) {
    q.setFromEuler(e.set(0, ry, 0)); sc.set(s, sy, s); m4.compose(v.set(x, y, z), q, sc); mesh.setMatrixAt(i, m4);
    c3.set(color); const f = 1 - jitter + Rr() * jitter * 2; c3.multiplyScalar(f); mesh.setColorAt(i, c3);
  }

  function dress(ch, zoneId, gameDist) {
    const s = SPEC[zoneId], m = mats[zoneId], R = T.rng(ch.seed + Math.floor(gameDist));
    ch.zoneId = zoneId;
    ch.road.material = m.road; ch.gl.material = m.ground; ch.gr.material = m.ground;
    const oceanEdge = s.ocean ? CURB + s.ocean : null;
    if (oceanEdge) { ch.gr.geometry = narrowGeo(s.ocean); ch.gr.position.x = CURB + s.ocean / 2; } else { ch.gr.geometry = groundGeo; ch.gr.position.x = CURB + 30; }
    ch.shore.visible = zoneId === 'beach'; ch.shore.position.x = oceanEdge || 0;
    ch.cliff.visible = zoneId === 'cliff'; ch.cliff.position.x = (oceanEdge || 0) + 0.6;

    // curbs
    if (s.curb) {
      ch.curbs.visible = true;
      for (let i = 0; i < CHUNK; i++) for (const side of [0, 1]) {
        const k = i * 2 + side; setInst(ch.curbs, k, side ? CURB : -CURB, 0.08, -(i + 0.5), 0, 1, 1, s.curb[i % 2], 0.04, R);
      }
      ch.curbs.instanceMatrix.needsUpdate = true; ch.curbs.instanceColor.needsUpdate = true;
    } else ch.curbs.visible = false;

    const xRange = (side) => side < 0 ? [-(CURB + 0.5), -34] : [CURB + 0.5, oceanEdge ? oceanEdge - 0.4 : 34];
    const scatter = (mesh, n, cb) => {
      let k = 0;
      for (let i = 0; i < n; i++) {
        const side = R() < 0.5 ? -1 : 1; const [a, b] = xRange(side);
        const t = Math.pow(R(), 1.6); const x = a + (b - a) * t; const z = -R() * CHUNK;
        cb(k++, x, z);
      }
      mesh.count = k; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    scatter(ch.grass, s.grass[1], (i, x, z) => setInst(ch.grass, i, x, 0, z, R() * 6.3, 0.8 + R() * 0.9, 0.7 + R() * 1.0, s.grass[0], 0.2, R));
    scatter(ch.flowers, s.flowers, (i, x, z) => setInst(ch.flowers, i, x, 0, z, R() * 6.3, 0.9 + R() * 0.6, 0.8 + R() * 0.6, s.pal[Math.floor(R() * s.pal.length)], 0.05, R));
    scatter(ch.pebbles, s.pebbles, (i, x, z) => setInst(ch.pebbles, i, x, 0.02, z, R() * 6.3, 0.5 + R() * 1.4, 0.4 + R() * 0.6, zoneId === 'beach' ? '#d8cbb0' : '#8f897c', 0.15, R));
    scatter(ch.bushes, s.bushes, (i, x, z) => { const sz = 0.6 + R() * 0.9; setInst(ch.bushes, i, Math.sign(x) * Math.max(Math.abs(x), CURB + 1.4), 0.2 * sz, z, R() * 6.3, sz, sz * 0.8, zoneId === 'cliff' ? '#6f9a45' : '#4f9e44', 0.2, R); });

    // props
    while (ch.props.children.length) ch.props.remove(ch.props.children[0]);
    const place = (obj, x, z, faceRoad = false) => {
      obj.position.set(x, 0, z);
      if (faceRoad) obj.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; else obj.rotation.y = R() * Math.PI * 2;
      ch.props.add(obj);
    };
    const near = (side) => side * (CURB + 1.2 + R() * 1.2);
    if (zoneId === 'plaza') {
      for (let z = -2; z > -CHUNK; z -= 6 + R() * 3) { const side = R() < 0.5 ? -1 : 1; const f = [Mo.makeLamp, Mo.makePlanter, Mo.makeCafe, Mo.makeBench][Math.floor(R() * 4)]; place(f(R), near(side), z, true); }
      for (const side of [-1, 1]) {
        for (let z = -4 - R() * 4; z > -CHUNK + 2; z -= 9 + R() * 4) place(Mo.makeHouse(R), side * (9 + R() * 3), z, true);
        for (let k = 0; k < 2; k++) place(R() < 0.6 ? Mo.makeBlossomTree(R) : Mo.makeRoundTree(R), side * (15 + R() * 14), -R() * CHUNK);
      }
    } else if (zoneId === 'beach') {
      for (let z = -2; z > -CHUNK; z -= 5 + R() * 4) { const side = R() < 0.5 ? -1 : 1; const f = [Mo.makeUmbrella, Mo.makeBeachChair, Mo.makeSurfboard, Mo.makeRock][Math.floor(R() * 4)]; place(f(R), side < 0 ? near(-1) : CURB + 1.5 + R() * (s.ocean - 3), z, true); }
      for (let k = 0; k < 4; k++) place(Mo.makePalm(R), -(7 + R() * 18), -R() * CHUNK);
      for (let k = 0; k < 2; k++) place(Mo.makePalm(R), CURB + 3 + R() * (s.ocean - 4), -R() * CHUNK);
      for (let k = 0; k < 2; k++) place(Mo.makeRock(R, '#7d776c'), oceanEdge + 4 + R() * 30, -R() * CHUNK);
    } else if (zoneId === 'orchard') {
      for (const side of [-1, 1]) {
        const f = Mo.makeFenceRun(CHUNK); f.position.set(side * (CURB + 1.0), 0, 0); ch.props.add(f);
        for (let z = -3; z > -CHUNK; z -= 7) for (let row = 0; row < 3; row++) place(Mo.makeFruitTree(R), side * (7.5 + row * 5 + R()), z - R() * 2);
        if (R() < 0.5) place(Mo.makeHayBale(R), side * (CURB + 2.2), -R() * CHUNK);
      }
      if (R() < 0.35) place(Mo.makeBarn(), (R() < 0.5 ? -1 : 1) * 25, -CHUNK / 2, true);
    } else if (zoneId === 'cliff') {
      const gr = Mo.makeGuardRail(CHUNK); gr.position.set(CURB + 0.9, 0, 0); ch.props.add(gr);
      for (let z = -1; z > -CHUNK; z -= 5 + R() * 4) place(Mo.makeRock(R), -(CURB + 2 + R() * 3), z);
      for (let k = 0; k < 5; k++) place(Mo.makePine(R), -(8 + R() * 20), -R() * CHUNK);
      for (let k = 0; k < 3; k++) place(Mo.makeRock(R, '#6f695e'), oceanEdge + 3 + R() * 26, -R() * CHUNK);
      if (R() < 0.3) place(Mo.makeLighthouse(), oceanEdge + 16 + R() * 10, -CHUNK / 2);
      else if (R() < 0.4) place(Mo.makeMuseum(), -15, -CHUNK / 2, true);
    } else if (zoneId === 'airport') {
      for (let z = -1; z > -CHUNK; z -= 3) for (const side of [-1, 1]) { const l = Mo.makeRunwayLight(side < 0 ? '#5aa0ff' : '#ffd23a'); l.position.set(side * (CURB + 0.8), 0, z); ch.props.add(l); }
      const r = R();
      if (r < 0.35) place(Mo.makeHangar(), -16, -CHUNK / 2, true);
      else if (r < 0.55) place(Mo.makeTower(), 14, -CHUNK / 2);
      else if (r < 0.8) place(Mo.makePlane(R), (R() < 0.5 ? -1 : 1) * 11, -CHUNK / 2);
      if (R() < 0.5) place(Mo.makeWindsock(), (R() < 0.5 ? -1 : 1) * (CURB + 3), -R() * CHUNK);
    }
    bakeProps(ch.props, ch.baked);
  }

  function update(distance, dt) {
    for (const ch of chunks) {
      const local = ((ch.phase - distance) % RING + RING) % RING;
      const gameZ = local - BEHIND - CHUNK; // nearest chunk always starts at or behind -BEHIND
      ch.group.position.z = -gameZ;
      if (ch.last === null || gameZ > ch.last + 1) {
        const gameDist = distance + gameZ + CHUNK / 2;
        dress(ch, zoneAt(gameDist).id, gameDist);
      }
      ch.last = gameZ;
    }
    waterN.offset.x += dt * 0.012; waterN.offset.y += dt * 0.02;
    cloudT += dt; clouds.position.x = Math.sin(cloudT * 0.02) * 40;
  }

  // one dressed sample of every zone, for shader warm-up
  function warmupGroup() {
    const g = new THREE.Group(); const R = T.rng(5);
    for (const f of [Mo.makeLamp, Mo.makePlanter, Mo.makeCafe, Mo.makeBench, Mo.makeHouse, Mo.makeBlossomTree, Mo.makeRoundTree, Mo.makeFruitTree,
      Mo.makeUmbrella, Mo.makeBeachChair, Mo.makeSurfboard, Mo.makeRock, Mo.makePalm, Mo.makeHayBale, Mo.makePine, Mo.makeHangar, Mo.makeTower, Mo.makePlane,
      Mo.makeWindsock, Mo.makeLighthouse, Mo.makeMuseum, Mo.makeBarn]) g.add(f(R));
    g.add(Mo.makeFenceRun(4), Mo.makeGuardRail(4), Mo.makeRunwayLight('#ffd23a'));
    for (const z of ZONES) { const a = new THREE.Mesh(roadGeo, mats[z.id].road), b = new THREE.Mesh(groundGeo, mats[z.id].ground); g.add(a, b); }
    g.traverse((o) => { o.frustumCulled = false; });
    g.position.z = -10;
    return g;
  }

  return { update, warmupGroup, ocean };
}
