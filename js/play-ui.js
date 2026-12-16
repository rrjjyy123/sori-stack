// 악기별 연주 화면: 건반, 지판, 기타 코드, 드럼 세트, 드럼 머신
import { INST, CHORDS, ROOTS, TYPES, solName, isBlack } from './instruments.js?v=9';

const BAR_COLORS = ['#ff6b57', '#ff9c3d', '#ffc23d', '#8fd14f', '#3ecf8e', '#5cc8ff', '#a78bff'];
const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
export const ROWS = [[49, '크래시'], [46, '오픈 하이햇'], [42, '하이햇'], [39, '클랩'], [45, '미드 탐'], [38, '스네어'], [36, '베이스 드럼']];
const BASIC = { 36: [0, 8, 10], 38: [4, 12], 42: [0, 2, 4, 6, 8, 10, 12, 14] };

// 큰 코드 버튼 6개. 바꾼 코드는 기기에 남긴다
const BASE_CHORDS = ['C', 'Dm', 'Em', 'F', 'G', 'Am'], SLOT_KEY = 'sori-stack-chords';
const loadSlots = () => { try { const a = JSON.parse(localStorage.getItem(SLOT_KEY)); if (a?.length === 6 && a.every(c => Object.hasOwn(CHORDS, c))) return a; } catch {} return [...BASE_CHORDS]; };
const saveSlots = a => { try { localStorage.setItem(SLOT_KEY, JSON.stringify(a)); } catch {} };

