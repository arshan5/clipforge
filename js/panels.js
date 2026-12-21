// Left tab bar and the tool panels (Media, Audio, Captions, Text, Filters + upcoming tools).
import { h, icon, fmtTime, fmtSrt, download, toast, uid } from './util.js';
import {
  state, on, emit, mutate, checkpoint, select, addMediaBatch, addCaption, setWordsFromText,
  applyPreset, DEFAULT_STYLE,
} from './store.js';
import { CATEGORIES, TEMPLATE_BY_NAME, templatesIn } from './templates.js';
import { drawCaption } from './captionRender.js';
import { engine, FILTERS } from './engine.js';
import { addFiles, pickFiles, runCaptions, setTab } from './actions.js';
import { field, select as selectCtl, slider, toggle, dropdown } from './ui.js';
import { delMedia } from './storage.js';
import { LANG_ITEMS } from './options.js';
import { scenesPanel } from './scenesPanel.js';
import { cinematicPanel, stopCinHover } from './cinematicPanel.js';
import { overlayPanel, stickersPanel, effectsPanel, textPanel, filtersPanel, transitionPanel, stopToolHover } from './toolPanels.js';

// [id, label, icon, colour, panel subtitle]
const TABS = [
  ['media', 'Media', 'media', '#4f6df5', 'drag / band-select'],
  ['audio', 'Audio', 'audio', '#f59e0b', 'voice · music'],
  ['captions', 'Captions', 'captions', '#8b5cf6', 'speech → text'],
  ['scenes', 'AI Scenes', 'scenes', '#14b8a6', 'speech → stock media'],
  ['cinematic', 'Cinematic', 'cinematic', '#64748b', 'voice → documentary'],
  ['overlay', 'Overlay', 'overlay', '#a855f7', 'layers on top'],
  ['text', 'Text', 'text', '#4f46e5', 'titles · labels'],
  ['stickers', 'Stickers', 'stickers', '#eab308', 'emoji · shapes'],
  ['filters', 'Filters', 'filters', '#3b82f6', 'colour look'],
  ['effects', 'Effects', 'effects', '#ef4444', 'motion · glitch'],
  ['transition', 'Transition', 'transition', '#06b6d4', 'between clips'],
];
const COMING = new Set([]);

let panelEl, tabsEl;
let capListEl = null, statusEl = null, barEl = null, genBtn = null, textListEl = null, selbarEl = null;

export function mountPanels(tabs, panel) {
  tabsEl = tabs; panelEl = panel;
  renderTabs();
  renderPanel();
  on('tab', () => { renderTabs(); renderPanel(); });
  on('media', () => { if (['media', 'audio', 'filters'].includes(state.tab)) renderPanel(); });
  on('project', (t, src) => {
    if (src === 'cap-list') return;
    if (state.tab === 'captions') fillCapList();
    if (state.tab === 'text') fillTextList();
  });
  on('selection', highlightRows);
  on('style', () => { if (state.tab === 'captions') refreshTplSel(); });
  on('cap-status', updateStatus);
}

function renderTabs() {
  tabsEl.replaceChildren(...TABS.map(([id, label, ic, col]) => {
    const i = icon(ic, 19);
    i.style.color = col;
    const b = h('button', { class: 'tab' + (state.tab === id ? ' active' : ''), onclick: () => setTab(id) }, i, label);
    b.style.setProperty('--tc', col);
    return b;
  }));
}

function renderPanel() {
  stopHover();
  stopCinHover();
  stopToolHover();
  capListEl = statusEl = barEl = genBtn = textListEl = selbarEl = tplDD = tplGridEl = pillsEl = tplTitleEl = null;
  const map = { media: mediaPanel, audio: audioPanel, captions: captionsPanel, scenes: scenesPanel, cinematic: cinematicPanel, overlay: overlayPanel, stickers: stickersPanel, effects: effectsPanel, transition: transitionPanel, text: textPanel, filters: filtersPanel };
  panelEl.replaceChildren((map[state.tab] || comingPanel)());
  if (state.tab === 'captions') { fillCapList(); updateStatus(); }
  if (state.tab === 'text') fillTextList();
}

