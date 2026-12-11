// 악기별 연주 화면: 건반, 지판, 기타 코드, 드럼 세트, 드럼 머신
import { INST, CHORDS, ROOTS, TYPES, solName, isBlack } from './instruments.js?v=3';

const BAR_COLORS = ['#ff6b57', '#ff9c3d', '#ffc23d', '#8fd14f', '#3ecf8e', '#5cc8ff', '#a78bff'];
const el = (cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
export const ROWS = [[49, '심벌'], [46, '열린 하이햇'], [42, '하이햇'], [39, '손뼉'], [45, '탐'], [38, '작은북'], [36, '큰북']];
const BASIC = { 36: [0, 8, 10], 38: [4, 12], 42: [0, 2, 4, 6, 8, 10, 12, 14] };

export class PlayUI {
  constructor(root, E) {
    Object.assign(this, { root, E, inst: null, mode: null, names: true, chord: 'C', more: false, shift: {}, pattern: {}, bars: 1, page: 0, onPattern: () => {} });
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
  }

  /* ---------- 손가락 입력 ---------- */
  at(x, y) { const n = document.elementFromPoint(x, y)?.closest?.('[data-n]'); return n && this.root.contains(n) ? n : null; }
  down(e) {
    const cell = e.target.closest?.('[data-cell]');
    if (cell) { e.preventDefault(); const on = !cell.classList.contains('on'); this.touch.set(e.pointerId, { paint: on }); return this.paint(cell, on); }
    const st = e.target.closest?.('[data-act^=strum]'); if (st) { e.preventDefault(); return this.strum(st.dataset.act.slice(6)); }
    const n = e.target.closest?.('[data-n]'); if (!n) return;
    e.preventDefault(); try { e.target.releasePointerCapture(e.pointerId); } catch {}
    const p = { x: e.clientX, y: e.clientY, grp: {} }; this.touch.set(e.pointerId, p); this.press(p, n);
  }
  move(e) {
    const p = this.touch.get(e.pointerId); if (!p) return;
    if (p.paint != null) { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-cell]'); if (c) this.paint(c, p.paint); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y, k = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8)), x0 = p.x, y0 = p.y;
    for (let i = 1; i <= k; i++) {           // 빠르게 쓸어도 줄을 건너뛰지 않게
      const n = this.at(x0 + dx * i / k, y0 + dy * i / k);
      if (n !== p.n) { this.release(p); if (n && INST[this.inst]?.ui !== 'drum') this.press(p, n); }
    }
    p.x = e.clientX; p.y = e.clientY;
  }
  up(e) { const p = this.touch.get(e.pointerId); if (p) { this.touch.delete(e.pointerId); this.release(p); } }
  press(p, n) { p.n = n; p.h = this.sound(n, p.grp); }
  release(p) { if (p.h) this.E.noteOff(p.h); if (p.n) { const n = p.n; n.holding = Math.max(0, (n.holding || 1) - 1); if (!n.holding) setTimeout(() => { if (!n.holding) n.classList.remove('hit'); }, 80); } p.h = p.n = null; }
  releaseAll() { for (const p of this.touch.values()) this.release(p); this.touch.clear(); }
  sound(n, grp) { n.holding = (n.holding || 0) + 1; n.classList.add('hit'); return this.E.noteOn(this.inst, +n.dataset.n, { voice: n.dataset.v, grp }); }
  tap(n, grp) { const p = {}; p.n = n; p.h = this.sound(n, grp); setTimeout(() => this.release(p), 120); }
  key(i) { if (this.inst === 'drum' && this.mode === 'machine') return; const n = this.root.querySelectorAll('[data-n]')[i]; if (n) this.tap(n); }
  strum(v) {
    const l = [...this.root.querySelectorAll('.cstr[data-n]')]; if (v === 'up') l.reverse();
    const grp = {}; l.forEach((n, i) => i ? setTimeout(() => this.tap(n, grp), i * 18) : this.tap(n, grp));
  }
  click(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const [a, v] = b.dataset.act.split(':'), id = this.inst;
    if (a === 'shift') { this.shift[id] = (this.shift[id] || 0) + +v; this.draw(); }
    else if (a === 'names') { this.names = !this.names; this.draw(); }
    else if (a === 'chord') { this.chord = v; this.draw(); }
    else if (a === 'more') { this.more = !this.more; this.draw(); }
    else if (a === 'strum' && e.detail === 0) this.strum(v); // 키보드로 눌렀을 때
    else if (a === 'page') { this.page = +v; this.draw(); }
    else if (a === 'basic') { this.pattern = {}; for (const m in BASIC) this.pattern[m] = Array.from({ length: this.bars }, (_, b) => BASIC[m].map(i => i + b * 16)).flat(); this.draw(); this.onPattern(); }
    else if (a === 'clear') { this.pattern = {}; this.draw(); this.onPattern(); }
    else if (a === 'copy') { for (const m in this.pattern) { const l = this.pattern[m].filter(i => i < 16); this.pattern[m] = [...l, ...l.map(i => i + 16)]; } this.draw(); this.onPattern(); }
    else if (a === 'listen' || a === 'stack') this.onAct?.(a);
  }
  tools(lo, hi) {
    return el('ptools', `${lo || hi ? `<button data-act="shift:-1" ${lo ? '' : 'disabled'}>낮게</button><button data-act="shift:1" ${hi ? '' : 'disabled'}>높게</button>` : ''}<button class="namebtn" data-act="names" aria-pressed="${this.names}">음 이름</button>`);
  }

  /* ---------- 건반 ---------- */
  keys(I) {
    const white = []; for (let m = I.lo; m <= I.hi; m++) if (!isBlack(m)) white.push(m);
    const show = Math.min(white.length, this.w >= 760 ? 15 : this.w >= 520 ? 11 : 8);
    const max = white.length - show, step = show >= 15 ? 7 : 4, home = white.indexOf(I.start);
    let s = this.shift[this.inst] || 0, at = home + s * step;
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
    return [this.tools(at > 0, at < max), box];
  }

  /* ---------- 지판 ---------- */
  frets(I) {
    const show = Math.max(4, Math.min(I.frets, Math.floor((this.w - 60) / 58))), max = I.frets - show, step = Math.max(1, show - 1);
    let at = (this.shift[this.inst] || 0) * step; at = Math.max(0, Math.min(max, at)); this.shift[this.inst] = Math.ceil(at / step);
    const box = el('frets'), cols = `58px repeat(${show},1fr)`;
    let h = '';
    I.strings.forEach((o, i) => {
      h += `<div class="fstr" style="grid-template-columns:${cols};--t:${(1 + i * (this.inst === 'bass' ? 1.3 : .7)).toFixed(1)}px"><button class="open" data-n="${o}" data-v="${i}"><span>${solName(o)}</span></button>`;
      for (let f = at + 1; f <= at + show; f++) h += `<button data-n="${o + f}" data-v="${i}" class="${isBlack(o + f) ? 'sharp' : ''}" aria-label="${solName(o + f)}"><span>${solName(o + f)}</span></button>`;
      h += '</div>';
    });
    h += `<div class="fnum" style="grid-template-columns:${cols}"><i>빈 줄</i>${Array.from({ length: show }, (_, i) => `<i class="${[3, 5, 7, 9, 12].includes(at + 1 + i) ? 'dot' : ''}">${at + 1 + i}</i>`).join('')}</div>`;
    box.innerHTML = h;
    return [max ? this.tools(at > 0, at < max) : this.tools(), box];
  }

  /* ---------- 기타 코드 ---------- */
  chords(I) {
    const open = [...I.strings].reverse(), sh = [...CHORDS[this.chord]], nums = sh.filter(x => x !== 'x').map(Number), hi = Math.max(...nums), base = hi <= 4 ? 1 : Math.min(...nums.filter(Boolean));
    const btn = c => `<button data-act="chord:${c}" aria-pressed="${c === this.chord}">${c}</button>`;
    const pickBox = el('cpick', ['C', 'Dm', 'Em', 'F', 'G', 'Am'].map(btn).join('') + `<button class="more" data-act="more" aria-expanded="${this.more}">다른 코드</button>`);
    const out = [pickBox];
    if (this.more) out.push(el('cmore', TYPES.map(([t, n]) => `<b>${n}</b>` + ROOTS.map(r => btn(r + t)).join('')).join('')));
    const body = el('cbody'), st = el('cstrs');
    st.innerHTML = sh.map((x, i) => {
      const n = x === 'x' ? '' : `data-n="${open[i] + +x}" data-v="${i}"`;
      const fr = Array.from({ length: 5 }, (_, k) => `<i>${x !== 'x' && +x === base + k ? '<em></em>' : ''}</i>`).join('');
      return `<button class="cstr ${x === 'x' ? 'mute' : ''}" ${n} style="--t:${4.5 - i * .7}px"><b>${x === 'x' ? '×' : x === '0' ? '○' : ''}</b><span class="cf">${fr}</span><span class="cs"></span><small>${x === 'x' ? '' : solName(open[i] + +x)}</small></button>`;
    }).join('') + (base > 1 ? `<p class="cbase">${base}번 칸부터</p>` : '');
    body.append(st, el('cstrum', '<button data-act="strum:down" aria-label="아래로 치기">↓</button><button data-act="strum:up" aria-label="위로 치기">↑</button>'));
    out.push(body);
    return out;
  }

  /* ---------- 드럼 세트 ---------- */
  kit() {
    const lab = (x, y, t) => `<text x="${x}" y="${y}">${t}</text>`;
    const drum = (n, x, y, rx, ry, h, t) => `<g class="dr" data-n="${n}" tabindex="0" role="button" aria-label="${t}"><path d="M${x - rx} ${y}v${h}a${rx} ${ry} 0 0 0 ${rx * 2} 0v${-h}z" fill="#e5483a"/><path d="M${x - rx} ${y + h * .12}a${rx} ${ry} 0 0 0 ${rx * 2} 0v8a${rx} ${ry} 0 0 1 ${-rx * 2} 0z" fill="#d7dae6"/><path d="M${x - rx} ${y + h - 10}a${rx} ${ry} 0 0 0 ${rx * 2} 0v8a${rx} ${ry} 0 0 1 ${-rx * 2} 0z" fill="#d7dae6"/><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#f7f7fb" stroke="#d7dae6" stroke-width="6"/>${lab(x, y + 7, t)}</g>`;
    const cym = (n, x, y, rx, ry, rot, t, v = '') => `<g class="dr cy" data-n="${n}" ${v} tabindex="0" role="button" aria-label="${t}"><g transform="rotate(${rot} ${x} ${y})"><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#e8b84a" stroke="#c9962b" stroke-width="3"/><ellipse cx="${x}" cy="${y}" rx="${rx * .66}" ry="${ry * .66}" fill="none" stroke="#c9962b" stroke-width="2" opacity=".6"/><ellipse cx="${x}" cy="${y - 3}" rx="${rx * .16}" ry="${ry * .26}" fill="#c9962b"/></g>${lab(x, y + ry * .62, t)}</g>`;
    const stand = d => `<path d="${d}" fill="none" stroke="#8b90a8" stroke-width="7" stroke-linecap="round"/>`;
    return el('kit', `<svg viewBox="0 0 900 480" role="group" aria-label="드럼 세트"><g class="st">${stand('M108 190V440M108 400l-48 60M108 400l48 60')}${stand('M250 96V300')}${stand('M712 96V440M712 400l-50 60M712 400l50 60')}${stand('M228 320V440M228 400l-46 60M228 400l46 60')}</g>
      ${cym(49, 250, 78, 118, 38, -6, '심벌')}${cym(51, 716, 92, 128, 42, 8, '라이드')}
      <g class="dr" data-n="36" tabindex="0" role="button" aria-label="큰북"><circle cx="455" cy="340" r="128" fill="#e5483a"/><circle cx="455" cy="340" r="108" fill="#f7f7fb" stroke="#d7dae6" stroke-width="7"/>${lab(455, 350, '큰북')}</g>
      ${drum(48, 385, 150, 72, 28, 84, '높은 탐')}${drum(45, 545, 150, 78, 30, 92, '중간 탐')}${drum(41, 668, 290, 92, 34, 130, '낮은 탐')}${drum(38, 228, 290, 86, 32, 62, '작은북')}
      ${cym(42, 108, 196, 96, 30, 0, '하이햇', 'data-v="hat"')}
      <g class="dr" data-n="46" data-v="hat" tabindex="0" role="button" aria-label="열린 하이햇"><rect x="14" y="96" width="150" height="52" rx="26" fill="#ffe1a0"/>${lab(89, 130, '열린 하이햇')}</g></svg>`);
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
