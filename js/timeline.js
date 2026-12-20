// Bottom timeline: toolbar, ruler, lanes (captions / text appear when used), drag / trim / split / drop.
import { h, icon, clamp, fmtTick, toast } from './util.js';
import {
  state, on, emit, checkpoint, undo, redo, select, deleteSelected, splitAtTime, addCaption, addMediaBatch,
  copySelected, pasteAt, duplicateSelected, trimToTime,
} from './store.js';
import { engine } from './engine.js';
import { EFFECT_BY_ID } from './effects.js';
import { genThumb, GEN_NAMES } from './sceneGen.js';
import { applyTransition, TRANSITIONS } from './transitions.js';
import { pickFiles, addFiles, setTab } from './actions.js';

const MIN_ZOOM = 4, MAX_ZOOM = 320;
const TRANSITION_MIME = 'application/x-clipforge-transition';
const LANE_DEFS = {
  caption: { id: 'caption', icon: 'captions', h: 38 },
  text: { id: 'text', icon: 'text', h: 38 },
  overlay: { id: 'overlay', icon: 'overlay', h: 38 },
  fx: { id: 'fx', icon: 'effects', h: 34 },
  video: { id: 'video', icon: 'film', h: 58, mute: true },
  audio: { id: 'audio', icon: 'audio', h: 46, mute: true },
};

let scroll, inner, gutter, playhead, magnetBtn, zoomInput;

const zoomToSlider = (z) => (Math.log(z / MIN_ZOOM) / Math.log(MAX_ZOOM / MIN_ZOOM)) * 100;
const sliderToZoom = (v) => MIN_ZOOM * Math.pow(MAX_ZOOM / MIN_ZOOM, v / 100);

// Greedy interval-row packing (like CapCut's overlay track): items that overlap in time are given
// different rows, so a long background sticker and a short 3-second one never visually collide.
function assignRows(items) {
  const rowEnds = [];
  const map = new Map();
  for (const it of [...items].sort((a, b) => a.start - b.start)) {
    let row = rowEnds.findIndex((end) => end <= it.start + 1e-6);
    if (row === -1) { row = rowEnds.length; rowEnds.push(-Infinity); }
    rowEnds[row] = it.end;
    map.set(it.id, row);
  }
  return { rows: map, rowCount: Math.max(1, rowEnds.length) };
}

function lanes() {
  const list = [];
  const ov = state.project.overlays || [];
  const fxItems = ov.filter((c) => c.kind === 'effect');
  const ovItems = ov.filter((c) => c.kind !== 'effect');
  if (fxItems.length) { const { rows, rowCount } = assignRows(fxItems); list.push({ ...LANE_DEFS.fx, h: rowCount * LANE_DEFS.fx.h, rows, rowCount, rowH: LANE_DEFS.fx.h }); }
  if (ovItems.length) { const { rows, rowCount } = assignRows(ovItems); list.push({ ...LANE_DEFS.overlay, h: rowCount * LANE_DEFS.overlay.h, rows, rowCount, rowH: LANE_DEFS.overlay.h }); }
  if (state.project.captions.some((c) => c.kind === 'caption')) list.push(LANE_DEFS.caption);
  if (state.project.captions.some((c) => c.kind === 'text')) list.push(LANE_DEFS.text);
  list.push(LANE_DEFS.video, LANE_DEFS.audio);
  return list;
}

const tb = (ic, title, fn, extra = '') => h('button', { class: 'tb ' + extra, title, onclick: fn }, icon(ic, 16));

