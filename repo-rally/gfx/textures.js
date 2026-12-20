// Procedural canvas textures. Everything is generated at startup, no image files.
import * as THREE from 'three';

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
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = TEX.aniso;
  return t;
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
  grass: '#5e9c45', grassRich: '#4d9638', grassDry: '#8a9358', grassShort: '#7a9862', sand: '#e9d6a6',
};
export function groundTex(kind, seed = 1) {
  const S = 256, base = GROUND[kind];
  const [c, x] = cv(S, S); const R = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  if (kind === 'sand') {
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

// Road tiles: 448x512 px = 7 x 8 world units (64 px per unit). Repeats only along the road.
export function roadTex(kind, seed = 3) {
  const W = 448, H = 512, U = 64;
  const [c, x] = cv(W, H); const R = rng(seed);
  if (kind === 'cobble') {
    x.fillStyle = '#6a6156'; x.fillRect(0, 0, W, H);
    const sh = 32;
    for (let row = 0; row < H / sh; row++) {
      let px = (row % 2) ? -22 : 0;
      while (px < W) {
        const sw = 34 + R() * 24, f = 0.84 + R() * 0.3, base = R() < 0.5 ? '#cdbfa3' : '#b8ad99';
        x.fillStyle = tone(base, f); roundRect(x, px + 2, row * sh + 2, sw - 4, sh - 4, 8); x.fill();
        x.fillStyle = tone(base, f * 1.14, 0.55); roundRect(x, px + 5, row * sh + 4, sw - 12, 7, 3); x.fill();
        x.fillStyle = tone(base, f * 0.8, 0.35); roundRect(x, px + 4, row * sh + sh - 9, sw - 10, 5, 2); x.fill();
        px += sw;
      }
    }
    x.fillStyle = 'rgba(70,62,54,.7)'; x.fillRect(0, 0, 12, H); x.fillRect(W - 12, 0, 12, H);
    return done(c);
  }
  if (kind === 'dirt') {
    const base = '#a57a4c';
    x.fillStyle = base; x.fillRect(0, 0, W, H);
    blobs(x, W, H, R, base, 40, 25, 90, 0.82, 1.12, 0.5);
    for (const cx of [W / 2 - 1.55 * U, W / 2 + 1.55 * U]) {
      const g = x.createLinearGradient(cx - 0.45 * U, 0, cx + 0.45 * U, 0);
      g.addColorStop(0, 'rgba(90,60,35,0)'); g.addColorStop(0.5, 'rgba(90,60,35,.45)'); g.addColorStop(1, 'rgba(90,60,35,0)');
      x.fillStyle = g; x.fillRect(cx - 0.45 * U, 0, 0.9 * U, H);
    }
    specks(x, W, H, R, base, 8000, 2, 0.6, 1.3, 0.9);
    for (let i = 0; i < 60; i++) { x.fillStyle = tone('#cfc2a8', 0.8 + R() * 0.4); x.beginPath(); x.arc(R() * W, R() * H, 1.5 + R() * 3, 0, 7); x.fill(); }
    x.lineWidth = 1.4;
    for (let i = 0; i < 900; i++) {
      const px = W / 2 + (R() - 0.5) * 0.9 * U, py = R() * H; x.strokeStyle = tone('#5e9c45', 0.7 + R() * 0.5, 0.85);
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + (R() - 0.5) * 3, py - 4 - R() * 5); x.stroke();
    }
    for (const ex of [0, W]) {
      const g = x.createLinearGradient(ex, 0, ex === 0 ? 0.6 * U : W - 0.6 * U, 0);
      g.addColorStop(0, 'rgba(94,156,69,.9)'); g.addColorStop(1, 'rgba(94,156,69,0)'); x.fillStyle = g; x.fillRect(ex === 0 ? 0 : W - 0.6 * U, 0, 0.6 * U, H);
    }
    return done(c);
  }
  const base = kind === 'asphaltLight' ? '#7d7c79' : kind === 'runway' ? '#4b4d51' : '#5d5e62';
  x.fillStyle = base; x.fillRect(0, 0, W, H);
  blobs(x, W, H, R, base, 36, 30, 100, 0.84, 1.12, 0.55);
  specks(x, W, H, R, base, 11000, 1.7, 0.55, 1.45, 0.9);
  if (kind === 'asphaltLight') blobs(x, W, H, R, '#e9d6a6', 14, 20, 60, 0.9, 1, 0.25);
  // tar seams
  x.strokeStyle = tone(base, 0.55, 0.6); x.lineWidth = 2;
  for (let i = 0; i < 5; i++) { x.beginPath(); let px = R() * W, py = R() * H; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (R() - 0.5) * 40; py += 10 + R() * 30; x.lineTo(px, py); } x.stroke(); }
  const white = '#efeee6', yellow = '#f2c230';
  const edge = (col) => { x.fillStyle = col; x.fillRect(0.32 * U, 0, 0.14 * U, H); x.fillRect(W - 0.46 * U, 0, 0.14 * U, H); };
  if (kind === 'asphalt') {
    edge(white);
    x.fillStyle = yellow; x.fillRect(W / 2 - 0.2 * U, 0, 0.1 * U, H); x.fillRect(W / 2 + 0.1 * U, 0, 0.1 * U, H);
  } else if (kind === 'asphaltLight') {
    edge(white);
    x.fillStyle = white; for (let k = 0; k < 2; k++) x.fillRect(W / 2 - 0.08 * U, (k * 4 + 1) * U, 0.16 * U, 2 * U);
  } else if (kind === 'runway') {
    edge(white);
    x.fillStyle = white; x.fillRect(W / 2 - 0.16 * U, 1 * U, 0.32 * U, 4.5 * U);
    x.fillStyle = 'rgba(20,20,22,.35)';
    for (let i = 0; i < 6; i++) { const sx = W / 2 + (R() - 0.5) * 3 * U; x.fillRect(sx, R() * H * 0.5, 0.18 * U, H * (0.3 + R() * 0.4)); }
  }
  // wear over the paint
  specks(x, W, H, R, base, 2200, 2, 0.8, 1.1, 0.55);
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
