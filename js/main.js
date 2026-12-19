import {
  state, on, reset, newProject, emit, undo, redo, splitAtTime, deleteSelected, duplicateSelected,
  copySelected, pasteAt, trimToTime, select, RATIOS,
} from './store.js';
import { engine } from './engine.js';
import { loadProject, saveProject, allMedia } from './storage.js';
import { debounce, toast } from './util.js';
import { addFiles } from './actions.js';
import { mountHeader } from './header.js';
import { mountPanels } from './panels.js';
import { mountPreview } from './preview.js';
import { mountInspector } from './inspector.js';
import { mountTimeline } from './timeline.js';
import { openExport } from './exportDialog.js';

const $ = (id) => document.getElementById(id);

async function restore() {
  const saved = loadProject();
  if (!saved || !Array.isArray(saved.clips)) return;
  try {
    const recs = await allMedia();
    for (const r of recs) {
      state.media[r.id] = { ...r, url: URL.createObjectURL(r.blob) };
    }
    const base = newProject();
    saved.style = { ...base.style, ...saved.style };
    if (!RATIOS[saved.ratio]) saved.ratio = saved.ratio === '4:5' ? '3:4' : '16:9';
    reset({ ...base, ...saved });
    // drop clips whose media is gone
    state.project.clips = state.project.clips.filter((c) => c.board || c.vgen || state.media[c.mediaId]);
  } catch (e) {
    console.warn('Could not restore project', e);
  }
}

function boot() {
  mountHeader($('header'));
  mountPanels($('tabs'), $('panel'));
  mountPreview($('stage'));
  mountInspector($('inspector'));
  mountTimeline($('timeline'));

  const save = debounce(() => saveProject(state.project), 400);
  on(['project', 'style', 'meta'], save);

  // drag & drop import anywhere
  let depth = 0;
  window.addEventListener('dragenter', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { depth++; document.body.classList.add('dragging'); } });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) document.body.classList.remove('dragging'); });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); depth = 0; document.body.classList.remove('dragging');
    if (e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]);
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select';
    const mod = e.ctrlKey || e.metaKey;
    const fps = state.project.fps || 30;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    else if (mod && e.key.toLowerCase() === 'e') { e.preventDefault(); openExport(); }
    else if (mod && e.key.toLowerCase() === 'a' && !typing) { e.preventDefault(); state.project.clips.forEach((c) => select({ type: 'clip', id: c.id })); }
    else if (typing) return;
    else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); if (!duplicateSelected()) toast('Select a clip or caption first.'); }
    else if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); copySelected(); }
    else if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); pasteAt(engine.time); }
    else if (e.code === 'Space') { e.preventDefault(); engine.toggle(); }
    else if (e.key === 's' || e.key === 'S') { if (!splitAtTime(engine.time)) toast('Place the playhead over the clip you want to split.'); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); engine.seek(engine.time - (e.shiftKey ? 1 : 1 / fps)); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); engine.seek(engine.time + (e.shiftKey ? 1 : 1 / fps)); }
    // J/K/L shuttle: J = rewind, K = pause, L = play
    else if (e.key === 'j' || e.key === 'J') { engine.pause(); engine.seek(Math.max(0, engine.time - (e.shiftKey ? 5 : 1))); }
    else if (e.key === 'k' || e.key === 'K') { engine.pause(); }
    else if (e.key === 'l' || e.key === 'L') { engine.play(); }
    // Home / End: jump to start / end
    else if (e.key === 'Home') { e.preventDefault(); engine.seek(0); }
    else if (e.key === 'End') { e.preventDefault(); engine.seek(engine.duration); }
    // Q / W: trim in / out at playhead
    else if (e.key === 'q' || e.key === 'Q') { if (!trimToTime('start', engine.time)) toast('Place the playhead inside a clip to trim.'); }
    else if (e.key === 'w' || e.key === 'W') { if (!trimToTime('end', engine.time)) toast('Place the playhead inside a clip to trim.'); }
    // M: mute / unmute audio track
    else if (e.key === 'm' || e.key === 'M') { state.project.mute = { video: false, audio: false, ...state.project.mute }; state.project.mute.audio = !state.project.mute.audio; emit('project'); }
    // Escape: deselect
    else if (e.key === 'Escape') { select(null); }
    // +/-: zoom timeline
    else if (e.key === '=' || e.key === '+') { state.zoom = Math.min(320, state.zoom * 1.3); emit('zoom'); }
    else if (e.key === '-' || e.key === '_') { state.zoom = Math.max(4, state.zoom / 1.3); emit('zoom'); }
  });

  // test hook for automated checks
  window.__clipforge = { state, engine };
}

restore().finally(() => {
  boot();
  emit('project');
});

