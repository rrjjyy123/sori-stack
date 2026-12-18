// 악기별 연주 화면: 건반, 지판, 기타·우쿨렐레 코드, Musicca 버추얼 드럼, 드럼 머신
import { INST, CHORDS, UKE_CHORDS, ROOTS, TYPES, solName, isBlack } from './instruments.js?v=14';

const BAR_COLORS = ['#ff6b57', '#ff9c3d', '#ffc23d', '#8fd14f', '#3ecf8e', '#5cc8ff', '#a78bff'];
const ROW_COLORS = ['#ffc23d', '#ffb02e', '#8fd14f', '#6cc644', '#4fb83a', '#5cc8ff', '#3fa9f5', '#2f8fe0', '#ff9c3d', '#ff6b57', '#f0816f', '#a78bff'];
// 손가락이 닿은 때부터 지금까지(초). 휴대폰은 화면 처리가 늦어 이만큼 늦게 알려 준다
export const ageOf = e => Math.max(0, Math.min(.25, (performance.now() - e.timeStamp) / 1000)) || 0;
const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
export const ROWS = [[49, '크래시'], [51, '라이드'], [46, '오픈 하이햇'], [42, '하이햇'], [44, '페달 하이햇'], [48, '하이 탐'], [45, '로 탐'], [41, '플로어 탐'], [39, '플램'], [38, '스네어'], [37, '크로스 스틱'], [36, '베이스 드럼']];
const BASIC = { 36: [0, 8, 10], 38: [4, 12], 42: [0, 2, 4, 6, 8, 10, 12, 14] };

// Musicca 버추얼 드럼 단축키 매핑 (물리 자판 위치 기준이라 한글 상태여도 동작)
const DRUM_KEYS = {
  w: ['hihatLeft', 46, 'hat'], e: ['hihatRight', 46, 'hat'],
  r: ['hihatLeftClosed', 42, 'hat'], t: ['hihatRightClosed', 42, 'hat'],
  c: ['hihatFoot', 44, 'hat'],
  y: ['crash', 49], u: ['ride', 51],
  a: ['snareLeft', 38], s: ['snareRight', 38], i: ['snareRight', 38],
  d: ['snareLeftCrossStick', 37], f: ['snareRightCrossStick', 37],
  x: ['bass', 36], z: ['bass', 36],
  g: ['tom1', 48], h: ['tom2', 45], j: ['floor', 41],
};

// 큰 코드 버튼 6개. 기타와 우쿨렐레 각각 기기에 남긴다
const BASE_CHORDS = ['C', 'Dm', 'Em', 'F', 'G', 'Am'];
const SLOT_KEYS = { guitar: 'sori-stack-chords', ukulele: 'sori-stack-uke-chords' };
const chordMapOf = id => id === 'ukulele' ? UKE_CHORDS : CHORDS;
const loadSlots = id => {
  const map = chordMapOf(id);
  try { const a = JSON.parse(localStorage.getItem(SLOT_KEYS[id])); if (a?.length === 6 && a.every(c => Object.hasOwn(map, c))) return a; } catch {}
  return [...BASE_CHORDS];
};
const saveSlots = (id, a) => { try { localStorage.setItem(SLOT_KEYS[id], JSON.stringify(a)); } catch {} };

const RING_KF = [
  { transform: 'translateY(0)' }, { transform: 'translateY(2.4px)', offset: .08 },
  { transform: 'translateY(-2.2px)', offset: .18 }, { transform: 'translateY(1.7px)', offset: .3 },
  { transform: 'translateY(-1.3px)', offset: .46 }, { transform: 'translateY(.7px)', offset: .68 },
  { transform: 'translateY(0)' },
];

export class PlayUI {
  constructor(root, E) {
    Object.assign(this, {
      root, E, inst: null, mode: null, names: true,
      keyed: matchMedia('(pointer: fine)').matches, drumDrop: false,
      slotsBy: { guitar: loadSlots('guitar'), ukulele: loadSlots('ukulele') },
      slotBy: { guitar: 0, ukulele: 0 },
      more: false, shift: {}, pattern: {}, bars: 1, page: 0,
      lastDrumAt: 0, lastDrumPart: '',
      onPattern: () => {}, onTone: () => {},
    });
    this.touch = new Map();
    root.addEventListener('pointerdown', e => this.down(e));
    addEventListener('pointermove', e => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => this.up(e));
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('click', e => this.click(e));
    new ResizeObserver(() => { const w = root.clientWidth; if (w && w !== this.w && this.inst) { this.w = w; this.draw(); } }).observe(root);
  }
  get slots() { return this.slotsBy[this.inst] || this.slotsBy.guitar; }
  set slots(v) { this.slotsBy[this.inst] = v; }
  get slot() { return this.slotBy[this.inst] || 0; }
  set slot(v) { this.slotBy[this.inst] = v; }
  show(inst, mode) { this.releaseAll(); this.drumDrop = false; this.inst = inst; this.mode = mode; this.w = this.root.clientWidth; this.draw(); }
  hide() { this.releaseAll(); this.drumDrop = false; this.inst = null; this.root.replaceChildren(); }
  draw() {
    const I = INST[this.inst]; if (!I) return;
    this.root.className = 'playarea ui-' + I.ui + (I.look ? ' look-' + I.look : '') + (this.names ? '' : ' nonames') + (this.keyed ? '' : ' nokeys');
    const f = I.ui === 'keys' ? 'keys' : I.ui === 'drum' ? (this.mode === 'machine' ? 'machine' : 'kit') : this.mode === 'chords' ? 'chords' : 'frets';
    this.root.replaceChildren(...[this[f](I)].flat());
    this.reguide();
  }

