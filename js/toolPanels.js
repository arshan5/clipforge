// Left-hand tool panels: Overlay images, Stickers, Effects, Text presets, Filters, Transitions.
import { h, icon, toast } from './util.js';
import { state, mutate, addOverlay, addCaption, emit, getClip, checkpoint } from './store.js';
import { engine, FILTERS } from './engine.js';
import { pickFiles } from './actions.js';
import { importFile } from './media.js';
import { dropdown } from './ui.js';
import { EFFECTS, EFFECT_CATS, effectsIn, sampleScene } from './effects.js';
import { STICKERS, EMOJIS, REACTIVE, drawSticker, drawReactiveThumb } from './overlayRender.js';
import { TRANSITIONS, applyAtPlayhead } from './transitions.js';

export const OVERLAY_MIME = 'application/x-clipforge-overlay';
export const TRANSITION_MIME = 'application/x-clipforge-transition';

const title = (t, sub) => h('div', { class: 'panel-title' }, h('h2', {}, t), h('span', {}, sub));

// ---------- shared: animated thumbnail (still image, moves while hovered) ----------
let hoverRaf = 0;
export function stopToolHover() { cancelAnimationFrame(hoverRaf); hoverRaf = 0; }
function animCard(card, canvas, paint, stillT) {
  const w = canvas.width, hh = canvas.height;
  const ctx = canvas.getContext('2d');
  const still = () => { ctx.clearRect(0, 0, w, hh); paint(ctx, w, hh, stillT); };
  still();
  // play the full animation once on its own, shortly after it appears, so it's obvious at a glance that
  // these move — without that, a sticker only ever animates once someone happens to hover over it.
  setTimeout(() => {
    if (!canvas.isConnected) return;
    const t0 = performance.now();
    const loop = () => {
      if (!canvas.isConnected) return;
      const el = (performance.now() - t0) / 1000;
      if (el > 3.2) { still(); return; }
      ctx.clearRect(0, 0, w, hh);
      paint(ctx, w, hh, el);
      requestAnimationFrame(loop);
    };
    loop();
  }, 250 + Math.random() * 400);
  card.addEventListener('mouseenter', () => {
    stopToolHover();
    const t0 = performance.now();
    const loop = () => {
      if (!canvas.isConnected) return;
      ctx.clearRect(0, 0, w, hh);
      paint(ctx, w, hh, stillT + (performance.now() - t0) / 1000);
      hoverRaf = requestAnimationFrame(loop);
    };
    loop();
  });
  card.addEventListener('mouseleave', () => { stopToolHover(); still(); });
  return still;
}

// where a new overlay starts / how long it lasts
function atPlayhead(dur = 5) {
  const start = engine.time;
  const total = engine.duration;
  const d = total > start + 1 ? Math.min(dur, total - start) : dur;
  return { start, dur: d };
}

function makeDraggable(el, data) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => { e.dataTransfer.setData(OVERLAY_MIME, JSON.stringify(data)); e.dataTransfer.effectAllowed = 'copy'; });
}

// ================= Overlay images =================
const CHIPS = ['logo frame', 'arrow neon', 'paper texture', 'smoke', 'sparkles', 'lens flare', 'grunge overlay', 'gradient background', 'boom sound effect', 'hand pointing', 'thumbs up', 'explosion'];

