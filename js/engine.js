// Playback clock, canvas compositing (video + captions) and video export.
import { state, activeClip, projectDuration, RATIOS } from './store.js';
import { drawCaption } from './captionRender.js';
import { drawBoard } from './cinematicRender.js';
import { drawGenScene } from './sceneGen.js';
import { drawOverlay, drawEffect } from './overlayRender.js';
import { FastVideo } from './fastVideo.js';

export const FILTERS = {
  none: 'none',
  mono: 'grayscale(1)',
  sepia: 'sepia(0.8)',
  warm: 'sepia(0.25) saturate(1.3) hue-rotate(-10deg)',
  cool: 'saturate(1.1) hue-rotate(15deg) brightness(1.03)',
  vivid: 'saturate(1.6) contrast(1.1)',
  vintage: 'sepia(0.4) contrast(0.9) brightness(1.1) saturate(0.8)',
  cinema: 'contrast(1.2) saturate(0.85) brightness(0.92)',
  fade: 'contrast(0.85) brightness(1.1) saturate(0.8)',
  dreamy: 'brightness(1.12) contrast(0.88) saturate(1.25) sepia(0.12)',
  noir: 'grayscale(1) contrast(1.35) brightness(0.9)',
  cyber: 'saturate(1.5) hue-rotate(-30deg) contrast(1.15)',
  sunrise: 'sepia(0.3) saturate(1.5) hue-rotate(-15deg) brightness(1.08)',
  arctic: 'saturate(0.85) hue-rotate(20deg) brightness(1.1) contrast(1.05)',
};

// Give the UI a turn without the 4ms+ clamping of setTimeout (and without background-tab throttling).
const yieldChan = new MessageChannel();
export function yieldNow() {
  return new Promise((res) => { yieldChan.port1.onmessage = () => res(); yieldChan.port2.postMessage(0); });
}

export function canvasSize(ratio, shortEdge) {
  const [rw, rh] = RATIOS[ratio] || [16, 9];
  const even = (n) => Math.round(n / 2) * 2;
  return rw >= rh ? { w: even((shortEdge * rw) / rh), h: shortEdge } : { w: shortEdge, h: even((shortEdge * rh) / rw) };
}

// Firefox's H.264 VideoEncoder can hand back chunks in the Annex B bytestream (start-code-delimited NALs)
// with no decoderConfig/description at all, instead of the AVCC (length-prefixed) format + out-of-band SPS/PPS
// that mp4-muxer needs - that mismatch is what crashes export with "decoderConfig is null". Fixed by reading the
// SPS/PPS Firefox still embeds in-stream and converting each chunk to AVCC ourselves.
export function splitAnnexB(bytes) {
  const starts = [];
  for (let i = 0; i + 2 < bytes.length; i++) {
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) starts.push({ at: i, len: 3 });
    else if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 0 && i + 3 < bytes.length && bytes[i + 3] === 1) { starts.push({ at: i, len: 4 }); i += 3; }
  }
  if (!starts.length) return null;
  const nals = [];
  for (let i = 0; i < starts.length; i++) {
    const begin = starts[i].at + starts[i].len;
    const end = i + 1 < starts.length ? starts[i + 1].at : bytes.length;
    if (end > begin) nals.push(bytes.subarray(begin, end));
  }
  return nals;
}

export function toLengthPrefixed(nals) {
  let total = 0;
  for (const n of nals) total += 4 + n.length;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let o = 0;
  for (const n of nals) { view.setUint32(o, n.length, false); out.set(n, o + 4); o += 4 + n.length; }
  return out;
}

// Builds a minimal AVCDecoderConfigurationRecord (the "avcC" box payload) from one SPS and one PPS NAL.
export function buildAvcDescription(sps, pps) {
  if (!sps || sps.length < 4 || !pps) return null;
  const out = new Uint8Array(6 + 2 + sps.length + 1 + 2 + pps.length);
  out[0] = 1; out[1] = sps[1]; out[2] = sps[2]; out[3] = sps[3]; out[4] = 0xff; out[5] = 0xe0 | 1;
  const view = new DataView(out.buffer);
  let o = 6;
  view.setUint16(o, sps.length, false); o += 2; out.set(sps, o); o += sps.length;
  out[o] = 1; o += 1;
  view.setUint16(o, pps.length, false); o += 2; out.set(pps, o); o += pps.length;
  return out;
}

