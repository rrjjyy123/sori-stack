// 작품 파일(.sori): 'SORI' + 판 번호 + 머리말 길이 + JSON 머리말 + 16비트 소리
import { INST, normInst } from './instruments.js?v=12';
import { FX } from './sounds.js?v=12';
import { PROGS } from './engine.js?v=12';
const MAGIC = 0x49524f53, MAXSIZE = 80 * 1024 * 1024; // 'SORI'

export function pack(name, p) {
  const head = { name, bpm: p.bpm, prog: p.prog || '', sr: p.sr, tracks: p.tracks.map(({ data, ...t }) => ({ ...t, frames: data.length })) };
  const js = new TextEncoder().encode(JSON.stringify(head)), pad = js.length % 2;
  const parts = [new Uint32Array([MAGIC, 1, js.length]), js, new Uint8Array(pad)];
  for (const { data } of p.tracks) { const o = new Int16Array(data.length); for (let i = 0; i < o.length; i++) o[i] = Math.max(-1, Math.min(1, data[i])) * 32767; parts.push(o); }
  return new Blob(parts, { type: 'application/octet-stream' });
}

// 다른 기기에서 온 파일은 믿지 않고, 아는 값만 골라 쓴다
export async function unpack(file, colors) {
  const bad = () => { throw new Error('badfile'); };
  if (file.size < 16 || file.size > MAXSIZE) bad();
  const buf = await file.arrayBuffer(), [m, v, len] = new Uint32Array(buf, 0, 3);
  if (m !== MAGIC || v !== 1 || len > buf.byteLength - 12 || len > 1e6) bad();
  let h; try { h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 12, len))); } catch { bad(); }
  const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
  if (!h || !int(h.bpm, 60, 160) || !int(h.sr, 8000, 192000) || !Array.isArray(h.tracks) || h.tracks.length > 8) bad();
  let at = 12 + len + len % 2;
  const tracks = h.tracks.map((t, i) => {
    if (!t || ![1, 2, 4].includes(t.bars)) bad();
    const want = t.bars * h.sr * 240 / h.bpm;
    if (!int(t.frames, 1, 1e8) || Math.abs(t.frames - want) > 8 || at + t.frames * 2 > buf.byteLength) bad();
    const src = new Int16Array(buf, at, t.frames), data = new Float32Array(t.frames); at += t.frames * 2;
    for (let j = 0; j < data.length; j++) data[j] = src[j] / 32767;
    const kind = t.kind === 'mic' ? 'mic' : 'inst', inst = kind === 'inst' ? normInst(t.inst) : undefined;
    const tone = kind === 'inst' && INST[inst]?.tones?.some(x => x[0] === t.tone) ? t.tone : undefined;
    let mode = INST[inst]?.modes?.some(x => x[0] === t.mode) ? t.mode : INST[inst]?.modes?.[0][0], pattern = null;
    if (mode === 'machine') {
      pattern = {};
      for (const k of INST.drum.files) { const l = t.pattern?.[k]; if (Array.isArray(l)) pattern[k] = [...new Set(l.filter(x => int(x, 0, t.bars * 16 - 1)))]; }
      if (!Object.values(pattern).some(l => l.length)) { mode = 'kit'; pattern = null; }
    }
    return { name: '소리 ' + (i + 1), color: colors.includes(t.color) ? t.color : colors[i], kind, inst, mode, tone, pattern, bars: t.bars, phase: int(t.phase, 0, t.bars - 1) ? t.phase : 0, data,
      volume: Number.isFinite(t.volume) ? Math.max(0, Math.min(1.5, t.volume)) : .9, muted: t.muted === true, fx: FX.some(x => x[0] === t.fx) ? t.fx : 'none' };
  });
  return { name: String(h.name || '').trim().slice(0, 30) || '가져온 작품', p: { bpm: h.bpm, sr: h.sr, prog: PROGS.includes(h.prog) ? h.prog : '', tracks } };
}