export function mountTimeline(root) {
  magnetBtn = tb('magnet', 'Snap to clips and playhead', () => { state.magnet = !state.magnet; magnetBtn.classList.toggle('on', state.magnet); }, 'on');
  zoomInput = h('input', {
    type: 'range', min: 0, max: 100, step: 0.5, value: zoomToSlider(state.zoom),
    oninput: (e) => setZoom(sliderToZoom(parseFloat(e.target.value)), false),
  });
  const need = (ok, msg) => { if (!ok) toast(msg); };

  const toolbar = h('div', { class: 'tl-toolbar' },
    tb('undo', 'Undo (Ctrl+Z)', undo), tb('redo', 'Redo (Ctrl+Y)', redo), h('span', { class: 'sep' }),
    tb('copy', 'Copy (Ctrl+C)', () => need(copySelected(), 'Select a clip or caption first.')),
    tb('paste', 'Paste at playhead (Ctrl+V)', () => need(pasteAt(engine.time), 'Copy something first.')),
    h('span', { class: 'sep' }),
    tb('scissors', 'Split at playhead (S)', () => need(splitAtTime(engine.time), 'Put the playhead over a clip or caption to split it.')),
    tb('trimL', 'Trim start to playhead', () => need(trimToTime('start', engine.time), 'Put the playhead inside the clip you want to trim.')),
    tb('trimR', 'Trim end to playhead', () => need(trimToTime('end', engine.time), 'Put the playhead inside the clip you want to trim.')),
    tb('copy', 'Duplicate (Ctrl+D)', () => need(duplicateSelected(), 'Select a clip or caption first.')),
    tb('trash', 'Delete (Del)', () => need(deleteSelected(), 'Select a clip or caption first.')),
    h('span', { class: 'sep' }),
    magnetBtn,
    h('span', { class: 'sep' }),
    tb('fit', 'Fit the whole project in view', fit),
    tb('zoomOut', 'Zoom out', () => setZoom(state.zoom / 1.3)),
    zoomInput,
    tb('zoomIn', 'Zoom in', () => setZoom(state.zoom * 1.3)),
    h('div', { class: 'spacer' }),
    h('button', { class: 'btn sm', onclick: () => setTab('overlay') }, icon('plus', 13), 'Overlay'),
    h('button', { class: 'btn sm', onclick: () => addCaption(engine.time, 'text', 'Your text here', 3) }, icon('plus', 13), 'Text'),
    h('button', { class: 'btn sm', onclick: () => pickFiles('audio/*', (f) => addFiles(f, { forceAdd: true, track: 'audio' })) }, icon('plus', 13), 'Audio'));

  gutter = h('div', { class: 'tl-gutter' });
  inner = h('div', { class: 'tl-inner' });
  scroll = h('div', { class: 'tl-scroll' }, inner);
  playhead = h('div', { class: 'playhead' });
  root.replaceChildren(toolbar, h('div', { class: 'tl-body' }, gutter, scroll));

  scroll.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(state.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });

  render();
  on(['project', 'tl', 'selection', 'media', 'zoom'], render);
  new ResizeObserver(() => render()).observe(scroll);
  engine.onFrame(frame);
}

function setZoom(z, syncSlider = true) {
  state.zoom = clamp(z, MIN_ZOOM, MAX_ZOOM);
  if (syncSlider) zoomInput.value = zoomToSlider(state.zoom);
  emit('zoom');
}

function fit() {
  const dur = Math.max(engine.duration, 1);
  setZoom((scroll.clientWidth - 60) / (dur + 1));
  scroll.scrollLeft = 0;
}

const pps = () => state.zoom;

// ---------- rendering ----------
function render() {
  const dur = Math.max(engine.duration, 10);
  const width = Math.max(scroll.clientWidth, (dur + 12) * pps());
  inner.style.width = width + 'px';
  const ls = lanes();
  gutter.replaceChildren(...ls.map(gutterCell));
  const kids = [buildRuler(width)];
  for (const lane of ls) kids.push(buildLane(lane));
  kids.push(playhead);
  inner.replaceChildren(...kids);
  frame();
}