const DEFAULT_COLOR_SPACE = { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'bt709', fullRange: false };

// If a chunk already has a proper decoderConfig.description, returns it unchanged. Otherwise, if it looks like
// an Annex B bytestream, rewrites it to AVCC and (on a keyframe) builds the description from the in-band SPS/PPS.
// fallbackDurationUs (microseconds) is used when the encoder itself didn't supply a duration - mp4-muxer
// requires a real, non-negative number here and some encoders (seen on Firefox) leave it null.
export function fixAvcChunk(chunk, meta, w, h, fallbackDurationUs) {
  if (meta && meta.decoderConfig && meta.decoderConfig.description && typeof chunk.duration === 'number' && chunk.duration >= 0) return { chunk, meta };
  const raw = new Uint8Array(chunk.byteLength);
  chunk.copyTo(raw);
  const isAnnexB = raw.length > 3 && raw[0] === 0 && raw[1] === 0 && (raw[2] === 1 || (raw[2] === 0 && raw[3] === 1));
  const duration = (typeof chunk.duration === 'number' && chunk.duration >= 0) ? chunk.duration : fallbackDurationUs;
  if (!isAnnexB) {
    if (duration === chunk.duration) return { chunk, meta };
    const copy = new Uint8Array(chunk.byteLength);
    chunk.copyTo(copy);
    return { chunk: new EncodedVideoChunk({ type: chunk.type, timestamp: chunk.timestamp, duration, data: copy }), meta };
  }
  const nals = splitAnnexB(raw) || [];
  let description = null;
  if (chunk.type === 'key') {
    let sps = null, pps = null;
    for (const nal of nals) {
      const type = nal[0] & 0x1f;
      if (type === 7 && !sps) sps = nal;
      else if (type === 8 && !pps) pps = nal;
    }
    description = buildAvcDescription(sps, pps);
  }
  const data = toLengthPrefixed(nals);
  const fixedChunk = new EncodedVideoChunk({ type: chunk.type, timestamp: chunk.timestamp, duration, data });
  const fixedMeta = description
    ? { decoderConfig: { codec: 'avc1', codedWidth: w, codedHeight: h, description, colorSpace: DEFAULT_COLOR_SPACE } }
    : meta;
  return { chunk: fixedChunk, meta: fixedMeta };
}