const tabInfo = (id) => TABS.find((t) => t[0] === id);
const title = (t, sub) => h('div', { class: 'panel-title' }, h('h2', {}, t), h('span', {}, sub));

function comingPanel() {
  const [id, label, ic, col, sub] = tabInfo(state.tab);
  const i = icon(ic, 30);
  i.style.color = col;
  return h('div', {},
    title(label, sub),
    h('div', { class: 'soon' }, i,
      h('b', {}, label + ' is coming in a later step'),
      h('div', {}, 'The button is ready. Send me the screenshot of this tool and I will build it next.')));
}

// ---------- media library ----------
function mediaCard(m, list, variant) {
  const selCls = state.mediaSel.has(m.id) ? ' sel' : '';
  const tip = m.name + ' — double-click to add, or drag to the timeline';
  let card;
  if (variant === 'row') {
    // Audio list row: note tile, name + duration, [+] add, [×] remove
    card = h('div', { class: 'mcard arow' + selCls, 'data-id': m.id, draggable: 'true', title: tip },
      h('div', { class: 'aico' }, icon('audio', 17)),
      h('div', { class: 'ainfo' }, h('div', { class: 'anm' }, m.name), h('div', { class: 'adur' }, fmtTime(m.duration))),
      h('button', { class: 'abtn', title: 'Add to the audio track', onclick: (e) => { e.stopPropagation(); addMediaBatch([m.id]); } }, icon('plus', 14)),
      h('button', { class: 'abtn', title: 'Remove from library', onclick: (e) => { e.stopPropagation(); removeMedia([m.id]); } }, icon('x', 13)));
  } else {
    const th = h('div', { class: 'th' + (m.kind === 'audio' ? ' aud' : ''), style: m.thumb ? { backgroundImage: `url(${m.thumb})` } : {} },
      m.kind === 'audio' ? icon('audio', 18) : null,
      m.kind !== 'image' ? h('span', { class: 'dur' }, fmtTime(m.duration)) : null);
    card = h('div', { class: 'mcard' + selCls, 'data-id': m.id, draggable: 'true', title: tip },
      th, h('div', { class: 'nm' }, m.name));
  }

  card.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey) state.mediaSel.has(m.id) ? state.mediaSel.delete(m.id) : state.mediaSel.add(m.id);
    else if (e.shiftKey && state.mediaSel.size) {
      const ids = list.map((x) => x.id);
      const last = ids.indexOf([...state.mediaSel].pop());
      const cur = ids.indexOf(m.id);
      for (let i = Math.min(last, cur); i <= Math.max(last, cur); i++) state.mediaSel.add(ids[i]);
    } else { state.mediaSel.clear(); state.mediaSel.add(m.id); }
    paintSel();
  });
  card.addEventListener('dblclick', () => addMediaBatch([m.id]));
  card.addEventListener('dragstart', (e) => {
    if (!state.mediaSel.has(m.id)) { state.mediaSel.clear(); state.mediaSel.add(m.id); paintSel(); }
    const ids = list.map((x) => x.id).filter((id) => state.mediaSel.has(id));
    e.dataTransfer.setData('application/x-clipforge-media', JSON.stringify(ids));
    e.dataTransfer.effectAllowed = 'copy';
  });
  return card;
}

function paintSel() {
  document.querySelectorAll('.mcard').forEach((c) => c.classList.toggle('sel', state.mediaSel.has(c.dataset.id)));
  if (!selbarEl) return;
  const n = state.mediaSel.size;
  selbarEl.style.display = n ? 'flex' : 'none';
  selbarEl.replaceChildren(
    h('span', {}, `${n} selected`),
    h('button', { class: 'btn sm primary', onclick: () => addMediaBatch([...state.mediaSel].filter((id) => state.media[id])) }, 'Add'),
    h('button', { class: 'btn sm danger', onclick: removeSelected }, 'Remove'),
    h('button', { class: 'btn sm ghost', onclick: () => { state.mediaSel.clear(); paintSel(); } }, 'Clear'));
}

