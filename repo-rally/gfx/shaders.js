// Shader-level tricks shared by every material.
import * as THREE from 'three';

import {centre} from '../route.js';

// Four-metre samples from the rear camera to the last visible road tile.
const track = { value:new Float32Array(46*3) };
const bound = new WeakSet();
export function bindTrack(material) {
  if (!material || bound.has(material)) return;
  bound.add(material);
  const previous=material.onBeforeCompile, key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer) {
    previous.call(this,shader,renderer);
    shader.uniforms.uTrack=track;
    shader.vertexShader='#define FOLLOW_TRACK\nuniform vec3 uTrack[46];\n'+shader.vertexShader;
  };
  material.customProgramCacheKey=()=>key+'|road';
  material.needsUpdate=true;
}
// Indoors, parked: nothing bends.
export function flatTrack(){track.value.fill(0);}
export function updateTrack(root,profile) {
  for(let j=0;j<46;j++){
    const {x,y,bank}=centre(profile,j*4-48);
    track.value[j*3]=x;track.value[j*3+1]=y;track.value[j*3+2]=bank;
  }
  root.traverseVisible(o=>{
    if(Array.isArray(o.material))o.material.forEach(bindTrack);
    else bindTrack(o.material);
  });
}

// "Rolling log"  world: everything ahead of the camera sinks quadratically, so the island curves
// away over a near horizon and things rise into view. Patched into the shared project_vertex chunk,
// so every built-in material bends identically (including the AO pass's normal/depth render).
// Orthographic cameras (the sun's shadow camera) are left unbent, and shadow lookups use the unbent
// world position, so casters and receivers stay consistent.
export const CURVE = 0.0013;
export const CURVE_CLAMP = 120;
THREE.ShaderChunk.project_vertex = /* glsl */`
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelMatrix * mvPosition;
if ( projectionMatrix[ 3 ][ 3 ] < 0.5 ) {
	float curveDz = clamp( mvPosition.z - cameraPosition.z + 3.0, -${CURVE_CLAMP.toFixed(1)}, 0.0 );
	mvPosition.y -= ${CURVE} * curveDz * curveDz;
    #ifdef FOLLOW_TRACK
    // Keep the skyline fixed. The road, contact shadows, particles, traffic and
    // AO depth use the same tangent, independent of which camera is rendering.
    float along = clamp(-mvPosition.z,-48.0,132.0);
    float station=(along+48.)*.25;
    int j=min(44,int(station));
    vec3 road=mix(uTrack[j],uTrack[j+1],station-float(j));
    vec2 offset=road.xy;
    float roll=road.z;
    float influence=1.0-smoothstep(125.0,158.0,abs(mvPosition.z));
    mvPosition.xy += influence*(offset+vec2(0.,roll*clamp(mvPosition.x,-8.,8.)));
    #endif
}
mvPosition = viewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

// Soft fresnel rim on a standard/physical material: the fuzzy "felt" glow cute characters get.
export function withRim(mat, color, strength = 0.45, power = 2.6) {
  const rim = new THREE.Color(color).multiplyScalar(strength);
  mat.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: rim };
    s.uniforms.uRimPow = { value: power };
    s.fragmentShader = 'uniform vec3 uRim;\nuniform float uRimPow;\n' + s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      { float rimF = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
        totalEmissiveRadiance += uRim * pow( rimF, uRimPow ); }`);
  };
  mat.customProgramCacheKey = () => 'rim';
  return mat;
}

