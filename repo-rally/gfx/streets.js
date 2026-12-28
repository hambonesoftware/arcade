// The five side streets: pavement that peels off the outer lane, the wedge of crash barrels where
// it splits away, and what lines it (alley walls, a pier, a barn, a quarry, a hangar).
// Pieces that follow the street are ribbons: strips swept along its centre line.
import * as THREE from 'three';
import * as T from './textures.js';
import { M, glow, geo, mk, cyl, rbox, district, makeRock, makeFruitTree, makeHayBale, makePlane, makeUmbrella, makeRunwayLight } from './models.js';
import { wetRoad } from './weather.js';
import { CHUNK, HALF, STREETS, LAP, GORE, SLIP, SLIP_WIDTH, STREET_HALF, streetAt, slipAt, routeLine, routeSlope } from '../route.js';

const STEPS = 12, KIND = { plaza: 'alley', beach: 'pier', orchard: 'farm', cliff: 'quarry', airport: 'apron' };
const cube = () => geo('street-unit', () => new THREE.BoxGeometry());

// Which way the street runs at `d`: how far out its centre is, and the edges of its pavement.
function extent(d) {
  const here = streetAt(d, SLIP);
  if (!here) return null;
  const { street, t, split } = here, c = Math.abs(routeLine(street.id, d));
  if (split) return { street, t, split, c, inner: c - STREET_HALF, outer: c + STREET_HALF };
  const on = t >= 0 && t <= street.length;
  return { street, t, split, c, inner: HALF - 0.55, outer: Math.max(HALF + slipAt(d).width, on ? c + STREET_HALF : 0) };
}

