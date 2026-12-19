// Reusable form controls.
import { h, icon } from './util.js';

let openMenu = null;
function closeMenu() { if (openMenu) { openMenu.close(); openMenu = null; } }

// Searchable dropdown. items: [{ value, label }] or [{ header: 'Group name' }]. Returns the trigger button.
export function dropdown({ items, value, onChange, placeholder = 'Search…', searchable = true }) {
  let cur = value;
  const labelOf = (v) => (items.find((i) => !i.header && i.value === v) || {}).label || 'Custom';
  const label = h('span', { class: 'dd-label' }, labelOf(cur));
  const btn = h('button', { type: 'button', class: 'dd-btn' }, label, h('span', { class: 'dd-chev' }, icon('chev', 14)));

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (openMenu && openMenu.btn === btn) { closeMenu(); return; }
    closeMenu();
    const input = h('input', { type: 'text', class: 'dd-search', placeholder, spellcheck: 'false' });
    const list = h('div', { class: 'dd-list' });
    const menu = h('div', { class: 'dd-menu' }, searchable ? input : null, list);
    let hi = -1;

    const rows = () => [...list.querySelectorAll('.dd-item')];
    const setHi = (i) => {
      const r = rows();
      if (!r.length) return;
      hi = (i + r.length) % r.length;
      r.forEach((x, n) => x.classList.toggle('hi', n === hi));
      r[hi].scrollIntoView({ block: 'nearest' });
    };
    const pick = (it) => {
      cur = it.value; label.textContent = it.label;
      closeMenu();
      onChange(it.value);
    };
    const fill = () => {
      const q = input.value.trim().toLowerCase();
      list.replaceChildren();
      let pendingHeader = null, n = 0;
      for (const it of items) {
        if (it.header) { pendingHeader = it; continue; }
        if (q && !it.label.toLowerCase().includes(q)) continue;
        if (pendingHeader) { list.appendChild(h('div', { class: 'dd-head' }, pendingHeader.header)); pendingHeader = null; }
        const row = h('div', { class: 'dd-item' + (it.value === cur ? ' on' : ''), onclick: () => pick(it) },
          h('span', { class: 'dd-tick' }, it.value === cur ? '✓' : ''), it.label);
        list.appendChild(row);
        n++;
      }
      if (!n) list.appendChild(h('div', { class: 'dd-none' }, 'No match'));
      hi = -1;
    };
    input.addEventListener('input', () => { fill(); setHi(0); });
    menu.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown') { ev.preventDefault(); setHi(hi + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); setHi(hi - 1); }
      else if (ev.key === 'Enter') { ev.preventDefault(); const r = rows()[Math.max(hi, 0)]; if (r) r.click(); }
      else if (ev.key === 'Escape') { ev.stopPropagation(); closeMenu(); btn.focus(); }
    });
    menu.addEventListener('pointerdown', (ev) => ev.stopPropagation());

    fill();
    document.body.appendChild(menu);
    const r = btn.getBoundingClientRect();
    const mw = Math.max(r.width, 190);
    const left = Math.min(r.left, window.innerWidth - mw - 8);
    const below = window.innerHeight - r.bottom - 10;
    const maxH = Math.max(180, Math.min(420, below > 220 ? below : r.top - 10));
    menu.style.cssText = `left:${left}px;width:${mw}px;max-height:${maxH}px;` + (below > 220 ? `top:${r.bottom + 6}px` : `bottom:${window.innerHeight - r.top + 6}px`);
    list.style.maxHeight = maxH - (searchable ? 52 : 12) + 'px';
    btn.classList.add('open');
    const onDoc = (ev) => { if (!menu.contains(ev.target)) closeMenu(); };
    const onKey = (ev) => { if (ev.key === 'Escape') closeMenu(); };
    setTimeout(() => document.addEventListener('pointerdown', onDoc), 0);
    document.addEventListener('keydown', onKey);
    openMenu = {
      btn,
      close: () => {
        menu.remove(); btn.classList.remove('open');
        document.removeEventListener('pointerdown', onDoc);
        document.removeEventListener('keydown', onKey);
      },
    };
    if (searchable) input.focus();
    const on = list.querySelector('.dd-item.on');
    if (on) on.scrollIntoView({ block: 'center' });
  });
  btn.setValue = (v) => { cur = v; label.textContent = labelOf(v); };
  return btn;
}

export function field(label, control, col = false) {
  return h('div', { class: 'field' + (col ? ' col' : '') }, h('div', { class: 'lbl' }, label), control);
}

export function slider({ min, max, step = 1, value, fmt = (v) => v, onInput }) {
  const out = h('output', {}, fmt(value));
  const input = h('input', {
    type: 'range', min, max, step, value,
    oninput: (e) => { const v = parseFloat(e.target.value); out.textContent = fmt(v); onInput(v); },
  });
  return h('div', { class: 'slider' }, input, out);
}

export function color(value, onInput) {
  return h('input', { type: 'color', value, oninput: (e) => onInput(e.target.value) });
}

export function select(options, value, onChange, cls) {
  const s = h('select', { class: cls || '', onchange: (e) => onChange(e.target.value) },
    options.map((o) => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return h('option', { value: v, selected: v === value }, l);
    }));
  s.value = value;
  return s;
}

export function seg(options, value, onChange) {
  const wrap = h('div', { class: 'seg' });
  options.forEach(([v, label, title]) => {
    const b = h('button', {
      class: v === value ? 'on' : '', title: title || '',
      onclick: () => { wrap.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); onChange(v); },
    }, label);
    wrap.appendChild(b);
  });
  return wrap;
}

export function toggle(label, value, onChange) {
  const cb = h('input', { type: 'checkbox', checked: !!value, onchange: (e) => onChange(e.target.checked) });
  return h('label', { class: 'switch' }, cb, label);
}
