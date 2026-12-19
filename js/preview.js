// Centre stage: canvas preview, selection box, transport controls.
import { h, icon, fmtTime, clamp, download, toast } from './util.js';
import { state, on, mutate, select, getCaption, getOverlay, addOverlay, emit, RATIOS } from './store.js';
import { OVERLAY_MIME, addImageOverlayFromMedia } from './toolPanels.js';
import { engine, canvasSize } from './engine.js';
import { pickFiles, addFiles } from './actions.js';
import { select as selectCtl } from './ui.js';

export function mountPreview(root) {
  const canvas = h('canvas');
  const selBox = h('div', { class: 'sel-box' }, h('i'), h('i'), h('i'), h('i'));
  const gridOv = h('div', { class: 'grid-ov' });
  const box = h('div', { class: 'cv-box' }, canvas, gridOv, selBox);
  const empty = h('div', { class: 'empty-stage' }, h('div', {},
    h('h3', {}, 'Start with a video or audio file'),
    h('p', {}, 'Upload it and ClipForge listens to the speech and builds captions for you. English, Spanish and German work best.'),
    h('button', { class: 'btn primary', onclick: () => pickFiles('video/*,audio/*,image/*', (f) => addFiles(f)) }, icon('upload', 15), 'Upload media')));
  const wrap = h('div', { class: 'canvas-wrap' }, box, empty);

  const playBtn = h('button', { class: 'play', title: 'Play / pause (Space)', onclick: () => engine.toggle() }, icon('play', 18));
  const timeEl = h('span', {}, '00:00.0 / 00:00.0');
  const ratioSel = selectCtl(Object.keys(RATIOS), state.project.ratio, (v) => mutate((p) => { p.ratio = v; }), 'ratio-sel');

  const gridBtn = h('button', {
    class: 'icon-btn plain', title: 'Show guides (rule of thirds)',
    onclick: () => { state.grid = !state.grid; gridBtn.classList.toggle('on', state.grid); gridOv.style.display = state.grid ? 'block' : 'none'; },
  }, icon('grid', 17));
  const transport = h('div', { class: 'transport' },
    h('div', { class: 'left' }, h('span', { class: 'lbl-sm' }, 'Ratio'), ratioSel),
    h('div', { class: 'mid' },
      h('button', { class: 'skip', title: 'Go to start', onclick: () => engine.seek(0) }, icon('prev', 18)),
      playBtn,
      h('button', { class: 'skip', title: 'Go to end', onclick: () => engine.seek(engine.duration) }, icon('next', 18))),
    h('div', { class: 'right' }, timeEl, gridBtn,
      h('button', {
        class: 'icon-btn plain', title: 'Save current frame as PNG',
        onclick: async () => { const b = await engine.snapshot(); download(b, 'frame.png'); },
      }, icon('camera', 17))));

  root.replaceChildren(wrap, transport);
  engine.canvas = canvas;

  // ----- sizing -----
  function fit() {
    const { w, h: hh } = canvasSize(state.project.ratio, 720);
    if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
    const aw = wrap.clientWidth - 52, ah = wrap.clientHeight - 26;
    if (aw <= 0 || ah <= 0) return;
    const s = Math.min(aw / w, ah / hh);
    box.style.width = Math.floor(w * s) + 'px';
    box.style.height = Math.floor(hh * s) + 'px';
  }
  new ResizeObserver(fit).observe(wrap);
  on('project', () => { fit(); if (ratioSel.value !== state.project.ratio) ratioSel.value = state.project.ratio; });
  fit();

  // ----- per frame UI -----
  let lastPlaying = null;
  engine.onFrame(() => {
    const dur = engine.duration;
    timeEl.textContent = `${fmtTime(engine.time)} / ${fmtTime(dur)}`;
    if (lastPlaying !== engine.playing) {
      lastPlaying = engine.playing;
      playBtn.replaceChildren(icon(engine.playing ? 'pause' : 'play', 18));
    }
    empty.style.display = state.project.clips.length || state.project.captions.length ? 'none' : 'grid';
    const sel = state.selection;
    const b = sel && (sel.type === 'caption' || sel.type === 'overlay') ? engine.boxes.get(sel.id) : null;
    if (b) {
      selBox.style.display = 'block';
      const pad = 0.006;
      selBox.style.left = (b.x - pad) * 100 + '%';
      selBox.style.top = (b.y - pad) * 100 + '%';
      selBox.style.width = (b.w + pad * 2) * 100 + '%';
      selBox.style.height = (b.h + pad * 2) * 100 + '%';
    } else selBox.style.display = 'none';
  });

  // ----- click to select / drag to move -----
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    let hit = null;
    for (const [id, b] of engine.boxes) if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) hit = id;
    if (hit) select({ type: getOverlay(hit) ? 'overlay' : 'caption', id: hit });
  });

  // drop a library picture or a sticker card straight onto the preview
  const MEDIA_MIME = 'application/x-clipforge-media';
  const dropPos = (e) => { const r = canvas.getBoundingClientRect(); return { x: clamp(((e.clientX - r.left) / r.width) * 100, 0, 100), y: clamp(((e.clientY - r.top) / r.height) * 100, 0, 100) }; };
  canvas.addEventListener('dragover', (e) => {
    const ty = [...e.dataTransfer.types];
    if (ty.includes(OVERLAY_MIME) || ty.includes(MEDIA_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  });
  canvas.addEventListener('drop', (e) => {
    const pos = dropPos(e);
    const ov = e.dataTransfer.getData(OVERLAY_MIME);
    if (ov) { e.preventDefault(); e.stopPropagation(); const d = JSON.parse(ov); const total = engine.duration; addOverlay({ ...d, x: pos.x, y: pos.y }, engine.time, total > engine.time + 1 ? Math.min(5, total - engine.time) : 5); return; }
    const raw = e.dataTransfer.getData(MEDIA_MIME);
    if (raw) {
      e.preventDefault(); e.stopPropagation();
      const imgs = JSON.parse(raw).filter((id) => state.media[id] && state.media[id].kind === 'image');
      if (!imgs.length) { toast('Only pictures can be dropped on the preview as overlays.'); return; }
      imgs.forEach((id) => addImageOverlayFromMedia(id, engine.time, pos));
    }
  });

  selBox.addEventListener('pointerdown', (e) => {
    const sel = state.selection;
    if (sel && sel.type === 'overlay') {
      const o = getOverlay(sel.id);
      if (!o) return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      if (e.target.tagName === 'I') {
        // corner handle: scale about the centre
        const cxp = r.left + (o.x / 100) * r.width, cyp = r.top + (o.y / 100) * r.height;
        const d0 = Math.max(8, Math.hypot(e.clientX - cxp, e.clientY - cyp)), s0 = o.size;
        const grow = (ev) => mutate(() => { o.size = clamp(s0 * (Math.hypot(ev.clientX - cxp, ev.clientY - cyp) / d0), 0.03, 2); }, { topic: 'project', source: 'preview', history: 'size:' + o.id });
        const stop = () => { window.removeEventListener('pointermove', grow); window.removeEventListener('pointerup', stop); emit('project'); };
        window.addEventListener('pointermove', grow); window.addEventListener('pointerup', stop);
        return;
      }
      const x0 = o.x, y0 = o.y;
      const mv = (ev) => mutate(() => { o.x = clamp(x0 + ((ev.clientX - sx) / r.width) * 100, 0, 100); o.y = clamp(y0 + ((ev.clientY - sy) / r.height) * 100, 0, 100); }, { topic: 'project', source: 'preview', history: 'opos:' + o.id });
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); emit('project'); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      return;
    }
    const it = sel && getCaption(sel.id);
    if (!it) return;
    e.preventDefault();
    const r = box.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const gst = state.project.style;
    const y0 = it.y != null ? it.y : it.kind === 'text' ? 40 : gst.posY;
    const x0 = it.x != null ? it.x : it.kind === 'caption' && gst.posX != null ? gst.posX : 50;
    if (e.target.tagName === 'I') {
      // corner handle: make the text bigger / smaller (captions: all captions share the size)
      const cxp = r.left + (x0 / 100) * r.width, cyp = r.top + (y0 / 100) * r.height;
      const d0 = Math.max(10, Math.hypot(e.clientX - cxp, e.clientY - cyp));
      const s0 = it.kind === 'caption' ? gst.fontSize : (it.style && it.style.fontSize) || gst.fontSize;
      const grow = (ev) => {
        const ns = Math.round(clamp(s0 * (Math.hypot(ev.clientX - cxp, ev.clientY - cyp) / d0), 16, 220));
        if (it.kind === 'caption') mutate((p) => { p.style.fontSize = ns; }, { topic: 'style', source: 'preview', history: 'size' });
        else mutate(() => { it.style = { ...(it.style || {}), fontSize: ns }; }, { topic: 'project', source: 'preview', history: 'tsize:' + it.id });
      };
      const stop = () => { window.removeEventListener('pointermove', grow); window.removeEventListener('pointerup', stop); emit('project'); };
      window.addEventListener('pointermove', grow); window.addEventListener('pointerup', stop);
      return;
    }
    const move = (ev) => {
      // keep the whole text box inside the picture
      const bb = engine.boxes.get(it.id);
      const hx = Math.min(49, bb ? bb.w * 50 : 3), hy = Math.min(49, bb ? bb.h * 50 : 3);
      const ny = clamp(y0 + ((ev.clientY - sy) / r.height) * 100, hy, 100 - hy);
      const nx = clamp(x0 + ((ev.clientX - sx) / r.width) * 100, hx, 100 - hx);
      if (it.kind === 'caption') mutate((p) => { p.style.posY = Math.round(ny); p.style.posX = Math.round(nx); }, { topic: 'style', source: 'preview', history: 'pos' });
      else mutate(() => { it.y = ny; it.x = nx; }, { topic: 'project', source: 'preview', history: 'pos:' + it.id });
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); emit('project'); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