function removeSelected() { removeMedia([...state.mediaSel]); }

function removeMedia(ids) {
  if (!ids.length) return;
  const used = state.project.clips.some((c) => ids.includes(c.mediaId));
  if (used && !confirm('Some of these files are used on the timeline. Remove them and their clips?')) return;
  mutate((p) => { p.clips = p.clips.filter((c) => !ids.includes(c.mediaId)); });
  ids.forEach((id) => { delete state.media[id]; state.mediaSel.delete(id); delMedia(id).catch(() => {}); });
  emit('media');
}

// rubber-band selection over the cards
function enableBand(wrap) {
  wrap.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('.mcard')) return;
    const box = wrap.getBoundingClientRect();
    const band = h('div', { class: 'band' });
    wrap.appendChild(band);
    const x0 = e.clientX, y0 = e.clientY;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const base = additive ? new Set(state.mediaSel) : new Set();
    const mv = (ev) => {
      const x1 = Math.min(x0, ev.clientX), y1 = Math.min(y0, ev.clientY);
      const x2 = Math.max(x0, ev.clientX), y2 = Math.max(y0, ev.clientY);
      Object.assign(band.style, { left: x1 - box.left + 'px', top: y1 - box.top + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px' });
      state.mediaSel = new Set(base);
      wrap.querySelectorAll('.mcard').forEach((c) => {
        const r = c.getBoundingClientRect();
        if (r.left < x2 && r.right > x1 && r.top < y2 && r.bottom > y1) state.mediaSel.add(c.dataset.id);
      });
      paintSel();
    };
    const up = () => { band.remove(); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    if (!additive) { state.mediaSel.clear(); paintSel(); }
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  });
}

function mediaGrid(items, variant) {
  const list = items;
  const wrap = h('div', { class: 'mwrap' }, h('div', { class: 'mgrid' + (variant === 'row' ? ' rows' : '') }, list.map((m) => mediaCard(m, list, variant))));
  enableBand(wrap);
  return wrap;
}

function mediaPanel() {
  const items = Object.values(state.media);
  state.mediaSel = new Set([...state.mediaSel].filter((id) => state.media[id]));
  selbarEl = h('div', { class: 'selbar' });
  const el = h('div', { class: 'mpanel' },
    title('Media library', 'drag / band-select'),
    h('button', { class: 'import', onclick: () => pickFiles('video/*,audio/*,image/*', (f) => addFiles(f)) }, icon('upload', 15), 'Import video / images / audio'),
    selbarEl,
    items.length ? mediaGrid(items) : h('div', { class: 'empty' }, 'No media yet. Import a video or an audio file and captions are created automatically.'));
  paintSel();
  return el;
}

function audioPanel() {
  const items = Object.values(state.media).filter((m) => m.kind === 'audio');
  state.mediaSel = new Set([...state.mediaSel].filter((id) => state.media[id]));
  selbarEl = h('div', { class: 'selbar' });
  const el = h('div', { class: 'mpanel' },
    title('Audio', 'drag / band-select'),
    // the first voice / music file goes straight onto the audio track (and gets captions); later ones wait in the list
    h('button', { class: 'import', onclick: () => pickFiles('audio/*', (f) => addFiles(f)) }, icon('upload', 15), 'Import audio'),
    selbarEl,
    items.length ? mediaGrid(items, 'row') : h('div', { class: 'empty' }, 'No audio yet. Import a voice recording or a song, and captions are created from it automatically.'));
  paintSel();
  return el;
}

// ---------- captions ----------
const TPL_ITEMS = CATEGORIES.flatMap((cat) => [{ header: cat }, ...templatesIn(cat).map((x) => ({ value: x.name, label: x.name }))]);

