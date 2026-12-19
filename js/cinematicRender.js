// Cinematic Studio renderer: draws an animated "board" (icons, numbers, charts, arrows, mind maps…) on a canvas.
// Everything is procedural, so the preview and the exported video are identical. Times are relative to the board clip.
import { ensureFont } from './captionRender.js';
import { shiftHue, isLight } from './cinStyles.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const pr = (t, t0, d) => clamp01((t - t0) / d);
const eo = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const eio = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const back = (x) => { x = clamp01(x); return 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2); };
const lerp = (a, b, k) => a + (b - a) * k;
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';

const palettes = new WeakMap();
function palette(B) {
  let C = palettes.get(B);
  if (C) return C;
  const st = B.st, hue = B.hue || 0;
  C = { ...st, accent: shiftHue(st.accent, hue), accent2: shiftHue(st.accent2, hue) };
  palettes.set(B, C);
  return C;
}
const fontStr = (C, size) => `${C.italic ? 'italic ' : ''}${C.weight || 700} ${size}px "${C.font}", "Segoe UI", Arial, sans-serif`;
const rgba = (hex, a) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '#000000');
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : `rgba(0,0,0,${a})`;
};
const glow = (ctx, C, color, blur) => { if (C.glow) { ctx.shadowColor = color; ctx.shadowBlur = blur; } };

// ---------- drawing helpers ----------
function writeText(ctx, C, str, x, y, size, color, o = {}) {
  const s = C.upper ? String(str).toUpperCase() : String(str);
  ctx.font = fontStr(C, size);
  let wd = ctx.measureText(s).width;
  if (o.maxW && wd > o.maxW) { size *= o.maxW / wd; ctx.font = fontStr(C, size); wd = ctx.measureText(s).width; }
  ctx.textBaseline = 'middle';
  ctx.textAlign = o.align || 'center';
  const left = o.align === 'left' ? x : o.align === 'right' ? x - wd : x - wd / 2;
  ctx.save();
  if (o.p != null && o.p < 1) {
    ctx.beginPath();
    ctx.rect(left - 8, y - size, wd * o.p + 8, size * 2);
    ctx.clip();
  }
  if (o.stroke) { ctx.lineWidth = o.stroke.w; ctx.strokeStyle = o.stroke.c; ctx.lineJoin = 'round'; ctx.strokeText(s, x, y); }
  glow(ctx, C, color, size * 0.35);
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
  ctx.restore();
  return { w: wd, size };
}

function wrap(ctx, str, maxW) {
  const words = String(str).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (cur && ctx.measureText(test).width > maxW) { lines.push(cur); cur = w; } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

function polyline(ctx, pts, p) {
  let total = 0;
  const seg = [];
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); total += l; }
  let left = total * p;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length && left > 0; i++) {
    const l = seg[i - 1];
    if (left >= l) { ctx.lineTo(pts[i][0], pts[i][1]); left -= l; }
    else { const k = left / l; ctx.lineTo(lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)); left = 0; }
  }
  ctx.stroke();
  const last = pts[pts.length - 1];
  return p >= 0.999 ? last : null;
}

function wobble(x1, y1, x2, y2, amp, n = 18) {
  const pts = [];
  const nx = -(y2 - y1), ny = x2 - x1;
  const L = Math.hypot(nx, ny) || 1;
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const o = Math.sin(k * Math.PI * 3) * amp * (1 - Math.abs(k - 0.5) * 0.4);
    pts.push([lerp(x1, x2, k) + (nx / L) * o, lerp(y1, y2, k) + (ny / L) * o]);
  }
  return pts;
}

function arrow(ctx, x1, y1, x2, y2, p, size) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(lerp(x1, x2, p), lerp(y1, y2, p));
  ctx.stroke();
  if (p > 0.92) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x2 - Math.cos(a - 0.5) * size, y2 - Math.sin(a - 0.5) * size);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(a + 0.5) * size, y2 - Math.sin(a + 0.5) * size);
    ctx.stroke();
  }
}

