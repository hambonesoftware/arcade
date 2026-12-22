// Procedural models: rounded, chunky, toy-like. Geometries and materials are cached and shared.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { withRim } from './shaders.js';

// ---------- caches & helpers ----------
const GC = new Map();
export const geo = (key, make) => { let g = GC.get(key); if (!g) { g = make(); GC.set(key, g); } return g; };
export const rbox = (w, h, d, r = 0.06, s = 3) =>
  geo(`rb${w},${h},${d},${r},${s}`, () => new RoundedBoxGeometry(w, h, d, s, Math.min(r, Math.min(w, h, d) / 2 - 0.002)));
export const sph = (r, w = 24, h = 16) => geo(`sp${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
export const cyl = (rt, rb, h, s = 16, hs = 1) => geo(`cy${rt},${rb},${h},${s},${hs}`, () => new THREE.CylinderGeometry(rt, rb, h, s, hs));
export const cone = (r, h, s = 16) => geo(`co${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));

function smoothNoise(x, y, z, s) {
  return Math.sin(x * 3.1 + s) * Math.sin(y * 2.7 + s * 1.3) * Math.sin(z * 3.3 + s * 0.7) * 0.7 +
    Math.sin(x * 7.3 - s) * Math.sin(y * 6.1 + s * 0.4) * Math.sin(z * 6.9 - s * 1.1) * 0.3;
}
export function noisyIco(r, detail = 2, amp = 0.14, seed = 1) {
  return geo(`ni${r},${detail},${amp},${seed}`, () => {
    let g = new THREE.IcosahedronGeometry(r, detail);
    g.deleteAttribute('normal'); g.deleteAttribute('uv');
    g = mergeVertices(g);
    const p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      v.multiplyScalar(1 + amp * smoothNoise(n.x, n.y, n.z, seed));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  });
}

const MC = new Map();
const keyOf = (o) => Object.entries(o).map(([a, b]) => a + ':' + (b && b.isTexture ? b.uuid : b)).join(',');
export function M(color, o = {}) {
  const k = 'S' + color + '|' + keyOf(o);
  let m = MC.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o }); MC.set(k, m); }
  return m;
}
export function paint(color, o = {}) {
  const k = 'P' + color + '|' + keyOf(o);
  let m = MC.get(k);
  if (!m) { m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.07, ...o }); MC.set(k, m); }
  return m;
}
export function glow(color, intensity = 2.5) {
  const k = 'G' + color + intensity;
  let m = MC.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 }); MC.set(k, m); }
  return m;
}
export function furMat(color, rimColor = '#fff1d8', strength = 0.35) {
  const k = 'F' + color + rimColor + strength;
  let m = MC.get(k);
  if (!m) { m = withRim(new THREE.MeshStandardMaterial({ color, roughness: 0.88 }), rimColor, strength); MC.set(k, m); }
  return m;
}
const glossBlack = () => M('#141216', { roughness: 0.12 });
let _glass;
export function glassMat() {
  if (!_glass) _glass = new THREE.MeshPhysicalMaterial({ color: '#223440', roughness: 0.05, metalness: 0.2, clearcoat: 1, transparent: true, opacity: 0.5 });
  return _glass;
}

export function mk(g, m, x = 0, y = 0, z = 0, o = {}) {
  const me = new THREE.Mesh(g, m);
  me.position.set(x, y, z);
  if (o.s !== undefined) { if (typeof o.s === 'number') me.scale.setScalar(o.s); else me.scale.set(...o.s); }
  if (o.r) me.rotation.set(...o.r);
  me.castShadow = o.cast !== false;
  me.receiveShadow = true;
  return me;
}
const add = (p, ...c) => { for (const m of c) p.add(m); return p; };
const UP = new THREE.Vector3(0, 1, 0);
export function limb(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a); const len = d.length();
  const m = new THREE.Mesh(geo(`cap${r},${len.toFixed(3)}`, () => new THREE.CapsuleGeometry(r, Math.max(0.001, len), 6, 12)), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
// Merge every static mesh under `root` (skipping `exclude` subtrees) into one mesh per
// (material, shadow-casting) pair, expressed in root's local space. Cuts draw calls ~5-10x.
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4();
// Plain untextured, non-glowing standard materials collapse into a few shared vertex-colored ones.
const VC = new Map();
function vcKey(m) {
  if (m.type !== 'MeshStandardMaterial' || m.name === 'Paint' || m.map || m.transparent || m.onBeforeCompile.toString().includes('uRim')) return null;
  if (m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.001) return null;
  return `vc|${Math.round(m.roughness * 4)}|${Math.round(m.metalness * 2)}|${m.side}|${m.fog}`;
}
const WHITE = new THREE.Color(1, 1, 1);
function vcMat(key, src) {
  let m = VC.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: Math.round(src.roughness * 4) / 4, metalness: Math.round(src.metalness * 2) / 2, side: src.side, fog: src.fog }); VC.set(key, m); }
  return m;
}
export function bakeStatic(root, exclude = [], target = root) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const skip = new Set(exclude), buckets = new Map(), victims = [];
  const visit = (o) => {
    if (skip.has(o)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.userData.noAO && !o.material.transparent) {
      const vk = vcKey(o.material);
      const key = (vk || o.material.uuid) + (o.castShadow ? 'c' : 'n');
      let b = buckets.get(key);
      if (!b) { b = { mat: vk ? vcMat(vk, o.material) : o.material, cast: o.castShadow, geos: [] }; buckets.set(key, b); }
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const vcol = o.material.vertexColors ? g.attributes.color : null; // baked shading from Blender
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      if (vk || vcol) {
        const c = vk ? o.material.color : WHITE, n = g.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          arr[i * 3] = c.r * (vcol ? vcol.getX(i) : 1); arr[i * 3 + 1] = c.g * (vcol ? vcol.getY(i) : 1); arr[i * 3 + 2] = c.b * (vcol ? vcol.getZ(i) : 1);
        }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (b.mat.map) { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); }
      else if (g.attributes.uv) g.deleteAttribute('uv');
      g.morphAttributes = {};
      _rel.multiplyMatrices(_inv, o.matrixWorld);
      g.applyMatrix4(_rel);
      b.geos.push(g); victims.push(o);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  for (const v of victims) v.parent.remove(v);
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast; mesh.receiveShadow = true;
    target.add(mesh);
  }
  return root;
}

export function markNoAO(obj) { obj.traverse((n) => { n.userData.noAO = true; }); return obj; }

// ---------- textures used by models ----------
let TX;
function tx() {
  if (!TX) TX = {
    wood: T.woodTex('#b98a4c', 5), plank: T.woodTex('#c9a06a', 7, 5, false), barn: T.woodTex('#b8473a', 8, 6, false),
    awningR: T.stripeTex('#e2483e', '#fff6e6', 8), awningB: T.stripeTex('#3f8fd6', '#fff6e6', 10), awningG: T.stripeTex('#4fae5a', '#fff6e6', 8),
    umbrellaY: T.stripeTex('#ffcf3a', '#fff6e6', 12), umbrellaP: T.stripeTex('#ff7aa8', '#fff6e6', 12),
    lighthouse: T.stripeTex('#ffffff', '#d9453a', 6, true), windsock: T.stripeTex('#ff7a2a', '#ffffff', 6, true),
    bark: T.barkTex('#6b4a2e'), palmBark: T.barkTex('#9a7a52', 4),
    van: T.labelTex('REPO CREW', '#f4f1ea', '#2f4f9a'), truck: T.labelTex('REPO CO.', '#f4f1ea', '#c4581f'), copter: T.labelTex('REPO', '#f4f1ea', '#2f4f9a', 256, 128),
    blob: T.radialTex('rgba(0,0,0,.55)', 'rgba(0,0,0,0)'), ring: T.radialTex('rgba(255,255,255,0)', 'rgba(255,255,255,0)'),
  };
  return TX;
}
export function blobShadow(w, d) {
  const m = new THREE.Mesh(geo('blobPlane', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    MC.get('blob') || (MC.set('blob', new THREE.MeshBasicMaterial({ map: tx().blob, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })), MC.get('blob')));
  m.scale.set(w, 1, d); m.position.y = 0.015; m.userData.noAO = true; m.renderOrder = -1;
  return m;
}

// ---------- vehicles ----------
const tireGeo = () => geo('tire', () => {
  const pts = [[0.15, -0.13], [0.24, -0.135], [0.275, -0.105], [0.292, -0.045], [0.292, 0.045], [0.275, 0.105], [0.24, 0.135], [0.15, 0.13]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 28).rotateZ(Math.PI / 2);
});
const rimGeo = () => geo('rim', () => new THREE.CylinderGeometry(0.17, 0.17, 0.25, 22).rotateZ(Math.PI / 2));

export function makeWheel(side, scale = 1, petal = '#ffffff', rimColor = '#dcdce2') {
  const g = new THREE.Group(); const spin = new THREE.Group(); g.add(spin);
  add(spin, mk(tireGeo(), M('#1d1d21', { roughness: 0.9 })), mk(rimGeo(), M(rimColor, { metalness: 0.9, roughness: 0.22 })));
  const face = side * 0.13;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    spin.add(mk(sph(0.06, 12, 8), M(petal, { roughness: 0.45 }), face, Math.cos(a) * 0.085, Math.sin(a) * 0.085, { s: [0.45, 1, 1], cast: false }));
  }
  spin.add(mk(sph(0.045, 12, 8), M('#ffcf3a', { roughness: 0.35 }), face + side * 0.012, 0, 0, { s: [0.6, 1, 1], cast: false }));
  g.scale.setScalar(scale); g.userData.spin = spin;
  return g;
}

