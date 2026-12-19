// Effects library: full-frame effects drawn over the picture (procedural, so preview and export match).
// Each effect: draw(ctx, w, h, t, o) with t = seconds since the effect started, o = { dur, a (strength 0..1) }.

export const EFFECT_CATS = ['Noise', 'Retro', 'Cinematic', 'Party', 'Dreamy', 'Split', 'Lens', 'Opening', 'Motion', 'Light', 'Color', 'Style', 'Frame', 'Glitch'];

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const rnd = (n) => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const lerp = (a, b, k) => a + (b - a) * k;
const eo = (x) => 1 - Math.pow(1 - clamp(x), 3);

// ---------- scratch canvases ----------
const scratch = [];
function sc(i, w, h) {
  let c = scratch[i];
  if (!c) c = scratch[i] = document.createElement('canvas');
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}
function snap(ctx, w, h, i = 0) {
  const c = sc(i, w, h);
  const x = c.getContext('2d');
  x.globalCompositeOperation = 'copy';
  x.drawImage(ctx.canvas, 0, 0, w, h);
  x.globalCompositeOperation = 'source-over';
  return c;
}
// redraw the current frame through a transform / filter. fn(ctx, src)
function redraw(ctx, w, h, fn, i = 0) {
  const s = snap(ctx, w, h, i);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  fn(ctx, s);
  ctx.restore();
}

// ---------- noise tiles ----------
const tiles = {};
function tile(kind, n) {
  const key = kind + n;
  if (tiles[key]) return tiles[key];
  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const x = c.getContext('2d');
  const id = x.createImageData(640, 360);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.random() * 255;
    if (kind === 'mono') { d[i] = d[i + 1] = d[i + 2] = v; } else { d[i] = Math.random() * 255; d[i + 1] = Math.random() * 255; d[i + 2] = Math.random() * 255; }
    d[i + 3] = 255;
  }
  x.putImageData(id, 0, 0);
  return (tiles[key] = c);
}
function noise(ctx, w, h, t, kind, alpha, op = 'source-over') {
  const f = Math.floor(t * 24);
  const tl = tile(kind, f % 6);
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.globalCompositeOperation = op;
  ctx.imageSmoothingEnabled = false;
  const ox = rnd(f * 3.1) * w * 0.5, oy = rnd(f * 7.7) * h * 0.5;
  // draw 2x2 so shifted tiles still cover the frame
  const tw = w, th = h;
  for (let ix = -1; ix <= 0; ix++) for (let iy = -1; iy <= 0; iy++) ctx.drawImage(tl, ox + ix * tw, oy + iy * th, tw, th);
  ctx.restore();
}

function vignette(ctx, w, h, a, col = '0,0,0') {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
  g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},${clamp(a)})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}