let tplDD = null, tplGridEl = null, pillsEl = null, tplTitleEl = null;
let catSel = null;
let hoverRaf = 0;
const stopHover = () => { cancelAnimationFrame(hoverRaf); hoverRaf = 0; };

// small live preview of a template on a dark card: the 3rd word is the "spoken" one when idle, and it animates on hover
const SAMPLE_WORDS = [{ text: 'Your', start: 0, end: 0.6 }, { text: 'caption', start: 0.6, end: 1.2 }, { text: 'looks', start: 1.2, end: 1.8 }, { text: 'great', start: 1.8, end: 2.4 }];
const SAMPLE_ITEM = { kind: 'caption', start: 0, end: 2.4, text: 'Your caption looks great', words: SAMPLE_WORDS };
function drawTplPreview(cv, name, t) {
  const tpl = TEMPLATE_BY_NAME[name];
  if (!tpl) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1b2033'); g.addColorStop(1, '#343d5e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const f = 2.3;
  const st = { ...DEFAULT_STYLE, ...tpl.style, posY: 50 };
  st.fontSize *= f; st.strokeW *= f; st.shadowBlur *= f; st.frameW = (st.frameW || 6) * f;
  drawCaption(ctx, SAMPLE_ITEM, t, st, W, H);
}

function tplCard(tpl) {
  const cv = h('canvas', { width: 192, height: 120, class: 'tprev' });
  const card = h('div', { class: 'tcard' + (state.project.style.tpl === tpl.name ? ' on' : ''), 'data-name': tpl.name, title: tpl.name + ' — click to apply' },
    cv, h('div', { class: 'tnm' }, tpl.name));
  const still = () => drawTplPreview(cv, tpl.name, 1.4);
  card._still = still;
  still();
  card.addEventListener('mouseenter', () => {
    stopHover();
    const t0 = performance.now();
    const loop = (now) => {
      drawTplPreview(cv, tpl.name, ((now - t0) / 1000) % 3.0);
      hoverRaf = requestAnimationFrame(loop);
    };
    hoverRaf = requestAnimationFrame(loop);
  });
  card.addEventListener('mouseleave', () => { stopHover(); still(); });
  card.addEventListener('click', () => { applyPreset(tpl.name); });
  return card;
}

function fillTplGrid() {
  if (!tplGridEl) return;
  stopHover();
  pillsEl.querySelectorAll('.cpill').forEach((p) => p.classList.toggle('on', p.dataset.cat === catSel));
  tplTitleEl.firstChild.textContent = catSel;
  const cards = templatesIn(catSel).map(tplCard);
  tplGridEl.replaceChildren(...cards);
  // fonts load lazily: draw again once they are ready so the previews show the real typefaces
  const fams = [...new Set(templatesIn(catSel).map((x) => x.style.fontFamily).filter(Boolean))];
  Promise.all(fams.flatMap((fm) => [document.fonts.load(`700 24px "${fm}"`), document.fonts.load(`400 24px "${fm}"`)]))
    .then(() => cards.forEach((c) => c.isConnected && c._still())).catch(() => {});
}

function refreshTplSel() {
  const name = state.project.style.tpl;
  document.querySelectorAll('.tcard').forEach((c) => c.classList.toggle('on', c.dataset.name === name));
  if (tplDD) tplDD.setValue(name || '');
}

function parseSrt(txt) {
  const tc = (s) => {
    const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/.exec(s);
    return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4].padEnd(3, '0')) / 1000 : NaN;
  };
  const out = [];
  for (const block of txt.replace(/^﻿/, '').replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const [a, b] = lines[i].split('-->');
    const start = tc(a), end = tc(b);
    const text = lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (isNaN(start) || isNaN(end) || !text) continue;
    out.push({ start, end: Math.max(end, start + 0.2), text });
  }
  return out;
}

