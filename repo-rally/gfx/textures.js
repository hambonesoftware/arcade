// Procedural canvas textures. Everything is generated at startup, no image files.
import * as THREE from 'three';
import { HALF } from '../route.js';
import { LANES } from '../vehicles.js';

export const TEX = { aniso: 8 };

export function rng(seed) {
  let s = (Math.imul(seed | 0 || 1, 2654435761) >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function hexRGB(h) { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export function tone(h, f, a = 1) {
  const [r, g, b] = hexRGB(h);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgba(${c(r)},${c(g)},${c(b)},${a})`;
}
function done(c, { srgb = true } = {}) {
  // Keep the original canvas coordinates for lane markings, but upload the
  // larger road maps at half resolution on memory-constrained devices.
  if (TEX.compact && c.height > 1024) {
    const [small,x]=cv(c.width/2,c.height/2);
    x.drawImage(c,0,0,small.width,small.height);
    c=small;
  }
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = TEX.aniso;
  return t;
}

// Three's CubeUV atlas for a 64px cube. Approximate a blurred horizon
// analytically so mobile can sample reflections without rendering six sky
// views and filtering a floating-point environment on the first frame.
export function mobileEnvironment() {
  const width=3*16*7, height=4*64;
  const data=new Uint8Array(width*height*4);
  for(let mip=6;mip>=-2;mip--){
    const size=2**Math.max(4,mip), blur=(6-mip)/8;
    for(let face=0;face<6;face++){
      const x0=(face%3)*size+Math.max(0,4-mip)*48;
      const y0=height-4*size+(face>=3?size:0);
      for(let y=0;y<size;y++)for(let x=0;x<size;x++){
        const u=(2*x+1-size)/(size-2),v=(2*y+1-size)/(size-2);
        const up=(face===1?1:face===4?-1:v)/Math.sqrt(1+u*u+v*v);
        const sky=.5+.5*Math.tanh((up-.06)/(.032+blur*.62));
        const light=(1-blur)*Math.exp(-(((up-.2)/(.12+blur*.4))**2));
        const i=4*((y0+y)*width+x0+x);
        data[i]=25+89*sky+131*light;
        data[i+1]=23+123*sky+90*light;
        data[i+2]=21+165*sky+36*light;
        data[i+3]=255;
      }
    }
  }
  const map=new THREE.DataTexture(data,width,height);
  map.mapping=THREE.CubeUVReflectionMapping;
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}
// Draw at wrapped offsets so a tile repeats without seams.
function wrap(x, w, h, px, py, r, fn) {
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
    if (px + dx + r < 0 || px + dx - r > w || py + dy + r < 0 || py + dy - r > h) continue;
    x.save(); x.translate(dx, dy); fn(); x.restore();
  }
}
function blobs(x, w, h, R, base, n, rMin, rMax, fMin, fMax, alpha) {
  for (let i = 0; i < n; i++) {
    const px = R() * w, py = R() * h, r = rMin + R() * (rMax - rMin), f = fMin + R() * (fMax - fMin);
    wrap(x, w, h, px, py, r, () => {
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, tone(base, f, alpha)); g.addColorStop(1, tone(base, f, 0));
      x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    });
  }
}
function specks(x, w, h, R, base, n, size, fMin, fMax, alpha = 1) {
  for (let i = 0; i < n; i++) {
    const s = size * (0.5 + R()), f = fMin + R() * (fMax - fMin);
    x.fillStyle = tone(base, f, alpha); x.fillRect(R() * w, R() * h, s, s);
  }
}
function blades(x, w, h, R, base, n) {
  x.lineWidth = 1.3; x.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const px = R() * w, py = R() * h, len = 3 + R() * 6, a = -Math.PI / 2 + (R() - 0.5) * 1.2, f = 0.72 + R() * 0.6;
    x.strokeStyle = tone(base, f, 0.85);
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
  }
}
function roundRect(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}

// Ground tiles: 256px = 6 world units, seamless both ways.
const GROUND = {
  concrete:'#726e68', grass: '#5e9c45', grassRich: '#75763e', grassDry: '#8a9358', grassShort: '#7a9862', sand: '#e9d6a6',
};
export function groundTex(kind, seed = 1) {
  const S = 256, base = GROUND[kind];
  const [c, x] = cv(S, S); const R = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  if(kind==='concrete'){
    blobs(x,S,S,R,base,60,4,66,.62,1.24,.6);
    specks(x,S,S,R,base,5000,1.3,.32,1.5,.74);
  } else if (kind === 'sand') {
    blobs(x, S, S, R, base, 30, 20, 60, 0.9, 1.08, 0.5);
    x.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const y0 = R() * S; x.strokeStyle = tone(base, 0.88, 0.22); x.beginPath();
      for (let px = 0; px <= S; px += 8) { const y = y0 + Math.sin(px * Math.PI * 4 / S + i) * 3; px ? x.lineTo(px, y) : x.moveTo(px, y); }
      x.stroke();
    }
    specks(x, S, S, R, base, 2600, 1.5, 0.72, 1.15, 0.9);
  } else {
    blobs(x, S, S, R, base, 42, 18, 64, 0.78, 1.16, 0.55);
    blades(x, S, S, R, base, 2800);
    specks(x, S, S, R, base, 700, 1.5, 0.68, 1.22, 0.8);
    if (kind === 'grass' || kind === 'grassRich') {
      for (let i = 0; i < 50; i++) { x.fillStyle = ['#fff8e0', '#ffe36a', '#ffb6d0'][i % 3]; x.fillRect(R() * S, R() * S, 2, 2); }
    }
  }
  return done(c);
}

// Phones get road textures at two thirds of the resolution, to spare graphics memory.
const small=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches;
function compact(c){
  if(!small)return c;
  const [d,x]=cv(Math.round(c.width*.66),Math.round(c.height*.66));
  x.drawImage(c,0,0,d.width,d.height);return d;
}
// Each lane has two grooves of wear, one under each wheel.
// One tile spans a full 24 m chunk. Shared surface data keeps wear and highlights aligned.
const ppm = 64, W = HALF * 2 * ppm, H = 24 * ppm;
export function pavement() {
  const R = rng(799), [stone, x] = cv(W,H), [surface, data] = cv(W,H);
  x.fillStyle = '#57585b'; x.fillRect(0,0,W,H);
  blobs(x,W,H,R,'#525558',330,15,165,.42,1.56,.65);
  for (let i=0;i<11;i++) {
    const px=R()*(W-60), py=35+R()*1260, w=28+R()*91, h=30+R()*170;
    x.fillStyle='rgba(34,35,39,.34)'; x.strokeStyle='rgba(20,20,24,.52)';
    x.lineWidth=1.7; roundRect(x,px,py,w,h,4); x.fill(); x.stroke();
  }
  for (let i=0;i<52;i++) {
    let u=R()*W, v=30+R()*(H-205);
    x.beginPath(); x.moveTo(u,v);
    for(let j=0;j<15;j++) { u+=18*R()-9; v+=R()*11; x.lineTo(u,v); }
    x.lineWidth=.7+R()*2; x.strokeStyle='rgba(18,20,24,.54)'; x.stroke();
  }
  for(const lane of LANES) for(const side of [-1,1]) {
    const u=W/2+ppm*(lane+side*.6);
    const g=x.createLinearGradient(u-23,0,u+23,0);
    g.addColorStop(0,'#11141a00'); g.addColorStop(.5,'#11141a52'); g.addColorStop(1,'#11141a00');
    x.fillStyle=g; x.fillRect(u-23,0,46,H);
    for(let j=0;j<100;j++){
      x.fillStyle='rgba(12,16,18,.07)';
      x.fillRect(u+R()*27-13,R()*H,1+R()*2,12+R()*139);
    }
  }
  const pixels=x.getImageData(0,0,W,H), packed=data.createImageData(W,H);
  for(let i=0;i<W*H;i++){
    const k=4*i, grit=(R()+R()-1)*53, edge=Math.max(0,1-Math.min(i%W,W-i%W)/37);
    const value=pixels.data[k+1];
    // One texture feeds roughness (green) and bump (red).
    packed.data[k]=128+grit;
    packed.data[k+1]=Math.max(69,Math.min(225,value*2.65-58+grit*.75));
    packed.data[k+3]=255;
    for(let c=0;c<3;c++)pixels.data[k+c]+=grit-edge*43;
  }
  x.putImageData(pixels,0,0); data.putImageData(packed,0,0);
  return {stone, surface:done(compact(surface),{srgb:false})};
}

export function roadTex(kind, stone, seed) {
  const [c,x]=cv(W,H), R=rng(seed);
  x.drawImage(stone,0,0);
  const rural=kind==='orchard', runway=kind==='airport';
  if (rural || kind==='beach') {
    x.fillStyle=rural?'#ad723e38':'#dfd4b22d'; x.fillRect(0,0,W,H);
    blobs(x,W,H,R,'#bc9665',58,12,62,.7,1.2,.22);
  }
  const line=(pos,width,color,dash=H,period=H)=>{
    x.fillStyle=color;
    for(let y=0;y<H;y+=period)x.fillRect(W/2+(pos-width/2)*ppm,y,width*ppm,dash);
  };
  for(const side of [-1,1]){
    line((HALF-.42)*side, .105, runway?'#f6ede0':'#e4ae3d');
    if(kind==='plaza'||kind==='cliff')line((HALF-.27)*side,.055,'#d39a37');
    // Reflective shoulder ribs at one-metre intervals, with a darker saw cut.
    if(!rural&&!runway){
      line((HALF-.13)*side,.18,'#191d21ae',13,ppm);
      line((HALF-.13)*side,.18,'#f3dfabbb',6,ppm);
    }
    if(!rural)line(2.66*side,.105,'#fff6cf',8,384);
    if(!runway)line(2.8*side,.11,'#ece8d9',rural?97:154,384);
    if(runway){line((HALF-1.1)*side,.34,'#e6dfca',235,768);line(2.8*side,.09,'#e6dfca',110,384);}
    if(kind==='plaza') {
      const left=side<0?10:W-28;
      x.fillStyle='#292d32'; x.fillRect(left,484,18,45);
      x.fillStyle='#727477';
      for(let k=0;k<9;k++)x.fillRect(left+1,485+k*5,16,2);
    }
  }
  if(runway)line(0,.23,'#f4f1df',290,512);else line(0,.11,'#ece8d9',rural?97:154,384);
  // Broken rubber trails with feathered ends.
  for(let i=0;i<(runway?14:4);i++){
    const u=95+R()*(W-218), v=60+R()*830, shift=R()*108-54;
    const g=x.createLinearGradient(0,v,0,v+555);
    g.addColorStop(0,'#11121300'); g.addColorStop(.6,'#11121370'); g.addColorStop(1,'#11121300');
    for(const a of [u-38,u+38]){
      x.beginPath(); x.moveTo(a,v); x.bezierCurveTo(a,v+210,a+shift,v+346,a+shift,v+555);
      x.strokeStyle=g; x.lineWidth=11; x.stroke();
    }
  }
  // Staggered tar repairs cross the wheel grooves.
  if(!rural){
    for(const y of [237,1047]){
      x.beginPath();x.moveTo(0,y);
      for(let u=0;u<=W;u+=8)x.lineTo(u,y+Math.sin(u*.038)*4+R()*5);
      x.strokeStyle='#14191c80';x.lineWidth=3;x.stroke();
    }
  }
  specks(x,W,H,R,'#555459',21600,1.8,.55,1.4,.68);
  return done(compact(c));
}

export function routeSign(title, number) {
  const [c,x]=cv(768,160);
  x.fillStyle='#123d3f'; x.fillRect(0,0,768,160);
  x.lineWidth=5; x.strokeStyle='#ecead4'; x.strokeRect(6,6,756,148);
  x.fillStyle='#f4b639'; x.fillRect(22,22,125,116);
  x.textAlign='center'; x.textBaseline='middle';
  x.fillStyle='#19232a'; x.font='900 73px Arial'; x.fillText(number,84,84);
  x.fillStyle='#fffce4'; x.font='bold 68px Arial'; x.fillText(title,398,83,456);
  x.fillRect(685,57,16,65);
  x.beginPath(); x.moveTo(693,33); x.lineTo(651,75); x.lineTo(735,75); x.fill();
  return done(c);
}

export function woodTex(base = '#b98a4c', seed = 5, planks = 4, border = true) {
  const S = 256; const [c, x] = cv(S, S); const R = rng(seed);
  const pw = S / planks;
  for (let i = 0; i < planks; i++) {
    const f = 0.85 + R() * 0.3; x.fillStyle = tone(base, f); x.fillRect(i * pw, 0, pw, S);
    x.strokeStyle = tone(base, f * 0.78, 0.5); x.lineWidth = 1;
    for (let k = 0; k < 9; k++) {
      const gx = i * pw + 4 + R() * (pw - 8); x.beginPath(); x.moveTo(gx, 0);
      for (let y = 0; y <= S; y += 16) x.lineTo(gx + Math.sin(y * 0.05 + k) * 2, y);
      x.stroke();
    }
    x.fillStyle = tone(base, 0.45, 0.8); x.fillRect(i * pw, 0, 2, S);
  }
  if (border) { x.strokeStyle = tone(base, 0.55); x.lineWidth = 18; x.strokeRect(9, 9, S - 18, S - 18); x.strokeStyle = tone(base, 0.4); x.lineWidth = 2; x.strokeRect(18, 18, S - 36, S - 36); }
  return done(c);
}

export function stripeTex(a, b, n = 8, horizontal = false) {
  const S = 256; const [c, x] = cv(S, S);
  for (let i = 0; i < n; i++) {
    x.fillStyle = i % 2 ? b : a;
    if (horizontal) x.fillRect(0, i * S / n, S, S / n); else x.fillRect(i * S / n, 0, S / n, S);
  }
  return done(c);
}

export function barkTex(base = '#6b4a2e', seed = 9) {
  const S = 128; const [c, x] = cv(S, S); const R = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const px = R() * S; x.strokeStyle = tone(base, 0.6 + R() * 0.7, 0.7); x.lineWidth = 1 + R() * 2.5;
    x.beginPath(); x.moveTo(px, 0); for (let y = 0; y <= S; y += 16) x.lineTo(px + Math.sin(y * 0.09 + i) * 2.5, y); x.stroke();
  }
  return done(c);
}

export function labelTex(text, bg, fg, w = 512, h = 160) {
  const [c, x] = cv(w, h);
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  x.fillStyle = fg; x.font = `900 ${Math.round(h * 0.52)}px "Trebuchet MS", system-ui, sans-serif`;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 4);
  // raccoon-tail ring stripes as a little logo
  for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? fg : 'rgba(0,0,0,.55)'; x.fillRect(16 + i * 14, h * 0.25, 12, h * 0.5); }
  return done(c);
}

// Tiling water normal map built from integer-frequency sine waves.
export function waterNormal(seed = 11) {
  const S = 256; const [c, x] = cv(S, S); const R = rng(seed);
  const waves = []; for (let i = 0; i < 7; i++) waves.push([1 + Math.floor(R() * 6), Math.floor(R() * 7) - 3, R() * 6.28, 0.4 + R() * 0.6]);
  const hgt = (px, py) => { let v = 0; for (const [fx, fy, ph, a] of waves) v += a * Math.sin((fx * px + fy * py) / S * Math.PI * 2 + ph); return v; };
  const img = x.createImageData(S, S);
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const dx = hgt(px + 1, py) - hgt(px - 1, py), dy = hgt(px, py + 1) - hgt(px, py - 1);
    let nx = -dx * 2.2, ny = -dy * 2.2, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (py * S + px) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = (ny * 0.5 + 0.5) * 255; img.data[i + 2] = (nz * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return done(c, { srgb: false });
}

export function radialTex(inner = 'rgba(0,0,0,.6)', outer = 'rgba(0,0,0,0)') {
  const S = 128; const [c, x] = cv(S, S);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function leafShape(len = 1, wid = 0.45) {
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.quadraticCurveTo(wid, len * 0.45, 0, len); s.quadraticCurveTo(-wid, len * 0.45, 0, 0);
  return s;
}
// UVs follow the outside line as the lane opens up and narrows again.
export function bypassTex(stone,passing=false) {
  const [c,x]=cv(208,H);
  x.drawImage(stone,100,0,208,H,0,0,208,H);
  if(passing){
    x.fillStyle='#f4dd99'; x.fillRect(181,0,8,H);
    x.fillStyle='#fffbe4';
    for(let y=0;y<H;y+=H/4)x.fillRect(8,y,7,H/9);
    return done(c);
  }
  x.fillStyle='#12664e60'; x.fillRect(0,0,208,H);
  x.fillStyle='#55edb4'; x.fillRect(178,0,8,H);
  x.strokeStyle='#bcffdf'; x.lineWidth=13;
  for(let y=96;y<H;y+=192){
    x.beginPath(); x.moveTo(53,y+36); x.lineTo(105,y); x.lineTo(157,y+36); x.stroke();
  }
  return done(c);
}

// Soft pools below the ceiling lights, six metres apart. Avoid extra point lights.
export function pools(id){
  const [c,x]=cv(224,192);
  x.fillStyle='#000'; x.fillRect(0,0,224,192);
  for(const u of [43,181]){
    for(const y of [-48,144,336]){
      const spot=x.createRadialGradient(u,y,0,u,y,87);
      spot.addColorStop(0,id==='plaza'?'#805021':'#246174');
      spot.addColorStop(1,'#00000000');
      x.fillStyle=spot; x.fillRect(0,0,224,192);
    }
  }
  const t=done(c); t.repeat.y=4; return t;
}

// ---- side streets ----
const ONCE = new Map();
export function once(key, make) { if (!ONCE.has(key)) ONCE.set(key, make()); return ONCE.get(key); }
// One 24 m length of side street, 6.8 m across: alley, pier, farm, quarry or apron.
export function streetTex(kind) {
  const sw = 326, sh = 1152, k = 48, [c, x] = cv(sw, sh), R = rng(kind.length * 97 + 5);
  const base = { alley: '#4a4b4d', pier: '#8d6a47', farm: '#8a6a48', quarry: '#80766a', apron: '#85888a' }[kind];
  x.fillStyle = base; x.fillRect(0, 0, sw, sh);
  if (kind === 'pier') {
    for (let y = 0; y < sh; y += 12) {
      x.fillStyle = tone(base, 0.78 + R() * 0.42); x.fillRect(0, y, sw, 11);
      x.fillStyle = 'rgba(30,18,8,.65)'; x.fillRect(0, y + 11, sw, 1.5);
      for (const u of [14, sw / 2, sw - 14]) { x.fillStyle = 'rgba(40,30,22,.7)'; x.fillRect(u, y + 5, 2, 2); }
    }
    blobs(x, sw, sh, R, base, 40, 20, 90, 0.7, 1.2, 0.3);
  } else {
    blobs(x, sw, sh, R, base, 150, 12, 100, 0.55, 1.4, 0.5);
    specks(x, sw, sh, R, base, 9000, kind === 'quarry' ? 3 : 1.8, 0.5, 1.45, 0.7);
    if (kind === 'farm' || kind === 'quarry') for (const u of [sw * 0.3, sw * 0.7]) {
      const g = x.createLinearGradient(u - 26, 0, u + 26, 0); g.addColorStop(0, 'rgba(50,34,20,0)'); g.addColorStop(0.5, 'rgba(50,34,20,.5)'); g.addColorStop(1, 'rgba(50,34,20,0)');
      x.fillStyle = g; x.fillRect(u - 26, 0, 52, sh);
    }
    if (kind === 'farm') blades(x, 40, sh, R, '#6f8a3c', 700), x.save(), x.translate(sw / 2 - 20, 0), blades(x, 40, sh, R, '#6f8a3c', 900), x.restore(), x.save(), x.translate(sw - 40, 0), blades(x, 40, sh, R, '#6f8a3c', 700), x.restore();
    if (kind === 'apron') {
      x.strokeStyle = 'rgba(40,42,44,.6)'; x.lineWidth = 3;
      for (let y = 0; y <= sh; y += sh / 4) { x.beginPath(); x.moveTo(0, y); x.lineTo(sw, y); x.stroke(); }
      x.fillStyle = '#e8b52c'; x.fillRect(sw / 2 - 4, 0, 8, sh);
    }
    if (kind === 'alley') {
      x.fillStyle = 'rgba(16,18,22,.55)'; x.fillRect(sw / 2 - 9, 0, 18, sh);
      for (let y = 60; y < sh; y += 288) { x.fillStyle = '#2a2e31'; x.fillRect(sw / 2 - 16, y, 32, 32); x.fillStyle = '#6d7274'; for (let i = 0; i < 5; i++) x.fillRect(sw / 2 - 13, y + 4 + i * 6, 26, 2.5); }
      for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(26,28,32,.4)'; x.fillRect(R() * sw * 0.8, R() * sh, 30 + R() * 70, 30 + R() * 120); }
    }
  }
  return done(compact(c));
}
export function brickTex() {
  const S = 256, [c, x] = cv(S, S), R = rng(41);
  x.fillStyle = '#5a5048'; x.fillRect(0, 0, S, S);
  for (let row = 0; row < 16; row++) for (let i = -1; i < 8; i++) {
    x.fillStyle = tone('#a5604a', 0.75 + R() * 0.55); x.fillRect(i * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14);
  }
  blobs(x, S, S, R, '#4a3a32', 22, 20, 70, 0.6, 1.1, 0.4);
  return done(c);
}
export function exitSign(name, side, street) {
  const [c, x] = cv(736, 240);
  x.fillStyle = '#17473a'; x.fillRect(0, 0, 736, 240);
  x.lineWidth = 7; x.strokeStyle = '#ecead4'; x.strokeRect(9, 9, 718, 222);
  x.fillStyle = '#fffce4'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = 'bold 74px Arial'; x.fillText(name, 368 - side * 52, 92, 560);
  x.font = 'bold 44px Arial'; x.fillStyle = '#f4b639'; x.fillText(street.toUpperCase(), 368 - side * 52, 172, 520);
  x.save(); x.translate(side > 0 ? 652 : 84, 122); x.rotate(side * 0.75); x.fillStyle = '#fffce4';
  x.fillRect(-9, -10, 18, 74); x.beginPath(); x.moveTo(0, -62); x.lineTo(-40, -8); x.lineTo(40, -8); x.fill(); x.restore();
  return done(c);
}
export function limitSign(text) {
  const [c, x] = cv(256, 256);
  x.fillStyle = '#c22a1e'; x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#f7f3ea'; x.beginPath(); x.arc(128, 128, 96, 0, 7); x.fill();
  x.fillStyle = '#17191c'; x.font = '900 104px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 128, 134);
  return done(c);
}

// ---- weather ----
// Tiling value noise in several octaves, as an array of 0..1 values.
function fractal(S, seed, first, octaves) {
  const out = new Float32Array(S * S), R = rng(seed);
  let amp = 1, total = 0;
  for (let o = 0, f = first; o < octaves; o++, f *= 2, amp *= 0.52) {
    const grid = Array.from({ length: f * f }, () => R());
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * f, v = y / S * f, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
      const g = (m, n) => grid[(n % f) * f + (m % f)];
      out[y * S + x] += amp * ((g(i, j) * (1 - p) + g(i + 1, j) * p) * (1 - q) + (g(i, j + 1) * (1 - p) + g(i + 1, j + 1) * p) * q);
    }
    total += amp;
  }
  let lo = 9, hi = -9;
  for (let i = 0; i < out.length; i++) { out[i] /= total; lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  return out.map((v) => (v - lo) / (hi - lo));
}
function greyTex(values, S) {
  const [c, x] = cv(S, S), img = x.createImageData(S, S);
  for (let i = 0; i < values.length; i++) { const v = values[i] * 255; img.data.set([v, v, v, 255], i * 4); }
  x.putImageData(img, 0, 0);
  return done(c, { srgb: false });
}
export const cloudNoise = () => once('clouds', () => greyTex(fractal(256, 311, 4, 6), 256));
// Where water collects: patches, plus a shallow film in the wheel ruts of every lane.
export const puddleTex = () => once('puddles', () => {
  const S = 256, n = fractal(S, 77, 5, 5);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const across = (x / S - 0.5) * HALF * 2, rut = Math.min(...LANES.flatMap((l) => [Math.abs(across - l - 0.6), Math.abs(across - l + 0.6)]));
    n[y * S + x] = Math.min(1, n[y * S + x] + 0.16 * Math.max(0, 1 - rut / 0.42));
  }
  return greyTex(n, S);
});
export const streakTex = () => once('streak', () => {
  const [c, x] = cv(64, 128), img = x.createImageData(64, 128), R = rng(5);
  const ripple = Array.from({ length: 128 }, () => 0.78 + R() * 0.44);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const u = Math.abs(i / 63 - 0.5) * 2, v = Math.abs(j / 127 - 0.5) * 2, a = Math.pow(Math.max(0, 1 - u), 2.2) * Math.pow(Math.max(0, 1 - v), 1.4) * ripple[j] * 255;
    img.data.set([a, a, a, 255], (j * 64 + i) * 4);
  }
  x.putImageData(img, 0, 0);
  const t = done(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
});
// A repeating six-storey facade. Separate glass and light maps keep dark
// windows readable in the sun and light only occupied rooms at dusk.
export const waterfront = () => once('waterfront', () => {
  const [wall,x]=cv(256,288),[light,l]=cv(256,288),R=rng(308);
  x.fillStyle='#dccfc0';x.fillRect(0,0,256,288);
  l.fillStyle='#000';l.fillRect(0,0,256,288);
  for(let y=0;y<288;y+=48){
    x.fillStyle='#948a80';x.fillRect(0,y,256,3);
    for(let u=4;u<256;u+=32){
      x.fillStyle='#303137';x.fillRect(u,y+7,24,32);
      x.fillStyle=R()<.5?'#71919d':'#516b7a';x.fillRect(u+2,y+10,20,27);
      x.fillStyle='#fff2db';x.fillRect(u-1,y+39,26,3);
      if(R()<.31){
        l.fillStyle=R()<.8?'#ffbc71':'#c2edff';l.fillRect(u+2,y+10,20,27);
      }
      for(const ctx of [x,l]){
        ctx.fillStyle='#252d31';ctx.fillRect(u+11,y+9,2,29);ctx.fillRect(u,y+18,24,2);
      }
    }
  }
  return {map:done(wall),emissiveMap:done(light)};
});

// Office windows for the far skyline, about a third of them lit.
export const windowsTex = () => once('windows', () => {
  const [c, x] = cv(128, 256), R = rng(19);
  x.fillStyle = '#000'; x.fillRect(0, 0, 128, 256);
  for (let j = 0; j < 26; j++) for (let i = 0; i < 11; i++) if (R() < 0.36) {
    x.fillStyle = ['#ffcf85', '#ffe3b0', '#ffb765', '#cfe0ff'][Math.floor(R() * R() * 4)]; x.globalAlpha = 0.45 + R() * 0.55;
    x.fillRect(5 + i * 11, 6 + j * 9.6, 6.5, 5);
  }
  x.globalAlpha = 1;
  return done(c);
});