function scratchLines(ctx, w, h, t, a, n = 4) {
  const f = Math.floor(t * 18);
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${0.55 * a})`;
  ctx.lineWidth = Math.max(1, w / 1500);
  for (let i = 0; i < n; i++) {
    if (rnd(f * 13 + i) < 0.35) continue;
    const x = rnd(f * 5 + i * 17) * w;
    const y0 = rnd(f + i * 3) * h * 0.4, y1 = y0 + h * (0.3 + rnd(f * 2 + i) * 0.7);
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x + (rnd(f + i) - 0.5) * 6, y1); ctx.stroke();
  }
  ctx.fillStyle = `rgba(255,255,255,${0.5 * a})`;
  for (let i = 0; i < 14; i++) { if (rnd(f * 9 + i) < 0.55) continue; ctx.beginPath(); ctx.arc(rnd(f * 3 + i * 5) * w, rnd(f * 11 + i * 7) * h, 1 + rnd(i + f) * 2.4, 0, TAU); ctx.fill(); }
  ctx.restore();
}

function rgbShift(ctx, w, h, dx) {
  dx = Math.round(dx);
  if (!dx) return;
  const id = ctx.getImageData(0, 0, w, h);
  const s = id.data;
  const out = ctx.createImageData(w, h);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4;
      const xr = x + dx < 0 ? 0 : x + dx >= w ? w - 1 : x + dx;
      const xb = x - dx < 0 ? 0 : x - dx >= w ? w - 1 : x - dx;
      d[i] = s[(row + xr) * 4]; d[i + 1] = s[i + 1]; d[i + 2] = s[(row + xb) * 4 + 2]; d[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

function sparkle(ctx, x, y, r, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}
function heart(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s, y - s * 0.3, x - s * 0.5, y - s * 0.95, x, y - s * 0.4);
  ctx.bezierCurveTo(x + s * 0.5, y - s * 0.95, x + s, y - s * 0.3, x, y + s * 0.35);
  ctx.fill();
}
const COLORS = ['#ff4d6d', '#ffd23f', '#3bceac', '#4cc9f0', '#b388ff', '#ff9f1c', '#f72585'];

// opening-style progress: first `len` seconds of the effect
const open = (t, o, len = 1.4) => clamp(t / Math.min(len, Math.max(0.3, o.dur * 0.9)));

// ---------- the effects ----------
const E = [];
const fx = (id, name, cat, draw, still = 1.2) => E.push({ id, name, cat, draw, still });

// Noise
fx('tvsnow', 'TV Snow', 'Noise', (c, w, h, t, o) => { noise(c, w, h, t, 'mono', 0.9 * o.a); const y = ((t * 0.35) % 1.2) * h - 0.1 * h; c.fillStyle = `rgba(0,0,0,${0.35 * o.a})`; c.fillRect(0, y, w, h * 0.06); });
fx('colornoise', 'Color Noise', 'Noise', (c, w, h, t, o) => noise(c, w, h, t, 'color', 0.55 * o.a));
fx('finegrain', 'Fine Grain', 'Noise', (c, w, h, t, o) => noise(c, w, h, t, 'mono', 0.6 * o.a, 'overlay'));
fx('scratches', 'Film Scratches', 'Noise', (c, w, h, t, o) => scratchLines(c, w, h, t, o.a, 6));
fx('oldfilm', 'Old Film', 'Noise', (c, w, h, t, o) => {
  redraw(c, w, h, (x, s) => { x.globalAlpha = o.a; x.filter = 'sepia(0.75) contrast(1.1) brightness(0.95)'; x.drawImage(s, 0, 0); });
  noise(c, w, h, t, 'mono', 0.35 * o.a, 'overlay');
  vignette(c, w, h, 0.55 * o.a);
  scratchLines(c, w, h, t, o.a, 3);
  c.fillStyle = `rgba(255,240,200,${0.06 * o.a * (0.5 + rnd(Math.floor(t * 24)))})`; c.fillRect(0, 0, w, h);
});
fx('noiseburst', 'Noise Burst', 'Noise', (c, w, h, t, o) => { const env = Math.pow(Math.max(0, Math.sin(t * 2.4)), 10); noise(c, w, h, t, 'mono', env * o.a); }, 0.65);
fx('dust', 'Floating Dust', 'Noise', (c, w, h, t, o) => {
  c.save();
  for (let i = 0; i < 70; i++) {
    const x = (rnd(i) + Math.sin(t * 0.4 + i) * 0.02) * w, y = (((rnd(i + 90) - t * (0.02 + rnd(i + 5) * 0.05)) % 1) + 1) % 1 * h;
    const r = (1.8 + rnd(i + 33) * 3.4) * (w / 1280);
    c.fillStyle = `rgba(255,255,255,${(0.25 + 0.5 * Math.abs(Math.sin(t * 1.5 + i))) * o.a})`;
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  c.restore();
});

// Retro
fx('vhs', 'VHS Tape', 'Retro', (c, w, h, t, o) => {
  rgbShift(c, w, h, (4 + 3 * Math.sin(t * 6)) * (w / 1280) * o.a);
  const k = h / 720;
  c.fillStyle = `rgba(0,0,0,${0.16 * o.a})`;
  for (let y = 0; y < h; y += 4 * k) c.fillRect(0, y, w, 1.6 * k);
  const by = ((t * 0.22) % 1) * h;
  redraw(c, w, h, (x, s) => { x.drawImage(s, 0, by, w, 26 * k, 16 * k * o.a, by, w, 26 * k); });
  noise(c, w, h, t, 'mono', 0.12 * o.a, 'overlay');
  c.fillStyle = `rgba(255,255,255,${0.1 * o.a})`; c.fillRect(0, h - 22 * k, w, 4 * k);
});
fx('crt', 'CRT Screen', 'Retro', (c, w, h, t, o) => {
  const k = h / 720;
  c.fillStyle = `rgba(0,0,0,${0.28 * o.a})`;
  for (let y = 0; y < h; y += 3 * k) c.fillRect(0, y, w, 1.4 * k);
  vignette(c, w, h, 0.75 * o.a);
  c.fillStyle = `rgba(120,255,160,${0.05 * o.a * (0.6 + 0.4 * Math.sin(t * 50))})`; c.fillRect(0, 0, w, h);
  c.save(); c.fillStyle = '#000'; c.beginPath(); c.rect(0, 0, w, h);
  const r = Math.min(w, h) * 0.07; c.roundRect(0, 0, w, h, r); c.fill('evenodd'); c.restore();
});
fx('flicker8', '8mm Flicker', 'Retro', (c, w, h, t, o) => {
  const f = Math.floor(t * 16);
  redraw(c, w, h, (x, s) => { x.filter = 'sepia(0.4) saturate(1.2) contrast(1.05)'; x.globalAlpha = o.a; x.drawImage(s, (rnd(f) - 0.5) * 8 * (w / 1280), (rnd(f + 9) - 0.5) * 6 * (h / 720), w, h); });
  c.fillStyle = rnd(f + 3) > 0.5 ? `rgba(255,255,255,${0.09 * o.a * rnd(f)})` : `rgba(0,0,0,${0.12 * o.a * rnd(f)})`; c.fillRect(0, 0, w, h);
  vignette(c, w, h, 0.5 * o.a); noise(c, w, h, t, 'mono', 0.3 * o.a, 'overlay'); scratchLines(c, w, h, t, o.a, 2);
});
fx('sepiafade', 'Faded Sepia', 'Retro', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.globalAlpha = o.a; x.filter = 'sepia(0.85) contrast(0.85) brightness(1.1) saturate(0.9)'; x.drawImage(s, 0, 0); }));

// Cinematic
fx('bars', 'Letterbox', 'Cinematic', (c, w, h, t, o) => { const bh = Math.max(0, (h - w / 2.39) / 2) * clamp(o.a * 1.2) ; const p = eo(t / 0.6); c.fillStyle = '#000'; c.fillRect(0, 0, w, bh * p); c.fillRect(0, h - bh * p, w, bh * p); });
fx('vignette', 'Vignette', 'Cinematic', (c, w, h, t, o) => vignette(c, w, h, 0.85 * o.a));
fx('tealorange', 'Teal & Orange', 'Cinematic', (c, w, h, t, o) => {
  c.save();
  const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0fa3b1'); g.addColorStop(1, '#ff8c42');
  c.globalCompositeOperation = 'soft-light'; c.globalAlpha = 0.85 * o.a; c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'overlay'; c.globalAlpha = 0.25 * o.a; c.fillRect(0, 0, w, h);
  c.restore();
});
fx('anamorphic', 'Anamorphic Streak', 'Cinematic', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  const y = h * (0.42 + 0.06 * Math.sin(t * 0.7));
  const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(60,140,255,0)'); g.addColorStop(0.5, `rgba(120,190,255,${0.85 * o.a})`); g.addColorStop(1, 'rgba(60,140,255,0)');
  c.fillStyle = g; c.fillRect(0, y - h * 0.004, w, h * 0.008);
  const g2 = c.createLinearGradient(0, y - h * 0.05, 0, y + h * 0.05); g2.addColorStop(0, 'rgba(80,150,255,0)'); g2.addColorStop(0.5, `rgba(80,150,255,${0.18 * o.a})`); g2.addColorStop(1, 'rgba(80,150,255,0)');
  c.fillStyle = g2; c.fillRect(0, y - h * 0.05, w, h * 0.1);
  c.restore();
});

// Party
fx('confetti', 'Confetti', 'Party', (c, w, h, t, o) => {
  c.save();
  for (let i = 0; i < 90; i++) {
    const sp = 0.18 + rnd(i + 3) * 0.3;
    const x = (rnd(i) + Math.sin(t * 1.5 + i) * 0.03) * w, y = ((((rnd(i + 50) + t * sp) % 1.1) + 1.1) % 1.1 - 0.05) * h;
    c.translate(x, y); c.rotate(t * (2 + rnd(i) * 4) + i); c.fillStyle = COLORS[i % COLORS.length]; c.globalAlpha = o.a;
    const s = (6 + rnd(i + 9) * 8) * (w / 1280); c.fillRect(-s / 2, -s / 4, s, s / 2);
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  c.restore();
});
fx('disco', 'Disco Lights', 'Party', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 5; i++) {
    const a = Math.sin(t * (0.8 + i * 0.25) + i * 1.7) * 0.55 + (i - 2) * 0.28;
    const g = c.createLinearGradient(w / 2, 0, w / 2 + Math.sin(a) * h, Math.cos(a) * h);
    g.addColorStop(0, COLORS[i] + 'aa'); g.addColorStop(1, COLORS[i] + '00');
    c.globalAlpha = 0.55 * o.a; c.fillStyle = g;
    c.beginPath(); c.moveTo(w / 2 - 12, 0); c.lineTo(w / 2 + 12, 0);
    c.lineTo(w / 2 + Math.sin(a + 0.18) * h * 1.4, Math.cos(a + 0.18) * h * 1.4); c.lineTo(w / 2 + Math.sin(a - 0.18) * h * 1.4, Math.cos(a - 0.18) * h * 1.4); c.fill();
  }
  c.restore();
});
fx('strobe', 'Strobe', 'Party', (c, w, h, t, o) => { const p = (t * 4) % 1; c.fillStyle = `rgba(255,255,255,${Math.pow(1 - p, 4) * 0.75 * o.a})`; c.fillRect(0, 0, w, h); }, 0.04);
fx('glitter', 'Glitter', 'Party', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 46; i++) {
    const ph = (t * (0.7 + rnd(i) * 0.9) + rnd(i + 5)) % 1, a = Math.sin(ph * Math.PI);
    sparkle(c, rnd(i + 20) * w, rnd(i + 60) * h, (6 + rnd(i + 8) * 16) * (w / 1280) * a, `rgba(255,${230 + (i % 3) * 8},180,${a * o.a})`);
  }
  c.restore();
});
fx('balloons', 'Balloons', 'Party', (c, w, h, t, o) => {
  c.save(); c.globalAlpha = 0.95 * o.a;
  for (let i = 0; i < 12; i++) {
    const x = (0.06 + rnd(i) * 0.88) * w + Math.sin(t * 1.2 + i) * 14, y = (((1.2 - ((t * (0.08 + rnd(i + 4) * 0.08) + rnd(i + 9)) % 1.3)) * 1.3) - 0.15) * h;
    const r = (22 + rnd(i + 2) * 18) * (w / 1280);
    c.fillStyle = COLORS[i % COLORS.length]; c.beginPath(); c.ellipse(x, y, r, r * 1.2, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(x - r * 0.35, y - r * 0.4, r * 0.22, r * 0.34, -0.5, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y + r * 1.2); c.quadraticCurveTo(x + 8, y + r * 1.9, x - 4, y + r * 2.6); c.stroke();
  }
  c.restore();
});
fx('hearts', 'Floating Hearts', 'Party', (c, w, h, t, o) => {
  c.save();
  for (let i = 0; i < 18; i++) {
    const p = ((t * (0.1 + rnd(i) * 0.1) + rnd(i + 7)) % 1);
    const x = (0.05 + rnd(i + 2) * 0.9) * w + Math.sin(p * 9 + i) * 20, y = h * (1.05 - p * 1.2);
    c.globalAlpha = Math.sin(p * Math.PI) * 0.9 * o.a; c.fillStyle = i % 2 ? '#ff4d6d' : '#ff85a1';
    heart(c, x, y, (16 + rnd(i + 3) * 20) * (w / 1280));
  }
  c.restore();
});

// Dreamy
fx('softglow', 'Soft Glow', 'Dreamy', (c, w, h, t, o) => {
  const k = h / 720;
  redraw(c, w, h, (x, s) => { x.globalCompositeOperation = 'screen'; x.globalAlpha = 0.65 * o.a; x.filter = `blur(${14 * k}px) brightness(1.1)`; x.drawImage(s, 0, 0); });
});
fx('bokeh', 'Bokeh Lights', 'Dreamy', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 22; i++) {
    const x = (rnd(i) + Math.sin(t * 0.3 + i) * 0.04) * w, y = (((rnd(i + 30) - t * 0.03 * (1 + rnd(i))) % 1) + 1) % 1 * h;
    const r = (14 + rnd(i + 9) * 46) * (w / 1280);
    const g = c.createRadialGradient(x, y, r * 0.2, x, y, r);
    const col = ['255,200,120', '255,150,200', '150,200,255', '255,255,200'][i % 4];
    g.addColorStop(0, `rgba(${col},${0.5 * o.a})`); g.addColorStop(0.85, `rgba(${col},${0.25 * o.a})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }
  c.restore();
});
fx('lightleak', 'Light Leak', 'Dreamy', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  const k = 0.55 + 0.45 * Math.sin(t * 0.9);
  const g = c.createRadialGradient(w * (0.1 + 0.1 * Math.sin(t * 0.4)), h * 0.2, 0, w * 0.15, h * 0.25, w * 0.8);
  g.addColorStop(0, `rgba(255,140,80,${0.85 * o.a * k})`); g.addColorStop(0.5, `rgba(255,70,120,${0.35 * o.a * k})`); g.addColorStop(1, 'rgba(255,70,120,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h); c.restore();
});
fx('pastel', 'Pastel Haze', 'Dreamy', (c, w, h, t, o) => {
  const k = h / 720;
  redraw(c, w, h, (x, s) => { x.globalCompositeOperation = 'screen'; x.globalAlpha = 0.4 * o.a; x.filter = `blur(${9 * k}px)`; x.drawImage(s, 0, 0); });
  c.save(); const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,170,220,.35)'); g.addColorStop(1, 'rgba(150,190,255,.35)');
  c.globalCompositeOperation = 'soft-light'; c.globalAlpha = o.a; c.fillStyle = g; c.fillRect(0, 0, w, h); c.restore();
});

