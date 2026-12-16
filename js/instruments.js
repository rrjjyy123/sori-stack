// 악기 목록과 음원. 리코더·트럼펫은 FluidR3 GM(Frank Wen, CC BY 3.0), 나머지는 Musicca 악기 음원.
// 음은 미디 번호로 적는다(60 = 가온 도).
// release: 손을 떼면 사라지는 시간(초). 없으면 끝까지 울린다.  hold: 누르는 동안 이어지는 악기
const range = (a, b) => Array.from({ length: Math.floor((b - a) / 3) + 1 }, (_, i) => a + i * 3);
export const INST = {
  drum: {
    name: '드럼', ui: 'drum',
    files: [36, 37, 38, 39, 41, 42, 44, 45, 46, 48, 49, 51],
    modes: [['kit', '버추얼 드럼'], ['machine', '드럼 머신']],
    tones: [['standard', '스탠다드'], ['powerful', '강력한'], ['monumental', '엄청난'], ['smooth', '신선한'], ['minimalistic', '미니멀리스트'], ['energetic', '생기 넘치는']],
  },
  piano: { name: '피아노', ui: 'keys', files: range(48, 84), lo: 48, hi: 84, start: 60, peak: .55, release: .3, min: .3 },
  guitar: {
    name: '기타', ui: 'frets', look: 'guitar',
    files: range(40, 76), strings: [64, 59, 55, 50, 45, 40], frets: 12, peak: .5,
    modes: [['strings', '줄 연주'], ['chords', '코드 연주']],
    tones: [['steel', '통기타'], ['classical', '클래식'], ['electric', '일렉']],
  },
  bass: { name: '베이스', ui: 'frets', look: 'bass', files: range(28, 55), strings: [43, 38, 33, 28], frets: 12, peak: .7 },
  ukulele: {
    name: '우쿨렐레', ui: 'frets', look: 'ukulele',
    files: range(60, 81), strings: [69, 64, 60, 67], frets: 12, peak: .52,
    modes: [['strings', '줄 연주'], ['chords', '코드 연주']],
  },
  glockenspiel: { name: '글로켄슈필', ui: 'keys', look: 'glock', files: [53, 56, 59, ...range(60, 84)], lo: 53, hi: 84, start: 60, peak: .55 },
  violin: { name: '바이올린', ui: 'frets', look: 'violin', files: [55, 57, 60, 64, 67, 69, 72, 76, 79, 81, 84], loop: [2, 5.5], strings: [76, 69, 62, 55], frets: 9, peak: .38, hold: true, release: .12, min: .12 },
  recorder: { name: '리코더', ui: 'keys', files: range(72, 96), lo: 72, hi: 96, start: 72, peak: .32, hold: true, release: .08, min: .1 },
  trumpet: { name: '트럼펫', ui: 'keys', files: range(60, 84), lo: 60, hi: 84, start: 60, peak: .36, hold: true, release: .1, min: .1 },
};
const DRUM_PEAK = { 36: .95, 37: .58, 38: .84, 39: .86, 41: .8, 42: .44, 44: .38, 45: .76, 46: .46, 48: .76, 49: .58, 51: .48 };

const SOL = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
export const solName = m => SOL[m % 12];
export const isBlack = m => [1, 3, 6, 8, 10].includes(m % 12);
export const normInst = id => id === 'xylophone' ? 'glockenspiel' : Object.hasOwn(INST, id) ? id : 'drum';

// 기타 코드: 굵은 줄(6번)부터, x는 치지 않는 줄
export const ROOTS = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];
export const TYPES = [['', '장'], ['m', '단'], ['7', '7']];
export const CHORDS = {
  'C': 'x32010', 'Cm': 'x35543', 'C7': 'x32310', 'C#': 'x46664', 'C#m': 'x46654', 'C#7': 'x46464',
  'D': 'xx0232', 'Dm': 'xx0231', 'D7': 'xx0212', 'E♭': 'x68886', 'E♭m': 'x68876', 'E♭7': 'x68686',
  'E': '022100', 'Em': '022000', 'E7': '020100', 'F': '133211', 'Fm': '133111', 'F7': '131211',
  'F#': '244322', 'F#m': '244222', 'F#7': '242322', 'G': '320003', 'Gm': '355333', 'G7': '320001',
  'A♭': '466544', 'A♭m': '466444', 'A♭7': '464544', 'A': 'x02220', 'Am': 'x02210', 'A7': 'x02020',
  'B♭': 'x13331', 'B♭m': 'x13321', 'B♭7': 'x13131', 'B': 'x24442', 'Bm': 'x24432', 'B7': 'x21202',
};

