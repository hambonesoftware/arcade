// Draws the things that are about to shut: the drawbridge, the rolling gate, and the searchlights
// of a crew that has lost you. The parts are modelled in Blender (tools/build_setpieces.py).
import * as THREE from 'three';
import { M, mk, geo, rbox, district, bakeStatic, markNoAO } from './models.js';
import { BRIDGE, HALF } from '../route.js';
import { gapOf } from '../setpieces.js';
import { BEAM, beamAim, inBeam } from '../manhunt.js';

const lamp = (color, level = 1) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: level, roughness: 0.4 });
const lit = (part, material) => { part?.traverse((o) => { if (o.isMesh) { o.material = material; o.castShadow = false; } }); return part; };
// A part from the kit at a spot, turned about its own post.
function put(root, name, x, y, z, yaw = 0, material = null) {
  const part = district(name);
  if (!part) return null;
  if (material) lit(part, material);
  part.position.set(x, y, z); part.rotation.y = yaw;
  root.add(part);
  return part;
}

// Origin in the middle of the river, at road height.
export function makeBridge() {
  const g = new THREE.Group(), still = new THREE.Group(), L = BRIDGE.leaf;
  const red = lamp('#ff3a22'), flashA = lamp('#ff3a22'), flashB = lamp('#ff3a22'), window = lamp('#ffd58a', 1.1);
  g.add(still);
  put(still, 'BridgeCabin', 9.3, 0, L + 1.7); put(still, 'BridgeCabinGlow', 9.3, 0, L + 1.7, 0, window);
  for (const [x, z] of [[-9.3, L + 1.7], [-9.3, -L - 1.7], [9.3, -L - 1.7]]) put(still, 'BridgeTower', x, 0, z);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) put(still, 'Quay', side * 7.4, 0, end * (L + .4), side < 0 ? Math.PI : 0);
    put(still, 'BridgeSignal', side * 7.9, 0, L + 7);
    put(g, 'BridgeSignalGlowA', side * 7.9, 0, L + 7, 0, flashA); put(g, 'BridgeSignalGlowB', side * 7.9, 0, L + 7, 0, flashB);
  }
  // the stone the leaves hang from, under each end of the road
  for (const end of [-1, 1]) still.add(mk(geo('abutment', () => new THREE.BoxGeometry(15, 1.5, .5)), M('#7d725f'), 0, -.78, end * (L + .24)));
  bakeStatic(still);
  const leaves = [1, -1].map((end) => {
    const leaf = new THREE.Group();
    leaf.position.set(0, -.05, end * L); leaf.rotation.set(0, end > 0 ? 0 : Math.PI, 0, 'YXZ');
    if (!put(leaf, 'BridgeLeaf', 0, 0, 0)) leaf.add(mk(geo('leaf', () => new THREE.BoxGeometry(13.2, .3, L).translate(0, -.1, -L / 2)), M('#3d4145'), 0, 0, 0));
    put(leaf, 'BridgeLeafGlow', 0, 0, 0, 0, red);
    g.add(leaf);
    return leaf;
  });
  g.userData = { leaves, red, flashA, flashB };
  return g;
}
export function updateBridge(o, ud, t) {
  for (const leaf of ud.leaves) leaf.rotation.x = o.lift;
  const live = o.phase !== 'down', on = Math.sin(t * 9) > 0;
  ud.red.emissiveIntensity = live ? 2.5 + 2.5 * Math.sin(t * 12) : .25;
  ud.flashA.emissiveIntensity = live ? (on ? 6 : .2) : .12;
  ud.flashB.emissiveIntensity = live ? (on ? .2 : 6) : .12;
}

// Two arms that roll in from the shoulders.
export function makeGateModel() {
  const g = new THREE.Group(), light = lamp('#ffb02e', 3);
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    if (!put(arm, 'GateArm', 0, 0, 0)) arm.add(mk(rbox(6.6, 1.5, .12, .03), M('#c8321f'), 3.3, .95, 0));
    put(arm, 'GateArmGlow', 0, 0, 0, 0, light);
    arm.scale.x = side; g.add(arm);
    return arm;
  });
  g.userData = { arms, light, debris: ['#c8321f', '#f1ede2', '#f0b323', '#354045'] };
  return g;
}
export function updateGate(o, ud, t) {
  const gap = gapOf(o);
  ud.arms.forEach((arm, i) => { arm.position.x = (i ? 1 : -1) * gap; arm.visible = !(o.smashed & (i ? 2 : 1)); });
  // steady while it waits, flashing once it moves
  ud.light.emissiveIntensity = gap < HALF ? (Math.sin(t * 22) > 0 ? 7 : .6) : 2;
  ud.light.emissive.set(gap < HALF * .45 ? '#ff3a22' : '#ffb02e');
}

// The light each searching unit throws up the road. Drawn apart from the cars, because the chase
// camera leaves out anything behind the kart, and the light is what you need to see.
export function makeBeams(scene) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'), px = x.createImageData(64, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const across = 1 - Math.abs(i / 31.5 - 1), along = j / 127;            // j = 0 is the far end
    const k = Math.min(1, across * 2.6) ** 1.5 * Math.min(1, along * 5) * (.55 + .45 * along), n = (j * 64 + i) * 4;
    px.data[n] = px.data[n + 1] = px.data[n + 2] = 255; px.data[n + 3] = 255 * k;
  }
  x.putImageData(px, 0, 0);
  const map = new THREE.CanvasTexture(c);
  const shape = new THREE.PlaneGeometry(2, BEAM.reach, 2, 14).rotateX(-Math.PI / 2).translate(0, 0, -BEAM.reach / 2);
  const p = shape.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (BEAM.near - p.getZ(i) * BEAM.spread));
  const pool = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map, color: '#fff0c4', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.y = .07; m.visible = false; m.renderOrder = 3; m.frustumCulled = false;
    scene.add(markNoAO(m));
    return m;
  });
  return function update(state) {
    let n = 0;
    if (state.mode !== 'pursuit') for (const o of state.objects) {
      if (n >= pool.length || o.type !== 'pursuer' || o.role !== 'search' || o.wrecked || o.apart || o.wait > 0 || o.z < -45) continue;
      const m = pool[n++], found = inBeam(state, o);
      m.visible = true; m.position.set(o.x, .07, -o.z - o.l); m.rotation.y = -beamAim(state, o);
      m.material.opacity = found ? .85 : .5; m.material.color.set(found ? '#ff9a6a' : '#fff0c4');
    }
    for (; n < pool.length; n++) pool[n].visible = false;
  };
}
