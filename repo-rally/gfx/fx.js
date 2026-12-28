// Particles: tire dust, pickup sparkles, falling petals/leaves, breaker debris.
import * as THREE from 'three';
import * as Mo from './models.js';

function pointsSystem(cap, additive) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(cap * 3), size = new Float32Array(cap), alpha = new Float32Array(cap), color = new Float32Array(cap * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 400 } },
    vertexShader: /* glsl */`
      attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
      uniform float uScale; varying float vAlpha; varying vec3 vColor;
      void main() {
        vAlpha = aAlpha; vColor = aColor;
        vec3 transformed = position;
        #include <project_vertex>
        // capped: huge translucent sprites near the camera are pure overdraw on laptop GPUs
        gl_PointSize = min( aSize * uScale / max( 0.1, - mvPosition.z ), 48.0 );
        if ( - mvPosition.z < 1.5 ) vAlpha = 0.0;
      }`,
    fragmentShader: /* glsl */`
      varying float vAlpha; varying vec3 vColor;
      void main() {
        vec2 c = gl_PointCoord - 0.5; float d = length( c );
        float a = smoothstep( 0.5, ${additive ? '0.0' : '0.2'}, d ) * vAlpha;
        if ( a < 0.003 ) discard;
        gl_FragColor = vec4( vColor, a );
      }`,
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.userData.noAO = true;
  const parts = []; for (let i = 0; i < cap; i++) parts.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.2, s1: 1, a: 0.5, r: 1, g: 1, b: 1 });
  let cursor = 0;
  function spawn(p) { const q = parts[cursor]; cursor = (cursor + 1) % cap; Object.assign(q, p); q.life = q.max; return q; }
  function update(dt, worldSpeed, drag = 1.5, grav = 0) {
    for (let i = 0; i < cap; i++) {
      const p = parts[i];
      if (p.life <= 0) { alpha[i] = 0; continue; }
      p.life -= dt;
      const k = Math.exp(-drag * dt);
      p.vx *= k; p.vy = p.vy * k - grav * dt; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += (p.vz + worldSpeed) * dt;
      const t = 1 - Math.max(0, p.life) / p.max;
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      size[i] = p.s0 + (p.s1 - p.s0) * t;
      alpha[i] = p.a * (1 - t) * Math.min(1, t * 8);
      color[i * 3] = p.r; color[i * 3 + 1] = p.g; color[i * 3 + 2] = p.b;
    }
    geo.attributes.position.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aAlpha.needsUpdate = geo.attributes.aColor.needsUpdate = true;
  }
  return { pts, mat, spawn, update };
}

const DUST = { plaza: '#d8cfc0', beach: '#efe0b8', orchard: '#c7a172', cliff: '#c9c2b2', airport: '#b8b8b8' };
const PETALS = {
  plaza: { n: 46, cols: ['#d6a547', '#e2c291', '#ba7434', '#ede4c3'] },
  beach: { n: 0, cols: ['#ffffff'] },
  orchard: { n: 160, cols: ['#f29a3a', '#e8642c', '#f2c23a', '#c9832a'] },
  cliff: { n: 40, cols: ['#c9d86a', '#9ab85a'] },
  airport: { n: 0, cols: ['#ffffff'] },
};

