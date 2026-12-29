// Renderer: owns the Three.js scene. Pure function of game state in -> pixels out.
import * as THREE from 'three';
import { GradeShader, bindTrack, updateTrack, flatTrack } from './gfx/shaders.js'; // must load first: patches the shared vertex chunk
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as T from './gfx/textures.js';
import * as Mo from './gfx/models.js';
import { furLayers, furWind } from './gfx/fur.js';
import { makeWorld, SCENERY_LAYER } from './gfx/world.js';
import {makeLift} from './gfx/lift.js';
import {fitParts} from './gfx/parts.js';
import { makeWorkshop } from './gfx/workshop.js';
import { makeFx } from './gfx/fx.js';
import { makeWeather, cloudDome, reflection, useReflection } from './gfx/weather.js';
import { makeBridge, updateBridge, makeGateModel, updateGate, makeBeams } from './gfx/setpieces.js';
import { bridgeOf, deckAt } from './setpieces.js';
import { BRIDGE, underDeck, roadProfile, tunnelDepth, tunnelAt, viaductShade, routeLine, routeSlope } from './route.js';
import { drivingCamera } from './camera.js';
import { guideX,garageSignal,signalColors } from './rally.js';
import { zoneAt } from './core.js';
import { frameArrival } from './arrival.js';

const FOG = { plaza: '#b79a74', beach: '#b9ad8e', orchard: '#bd9f70', cliff: '#a9a696', airport: '#b3a98f' };
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Paint one strip of chevrons in road coordinates. The same vertex shader
// banks and bends them with the asphalt. Traffic still occludes the paint.
function makeDirections(scene){
  const geo=new THREE.BufferGeometry();
  const pos=new THREE.BufferAttribute(new Float32Array(12*12*3),3);
  geo.setAttribute('position',pos);
  const paint=new THREE.MeshBasicMaterial({color:0x65ffcb,side:THREE.DoubleSide,
    transparent:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1,depthWrite:false});
  const marks=new THREE.Mesh(geo,paint);
  marks.name='Hideout arrows';
  marks.layers.set(SCENERY_LAYER);
  marks.frustumCulled=false;
  marks.visible=false;
  scene.add(marks);
  return (s,enabled,signal)=>{
    const target=s.rally?.target;
    marks.visible=!!(enabled&&target&&signal!=='blocked'&&s.distance>target.turn-180);
    if(!marks.visible)return;
    paint.color.set(signalColors[signal]);
    let i=0;
    const point=(d,x)=>pos.setXYZ(i++,guideX(target,d)+x,.047,s.distance-d);
    // Anchor tips to the track, never to the moving car.
    const first=Math.max(-108,Math.ceil((s.distance-target.turn+3)/9)*9);
    for(let t=first;t<108&&target.turn+t<s.distance+95;t+=9){
      const d=target.turn+t;
      for(const x of [-.98,.98]){
        point(d,0);point(d-2.6,x);point(d-4,x);
        point(d,0);point(d-4,x);point(d-1.4,0);
      }
    }
    geo.setDrawRange(0,i);
    pos.needsUpdate=true;
  };
}

