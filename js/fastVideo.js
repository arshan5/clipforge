// Fast, frame-accurate video decoding for export: MP4/MOV demuxed with mp4box, decoded with WebCodecs.
// Decoding runs sequentially (hundreds of frames/s) instead of one <video> seek per frame (a few frames/s).
// create() returns null when the file/codec isn't supported; the engine then falls back to the slow seek path.

let mp4boxPromise = null;
function loadMp4box() {
  if (!mp4boxPromise) mp4boxPromise = import('https://cdn.jsdelivr.net/npm/mp4box@0.5.2/+esm').then((m) => m.default || m);
  return mp4boxPromise;
}

const WINDOW = 8 << 20; // read the file in 8 MB windows
const AHEAD = 8;        // samples in the decoder + decoded frames we hold

export class FastVideo {
  static async create(blob) {
    try {
      if (!(window.VideoDecoder && window.EncodedVideoChunk)) return null;
      const MP4Box = await loadMp4box();
      const file = MP4Box.createFile();
      const info = await new Promise((resolve, reject) => {
        file.onError = (e) => reject(new Error('mp4 parse: ' + e));
        file.onReady = resolve;
        (async () => {
          let pos = 0, stall = 0;
          while (pos < blob.size) {
            const buf = await blob.slice(pos, pos + (4 << 20)).arrayBuffer();
            buf.fileStart = pos;
            const next = file.appendBuffer(buf);
            if (typeof next === 'number' && next > pos) { stall = 0; pos = next; } else { pos += buf.byteLength; if (++stall > 4) break; }
          }
          file.flush();
          setTimeout(() => reject(new Error('no moov')), 50);
        })().catch(reject);
      });
      const track = info.videoTracks && info.videoTracks[0];
      if (!track) return null;
      const trak = file.getTrackById(track.id);
      let description;
      for (const entry of trak.mdia.minf.stbl.stsd.entries) {
        const box = entry.avcC || entry.hvcC;
        if (box) { const s = new MP4Box.DataStream(undefined, 0, MP4Box.DataStream.BIG_ENDIAN); box.write(s); description = new Uint8Array(s.buffer, 8); break; }
      }
      if (!description) return null; // only H.264 / H.265 in mp4 for now
      const samples = file.getTrackSamplesInfo(track.id);
      if (!samples || !samples.length) return null;
      const cfg = { codec: track.codec, codedWidth: track.video.width, codedHeight: track.video.height, description };
      const sup = await VideoDecoder.isConfigSupported(cfg);
      if (!sup.supported) return null;
      // rotation from the track matrix (phones record sideways + a rotation flag)
      const mt = trak.tkhd && trak.tkhd.matrix;
      let rot = 0;
      if (mt) {
        const a = mt[0], b = mt[1];
        if (a === 0 && b > 0) rot = 90; else if (a < 0) rot = 180; else if (a === 0 && b < 0) rot = 270;
      }
      return new FastVideo(blob, cfg, samples, rot);
    } catch (e) {
      console.warn('FastVideo unavailable:', e && e.message);
      return null;
    }
  }

  constructor(blob, cfg, samples, rot) {
    this.blob = blob; this.cfg = cfg; this.s = samples; this.rot = rot;
    this.ts = samples[0].timescale;
    this.t0 = Math.min(...samples.slice(0, 64).map((x) => x.cts)); // first presented frame = 0
    this.q = [];            // decoded frames, presentation order
    this.next = 0;          // next sample to feed (decode order)
    this.eof = false;
    this.lastT = -1;
    this.win = null; this.winStart = 0;
    this.err = null;
    this.dec = null;
    this.wake = null;
    this.swapWH = rot === 90 || rot === 270;
    this.width = this.swapWH ? cfg.codedHeight : cfg.codedWidth;
    this.height = this.swapWH ? cfg.codedWidth : cfg.codedHeight;
    this.rc = null;
  }

  usec(smp) { return Math.round(((smp.cts - this.t0) * 1e6) / this.ts); }