async function importSrt(files) {
  const f = files[0];
  if (!f) return;
  const cues = parseSrt(await f.text());
  if (!cues.length) { toast('No subtitles found in that file. Use an .srt or .vtt file.'); return; }
  if (state.project.captions.some((x) => x.kind === 'caption') && !confirm('Replace the current captions with the ones from this file?')) return;
  mutate((p) => {
    p.captions = p.captions.filter((x) => x.kind !== 'caption').concat(cues.map((c) => {
      const it = { id: uid(), kind: 'caption', start: c.start, end: c.end, text: c.text, words: [] };
      setWordsFromText(it);
      return it;
    }));
  });
  toast(`Imported ${cues.length} captions.`);
}

function captionsPanel() {
  const c = state.cap;
  const cur = TEMPLATE_BY_NAME[state.project.style.tpl];
  if (!catSel || !CATEGORIES.includes(catSel)) catSel = cur ? cur.cat : 'Pro';

  genBtn = h('button', { class: 'btn primary big', onclick: runCaptions }, icon('sparkle', 16), 'Generate auto captions');
  statusEl = h('div', { class: 'status' });
  barEl = h('div', { class: 'progress', style: { display: 'none' } }, h('i'));
  capListEl = h('div', { class: 'cap-list' });

  const langDD = dropdown({ items: LANG_ITEMS, value: c.language, onChange: (v) => { c.language = v; } });
  tplDD = dropdown({ items: TPL_ITEMS, value: state.project.style.tpl || '', onChange: (v) => { const t = TEMPLATE_BY_NAME[v]; if (t) { catSel = t.cat; applyPreset(v); fillTplGrid(); } } });

  pillsEl = h('div', { class: 'cpills' }, CATEGORIES.map((cat) =>
    h('button', { class: 'cpill', 'data-cat': cat, onclick: () => { catSel = cat; fillTplGrid(); } }, cat)));
  tplTitleEl = h('div', { class: 'tpl-head' }, h('b', {}, catSel), h('span', {}, 'hover to preview · click to apply'));
  tplGridEl = h('div', { class: 'tgrid' });

  const el = h('div', { class: 'cappanel' },
    h('div', { class: 'acard' },
      h('div', { class: 'acard-h' }, h('b', {}, 'Auto captions'), h('span', {}, 'AI · in browser')),
      field('Language', langDD),
      field('Template', tplDD),
      genBtn, barEl, statusEl,
      h('div', { class: 'infobox' },
        c.cloud
          ? 'Sends the audio to a free cloud transcription service for faster, word-synced captions in any language. Nothing is stored there once the captions come back.'
          : 'Listens to the speech with Whisper AI inside your browser and times every word, so the highlight follows the voice. English, Spanish, German and 30+ other languages. ' +
            'The first run downloads the model once, then it works from cache. Your audio never leaves this computer.'),
      h('details', { class: 'more' },
        h('summary', {}, 'More options'),
        h('div', { class: 'stack' },
          toggle('Cloud transcription (faster, needs internet)', c.cloud, (v) => { c.cloud = v; emit('tab'); })),
        c.cloud ? null : field('Accuracy', selectCtl([
          ['Xenova/whisper-tiny', 'Fast · 40 MB'],
          ['Xenova/whisper-base', 'Balanced · 80 MB'],
          ['Xenova/whisper-small', 'Accurate · 250 MB'],
        ], c.model, (v) => { c.model = v; })),
        field('Words / line', slider({ min: 1, max: 8, value: c.wordsPerLine, onInput: (v) => { c.wordsPerLine = v; } })),
        h('div', { class: 'stack', style: { marginTop: '4px' } },
          toggle('Create captions after upload', c.auto, (v) => { c.auto = v; }),
          c.cloud ? null : toggle('Use GPU when available', c.gpu, (v) => { c.gpu = v; })))),
    pillsEl, tplTitleEl, tplGridEl,
    h('div', { class: 'sub-head' }, h('b', {}, 'Subtitles file'), h('span', {}, 'SRT')),
    h('button', { class: 'import', onclick: () => pickFiles('.srt,.vtt,text/plain', importSrt) }, icon('upload', 15), 'Import .srt file'),
    h('div', { class: 'sub-actions' },
      h('button', { class: 'btn sm', onclick: exportSrt }, icon('download', 14), 'Export .srt'),
      h('button', { class: 'btn sm', onclick: () => { addCaption(engine.time, 'caption', 'New caption'); } }, icon('plus', 14), 'Add line'),
      h('button', {
        class: 'btn sm danger', onclick: () => {
          if (!state.project.captions.some((x) => x.kind === 'caption')) return;
          if (!confirm('Delete all captions?')) return;
          mutate((p) => { p.captions = p.captions.filter((x) => x.kind !== 'caption'); });
        },
      }, icon('trash', 14), 'Clear')),
    capListEl);
  queueMicrotask(fillTplGrid);
  return el;
}

