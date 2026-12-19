// Top bar: brand, project name, contact, history, settings, new / sample project, export.
import { h, icon } from './util.js';
import { state, on, mutate } from './store.js';
import { resetProject, loadSample, downloadProject, loadProjectFile } from './actions.js';
import { openExport } from './exportDialog.js';
import { clearMedia, clearProject } from './storage.js';
import { hasStockKey, openStockKeyDialog } from './stock.js';

export const BRAND = { name: 'ClipForge', author: 'Arshan', phone: '03003412187' };

function setTheme(t) {
  state.theme = t;
  document.documentElement.dataset.theme = t;
  localStorage.setItem('clipforge.theme', t);
}

function openSettings() {
  const root = document.getElementById('modal-root');
  const close = () => root.replaceChildren();
  const themeBtn = h('button', { class: 'btn sm' }, state.theme === 'dark' ? 'Dark' : 'Light');
  themeBtn.onclick = () => { setTheme(state.theme === 'dark' ? 'light' : 'dark'); themeBtn.textContent = state.theme === 'dark' ? 'Dark' : 'Light'; };
  const auto = h('input', { type: 'checkbox', checked: state.cap.auto, onchange: (e) => { state.cap.auto = e.target.checked; } });
  const row = (label, ctl) => h('div', { class: 'set-row' }, h('span', {}, label), ctl);
  const modal = h('div', { class: 'modal' },
    h('h3', {}, 'Settings'),
    h('div', { class: 'sub' }, 'ClipForge by Arshan'),
    row('Theme', themeBtn),
    row('Create captions automatically after upload', auto),
    row('Real stock footage (Pexels / Pixabay key)', h('button', { class: 'btn sm', onclick: () => openStockKeyDialog() }, hasStockKey() ? 'Connected' : 'Connect')),
    row('Saved data on this computer', h('button', {
      class: 'btn sm danger', onclick: async () => {
        if (!confirm('Delete the saved project and all imported media from this browser?')) return;
        await clearMedia().catch(() => {}); clearProject(); location.reload();
      },
    }, 'Clear')),
    h('div', { class: 'foot' }, h('button', { class: 'btn primary', onclick: close }, 'Done')),
    h('div', { class: 'credit' }, 'Built by ', h('b', {}, BRAND.author), ' · ', h('a', { href: 'tel:' + BRAND.phone }, BRAND.phone)));
  const bg = h('div', { class: 'modal-bg', onpointerdown: (e) => { if (e.target === bg) close(); } }, modal);
  root.replaceChildren(bg);
}

function infoModal(titleText, ...kids) {
  const root = document.getElementById('modal-root');
  const close = () => root.replaceChildren();
  const modal = h('div', { class: 'modal' }, h('h3', {}, titleText), ...kids,
    h('div', { class: 'foot' }, h('button', { class: 'btn primary', onclick: close }, 'Done')));
  const bg = h('div', { class: 'modal-bg', onpointerdown: (e) => { if (e.target === bg) close(); } }, modal);
  root.replaceChildren(bg);
}
const kv = (k, v) => h('div', { class: 'set-row' }, h('span', {}, k), h('b', {}, v));

function openHistory() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('clipforge.history') || '[]'); } catch (e) { /* ignore */ }
  infoModal('Export history', h('div', { class: 'sub' }, 'Your latest exports on this computer'),
    ...(list.length ? list.slice(0, 12).map((x) => kv(x.name, ` ·  ·  MB`)) : [h('div', { class: 'note' }, 'No exports yet. Finished exports are listed here.')]));
}
export function mountHeader(root) {
  const nameInput = h('input', {
    class: 'proj-name', type: 'text', value: state.project.name, spellcheck: 'false',
    oninput: (e) => mutate((p) => { p.name = e.target.value; }, { topic: 'meta', source: 'header', history: false }),
  });
  const themeBtn = h('button', { class: 'icon-btn', title: 'Light / dark mode' });
  const paintTheme = () => themeBtn.replaceChildren(icon(state.theme === 'dark' ? 'sun' : 'moon'));
  themeBtn.onclick = () => { setTheme(state.theme === 'dark' ? 'light' : 'dark'); paintTheme(); };
  setTheme(localStorage.getItem('clipforge.theme') || 'light');
  paintTheme();

  root.replaceChildren(
    h('div', { class: 'brand' },
      h('div', { class: 'logo' }, icon('play', 16)),
      h('div', {},
        h('div', { class: 'brand-name' }, BRAND.name),
        h('div', { class: 'brand-by' }, 'by ', h('b', {}, BRAND.author)))),
    nameInput,
    h('div', { class: 'spacer' }),
    h('a', { class: 'pill soft', href: 'tel:' + BRAND.phone, title: 'Contact ' + BRAND.author }, icon('phone', 14), BRAND.phone),
    themeBtn,
    h('button', { class: 'icon-btn', title: 'Export history', onclick: openHistory }, icon('undo')),
    h('button', { class: 'icon-btn', title: 'Settings', onclick: openSettings }, icon('gear')),
    h('button', { class: 'icon-btn', title: 'Save project file', onclick: downloadProject }, icon('download')),
    h('button', { class: 'icon-btn', title: 'Load project file', onclick: loadProjectFile }, icon('folder')),
    h('button', { class: 'btn', onclick: resetProject }, icon('plus', 15), 'New'),
    h('button', { class: 'btn', onclick: loadSample }, 'Sample'),
    h('button', { class: 'btn primary', onclick: openExport }, icon('upload', 15), 'Export', h('kbd', {}, 'Ctrl E')),
  );

  on(['project', 'meta'], (t, src) => {
    if (src !== 'header' && document.activeElement !== nameInput) nameInput.value = state.project.name;
  });
}

