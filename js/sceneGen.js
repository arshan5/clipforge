// Generated animated scenes: nature, ocean, night sky, city, space ... drawn live from code.
// No files and no internet needed, so AI Scenes can always build a scene for any sentence.
// A scene clip carries  gen: { theme, tod, seed, pal }  and is drawn by drawGenScene(ctx, gen, t, w, h).

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };
const mix = (a, b, k) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * k)).join(',')})`; };
const nz = (x, s) => Math.sin(x + s) * 0.5 + Math.sin(x * 2.17 + s * 1.7 + 1.3) * 0.3 + Math.sin(x * 4.9 + s * 2.9 + 0.7) * 0.2;

export const GEN_THEMES = ['mountains', 'ocean', 'forest', 'city', 'desert', 'snow', 'storm', 'meadow', 'space', 'abstract'];
export const GEN_TODS = ['dawn', 'day', 'dusk', 'night', 'storm'];

// time-of-day palettes
const TOD = {
  dawn: { sky: ['#1d2b64', '#f2905a', '#ffd9a0'], sun: '#fff0c4', glow: '255,205,130', ridge: ['#8a5a82', '#5c4470', '#352a57', '#1b1636'], haze: '#ffc9a0', cloud: '#ffd0b0', water: ['#e59a6a', '#1c2650'], sunY: 0.5 },
  day: { sky: ['#2a7de1', '#74bdf5', '#d8f1ff'], sun: '#fffbe0', glow: '255,255,225', ridge: ['#86aecb', '#5b8faa', '#3d6f78', '#25483f'], haze: '#e4f4ff', cloud: '#ffffff', water: ['#5dc2e8', '#0b4a7a'], sunY: 0.2 },
  dusk: { sky: ['#2b1055', '#d1457a', '#ffb36b'], sun: '#ffe2b0', glow: '255,170,110', ridge: ['#8a3f6e', '#5a2c5e', '#35204a', '#1a1030'], haze: '#ff9a8a', cloud: '#ff9a8a', water: ['#e0708a', '#1d1245'], sunY: 0.52 },
  night: { sky: ['#040816', '#0d1c46', '#27407a'], sun: '#eef2ff', glow: '150,180,255', ridge: ['#1e3050', '#14243e', '#0c172b', '#060b16'], haze: '#3a5a9a', cloud: '#5a6a9a', water: ['#1d3a6a', '#040a1a'], sunY: 0.2, stars: true },
  storm: { sky: ['#161d29', '#323e4e', '#6a7888'], sun: null, glow: '120,140,160', ridge: ['#4c5868', '#374352', '#27303c', '#161c25'], haze: '#8a98a8', cloud: '#2a3340', water: ['#4a5a6a', '#0c1118'], sunY: 0.3 },
};
const ABS = {
  gold: ['#140d04', '#5a3a0a', '#f0b84a'], blue: ['#050a1a', '#12306a', '#4aa3ff'], purple: ['#10051f', '#4a1d7a', '#ff6ad5'],
  teal: ['#021a1a', '#0b5a5a', '#5ef2d0'], red: ['#1a0505', '#7a1414', '#ff6a4a'], grey: ['#0b0d12', '#2a3040', '#7a8aa5'],
};
export const GEN_ABS = Object.keys(ABS);

// ---------- building blocks ----------
function sky(c, w, h, pal, hor) {
  const g = c.createLinearGradient(0, 0, 0, h * hor);
  g.addColorStop(0, pal.sky[0]); g.addColorStop(0.55, pal.sky[1]); g.addColorStop(1, pal.sky[2]);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}
function orb(c, x, y, r, col, glow, a = 0.55) {
  const g = c.createRadialGradient(x, y, r * 0.2, x, y, r * 6);
  g.addColorStop(0, `rgba(${glow},${a})`); g.addColorStop(1, `rgba(${glow},0)`);
  c.fillStyle = g; c.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
  c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}
function stars(c, w, h, t, seed, n, maxY) {
  const r = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h * maxY, s = 0.6 + r() * 1.5, ph = r() * TAU, sp = 0.8 + r() * 2;
    const a = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * sp + ph))) * clamp(1 - (y / (h * maxY)) * 0.55);
    c.fillStyle = `rgba(255,255,255,${a})`; const z = s * (w / 1280) * 1.3; c.fillRect(x, y, z, z);
  }
}
function clouds(c, w, h, t, seed, n, y0, y1, col, alpha, spd) {
  const r = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const cw = w * (0.18 + r() * 0.22), cy = h * (y0 + (y1 - y0) * r()), sp = spd * (0.5 + r()), x0 = r() * (w + 2 * cw);
    const x = ((x0 + t * sp) % (w + 2 * cw)) - cw;
    for (let k = 0; k < 5; k++) {
      const ox = (k - 2) * cw * 0.22, oy = Math.sin(k * 1.7 + i) * cw * 0.04, rr = cw * (0.22 + 0.1 * Math.sin(k * 2.1 + i));
      const g = c.createRadialGradient(x + ox, cy + oy, 0, x + ox, cy + oy, rr);
      g.addColorStop(0, rgba(col, alpha)); g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g; c.fillRect(x + ox - rr, cy + oy - rr, rr * 2, rr * 2);
    }
  }
}
function ridge(c, w, h, baseY, amp, off, seed, fill, haze, hazeA) {
  c.beginPath(); c.moveTo(0, h);
  for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, baseY - amp * (0.55 + 0.45 * nz(((x + off) / w) * 3.2, seed)));
  c.lineTo(w, h); c.closePath();
  const g = c.createLinearGradient(0, baseY - amp, 0, baseY + amp * 0.7);
  g.addColorStop(0, mix(fill, haze, hazeA)); g.addColorStop(1, fill);
  c.fillStyle = g; c.fill();
}
function dunes(c, w, h, baseY, amp, off, seed, fill, haze, hazeA) {
  c.beginPath(); c.moveTo(0, h);
  for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, baseY - amp * (0.5 + 0.5 * Math.sin(((x + off) / w) * 3.1 + seed) * (0.7 + 0.3 * Math.sin(((x + off) / w) * 7 + seed * 2))));
  c.lineTo(w, h); c.closePath();
  const g = c.createLinearGradient(0, baseY - amp, 0, baseY + amp);
  g.addColorStop(0, mix(fill, haze, hazeA)); g.addColorStop(1, fill); c.fillStyle = g; c.fill();
}
function pines(c, w, h, baseY, size, off, seed, fill, n) {
  const r = mulberry(seed), span = w * 1.4;
  c.fillStyle = fill;
  for (let i = 0; i < n; i++) {
    const bx = ((((r() * span - off) % span) + span) % span) - w * 0.2, s = size * (0.7 + r() * 0.6);
    for (let k = 0; k < 3; k++) {
      const y = baseY - s * k * 0.27, half = s * 0.3 * (1 - k * 0.2);
      c.beginPath(); c.moveTo(bx - half, y); c.lineTo(bx, y - s * 0.52); c.lineTo(bx + half, y); c.closePath(); c.fill();
    }
  }
  c.fillRect(0, baseY - 1, w, h - baseY + 1);
}
function skyline(c, w, h, baseY, off, seed, fill, lit, t, hmax, n) {
  const r = mulberry(seed), span = w * 1.3;
  for (let i = 0; i < n; i++) {
    const bw = w * (0.04 + r() * 0.06), bh = h * hmax * (0.3 + r() * 0.7), bx = ((((r() * span - off) % span) + span) % span) - w * 0.15;
    c.fillStyle = fill; c.fillRect(bx, baseY - bh, bw, bh + h);
    if (lit) {
      const cols = Math.floor(bw / (w * 0.012)), rows = Math.floor(bh / (h * 0.03));
      for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
        const q = mulberry(seed * 7 + i * 131 + a * 17 + b)();
        if (q < 0.42) {
          const f = q < 0.03 ? (Math.sin(t * 3 + a + b) > 0 ? 1 : 0.15) : 1;
          c.fillStyle = `rgba(255,214,120,${0.75 * f})`;
          c.fillRect(bx + w * 0.006 + a * w * 0.012, baseY - bh + h * 0.012 + b * h * 0.03, w * 0.007, h * 0.014);
        }
      }
    }
  }
}
function rain(c, w, h, t, seed, n, col) {
  const r = mulberry(seed); c.strokeStyle = col; c.lineWidth = Math.max(1, w / 900); c.beginPath();
  for (let i = 0; i < n; i++) {
    const y = (r() * h + t * h * (1.1 + r() * 0.7)) % h, x = r() * w - y * 0.12, len = h * (0.025 + r() * 0.03);
    c.moveTo(x, y); c.lineTo(x - len * 0.12, y + len);
  }
  c.stroke();
}
function snow(c, w, h, t, seed, n) {
  const r = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const sp = 0.05 + r() * 0.1, y = (r() * h + t * h * sp) % h, x = (r() * w + Math.sin(t * 0.7 + i) * w * 0.02) % w, s = (0.6 + r() * 2.2) * (w / 1280);
    c.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.5})`; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
  }
}
function motes(c, w, h, t, seed, n, col, size = 2.2) {
  const r = mulberry(seed);
  for (let i = 0; i < n; i++) {
    const bx = r() * w, by = r() * h, sp = 0.2 + r() * 0.5, ph = r() * TAU;
    const x = bx + Math.sin(t * sp + ph) * w * 0.04, y = by + Math.cos(t * sp * 0.8 + ph) * h * 0.04 - ((t * h * 0.01 * sp) % h);
    const yy = ((y % h) + h) % h, a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 1.5 * sp + ph)), s = size * (0.5 + r()) * (w / 1280);
    const g = c.createRadialGradient(x, yy, 0, x, yy, s * 4); g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(x - s * 4, yy - s * 4, s * 8, s * 8);
  }
}
function birds(c, w, h, t, seed, n) {
  const r = mulberry(seed); c.strokeStyle = 'rgba(20,20,30,.7)'; c.lineWidth = Math.max(1, w / 700); c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const sp = w * (0.03 + r() * 0.03), x = ((r() * w + t * sp) % (w * 1.2)) - w * 0.1, y = h * (0.15 + r() * 0.25) + Math.sin(t * 0.8 + i) * h * 0.012, s = w * (0.008 + r() * 0.008), fl = Math.sin(t * 7 + i * 2) * s * 0.6;
    c.beginPath(); c.moveTo(x - s, y - fl); c.quadraticCurveTo(x - s * 0.4, y - s * 0.4, x, y); c.quadraticCurveTo(x + s * 0.4, y - s * 0.4, x + s, y - fl); c.stroke();
  }
}
function vignette(c, w, h, a = 0.5) {
  const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`); c.fillStyle = g; c.fillRect(0, 0, w, h);
}

// ---------- the themes ----------
function mountains(c, w, h, t, g, pal) {
  const s = w / 1280;
  sky(c, w, h, pal, 0.75);
  if (pal.stars) stars(c, w, h, t, g.seed, 140, 0.6);
  const sx = w * (0.62 + 0.04 * Math.sin(g.seed)), sy = h * (pal.sunY + 0.015 * Math.sin(t * 0.2));
  if (pal.sun) orb(c, sx, sy, h * 0.07, pal.sun, pal.glow, pal.stars ? 0.35 : 0.6);
  clouds(c, w, h, t, g.seed + 1, 4, 0.12, 0.4, pal.cloud, pal.stars ? 0.22 : 0.5, 9 * s);
  if (!pal.stars && g.tod !== 'storm') birds(c, w, h, t, g.seed + 9, 4);
  const base = [0.6, 0.7, 0.8, 0.92], amp = [0.26, 0.2, 0.15, 0.1], spd = [3, 6, 11, 20], hz = [0.55, 0.4, 0.22, 0.08];
  for (let i = 0; i < 4; i++) ridge(c, w, h, h * base[i], h * amp[i], t * spd[i] * s, g.seed + i * 3.1, pal.ridge[i], pal.haze, hz[i]);
}
function ocean(c, w, h, t, g, pal) {
  sky(c, w, h, pal, 0.56);
  const hor = h * 0.56;
  if (pal.stars) stars(c, w, h, t, g.seed, 120, 0.5);
  const sx = w * 0.55, sy = h * (pal.sunY + 0.12 + 0.01 * Math.sin(t * 0.25));
  if (pal.sun) orb(c, sx, Math.min(sy, hor - h * 0.01), h * 0.06, pal.sun, pal.glow, 0.6);
  clouds(c, w, h, t, g.seed + 2, 4, 0.1, 0.38, pal.cloud, pal.stars ? 0.2 : 0.45, 8 * (w / 1280));
  ridge(c, w, h, hor + h * 0.004, h * 0.06, t * 2 * (w / 1280), g.seed + 8, pal.ridge[2], pal.haze, 0.5); // far headland
  const wg = c.createLinearGradient(0, hor, 0, h); wg.addColorStop(0, pal.water[0]); wg.addColorStop(1, pal.water[1]);
  c.fillStyle = wg; c.fillRect(0, hor, w, h - hor);
  if (pal.sun) { // sun path on the water
    const r = mulberry(g.seed + 4);
    for (let i = 0; i < 90; i++) {
      const k = r(), y = hor + (h - hor) * Math.pow(k, 1.4), half = w * (0.015 + 0.09 * k) * (0.4 + r()), x = sx + (r() - 0.5) * half * 2;
      const a = (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * (1.5 + r() * 3) + i))) * (1 - k * 0.6);
      c.fillStyle = `rgba(${pal.glow},${a * 0.8})`; c.fillRect(x, y, w * (0.01 + 0.02 * k), Math.max(1, h * 0.003));
    }
  }
  for (let i = 0; i < 16; i++) {
    const k = i / 15, y0 = hor + (h - hor) * Math.pow(k, 1.55), amp = h * (0.002 + 0.012 * k);
    c.beginPath();
    for (let x = 0; x <= w; x += 14) { const y = y0 + Math.sin((x / w) * (7 + i * 0.7) + t * (0.7 + k * 0.9) + i * 1.9) * amp; x ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.strokeStyle = `rgba(255,255,255,${0.04 + 0.1 * k})`; c.lineWidth = 1 + k * 2.2 * (w / 1280); c.stroke();
  }
}
function forest(c, w, h, t, g, pal) {
  const s = w / 1280;
  sky(c, w, h, pal, 0.8);
  if (pal.stars) stars(c, w, h, t, g.seed, 90, 0.4);
  if (pal.sun) orb(c, w * 0.3, h * (pal.sunY + 0.05), h * 0.05, pal.sun, pal.glow, 0.5);
  clouds(c, w, h, t, g.seed + 3, 3, 0.1, 0.35, pal.cloud, pal.stars ? 0.15 : 0.4, 7 * s);
  const green = g.tod === 'night' ? ['#0e2a2a', '#0a2020', '#06161a'] : g.tod === 'storm' ? ['#2c3c3a', '#1f2c2c', '#141e1f'] : g.tod === 'day' ? ['#4a8a58', '#2f6a44', '#1c4a32'] : ['#5a5a78', '#3a3a5c', '#22223c'];
  pines(c, w, h, h * 0.66, h * 0.34, t * 2 * s, g.seed + 1, mix(green[0], pal.haze, 0.35), 22);
  pines(c, w, h, h * 0.78, h * 0.46, t * 5 * s, g.seed + 2, mix(green[1], pal.haze, 0.15), 14);
  pines(c, w, h, h * 0.92, h * 0.7, t * 10 * s, g.seed + 3, green[2], 8);
  // light rays
  if (g.tod !== 'night' && g.tod !== 'storm') {
    for (let i = 0; i < 5; i++) {
      const a = 0.05 + 0.05 * Math.sin(t * 0.5 + i * 1.7), x0 = w * (0.1 + i * 0.12) + Math.sin(t * 0.2 + i) * w * 0.02;
      const gr = c.createLinearGradient(x0, 0, x0 + w * 0.2, h); gr.addColorStop(0, `rgba(${pal.glow},${a * 1.1})`); gr.addColorStop(1, `rgba(${pal.glow},0)`);
      c.fillStyle = gr; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + w * 0.05, 0); c.lineTo(x0 + w * 0.3, h); c.lineTo(x0 + w * 0.2, h); c.closePath(); c.fill();
    }
  }
  const mg = c.createLinearGradient(0, h * 0.6, 0, h); mg.addColorStop(0, rgba(pal.haze, 0)); mg.addColorStop(1, rgba(pal.haze, 0.18)); c.fillStyle = mg; c.fillRect(0, h * 0.6, w, h * 0.4);
  motes(c, w, h, t, g.seed + 5, g.tod === 'night' || g.tod === 'dusk' ? 28 : 16, g.tod === 'day' ? '#ffffff' : '#d8ff7a', 2);
}
function city(c, w, h, t, g, pal) {
  const s = w / 1280, lit = g.tod === 'night' || g.tod === 'dusk' || g.tod === 'storm';
  sky(c, w, h, pal, 0.8);
  if (pal.stars) stars(c, w, h, t, g.seed, 80, 0.45);
  if (pal.sun) orb(c, w * 0.7, h * (pal.sunY + 0.08), h * 0.055, pal.sun, pal.glow, 0.5);
  clouds(c, w, h, t, g.seed + 3, 4, 0.08, 0.4, pal.cloud, pal.stars ? 0.15 : 0.4, 9 * s);
  skyline(c, w, h, h * 0.7, t * 3 * s, g.seed + 1, mix(pal.ridge[0], pal.haze, 0.3), lit, t, 0.4, 20);
  skyline(c, w, h, h * 0.8, t * 7 * s, g.seed + 2, pal.ridge[1], lit, t, 0.5, 15);
  skyline(c, w, h, h * 0.9, t * 14 * s, g.seed + 3, pal.ridge[3], lit, t, 0.55, 9);
  // road with moving headlights
  c.fillStyle = pal.ridge[3]; c.fillRect(0, h * 0.9, w, h * 0.1);
  const r = mulberry(g.seed + 6);
  for (let i = 0; i < 8; i++) {
    const dir = i % 2 ? 1 : -1, sp = w * (0.08 + r() * 0.1), x = (((r() * w + dir * t * sp) % w) + w) % w, y = h * (dir > 0 ? 0.945 : 0.975);
    const gr = c.createRadialGradient(x, y, 0, x, y, w * 0.05); gr.addColorStop(0, dir > 0 ? 'rgba(255,240,200,.95)' : 'rgba(255,60,50,.9)'); gr.addColorStop(1, 'rgba(255,200,100,0)');
    c.fillStyle = gr; c.fillRect(x - w * 0.05, y - w * 0.05, w * 0.1, w * 0.1);
  }
}
function desert(c, w, h, t, g, pal) {
  const s = w / 1280;
  sky(c, w, h, pal, 0.7);
  if (pal.stars) stars(c, w, h, t, g.seed, 120, 0.55);
  if (pal.sun) orb(c, w * 0.5, h * (pal.sunY + 0.12), h * 0.1, pal.sun, pal.glow, 0.7);
  clouds(c, w, h, t, g.seed + 3, 2, 0.1, 0.3, pal.cloud, 0.25, 6 * s);
  const sand = g.tod === 'night' ? ['#2a3350', '#1c2440', '#10172c'] : g.tod === 'storm' ? ['#6a6a60', '#4a4a44', '#2e2e2a'] : ['#e8b060', '#c98a45', '#8a5a2e'];
  dunes(c, w, h, h * 0.66, h * 0.1, t * 3 * s, g.seed, sand[0], pal.haze, 0.45);
  dunes(c, w, h, h * 0.78, h * 0.13, t * 7 * s, g.seed + 2, sand[1], pal.haze, 0.15);
  dunes(c, w, h, h * 0.92, h * 0.16, t * 13 * s, g.seed + 5, sand[2], pal.haze, 0.05);
  motes(c, w, h, t, g.seed + 7, 30, '#ffe0a0', 1.4);
}
function snowy(c, w, h, t, g, pal) {
  const s = w / 1280, p2 = { ...pal, sky: g.tod === 'night' ? pal.sky : ['#6f8aa8', '#a9bfd6', '#e6eef6'], ridge: g.tod === 'night' ? ['#8aa0c4', '#5a6e96', '#34456a', '#1a2540'] : ['#e8eff7', '#c3d3e4', '#9db4cc', '#dfe9f3'] };
  sky(c, w, h, p2, 0.75);
  if (pal.stars) stars(c, w, h, t, g.seed, 120, 0.5);
  if (g.tod === 'night' && pal.sun) orb(c, w * 0.7, h * 0.2, h * 0.05, pal.sun, pal.glow, 0.4);
  clouds(c, w, h, t, g.seed + 1, 4, 0.1, 0.35, '#ffffff', 0.3, 8 * s);
  const base = [0.58, 0.7, 0.82, 0.94], amp = [0.3, 0.2, 0.14, 0.08], spd = [2, 5, 9, 16];
  for (let i = 0; i < 2; i++) ridge(c, w, h, h * base[i], h * amp[i], t * spd[i] * s, g.seed + i * 2.7, p2.ridge[i], '#ffffff', 0.4 - i * 0.2);
  pines(c, w, h, h * base[2], h * 0.3, t * spd[2] * s, g.seed + 4, g.tod === 'night' ? '#16243c' : '#4a6a7a', 14);
  ridge(c, w, h, h * base[3], h * amp[3], t * spd[3] * s, g.seed + 6, p2.ridge[3], '#ffffff', 0.1);
  snow(c, w, h, t, g.seed + 8, 150);
}
function storm(c, w, h, t, g, pal) {
  const s = w / 1280;
  sky(c, w, h, pal, 0.8);
  clouds(c, w, h, t, g.seed + 1, 7, 0.02, 0.4, '#1c2430', 0.75, 14 * s);
  clouds(c, w, h, t, g.seed + 2, 5, 0.08, 0.5, '#3a4656', 0.5, 22 * s);
  const flash = Math.max(0, Math.sin(t * 0.9 + g.seed) * Math.sin(t * 7.3)) ** 6;
  if (flash > 0.05) { c.fillStyle = `rgba(210,225,255,${flash * 0.55})`; c.fillRect(0, 0, w, h); }
  ridge(c, w, h, h * 0.72, h * 0.18, t * 4 * s, g.seed + 3, pal.ridge[1], pal.haze, 0.3);
  ridge(c, w, h, h * 0.86, h * 0.12, t * 9 * s, g.seed + 4, pal.ridge[3], pal.haze, 0.1);
  rain(c, w, h, t, g.seed + 5, 260, 'rgba(190,210,235,.35)');
  rain(c, w, h, t * 1.3, g.seed + 6, 120, 'rgba(220,235,255,.5)');
}
function meadow(c, w, h, t, g, pal) {
  const s = w / 1280;
  sky(c, w, h, pal, 0.7);
  if (pal.stars) stars(c, w, h, t, g.seed, 100, 0.5);
  if (pal.sun) orb(c, w * 0.7, h * (pal.sunY + 0.02), h * 0.065, pal.sun, pal.glow, 0.6);
  clouds(c, w, h, t, g.seed + 1, 5, 0.08, 0.4, pal.cloud, pal.stars ? 0.15 : 0.55, 9 * s);
  const night = g.tod === 'night', gr = night ? ['#1c3a46', '#14303a', '#0c2028'] : g.tod === 'dusk' || g.tod === 'dawn' ? ['#6a8a6a', '#4a7a58', '#2a5a40'] : ['#7fc46a', '#52a352', '#2f7a3f'];
  ridge(c, w, h, h * 0.64, h * 0.12, t * 3 * s, g.seed + 1, gr[0], pal.haze, 0.35);
  ridge(c, w, h, h * 0.76, h * 0.14, t * 6 * s, g.seed + 2, gr[1], pal.haze, 0.15);
  ridge(c, w, h, h * 0.9, h * 0.14, t * 11 * s, g.seed + 3, gr[2], pal.haze, 0.05);
  const r = mulberry(g.seed + 11), cols = ['#ff5a7a', '#ffd23f', '#ffffff', '#b57bff', '#ff9a3d'];
  for (let i = 0; i < 110; i++) {
    const x = r() * w, y = h * (0.8 + r() * 0.2), z = (0.5 + (y / h - 0.8) * 5) * (w / 1280) * 3, sw = Math.sin(t * 1.6 + i) * z * 0.6;
    c.strokeStyle = night ? '#0c2a28' : '#2f7a3f'; c.lineWidth = Math.max(1, z * 0.3); c.beginPath(); c.moveTo(x, y + z * 4); c.quadraticCurveTo(x, y + z * 2, x + sw, y); c.stroke();
    c.fillStyle = night ? '#6a7ab0' : cols[i % cols.length]; c.beginPath(); c.arc(x + sw, y, z, 0, TAU); c.fill();
  }
  if (!night) { // butterflies
    for (let i = 0; i < 3; i++) {
      const x = w * (0.2 + 0.3 * i) + Math.sin(t * 0.6 + i * 2) * w * 0.1, y = h * (0.62 + 0.08 * i) + Math.cos(t * 0.9 + i) * h * 0.04, fl = Math.abs(Math.sin(t * 9 + i)), sz = w * 0.01;
      c.fillStyle = ['#ffd23f', '#ff7aa8', '#7ad7ff'][i]; c.beginPath(); c.ellipse(x - sz * 0.5, y, sz * 0.6 * fl + 0.5, sz, -0.4, 0, TAU); c.ellipse(x + sz * 0.5, y, sz * 0.6 * fl + 0.5, sz, 0.4, 0, TAU); c.fill();
    }
  }
  motes(c, w, h, t, g.seed + 13, 18, night ? '#d8ff7a' : '#ffffff', 1.6);
}
function space(c, w, h, t, g) {
  const s = w / 1280, bg = c.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#02030a'); bg.addColorStop(1, '#0a0620'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const r = mulberry(g.seed), cols = [['120,60,255'], ['255,80,170'], ['40,160,255'], ['60,220,200']];
  for (let i = 0; i < 4; i++) {
    const x = w * (0.2 + r() * 0.6) + Math.sin(t * 0.07 + i * 2) * w * 0.05, y = h * (0.2 + r() * 0.6) + Math.cos(t * 0.06 + i) * h * 0.05, rr = w * (0.25 + r() * 0.25);
    const gr = c.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${cols[i][0]},0.28)`); gr.addColorStop(1, `rgba(${cols[i][0]},0)`); c.fillStyle = gr; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  stars(c, w, h, t, g.seed + 1, 220, 1);
  const st = mulberry(g.seed + 2);
  for (let i = 0; i < 60; i++) { const x = ((st() * w - t * (3 + st() * 8) * s) % w + w) % w, y = st() * h; c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(x, y, 1.6 * s, 1.6 * s); }
  // planet with a ring
  const px = w * 0.68, py = h * 0.55, pr = h * 0.2;
  c.save(); c.translate(px, py); c.rotate(-0.4);
  c.strokeStyle = 'rgba(230,200,160,.35)'; c.lineWidth = pr * 0.18; c.beginPath(); c.ellipse(0, 0, pr * 1.7, pr * 0.42, 0, Math.PI, TAU); c.stroke();
  c.save(); c.beginPath(); c.arc(0, 0, pr, 0, TAU); c.clip();
  const pg = c.createRadialGradient(-pr * 0.4, -pr * 0.4, pr * 0.1, 0, 0, pr);
  pg.addColorStop(0, '#f3c98a'); pg.addColorStop(0.6, '#b8693a'); pg.addColorStop(1, '#2a1208'); c.fillStyle = pg; c.fillRect(-pr, -pr, pr * 2, pr * 2);
  for (let b = 0; b < 5; b++) { c.fillStyle = `rgba(90,40,10,${0.1 + (b % 2) * 0.08})`; c.fillRect(-pr, -pr * 0.6 + b * pr * 0.28 + Math.sin(t * 0.2 + b) * 2, pr * 2, pr * 0.1); }
  c.restore();
  c.restore();
  c.save(); c.translate(px, py); c.rotate(-0.4); c.strokeStyle = 'rgba(240,215,175,.55)'; c.lineWidth = pr * 0.14; c.beginPath(); c.ellipse(0, 0, pr * 1.7, pr * 0.42, 0, 0, Math.PI); c.stroke(); c.restore();
  const k = (t * 0.25 + g.seed * 0.13) % 1; // shooting star
  if (k < 0.22) { const q = k / 0.22, x = w * (0.1 + 0.5 * q), y = h * (0.1 + 0.25 * q); const gr = c.createLinearGradient(x, y, x - w * 0.1, y - h * 0.05); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.strokeStyle = gr; c.lineWidth = 2 * s; c.beginPath(); c.moveTo(x, y); c.lineTo(x - w * 0.1, y - h * 0.05); c.stroke(); }
}
function abstract(c, w, h, t, g) {
  const pal = ABS[g.pal] || ABS.gold, s = w / 1280;
  const bg = c.createLinearGradient(0, 0, w * 0.4, h); bg.addColorStop(0, pal[0]); bg.addColorStop(0.55, pal[1]); bg.addColorStop(1, pal[0]); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const r = mulberry(g.seed);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x = w * (0.1 + r() * 0.8) + Math.sin(t * (0.1 + r() * 0.15) + i * 2) * w * 0.08, y = h * (0.1 + r() * 0.8) + Math.cos(t * (0.1 + r() * 0.12) + i) * h * 0.08, rr = w * (0.18 + r() * 0.22);
    const gr = c.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, rgba(pal[2], 0.3)); gr.addColorStop(1, rgba(pal[2], 0)); c.fillStyle = gr; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  for (let i = 0; i < 26; i++) { // bokeh
    const bx = r() * w, by = r() * h, sp = 0.15 + r() * 0.3, rr = (6 + r() * 34) * s, ph = r() * TAU;
    const x = bx + Math.sin(t * sp + ph) * w * 0.05, y = (((by - t * h * 0.03 * sp * 3) % h) + h) % h, a = (0.1 + 0.25 * r()) * (0.6 + 0.4 * Math.sin(t * sp * 2 + ph));
    c.fillStyle = rgba(pal[2], a); c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill();
    c.strokeStyle = rgba('#ffffff', a * 0.5); c.lineWidth = 1; c.stroke();
  }
  const sw = ((t * 0.12) % 1.6) - 0.3; // light sweep
  const lg = c.createLinearGradient(w * sw, 0, w * (sw + 0.25), h * 0.4); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, rgba(pal[2], 0.1)); lg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = lg; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
}

