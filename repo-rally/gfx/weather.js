// The Most Wanted look: wet asphalt, light smeared along it, a low torn overcast, and showers.
//
// Every surface material named 'Pavement' goes through wetRoad(): puddles darken it and polish it
// so the sky shines in them. On a fast GPU it also gets a true reflection. The scene is drawn a
// second time standing on its head (see renderReflection in render.js); the shared vertex shader
// bends it along the road like everything else, so it lines up on hills and bends. Slower GPUs
// get the polish and the light streaks, which cost next to nothing.
import * as THREE from 'three';
import * as T from './textures.js';
import { streetAt, passingWidth, SPUR, bypassAt, tunnelAt, CHUNK, HALF } from '../route.js';
import { zoneAt } from '../core.js';

const wet = {
  tPuddle: { value: null }, uWet: { value: 0.5 },
  tMirror: { value: null }, uMirrorOn: { value: 0 }, uInvRes: { value: new THREE.Vector2(1, 1) }, uTimeW: { value: 0 }, uRain: { value: 0 },
};
export const reflection = wet;
let mirrored = false;                 // decided once, before any road material compiles
export function useReflection(on) { mirrored = on; }

export function wetRoad(material, amount = 1) {
  wet.tPuddle.value ||= T.puddleTex();
  const mirror = mirrored;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, wet, { uWetK: { value: amount } });
    s.fragmentShader = `uniform sampler2D tPuddle, tMirror;
uniform float uWet, uWetK, uMirrorOn, uTimeW, uRain;
uniform vec2 uInvRes;
float wetMask;
` + s.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
{ float level = uWet * uWetK, pool = texture2D( tPuddle, vMapUv ).r;
  wetMask = level * mix( 0.42, 1.0, smoothstep( 0.66 - 0.34 * level, 0.86 - 0.34 * level, pool ) );
  roughnessFactor = mix( roughnessFactor, 0.1, wetMask );
  diffuseColor.rgb *= mix( 1.0, mix( 0.66, 0.46, uMirrorOn ), wetMask ); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize( mix( normal, nonPerturbedNormal, wetMask * 0.85 ) );`)
      .replace('#include <opaque_fragment>', `${mirror ? `
if ( uMirrorOn > 0.5 ) {
  vec2 at = gl_FragCoord.xy * uInvRes;
  float rough = 1.0 - wetMask, h = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  at.x += ( normal.x - nonPerturbedNormal.x ) * 0.05 + ( texture2D( tPuddle, vMapUv * vec2( 7.0, 11.0 ) + vec2( uTimeW * 0.7, uTimeW * 1.1 ) ).r - 0.5 ) * 0.011 * uRain;
  vec3 seen = vec3( 0.0 );
  for ( int i = 0; i < 6; i ++ ) seen += texture2D( tMirror, at + vec2( 0.0, ( float( i ) + h - 3.0 ) * ( 0.004 + 0.016 * rough ) ) ).rgb;
  seen = min( seen / 6.0, vec3( 6.0 ) );
  float facing = clamp( dot( nonPerturbedNormal, normalize( vViewPosition ) ), 0.0, 1.0 );
  float shine = ( 0.12 + 0.88 * pow( 1.0 - facing, 3.0 ) ) * wetMask;
  outgoingLight = mix( outgoingLight, seen, min( 0.82, shine ) );
}` : ''}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'wet' + (mirror ? 'M' : '');
  return material;
}