// Split
fx('mirror', 'Mirror', 'Split', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.save(); x.translate(w, 0); x.scale(-1, 1); x.globalAlpha = clamp(o.a * 1.2); x.drawImage(s, 0, 0, w / 2, h, 0, 0, w / 2, h); x.restore(); }));
fx('double', 'Double', 'Split', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.drawImage(s, w / 4, 0, w / 2, h, 0, 0, w / 2, h); x.drawImage(s, w / 4, 0, w / 2, h, w / 2, 0, w / 2, h); x.fillStyle = '#000'; x.fillRect(w / 2 - 2, 0, 4, h); }));
fx('grid4', 'Grid 4', 'Split', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { for (let i = 0; i < 4; i++) x.drawImage(s, 0, 0, w, h, (i % 2) * (w / 2), Math.floor(i / 2) * (h / 2), w / 2, h / 2); x.fillStyle = '#000'; x.fillRect(w / 2 - 2, 0, 4, h); x.fillRect(0, h / 2 - 2, w, 4); }));
fx('triple', 'Triple', 'Split', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { for (let i = 0; i < 3; i++) x.drawImage(s, w / 3, 0, w / 3, h, (i * w) / 3, 0, w / 3, h); x.fillStyle = '#000'; x.fillRect(w / 3 - 2, 0, 4, h); x.fillRect((2 * w) / 3 - 2, 0, 4, h); }));

