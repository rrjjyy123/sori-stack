// 드럼 소리: 음원 파일 없이 계산으로 만든다.
export const PADS = [
  { id: 'kick', name: '쿵', sub: '큰북' }, { id: 'snare', name: '탁', sub: '작은북' },
  { id: 'hat', name: '칫', sub: '하이햇' }, { id: 'open', name: '치잉', sub: '심벌' },
  { id: 'clap', name: '짝', sub: '손뼉' }, { id: 'tom', name: '둥', sub: '탐탐' },
  { id: 'shaker', name: '착', sub: '셰이커' }, { id: 'bell', name: '땡', sub: '카우벨' },
];
const TAU = Math.PI * 2;
function make(sr, dur, fn) {
  const n = Math.floor(sr * dur), d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = fn(i / sr, i);
  const f = Math.floor(sr * 0.01);
  for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f;
  return d;
}
function noise() { let p = 0; return { white: () => Math.random() * 2 - 1, high() { const w = Math.random() * 2 - 1, o = w - p; p = w; return o * .6; } }; }
export function drumData(sr) {
  const N = noise(), e = (t, k) => Math.exp(-t * k);
  let ph = 0;
  const sweep = (f) => (ph += TAU * f / sr, Math.sin(ph));
  const out = {};
  ph = 0; out.kick = make(sr, .5, t => .95 * sweep(48 + 130 * e(t, 32)) * e(t, 8) + .2 * N.white() * e(t, 250));
  ph = 0; out.snare = make(sr, .3, t => .5 * N.high() * e(t, 17) + .25 * N.white() * e(t, 24) + .4 * sweep(185) * e(t, 24));
  out.hat = make(sr, .1, t => .5 * N.high() * e(t, 60));
  out.open = make(sr, .7, t => .45 * N.high() * e(t, 6.5));
  const sn = Math.sin(TAU * 1300 / sr / 2) * 2; let lo = 0, bp = 0;
  out.clap = make(sr, .3, t => {
    const env = t < .03 ? e(t % .01, 220) : e(t - .03, 22);
    const w = N.white() * env; lo += sn * bp; const hi = w - lo - .7 * bp; bp += sn * hi; return .9 * bp;
  });
  ph = 0; out.tom = make(sr, .5, t => .8 * sweep(95 + 70 * e(t, 14)) * e(t, 8));
  out.shaker = make(sr, .14, t => .4 * N.high() * Math.min(1, t / .025) * e(Math.max(0, t - .025), 40));
  out.bell = make(sr, .35, t => .16 * (Math.sign(Math.sin(TAU * 562 * t)) + Math.sign(Math.sin(TAU * 845 * t))) * e(t, 13));
  return out;
}
// 효과: {input, output, stop}
const irCache = new WeakMap();
function impulse(ctx) {
  let b = irCache.get(ctx);
  if (!b) {
    const n = Math.floor(ctx.sampleRate * 2.4); b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6); }
    irCache.set(ctx, b);
  }
  return b;
}
export const FX = [['none', '원래대로'], ['cave', '동굴'], ['water', '물속'], ['radio', '라디오']];
export function buildFx(ctx, kind) {
  const input = ctx.createGain(), output = ctx.createGain();
  let osc = null;
  const filt = (type, f, q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  if (kind === 'cave') {
    const c = ctx.createConvolver(), wet = ctx.createGain(), dry = ctx.createGain();
    c.buffer = impulse(ctx); wet.gain.value = .75; dry.gain.value = .65;
    input.connect(dry).connect(output); input.connect(c).connect(wet).connect(output);
  } else if (kind === 'water') {
    const a = filt('lowpass', 480, 4), g = ctx.createGain(); osc = ctx.createOscillator();
    osc.frequency.value = .9; g.gain.value = 190; osc.connect(g).connect(a.frequency); osc.start();
    output.gain.value = 1.5; input.connect(a).connect(output);
  } else if (kind === 'radio') {
    const hp = filt('highpass', 600), lp = filt('lowpass', 2600), ws = ctx.createWaveShaper(), pre = ctx.createGain();
    pre.gain.value = 3; const k = new Float32Array(257); for (let i = 0; i < 257; i++) k[i] = Math.tanh(((i - 128) / 128) * 2.2); ws.curve = k;
    output.gain.value = .75; input.connect(hp).connect(lp).connect(pre).connect(ws).connect(output);
  } else input.connect(output);
  return { input, output, dispose() { try { osc?.stop(); } catch {} input.disconnect(); output.disconnect(); } };
}
