// Renderer: owns the Three.js scene. Pure function of game state in -> pixels out.
import * as THREE from 'three';
import { GradeShader } from './gfx/shaders.js'; // must load first: patches the shared vertex chunk
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as T from './gfx/textures.js';
import * as Mo from './gfx/models.js';
import { makeWorld } from './gfx/world.js';
import { makeFx } from './gfx/fx.js';
import { zoneAt } from './core.js';

const FOG = { plaza: '#f0d9b2', beach: '#e2e3cf', orchard: '#eed7a8', cliff: '#d8dad2', airport: '#e5e0d0' };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function makeRenderer(canvas) {
  const params = new URLSearchParams(location.search);
  let quality = params.get('q') || 'auto';
  // Phones (iPhone Safari above all) have far less graphics memory than a laptop and kill
  // the tab when a page asks for too much, so they get a lighter pipeline by default.
  const phone = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (quality === 'auto' && phone) quality = 'phone';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: phone ? 'default' : 'high-performance' });
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    window.__rrFail?.('The graphics chip stopped the game (WebGL context lost), usually from running out of memory.');
  });
  // Half-float render targets need a colour-buffer extension; without it the frame stays blank.
  const canFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  let pixelRatio = Math.min(quality === 'high' ? 1.5 : quality === 'low' ? 0.75 : 1, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  T.TEX.aniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.1, 1500);
  scene.fog = new THREE.Fog(FOG.plaza, 70, 360);

  // --- sky + image-based lighting ---
  const sky = new Sky(); sky.scale.setScalar(5000); sky.userData.noAO = true; scene.add(sky);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(5000); envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envEl = -1;
  const sunDir = new THREE.Vector3();
  function setSky(elev, heatT) {
    sunDir.setFromSphericalCoords(1, Math.PI / 2 - elev, 4.15);
    for (const s of [sky, envSky]) {
      const u = s.material.uniforms;
      u.turbidity.value = 2.6 + heatT * 5; u.rayleigh.value = 0.9 + heatT * 1.8;
      u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.85; u.sunPosition.value.copy(sunDir);
    }
    if (Math.abs(elev - envEl) > 0.015) {
      envEl = elev;
      const old = envRT; envRT = pmrem.fromScene(envScene, 0, 0.1, 10000);
      applyEnv(scene); if (old) old.dispose();
    }
  }
  // Sky reflections only where they read (paint, chrome, glass, gold, water). Sampling the
  // environment on every matte surface was the single biggest per-pixel cost on laptop GPUs.
  const shiny = (m) => m.isMeshStandardMaterial && (m.isMeshPhysicalMaterial || m.metalness > 0.3 || m.roughness < 0.25);
  function applyEnv(root) {
    if (!envRT) return;
    root.traverse((o) => {
      if (!o.material) return;
      for (const m of [].concat(o.material)) if (shiny(m) && m.envMap !== envRT.texture) { m.envMap = envRT.texture; m.needsUpdate = true; }
    });
  }

  const sun = new THREE.DirectionalLight('#ffe4bf', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality === 'phone' || quality === 'low' ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 26, bottom: -26, near: 1, far: 120 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#c3dcff', '#6f7c4c', 1.15);
  scene.add(hemi);
  const sirens = [new THREE.PointLight('#ff3b2f', 0, 10, 2), new THREE.PointLight('#3a6bff', 0, 10, 2)];
  for (const l of sirens) scene.add(l);

  const world = makeWorld(scene);
  const fx = makeFx(scene);

  // --- player ---
  const player = new THREE.Group(); scene.add(player);
  const kart = Mo.makeKart({ body: '#e8553f', trim: '#fff1d6', petal: '#ffffff' });
  const fox = Mo.makeFox();
  const rig = new THREE.Group(); rig.add(kart, fox); player.add(rig, Mo.blobShadow(1.7, 2.6));
  const playerPaint = kart.userData.body;

  // --- pooled game objects ---
  function buildFor(o) {
    const root = new THREE.Group();
    let model;
    if (o.type === 'pursuer') { model = o.kind === 'copter' ? Mo.makeCopter() : o.kind === 'truck' ? Mo.makeTruck() : Mo.makeVan(); model.rotation.y = Math.PI; }
    else if (o.type === 'breaker') model = { crate: Mo.makeCrate, stall: Mo.makeStall, beehive: Mo.makeBeehive, fence: Mo.makeFence }[o.kind]();
    else if (o.type === 'coin') model = Mo.makeCoin();
    else if (o.type === 'cooldown') model = Mo.makeHedgeArch();
    else model = new THREE.Group();
    root.add(model); root.userData.model = model; root.userData.phase = Math.random() * 10;
    return root;
  }
  const pool = new Map();

  // --- post-processing ---
  const rt = new THREE.WebGLRenderTarget(1, 1, {
    type: canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: quality === 'high' ? 4 : quality === 'auto' ? 2 : 0,
  });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // Screen-space AO re-renders the whole scene and holds extra full-screen buffers even
  // when switched off, so it is only built on a real GPU (?q=high).
  let gtao = null;
  if (quality === 'high') {
    gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.5, thickness: 1, scale: 1, samples: 12, distanceFallOff: 1 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 });
    gtao.blendIntensity = 0.95;
    // Transparent/fx objects must not write into the AO pass's depth/normal render.
    const baseOverride = gtao.renderOverride.bind(gtao);
    gtao.renderOverride = (...args) => {
      const hidden = [];
      scene.traverse((n) => { if (n.userData.noAO && n.visible) { n.visible = false; hidden.push(n); } });
      baseOverride(...args);
      for (const n of hidden) n.visible = true;
    };
    composer.addPass(gtao);
  }
  // Bloom renders into half-float buffers of its own, so it needs the same extension.
  const bloom = canFloat ? new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 1.15) : null;
  if (bloom) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  let W = 1, H = 1;
  function resize(w, h) {
    W = w; H = h;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // --- shader warm-up so the first van / zone doesn't hitch ---
  {
    const g = world.warmupGroup();
    for (const o of [{ type: 'pursuer', kind: 'nephew' }, { type: 'pursuer', kind: 'truck' }, { type: 'pursuer', kind: 'copter' },
      { type: 'breaker', kind: 'crate' }, { type: 'breaker', kind: 'stall' }, { type: 'breaker', kind: 'beehive' }, { type: 'breaker', kind: 'fence' },
      { type: 'coin' }, { type: 'cooldown' }]) g.add(buildFor(o));
    scene.add(g);
    setSky(0.22, 0);
    renderer.compile(scene, camera);
    scene.remove(g);
  }

  // --- adaptive quality ---
  let perfFrames = 0, perfSum = 0, lastNow = performance.now(), perfDone = quality !== 'auto';
  function adapt() {
    const now = performance.now(), ms = now - lastNow; lastNow = now;
    if (perfDone || document.hidden || ms > 250) return;
    perfFrames++; perfSum += ms;
    if (perfFrames === 120) {
      const avg = perfSum / perfFrames; perfFrames = 0; perfSum = 0;
      // Fallback chain for slow GPUs: drop resolution first, then real-time shadows.
      if (avg > 30 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.25); resize(W, H); }
      else if (avg > 30 && sun.castShadow) { sun.castShadow = false; }
      else perfDone = true;
    }
  }

  const fogCol = new THREE.Color(FOG.plaza), tmpC = new THREE.Color();
  let t = 0, envHeat = -1, frameNo = 0;
  function render(state, dt, mode) {
    adapt();
    t += dt;
    const zone = zoneAt(state.distance);
    const heatT = clamp01(state.heat / 5);
    const speedT = clamp01((state.speed - 11) / 8);

    // golden hour that sinks toward sunset as Heat rises
    const elev = THREE.MathUtils.degToRad(13 - heatT * 8);
    if (Math.abs(heatT - envHeat) > 0.02 || envEl < 0) { envHeat = heatT; setSky(elev, heatT); }
    sun.target.position.set(state.x * 0.5, 0, -14);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 60);
    sun.color.set('#ffe4bf').lerp(tmpC.set('#ff9156'), heatT);
    sun.intensity = 3.1 - heatT * 0.7;
    fogCol.lerp(tmpC.set(FOG[zone.id]).lerp(new THREE.Color('#e9946c'), heatT * 0.6), Math.min(1, dt * 1.2));
    scene.fog.color.copy(fogCol);
    hemi.color.set('#c3dcff').lerp(tmpC.set('#ffb58a'), heatT * 0.6);

    world.update(state.distance, dt);
    if ((++frameNo & 127) === 0) applyEnv(scene); // freshly dressed chunks

    // sync pooled objects
    const seen = new Set();
    const sirenCandidates = [];
    for (const o of state.objects) {
      let obj = pool.get(o);
      if (!obj) { obj = buildFor(o); applyEnv(obj); pool.set(o, obj); scene.add(obj); }
      seen.add(o);
      obj.position.set(o.x, 0, -o.z);
      const m = obj.userData.model, ud = m.userData, ph = obj.userData.phase;
      // once a pursuer has passed the kart it would sweep through the lens; drop it from view
      if (o.type === 'pursuer') obj.visible = o.z > (o.kind === 'copter' ? 1.5 : -2.5);
      if (o.type === 'pursuer') {
        const yaw = Math.max(-0.5, Math.min(0.5, Math.atan2(state.x - o.x, Math.max(2.5, o.z))));
        m.rotation.y = Math.PI + (o.caught ? Math.sin(t * 6 + ph) * 0.3 : yaw);
        const on = Math.sin(t * 14 + ph) > 0;
        ud.sirens.a.emissiveIntensity = on ? 5 : 0.4; ud.sirens.b.emissiveIntensity = on ? 0.4 : 5;
        if (o.kind === 'copter') {
          ud.rotor.rotation.y += dt * 30; ud.tailRotor.rotation.x += dt * 45;
          ud.heli.position.y = 4.4 + Math.sin(t * 1.8 + ph) * 0.18; ud.heli.rotation.x = 0.12; ud.heli.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
        } else {
          for (const w of ud.wheels) w.userData.spin.rotation.x -= dt * 22;
          if (!o.caught && o.z > -4 && o.z < 45) sirenCandidates.push([Math.abs(o.z), o, ud.sirenY, on]);
        }
      } else if (o.type === 'breaker') {
        if (o.broken && !obj.userData.broke) {
          obj.userData.broke = true; obj.visible = false;
          fx.burstDebris(o.x, -o.z, ud.debris, state.speed);
        }
        if (ud.bees) ud.bees.rotation.y += dt * 4;
      } else if (o.type === 'coin') {
        ud.inner.rotation.y += dt * 3.2; ud.inner.position.y = 0.75 + Math.sin(t * 3 + ph) * 0.08;
      } else if (o.type === 'cooldown') {
        ud.ring.material.opacity = 0.25 + Math.sin(t * 4) * 0.12;
      }
    }
    for (const [o, obj] of pool) {
      if (seen.has(o)) continue;
      if (o.type === 'coin' && o.taken) fx.burstSparkle(o.x, 0.9, -o.z);
      scene.remove(obj); pool.delete(o);
    }
    sirenCandidates.sort((a, b) => a[0] - b[0]);
    sirens.forEach((l, i) => {
      const c = sirenCandidates[i];
      if (!c) { l.intensity = 0; return; }
      const [, o, y, on] = c;
      l.position.set(o.x, y + 0.3, -o.z);
      l.color.set(on === (i === 0) ? '#ff3b2f' : '#3a6bff');
      l.intensity = 14;
    });

    // player
    player.position.set(state.x, 0, 0);
    rig.rotation.y = -state.vx * 0.045;
    rig.rotation.z = state.vx * 0.012;
    kart.position.y = Math.sin(t * 19) * 0.012 * (0.3 + speedT);
    for (const w of kart.userData.wheels) w.userData.spin.rotation.x -= state.speed * dt / 0.3;
    for (const w of kart.userData.front) w.rotation.y = -state.vx * 0.06;
    playerPaint.emissive.setRGB(state.hit ? 0.5 * state.caughtFlash : 0, 0, 0);
    const F = fox.userData;
    F.head.rotation.z = -state.vx * 0.03 + Math.sin(t * 2) * 0.03;
    F.head.rotation.y = -state.vx * 0.05;
    F.scarfTail.rotation.x = -0.35 - speedT * 0.35 - Math.sin(t * 15) * 0.12;
    F.tail.rotation.y = Math.sin(t * 3) * 0.25 - state.vx * 0.04;
    F.sprout.rotation.z = Math.sin(t * 7) * 0.2;

    // camera
    if (mode === 'won') {
      const a = t * 0.45;
      camera.position.set(state.x + Math.sin(a) * 5, 2.0, Math.cos(a) * 5);
      camera.lookAt(state.x, 0.9, 0);
      camera.fov = 50;
    } else {
      const shake = state.caughtFlash * 0.18;
      camera.position.set(state.x * 0.55 + (Math.random() - 0.5) * shake, 2.3 + (Math.random() - 0.5) * shake, 5.0 - speedT * 0.35);
      camera.lookAt(state.x * 0.32, 0.9, -10);
      camera.fov = 56 + speedT * 12;
    }
    camera.updateProjectionMatrix();
    fx.setPointScale(H * pixelRatio * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));

    const rx = state.x;
    fx.update(dt, state, zone.id, [[rx - 0.62, 0.7], [rx + 0.62, 0.7]], t);

    grade.uniforms.uBlur.value = speedT * 0.05 + heatT * 0.01;
    grade.uniforms.uHeat.value = heatT;
    grade.uniforms.uTime.value = t;
    grade.uniforms.uHit.value = state.caughtFlash || 0;
    if (bloom) bloom.strength = 0.28 + heatT * 0.25;

    composer.render(dt);
  }

  window.__rr = { renderer, scene, camera, gtao, composer, quality, canFloat };
  return { resize, render };
}
