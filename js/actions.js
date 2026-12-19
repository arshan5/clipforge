// High-level user actions shared by several UI parts.
import { state, emit, addMediaToTimeline, addMediaBatch, addCaption, setWordsFromText, newProjectState } from './store.js';
import { importFile } from './media.js';
import { generateCaptions } from './transcribe.js';
import { clearMedia, clearProject } from './storage.js';
import { toast, download } from './util.js';
import { engine } from './engine.js';

export function setTab(tab) {
  state.tab = tab;
  emit('tab');
}

export async function runCaptions() {
  setTab('captions');
  try {
    const n = await generateCaptions();
    toast(n ? `Done! ${n} captions created. Edit them on the left.` : 'No speech was found in this audio.', 4500);
  } catch (e) {
    toast(e.message, 7000);
  }
}

// opts.forceAdd: put every file on the timeline. opts.track: 'audio' | 'video'.
// Audio files always go to the library only (unless forceAdd), so the user drags them to the timeline.
export async function addFiles(files, opts = {}) {
  const wasEmpty = state.project.clips.length === 0;
  let addedPlayable = false;
  let first = true;
  let audioCount = 0;
  for (const f of files) {
    try {
      const m = await importFile(f);
      if (opts.forceAdd || (wasEmpty && first && m.kind !== 'audio')) {
        addMediaToTimeline(m.id, opts.track);
        if (m.kind !== 'image') addedPlayable = true;
      }
      if (m.kind === 'audio') audioCount++;
      first = false;
    } catch (e) {
      toast(e.message, 5000);
    }
  }
  engine.seek(0);
  if (audioCount && !opts.forceAdd) toast('Audio added to your library. Drag it to the timeline or click \u002B to add it.', 4000);
  const hasCaps = state.project.captions.some((c) => c.kind === 'caption');
  if (addedPlayable && state.cap.auto && !hasCaps && !state.cap.busy) {
    toast('Media added. Creating captions automatically…', 3000);
    runCaptions();
  }
}

export function pickFiles(accept, cb) {
  const input = document.getElementById('file-input');
  input.accept = accept;
  input.value = '';
  input.onchange = () => { if (input.files.length) cb([...input.files]); };
  input.click();
}

// Builds a small demo project (3 generated scenes + demo captions) so people can try the editor instantly.
export async function loadSample() {
  const p = state.project;
  if ((p.clips.length || p.captions.length) && !confirm('Load the sample project? It replaces your current project.')) return;
  engine.pause();
  engine.seek(0);
  await resetProject(true);
  const scenes = [
    ['#ff7a45', '#7c3aed', 'Scene 1'],
    ['#06b6d4', '#2563eb', 'Scene 2'],
    ['#f59e0b', '#db2777', 'Scene 3'],
  ];
  const ids = [];
  for (const [a, b, label] of scenes) {
    const c = document.createElement('canvas');
    c.width = 1280; c.height = 720;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1280, 720);
    g.addColorStop(0, a); g.addColorStop(1, b);
    x.fillStyle = g; x.fillRect(0, 0, 1280, 720);
    x.fillStyle = 'rgba(255,255,255,.14)';
    x.beginPath(); x.arc(1050, 180, 230, 0, 7); x.fill();
    x.beginPath(); x.arc(180, 620, 170, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,.8)';
    x.font = '700 60px Montserrat, Arial'; x.textAlign = 'center';
    x.fillText(label, 640, 150);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
    const m = await importFile(new File([blob], `${label}.jpg`, { type: 'image/jpeg' }));
    ids.push(m.id);
  }
  addMediaBatch(ids, 0);
  const lines = [
    [0.4, 3.4, 'Welcome to ClipForge by Arshan'],
    [5.0, 8.4, 'Upload audio and get captions'],
    [10.0, 13.6, 'Made by Arshan 03003412187'],
  ];
  for (const [s, e, text] of lines) {
    const it = addCaption(s, 'caption', text, e - s);
    it.end = e;
    it.words = []; // re-spread the words over the real duration
    setWordsFromText(it);
  }
  state.selection = null;
  state.project.name = 'Sample project';
  emit('project'); emit('selection');
  engine.seek(1.5);
  toast('Sample project loaded.');
}

export async function resetProject(silent) {
  if (silent !== true && !confirm('Start a new project? Your current project and imported media will be cleared.')) return;
  engine.pause();
  engine.seek(0);
  for (const m of Object.values(state.media)) { try { URL.revokeObjectURL(m.url); } catch (e) { /* ignore */ } }
  newProjectState();
  await clearMedia().catch(() => {});
  clearProject();
}

export function downloadProject() {
  const data = JSON.stringify(state.project, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const name = (state.project.name || 'project').replace(/[^\w\- ]+/g, '').trim() || 'project';
  download(blob, name + '.clipforge');
  toast('Project saved to file.');
}

export function loadProjectFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.clipforge,.json';
  inp.onchange = () => {
    const f = inp.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const proj = JSON.parse(r.result);
        if (!proj.clips || !proj.captions) { toast('Invalid project file.', 4000); return; }
        engine.pause();
        engine.seek(0);
        state.project = proj;
        if (!state.project.overlays) state.project.overlays = [];
        emit('project'); emit('selection'); emit('style');
        toast('Project loaded from file.');
      } catch (e) { toast('Could not read the project file.', 4000); }
    };
    r.readAsText(f);
  };
  inp.click();
}
