// Draws overlay items (pictures, animated stickers, emoji, audio-reactive shapes) on the preview / export frame.
import { state, activeClip } from './store.js';
import { drawEffect } from './effects.js';
import { ensureFont } from './captionRender.js';

ensureFont('Montserrat', 800, false); ensureFont('Bangers', 400, false);
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const back = (x) => { x = clamp(x); return 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2); };
const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const FONT = '"Montserrat","Poppins","Segoe UI",Arial,sans-serif';

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function emojiAt(ctx, ch, x, y, size) {
  ctx.save(); ctx.font = `${size}px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#000'; ctx.fillText(ch, x, y + size * 0.05); ctx.restore();
}
function text(ctx, s, x, y, size, color, o = {}) {
  ctx.save();
  ctx.font = `${o.italic ? 'italic ' : ''}${o.weight || 800} ${size}px ${o.font || FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (o.stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = o.stroke.w; ctx.strokeStyle = o.stroke.c; ctx.strokeText(s, x, y); }
  ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.restore();
}
function star(ctx, n, R, r, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = rot + (i * Math.PI) / n - Math.PI / 2, rad = i % 2 ? r : R; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad); }
  ctx.closePath();
}

// ---------- animated stickers: draw(ctx, W, H, t) around (0,0), t = seconds since the sticker started ----------
// Most of them play a little story that loops: a cursor moves in, taps the button, the button changes state, a bell rings...
const eo = (x) => 1 - Math.pow(1 - clamp(x), 3);
const seg = (t, a, b) => clamp((t - a) / (b - a));
function shadow(c, H, a = 0.35) { c.shadowColor = `rgba(0,0,0,${a})`; c.shadowBlur = H * 0.12; c.shadowOffsetY = H * 0.05; }
function noShadow(c) { c.shadowBlur = 0; c.shadowOffsetY = 0; c.shadowColor = 'transparent'; }
function pointer(c, x, y, s, press) {
  c.save(); c.translate(x, y); const k = press ? 0.88 : 1; c.scale(s * k, s * k);
  c.fillStyle = '#fff'; c.strokeStyle = '#111'; c.lineWidth = 0.09; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 1); c.lineTo(0.26, 0.78); c.lineTo(0.43, 1.15); c.lineTo(0.6, 1.07); c.lineTo(0.43, 0.7); c.lineTo(0.78, 0.7); c.closePath(); c.fill(); c.stroke(); c.restore();
}
function ripple(c, x, y, r, k, col) {
  if (k <= 0 || k >= 1) return;
  c.save(); c.strokeStyle = col; c.globalAlpha *= 1 - k; c.lineWidth = Math.max(1, r * 0.1 * (1 - k)); c.beginPath(); c.arc(x, y, r * (0.3 + k * 0.9), 0, TAU); c.stroke(); c.restore();
}
function burst(c, x, y, r, k, cols, n, size) {
  if (k <= 0 || k >= 1) return;
  c.save(); c.globalAlpha *= 1 - k;
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + 0.3, d = r * (0.35 + eo(k) * 0.9); c.fillStyle = cols[i % cols.length]; c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, size * (1 - k * 0.6), 0, TAU); c.fill(); }
  c.restore();
}
function circleBtn(c, r, c1, c2) {
  const g = c.createLinearGradient(0, -r, 0, r); g.addColorStop(0, c1); g.addColorStop(1, c2); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
}