export async function addImageOverlays(files, at) {
  let n = 0;
  for (const f of files) {
    if (!/^image\//.test(f.type) && !/\.(png|jpe?g|webp|gif|svg|bmp|avif)$/i.test(f.name)) { toast(`"${f.name}" is not a picture.`, 3500); continue; }
    try {
      const m = await importFile(f);
      addImageOverlayFromMedia(m.id, at);
      n++;
    } catch (e) { toast(e.message, 5000); }
  }
  return n;
}

export function addImageOverlayFromMedia(mediaId, at, pos) {
  const m = state.media[mediaId];
  if (!m || m.kind !== 'image') return null;
  const { start, dur } = atPlayhead(5);
  const ar = m.width && m.height ? m.width / m.height : 1;
  const size = ar >= 1 ? 0.4 : Math.min(0.4, 0.4 * ar * 1.6);
  return addOverlay({ kind: 'image', mediaId, size, ...(pos || {}) }, at != null ? at : start, dur);
}

export function overlayPanel() {
  const msg = h('div', { class: 'hintbox' },
    'Search stock images with ', h('b', {}, 'ClipForge Stock Search'), ' — any result drops in as a ', h('b', {}, 'draggable overlay'),
    ' you can move and resize on the preview.', h('br'), 'Tip: you can also drag media from the Media tab straight onto the preview.');
  const q = h('input', { type: 'text', placeholder: 'Search stock images… (e.g. logo frame)', spellcheck: 'false' });
  const search = (term) => {
    term = (term || q.value).trim();
    if (!term) { q.focus(); return; }
    q.value = term;
    msg.replaceChildren(h('b', {}, `“${term}”`), h('br'),
      'Stock search will be switched on when the backend is connected (the image-library key must stay on a server). Until then, use ', h('b', {}, 'From this computer'), ' or drag a picture from the Media tab onto the preview.');
    msg.classList.add('warn');
  };
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
  return h('div', { class: 'toolpanel' },
    title('Overlay images', 'import or search'),
    h('button', { class: 'dropbtn', onclick: () => pickFiles('image/*', (f) => addImageOverlays(f)) }, icon('upload', 16), 'From this computer'),
    h('div', { class: 'searchrow' }, q, h('button', { class: 'btn primary sm', onclick: () => search() }, 'Search')),
    h('div', { class: 'chips' }, CHIPS.map((c) => h('button', { class: 'chip', onclick: () => search(c) }, c))),
    msg);
}

// ================= Stickers =================
const thumbCanvas = () => h('canvas', { width: 360, height: 240 });

export function stickersPanel() {
  const addSticker = (s) => { const { start, dur } = atPlayhead(s.dur || 4); addOverlay({ kind: 'sticker', sticker: s.id, size: s.ar > 2 ? 0.34 : 0.2 }, start, dur); };
  const animated = STICKERS.map((s) => {
    const cv = thumbCanvas();
    const card = h('button', { class: 'scard' + (s.ar > 2 ? ' wide' : ''), title: s.name, onclick: () => addSticker(s) },
      h('div', { class: 'sthumb' }, cv), h('div', { class: 'snm' }, s.name));
    // land the still thumbnail on each sticker's most finished-looking frame (e.g. subscribe's checkmark + bell), not a random mid-click moment
    const stillT = { subscribe: 3.3, follow: 3.0, subbell: 5.6 }[s.id] ?? 0.4;
    animCard(card, cv, (ctx, w, hh, t) => drawSticker(ctx, s.id, t, w, hh), stillT);
    makeDraggable(card, { kind: 'sticker', sticker: s.id, size: s.ar > 2 ? 0.34 : 0.2 });
    return card;
  });
  const emojis = EMOJIS.map((e) => {
    const b = h('button', { class: 'ebtn', title: 'Add ' + e, onclick: () => { const { start, dur } = atPlayhead(4); addOverlay({ kind: 'emoji', emoji: e, size: 0.14 }, start, dur); } }, e);
    makeDraggable(b, { kind: 'emoji', emoji: e, size: 0.14 });
    return b;
  });
  const reactive = REACTIVE.map((r) => {
    const cv = thumbCanvas();
    const card = h('button', { class: 'rcard', title: r.name, onclick: () => { const { start, dur } = atPlayhead(6); addOverlay({ kind: 'reactive', shape: r.id, size: 0.3, y: 80, color: '#ff5a36', noPop: false }, start, dur); } },
      h('div', { class: 'rthumb' }, cv), h('div', { class: 'snm' }, r.name));
    animCard(card, cv, (ctx, w, hh, t) => drawReactiveThumb(ctx, r.id, t, w, hh, '#e2492f'), 0.5);
    makeDraggable(card, { kind: 'reactive', shape: r.id, size: 0.3, y: 80, color: '#ff5a36' });
    return card;
  });
  return h('div', { class: 'toolpanel' },
    h('div', { class: 'sect-row' }, h('h3', {}, 'Animated'), h('span', {}, 'click or drag')),
    h('div', { class: 'sgrid' }, animated),
    h('div', { class: 'sect-row' }, h('h3', {}, 'Emoji'), h('span', {}, 'click to add')),
    h('div', { class: 'egrid' }, emojis),
    h('div', { class: 'sect-row' }, h('h3', {}, 'Audio Reactive'), h('span', {}, 'syncs to the audio layer')),
    h('div', { class: 'rgrid' }, reactive));
}

// ================= Effects =================
let fxCat = 'Noise';
export function effectsPanel() {
  const grid = h('div', { class: 'fxgrid' });
  const pills = h('div', { class: 'cpills' });
  const addEffect = (e) => { const { start, dur } = atPlayhead(5); addOverlay({ kind: 'effect', effect: e.id, opacity: 1 }, start, dur); };
  const fill = () => {
    stopToolHover();
    pills.replaceChildren(...EFFECT_CATS.map((c) => h('button', { class: 'cpill' + (c === fxCat ? ' on' : ''), onclick: () => { fxCat = c; fill(); } }, c)));
    grid.replaceChildren(...effectsIn(fxCat).map((e) => {
      const cv = h('canvas', { width: 320, height: 180 });
      const card = h('button', { class: 'fxcard', title: e.name, onclick: () => addEffect(e) }, h('div', { class: 'fxthumb' }, cv), h('div', { class: 'snm' }, e.name));
      animCard(card, cv, (ctx, w, hh, t) => {
        sampleScene(ctx, w, hh);
        ctx.save();
        try { e.draw(ctx, w, hh, t, { dur: 6, a: 1 }); } catch (err) { console.error(err); }
        ctx.restore();
      }, e.still);
      return card;
    }));
  };
  fill();
  return h('div', { class: 'toolpanel' },
    title('Effects', 'click to add at playhead'),
    pills, grid,
    h('div', { class: 'hintbox' }, 'Effects render over the whole frame and stack — e.g. grain + vignette + film frame is a classic combo. Tune opacity in the right panel.'));
}

// ================= Text presets =================
export const TEXT_PRESETS = [
  { id: 'default', name: 'Default', style: { fontFamily: 'Inter', bold: false, fontSize: 70, color: '#ffffff', strokeW: 0, shadowBlur: 10, boxMode: false, bgOpacity: 0, caseMode: 'none', pop: true } },
  { id: 'title', name: 'Title', style: { fontFamily: 'Montserrat', bold: true, fontSize: 96, color: '#ffffff', strokeW: 0, shadowBlur: 14, boxMode: false, bgOpacity: 0, caseMode: 'none', pop: true } },
  { id: 'subtitle', name: 'Subtitle', style: { fontFamily: 'Poppins', bold: false, fontSize: 56, color: '#f1f5f9', strokeW: 0, shadowBlur: 8, boxMode: false, bgOpacity: 0, caseMode: 'none', pop: true } },
  { id: 'impact', name: 'Impact', style: { fontFamily: 'Anton', bold: false, fontSize: 96, color: '#ffe600', strokeColor: '#000000', strokeW: 8, shadowBlur: 0, boxMode: false, bgOpacity: 0, caseMode: 'upper', pop: true } },
  { id: 'neon', name: 'Neon', style: { fontFamily: 'Poppins', bold: true, fontSize: 84, color: '#22d3ee', strokeW: 0, shadowColor: '#22d3ee', shadowBlur: 34, boxMode: false, bgOpacity: 0, caseMode: 'none', pop: true } },
  { id: 'boxed', name: 'Boxed', style: { fontFamily: 'Montserrat', bold: true, fontSize: 80, color: '#ffffff', strokeW: 0, shadowBlur: 0, boxMode: false, bg: '#111111', bgOpacity: 0.88, caseMode: 'none', pop: true } },
];

export function textPanel() {
  const addText = (p) => {
    const it = addCaption(engine.time, 'text', 'Your text here', 3);
    it.style = { ...p.style };
    emit('project');
  };
  const css = (s) => ({
    fontFamily: `"${s.fontFamily}", sans-serif`, fontWeight: s.bold ? 700 : 400, color: s.color,
    ...(s.strokeW ? { webkitTextStroke: `${Math.max(1, s.strokeW / 4)}px ${s.strokeColor || '#000'}` } : {}),
    textShadow: s.shadowBlur ? `0 0 ${s.shadowBlur * 0.6}px ${s.shadowColor || 'rgba(0,0,0,.6)'}` : 'none',
    textTransform: s.caseMode === 'upper' ? 'uppercase' : 'none',
    ...(s.bgOpacity ? { background: s.bg, padding: '2px 10px', borderRadius: '4px' } : {}),
  });
  return h('div', { class: 'toolpanel' },
    title('Text presets', 'click to add'),
    h('div', { class: 'tpgrid' }, TEXT_PRESETS.map((p) => h('button', { class: 'tpcard', title: 'Add ' + p.name, onclick: () => addText(p) }, h('span', { style: css(p.style) }, p.name)))),
    h('div', { class: 'hintbox' }, 'Tip: click a preset to drop text at the playhead, then edit its content, font and colors in the right panel. Drag it on the preview to move it.'));
}

// ================= Filters =================
const FILTER_TILES = [['none', 'None'], ['mono', 'B&W'], ['vintage', 'Vintage'], ['warm', 'Warm'], ['cool', 'Cool'], ['vivid', 'Vivid'], ['fade', 'Fade'], ['dreamy', 'Dreamy'], ['noir', 'Noir'], ['cyber', 'Cyber'], ['sunrise', 'Sunrise'], ['arctic', 'Arctic']];
const APPLY_TO = [
  { value: 'all', label: 'All clips' },
  { value: 'visual', label: 'All video & image clips' },
  { value: 'selected', label: 'Selected clip only' },
];
let applyTo = 'all';

const SCENE_SVG = '<svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="fs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb5ff"/><stop offset="1" stop-color="#ffd7a8"/></linearGradient></defs><rect width="120" height="80" fill="url(#fs)"/><circle cx="92" cy="22" r="9" fill="#fff6dc"/><path d="M0 80V52l22-24 20 22 18-14 24 26 36-20v38z" fill="#4a4e69"/><path d="M0 80V62l26-14 22 14 24-10 48 16v12z" fill="#22223b"/></svg>';

function selectedVisualClip() {
  const s = state.selection;
  const c = s && s.type === 'clip' ? getClip(s.id) : null;
  return c && c.track === 'video' ? c : null;
}

export function applyFilter(name) {
  const p = state.project;
  if (applyTo === 'selected') {
    const c = selectedVisualClip();
    if (!c) { toast('Select a video or picture clip on the timeline first, or switch “Apply to” to All clips.', 4500); return false; }
    checkpoint(); c.filter = name; emit('project'); return true;
  }
  checkpoint();
  p.filter = name;
  for (const c of p.clips) if (c.track === 'video') delete c.filter; // one click grades everything
  emit('project');
  return true;
}

export function filtersPanel(rerender) {
  const tiles = h('div', { class: 'fgrid' });
  const sel = selectedVisualClip();
  const current = () => (applyTo === 'selected' && selectedVisualClip() ? selectedVisualClip().filter || state.project.filter : state.project.filter);
  const paint = () => {
    const cur = current();
    tiles.replaceChildren(...FILTER_TILES.map(([id, label]) => h('button', {
      class: 'ftile2' + (cur === id ? ' on' : ''), title: label,
      onclick: () => { if (applyFilter(id)) paint(); },
    }, h('div', { class: 'fth', style: { filter: FILTERS[id] || 'none' }, html: SCENE_SVG }), h('div', { class: 'nm' }, label))));
  };
  paint();
  const dd = dropdown({ items: APPLY_TO, value: applyTo, searchable: false, onChange: (v) => { applyTo = v; paint(); } });
  void sel; void rerender;
  return h('div', { class: 'toolpanel' },
    title('Filters', 'click a filter to apply'),
    h('div', { class: 'applyrow' }, h('span', {}, 'Apply to'), dd),
    tiles,
    h('div', { class: 'hintbox' }, 'Filters apply to every matching clip on the timeline by default — one click grades the whole video. “Selected clip only” works on whichever clip is selected.'));
}

// ================= Transitions =================
export function transitionPanel() {
  const tile = (t) => {
    const b = h('button', {
      class: 'trtile', title: t.name, onclick: () => applyAtPlayhead(t.id),
    }, h('div', { class: 'trico ' + t.id }, h('i'), h('i')), h('div', { class: 'nm' }, t.name));
    b.draggable = true;
    b.addEventListener('dragstart', (e) => { e.dataTransfer.setData(TRANSITION_MIME, t.id); e.dataTransfer.effectAllowed = 'copy'; });
    return b;
  };
  return h('div', { class: 'toolpanel' },
    title('Transitions', 'drag between clips'),
    h('div', { class: 'trgrid' }, TRANSITIONS.map(tile)),
    h('div', { class: 'hintbox' }, 'Drop a transition right on the boundary between two adjacent video/image clips, or park the playhead on a boundary and click one. Drop or click the same one again to remove it.'));
}

void mutate; void EFFECTS;
