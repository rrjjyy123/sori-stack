// 소리 효과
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