  // 지금 코드에 어울리는 음을 밝힌다. 다른 음도 그대로 칠 수 있다
  guide(chord) {
    if (chord === this.guided) return; this.guided = chord;
    if (!this.inst || this.inst === 'drum') return;
    const [, r, t] = /^([A-G][#♭]?)(.*)$/.exec(chord || '') || [], at = ROOTS.indexOf(r);
    const pcs = at < 0 ? [] : [0, t === 'm' ? 3 : 4, 7].map(x => (at + x) % 12);
    this.root.querySelectorAll('.keys [data-n], .fstr [data-n]').forEach(b => b.classList.toggle('fit', pcs.includes(b.dataset.n % 12)));
    this.root.querySelectorAll('[data-slot]').forEach(b => b.classList.toggle('now', !!chord && this.slots[b.dataset.slot] === chord));
  }

  /* ---------- 손가락 입력 (소리를 먼저 내고 화면 효과는 뒤따르게 하여 지연 제거) ---------- */
  at(x, y) { const n = document.elementFromPoint(x, y)?.closest?.('[data-n]'); return n && this.root.contains(n) ? n : null; }
  down(e) {
    if (this.drumDrop && !e.target.closest?.('.m-drop')) {
      this.drumDrop = false;
      this.root.querySelector('.m-drop ul')?.classList.remove('active');
    }
    const cell = e.target.closest?.('[data-cell]');
    if (cell) { e.preventDefault(); const on = !cell.classList.contains('on'); this.touch.set(e.pointerId, { paint: on }); return this.paint(cell, on); }
    const sl = e.target.closest?.('[data-slot]');
    if (sl) { e.preventDefault(); try { e.target.releasePointerCapture(e.pointerId); } catch {} this.touch.set(e.pointerId, { slot: +sl.dataset.slot }); this.age = ageOf(e); this.playSlot(+sl.dataset.slot); this.age = 0; return; }
    const ch = e.target.closest?.('[data-chord]'); if (ch) { e.preventDefault(); return this.setSlot(ch.dataset.chord); }
    const n = e.target.closest?.('[data-n]'); if (!n) return;
    e.preventDefault(); try { e.target.releasePointerCapture(e.pointerId); } catch {}
    const p = { x: e.clientX, y: e.clientY, grp: {}, age: ageOf(e) }; this.touch.set(e.pointerId, p); this.press(p, n); p.age = 0;
  }
  move(e) {
    const p = this.touch.get(e.pointerId); if (!p) return;
    if (p.paint != null) { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-cell]'); if (c) this.paint(c, p.paint); return; }
    if (p.slot != null) { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-slot]'); if (c && +c.dataset.slot !== p.slot) { p.slot = +c.dataset.slot; this.playSlot(p.slot); } return; }
    // 드럼이나 코드 모드에서는 불필요한 위치 역추적을 건너뛰어 저사양 기기 부하를 막는다
    if (!this.inst || INST[this.inst]?.ui === 'drum' || this.mode === 'chords') return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y, dist = Math.hypot(dx, dy);
    if (dist < 6) return;
    const k = Math.min(6, Math.max(1, Math.ceil(dist / 16))), x0 = p.x, y0 = p.y;
    for (let i = 1; i <= k; i++) {
      const n = this.at(x0 + dx * i / k, y0 + dy * i / k);
      if (n !== p.n) { const leg = n && p.n && n.dataset.v === p.n.dataset.v; this.release(p); if (n) this.press(p, n, leg); }
    }
    p.x = e.clientX; p.y = e.clientY;
  }
  up(e) { const p = this.touch.get(e.pointerId); if (p) { this.touch.delete(e.pointerId); this.release(p); } }
  press(p, n, legato) { p.n = n; p.h = this.sound(n, { grp: p.grp, legato, age: p.age }); }
  release(p) { if (p.h) this.E.noteOff(p.h); if (p.n) { const n = p.n; n.holding = Math.max(0, (n.holding || 1) - 1); if (!n.holding) setTimeout(() => { if (!n.holding) n.classList.remove('hit'); }, 80); } p.h = p.n = null; }
  releaseAll() { for (const p of this.touch.values()) this.release(p); this.touch.clear(); }
  sound(n, o) {
    // 1. 오디오 스케줄링을 최우선으로 실행
    const h = this.E.noteOn(this.inst, +n.dataset.n, { voice: n.dataset.v, ...o });
    // 2. 시각 효과는 오디오 예약 뒤에 처리 (강제 리플로우 없음)
    n.holding = (n.holding || 0) + 1; n.classList.add('hit');
    if (n.dataset.drum) this.animDrum(n.dataset.drum);
    else this.ring(n.closest('.fstr, .cstr'));
    return h;
  }
  // 줄이 떨리는 모습: offsetWidth 리플로우 없이 GPU 컴포지터 애니메이션으로 처리
  ring(row) { const l = row?.querySelector('.wire'); l?.animate?.(RING_KF, { duration: 520, easing: 'ease-out' }); }
  tap(n, o) { const p = {}; p.n = n; p.h = this.sound(n, o); setTimeout(() => this.release(p), 150); }

  // 코드를 누르면 DOM 재구성보다 먼저 소리를 즉시 예약해 터치 지연을 없앤다
  get chord() { return this.slots[this.slot]; }
  playSlot(k) {
    this.slot = k;
    const I = INST[this.inst], map = chordMapOf(this.inst), open = [...I.strings].reverse(), sh = [...map[this.chord]];
    const grp = {}, age = this.age || 0, hs = [];
    let idx = 0;
    sh.forEach((x, sIdx) => {
      if (x === 'x') this.E.cutVoice(this.inst, sIdx);
      else hs.push([sIdx, this.E.noteOn(this.inst, open[sIdx] + +x, { voice: sIdx, grp, delay: idx++ * .016, age })]);
    });
    // 소리가 이미 예약된 뒤 화면을 갱신한다
    this.syncChords();
    const body = this.chordNeck(I);
    this.root.querySelector('.cneck')?.replaceWith(body);
    const rows = [...body.querySelectorAll('.cstr')].reverse(); // 화면은 1번 줄부터, 코드표는 굵은 줄부터
    hs.forEach(([sIdx, h]) => {
      const row = rows[sIdx];
      if (row) {
        row.classList.add('hit');
        this.ring(row);
        setTimeout(() => { if (h) this.E.noteOff(h); row.classList.remove('hit'); }, 160);
      }
    });
  }
  // 다른 코드를 누르면 고른 큰 버튼이 그 코드로 바뀌고 소리가 난다
  setSlot(c) { this.slots[this.slot] = c; saveSlots(this.inst, this.slots); this.playSlot(this.slot); }
  reguide() { const c = this.guided; this.guided = null; this.guide(c); }
  syncChords() {
    this.root.querySelectorAll('[data-slot]').forEach(b => { const k = +b.dataset.slot; b.textContent = this.slots[k]; b.setAttribute('aria-pressed', k === this.slot); });
    this.root.querySelectorAll('[data-chord]').forEach(b => b.setAttribute('aria-pressed', b.dataset.chord === this.chord));
    this.reguide();
    const h = this.root.querySelector('.chint b'); if (h) h.textContent = this.chord;
  }
  // 버추얼 드럼은 컴퓨터 자판으로도 친다(한글 자판이어도 물리 키 위치로 동작)
  letter(code, age = 0) {
    if (this.inst !== 'drum' || this.mode === 'machine' || !/^Key[A-Z]$/.test(code)) return false;
    const hit = DRUM_KEYS[code[3].toLowerCase()]; if (!hit) return false;
    const [part, midi, voice] = hit;
    const h = this.E.noteOn('drum', midi, { voice, age });
    this.animDrum(part);
    if (h) setTimeout(() => this.E.noteOff(h), 150);
    return true;
  }
  key(i) {
    if (this.inst === 'drum' && this.mode === 'machine') return;
    if (this.mode === 'chords') { if (i < 6) this.playSlot(i); return; }
    const n = this.root.querySelectorAll('[data-n]')[i]; if (n) this.tap(n);
  }
  click(e) {
    if (e.detail === 0) {                    // 키보드 접근성
      const sl = e.target.closest('[data-slot]'); if (sl) return this.playSlot(+sl.dataset.slot);
      const ch = e.target.closest('[data-chord]'); if (ch) return this.setSlot(ch.dataset.chord);
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const [a, v] = b.dataset.act.split(':'), id = this.inst;
    if (a === 'shift') { this.shift[id] = (this.shift[id] || 0) + +v; this.draw(); }
    else if (a === 'at') { this.at = { ...this.at, [id]: +v }; this.draw(); }
    else if (a === 'names') { this.names = !this.names; this.draw(); }
    else if (a === 'keyed') { this.keyed = !this.keyed; this.draw(); }
    else if (a === 'drumdrop') { this.drumDrop = !this.drumDrop; this.root.querySelector('.m-drop ul')?.classList.toggle('active', this.drumDrop); }
    else if (a === 'tone') { this.drumDrop = false; this.onTone?.(id, v); }
    else if (a === 'chreset') { this.slots = [...BASE_CHORDS]; saveSlots(id, this.slots); this.syncChords(); const body = this.chordNeck(INST[id]); this.root.querySelector('.cneck')?.replaceWith(body); }
    else if (a === 'more') { this.more = !this.more; this.draw(); }
    else if (a === 'page') { this.page = +v; this.draw(); }
    else if (a === 'basic') { this.pattern = {}; for (const m in BASIC) this.pattern[m] = Array.from({ length: this.bars }, (_, b) => BASIC[m].map(i => i + b * 16)).flat(); this.draw(); this.onPattern(); }
    else if (a === 'clear') { this.pattern = {}; this.draw(); this.onPattern(); }
    else if (a === 'copy') { for (const m in this.pattern) { const l = this.pattern[m].filter(i => i < 16); this.pattern[m] = Array.from({ length: this.bars }, (_, b) => l.map(i => i + b * 16)).flat(); } this.draw(); this.onPattern(); }
    else if (a === 'listen' || a === 'stack') this.onAct?.(a);
  }
  toneBar(id) {
    const tones = INST[id]?.tones; if (!tones) return '';
    const cur = this.E.bank.toneOf(id);
    return `<div class="tseg" role="group" aria-label="음색 선택">${tones.map(([k, n]) => `<button data-act="tone:${k}" aria-pressed="${k === cur}">${n}</button>`).join('')}</div>`;
  }
  // 보이는 구간 고르기: 지금 구간이 어둡게 보인다. ps = [[자리, 이름], ...]
  posBar(ps, at) { return ps.length > 1 ? `<div class="seg pseg" role="group" aria-label="음 높이 구간">${ps.map(([v, n]) => `<button data-act="at:${v}" aria-pressed="${v === at}">${n}</button>`).join('')}</div>` : ''; }
  tools(ps = [], at = 0, extra = '') {
    return el('ptools', `${this.toneBar(this.inst)}${this.posBar(ps, at)}${extra}<button class="namebtn" data-act="names" aria-pressed="${this.names}">음 이름</button>`);
  }


  /* ---------- 건반 & 글로켄슈필 ---------- */
  keys(I) {
    const white = []; for (let m = I.lo; m <= I.hi; m++) if (!isBlack(m)) white.push(m);
    const show = Math.min(white.length, this.w >= 760 ? 15 : this.w >= 520 ? 11 : 8);
    const max = white.length - show, step = show >= 15 ? 7 : 4, home = Math.max(0, white.indexOf(I.start));
    let s = this.shift[this.inst] || 0, at = home + s * step;
    const clampAt = x => Math.max(0, Math.min(max, x)), ats = [...new Set(Array.from({ length: Math.ceil(white.length / step) * 2 + 1 }, (_, k) => clampAt(home + (k - Math.ceil(white.length / step)) * step)))].sort((a, b) => a - b);
    if (this.at?.[this.inst] != null) at = ats.reduce((a, b) => Math.abs(b - this.at[this.inst]) < Math.abs(a - this.at[this.inst]) ? b : a);
    if (at < 0 || at > max) { at = Math.max(0, Math.min(max, at)); }
    this.shift[this.inst] = s = Math.round((at - home) / step) || (at > home ? 1 : at < home ? -1 : 0);
    const vis = white.slice(at, at + show), w = 100 / show, box = el('keys');
    const glock = I.look === 'glock';
    vis.forEach((m, i) => {
      const c = glock ? `--c:${BAR_COLORS[[0, 2, 4, 5, 7, 9, 11].indexOf(m % 12)]};--h:${100 - i * 32 / show}%;` : '';
      box.insertAdjacentHTML('beforeend', `<button class="wk" data-n="${m}" style="left:${i * w}%;width:${w}%;${c}" aria-label="${solName(m)}"><span>${solName(m)}</span></button>`);
    });
    vis.forEach((m, i) => {
      if (i < show - 1 && isBlack(m + 1)) box.insertAdjacentHTML('beforeend', `<button class="bk" data-n="${m + 1}" style="left:${(i + 1) * w - w * .31}%;width:${w * .62}%;--h:${100 - i * 32 / show}%" aria-label="${solName(m + 1)}"><span>${solName(m + 1)}</span></button>`);
    });
    const kn = ats.length === 2 ? ['낮은 음', '높은 음'] : ats.length === 3 ? ['낮은 음', '가운데', '높은 음'] : ats.map((_, i) => i === 0 ? '낮은 음' : i === ats.length - 1 ? '높은 음' : `${i + 1}`);
    return [this.tools(ats.map((v, i) => [v, kn[i]]), at), box];
  }

  /* ---------- 지판 (기타 · 베이스 · 우쿨렐레 · 바이올린) ---------- */
  frets(I) {
    const wide = this.w >= 760, min = wide ? 54 : 50, head = wide ? 132 : 46;
    const show = Math.max(4, Math.min(I.frets, Math.floor((this.w - head) / min))), max = I.frets - show, step = Math.max(1, show - 1);
    let at = (this.shift[this.inst] || 0) * step; at = Math.max(0, Math.min(max, at)); this.shift[this.inst] = Math.ceil(at / step);
    const ats = [...new Set(Array.from({ length: Math.ceil(max / step) + 1 }, (_, k) => Math.min(max, k * step)))];
    if (this.at?.[this.inst] != null) at = ats.reduce((a, b) => Math.abs(b - this.at[this.inst]) < Math.abs(a - this.at[this.inst]) ? b : a);
    const cols = `${wide ? 52 : head}px ` + Array.from({ length: show }, (_, i) => `${(2 ** (-(at + i) / 22)).toFixed(3)}fr`).join(' ');
    const violin = I.look === 'violin', uke = I.look === 'ukulele', box = el('neck'), n = I.strings.length;
    const dots = uke ? [5, 7, 10] : [3, 5, 7, 9];
    let h = '<div class="board">';
    if (!violin) h += `<div class="inlays" style="grid-template-columns:${cols}"><i></i>${Array.from({ length: show }, (_, i) => { const f = at + 1 + i; return `<i class="${f === 12 ? 'two' : dots.includes(f) ? 'one' : ''}"></i>`; }).join('')}</div>`;
    I.strings.forEach((o, i) => {
      h += `<div class="fstr" style="grid-template-columns:${cols}"><span class="wire ${this.wound(I, i) ? 'wound' : ''}" style="--t:${this.gauge(I, i)}px"></span><button class="open" data-n="${o}" data-v="${i}" aria-label="빈 줄 ${solName(o)}"><span>${solName(o)}</span></button>`;
      for (let f = at + 1; f <= at + show; f++) h += `<button data-n="${o + f}" data-v="${i}" class="${isBlack(o + f) ? 'sharp' : ''}" aria-label="${solName(o + f)}"><span>${solName(o + f)}</span></button>`;
      h += '</div>';
    });
    h += '</div>';
    const vb = violin
      ? `<svg class="vbody" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="vb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8f4514"/><stop offset=".25" stop-color="#c9721f"/><stop offset=".7" stop-color="#e39a3c"/><stop offset="1" stop-color="#cf7f28"/></linearGradient></defs>${[['M420-30H250C110-20 14 40 14 150S110 320 250 330H420z', 'url(#vb)', '#4a1f08', 9], ['M410-12H260C130 0 40 60 40 150S130 300 260 312H410', 'none', '#3a1806', 3], ['M410-6H264C138 6 47 64 47 150S138 294 264 306H410', 'none', '#f0bf72', 2]].map(([d, f, c, w]) => `<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}" vector-effect="non-scaling-stroke"/>`).join('')}</svg>`
      : uke
        ? `<svg class="ubody-edge" viewBox="0 0 220 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="ube" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8893f"/><stop offset=".55" stop-color="#be6d28"/><stop offset="1" stop-color="#8f4b16"/></linearGradient></defs><path d="M230-18H150C62-6 16 58 16 150S62 306 150 318H230z" fill="url(#ube)" stroke="#5b2c0a" stroke-width="7" vector-effect="non-scaling-stroke"/><path d="M230-4H156C76 8 32 66 32 150S76 292 156 304H230" fill="none" stroke="#f6cf8e" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`
        : '';
    box.innerHTML = vb + (wide ? this.headstock(I, n) : '') + h;
    const allDots = [...dots, 12];
    const num = el('fnum', `<i></i>${Array.from({ length: show }, (_, i) => `<i class="${allDots.includes(at + 1 + i) ? 'dot' : ''}">${at + 1 + i}</i>`).join('')}`);
    num.style.gridTemplateColumns = cols; if (wide) num.style.marginLeft = '80px';
    return [this.tools(ats.map(v => [v, `${v + 1}~${v + show}칸`]), at), box, ...(violin ? [] : [num])];
  }
  wound(I, i) { return I.look === 'bass' || (I.look === 'guitar' && i >= 3) || (I.look === 'violin' && i >= 1); }
  gauge(I, i) {
    return (I.look === 'bass' ? [3.2, 4.2, 5.2, 6.4]
      : I.look === 'violin' ? [1.6, 2.2, 2.8, 3.4]
      : I.look === 'ukulele' ? [1.8, 2.3, 2.7, 2.0]
      : [1.6, 2, 2.5, 3, 3.6, 4.2])[i];
  }
  headstock(I, n) {
    const H = 300, violin = I.look === 'violin', uke = I.look === 'ukulele', cy = k => H * (k + .5) / n;
    if (uke) {
      const uPeg = (x, y, up) => `<g><rect x="${x - 2.5}" y="${up ? y - 30 : y}" width="5" height="30" fill="#d8a84e"/><ellipse cx="${x}" cy="${up ? y - 36 : y + 36}" rx="12" ry="8.5" fill="url(#up)" stroke="#b69d74" stroke-width="1.5"/><circle cx="${x}" cy="${up ? y + 22 : y - 22}" r="7.5" fill="#e9c46a" stroke="#9c7328" stroke-width="2"/><circle cx="${x}" cy="${up ? y + 22 : y - 22}" r="2.8" fill="#5c4014"/></g>`;
      const top = 56, bot = 244, px = [[58, top, 1], [24, top + 6, 1], [58, bot, 0], [24, bot - 6, 0]];
      const wires = Array.from({ length: 4 }, (_, k) => {
        const [x, y, up] = k === 0 ? px[0] : k === 1 ? px[1] : k === 2 ? px[3] : px[2];
        return `<path d="M${x} ${up ? y + 22 : y - 22}L80 ${cy(k)}" stroke="rgba(255,250,238,.88)" stroke-width="${this.gauge(I, k) * .72}"/>`;
      }).join('');
      const crown = `<path d="M4 ${top + 18}Q0 150 4 ${bot - 18}Q6 ${bot} 20 ${bot - 2}L56 ${bot - 6}Q70 ${bot - 8} 80 272V28Q70 ${top + 8} 56 ${top + 6}L20 ${top + 2}Q6 ${top} 4 ${top + 18}z" fill="url(#uhw)" stroke="#633210" stroke-width="2"/>`;
      return `<svg class="headstock" viewBox="0 0 80 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="uhw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b56527"/><stop offset=".5" stop-color="#df9349"/><stop offset="1" stop-color="#9b511b"/></linearGradient><linearGradient id="up" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#e3d6bd"/></linearGradient></defs>${px.map(p => uPeg(...p)).join('')}${crown}${wires}</svg>`;
    }
    const pegs = I.look === 'guitar' ? [0, 1, 2] : [0, 1];
    const peg = (x, y, up) => violin
      ? `<g><rect x="${x - 5}" y="${up ? y - 46 : y}" width="10" height="46" rx="4" fill="#2b1a12"/><ellipse cx="${x}" cy="${up ? y - 48 : y + 48}" rx="10" ry="13" fill="#3a2317"/></g>`
      : `<g><rect x="${x - 3}" y="${up ? y - 34 : y}" width="6" height="34" fill="#9aa0ad"/><rect x="${x - 12}" y="${up ? y - 46 : y + 24}" width="24" height="22" rx="8" fill="url(#hm)"/><circle cx="${x}" cy="${up ? y + 26 : y - 26}" r="9" fill="url(#hm)" stroke="#6d7280" stroke-width="2"/><circle cx="${x}" cy="${up ? y + 26 : y - 26}" r="3" fill="#4b505c"/></g>`;
    const top = 62, bot = 238;
    let wires = '';
    for (let k = 0; k < n; k++) { const left = k < n / 2, j = left ? k : n - 1 - k, x = (violin ? [52, 24] : pegs.length === 3 ? [70, 44, 18] : [62, 26])[j] ?? 20, y = violin ? (left ? 118 : 182) : left ? top + 26 : bot - 26; wires += `<path d="M${x} ${y}L80 ${cy(k)}" stroke="#d9d4c5" stroke-width="${this.gauge(I, k) * .6}"/>`; }
    const body = violin ? '<path d="M0 108C10 96 40 100 80 30V270C40 200 10 204 0 192z" fill="url(#hw)"/>' : `<path d="M0 ${top + 8}Q0 ${top} 8 ${top}H52Q66 ${top} 80 30V270Q66 ${bot} 52 ${bot}H8Q0 ${bot} 0 ${bot - 8}z" fill="url(#hw)"/>`;
    const px = violin ? [[52, 110, 1], [24, 110, 1], [52, 190, 0], [24, 190, 0]] : (pegs.length === 3 ? [70, 44, 18] : [62, 26]).flatMap(x => [[x, top, 1], [x, bot, 0]]);
    return `<svg class="headstock" viewBox="0 0 80 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="hw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${violin ? '#8a431b' : '#c98d4e'}"/><stop offset=".5" stop-color="${violin ? '#b8632a' : '#e0ad6c'}"/><stop offset="1" stop-color="${violin ? '#7a3814' : '#b87b3f'}"/></linearGradient><linearGradient id="hm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f5f7"/><stop offset=".5" stop-color="#b6bbc6"/><stop offset="1" stop-color="#7f8592"/></linearGradient></defs>${violin ? px.map(p => peg(...p)).join('') + body : body + px.map(p => peg(...p)).join('')}${wires}</svg>`;
  }

  /* ---------- 기타 & 우쿨렐레 코드 ---------- */
  chords(I) {
    const out = [el('cpick', this.slots.map((c, i) => `<button style="--c:${BAR_COLORS[i]}" data-slot="${i}" aria-pressed="${i === this.slot}">${c}</button>`).join(''))];
    out.push(el('ptools', `${this.toneBar(this.inst)}<button data-act="more" aria-expanded="${this.more}">${this.more ? '닫기' : '코드 바꾸기'}</button>` + (this.more ? '<p class="chint"><b></b> 버튼을 무엇으로 바꿀까요?</p><button class="creset" data-act="chreset">처음 코드로</button>' : '')));
    if (this.more) out.push(el('cmore', TYPES.map(([t, n]) => `<b>${n}</b>` + ROOTS.map(r => `<button data-chord="${r + t}" aria-pressed="${r + t === this.chord}">${r + t}</button>`).join('')).join('')));
    if (this.more) out.find(x => x.querySelector('.chint')).querySelector('.chint b').textContent = this.chord;
    out.push(this.chordNeck(I));
    return out;
  }
  chordNeck(I) {
    const uke = I.look === 'ukulele', map = chordMapOf(this.inst), nStr = I.strings.length;
    const open = [...I.strings].reverse(), sh = [...map[this.chord]], nums = sh.filter(x => x !== 'x').map(Number), hi = Math.max(...nums), base = hi <= 4 ? 1 : Math.min(...nums.filter(Boolean));
    // 줄 연주·타브 악보와 같게 1번 줄(가는 줄)이 맨 위에 오도록 그린다
    const box = el('neck cneck'); if (this.more) box.style.display = 'none';
    const bodySvg = uke
      ? `<svg class="gbody ubody" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="ubg" cx=".42" cy=".48" r=".78"><stop offset="0" stop-color="#eea85c"/><stop offset=".6" stop-color="#c97932"/><stop offset="1" stop-color="#934f19"/></radialGradient></defs><rect width="400" height="300" fill="url(#ubg)"/><path d="M24-18C90-8 136 22 188 18C246 14 298-14 388-10V310C298 314 246 286 188 282C136 278 90 308 24 318z" fill="none" stroke="#f7d9a3" stroke-opacity=".45" stroke-width="5"/><circle cx="164" cy="150" r="88" fill="none" stroke="#5d2f0e" stroke-width="5"/><circle cx="164" cy="150" r="80" fill="none" stroke="#f8e3b8" stroke-dasharray="9 5" stroke-width="3.5"/><circle cx="164" cy="150" r="71" fill="#231208"/><rect x="308" y="72" width="24" height="156" rx="8" fill="#4b250c" stroke="#2c1405" stroke-width="2"/><rect x="316" y="84" width="5" height="132" rx="2" fill="#f7eedc"/></svg>`
      : `<svg class="gbody" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="gb" cx=".45" cy=".5" r=".8"><stop offset="0" stop-color="#f3cf92"/><stop offset="1" stop-color="#d79b52"/></radialGradient></defs><rect width="400" height="300" fill="url(#gb)"/><circle cx="170" cy="150" r="106" fill="none" stroke="#7b4a22" stroke-width="5"/><circle cx="170" cy="150" r="98" fill="none" stroke="#f7e6c4" stroke-width="4"/><circle cx="170" cy="150" r="88" fill="#2a170c"/></svg>`;
    box.innerHTML = `<div class="board">` + sh.map((x, i) => {
      const sIdx = nStr - 1 - i;
      const n = x === 'x' ? '' : `data-n="${open[i] + +x}" data-v="${i}"`;
      const fr = Array.from({ length: 5 }, (_, k) => `<i>${x !== 'x' && +x === base + k ? '<em></em>' : ''}</i>`).join('');
      return `<button class="cstr ${x === 'x' ? 'mute' : ''}" ${n} aria-label="${x === 'x' ? '치지 않는 줄' : solName(open[i] + +x)}"><span class="wire ${this.wound(I, sIdx) ? 'wound' : ''}" style="--t:${this.gauge(I, sIdx)}px"></span><b>${x === 'x' ? '×' : x === '0' ? '○' : ''}</b><span class="cf">${fr}</span><span class="cbodyz"></span></button>`;
    }).reverse().join('') + `</div>` + bodySvg + (base > 1 ? `<p class="cbase">${base}번 칸부터</p>` : '');
    return box;
  }

  /* ---------- 버추얼 드럼 (Musicca 6종 드럼 세트 + 스틱·심벌·페달 GPU 애니메이션) ---------- */
  kit() {
    const tones = INST.drum.tones, cur = this.E.bank.toneOf('drum');
    const curLabel = tones.find(t => t[0] === cur)?.[1] || '스탠다드';
    const sc = k => this.keyed ? `<span class="m-sc${k === 'R' ? ' m-sc-bot' : ''}">${k}</span>` : '';
    return el('m-kit-wrap', `
      <div class="m-bar">
        <div class="m-drop">
          <button type="button" data-act="drumdrop" aria-expanded="${this.drumDrop}">드럼 세트: <b>${curLabel}</b> ▾</button>
          <ul class="${this.drumDrop ? 'active' : ''}">
            ${tones.map(([k, n]) => `<li class="${k === cur ? 'active' : ''}" data-act="tone:${k}">${n}</li>`).join('')}
          </ul>
        </div>
        <button type="button" data-act="keyed" aria-pressed="${this.keyed}">${this.keyed ? '단축키 숨기기' : '단축키 보기'}</button>
      </div>
      <div class="m-drums">
        <img src="img/drums/kit-${cur}.webp" alt="드럼 세트" width="1300" height="825" draggable="false">
        <div class="m-sticks" aria-hidden="true">
          <span class="ms ms-snareL ms-L" data-stick="snareLeft"></span>
          <span class="ms ms-snareR ms-R" data-stick="snareRight"></span>
          <span class="ms ms-hatL ms-L" data-stick="hihatLeft"></span>
          <span class="ms ms-hatR ms-R" data-stick="hihatRight"></span>
          <span class="ms ms-crash ms-L" data-stick="crash"></span>
          <span class="ms ms-ride ms-R" data-stick="ride"></span>
          <span class="ms ms-tom1 ms-L" data-stick="tom1"></span>
          <span class="ms ms-tom2 ms-R" data-stick="tom2"></span>
          <span class="ms ms-floor ms-R" data-stick="floor"></span>
          <span class="ms ms-defL ms-L"></span>
          <span class="ms ms-defR ms-R"></span>
        </div>
        <div class="m-bass" data-n="36" data-drum="bass" role="button" aria-label="베이스 드럼 (X)">
          <div class="m-bpedal"><div class="m-bhead"></div><div class="m-bfoot"></div></div>
          ${sc('X')}
        </div>
        <div class="m-hihat">
          <div class="m-hh-cym"></div>
          <div class="m-hh-pads">
            <div data-n="46" data-v="hat" data-drum="hihatRight" role="button" aria-label="오픈 하이햇 (E)">${sc('E')}</div>
            <div data-n="42" data-v="hat" data-drum="hihatRightClosed" role="button" aria-label="클로즈 하이햇 (R)">${sc('R')}</div>
          </div>
          <div class="m-hh-pedal" data-n="44" data-v="hat" data-drum="hihatFoot" role="button" aria-label="하이햇 페달 (C)">
            <div class="m-hh-chain"></div>
            <div class="m-hh-foot"></div>
            ${sc('C')}
          </div>
        </div>
        <div class="m-snare">
          <div class="m-sn-drum" data-n="38" data-drum="snareRight" role="button" aria-label="스네어 드럼 (S)">${sc('S')}</div>
          <div class="m-sn-cross" data-n="37" data-drum="snareRightCrossStick" role="button" aria-label="크로스 스틱 (D)">${sc('D')}</div>
        </div>
        <div class="m-tom1" data-n="48" data-drum="tom1" role="button" aria-label="하이 탐 (G)">${sc('G')}</div>
        <div class="m-tom2" data-n="45" data-drum="tom2" role="button" aria-label="로 탐 (H)">${sc('H')}</div>
        <div class="m-crash">
          ${sc('Y')}
          <span class="m-fix"></span>
          <div class="m-cr-flk"></div>
          <div class="m-cr-cym"></div>
          <div class="m-cr-hit" data-n="49" data-drum="crash" role="button" aria-label="크래시 심벌 (Y)"></div>
        </div>
        <div class="m-ride">
          ${sc('U')}
          <div class="m-rd-cym"></div>
          <span class="m-fix"></span>
          <div class="m-rd-hit" data-n="51" data-drum="ride" role="button" aria-label="라이드 심벌 (U)"></div>
        </div>
        <div class="m-floor" data-n="41" data-drum="floor" role="button" aria-label="플로어 탐 (J)">${sc('J')}</div>
      </div>`);
  }

  animDrum(part) {
    const box = this.root.querySelector('.m-drums'); if (!box?.animate) return;
    if (part === 'bass') {
      box.querySelector('.m-bhead')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(10%)' }, { transform: 'translateY(0)' }], { duration: 110 });
      box.querySelector('.m-bfoot')?.animate([{ transform: 'perspective(180px) rotateX(0deg) translateY(0)' }, { transform: 'perspective(180px) rotateX(28deg) translateY(9%)' }, { transform: 'perspective(180px) rotateX(0deg) translateY(0)' }], { duration: 150 });
    } else if (part === 'hihatLeft' || part === 'hihatRight') {
      box.querySelector('.m-hh-cym')?.animate([
        { transform: 'rotate(0deg)' }, { transform: 'rotate(2.3deg)', offset: .18 },
        { transform: 'rotate(-1.6deg)', offset: .42 }, { transform: 'rotate(1.8deg)', offset: .66 },
        { transform: 'rotate(.5deg)', offset: .84 }, { transform: 'rotate(0deg)' },
      ], { duration: 520, easing: 'ease-out' });
      const foot = box.querySelector('.m-hh-foot'), chain = box.querySelector('.m-hh-chain');
      if (foot) foot.style.transform = '';
      if (chain) chain.style.transform = '';
    } else if (part === 'hihatLeftClosed' || part === 'hihatRightClosed') {
      box.querySelector('.m-hh-cym')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(1.2%)', offset: .3 }, { transform: 'translateY(.8%)' }], { duration: 240 });
      const foot = box.querySelector('.m-hh-foot'), chain = box.querySelector('.m-hh-chain');
      if (foot) foot.style.transform = 'translateY(6%) rotate(-10deg) scaleY(.82)';
      if (chain) chain.style.transform = 'translateY(9%)';
    } else if (part === 'hihatFoot') {
      box.querySelector('.m-hh-cym')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(1.4%)' }, { transform: 'translateY(.8%)' }], { duration: 120 });
      box.querySelector('.m-hh-foot')?.animate([{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(7%) rotate(-11deg) scaleY(.8)' }, { transform: 'translateY(5%) rotate(-9deg) scaleY(.84)' }], { duration: 130 });
      box.querySelector('.m-hh-chain')?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(10%)' }], { duration: 110 });
    } else if (part === 'crash') {
      const cym = box.querySelector('.m-cr-cym'), flk = box.querySelector('.m-cr-flk');
      cym?.animate([
        { transform: 'scaleY(1) rotate(0deg)', opacity: 1 },
        { transform: 'scaleY(1.28) rotate(1.2deg)', opacity: 1, offset: .08 },
        { transform: 'scaleY(.82)', opacity: .15, offset: .18 },
        { transform: 'scaleY(1.22) rotate(-2.8deg)', opacity: 1, offset: .32 },
        { transform: 'scaleY(.87)', opacity: .2, offset: .46 },
        { transform: 'scaleY(1.16) rotate(0deg)', opacity: 1, offset: .6 },
        { transform: 'scaleY(.92)', opacity: .35, offset: .74 },
        { transform: 'scaleY(1.06) rotate(-1deg)', opacity: 1, offset: .88 },
        { transform: 'scaleY(1) rotate(0deg)', opacity: 1 },
      ], { duration: 1350, easing: 'ease-out' });
      flk?.animate([
        { transform: 'scaleY(1) rotate(0deg)' },
        { transform: 'scaleY(1.28) rotate(1.2deg)', offset: .08 },
        { transform: 'scaleY(.82)', offset: .18 },
        { transform: 'scaleY(1.22) rotate(-2.8deg)', offset: .32 },
        { transform: 'scaleY(.87)', offset: .46 },
        { transform: 'scaleY(1.16) rotate(0deg)', offset: .6 },
        { transform: 'scaleY(.92)', offset: .74 },
        { transform: 'scaleY(1.06) rotate(-1deg)', offset: .88 },
        { transform: 'scaleY(1) rotate(0deg)' },
      ], { duration: 1350, easing: 'ease-out' });
    } else if (part === 'ride') {
      box.querySelector('.m-rd-cym')?.animate([
        { transform: 'scaleY(1.03)' }, { transform: 'scaleY(1.11)', offset: .14 },
        { transform: 'scaleY(.91)', offset: .3 }, { transform: 'scaleY(1.05)', offset: .48 },
        { transform: 'scaleY(.97)', offset: .66 }, { transform: 'scaleY(1.02)', offset: .84 },
        { transform: 'scaleY(1.03)' },
      ], { duration: 1200, easing: 'ease-out' });
    }

    // 드럼스틱 타격 애니메이션 (양손 교차 연주 반영)
    if (part === 'bass' || part === 'hihatFoot') return;
    const now = performance.now(), dt = now - this.lastDrumAt;
    this.lastDrumAt = now;
    let sp = part;
    if (dt < 500) {
      const pair = this.lastDrumPart + ':' + part;
      if (/^(ride|hihatRight|hihatRightClosed):(snareRight|snareRightCrossStick)$/.test(pair)) sp = 'snareLeft';
      else if (/^(snareRight|snareRightCrossStick):(hihatLeft|hihatLeftClosed)$/.test(pair)) sp = 'hihatRight';
    }
    this.lastDrumPart = part;

    const STICK_MAP = {
      snareLeft: ['snareLeft', '.ms-L', 'rotate(-30deg)', 'rotate(-70deg)'],
      snareLeftCrossStick: ['snareLeft', '.ms-L', 'rotate(-30deg)', 'rotate(-70deg)'],
      snareRight: ['snareRight', '.ms-R', 'rotate(-30deg)', 'rotate(-70deg)'],
      snareRightCrossStick: ['snareRight', '.ms-R', 'rotate(-30deg)', 'rotate(-70deg)'],
      hihatLeft: ['hihatLeft', '.ms-L', 'rotate(-30deg)', 'rotate(-70deg)'],
      hihatLeftClosed: ['hihatLeft', '.ms-L', 'rotate(-30deg)', 'rotate(-70deg)'],
      hihatRight: ['hihatRight', '.ms-R', 'rotate(-30deg)', 'rotate(-75deg)'],
      hihatRightClosed: ['hihatRight', '.ms-R', 'rotate(-30deg)', 'rotate(-75deg)'],
      crash: ['crash', '.ms-L', 'rotate(-30deg)', 'rotate(-52deg) scaleY(.82)'],
      ride: ['ride', '.ms-R', 'rotate(30deg)', 'rotate(52deg)'],
      tom1: ['tom1', '.ms-L', 'rotate(-10deg)', 'perspective(180px) rotateX(-55deg) rotate(-38deg)'],
      tom2: ['tom2', '.ms-R', 'rotate(10deg)', 'perspective(180px) rotateX(-55deg) rotate(12deg)'],
      floor: ['floor', '.ms-R', 'rotate(40deg)', 'rotate(70deg)'],
    };
    const cfg = STICK_MAP[sp]; if (!cfg) return;
    const [key, sideSel, restTf, hitTf] = cfg;
    box.querySelectorAll(sideSel).forEach(s => { s.style.opacity = '0'; });
    const stick = box.querySelector(`[data-stick="${key}"]`);
    if (stick) {
      stick.style.opacity = '1';
      stick.animate([{ transform: restTf }, { transform: hitTf, offset: .22 }, { transform: restTf }], { duration: 240, easing: 'ease-out' });
    }
  }

  /* ---------- 드럼 머신 ---------- */
  machine() {
    const per = this.w >= 620 ? 16 : 8, pages = this.bars * 16 / per; this.page = Math.min(this.page, pages - 1);
    const from = this.page * per, box = el('machine');
    this.lastStep = -1;
    const topBar = `<div class="mtop">${this.toneBar('drum')}${pages > 1 ? `<div class="seg mtabs${pages === 8 ? ' p8' : ''}">${Array.from({ length: pages }, (_, i) => `<button data-act="page:${i}" aria-pressed="${i === this.page}">${per === 16 ? `${i + 1}마디` : `${Math.floor(i / 2) + 1}마디 ${i % 2 ? '뒤' : '앞'}`}</button>`).join('')}</div>` : ''}</div>`;
    let h = `<div class="mgrid" style="grid-template-columns:minmax(58px,auto) repeat(${per},1fr)"><i></i>${Array.from({ length: per }, (_, i) => `<i class="mh" data-col="${from + i}">${i % 4 ? '' : (from + i) % 16 / 4 + 1}</i>`).join('')}`;
    ROWS.forEach(([m, n], r) => {
      h += `<b>${n}</b>`;
      for (let i = from; i < from + per; i++) h += `<button data-cell="${m}:${i}" class="${(this.pattern[m] || []).includes(i) ? 'on' : ''} ${Math.floor(i / 4) % 2 ? 'alt' : ''}" style="--c:${ROW_COLORS[r]}" aria-label="${n} ${i + 1}번 칸"></button>`;
    });
    box.innerHTML = topBar + h + `</div><div class="mbtns"><button class="btn" data-act="listen" id="mListen">미리 듣기</button><button class="btn" data-act="basic">기본 박자</button>${this.bars > 1 ? `<button class="btn" data-act="copy">${this.bars === 2 ? '1마디를 2마디에 복사' : `1마디를 2~${this.bars}마디에 복사`}</button>` : ''}<button class="btn" data-act="clear">비우기</button><button class="btn rec" data-act="stack">이 박자로 쌓기</button></div>`;
    this.onDraw?.();
    return box;
  }
  paint(c, on) {
    if (c.classList.contains('on') === on) return;
    const [m, i] = c.dataset.cell.split(':').map(Number); c.classList.toggle('on', on);
    const l = new Set(this.pattern[m] || []); on ? l.add(i) : l.delete(i); this.pattern[m] = [...l].sort((a, b) => a - b);
    if (on && !this.E.playing) this.E.noteOn('drum', m);
    this.onPattern();
  }
  playhead(step) {
    if (step === this.lastStep) return; this.lastStep = step;
    this.root.querySelectorAll('.mh').forEach(x => x.classList.toggle('now', +x.dataset.col === step));
  }
}