// ---------- Blender-built vehicles (tools/build_cars.py -> assets/cars/*.glb) ----------
// Loaded once at startup; each falls back to the procedural model below if its file is missing.
const CARS = {};
const CAR_NAMES = ['kart', 'van', 'truck', 'bruiser', 'hatch', 'pickup', 'copter', 'barrier', 'spikes'];
async function loadCars() {
  const loader = new GLTFLoader();
  await Promise.all(CAR_NAMES.map(async (name) => {
    try { CARS[name] = prepCar((await loader.loadAsync(new URL(`../assets/cars/${name}.glb`, import.meta.url).href)).scene); }
    catch (e) { console.warn(`[cars] ${name}.glb unavailable, using the procedural model`, e); }
  }));
}
// Nodes that keep their identity: animated or per-instance parts. Everything else is merged.
const LIVE = /^(Siren|Anchor|Shell|Rotor|TailRotor|Blink)/;
// One-time template work: shadows, shared glass, wheels wrapped for steer + spin, and every
// static part merged per material so a whole vehicle costs a handful of draw calls. The painted
// Shell stays separate because it carries the 'Crumple' morph target.
function prepCar(src) {
  const root = new THREE.Group();
  for (const c of [...src.children]) root.add(c);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    if (o.material.name === 'Glass') { o.material = glassMat(); o.castShadow = false; }
  });
  const keep = [];
  for (const c of [...root.children]) {
    if (c.name.startsWith('Wheel_')) {
      const steer = new THREE.Group(), spin = new THREE.Group();
      steer.name = 'W:' + c.name; spin.name = 'spin';
      steer.position.copy(c.position); c.position.set(0, 0, 0);
      spin.add(c); steer.add(spin); root.add(steer);
      bakeStatic(spin);
      keep.push(steer);
    } else if (LIVE.test(c.name)) {
      keep.push(c);
      if (c.name === 'Rotor' || c.name === 'TailRotor') bakeStatic(c);
    }
  }
  bakeStatic(root, keep);
  return root;
}
function carInstance(tpl, opt = {}) {
  const g = tpl.clone(true);
  const wheels = [], front = [], sirens = {}, crumple = [], anchors = {}, tails = [];
  let sirenY = 1.4, anchor = null, body = null;
  g.traverse((o) => {
    if (o.name.startsWith('W:')) { o.userData.spin = o.getObjectByName('spin'); wheels.push(o); if (o.name.startsWith('W:Wheel_F')) front.push(o); }
    if (o.name === 'SirenA' || o.name === 'SirenB') {
      sirenY = o.position.y;
      o.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.castShadow = false; sirens[o.name === 'SirenA' ? 'a' : 'b'] = m.material; } });
    }
    if (o.name.startsWith('Anchor_')) anchors[o.name.slice(7)] = o;
    if (o.name === 'Anchor_Driver') anchor = o;
    if (o.isMesh && o.morphTargetInfluences) crumple.push(o);
    if (o.isMesh && o.material.name === 'Paint') {
      if (opt.paint) { o.material = o.material.clone(); o.material.color.set(opt.paint); }
      body = o.material;
    }
    if (o.isMesh && opt.tail && o.material.name === 'Taillight') { o.material = o.material.clone(); tails.push(o.material); }
  });
  return { g, wheels, front, sirens, sirenY, anchor, body, crumple, anchors, tails };
}
// 0 = factory fresh, 1 = fully crumpled
export function setCrumple(meshes, v) {
  for (const m of meshes) m.morphTargetInfluences[0] = v;
}
// Characters (tools/build_chars.py -> assets/chars/*.glb): metaball-sculpted, vertex-painted fur.
const CHARS = {};
async function loadChars() {
  const loader = new GLTFLoader();
  const rim = { fox: ['#ffd9a8', 0.4], raccoon: ['#e6e8ee', 0.3] };
  await Promise.all(['fox', 'raccoon'].map(async (name) => {
    try {
      const root = (await loader.loadAsync(new URL(`../assets/chars/${name}.glb`, import.meta.url).href)).scene;
      const furs = new Map();
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        if (o.material.name === 'Fur') {
          if (!furs.has(o.material)) furs.set(o.material, withRim(o.material, ...rim[name]));
          o.material = furs.get(o.material);
        }
      });
      CHARS[name] = root;
    } catch (e) { console.warn(`[chars] ${name}.glb unavailable, using the procedural model`, e); }
  }));
}
// Scenery (tools/build_scenery.py -> assets/scenery/scenery.glb): cottages, trees, pines, palms
// and clouds with shading baked into vertex colors. Wall/Roof/Shutter/Door/Fruit get recolored.
const SCN = {};
async function loadScenery() {
  try {
    const root = (await new GLTFLoader().loadAsync(new URL('../assets/scenery/scenery.glb', import.meta.url).href)).scene;
    const cloudMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#fff1de', emissiveIntensity: 0.5, fog: false });
    for (const c of [...root.children]) {
      const cloud = c.name.startsWith('Cloud');
      c.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = !cloud; o.receiveShadow = !cloud;
        if (cloud) o.material = cloudMat;
        else if (o.material.name === 'Window') { o.material.emissiveIntensity = 1.3; }
      });
      SCN[c.name] = c;
    }
  } catch (e) { console.warn('[scenery] scenery.glb unavailable, using the procedural props', e); }
}
async function loadDistrict() {
  try {
    const kit = await new GLTFLoader().loadAsync(new URL('../assets/scenery/district.glb',import.meta.url).href);
    for (const part of kit.scene.children) {
      part.traverse(o => {
        if (!o.isMesh) return;
        o.material = M('#ffffff', {vertexColors:true, roughness:.84});
        o.castShadow = o.receiveShadow = true;
      });
      SCN[part.name] = part;
    }
  } catch (e) { console.warn('[district] using roadside fallbacks', e); }
}
export function district(name) { return SCN[name]?.clone(true); }
await Promise.all([loadCars(), loadChars(), loadScenery(), loadDistrict()]);

const RECOL = new Map();
function recolor(root, colors) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const hex = colors[o.material.name]; if (!hex) return;
    const key = o.material.uuid + hex;
    if (!RECOL.has(key)) { const m = o.material.clone(); m.color.set(hex); RECOL.set(key, m); }
    o.material = RECOL.get(key);
  });
  return root;
}
function scnInstance(name, scale = 1, colors = null) {
  const g = new THREE.Group(), m = SCN[name].clone(true);
  if (colors) recolor(m, colors);
  m.scale.multiplyScalar(scale); g.add(m);
  return g;
}

