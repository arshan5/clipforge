// Right panel. Default = Project (settings / stats / shortcuts).
// Clip selected = clip properties above it. Captions / Text tab or a caption selected = caption style.
import { h, fmtTime } from './util.js';
import {
  state, on, mutate, getSelected, setStyle as globalSetStyle, applyPreset, setWordsFromText, STYLE_PRESETS, FONTS, emit,
  RATIOS, FPS_OPTIONS,
} from './store.js';
import { engine } from './engine.js';
import { EFFECT_BY_ID } from './effects.js';
import { GEN_NAMES } from './sceneGen.js';
import { field, slider, color, select, seg, toggle } from './ui.js';

let root;

export function mountInspector(el) {
  root = el;
  render();
  on(['selection', 'style', 'project', 'media', 'tab', 'meta'], (t, src) => {
    if (src === 'inspector' || src === 'cap-list' || src === 'preview') return;
    if (root.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;
    render();
  });
}

function patch(fn, history) {
  mutate(fn, { topic: 'project', source: 'inspector', history: history || true });
}

const card = (title, ...kids) => h('div', { class: 'card' }, h('div', { class: 'card-title' }, title), ...kids);

// ---------- project ----------
function settingsCard() {
  const p = state.project;
  const pills = h('div', { class: 'pills' }, Object.keys(RATIOS).map((r) =>
    h('button', {
      class: 'rpill' + (p.ratio === r ? ' on' : ''),
      onclick: (e) => {
        pills.querySelectorAll('.rpill').forEach((b) => b.classList.remove('on'));
        e.currentTarget.classList.add('on');
        mutate((pr) => { pr.ratio = r; }, { topic: 'project', source: 'inspector' });
      },
    }, r)));
  return card('Settings',
    field('Name', h('input', {
      type: 'text', value: p.name, spellcheck: 'false',
      oninput: (e) => mutate((pr) => { pr.name = e.target.value; }, { topic: 'project', source: 'inspector', history: false }),
    })),
    field('Ratio', pills),
    field('FPS', select(FPS_OPTIONS.map((f) => [String(f), String(f)]), String(p.fps || 30),
      (v) => mutate((pr) => { pr.fps = parseInt(v, 10); }, { topic: 'project', source: 'inspector' }))));
}

function statsCard() {
  const p = state.project;
  const tracks = new Set(p.clips.map((c) => c.track));
  if (p.captions.some((c) => c.kind === 'caption')) tracks.add('caption');
  if (p.captions.some((c) => c.kind === 'text')) tracks.add('text');
  const tile = (label, value) => h('div', { class: 'stat' }, h('div', { class: 'k' }, label), h('div', { class: 'v' }, value));
  return card('Stats', h('div', { class: 'stats' },
    tile('Duration', fmtTime(engine.duration)),
    tile('Clips', String(p.clips.length)),
    tile('Tracks', String(tracks.size)),
    tile('Media', String(Object.keys(state.media).length))));
}

function shortcutsCard() {
  const rows = [
    ['Space', 'Play / Pause'], ['K', 'Pause'], ['L', 'Play'], ['J', 'Rewind 1s (Shift 5s)'],
    ['S', 'Split at playhead'], ['Q', 'Trim start to playhead'], ['W', 'Trim end to playhead'],
    ['← →', 'Step 1 frame (Shift 1s)'], ['Home / End', 'Go to start / end'],
    ['Del', 'Delete selection'], ['Esc', 'Deselect'], ['M', 'Mute audio track'],
    ['Ctrl+Z / Y', 'Undo / Redo'], ['Ctrl+C / V', 'Copy / Paste'], ['Ctrl+D', 'Duplicate'], ['Ctrl+E', 'Export'],
    ['+ / −', 'Zoom timeline'],
  ];
  return card('Shortcuts', h('div', { class: 'keys' }, rows.map(([k, d]) => h('div', { class: 'keyrow' }, h('kbd', {}, k), h('span', {}, d)))));
}

// ---------- clip / caption ----------
function clipCard(clip) {
  const media = state.media[clip.mediaId];
  const vis = clip.track === 'video';
  return card(vis ? 'Video clip' : 'Audio clip',
    h('div', { class: 'note', style: { marginTop: 0 } }, clip.board ? `Cinematic board · ${clip.board.st.name} · ${clip.board.beats.length} beat(s)` : clip.vgen ? `Generated scene · ${GEN_NAMES[clip.vgen.theme] || clip.vgen.theme} · ${clip.vgen.tod}` : media ? media.name : ''),
    clip.board || clip.vgen ? null : field('Volume', slider({
      min: 0, max: 1.5, step: 0.05, value: clip.volume ?? 1, fmt: (v) => Math.round(v * 100) + '%',
      onInput: (v) => patch(() => { clip.volume = v; }, 'vol:' + clip.id),
    })),
    clip.board || clip.vgen ? null : field('Speed', slider({
      min: 0.25, max: 4, step: 0.25, value: clip.speed ?? 1, fmt: (v) => v + 'x',
      onInput: (v) => patch(() => { clip.speed = v; }, 'spd:' + clip.id),
    })),
    vis && media && media.kind !== 'audio' && !clip.board && !clip.vgen
      ? field('Fit', seg([['cover', 'Fill'], ['contain', 'Fit']], clip.fit || 'cover', (v) => patch(() => { clip.fit = v; })))
      : null,
    field('Length', h('div', {}, fmtTime(clip.duration) + ' s')));
}

function captionCard(it) {
  const isText = it.kind === 'text';
  const ta = h('textarea', {
    value: it.text, rows: 2,
    oninput: (e) => patch(() => { it.text = e.target.value; if (!isText) setWordsFromText(it); }, 'itext:' + it.id),
  });
  const num = (label, key) => field(label, h('input', {
    type: 'number', step: 0.1, min: 0, value: +it[key].toFixed(2),
    onchange: (e) => {
      const v = parseFloat(e.target.value);
      if (isNaN(v)) return;
      patch(() => { it[key] = Math.max(0, v); if (it.end < it.start + 0.1) it.end = it.start + 0.1; });
      emit('project');
    },
  }));
  return card(isText ? 'Selected text' : 'Selected caption', h('div', { class: 'field col' }, ta), num('Start (s)', 'start'), num('End (s)', 'end'));
}

function overlayCard(o) {
  const isFx = o.kind === 'effect';
  const name = isFx ? (EFFECT_BY_ID[o.effect] || {}).name || 'Effect' : o.kind === 'image' ? (state.media[o.mediaId] || {}).name || 'Picture' : o.kind === 'sticker' ? 'Sticker · ' + o.sticker : o.kind === 'emoji' ? 'Emoji ' + o.emoji : 'Audio reactive · ' + o.shape;
  const sl = (label, key, min, max, step, fmt, scale = 1) => field(label, slider({
    min, max, step, value: (o[key] ?? (key === 'opacity' ? 1 : 0)) * scale, fmt,
    onInput: (v) => patch(() => { o[key] = v / scale; }, 'ov:' + o.id + key),
  }));
  const num = (label, key) => field(label, h('input', {
    type: 'number', step: 0.1, min: 0, value: +o[key].toFixed(2),
    onchange: (e) => {
      const v = parseFloat(e.target.value);
      if (isNaN(v)) return;
      patch(() => { o[key] = Math.max(0, v); if (o.end < o.start + 0.1) o.end = o.start + 0.1; });
      emit('project');
    },
  }));
  return card(isFx ? 'Effect' : 'Overlay',
    h('div', { class: 'note', style: { marginTop: 0 } }, name),
    isFx ? sl('Intensity', 'opacity', 0, 100, 1, (v) => Math.round(v) + '%', 100) : [
      sl('Size', 'size', 3, 200, 1, (v) => Math.round(v) + '%', 100),
      sl('Rotate', 'rot', -180, 180, 1, (v) => Math.round(v) + '°'),
      sl('Opacity', 'opacity', 0, 100, 1, (v) => Math.round(v) + '%', 100),
      sl('X', 'x', 0, 100, 1, (v) => Math.round(v) + '%'),
      sl('Y', 'y', 0, 100, 1, (v) => Math.round(v) + '%'),
      o.kind === 'reactive' ? field('Color', color(o.color || '#ff5a36', (v) => patch(() => { o.color = v; }, 'ovc:' + o.id))) : null,
      o.kind === 'image' || o.kind === 'sticker' ? field('Flip', toggle('Mirror', !!o.flip, (v) => patch(() => { o.flip = v; }))) : null,
      field('Entrance', select([
        ['', o.kind === 'sticker' ? 'Sticker\'s own intro' : 'Pop'], ['pop', 'Pop'], ['zoom', 'Zoom in'], ['slideUp', 'Slide up'], ['slideDown', 'Slide down'],
        ['slideLeft', 'Slide from left'], ['slideRight', 'Slide from right'], ['bounce', 'Bounce'], ['spin', 'Spin in'], ['fade', 'Fade'], ['none', 'None'],
      ], o.anim || '', (v) => patch(() => { if (v) o.anim = v; else delete o.anim; }))),
    ],
    num('Start (s)', 'start'), num('End (s)', 'end'));
}

function styleToggles(st, setStyle) {
  const wrap = h('div', { class: 'seg' });
  const mk = (key, label, title, css) => {
    const b = h('button', {
      class: st[key] ? 'on' : '', title, style: css,
      onclick: () => { const v = !st[key]; b.classList.toggle('on', v); setStyle(key, v); },
    }, label);
    return b;
  };
  wrap.append(mk('bold', 'B', 'Bold', { fontWeight: 800 }), mk('italic', 'I', 'Italic', { fontStyle: 'italic' }));
  return wrap;
}

function styleCards(item) {
  const isText = !!item;
  const st = isText ? { ...state.project.style, ...(item.style || {}) } : state.project.style;
  const setStyle = isText ? (key, value) => patch(() => { item.style = { ...(item.style || {}), [key]: value }; }, 'tstyle:' + item.id + key) : globalSetStyle;
  const c = (label, key) => field(label, color(st[key], (v) => setStyle(key, v)));
  const s = (label, key, min, max, step, fmt) => field(label, slider({ min, max, step, value: st[key], fmt, onInput: (v) => setStyle(key, v) }));
  const presetSel = select(Object.keys(STYLE_PRESETS), '', (v) => applyPreset(v));
  presetSel.insertBefore(h('option', { value: '', selected: true }, 'Choose a preset…'), presetSel.firstChild);
  presetSel.value = '';
  return [
    card(isText ? 'Text style' : 'Caption style',
      isText ? null : field('Preset', presetSel),
      field('Font', select(FONTS, st.fontFamily, (v) => setStyle('fontFamily', v))),
      s('Size', 'fontSize', 24, 160, 1, (v) => v + 'px'),
      c('Color', 'color'), c('Stroke', 'strokeColor'),
      s('Stroke W', 'strokeW', 0, 16, 1, (v) => v + 'px'),
      field('Style', styleToggles(st, setStyle)),
      field('Case', seg([['none', 'Aa'], ['upper', 'AA'], ['lower', 'aa']], st.caseMode, (v) => setStyle('caseMode', v))),
      isText ? null : field('Place', seg([['12', 'Top'], ['50', 'Middle'], ['82', 'Bottom']], String(st.posY), (v) => { setStyle('posY', +v); setStyle('posX', 50); })),
      isText ? null : field('Vertical', slider({ min: 3, max: 97, step: 1, value: st.posY, fmt: (v) => v + '%', onInput: (v) => setStyle('posY', v) })),
      isText ? null : field('Horizontal', slider({ min: 3, max: 97, step: 1, value: st.posX != null ? st.posX : 50, fmt: (v) => v + '%', onInput: (v) => setStyle('posX', v) })),
      isText ? null : field('Stretch', slider({ min: 0.2, max: 1, step: 0.02, value: st.maxW || 0.88, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => setStyle('maxW', v) }))),
    isText ? null : card('Word highlight',
      h('div', { class: 'stack', style: { marginBottom: '12px' } },
        toggle('Highlight the spoken word', st.wordHighlight, (v) => setStyle('wordHighlight', v)),
        toggle('Word boxes', st.boxMode, (v) => setStyle('boxMode', v)),
        toggle('Pop animation', st.pop, (v) => setStyle('pop', v))),
      c('Active text', 'activeText'), c('Box active', 'boxActive'), c('Box idle', 'boxIdle'), c('Box done', 'boxDone'),
      s('Box opacity', 'boxOpacity', 0, 1, 0.05, (v) => Math.round(v * 100) + '%')),
    card('Effects',
      c('Shadow', 'shadowColor'),
      s('Shadow blur', 'shadowBlur', 0, 40, 1, (v) => v + 'px'),
      c('Background', 'bg'),
      s('BG opacity', 'bgOpacity', 0, 1, 0.05, (v) => Math.round(v * 100) + '%')),
  ];
}

function backdropCard() {
  return card('Canvas',
    field('Backdrop', color(state.project.bg, (v) => mutate((p) => { p.bg = v; }, { topic: 'project', source: 'inspector', history: 'bg' }))),
    h('div', { class: 'note', style: { marginBottom: 0 } }, 'The backdrop shows when you only have audio.'));
}

function render() {
  const sel = getSelected();
  const selType = sel && state.selection.type;
  const captionMode = selType === 'caption' || state.tab === 'captions' || state.tab === 'text';
  const parts = [];
  if (captionMode) {
    parts.push(h('div', { class: 'rp-title' }, 'Captions'));
    if (selType === 'caption') parts.push(captionCard(sel));
    parts.push(...styleCards(selType === 'caption' && sel.kind === 'text' ? sel : null).filter(Boolean), backdropCard());
  } else {
    parts.push(h('div', { class: 'rp-title' }, selType === 'overlay' ? (sel.kind === 'effect' ? 'Effect' : 'Overlay') : 'Project'));
    if (selType === 'clip') parts.push(clipCard(sel));
    if (selType === 'overlay') parts.push(overlayCard(sel));
    parts.push(settingsCard(), statsCard(), shortcutsCard());
  }
  root.replaceChildren(...parts);
}