// Lens
fx('zoompulse', 'Zoom Pulse', 'Lens', (c, w, h, t, o) => { const z = 1 + 0.09 * o.a * Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 1.6)), 3); redraw(c, w, h, (x, s) => { x.translate(w / 2, h / 2); x.scale(z, z); x.translate(-w / 2, -h / 2); x.drawImage(s, 0, 0); }); });
fx('tiltshift', 'Tilt Shift', 'Lens', (c, w, h, t, o) => {
  const k = h / 720;
  const s = snap(c, w, h, 0);
  const b = sc(1, w, h), bx = b.getContext('2d');
  bx.globalCompositeOperation = 'copy'; bx.filter = `blur(${10 * k * o.a}px)`; bx.drawImage(s, 0, 0); bx.filter = 'none';
  const m = sc(2, w, h), mx = m.getContext('2d');
  mx.globalCompositeOperation = 'copy'; mx.drawImage(b, 0, 0);
  mx.globalCompositeOperation = 'destination-out';
  const g = mx.createLinearGradient(0, 0, 0, h); g.addColorStop(0.25, 'rgba(0,0,0,0)'); g.addColorStop(0.42, 'rgba(0,0,0,1)'); g.addColorStop(0.58, 'rgba(0,0,0,1)'); g.addColorStop(0.75, 'rgba(0,0,0,0)');
  mx.fillStyle = g; mx.fillRect(0, 0, w, h); mx.globalCompositeOperation = 'source-over';
  c.drawImage(m, 0, 0);
});
fx('lensflare', 'Lens Flare', 'Lens', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  const sx = w * (0.25 + 0.1 * Math.sin(t * 0.5)), sy = h * (0.22 + 0.05 * Math.cos(t * 0.6));
  let g = c.createRadialGradient(sx, sy, 0, sx, sy, w * 0.28); g.addColorStop(0, `rgba(255,250,220,${o.a})`); g.addColorStop(0.25, `rgba(255,200,120,${0.4 * o.a})`); g.addColorStop(1, 'rgba(255,160,80,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const dx = w / 2 - sx, dy = h / 2 - sy;
  [[0.5, 0.07, '120,200,255'], [0.9, 0.11, '255,160,200'], [1.3, 0.05, '160,255,200'], [1.7, 0.09, '255,220,140']].forEach(([f, r, col]) => {
    const x = sx + dx * f, y = sy + dy * f, rr = r * w; g = c.createRadialGradient(x, y, 0, x, y, rr);
    g.addColorStop(0, `rgba(${col},${0.35 * o.a})`); g.addColorStop(0.8, `rgba(${col},${0.15 * o.a})`); g.addColorStop(1, `rgba(${col},0)`); c.fillStyle = g; c.beginPath(); c.arc(x, y, rr, 0, TAU); c.fill();
  });
  c.restore();
});
fx('magnifier', 'Magnifier', 'Lens', (c, w, h, t, o) => {
  const r = h * 0.2, cx = w * (0.5 + 0.28 * Math.sin(t * 0.8)), cy = h * (0.5 + 0.2 * Math.sin(t * 1.1 + 1));
  const s = snap(c, w, h);
  c.save(); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.clip();
  c.translate(cx, cy); c.scale(1.9, 1.9); c.translate(-cx, -cy); c.drawImage(s, 0, 0); c.restore();
  c.save(); c.lineWidth = Math.max(3, h / 120); c.strokeStyle = `rgba(255,255,255,${0.9 * o.a})`; c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 12;
  c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke(); c.restore();
});