// A dome of torn cloud between the sky and everything else: dark bellies, edges lit by the sun.
export function cloudDome() {
  const uniforms = { tNoise: { value: T.cloudNoise() }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uHeat: { value: 0 }, uStorm: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: true, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tNoise; uniform float uTime, uHeat, uStorm; uniform vec3 uSun; varying vec3 vDir;
      void main() {
        vec3 d = normalize( vDir );
        if ( d.y < 0.004 ) discard;
        vec2 p = d.xz / ( d.y + 0.16 );
        float a = texture2D( tNoise, p * 0.085 + vec2( uTime * 0.0016, 0.0 ) ).r;
        float b = texture2D( tNoise, p * vec2( 0.21, 0.27 ) - vec2( uTime * 0.0031, uTime * 0.0012 ) ).r;
        float mass = a * 0.66 + b * 0.34;
        float cover = smoothstep( 0.30 - 0.12 * uStorm, 0.56 - 0.10 * uStorm, mass );
        float edge = smoothstep( 0.38, 0.52, mass ) * ( 1.0 - smoothstep( 0.52, 0.72, mass ) );
        float glow = pow( max( 0.0, dot( d, normalize( uSun ) ) ), 9.0 );
        vec3 belly = mix( vec3( 0.40, 0.385, 0.37 ), vec3( 0.20, 0.205, 0.215 ), uStorm );
        vec3 lit = mix( vec3( 1.55, 1.24, 0.82 ), vec3( 1.7, 0.86, 0.45 ), uHeat );
        vec3 col = belly * ( 0.62 + 0.75 * b ) + lit * ( edge * ( 0.16 + 0.95 * glow ) + glow * 0.12 );
        float horizon = smoothstep( 0.0, 0.09, d.y );
        gl_FragColor = vec4( col, cover * horizon * 0.94 );
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1300, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.52), mat);
  mesh.renderOrder = -5; mesh.frustumCulled = false; mesh.userData.noAO = true; mesh.userData.sky = true;
  return { mesh, uniforms };
}

