// Fur on the fox and the repo crew: thin copies of the coat stacked outwards ("shells"), each
// keeping only the strands that reach its height, so they taper to points and fuzz the outline.
// tools/build_chars.py paints how long the coat is everywhere into the U coordinate: bare
// around the eyes and nose, a ruff on the cheeks, a brush of a tail. Each coat is one draw call.
import * as THREE from 'three';

const LONGEST = 0.2;                       // the length that U = 1 stands for
const clock = { value: 0 }, wind = { value: new THREE.Vector3() };
let strands = null;

// Cones scattered over a tile. Red: how far up a strand still is at this point, taller in some
// tufts than others. Green: a shade of its own for every strand.
function strandMap() {
  if (strands) return strands;
  const N = 256, CELLS = 40, px = new Uint8Array(N * N * 4), at = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < CELLS * CELLS; i++) at.push([rnd(), rnd(), rnd(), rnd()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * CELLS, v = y / N * CELLS, cu = Math.floor(u), cv = Math.floor(v);
    let best = 0, tint = 0.5;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = at[((cv + j + CELLS) % CELLS) * CELLS + (cu + i + CELLS) % CELLS];
      const d = Math.hypot(cu + i + c[0] - u, cv + j + c[1] - v) / 0.95;
      const h = (1 - d) * (0.62 + 0.5 * c[2]);
      if (h > best) { best = h; tint = c[3]; }
    }
    const a = x / N * Math.PI * 2, b = y / N * Math.PI * 2;
    const tuft = 0.8 + 0.2 * Math.sin(3 * a + 1.7 * Math.sin(2 * b)) * Math.sin(4 * b + 1.3 * Math.sin(3 * a));
    const k = (y * N + x) * 4;
    px[k] = 255 * Math.min(1, 0.1 + best * 1.12 * tuft); px[k + 1] = 255 * tint; px[k + 3] = 255;
  }
  strands = new THREE.DataTexture(px, N, N);
  strands.wrapS = strands.wrapT = THREE.RepeatWrapping;
  strands.magFilter = THREE.LinearFilter; strands.minFilter = THREE.LinearMipmapLinearFilter;
  strands.generateMipmaps = true; strands.anisotropy = 4; strands.needsUpdate = true;
  return strands;
}

function coatMaterial({ from, along, spread, rim, density }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  m.name = 'Coat';
  const own = {
    uShells: { value: 1 }, uFrom: { value: new THREE.Vector3(...from) }, uAlong: { value: new THREE.Vector3(...along) },
    uSpread: { value: spread }, uDensity: { value: density }, uRim: { value: new THREE.Color(rim[0]).multiplyScalar(rim[1]) },
    uStrands: { value: strandMap() }, uClock: clock, uWind: wind,
  };
  m.userData.shells = own.uShells;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = `uniform float uShells, uSpread, uClock;
uniform vec3 uFrom, uAlong, uWind;
varying vec3 vRoot, vSide;
varying float vUp;
` + s.vertexShader.replace('#include <begin_vertex>', `
vRoot = position; vSide = abs( normal );
vUp = ( float( gl_InstanceID ) + 0.6 ) / uShells;
float hair = uv.x * ${LONGEST};
// combed away from the nose or along the tail, and blown about when there is wind
vec3 lie = uAlong + normalize( position - uFrom ) * uSpread
  + uWind * ( 1.0 + 0.6 * sin( uClock * 17.0 + dot( position, vec3( 19.0, 23.0, 13.0 ) ) ) );
lie -= normal * dot( lie, normal );
vec3 transformed = position + hair * vUp * ( normal * ( 1.0 - 0.38 * vUp ) + lie * vUp );`);
    s.fragmentShader = `uniform sampler2D uStrands;
uniform float uDensity;
uniform vec3 uRim;
varying vec3 vRoot, vSide;
varying float vUp;
` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
vec2 patch2 = vSide.x > max( vSide.y, vSide.z ) ? vRoot.zy : vSide.y > vSide.z ? vRoot.xz : vRoot.xy;
vec4 strand = texture2D( uStrands, patch2 * uDensity );
if ( strand.r < vUp ) discard;
diffuseColor.rgb *= mix( 0.5, 1.16, vUp ) * ( 0.84 + 0.32 * strand.g );`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float edge = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
  totalEmissiveRadiance += uRim * edge * edge * vUp; }`);
  };
  m.customProgramCacheKey = () => 'coat';
  return m;
}

// How each piece is combed, in its own space (y up, facing -z).
const COATS = {
  Head: { from: [0, -0.06, -0.42], along: [0, -0.42, 0.12], spread: 0.62, density: 1.9 },
  Tail: { from: [0, 0, 0], along: [0.42, 0.86, 0.36], spread: 0.1, density: 1.5 },
  FoxBody: { from: [0, 0.8, 0], along: [0, 0, -0.6], spread: 0, density: 2.6 },
  RaccoonHead: { from: [0, -0.06, -0.38], along: [0, -0.4, 0.12], spread: 0.6, density: 2.1 },
};
const grown = { fox: [], raccoon: [], raccoon_lite: [] };

// Grow a coat on one character's meshes. Runs once per file: clones share what it adds.
export function growFur(who, root, rim) {
  const skins = [];
  root.traverse((o) => { if (o.isMesh && /^(Fur|Lite)$/.test(o.material.name) && o.geometry.attributes.uv) skins.push(o); });
  for (const skin of skins) {
    let part = skin;
    while (part && !COATS[part.name]) part = part.parent;
    const from = skin.geometry, uv = from.attributes.uv, index = from.index;
    const haired = [];
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (t.some((v) => uv.getX(v) * LONGEST > 0.004)) haired.push(...t);
    }
    if (!haired.length) continue;
    const geo = new THREE.InstancedBufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'color']) geo.setAttribute(name, from.attributes[name]);
    geo.setIndex(haired);
    geo.instanceCount = 0;
    from.computeBoundingSphere();
    geo.boundingSphere = from.boundingSphere.clone(); geo.boundingSphere.radius += 0.12;
    const comb = COATS[who === 'raccoon_lite' ? 'RaccoonHead' : part ? part.name : 'Head'];
    const coat = new THREE.Mesh(geo, coatMaterial({ ...comb, rim }));
    coat.name = 'Coat';
    coat.position.copy(skin.position); coat.quaternion.copy(skin.quaternion); coat.scale.copy(skin.scale);
    coat.receiveShadow = true; coat.userData.noAO = true;
    coat.layers.set(1);                    // SCENERY_LAYER: left out of the mirror
    // A part that moves carries its coat; a plain mesh gets it alongside, where merging keeps it.
    if (part === skin && skin.name !== 'RaccoonHead' && who === 'fox') {
      coat.position.set(0, 0, 0); coat.quaternion.identity(); coat.scale.set(1, 1, 1); skin.add(coat);
    } else skin.parent.add(coat);
    grown[who].push(coat);
  }
}
// How many layers to draw. More look smoother up close; none at all costs nothing.
export function furLayers(who, n) {
  for (const c of grown[who]) { c.geometry.instanceCount = n; c.material.userData.shells.value = Math.max(1, n); }
}
// The slipstream lays the coat back and sets it shivering.
export function furWind(t, speed) {
  clock.value = t;
  wind.value.set(0, -0.1, 0.75).multiplyScalar(speed);
}