// Nitro flame: an additive cone pointing out of an exhaust, scaled by how hard nitro is burning.
function flame() {
  const m = new THREE.MeshBasicMaterial({ color: '#7fd3ff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const inner = new THREE.MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const g = new THREE.Group();
  const outer = new THREE.Mesh(geo('flameO', () => new THREE.ConeGeometry(0.09, 0.7, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.35)), m);
  const core = new THREE.Mesh(geo('flameI', () => new THREE.ConeGeometry(0.05, 0.42, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.21)), inner);
  g.add(outer, core); markNoAO(g); g.visible = false;
  return g;
}
export function makeKart(opt = {}) {
  if (!CARS.kart) return procKart(opt);
  const { g, wheels, front, body, crumple, anchors, tails } = carInstance(CARS.kart, { tail: true });
  const flames = [];
  for (const k of ['ExhaustL', 'ExhaustR']) if (anchors[k]) { const f = flame(); anchors[k].add(f); flames.push(f); }
  g.userData = { wheels, front, body, crumple, flames, tails, smoke: anchors.Smoke };
  return g;
}
function pursuerFromGlb(tpl, capColor, shadow) {
  const { g, wheels, sirens, sirenY, anchor, crumple, anchors } = carInstance(tpl);
  if (anchor) { const d = makeRaccoonHead(capColor); d.position.copy(anchor.position); d.position.y -= 0.04; d.scale.setScalar(0.85); g.add(d); }
  const s = blobShadow(...shadow.size); s.position.z = shadow.z; g.add(s);
  g.userData = { sirens, wheels, sirenY, crumple, smoke: anchors.Smoke };
  return g;
}
export function makeBruiser() {
  if (!CARS.bruiser) { const v = procVan(); v.scale.set(1.25, 1.2, 1.25); return v; }
  return pursuerFromGlb(CARS.bruiser, '#27335e', { size: [2.2, 4.2], z: 0 });
}
// Civilian traffic: same rig as the cops, repainted per car.
export function makeTraffic(kind, color) {
  const tpl = CARS[kind];
  if (!tpl) {
    const g = new THREE.Group();
    g.add(mk(rbox(1.4, 0.9, kind === 'pickup' ? 3.6 : 2.3, 0.3), paint(color), 0, 0.72, 0), blobShadow(1.8, 3.2));
    g.userData = { wheels: [], crumple: [] };
    return g;
  }
  const { g, wheels, crumple } = carInstance(tpl, { paint: color });
  g.add(blobShadow(1.8, kind === 'pickup' ? 4.0 : 2.8));
  g.userData = { wheels, crumple };
  return g;
}
// Roadblock: a parked repo van with its lights going, no driver.
export function makeBlockVan() {
  if (!CARS.van) return procVan();
  const { g, sirens, sirenY, crumple } = carInstance(CARS.van);
  g.add(blobShadow(1.9, 3.3));
  g.userData = { sirens, sirenY, crumple, wheels: [] };
  return g;
}
export function makeBarrier() {
  const g = new THREE.Group();
  if (CARS.barrier) {
    const m = CARS.barrier.clone(true); let blink = null;
    m.traverse((o) => { if (o.isMesh && (o.name === 'Blink' || o.parent?.name === 'Blink')) { o.material = o.material.clone(); blink = o.material; } });
    g.add(m); g.userData = { blink, debris: ['#ff7a22', '#f8f4ea', '#e9e2d0'] };
  } else {
    g.add(mk(rbox(1.7, 0.22, 0.06, 0.02), M('#ff7a22'), 0, 0.95, 0), mk(rbox(1.7, 0.22, 0.06, 0.02), M('#f8f4ea'), 0, 0.58, 0));
    g.userData = { blink: null, debris: ['#ff7a22', '#f8f4ea'] };
  }
  g.add(blobShadow(1.9, 0.9));
  return g;
}
export function makeSpikes() {
  const g = new THREE.Group();
  if (CARS.spikes) g.add(CARS.spikes.clone(true));
  else for (let i = 0; i < 10; i++) g.add(mk(cone(0.05, 0.12, 5), M('#d8dce4', { metalness: 1, roughness: 0.2 }), -1.4 + i * 0.31, 0.06, 0));
  return g;
}

function procKart(opt = {}) {
  const { body = '#e8553f', trim = '#fff1d6', petal = '#ffffff' } = opt;
  const k = new THREE.Group();
  const P = paint(body), Tr = paint(trim), dark = M('#2a2a30', { roughness: 0.55 }), chrome = M('#e8e8ec', { metalness: 1, roughness: 0.16 });
  add(k,
    mk(rbox(1.12, 0.12, 1.9, 0.05), dark, 0, 0.2, 0),
    mk(rbox(1.0, 0.36, 1.3, 0.16), P, 0, 0.42, 0.08),
    mk(rbox(0.78, 0.27, 0.64, 0.12), P, 0, 0.36, -0.78),
    mk(rbox(1.2, 0.14, 0.2, 0.07), Tr, 0, 0.24, -1.08),
    mk(rbox(0.24, 0.22, 0.95, 0.1), Tr, -0.64, 0.32, 0.02), mk(rbox(0.24, 0.22, 0.95, 0.1), Tr, 0.64, 0.32, 0.02),
    mk(rbox(0.22, 0.025, 1.26, 0.01), Tr, 0, 0.605, 0.08),
    mk(rbox(0.72, 0.3, 0.36, 0.08), M('#6b6f78', { metalness: 0.6, roughness: 0.35 }), 0, 0.5, 0.82),
    mk(cyl(0.055, 0.07, 0.36, 12), chrome, -0.2, 0.64, 1.0, { r: [1.15, 0, 0] }), mk(cyl(0.055, 0.07, 0.36, 12), chrome, 0.2, 0.64, 1.0, { r: [1.15, 0, 0] }),
    mk(rbox(0.06, 0.26, 0.08, 0.02), dark, -0.42, 0.72, 0.98), mk(rbox(0.06, 0.26, 0.08, 0.02), dark, 0.42, 0.72, 0.98),
    mk(rbox(1.3, 0.06, 0.3, 0.03), P, 0, 0.86, 1.0),
    mk(rbox(0.05, 0.2, 0.36, 0.02), Tr, -0.66, 0.86, 1.0), mk(rbox(0.05, 0.2, 0.36, 0.02), Tr, 0.66, 0.86, 1.0),
    mk(rbox(0.62, 0.56, 0.16, 0.07), M('#5a3b2a', { roughness: 0.5 }), 0, 0.8, 0.5),
    mk(cyl(0.025, 0.025, 0.44, 8), dark, 0, 0.62, -0.3, { r: [-0.9, 0, 0] }),
    mk(geo('steer', () => new THREE.TorusGeometry(0.16, 0.032, 10, 28)), dark, 0, 0.78, -0.42, { r: [-0.55, 0, 0] }),
    mk(rbox(0.22, 0.1, 0.05, 0.02), glow('#ff3b2f', 3), -0.3, 0.52, 1.0, { cast: false }),
    mk(rbox(0.22, 0.1, 0.05, 0.02), glow('#ff3b2f', 3), 0.3, 0.52, 1.0, { cast: false }),
    mk(sph(0.07, 12, 8), glow('#fff2c0', 2), -0.26, 0.4, -1.08, { cast: false }), mk(sph(0.07, 12, 8), glow('#fff2c0', 2), 0.26, 0.4, -1.08, { cast: false }),
  );
  const leaf = new THREE.Mesh(geo('leafDecal', () => new THREE.ShapeGeometry(T.leafShape(0.44, 0.2)).rotateX(-Math.PI / 2)), M('#5fbf4a', { roughness: 0.35 }));
  leaf.position.set(0, 0.497, -0.52); k.add(leaf);
  const wheels = [];
  for (const [x, z, s] of [[-0.62, -0.62, 1], [0.62, -0.62, 1], [-0.62, 0.62, 1.12], [0.62, 0.62, 1.12]]) {
    const w = makeWheel(Math.sign(x), s, petal); w.position.set(x, 0.292 * s, z); k.add(w); wheels.push(w);
  }
  for (const w of wheels) bakeStatic(w.userData.spin);
  bakeStatic(k, wheels);
  k.userData = { wheels, front: wheels.slice(0, 2), body: P };
  return k;
}

// Player: a fox cub in a teal hoodie with a leaf sprout and a scarf.
export function makeFox() {
  if (!CHARS.fox) return procFox();
  const g = CHARS.fox.clone(true);
  const by = (n) => g.getObjectByName(n);
  g.userData = { head: by('Head'), scarfTail: by('ScarfTail'), tail: by('Tail'), sprout: by('Sprout') };
  return g;
}
function procFox() {
  const g = new THREE.Group();
  const fur = furMat('#ee8a3a', '#ffd9a8', 0.4), cream = furMat('#fff1dc', '#ffffff', 0.25), dark = furMat('#3b2b24', '#8a6a5a', 0.2);
  const hoodie = M('#3fb3a6', { roughness: 0.85 }), scarf = M('#5cbf4f', { roughness: 0.8 });
  g.add(mk(geo('foxTorso', () => new THREE.CapsuleGeometry(0.25, 0.22, 8, 16)), hoodie, 0, 0.8, 0.3, { s: [1, 1, 0.85] }));
  const head = new THREE.Group(); head.position.set(0, 1.24, 0.24); g.add(head);
  add(head,
    mk(sph(0.36, 32, 24), fur, 0, 0, 0, { s: [1.08, 0.94, 1] }),
    mk(sph(0.16, 20, 14), cream, -0.24, -0.1, -0.06, { s: [1, 0.8, 0.9] }), mk(sph(0.16, 20, 14), cream, 0.24, -0.1, -0.06, { s: [1, 0.8, 0.9] }),
    mk(sph(0.15, 20, 14), cream, 0, -0.1, -0.27, { s: [1.1, 0.8, 1.2] }),
    mk(sph(0.05, 12, 8), glossBlack(), 0, -0.06, -0.44),
    mk(sph(0.05, 12, 10), glossBlack(), -0.14, 0.04, -0.31, { s: [0.9, 1.25, 0.6] }), mk(sph(0.05, 12, 10), glossBlack(), 0.14, 0.04, -0.31, { s: [0.9, 1.25, 0.6] }),
    mk(sph(0.016, 8, 6), glow('#ffffff', 1.5), -0.125, 0.075, -0.345, { cast: false }), mk(sph(0.016, 8, 6), glow('#ffffff', 1.5), 0.155, 0.075, -0.345, { cast: false }),
  );
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(sx * 0.19, 0.27, 0.03); ear.rotation.z = -sx * 0.35; head.add(ear);
    add(ear, mk(cone(0.13, 0.32, 18), fur, 0, 0.14, 0), mk(cone(0.07, 0.13, 14), dark, 0, 0.245, 0), mk(cone(0.08, 0.2, 14), cream, 0, 0.1, -0.05, { s: [1, 1, 0.5] }));
  }
  const sprout = new THREE.Group(); sprout.position.set(0, 0.33, 0.02); head.add(sprout);
  const leafGeo = geo('sproutLeaf', () => new THREE.ShapeGeometry(T.leafShape(0.2, 0.09)));
  const leafM = M('#62c24c', { roughness: 0.5, side: THREE.DoubleSide });
  add(sprout, mk(cyl(0.012, 0.014, 0.14, 6), leafM, 0, 0.07, 0),
    mk(leafGeo, leafM, 0, 0.13, 0, { r: [0, 0, 1.0] }), mk(leafGeo, leafM, 0, 0.13, 0, { r: [0, 0, -1.0] }));
  g.add(mk(geo('scarfRing', () => new THREE.TorusGeometry(0.24, 0.075, 10, 24)), scarf, 0, 1.0, 0.28, { r: [Math.PI / 2, 0, 0] }));
  const scarfTail = new THREE.Group(); scarfTail.position.set(0.12, 0.98, 0.5); g.add(scarfTail);
  scarfTail.add(mk(rbox(0.15, 0.04, 0.44, 0.018), scarf, 0, 0, 0.2), mk(rbox(0.13, 0.04, 0.34, 0.018), scarf, -0.1, -0.03, 0.15, { r: [0, 0.3, 0] }));
  for (const sx of [-1, 1]) {
    const a = new THREE.Vector3(sx * 0.27, 0.94, 0.3), b = new THREE.Vector3(sx * 0.17, 0.8, -0.36);
    g.add(limb(a, b, 0.075, hoodie), mk(sph(0.085, 14, 10), fur, b.x, b.y, b.z));
  }
  const tail = new THREE.Group(); tail.position.set(0.12, 0.55, 0.58); g.add(tail);
  add(tail,
    mk(sph(0.16, 18, 12), fur, 0.06, 0.05, 0.06), mk(sph(0.21, 20, 14), fur, 0.18, 0.18, 0.22),
    mk(sph(0.2, 20, 14), fur, 0.27, 0.36, 0.3), mk(sph(0.14, 18, 12), cream, 0.31, 0.54, 0.31));
  bakeStatic(head, [sprout]); bakeStatic(tail); bakeStatic(scarfTail);
  bakeStatic(g, [head, tail, scarfTail]);
  g.userData = { head, scarfTail, tail, sprout };
  return g;
}

const capMats = new Map();
export function makeRaccoonHead(capColor = '#2f55b8') {
  if (!CHARS.raccoon) return procRaccoonHead(capColor);
  const g = CHARS.raccoon.clone(true);
  g.traverse((o) => {
    if (!o.isMesh || o.material.name !== 'Cap') return;
    let m = capMats.get(capColor);
    if (!m) { m = o.material.clone(); m.color.set(capColor); capMats.set(capColor, m); }
    o.material = m;
  });
  return g;
}
function procRaccoonHead(capColor = '#2f55b8') {
  const g = new THREE.Group();
  const grey = furMat('#8e9096', '#e6e8ee', 0.3), mask = furMat('#2c2c33', '#6a6a78', 0.15), white = furMat('#f4f2ee', '#ffffff', 0.2);
  add(g,
    mk(sph(0.3, 28, 20), grey, 0, 0, 0, { s: [1.1, 0.95, 1] }),
    mk(sph(0.3, 28, 12), mask, 0, 0.03, -0.02, { s: [1.13, 0.36, 1.04] }),
    mk(sph(0.07, 12, 8), white, -0.13, 0.13, -0.24, { s: [1, 0.5, 0.6] }), mk(sph(0.07, 12, 8), white, 0.13, 0.13, -0.24, { s: [1, 0.5, 0.6] }),
    mk(sph(0.045, 12, 8), glow('#ffffff', 0.6), -0.12, 0.04, -0.3, { cast: false }), mk(sph(0.045, 12, 8), glow('#ffffff', 0.6), 0.12, 0.04, -0.3, { cast: false }),
    mk(sph(0.028, 8, 6), glossBlack(), -0.12, 0.04, -0.34), mk(sph(0.028, 8, 6), glossBlack(), 0.12, 0.04, -0.34),
    mk(sph(0.13, 18, 12), white, 0, -0.1, -0.24, { s: [1.1, 0.8, 1] }),
    mk(sph(0.045, 12, 8), glossBlack(), 0, -0.06, -0.36),
    mk(sph(0.11, 14, 10), grey, -0.22, 0.24, 0, { s: [1, 1, 0.45] }), mk(sph(0.11, 14, 10), grey, 0.22, 0.24, 0, { s: [1, 1, 0.45] }),
    mk(sph(0.06, 12, 8), mask, -0.22, 0.24, -0.04, { s: [1, 1, 0.3] }), mk(sph(0.06, 12, 8), mask, 0.22, 0.24, -0.04, { s: [1, 1, 0.3] }),
    mk(geo('capDome', () => new THREE.SphereGeometry(0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), M(capColor, { roughness: 0.7 }), 0, 0.07, 0.02, { s: [1.05, 0.8, 1.05] }),
    mk(rbox(0.38, 0.03, 0.24, 0.012), M(capColor, { roughness: 0.7 }), 0, 0.09, -0.32),
  );
  return g;
}

function sideLabel(g, tex, w, h, x, y, z) {
  const m = M('#ffffff', { map: tex, roughness: 0.5 });
  const pg = geo(`lbl${w},${h}`, () => new THREE.PlaneGeometry(w, h));
  const l = mk(pg, m, x, y, z, { r: [0, Math.PI / 2, 0], cast: false }); const r = mk(pg, m, -x, y, z, { r: [0, -Math.PI / 2, 0], cast: false });
  g.add(l, r);
}
function sirenPair(g, y, z, w, colorA = '#ff3b2f', colorB = '#3a6bff') {
  g.add(mk(rbox(w, 0.08, 0.3, 0.03), M('#26272c', { roughness: 0.5 }), 0, y - 0.07, z));
  const a = new THREE.MeshStandardMaterial({ color: colorA, emissive: colorA, emissiveIntensity: 3, roughness: 0.3 });
  const b = new THREE.MeshStandardMaterial({ color: colorB, emissive: colorB, emissiveIntensity: 3, roughness: 0.3 });
  const ma = mk(rbox(w * 0.45, 0.13, 0.26, 0.05), a, -w * 0.25, y, z, { cast: false });
  const mb = mk(rbox(w * 0.45, 0.13, 0.26, 0.05), b, w * 0.25, y, z, { cast: false });
  g.add(ma, mb);
  return { a, b };
}

// Pursuers are built facing -z like the kart; render.js turns them to face the player.
export function makeVan() {
  return CARS.van ? pursuerFromGlb(CARS.van, '#2f55b8', { size: [1.9, 3.3], z: 0 }) : procVan();
}
function procVan() {
  const g = new THREE.Group();
  const body = paint('#2f4f9a'), white = paint('#f4f1ea'), dark = M('#25262b', { roughness: 0.55 }), chrome = M('#cfd2d8', { metalness: 0.85, roughness: 0.25 });
  add(g,
    mk(rbox(1.36, 0.98, 2.2, 0.26), body, 0, 0.82, 0.05),
    mk(rbox(1.38, 0.16, 2.22, 0.07), white, 0, 0.66, 0.05),
    mk(rbox(1.3, 0.44, 0.55, 0.2), body, 0, 0.52, -1.12),
    mk(rbox(1.44, 0.2, 0.22, 0.08), chrome, 0, 0.32, -1.4),
    mk(rbox(0.74, 0.2, 0.06, 0.03), dark, 0, 0.52, -1.41),
    mk(rbox(1.18, 0.46, 0.08, 0.05), glassMat(), 0, 1.08, -1.04, { r: [-0.28, 0, 0], cast: false }),
    mk(sph(0.1, 14, 10), glow('#fff4d0', 3), -0.48, 0.56, -1.4, { s: [1, 0.8, 0.5], cast: false }),
    mk(sph(0.1, 14, 10), glow('#fff4d0', 3), 0.48, 0.56, -1.4, { s: [1, 0.8, 0.5], cast: false }),
  );
  const driver = makeRaccoonHead(); driver.position.set(-0.28, 1.06, -0.62); g.add(driver);
  sideLabel(g, tx().van, 1.6, 0.42, 0.695, 0.92, 0.15);
  const sirens = sirenPair(g, 1.38, -0.3, 0.95);
  const wheels = [];
  for (const [x, z] of [[-0.66, -0.75], [0.66, -0.75], [-0.66, 0.78], [0.66, 0.78]]) { const w = makeWheel(Math.sign(x), 1.05, '#cfd8ff', '#9aa4b8'); w.position.set(x, 0.3, z); g.add(w); wheels.push(w); }
  g.add(blobShadow(1.9, 3.0));
  bakeStatic(g);
  g.userData = { sirens, wheels, sirenY: 1.4 };
  return g;
}

export function makeTruck() {
  return CARS.truck ? pursuerFromGlb(CARS.truck, '#c4581f', { size: [2.1, 4.8], z: 0.25 }) : procTruck();
}
function procTruck() {
  const g = new THREE.Group();
  const body = paint('#d9822b'), white = paint('#f4f1ea'), dark = M('#25262b', { roughness: 0.55 }), chrome = M('#cfd2d8', { metalness: 0.85, roughness: 0.25 });
  add(g,
    mk(rbox(1.5, 1.15, 1.25, 0.26), body, 0, 1.0, -0.85),
    mk(rbox(1.46, 0.55, 0.7, 0.22), body, 0, 0.62, -1.7),
    mk(rbox(1.52, 0.14, 1.27, 0.06), white, 0, 0.8, -0.85),
    mk(rbox(1.56, 0.22, 0.22, 0.08), chrome, 0, 0.36, -2.06),
    mk(rbox(0.9, 0.26, 0.06, 0.03), dark, 0, 0.62, -2.06),
    mk(rbox(1.3, 0.48, 0.08, 0.05), glassMat(), 0, 1.3, -1.5, { r: [-0.22, 0, 0], cast: false }),
    mk(rbox(1.62, 0.22, 2.1, 0.06), dark, 0, 0.56, 0.75),
    mk(rbox(0.08, 0.3, 2.1, 0.03), body, -0.78, 0.8, 0.75), mk(rbox(0.08, 0.3, 2.1, 0.03), body, 0.78, 0.8, 0.75),
    mk(rbox(0.72, 0.62, 0.72, 0.04), M('#ffffff', { map: tx().wood }), -0.32, 0.99, 0.5, { r: [0, 0.2, 0] }),
    mk(rbox(0.6, 0.55, 0.6, 0.04), M('#ffffff', { map: tx().wood }), 0.36, 0.95, 1.2, { r: [0, -0.3, 0] }),
    mk(sph(0.11, 14, 10), glow('#fff4d0', 3), -0.55, 0.66, -2.06, { s: [1, 0.8, 0.5], cast: false }),
    mk(sph(0.11, 14, 10), glow('#fff4d0', 3), 0.55, 0.66, -2.06, { s: [1, 0.8, 0.5], cast: false }),
  );
  const driver = makeRaccoonHead('#c4581f'); driver.position.set(-0.3, 1.28, -1.0); g.add(driver);
  sideLabel(g, tx().truck, 1.1, 0.34, 0.765, 1.0, -0.85);
  const sirens = sirenPair(g, 1.66, -0.85, 1.1, '#ffb21f', '#ff6a1f');
  const wheels = [];
  for (const [x, z] of [[-0.72, -1.5], [0.72, -1.5], [-0.72, 0.35], [0.72, 0.35], [-0.72, 1.2], [0.72, 1.2]]) { const w = makeWheel(Math.sign(x), 1.22, '#ffe0b8', '#b0a090'); w.position.set(x, 0.36, z); g.add(w); wheels.push(w); }
  g.add(blobShadow(2.1, 4.0));
  bakeStatic(g);
  g.userData = { sirens, wheels, sirenY: 1.7 };
  return g;
}

function copterExtras(g, heli, rotorY) {
  const disc = new THREE.Mesh(geo('rotorDisc', () => new THREE.CircleGeometry(1.9, 48).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, depthWrite: false }));
  disc.position.y = rotorY; heli.add(markNoAO(disc));
  const beamMat = new THREE.MeshBasicMaterial({ color: '#fff1c0', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(geo('beam', () => new THREE.CylinderGeometry(0.15, 1.5, 4.0, 28, 1, true)), beamMat);
  beam.position.y = -0.7 - 2.0; heli.add(markNoAO(beam));
  const spot = new THREE.Mesh(geo('spotDisc', () => new THREE.CircleGeometry(1.5, 40).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ color: '#fff1c0', map: T.radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  spot.position.y = 0.03; g.add(markNoAO(spot));
}
export function makeCopter() {
  if (CARS.copter) {
    const g = new THREE.Group(); const heli = new THREE.Group(); heli.position.y = 4.4; g.add(heli);
    const { g: body, sirens } = carInstance(CARS.copter);
    heli.add(body);
    copterExtras(g, heli, 0.97);
    g.userData = { heli, rotor: body.getObjectByName('Rotor'), tailRotor: body.getObjectByName('TailRotor'), sirens, sirenY: 3.8 };
    return g;
  }
  const g = new THREE.Group(); const heli = new THREE.Group(); heli.position.y = 4.4; g.add(heli);
  const body = paint('#2f4f9a'), white = paint('#f4f1ea'), dark = M('#25262b', { roughness: 0.5 });
  add(heli,
    mk(sph(0.72, 32, 24), body, 0, 0, 0, { s: [1, 0.86, 1.45] }),
    mk(sph(0.73, 32, 12), white, 0, -0.16, 0, { s: [1.01, 0.45, 1.46] }),
    mk(sph(0.56, 24, 16), glassMat(), 0, 0.12, -0.6, { s: [1, 0.85, 1.05], cast: false }),
    mk(cyl(0.08, 0.2, 2.3, 12), body, 0, 0.16, 1.7, { r: [Math.PI / 2, 0, 0] }),
    mk(rbox(0.07, 0.6, 0.42, 0.03), body, 0, 0.45, 2.75),
    mk(rbox(0.8, 0.06, 0.24, 0.02), body, 0, 0.18, 2.6),
    mk(cyl(0.035, 0.035, 1.9, 8), dark, -0.52, -0.82, 0, { r: [Math.PI / 2, 0, 0] }), mk(cyl(0.035, 0.035, 1.9, 8), dark, 0.52, -0.82, 0, { r: [Math.PI / 2, 0, 0] }),
    mk(cyl(0.03, 0.03, 0.4, 6), dark, -0.42, -0.62, -0.4, { r: [0, 0, 0.4] }), mk(cyl(0.03, 0.03, 0.4, 6), dark, 0.42, -0.62, -0.4, { r: [0, 0, -0.4] }),
    mk(cyl(0.03, 0.03, 0.4, 6), dark, -0.42, -0.62, 0.4, { r: [0, 0, 0.4] }), mk(cyl(0.03, 0.03, 0.4, 6), dark, 0.42, -0.62, 0.4, { r: [0, 0, -0.4] }),
    mk(cyl(0.06, 0.06, 0.28, 8), dark, 0, 0.72, 0),
  );
  const driver = makeRaccoonHead(); driver.position.set(0, 0.12, -0.45); driver.scale.setScalar(0.9); heli.add(driver);
  sideLabel(heli, tx().copter, 0.8, 0.4, 0.74, 0.02, 0.15);
  const sirens = sirenPair(heli, -0.68, -0.2, 0.7);
  const rotor = new THREE.Group(); rotor.position.y = 0.88; heli.add(rotor);
  add(rotor, mk(rbox(3.8, 0.035, 0.17, 0.015), dark, 0, 0, 0, { cast: false }), mk(rbox(0.17, 0.035, 3.8, 0.015), dark, 0, 0, 0, { cast: false }));
  const disc = new THREE.Mesh(geo('rotorDisc', () => new THREE.CircleGeometry(1.9, 48).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, depthWrite: false }));
  disc.position.y = 0.9; heli.add(markNoAO(disc));
  const tailRotor = new THREE.Group(); tailRotor.position.set(0.08, 0.45, 2.78); heli.add(tailRotor);
  tailRotor.add(mk(rbox(0.02, 0.62, 0.07, 0.01), dark, 0, 0, 0, { cast: false }));
  const beamMat = new THREE.MeshBasicMaterial({ color: '#fff1c0', transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(geo('beam', () => new THREE.CylinderGeometry(0.15, 1.5, 4.0, 28, 1, true)), beamMat);
  beam.position.y = -0.7 - 2.0; heli.add(markNoAO(beam));
  const spot = new THREE.Mesh(geo('spotDisc', () => new THREE.CircleGeometry(1.5, 40).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ color: '#fff1c0', map: T.radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  spot.position.y = 0.03; g.add(markNoAO(spot));
  bakeStatic(heli, [rotor, tailRotor]);
  g.userData = { heli, rotor, tailRotor, sirens, sirenY: 3.0 };
  return g;
}

// ---------- pursuit breakers ----------
export function makeCrate() {
  const g = new THREE.Group();
  add(g, mk(rbox(0.86, 0.86, 0.86, 0.05), M('#ffffff', { map: tx().wood, roughness: 0.75 }), 0, 0.43, 0, { r: [0, 0.3, 0] }),
    mk(rbox(0.5, 0.5, 0.5, 0.04), M('#ffffff', { map: tx().wood, roughness: 0.75 }), 0.1, 1.11, 0.05, { r: [0, -0.4, 0] }));
  bakeStatic(g);
  g.userData.debris = ['#c9975a', '#a5743d', '#8a5d2d'];
  return g;
}
export function makeStall() {
  const g = new THREE.Group(); const wood = M('#ffffff', { map: tx().plank, roughness: 0.75 });
  for (const [x, z] of [[-0.62, -0.32], [0.62, -0.32], [-0.62, 0.32], [0.62, 0.32]]) g.add(mk(cyl(0.04, 0.04, 0.8, 8), wood, x, 0.4, z));
  add(g, mk(rbox(1.42, 0.08, 0.76, 0.03), wood, 0, 0.82, 0), mk(rbox(1.42, 0.46, 0.05, 0.02), wood, 0, 0.6, -0.37),
    mk(cyl(0.035, 0.035, 1.75, 8), wood, -0.68, 0.88, 0.34), mk(cyl(0.035, 0.035, 1.75, 8), wood, 0.68, 0.88, 0.34),
    mk(rbox(1.62, 0.05, 1.0, 0.02), M('#ffffff', { map: tx().awningR, roughness: 0.7 }), 0, 1.68, -0.05, { r: [0.32, 0, 0] }));
  const fruit = [['#ff8a1c', 0.1], ['#e8322c', 0.095], ['#ffb38a', 0.1], ['#ff8a1c', 0.1], ['#e8322c', 0.095], ['#ffd04a', 0.09], ['#ff8a1c', 0.1], ['#ffb38a', 0.1], ['#e8322c', 0.095]];
  fruit.forEach(([c, r], i) => g.add(mk(sph(r, 14, 10), M(c, { roughness: 0.45 }), -0.5 + (i % 5) * 0.25, 0.96 + Math.floor(i / 5) * 0.12, -0.12 + Math.floor(i / 5) * 0.12, { cast: false })));
  bakeStatic(g);
  g.userData.debris = ['#e2483e', '#fff6e6', '#c9a06a', '#ff8a1c', '#e8322c'];
  return g;
}
export function makeBeehive() {
  const g = new THREE.Group(); const wood = M('#ffffff', { map: tx().plank, roughness: 0.75 });
  for (const [x, z] of [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]]) g.add(mk(cyl(0.035, 0.035, 0.5, 6), wood, x, 0.25, z));
  g.add(mk(rbox(0.74, 0.08, 0.74, 0.03), wood, 0, 0.52, 0));
  const skep = geo('skep', () => {
    const pts = [new THREE.Vector2(0.001, 0.78)];
    for (let i = 24; i >= 0; i--) { const t = i / 24; pts.push(new THREE.Vector2(0.4 * Math.sqrt(Math.max(0, 1 - t * t * 0.92)) + 0.028 * Math.abs(Math.sin(t * Math.PI * 6)), t * 0.78)); }
    return new THREE.LatheGeometry(pts, 32);
  });
  add(g, mk(skep, M('#e3b652', { roughness: 0.9 }), 0, 0.56, 0), mk(rbox(0.16, 0.1, 0.05, 0.02), M('#2a1d10'), 0, 0.64, -0.38));
  const bees = new THREE.Group(); bees.position.y = 0.95; g.add(bees);
  for (let i = 0; i < 5; i++) { const b = mk(sph(0.04, 8, 6), M(i % 2 ? '#ffd23a' : '#2a2216', { roughness: 0.4 }), Math.cos(i * 1.3) * 0.55, Math.sin(i * 2.1) * 0.2, Math.sin(i * 1.3) * 0.55, { cast: false }); bees.add(b); }
  bakeStatic(g, [bees]);
  g.userData = { bees, debris: ['#e3b652', '#c99a3a', '#ffd23a', '#c9a06a'] };
  return g;
}
export function makeFence() {
  const g = new THREE.Group(); const p = paint('#f6f1e6', { clearcoat: 0.3, roughness: 0.6 });
  for (let i = 0; i < 6; i++) { const x = -0.7 + i * 0.28; g.add(mk(rbox(0.11, 0.62, 0.05, 0.02), p, x, 0.38, 0), mk(cone(0.078, 0.12, 4), p, x, 0.75, 0, { r: [0, Math.PI / 4, 0], s: [1, 1, 0.45] })); }
  add(g, mk(rbox(1.62, 0.08, 0.05, 0.02), p, 0, 0.26, 0.05), mk(rbox(1.62, 0.08, 0.05, 0.02), p, 0, 0.55, 0.05));
  bakeStatic(g);
  g.userData.debris = ['#f6f1e6', '#e8e0cf', '#ffffff'];
  return g;
}

export function makeCoin() {
  const g = new THREE.Group(); const inner = new THREE.Group(); inner.position.y = 0.75; g.add(inner);
  const gold = M('#ffc94a', { metalness: 1, roughness: 0.2, emissive: '#8a5200', emissiveIntensity: 0.45 });
  const gold2 = M('#e8a52a', { metalness: 1, roughness: 0.3, emissive: '#6a3c00', emissiveIntensity: 0.35 });
  add(inner, mk(cyl(0.3, 0.3, 0.07, 36), gold, 0, 0, 0, { r: [Math.PI / 2, 0, 0] }),
    mk(geo('coinRim', () => new THREE.TorusGeometry(0.3, 0.035, 10, 36)), gold, 0, 0, 0));
  const leaf = geo('coinLeaf', () => new THREE.ExtrudeGeometry(T.leafShape(0.34, 0.15), { depth: 0.02, bevelEnabled: false }).translate(0, -0.17, 0));
  inner.add(mk(leaf, gold2, 0, 0, 0.034, { cast: false }), mk(leaf, gold2, 0, 0, -0.054, { cast: false }));
  g.add(blobShadow(0.7, 0.7));
  bakeStatic(inner);
  g.userData = { inner };
  return g;
}

// Hideout: a leafy hedge arch you drive under.
export function makeHedgeArch() {
  const g = new THREE.Group();
  const greens = ['#3f8a3a', '#4c9a40', '#357a34', '#5aa84a'];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * i / 10; const r = 0.55 + (i % 3) * 0.08;
    g.add(mk(noisyIco(r, 2, 0.18, i + 1), M(greens[i % 4], { roughness: 0.95 }), Math.cos(a) * 2.25, 0.2 + Math.sin(a) * 2.35, 0));
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) g.add(mk(noisyIco(0.6, 2, 0.2, 20 + k), M(greens[k], { roughness: 0.95 }), sx * (2.4 + k * 0.4), 0.45, (k - 1) * 0.5));
  const fl = ['#ffffff', '#ffd6e8', '#fff07a'];
  for (let i = 0; i < 16; i++) { const a = Math.PI * (0.05 + 0.9 * i / 15); g.add(mk(sph(0.07, 8, 6), M(fl[i % 3], { roughness: 0.6 }), Math.cos(a) * 2.25, 0.2 + Math.sin(a) * 2.35 + 0.35, -0.45 + (i % 2) * 0.9, { cast: false })); }
  const ring = new THREE.Mesh(geo('hideRing', () => new THREE.RingGeometry(1.3, 1.6, 48).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ color: '#9cff7a', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.position.y = 0.03; g.add(markNoAO(ring));
  bakeStatic(g);
  g.userData = { ring };
  return g;
}

// ---------- roadside props ----------
const pick = (R, arr) => arr[Math.floor(R() * arr.length)];

export function makeHouse(R) {
  if (!SCN.Cottage_A) return procHouse(R);
  return scnInstance(R() < 0.5 ? 'Cottage_A' : 'Cottage_B', 0.95 + R() * 0.12, {
    Wall: pick(R, ['#f6ead3', '#fbe3d5', '#e8f0dc', '#f3e2c4', '#e0ecf2', '#fff4e0']),
    Roof: pick(R, ['#d0463c', '#3f7fc9', '#4f9a5a', '#d98b2b', '#8a5ac0', '#c95a7a']),
    Shutter: pick(R, ['#3f8fd6', '#4f9a5a', '#d0463c', '#e0a02a', '#7a5ac0']),
    Door: pick(R, ['#8a5a36', '#3f6fb0', '#b0433a', '#4f8a4a']),
  });
}
function procHouse(R) {
  const g = new THREE.Group();
  const wall = pick(R, ['#f6ead3', '#fbe3d5', '#e8f0dc', '#f3e2c4', '#e0ecf2']);
  const roof = pick(R, ['#d0463c', '#3f7fc9', '#4f9a5a', '#d98b2b', '#8a5ac0']);
  const W = 2.8 + R() * 0.6, D = 2.4, H = 1.9;
  add(g, mk(rbox(W, H, D, 0.12), M(wall, { roughness: 0.9 }), 0, H / 2, 0),
    mk(rbox(W + 0.2, 0.2, D + 0.2, 0.06), M('#bfae92', { roughness: 0.9 }), 0, 0.1, 0));
  const rp = paint(roof, { roughness: 0.45, clearcoat: 0.4 });
  const slope = 0.62, half = D / 2 + 0.35, len = half / Math.cos(slope);
  for (const sz of [-1, 1]) g.add(mk(rbox(W + 0.5, 0.2, len, 0.08), rp, 0, H + Math.sin(slope) * len / 2 - 0.02, sz * (half / 2 - 0.05), { r: [sz * slope, 0, 0] }));
  const gable = geo('gable' + W.toFixed(2), () => { const s = new THREE.Shape(); s.moveTo(-D / 2, 0); s.lineTo(D / 2, 0); s.lineTo(0, Math.tan(slope) * D / 2); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: W - 0.02, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-(W - 0.02) / 2, 0, 0); });
  g.add(mk(gable, M(wall, { roughness: 0.9 }), 0, H, 0));
  g.add(mk(rbox(0.36, 0.7, 0.36, 0.05), M('#a8664a', { roughness: 0.85 }), W * 0.28, H + 0.75, -0.3));
  // front faces +z: door, windows (warm, lit for golden hour)
  add(g, mk(rbox(0.62, 1.1, 0.08, 0.04), M('#8a5a36', { roughness: 0.6 }), -0.4, 0.6, D / 2 + 0.02),
    mk(sph(0.04, 8, 6), M('#ffd25a', { metalness: 1, roughness: 0.3 }), -0.2, 0.6, D / 2 + 0.08, { cast: false }));
  for (const wx of [0.55, -1.05]) {
    if (wx < 0 && W < 3) continue;
    add(g, mk(rbox(0.62, 0.55, 0.06, 0.03), glow('#ffcf7a', 1.2), wx + (wx > 0 ? 0.25 : 0), 1.05, D / 2 + 0.02, { cast: false }),
      mk(rbox(0.74, 0.08, 0.14, 0.03), M('#ffffff', { roughness: 0.7 }), wx + (wx > 0 ? 0.25 : 0), 0.74, D / 2 + 0.06),
      mk(rbox(0.66, 0.12, 0.14, 0.04), M(pick(R, ['#ff7aa8', '#ffcf3a', '#e8464a']), { roughness: 0.7 }), wx + (wx > 0 ? 0.25 : 0), 0.82, D / 2 + 0.08, { cast: false }));
  }
  g.add(mk(rbox(1.0, 0.06, 0.9, 0.03), M('#cdbfa3', { roughness: 0.9 }), -0.4, 0.03, D / 2 + 0.5));
  return g;
}

function canopyTree(R, leafColors, fruit, h = 1.6) {
  const g = new THREE.Group();
  g.add(mk(cyl(0.15, 0.24, h, 10), M('#ffffff', { map: tx().bark, roughness: 0.95 }), 0, h / 2, 0));
  const n = 3 + Math.floor(R() * 2);
  for (let i = 0; i < n; i++) {
    const r = 0.95 + R() * 0.5, a = i / n * Math.PI * 2 + R();
    g.add(mk(noisyIco(r, 2, 0.16, Math.floor(R() * 40)), M(pick(R, leafColors), { roughness: 0.92 }), Math.cos(a) * 0.55, h + 0.5 + R() * 0.6, Math.sin(a) * 0.55));
  }
  if (fruit) for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2, e = R() * 1.1 - 0.2;
    g.add(mk(sph(0.11, 12, 8), M(fruit, { roughness: 0.4 }), Math.cos(a) * Math.cos(e) * 1.35, h + 0.8 + Math.sin(e) * 1.1, Math.sin(a) * Math.cos(e) * 1.35, { cast: false }));
  }
  const s = 0.85 + R() * 0.4; g.scale.setScalar(s);
  return g;
}
const FRUIT = ['#e8322c', '#ff8a1c', '#ffb38a', '#c74bd0', '#ffd23a'];
export const makeBlossomTree = (R) => SCN.Tree_Blossom ? scnInstance('Tree_Blossom', 0.85 + R() * 0.35) : canopyTree(R, ['#ffb7cf', '#ffc6da', '#f7a1c0', '#ffd3e2'], null, 1.7);
export const makeRoundTree = (R) => SCN.Tree_Round ? scnInstance(R() < 0.5 ? 'Tree_Round' : 'Tree_Round2', 0.85 + R() * 0.4) : canopyTree(R, ['#4c9a40', '#3f8a3a', '#5aa84a'], null);
export const makeFruitTree = (R) => SCN.Tree_Fruit ? scnInstance('Tree_Fruit', 0.9 + R() * 0.3, { Fruit: pick(R, FRUIT) }) : canopyTree(R, ['#4c9a40', '#3f8a3a', '#5aa84a'], pick(R, FRUIT), 1.3);

export function makeLamp(R) {
  const g = new THREE.Group(); const metal = M('#2f4a3c', { metalness: 0.6, roughness: 0.4 });
  add(g, mk(cyl(0.07, 0.11, 0.25, 10), metal, 0, 0.12, 0), mk(cyl(0.045, 0.05, 2.3, 10), metal, 0, 1.3, 0),
    mk(rbox(0.32, 0.34, 0.32, 0.05), metal, 0, 2.55, 0), mk(sph(0.12, 14, 10), glow('#ffd690', 2.2), 0, 2.53, 0, { cast: false }),
    mk(cone(0.24, 0.18, 4), metal, 0, 2.8, 0, { r: [0, Math.PI / 4, 0] }));
  const basket = new THREE.Group(); basket.position.set(0.32, 1.85, 0); g.add(basket);
  add(basket, mk(geo('basket', () => new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), M('#8a5a36'), 0, 0, 0),
    mk(rbox(0.04, 0.04, 0.34, 0.01), metal, -0.16, 0.04, 0, { r: [0, Math.PI / 2, 0] }));
  for (let i = 0; i < 7; i++) basket.add(mk(sph(0.07, 8, 6), M(pick(R, ['#ff7aa8', '#ffffff', '#ffcf3a', '#b07cff']), { roughness: 0.6 }), Math.cos(i) * 0.13, 0.04 + (i % 2) * 0.05, Math.sin(i) * 0.13, { cast: false }));
  return g;
}
export function makeCafe(R) {
  const g = new THREE.Group(); const metal = M('#ffffff', { metalness: 0.3, roughness: 0.4 });
  add(g, mk(cyl(0.38, 0.38, 0.05, 20), metal, 0, 0.72, 0), mk(cyl(0.03, 0.03, 0.72, 8), metal, 0, 0.36, 0),
    mk(cyl(0.03, 0.03, 2.1, 8), metal, 0, 1.3, 0),
    mk(cone(1.0, 0.45, 12), M('#ffffff', { map: pick(R, [tx().awningG, tx().awningR, tx().awningB]), roughness: 0.7 }), 0, 2.2, 0));
  for (const a of [0, Math.PI]) add(g, mk(rbox(0.4, 0.06, 0.4, 0.02), metal, Math.cos(a) * 0.62, 0.45, Math.sin(a) * 0.62), mk(rbox(0.4, 0.4, 0.05, 0.02), metal, Math.cos(a) * 0.82, 0.68, Math.sin(a) * 0.62, { r: [0, Math.PI / 2, 0] }));
  g.add(mk(cyl(0.05, 0.04, 0.12, 10), M('#ffffff', { roughness: 0.3 }), 0.1, 0.81, 0.05));
  return g;
}
export function makePlanter(R) {
  const g = new THREE.Group();
  g.add(mk(rbox(1.4, 0.4, 0.5, 0.06), M('#ffffff', { map: tx().plank }), 0, 0.2, 0));
  const col = pick(R, ['#ff7aa8', '#ffcf3a', '#e8464a', '#b07cff', '#ffffff']);
  for (let i = 0; i < 9; i++) {
    g.add(mk(noisyIco(0.15, 1, 0.2, i), M('#4c9a40', { roughness: 0.9 }), -0.55 + i * 0.14, 0.45, (i % 2) * 0.12 - 0.06, { cast: false }),
      mk(sph(0.075, 10, 8), M(i % 3 ? col : '#ffffff', { roughness: 0.6 }), -0.55 + i * 0.14, 0.6, (i % 2) * 0.12 - 0.06, { cast: false }));
  }
  return g;
}
export function makeBench() {
  const g = new THREE.Group(); const wood = M('#ffffff', { map: tx().plank }), metal = M('#2f4a3c', { metalness: 0.6, roughness: 0.4 });
  add(g, mk(rbox(1.5, 0.07, 0.45, 0.02), wood, 0, 0.45, 0), mk(rbox(1.5, 0.4, 0.06, 0.02), wood, 0, 0.72, 0.2, { r: [-0.15, 0, 0] }),
    mk(rbox(0.06, 0.45, 0.45, 0.02), metal, -0.65, 0.22, 0), mk(rbox(0.06, 0.45, 0.45, 0.02), metal, 0.65, 0.22, 0));
  return g;
}

export function makePalm(R) {
  if (SCN.Palm) return scnInstance('Palm', 0.85 + R() * 0.35);
  const g = new THREE.Group(); const bark = M('#ffffff', { map: tx().palmBark, roughness: 0.95 });
  let x = 0, y = 0, tilt = 0; const lean = (R() - 0.5) * 0.5, segs = 7;
  for (let i = 0; i < segs; i++) {
    const h = 0.5, r0 = 0.17 - i * 0.012;
    tilt += lean * 0.12;
    const m = mk(cyl(r0 - 0.012, r0, h + 0.04, 10), bark, x, y + h / 2, 0, { r: [0, 0, -tilt] });
    g.add(m); x += Math.sin(tilt) * h; y += Math.cos(tilt) * h;
  }
  const fr = M('#4f9a3c', { roughness: 0.8, side: THREE.DoubleSide });
  const frondGeo = geo('frond', () => { const s = T.leafShape(1.7, 0.32); const g2 = new THREE.ShapeGeometry(s, 8); const p = g2.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i); p.setZ(i, -0.25 * v * v); } g2.computeVertexNormals(); return g2.rotateX(-Math.PI / 2); });
  for (let i = 0; i < 8; i++) { const f = mk(frondGeo, fr, x, y, 0, { r: [0.25, i / 8 * Math.PI * 2, 0] }); f.rotation.order = 'YXZ'; f.rotation.set(-0.15, i / 8 * Math.PI * 2, 0); g.add(f); }
  for (let i = 0; i < 3; i++) g.add(mk(sph(0.1, 10, 8), M('#6a4a2a', { roughness: 0.7 }), x + Math.cos(i * 2.1) * 0.14, y - 0.12, Math.sin(i * 2.1) * 0.14));
  g.scale.setScalar(0.9 + R() * 0.35);
  return g;
}
export function makeUmbrella(R) {
  const g = new THREE.Group();
  add(g, mk(cyl(0.035, 0.035, 2.0, 8), M('#f6f1e6'), 0, 1.0, 0, { r: [0, 0, 0.15] }),
    mk(cone(1.05, 0.42, 12), M('#ffffff', { map: pick(R, [tx().umbrellaY, tx().umbrellaP, tx().awningB]), roughness: 0.7 }), 0.15, 2.0, 0, { r: [0, 0, 0.15] }),
    mk(rbox(0.8, 0.02, 1.6, 0.01), M(pick(R, ['#3f8fd6', '#ff7aa8', '#ffcf3a', '#4fae5a']), { roughness: 0.9 }), 0.6, 0.012, 0.3, { cast: false }));
  return g;
}
export function makeBeachChair(R) {
  const g = new THREE.Group(); const fabric = M('#ffffff', { map: pick(R, [tx().awningB, tx().awningR]) }), wood = M('#e6c890', { roughness: 0.7 });
  add(g, mk(rbox(0.6, 0.05, 0.9, 0.02), fabric, 0, 0.3, 0), mk(rbox(0.6, 0.05, 0.7, 0.02), fabric, 0, 0.55, 0.55, { r: [-0.9, 0, 0] }),
    mk(rbox(0.05, 0.3, 0.05, 0.01), wood, -0.28, 0.15, -0.4), mk(rbox(0.05, 0.3, 0.05, 0.01), wood, 0.28, 0.15, -0.4),
    mk(rbox(0.05, 0.6, 0.05, 0.01), wood, -0.28, 0.3, 0.45), mk(rbox(0.05, 0.6, 0.05, 0.01), wood, 0.28, 0.3, 0.45));
  return g;
}
export function makeSurfboard(R) {
  const g = new THREE.Group();
  g.add(mk(sph(0.5, 20, 12), paint(pick(R, ['#ff7a2a', '#3fb3a6', '#ffcf3a', '#e8464a'])), 0, 0.9, 0, { s: [0.32, 1.9, 0.06], r: [0.15, 0, 0.1] }));
  return g;
}
// Vertex-shaded copy of a noisy icosahedron: fn(normalDir, out) writes an RGB multiplier.
const _n = new THREE.Vector3();
function shadedIco(key, r, detail, amp, seed, fn) {
  return geo(`sh${key},${r},${detail},${amp},${seed}`, () => {
    const g = noisyIco(r, detail, amp, seed).clone(), p = g.attributes.position, arr = new Float32Array(p.count * 3), c = [1, 1, 1];
    for (let i = 0; i < p.count; i++) { _n.fromBufferAttribute(p, i).normalize(); fn(_n, c, seed); arr.set(c, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
}
// Rocks: lit tops, dark undersides, moss creeping over the upper faces.
function rockShade(n, c, seed) {
  const k = 0.62 + 0.5 * THREE.MathUtils.smoothstep(n.y, -0.6, 0.8);
  const moss = THREE.MathUtils.smoothstep(n.y + 0.35 * smoothNoise(n.x * 2, n.y * 2, n.z * 2, seed + 4), 0.35, 0.75);
  c[0] = k * (1 - 0.3 * moss); c[1] = k * (1 + 0.12 * moss); c[2] = k * (1 - 0.45 * moss);
}
// Roadside shrub for instancing: a cluster of leafy puffs, shaded dark underneath and sunlit on top.
export function bushGeo() {
  return geo('bushCluster', () => {
    const parts = [[0, 0.1, 0, 0.62], [0.42, 0.02, 0.12, 0.46], [-0.4, 0.0, -0.08, 0.48], [0.08, 0.02, 0.42, 0.44], [-0.1, 0.0, -0.42, 0.44], [0.12, 0.42, 0.02, 0.42]];
    const geos = parts.map(([x, y, z, r], i) => shadedIco('bush', 1, 1, 0.22, i, (n, out) => {
      const k = 0.5 + 0.62 * THREE.MathUtils.smoothstep(n.y, -0.8, 0.9); out[0] = k * 0.95; out[1] = k; out[2] = k * 0.85;
    }).clone().scale(r, r * 0.9, r).translate(x, y, z));
    const g = mergeGeometries(geos.map((q) => q.toNonIndexed()), false);
    for (const q of geos) q.dispose();
    // shade the whole clump by height too, so the cluster reads as one shrub
    const p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) { const k = 0.7 + 0.4 * THREE.MathUtils.smoothstep(p.getY(i), -0.4, 0.8); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    return g;
  });
}
export function makeRock(R, color) {
  const g = new THREE.Group(); const c = color || pick(R, ['#8a8478', '#7d776c', '#968f82']);
  const s = 0.5 + R() * 0.9, m = M(c, { roughness: 0.95, vertexColors: true });
  g.add(mk(shadedIco('rock', 1, 2, 0.28, Math.floor(R() * 50), rockShade), m, 0, s * 0.35, 0, { s: [s * (1 + R() * 0.5), s * 0.7, s] }));
  if (R() < 0.6) g.add(mk(shadedIco('rock', 1, 1, 0.3, Math.floor(R() * 50), rockShade), m, s * 0.8, s * 0.2, s * 0.3, { s: s * 0.45 }));
  return g;
}
export function makeHayBale(R) {
  const g = new THREE.Group();
  g.add(mk(cyl(0.55, 0.55, 0.9, 20), M('#e3c06a', { roughness: 0.95 }), 0, 0.55, 0, { r: [0, R() * 3, Math.PI / 2] }));
  return g;
}
export function makeFenceRun(len) {
  const g = new THREE.Group(); const wood = M('#ffffff', { map: tx().plank, roughness: 0.85 });
  for (let z = 0; z <= len; z += 2) g.add(mk(rbox(0.12, 0.85, 0.12, 0.03), wood, 0, 0.42, -z));
  for (const y of [0.35, 0.68]) g.add(mk(cyl(0.04, 0.04, len, 6, Math.ceil(len)), wood, 0, y, -len / 2, { r: [Math.PI / 2, 0, 0] }));
  return g;
}
export function makeBarn() {
  const g = new THREE.Group(); const red = M('#ffffff', { map: tx().barn, roughness: 0.85 });
  add(g, mk(rbox(3.4, 2.4, 3.0, 0.1), red, 0, 1.2, 0),
    mk(rbox(1.4, 1.7, 0.08, 0.04), M('#f4efe6'), 0, 0.85, 1.52), mk(rbox(1.2, 0.08, 0.06, 0.02), M('#8a3a30'), 0, 0.85, 1.58, { r: [0, 0, 0.9] }));
  for (const s of [-1, 1]) g.add(mk(rbox(3.8, 0.2, 2.0, 0.06), M('#5a5a60', { roughness: 0.6 }), 0, 2.85, s * 0.78, { r: [s * 0.65, 0, 0] }));
  return g;
}
export function makePine(R) {
  if (SCN.Pine) return scnInstance('Pine', 0.9 + R() * 0.6);
  const g = new THREE.Group(); const c = M(pick(R, ['#2f6b3a', '#356f3f', '#2a5f34']), { roughness: 0.9 });
  g.add(mk(cyl(0.12, 0.16, 0.8, 8), M('#ffffff', { map: tx().bark }), 0, 0.4, 0));
  for (let i = 0; i < 3; i++) g.add(mk(cone(1.0 - i * 0.24, 1.3, 10), c, 0, 1.2 + i * 0.75, 0));
  g.scale.setScalar(0.9 + R() * 0.6);
  return g;
}
export function makeLighthouse() {
  const g = new THREE.Group();
  add(g, mk(noisyIco(1.6, 2, 0.25, 7), M('#8a8478', { roughness: 0.95 }), 0, 0.2, 0, { s: [1.3, 0.6, 1.3] }),
    mk(cyl(0.6, 0.85, 5.2, 20), M('#ffffff', { map: tx().lighthouse, roughness: 0.6 }), 0, 3.2, 0),
    mk(cyl(0.72, 0.72, 0.12, 20), M('#2a2a30'), 0, 5.85, 0), mk(cyl(0.45, 0.45, 0.7, 16), glow('#fff3c0', 3), 0, 6.25, 0, { cast: false }),
    mk(cone(0.6, 0.6, 16), M('#d9453a', { roughness: 0.5 }), 0, 6.9, 0));
  return g;
}
export function makeMuseum() {
  const g = new THREE.Group(); const stone = M('#e6dcc4', { roughness: 0.85 });
  add(g, mk(rbox(5.2, 0.5, 3.2, 0.05), stone, 0, 0.25, 0), mk(rbox(4.6, 2.6, 2.4, 0.06), M('#d8ccb0', { roughness: 0.9 }), 0, 1.8, -0.2),
    mk(rbox(5.0, 0.3, 3.0, 0.04), stone, 0, 3.25, 0));
  for (let i = 0; i < 5; i++) g.add(mk(cyl(0.18, 0.2, 2.6, 14), stone, -2.0 + i, 1.8, 1.3));
  const ped = geo('pediment', () => { const s = new THREE.Shape(); s.moveTo(-2.6, 0); s.lineTo(2.6, 0); s.lineTo(0, 0.9); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 3.0, bevelEnabled: false }).translate(0, 0, -1.5); });
  g.add(mk(ped, stone, 0, 3.4, 0));
  return g;
}
export function makeGuardRail(len) {
  const g = new THREE.Group(); const metal = M('#c9ccd2', { metalness: 0.7, roughness: 0.35 });
  for (let z = 0; z <= len; z += 2.4) g.add(mk(rbox(0.1, 0.6, 0.1, 0.02), M('#6b6f78'), 0, 0.3, -z));
  g.add(mk(geo('rail' + len, () => new THREE.BoxGeometry(0.06, 0.22, len, 1, 1, Math.ceil(len))), metal, 0.06, 0.5, -len / 2));
  return g;
}
export function makeRunwayLight(color) {
  const g = new THREE.Group();
  add(g, mk(cyl(0.03, 0.04, 0.3, 6), M('#6b6f78'), 0, 0.15, 0), mk(sph(0.08, 10, 8), glow(color, 3.2), 0, 0.33, 0, { cast: false }));
  return g;
}
export function makeWindsock() {
  const g = new THREE.Group();
  add(g, mk(cyl(0.05, 0.06, 3.4, 8), M('#e8e8ec', { metalness: 0.5, roughness: 0.4 }), 0, 1.7, 0),
    mk(cyl(0.12, 0.3, 1.3, 14, 1), M('#ffffff', { map: tx().windsock, roughness: 0.7, side: THREE.DoubleSide }), 0.62, 3.2, 0, { r: [0, 0, Math.PI / 2 + 0.25] }));
  return g;
}
export function makeHangar() {
  const g = new THREE.Group();
  const shell = geo('hangar', () => new THREE.CylinderGeometry(3, 3, 7, 28, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2));
  add(g, mk(shell, M('#b8bcc2', { metalness: 0.6, roughness: 0.4 }), 0, 0, 0),
    mk(rbox(4.0, 2.6, 0.1, 0.03), M('#3a3d44', { roughness: 0.6 }), 0, 1.3, 3.5),
    mk(rbox(4.6, 0.3, 0.12, 0.03), M('#f2c230', { roughness: 0.5 }), 0, 2.75, 3.52));
  return g;
}
export function makeTower() {
  const g = new THREE.Group();
  add(g, mk(cyl(0.7, 0.9, 6, 16), M('#e8e4da', { roughness: 0.8 }), 0, 3, 0),
    mk(cyl(1.3, 1.0, 1.2, 12), glow('#9fd8ff', 0.6), 0, 6.6, 0), mk(cyl(1.45, 1.45, 0.2, 12), M('#3a3d44'), 0, 7.3, 0),
    mk(cyl(0.03, 0.03, 1.2, 6), M('#e8e8ec'), 0, 8, 0), mk(sph(0.1, 10, 8), glow('#ff3b2f', 3), 0, 8.6, 0, { cast: false }));
  return g;
}
export function makePlane(R) {
  const g = new THREE.Group(); const body = paint(pick(R, ['#f4f1ea', '#ffcf3a', '#e8553f']));
  add(g, mk(geo('fuse', () => new THREE.CapsuleGeometry(0.5, 2.6, 8, 20).rotateX(Math.PI / 2)), body, 0, 0.95, 0),
    mk(rbox(5.2, 0.12, 1.0, 0.05), body, 0, 1.15, -0.1),
    mk(rbox(1.8, 0.08, 0.6, 0.03), body, 0, 1.3, 1.7), mk(rbox(0.08, 0.8, 0.7, 0.03), body, 0, 1.65, 1.75),
    mk(sph(0.4, 16, 10), glassMat(), 0, 1.3, -0.9, { s: [0.9, 0.7, 1.2], cast: false }),
    mk(rbox(0.1, 1.2, 0.12, 0.04), M('#2a2a30'), 0, 0.95, -2.05),
    mk(cyl(0.04, 0.04, 0.5, 6), M('#2a2a30'), -0.8, 0.45, -0.2), mk(cyl(0.04, 0.04, 0.5, 6), M('#2a2a30'), 0.8, 0.45, -0.2),
    mk(cyl(0.18, 0.18, 0.14, 14), M('#1d1d21'), -0.8, 0.18, -0.2, { r: [0, 0, Math.PI / 2] }), mk(cyl(0.18, 0.18, 0.14, 14), M('#1d1d21'), 0.8, 0.18, -0.2, { r: [0, 0, Math.PI / 2] }));
  return g;
}

export function makeCloud(R) {
  if (SCN.Cloud_1) return scnInstance(pick(R, ['Cloud_1', 'Cloud_2', 'Cloud_3']), 1.2 + R() * 0.7);
  const g = new THREE.Group(); const m = M('#ffffff', { roughness: 1, emissive: '#ffe9cc', emissiveIntensity: 0.35, fog: false });
  const n = 5 + Math.floor(R() * 4);
  for (let i = 0; i < n; i++) g.add(mk(noisyIco(1, 2, 0.12, i), m, (i - n / 2) * 2.2 + R(), R() * 1.4, R() * 2, { s: 2.2 + R() * 1.8, cast: false }));
  g.traverse((o) => { if (o.isMesh) o.receiveShadow = false; });
  return g;
}
// Distant hills: sunlit grassy crowns, darker woods in patches, and clumps of round trees on the woods.
const HILL_TREE = ['#2f6b34', '#3a7a3a', '#2a5f30', '#4a8a3c'];
export function makeHill(R, color) {
  const g = new THREE.Group(), seed = Math.floor(R() * 60);
  const sx = 30 + R() * 30, sy = 22 + R() * 22, sz = 26 + R() * 20;
  const base = new THREE.Color(color), lite = base.clone().offsetHSL(0.03, 0.04, 0.1), wood = base.clone().offsetHSL(0.01, -0.05, -0.17);
  const geom = noisyIco(1, 3, 0.18, seed).clone(), p = geom.attributes.position, col = new Float32Array(p.count * 3), v = new THREE.Vector3(), c = new THREE.Color();
  const forest = (n) => smoothNoise(n.x * 1.6, n.y * 1.6, n.z * 1.6, seed + 7);
  const spots = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); _n.copy(v).normalize();
    const f = THREE.MathUtils.smoothstep(forest(_n), 0.05, 0.3);
    c.copy(base).lerp(lite, THREE.MathUtils.smoothstep(_n.y, 0.2, 0.9) * 0.8).lerp(wood, f * 0.85);
    c.multiplyScalar(0.8 + 0.2 * THREE.MathUtils.smoothstep(_n.y, -0.4, 0.3));
    col.set([c.r, c.g, c.b], i * 3);
    if (f > 0.6 && _n.y > 0.15 && _n.z > -0.2) spots.push(v.clone());
  }
  geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(mk(geom, M('#ffffff', { roughness: 1, vertexColors: true }), 0, 0, 0, { s: [sx, sy, sz], cast: false }));
  const treeMat = M('#ffffff', { roughness: 0.95, vertexColors: true });
  const step = Math.max(1, Math.floor(spots.length / 34));
  for (let i = 0; i < spots.length; i += step) {
    const s = spots[i], tc = new THREE.Color(pick(R, HILL_TREE));
    const tg = shadedIco('htree' + tc.getHexString(), 1, 1, 0.22, i % 6, (n, out) => {
      const k = 0.55 + 0.6 * THREE.MathUtils.smoothstep(n.y, -0.7, 0.9); out[0] = tc.r * k; out[1] = tc.g * k; out[2] = tc.b * k;
    });
    const r = 1.6 + R() * 1.6;
    g.add(mk(tg, treeMat, s.x * sx, s.y * sy + r * 0.55, s.z * sz, { s: [r, r * 1.15, r], cast: false }));
  }
  return g;
}