function drawCover(ctx, src, sw, sh, w, h, fit) {
  const s = fit === 'contain' ? Math.min(w / sw, h / sh) : Math.max(w / sw, h / sh);
  const dw = sw * s, dh = sh * s;
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

// Ken Burns style motion for a clip (set by AI Scenes): slow zoom or pan across the clip's length.
function applyMotion(ctx, clip, t, w, h) {
  const m = clip.motion;
  if (!m || !m.type || m.type === 'none') return;
  const amt = m.amt == null ? 0.18 : m.amt;
  const pr = Math.min(1, Math.max(0, (t - clip.start) / Math.max(0.01, clip.duration)));
  const mx = (amt * w) / 2, my = (amt * h) / 2;
  let s = 1, dx = 0, dy = 0;
  switch (m.type) {
    case 'zoomIn': s = 1 + amt * pr; break;
    case 'zoomOut': s = 1 + amt * (1 - pr); break;
    case 'panLeft': s = 1 + amt; dx = mx * (1 - 2 * pr); break;
    case 'panRight': s = 1 + amt; dx = -mx * (1 - 2 * pr); break;
    case 'panUp': s = 1 + amt; dy = my * (1 - 2 * pr); break;
    case 'panDown': s = 1 + amt; dy = -my * (1 - 2 * pr); break;
    default: return;
  }
  ctx.translate(w / 2 + dx, h / 2 + dy);
  ctx.scale(s, s);
  ctx.translate(-w / 2, -h / 2);
}

class Engine {
  constructor() {
    this.time = 0;
    this.playing = false;
    this.last = 0;
    this.canvas = null;
    this.listeners = new Set();
    this.video = document.createElement('video');
    this.video.playsInline = true; this.video.preload = 'auto';
    this.audio = document.createElement('audio');
    this.audio.preload = 'auto';
    this.vId = null; this.aId = null;
    this.images = new Map();
    this.bufs = new WeakMap();
    this.boxes = new Map();
    this.exportCanvas = null;
    requestAnimationFrame(this.loop);
  }

  onFrame(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  ensureAudio() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ac = new AC();
    this.recDest = this.ac.createMediaStreamDestination();
    this.vGain = this.ac.createGain();
    this.aGain = this.ac.createGain();
    this.ac.createMediaElementSource(this.video).connect(this.vGain);
    this.ac.createMediaElementSource(this.audio).connect(this.aGain);
    for (const g of [this.vGain, this.aGain]) { g.connect(this.ac.destination); g.connect(this.recDest); }
    if (this.ac.state === 'suspended') this.ac.resume();
  }

  get duration() { return projectDuration(); }

  play() {
    this.ensureAudio();
    if (this.time >= this.duration - 0.05) this.time = 0;
    this.playing = true;
    this.last = 0;
  }
  pause() {
    this.playing = false;
    this.video.pause(); this.audio.pause();
  }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t) {
    this.time = Math.max(0, Math.min(t, Math.max(this.duration, 0)));
  }

  loop = (now) => {
    requestAnimationFrame(this.loop);
    if (this.offline) { this.listeners.forEach((fn) => fn()); return; } // frame-accurate export is running
    const dt = this.last ? Math.min(0.12, (now - this.last) / 1000) : 0;
    this.last = now;
    if (this.playing) {
      this.time += dt;
      const end = this.duration;
      if (this.time >= end) { this.time = end; this.pause(); }
    }
    try {
      this.sync();
      this.render();
    } catch (e) { console.error(e); }
    this.listeners.forEach((fn) => fn());
  };

  syncEl(el, clip, idKey, gain) {
    const media = clip && state.media[clip.mediaId];
    if (!clip || !media || media.kind === 'image') {
      if (!el.paused) el.pause();
      this[idKey] = null;
      return;
    }
    const t = Math.min(this.time, this.duration - 0.0005);
    const spd = clip.speed ?? 1;
    const target = clip.inPoint + (t - clip.start) * spd;
    const muted = state.project.mute && state.project.mute[clip.track];
    const vol = muted ? 0 : Math.max(0, clip.volume ?? 1);
    if (gain) gain.gain.value = vol; else el.volume = Math.min(1, vol);
    if (el.dataset.src !== media.url) {
      el.dataset.src = media.url;
      el.src = media.url;
      el._want = -1;
    }
    const changed = this[idKey] !== clip.id;
    this[idKey] = clip.id;
    if (spd !== 1 && el.playbackRate !== spd) el.playbackRate = spd;
    if (this.playing) {
      if (changed || Math.abs(el.currentTime - target) > 0.35) { el.currentTime = target; el._want = target; }
      if (el.paused) el.play().catch(() => {});
    } else {
      if (!el.paused) el.pause();
      if (el._want === undefined || Math.abs(target - el._want) > 0.02) { el.currentTime = target; el._want = target; }
    }
  }

  sync() {
    const t = Math.min(this.time, Math.max(0, this.duration - 0.0005));
    this.syncEl(this.video, activeClip('video', t), 'vId', this.vGain);
    this.syncEl(this.audio, activeClip('audio', t), 'aId', this.aGain);
  }

  getImage(url) {
    let i = this.images.get(url);
    if (!i) { i = new Image(); i.src = url; this.images.set(url, i); }
    return i;
  }

  getBuf(canvas, w, h) {
    let b = this.bufs.get(canvas);
    if (!b) { b = { c: document.createElement('canvas'), has: false }; this.bufs.set(canvas, b); }
    if (b.c.width !== w || b.c.height !== h) { b.c.width = w; b.c.height = h; b.has = false; }
    return b;
  }

  render() {
    if (this.canvas) this.drawTo(this.canvas.getContext('2d'), this.canvas.width, this.canvas.height, true);
    if (this.exportCanvas) this.drawTo(this.exportCtx, this.exportCanvas.width, this.exportCanvas.height, false);
  }

  drawTo(ctx, w, h, preview) {
    const p = state.project;
    const t = Math.min(this.time, Math.max(0, this.duration - 0.0005));
    const buf = this.getBuf(ctx.canvas, w, h);
    const bx = buf.x || (buf.x = buf.c.getContext('2d'));
    const vc = activeClip('video', t);
    const media = vc && state.media[vc.mediaId];

    if (!vc || (!media && !vc.board && !vc.vgen)) {
      const g = bx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, p.bg); g.addColorStop(1, '#000000');
      bx.filter = 'none';
      bx.fillStyle = g; bx.fillRect(0, 0, w, h);
      buf.has = true;
    } else {
      // when the clip changes, keep the last frame of the previous one: transitions blend away from it
      if (buf.lastClip !== vc.id) {
        if (buf.has && buf.lastClip) {
          if (!buf.snap) buf.snap = document.createElement('canvas');
          buf.snap.width = w; buf.snap.height = h;
          buf.snap.getContext('2d').drawImage(buf.c, 0, 0);
          buf.snapOf = buf.lastClip;
        } else buf.snapOf = null;
        buf.lastClip = vc.id;
      }
      let src = null, sw = 0, sh = 0;
      if (vc.board) {
        // Cinematic Studio board: drawn procedurally (no media file)
        if (!buf.bc) buf.bc = document.createElement('canvas');
        if (buf.bc.width !== w || buf.bc.height !== h) { buf.bc.width = w; buf.bc.height = h; }
        drawBoard(buf.bc.getContext('2d'), vc.board, t - vc.start + (vc.inPoint || 0), w, h);
        src = buf.bc; sw = w; sh = h;
      } else if (vc.vgen) {
        // AI Scenes generated scene (nature, ocean, night sky ...): drawn live, animated
        // drawn at a reduced size (soft gradients scale up cleanly) so preview and export stay fast
        const gw = Math.min(w, 704), gh = Math.max(2, Math.round((h * gw) / w));
        if (!buf.gc) buf.gc = document.createElement('canvas');
        if (buf.gc.width !== gw || buf.gc.height !== gh) { buf.gc.width = gw; buf.gc.height = gh; }
        drawGenScene(buf.gc.getContext('2d'), vc.vgen, t - vc.start + (vc.inPoint || 0), gw, gh);
        src = buf.gc; sw = gw; sh = gh;
      } else if (media.kind === 'image') {
        const im = this.getImage(media.url);
        if (im.complete && im.naturalWidth) { src = im; sw = im.naturalWidth; sh = im.naturalHeight; }
      } else if (this.xSrc && this.xSrc.id === vc.id) {
        src = this.xSrc.img; sw = this.xSrc.w; sh = this.xSrc.h; // export: decoded frame from WebCodecs
      } else if (this.vId === vc.id && this.video.readyState >= 2 && this.video.videoWidth) {
        src = this.video; sw = this.video.videoWidth; sh = this.video.videoHeight;
      }
      if (src) {
        bx.filter = 'none';
        bx.fillStyle = '#000'; bx.fillRect(0, 0, w, h);
        const tr = this.transitionAt(vc, t, buf, w, h);
        if (tr && tr.out) bx.drawImage(tr.out, 0, 0, w, h);
        bx.save();
        if (tr) {
          if (tr.type === 'dissolve') bx.globalAlpha = tr.k;
          else if (tr.type === 'fade') bx.globalAlpha = tr.k >= 0.5 ? 1 : 0;
          else if (tr.type === 'slide') bx.translate((1 - tr.e) * w, 0);
          else if (tr.type === 'slideUp') bx.translate(0, (1 - tr.e) * -h);
          else if (tr.type === 'slideDown') bx.translate(0, (1 - tr.e) * h);
          else if (tr.type === 'push') bx.translate((1 - tr.e) * w, 0);
          else if (tr.type === 'wipeLeft' || tr.type === 'wipeRight' || tr.type === 'wipeUp' || tr.type === 'wipeDown') {
            bx.beginPath();
            if (tr.type === 'wipeLeft') bx.rect(0, 0, tr.e * w, h);
            else if (tr.type === 'wipeRight') bx.rect(w - tr.e * w, 0, tr.e * w, h);
            else if (tr.type === 'wipeUp') bx.rect(0, 0, w, tr.e * h);
            else bx.rect(0, h - tr.e * h, w, tr.e * h);
            bx.clip();
          }
          else if (tr.type === 'zoom') { const s = 0.5 + 0.5 * tr.e; bx.globalAlpha = tr.e; bx.translate(w / 2, h / 2); bx.scale(s, s); bx.translate(-w / 2, -h / 2); }
          else if (tr.type === 'spin') { const s = 0.5 + 0.5 * tr.e; bx.globalAlpha = tr.e; bx.translate(w / 2, h / 2); bx.rotate((1 - tr.e) * Math.PI); bx.scale(s, s); bx.translate(-w / 2, -h / 2); }
        }
        bx.filter = FILTERS[vc.filter || p.filter] || 'none';
        applyMotion(bx, vc, t, w, h);
        drawCover(bx, src, sw, sh, w, h, vc.fit);
        bx.restore();
        if (tr && tr.type === 'fade') {
          bx.fillStyle = `rgba(0,0,0,${tr.k < 0.5 ? tr.k * 2 : 2 - tr.k * 2})`;
          bx.fillRect(0, 0, w, h);
        }
        if (tr && tr.type === 'push' && tr.out) {
          bx.save(); bx.translate(-tr.e * w, 0); bx.drawImage(tr.out, 0, 0, w, h); bx.restore();
        }
        bx.filter = 'none';
        buf.has = true;
      } else if (!buf.has) {
        bx.fillStyle = '#000'; bx.fillRect(0, 0, w, h);
      }
    }
    if (!vc) buf.lastClip = null;
    ctx.drawImage(buf.c, 0, 0);

    if (preview) this.boxes.clear();
    const ovs = p.overlays || [];
    for (const o of ovs) {
      if (o.kind === 'effect' || t < o.start || t >= o.end) continue;
      const b = drawOverlay(ctx, o, t, w, h, this);
      if (preview && b) this.boxes.set(o.id, b);
    }
    for (const o of ovs) if (o.kind === 'effect' && t >= o.start && t < o.end) drawEffect(ctx, o, t, w, h);
    for (const it of p.captions) {
      if (t >= it.start && t < it.end) {
        const b = drawCaption(ctx, it, t, it.kind === 'text' && it.style ? { ...p.style, ...it.style } : p.style, w, h);
        if (preview) this.boxes.set(it.id, b);
      }
    }
  }

  // Transition into clip `vc` (set by AI Scenes): returns { type, k (0..1), e (eased), out (frame to blend away from) } during its first moments.
  transitionAt(vc, t, buf, w, h) {
    const tr = vc.transition;
    if (!tr || !tr.type || tr.type === 'none') return null;
    const tdur = Math.max(0.05, Math.min(tr.dur || 0.5, vc.duration / 2));
    const age = t - vc.start;
    if (age < 0 || age >= tdur) return null;
    const prev = state.project.clips.find((c) => c.track === 'video' && c.id !== vc.id && Math.abs(c.start + c.duration - vc.start) < 0.06);
    if (!prev) return null;
    const k = age / tdur;
    let out = null;
    if (buf.snapOf === prev.id && buf.snap) out = buf.snap;
    else {
      // scrubbing straight into the middle of a transition: rebuild the outgoing frame if it is a picture
      const pm = state.media[prev.mediaId];
      const im = pm && pm.kind === 'image' ? this.getImage(pm.url) : null;
      if (im && im.complete && im.naturalWidth) {
        if (!buf.alt) buf.alt = document.createElement('canvas');
        buf.alt.width = w; buf.alt.height = h;
        const ax = buf.alt.getContext('2d');
        ax.fillStyle = '#000'; ax.fillRect(0, 0, w, h);
        ax.filter = FILTERS[prev.filter || state.project.filter] || 'none';
        applyMotion(ax, prev, prev.start + prev.duration, w, h);
        drawCover(ax, im, im.naturalWidth, im.naturalHeight, w, h, prev.fit);
        out = buf.alt;
      }
    }
    return { type: tr.type, k, e: k * k * (3 - 2 * k), out };
  }

  snapshot() {
    return new Promise((res) => this.canvas.toBlob(res, 'image/png'));
  }

  // Frame-accurate export: renders every frame at an exact timestamp (WebCodecs), mixes the audio
  // offline, and muxes to MP4. Independent of screen speed, so audio and captions never drift.
  async exportVideo(opts) {
    if (!(window.VideoEncoder && window.AudioEncoder && window.AudioData && window.VideoFrame)) return this.exportRealtime(opts);
    return this.exportFrames(opts);
  }

  async mixAudio(dur, sr) {
    const off = new OfflineAudioContext(2, Math.max(1, Math.ceil(dur * sr)), sr);
    const cache = new Map();
    let any = false;
    for (const c of state.project.clips) {
      const m = state.media[c.mediaId];
      if (!m || m.kind === 'image') continue;
      if (!cache.has(m.id)) {
        try { cache.set(m.id, await off.decodeAudioData(await m.blob.arrayBuffer())); } catch (e) { cache.set(m.id, null); }
      }
      const buf = cache.get(m.id);
      if (!buf) continue;
      const src = off.createBufferSource();
      src.buffer = buf;
      const spd = c.speed ?? 1;
      src.playbackRate.value = spd;
      const g = off.createGain();
      const muted = state.project.mute && state.project.mute[c.track];
      g.gain.value = muted ? 0 : Math.max(0, c.volume ?? 1);
      src.connect(g); g.connect(off.destination);
      src.start(c.start, c.inPoint, c.duration * spd);
      any = true;
    }
    return any ? off.startRendering() : null;
  }

  async exportFrames({ shortEdge = 1080, fps = state.project.fps || 30, mbps = 0, fileHandle = null, onProgress, signal }) {
    const dur = this.duration;
    if (dur <= 0) throw new Error('The timeline is empty.');
    const { Muxer, ArrayBufferTarget, StreamTarget } = await import('https://cdn.jsdelivr.net/npm/mp4-muxer@5/+esm');
    const bitrate = Math.round((mbps > 0 ? mbps : shortEdge >= 1080 ? 9 : 5) * 1e6);
    const { w, h } = canvasSize(state.project.ratio, shortEdge);
    const sr = 48000;

    let aCodec = null, aMux = 'aac';
    if ((await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: 2, bitrate: 192000 })).supported) aCodec = 'mp4a.40.2';
    else if ((await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: sr, numberOfChannels: 2, bitrate: 160000 })).supported) { aCodec = 'opus'; aMux = 'opus'; }

    onProgress && onProgress(0, 'Mixing audio…');
    const mixed = aCodec ? await this.mixAudio(dur, sr) : null;

    // render frames to a canvas once; only the video encoder/muxer below are recreated if a retry is needed
    this.pause();
    this.offline = true;
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    const total = Math.ceil(dur * fps);
    let lastYield = performance.now();
    const fast = new Map(); // media id -> FastVideo | null (fast WebCodecs decoder, null = use the slow path)
    const once = (el, ev) => new Promise((res) => { const f = () => { el.removeEventListener(ev, f); res(); }; el.addEventListener(ev, f); setTimeout(f, 4000); });

    try {
      // pick codecs this browser can actually encode, preferring the GPU encoder (far faster than software x264,
      // especially for long videos). Some hardware encoders/drivers produce chunks the muxer can't use (missing
      // codec metadata) even though isConfigSupported said yes; if that happens, fall back to software and redo
      // this export once rather than failing it outright.
      for (const hwAccel of ['prefer-hardware', 'no-preference']) {
        let vCodec = null;
        for (const c of ['avc1.640032', 'avc1.64002a', 'avc1.4d0032', 'avc1.42001f']) {
          // avc: { format: 'avc' } is required here: without it some encoders (notably several hardware ones)
          // default to the Annex B bitstream and never hand back a decoderConfig/description the muxer needs,
          // which is what produced the "decoderConfig is null" export crash.
          const s = await VideoEncoder.isConfigSupported({ codec: c, width: w, height: h, bitrate: 8e6, framerate: fps, hardwareAcceleration: hwAccel, avc: { format: 'avc' } });
          if (s.supported) { vCodec = c; break; }
        }
        if (!vCodec) { if (hwAccel === 'no-preference') return await this.exportRealtime({ shortEdge, fps, mbps, onProgress, signal }); continue; }

        let writable = null, writeChain = Promise.resolve(), writeErr = null;
        if (fileHandle) writable = await fileHandle.createWritable();
        // the muxer hands us (bytes, position) pieces; write them in order, in big chunks, straight to the file
        const fileTarget = () => new StreamTarget({
          onData: (data, position) => { writeChain = writeChain.then(() => writable.write({ type: 'write', data, position })).catch((e) => { writeErr = e; }); },
          chunked: true, chunkSize: 8 * 1024 * 1024,
        });
        const muxer = new Muxer({
          target: writable ? fileTarget() : new ArrayBufferTarget(),
          video: { codec: 'avc', width: w, height: h },
          ...(mixed && aCodec ? { audio: { codec: aMux, numberOfChannels: 2, sampleRate: sr } } : {}),
          fastStart: writable ? false : 'in-memory',
        });
        let encError = null, firstChunk = true;
        const venc = new VideoEncoder({
          output: (c, m) => {
            const { chunk, meta } = fixAvcChunk(c, m, w, h, Math.round(1e6 / fps));
            // only the very first chunk is required to carry decoderConfig/description; later keyframes
            // legitimately omit it since it hasn't changed. If it's still missing here even after trying to
            // repair it (e.g. no in-band SPS/PPS to recover), that's a real encoder failure — catching it here
            // (instead of letting the muxer crash on it) is what makes the retry below reliable.
            if (firstChunk) {
              firstChunk = false;
              if (!(meta && meta.decoderConfig && meta.decoderConfig.description)) {
                if (!encError) encError = new Error('This encoder did not provide valid codec info for the video file.');
                return;
              }
            }
            muxer.addVideoChunk(chunk, meta);
          },
          error: (e) => { encError = e; },
        });

        try {
          venc.configure({ codec: vCodec, width: w, height: h, bitrate, framerate: fps, hardwareAcceleration: hwAccel, latencyMode: 'realtime', avc: { format: 'avc' } });

          if (mixed && aCodec) {
            const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { encError = e; } });
            aenc.configure({ codec: aCodec, sampleRate: sr, numberOfChannels: 2, bitrate: 192000 });
            const L = mixed.getChannelData(0), R = mixed.getChannelData(mixed.numberOfChannels > 1 ? 1 : 0);
            const step = 4800;
            for (let i = 0; i < L.length; i += step) {
              const n = Math.min(step, L.length - i);
              const data = new Float32Array(n * 2);
              data.set(L.subarray(i, i + n), 0);
              data.set(R.subarray(i, i + n), n);
              const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / sr) * 1e6), data });
              aenc.encode(ad);
              ad.close();
            }
            await aenc.flush();
            aenc.close();
          }

          for (let i = 0; i < total; i++) {
            if (signal && signal.aborted) break;
            if (encError) throw encError;
            if (writeErr) throw writeErr;
            const t = Math.min(i / fps, dur - 0.0005);
            this.time = t;
            const vc = activeClip('video', t);
            const m = vc && state.media[vc.mediaId];
            this.xSrc = null;
            if (m && m.kind === 'video') {
              let fv = fast.get(m.id);
              if (fv === undefined) { fv = await FastVideo.create(m.blob); fast.set(m.id, fv); }
              const target = vc.inPoint + (t - vc.start);
              let fr = null;
              if (fv) { try { fr = await fv.frameAt(target); } catch (e) { console.warn('fast decode failed, using slow path:', e); fv.close(); fv = null; fast.set(m.id, null); } }
              if (fv && fr) {
                this.xSrc = { id: vc.id, img: fv.drawable(fr), w: fv.width, h: fv.height };
              } else {
                // slow path: seek a <video> element for every frame
                const el = this.video;
                if (el.dataset.src !== m.url) { el.dataset.src = m.url; el.src = m.url; await once(el, 'loadeddata'); }
                if (Math.abs(el.currentTime - target) > 0.0005 || el.readyState < 2) {
                  const p = once(el, 'seeked');
                  el.currentTime = target;
                  await p;
                }
                this.vId = vc.id;
              }
            } else if (m && m.kind === 'image') {
              const im = this.getImage(m.url);
              if (!im.complete) await im.decode().catch(() => {});
            }
            for (const o of state.project.overlays || []) {
              if (o.kind !== 'image' || t < o.start || t >= o.end) continue;
              const om = state.media[o.mediaId];
              if (om) { const im = this.getImage(om.url); if (!im.complete) await im.decode().catch(() => {}); }
            }
            this.drawTo(ctx, w, h, false);
            const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps) });
            venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
            frame.close();
            // backpressure from the encoder itself (no timer clamping), yield to the UI ~12x a second
            while (venc.encodeQueueSize > 14) await new Promise((r) => { venc.addEventListener('dequeue', r, { once: true }); setTimeout(r, 40); });
            const now = performance.now();
            if (now - lastYield > 80) {
              onProgress && onProgress(i / total, 'Rendering frames…');
              await yieldNow();
              lastYield = performance.now();
            }
          }
          if (signal && signal.aborted) { venc.close(); if (writable) await writable.abort().catch(() => {}); return null; }
          await venc.flush();
          venc.close();
          if (encError) throw encError;
          muxer.finalize();
          if (writable) { await writeChain; if (writeErr) throw writeErr; await writable.close(); }
          onProgress && onProgress(1, 'Done');
          if (fileHandle) return { blob: await fileHandle.getFile(), ext: 'mp4', w, h, saved: fileHandle.name };
          return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', w, h };
        } catch (e) {
          try { venc.close(); } catch (e2) { /* already closed/errored */ }
          if (writable) await writable.abort().catch(() => {});
          if (hwAccel === 'prefer-hardware') {
            console.warn('Hardware-accelerated export failed, retrying with the software encoder:', e);
            onProgress && onProgress(0, 'The hardware encoder had a problem — retrying without it…');
            continue;
          }
          throw e;
        }
      }
    } finally {
      this.offline = false;
      this.vId = null;
      this.xSrc = null;
      for (const fv of fast.values()) if (fv) fv.close();
      this.seek(0);
    }
  }

  // Fallback for browsers without WebCodecs: records the timeline in real time.
  async exportRealtime({ shortEdge = 1080, fps = state.project.fps || 30, mbps = 0, onProgress, signal }) {
    this.ensureAudio();
    const { w, h } = canvasSize(state.project.ratio, shortEdge);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    this.exportCanvas = c;
    this.exportCtx = c.getContext('2d');
    const stream = c.captureStream(fps);
    this.recDest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const mimes = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = mimes.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
    if (!mime) throw new Error('This browser cannot record video. Please use Chrome or Edge.');
    const rec = new MediaRecorder(stream, {
      mimeType: mime, videoBitsPerSecond: Math.round((mbps > 0 ? mbps : shortEdge >= 1080 ? 10 : 6) * 1e6), audioBitsPerSecond: 192000,
    });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { rec.onstop = r; });

    this.pause();
    this.seek(0);
    await new Promise((r) => setTimeout(r, 500)); // let the first frame load
    rec.start(500);
    this.play();
    const dur = this.duration;
    await new Promise((resolve) => {
      const tick = () => {
        onProgress && onProgress(Math.min(1, this.time / dur));
        if ((signal && signal.aborted) || !this.playing) resolve();
        else setTimeout(tick, 150);
      };
      tick();
    });
    const aborted = signal && signal.aborted;
    this.pause();
    await new Promise((r) => setTimeout(r, 400));
    rec.stop();
    await stopped;
    this.exportCanvas = null;
    this.seek(0);
    if (aborted) return null;
    const type = mime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm';
    return { blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm', w, h };
  }
}

export const engine = new Engine();