const DRAW = { mountains, ocean, forest, city, desert, snow: snowy, storm, meadow, space, abstract };

const THUMBS = new Map();
export function genThumb(gen) {
  const key = JSON.stringify(gen);
  let u = THUMBS.get(key);
  if (!u) {
    const c = document.createElement('canvas'); c.width = 192; c.height = 108;
    drawGenScene(c.getContext('2d'), gen, 2, 192, 108);
    u = c.toDataURL('image/jpeg', 0.7); THUMBS.set(key, u);
  }
  return u;
}
export const GEN_NAMES = { mountains: 'Mountains', ocean: 'Ocean', forest: 'Forest', city: 'City', desert: 'Desert', snow: 'Snow', storm: 'Storm', meadow: 'Meadow', space: 'Space', abstract: 'Abstract' };

export function drawGenScene(ctx, gen, t, w, h) {
  const g = { theme: 'mountains', tod: 'day', seed: 1, ...gen };
  const tod = g.theme === 'storm' ? 'storm' : g.tod;
  const pal = TOD[tod] || TOD.day;
  ctx.save();
  (DRAW[g.theme] || mountains)(ctx, w, h, t, g, pal);
  vignette(ctx, w, h, g.theme === 'space' ? 0.35 : 0.42);
  ctx.restore();
}