// Opening
fx('fadein', 'Fade In', 'Opening', (c, w, h, t, o) => { c.fillStyle = `rgba(0,0,0,${1 - eo(open(t, o))})`; c.fillRect(0, 0, w, h); }, 0.4);
fx('iris', 'Iris Open', 'Opening', (c, w, h, t, o) => { const p = eo(open(t, o)); if (p >= 1) return; c.save(); c.fillStyle = '#000'; c.beginPath(); c.rect(0, 0, w, h); c.arc(w / 2, h / 2, p * Math.hypot(w, h) / 2, 0, TAU, true); c.fill('evenodd'); c.restore(); }, 0.5);
fx('curtain', 'Curtain Open', 'Opening', (c, w, h, t, o) => { const p = eo(open(t, o)); c.fillStyle = '#000'; c.fillRect(0, 0, (w / 2) * (1 - p), h); c.fillRect(w - (w / 2) * (1 - p), 0, (w / 2) * (1 - p), h); }, 0.5);
fx('flashopen', 'Flash Open', 'Opening', (c, w, h, t, o) => { const p = open(t, o, 0.8); c.fillStyle = `rgba(255,255,255,${Math.pow(1 - p, 2)})`; c.fillRect(0, 0, w, h); }, 0.15);
fx('zoomopen', 'Zoom Open', 'Opening', (c, w, h, t, o) => {
  const p = eo(open(t, o)); const z = 1 + (1 - p) * 0.7;
  redraw(c, w, h, (x, s) => { x.translate(w / 2, h / 2); x.scale(z, z); x.translate(-w / 2, -h / 2); x.drawImage(s, 0, 0); });
  c.fillStyle = `rgba(0,0,0,${(1 - p) * 0.6})`; c.fillRect(0, 0, w, h);
}, 0.4);