export function makeFx(scene) {
  const dust = pointsSystem(220, false), sparks = pointsSystem(220, true);
  scene.add(dust.pts, sparks.pts);

  // petals
  const PCAP = 140;
  const petalGeo = new THREE.SphereGeometry(0.07, 8, 4).scale(1, 0.18, 0.7);
  // Unlit: tiny petals seen against a bright sky otherwise read as dark specks.
  const petals = new THREE.InstancedMesh(petalGeo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), PCAP);
  petals.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PCAP * 3), 3);
  petals.frustumCulled = false; petals.userData.noAO = true; scene.add(petals);
  const pd = []; for (let i = 0; i < PCAP; i++) pd.push({ x: 0, y: -10, z: 0, ph: Math.random() * 6.3, sp: 0.6 + Math.random() * 0.8, rx: 0, ry: 0 });
  let petalZone = null;
  const resetPetal = (p, anywhere) => {
    p.x = (Math.random() - 0.5) * 34; p.y = anywhere ? Math.random() * 8 : 4 + Math.random() * 5;
    p.z = anywhere ? -Math.random() * 60 + 6 : -30 - Math.random() * 40;
  };

  // debris
  const DCAP = 160;
  const debris = new THREE.InstancedMesh(Mo.rbox(0.2, 0.2, 0.2, 0.04, 2), new THREE.MeshStandardMaterial({ roughness: 0.7 }), DCAP);
  debris.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DCAP * 3), 3);
  debris.castShadow = true; debris.frustumCulled = false; scene.add(debris);
  const dd = []; for (let i = 0; i < DCAP; i++) dd.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, wx: 0, wy: 0, s: 1 });
  let dcur = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();

  function burstDebris(x, z, colors, speed) {
    for (let i = 0; i < 16; i++) {
      const d = dd[dcur]; const idx = dcur; dcur = (dcur + 1) % DCAP;
      Object.assign(d, { life: 1.6, x: x + (Math.random() - 0.5) * 0.6, y: 0.4 + Math.random() * 0.6, z: z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 6, vy: 3 + Math.random() * 5, vz: -speed * (0.4 + Math.random() * 0.4), rx: 0, ry: 0, wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 14, s: 0.6 + Math.random() * 1.1 });
      col.set(colors[i % colors.length]); d.r = col.r; d.g = col.g; d.b = col.b;
    }
    for (let i = 0; i < 10; i++) dust.spawn({ max: 0.9, x, y: 0.4, z, vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 4, s0: 0.5, s1: 2.2, a: 0.45, r: 0.85, g: 0.8, b: 0.7 });
  }
  function burstSparkle(x, y, z, r = 1, g = 0.82, b = 0.35, n = 26) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, s = 2 + Math.random() * 4, h = Math.sqrt(1 - u * u);
      sparks.spawn({ max: 0.5 + Math.random() * 0.4, x, y, z, vx: Math.cos(a) * h * s, vy: u * s + 1.5, vz: Math.sin(a) * h * s, s0: 0.22, s1: 0.04, a: 1.4, r, g, b });
    }
  }

  // Engine smoke from a damaged or wrecked car; `heavy` 0..1 darkens and thickens it.
  function smoke(x, y, z, heavy = 0.5, vz = 0) {
    const g = 0.75 - heavy * 0.5;
    dust.spawn({ max: 1.1 + heavy * 0.8, x: x + (Math.random() - 0.5) * 0.3, y, z, vx: (Math.random() - 0.5) * 0.6, vy: 1.2 + Math.random() * 1.2, vz,
      s0: 0.35, s1: 1.6 + heavy * 1.6, a: 0.35 + heavy * 0.3, r: g, g: g * 0.97, b: g * 0.95 });
  }
  // Metal on metal or tarmac: a short fan of hot sparks.
  function scrape(x, y, z, dir = 0, n = 4) {
    for (let i = 0; i < n; i++) sparks.spawn({ max: 0.25 + Math.random() * 0.3, x, y, z, vx: dir * (1 + Math.random() * 3) + (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2.5, vz: 2 + Math.random() * 6,
      s0: 0.12, s1: 0.02, a: 1.6, r: 1, g: 0.75 + Math.random() * 0.2, b: 0.35 });
  }

  // A fixed pool of rubber strips in road coordinates, also visible in the mirror.
  const capacity=192, strips=[];
  const rubber = new THREE.InstancedMesh(new THREE.PlaneGeometry(.215,1).rotateX(-Math.PI/2),
    new THREE.MeshBasicMaterial({color:0x100f12,transparent:true,opacity:.48,depthWrite:false}),capacity);
  rubber.name='Brake trails';
  rubber.count=0; rubber.frustumCulled=false; rubber.userData.noAO=true;
  scene.add(rubber);
  let previous=null, lastDistance=0;
  function updateTracks(state,wheels) {
    const d=state.distance;
    if(d<lastDistance || d-lastDistance>6) { strips.length=0; previous=null; }
    const slipping=state.speed>13 && (state.braking || state.tires>0 || Math.abs(state.vx)>7 || state.slide>.35 || Math.abs(state.fish)>.3);
    if(slipping && previous && d>lastDistance){
      for(let i=0;i<2;i++){
        const [x,z]=wheels[i], [px,pz]=previous[i];
        const dx=px-x, dz=pz-z+d-lastDistance, center=(px+x)/2;
        if(dz>0 && Math.abs(dx)<2){
          strips.push({x:center,at:(lastDistance+d-pz-z)/2,yaw:Math.atan2(dx,dz),len:Math.hypot(dx,dz)+.012});
        }
      }
    }
    previous=slipping?wheels:null;
    lastDistance=d;
    while(strips.length && (strips.length>capacity || d-strips[0].at>23)) strips.shift();
    rubber.count=strips.length;
    for(let i=0;i<strips.length;i++){
      const a=strips[i];
      q.setFromEuler(e.set(0,a.yaw,0));
      rubber.setMatrixAt(i,m4.compose(v.set(a.x,.009,d-a.at),q,sc.set(1,1,a.len)));
    }
    if(strips.length)rubber.instanceMatrix.needsUpdate=true;
  }

  let dustAcc = 0;
  function update(dt, state, zoneId, wheelsXZ, t) {
    const sp = state.speed;
    updateTracks(state,wheelsXZ);
    // Road spray is thrown up by both rear tyres and lingers after a shower.
    const wet=state.wetness;
    if(wet>0 && sp>8){
      for(const [x,z] of wheelsXZ) if(Math.random()<dt*wet*sp*1.3){
        dust.spawn({max:.37,x,y:.09,z,vx:(Math.random()-.5)*1.6,vy:.9+Math.random(),
          vz:-sp*.39,s0:.13,s1:1.1,a:.32*wet,r:.67,g:.78,b:.84});
      }
    }
    // tire dust
    dustAcc += (1-wet)*dt * sp * (zoneId === 'plaza' ? 0.25 : 0.55) * (1 + Math.abs(state.vx) * 0.15);
    const dc = col.set(DUST[zoneId] || '#cccccc');
    while (dustAcc > 1) {
      dustAcc -= 1;
      for (const [wx, wz] of wheelsXZ) dust.spawn({ max: 0.7 + Math.random() * 0.5, x: wx + (Math.random() - 0.5) * 0.2, y: 0.12, z: wz, vx: (Math.random() - 0.5) * 1.2 - state.vx * 0.1, vy: 0.4 + Math.random() * 0.8, vz: -sp * 0.15, s0: 0.2, s1: 0.7 + Math.random() * 0.5, a: 0.4, r: dc.r, g: dc.g, b: dc.b });
    }
    dust.update(dt, sp, 2.2, 0);
    sparks.update(dt, sp, 1.2, 3);

    // petals
    const P = PETALS[zoneId] || PETALS.beach;
    if (zoneId !== petalZone) {
      petalZone = zoneId;
      for (let i = 0; i < PCAP; i++) petals.setColorAt(i, col.set(P.cols[i % P.cols.length]));
      petals.instanceColor.needsUpdate = true;
    }
    const n = Math.min(PCAP, P.n);
    for (let i = 0; i < n; i++) {
      const p = pd[i];
      if (p.y < -1) resetPetal(p, true);
      p.y -= p.sp * dt; p.z += sp * dt; p.x += Math.sin(t * 1.3 + p.ph) * dt * 0.8 + dt * 0.4;
      if (p.y < 0.02 || p.z > 3) resetPetal(p, false); // recycle before they reach the lens
      q.setFromEuler(e.set(t * 2 + p.ph, t * 1.5 + p.ph * 2, Math.sin(t + p.ph)));
      m4.compose(v.set(p.x, p.y, p.z), q, sc.set(1, 1, 1)); petals.setMatrixAt(i, m4);
    }
    petals.count = n; petals.instanceMatrix.needsUpdate = true;

    // debris: only live pieces are drawn (packed to the front of the instance buffer)
    let live = 0;
    for (let i = 0; i < DCAP; i++) {
      const d = dd[i];
      if (d.life <= 0) continue;
      d.life -= dt; d.vy -= 16 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += (d.vz + sp) * dt;
      if (d.y < 0.1) { d.y = 0.1; d.vy *= -0.35; d.vx *= 0.6; d.vz *= 0.6; d.wx *= 0.6; d.wy *= 0.6; }
      d.rx += d.wx * dt; d.ry += d.wy * dt;
      const s = d.s * Math.max(0, Math.min(1, d.life / .35, (3.3-d.z)/1.3));
      if (!s) { d.life = 0; continue; }
      q.setFromEuler(e.set(d.rx, d.ry, 0)); m4.compose(v.set(d.x, d.y, d.z), q, sc.set(s, s, s));
      debris.setMatrixAt(live, m4); debris.setColorAt(live, col.setRGB(d.r, d.g, d.b)); live++;
    }
    debris.count = live;
    debris.visible = live > 0;
    debris.instanceMatrix.needsUpdate = true; debris.instanceColor.needsUpdate = true;
  }
  function setPointScale(s) { dust.mat.uniforms.uScale.value = s; sparks.mat.uniforms.uScale.value = s; }

  for (const p of pd) resetPetal(p, true);
  return { petals, update, burstDebris, burstSparkle, setPointScale, smoke, scrape };
}
