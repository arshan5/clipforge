// Central app state, change events, undo/redo history and timeline editing helpers.
import { uid } from './util.js';
import { TEMPLATES, DEFAULT_TEMPLATE } from './templates.js';

export const RATIOS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:3': [4, 3], '3:4': [3, 4] };
export const FPS_OPTIONS = [24, 25, 30, 50, 60];

export const DEFAULT_STYLE = {
  fontFamily: 'Montserrat', fontSize: 64, bold: true, italic: false, caseMode: 'none',
  color: '#ffffff', activeText: '#ffffff', strokeColor: '#000000', strokeW: 0,
  boxMode: true, boxActive: '#3b82f6', boxIdle: '#000000', boxDone: '#000000', boxOpacity: 0.35,
  shadowColor: '#000000', shadowBlur: 10, bg: '#000000', bgOpacity: 0,
  posY: 78, posX: 50, wordHighlight: true, pop: true,
  // v3 template features
  oneWord: false, single: false, maxW: 0.88, frame: '', frameW: 6, glitch: false, spacing: 0, idleAlpha: 1, gradTo: '',
  tpl: '',
};

// name -> style overrides (built from the template library, used by the inspector's preset menu too)
export const STYLE_PRESETS = Object.fromEntries(TEMPLATES.map((x) => [x.name, x.style]));

export const FONTS = ['Montserrat', 'Inter', 'Poppins', 'Anton', 'Bebas Neue', 'Bangers', 'Permanent Marker', 'Playfair Display', 'Arial', 'Impact', 'Georgia', 'Verdana', 'Courier New'];

export function templateStyle(name, posY) {
  return { ...DEFAULT_STYLE, ...(STYLE_PRESETS[name] || {}), tpl: name, ...(posY != null ? { posY } : {}) };
}

export function newProject() {
  return {
    name: 'Untitled project', ratio: '16:9', fps: 30, clips: [], captions: [], overlays: [],
    style: templateStyle(DEFAULT_TEMPLATE), filter: 'none', bg: '#111827', mute: { video: false, audio: false },
  };
}

export const state = {
  project: newProject(),
  media: {}, // id -> {id,name,kind,url,blob,duration,width,height,thumb,peaks}
  selection: null, // {type:'clip'|'caption', id}
  mediaSel: new Set(), // selected cards in the media library
  tab: 'media',
  zoom: 40, // px per second
  magnet: true,
  grid: false,
  theme: 'light',
  scenes: { media: 'footage', count: 0, transitions: 'dissolve', filter: 'none', motion: 'random', amount: 0.18, captions: true, fast: false, cloudKeywords: true, busy: false, status: '', plan: [] },
  cin: {
    mode: 'explainer', style: 'whiteboard', look: 'designed', footage: 'graphics', captions: 'none', explain: 'sentence',
    retranscribe: false, replace: true, busy: false, status: '', plan: [], custom: null,
  },
  cap: {
    language: 'auto', model: 'Xenova/whisper-base', wordsPerLine: 4,
    gpu: false, auto: true, cloud: false, busy: false, status: '', progress: 0,
  },
};

// ---------- events ----------
const subs = new Set();
export function on(topics, fn) {
  const o = { topics: new Set([].concat(topics)), fn };
  subs.add(o);
  return () => subs.delete(o);
}
export function emit(topic, source) {
  for (const s of [...subs]) if (s.topics.has(topic)) s.fn(topic, source);
}
export function emitAll() {
  for (const t of ['project', 'style', 'selection', 'media', 'ui']) emit(t);
}

// ---------- history ----------
const past = [];
const future = [];
let lastKey = null;
let lastTime = 0;
export function checkpoint(key = '') {
  const now = performance.now();
  if (key && key === lastKey && now - lastTime < 1200) { lastTime = now; return; }
  lastKey = key; lastTime = now;
  past.push(JSON.stringify(state.project));
  if (past.length > 120) past.shift();
  future.length = 0;
}
function restore(json) {
  state.project = JSON.parse(json);
  if (!state.project.overlays) state.project.overlays = [];
  if (state.selection && !getSelected()) state.selection = null;
  emitAll();
}
export function undo() {
  if (!past.length) return;
  future.push(JSON.stringify(state.project));
  restore(past.pop());
}
export function redo() {
  if (!future.length) return;
  past.push(JSON.stringify(state.project));
  restore(future.pop());
}
export function resetHistory() { past.length = 0; future.length = 0; lastKey = null; }

// ---------- mutation ----------
// history: false = no undo entry, true = always, string = merge entries sharing that key
export function mutate(fn, { topic = 'project', source, history = true } = {}) {
  if (history !== false) checkpoint(history === true ? '' : history);
  fn(state.project);
  emit(topic, source);
}