export const STICKERS = [
  { id: 'subscribe', dur: 6, name: 'Subscribe', ar: 3.4, draw(c, W, H, t) {
    const L = 5.4, p = t % L, click = 2.3, pillW = W * 0.74, px = -W / 2 + pillW / 2;
    const pressed = p > click && p < click + 0.16, done = p >= click + 0.08;
    c.globalAlpha *= 1 - seg(p, L - 0.45, L);
    c.save(); c.translate(px, 0);
    const s = back(seg(p, 0, 0.45)) * (pressed ? 0.93 : 1) * (1 + (done ? 0 : 0.025 * Math.sin(p * 7))); c.scale(s, s);
    shadow(c, H); c.fillStyle = done ? '#3b3b3f' : '#e11d2e'; rr(c, -pillW / 2, -H / 2, pillW, H, H / 2); c.fill(); noShadow(c);
    text(c, done ? 'SUBSCRIBED' : 'SUBSCRIBE', done ? H * 0.17 : 0, 0, done ? H * 0.27 : H * 0.34, '#fff');
    if (done) { c.strokeStyle = '#4ade80'; c.lineWidth = H * 0.08; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-pillW * 0.42, H * 0.01); c.lineTo(-pillW * 0.38, H * 0.1); c.lineTo(-pillW * 0.31, -H * 0.1); c.stroke(); }
    c.restore();
    ripple(c, px, 0, H * 1.3, seg(p, click, click + 0.7), 'rgba(255,255,255,.85)');
    const bi = back(seg(p, click + 0.35, click + 0.75));
    if (bi > 0) {
      c.save(); c.translate(W * 0.39, 0); c.scale(bi, bi); shadow(c, H); c.fillStyle = '#3b3b3f'; c.beginPath(); c.arc(0, 0, H * 0.5, 0, TAU); c.fill(); noShadow(c);
      const q = p - click - 0.6; c.save(); c.translate(0, -H * 0.2); c.rotate(q > 0 ? Math.sin(q * 18) * 0.4 * Math.exp(-q * 1.2) : 0); c.translate(0, H * 0.2); emojiAt(c, '🔔', 0, 0, H * 0.56); c.restore(); c.restore();
    }
    const ci = seg(p, 0.9, click);
    if (ci > 0 && p < click + 1.4) { const e = eo(ci); c.globalAlpha *= 1 - seg(p, click + 0.9, click + 1.4); pointer(c, px + pillW * 0.3 + (1 - e) * W * 0.3, H * 0.05 + (1 - e) * H * 1.1, H * 0.55, pressed); }
  } },
  { id: 'follow', dur: 5, name: 'Follow', ar: 2.9, draw(c, W, H, t) {
    const L = 5, p = t % L, click = 2.1, pressed = p > click && p < click + 0.16, done = p >= click + 0.08;
    c.globalAlpha *= 1 - seg(p, L - 0.45, L);
    c.save(); const s = back(seg(p, 0, 0.45)) * (pressed ? 0.94 : 1) * (1 + (done ? 0 : 0.03 * Math.sin(p * 6))); c.scale(s, s);
    shadow(c, H);
    if (done) { c.fillStyle = '#fff'; rr(c, -W / 2, -H / 2, W, H, H / 2); c.fill(); noShadow(c); c.strokeStyle = '#e11d48'; c.lineWidth = H * 0.06; rr(c, -W / 2 + H * 0.03, -H / 2 + H * 0.03, W - H * 0.06, H - H * 0.06, H / 2); c.stroke(); text(c, '✓ Following', 0, 0, H * 0.42, '#e11d48'); }
    else { const g = c.createLinearGradient(0, -H / 2, 0, H / 2); g.addColorStop(0, '#ff5a7e'); g.addColorStop(1, '#e11d48'); c.fillStyle = g; rr(c, -W / 2, -H / 2, W, H, H / 2); c.fill(); noShadow(c); text(c, '+ Follow', 0, 0, H * 0.46, '#fff'); }
    c.restore();
    burst(c, 0, 0, W * 0.5, seg(p, click + 0.05, click + 0.8), ['#ffd23f', '#ff5a7e', '#7ad7ff', '#ffffff'], 14, H * 0.07);
    const ci = seg(p, 1.0, click);
    if (ci > 0 && p < click + 1.4) { const e = eo(ci); c.globalAlpha *= 1 - seg(p, click + 0.9, click + 1.4); pointer(c, W * 0.22 + (1 - e) * W * 0.3, H * 0.05 + (1 - e) * H * 1.1, H * 0.55, pressed); }
  } },
  { id: 'like', dur: 4, name: 'Like', ar: 1, draw(c, W, H, t) {
    const L = 3.8, p = t % L, click = 1.5, pressed = p > click && p < click + 0.15, done = p >= click + 0.08;
    c.globalAlpha *= 1 - seg(p, L - 0.35, L);
    const pop = done ? 1 + 0.28 * Math.exp(-(p - click) * 6) * Math.cos((p - click) * 16) : 1 + 0.04 * Math.sin(p * 5);
    c.save(); c.scale(back(seg(p, 0, 0.4)) * (pressed ? 0.9 : pop), back(seg(p, 0, 0.4)) * (pressed ? 0.9 : pop));
    shadow(c, H); circleBtn(c, W / 2, done ? '#4f8cff' : '#8a94a8', done ? '#1e55d6' : '#5b6478'); noShadow(c);
    c.save(); c.rotate(done ? -0.1 + 0.25 * Math.exp(-(p - click) * 5) : -0.05); emojiAt(c, '👍', 0, 0, W * 0.55); c.restore(); c.restore();
    for (let i = 0; i < 5; i++) { const k = seg(p, click + 0.05 + i * 0.05, click + 1.2 + i * 0.05); if (k <= 0 || k >= 1) continue; c.save(); c.globalAlpha *= 1 - k; emojiAt(c, i % 2 ? '❤️' : '👍', (i - 2) * W * 0.2, -H * 0.5 - k * H * 0.8, W * 0.2 * (1 - k * 0.35)); c.restore(); }
    const k2 = seg(p, click + 0.1, click + 1.1); if (k2 > 0 && k2 < 1) { c.save(); c.globalAlpha *= 1 - k2; text(c, '+1', W * 0.42, -H * 0.5 - k2 * H * 0.3, W * 0.22, '#4f8cff', { stroke: { w: W * 0.03, c: '#fff' } }); c.restore(); }
    const ci = seg(p, 0.5, click);
    if (ci > 0 && p < click + 1) { const e = eo(ci); c.globalAlpha *= 1 - seg(p, click + 0.6, click + 1); pointer(c, W * 0.1 + (1 - e) * W * 0.4, H * 0.05 + (1 - e) * H * 0.6, W * 0.3, pressed); }
  } },
  { id: 'love', name: 'Love', ar: 1, draw(c, W, H, t) {
    const b = t % 1.1; const s = 1 + 0.18 * Math.exp(-b * 6) * Math.sin(b * 22) + 0.04;
    for (let i = 0; i < 4; i++) { const k = (t * 0.45 + i / 4) % 1; c.save(); c.globalAlpha *= Math.sin(k * Math.PI) * 0.9; emojiAt(c, '❤️', Math.sin(k * 6 + i * 2) * W * 0.36, -H * 0.2 - k * H * 0.75, W * (0.12 + 0.08 * ((i * 7) % 3) / 2)); c.restore(); }
    c.scale(s * back(seg(t, 0, 0.4)), s * back(seg(t, 0, 0.4)));
    const g = c.createLinearGradient(0, -H / 2, 0, H / 2); g.addColorStop(0, '#ff7aa8'); g.addColorStop(1, '#e0245e');
    shadow(c, H, 0.3); c.fillStyle = g;
    const s2 = W * 0.52; c.beginPath(); c.moveTo(0, s2 * 0.9); c.bezierCurveTo(-s2 * 1.25, s2 * 0.05, -s2 * 0.9, -s2 * 0.95, 0, -s2 * 0.35); c.bezierCurveTo(s2 * 0.9, -s2 * 0.95, s2 * 1.25, s2 * 0.05, 0, s2 * 0.9); c.fill();
    noShadow(c); c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(-s2 * 0.5, -s2 * 0.3, s2 * 0.14, s2 * 0.22, -0.7, 0, TAU); c.fill();
  } },
  { id: 'bell', name: 'Bell', ar: 1, draw(c, W, H, t) {
    const q = t % 2.6;
    ripple(c, 0, 0, W * 0.9, seg(q, 0, 1.2), 'rgba(255,200,60,.9)'); ripple(c, 0, 0, W * 0.9, seg(q, 0.3, 1.5), 'rgba(255,200,60,.7)');
    c.save(); c.scale(back(seg(t, 0, 0.4)), back(seg(t, 0, 0.4))); c.translate(0, -H * 0.3); c.rotate(q < 1.7 ? Math.sin(q * 16) * 0.32 * Math.exp(-q * 1.5) : 0); c.translate(0, H * 0.3);
    emojiAt(c, '🔔', 0, 0, W * 0.8); c.restore();
    const k = back(seg(q, 0.1, 0.5)); c.save(); c.translate(W * 0.26, -H * 0.26); c.scale(k, k); c.fillStyle = '#ef2b2b'; c.beginPath(); c.arc(0, 0, W * 0.15, 0, TAU); c.fill(); text(c, '1', 0, 0, W * 0.19, '#fff'); c.restore();
  } },
  { id: 'share', name: 'Share', ar: 1, draw(c, W, H, t) {
    const q = t % 2.4;
    ripple(c, 0, 0, W * 0.95, seg(q, 0.2, 1.4), 'rgba(52,211,153,.9)');
    c.scale(back(seg(t, 0, 0.4)), back(seg(t, 0, 0.4)));
    shadow(c, H, 0.3); circleBtn(c, W / 2, '#34d399', '#0f9f6e'); noShadow(c);
    c.save(); c.beginPath(); c.arc(0, 0, W * 0.5, 0, TAU); c.clip();
    const k = seg(q, 0.2, 1.1), off = k < 1 ? (k * k) * W * 0.9 : 0, a = k < 1 ? 1 - k * 0.6 : 1;
    const r = W * 0.5; c.translate(off * 0.7, -off * 0.7 * 0.5); c.globalAlpha *= q > 0.2 && q < 1.1 ? 1 : 1;
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(r * 0.05, -r * 0.42); c.lineTo(r * 0.55, 0.0); c.lineTo(r * 0.05, r * 0.42); c.lineTo(r * 0.05, r * 0.16); c.quadraticCurveTo(-r * 0.42, r * 0.12, -r * 0.5, r * 0.5); c.quadraticCurveTo(-r * 0.5, -r * 0.1, r * 0.05, -r * 0.16); c.closePath(); c.fill();
    c.restore(); void a;
  } },
  { id: 'comment', name: 'Comment', ar: 1.15, draw(c, W, H, t) {
    const q = t % 2.8, s = back(seg(t, 0, 0.4)) * (1 + 0.07 * Math.exp(-q * 5) * Math.sin(q * 18)); c.scale(s, s);
    shadow(c, H, 0.3); c.fillStyle = '#fff';
    rr(c, -W / 2, -H / 2, W, H * 0.78, H * 0.22); c.fill();
    c.beginPath(); c.moveTo(-W * 0.18, H * 0.26); c.lineTo(-W * 0.28, H * 0.5); c.lineTo(W * 0.02, H * 0.26); c.closePath(); c.fill(); noShadow(c);
    for (let i = 0; i < 3; i++) { c.fillStyle = '#555'; c.beginPath(); c.arc((i - 1) * W * 0.22, -H * 0.11 - Math.max(0, Math.sin(t * 7 - i * 0.9)) * H * 0.08, H * 0.075, 0, TAU); c.fill(); }
  } },
  { id: 'fire', name: 'Fire', ar: 0.8, draw(c, W, H, t) {
    const f = 1 + 0.06 * Math.sin(t * 13) + 0.04 * Math.sin(t * 7.3);
    for (let i = 0; i < 6; i++) { const k = (t * 0.9 + i / 6) % 1; c.save(); c.globalAlpha *= (1 - k) * 0.9; c.fillStyle = i % 2 ? '#ffd23f' : '#ff7b00'; c.beginPath(); c.arc(Math.sin(i * 2.3 + t * 3) * W * 0.25, -H * 0.2 - k * H * 0.5, W * 0.025 * (1 - k * 0.5), 0, TAU); c.fill(); c.restore(); }
    c.scale(back(seg(t, 0, 0.4)), back(seg(t, 0, 0.4)));
    const flame = (sx, sy, col1, col2) => {
      c.save(); c.scale(sx, sy * f); const g = c.createLinearGradient(0, -H * 0.5, 0, H * 0.5); g.addColorStop(0, col1); g.addColorStop(1, col2); c.fillStyle = g;
      c.beginPath(); c.moveTo(0, -H * 0.5); c.bezierCurveTo(W * 0.1 + Math.sin(t * 9) * W * 0.03, -H * 0.2, W * 0.5, -H * 0.05, W * 0.38, H * 0.25); c.bezierCurveTo(W * 0.32, H * 0.5, -W * 0.32, H * 0.5, -W * 0.38, H * 0.25); c.bezierCurveTo(-W * 0.5, -H * 0.05, -W * 0.1, -H * 0.2, 0, -H * 0.5); c.fill(); c.restore();
    };
    c.translate(0, H * 0.04); flame(1, 1, '#ffb703', '#e8380d'); c.translate(0, H * 0.12); flame(0.55, 0.55, '#fff3b0', '#ffd23f');
  } },
  { id: 'arrow', name: 'Arrow', ar: 1.7, draw(c, W, H, t) {
    c.translate(Math.abs(Math.sin(t * 4)) * W * 0.12 - W * 0.06, 0);
    c.fillStyle = '#ffd60a'; c.strokeStyle = '#1b1b1b'; c.lineWidth = H * 0.07; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(-W / 2, -H * 0.18); c.lineTo(W * 0.1, -H * 0.18); c.lineTo(W * 0.1, -H * 0.46); c.lineTo(W / 2, 0); c.lineTo(W * 0.1, H * 0.46); c.lineTo(W * 0.1, H * 0.18); c.lineTo(-W / 2, H * 0.18); c.closePath(); c.fill(); c.stroke();
  } },
  { id: 'new', name: 'New', ar: 1, draw(c, W, H, t) {
    const s = 1 + 0.06 * Math.sin(t * 4); c.scale(s, s); c.rotate(t * 0.5);
    shadow(c, H, 0.3); c.fillStyle = '#ffd60a'; c.strokeStyle = '#ef233c'; c.lineWidth = H * 0.04; star(c, 14, W * 0.5, W * 0.4); c.fill(); noShadow(c); c.stroke();
    c.rotate(-t * 0.5 - 0.1); text(c, 'NEW', 0, 0, W * 0.3, '#ef233c', { italic: true, weight: 900 });
  } },
  { id: 'live', name: 'LIVE', ar: 2.4, draw(c, W, H, t) {
    c.scale(back(seg(t, 0, 0.4)), back(seg(t, 0, 0.4)));
    c.shadowColor = 'rgba(255,40,60,.7)'; c.shadowBlur = H * (0.25 + 0.1 * Math.sin(t * 5));
    const g = c.createLinearGradient(0, -H / 2, 0, H / 2); g.addColorStop(0, '#ff4d5e'); g.addColorStop(1, '#d61028'); c.fillStyle = g; rr(c, -W / 2, -H / 2, W, H, H * 0.28); c.fill(); noShadow(c);
    c.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.abs(Math.sin(t * 3))})`; c.beginPath(); c.arc(-W * 0.26, 0, H * 0.14, 0, TAU); c.fill();
    ripple(c, -W * 0.26, 0, H * 0.7, (t * 0.8) % 1, 'rgba(255,255,255,.9)');
    text(c, 'LIVE', W * 0.07, 0, H * 0.5, '#fff', { weight: 900 });
  } },
  { id: 'wow', name: 'WOW', ar: 1.35, draw(c, W, H, t) {
    const s = back(seg(t, 0, 0.4)) * (1 + 0.07 * Math.sin(t * 5)); c.scale(s, s); c.rotate(-0.08 + Math.sin(t * 3) * 0.05);
    c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = H * 0.08;
    const g = c.createLinearGradient(0, -W * 0.4, 0, W * 0.4); g.addColorStop(0, '#ffd23f'); g.addColorStop(1, '#ff7b00'); c.fillStyle = g; c.strokeStyle = '#8a2b00'; c.lineWidth = H * 0.035; star(c, 11, W * 0.5, W * 0.33, t * 0.6); c.fill(); noShadow(c); c.stroke(); c.restore();
    text(c, 'WOW!', 0, 0, W * 0.27, '#fff', { font: '"Bangers","Impact",sans-serif', weight: 400, stroke: { w: H * 0.05, c: '#7a1d00' } });
  } },
  { id: 'subbell', dur: 7, name: 'Like · Sub · Bell', ar: 3.6, draw(c, W, H, t) {
    const L = 7, p = t % L, xs = [-W * 0.38, 0, W * 0.38], times = [1.3, 2.9, 4.5];
    c.globalAlpha *= 1 - seg(p, L - 0.5, L);
    c.scale(back(seg(p, 0, 0.45)), back(seg(p, 0, 0.45)));
    shadow(c, H, 0.4); c.fillStyle = '#2a2a2a'; rr(c, -W / 2, -H / 2, W, H, H / 2); c.fill(); noShadow(c);
    const on = (i) => p >= times[i] + 0.08, prs = (i) => p > times[i] && p < times[i] + 0.15, pop = (i) => (on(i) ? 1 + 0.25 * Math.exp(-(p - times[i]) * 7) * Math.cos((p - times[i]) * 18) : 1);
    c.save(); c.translate(xs[0], 0); c.scale(pop(0) * (prs(0) ? 0.88 : 1), pop(0) * (prs(0) ? 0.88 : 1)); c.fillStyle = on(0) ? '#2f6bff' : '#3a3a3a'; c.beginPath(); c.arc(0, 0, H * 0.34, 0, TAU); c.fill(); emojiAt(c, '👍', 0, 0, H * 0.4); c.restore();
    c.save(); c.scale(pop(1) * (prs(1) ? 0.92 : 1), pop(1) * (prs(1) ? 0.92 : 1)); c.fillStyle = on(1) ? '#5a5a5e' : '#e11d2e'; rr(c, -W * 0.27, -H * 0.31, W * 0.54, H * 0.62, H * 0.3); c.fill(); text(c, on(1) ? 'SUBSCRIBED' : 'SUBSCRIBE', 0, 0, H * 0.28, '#fff'); c.restore();
    c.save(); c.translate(xs[2], 0); const q = p - times[2]; c.scale(pop(2) * (prs(2) ? 0.88 : 1), pop(2) * (prs(2) ? 0.88 : 1)); c.fillStyle = on(2) ? '#f59e0b' : '#3a3a3a'; c.beginPath(); c.arc(0, 0, H * 0.34, 0, TAU); c.fill(); c.save(); c.translate(0, -H * 0.12); c.rotate(q > 0.1 ? Math.sin(q * 18) * 0.4 * Math.exp(-q * 1.2) : 0); c.translate(0, H * 0.12); emojiAt(c, '🔔', 0, 0, H * 0.4); c.restore(); c.restore();
    for (let i = 0; i < 3; i++) { ripple(c, xs[i], 0, H * 0.9, seg(p, times[i], times[i] + 0.7), 'rgba(255,255,255,.8)'); }
    const cx = p < times[0] ? xs[0] - W * 0.2 + eo(seg(p, 0.3, times[0])) * W * 0.2 : xs[0] + (xs[1] - xs[0]) * eo(seg(p, times[0] + 0.3, times[1])) + (xs[2] - xs[1]) * eo(seg(p, times[1] + 0.3, times[2]));
    if (p > 0.3 && p < times[2] + 1.2) { c.save(); c.globalAlpha *= 1 - seg(p, times[2] + 0.8, times[2] + 1.2); pointer(c, cx + H * 0.05, H * 0.12, H * 0.5, prs(0) || prs(1) || prs(2)); c.restore(); }
  } },
  { id: 'click', name: 'Tap here', ar: 1, draw(c, W, H, t) {
    const q = t % 1.5, press = q > 0.55 && q < 0.75, dy = press ? H * 0.06 : q < 0.55 ? -Math.sin((q / 0.55) * Math.PI) * H * 0.05 : 0;
    ripple(c, -W * 0.1, -H * 0.05, W * 0.8, seg(q, 0.6, 1.4), 'rgba(255,255,255,.95)'); ripple(c, -W * 0.1, -H * 0.05, W * 0.8, seg(q, 0.75, 1.5), 'rgba(255,214,10,.9)');
    c.fillStyle = 'rgba(255,214,10,.85)'; c.beginPath(); c.arc(-W * 0.1, -H * 0.05, press ? W * 0.12 : W * 0.06, 0, TAU); c.fill();
    c.save(); c.scale(back(seg(t, 0, 0.35)), back(seg(t, 0, 0.35))); shadow(c, H, 0.4); pointer(c, -W * 0.14, -H * 0.1 + dy, W * 0.62, press); c.restore();
  } },
  { id: 'swipe', name: 'Swipe up', ar: 0.8, draw(c, W, H, t) {
    const q = t % 1.7, k = seg(q, 0, 1.2);
    for (let i = 0; i < 3; i++) { const a = Math.max(0, Math.sin(clamp(k * 1.6 - i * 0.22) * Math.PI)); c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = W * 0.07; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); const y = -H * 0.05 - i * H * 0.14; c.moveTo(-W * 0.22, y + H * 0.07); c.lineTo(0, y - H * 0.04); c.lineTo(W * 0.22, y + H * 0.07); c.stroke(); }
    c.save(); c.globalAlpha *= k < 1 ? clamp(k * 5) * (1 - seg(k, 0.8, 1)) : 0; c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(0, H * 0.35 - eo(k) * H * 0.55, W * 0.11, 0, TAU); c.fill(); c.restore();
    text(c, 'SWIPE UP', 0, H * 0.43, W * 0.17, '#fff', { stroke: { w: W * 0.03, c: '#000' } });
  } },
  { id: 'thanks', dur: 5.5, name: 'Thanks for watching', ar: 2.6, draw(c, W, H, t) {
    const L = 5.5, p = t % L; c.globalAlpha *= 1 - seg(p, L - 0.5, L);
    c.save(); c.scale(back(seg(p, 0, 0.45)), back(seg(p, 0, 0.45)));
    shadow(c, H, 0.4); const g = c.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, '#7c3aed'); g.addColorStop(1, '#ec4899'); c.fillStyle = g; rr(c, -W / 2, -H / 2, W, H, H * 0.22); c.fill(); noShadow(c); c.restore();
    c.save(); c.translate(-(1 - eo(seg(p, 0.15, 0.65))) * W * 0.6, -H * 0.16); text(c, 'THANKS FOR', 0, 0, H * 0.3, '#fff'); c.restore();
    c.save(); c.translate((1 - eo(seg(p, 0.3, 0.8))) * W * 0.6, H * 0.16); text(c, 'WATCHING', 0, 0, H * 0.3, '#ffe066'); c.restore();
    const hb = 1 + 0.2 * Math.max(0, Math.sin(p * 6)); c.save(); c.translate(W * 0.4, H * 0.3); c.scale(hb * back(seg(p, 0.7, 1.1)), hb * back(seg(p, 0.7, 1.1))); emojiAt(c, '❤️', 0, 0, H * 0.25); c.restore();
  } },
  { id: 'lowerthird', dur: 5.5, name: 'Name bar', ar: 4, draw(c, W, H, t) {
    const L = 5.5, p = t % L, inn = eo(seg(p, 0, 0.55)), out = eo(seg(p, L - 0.6, L - 0.1));
    c.save(); c.beginPath(); c.rect(-W / 2, -H / 2, W * inn * (1 - out) + (out > 0 ? 0 : 0), H); c.restore();
    c.save(); c.translate(-W / 2, 0); const vis = inn * (1 - out); c.beginPath(); c.rect(out * W, -H / 2, W * vis, H); c.clip(); c.translate(W / 2, 0);
    shadow(c, H, 0.35); c.fillStyle = '#fff'; rr(c, -W / 2, -H / 2, W, H, H * 0.1); c.fill(); noShadow(c);
    c.fillStyle = '#ef233c'; rr(c, -W / 2, -H / 2, H * 0.14, H, H * 0.07); c.fill();
    c.textAlign = 'left'; c.save(); c.font = `800 ${H * 0.36}px ${FONT}`; c.textBaseline = 'middle'; c.fillStyle = '#111'; c.fillText('YOUR NAME', -W / 2 + H * 0.34, -H * 0.12); c.font = `600 ${H * 0.22}px ${FONT}`; c.fillStyle = '#666'; c.fillText('Your title · @yourhandle', -W / 2 + H * 0.34, H * 0.24); c.restore();
    c.restore();
  } },
  { id: 'sale', dur: 4, name: '50% OFF', ar: 1, draw(c, W, H, t) {
    const s = back(seg(t, 0, 0.4)) * (1 + 0.05 * Math.sin(t * 5)); c.scale(s, s);
    shadow(c, H, 0.35); c.save(); c.rotate(t * 0.6); const g = c.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#ff5a3c'); g.addColorStop(1, '#d90429'); c.fillStyle = g; star(c, 16, W * 0.5, W * 0.42); c.fill(); c.restore(); noShadow(c);
    c.fillStyle = 'rgba(255,255,255,.18)'; c.beginPath(); c.arc(0, 0, W * 0.36, 0, TAU); c.fill();
    text(c, '50%', 0, -H * 0.06, W * 0.3, '#fff', { weight: 900 }); text(c, 'OFF', 0, H * 0.2, W * 0.2, '#ffe066', { weight: 900 });
  } },
  { id: 'verified', name: 'Verified', ar: 1, draw(c, W, H, t) {
    const s = back(seg(t % 3.6, 0, 0.45)) * (1 + 0.03 * Math.sin(t * 4)); c.scale(s, s);
    shadow(c, H, 0.3); c.fillStyle = '#1d9bf0'; star(c, 8, W * 0.5, W * 0.4, 0.2); c.fill(); noShadow(c);
    c.save(); c.beginPath(); star(c, 8, W * 0.5, W * 0.4, 0.2); c.clip(); const k = seg(t % 3.6, 1, 1.8); c.fillStyle = 'rgba(255,255,255,.45)'; c.translate(-W * 0.7 + k * W * 1.4, 0); c.rotate(0.5); c.fillRect(-W * 0.06, -H, W * 0.12, H * 2); c.restore();
    c.strokeStyle = '#fff'; c.lineWidth = W * 0.09; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-W * 0.2, 0); c.lineTo(-W * 0.04, W * 0.16); c.lineTo(W * 0.22, -W * 0.14); c.stroke();
  } },
  { id: 'notify', dur: 5, name: 'New message', ar: 3.4, draw(c, W, H, t) {
    const L = 5, p = t % L, y = -(1 - back(seg(p, 0, 0.5))) * H * 1.6 - eo(seg(p, L - 0.5, L)) * H * 1.6;
    c.translate(0, y); shadow(c, H, 0.35); c.fillStyle = 'rgba(255,255,255,.97)'; rr(c, -W / 2, -H / 2, W, H, H * 0.28); c.fill(); noShadow(c);
    c.fillStyle = '#25d366'; c.beginPath(); c.arc(-W * 0.4, 0, H * 0.32, 0, TAU); c.fill(); emojiAt(c, '💬', -W * 0.4, 0, H * 0.34);
    c.save(); c.textAlign = 'left'; c.textBaseline = 'middle'; c.font = `800 ${H * 0.27}px ${FONT}`; c.fillStyle = '#111'; c.fillText('New message', -W * 0.28, -H * 0.15); c.font = `600 ${H * 0.2}px ${FONT}`; c.fillStyle = '#666'; c.fillText('Hey! Did you see this? 👀', -W * 0.28, H * 0.17); c.restore();
    const b = 1 + 0.2 * Math.max(0, Math.sin(p * 8 - 3)); c.fillStyle = '#ef2b2b'; c.beginPath(); c.arc(W * 0.46, -H * 0.2, H * 0.12 * b, 0, TAU); c.fill();
  } },
  { id: 'pin', name: 'Location', ar: 0.8, draw(c, W, H, t) {
    const q = t % 1.4, hop = Math.abs(Math.sin((q / 1.4) * Math.PI)) * H * 0.18;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(0, H * 0.42, W * (0.2 - hop / H * 0.2), H * 0.04, 0, 0, TAU); c.fill();
    ripple(c, 0, H * 0.42, W * 0.7, seg(q, 0.7, 1.4), 'rgba(239,35,60,.9)');
    c.translate(0, -hop); c.scale(back(seg(t, 0, 0.4)), back(seg(t, 0, 0.4)));
    shadow(c, H, 0.3); const g = c.createLinearGradient(0, -H / 2, 0, H / 2); g.addColorStop(0, '#ff5a6e'); g.addColorStop(1, '#d90429'); c.fillStyle = g;
    c.beginPath(); c.moveTo(0, H * 0.42); c.bezierCurveTo(-W * 0.62, -H * 0.05, -W * 0.5, -H * 0.5, 0, -H * 0.5); c.bezierCurveTo(W * 0.5, -H * 0.5, W * 0.62, -H * 0.05, 0, H * 0.42); c.fill(); noShadow(c);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(0, -H * 0.15, W * 0.17, 0, TAU); c.fill();
  } },
  { id: 'play', name: 'Play', ar: 1.4, draw(c, W, H, t) {
    for (let i = 0; i < 3; i++) ripple(c, 0, 0, W * 0.9, ((t * 0.7 + i / 3) % 1), 'rgba(255,255,255,.9)');
    const s = back(seg(t, 0, 0.4)) * (1 + 0.04 * Math.sin(t * 5)); c.scale(s, s);
    shadow(c, H, 0.35); c.fillStyle = '#ff0033'; rr(c, -W * 0.36, -H * 0.36, W * 0.72, H * 0.72, H * 0.22); c.fill(); noShadow(c);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-W * 0.08, -H * 0.2); c.lineTo(W * 0.16, 0); c.lineTo(-W * 0.08, H * 0.2); c.closePath(); c.fill();
  } },
  { id: 'hashtag', name: '#Trending', ar: 2.6, draw(c, W, H, t) {
    const s = back(seg(t, 0, 0.45)) * (1 + 0.03 * Math.sin(t * 4)); c.scale(s, s);
    shadow(c, H, 0.35); const g = c.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, '#06b6d4'); g.addColorStop(1, '#8b5cf6'); c.fillStyle = g; rr(c, -W / 2, -H / 2, W, H, H / 2); c.fill(); noShadow(c);
    c.save(); rr(c, -W / 2, -H / 2, W, H, H / 2); c.clip(); const k = (t * 0.5) % 1.6 - 0.3; c.fillStyle = 'rgba(255,255,255,.28)'; c.translate(-W / 2 + k * W * 1.2, 0); c.rotate(0.45); c.fillRect(0, -H, W * 0.1, H * 2); c.restore();
    text(c, '#trending', 0, 0, H * 0.46, '#fff');
  } },
  { id: 'countdown', dur: 4, name: 'Countdown', ar: 1, draw(c, W, H, t) {
    const L = 4, p = t % L, n = p < 3 ? 3 - Math.floor(p) : 0, q = p % 1, s = p < 3 ? back(seg(q, 0, 0.3)) : back(seg(p, 3, 3.3));
    shadow(c, H, 0.35); circleBtn(c, W / 2, '#7c3aed', '#4c1d95'); noShadow(c);
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = W * 0.05; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, W * 0.42, -Math.PI / 2, -Math.PI / 2 + TAU * (p < 3 ? 1 - q : 1)); c.stroke();
    c.save(); c.scale(s, s); text(c, p < 3 ? String(n) : 'GO!', 0, 0, p < 3 ? W * 0.5 : W * 0.36, p < 3 ? '#fff' : '#ffe066', { weight: 900 }); c.restore();
  } },
  { id: 'link', dur: 4, name: 'Link in bio', ar: 3.2, draw(c, W, H, t) {
    const s = back(seg(t, 0, 0.45)); c.save(); c.scale(s, s);
    shadow(c, H, 0.35); const g = c.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, '#f97316'); g.addColorStop(1, '#ec4899'); c.fillStyle = g; rr(c, -W / 2, -H / 2, W, H, H / 2); c.fill(); noShadow(c);
    text(c, 'LINK IN BIO', -W * 0.06, 0, H * 0.36, '#fff'); c.restore();
    emojiAt(c, '👆', W * 0.4, -Math.abs(Math.sin(t * 4)) * H * 0.18 + H * 0.05, H * 0.5);
  } },
];
export const STICKER_BY_ID = Object.fromEntries(STICKERS.map((s) => [s.id, s]));

export const EMOJIS = ['⭐', '✨', '🔥', '❤️', '😂', '🎉', '👍', '💯', '🌈', '⚡', '🌸', '🎵', '😎', '🥰', '💖', '💥', '🍕', '🎈', '💀', '👀', '🙌', '🚀', '💡', '✅', '❌', '🎯', '👑', '💎', '🏆', '☀️'];

// ---------- audio-reactive shapes ----------
export const REACTIVE = [
  { id: 'bars', name: 'Bars', ar: 1.4 },
  { id: 'dots', name: 'Dots', ar: 2.2 },
  { id: 'wave', name: 'Wave', ar: 2.6 },
  { id: 'equalizer', name: 'Equalizer', ar: 2.2 },
  { id: 'ring', name: 'Pulse Ring', ar: 1 },
  { id: 'mirror', name: 'Mirror Bars', ar: 2.2 },
];
export const REACTIVE_BY_ID = Object.fromEntries(REACTIVE.map((r) => [r.id, r]));

// loudness (0..1) of the audio on the timeline at time t (+offset seconds); falls back to a synthetic beat when there is no audio
export function levelAt(t, off = 0, fake = false) {
  if (!fake) {
    const ac = activeClip('audio', t);
    const m = ac && state.media[ac.mediaId];
    if (m && m.peaks && m.duration) {
      const per = m.peaks.length / m.duration;
      const src = ac.inPoint + (t - ac.start) + off;
      const i = Math.floor(src * per);
      let s = 0, n = 0;
      for (let k = -1; k <= 1; k++) { const v = m.peaks[i + k]; if (v != null) { s += v; n++; } }
      return n ? clamp(s / n) : 0;
    }
    if (ac) return 0;
  }
  const x = t + off;
  return clamp(0.25 + 0.45 * Math.abs(Math.sin(x * 5.3)) + 0.25 * Math.abs(Math.sin(x * 11.7 + 1)));
}

function drawReactive(c, id, W, H, t, color, fake) {
  const L = (o) => levelAt(t, o, fake);
  c.fillStyle = color; c.strokeStyle = color; c.lineCap = 'round'; c.lineJoin = 'round';
  if (id === 'bars') {
    for (let i = 0; i < 3; i++) { const l = 0.25 + 0.75 * L(-i * 0.07), bw = W * 0.26; rr(c, -W / 2 + i * (bw + W * 0.11), H / 2 - H * l, bw, H * l, bw * 0.12); c.fill(); }
  } else if (id === 'dots') {
    for (let i = 0; i < 5; i++) { const l = L(-i * 0.06); c.beginPath(); c.arc(-W / 2 + H * 0.5 + i * ((W - H) / 4), 0, H * (0.12 + 0.38 * l), 0, TAU); c.fill(); }
  } else if (id === 'wave') {
    c.lineWidth = Math.max(3, H * 0.07); c.beginPath();
    for (let i = 0; i <= 80; i++) { const x = -W / 2 + (W * i) / 80; const l = L(-(1 - i / 80) * 0.3); const y = Math.sin(i * 0.45 - t * 9) * H * 0.45 * (0.15 + l) * Math.sin((i / 80) * Math.PI); c[i ? 'lineTo' : 'moveTo'](x, y); }
    c.stroke();
  } else if (id === 'equalizer') {
    const n = 24; const bw = (W / n) * 0.62;
    for (let i = 0; i < n; i++) { const l = 0.08 + 0.92 * L(-i * 0.035) * (0.55 + 0.45 * Math.abs(Math.sin(i * 1.7 + t * 3))); rr(c, -W / 2 + (i * W) / n, H / 2 - H * l, bw, H * l, bw / 2); c.fill(); }
  } else if (id === 'ring') {
    const l = L(0); c.lineWidth = Math.max(4, H * 0.06); c.globalAlpha *= 0.35; c.beginPath(); c.arc(0, 0, H * (0.28 + 0.2 * l), 0, TAU); c.stroke(); c.globalAlpha /= 0.35;
    c.lineWidth = Math.max(3, H * 0.04);
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; const r0 = H * 0.32, r1 = r0 + H * (0.04 + 0.16 * L(-(i % 10) * 0.05)); c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke(); }
  } else if (id === 'mirror') {
    const n = 28; const bw = (W / n) * 0.55;
    for (let i = 0; i < n; i++) { const l = 0.06 + 0.94 * L(-Math.abs(i - n / 2) * 0.04) * (0.5 + 0.5 * Math.abs(Math.sin(i * 1.3 + t * 2))); rr(c, -W / 2 + (i * W) / n, -(H * l) / 2, bw, H * l, bw / 2); c.fill(); }
  }
}

// ---------- items ----------
// returns the on-screen bounding box as fractions of the frame, for the selection box
export function drawOverlay(ctx, o, t, w, h, engine) {
  const lt = t - o.start;
  const W = (o.size || 0.25) * w;
  let ar = 1, kind = o.kind;
  let img = null, media = null;
  if (kind === 'image') {
    media = state.media[o.mediaId];
    if (!media) return null;
    img = engine.getImage(media.url);
    if (!img.complete || !img.naturalWidth) return null;
    ar = img.naturalWidth / img.naturalHeight;
  } else if (kind === 'sticker') { const s = STICKER_BY_ID[o.sticker]; if (!s) return null; ar = s.ar; }
  else if (kind === 'reactive') { const r = REACTIVE_BY_ID[o.shape]; if (!r) return null; ar = r.ar; }
  const H = W / ar;
  const cx = ((o.x == null ? 50 : o.x) / 100) * w, cy = ((o.y == null ? 50 : o.y) / 100) * h;
  const rot = ((o.rot || 0) * Math.PI) / 180;
  // entrance animation (stickers play their own intro, so they default to none)
  const anim = o.noPop ? 'none' : o.anim || (kind === 'sticker' ? 'none' : 'pop');
  const ek = clamp(lt / 0.5), ee = 1 - Math.pow(1 - ek, 3);
  let pop = 1, dx = 0, dy = 0, spin = 0, fin = clamp(lt / 0.12);
  if (anim === 'pop') pop = back(clamp(lt / 0.3));
  else if (anim === 'zoom') pop = ee;
  else if (anim === 'slideUp') dy = (1 - ee) * h * 0.3;
  else if (anim === 'slideDown') dy = -(1 - ee) * h * 0.3;
  else if (anim === 'slideLeft') dx = -(1 - ee) * w * 0.3;
  else if (anim === 'slideRight') dx = (1 - ee) * w * 0.3;
  else if (anim === 'spin') { pop = ee; spin = (1 - ee) * TAU; }
  else if (anim === 'bounce') dy = -(1 - ek) * h * 0.3 * Math.abs(Math.cos(ek * Math.PI * 2.5));
  else if (anim === 'fade') fin = clamp(lt / 0.5);
  else fin = 1;
  const outFade = clamp((o.end - t) / 0.15);

  ctx.save();
  ctx.globalAlpha = clamp((o.opacity == null ? 1 : o.opacity) * fin * outFade);
  ctx.translate(cx + dx, cy + dy);
  ctx.rotate(rot + spin);
  ctx.scale(pop, pop);
  if (o.flip) ctx.scale(-1, 1);
  if (kind === 'image') ctx.drawImage(img, -W / 2, -H / 2, W, H);
  else if (kind === 'emoji') { ctx.font = `${W}px ${EMOJI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const b = 1 + 0.05 * Math.sin(lt * 4); ctx.scale(b, b); ctx.fillStyle = '#000'; ctx.fillText(o.emoji, 0, W * 0.05); }
  else if (kind === 'sticker') STICKER_BY_ID[o.sticker].draw(ctx, W, H, lt);
  else if (kind === 'reactive') drawReactive(ctx, o.shape, W, H, t, o.color || '#ff5a36', false);
  ctx.restore();

  const bw = Math.abs(W * Math.cos(rot)) + Math.abs(H * Math.sin(rot)), bh = Math.abs(W * Math.sin(rot)) + Math.abs(H * Math.cos(rot));
  const ew = kind === 'emoji' ? W * 1.1 : bw, eh = kind === 'emoji' ? W * 1.1 : bh;
  return { x: (cx - ew / 2) / w, y: (cy - eh / 2) / h, w: ew / w, h: eh / h };
}

// thumbnails in the panels: draws a sticker / reactive shape fitted in a w×h canvas
export function drawSticker(ctx, id, t, w, h) {
  const s = STICKER_BY_ID[id];
  if (!s) return;
  const sz = Math.min(w * 0.86, h * 0.86 * s.ar);
  ctx.save(); ctx.translate(w / 2, h / 2); s.draw(ctx, sz, sz / s.ar, t); ctx.restore();
}
export function drawReactiveThumb(ctx, id, t, w, h, color) {
  const r = REACTIVE_BY_ID[id];
  const sz = Math.min(w * 0.7, h * 0.7 * r.ar);
  ctx.save(); ctx.translate(w / 2, h / 2); drawReactive(ctx, id, sz, sz / r.ar, t, color || '#e2492f', true); ctx.restore();
}

export { drawEffect };

