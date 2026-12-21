// Shader-level tricks shared by every material.
import * as THREE from 'three';

// "Rolling log" world: everything ahead of the camera sinks quadratically, so the island curves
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
    uHeat: { value: 0 },
    uTime: { value: 0 },
    uHit: { value: 0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, rearView;
    uniform vec4 mirrorBox;
    uniform bool showMirror;
    uniform float uBlur, uHeat, uTime, uHit;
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
      float amt = uBlur * smoothstep( 0.22, 0.66, d );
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

      float l = dot( col, vec3( 0.299, 0.587, 0.114 ) );
      vec3 shadowTint = vec3( 0.93, 1.02, 0.97 );   // greenish-teal lows
      vec3 highTint = vec3( 1.06, 1.0, 0.86 );      // sepia-gold highs
      col *= mix( shadowTint, highTint, smoothstep( 0.15, 0.85, l ) );
      col = mix( vec3( l ), col, 1.1 );               // a touch more saturation
      col = ( col - 0.5 ) * 1.05 + 0.5;               // a touch more contrast
      col = mix( col, col * vec3( 1.12, 0.84, 0.74 ), uHeat * 0.32 );
      col = mix( col, vec3( 1.0, 0.35, 0.25 ), uHit * 0.22 );

      float v = smoothstep( 0.95, 0.38, length( ( vUv - 0.5 ) * vec2( 1.15, 1.0 ) ) );
      col *= mix( 0.72 - uHeat * 0.08, 1.0, v );

      float n = fract( sin( dot( vUv * ( 1.0 + fract( uTime ) ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
      col += ( n - 0.5 ) * 0.022;
      gl_FragColor = vec4( clamp( col, 0.0, 1.0 ), 1.0 );
    }`,
};