export function setStyle(key, value) {
  mutate((p) => { p.style[key] = value; }, { topic: 'style', source: 'inspector', history: 'style:' + key });
}
export function applyPreset(name) {
  const pre = STYLE_PRESETS[name];
  if (!pre) return;
  mutate((p) => { const { posX, posY } = p.style; p.style = { ...templateStyle(name, posY), posX: posX == null ? 50 : posX }; }, { topic: 'style' });
}

// ---------- helpers ----------
export function projectDuration() {
  const p = state.project;
  let d = 0;
  for (const c of p.clips) d = Math.max(d, c.start + c.duration);
  for (const c of p.captions) d = Math.max(d, c.end);
  for (const c of p.overlays || []) d = Math.max(d, c.end);
  return d;
}
export function getClip(id) { return state.project.clips.find((c) => c.id === id); }
export function getCaption(id) { return state.project.captions.find((c) => c.id === id); }
export function getOverlay(id) { return (state.project.overlays || []).find((c) => c.id === id); }
export function getSelected() {
  const s = state.selection;
  if (!s) return null;
  return s.type === 'clip' ? getClip(s.id) || null : s.type === 'overlay' ? getOverlay(s.id) || null : getCaption(s.id) || null;
}
export function select(sel) {
  const same = state.selection && sel && state.selection.id === sel.id;
  if (same) return;
  state.selection = sel;
  emit('selection');
}
export function activeClip(track, t) {
  let best = null;
  for (const c of state.project.clips) {
    if (c.track !== track) continue;
    if (t >= c.start && t < c.start + c.duration && (!best || c.start >= best.start)) best = c;
  }
  return best;
}

function makeClip(m, track, start) {
  return {
    id: uid(), mediaId: m.id, track, start, inPoint: 0,
    duration: m.kind === 'image' ? 5 : Math.max(0.1, m.duration || 5),
    volume: 1, fit: 'cover',
  };
}

export function ratioFor(w, h) {
  const ar = w / h;
  return ar < 0.7 ? '9:16' : ar < 0.9 ? '3:4' : ar < 1.15 ? '1:1' : ar < 1.5 ? '4:3' : '16:9';
}

// Add one or many library items. `at` = timeline time to start at (default: end of that track).
export function addMediaBatch(ids, at, forceTrack) {
  const p = state.project;
  const list = ids.map((id) => state.media[id]).filter(Boolean);
  if (!list.length) return [];
  checkpoint();
  const isFirst = p.clips.length === 0;
  const made = [];
  const cursor = {};
  for (const m of list) {
    const track = forceTrack || (m.kind === 'audio' ? 'audio' : 'video');
    if (cursor[track] == null) {
      cursor[track] = at != null ? at : p.clips.filter((c) => c.track === track).reduce((a, c) => Math.max(a, c.start + c.duration), 0);
    }
    const clip = makeClip(m, track, cursor[track]);
    cursor[track] += clip.duration;
    p.clips.push(clip);
    made.push(clip);
  }
  const first = list.find((m) => m.width && m.height);
  if (isFirst && first) p.ratio = ratioFor(first.width, first.height);
  state.selection = { type: 'clip', id: made[made.length - 1].id };
  emit('project'); emit('selection');
  return made;
}

export function addMediaToTimeline(mediaId, track, at) {
  return addMediaBatch([mediaId], at, track)[0] || null;
}

// ---------- clipboard / duplicate / trim to playhead ----------
let clipboard = null;
const clone = (o) => JSON.parse(JSON.stringify(o));

export function copySelected() {
  const it = getSelected();
  if (!it) return false;
  clipboard = { type: state.selection.type, item: clone(it) };
  return true;
}

function placeCopy(type, src, start) {
  const p = state.project;
  const c = clone(src);
  c.id = uid();
  if (type === 'clip') { c.start = start; p.clips.push(c); }
  else if (type === 'overlay') { const d = start - src.start; c.start = start; c.end = src.end + d; p.overlays.push(c); }
  else {
    const d = start - src.start;
    c.start = start; c.end = src.end + d;
    if (c.words) c.words.forEach((w) => { w.start += d; w.end += d; });
    p.captions.push(c);
  }
  state.selection = { type, id: c.id };
  return c;
}

export function pasteAt(t) {
  if (!clipboard) return false;
  checkpoint();
  placeCopy(clipboard.type, clipboard.item, t);
  emit('project'); emit('selection');
  return true;
}

export function duplicateSelected() {
  const it = getSelected();
  if (!it) return false;
  const type = state.selection.type;
  checkpoint();
  const end = type === 'clip' ? it.start + it.duration : it.end;
  placeCopy(type, it, end);
  emit('project'); emit('selection');
  return true;
}

