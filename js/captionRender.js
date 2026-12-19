// Draws one caption (or text item) onto a canvas with CapCut-style word highlighting.
// Template features: oneWord, single line, narrow stacks (maxW), frame, glitch, letter spacing, gradient fill, reveal (idleAlpha).
const requested = new Set();
export function ensureFont(family, weight, italic) {
  const key = family + weight + italic;
  if (requested.has(key)) return;
  requested.add(key);
  if (document.fonts && document.fonts.load) {
    document.fonts.load(`${italic ? 'italic ' : ''}${weight} 40px "${family}"`).catch(() => {});
  }
}

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function rgba(hex, a) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '#000000');
  if (!m) return `rgba(0,0,0,${a})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

export function drawCaption(ctx, it, t, st, w, h) {
  const k = Math.min(w, h) / 1080;
  const weight = st.bold ? 700 : 400;
  ensureFont(st.fontFamily, weight, st.italic);

  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const tx = (s) => (st.caseMode === 'upper' ? s.toUpperCase() : st.caseMode === 'lower' ? s.toLowerCase() : s);
  const src = it.words && it.words.length ? it.words : String(it.text).split(/\s+/).filter(Boolean).map((x) => ({ text: x, start: it.start, end: it.end }));
  const timed = it.kind === 'caption' && it.words && it.words.length && st.wordHighlight;

  // which word is being spoken right now
  let active = -1;
  if (timed) for (let i = 0; i < src.length; i++) if (t >= src[i].start) active = i;

  // "one word at a time" templates only show the spoken word
  let view = src, vActive = active;
  if (st.oneWord && timed && src.length) { view = [src[Math.max(active, 0)]]; vActive = 0; }

  const boxed = st.boxMode;
  const maxW = w * (st.maxW || 0.88);
  const spacing = st.spacing || 0;
  const idleA = st.idleAlpha == null ? 1 : st.idleAlpha;
  let fs = st.fontSize * k;
  let lines, px, gap, boxH, lineGap, totalH, blockW;

  const layout = () => {
    ctx.font = `${st.italic ? 'italic ' : ''}${weight} ${fs}px "${st.fontFamily}", Arial, sans-serif`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = spacing ? spacing * fs + 'px' : '0px';
    px = boxed ? fs * 0.2 : 0;
    gap = boxed ? fs * 0.12 : ctx.measureText(' ').width;
    const words = view.map((wd) => {
      const text = tx(wd.text);
      return { text, start: wd.start, end: wd.end, w: ctx.measureText(text).width + px * 2 };
    });
    lines = [];
    let cur = [], curW = 0;
    for (const wd of words) {
      const add = wd.w + (cur.length ? gap : 0);
      if (!st.single && cur.length && curW + add > maxW) { lines.push({ ws: cur, w: curW }); cur = [wd]; curW = wd.w; }
      else { cur.push(wd); curW += add; }
    }
    if (cur.length) lines.push({ ws: cur, w: curW });
    boxH = fs * (boxed ? 1.3 : 1.2);
    lineGap = fs * 0.1;
    totalH = lines.length * boxH + (lines.length - 1) * lineGap;
    blockW = Math.max(...lines.map((l) => l.w), 1);
  };
  layout();
  // single-line templates shrink the text instead of wrapping
  if (st.single && blockW > maxW) { fs *= maxW / blockW; layout(); }

  const cx = ((it.x != null ? it.x : st.posX != null ? st.posX : 50) / 100) * w;
  const cy = ((it.y != null ? it.y : it.kind === 'text' ? 40 : st.posY) / 100) * h;
  const top = cy - totalH / 2;

  // pop-in animation
  const age = t - it.start;
  const a = st.pop ? Math.min(1, Math.max(0, age / 0.14)) : 1;
  const sc = st.pop ? 0.82 + 0.18 * easeOutBack(a) : 1;
  const baseAlpha = st.pop ? Math.min(1, a * 1.6) : 1;
  ctx.globalAlpha = baseAlpha;
  ctx.translate(cx, cy);
  ctx.scale(sc, sc);
  ctx.translate(-cx, -cy);

  if (st.bgOpacity > 0) {
    ctx.fillStyle = rgba(st.bg, st.bgOpacity);
    rr(ctx, cx - blockW / 2 - fs * 0.35, top - fs * 0.18, blockW + fs * 0.7, totalH + fs * 0.36, fs * 0.25);
    ctx.fill();
  }
  if (st.frame) {
    ctx.save();
    ctx.lineWidth = (st.frameW || 6) * k;
    ctx.strokeStyle = st.frame;
    if (st.shadowBlur > 0) { ctx.shadowColor = rgba(st.frame, 0.9); ctx.shadowBlur = st.shadowBlur * k; }
    rr(ctx, cx - blockW / 2 - fs * 0.5, top - fs * 0.28, blockW + fs * 1.0, totalH + fs * 0.56, fs * 0.06);
    ctx.stroke();
    ctx.restore();
  }

  let idx = 0;
  lines.forEach((ln, li) => {
    let x = cx - ln.w / 2;
    const y = top + li * (boxH + lineGap) + boxH / 2;
    for (const wd of ln.ws) {
      const i = idx++;
      const isActive = i === vActive && timed;
      const isDone = timed && i < vActive;
      const upcoming = timed && i > vActive;
      const alpha = upcoming ? idleA : 1;
      if (alpha <= 0) { x += wd.w + gap; continue; } // not revealed yet
      ctx.save();
      ctx.globalAlpha = baseAlpha * alpha;
      if (isActive && st.pop) {
        const wc = x + wd.w / 2;
        ctx.translate(wc, y); ctx.scale(1.07, 1.07); ctx.translate(-wc, -y);
      }
      if (boxed) {
        const col = isActive ? rgba(st.boxActive, 1) : rgba(isDone ? st.boxDone : st.boxIdle, st.boxOpacity);
        if (isActive || st.boxOpacity > 0) {
          ctx.fillStyle = col;
          rr(ctx, x, y - boxH / 2, wd.w, boxH, fs * 0.28);
          ctx.fill();
        }
      }
      const tcol = isActive ? st.activeText : st.color;
      const ty = y + fs * 0.04;
      if (st.glitch) {
        const d = fs * 0.035 * (Math.sin(t * 41) > 0.75 ? 2.4 : 1);
        ctx.save();
        ctx.globalAlpha = baseAlpha * alpha * 0.9;
        ctx.fillStyle = '#ff2a4d'; ctx.fillText(wd.text, x + px - d, ty);
        ctx.fillStyle = '#00e5ff'; ctx.fillText(wd.text, x + px + d, ty + d * 0.3);
        ctx.restore();
      }
      if (st.shadowBlur > 0) {
        ctx.shadowColor = rgba(st.shadowColor, 0.9);
        ctx.shadowBlur = st.shadowBlur * k;
        ctx.shadowOffsetY = 2 * k;
      }
      if (st.strokeW > 0) {
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = st.strokeW * k * 2;
        ctx.strokeStyle = st.strokeColor;
        ctx.strokeText(wd.text, x + px, ty);
        ctx.shadowColor = 'transparent';
      }
      if (st.gradTo) {
        const g = ctx.createLinearGradient(0, y - boxH / 2, 0, y + boxH / 2);
        g.addColorStop(0.15, tcol); g.addColorStop(0.9, st.gradTo);
        ctx.fillStyle = g;
      } else ctx.fillStyle = tcol;
      ctx.fillText(wd.text, x + px, ty);
      ctx.restore();
      x += wd.w + gap;
    }
  });
  ctx.restore();
  return { x: (cx - blockW / 2) / w, y: top / h, w: blockW / w, h: totalH / h };
}
