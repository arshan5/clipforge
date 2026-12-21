// AI Scenes tool panel: choose where pictures come from, caption style, transitions, filter and motion, then Auto-build.
import { h, icon } from './util.js';
import { state, on, applyPreset } from './store.js';
import { TEMPLATES } from './templates.js';
import { dropdown, field, slider } from './ui.js';
import { LANG_ITEMS, SCENE_MEDIA, SCENE_TRANSITIONS, SCENE_FILTERS, SCENE_MOTIONS } from './options.js';
import { autoBuild } from './scenes.js';
import { CIN_STYLES } from './cinStyles.js';
import { hasStockKey, openStockKeyDialog, isGoogleConnected, openGoogleAiDialog } from './stock.js';

const keyBtnLabel = () => (hasStockKey() ? '🔑 Stock footage connected — change key' : '🔑 Connect real stock footage (free key)');
const aiBtnLabel = () => (isGoogleConnected() ? '✨ Google AI connected — reconnect' : '✨ Connect Google AI (generates missing images)');
const updateKeyBtn = () => {
  const btns = document.querySelectorAll('.spanel .btn.sm');
  if (btns[0]) btns[0].textContent = keyBtnLabel();
  if (btns[1]) btns[1].textContent = aiBtnLabel();
};

const CAPTION_ITEMS = [{ value: 'none', label: '🚫 None — no captions' }, ...TEMPLATES.map((t) => ({ value: t.name, label: t.name }))];

let statusEl = null, btnEl = null, countEl = null, creditsEl = null, planEl = null;
const usesCount = () => state.scenes.media !== 'cinematic';
let cinRow = null;

export function scenesPanel() {
  const S = state.scenes;
  const lang = dropdown({ items: LANG_ITEMS, value: state.cap.language, onChange: (v) => { state.cap.language = v; } });
  const mediaDD = dropdown({
    items: SCENE_MEDIA, value: S.media, searchable: false,
    onChange: (v) => { S.media = v; syncCount(); },
  });
  const cinDD = dropdown({
    items: CIN_STYLES.map((s) => ({ value: s.id, label: s.name })), value: S.cinStyle || state.cin.style, searchable: true,
    onChange: (v) => { S.cinStyle = v; },
  });
  countEl = h('input', {
    type: 'number', min: 0, max: 60, step: 1, value: S.count, class: 'num',
    oninput: (e) => { S.count = Math.max(0, Math.min(60, parseInt(e.target.value, 10) || 0)); },
  });
  const capDD = dropdown({
    items: CAPTION_ITEMS, value: S.captions ? state.project.style.tpl || '' : 'none',
    onChange: (v) => { if (v === 'none') S.captions = false; else { S.captions = true; applyPreset(v); } },
  });
  const trDD = dropdown({ items: SCENE_TRANSITIONS, value: S.transitions, searchable: false, onChange: (v) => { S.transitions = v; } });
  const flDD = dropdown({ items: SCENE_FILTERS, value: S.filter, onChange: (v) => { S.filter = v; } });
  const moDD = dropdown({ items: SCENE_MOTIONS, value: S.motion, searchable: false, onChange: (v) => { S.motion = v; } });

  const fastToggle = h('input', { type: 'checkbox', checked: S.fast, onchange: (e) => { S.fast = e.target.checked; } });
  const fastRow = h('label', { class: 'chk', title: 'Skips real footage/photo downloads and uses only drawn, generated scenes — much quicker for long audio, since it never waits on the network.' },
    fastToggle, h('span', {}, '⚡ Fast mode — generated scenes only (skip real footage/photo downloads)'));

  const cloudKwToggle = h('input', { type: 'checkbox', checked: S.cloudKeywords, onchange: (e) => { S.cloudKeywords = e.target.checked; } });
  const cloudKwRow = h('label', { class: 'chk', title: 'Asks a free cloud service for stock-footage keywords that stay visually consistent across every scene, instead of each scene being matched independently. Falls back to the local keywords if it\u2019s unreachable.' },
    cloudKwToggle, h('span', {}, '☁️ Cloud keywords — consistent visuals across scenes (needs internet)'));

  btnEl = h('button', { class: 'btn primary big', onclick: autoBuild }, icon('sparkle', 16), 'Auto-build everything');
  statusEl = h('div', { class: 'status' });
  planEl = h('div', { class: 'plan' });
  creditsEl = h('div', { class: 'credits-list' });

  const el = h('div', { class: 'spanel' },
    h('div', { class: 'panel-title' }, h('h2', {}, 'AI Scenes'), h('span', {}, 'speech → scenes')),
    field('Scene media', mediaDD),
    field('No. of scenes', h('div', { class: 'numrow' }, countEl, h('span', {}, '0 = auto'))),
    (cinRow = field('Cinematic style', cinDD)),
    field('Language', lang),
    field('Caption style', capDD),
    field('Transitions', trDD),
    field('Scene filter', flDD),
    field('Scene motion', moDD),
    field('Motion amount', slider({ min: 0, max: 0.4, step: 0.01, value: S.amount, fmt: (v) => Math.round(v * 100) + '%', onInput: (v) => { S.amount = v; } })),
    fastRow,
    cloudKwRow,
    btnEl, statusEl,
    h('button', { class: 'btn sm', style: { marginTop: '8px' }, onclick: () => openStockKeyDialog(() => updateKeyBtn()) }, keyBtnLabel()),
    h('button', { class: 'btn sm', style: { marginTop: '4px' }, onclick: () => openGoogleAiDialog(() => updateKeyBtn()) }, aiBtnLabel()),
    planEl,
    h('div', { class: 'sect-h' }, 'Footage & photo credits'),
    creditsEl);
  syncCount();
  updateStatus();
  fillCredits();
  return el;
}

function syncCount() {
  if (countEl) countEl.disabled = !usesCount();
  if (cinRow) cinRow.style.display = state.scenes.media === 'cinematic' ? '' : 'none';
}

function updateStatus() {
  if (!statusEl) return;
  const S = state.scenes;
  statusEl.textContent = S.status || '';
  statusEl.classList.toggle('err', /^Error/.test(S.status));
  btnEl.disabled = S.busy;
  planEl.replaceChildren(...S.plan.map((sc, i) => h('div', { class: 'plan-row' },
    h('b', {}, `Scene ${i + 1}`), h('span', {}, `${sc.start.toFixed(1)}–${sc.end.toFixed(1)}s`),
    h('em', {}, sc.keywords.length ? sc.keywords.join(', ') : '—'))));
}

function fillCredits() {
  if (!creditsEl) return;
  const seen = new Set();
  const cards = [];
  for (const c of state.project.clips.filter((x) => x.track === 'video').sort((a, b) => a.start - b.start)) {
    const m = state.media[c.mediaId];
    if (!m || !m.credit || seen.has(m.id)) continue;
    seen.add(m.id);
    cards.push(h('div', { class: 'credit-card' }, h('b', {}, m.name), h('span', {}, m.credit)));
  }
  creditsEl.replaceChildren(...(cards.length ? cards : [h('div', { class: 'empty' }, 'Real stock videos and photos come from Pexels / Pixabay (free licence, no credit required). Their creators are listed here anyway.')]));
}

on('scene-status', updateStatus);
// while Auto-build is transcribing, mirror the live progress of the speech model
on('cap-status', () => { if (state.scenes.busy && statusEl && !state.scenes.plan.length) statusEl.textContent = state.cap.status || state.scenes.status; });
on(['project', 'media'], () => { if (state.tab === 'scenes') fillCredits(); });