function updateStatus() {
  if (!statusEl) return;
  const c = state.cap;
  statusEl.textContent = c.status || '';
  statusEl.classList.toggle('err', /^Error/.test(c.status));
  barEl.style.display = c.busy ? '' : 'none';
  barEl.classList.toggle('indet', c.progress < 0);
  barEl.firstChild.style.width = c.progress >= 0 ? Math.round(c.progress * 100) + '%' : '';
  genBtn.disabled = c.busy;
}

function exportSrt() {
  const caps = state.project.captions.filter((c) => c.kind === 'caption').sort((a, b) => a.start - b.start);
  if (!caps.length) { toast('No captions to export yet.'); return; }
  const txt = caps.map((c, i) => `${i + 1}\n${fmtSrt(c.start)} --> ${fmtSrt(c.end)}\n${c.text}\n`).join('\n');
  download(new Blob([txt], { type: 'text/plain' }), (state.project.name || 'captions') + '.srt');
}

function rowFor(it) {
  const ta = h('textarea', {
    rows: 1, value: it.text, spellcheck: 'true',
    onfocus: () => { select({ type: 'caption', id: it.id }); engine.seek(it.start + 0.02); },
    oninput: (e) => {
      checkpoint('text:' + it.id);
      it.text = e.target.value;
      if (it.kind === 'caption') setWordsFromText(it);
      grow(ta);
      emit('project', 'cap-list');
    },
  });
  const row = h('div', { class: 'cap-row' + (state.selection && state.selection.id === it.id ? ' sel' : ''), 'data-id': it.id },
    h('button', { class: 'tm', title: 'Jump to this caption', onclick: () => { select({ type: 'caption', id: it.id }); engine.seek(it.start + 0.02); } }, fmtTime(it.start)),
    ta,
    h('button', {
      class: 'rm', title: 'Delete',
      onclick: () => { mutate((p) => { p.captions = p.captions.filter((x) => x.id !== it.id); }); if (state.selection && state.selection.id === it.id) { state.selection = null; emit('selection'); } },
    }, icon('x', 14)));
  return row;
}
const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 2 + 'px'; };

function fillList(el, kind, emptyMsg) {
  if (!el) return;
  const items = state.project.captions.filter((c) => c.kind === kind).sort((a, b) => a.start - b.start);
  if (!items.length) { el.replaceChildren(h('div', { class: 'empty' }, emptyMsg)); return; }
  el.replaceChildren(...items.map(rowFor));
  requestAnimationFrame(() => el.querySelectorAll('textarea').forEach(grow));
}
function fillCapList() { fillList(capListEl, 'caption', 'No captions yet. Click “Generate captions”, or add one by hand.'); }
function fillTextList() { fillList(textListEl, 'text', 'No text yet. Click “Add text”.'); }

function highlightRows() {
  const id = state.selection && state.selection.id;
  document.querySelectorAll('.cap-row').forEach((r) => r.classList.toggle('sel', r.dataset.id === id));
  const row = id && document.querySelector(`.cap-row[data-id="${id}"]`);
  if (row && !row.contains(document.activeElement)) row.scrollIntoView({ block: 'nearest' });
}

