// Auto captions: decode audio -> Whisper (in a Web Worker) -> word timestamps -> caption lines.
import { state, emit, checkpoint } from './store.js';
import { uid } from './util.js';

let worker = null;
let seq = 0;
const decoded = new Map(); // mediaId -> Float32Array (16 kHz mono)
const WORKER = 'https://clipforge-proxy.clipforge-arshan5-6426.workers.dev';

// Cloud transcription (AssemblyAI, proxied so no one needs their own key): faster than the in-browser model
// below and often more accurate, but needs internet and sends the audio off-device. Opt-in; offline stays default.
async function transcribeCloud(media, language) {
  const startRes = await fetch(`${WORKER}/transcribe?lang=${encodeURIComponent(language || 'auto')}`, { method: 'POST', body: media.blob });
  if (!startRes.ok) throw new Error('Could not reach cloud transcription. Try again, or turn off "Cloud transcription" below.');
  const started = await startRes.json();
  if (started.error) throw new Error(started.error);
  for (let i = 0; i < 180; i++) {
    const pollRes = await fetch(`${WORKER}/transcribe?id=${encodeURIComponent(started.id)}`);
    const job = await pollRes.json();
    if (job.status === 'completed') return job.words || [];
    if (job.status === 'error') throw new Error(job.error || 'Cloud transcription failed.');
    setCap({ status: 'Transcribing in the cloud…', progress: -1 });
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('Cloud transcription timed out.');
}

function setCap(patch) {
  Object.assign(state.cap, patch);
  emit('cap-status');
}

function getWorker() {
  if (!worker) worker = new Worker(new URL('./whisper.worker.js', import.meta.url), { type: 'module' });
  return worker;
}

async function decodeTo16k(media) {
  if (decoded.has(media.id)) return decoded.get(media.id);
  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  let audio;
  try {
    audio = await ac.decodeAudioData(await media.blob.arrayBuffer());
  } catch (e) {
    throw new Error(`Could not read the audio of "${media.name}". Try an MP3, WAV, M4A or MP4 file.`);
  } finally {
    ac.close();
  }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const out = (await off.startRendering()).getChannelData(0);
  decoded.set(media.id, out);
  return out;
}

function runWhisper(audio, language) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    const id = ++seq;
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'download') {
        const pct = m.total ? Math.round((m.loaded / m.total) * 100) : 0;
        setCap({ status: `Downloading AI model… ${pct}% (first time only)`, progress: pct / 100 });
      } else if (m.type === 'status') {
        setCap({ status: m.text, progress: -1 });
      } else if (m.type === 'result' && m.id === id) {
        resolve(m);
      } else if (m.type === 'error' && m.id === id) {
        reject(new Error(m.message));
      }
    };
    w.onerror = (e) => reject(new Error('The AI worker failed to start: ' + (e.message || 'check your internet connection.')));
    w.postMessage({ type: 'run', id, model: state.cap.model, gpu: state.cap.gpu, audio, language }, [audio.buffer]);
  });
}

// Turn Whisper word chunks into short caption lines.
export function groupWords(chunks, offset, perLine) {
  const words = [];
  for (const c of chunks) {
    const text = String(c.text || '').trim();
    if (!text) continue;
    let [s, e] = c.timestamp || [0, 0];
    if (s == null) s = words.length ? words[words.length - 1].end : 0;
    if (e == null || e < s) e = s + 0.35;
    const prev = words[words.length - 1];
    if (prev && s < prev.end) s = prev.end;
    if (e <= s) e = s + 0.08;
    words.push({ text, start: s + offset, end: e + offset });
  }
  const caps = [];
  let cur = [];
  const flush = () => {
    if (!cur.length) return;
    caps.push({
      id: uid(), kind: 'caption', start: cur[0].start, end: cur[cur.length - 1].end,
      text: cur.map((w) => w.text).join(' '), words: cur,
    });
    cur = [];
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = cur[cur.length - 1];
    if (prev && w.start - prev.end > 0.7) flush();
    cur.push(w);
    const chars = cur.reduce((a, x) => a + x.text.length + 1, 0);
    const endsSentence = /[.!?…。]$/.test(w.text);
    if (cur.length >= perLine || chars > 34 || (endsSentence && cur.length >= 2)) flush();
  }
  flush();
  // keep each caption on screen until just before the next one starts
  for (let i = 0; i < caps.length; i++) {
    const next = caps[i + 1];
    const room = next ? Math.max(0, next.start - caps[i].end) : 0.4;
    caps[i].end += Math.min(0.35, room * 0.8);
  }
  return caps;
}

export async function generateCaptions() {
  if (state.cap.busy) return;
  const clips = state.project.clips;
  let sources = clips.filter((c) => c.track === 'audio');
  if (!sources.length) sources = clips.filter((c) => c.track === 'video' && state.media[c.mediaId]?.kind === 'video');
  if (!sources.length) throw new Error('Add a video or audio file to the timeline first.');

  setCap({ busy: true, status: 'Reading audio…', progress: -1 });
  try {
    const all = [];
    for (let i = 0; i < sources.length; i++) {
      const clip = sources[i];
      const media = state.media[clip.mediaId];
      if (state.cap.cloud) {
        setCap({ status: `Uploading audio ${i + 1}/${sources.length} to the cloud…`, progress: -1 });
        const words = await transcribeCloud(media, state.cap.language);
        const chunks = words
          .filter((w) => w.start >= clip.inPoint && w.start < clip.inPoint + clip.duration)
          .map((w) => ({ text: w.text, timestamp: [w.start - clip.inPoint, w.end - clip.inPoint] }));
        all.push(...groupWords(chunks, clip.start, state.cap.wordsPerLine));
        continue;
      }
      setCap({ status: `Reading audio ${i + 1}/${sources.length}…`, progress: -1 });
      const full = await decodeTo16k(media);
      const a = Math.floor(clip.inPoint * 16000);
      const b = Math.min(full.length, Math.floor((clip.inPoint + clip.duration) * 16000));
      const slice = full.slice(a, b);
      setCap({ status: 'Starting the AI model…', progress: -1 });
      const res = await runWhisper(slice, state.cap.language);
      all.push(...groupWords(res.chunks, clip.start, state.cap.wordsPerLine));
    }
    checkpoint();
    state.project.captions = state.project.captions.filter((c) => c.kind !== 'caption').concat(all);
    state.selection = null;
    emit('project'); emit('selection');
    setCap({ busy: false, status: all.length ? `Done: ${all.length} captions created.` : 'No speech found in this audio.', progress: 1 });
    return all.length;
  } catch (e) {
    setCap({ busy: false, status: 'Error: ' + e.message, progress: 0 });
    throw e;
  }
}