// Final display-space pass: speed zoom-blur, late-2000s warm/green grade, vignette, grain.
export const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    rearView: { value: null }, showMirror: { value: true }, mirrorBox: { value: new THREE.Vector4() },
    uBlur: { value: 0 },
    uHood: { value: false },
    uHeat: { value: 0 },
    uTime: { value: 0 },
    uHit: { value: 0 },
    uLines: { value: 0 },
    uClean: { value: 0 },   // in a garage: how far to let go of the street's golden haze
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, rearView;
    uniform vec4 mirrorBox;
    uniform bool showMirror, uHood;
    uniform float uBlur, uHeat, uTime, uHit, uLines, uClean;
    varying vec2 vUv;
    void main() {
      vec2 mirror = (vUv - mirrorBox.xy) / mirrorBox.zw;
      if (showMirror && all(greaterThanEqual(mirror,vec2(0.))) && all(lessThanEqual(mirror,vec2(1.)))) {
        vec3 view = texture2D(rearView,vec2(1.-mirror.x,mirror.y)).rgb;
        gl_FragColor=vec4(pow(view,vec3(.48)),1.);
        return;
      }
      vec2 center = vec2( 0.5, 0.54 );
      vec2 dir = vUv - center;
      float d = length( dir );
      // Keep the bonnet and chase car in focus as scenery streams past.
      float edge = smoothstep(0.19, 0.53, abs(dir.x));
      float road = smoothstep(0.25,0.54, d) * smoothstep(0.10,0.28,abs(dir.x));
      float mask = max(edge,road*.68);
      if (uHood) mask *= smoothstep(.19,.36,vUv.y);
      float amt = uBlur * mask;
      vec3 col = vec3( 0.0 );
      for ( int i = 0; i < 10; i ++ ) {
        float t = float( i ) / 9.0;
        col += texture2D( tDiffuse, vUv - dir * amt * t ).rgb;
      }
      col /= 10.0;
      // slight chromatic fringe toward the edges at speed
      float ca = amt * 0.25;
      col.r = mix( col.r, texture2D( tDiffuse, vUv - dir * ( amt + ca ) ).r, 0.35 );
      col.b = mix( col.b, texture2D( tDiffuse, vUv - dir * max( 0.0, amt - ca ) ).b, 0.35 );

      // speed lines: sparse radial dashes streaming out toward the edges
      if ( uLines > 0.001 ) {
        float a = atan( dir.y, dir.x ) / 6.28318 + 0.5;
        float id = floor( a * 120.0 );
        float h = fract( sin( id * 91.7 ) * 43758.5453 );
        float w = abs( fract( a * 120.0 ) - 0.5 );
        float lane = step( 0.66, h ) * ( 1.0 - smoothstep( 0.05, 0.16, w ) );
        float run = fract( d * 1.7 - uTime * ( 1.6 + h * 1.8 ) + h * 7.0 );
        float dash = smoothstep( 0.0, 0.2, run ) * ( 1.0 - smoothstep( 0.32, 0.55, run ) );
        col += vec3( 1.0, 0.97, 0.9 ) * lane * dash * smoothstep( 0.3, 0.66, d ) * uLines * 0.3;
      }

      float l = dot( col, vec3( 0.299, 0.587, 0.114 ) );
      vec3 shadowTint = vec3( 0.90, 0.99, 0.94 );   // greenish lows
      vec3 highTint = vec3( 1.09, 1.0, 0.80 );      // sepia-gold highs
      col *= mix( mix( shadowTint, highTint, smoothstep( 0.15, 0.85, l ) ), vec3( 1.0 ), uClean );
      col = mix( vec3( l ), col, mix( .80, 1.0, uClean ) );               // drained of colour, bar the paint and the lights
      col = mix( col, col * col * ( 3.0 - 2.0 * col ), .55 );   // deep contrast, no crushed ends
      col = mix( col, col * vec3( 1.12, 0.84, 0.74 ), uHeat * 0.32 );
      col = mix( col, vec3( 1.0, 0.35, 0.25 ), uHit * 0.22 );

      float v = 1.0 - smoothstep( 0.38, 0.95, length( ( vUv - 0.5 ) * vec2( 1.15, 1.0 ) ) );
      col *= mix( 0.56 - uHeat * 0.08, 1.0, v );

      float n = fract( sin( dot( vUv * ( 1.0 + fract( uTime ) ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
      col += ( n - 0.5 ) * 0.022;
      gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
    }`,
};
