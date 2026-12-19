// Importing files: detect type, read duration/size, make a thumbnail and a waveform.
import { uid } from './util.js';
import { state, emit } from './store.js';
import { putMedia } from './storage.js';

export function kindOf(file) {
  const t = file.type || '';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  if (t.startsWith('image/')) return 'image';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'weba'].includes(ext)) return 'audio';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
  return null;
}

function probeVideo(url) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'auto'; v.muted = true; v.playsInline = true; v.src = url;
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      let thumb = null;
      try {
        const c = document.createElement('canvas');
        const ar = v.videoWidth / v.videoHeight || 16 / 9;
        c.height = 90; c.width = Math.round(90 * ar);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        thumb = c.toDataURL('image/jpeg', 0.7);
      } catch (e) { /* ignore */ }
      resolve({ duration: v.duration, width: v.videoWidth, height: v.videoHeight, thumb });
    };
    v.onloadedmetadata = () => {
      if (!isFinite(v.duration)) { v.currentTime = 1e6; return; } // webm without duration
      v.currentTime = Math.min(1, v.duration / 3);
    };
    v.onseeked = () => {
      if (!isFinite(v.duration) || v.duration > 1e5) return;
      finish();
    };
    v.ondurationchange = () => { if (isFinite(v.duration) && v.duration < 1e5 && v.currentTime > 1e5) v.currentTime = 0.5; };
    v.onerror = () => reject(new Error('This video format cannot be read by the browser.'));
    setTimeout(() => { if (!done && v.readyState >= 2) finish(); }, 6000);
  });
}

function probeAudio(url) {
  return new Promise((resolve, reject) => {
    const a = document.createElement('audio');
    a.preload = 'metadata'; a.src = url;
    a.onloadedmetadata = () => resolve({ duration: a.duration });
    a.onerror = () => reject(new Error('This audio format cannot be read by the browser.'));
  });
}

function probeImage(url) {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => {
      const c = document.createElement('canvas');
      c.height = 90; c.width = Math.round((90 * i.naturalWidth) / i.naturalHeight);
      c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
      resolve({ duration: 0, width: i.naturalWidth, height: i.naturalHeight, thumb: c.toDataURL('image/jpeg', 0.7) });
    };
    i.onerror = () => reject(new Error('Cannot read this image.'));
    i.src = url;
  });
}

export async function computePeaks(blob, duration) {
  if (blob.size > 400 * 1024 * 1024) return null;
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    ac.close();
    const ch = buf.getChannelData(0);
    const n = Math.max(60, Math.min(3000, Math.round(duration * 30)));
    const step = Math.max(1, Math.floor(ch.length / n));
    const out = [];
    for (let i = 0; i < n; i++) {
      let m = 0;
      const s = i * step, e = Math.min(ch.length, s + step);
      for (let j = s; j < e; j += Math.max(1, Math.floor(step / 40))) m = Math.max(m, Math.abs(ch[j]));
      out.push(+m.toFixed(3));
    }
    const max = Math.max(...out, 0.001);
    return out.map((v) => +(v / max).toFixed(3));
  } catch (e) {
    return null; // no audio track or unsupported codec
  }
}

export async function importFile(file) {
  const kind = kindOf(file);
  if (!kind) throw new Error(`"${file.name}" is not a video, audio or image file.`);
  const url = URL.createObjectURL(file);
  const info = kind === 'video' ? await probeVideo(url) : kind === 'audio' ? await probeAudio(url) : await probeImage(url);
  const m = {
    id: uid(), name: file.name, kind, url, blob: file, size: file.size,
    duration: info.duration || 0, width: info.width, height: info.height, thumb: info.thumb || null, peaks: null,
  };
  state.media[m.id] = m;
  emit('media');
  if (kind !== 'image') {
    computePeaks(file, m.duration).then((p) => { m.peaks = p; putMedia(m); emit('media'); });
  }
  putMedia(m).catch(() => {});
  return m;
}