export class PlayUI {
  constructor(root, E) {
    Object.assign(this, { root, E, inst: null, mode: null, names: true, slots: loadSlots(), slot: 0, more: false, shift: {}, pattern: {}, bars: 1, page: 0, onPattern: () => {} });
    this.touch = new Map();
    root.addEventListener('pointerdown', e => this.down(e));
    addEventListener('pointermove', e => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => this.up(e));
    root.addEventListener('contextmenu', e => e.preventDefault());
    root.addEventListener('click', e => this.click(e));
    new ResizeObserver(() => { const w = root.clientWidth; if (w && w !== this.w && this.inst) { this.w = w; this.draw(); } }).observe(root);
  }
  show(inst, mode) { this.releaseAll(); this.inst = inst; this.mode = mode; this.w = this.root.clientWidth; this.draw(); }
  hide() { this.releaseAll(); this.inst = null; this.root.replaceChildren(); }
  draw() {
    const I = INST[this.inst]; this.root.className = 'playarea ui-' + I.ui + (I.look ? ' look-' + I.look : '') + (this.names ? '' : ' nonames');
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

  /* ---------- 손가락 입력 ---------- */
  at(x, y) { const n = document.elementFromPoint(x, y)?.closest?.('[data-n]'); return n && this.root.contains(n) ? n : null; }
  down(e) {
    const cell = e.target.closest?.('[data-cell]');
    if (cell) { e.preventDefault(); const on = !cell.classList.contains('on'); this.touch.set(e.pointerId, { paint: on }); return this.paint(cell, on); }
    const sl = e.target.closest?.('[data-slot]');
    if (sl) { e.preventDefault(); try { e.target.releasePointerCapture(e.pointerId); } catch {} this.touch.set(e.pointerId, { slot: +sl.dataset.slot }); return this.playSlot(+sl.dataset.slot); }
    const ch = e.target.closest?.('[data-chord]'); if (ch) { e.preventDefault(); return this.setSlot(ch.dataset.chord); }
    const n = e.target.closest?.('[data-n]'); if (!n) return;
    e.preventDefault(); try { e.target.releasePointerCapture(e.pointerId); } catch {}
    const p = { x: e.clientX, y: e.clientY, grp: {} }; this.touch.set(e.pointerId, p); this.press(p, n);
  }
  move(e) {
    const p = this.touch.get(e.pointerId); if (!p) return;
    if (p.paint != null) { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-cell]'); if (c) this.paint(c, p.paint); return; }
    if (p.slot != null) { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-slot]'); if (c && +c.dataset.slot !== p.slot) { p.slot = +c.dataset.slot; this.playSlot(p.slot); } return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y, k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8)), x0 = p.x, y0 = p.y;
    for (let i = 1; i <= k; i++) {           // 빠르게 쓸어도 줄을 건너뛰지 않게
      const n = this.at(x0 + dx * i / k, y0 + dy * i / k);
      if (n !== p.n) { const leg = n && p.n && n.dataset.v === p.n.dataset.v; this.release(p); if (n && INST[this.inst]?.ui !== 'drum') this.press(p, n, leg); }
    }
    p.x = e.clientX; p.y = e.clientY;
  }
  up(e) { const p = this.touch.get(e.pointerId); if (p) { this.touch.delete(e.pointerId); this.release(p); } }
  press(p, n, legato) { p.n = n; p.h = this.sound(n, { grp: p.grp, legato }); }
  release(p) { if (p.h) this.E.noteOff(p.h); if (p.n) { const n = p.n; n.holding = Math.max(0, (n.holding || 1) - 1); if (!n.holding) setTimeout(() => { if (!n.holding) n.classList.remove('hit'); }, 80); } p.h = p.n = null; }
  releaseAll() { for (const p of this.touch.values()) this.release(p); this.touch.clear(); }
  sound(n, o) {
    n.holding = (n.holding || 0) + 1; n.classList.add('hit');
    this.ring(n.closest('.fstr, .cstr'));
    return this.E.noteOn(this.inst, +n.dataset.n, { voice: n.dataset.v, ...o });
  }
  // 줄이 떨리는 모습
  ring(row) { const l = row?.querySelector('.wire'); if (l) { l.classList.remove('ring'); void l.offsetWidth; l.classList.add('ring'); } }
  tap(n, o) { const p = {}; p.n = n; p.h = this.sound(n, o); setTimeout(() => this.release(p), 150); }
  // 코드를 누르면 바로 굵은 줄부터 훑어 친다
  get chord() { return this.slots[this.slot]; }
  playSlot(k) {
    this.slot = k;
    this.syncChords();
    const body = this.chordNeck(INST.guitar); this.root.querySelector('.cneck').replaceWith(body);
    const grp = {}; let i = 0;
    body.querySelectorAll('.cstr').forEach((n, k) => n.dataset.n ? this.tap(n, { grp, delay: i++ * .016 }) : this.E.cutVoice(this.inst, k));
  }
  // 다른 코드를 누르면 고른 큰 버튼이 그 코드로 바뀌고 소리가 난다
  setSlot(c) { this.slots[this.slot] = c; saveSlots(this.slots); this.playSlot(this.slot); }
  reguide() { const c = this.guided; this.guided = null; this.guide(c); }
  syncChords() {
    this.root.querySelectorAll('[data-slot]').forEach(b => { const k = +b.dataset.slot; b.textContent = this.slots[k]; b.setAttribute('aria-pressed', k === this.slot); });
    this.root.querySelectorAll('[data-chord]').forEach(b => b.setAttribute('aria-pressed', b.dataset.chord === this.chord));
    this.reguide();
    const h = this.root.querySelector('.chint b'); if (h) h.textContent = this.chord;
  }
  key(i) { if (this.inst === 'drum' && this.mode === 'machine') return; if (this.mode === 'chords') { if (i < 6) this.playSlot(i); return; } const n = this.root.querySelectorAll('[data-n]')[i]; if (n) this.tap(n); }
  click(e) {
    if (e.detail === 0) {                    // 키보드
      const sl = e.target.closest('[data-slot]'); if (sl) return this.playSlot(+sl.dataset.slot);
      const ch = e.target.closest('[data-chord]'); if (ch) return this.setSlot(ch.dataset.chord);
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const [a, v] = b.dataset.act.split(':'), id = this.inst;
    if (a === 'shift') { this.shift[id] = (this.shift[id] || 0) + +v; this.draw(); }
    else if (a === 'at') { this.at = { ...this.at, [id]: +v }; this.draw(); }
    else if (a === 'names') { this.names = !this.names; this.draw(); }
    else if (a === 'chreset') { this.slots = [...BASE_CHORDS]; saveSlots(this.slots); this.syncChords(); }
    else if (a === 'more') { this.more = !this.more; this.draw(); }
    else if (a === 'page') { this.page = +v; this.draw(); }
    else if (a === 'basic') { this.pattern = {}; for (const m in BASIC) this.pattern[m] = Array.from({ length: this.bars }, (_, b) => BASIC[m].map(i => i + b * 16)).flat(); this.draw(); this.onPattern(); }
    else if (a === 'clear') { this.pattern = {}; this.draw(); this.onPattern(); }
    else if (a === 'copy') { for (const m in this.pattern) { const l = this.pattern[m].filter(i => i < 16); this.pattern[m] = [...l, ...l.map(i => i + 16)]; } this.draw(); this.onPattern(); }
    else if (a === 'listen' || a === 'stack') this.onAct?.(a);
  }
  // 보이는 구간 고르기: 지금 구간이 어둡게 보인다. ps = [[자리, 이름], ...]
  posBar(ps, at) { return ps.length > 1 ? `<div class="seg pseg" role="group" aria-label="음 높이 구간">${ps.map(([v, n]) => `<button data-act="at:${v}" aria-pressed="${v === at}">${n}</button>`).join('')}</div>` : ''; }
  tools(ps = [], at = 0) {
    return el('ptools', `${this.posBar(ps, at)}<button class="namebtn" data-act="names" aria-pressed="${this.names}">음 이름</button>`);
  }


  /* ---------- 건반 ---------- */
  keys(I) {
    const white = []; for (let m = I.lo; m <= I.hi; m++) if (!isBlack(m)) white.push(m);
    const show = Math.min(white.length, this.w >= 760 ? 15 : this.w >= 520 ? 11 : 8);
    const max = white.length - show, step = show >= 15 ? 7 : 4, home = white.indexOf(I.start);
    let s = this.shift[this.inst] || 0, at = home + s * step;
    const clampAt = x => Math.max(0, Math.min(max, x)), ats = [...new Set(Array.from({ length: Math.ceil(white.length / step) * 2 + 1 }, (_, k) => clampAt(home + (k - Math.ceil(white.length / step)) * step)))].sort((a, b) => a - b);
    if (this.at?.[this.inst] != null) at = ats.reduce((a, b) => Math.abs(b - this.at[this.inst]) < Math.abs(a - this.at[this.inst]) ? b : a);
    if (at < 0 || at > max) { at = Math.max(0, Math.min(max, at)); }
    this.shift[this.inst] = s = Math.round((at - home) / step) || (at > home ? 1 : at < home ? -1 : 0);
    const vis = white.slice(at, at + show), w = 100 / show, box = el('keys');
    vis.forEach((m, i) => {
      const c = this.inst === 'xylophone' ? `--c:${BAR_COLORS[[0, 2, 4, 5, 7, 9, 11].indexOf(m % 12)]};--h:${100 - i * 34 / show}%;` : '';
      box.insertAdjacentHTML('beforeend', `<button class="wk" data-n="${m}" style="left:${i * w}%;width:${w}%;${c}" aria-label="${solName(m)}"><span>${solName(m)}</span></button>`);
    });
    vis.forEach((m, i) => {
      if (i < show - 1 && isBlack(m + 1)) box.insertAdjacentHTML('beforeend', `<button class="bk" data-n="${m + 1}" style="left:${(i + 1) * w - w * .31}%;width:${w * .62}%;--h:${100 - i * 34 / show}%" aria-label="${solName(m + 1)}"><span>${solName(m + 1)}</span></button>`);
    });
    const kn = ats.length === 2 ? ['낮은 음', '높은 음'] : ats.length === 3 ? ['낮은 음', '가운데', '높은 음'] : ats.map((_, i) => i === 0 ? '낮은 음' : i === ats.length - 1 ? '높은 음' : `${i + 1}`);
    return [this.tools(ats.map((v, i) => [v, kn[i]]), at), box];
  }

  /* ---------- 지판 ---------- */
  frets(I) {
    const wide = this.w >= 760, min = wide ? 54 : 50, head = wide ? 132 : 46;
    const show = Math.max(4, Math.min(I.frets, Math.floor((this.w - head) / min))), max = I.frets - show, step = Math.max(1, show - 1);
    let at = (this.shift[this.inst] || 0) * step; at = Math.max(0, Math.min(max, at)); this.shift[this.inst] = Math.ceil(at / step);
    const ats = [...new Set(Array.from({ length: Math.ceil(max / step) + 1 }, (_, k) => Math.min(max, k * step)))];
    if (this.at?.[this.inst] != null) at = ats.reduce((a, b) => Math.abs(b - this.at[this.inst]) < Math.abs(a - this.at[this.inst]) ? b : a);
    // 실제 악기처럼 몸통 쪽으로 갈수록 칸이 좁아진다(누르기 좋게 차이를 조금 줄임)
    const cols = `${wide ? 52 : head}px ` + Array.from({ length: show }, (_, i) => `${(2 ** (-(at + i) / 22)).toFixed(3)}fr`).join(' ');
    const violin = I.look === 'violin', box = el('neck'), n = I.strings.length;
    let h = '<div class="board">';
    if (!violin) h += `<div class="inlays" style="grid-template-columns:${cols}"><i></i>${Array.from({ length: show }, (_, i) => { const f = at + 1 + i; return `<i class="${f === 12 ? 'two' : [3, 5, 7, 9].includes(f) ? 'one' : ''}"></i>`; }).join('')}</div>`;
    I.strings.forEach((o, i) => {
      h += `<div class="fstr" style="grid-template-columns:${cols}"><span class="wire ${this.wound(I, i) ? 'wound' : ''}" style="--t:${this.gauge(I, i)}px"></span><button class="open" data-n="${o}" data-v="${i}" aria-label="빈 줄 ${solName(o)}"><span>${solName(o)}</span></button>`;
      for (let f = at + 1; f <= at + show; f++) h += `<button data-n="${o + f}" data-v="${i}" class="${isBlack(o + f) ? 'sharp' : ''}" aria-label="${solName(o + f)}"><span>${solName(o + f)}</span></button>`;
      h += '</div>';
    });
    h += '</div>';
    const vb = violin ? `<svg class="vbody" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="vb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8f4514"/><stop offset=".25" stop-color="#c9721f"/><stop offset=".7" stop-color="#e39a3c"/><stop offset="1" stop-color="#cf7f28"/></linearGradient></defs>${[['M420-30H250C110-20 14 40 14 150S110 320 250 330H420z', 'url(#vb)', '#4a1f08', 9], ['M410-12H260C130 0 40 60 40 150S130 300 260 312H410', 'none', '#3a1806', 3], ['M410-6H264C138 6 47 64 47 150S138 294 264 306H410', 'none', '#f0bf72', 2]].map(([d, f, c, w]) => `<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}" vector-effect="non-scaling-stroke"/>`).join('')}</svg>` : '';
    box.innerHTML = vb + (wide ? this.headstock(I, n) : '') + h;
    const num = el('fnum', `<i></i>${Array.from({ length: show }, (_, i) => `<i class="${[3, 5, 7, 9, 12].includes(at + 1 + i) ? 'dot' : ''}">${at + 1 + i}</i>`).join('')}`);
    num.style.gridTemplateColumns = cols; if (wide) num.style.marginLeft = '80px';
    return [this.tools(ats.map(v => [v, `${v + 1}~${v + show}칸`]), at), box, ...(violin ? [] : [num])];
  }
  wound(I, i) { return I.look === 'bass' || (I.look === 'guitar' && i >= 3) || (I.look === 'violin' && i >= 1); }
  gauge(I, i) { return (I.look === 'bass' ? [3.2, 4.2, 5.2, 6.4] : I.look === 'violin' ? [1.6, 2.2, 2.8, 3.4] : [1.6, 2, 2.5, 3, 3.6, 4.2])[i]; }
  headstock(I, n) {
    const pegs = I.look === 'guitar' ? [0, 1, 2] : [0, 1], H = 300, violin = I.look === 'violin', cy = k => H * (k + .5) / n;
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

  /* ---------- 기타 코드 ---------- */
  chords(I) {
    const out = [el('cpick', this.slots.map((c, i) => `<button style="--c:${BAR_COLORS[i]}" data-slot="${i}" aria-pressed="${i === this.slot}">${c}</button>`).join(''))];
    out.push(el('ptools', `<button data-act="more" aria-expanded="${this.more}">${this.more ? '닫기' : '코드 바꾸기'}</button>` + (this.more ? '<p class="chint"><b></b> 버튼을 무엇으로 바꿀까요?</p><button class="creset" data-act="chreset">처음 코드로</button>' : '')));
    if (this.more) out.push(el('cmore', TYPES.map(([t, n]) => `<b>${n}</b>` + ROOTS.map(r => `<button data-chord="${r + t}" aria-pressed="${r + t === this.chord}">${r + t}</button>`).join('')).join('')));
    if (this.more) out.find(x => x.querySelector('.chint')).querySelector('.chint b').textContent = this.chord;
    out.push(this.chordNeck(I));
    return out;
  }
  chordNeck(I) {
    const open = [...I.strings].reverse(), sh = [...CHORDS[this.chord]], nums = sh.filter(x => x !== 'x').map(Number), hi = Math.max(...nums), base = hi <= 4 ? 1 : Math.min(...nums.filter(Boolean));
    const box = el('neck cneck'); if (this.more) box.style.display = 'none'; // 코드를 바꾸는 동안에는 자리를 내준다
   
    box.innerHTML = `<div class="board">` + sh.map((x, i) => {
      const n = x === 'x' ? '' : `data-n="${open[i] + +x}" data-v="${i}"`;
      const fr = Array.from({ length: 5 }, (_, k) => `<i>${x !== 'x' && +x === base + k ? '<em></em>' : ''}</i>`).join('');
      return `<button class="cstr ${x === 'x' ? 'mute' : ''}" ${n} aria-label="${x === 'x' ? '치지 않는 줄' : solName(open[i] + +x)}"><span class="wire ${i < 3 ? 'wound' : ''}" style="--t:${this.gauge(I, 5 - i)}px"></span><b>${x === 'x' ? '×' : x === '0' ? '○' : ''}</b><span class="cf">${fr}</span><span class="cbodyz"></span></button>`;
    }).join('') + `</div><svg class="gbody" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><radialGradient id="gb" cx=".45" cy=".5" r=".8"><stop offset="0" stop-color="#f3cf92"/><stop offset="1" stop-color="#d79b52"/></radialGradient></defs><rect width="400" height="300" fill="url(#gb)"/><circle cx="170" cy="150" r="106" fill="none" stroke="#7b4a22" stroke-width="5"/><circle cx="170" cy="150" r="98" fill="none" stroke="#f7e6c4" stroke-width="4"/><circle cx="170" cy="150" r="88" fill="#2a170c"/></svg>` + (base > 1 ? `<p class="cbase">${base}번 칸부터</p>` : '');
    return box;
  }

  /* ---------- 드럼 세트 ---------- */
  kit() {
    const lab = (x, y, t) => `<text x="${x}" y="${y}">${t}</text>`;
    const drum = (n, x, y, rx, ry, h, t) => `<g class="dr" data-n="${n}" tabindex="0" role="button" aria-label="${t}"><path d="M${x - rx} ${y}v${h}a${rx} ${ry} 0 0 0 ${rx * 2} 0v${-h}z" fill="#e5483a"/><path d="M${x - rx} ${y + h * .12}a${rx} ${ry} 0 0 0 ${rx * 2} 0v8a${rx} ${ry} 0 0 1 ${-rx * 2} 0z" fill="#d7dae6"/><path d="M${x - rx} ${y + h - 10}a${rx} ${ry} 0 0 0 ${rx * 2} 0v8a${rx} ${ry} 0 0 1 ${-rx * 2} 0z" fill="#d7dae6"/><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#f7f7fb" stroke="#d7dae6" stroke-width="6"/>${lab(x, y + 7, t)}</g>`;
    const cym = (n, x, y, rx, ry, rot, t, v = '') => `<g class="dr cy" data-n="${n}" ${v} tabindex="0" role="button" aria-label="${t}"><g transform="rotate(${rot} ${x} ${y})"><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#e8b84a" stroke="#c9962b" stroke-width="3"/><ellipse cx="${x}" cy="${y}" rx="${rx * .66}" ry="${ry * .66}" fill="none" stroke="#c9962b" stroke-width="2" opacity=".6"/><ellipse cx="${x}" cy="${y - 3}" rx="${rx * .16}" ry="${ry * .26}" fill="#c9962b"/></g>${lab(x, y + ry * .62, t)}</g>`;
    const stand = d => `<path d="${d}" fill="none" stroke="#8b90a8" stroke-width="7" stroke-linecap="round"/>`;
    return el('kit', `<svg viewBox="0 0 900 480" role="group" aria-label="드럼 세트"><g class="st">${stand('M108 190V440M108 400l-48 60M108 400l48 60')}${stand('M250 96V300')}${stand('M712 96V440M712 400l-50 60M712 400l50 60')}${stand('M228 320V440M228 400l-46 60M228 400l46 60')}</g>
      ${cym(49, 250, 78, 118, 38, -6, '크래시')}${cym(51, 716, 92, 128, 42, 8, '라이드')}
      <g class="dr" data-n="36" tabindex="0" role="button" aria-label="베이스 드럼"><circle cx="455" cy="340" r="128" fill="#e5483a"/><circle cx="455" cy="340" r="108" fill="#f7f7fb" stroke="#d7dae6" stroke-width="7"/>${lab(455, 350, '베이스 드럼')}</g>
      ${drum(48, 385, 150, 72, 28, 84, '하이 탐')}${drum(45, 545, 150, 78, 30, 92, '미드 탐')}${drum(41, 668, 290, 92, 34, 130, '플로어 탐')}${drum(38, 228, 290, 86, 32, 62, '스네어')}
      ${cym(42, 108, 196, 96, 30, 0, '하이햇', 'data-v="hat"')}
      <g class="dr" data-n="46" data-v="hat" tabindex="0" role="button" aria-label="오픈 하이햇"><rect x="14" y="96" width="150" height="52" rx="26" fill="#ffe1a0"/>${lab(89, 130, '오픈 하이햇')}</g></svg>`);
  }

  /* ---------- 드럼 머신 ---------- */
  machine() {
    const per = this.w >= 620 ? 16 : 8, pages = this.bars * 16 / per; this.page = Math.min(this.page, pages - 1);
    const from = this.page * per, box = el('machine');
    const tabs = pages > 1 ? `<div class="seg mtabs">${Array.from({ length: pages }, (_, i) => `<button data-act="page:${i}" aria-pressed="${i === this.page}">${per === 16 ? `${i + 1}마디` : `${Math.floor(i / 2) + 1}마디 ${i % 2 ? '뒤' : '앞'}`}</button>`).join('')}</div>` : '';
    let h = `<div class="mgrid" style="grid-template-columns:minmax(58px,auto) repeat(${per},1fr)"><i></i>${Array.from({ length: per }, (_, i) => `<i class="mh" data-col="${from + i}">${i % 4 ? '' : (from + i) % 16 / 4 + 1}</i>`).join('')}`;
    ROWS.forEach(([m, n], r) => {
      h += `<b>${n}</b>`;
      for (let i = from; i < from + per; i++) h += `<button data-cell="${m}:${i}" class="${(this.pattern[m] || []).includes(i) ? 'on' : ''} ${Math.floor(i / 4) % 2 ? 'alt' : ''}" style="--c:${BAR_COLORS[r]}" aria-label="${n} ${i + 1}번 칸"></button>`;
    });
    box.innerHTML = tabs + h + `</div><div class="mbtns"><button class="btn" data-act="listen" id="mListen">미리 듣기</button><button class="btn" data-act="basic">기본 박자</button>${this.bars === 2 ? '<button class="btn" data-act="copy">1마디를 2마디에 복사</button>' : ''}<button class="btn" data-act="clear">비우기</button><button class="btn rec" data-act="stack">이 박자로 쌓기</button></div>`;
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