function gutterCell(l) {
  const cell = h('div', { class: 'gcell ' + l.id, style: { height: l.h + 'px' } }, icon(l.icon, l.id === 'video' ? 15 : 16));
  if (l.mute) {
    const muted = state.project.mute && state.project.mute[l.id];
    const b = h('button', {
      class: 'gmute' + (muted ? ' on' : ''), title: muted ? 'Unmute track' : 'Mute track',
      onclick: () => {
        checkpoint();
        state.project.mute = { video: false, audio: false, ...state.project.mute };
        state.project.mute[l.id] = !state.project.mute[l.id];
        emit('project');
      },
    }, icon('volume', 12));
    cell.appendChild(b);
  }
  return cell;
}

function buildRuler(width) {
  const z = pps();
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const major = steps.find((s) => s * z >= 80) || 600;
  const minor = major / 5;
  const ruler = h('div', { class: 'tl-ruler' });
  for (let t = 0; t * z < width; t += minor) {
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ruler.appendChild(h('div', { class: 'tick' + (isMajor ? '' : ' minor'), style: { left: t * z + 'px' } }, isMajor ? fmtTick(t) : ''));
  }
  ruler.addEventListener('pointerdown', (e) => scrub(e));
  return ruler;
}

function dropTime(e) {
  return Math.max(0, (e.clientX - inner.getBoundingClientRect().left) / pps());
}

function buildLane(lane) {
  const el = h('div', { class: 'lane ' + lane.id, 'data-lane': lane.id, style: { height: lane.h + 'px' } });
  el.addEventListener('pointerdown', (e) => {
    if (e.target !== el) return;
    select(null);
    scrub(e);
  });
  // drop media from the library
  const MIME = 'application/x-clipforge-media';
  el.addEventListener('dragover', (e) => {
    if (![...e.dataTransfer.types].includes(MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    el.classList.add('drop');
  });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', (e) => {
    el.classList.remove('drop');
    const raw = e.dataTransfer.getData(MIME);
    if (!raw) return;
    e.preventDefault();
    e.stopPropagation();
    const ids = JSON.parse(raw);
    let t = dropTime(e);
    if (state.magnet) { for (const c of state.project.clips) { const en = c.start + c.duration; if (Math.abs(en - t) < 8 / pps()) t = en; if (Math.abs(c.start - t) < 8 / pps()) t = c.start; } }
    addMediaBatch(ids, t);
    engine.seek(t);
  });

  const p = state.project;
  if (lane.id === 'caption' || lane.id === 'text') {
    for (const it of p.captions) if (it.kind === lane.id) el.appendChild(clipEl(it, lane, 'caption'));
  } else if (lane.id === 'overlay' || lane.id === 'fx') {
    for (const it of p.overlays || []) if ((it.kind === 'effect') === (lane.id === 'fx')) el.appendChild(clipEl(it, lane, 'overlay'));
  } else {
    const mine = p.clips.filter((c) => c.track === lane.id);
    for (const c of mine) el.appendChild(clipEl(c, lane, 'clip'));
    if (lane.id === 'video') {
      // transition handles where two clips touch
      for (const a of mine) {
        const end = a.start + a.duration;
        if (mine.some((b) => b !== a && Math.abs(b.start - end) < 0.06)) {
          const nxt = mine.find((b) => b !== a && Math.abs(b.start - end) < 0.06);
          const cur = nxt && nxt.transition && nxt.transition.type && nxt.transition.type !== 'none' ? nxt.transition.type : '';
          const jb = h('button', {
            class: 'tjoin' + (cur ? ' has' : ''), title: cur ? 'Transition: ' + cur + ' (drop another here to replace)' : 'Transition: drop one here, or open the Transition tab', style: { left: end * pps() - 9 + 'px' },
            onpointerdown: (e) => e.stopPropagation(), onclick: () => { select({ type: 'clip', id: nxt.id }); setTab('transition'); },
          }, icon('transition', 11));
          jb.dataset.next = nxt.id;
          jb.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes(TRANSITION_MIME)) { e.preventDefault(); jb.classList.add('drop'); } });
          jb.addEventListener('dragleave', () => jb.classList.remove('drop'));
          jb.addEventListener('drop', (e) => {
            jb.classList.remove('drop');
            const type = e.dataTransfer.getData(TRANSITION_MIME);
            if (!type) return;
            e.preventDefault(); e.stopPropagation();
            applyTransition(nxt.id, type);
          });
          el.appendChild(jb);
        }
      }
    }
  }
  return el;
}