export function makeStreets(chevrons, shopSigns) {
  const mats = {};
  const surface = (kind) => mats[kind] ??= wetRoad(new THREE.MeshStandardMaterial({
    name: 'Pavement', map: T.streetTex(kind), roughness: kind === 'farm' || kind === 'quarry' ? 1 : 0.72, envMapIntensity: 0.6 }),
    { alley: 1, pier: 0.8, farm: 0.6, quarry: 0.6, apron: 0.95 }[kind]);
  const brick = () => M('#ffffff', { map: T.once('brick', () => T.brickTex()), roughness: 0.9 });
  const planks = () => M('#ffffff', { map: T.once('street-planks', () => T.woodTex('#8a4a38', 11, 6, false)), roughness: 0.85 });
  const tin = () => M('#ffffff', { map: T.once('tin', () => T.stripeTex('#8d979b', '#76828a', 32)), roughness: 0.55, metalness: 0.35 });
  const signFor = (street) => T.once('exit-' + street.id, () => {
    const map = T.exitSign(street.hideout, street.side, street.name);
    return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.5 });
  });

  // A flat strip of street for one 24 m section.
  function pavement(street, section) {
    return geo(`street-${street.id}-${section}`, () => {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= STEPS; i++) {
        const along = i * CHUNK / STEPS, e = extent(section * CHUNK + along);
        const [a, b] = e ? [e.inner, e.outer] : [HALF, HALF], c = e ? e.c : 0;
        for (const x of [a, b]) { pos.push(street.side * x, 0.014, -along); uv.push((x - c + STREET_HALF) / (2 * STREET_HALF), along / CHUNK); }
      }
      for (let i = 0; i < STEPS; i++) { const k = i * 2; street.side > 0 ? idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) : idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    });
  }
  // A box-section strip `off` metres outside the street's centre line, only where it stands alone.
  function ribbon(street, section, off, w, y0, y1, from = GORE + 1, to = street.length - GORE - 1) {
    const start = section * CHUNK - street.start - (section * CHUNK - street.start > LAP / 2 ? LAP : 0);
    const a = Math.max(0, from - start), b = Math.min(CHUNK, to - start);
    if (b - a < 0.5) return null;
    return geo(`ribbon-${street.id}-${section}-${off}-${w}-${y0}-${y1}-${from}-${to}`, () => {
      const pos = [], uv = [], n = Math.max(1, Math.round((b - a) / 2)), at = [];
      for (let i = 0; i <= n; i++) { const z = a + (b - a) * i / n; at.push([z, Math.abs(routeLine(street.id, section * CHUNK + z)) + off]); }
      const quad = (p, q, r, s, u) => { for (const [v, t] of [[p, u[0]], [q, u[1]], [r, u[2]], [p, u[0]], [r, u[2]], [s, u[3]]]) { pos.push(street.side * v[0], v[1], -v[2]); uv.push(t[0], t[1]); } };
      for (let i = 0; i < n; i++) {
        const [z0, x0] = at[i], [z1, x1] = at[i + 1], u0 = z0 / 3, u1 = z1 / 3, flip = street.side < 0;
        const face = (A, B, C, D, u) => flip ? quad(A, D, C, B, [u[0], u[3], u[2], u[1]]) : quad(A, B, C, D, u);
        const lo = x0 - w / 2, hi = x0 + w / 2, lo1 = x1 - w / 2, hi1 = x1 + w / 2, v0 = y0 / 3, v1 = y1 / 3;
        face([lo, y0, z0], [lo, y1, z0], [lo1, y1, z1], [lo1, y0, z1], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]].reverse().reverse());
        face([hi, y0, z0], [hi1, y0, z1], [hi1, y1, z1], [hi, y1, z0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
        face([lo, y1, z0], [hi, y1, z0], [hi1, y1, z1], [lo1, y1, z1], [[0, u0], [w / 3, u0], [w / 3, u1], [0, u1]]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      return g;
    });
  }

  // The street passing through this section, if any, as a small toolkit for the world builder.
  function near(section) {
    let e = null;
    for (const f of [0.01, 0.5, 0.99]) e ||= extent((section + f) * CHUNK);
    if (!e) return null;
    const { street } = e, side = street.side, loop = ((section % (LAP / CHUNK)) + LAP / CHUNK) % (LAP / CHUNK), base = loop * CHUNK;
    const tAt = (z) => { let t = base - z - street.start; if (t < -LAP / 2) t += LAP; return t; };
    return {
      street, side,
      // Is a point (in this section's own coordinates) on the street or its shoulder?
      inside(x, z, margin = 0.5) {
        if (x * side < 0) return false;
        const p = extent(base - z);
        return !!p && x * side > p.inner - margin && x * side < p.outer + margin;
      },
      // The main road has no kerb where the street or its slip lane opens onto it.
      open(z) { const p = extent(base - z); return !!p && !p.split && p.outer > HALF + 0.15; },
      // Take away whatever the normal dressing left standing in the way.
      clear(props) {
        props.updateMatrixWorld(true);
        const groupZ = props.matrixWorld.elements[14];      // wherever the section last was
        const box = new THREE.Box3();
        for (const child of [...props.children]) {
          box.setFromObject(child);
          if (box.isEmpty() || box.min.y > 4.7) continue;
          const lo = side > 0 ? box.min.x : -box.max.x, hi = side > 0 ? box.max.x : -box.min.x;
          if (hi < 0) continue;
          for (let z = Math.max(-CHUNK, box.min.z - groupZ); z <= Math.min(0, box.max.z - groupZ) + 1; z += 1) {
            const p = extent(base - Math.min(0, z));
            if (p && hi > p.inner - 0.3 && lo < p.outer + 0.5) { props.remove(child); break; }
          }
        }
      },
      dress(props, R) { dress(props, street, loop, tAt, R); },
    };
  }

  function dress(props, street, section, tAt, R) {
    const side = street.side, kind = KIND[street.zone], base = section * CHUNK;
    const put = (m) => { if (m) props.add(m); };
    const strip = (mat, off, w, y0, y1, a, b) => { const g = ribbon(street, section, off, w, y0, y1, a, b); if (g) put(mk(g, mat, 0, 0, 0, { cast: y1 > 1 })); };
    // Set a piece down `off` metres outside the centre line, turned to face along the street.
    const at = (z, off, obj, yaw = 0, y = 0) => {
      const d = base - z;
      obj.position.set(routeLine(street.id, d) + side * off, y, z); obj.rotation.y = yaw - Math.atan(routeSlope(street.id, d)); put(obj); return obj;
    };
    const box = (mat, z, off, y, w, h, l, cast = true) => at(z, off, mk(cube(), mat, 0, 0, 0, { s: [w, h, l], cast }), 0, y);
    const alone = (z, room = 0) => { const t = tAt(z); return t > GORE + 2 + room && t < street.length - GORE - 2 - room; };
    const wide = (z) => { const t = tAt(z); return t > 72 && t < street.length - 72; };          // clear of the main road's buildings

    put(mk(pavement(street, section), surface(kind), 0, 0, 0, { cast: false }));
    const kerb = M(kind === 'pier' ? '#6b4a2e' : kind === 'farm' ? '#7a6242' : '#9a9386');
    for (const s of [-1, 1]) strip(kerb, s * (STREET_HALF + 0.13), 0.26, 0, 0.17);

    // The turn-off itself: a sign over the slip lane, then the wedge.
    const steel = M('#465057');
    const beacon=glow('#64ffcd',2);
    const gate=tAt(-CHUNK/2)===street.length/2;
    if(gate){
      const z=-CHUNK/2;
      // Close the gables around the two shutter openings, including the
      // curved shoulders of the aircraft hangar and the barn's roof peak.
      const endWall=geo('garage-end-'+kind,()=>{
        const outline=new THREE.Shape();
        const w=kind==='apron'?6.4:kind==='farm'?4.8:4.09;
        outline.moveTo(-w,0);
        outline.lineTo(-3.45,0);outline.lineTo(-3.45,3.5);
        outline.lineTo(3.45,3.5);outline.lineTo(3.45,0);outline.lineTo(w,0);
        if(kind==='apron'){
          outline.lineTo(w,.9);
          outline.absarc(0,.9,w,0,Math.PI,false);
        }else if(kind==='farm'){
          outline.lineTo(w,4.64);outline.lineTo(0,7);outline.lineTo(-w,4.64);
        }else{
          outline.lineTo(w,5.1);outline.lineTo(-w,5.1);
        }
        outline.closePath();
        return new THREE.ExtrudeGeometry(outline,{depth:.2,bevelEnabled:false}).translate(0,0,-.1);
      });
      const panels=M({alley:'#743d32',pier:'#326975',farm:'#993a2b',quarry:'#625e53',apron:'#607b8a'}[kind]);
      for(const end of [-1,1])at(z+end*10.83,0,mk(endWall,panels));
      // The farm and airfield already have a barn and hangar around this bay.
      if(kind!=='farm'&&kind!=='apron'){
        const cladding=kind==='alley'?brick():kind==='pier'?planks():tin();
        box(cladding,z,0,5.56,8.3,1.1,22);
        const fascia=M(kind==='pier'?'#277a83':kind==='alley'?'#813b2a':'#49595f');
        box(fascia,z+10.85,0,5.3,8.6,2.2,.5);
        box(steel,z+10.85,0,6.47,9,.21,.9);
        for(const edge of [-1,1]){
          for(let i=-3;i<=3;i++)box(cladding,z+i*3.14,edge*3.88,2.5,.45,5,3.16);
          for(const dz of [-10,-5,0,5,10]){
            box(steel,z+dz,edge*3.55,2.45,.22,4.9,.32);
            box(glow('#ffcb80',2.6),z+dz,edge*3.4,2.3,.12,.85,.19,false);
          }
          box(steel,z,edge*3.45,4.72,.24,.4,22);
        }
        for(const dz of [-7,-2,2])box(glow('#ffe5ae',2),z+dz,0,4.58,3.2,.09,.22,false);
      }
      const plaque=T.once('hideout-'+street.id,()=>{
        const map=T.labelTex(street.hideout.toUpperCase(),'#103536','#a5ffde',640,120);
        return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.95});
      });
      // A drive-through workshop. Keep all fittings outside the tyre corridor.
      const accent=M(['#bd4435','#238989','#c87827','#55799a','#c3a33c'][street.id-1]);
      const rubber=M('#161c21'),lamp=glow('#fff2c4',3);
      const tyre=geo('spare-tyre',()=>new THREE.TorusGeometry(.34,.125,7,20).rotateX(Math.PI/2));
      for(const edge of [-1,1]){
        box(steel,z+10,edge*3.65,2.1,.3,4.2,.5);
        box(beacon,z+10.3,edge*3.56,2,.11,4,.08,false);
        for(const dz of [-8,-3,3,8]){
          box(steel,z+dz,edge*3.67,2.15,.26,4.3,.3);
          box(lamp,z+dz,edge*3.49,2.45,.09,2.35,.16,false);
          box(accent,z+dz,edge*3.63,.56,.36,1.12,.39);
        }
        box(steel,z,edge*3.52,4.22,.32,.3,20);
        box(beacon,z,edge*3.14,.052,.085,.045,20,false);
        box(M('#db9a29'),z,edge*1.36,.04,.1,.025,6,false);
        for(const dz of [-5,5]){
          box(accent,z+dz,edge*3.8,.75,.8,1.5,2.4);
          box(steel,z+dz,edge*3.77,1.53,.85,.1,2.5);
          for(let i=0;i<5;i++)box(M('#cacacd'),z+dz,edge*3.38,.3+i*.24,.06,.05,1.94,false);
          for(let i=0;i<4;i++)at(z+dz+1.9,edge*3.85,mk(tyre,rubber,0,0,0),0,.16+i*.26);
        }
      }
      for(const dz of [-8,-3,3,8]){
        box(steel,z+dz,0,4.28,7.3,.24,.3);
        box(lamp,z+dz,0,4.1,4.9,.1,.2,false);
      }
      box(steel,z+10,0,4.05,7.6,1.16,.44);
      box(beacon,z+10,0,3.44,7.4,.07,.46,false);
      at(z+11.15,0,mk(geo('safe-sign',()=>new THREE.PlaneGeometry(5.5,1)),plaque,0,0,0,{cast:false}),0,4.05);
      for(let i=0;i<16;i++)for(let row=0;row<2;row++)
        box((i+row)%2?M('#16252a'):M('#fff1c4'),z+row*.41,(i-7.5)*.41,.037,.41,.024,.41,false);
    }
    for (let z = 0; z > -CHUNK; z -= 1) {
      const t = tAt(z);
      if(t>=-26&&t<24&&t%4===0){
        const e=extent(base-z);
        put(mk(cube(),beacon,side*(e.outer-.24),.045,z,{s:[.18,.045,2.8],cast:false}));
      }
      if (t >= -31 && t < -30) {
        const x = side * (HALF + SLIP_WIDTH + 1.1);
        put(mk(cube(), steel, x, 3.1, z, { s: [0.24, 6.2, 0.24] }));
        put(mk(cube(), steel, x - side * 2.7, 5.9, z, { s: [5.6, 0.16, 0.18] }));
        put(mk(geo('exit-panel', () => new THREE.PlaneGeometry(4.6, 1.5)), signFor(street), x - side * 2.9, 5.35, z + 0.14, { cast: false }));
      }
      for (const [near0, dir] of [[GORE, 1], [street.length - GORE, -1]]) {
        const into = (t - near0) * dir;
        if (into < 1.6 || into >= 8.6) continue;
        const c = Math.abs(routeLine(street.id, base - z)), mid = side * (HALF + c - STREET_HALF) / 2, gap = c - STREET_HALF - HALF;
        if (into < 5.6) {
          const n = gap > 1.7 ? 2 : 1;
          for (let k = 0; k < n; k++) {
            const x = mid + (n > 1 ? (k ? 0.42 : -0.42) : 0);
            put(mk(cyl(0.31, 0.34, 0.92, 14), M('#f0b81f', { roughness: 0.55 }), x, 0.46, z));
            put(mk(cyl(0.335, 0.335, 0.16, 14), M('#1b1d20'), x, 0.62, z, { cast: false }));
          }
        } else if (into >= 7.6) {
          put(mk(cube(), steel, mid, 1, z, { s: [0.12, 2, 0.12] }));
          for (const s of [-1, 1]) put(mk(geo('split-board', () => new THREE.PlaneGeometry(0.95, 0.72)), chevrons[s], mid + s * 0.5, 1.75, z + 0.08, { cast: false }));
        }
      }
    }
    DRESS[kind]({ props, street, section, side, R, put, strip, at, box, alone, wide, tAt, steel });
  }

  const size = new THREE.Box3(), v3 = new THREE.Vector3();
  const DRESS = {
    // Brick walls, loading docks and strings of bulbs.
    alley({ strip, at, box, alone, wide, R, steel, side }) {
      strip(brick(), -(STREET_HALF + 0.95), 0.5, 0, 4.3); strip(brick(), STREET_HALF + 0.95, 0.5, 0, 3.4);
      strip(M('#6f6a62'), -(STREET_HALF + 0.95), 0.7, 4.3, 4.5); strip(M('#6f6a62'), STREET_HALF + 0.95, 0.7, 3.4, 3.6);
      for (let k = 0; k < 2; k++) {
        const z = -6 - 12 * k;
        if (!wide(z)) continue;
        const shop = district(['Mill', 'Foundry', 'Depot'][Math.floor(R() * 3)]);
        if (shop) { shop.scale.y = 1.1 + R() * 0.36; at(z, STREET_HALF + 5.6, shop, -side * Math.PI / 2); }
        const sign = mk(geo('alley-neon', () => new THREE.PlaneGeometry(2.5, 0.8)), shopSigns[Math.floor(R() * 3)], 0, 0, 0, { cast: false });
        at(z + 4, -(STREET_HALF + 0.62), sign, side * Math.PI / 2, 2.9);
      }
      for (let z = -3; z > -CHUNK; z -= 6) {
        if (!alone(z, 3)) continue;
        box(M('#23282b'), z, 0, 5.05, 8.4, 0.035, 0.035, false);
        for (let i = -3; i <= 3; i++) at(z, i * 1.05, mk(geo('bulb', () => new THREE.SphereGeometry(0.09, 8, 6)), glow('#ffcf7a', 5), 0, 0, 0, { cast: false }), 0, 4.93 - 0.16 * (1 - (i / 3.4) ** 2));
        for (const s of [-1, 1]) box(steel, z, s * 4.2, 2.55, 0.12, 5.1, 0.12);
        if (R() < 0.55) { const s = R() < 0.5 ? -1 : 1; box(M(R() < 0.5 ? '#2f5a4a' : '#7a3a2a'), z - 3, s * (STREET_HALF + 0.28), 0.62, 0.7, 1.24, 1.9); }
      }
    },
    // A plank pier over the water, with railings, lamps, kiosks and a big wheel.
    pier({ strip, at, box, alone, wide, R, side, put, tAt }) {
      const wood = M('#7d5a3a'), dark = M('#4d3826'), white = M('#ece6d8');
      strip(dark, 0, STREET_HALF * 2 + 0.8, -0.55, -0.02, 20, 196);
      for (const s of [-1, 1]) { strip(white, s * (STREET_HALF + 0.3), 0.08, 0.98, 1.08); strip(white, s * (STREET_HALF + 0.3), 0.05, 0.52, 0.6); }
      for (let z = -1; z > -CHUNK; z -= 2) {
        if (!alone(z)) continue;
        for (const s of [-1, 1]) box(white, z, s * (STREET_HALF + 0.3), 0.52, 0.1, 1.04, 0.1);
        if (z % 6 === -1) for (const s of [-1, 1]) at(z, s * 3, mk(cyl(0.2, 0.24, 3.4, 8), dark, 0, 0, 0), 0, -2.2);
        if (z % 8 === -5) {
          const s = (z % 16 === -5) ? 1 : -1;
          box(dark, z, s * (STREET_HALF + 0.45), 1.75, 0.09, 3.5, 0.09);
          at(z, s * (STREET_HALF + 0.45), mk(geo('pier-globe', () => new THREE.SphereGeometry(0.2, 12, 10)), glow('#ffe2a6', 4), 0, 0, 0, { cast: false }), 0, 3.6);
        }
      }
      if (wide(-CHUNK / 2)) {
        strip(wood, STREET_HALF + 4.1, 7, -0.5, 0.03, 74, 142);
        for (let k = 0; k < 2; k++) {
          const z = -5 - 12 * k, col = ['#d9574a', '#3f8fa8', '#e2a93b', '#5b9a6a'][Math.floor(R() * 4)];
          box(white, z, STREET_HALF + 4.3, 1.3, 3, 2.5, 3.4); box(M(col), z, STREET_HALF + 4.1, 2.75, 3.9, 0.22, 4.1); box(M('#2a2f33'), z, STREET_HALF + 2.77, 1.55, 0.08, 1.1, 2.4, false);
          at(z - 5.4, STREET_HALF + 2.6, makeUmbrella(R));
        }
      }
      const t = tAt(-CHUNK / 2);
      if (t > 96 && t <= 120) {
        const wheel = new THREE.Group(), rim = M('#e8e2d4');
        wheel.add(mk(geo('big-wheel', () => new THREE.TorusGeometry(8, 0.16, 8, 48)), rim, 0, 0, 0), mk(geo('big-wheel-in', () => new THREE.TorusGeometry(6.6, 0.09, 6, 40)), rim, 0, 0, 0));
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6;
          if (i < 6) wheel.add(mk(cube(), rim, 0, 0, 0, { s: [16, 0.1, 0.1], r: [0, 0, a] }));
          wheel.add(mk(rbox(1.1, 1.1, 1.1, 0.2), M(['#d9574a', '#e2a93b', '#3f8fa8'][i % 3]), Math.cos(a) * 8, Math.sin(a) * 8 - 0.8, 0));
          wheel.add(mk(geo('bulb', () => new THREE.SphereGeometry(0.09, 8, 6)), glow('#ffcf7a', 5), Math.cos(a + .26) * 8, Math.sin(a + .26) * 8, 0.2, { s: 2.2, cast: false }));
        }
        for (const s of [-1, 1]) wheel.add(mk(cube(), M('#59656b'), s * 2.6, -4.6, 0, { s: [0.36, 10.6, 0.5], r: [0, 0, s * 0.5] }));
        at(-CHUNK / 2, 20, wheel, 0, 9.4);
      }
    },
    // A dirt track between fences that runs straight through a barn.
    farm({ strip, at, box, alone, wide, R, tAt, side }) {
      const rail = M('#8a6a45');
      for (const s of [-1, 1]) for (const y of [0.42, 0.82]) strip(rail, s * (STREET_HALF + 0.55), 0.07, y, y + 0.12);
      const t = tAt(-CHUNK / 2), inBarn = t > 96 && t <= 120;
      for (let z = -1; z > -CHUNK; z -= 2) if (alone(z)) for (const s of [-1, 1]) box(rail, z, s * (STREET_HALF + 0.55), 0.55, 0.14, 1.1, 0.14);
      if (inBarn) {
        const red = planks(), roof = M('#4d4f55', { roughness: 0.6 }), trim = M('#efe8da'), L = CHUNK - 2, z = -CHUNK / 2;
        for (const s of [-1, 1]) {
          box(red, z, s * 4.75, 2.3, 0.3, 4.6, L);
          const slope = mk(cube(), roof, 0, 0, 0, { s: [6, 0.22, L + 1.6] }); at(z, s * 2.55, slope, 0, 5.75); slope.rotation.order = 'YXZ'; slope.rotation.z = -s * side * 0.46;
          for (const end of [-1, 1]) { box(trim, z + end * L / 2, s * 4.65, 2.3, 0.45, 4.6, 0.3); box(red, z + end * (L / 2 - 0.1), s * 3.9, 4.65, 1.6, 1.1, 0.2); }
        }
        for (const end of [-1, 1]) { box(trim, z + end * L / 2, 0, 4.7, 9.6, 0.3, 0.3); box(red, z + end * (L / 2 - 0.1), 0, 5.5, 5.4, 1.5, 0.2); }
        for (const dz of [-7, 0, 7]) at(z + dz, 0, mk(cyl(0.16, 0.2, 0.34, 10), glow('#ffc877', 4.5), 0, 0, 0, { cast: false }), 0, 4.35);
      } else for (let z = -4; z > -CHUNK; z -= 6) {
        if (!alone(z, 4)) continue;
        for (const s of wide(z) ? [-1, 1] : [1]) if (R() < 0.8) at(z, s * (STREET_HALF + 3.6 + R() * 1.5), R() < 0.3 ? makeHayBale(R) : makeFruitTree(R), R() * 6);
      }
    },
    // A cut blasted through the crags.
    quarry({ strip, at, box, alone, wide, R, steel }) {
      for (let z = -2; z > -CHUNK; z -= 4) {
        if (!alone(z)) continue;
        for (const s of [-1, 1]) {
          if (s < 0 && !wide(z) && R() < 0.35) continue;
          // stand each rock so its near face, whatever its shape, starts just past the kerb
          const crag = makeRock(R, s < 0 ? '#a89a86' : '#b3a28c'), tall = wide(z) ? 4 + R() * 4.5 : 1.8 + R() * 1.8;
          size.setFromObject(crag).getSize(v3);
          crag.scale.set(4.2 / v3.x, tall / v3.y, 5.2 / v3.z);
          at(z, s * (STREET_HALF + 3 + R() * 0.6), crag, (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 0.4);
        }
      }
      strip(M('#6e6558'), STREET_HALF + 0.75, 1, 0, 0.7); strip(M('#6e6558'), -(STREET_HALF + 0.75), 1, 0, 0.6);
      for (let z = -6; z > -CHUNK; z -= 12) {
        if (!alone(z, 6)) continue;
        const wood = M('#6a4a30');
        for (const s of [-1, 1]) box(wood, z, s * (STREET_HALF + 0.5), 2.8, 0.34, 5.6, 0.34);
        box(wood, z, 0, 5.55, 8.6, 0.4, 0.4); box(steel, z, 0, 5.2, 0.05, 0.5, 0.05, false);
        at(z, 0, mk(cyl(0.12, 0.26, 0.26, 10), glow('#ffd58a', 5), 0, 0, 0, { cast: false }), 0, 4.88);
      }
    },
    // Taxiway lights, parked planes, and a hangar with both doors open.
    apron({ strip, at, box, alone, wide, R, tAt, side }) {
      for (let z = -2; z > -CHUNK; z -= 4) if (alone(z)) for (const s of [-1, 1]) at(z, s * (STREET_HALF + 0.5), makeRunwayLight('#5aa0ff'));
      const t = tAt(-CHUNK / 2);
      if (t > 96 && t <= 120) {
        const z = -CHUNK / 2, L = CHUNK - 2, skin = tin(), rib = M('#5b676d', { metalness: 0.4, roughness: 0.5 });
        const shell = mk(geo('hangar-shell', () => new THREE.CylinderGeometry(6.4, 6.4, 1, 26, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2)),
          T.once('hangar-skin', () => { const m = skin.clone(); m.side = THREE.DoubleSide; return m; }), 0, 0, 0, { s: [1, 1, L] });
        at(z, 0, shell, 0, 0.9);
        for (const s of [-1, 1]) box(rib, z, s * 6.35, 0.5, 0.4, 1, L);
        for (let k = 0; k <= 4; k++) at(z - L / 2 + k * L / 4, 0, mk(geo('hangar-rib', () => new THREE.TorusGeometry(6.3, 0.14, 6, 26, Math.PI)), rib, 0, 0, 0), 0, 0.9);
        for (const dz of [-7, 0, 7]) for (const s of [-1, 1]) box(glow('#eaf4ff', 3.4), z + dz, s * 2.4, 6.6, 0.3, 0.1, 3.4, false);
        box(M('#c9a12c'), z + 6, 5, 0.7, 1.5, 1.4, 3); box(M('#a33b2c'), z - 5, -5, 0.6, 1.2, 1.2, 2.2);
      } else if (wide(-CHUNK / 2)) at(-CHUNK / 2, STREET_HALF + 6.5, makePlane(R), side * 0.5 + Math.PI / 2 * side);
      else if (alone(-CHUNK / 2, 6)) at(-CHUNK / 2, STREET_HALF + 3.4, mk(cyl(1.15, 1.15, 5, 18), M('#d8d4c8', { roughness: 0.45 }), 0, 0, 0), 0, 1.25).rotateX(Math.PI / 2);
    },
  };

  // A sample of everything, so the first street doesn't stall the game compiling shaders.
  function warmup() {
    const g = new THREE.Group();
    for (const street of [1, 2, 3, 4, 5]) for (const k of [0, 2, 4]) {
      const s = near(Math.floor(STREETS[street - 1].start / CHUNK) + k);
      if (s) s.dress(g, T.rng(street * 7 + k));
    }
    return g;
  }
  return { near, warmup };
}