// Motion
fx('shake', 'Shake', 'Motion', (c, w, h, t, o) => { const f = Math.floor(t * 30); const m = 14 * o.a * (w / 1280); redraw(c, w, h, (x, s) => { x.drawImage(s, (rnd(f) - 0.5) * m * 2 - m * 0.2, (rnd(f + 7) - 0.5) * m * 2, w * 1.04, h * 1.04); }); });
fx('slowzoom', 'Slow Zoom', 'Motion', (c, w, h, t, o) => { const z = 1 + 0.2 * o.a * clamp(t / Math.max(0.5, o.dur)); redraw(c, w, h, (x, s) => { x.translate(w / 2, h / 2); x.scale(z, z); x.translate(-w / 2, -h / 2); x.drawImage(s, 0, 0); }); });
fx('sway', 'Sway', 'Motion', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.translate(w / 2, h / 2); x.rotate(Math.sin(t * 1.6) * 0.045 * o.a); x.scale(1.14, 1.14); x.translate(-w / 2, -h / 2); x.drawImage(s, 0, 0); }));
fx('echo', 'Echo Trail', 'Motion', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { for (let i = 3; i >= 1; i--) { x.globalAlpha = 0.22 * o.a; x.drawImage(s, Math.sin(t * 3) * i * 14 * (w / 1280), Math.cos(t * 2.4) * i * 8 * (h / 720), w, h); } }));
fx('wave', 'Wavy', 'Motion', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { const st = Math.max(4, Math.round(h / 110)); for (let y = 0; y < h; y += st) x.drawImage(s, 0, y, w, st, Math.sin(t * 3 + y / (h / 14)) * 14 * o.a * (w / 1280), y, w, st); }));

// Light
fx('flash', 'Flash', 'Light', (c, w, h, t, o) => { const p = (t % 1.4) / 1.4; c.fillStyle = `rgba(255,255,255,${Math.pow(1 - p, 5) * 0.9 * o.a})`; c.fillRect(0, 0, w, h); }, 0.05);
fx('leakwarm', 'Warm Leak', 'Light', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  const g = c.createLinearGradient(w, 0, w * 0.3, h); const k = 0.6 + 0.4 * Math.sin(t * 1.1);
  g.addColorStop(0, `rgba(255,150,50,${0.8 * o.a * k})`); g.addColorStop(1, 'rgba(255,100,50,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.restore();
});
fx('rays', 'God Rays', 'Light', (c, w, h, t, o) => {
  c.save(); c.globalCompositeOperation = 'screen';
  for (let i = 0; i < 7; i++) {
    const a = 0.35 + i * 0.16 + Math.sin(t * 0.4 + i) * 0.05;
    const g = c.createLinearGradient(0, 0, Math.cos(a) * w, Math.sin(a) * w); g.addColorStop(0, `rgba(255,240,200,${0.38 * o.a})`); g.addColorStop(1, 'rgba(255,240,200,0)');
    c.fillStyle = g; c.beginPath(); c.moveTo(-10, -10); c.lineTo(Math.cos(a - 0.05) * w * 1.5, Math.sin(a - 0.05) * w * 1.5); c.lineTo(Math.cos(a + 0.05) * w * 1.5, Math.sin(a + 0.05) * w * 1.5); c.fill();
  }
  c.restore();
});
fx('spotlight', 'Spotlight', 'Light', (c, w, h, t, o) => {
  const x = w * (0.5 + 0.22 * Math.sin(t * 0.9)), y = h * (0.5 + 0.12 * Math.cos(t * 1.3));
  const g = c.createRadialGradient(x, y, h * 0.1, x, y, h * 0.62); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.82 * o.a})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
});

