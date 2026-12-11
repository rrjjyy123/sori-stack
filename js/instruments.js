// 악기 목록과 음원. 기타·베이스·바이올린은 tonejs-instruments(CC BY 3.0), 나머지는 FluidR3 GM(Frank Wen, CC BY 3.0).
// 음은 미디 번호로 적는다(60 = 가온 도).
// release: 손을 떼면 사라지는 시간(초). 없으면 끝까지 울린다.  hold: 누르는 동안 이어지는 악기
const range = (a, b) => Array.from({ length: Math.floor((b - a) / 3) + 1 }, (_, i) => a + i * 3);
export const INST = {
  drum: { name: '드럼', ui: 'drum', files: [36, 38, 39, 41, 42, 45, 46, 48, 49, 51], modes: [['kit', '버추얼 드럼'], ['machine', '드럼 머신']] },
  piano: { name: '피아노', ui: 'keys', files: range(48, 84), lo: 48, hi: 84, start: 60, peak: .55, release: .3, min: .3 },
  guitar: { name: '기타', ui: 'frets', look: 'guitar', files: range(40, 73), strings: [64, 59, 55, 50, 45, 40], frets: 12, peak: .5, modes: [['strings', '줄 연주'], ['chords', '코드 연주']] },
  bass: { name: '베이스', ui: 'frets', look: 'bass', files: range(28, 55), strings: [43, 38, 33, 28], frets: 12, peak: .7 },
  xylophone: { name: '실로폰', ui: 'keys', look: 'xylo', files: range(60, 84), lo: 60, hi: 84, start: 60, peak: .6 },
  violin: { name: '바이올린', ui: 'frets', look: 'violin', files: [55, 57, 60, 64, 67, 69, 72, 76, 79, 81, 84], loop: [2, 5.5], strings: [76, 69, 62, 55], frets: 9, peak: .38, hold: true, release: .12, min: .12 },
  recorder: { name: '리코더', ui: 'keys', files: range(72, 96), lo: 72, hi: 96, start: 72, peak: .32, hold: true, release: .08, min: .1 },
  trumpet: { name: '트럼펫', ui: 'keys', files: range(60, 84), lo: 60, hi: 84, start: 60, peak: .36, hold: true, release: .1, min: .1 },
};
const DRUM_PEAK = { 36: .95, 38: .8, 39: .55, 41: .8, 42: .32, 45: .75, 46: .36, 48: .75, 49: .5, 51: .38 };

const SOL = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
export const solName = m => SOL[m % 12];
export const isBlack = m => [1, 3, 6, 8, 10].includes(m % 12);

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

const peakOf = d => { let p = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; } return p; };

export class Bank {
  constructor(ctx) { this.ctx = ctx; this.base = {}; this.cache = {}; this.wait = {}; }
  load(id) { return this.wait[id] ||= this.fetchAll(id).catch(e => { delete this.wait[id]; throw e; }); }
  ready(id) { return !!this.base[id]; }
  async fetchAll(id) {
    const I = INST[id], base = {};
    await Promise.all(I.files.map(async m => {
      const r = await fetch(new URL(`../sounds/${id}/${m}.mp3`, import.meta.url));
      if (!r.ok) throw new Error(`${id}/${m} ${r.status}`);
      const b = await this.ctx.decodeAudioData(await r.arrayBuffer()), d = b.getChannelData(0), pk = peakOf(d) || 1;
      let s = 0; while (s < d.length && Math.abs(d[s]) < pk * .02) s++;       // 앞쪽 빈 소리를 잘라 박자가 밀리지 않게
      s = Math.max(0, s - Math.round(b.sampleRate * .001));
      const k = (id === 'drum' ? DRUM_PEAK[m] : I.peak) / pk;
      base[m] = d.slice(s).map(x => x * k);
    }));
    this.base[id] = base;
  }
  // {data, buf, ls, le} : 이어지는 악기는 ls~le 구간을 되풀이한다
  note(id, m) {
    const key = id + m;
    if (this.cache[key]) return this.cache[key];
    const B = this.base[id]; if (!B) return null;
    const I = INST[id], from = I.files.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a), src = B[from], sr = this.ctx.sampleRate;
    let d = src;
    if (from !== m) {
      const k = 2 ** ((m - from) / 12), n = Math.floor((src.length - 2) / k); d = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = i * k, j = Math.floor(p), f = p - j; d[i] = src[j] * (1 - f) + src[j + 1] * f; }
    }
    const o = { data: d };
    if (I.hold) {
      const [a, b] = I.loop || [1.1, 2.7], le = Math.min(d.length, Math.round(sr * b)), ls = Math.round(sr * a), x = Math.round(sr * .3);
      d = o.data = d.slice(0, le); o.ls = ls; o.le = le;
      for (let i = 0; i < x; i++) { const w = i / x * Math.PI / 2; d[le - x + i] = d[le - x + i] * Math.cos(w) + d[ls - x + i] * Math.sin(w); }
    } else {
      const x = Math.round(sr * .02); for (let i = 0; i < x && i < d.length; i++) { if (d === src) { d = o.data = src.slice(); } d[d.length - 1 - i] *= i / x; }
    }
    o.buf = this.ctx.createBuffer(1, d.length, sr); o.buf.copyToChannel(d, 0);
    return this.cache[key] = o;
  }
}