function waveSvg(media, inPoint, dur, wpx) {
  const pk = media && media.peaks;
  if (!pk || !media.duration) return null;
  const per = pk.length / media.duration;
  const i0 = Math.max(0, Math.floor(inPoint * per));
  const i1 = Math.min(pk.length, Math.ceil((inPoint + dur) * per));
  const n = i1 - i0;
  if (n <= 0) return null;
  const bars = Math.max(8, Math.min(n, Math.floor(wpx / 3)));
  let d = '';
  for (let b = 0; b < bars; b++) {
    const a = i0 + Math.floor((b * n) / bars), z = i0 + Math.max(Math.floor(((b + 1) * n) / bars), Math.floor((b * n) / bars) + 1);
    let m = 0;
    for (let i = a; i < z && i < pk.length; i++) m = Math.max(m, pk[i]);
    const hh = 3 + m * 36;
    d += `M${b + 0.5} ${54 - hh}V${54 + hh}`;
  }
  return `<svg viewBox="0 0 ${bars} 100" preserveAspectRatio="none"><path d="${d}" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke" fill="none"/></svg>`;
}

function clipEl(item, lane, type) {
  const isCap = type !== 'clip';
  const start = item.start;
  const dur = isCap ? item.end - item.start : item.duration;
  const wpx = Math.max(6, dur * pps());
  const selected = state.selection && state.selection.id === item.id;
  let label = '';
  const attrs = { class: `clip ${lane.id}${selected ? ' sel' : ''}`, style: { left: start * pps() + 'px', width: wpx + 'px' }, 'data-id': item.id };
  const kids = [];
  if (type === 'overlay') {
    label = item.kind === 'image' ? ((state.media[item.mediaId] || {}).name || 'Picture') : item.kind === 'sticker' ? item.sticker : item.kind === 'emoji' ? item.emoji + ' emoji' : item.kind === 'reactive' ? 'Audio reactive · ' + item.shape : (EFFECT_BY_ID[item.effect] || {}).name || 'Effect';
    if (item.kind === 'image') { const m = state.media[item.mediaId]; if (m && m.thumb) attrs.style.backgroundImage = `url(${m.thumb})`; }
    if (lane.rows) {
      const row = lane.rows.get(item.id) || 0;
      attrs.style.top = row * lane.rowH + 5 + 'px';
      attrs.style.bottom = 'auto';
      attrs.style.height = lane.rowH - 10 + 'px';
    }
  } else if (isCap) label = item.text;
  else {
    const m = state.media[item.mediaId];
    label = item.board ? '🎬 ' + (item.board.heading || (item.board.beats[0] && item.board.beats[0].phrase) || 'Board') : m ? m.name : 'missing media';
    if (item.board) attrs.class += ' board';
    if (item.vgen) { label = '🌄 ' + (GEN_NAMES[item.vgen.theme] || 'Scene') + (item.scene ? ' · ' + item.scene : ''); attrs.style.backgroundImage = `url(${genThumb(item.vgen)})`; }
    if (lane.id === 'video' && m && m.thumb) attrs.style.backgroundImage = `url(${m.thumb})`;
    if (lane.id === 'audio' && m) {
      const svg = waveSvg(m, item.inPoint, item.duration, wpx);
      if (svg) kids.push(h('span', { html: svg }));
    }
  }
  const el = h('div', attrs, ...kids, h('div', { class: 'lab' }, label), h('div', { class: 'handle l' }), h('div', { class: 'handle r' }));
  el.addEventListener('pointerdown', (e) => beginDrag(e, item, type, el));
  return el;
}