function ellipseDraw(ctx, x, y, rx, ry, p, rot = 0) {
  if (p <= 0) return;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(1, rx), Math.max(1, ry), rot, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p * 1.03);
  ctx.stroke();
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const emoji = (ctx, e, x, y, size, sc = 1) => {
  ctx.save();
  ctx.shadowBlur = 0;
  ctx.translate(x, y);
  ctx.scale(sc, sc);
  ctx.font = `${size}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.fillText(e, 0, size * 0.04);
  ctx.restore();
};

const lineW = (S) => Math.max(2.4, S * 0.05);
function inkStroke(ctx, C, S, color = C.ink, alpha = 0.9) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.lineWidth = lineW(S);
  ctx.strokeStyle = rgba(color, alpha);
  glow(ctx, C, color, S * 0.12);
}
const fmtNum = (v, dec) => v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

// ---------- visuals (drawn around (0,0); S = half size) ----------
function vIcon(ctx, C, d, lt, S) {
  ctx.save();
  inkStroke(ctx, C, S, C.accent, 0.95);
  ellipseDraw(ctx, 0, 0, S * 0.98, S * 0.98, eo(pr(lt, 0.05, 0.7)), -0.2);
  ctx.restore();
  emoji(ctx, d.emoji || '💡', 0, 0, S * 1.2, back(pr(lt, 0.15, 0.55)));
  ctx.save();
  inkStroke(ctx, C, S, C.accent2, 0.9);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2;
    const q = eo(pr(lt, 0.55 + k * 0.05, 0.3));
    const r1 = S * 1.12, r2 = S * (1.12 + 0.22 * q);
    if (q > 0) { ctx.beginPath(); ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); ctx.stroke(); }
  }
  ctx.restore();
}

function vNumber(ctx, C, d, lt, S) {
  const p = d.plain ? 1 : eo(pr(lt, 0.15, 1.1));
  const v = d.value * p;
  const dec = d.decimals || 0;
  const shown = (d.prefix || '') + (d.plain ? String(Math.round(d.value)) : fmtNum(v, dec)) + (d.suffix || '');
  const pop = d.plain ? back(pr(lt, 0.1, 0.5)) : 1;
  let size = S * 1.15;
  ctx.font = fontStr(C, size);
  let wd = ctx.measureText((d.prefix || '') + (d.plain ? String(d.value) : fmtNum(d.value, dec)) + (d.suffix || '')).width;
  const maxW = S * 3.1;
  if (wd > maxW) { size *= maxW / wd; wd = maxW; }
  ctx.save();
  ctx.scale(pop, pop);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = fontStr(C, size);
  glow(ctx, C, C.accent, size * 0.3);
  ctx.fillStyle = C.accent;
  ctx.fillText(C.upper ? shown.toUpperCase() : shown, 0, -S * 0.1);
  ctx.restore();
  ctx.save();
  inkStroke(ctx, C, S);
  ellipseDraw(ctx, 0, -S * 0.1, wd / 2 + S * 0.35, size * 0.78, eo(pr(lt, 0.35, 0.9)), -0.05);
  ctx.restore();
  if (d.label) writeText(ctx, C, d.label, 0, S * 0.95, S * 0.36, C.ink, { p: eo(pr(lt, 0.9, 0.5)), maxW: S * 3 });
}

function vChart(ctx, C, d, lt, S) {
  const vals = d.vals || [0.3, 0.5, 0.7, 0.95];
  const n = vals.length;
  const x0 = -S * 1.25, x1 = S * 1.25, yb = S * 0.9, hmax = S * 1.7;
  ctx.save();
  inkStroke(ctx, C, S);
  polyline(ctx, [[x0, yb - hmax - S * 0.1], [x0, yb], [x1, yb]], eo(pr(lt, 0.05, 0.55)));
  ctx.restore();
  const step = (x1 - x0 - S * 0.3) / n, bw = step * 0.6;
  const tops = [];
  vals.forEach((v, i) => {
    const q = eo(pr(lt, 0.4 + i * 0.2, 0.55));
    const bh = v * hmax * q;
    const bx = x0 + S * 0.25 + i * step + (step - bw) / 2;
    ctx.save();
    ctx.fillStyle = i === n - 1 ? C.accent : rgba(C.accent2, 0.85);
    glow(ctx, C, ctx.fillStyle, S * 0.2);
    roundRect(ctx, bx, yb - bh, bw, Math.max(0, bh), bw * 0.15);
    ctx.fill();
    ctx.restore();
    tops.push([bx + bw / 2, yb - v * hmax - S * 0.18]);
  });
  const q = pr(lt, 0.4 + n * 0.2, 0.7);
  if (q > 0) {
    ctx.save();
    inkStroke(ctx, C, S, C.ink, 0.95);
    ctx.lineWidth = lineW(S) * 1.3;
    const pts = tops.map((p) => [p[0], p[1]]);
    const end = polyline(ctx, pts, eo(q));
    if (end && tops.length > 1) {
      const a = Math.atan2(end[1] - pts[pts.length - 2][1], end[0] - pts[pts.length - 2][0]);
      const sz = S * 0.25;
      ctx.beginPath();
      ctx.moveTo(end[0] - Math.cos(a - 0.5) * sz, end[1] - Math.sin(a - 0.5) * sz);
      ctx.lineTo(end[0], end[1]);
      ctx.lineTo(end[0] - Math.cos(a + 0.5) * sz, end[1] - Math.sin(a + 0.5) * sz);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (d.tag) writeText(ctx, C, d.tag, x0 + S * 0.15, -S * 0.85, S * 0.4, C.accent, { align: 'left', p: eo(pr(lt, 1.3, 0.4)) });
}

function vSteps(ctx, C, d, lt, S, w) {
  const labels = d.labels || ['One', 'Two', 'Three'];
  const n = labels.length;
  const sp = Math.min(S * 1.5, (0.74 * w) / Math.max(2, n));
  const r = S * 0.4;
  const x0 = -((n - 1) * sp) / 2;
  labels.forEach((lab, i) => {
    const t0 = 0.1 + i * 0.5;
    const x = x0 + i * sp;
    ctx.save();
    inkStroke(ctx, C, S, C.accent, 0.95);
    ellipseDraw(ctx, x, -S * 0.15, r, r, eo(pr(lt, t0, 0.4)));
    ctx.restore();
    const q = back(pr(lt, t0 + 0.2, 0.35));
    ctx.save();
    ctx.translate(x, -S * 0.15); ctx.scale(q, q);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = fontStr(C, r * 1.2);
    ctx.fillStyle = C.accent;
    ctx.fillText(String(i + 1), 0, 0);
    ctx.restore();
    writeText(ctx, C, lab, x, S * 0.62, S * 0.3, C.ink, { p: eo(pr(lt, t0 + 0.3, 0.45)), maxW: sp * 0.92 });
    if (i < n - 1) {
      ctx.save();
      inkStroke(ctx, C, S, C.ink, 0.85);
      arrow(ctx, x + r * 1.2, -S * 0.15, x + sp - r * 1.2, -S * 0.15, eo(pr(lt, t0 + 0.4, 0.4)), S * 0.18);
      ctx.restore();
    }
  });
}

function vCompare(ctx, C, d, lt, S) {
  const bw = S * 1.35, bh = S * 1.4, gap = S * 0.28;
  [['a', -1, C.accent2], ['b', 1, C.accent]].forEach(([k, sg, col], i) => {
    const x = sg * (bw / 2 + gap);
    const p = eo(pr(lt, 0.1 + i * 0.35, 0.5));
    ctx.save();
    inkStroke(ctx, C, S, col, 0.95);
    ctx.lineWidth = lineW(S) * 1.2;
    ctx.globalAlpha = p;
    roundRect(ctx, x - bw / 2, -bh / 2 - S * 0.1, bw, bh, S * 0.18);
    ctx.stroke();
    ctx.fillStyle = rgba(col, 0.1);
    ctx.fill();
    ctx.restore();
    writeText(ctx, C, d[k] || (k === 'a' ? 'This' : 'That'), x, -S * 0.1, S * 0.36, C.ink, { p: eo(pr(lt, 0.35 + i * 0.35, 0.5)), maxW: bw * 0.86 });
  });
  const q = back(pr(lt, 0.85, 0.4));
  ctx.save();
  ctx.translate(0, -S * 0.1); ctx.scale(q, q);
  ctx.fillStyle = C.accent; glow(ctx, C, C.accent, S * 0.3);
  ctx.beginPath(); ctx.arc(0, 0, S * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = isLight(C.accent) ? '#111' : '#fff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = fontStr({ ...C, weight: 700 }, S * 0.3);
  ctx.fillText('VS', 0, S * 0.02);
  ctx.restore();
}

function vMind(ctx, C, d, lt, S, w) {
  const nodes = (d.nodes || []).slice(0, 4);
  const spots = [[-1.55, -0.85], [1.55, -0.85], [-1.55, 0.95], [1.55, 0.95]];
  const kx = Math.min(1, (0.4 * w) / (S * 1.9));
  nodes.forEach((lab, i) => {
    const t0 = 0.45 + i * 0.4;
    const [sx, sy] = spots[i];
    const x = sx * S * kx, y = sy * S;
    ctx.save();
    inkStroke(ctx, C, S, C.ink, 0.8);
    polyline(ctx, wobble(0, 0, x, y, S * 0.05), eo(pr(lt, t0, 0.4)));
    ctx.restore();
    const q = back(pr(lt, t0 + 0.25, 0.4));
    if (q > 0) {
      ctx.save();
      ctx.font = fontStr(C, S * 0.3);
      const tw = Math.min(S * 1.6, ctx.measureText(C.upper ? lab.toUpperCase() : lab).width) + S * 0.4;
      ctx.translate(x, y); ctx.scale(q, q);
      ctx.fillStyle = rgba(i % 2 ? C.accent2 : C.accent, 0.18);
      ctx.strokeStyle = i % 2 ? C.accent2 : C.accent;
      ctx.lineWidth = lineW(S) * 0.8;
      roundRect(ctx, -tw / 2, -S * 0.27, tw, S * 0.54, S * 0.27);
      ctx.fill(); ctx.stroke();
      ctx.restore();
      writeText(ctx, C, lab, x, y, S * 0.3, C.ink, { p: 1, maxW: S * 1.6 });
    }
  });
  ctx.save();
  inkStroke(ctx, C, S, C.accent, 0.95);
  ctx.fillStyle = rgba(C.accent, 0.12);
  const cp = eo(pr(lt, 0.05, 0.5));
  ctx.beginPath(); ctx.arc(0, 0, S * 0.55 * cp, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
  emoji(ctx, d.center || '💡', 0, 0, S * 0.62, back(pr(lt, 0.15, 0.5)));
}

function vCycle(ctx, C, d, lt, S) {
  const labels = d.labels || ['Plan', 'Do', 'Review'];
  const n = labels.length, R = S * 0.82, r = S * 0.3;
  const ang = (i) => -Math.PI / 2 + (i / n) * Math.PI * 2;
  labels.forEach((lab, i) => {
    const t0 = 0.1 + i * 0.45;
    const x = Math.cos(ang(i)) * R, y = Math.sin(ang(i)) * R;
    ctx.save();
    inkStroke(ctx, C, S, C.accent, 0.95);
    ctx.fillStyle = rgba(C.accent, 0.14);
    const p = eo(pr(lt, t0, 0.4));
    ctx.beginPath(); ctx.arc(x, y, r * p, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.translate(x, y); ctx.scale(back(pr(lt, t0 + 0.2, 0.35)), back(pr(lt, t0 + 0.2, 0.35)));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = fontStr(C, r * 1.1);
    ctx.fillStyle = C.accent;
    ctx.fillText(String(i + 1), 0, 0);
    ctx.restore();
    const side = Math.cos(ang(i)) < -0.3 ? -1 : 1;
    writeText(ctx, C, lab, x + side * (r + S * 0.14), y, S * 0.28, C.ink, { align: side < 0 ? 'right' : 'left', p: eo(pr(lt, t0 + 0.3, 0.4)), maxW: S * 1.2 });
    // arc arrow to the next node
    const a0 = ang(i) + 0.55, a1 = ang(i + 1) - 0.55 + (i === n - 1 ? Math.PI * 2 : 0);
    const q = eo(pr(lt, t0 + 0.45, 0.4));
    if (q > 0) {
      ctx.save();
      inkStroke(ctx, C, S, C.ink, 0.85);
      ctx.beginPath(); ctx.arc(0, 0, R, a0, lerp(a0, a1, q)); ctx.stroke();
      if (q > 0.95) {
        const ex = Math.cos(a1) * R, ey = Math.sin(a1) * R, tg = a1 + Math.PI / 2, sz = S * 0.16;
        ctx.beginPath();
        ctx.moveTo(ex - Math.cos(tg - 0.5) * sz, ey - Math.sin(tg - 0.5) * sz);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex - Math.cos(tg + 0.5) * sz, ey - Math.sin(tg + 0.5) * sz);
        ctx.stroke();
      }
      ctx.restore();
    }
  });
}

const VISUALS = { icon: vIcon, number: vNumber, chart: vChart, steps: vSteps, compare: vCompare, mindmap: vMind, cycle: vCycle };

// ---------- backgrounds ----------
function drawBg(ctx, C, w, h, cx, cy, z, t) {
  const u = Math.min(w / 16, h / 9);
  const diag = () => { const g = ctx.createLinearGradient(0, 0, w * 0.6, h); g.addColorStop(0, C.c1); g.addColorStop(1, C.c2 || C.c1); return g; };
  ctx.save();
  switch (C.bg) {
    case 'grad': ctx.fillStyle = diag(); ctx.fillRect(0, 0, w, h); break;
    case 'chalk': {
      ctx.fillStyle = C.c1; ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w * (0.4 + 0.05 * Math.sin(t * 0.3)), h * 0.4, 0, w * 0.5, h * 0.5, w * 0.8);
      g.addColorStop(0, rgba(C.c2, 0.9)); g.addColorStop(1, rgba(C.c1, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = Math.max(4, u * 0.14);
      ctx.strokeRect(u * 0.18, u * 0.18, w - u * 0.36, h - u * 0.36);
      break;
    }
    case 'grid': {
      ctx.fillStyle = diag(); ctx.fillRect(0, 0, w, h);
      const g = 1.1 * u * z;
      const ox = (((-cx * z) % g) + g) % g, oy = (((-cy * z) % g) + g) % g;
      ctx.lineWidth = 1;
      for (let x = ox - g, i = 0; x < w + g; x += g, i++) { ctx.strokeStyle = rgba(C.ink, 0.1); ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = oy - g; y < h + g; y += g) { ctx.strokeStyle = rgba(C.ink, 0.1); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      break;
    }
    case 'lines': {
      ctx.fillStyle = C.c1; ctx.fillRect(0, 0, w, h);
      const g = 0.95 * u * z, oy = (((-cy * z) % g) + g) % g;
      ctx.strokeStyle = 'rgba(70,110,200,.28)'; ctx.lineWidth = 1.2;
      for (let y = oy; y < h + g; y += g) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(220,60,60,.45)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(w * 0.07, 0); ctx.lineTo(w * 0.07, h); ctx.stroke();
      break;
    }
    case 'sunburst': {
      ctx.fillStyle = C.c1; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = C.c2;
      const n = 20, R = Math.hypot(w, h);
      for (let i = 0; i < n; i += 2) {
        const a0 = (i / n) * Math.PI * 2 + t * 0.06, a1 = ((i + 1) / n) * Math.PI * 2 + t * 0.06;
        ctx.beginPath(); ctx.moveTo(w / 2, h / 2); ctx.lineTo(w / 2 + Math.cos(a0) * R, h / 2 + Math.sin(a0) * R); ctx.lineTo(w / 2 + Math.cos(a1) * R, h / 2 + Math.sin(a1) * R); ctx.closePath(); ctx.fill();
      }
      break;
    }
    case 'vignette': {
      const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.1, w / 2, h / 2, Math.hypot(w, h) * 0.55);
      g.addColorStop(0, C.c1); g.addColorStop(1, C.c2);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'waves': {
      ctx.fillStyle = C.c1; ctx.fillRect(0, 0, w, h);
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = rgba(C.c2, 0.55 + k * 0.15);
        ctx.beginPath(); ctx.moveTo(0, h);
        const off = -cx * z * (0.1 + k * 0.06);
        for (let x = 0; x <= w; x += 12) ctx.lineTo(x, h * (0.84 + k * 0.05) + Math.sin((x + off) / (u * 1.7) + k * 2) * u * 0.28);
        ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
      }
      break;
    }
    default: {
      ctx.fillStyle = C.c1; ctx.fillRect(0, 0, w, h);
      if (C.paper) {
        const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,50,30,.10)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
    }
  }
  ctx.restore();
}

// ---------- layout + camera ----------
const cellCenter = (i, w, h) => ({ x: i * 0.95 * w, y: (i % 2) * 0.16 * h });

function drawExplainer(ctx, B, C, t, w, h) {
  const beats = B.beats;
  let a = 0;
  for (let i = 0; i < beats.length; i++) if (beats[i].start <= t) a = i;
  const cur = cellCenter(a, w, h), prev = a > 0 ? cellCenter(a - 1, w, h) : cur;
  const k = eio(pr(t, beats[a].start, 0.9));
  const cx = lerp(prev.x, cur.x, k), cy = lerp(prev.y, cur.y, k);
  const since = Math.max(0, t - beats[a].start);
  const z = 1.05 + 0.1 * Math.exp(-since * 1.4) + 0.012 * Math.sin(t * 0.7);
  drawBg(ctx, C, w, h, cx, cy, z, t);

  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(z, z);
  ctx.translate(-cx, -cy);
  beats.forEach((b, i) => {
    if (t < b.start) return;
    const c = cellCenter(i, w, h);
    // hand-drawn arrow from the previous cell to this one while the camera travels
    if (i > 0) {
      const p0 = cellCenter(i - 1, w, h);
      ctx.save();
      inkStroke(ctx, C, Math.min(0.2 * h, 0.17 * w), C.accent2, 0.9);
      const x1 = p0.x + w * 0.3, y1 = p0.y - h * 0.02, x2 = c.x - w * 0.3, y2 = c.y - h * 0.02;
      const pts = [];
      for (let s = 0; s <= 16; s++) { const q = s / 16; pts.push([lerp(x1, x2, q), lerp(y1, y2, q) + Math.sin(q * Math.PI) * h * 0.05 * (i % 2 ? -1 : 1)]); }
      polyline(ctx, pts, eo(pr(t, b.start - 0.1, 0.8)) * 0.999);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(c.x, c.y);
    drawBeat(ctx, B, C, b, t - b.start, w, h);
    ctx.restore();
  });
  ctx.restore();
}

function drawBeat(ctx, B, C, b, lt, w, h) {
  const S = Math.min(0.2 * h, 0.17 * w);
  const tsize = Math.min(0.075 * h, 0.085 * w);
  const ty = -0.32 * h;
  const wd = writeText(ctx, C, b.phrase || '', 0, ty, tsize, C.ink, { p: eo(pr(lt, 0.05, 0.55)), maxW: 0.72 * w });
  // hand-drawn underline
  ctx.save();
  inkStroke(ctx, C, S, C.accent, 0.95);
  ctx.lineWidth = Math.max(3, tsize * 0.09);
  const uy = ty + wd.size * 0.62, hw = wd.w / 2;
  polyline(ctx, wobble(-hw, uy, hw, uy + wd.size * 0.04, wd.size * 0.05, 14), eo(pr(lt, 0.5, 0.45)));
  ctx.restore();
  ctx.save();
  ctx.translate(0, -0.02 * h);
  const fn = VISUALS[b.kind] || vIcon;
  fn(ctx, C, b.data || {}, lt, S, w);
  ctx.restore();
  if (B.explain && b.text) {
    ctx.save();
    const size = Math.min(0.036 * h, 0.04 * w);
    ctx.font = `500 ${size}px Inter, "Segoe UI", Arial, sans-serif`;
    const lines = wrap(ctx, b.text, 0.74 * w).slice(0, 2);
    ctx.globalAlpha = eo(pr(lt, 0.4, 0.5)) * 0.85;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.ink;
    lines.forEach((ln, i) => ctx.fillText(ln, 0, 0.36 * h + (i - (lines.length - 1) / 2) * size * 1.3));
    ctx.restore();
  }
}

// ---------- lecture board: heading + bullet points ----------
function drawLecture(ctx, B, C, t, w, h) {
  const beats = B.beats;
  let a = 0;
  for (let i = 0; i < beats.length; i++) if (beats[i].start <= t) a = i;
  const rowH = 0.135 * h, y0 = 0.33 * h;
  const z = 1 + 0.05 * eio(t / Math.max(1, B.dur || 10));
  const cyShift = (y0 + a * rowH - h * 0.5) * 0.08;
  drawBg(ctx, C, w, h, 0, cyShift, z, t);
  ctx.save();
  ctx.translate(w / 2, h / 2); ctx.scale(z, z); ctx.translate(-w / 2, -h / 2 - cyShift);
  const left = 0.09 * w;
  const hs = Math.min(0.085 * h, 0.075 * w);
  const head = B.heading || (beats[0] && beats[0].phrase) || '';
  const hd = writeText(ctx, C, head, left, 0.15 * h, hs, C.ink, { align: 'left', p: eo(pr(t, 0.05, 0.7)), maxW: 0.8 * w });
  ctx.save();
  inkStroke(ctx, C, hs, C.accent, 0.95);
  ctx.lineWidth = Math.max(3, hs * 0.08);
  polyline(ctx, wobble(left, 0.15 * h + hs * 0.62, left + hd.w, 0.15 * h + hs * 0.66, hs * 0.05, 16), eo(pr(t, 0.6, 0.6)));
  ctx.restore();
  const fs = Math.min(0.056 * h, 0.05 * w);
  beats.forEach((b, i) => {
    const lt = t - b.start;
    if (lt < 0) return;
    const y = y0 + i * rowH;
    const q = back(pr(lt, 0, 0.35));
    ctx.save();
    ctx.translate(left + fs * 0.35, y); ctx.scale(q, q);
    ctx.fillStyle = i === a ? C.accent : C.accent2;
    glow(ctx, C, ctx.fillStyle, fs * 0.4);
    ctx.beginPath(); ctx.arc(0, 0, fs * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    const line = b.line || b.phrase || '';
    ctx.font = fontStr(C, fs);
    const tw = Math.min(0.7 * w, ctx.measureText(C.upper ? line.toUpperCase() : line).width);
    if (i === a) {
      ctx.save();
      ctx.fillStyle = rgba(C.accent, 0.22);
      const hp = eo(pr(lt, 0.2, 0.6));
      roundRect(ctx, left + fs * 0.85 - 8, y - fs * 0.62, (tw + 16) * hp, fs * 1.24, fs * 0.2);
      ctx.fill();
      ctx.restore();
    }
    writeText(ctx, C, line, left + fs * 0.85, y, fs, C.ink, { align: 'left', p: eo(pr(lt, 0.1, 0.7)), maxW: 0.7 * w });
    if (b.emoji) emoji(ctx, b.emoji, w - 0.11 * w, y, fs * 1.2, back(pr(lt, 0.3, 0.45)));
  });
  ctx.restore();
}

export function drawBoard(ctx, B, t, w, h) {
  if (!B || !B.st) return;
  const C = palette(B);
  ensureFont(C.font, C.weight || 700, !!C.italic);
  ctx.save();
  if (!B.beats || !B.beats.length) { drawBg(ctx, C, w, h, 0, 0, 1, t); ctx.restore(); return; }
  if (B.mode === 'lecture') drawLecture(ctx, B, C, t, w, h);
  else drawExplainer(ctx, B, C, t, w, h);
  ctx.restore();
}

// ---------- sample board for the style cards ----------
export function sampleBoard(style, mode = 'explainer') {
  return {
    st: style, mode, hue: 0, explain: false, dur: 6,
    heading: 'Big idea',
    beats: [
      { start: 0.15, end: 3, text: '', phrase: 'Big idea', line: 'The big idea', kind: 'icon', data: { emoji: style.emoji === '◻️' ? '💡' : style.emoji }, emoji: '💡' },
      { start: 3, end: 6, text: '', phrase: 'Growth', line: 'It grows fast', kind: 'number', data: { value: 250, suffix: '%', label: 'growth' }, emoji: '📈' },
    ],
  };
}
