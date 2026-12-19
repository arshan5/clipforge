// Export dialog: renders the timeline (video + audio + burned-in captions) to MP4.
import { h, icon, download, toast, fmtTime } from './util.js';
import { state } from './store.js';
import { engine, canvasSize } from './engine.js';
import { dropdown, field, slider } from './ui.js';

let open = false;

const RES = [['540', '540p'], ['720', '720p HD'], ['1080', '1080p Full HD']];
const FPS = [24, 30, 60];
const DEFAULT_MBPS = { 540: 4, 720: 7, 1080: 12 };

export function openExport() {
  if (open) return;
  if (!state.project.clips.length && !state.project.captions.length) { toast('Add some media to the timeline first.'); return; }
  open = true;
  engine.pause();
  const root = document.getElementById('modal-root');

  const near = (v) => FPS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  const opt = { res: '720', fps: near(state.project.fps || 30), mbps: DEFAULT_MBPS[720], disk: false };
  // how fast this computer rendered last time (x real time, per resolution), so we can estimate before starting
  const speeds = (() => { try { return JSON.parse(localStorage.getItem('clipforge.speed') || '{}'); } catch (e) { return {}; } })();
  const fmtDur = (s) => (s >= 90 ? Math.round(s / 60) + ' min' : Math.max(1, Math.round(s)) + ' s');
  const canDisk = !!(window.showSaveFilePicker && window.VideoEncoder);
  opt.disk = canDisk && engine.duration > 300; // long videos: stream to a file instead of holding it all in memory
  let abort = null;
  let resultUrl = null;

  const body = h('div', { class: 'modal exp' });
  const bg = h('div', { class: 'modal-bg' }, body);
  root.replaceChildren(bg);

  const close = () => {
    if (abort) abort.abort();
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    root.replaceChildren();
    open = false;
  };

  const credit = () => h('div', { class: 'credit' }, 'ClipForge by ', h('b', {}, 'Arshan'), ' · 03003412187');
  const xBtn = () => h('button', { class: 'exp-x', title: 'Close', onclick: close }, icon('x', 16));
  const fileName = () => ((state.project.name || 'video').replace(/[^\w\- ]+/g, '').trim() || 'video');

  function showOptions() {
    const dims = h('span', { class: 'exp-hint' });
    const mbpsOut = h('span', { class: 'exp-hint' });
    const info = h('div', { class: 'exp-info' });
    let qSlider;
    const refresh = () => {
      const { w, h: hh } = canvasSize(state.project.ratio, parseInt(opt.res, 10));
      dims.textContent = `${w}×${hh}`;
      mbpsOut.textContent = `${opt.mbps} Mbps`;
      const mb = ((opt.mbps * 1e6 + 192000) / 8 * engine.duration) / 1048576;
      const sp = speeds[opt.res] ? speeds[opt.res] * (opt.fps === 60 ? 0.5 : opt.fps === 24 ? 1.2 : 1) : 0;
      info.replaceChildren('Duration ', h('b', {}, fmtTime(engine.duration)),
        ` · about ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB · MP4 (H.264 + AAC/Opus), hardware-accelerated, runs in the background — no real-time playback.`,
        sp ? h('div', {}, 'Estimated render time on this computer: ', h('b', {}, '≈ ' + fmtDur(engine.duration / sp))) : '');
    };

    const resDd = dropdown({
      items: RES.map(([value, label]) => ({ value, label })), value: opt.res, searchable: false,
      onChange: (v) => {
        opt.res = v; opt.mbps = DEFAULT_MBPS[v];
        if (qSlider) { qSlider.querySelector('input').value = opt.mbps; }
        refresh();
      },
    });
    const fpsDd = dropdown({
      items: FPS.map((f) => ({ value: f, label: f + ' fps' })), value: opt.fps, searchable: false,
      onChange: (v) => { opt.fps = +v; refresh(); },
    });
    qSlider = slider({ min: 2, max: 40, step: 1, value: opt.mbps, fmt: () => '', onInput: (v) => { opt.mbps = v; refresh(); } });
    qSlider.querySelector('output').remove();

    const disk = h('input', { type: 'checkbox', disabled: !canDisk, checked: opt.disk, onchange: (e) => { opt.disk = e.target.checked; } });
    refresh();

    body.replaceChildren(
      h('div', { class: 'exp-head' }, h('h3', {}, 'Export video'), xBtn()),
      h('div', { class: 'exp-row' }, h('div', { class: 'lbl' }, 'Resolution'), resDd, dims),
      h('div', { class: 'exp-row' }, h('div', { class: 'lbl' }, 'Frame rate'), fpsDd, h('span')),
      h('div', { class: 'exp-row' }, h('div', { class: 'lbl' }, 'Quality'), qSlider, mbpsOut),
      h('label', { class: 'exp-row disk' + (canDisk ? '' : ' off'), title: canDisk ? '' : 'Needs Chrome or Edge' },
        h('div', { class: 'lbl' }, 'Save to disk'), disk,
        h('span', { class: 'exp-hint left' }, canDisk ? 'stream straight to a file — best for long videos' : 'not available in this browser')),
      info,
      h('div', { class: 'foot' },
        h('button', { class: 'btn', onclick: close }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: start }, 'Start export')),
      credit());
  }

  async function start() {
    // must be requested straight from the click, before any await
    let fileHandle = null;
    if (opt.disk && canDisk) {
      try {
        fileHandle = await window.showSaveFilePicker({ suggestedName: fileName() + '.mp4', types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] });
      } catch (e) { return; } // cancelled
    }
    abort = new AbortController();
    const t0 = performance.now();
    const bar = h('i');
    const pct = h('div', { class: 'status' }, 'Rendering… 0%');
    body.replaceChildren(
      h('h3', {}, 'Rendering your video'),
      h('div', { class: 'sub' }, 'Please keep this tab open.'),
      h('div', { class: 'progress' }, bar), pct,
      h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: close }, 'Cancel')));
    try {
      const out = await engine.exportVideo({
        shortEdge: parseInt(opt.res, 10), fps: opt.fps, mbps: opt.mbps, fileHandle,
        signal: abort.signal,
        onProgress: (p, label) => {
          bar.style.width = Math.round(p * 100) + '%';
          const el = (performance.now() - t0) / 1000;
          const eta = p > 0.04 ? Math.max(0, el / p - el) : null;
          pct.textContent = `${label || 'Rendering…'} ${Math.round(p * 100)}%` + (eta != null ? ` · about ${eta >= 60 ? Math.ceil(eta / 60) + ' min' : Math.ceil(eta) + ' s'} left` : '');
        },
      });
      if (!out) return;
      const secs = (performance.now() - t0) / 1000;
      if (engine.duration > 5 && opt.fps === 30) { try { speeds[opt.res] = +(engine.duration / secs).toFixed(2); localStorage.setItem('clipforge.speed', JSON.stringify(speeds)); } catch (e) { /* ignore */ } }
      resultUrl = URL.createObjectURL(out.blob);
      try { const hist = JSON.parse(localStorage.getItem('clipforge.history') || '[]'); hist.unshift({ name: state.project.name || 'video', at: Date.now(), res: out.w + '×' + out.h, mb: +(out.blob.size / 1048576).toFixed(1), dur: +engine.duration.toFixed(1) }); localStorage.setItem('clipforge.history', JSON.stringify(hist.slice(0, 30))); } catch (e) { /* ignore */ }
      body.replaceChildren(
        h('h3', {}, out.saved ? 'Saved to your computer' : 'Your video is ready'),
        h('div', { class: 'sub' }, `${out.saved ? out.saved + ' · ' : ''}${out.w}×${out.h} · ${(out.blob.size / 1048576).toFixed(1)} MB · ${out.ext.toUpperCase()} · rendered in ${secs >= 60 ? Math.floor(secs / 60) + ' min ' + Math.round(secs % 60) + ' s' : secs.toFixed(0) + ' s'}`),
        h('video', { src: resultUrl, controls: true }),
        h('div', { class: 'foot' },
          h('button', { class: 'btn', onclick: close }, 'Close'),
          out.saved ? null : h('button', { class: 'btn primary', onclick: () => download(out.blob, `${fileName()}.${out.ext}`) }, icon('download', 15), 'Download')),
        credit());
    } catch (e) {
      body.replaceChildren(
        h('h3', {}, 'Export failed'),
        h('div', { class: 'sub' }, e.message),
        h('div', { class: 'foot' }, h('button', { class: 'btn', onclick: close }, 'Close')));
    }
  }

  bg.addEventListener('pointerdown', (e) => { if (e.target === bg && !abort) close(); });
  showOptions();
}