function frame() {
  if (!playhead) return;
  const x = engine.time * pps();
  playhead.style.transform = `translateX(${x}px)`;
  if (engine.playing) {
    const l = scroll.scrollLeft, w = scroll.clientWidth;
    if (x > l + w - 50 || x < l) scroll.scrollLeft = Math.max(0, x - 60);
  }
}

// ---------- scrubbing ----------
function scrub(e) {
  e.preventDefault();
  const set = (ev) => engine.seek(Math.max(0, (ev.clientX - inner.getBoundingClientRect().left) / pps()));
  set(e);
  const up = () => { window.removeEventListener('pointermove', set); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', set);
  window.addEventListener('pointerup', up);
}

// ---------- drag / trim ----------
function snapPoints(excludeId) {
  const pts = [0, engine.time];
  for (const c of state.project.clips) if (c.id !== excludeId) pts.push(c.start, c.start + c.duration);
  for (const c of state.project.captions) if (c.id !== excludeId) pts.push(c.start, c.end);
  for (const c of state.project.overlays || []) if (c.id !== excludeId) pts.push(c.start, c.end);
  return pts;
}

function beginDrag(e, item, type) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const isCap = type !== 'clip';
  select({ type, id: item.id });
  const mode = e.target.classList.contains('handle') ? (e.target.classList.contains('l') ? 'l' : 'r') : 'move';
  const startX = e.clientX;
  const orig = JSON.parse(JSON.stringify(item));
  const media = !isCap ? state.media[item.mediaId] : null;
  const maxSrc = !isCap && media && media.kind !== 'image' ? media.duration : Infinity;
  const pts = snapPoints(item.id);
  const thr = 8 / pps();
  const snap = (v) => {
    if (!state.magnet) return v;
    let best = v, bd = thr;
    for (const p of pts) { const d = Math.abs(p - v); if (d < bd) { bd = d; best = p; } }
    return best;
  };
  let moved = false;

  const apply = (dt) => {
    if (isCap) {
      const len = orig.end - orig.start;
      if (mode === 'move') {
        let ns = Math.max(0, orig.start + dt);
        const s1 = snap(ns);
        if (s1 !== ns) ns = s1; else { const s2 = snap(ns + len); if (s2 !== ns + len) ns = s2 - len; }
        ns = Math.max(0, ns);
        const d = ns - orig.start;
        item.start = ns; item.end = orig.end + d;
        if (item.words) item.words.forEach((w, i) => { w.start = orig.words[i].start + d; w.end = orig.words[i].end + d; });
      } else if (mode === 'l') {
        item.start = clamp(snap(orig.start + dt), 0, orig.end - 0.15);
      } else {
        item.end = Math.max(orig.start + 0.15, snap(orig.end + dt));
      }
    } else if (mode === 'move') {
      let ns = Math.max(0, orig.start + dt);
      const s1 = snap(ns);
      if (s1 !== ns) ns = s1; else { const s2 = snap(ns + orig.duration); if (s2 !== ns + orig.duration) ns = s2 - orig.duration; }
      item.start = Math.max(0, ns);
    } else if (mode === 'l') {
      let d = snap(orig.start + dt) - orig.start;
      d = clamp(d, Math.max(-orig.inPoint, -orig.start), orig.duration - 0.15);
      item.start = orig.start + d; item.inPoint = orig.inPoint + d; item.duration = orig.duration - d;
    } else {
      const end = snap(orig.start + orig.duration + dt);
      item.duration = clamp(end - orig.start, 0.15, maxSrc - orig.inPoint);
    }
  };

  const mv = (ev) => {
    const dx = ev.clientX - startX;
    if (!moved) {
      if (Math.abs(dx) < 3) return;
      moved = true;
      checkpoint();
    }
    apply(dx / pps());
    emit('tl');
  };
  const up = () => {
    window.removeEventListener('pointermove', mv);
    window.removeEventListener('pointerup', up);
    if (moved) emit('project');
  };
  window.addEventListener('pointermove', mv);
  window.addEventListener('pointerup', up);
}


