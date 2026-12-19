// Cinematic Studio panel: voice-over -> animated documentary / explainer boards.
import { h, icon } from './util.js';
import { state, on, applyPreset } from './store.js';
import { TEMPLATES } from './templates.js';
import { dropdown, field } from './ui.js';
import { LANG_ITEMS } from './options.js';
import { CIN_STYLES, CIN_FONTS, DEFAULT_CUSTOM, styleById } from './cinStyles.js';
import { drawBoard, sampleBoard } from './cinematicRender.js';
import { buildCinematic } from './cinematic.js';

const LOOKS = [
  { value: 'designed', label: 'New look every video — designed by ClipForge AI' },
  { value: 'surprise', label: 'New look every video — surprise me' },
  { value: 'exact', label: 'Exactly as the style card' },
];
const FOOTAGE = [
  { value: 'graphics', label: 'Graphics only — fully animated' },
  { value: 'default', label: 'Style default' },
  { value: 'stock-video', label: 'Stock videos + graphics' },
  { value: 'stock-photo', label: 'Stock photos (Ken Burns) + graphics' },
];
const EXPLAIN = [
  { value: 'sentence', label: 'One-sentence explanation on every scene' },
  { value: 'off', label: 'Off — graphics only' },
];
const CAPTIONS = [{ value: 'none', label: 'No captions' }, ...TEMPLATES.map((t) => ({ value: t.name, label: t.name }))];
const CK = 'clipforge.cinCustom';

function loadCustom() {
  if (state.cin.custom) return state.cin.custom;
  try { state.cin.custom = { ...DEFAULT_CUSTOM, ...JSON.parse(localStorage.getItem(CK) || '{}') }; } catch { state.cin.custom = { ...DEFAULT_CUSTOM }; }
  return state.cin.custom;
}

let statusEl, btnEl, planEl, grid, tabEls, retrEl, retrLbl, customBox;
let hoverRaf = 0;
export function stopCinHover() { cancelAnimationFrame(hoverRaf); hoverRaf = 0; }

// ---- style card thumbnails ----
function thumb(style, canvas, t = null, mode = 'explainer') {
  const w = canvas.width, hh = canvas.height;
  const ctx = canvas.getContext('2d');
  if (t == null) {
    drawBoard(ctx, { st: style, mode, hue: 0, beats: [] }, 0, w, hh);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const txt = style.upper ? style.name.toUpperCase() : style.name;
    let size = hh * 0.17;
    ctx.font = `${style.italic ? 'italic ' : ''}${style.weight || 700} ${size}px "${style.font}", "Segoe UI", Arial, sans-serif`;
    const maxW = w * 0.86;
    const lines = [];
    const words = txt.split(' ');
    let cur = '';
    for (const wd of words) { const tt = cur ? cur + ' ' + wd : wd; if (cur && ctx.measureText(tt).width > maxW) { lines.push(cur); cur = wd; } else cur = tt; }
    lines.push(cur);
    const lh = size * 1.1, y0 = hh * 0.46 - ((lines.length - 1) * lh) / 2;
    if (style.glow) { ctx.shadowColor = style.accent; ctx.shadowBlur = size * 0.5; }
    ctx.fillStyle = style.ink;
    lines.forEach((ln, i) => ctx.fillText(ln, w / 2, y0 + i * lh));
    ctx.shadowBlur = 0;
    ctx.fillStyle = style.accent;
    ctx.fillRect(w * 0.3, y0 + lines.length * lh - lh * 0.3, w * 0.4, Math.max(2, hh * 0.022));
    ctx.restore();
  } else {
    drawBoard(ctx, sampleBoard(style, mode), t % 6, w, hh);
  }
}

function styleCard(style) {
  const canvas = h('canvas', { width: 280, height: 158 });
  const card = h('button', {
    class: 'ccard' + (state.cin.style === style.id ? ' on' : ''), title: style.name,
    onclick: () => { state.cin.style = style.id; refreshSel(); },
    onmouseenter: () => {
      stopCinHover();
      const t0 = performance.now();
      const loop = () => {
        if (!canvas.isConnected) return;
        thumb(styleById(style.id, loadCustom()), canvas, (performance.now() - t0) / 1000 + 0.2, state.cin.mode);
        hoverRaf = requestAnimationFrame(loop);
      };
      loop();
    },
    onmouseleave: () => { stopCinHover(); thumb(styleById(style.id, loadCustom()), canvas); },
  }, canvas, h('div', { class: 'cname' }, h('span', {}, style.emoji), h('em', {}, style.name)));
  card.dataset.id = style.id;
  card._canvas = canvas;
  card._style = style;
  const draw = () => thumb(styleById(style.id, loadCustom()), canvas);
  draw();
  card._draw = draw;
  // fonts arrive late: redraw once they are loaded
  if (document.fonts && document.fonts.load) document.fonts.load(`${style.weight || 700} 20px "${style.font}"`).then(draw).catch(() => {});
  return card;
}

function refreshSel() {
  if (!grid) return;
  grid.querySelectorAll('.ccard').forEach((c) => c.classList.toggle('on', c.dataset.id === state.cin.style));
  if (customBox) customBox.hidden = state.cin.style !== 'custom';
}