// side: 'start' removes everything before t, 'end' removes everything after t
export function trimToTime(side, t) {
  const sel = getSelected();
  const targets = sel ? [[state.selection.type, sel]] : [
    ...state.project.clips.map((c) => ['clip', c]),
    ...state.project.captions.map((c) => ['caption', c]),
    ...state.project.overlays.map((c) => ['overlay', c]),
  ];
  checkpoint();
  let n = 0;
  for (const [type, it] of targets) {
    const s = it.start, e = type === 'clip' ? it.start + it.duration : it.end;
    if (t <= s + 0.05 || t >= e - 0.05) continue;
    if (type === 'clip') {
      if (side === 'start') { const d = t - s; it.start = t; it.inPoint += d; it.duration -= d; }
      else it.duration = t - s;
    } else if (side === 'start') it.start = t;
    else it.end = t;
    n++;
  }
  if (!n) { past.pop(); return false; }
  emit('project');
  return true;
}

export function addCaption(start, kind = 'caption', text = 'New caption', dur = 2.5) {
  checkpoint();
  const it = {
    id: uid(), kind, start, end: start + dur, text, words: [],
  };
  if (kind === 'caption') setWordsFromText(it);
  state.project.captions.push(it);
  state.selection = { type: 'caption', id: it.id };
  emit('project'); emit('selection');
  return it;
}

export function setWordsFromText(it) {
  const toks = String(it.text).trim().split(/\s+/).filter(Boolean);
  const old = it.words || [];
  if (toks.length === old.length && toks.length) {
    toks.forEach((t, i) => { old[i].text = t; });
  } else {
    const dur = it.end - it.start;
    it.words = toks.map((t, i) => ({
      text: t, start: it.start + (dur * i) / toks.length, end: it.start + (dur * (i + 1)) / toks.length,
    }));
  }
}

export function deleteSelected() {
  const s = state.selection;
  if (!s) return false;
  checkpoint();
  const p = state.project;
  if (s.type === 'clip') p.clips = p.clips.filter((c) => c.id !== s.id);
  else if (s.type === 'overlay') p.overlays = p.overlays.filter((c) => c.id !== s.id);
  else p.captions = p.captions.filter((c) => c.id !== s.id);
  state.selection = null;
  emit('project'); emit('selection');
  return true;
}

function splitOne(type, item, t) {
  const p = state.project;
  if (type === 'clip') {
    if (t <= item.start + 0.05 || t >= item.start + item.duration - 0.05) return null;
    const d = t - item.start;
    const b = { ...item, id: uid(), start: t, inPoint: item.inPoint + d, duration: item.duration - d };
    item.duration = d;
    p.clips.push(b);
    return b;
  }
  if (type === 'overlay') {
    if (t <= item.start + 0.05 || t >= item.end - 0.05) return null;
    const o = { ...JSON.parse(JSON.stringify(item)), id: uid(), start: t };
    item.end = t;
    p.overlays.push(o);
    return o;
  }
  if (t <= item.start + 0.05 || t >= item.end - 0.05) return null;
  const b = JSON.parse(JSON.stringify(item));
  b.id = uid(); b.start = t;
  if (item.words && item.words.length) {
    const wa = item.words.filter((w) => w.start < t);
    const wb = item.words.filter((w) => w.start >= t);
    if (!wa.length || !wb.length) return null;
    item.words = wa; b.words = wb;
    item.text = wa.map((w) => w.text).join(' ');
    b.text = wb.map((w) => w.text).join(' ');
  }
  item.end = t;
  p.captions.push(b);
  return b;
}

export function splitAtTime(t) {
  const p = state.project;
  const targets = [];
  const sel = getSelected();
  if (sel) targets.push([state.selection.type, sel]);
  else {
    for (const c of p.clips) targets.push(['clip', c]);
    for (const c of p.captions) targets.push(['caption', c]);
    for (const c of p.overlays) targets.push(['overlay', c]);
  }
  checkpoint();
  let n = 0;
  for (const [type, it] of targets.slice()) if (splitOne(type, it, t)) n++;
  if (!n) { past.pop(); return false; }
  emit('project');
  return true;
}

export function newProjectState() {
  state.project = newProject();
  state.media = {};
  state.selection = null;
  resetHistory();
  emitAll();
}

export function reset(proj) {
  state.project = proj;
  state.selection = null;
  resetHistory();
  emitAll();
}

export function srtText() {
  const caps = state.project.captions.filter((c) => c.kind === 'caption').sort((a, b) => a.start - b.start);
  return caps;
}


// ---------- overlays: pictures, stickers, emoji, audio-reactive shapes and effects ----------
// item: { id, kind: 'image'|'sticker'|'emoji'|'reactive'|'effect', start, end, x, y (centre, % of the frame), size (fraction of frame width), rot (deg), opacity, ...kind data }
export function addOverlay(data, at, dur = 4) {
  const p = state.project;
  if (!p.overlays) p.overlays = [];
  checkpoint();
  const start = at != null ? at : 0;
  const o = {
    id: uid(), start, end: start + dur, x: 50, y: 50, size: 0.25, rot: 0, opacity: 1, ...data,
  };
  p.overlays.push(o);
  state.selection = { type: 'overlay', id: o.id };
  emit('project'); emit('selection');
  return o;
}