  async bytes(offset, size) {
    if (!this.win || offset < this.winStart || offset + size > this.winStart + this.win.byteLength) {
      this.winStart = offset;
      this.win = await this.blob.slice(offset, offset + Math.max(size, WINDOW)).arrayBuffer();
    }
    return new Uint8Array(this.win, offset - this.winStart, size);
  }

  open() {
    const dec = new VideoDecoder({
      // a frame from a decoder we already replaced/closed must be released here or it leaks
      output: (f) => { if (this.dec !== dec) { f.close(); return; } this.q.push(f); if (this.wake) { const w = this.wake; this.wake = null; w(); } },
      error: (e) => { this.err = e; if (this.wake) { const w = this.wake; this.wake = null; w(); } },
    });
    this.dec = dec;
    dec.configure(this.cfg);
  }

  dropAll() { for (const f of this.q) f.close(); this.q = []; }

  // restart decoding at the key frame at or before time T (microseconds)
  async reset(T) {
    this.dropAll();
    if (this.dec && this.dec.state !== 'closed') { try { this.dec.close(); } catch (e) { /* ignore */ } }
    this.open();
    let k = 0;
    for (let i = 0; i < this.s.length; i++) {
      if (this.s[i].is_sync && this.usec(this.s[i]) <= T) k = i;
      else if (this.usec(this.s[i]) > T && i > k + 400) break;
    }
    this.next = k; this.eof = false; this.err = null; this.flushing = false; this.gen = (this.gen || 0) + 1;
  }

  // feed a few samples and wait for the decoder to produce output; false when nothing more can come
  async pump() {
    if (this.err) throw this.err;
    // keep the decoder fed a little ahead (but never pile up output frames: the decoder stalls if we hold too many)
    while (this.next < this.s.length && this.dec.decodeQueueSize + this.q.length < AHEAD) {
      const smp = this.s[this.next++];
      const data = await this.bytes(smp.offset, smp.size);
      this.dec.decode(new EncodedVideoChunk({ type: smp.is_sync ? 'key' : 'delta', timestamp: this.usec(smp), duration: Math.round((smp.duration * 1e6) / this.ts), data }));
    }
    if (this.next >= this.s.length) {
      // drain the decoder's reorder buffer WITHOUT blocking: it can only finish once we close the frames we hold
      if (!this.flushing) {
        this.flushing = true;
        const gen = this.gen, done = () => { if (gen === this.gen) { this.eof = true; if (this.wake) { const w = this.wake; this.wake = null; w(); } } };
        this.dec.flush().then(done, done);
      }
      if (this.eof) return this.q.length > 0;
    }
    await new Promise((r) => { this.wake = r; setTimeout(r, 30); });
    return true;
  }

  // The frame to show at source time `sec`. The returned frame is owned by this object (do not close).
  async frameAt(sec) {
    const T = Math.max(0, Math.round(sec * 1e6));
    if (!this.dec || T < this.lastT - 1 || T > this.lastT + 4e6) await this.reset(T);
    this.lastT = T;
    for (let guard = 0; guard < 4000; guard++) {
      while (this.q.length >= 2 && this.q[1].timestamp <= T) this.q.shift().close();
      if (this.q.length >= 2) break;
      if (this.q.length === 1 && (this.eof || this.q[0].timestamp > T)) break;
      if (!(await this.pump())) break;
    }
    return this.q[0] || null;
  }

  // the frame as a drawable (rotated if the file carries a rotation flag)
  drawable(frame) {
    if (!this.rot) return frame;
    if (!this.rc) { this.rc = document.createElement('canvas'); this.rc.width = this.width; this.rc.height = this.height; }
    const c = this.rc.getContext('2d');
    c.save();
    c.clearRect(0, 0, this.width, this.height);
    c.translate(this.width / 2, this.height / 2);
    c.rotate((this.rot * Math.PI) / 180);
    c.drawImage(frame, -this.cfg.codedWidth / 2, -this.cfg.codedHeight / 2, this.cfg.codedWidth, this.cfg.codedHeight);
    c.restore();
    return this.rc;
  }

  close() {
    this.dropAll();
    if (this.dec && this.dec.state !== 'closed') { try { this.dec.close(); } catch (e) { /* ignore */ } }
    this.dec = null; this.win = null;
  }
}