function customEditor() {
  const c = loadCustom();
  const save = () => {
    try { localStorage.setItem(CK, JSON.stringify(c)); } catch { /* ignore */ }
    const card = grid.querySelector('.ccard[data-id="custom"]');
    if (card && card._draw) card._draw();
  };
  const col = (k, label) => field(label, h('input', { type: 'color', value: c[k], oninput: (e) => { c[k] = e.target.value; save(); } }));
  const fontSel = h('select', { class: 'sel', onchange: (e) => { c.font = e.target.value; save(); } },
    CIN_FONTS.map((f) => h('option', { value: f, selected: f === c.font }, f)));
  customBox = h('div', { class: 'customstyle' },
    col('bg', 'Background'), col('ink', 'Text / lines'), col('accent', 'Accent'), col('accent2', 'Accent 2'),
    field('Font', fontSel));
  customBox.hidden = state.cin.style !== 'custom';
  return customBox;
}

function checkbox(label, getter, setter, hint) {
  const cb = h('input', { type: 'checkbox', checked: !!getter(), onchange: (e) => setter(e.target.checked) });
  const lbl = h('label', { class: 'chk' }, cb, h('span', {}, label));
  if (hint) lbl.title = hint;
  lbl._cb = cb;
  return lbl;
}

export function cinematicPanel() {
  const S = state.cin;
  loadCustom();
  tabEls = [['explainer', 'Explainer video'], ['lecture', '👩‍🏫 Lecture (teachers)']].map(([id, label]) =>
    h('button', { class: 'ctab' + (S.mode === id ? ' on' : ''), onclick: () => { S.mode = id; tabEls.forEach((b) => b.classList.toggle('on', b.dataset.id === id)); } }, label));
  tabEls.forEach((b, i) => { b.dataset.id = i ? 'lecture' : 'explainer'; });

  grid = h('div', { class: 'cgrid' });
  CIN_STYLES.forEach((s) => grid.appendChild(styleCard(s)));
  const own = h('button', {
    class: 'ccard own' + (S.style === 'custom' ? ' on' : ''), 'data-id': 'custom',
    onclick: () => { S.style = 'custom'; refreshSel(); },
  }, h('canvas', { width: 280, height: 158 }), h('div', { class: 'cname' }, h('span', {}, '＋'), h('em', {}, 'Your own style')));
  own.dataset.id = 'custom';
  own._draw = () => thumb(styleById('custom', loadCustom()), own.querySelector('canvas'));
  own._draw();
  grid.appendChild(own);

  const lang = dropdown({ items: LANG_ITEMS, value: state.cap.language, onChange: (v) => { state.cap.language = v; } });
  const look = dropdown({ items: LOOKS, value: S.look, searchable: false, onChange: (v) => { S.look = v; } });
  const foot = dropdown({ items: FOOTAGE, value: S.footage, searchable: false, onChange: (v) => { S.footage = v; } });
  const caps = dropdown({ items: CAPTIONS, value: S.captions, onChange: (v) => { S.captions = v; } });
  const expl = dropdown({ items: EXPLAIN, value: S.explain, searchable: false, onChange: (v) => { S.explain = v; } });

  retrLbl = checkbox('Transcribe your audio again first', () => S.retranscribe, (v) => { S.retranscribe = v; });
  retrEl = retrLbl._cb;
  const replLbl = checkbox('Replace footage made by AI Scenes', () => S.replace, (v) => { S.replace = v; });

  btnEl = h('button', { class: 'btn primary big cinbtn', onclick: buildCinematic }, '🎬 Build cinematic video');
  statusEl = h('div', { class: 'status' });
  planEl = h('div', { class: 'plan' });

  const el = h('div', { class: 'cinpanel' },
    h('div', { class: 'panel-title' }, h('h2', {}, 'Cinematic Studio'), h('span', {}, 'voice → documentary')),
    h('div', { class: 'ctabs' }, ...tabEls),
    h('div', { class: 'infobox' },
      'Add your voice-over on the audio track, pick a style and build. ClipForge AI picks the key words of every sentence and draws them the moment they are spoken: icons, numbers, circles and arrows on a board while the camera zooms around, plus charts, cycles, mind maps and more. No stock footage — everything is drawn in the editor, so the preview is exactly what you export. Hover a style to see it move.'),
    h('div', { class: 'sect-h' }, 'STYLE'),
    grid, customEditor(),
    field('Language', lang),
    field('Look', look),
    field('Footage', foot),
    field('Captions', caps),
    field('Explanations', expl),
    retrLbl, replLbl,
    btnEl, statusEl, planEl);
  syncState();
  updateStatus();
  return el;
}

// transcription checkbox: forced on (and locked) while there is nothing to read the words from
function syncState() {
  if (!retrEl) return;
  const has = state.project.captions.some((c) => c.kind === 'caption');
  retrEl.disabled = !has;
  if (!has) retrEl.checked = true; else retrEl.checked = !!state.cin.retranscribe;
  retrLbl.classList.toggle('dim', !has);
}

function updateStatus() {
  if (!statusEl) return;
  const S = state.cin;
  statusEl.textContent = S.status || '';
  statusEl.classList.toggle('err', /^Error/.test(S.status));
  btnEl.disabled = S.busy;
  planEl.replaceChildren(...S.plan.map((b, i) => h('div', { class: 'plan-row' },
    h('b', {}, `${i + 1}. ${b.kind}`), h('span', {}, `${b.start.toFixed(1)}s`), h('em', {}, b.phrase))));
}

on('cin-status', updateStatus);
on('cap-status', () => { if (state.cin.busy && statusEl && !state.cin.plan.length) statusEl.textContent = state.cap.status || state.cin.status; });
on(['project'], () => { if (state.tab === 'cinematic') syncState(); });