const inspectionPoints={
 engine:[0,.83,.98],turbo:[0,.84,.94],exhaust:[0,.32,1.75],
 tyres:[.65,.31,-1.06],suspension:[.65,.46,-1.06],brakes:[.65,.31,-1.06],runflat:[.65,.31,-1.06],
 nitro:[.25,.77,0],gearbox:[0,.64,-.08],aero:[0,.45,-1.15],ram:[0,.31,-1.8],
 scrambler:[0,.93,.62],blackout:[0,.55,-1.35],riptide:[.7,.24,0]
};
export function makeRenderer(canvas) {
  const params = new URLSearchParams(location.search);
  let quality = params.get('q') || 'auto';
  // Phones (iPhone Safari above all) have far less graphics memory than a laptop and kill
  // the tab when a page asks for too much, so they get a lighter pipeline by default.
  const phone = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (quality === 'auto' && phone) quality = 'phone';
  const compact = quality === 'phone';
  const coat = { high: { near: 26, far: 12 }, auto: { near: 20, far: 8 }, low: { near: 14, far: 6 }, phone: { near: 12, far: 5 } }[quality] || { near: 20, far: 8 };
  T.TEX.compact = compact;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: phone ? 'default' : 'high-performance' });
  let lost=false, restoreTimer, recoveryPrompt=false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost=true;
    clearTimeout(restoreTimer);
    restoreTimer=setTimeout(()=>{
      recoveryPrompt=true;
      window.__rrFail?.('Still waiting for WebGL to recover. You can retry now.');
    },15000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    // Three restores its GL state first. Render targets lose their contents.
    clearTimeout(restoreTimer);
    if (pmrem) envEl=-1;
    if (recoveryPrompt) {
      document.getElementById('loading')?.classList.remove('failed');
      window.__rrReady?.();
      recoveryPrompt=false;
    }
    lost=false;
  });
  // Half-float render targets need a colour-buffer extension; without it the frame stays blank.
  const canFloat = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  let tier = quality === 'high' ? 'high' : 'full';
  let pixelRatio = Math.min(quality === 'high' ? 1.5 : quality === 'low' ? 0.75 : 1, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
  renderer.shadowMap.enabled = !compact;
  renderer.shadowMap.type = quality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  T.TEX.aniso = Math.min(compact ? 2 : Infinity, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  const directions=makeDirections(scene);
  const beacon=Mo.glow(signalColors.safe,2).clone();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.1, 1500);
  camera.layers.enable(SCENERY_LAYER);
  scene.fog = new THREE.Fog(FOG.plaza, 46, 300);

  // --- sky + image-based lighting ---
  const sky = new Sky(); sky.scale.setScalar(5000); sky.userData.noAO = true; scene.add(sky);
  const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(5000); envScene.add(envSky);
  // the overcast, in the sky and in what paint and puddles reflect
  const clouds = cloudDome(), envClouds = cloudDome();
  scene.add(clouds.mesh); envScene.add(envClouds.mesh);
  // Reflection-only ground and roadside silhouettes break up the continuous sky
  // on clearcoat and chrome. Captured with the existing sky, never in the chase pass.
  const box = new THREE.BoxGeometry();
  const verge = new THREE.MeshBasicMaterial({ color: 0x374134 });
  function reflector(material, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    envScene.add(mesh);
  }
  reflector(new THREE.MeshBasicMaterial({ color: 0x524c47 }), 0,-3,0, 160,1,160);
  for (const side of [-1,1]) {
    reflector(verge, side*9,0,1, 2,6,17);
    reflector(verge, side*10,1,-5, 3,8,5);
    reflector(verge, side*9,1,6, 2,10,3);
  }
  const pmrem = compact ? null : new THREE.PMREMGenerator(renderer);
  const workshop=makeWorkshop(scene,beacon,renderer,pmrem);
  let inRoom = false, indoors = null;              // the showroom whose reflections the car is wearing
  let envRT = compact ? {texture:T.mobileEnvironment()} : null, envEl = -1;
  const sunDir = new THREE.Vector3();
  function setSky(elev, heatT) {
    sunDir.setFromSphericalCoords(1, Math.PI / 2 - elev, 3.84);
    for (const s of [sky, envSky]) {
      const u = s.material.uniforms;
      u.turbidity.value = 2.6 + heatT * 5; u.rayleigh.value = 0.9 + heatT * 1.8;
      u.mieCoefficient.value = 0.0028; u.mieDirectionalG.value = 0.8; u.sunPosition.value.copy(sunDir);
    }
    for (const c of [clouds, envClouds]) { c.uniforms.uSun.value.copy(sunDir); c.uniforms.uHeat.value = heatT; }
    if (pmrem && Math.abs(elev - envEl) > 0.015) {
      envEl = elev;
      const old = envRT; envRT = pmrem.fromScene(envScene, 0, 0.1, 10000);
      applyEnv(scene); if (old) old.dispose();
    }
  }
  // Sky reflections only where they read (paint, chrome, glass, gold, water). Sampling the
  // environment on every matte surface was the single biggest per-pixel cost on laptop GPUs.
  const shiny = (m) => m.isMeshStandardMaterial && (m.name === 'Pavement' || m.isMeshPhysicalMaterial || m.metalness > 0.3 || m.roughness < 0.25);
  const reflect = (m) => { if (m.envMap !== envRT.texture) { m.envMap = envRT.texture; m.needsUpdate = true; } };
  function applyEnv(root) {
    if (!envRT) return;
    // the next zone's road too, or it changes colour a few seconds after you reach it
    world.roads.forEach(reflect);
    root.traverse((o) => {
      if (!o.material) return;
      for (const m of [].concat(o.material)) if (shiny(m)) reflect(m);
    });
  }

  const sun = new THREE.DirectionalLight('#ffe4bf', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(quality === 'phone' || quality === 'low' ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 26, bottom: -26, near: 1, far: 120 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#c3dcff', '#a28b72', 1.62);
  scene.add(hemi);
  const sirens = [new THREE.PointLight('#ff3b2f', 0, 10, 2), new THREE.PointLight('#3a6bff', 0, 10, 2)];
  for (const l of sirens) scene.add(l);

  // True reflections need a second drawing of the scene, so only real GPUs get them. Whether an
  // 'auto' machine is one is only known after the benchmark; until then it draws them too.
  const canReflect = canFloat && quality !== 'low' && quality !== 'phone';
  useReflection(canReflect);
  const world = makeWorld(scene,beacon), weather = makeWeather(scene);
  const fx = makeFx(scene), beams = makeBeams(scene);
  // The river runs beneath the drawbridge and out to sea, in the same water.
  const river = new THREE.Mesh(new THREE.PlaneGeometry(76, BRIDGE.leaf * 2 + .4, 12, 4).rotateX(-Math.PI / 2), world.ocean.material);
  river.receiveShadow = true; river.visible = false; scene.add(river);

  // --- player ---
  const player = new THREE.Group(); scene.add(player);
  const kart = Mo.makeKart({ body: '#e8553f', trim: '#fff1d6', petal: '#ffffff' });
  const fox = Mo.makeFox();
  const restingPitch=fox.userData.head.rotation.x;
  // The driver is half the size it was modelled at, sat in the left-hand seat of a full-size car.
  if (kart.userData.seat) { fox.position.copy(kart.userData.seat); fox.scale.setScalar(0.5); }
  const rig = new THREE.Group(), under = Mo.blobShadow(1.9, 4.1); rig.add(kart, fox); player.add(rig, under);
  const raise=makeLift(player);
  const hardware=fitParts(kart,()=>{applyEnv(kart);indoors=null;});
  const playerPaint = kart.userData.body;
  const stripes=new Set();
  kart.traverse(o=>{if(o.material?.name==='PaintTrim')stripes.add(o.material);});
  // Deep metallic candy: most of what you see in it is the sky going by.
  if (playerPaint) { playerPaint.color.setRGB(0.62, 0.008, 0.012); playerPaint.metalness = 0.38; playerPaint.roughness = 0.3; playerPaint.clearcoatRoughness = 0.03; playerPaint.envMapIntensity = 1.1; }
  // The Blender wheel origins sit one rolling radius above the road.
  for (const wheel of kart.userData.wheels) wheel.userData.radius = wheel.position.y || .3;

  // --- pooled game objects ---
  function buildFor(o) {
    const root = new THREE.Group();
    let model;
    if (o.type === 'pursuer') { model = o.kind === 'copter' ? Mo.makeCopter() : o.kind === 'truck' ? Mo.makeTruck() : o.kind === 'bruiser' ? Mo.makeBruiser() : Mo.makeVan(o.closeup); }
    else if (o.type === 'traffic') model = Mo.makeTraffic(o.kind, o.color);
    else if (o.type === 'blockvan') model = Mo.makeBlockVan();
    else if (o.type === 'barrier') model = Mo.makeBarrier();
    else if (o.type === 'spikes') model = Mo.makeSpikes();
    else if (o.type === 'breaker') model = Mo.makeBreaker(o.kind, o.side);
    else if (o.type === 'coin') model = Mo.makeCoin();
    else if (o.type === 'camera') model = Mo.makeSpeedCamera(o.side);
    else if (o.type === 'cooldown') model = Mo.makeHedgeArch();
    else if (o.type === 'bridge') model = makeBridge();
    else if (o.type === 'gate') model = makeGateModel();
    else model = new THREE.Group();
    if (tier === 'lite') plainPaint(model);
    root.add(model); root.userData.model = model; root.userData.phase = Math.random() * 10;
    return root;
  }
  const pool = new Map();
  // Slow GPUs: everyone but the player goes without the clearcoat layer, about a sixth of the
  // frame with a full crew around you. Materials are shared, so each is changed only once.
  function plainPaint(model) {
    model.traverse((o) => { if (o.isMesh && o.material.clearcoat > 0) { o.material.clearcoat = 0; o.material.needsUpdate = true; } });
  }

  // --- post-processing ---
  const rt = new THREE.WebGLRenderTarget(1, 1, {
    type: canFloat && !compact ? THREE.HalfFloatType : THREE.UnsignedByteType,
    samples: quality === 'high' ? 4 : quality === 'auto' ? 2 : 0,
  });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // Screen-space AO re-renders the whole scene and holds extra full-screen buffers even
  // when switched off, so it is only built on a real GPU (?q=high).
  let gtao = null;
  if (quality === 'high') {
    gtao = new GTAOPass(scene, camera, 1, 1);
    bindTrack(gtao.normalMaterial);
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
  const bloom = canFloat && !compact ? new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 1.15) : null;
  if (bloom) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  // The rear camera shares the road and moving vehicles. Its small target
  // bypasses the post-processing stack and reuses the main shadow map.
  const rear = new THREE.PerspectiveCamera(28, 3.25, .15, 22);
  const mirror = new THREE.WebGLRenderTarget(phone ? 384 : 640, phone ? 118 : 197);
  grade.uniforms.rearView.value = mirror.texture;
  const mirrorFrame = document.getElementById('mirror');
  const rearFog = new THREE.Fog(0xd8dbe0, 12, 20);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 1, H = 1;
  function renderMirror(state, watching) {
    rear.position.set(state.x,watching?2.1:1.45,-.9);
    const nearest=state.objects.filter(o=>o.type==='pursuer'&&!o.wrecked&&!o.oncoming&&!o.apart&&o.role!=='parked'&&o.z<0&&(!o.flies||!tunnelAt(state.distance+o.z))).sort((a,b)=>b.z-a.z)[0];
    const gap=nearest?-nearest.z:10;
    rear.fov=watching?56:nearest?.flies?46:Math.max(24,Math.min(44,18+62/gap));
    // On a wide road the nearest unit may be lanes away, so turn the glass toward it.
    const back=routeLine(state.route,state.distance-gap)-routeLine(state.route,state.distance);   // where this road was
    const aim=nearest?state.x*.4+nearest.x*.6:state.x-state.u*.22+back;
    if(watching)rear.lookAt(state.x-state.u*.65,2.6,14);
    else rear.lookAt(Math.max(state.x+back-gap*.5,Math.min(state.x+back+gap*.5,aim)),nearest?.flies?2.8:1,gap);
    rear.far=watching?70:22;rearFog.near=watching?30:12;rearFog.far=watching?68:20;
    rear.updateProjectionMatrix();
    const fog=scene.fog, background=scene.background, shadows=renderer.shadowMap.autoUpdate;
    rearFog.color.copy(fog.color);
    scene.fog=rearFog;scene.background=rearFog.color;
    player.visible=sky.visible=clouds.mesh.visible=false;
    const reflecting=reflection.uMirrorOn.value;reflection.uMirrorOn.value=0;
    renderer.shadowMap.autoUpdate=false;
    renderer.setRenderTarget(mirror);
    renderer.render(scene,rear);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate=shadows;
    player.visible=sky.visible=clouds.mesh.visible=true;reflection.uMirrorOn.value=reflecting;
    scene.fog=fog;scene.background=background;
  }
  // Tell the final pass where the mirror's frame is on screen.
  function reframe() {
    const rect=mirrorFrame.getBoundingClientRect();
    grade.uniforms.mirrorBox.value.set(rect.left/W,1-rect.bottom/H,rect.width/W,rect.height/H);
  }
  let upside = canReflect ? new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 }) : null;
  reflection.tMirror.value = upside?.texture || null;
  // Draw the scene standing on its head below the road. Turning the whole scene over also turns
  // the sun over with it, so the light falls the right way.
  function renderReflection() {
    if (!canReflect || tier === 'lite') { reflection.uMirrorOn.value = 0; return; }
    const hidden = [], shadows = renderer.shadowMap.autoUpdate;
    for (const o of scene.children) if (o.visible && o.userData.noAO && !o.userData.sky && o !== sky) { o.visible = false; hidden.push(o); }
    world.setGround(false); camera.layers.disable(SCENERY_LAYER);
    // the underside of a closed bridge would stand on its head in front of everything
    for (const [o, obj] of pool) if (o.type === 'bridge' && obj.visible) { obj.visible = false; hidden.push(obj); }
    if (river.visible) { river.visible = false; hidden.push(river); }
    reflection.uMirrorOn.value = 0; renderer.shadowMap.autoUpdate = false;
    scene.scale.y = -1;
    renderer.setRenderTarget(upside); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
    scene.scale.y = 1; scene.updateMatrixWorld(true);
    renderer.shadowMap.autoUpdate = shadows; reflection.uMirrorOn.value = 1;
    camera.layers.enable(SCENERY_LAYER); world.setGround(true);
    for (const o of hidden) o.visible = true;
  }
  // In a showroom nothing else exists: only the room, the car and its lights are drawn.
  function clearStage() {
    const away = [];
    for (const o of scene.children) if (o.visible && !o.isLight && o !== player && o !== workshop.bay && o !== sun.target) { o.visible = false; away.push(o); }
    return away;
  }
  // The car alone, on its head, for the polished floor. Cheap enough for any phone.
  function mirrorCar() {
    if (!upside) { upside = new THREE.WebGLRenderTarget(1, 1, { type: canFloat && !compact ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: 0 }); reflection.tMirror.value = upside.texture; resize(W, H); }
    const bay = workshop.bay, shadows = renderer.shadowMap.autoUpdate, fog = scene.fog, background = scene.background;
    bay.visible = under.visible = false; scene.fog = scene.background = null;
    renderer.shadowMap.autoUpdate = false; reflection.uMirrorOn.value = 0;
    scene.scale.y = -1;
    const alpha = renderer.getClearAlpha(); renderer.setClearAlpha(0);
    renderer.setRenderTarget(upside); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
    renderer.setClearAlpha(alpha);
    scene.scale.y = 1; scene.updateMatrixWorld(true);
    bay.visible = under.visible = true; scene.fog = fog; scene.background = background;
    renderer.shadowMap.autoUpdate = shadows; reflection.uMirrorOn.value = 1;
  }
  // The car takes the room's light: its key, its bounce, and what its paint reflects.
  function dress(room) {
    if (!room && inRoom) hemi.groundColor.set('#a28b72');
    inRoom = !!room;
    if (room) {
      sun.color.set(room.key); sun.intensity = room.power * room.level;
      sun.target.position.set(player.position.x, 0, 0);
      sun.position.set(player.position.x + 4.2, 6.5, -5.2);
      hemi.color.set(room.sky); hemi.groundColor.set(room.ground); hemi.intensity = room.fill * (.15 + .85 * room.level);
    }
    const look = room?.probe || null;
    if (indoors === look) return;
    if (!look) applyEnv(player);
    else player.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) if (shiny(m) && m.envMap !== look.texture) { m.envMap = look.texture; m.needsUpdate = true; } });
    indoors = look;
  }
  function resize(w, h) {
    W = w; H = h;
    reframe();
    upside?.setSize(Math.max(1, Math.round(w * 0.5)), Math.max(1, Math.round(h * 0.5)));
    reflection.uInvRes.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  // --- shader warm-up so the first van / zone doesn't hitch ---
  // On mobile, compile only the visible scene. Compiling every vehicle and
  // district up front can exhaust the WebGL context before the first frame.
  setSky(0.22, 0);
  if (compact) applyEnv(scene);
  updateTrack(scene,roadProfile(0));
  if (quality !== 'phone') {
    const g = world.warmupGroup();
    for (const o of [{ type: 'pursuer', kind: 'nephew' }, { type: 'pursuer', kind: 'truck' }, { type: 'pursuer', kind: 'copter' }, { type: 'pursuer', kind: 'bruiser' },
      { type: 'traffic', kind: 'hatch', color: '#7fc8a9' }, { type: 'traffic', kind: 'sedan', color: '#9ab8f2' }, { type: 'traffic', kind: 'pickup', color: '#f2c94c' }, { type: 'blockvan' }, { type: 'barrier' }, { type: 'spikes' },
      { type: 'breaker', kind: 'tower', side: 1 }, { type: 'breaker', kind: 'billboard', side: -1 },
      { type: 'coin' }, { type: 'cooldown' }, { type: 'camera', side: 1 }, { type: 'bridge' }, { type: 'gate' }]) g.add(buildFor(o));
    scene.add(g); applyEnv(g);       // with the sky in it, so nothing is compiled twice
    renderer.compile(scene, camera);
    scene.remove(g);
  }

  // --- performance ---
  // A short benchmark on the first frame, behind the loading screen, picks a tier. Slow GPUs
  // (integrated laptop chips, most phones) lose real-time shadows, multisampling, half the
  // mirror updates and most of the ground cover. Shadows are decided only here: switching them mid-game recompiles every
  // shader and freezes the game for a second or more. After that the render scale moves
  // between minRatio and maxRatio to hold about 30 frames per second.
  const scaled = quality === 'auto' || quality === 'phone';
  const maxRatio = pixelRatio, minRatio = quality === 'phone' ? 0.5 : 0.6;
  let benched = !scaled, mirrorEvery = 1;
  // Avoid rendering six full-size benchmark frames and recompiling shadow
  // shaders on phones. The normal frame-time controller can scale back up.
  if (quality === 'phone') {
    benched = true;
    tier = 'lite';
    sun.castShadow = false;
    mirrorEvery = 2;
    world.setDetail(.4);
    pixelRatio = Math.min(pixelRatio,.8);
  }
  function bench() {
    benched = true;
    const gl = renderer.getContext(), px = new Uint8Array(4);
    const frame = () => { renderReflection(); composer.render(0); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    frame(); frame();
    const t0 = performance.now();
    for (let i = 0; i < 4; i++) frame();
    const ms = (performance.now() - t0) / 4;
    if (ms > 22) {
      tier = 'lite';
      sun.castShadow = false;
      mirrorEvery = 2;
      for (const obj of pool.values()) if (obj.userData.model) plainPaint(obj.userData.model);
      world.setDetail(0.4);
      mirror.setSize(phone ? 384 : 480, phone ? 118 : 148);
      for (const target of [composer.renderTarget1, composer.renderTarget2]) { target.samples = 0; target.dispose(); }
      pixelRatio = Math.max(minRatio, Math.min(pixelRatio, ms > 45 ? 0.75 : 0.85));
      resize(W, H);
    }
    benchMs = +ms.toFixed(1);
  }
  let benchMs = 0, perfFrames = 0, perfSum = 0, lastNow = performance.now(), settle = 0;
  function adapt() {
    const now = performance.now(), ms = now - lastNow; lastNow = now;
    if (!scaled || !benched || document.hidden || ms > 250) return;
    if (settle > 0) { settle--; return; }
    perfFrames++; perfSum += ms;
    if (perfFrames < 40) return;
    const avg = perfSum / perfFrames; perfFrames = 0; perfSum = 0;
    let next = pixelRatio;
    if (avg > 38) next = Math.max(minRatio, pixelRatio * (avg > 60 ? 0.8 : 0.9));
    else if (avg < 25) next = Math.min(maxRatio, pixelRatio + 0.05);
    if (Math.abs(next - pixelRatio) > 0.01) { pixelRatio = next; resize(W, H); settle = 10; }
  }

  const fogCol = new THREE.Color(FOG.plaza), tmpC = new THREE.Color();
  const VEHICLE = new Set(['pursuer', 'traffic', 'blockvan']);
  // Damaged cars smoke from the bonnet; a car that just got wrecked bursts into debris.
  function damageFx(obj, o, wear, dt) {
    if (o.wrecked && !obj.userData.wreckFx) {
      obj.userData.wreckFx = true;
      fx.burstDebris(o.x, -o.z, o.type === 'traffic' ? [o.color, '#cfd2d8', '#25262b'] : ['#2f4f9a', '#f4f1ea', '#cfd2d8', '#25262b'], 6);
      fx.burstSparkle(o.x, 1.0, -o.z, 1, 0.7, 0.3, 30);
    }
    if (wear > 0.45 && Math.random() < dt * 12 * wear) {
      const yaw = (o.yaw || 0) + (o.oncoming ? Math.PI : 0), d = (o.l || 1.4) * 0.65;
      fx.smoke(o.x - Math.sin(yaw) * d, 1.05, -o.z - Math.cos(yaw) * d, wear - 0.2);
    }
  }
  let t = 0, envHeat = -1, frameNo = 0;
  let orbit=0,detail=0;
  let climb = 0, lift = 0, wasAir = false, lean = 0, above = 0;
  const landed = (s) => { const down = wasAir && !s.air; wasAir = s.air; return down; };
  const driveView=drivingCamera();
  let street = 0, kick = 0, jolt = 0, prevNitro = false;
  function render(state, dt, mode, looking=false, watching=false,arrivalTime=0,view='Close Chase',cameraDt=dt) {
    const arriving=mode==='arrival';
    adapt();
    t += dt;
    const zone = zoneAt(state.distance);
    const profile = roadProfile(state.distance);
    const shade=.55*viaductShade(state.distance);
    const parked=(mode==='stop'||mode==='won')&&state.rally?.result&&!state.rally.result.missed;
    // the menu and the results leave room for their panel: beside it, or above it in portrait
    const showcase=mode==='menu'||mode==='won';
    const signal=garageSignal(state);
    beacon.color.set(signalColors[signal]);
    beacon.emissive.copy(beacon.color);
    const inside=workshop.update(state,parked,signal),room=workshop.room;
    if(!parked)lean=above=orbit=detail=0;
    const sec=parked?(state.rally.bayTime??3):3;
    const rollIn=Math.max(0,1-sec/1.1);
    const sweep=THREE.MathUtils.smoothstep(sec,.3,2.25);
    const covered = underDeck(state.distance,state.x) ? 1 : Math.max(shade,tunnelDepth(state.distance),inside);
    const heatT = clamp01(state.heat / 5);
    const speedT = clamp01((state.speed - 14) / 28);

    const heading = -Math.atan(routeSlope(state.route, state.distance));
    const pose=driveView(state,profile,view,camera.aspect,dt,reduce);

    // golden hour that sinks toward sunset as Heat rises
    const elev = THREE.MathUtils.degToRad(18 - heatT * 10);
    if (Math.abs(heatT - envHeat) > 0.02 || envEl < 0) { envHeat = heatT; setSky(elev, heatT); }
    sun.target.position.set(state.x * (state.route ? 1 : 0.5), 0, -14);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 60);
    sun.color.set('#ffe4bf').lerp(tmpC.set('#ff9156'), heatT);
    sun.intensity = (3.1 - heatT * 0.7)*(1-.8*covered);
    // a little more fill between the walls of a side street
    street += ((state.route ? Math.min(1, Math.abs(state.x) / 20) : 0) - street) * (1 - Math.exp(-4 * dt));
    hemi.intensity=1.62+.45*covered+1.15*street+inside*(.25+1.3*THREE.MathUtils.smoothstep(sec,.28,1.1));
    fogCol.lerp(tmpC.set(FOG[zone.id]).lerp(new THREE.Color('#e9946c'), heatT * 0.6), Math.min(1, dt * 1.2));
    scene.fog.color.copy(fogCol);
    scene.fog.far = 264 - 86*weather.rain - (zone.id==='cliff'?35:0);
    scene.fog.near = 38 - 12*weather.rain;
    const reverseShot=arriving&&arrivalTime<17;
    if(reverseShot){
      scene.fog.near=12;
      scene.fog.far=22;
    }
    sky.visible=clouds.mesh.visible=!reverseShot;
    scene.background=reverseShot?scene.fog.color:null;
    hemi.color.set('#c3dcff').lerp(tmpC.set('#ffb58a'), heatT * 0.6);

    world.update(state.distance, dt);
    if ((++frameNo & 31) === 0) applyEnv(scene); // freshly dressed chunks

    // sync pooled objects
    const seen = new Set(), bridge = bridgeOf(state);
    river.visible = !!bridge && bridge.z < 150;
    if (bridge) river.position.set(-29.8, -.56, -bridge.z);
    const sirenCandidates = [];
    for (const o of state.objects) {
      let obj = pool.get(o);
      if (!obj) { obj = buildFor(o); applyEnv(obj); pool.set(o, obj); scene.add(obj); }
      seen.add(o);
      // up and over a lifting bridge
      obj.position.set(o.x, o.y ?? (bridge?.lift && VEHICLE.has(o.type) && !o.route ? deckAt(bridge, o.z - bridge.z) || 0 : 0), -o.z);
      const m = obj.userData.model, ud = m.userData, ph = obj.userData.phase;
      obj.visible = true;
      if (o.type === 'pursuer') {
        if(ud.speaker){
          ud.speaker.rotation.y=-.86*clamp01((arrivalTime-12.5)*1.8);
          ud.speaker.rotation.x=.08*Math.sin(arrivalTime*7);
        }
        const on = Math.sin(t * 14 + ph) > 0, lit = !o.wrecked && o.role !== 'patrol' && o.role !== 'parked' && o.role !== 'ambush' && o.role !== 'off';
        if (ud.sirens.a) { ud.sirens.a.emissiveIntensity = lit ? (on ? 5 : 0.4) : 0.15; ud.sirens.b.emissiveIntensity = lit ? (on ? 0.4 : 5) : 0.15; }
        if (o.kind === 'copter') {
          obj.visible=!tunnelAt(state.distance+o.z);
          if (ud.rotor) ud.rotor.rotation.y += dt * 30;
          if (ud.tailRotor) ud.tailRotor.rotation.x += dt * 45;
          ud.heli.position.y = 4.4 + Math.sin(t * 1.8 + ph) * 0.18; ud.heli.rotation.x = 0.12; ud.heli.rotation.z = Math.sin(t * 1.1 + ph) * 0.06;
        } else {
          m.rotation.y = (o.yaw || 0) + (o.oncoming ? Math.PI : 0) - Math.atan(routeSlope(o.route, state.distance + o.z));
          m.rotation.z = o.wrecked ? 0.06 : o.vx * .014;
          for (const w of ud.wheels) w.userData.spin.rotation.x -= dt * o.speed / .32;
          const wear = o.wrecked ? 1 : clamp01(1 - o.hp / o.maxHp);
          if (ud.crumple) Mo.setCrumple(ud.crumple, Math.min(1, wear * 1.1));
          damageFx(obj, o, wear, dt);
          if (lit && Math.abs(o.z) < 14) sirenCandidates.push([Math.abs(o.z), o, ud.sirenY, on]);
        }
      } else if (o.type === 'traffic') {
        m.rotation.y = o.yaw || 0;
        for (const w of ud.wheels) w.userData.spin.rotation.x -= dt * o.speed / .3;
        if (ud.crumple) Mo.setCrumple(ud.crumple, o.wrecked ? 0.85 : 0);
        damageFx(obj, o, o.wrecked ? 0.6 : 0, dt);
      } else if (o.type === 'blockvan') {
        m.rotation.y = o.yaw || 0;
        const on = Math.sin(t * 14 + ph) > 0;
        if (ud.sirens.a) { ud.sirens.a.emissiveIntensity = on ? 5 : 0.4; ud.sirens.b.emissiveIntensity = on ? 0.4 : 5; }
        if (Math.abs(o.z) < 30) sirenCandidates.push([Math.abs(o.z) + 4, o, ud.sirenY, on]);
      } else if (o.type === 'barrier') {
        if (ud.blink) ud.blink.emissiveIntensity = Math.sin(t * 9 + ph) > 0 ? 6 : 0.3;
        if (o.broken && !obj.userData.broke) { obj.userData.broke = true; obj.visible = false; fx.burstDebris(o.x, -o.z, ud.debris, state.speed); }
        if (o.broken) obj.visible = false;
      } else if (o.type === 'breaker') {
        // The clipped leg gives way, it topples across the road and lands with a thud.
        const f = Math.min(1, o.fall / .5);
        ud.lean.rotation.z = o.side * (Math.pow(f, 2.2) * 1.5 - (f >= 1 ? Math.max(0, .09 - (o.fall - .5) * .3) * Math.sin(o.fall * 20) : 0));
        if (o.broken && !obj.userData.broke) { obj.userData.broke = true; fx.burstDebris(o.x, -o.z, ud.debris, state.speed); jolt = Math.min(1, jolt + .35); }
        if (f >= 1 && !obj.userData.down) {
          obj.userData.down = true; jolt = Math.min(1, jolt + .5);
          for (let k = 0; k < 4; k++) {
            const x = o.x - o.side * (1.5 + k * 2.3);
            fx.burstDebris(x, -o.z, ud.debris, 2);
            for (let n = 0; n < 5; n++) fx.smoke(x + Math.random() * 2 - 1, .3 + Math.random(), -o.z + Math.random() * 3 - 1.5, .25, 1);
          }
        }
      } else if (o.type === 'coin') {
        ud.inner.rotation.y += dt * 3.2; ud.inner.position.y = 0.75 + Math.sin(t * 3 + ph) * 0.08;
      } else if (o.type === 'camera') {
        ud.flash.emissiveIntensity = .2 + o.flash * 60;
        if (o.flash === 1 || (o.flash > .85 && !obj.userData.shot)) { obj.userData.shot = true; fx.burstSparkle(o.x, 3.6, -o.z, 1, 1, 1, 12); }
      } else if (o.type === 'cooldown') {
        ud.ring.material.opacity = 0.25 + Math.sin(t * 4) * 0.12;
      } else if (o.type === 'bridge') {
        obj.visible = o.z < 150; updateBridge(o, ud, t);
      } else if (o.type === 'gate') {
        updateGate(o, ud, t);
        for (const [bit, side] of [[1, -1], [2, 1]]) if (o.smashed & bit && !(obj.userData.broke & bit)) {
          obj.userData.broke |= bit;
          for (const x of [1.5, 4]) fx.burstDebris(side * x, -o.z, ud.debris, state.speed);
          jolt = Math.min(1, jolt + .5);
        }
      }
    }
    for (const [o, obj] of pool) {
      if (seen.has(o)) continue;
      if (o.type === 'coin' && o.taken) fx.burstSparkle(o.x, 0.9, -o.z);
      scene.remove(obj); pool.delete(o);
    }
    beams(state);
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
    const bay=parked?routeLine(state.route,state.distance):state.x;
    const tune=hardware(state,parked);
    const travelIn=4.8*rollIn*rollIn;
    player.position.set(bay,parked&&!room?.034:0,travelIn);
    // On a rising leaf the nose lifts with it; in the air it follows the flight.
    const deck = bridge ? deckAt(bridge, -bridge.z) : 0, onLeaf = bridge?.lift && deck !== null && Math.abs(bridge.z) < BRIDGE.leaf ? Math.sign(bridge.z) * bridge.lift : 0;
    const tilt = state.air ? Math.atan2(state.vy, Math.max(12, state.speed)) * .8 : onLeaf;
    climb = THREE.MathUtils.damp(climb, tilt, state.air ? 5 : 16, dt);
    rig.position.y = state.y+tune.lift-tune.lower; under.position.y = (deck || 0); under.rotation.x = onLeaf; under.visible = deck !== null;
    // the camera rides up behind, then hangs a moment as you drop
    lift = reduce ? state.y : THREE.MathUtils.damp(lift, state.y, state.y > lift ? 9 : 5, dt);
    if (landed(state)) jolt = 1;
    const slide = state.slide || 0;
    // In a drift the nose points further into the bend than the kart is travelling.
    // A PIT swings the tail round; it settles as the kart is caught.
    if(parked){
      const delta=(state.rally.orbit||0)-orbit;
      orbit+=Math.atan2(Math.sin(delta),Math.cos(delta))*(reduce?1:1-Math.exp(-9*cameraDt));
      detail=THREE.MathUtils.damp(detail,state.rally.detail?1:0,reduce?999:7,cameraDt);
    }
    rig.rotation.y = parked?orbit:heading - state.heading + state.fish * 1.05;
    raise(parked?tune.lift:0,rig.rotation.y,tune.lower);
    rig.rotation.z = state.roll;
    rig.rotation.x = parked?-.024*Math.sin(rollIn*Math.PI):state.pitch + climb;
    // Suspension follows the road, so stopping freezes the chassis over a bump.
    const travel=state.distance*Math.PI*2;
    kart.position.y = reduce || state.air ? 0 : (.009+.018*speedT)*clamp01(state.speed/12)*
      (Math.sin(travel/12)+.38*Math.sin(travel/5+.7));
    const KU = kart.userData;
    for (const w of KU.wheels) {
      w.scale.y = state.tires > 0 ? 0.86 : 1;
      const radius = w.userData.radius * w.scale.y;
      if(parked)w.userData.spin.rotation.x=travelIn/radius;
      else w.userData.spin.rotation.x -= state.speed * dt / radius;
      w.position.y = radius + tune.lower - kart.position.y - w.position.x * Math.tan(rig.rotation.z) + w.position.z * Math.tan(state.pitch);
    }
    // front wheels counter-steer against the slide
    for (const w of KU.front) w.rotation.y = parked?0:-state.wheel;
    playerPaint.emissive.setRGB(state.hit ? 0.5 * state.caughtFlash : 0, 0, 0);
    if (KU.crumple) Mo.setCrumple(KU.crumple, state.damage || 0);
    if (KU.tails) for (const m of KU.tails) m.emissiveIntensity = (parked?rollIn>0:state.braking) ? 11 : 3;
    if (KU.flames) for (const f of KU.flames) {
      f.visible = state.boost > 0.04;
      const k = state.boost * (0.75 + Math.random() * 0.5);
      f.scale.set(0.8 + k * 0.5, 0.8 + k * 0.5, k * 1.6);
    }
    if (state.scrape) fx.scrape(state.x + state.scrape * 0.72, 0.25, 0.3, state.scrape, state.wallHit ? 24 : 3);
    if (state.tires > 0 && Math.random() < dt * 30) fx.scrape(state.x + (Math.random() < 0.5 ? -0.6 : 0.6), 0.1, 0.62, 0, 2);
    if ((state.damage || 0) > 0.45 && Math.random() < dt * 14 * state.damage) fx.smoke(state.x, 0.75, -0.8, state.damage - 0.3);
    const F = fox.userData;
    // A thick coat when the camera is close, a light one while driving.
    const near = arriving || /^(menu|stop|won)$/.test(mode);
    furLayers('fox', near ? coat.near : coat.far);
    furLayers('raccoon', near || state.mode !== 'patrol' ? coat.near : 0);
    furLayers('raccoon_lite', state.objects.some(o => o.type === 'pursuer' && Math.abs(o.z) < 9) ? coat.far : 0);
    furWind(reduce ? 0 : t, reduce ? 0 : speedT);
    F.head.rotation.x=restingPitch;
    F.head.rotation.z = -state.vx * 0.03 + Math.sin(t * 2) * 0.03;
    F.head.rotation.y = -state.vx * 0.05;
    F.scarfTail.rotation.x = -0.35 - speedT * 0.35 - Math.sin(t * 15) * 0.12;
    // Sweep up and forward to clear the rear wing even at full steering lock.
    F.tail.rotation.x = -.38;
    F.tail.rotation.y = THREE.MathUtils.clamp(Math.sin(t * 3) * .22 - state.vx * .04, -.32, .32);
    F.sprout.rotation.z = Math.sin(t * 7) * 0.2;

    // Camera trails lateral changes without pulling the kart off narrow screens.
    if(camera.view?.enabled)camera.clearViewOffset();
    const beside=()=>camera.setViewOffset(W,H,W<H?0:Math.min(W*.225,224),W<H?Math.min(H*.235,190):0,W,H);
    if (arriving) {
      frameArrival(camera,F.head,arrivalTime,W<H,reduce);
    } else if(parked){
      const portrait=W<H;
      const bank=profile.bank*Math.sign(bay)*8;
      const close=1-sweep;
      const focus=state.rally.result.installed||state.rally.preview;
      // Lean in on the part you're trying, and look down into the engine bay or the cockpit.
      const floor=room?0:bank,step=reduce?999:4;
      lean=THREE.MathUtils.damp(lean,focus?1:0,step,cameraDt);
      above=THREE.MathUtils.damp(above,['nitro','gearbox','engine','turbo','scrambler'].includes(focus)?1:0,step,cameraDt);
      // The rooms are built around this view: tools/showroom_kit.py has the same numbers.
      camera.position.set(bay+2.9*sweep-.72*close,floor+(portrait?1.35:1.2)+.8*close+above*(.87+1.22*detail),
        (portrait?-5.3:-4.1)-1.7*close);
      // Follow the selected component in car space as the turntable rotates.
      const [x,y,z]=inspectionPoints[focus]||[0,.61,0];
      const offset=lean*detail,sn=Math.sin(orbit),cs=Math.cos(orbit);
      camera.lookAt(bay+offset*(x*cs+z*sn),floor+.78+.26*close+offset*(y-.78+tune.lift),travelIn+offset*(z*cs-x*sn));
      // Keep a full side profile in frame during a phone preview, including wide kits.
      const minFov=THREE.MathUtils.radToDeg(2*Math.atan(.37/camera.aspect));
      const wheelView=['brakes','suspension','tyres','runflat'].includes(focus);
      const framing=THREE.MathUtils.radToDeg(2*Math.atan((wheelView?.90:.78)/camera.aspect));
      const wide=portrait?Math.max(minFov,73-lean*6):Math.max(framing,(H<=520?54:49)-lean*5);
      camera.fov=THREE.MathUtils.lerp(wide,portrait?wide*.43:20,detail);
      if(sweep)camera.setViewOffset(W,H,portrait?0:Math.min(W*(H<=520?.29:.22),310)*sweep,portrait?H*.278*sweep:H*.037*sweep,W,H);
    } else if (mode === 'stop') {
      camera.position.set(state.x,2.45,8);
      camera.lookAt(state.x,1.52,0);
      camera.fov=W<H?77:47;
    } else if (mode === 'won') {
      // off the front corner, on the side with room, and between the walls of a side street
      const side = state.u > 0 ? -1 : 1, a = 2.5 + (reduce ? 0 : Math.sin(t * 0.3) * 0.25), mid = state.x - state.u;
      const x = state.x + side * Math.sin(a) * 5.2;
      camera.position.set(state.route ? THREE.MathUtils.clamp(x, mid - 2.9, mid + 2.9) : x, 1.7, Math.cos(a) * 5.2);
      camera.lookAt(state.x, 0.85, 0);
      camera.fov = W < H ? 62 : 48;
      beside();
    } else if (mode === 'menu') {
      // low and close off the front corner, drifting a little
      const a = 2.45 + (reduce ? 0 : Math.sin(t * 0.16) * 0.32), far = W < H ? 6.4 : 5.4;
      camera.position.set(Math.sin(a) * far, 1.35, Math.cos(a) * far);
      camera.lookAt(0, 0.78, 0);
      camera.fov = W < H ? 62 : 46;
      beside();
    } else if (looking) {
      const far=W<H?6.55:6.05,sn=Math.sin(heading),cs=Math.cos(heading);
      camera.position.set(state.x-state.u*.15-far*sn,2.5,-far*cs);
      camera.lookAt(state.x-state.u*.4+4*sn,1.05,4*cs);
      camera.fov=W<H?57:51;
    } else {
      if (state.nitroOn && !prevNitro) kick = 1;
      prevNitro = state.nitroOn; kick *= Math.exp(-2.6 * dt);
      if (state.wallHit) jolt = Math.min(1, jolt + state.wallHit * 0.09);
      jolt *= Math.exp(-5 * dt);
      // Road rumble grows with speed and nitro; drifts, scrapes and hits add to it.
      const rumble = reduce ? 0 : 0.004 + speedT * speedT * 0.018 + state.boost * 0.02 + slide * 0.025 + Math.abs(state.fish) * 0.03 +
        (state.scrape ? 0.04 : 0) + jolt * 0.22 + state.caughtFlash * 0.14;
      const sx = rumble * (Math.sin(t * 47) + 0.6 * Math.sin(t * 83 + 1.3));
      const sy = rumble * 0.7 * (Math.sin(t * 59 + 0.7) + 0.5 * Math.sin(t * 97 + 2.1));
      const shake=view==='Hood' ? .18 : .42;
      camera.position.set(pose.x+sx*shake,pose.y+sy*shake+(view==='Hood'?state.y+.74*Math.sin(climb):lift),pose.z);
      camera.rotation.set(pose.pitch+(view==='Hood'?climb*.8:-lift*.016),pose.yaw,pose.roll,'YXZ');
      camera.fov=pose.fov;
    }
    camera.updateProjectionMatrix();
    fx.setPointScale(H * pixelRatio * 0.5 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));

    const yaw=rig.rotation.y, sn=Math.sin(yaw), cs=Math.cos(yaw);
    const contacts=KU.wheels.filter(w=>w.position.z>0&&!state.air&&!(state.y>.05)).map(({position:{x,z}})=>
      [state.x+x*cs+z*sn,z*cs-x*sn]);
    fx.update(dt, state, zone.id, contacts, t);
    fx.petals.visible = !showcase&&!parked;          // this close, a drifting leaf fills the lens
    // tyre smoke off the rear wheels in a slide
    const skid = Math.max(slide, Math.abs(state.fish));
    if (skid > 0.35 && state.speed > 10 && Math.random() < dt * 40 * skid)
      for (const [cx, cz] of contacts) fx.smoke(cx, 0.22, cz + 0.2, 0.04, state.speed * 0.15);

    weather.update(arriving?0:dt, state, camera, covered);
    clouds.uniforms.uTime.value = t; clouds.uniforms.uStorm.value = weather.rain * 0.9;
    directions(state,mode==='play'&&!looking,signal);
    updateTrack(scene,profile);
    if(room)flatTrack();
    dress(room);
    grade.uniforms.uHood.value = view==='Hood'&&!looking&&!parked;
    grade.uniforms.uBlur.value = reduce ? 0 : speedT * .094 + state.boost * .045 + kick * .03;
    grade.uniforms.uLines.value = reduce ? 0 : clamp01((state.speed - 28) / 18) * .55 + state.boost * .55;
    grade.uniforms.uHeat.value = room ? 0 : heatT;
    grade.uniforms.uClean.value = room?.clean || 0;
    grade.uniforms.uTime.value = t;
    grade.uniforms.uHit.value = state.caughtFlash || 0;
    if (bloom) { bloom.strength = 0.28 + (room ? 0 : heatT * 0.25); bloom.threshold = room?.glow || 1.15; }

    grade.uniforms.showMirror.value=!looking&&!arriving&&mode!=='stop'&&!showcase;
    if(grade.uniforms.showMirror.value&&(watching||frameNo%mirrorEvery===0))renderMirror(state,watching);
    // Keep the chase in the mirror: nothing behind the kart is drawn by the follow camera,
    // so no vehicle ever crosses the lens. Cars that pull alongside or ahead stay in view.
    for(const [o,obj] of pool)if(VEHICLE.has(o.type)&&obj.visible)obj.visible=!parked&&(arriving?arrivalTime>=10.5:looking?o.z<4:o.z>-2.7);
    if(looking){
      const fog=scene.fog;
      scene.fog=rearFog;
      renderReflection();composer.render(dt);
      scene.fog=fog;
    }else{
      if(!benched)bench();
      const away=room?clearStage():null;
      if(room)mirrorCar();else if(!reverseShot)renderReflection();
      composer.render(dt);
      if(away)for(const o of away)o.visible=true;
    }
  }

  window.__rr = { renderer, scene, camera, gtao, composer, quality, canFloat,
    get tier() { return tier; }, get benchMs() { return benchMs; }, get ratio() { return pixelRatio; }, weather };
  return { resize, reframe, render, paint(hex,channel){
    if(channel==='stripes'){for(const m of stripes)m.color.set(hex);}
    else playerPaint.color.set(hex);
  }, get interrupted() { return lost || renderer.getContext().isContextLost(); },
    get rain() { return weather.rain; }, get wetness() { return Math.max(0,2*weather.damp-1); } };
}