// Color
fx('invert', 'Invert', 'Color', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.globalAlpha = o.a; x.filter = 'invert(1)'; x.drawImage(s, 0, 0); }));
fx('duotone', 'Duotone', 'Color', (c, w, h, t, o) => { redraw(c, w, h, (x, s) => { x.filter = 'grayscale(1) contrast(1.15)'; x.drawImage(s, 0, 0); }); c.save(); c.globalCompositeOperation = 'color'; c.globalAlpha = 0.9 * o.a; c.fillStyle = '#7c3aed'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'screen'; c.globalAlpha = 0.18 * o.a; c.fillStyle = '#ff5ea8'; c.fillRect(0, 0, w, h); c.restore(); });
fx('huecycle', 'Hue Cycle', 'Color', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.filter = `hue-rotate(${Math.round((t * 90) % 360)}deg) saturate(1.2)`; x.globalAlpha = o.a; x.drawImage(s, 0, 0); }));
fx('tintpulse', 'Color Pulse', 'Color', (c, w, h, t, o) => { c.save(); c.globalCompositeOperation = 'overlay'; c.fillStyle = `hsla(${(t * 70) % 360},90%,55%,${(0.45 + 0.25 * Math.sin(t * 3)) * o.a})`; c.fillRect(0, 0, w, h); c.restore(); });
fx('satpulse', 'Vivid Pulse', 'Color', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.filter = `saturate(${1 + (0.5 + 0.5 * Math.sin(t * 3)) * 1.4 * o.a}) contrast(1.08)`; x.drawImage(s, 0, 0); }));

// Style
fx('pixelate', 'Pixelate', 'Style', (c, w, h, t, o) => { const n = Math.max(8, Math.round(w / (14 + 20 * o.a))); const s = snap(c, w, h); const sm = sc(1, n, Math.round((n * h) / w)); const x = sm.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(s, 0, 0, sm.width, sm.height); c.save(); c.imageSmoothingEnabled = false; c.drawImage(sm, 0, 0, w, h); c.restore(); });
fx('cartoon', 'Cartoon', 'Style', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.filter = 'contrast(1.45) saturate(1.7) brightness(1.04)'; x.globalAlpha = o.a; x.drawImage(s, 0, 0); }));
fx('blur', 'Blur', 'Style', (c, w, h, t, o) => redraw(c, w, h, (x, s) => { x.filter = `blur(${(h / 720) * 12 * o.a}px)`; x.drawImage(s, 0, 0); }));
fx('halftone', 'Halftone', 'Style', (c, w, h, t, o) => {
  const cell = Math.max(6, Math.round(h / 55)), cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
  const s = snap(c, w, h); const sm = sc(1, cw, ch); const x = sm.getContext('2d'); x.drawImage(s, 0, 0, cw, ch);
  const d = x.getImageData(0, 0, cw, ch).data;
  c.save(); c.fillStyle = '#f4efe6'; c.globalAlpha = o.a; c.fillRect(0, 0, w, h); c.globalAlpha = 1; c.fillStyle = '#16161a';
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const k = (j * cw + i) * 4; const l = (0.3 * d[k] + 0.59 * d[k + 1] + 0.11 * d[k + 2]) / 255; const r = (1 - l) * cell * 0.72; if (r > 0.4) { c.beginPath(); c.arc(i * cell + cell / 2, j * cell + cell / 2, r, 0, TAU); c.fill(); } }
  c.restore();
});

// Frame
fx('whiteframe', 'White Frame', 'Frame', (c, w, h, t, o) => { const b = Math.min(w, h) * 0.045; c.fillStyle = `rgba(255,255,255,${o.a})`; c.fillRect(0, 0, w, b); c.fillRect(0, h - b, w, b); c.fillRect(0, 0, b, h); c.fillRect(w - b, 0, b, h); });
fx('polaroid', 'Polaroid', 'Frame', (c, w, h, t, o) => { redraw(c, w, h, (x, s) => { x.fillStyle = '#f7f4ee'; x.fillRect(0, 0, w, h); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 18; const s0 = 0.8; x.drawImage(s, w * (1 - s0) / 2, h * 0.07, w * s0, h * s0 * 0.88); }); });
fx('filmstrip', 'Film Strip', 'Frame', (c, w, h, t, o) => {
  const sw = w * 0.07; c.fillStyle = '#0a0a0a'; c.fillRect(0, 0, sw, h); c.fillRect(w - sw, 0, sw, h);
  c.fillStyle = '#e8e4d8'; const step = h / 9, off = (t * 40) % step;
  for (let y = -step; y < h + step; y += step) { c.fillRect(sw * 0.3, y + off, sw * 0.4, step * 0.5); c.fillRect(w - sw * 0.7, y + off, sw * 0.4, step * 0.5); }
});
fx('neonframe', 'Neon Frame', 'Frame', (c, w, h, t, o) => { const m = Math.min(w, h) * 0.04; c.save(); c.strokeStyle = `hsl(${(t * 60 + 300) % 360},100%,65%)`; c.shadowColor = c.strokeStyle; c.shadowBlur = Math.min(w, h) * 0.03; c.lineWidth = Math.max(3, Math.min(w, h) * 0.008); c.globalAlpha = o.a; c.strokeRect(m, m, w - 2 * m, h - 2 * m); c.restore(); });
fx('rounded', 'Rounded Corners', 'Frame', (c, w, h, t, o) => { c.save(); c.fillStyle = '#000'; c.beginPath(); c.rect(0, 0, w, h); c.roundRect(0, 0, w, h, Math.min(w, h) * 0.12 * o.a + 1); c.fill('evenodd'); c.restore(); });