// 우쿨렐레 코드: 4번줄(G4)-3번줄(C4)-2번줄(E4)-1번줄(A4) 순서
export const UKE_CHORDS = {
  'C': '0003', 'Cm': '0333', 'C7': '0001', 'C#': '1114', 'C#m': '1104', 'C#7': '1112',
  'D': '2220', 'Dm': '2210', 'D7': '2223', 'E♭': '0331', 'E♭m': '3321', 'E♭7': '3334',
  'E': '4442', 'Em': '0432', 'E7': '1202', 'F': '2010', 'Fm': '1013', 'F7': '2313',
  'F#': '3121', 'F#m': '2120', 'F#7': '3424', 'G': '0232', 'Gm': '0231', 'G7': '0212',
  'A♭': '5343', 'A♭m': '4342', 'A♭7': '1323', 'A': '2100', 'Am': '2000', 'A7': '0100',
  'B♭': '3211', 'B♭m': '3111', 'B♭7': '1211', 'B': '4322', 'Bm': '4222', 'B7': '2322',
};

// 기타 음색 다듬기: 녹음만으로는 일렉(깨끗한 소리)과 클래식이 비슷하게 들려서 음색마다 성격을 더한다
function biquad(d, sr, type, f, q = .707, gainDb = 0) {
  const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (gainDb / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; } // peak
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  return d;
}
const TONE_FX = {
  // 통기타: 쇠줄의 반짝임을 조금 더
  'guitar:steel': (d, sr) => biquad(biquad(d, sr, 'pk', 3500, .8, 3), sr, 'hp', 70),
  // 클래식: 나일론 줄처럼 둥글고 따뜻하게
  'guitar:classical': (d, sr) => biquad(biquad(biquad(d, sr, 'lp', 2600, .6), sr, 'pk', 250, .9, 2.5), sr, 'lp', 4200),
  // 일렉: 앰프에 꽂은 듯 살짝 찌그러지고 길게 울리게
  'guitar:electric': (d, sr) => {
    biquad(biquad(d, sr, 'hp', 110), sr, 'pk', 900, 1, 5);
    for (let i = 0; i < d.length; i++) { const x = d[i] * 7; d[i] = Math.tanh(x + .12 * x * x / (1 + Math.abs(x))); }
    return biquad(biquad(biquad(d, sr, 'lp', 4800, .8), sr, 'pk', 1600, 1, 3), sr, 'hp', 90);
  },
};
const TONE_PEAK = { 'guitar:electric': .34, 'guitar:classical': .46 }; // 찌그러진 소리는 같은 높이에서 더 크게 들린다

const peakOf = d => { let p = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; } return p; };

