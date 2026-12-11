import { PADS, drumData, buildFx } from './sounds.js';

const PRE = 0.05;              // 고리 이음매를 부드럽게 잇는 길이(초)
const ua = navigator.userAgent;
export const defaultLatency = /Android/.test(ua) ? .16 : /iPad|iPhone/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? .07 : .09;
const mod = (a, b) => ((a % b) + b) % b;

export class Engine {
  constructor() {
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    this.sr = c.sampleRate;
    this.loopBus = c.createGain();
    this.master = c.createGain(); this.master.gain.value = .8;
    this.limiter = c.createDynamicsCompressor();
    Object.assign(this, { tracks: [], bpm: 90, t0: null, nextBeat: 0, metronome: true, headphones: false, quantize: true, latency: defaultLatency, rec: null, level: 0 });
    setupLimiter(this.limiter);
    this.loopBus.connect(this.master).connect(this.limiter).connect(c.destination);
    this.clickBus = c.createGain(); this.clickBus.connect(c.destination);
    const d = drumData(this.sr);
    this.pads = PADS.map(p => d[p.id]);
    this.padBuf = this.pads.map(x => this.toBuffer(x));
    this.onRecorded = this.onState = () => {};
    setInterval(() => this.tick(), 25);
  }
  get barFrames() { return Math.round(this.sr * 240 / this.bpm); }
  get barDur() { return this.barFrames / this.sr; }
  get beatDur() { return this.barDur / 4; }
  get playing() { return this.t0 != null; }
  get outLat() { return this.ctx.outputLatency || this.ctx.baseLatency || 0; }
  get heardNow() { return this.ctx.currentTime - this.outLat; }
  toBuffer(d) { const b = this.ctx.createBuffer(1, d.length, this.sr); b.copyToChannel(d, 0); return b; }
  async wake() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.worklet ||= this.ctx.audioWorklet.addModule(new URL('./recorder-worklet.js', import.meta.url));
    try { await this.worklet; } catch (e) { this.worklet = null; throw e; }
  }

  /* ---------- 재생 ---------- */
  async play() { await this.wake(); if (this.playing) return; this.begin(this.ctx.currentTime + .1, 0); }
  begin(t0, firstBeat) {
    this.t0 = t0; this.nextBeat = firstBeat;
    this.tracks.forEach(t => this.startTrack(t, t0));
    this.onState();
  }
  stop() {
    if (this.rec) { this.cancelRec(true); }
    this.t0 = null; this.tracks.forEach(t => this.stopTrack(t)); this.onState();
  }
  chain(t) {
    if (!t.gain) { t.gain = this.ctx.createGain(); t.gain.gain.value = t.muted ? 0 : t.volume; t.gain.connect(this.loopBus); }
    if (!t.fxNode) { t.fxNode = buildFx(this.ctx, t.fx); t.fxNode.output.connect(t.gain); }
    return t.fxNode.input;
  }
  source(t, buf, when, off, loop, fadeIn) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = buf; s.loop = loop; s.connect(g); t.srcGain = g; g.connect(this.chain(t));
    if (fadeIn) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(1, when + fadeIn); }
    s.start(when, off); s.g = g; (t.srcs ||= []).push(s);
    s.onended = () => { g.disconnect(); t.srcs = t.srcs.filter(x => x !== s); };
    return s;
  }
  startTrack(t, when, fade = .006) {
    if (!t.data || !this.playing) return;
    when = Math.max(when, this.ctx.currentTime + .02);
    t.buffer ||= this.toBuffer(t.data);
    const len = t.data.length / this.sr;
    this.source(t, t.buffer, when, mod(when - this.t0 - t.phase * this.barDur, len), true, fade);
  }
  stopTrack(t) { (t.srcs || []).forEach(s => { try { s.stop(); } catch {} }); t.srcs = []; }
  setMix(t) { this.chain(t); t.gain.gain.setTargetAtTime(t.muted ? 0 : t.volume, this.ctx.currentTime, .012); }
  setFx(t, fx) {
    t.fx = fx; const old = t.fxNode; t.fxNode = null; const inp = this.chain(t);
    (t.srcs || []).forEach(s => { s.g.disconnect(); s.g.connect(inp); }); old?.dispose();
  }
  remove(t) { this.stopTrack(t); this.tracks = this.tracks.filter(x => x !== t); }
  insert(t, i) { this.tracks.splice(i, 0, t); this.startTrack(t, 0); }
  swapData(t, d) { this.stopTrack(t); Object.assign(t, d); t.buffer = null; this.startTrack(t, 0); }

  tick() {
    const now = this.ctx.currentTime, r = this.rec;
    if (this.playing) {
      while (this.t0 + this.nextBeat * this.beatDur < now + .15) {
        const b = this.nextBeat++, at = this.t0 + b * this.beatDur;
        if (at < now - .02) continue;
        const count = r && at > r.start - this.barDur - .01 && at < r.start - .01;
        const hush = r && r.hush && at > r.start - .01 && at < r.end - .01;
        if (count || (this.metronome && !hush)) this.click(at, mod(b, 4) === 0);
      }
    }
    if (!r) return;
    if (!r.head && now > r.end - .15) this.handOff(r);
    if (now > r.end + (r.kind === 'mic' ? this.latency : 0) + .03) {
      const need = Math.round((r.end + this.latency) * this.sr);
      if (r.kind === 'drum' || (r.last || 0) >= need || now > r.end + this.latency + .6) this.finish(r);
    }
  }
  click(at, strong, loud = .35) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = strong ? 1760 : 1175; g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(.001, at + .05);
    o.connect(g).connect(this.clickBus); o.start(at); o.stop(at + .06);
  }

  /* ---------- 마이크 ---------- */
  async openMic() {
    await this.wake();
    if (this.mic?.active) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('nomic');
    this.closeMic();
    const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (this.mic?.active) { st.getTracks().forEach(t => t.stop()); return; }
    this.mic = st;
    if (this.ctx.state !== 'running') await this.ctx.resume();
    this.micNode = this.tap(this.ctx.createMediaStreamSource(st), 1, m => {
      const d = m.data[0]; let p = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; }
      this.level = Math.max(p, this.level * .85);
      const keep = this.rec?.kind === 'mic' ? this.rec : this.calib;
      if (keep) { keep.chunks.push({ frame: m.frame, d }); keep.last = m.frame + d.length; }
    });
  }
  closeMic() { this.mic?.getTracks().forEach(t => t.stop()); this.mic = null; this.micNode?.stop(); this.micNode = null; this.level = 0; }
  tap(src, channels, cb) {
    const n = new AudioWorkletNode(this.ctx, 'tap', { numberOfInputs: 1, numberOfOutputs: 1, processorOptions: { channels } });
    const z = this.ctx.createGain(); z.gain.value = 0;
    n.port.onmessage = e => cb(e.data); src.connect(n); n.connect(z).connect(this.ctx.destination);
    return { stop() { n.port.onmessage = null; try { src.disconnect(n); } catch {} n.disconnect(); z.disconnect(); } };
  }
  slice(chunks, from, len) {
    const out = new Float32Array(len);
    for (const { frame, d } of chunks) {
      const a = Math.max(from, frame), b = Math.min(from + len, frame + d.length);
      if (b > a) out.set(d.subarray(a - frame, b - frame), a - from);
    }
    return out;
  }

  /* ---------- 녹음 ---------- */
  async record(track, kind, bars) {
    if (kind === 'mic') await this.openMic(); else await this.wake();
    if (this.rec) return;
    const now = this.ctx.currentTime, wasStopped = !this.playing, hush = kind === 'mic' && !this.headphones;
    let start;
    if (wasStopped) start = now + .25 + this.barDur;
    else {
      // 예비 박 한 마디 뒤, 다른 소리와 같은 첫 마디에서 시작하도록 기다린다
      let k = Math.ceil((now + .05 - this.t0) / this.barDur) + 1;
      if (this.tracks.some(t => t !== track)) k = Math.ceil(k / bars) * bars;
      else { this.t0 += k * this.barDur; this.nextBeat -= k * 4; k = 0; } // 혼자면 지금 시작하는 곳이 처음
      start = this.t0 + k * this.barDur;
    }
    const t0 = wasStopped ? start : this.t0;
    const k = Math.round((start - t0) / this.barDur);
    const isNew = !this.tracks.includes(track);
    this.rec = { track, kind, bars, start, end: start + bars * this.barDur, phase: mod(k, bars), hush, wasStopped, isNew, chunks: [], hits: [] };
    if (!isNew) this.stopTrack(track);
    const g = this.loopBus.gain;
    g.cancelScheduledValues(0); g.setValueAtTime(1, now);
    if (hush) { g.setTargetAtTime(0, start - this.barDur, .01); g.setTargetAtTime(1, this.rec.end - .005, .002); }
    if (wasStopped) {
      this.begin(start, -4);
      if (!isNew) this.stopTrack(track);
    }
  }
  unhush() { const g = this.loopBus.gain; g.cancelScheduledValues(0); g.setTargetAtTime(1, this.ctx.currentTime, .01); }
  cancelRec(silent) {
    const r = this.rec; if (!r) return; this.rec = null; this.unhush(); this.stopTrack(r.track);
    if (silent) return;
    if (r.wasStopped) this.stop(); else if (!r.isNew) this.startTrack(r.track, 0);
  }
  hit(i) {
    if (this.ctx.state !== 'running') this.ctx.resume();
    const s = this.ctx.createBufferSource(); s.buffer = this.padBuf[i]; s.connect(this.master); s.start();
    const r = this.rec, t = this.heardNow;
    if (r?.kind === 'drum' && t > r.start - .2 && t < r.end) r.hits.push({ i, t: t - r.start });
  }
  drumMix(r) {
    const n = r.bars * this.barFrames, out = new Float32Array(n), seen = new Set(), step = this.barFrames / 8;
    for (const h of r.hits) {
      let f = h.t * this.sr;
      if (this.quantize) f = Math.round(f / step) * step;
      f = mod(Math.round(f), n);
      const key = h.i + ':' + f; if (seen.has(key)) continue; seen.add(key);
      const d = this.pads[h.i]; for (let j = 0; j < d.length; j++) out[(f + j) % n] += d[j] * .8;
    }
    return out;
  }
  micMix(r) {
    const n = r.bars * this.barFrames, from = Math.round((r.start + this.latency) * this.sr), p = Math.round(PRE * this.sr);
    const out = this.slice(r.chunks, from, n), pre = this.slice(r.chunks, from - p, p);
    // 첫 박보다 살짝 빠른 소리를 고리 끝에 겹쳐 이음매가 튀지 않게 한다
    if (r.chunks.length) for (let i = 0; i < p; i++) { const w = i / p; out[n - p + i] = out[n - p + i] * (1 - w) + pre[i] * w; }
    if (r.gain == null) { const pk = peak(out); r.peak = pk; r.gain = pk > .012 ? Math.min(8, .85 / pk) : 1; }
    for (let i = 0; i < n; i++) out[i] *= r.gain;
    return out;
  }
  // 녹음이 끝나는 순간 첫 박이 비지 않도록, 앞부분을 먼저 예약해 둔다
  handOff(r) {
    const d = r.kind === 'drum' ? this.drumMix(r) : this.micMix(r);
    const dur = Math.min(this.latency + .5, (r.end - r.start) * .7);
    r.track.muted = false; this.setMix(r.track);
    const s = this.source(r.track, this.toBuffer(d.subarray(0, Math.ceil((dur + .05) * this.sr)).slice()), r.end, 0, false, 0);
    s.g.gain.setValueAtTime(1, r.end + dur); s.g.gain.linearRampToValueAtTime(0, r.end + dur + .01); s.stop(r.end + dur + .02);
    r.head = dur;
  }
  finish(r) {
    this.rec = null; this.unhush();
    const data = r.kind === 'drum' ? this.drumMix(r) : this.micMix(r);
    const silent = r.kind === 'drum' ? !r.hits.length : r.peak < .012;
    const t = r.track, prev = r.isNew ? null : { data: t.data, bars: t.bars, phase: t.phase, kind: t.kind, peaks: t.peaks };
    if (silent) {
      this.stopTrack(t);
      if (!r.isNew) this.startTrack(t, 0); else if (!this.tracks.length) this.stop();
      return this.onRecorded({ silent: true, track: t, kind: r.kind });
    }
    Object.assign(t, { data, bars: r.bars, phase: r.phase, kind: r.kind, buffer: null, peaks: peaksOf(data) });
    if (r.isNew) this.tracks.push(t);
    const at = r.end + r.head;
    this.startTrack(t, at, .01);
    this.onRecorded({ track: t, prev, isNew: r.isNew });
  }

  /* ---------- 박자 맞추기 ---------- */
  async calibrate(onStep) {
    this.stop(); await this.openMic();
    const c = this.calib = { chunks: [] }, first = this.ctx.currentTime + .8, gap = .6, n = 8;
    for (let i = 0; i < n; i++) this.click(first + i * gap, true, .9);
    for (let i = 0; i < n; i++) { await wait((first + i * gap - this.ctx.currentTime) * 1000); if (this.calib !== c) return null; onStep(i + 1); }
    await wait(900); if (this.calib !== c) return null; this.calib = null;
    const offs = [];
    for (let i = 0; i < n; i++) {
      const d = this.slice(c.chunks, Math.round((first + i * gap) * this.sr), Math.round(.5 * this.sr)), pk = peak(d);
      let avg = 0; for (const x of d) avg += Math.abs(x); avg /= d.length;
      if (pk < .01 || pk < avg * 5) continue;
      offs.push(d.findIndex(x => Math.abs(x) > pk * .4) / this.sr);
    }
    if (offs.length < 5) return { ok: false };
    const s = [...offs].sort((a, b) => a - b), m = s[s.length >> 1];
    if (offs.filter(x => Math.abs(x - m) < .045).length < 5) return { ok: false };
    this.latency = m; return { ok: true, ms: Math.round(m * 1000) };
  }

  /* ---------- 작품 저장 ---------- */
  async renderMix(bars) {
    const n = bars * this.barFrames, end = n / this.sr, off = new OfflineAudioContext(2, n + Math.round(this.sr * 1.5), this.sr);
    const m = off.createGain(), l = off.createDynamicsCompressor(); m.gain.value = .8; setupLimiter(l); m.connect(l).connect(off.destination);
    for (const t of this.tracks) {
      if (t.muted) continue;
      const s = off.createBufferSource(), g = off.createGain(), v = off.createGain(), fx = buildFx(off, t.fx);
      s.buffer = this.toBuffer(t.data); s.loop = true; v.gain.value = t.volume;
      g.gain.setValueAtTime(1, end - .03); g.gain.linearRampToValueAtTime(0, end);
      s.connect(g).connect(fx.input); fx.output.connect(v).connect(m);
      s.start(0, mod(-t.phase * this.barDur, t.data.length / this.sr)); s.stop(end);
    }
    const b = await off.startRendering(); return [b.getChannelData(0), b.getChannelData(1)];
  }
  async startShow() {
    await this.wake();
    const parts = []; this.show = { parts, at: this.ctx.currentTime, node: this.tap(this.limiter, 2, m => parts.push(m.data)) };
  }
  endShow() {
    const s = this.show; this.show = null; if (!s) return null; s.node.stop();
    return [0, 1].map(c => { const o = new Float32Array(s.parts.length * 1024); s.parts.forEach((p, i) => o.set(p[c], i * 1024)); return o; });
  }
  // 저장했던 기기 설정(표본율)이 다르면 길이를 맞춰 바꾼다
  async fit(data, sr, bars) {
    const n = bars * this.barFrames;
    if (sr === this.sr && data.length === n) return data;
    const o = new OfflineAudioContext(1, n, this.sr), b = o.createBuffer(1, data.length, sr); b.copyToChannel(data, 0);
    const s = o.createBufferSource(); s.buffer = b; s.connect(o.destination); s.start();
    return (await o.startRendering()).getChannelData(0).slice();
  }
}
function setupLimiter(l) { l.threshold.value = -8; l.ratio.value = 12; l.knee.value = 6; l.attack.value = .003; l.release.value = .18; }
const wait = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));
const peak = d => { let p = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; } return p; };
export function peaksOf(d, n = 72) {
  const o = [], w = d.length / n; let mx = .001;
  for (let i = 0; i < n; i++) { let s = 0; const a = Math.floor(i * w), b = Math.floor((i + 1) * w); for (let j = a; j < b; j++) s = Math.max(s, Math.abs(d[j])); o.push(s); mx = Math.max(mx, s); }
  return o.map(x => x / mx);
}
