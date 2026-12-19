// Runs Whisper speech-to-text fully inside the browser (no server, audio never leaves the computer).
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3';

env.allowLocalModels = false;

let asr = null;
let loadedKey = '';
const files = {};

function onProgress(p) {
  if (p.status === 'progress' && p.file) {
    files[p.file] = { loaded: p.loaded || 0, total: p.total || 0 };
    let l = 0, t = 0;
    for (const f of Object.values(files)) { l += f.loaded; t += f.total; }
    postMessage({ type: 'download', loaded: l, total: t });
  }
}

async function load(model, gpu) {
  const key = model + '|' + gpu;
  if (asr && loadedKey === key) return gpu;
  asr = null;
  for (const k of Object.keys(files)) delete files[k];
  if (gpu && self.navigator && self.navigator.gpu) {
    try {
      postMessage({ type: 'status', text: 'Loading Whisper on GPU…' });
      asr = await pipeline('automatic-speech-recognition', model, {
        device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback: onProgress,
      });
      loadedKey = key;
      return true;
    } catch (e) {
      postMessage({ type: 'status', text: 'GPU not available, using CPU…' });
    }
  }
  asr = await pipeline('automatic-speech-recognition', model, { device: 'wasm', progress_callback: onProgress });
  loadedKey = model + '|false';
  return false;
}

self.onmessage = async (e) => {
  const { type, id, model, gpu, audio, language } = e.data;
  if (type !== 'run') return;
  try {
    let usedGpu = await load(model, gpu);
    postMessage({ type: 'status', text: 'Listening to the audio…' });
    const opts = { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5, task: 'transcribe' };
    if (language && language !== 'auto') opts.language = language;
    let out;
    try {
      out = await asr(audio, opts);
    } catch (err) {
      if (!usedGpu) throw err;
      // GPU run failed: retry on CPU
      asr = null;
      postMessage({ type: 'status', text: 'GPU failed, retrying on CPU…' });
      await load(model, false);
      out = await asr(audio, opts);
    }
    postMessage({ type: 'result', id, chunks: out.chunks || [], text: out.text || '' });
  } catch (err) {
    postMessage({ type: 'error', id, message: String((err && err.message) || err) });
  }
};