export class Bank {
  constructor(ctx) {
    this.ctx = ctx;
    this.base = {};
    this.cache = {};
    this.wait = {};
    this.tone = { drum: 'standard', guitar: 'steel' };
  }
  toneOf(id, tone) {
    const I = INST[id];
    if (!I?.tones) return '';
    return tone && I.tones.some(t => t[0] === tone) ? tone : (this.tone[id] || I.tones[0][0]);
  }
  keyOf(id, tone) {
    const t = this.toneOf(id, tone);
    return t ? `${id}:${t}` : id;
  }
  load(id, tone) {
    const t = this.toneOf(id, tone), k = t ? `${id}:${t}` : id;
    return this.wait[k] ||= this.fetchAll(id, t, k).catch(e => { delete this.wait[k]; throw e; });
  }
  ready(id, tone) { return !!this.base[this.keyOf(id, tone)]; }
  async fetchAll(id, tone, key) {
    const I = INST[id], base = {}, sub = tone ? `${id}/${tone}` : id;
    await Promise.all(I.files.map(async m => {
      const r = await fetch(new URL(`../sounds/${sub}/${m}.mp3`, import.meta.url));
      if (!r.ok) throw new Error(`${sub}/${m} ${r.status}`);
      const b = await this.ctx.decodeAudioData(await r.arrayBuffer()), d = b.getChannelData(0), pk = peakOf(d) || 1;
      // 앞쪽 빈 소리와 미세 잡음을 잘라 터치 즉시 소리가 터지게 한다
      let s = 0; while (s < d.length && Math.abs(d[s]) < pk * .045) s++;
      s = Math.max(0, s - Math.round(b.sampleRate * .0012));
      const want = id === 'drum' ? DRUM_PEAK[m] : TONE_PEAK[key] ?? I.peak, fx = TONE_FX[key];
      const out = new Float32Array(d.length - s);
      for (let i = 0; i < out.length; i++) out[i] = d[s + i] / pk;
      if (fx) { fx(out, b.sampleRate); const p2 = peakOf(out) || 1; for (let i = 0; i < out.length; i++) out[i] *= want / p2; }
      else for (let i = 0; i < out.length; i++) out[i] *= want;
      base[m] = out;
    }));
    this.base[key] = base;
    this.warm(id, tone);
  }
  // 저사양 휴대폰에서도 첫 터치 때 버퍼 변환으로 멈칫하지 않도록 유휴 시간에 미리 만들어 둔다
  warm(id, tone) {
    const I = INST[id], notes = [];
    if (I.ui === 'drum') notes.push(...I.files);
    else if (I.ui === 'keys') { for (let m = I.lo; m <= I.hi; m++) notes.push(m); }
    else if (I.strings) {
      const lo = Math.min(...I.strings), hi = Math.max(...I.strings) + I.frets;
      for (let m = lo; m <= hi; m++) notes.push(m);
    }
    const step = () => {
      for (let c = 0; c < 4 && notes.length; c++) this.note(id, notes.shift(), tone);
      if (notes.length) setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }
  // {data, buf, ls, le} : 이어지는 악기는 ls~le 구간을 되풀이한다
  note(id, m, tone) {
    const bKey = this.keyOf(id, tone), key = `${bKey}:${m}`;
    if (this.cache[key]) return this.cache[key];
    const B = this.base[bKey]; if (!B) return null;
    const I = INST[id], from = I.files.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a), src = B[from], sr = this.ctx.sampleRate;
    let d = src;
    if (from !== m) {
      const k = 2 ** ((m - from) / 12), n = Math.floor((src.length - 2) / k); d = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; d[i] = src[j] * (1 - f) + src[j + 1] * f; }
    }
    const o = { data: d };
    if (I.hold) {
      const [a, b] = I.loop || [1.1, 2.7], le = Math.min(d.length, Math.round(sr * b)), ls = Math.min(Math.round(sr * a), Math.max(0, le - Math.round(sr * .4)));
      const x = Math.min(Math.round(sr * .3), ls, le - ls);
      d = o.data = d.slice(0, le); o.ls = ls; o.le = le;
      for (let i = 0; i < x; i++) { const w = i / x * Math.PI / 2; d[le - x + i] = d[le - x + i] * Math.cos(w) + d[ls - x + i] * Math.sin(w); }
    } else {
      const x = Math.round(sr * .02);
      if (d === src) d = o.data = src.slice();
      for (let i = 0; i < x && i < d.length; i++) d[d.length - 1 - i] *= i / x;
    }
    o.buf = this.ctx.createBuffer(1, d.length, sr); o.buf.copyToChannel(d, 0);
    return this.cache[key] = o;
  }
}

export function allSoundUrls() {
  return Object.entries(INST).flatMap(([k, I]) =>
    I.tones
      ? I.tones.flatMap(([t]) => I.files.map(m => `sounds/${k}/${t}/${m}.mp3`))
      : I.files.map(m => `sounds/${k}/${m}.mp3`)
  );
}