// Rain falls in a box that travels with the camera. All motion happens on the GPU.
function rainfall() {
  const N = 520, pos = new Float32Array(N * 6), tip = new Float32Array(N * 2), R = T.rng(91);
  for (let i = 0; i < N; i++) {
    const p = [(R() - 0.5) * 22, R() * 9, -R() * 24 + 3];
    for (let k = 0; k < 2; k++) { pos.set(p, i * 6 + k * 3); tip[i * 2 + k] = k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aTip', new THREE.BufferAttribute(tip, 1));
  const uniforms = { uTime: { value: 0 }, uSpeed: { value: 0 }, uRain: { value: 0 }, uAt: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float aTip; uniform float uTime, uSpeed; uniform vec3 uAt; varying float vA;
      void main(){ vec3 p = position; p.y = mod( p.y - uTime * 15.0, 9.0 ); p.z = mod( p.z + uTime * uSpeed * 0.55 + 21.0, 24.0 ) - 21.0;
        p += vec3( 0.02, 0.5, -0.016 * uSpeed ) * aTip; p += uAt; vA = 1.0 - aTip * 0.85;
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 ); }`,
    fragmentShader: `uniform float uRain; varying float vA; void main(){ gl_FragColor = vec4( 0.86, 0.88, 0.9, vA * 0.34 * uRain ); }`,
  });
  const lines = new THREE.LineSegments(g, mat);
  lines.frustumCulled = false; lines.userData.noAO = true; lines.visible = false;
  return { lines, uniforms };
}

// Lights smeared down the wet road toward the camera. Each is one soft additive card lying on it.
const CARDS = 44;
function streaks() {
  const mat = new THREE.MeshBasicMaterial({ map: T.streakTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: true });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, CARDS);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CARDS * 3), 3);
  mesh.frustumCulled = false; mesh.userData.noAO = true; mesh.renderOrder = 2;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    // A light at (x, y, z) seen from `eye`: put its card where a mirror would show it.
    add(x, y, z, eye, color, strength, width) {
      if (n >= CARDS) return;
      const dx = eye.x - x, dz = eye.z - z, dist = Math.hypot(dx, dz);
      if (dist < 0.8 || dist > 75) return;
      const f = y / (y + eye.y), len = Math.min(9, 0.7 + dist * 0.2 + y * 0.5), fade = 1 - Math.max(0, dist - 45) / 30;
      q.setFromEuler(e.set(0, Math.atan2(dx, dz), 0));
      m4.compose(v.set(x + dx * f, 0.03, z + dz * f), q, s.set(width * (1 + dist * 0.012), 1, len));
      mesh.setMatrixAt(n, m4); mesh.setColorAt(n++, c.set(color).multiplyScalar(strength * fade));
    },
    end() { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; },
  };
}

// Showers come and go: a dry-ish minute, then half a minute of rain that leaves the road shining.
const CYCLE = 105, SHOWER = [46, 82];
export function makeWeather(scene) {
  const rain = rainfall(), glare = streaks();
  scene.add(rain.lines, glare.mesh);
  let t = 0, falling = 0, damp = 0.5, clock = 0;
  return {
    get rain() { return falling; },
    get damp() { return damp; },
    // Jump to a moment of the cycle (screenshots and tests).
    set(at) { t = at; const on = at > SHOWER[0] && at < SHOWER[1]; falling = on ? 1 : 0; damp = on ? 1 : 0.55; },
    update(dt, state, camera, covered, sirens) {
      t = (t + dt) % CYCLE; clock += dt;
      const want = t > SHOWER[0] && t < SHOWER[1] ? 1 : 0;
      falling += (want - falling) * (1 - Math.exp(-dt * 0.5));
      damp += ((want ? 1 : 0.5) - damp) * (1 - Math.exp(-dt * (want ? 0.35 : 0.05)));
      const shown = falling * (1 - covered);
      wet.uWet.value = damp; wet.uTimeW.value = clock; wet.uRain.value = shown;
      rain.lines.visible = shown > 0.02;
      rain.uniforms.uRain.value = shown; rain.uniforms.uTime.value = clock; rain.uniforms.uSpeed.value = state.speed; rain.uniforms.uAt.value.copy(camera.position).setY(0);

      const eye = camera.position, k = 0.35 + 0.65 * damp;
      glare.begin();
      const lamp = (x, y, z, col, a, w) => glare.add(x, y, z, eye, col, a * k, w);
      for (const s of [-1, 1]) lamp(state.x + s * 0.46, 0.51, 1.75, '#ff2a12', state.braking ? 1.1 : 0.5, 0.55);
      if (state.boost > 0.05) for (const s of [-1, 1]) lamp(state.x + s * 0.24, 0.31, 1.85, '#5ab4ff', state.boost * 1.6, 0.8);
      const blink = Math.sin(clock * 14) > 0;
      for (const o of state.objects) {
        if (o.type === 'pursuer' && !o.flies && !o.wrecked && o.z > -1 && !o.apart) {
          const lit = !o.role;
          if (o.oncoming) for (const s of [-1, 1]) lamp(o.x + s * 0.6, 0.8, -o.z + 2.2, '#fff0cf', 1.2, 0.8);
          else for (const s of [-1, 1]) lamp(o.x + s * 0.55, 0.6, -o.z + o.l, '#ff3a1c', 0.45, 0.5);
          if (lit) { lamp(o.x - 0.3, 1.9, -o.z, blink ? '#ff2a1c' : '#200402', 1.5, 1.3); lamp(o.x + 0.3, 1.9, -o.z, blink ? '#040a20' : '#2a62ff', 1.7, 1.3); }
        } else if (o.type === 'traffic' && !o.wrecked && o.z > 0 && !o.apart) for (const s of [-1, 1]) lamp(o.x + s * 0.5, 0.6, -o.z + o.l, '#ff3a1c', 0.5, 0.45);
        else if (o.type === 'blockvan') { lamp(o.x, 1.9, -o.z, blink ? '#ff2a1c' : '#2a62ff', 1.5, 1.6); }
        else if (o.type === 'camera' && o.flash > 0.05) lamp(o.x, 3.8, -o.z, '#ffffff', o.flash * 5, 3);
      }
      // the street lamps, which stand at fixed spots along each stretch (see world.js)
      const from = Math.floor(state.distance / CHUNK);
      for (let i = 0; i < 4; i++) {
        const section = from + i, mid = (section + 0.5) * CHUNK, id = zoneAt(mid).id;
        if (id === 'orchard' || id === 'airport' || tunnelAt(mid)) continue;
        const cut = bypassAt(mid), lane = streetAt(mid, 40);
        for (const side of [-1, 1]) {
          if (side === cut?.side || side === lane?.street.side) continue;
          const z = state.distance - (section * CHUNK + (side < 0 ? 3 : 19));
          if (z < 2) lamp(side * (HALF - 1.26 + (passingWidth(mid,side)?SPUR:0)), 6.2, z, '#ffc37a', 0.55, 1.1);
        }
      }
      glare.end();
    },
  };
}