// Glitch
fx('rgbsplit', 'RGB Split', 'Glitch', (c, w, h, t, o) => rgbShift(c, w, h, (6 + 10 * Math.abs(Math.sin(t * 7))) * o.a * (w / 1280)));
fx('slices', 'Slice Glitch', 'Glitch', (c, w, h, t, o) => {
  const f = Math.floor(t * 12); if (rnd(f * 1.7) < 0.35) return;
  redraw(c, w, h, (x, s) => { for (let i = 0; i < 9; i++) { const y = rnd(f + i * 3) * h, hh = (0.02 + rnd(f * 2 + i) * 0.09) * h; x.drawImage(s, 0, y, w, hh, (rnd(f + i * 7) - 0.5) * 0.18 * w * o.a, y, w, hh); } });
  rgbShift(c, w, h, 7 * o.a * (w / 1280));
});
fx('blocks', 'Pixel Glitch', 'Glitch', (c, w, h, t, o) => {
  const f = Math.floor(t * 10); if (rnd(f * 3.3) < 0.3) return;
  redraw(c, w, h, (x, s) => { for (let i = 0; i < 12; i++) { const bw = (0.05 + rnd(f + i) * 0.2) * w, bh = (0.02 + rnd(f * 3 + i) * 0.07) * h, sx = rnd(f + i * 9) * (w - bw), sy = rnd(f + i * 5) * (h - bh); x.drawImage(s, sx, sy, bw, bh, rnd(f * 7 + i) * (w - bw), sy, bw, bh); if (i % 4 === 0) { x.fillStyle = COLORS[(i + f) % COLORS.length] + '99'; x.fillRect(sx, sy, bw, bh * 0.4); } } });
});
fx('staticflicker', 'Signal Loss', 'Glitch', (c, w, h, t, o) => { const f = Math.floor(t * 20); const burst = rnd(f * 0.37) > 0.72; if (burst) noise(c, w, h, t, 'mono', 0.55 * o.a); c.fillStyle = `rgba(0,0,0,${0.22 * o.a})`; for (let y = 0; y < h; y += 5) c.fillRect(0, y, w, 1.5); const y = ((t * 0.5) % 1) * h; c.fillStyle = `rgba(255,255,255,${0.1 * o.a})`; c.fillRect(0, y, w, h * 0.03); });

export const EFFECTS = E;
export const EFFECT_BY_ID = Object.fromEntries(E.map((e) => [e.id, e]));
export const effectsIn = (cat) => E.filter((e) => e.cat === cat);

export function drawEffect(ctx, o, t, w, h) {
  const e = EFFECT_BY_ID[o.effect];
  if (!e) return;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  try { e.draw(ctx, w, h, Math.max(0, t - o.start), { dur: Math.max(0.1, o.end - o.start), a: o.opacity == null ? 1 : o.opacity }); } catch (err) { console.error('effect', o.effect, err); }
  ctx.restore();
}

// a stand-in picture for thumbnails
export function sampleScene(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#3a7bd5'); g.addColorStop(0.55, '#f6a35b'); g.addColorStop(1, '#2b2d42');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(w * 0.7, h * 0.36, h * 0.13, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3d405b';
  ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(0, h * 0.72); ctx.lineTo(w * 0.22, h * 0.45); ctx.lineTo(w * 0.42, h * 0.7); ctx.lineTo(w * 0.62, h * 0.52); ctx.lineTo(w * 0.85, h * 0.74); ctx.lineTo(w, h * 0.6); ctx.lineTo(w, h); ctx.fill();
  ctx.fillStyle = '#e07a5f'; ctx.fillRect(w * 0.12, h * 0.62, w * 0.1, h * 0.2);
  ctx.fillStyle = '#81b29a'; ctx.beginPath(); ctx.arc(w * 0.38, h * 0.78, h * 0.09, 0, TAU); ctx.fill();
}
