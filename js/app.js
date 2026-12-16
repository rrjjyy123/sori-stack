import { Engine, PROGS, peaksOf, defaultLatency, defaultTapLatency } from './engine.js?v=10';
import { FX } from './sounds.js?v=10';
import { INST, normInst, allSoundUrls } from './instruments.js?v=10';
import { PlayUI, ageOf } from './play-ui.js?v=10';
import { encodeWav } from './wav.js?v=10';
import { pack, unpack } from './workfile.js?v=10';
import * as store from './store.js?v=10';

const $ = s => document.querySelector(s);
const E = new Engine();
const COLORS = ['#ff6b57', '#ffc23d', '#3ecf8e', '#5cc8ff', '#a78bff', '#ff8cc6', '#2fd3c9', '#b5d94c'];
const MAX = 8;
const st = store.getSettings();
E.latency = st.latency ?? defaultLatency;
E.tapLat = st.tapLat ?? defaultTapLatency;
E.metronome = st.metronome ?? true;
E.headphones = st.headphones ?? false;
if (st.drumTone) E.bank.tone.drum = st.drumTone;
if (st.guitarTone) E.bank.tone.guitar = st.guitarTone;

const ico = id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const fillRange = el => el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min)) * 100 + '%');
const press = (seg, v) => seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
const guard = f => async (...a) => { try { await f(...a); } catch (e) { console.error(e); toast('소리를 켜지 못했어요. 새로고침한 뒤 다시 눌러 주세요.'); } };

/* ---------- 알림 ---------- */
let toastT, toastUndo;
function toast(msg, undo) {
  const t = $('#toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = msg;
  toastUndo = undo || null;
  b.hidden = !undo; b.textContent = '되돌리기';
  (document.querySelector('dialog[open]') || document.body).append(t); // 열린 창 위에도 보이게
  t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(hideToast, undo ? 8000 : 4200);
}
function hideToast() { $('#toast').hidden = true; toastUndo = null; }
$('#toast button').onclick = () => { const u = toastUndo; hideToast(); u?.(); };

/* ---------- 이 기기에 자동 저장 ---------- */
let saveT, restored = false, cur = { id: store.newId(), name: '작품 1' }, saving = Promise.resolve();
const snap = () => ({ bpm: E.bpm, sr: E.sr, prog: E.prog, tracks: E.tracks.map(({ name, color, kind, inst, mode, tone, pattern, bars, phase, data, volume, muted, fx }) => ({ name, color, kind, inst, mode, tone, pattern, bars, phase, data, volume, muted, fx })) });
function persist() {
  if (!restored) return;
  clearTimeout(saveT); saveT = setTimeout(flush, 400);
}
// 미뤄 둔 저장을 지금 끝낸다. 작품을 바꾸기 전에 꼭 기다린다
function flush() {
  if (saveT == null) return saving;
  clearTimeout(saveT); saveT = null;
  const { id, name } = cur, p = snap();
  return saving = saving.then(() => store.saveWork(id, name, p, true)).then(() => true, e => { console.warn(e); saveT ??= 0; toast('자동 저장을 못 했어요. 작품을 파일로 저장해 두세요.'); return false; });
}
function changed() { render(); persist(); }
function clearTracks() {
  E.stop(); hideToast();                       // 되돌리기가 다른 작품에 섞이지 않게 지운다
  for (const t of E.tracks.slice()) { E.remove(t); t.fxNode?.dispose(); t.gain?.disconnect(); }
}
async function putProject(p) {
  clearTracks();
  E.bpm = p?.bpm || 90; E.prog = PROGS.includes(p?.prog) ? p.prog : '';
  for (const t of p?.tracks || []) {
    if (t.kind !== 'mic') t.inst = normInst(t.inst);
    t.data = await E.fit(t.data, p.sr, t.bars); t.peaks = peaksOf(t.data); E.tracks.push(t);
  }
}
async function restore() {
  try {
    const w = await store.list(), m = w.list.find(x => x.id === w.cur) || w.list.at(-1);
    if (m) { await putProject(await store.loadWork(m.id)); cur = { id: m.id, name: m.name }; }
  } catch (e) { console.warn(e); clearTracks(); toast('저장된 소리를 불러오지 못했어요.'); cur = { id: store.newId(), name: '새 작품' }; }
  restored = true; render();
}
function newTrack() {
  const used = E.tracks.map(t => t.color);
  let n = 1;
  while (E.tracks.some(t => t.name === '소리 ' + n)) n++;
  return { name: '소리 ' + n, color: COLORS.find(c => !used.includes(c)) || COLORS[0], volume: .9, muted: false, fx: 'none' };
}

/* ---------- 화면 ---------- */
let wheelDirty = true;
function showPlay() {
  wheelDirty = true;
  const p = $('#play');
  p.innerHTML = ico(E.playing ? 'stop' : 'play');
  p.setAttribute('aria-label', E.playing ? '멈추기' : '재생');
}
E.onState = showPlay;
function render() {
  wheelDirty = true;
  const has = E.tracks.length > 0, add = $('#add');
  $('#empty').hidden = has; $('#reset').hidden = !has;
  if (document.activeElement !== $('#bpmIn')) $('#bpmIn').value = E.bpm; $('#bpmIn').readOnly = has; $('#tempo').classList.toggle('lock', has);
  $('#metro').setAttribute('aria-pressed', E.metronome);
  showPlay(); showProg();
  add.disabled = E.tracks.length >= MAX;
  add.innerHTML = add.disabled ? '8개를 모두 쌓았어요' : ico('plus') + (has ? '한 겹 더 쌓기' : '소리 쌓기');
  $('#tracks').replaceChildren(...E.tracks.map(row));
}
const josa = n => '013678'.includes(n.slice(-1)) ? '을' : '를';
function row(t) {
  const el = document.createElement('article');
  el.className = 'track' + (t.muted ? ' off' : '');
  el.style.setProperty('--c', t.color);
  el.innerHTML = `<button class="tog" aria-pressed="${!t.muted}" aria-label="${t.name} 켜고 끄기">${ico(t.muted ? 'off' : 'on')}</button>
    <div><div class="tname"><b>${t.name}</b><small>${t.kind === 'mic' ? '마이크' : t.mode === 'machine' ? '드럼 머신' : INST[normInst(t.inst)].name}, ${t.bars}마디</small></div>
    <div class="vol"><input type="range" min="0" max="1.5" step="0.01" value="${t.volume}" aria-label="${t.name} 소리 크기"></div></div>
    <div class="acts"><button class="icon redo" aria-label="${t.name} ${t.mode === 'machine' ? '고치기' : '다시 녹음'}">${ico('redo')}</button><button class="icon del" aria-label="${t.name} 지우기">${ico('trash')}</button></div>
    <div class="fx seg" role="group" aria-label="${t.name} 효과">${FX.map(([k, n]) => `<button data-v="${k}" aria-pressed="${t.fx === k}">${n}</button>`).join('')}</div>`;
  const tog = el.querySelector('.tog'), v = el.querySelector('input'), fx = el.querySelector('.fx');
  tog.onclick = () => {
    t.muted = !t.muted; E.setMix(t);
    el.classList.toggle('off', t.muted); tog.innerHTML = ico(t.muted ? 'off' : 'on'); tog.setAttribute('aria-pressed', !t.muted);
    persist();
  };
  fillRange(v);
  v.oninput = () => { t.volume = +v.value; fillRange(v); E.setMix(t); persist(); };
  fx.onclick = e => { const b = e.target.closest('button'); if (b) { E.setFx(t, b.dataset.v); press(fx, t.fx); persist(); } };
  el.querySelector('.redo').onclick = () => openRec(t);
  el.querySelector('.del').onclick = () => {
    const i = E.tracks.indexOf(t);
    E.remove(t); if (!E.tracks.length) E.stop();
    changed();
    toast(`${t.name}${josa(t.name)} 지웠어요.`, () => { if (E.tracks.length < MAX) { E.insert(t, Math.min(i, E.tracks.length)); changed(); } });
  };
  return el;
}

$('#play').onclick = guard(async () => { if (E.playing) E.stop(); else await E.play(); });
$('#metro').onclick = () => { E.metronome = !E.metronome; store.setSettings({ metronome: E.metronome }); $('#metro').setAttribute('aria-pressed', E.metronome); };
function setBpm(d) { setBpmTo(E.bpm + d); }
function setBpmTo(v) {
  if (E.tracks.length) { $('#bpmIn').value = E.bpm; return toast('쌓은 소리가 있으면 빠르기를 바꿀 수 없어요.'); }
  v = Math.max(60, Math.min(160, Math.round(v)));
  if (v === E.bpm) { $('#bpmIn').value = v; return; }
  const on = E.playing;
  if (on) E.stop();
  E.bpm = v;
  hideToast(); changed();
  if (on) E.play();
}
// 숫자를 눌러 직접 적기. 바깥을 누르거나 Enter를 누르면 바뀐다
const bpmIn = $('#bpmIn');
bpmIn.onfocus = () => { if (E.tracks.length) { bpmIn.blur(); return toast('쌓은 소리가 있으면 빠르기를 바꿀 수 없어요.'); } bpmIn.select(); };
bpmIn.oninput = () => { bpmIn.value = bpmIn.value.replace(/\D/g, '').slice(0, 3); };
bpmIn.onkeydown = e => { if (e.key === 'Enter') bpmIn.blur(); else if (e.key === 'Escape') { bpmIn.value = E.bpm; bpmIn.blur(); } };
bpmIn.onblur = () => {
  const v = parseInt(bpmIn.value, 10);
  if (!Number.isFinite(v)) { bpmIn.value = E.bpm; return; }
  if (v < 60 || v > 160) toast('빠르기는 60에서 160 사이로 정할 수 있어요.');
  setBpmTo(v);
};
$('#bpmDown').onclick = () => setBpm(-5);
$('#bpmUp').onclick = () => setBpm(5);
$('#reset').onclick = () => {
  $('#askTitle').textContent = '모두 지울까요?';
  $('#askBody').textContent = '쌓은 소리가 모두 사라져요. 남기고 싶으면 먼저 작품을 저장하세요.';
  $('#askOk').onclick = () => { $('#dlgAsk').close(); E.stop(); E.tracks.slice().forEach(t => E.remove(t)); hideToast(); changed(); };
  $('#dlgAsk').showModal();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => document.body.append($('#toast'))));

/* ---------- 노래 코드 ---------- */
let chips = [];
function showProg() {
  const list = E.prog ? E.prog.split('-') : [], html = list.map(c => `<i>${c}</i>`).join(''), p = $('#prog'), r = $('#recProg');
  p.innerHTML = list.length ? html : ico('note') + '노래 코드 고르기';
  p.setAttribute('aria-label', '노래 코드 ' + (list.length ? list.join(', ') : '고르기'));
  p.classList.toggle('none', !list.length);
  r.innerHTML = html; r.hidden = !list.length;
  lastChip = null; chips = [p, r].map(x => [...x.querySelectorAll('i')]);
}
let lastChip = null;
function showChord() {
  const i = E.chordIndex;
  if (i !== lastChip) { lastChip = i; chips.forEach(x => x.forEach((e, k) => e.classList.toggle('on', k === i))); }
  PU.guide(E.prog ? E.prog.split('-')[Math.max(0, i)] : '');
}
$('#progList').innerHTML = ['', ...PROGS].map(v => `<button class="choice" data-v="${v}">${v ? `<span class="prog">${v.split('-').map(c => `<i>${c}</i>`).join('')}</span>` : '<b>자유롭게</b><span>코드를 정하지 않고 마음대로 쌓아요.</span>'}</button>`).join('');
$('#prog').onclick = () => { $('#progList').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === E.prog)); $('#dlgProg').showModal(); };
$('#progList').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  E.prog = b.dataset.v; lastChip = null; if (E.prog) R.bars = 4; // 코드 네 개에 맞게 네 마디로
  $('#dlgProg').close(); changed();
};

/* ---------- 내 작품 ---------- */
const busy = () => { if (!E.rec && !E.show) return false; toast(E.show ? '공연 녹음을 먼저 끝내 주세요.' : '녹음을 먼저 끝내 주세요.'); return true; };
let switching = false;
// 작품을 바꾸는 일은 한 번에 하나씩만 한다
const swap = f => guardMsg(async (...a) => { if (switching || busy()) return; switching = true; try { await f(...a); } finally { switching = false; } });
const guardMsg = f => async (...a) => { try { await f(...a); } catch (e) { console.error(e); toast('작품을 바꾸지 못했어요. 다시 해 보세요.'); } };
async function keep() { if (await flush() === false) throw new Error('save'); }
async function openWork(m) {
  if (m.id === cur.id) return $('#dlgWorks').close();
  await keep();
  const p = await store.loadWork(m.id); if (!p) throw new Error('nowork');
  restored = false;
  try { await putProject(p); cur = { id: m.id, name: m.name }; await store.setCur(m.id); } finally { restored = true; render(); }
  $('#dlgWorks').close(); toast(`${m.name} 작품을 열었어요.`);
}
const freeName = list => { let n = 1; while (list.some(x => x.name === '작품 ' + n)) n++; return '작품 ' + n; };
function blank(list) { clearTracks(); E.prog = ''; cur = { id: store.newId(), name: freeName(list) }; render(); }
$('#workNew').onclick = swap(async () => {
  if (E.tracks.length) { await keep(); blank((await store.list()).list); }
  $('#dlgWorks').close(); toast('새 작품이에요. 소리를 쌓아 보세요.');
});
async function showWorks() {
  const { list } = await store.list(), box = $('#workList');
  const rows = list.slice().sort((a, b) => b.at - a.at).map(m => {
    const el = document.createElement('div'), now = m.id === cur.id, d = new Date(m.at);
    el.className = 'work' + (now ? ' now' : '');
    el.innerHTML = `<button class="wopen"><span class="dots">${Array.from({ length: 4 }, (_, i) => `<i style="background:${COLORS.includes(m.colors[i]) ? m.colors[i] : 'transparent'}"></i>`).join('')}</span><span><b></b><small></small></span></button><button class="icon wpen">${ico('pen')}</button><button class="icon wout">${ico('save')}</button><button class="icon wdel">${ico('trash')}</button>`;
    el.querySelector('b').textContent = m.name;
    el.querySelector('small').textContent = `${now ? '지금 작품, ' : ''}소리 ${m.n}개, ${d.getMonth() + 1}월 ${d.getDate()}일`;
    for (const [c, l] of [['wopen', '열기'], ['wpen', '이름 바꾸기'], ['wout', '파일로 내보내기'], ['wdel', '지우기']]) el.querySelector('.' + c).setAttribute('aria-label', `${m.name} ${l}`);
    el.querySelector('.wopen').onclick = swap(() => openWork(m));
    el.querySelector('.wpen').onclick = () => { naming = m; $('#nameIn').value = m.name; $('#dlgName').showModal(); $('#nameIn').select(); };
    el.querySelector('.wout').onclick = swap(async () => {
      const p = await store.loadWork(m.id), a = document.createElement('a'), u = URL.createObjectURL(pack(m.name, p));
      a.href = u; a.download = clean(m.name) + '.sori'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
      toast('작품 파일을 내보냈어요.');
    });
    el.querySelector('.wdel').onclick = swap(async () => {
      const p = await store.loadWork(m.id);
      if (now) { clearTimeout(saveT); saveT = null; }
      await store.removeWork(m.id);
      const left = (await store.list()).list;
      if (now) blank(left);
      await showWorks();
      toast(`${m.name} 작품을 지웠어요.`, async () => { try { await store.saveWork(m.id, m.name, p, false); if ($('#dlgWorks').open) showWorks(); } catch { toast('되돌리지 못했어요.'); } });
    });
    return el;
  });
  box.replaceChildren(...rows);
  if (!rows.length) box.innerHTML = '<p class="loading">아직 저장한 작품이 없어요.</p>';
}
let naming = null;
$('#openWorks').onclick = swap(async () => { await keep(); await showWorks(); $('#dlgWorks').showModal(); });
$('#nameForm').onsubmit = async e => {
  e.preventDefault(); const n = $('#nameIn').value.trim(); if (!n || !naming) return;
  const m = naming; $('#dlgName').close();
  try { await store.rename(m.id, n); if (m.id === cur.id) cur.name = n; await showWorks(); } catch { toast('이름을 바꾸지 못했어요.'); }
};
$('#workIn').onclick = () => $('#workFile').click();
$('#workFile').onchange = swap(async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let w; try { w = await unpack(f, COLORS); } catch { return toast('소리쌓기 작품 파일이 아니에요.'); }
  await keep();
  const id = store.newId(); await store.saveWork(id, w.name, w.p, false);
  await openWork({ id, name: w.name });
});

/* ---------- 녹음 창 ---------- */
const R = { track: null, kind: 'mic', bars: 2, inst: 'drum', mode: 'kit' }, recDlg = $('#rec');
const PU = new PlayUI($('#pads'), E);
$('#add').onclick = () => { if (E.tracks.length < MAX) openRec(newTrack()); };
function openRec(t) {
  if (E.rec) return;
  hideToast();
  R.track = t;
  if (t.kind) { R.kind = t.kind === 'mic' ? 'mic' : 'inst'; R.bars = t.bars; }
  if (R.kind === 'inst' && t.kind) {
    R.inst = normInst(t.inst);
    R.mode = t.mode || INST[R.inst].modes?.[0][0];
    if (t.tone && INST[R.inst].tones?.some(x => x[0] === t.tone)) E.bank.tone[R.inst] = t.tone;
  }
  PU.pattern = t.pattern ? structuredClone(t.pattern) : {}; PU.page = 0; listening = false;
  $('#recTitle').textContent = t.kind ? `${t.name} ${t.mode === 'machine' ? '고치기' : '다시 녹음'}` : t.name;
  $('#phones').checked = E.headphones; $('#quant').checked = E.quantize;
  phase('setup'); recDlg.showModal(); setKind(R.kind); press($('#bars'), R.bars);
  E.wake().catch(() => {});
}
function calAsked() { st.calAsked = true; $('#calTip').hidden = true; store.setSettings({ calAsked: true }); }
$('#calSkip').onclick = calAsked;
$('#calGo').onclick = () => { calAsked(); recDlg.close(); $('#openSet').click(); };
function phase(p) {
  if (p === 'wait' && R.kind === 'mic' && !$('#calTip').hidden) calAsked();
  if (recDlg.dataset.phase !== p) recDlg.dataset.phase = p;
  if (p === 'setup') { setText($('#recNum'), '녹음'); $('#ring').style.strokeDasharray = '0 100'; }
}
let listening = false;
const ready = () => { $('#recBtn').disabled = false; };
async function setKind(k) {
  R.kind = k; recDlg.dataset.kind = k; press($('#kind'), k);
  $('#recBtn').disabled = true;
  if (k === 'inst') { E.keepWarm(true); return setInst(R.inst, R.mode); }
  E.keepWarm(false);
  stopListen(); PU.hide(); delete recDlg.dataset.mode;
  setText($('#recMsg'), '마이크를 허용해 주세요.');
  try {
    await E.openMic();
    if (R.kind !== 'mic' || E.rec) return;
    ready(); setText($('#recMsg'), '소리를 내면 아래 막대가 움직여요.');
    $('#calTip').hidden = st.calAsked || st.latency != null;
  } catch {
    if (R.kind === 'mic') setText($('#recMsg'), '마이크를 쓸 수 없어요. 주소창에서 마이크를 허용하거나 악기를 골라 주세요.');
  }
}
async function setInst(id, mode) {
  const I = INST[id];
  stopListen();
  R.inst = id; R.mode = I.modes ? (I.modes.some(m => m[0] === mode) ? mode : I.modes[0][0]) : undefined;
  recDlg.dataset.mode = R.mode || '';
  press($('#insts'), id);
  $('#mode').hidden = !I.modes;
  $('#mode').innerHTML = (I.modes || []).map(([k, n]) => `<button data-v="${k}" aria-pressed="${k === R.mode}">${n}</button>`).join('');
  setBars(R.mode === 'machine' ? Math.min(2, R.bars) : R.bars);
  const tone = E.bank.toneOf(id);
  const still = () => recDlg.open && R.kind === 'inst' && R.inst === id && E.bank.toneOf(id) === tone;
  if (!E.bank.ready(id, tone)) { PU.hide(); $('#recBtn').disabled = true; setText($('#recMsg'), '소리를 불러오는 중이에요.'); $('#pads').innerHTML = '<p class="loading">소리를 불러오는 중이에요.</p>'; }
  try { await E.bank.load(id, tone); } catch (e) {
    console.error(e);
    if (still()) { setText($('#recMsg'), '소리를 불러오지 못했어요.'); $('#pads').innerHTML = '<p class="loading">소리를 불러오지 못했어요. 인터넷을 확인하고 악기를 다시 눌러 주세요.</p>'; }
    return;
  }
  if (!still()) return;
  ready(); PU.show(id, R.mode);
  if (!E.rec) setText($('#recMsg'), '먼저 연습하고, 준비되면 녹음을 누르세요.');
}
function setBars(n) { R.bars = n; press($('#bars'), n); PU.bars = n; if (R.kind === 'inst' && R.mode === 'machine' && PU.inst) { PU.draw(); if (listening) E.setPreview(PU.pattern, n, R.track); } }
for (const [id, I] of Object.entries(INST)) $('#insts').insertAdjacentHTML('beforeend', `<button data-v="${id}">${I.name}</button>`);
$('#insts').onclick = e => { const b = e.target.closest('button'); if (b) setInst(b.dataset.v); };
$('#mode').onclick = e => { const b = e.target.closest('button'); if (b) setInst(R.inst, b.dataset.v); };

/* 드럼 머신 */
let startedPlay = false;
function stopListen() { if (listening) { listening = false; E.endPreview(); if (startedPlay) E.stop(); startedPlay = false; showListen(); } }
function showListen() { const b = $('#mListen'); if (b) b.textContent = listening ? '그만 듣기' : '미리 듣기'; }
PU.onDraw = () => queueMicrotask(showListen);
PU.onPattern = () => { if (listening) E.setPreview(PU.pattern, R.bars, R.track); };
// 음색 바꾸기: 다 불러온 뒤에 바꾼다. 불러오는 동안은 녹음을 막고, 실패하면 원래 음색으로 둔다
let toneTok = 0;
PU.onTone = async (id, tone) => {
  if (!INST[id]?.tones?.some(t => t[0] === tone) || E.bank.toneOf(id) === tone) return;
  const tok = ++toneTok, here = () => recDlg.open && R.kind === 'inst' && R.inst === id;
  if (!E.bank.ready(id, tone)) {
    $('#recBtn').disabled = true; setText($('#recMsg'), '소리를 불러오는 중이에요.');
    try { await E.bank.load(id, tone); } catch (e) {
      console.error(e);
      if (tok !== toneTok) return;
      if (here() && !E.rec) { $('#recBtn').disabled = false; setText($('#recMsg'), '먼저 연습하고, 준비되면 녹음을 누르세요.'); }
      PU.draw();
      return toast('그 소리를 불러오지 못했어요. 인터넷을 확인해 주세요.');
    }
    if (tok !== toneTok) return;              // 그사이 다른 음색을 골랐다
  }
  E.bank.tone[id] = tone;
  store.setSettings(id === 'drum' ? { drumTone: tone } : { guitarTone: tone });
  PU.draw();
  if (here()) {
    if (!E.rec) { $('#recBtn').disabled = false; setText($('#recMsg'), '먼저 연습하고, 준비되면 녹음을 누르세요.'); }
    if (listening && id === 'drum' && R.mode === 'machine') E.setPreview(PU.pattern, R.bars, R.track, tone);
  }
};
PU.onAct = guard(async a => {
  if (a === 'listen') {
    if (listening) return stopListen();
    await E.wake(); listening = true; E.setPreview(PU.pattern, R.bars, R.track);
    startedPlay = !E.playing; if (startedPlay) await E.play();
    return showListen();
  }
  if (!Object.values(PU.pattern).some(l => l.some(i => i < R.bars * 16))) return toast('칸을 먼저 눌러 박자를 찍어 주세요.');
  await E.wake(); listening = startedPlay = false;
  E.addPattern(R.track, structuredClone(PU.pattern), R.bars);
});
$('#kind').onclick = e => { const b = e.target.closest('button'); if (b) setKind(b.dataset.v); };
$('#bars').onclick = e => { const b = e.target.closest('button'); if (b) setBars(+b.dataset.v); };
$('#phones').onchange = e => { E.headphones = e.target.checked; store.setSettings({ headphones: E.headphones }); };
$('#quant').onchange = e => { E.quantize = e.target.checked; };
let starting = false;
$('#recBtn').onclick = async () => {
  if (E.rec || starting) return;
  starting = true;
  try { await E.record(R.track, R.kind, R.bars, R.kind === 'mic' ? {} : { inst: R.inst, mode: R.mode, tone: E.bank.toneOf(R.inst) }); phase('wait'); }
  catch (e) { console.error(e); toast('녹음을 시작하지 못했어요. 마이크 허용을 확인해 주세요.'); }
  starting = false;
};
$('#recCancel').onclick = () => { E.cancelRec(); phase('setup'); setKind(R.kind); };
recDlg.addEventListener('cancel', e => { if (E.rec) { e.preventDefault(); $('#recCancel').click(); } });
recDlg.addEventListener('close', () => { if (recDlg.open) return; wheelDirty = true; E.keepWarm(false); stopListen(); PU.hide(); if (E.rec) E.cancelRec(); });
let asked = false;
E.onRecorded = r => {
  if (r.silent) {
    phase('setup');
    return setText($('#recMsg'), r.kind === 'mic' ? '소리가 거의 안 들어왔어요. 마이크에 가까이 대고 다시 해 보세요.' : '악기를 누르지 않았어요. 다시 해 보세요.');
  }
  recDlg.close(); changed();
  if (!asked) { asked = true; navigator.storage?.persist?.().catch(() => {}); } // 브라우저에 작품을 지우지 말아 달라고 부탁한다
  const t = r.track;
  toast(`${t.name} 완성!`, () => {
    if (r.isNew) { E.remove(t); if (!E.tracks.length) E.stop(); } else E.swapData(t, r.prev);
    changed();
  });
};
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox])')) return;
  if (recDlg.open && R.kind === 'inst' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && PU.letter(e.code, ageOf(e))) e.preventDefault();
  else if (recDlg.open && R.kind === 'inst' && /^[1-9]$/.test(e.key) && !e.repeat) PU.key(e.key - 1);
  else if (e.code === 'Space' && !document.querySelector('dialog[open]') && !e.target.closest('button')) { e.preventDefault(); if (!e.repeat) $('#play').click(); }
});

/* ---------- 작품 저장 ---------- */
let file = null, fileUrl;
$('#openSave').onclick = () => {
  if (E.show) return endShow();
  if (!E.tracks.length) return toast('소리를 먼저 쌓아 주세요.');
  $('#saveName').value = /^작품 \d+$/.test(cur.name) ? '' : cur.name;
  $('#saveMenu').hidden = false; $('#saveDone').hidden = true; $('#dlgSave').showModal();
};
$('#saveMix').onclick = guard(async () => {
  if (E.tracks.every(t => t.muted)) return toast('켜져 있는 소리가 없어요.');
  const b = $('#saveMix');
  b.disabled = true;
  try { done(await E.renderMix(8)); } finally { b.disabled = false; }
});
$('#saveShow').onclick = guard(async () => { $('#dlgSave').close(); E.stop(); await E.startShow(); $('#showbar').hidden = false; await E.play(); });
$('#showEnd').onclick = endShow;
function endShow() {
  const d = E.endShow();
  $('#showbar').hidden = true; E.stop();
  if (!d) return;
  if (recDlg.open) recDlg.close();
  $('#dlgSave').showModal(); done(d);
}
function done(chs) {
  E.stop();
  file = encodeWav(chs, E.sr);
  URL.revokeObjectURL(fileUrl); fileUrl = URL.createObjectURL(file);
  $('#saveAudio').src = fileUrl; $('#saveMenu').hidden = true; $('#saveDone').hidden = false;
  $('#saveShare').hidden = !navigator.canShare?.({ files: [new File([file], 'a.wav', { type: 'audio/wav' })] });
}
const clean = n => n.trim().replace(/[\\/:*?"<>|]/g, '') || '소리쌓기 ' + new Date().toLocaleDateString('sv');
const fname = () => clean($('#saveName').value) + '.wav';
$('#saveDown').onclick = () => { const a = document.createElement('a'); a.href = fileUrl; a.download = fname(); a.click(); toast('파일로 저장했어요.'); };
$('#saveShare').onclick = () => navigator.share({ files: [new File([file], fname(), { type: 'audio/wav' })] }).catch(() => {});
$('#dlgSave').addEventListener('close', () => $('#saveAudio').pause());

/* ---------- 설정 ---------- */
const lat = $('#lat');
function showLat() { lat.value = Math.round(E.latency * 1000); $('#latOut').textContent = lat.value; fillRange(lat); }
lat.oninput = () => { E.latency = lat.value / 1000; store.setSettings({ latency: E.latency }); showLat(); };
$('#openSet').onclick = () => { showLat(); showTap(); $('#tapMsg').textContent = ''; $('#tapDots').hidden = true; $('#calMsg').textContent = ''; $('#calDots').hidden = true; $('#dlgSet').showModal(); };
$('#calDots').innerHTML = '<i></i>'.repeat(8);
$('#calib').onclick = async () => {
  const b = $('#calib'), dots = [...$('#calDots').children], msg = $('#calMsg');
  b.disabled = true; $('#calDots').hidden = false; dots.forEach(d => { d.className = ''; }); msg.textContent = '';
  try {
    const r = await E.calibrate(n => { dots[n - 1].className = 'on'; });
    if (r?.ok) { store.setSettings({ latency: E.latency }); showLat(); msg.textContent = '박자를 맞췄어요.'; }
    else if (r) msg.textContent = '소리가 잘 안 들렸어요. 소리를 키우고 조용한 곳에서 다시 해 보세요.';
  } catch { msg.textContent = '마이크를 쓸 수 없어요. 마이크를 허용해 주세요.'; }
  b.disabled = false;
};
$('#dlgSet').addEventListener('close', () => { E.calib = null; E.tapCal = null; });
const tapR = $('#tapLat');
function showTap() { tapR.value = Math.round(E.tapLat * 1000); $('#tapOut').textContent = tapR.value; fillRange(tapR); }
tapR.oninput = () => { E.tapLat = tapR.value / 1000; store.setSettings({ tapLat: E.tapLat }); showTap(); };
$('#tapDots').innerHTML = '<i></i>'.repeat(8);
$('#tapPad').addEventListener('pointerdown', e => { e.preventDefault(); E.tapAt(ageOf(e)); });
$('#tapCal').onclick = async () => {
  const b = $('#tapCal'), pad = $('#tapPad'), dots = [...$('#tapDots').children], msg = $('#tapMsg');
  b.hidden = true; pad.hidden = false; $('#tapDots').hidden = false; dots.forEach(d => { d.className = ''; }); msg.textContent = '곧 ‘똑’ 소리가 8번 나요.';
  const r = await E.tapCalibrate(n => { dots[n - 1].className = 'on'; msg.textContent = ''; });
  if (r?.ok) { store.setSettings({ tapLat: E.tapLat }); showTap(); msg.textContent = `박자를 맞췄어요. (${r.ms}ms 앞당겨요)`; }
  else if (r) msg.textContent = '누른 박자가 고르지 않았어요. 다시 해 보세요.';
  b.hidden = false; pad.hidden = true; b.textContent = '다시 하기';
};
$('#openHelp').onclick = () => $('#dlgHelp').showModal();
let cut = false;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { if (cut) { cut = false; toast('다른 화면으로 나가서 녹음이 멈췄어요. 다시 녹음해 주세요.'); } return; }
  if (E.rec) cut = true;
  flush();
  if (E.show) endShow(); else if (E.playing) E.stop();
  if (recDlg.open) recDlg.close();
  E.keepWarm(false);
  E.closeMic();
});

/* ---------- 움직이는 그림 ---------- */
const cv = $('#wheel'), g = cv.getContext('2d'), N = 72, TAU = Math.PI * 2;
new ResizeObserver(() => { const d = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = Math.round(cv.clientWidth * d); wheelDirty = true; }).observe(cv);
function wheel(pos) {
  const S = cv.width, R0 = S / 2, inner = R0 * .33, outer = R0 * .97;
  const rings = Math.max(4, E.tracks.length + (E.tracks.length < MAX ? 1 : 0)), th = (outer - inner) / rings;
  g.clearRect(0, 0, S, S); g.save(); g.translate(R0, R0);
  for (let i = 0; i < rings; i++) {
    const r = inner + th * (i + .5), t = E.tracks[i];
    if (!t) {
      g.beginPath(); g.arc(0, 0, r, 0, TAU); g.setLineDash([2, S / 90]); g.lineWidth = S / 300; g.strokeStyle = '#4a4e70'; g.stroke(); g.setLineDash([]);
      continue;
    }
    const len = t.bars * E.barDur, f = pos == null || pos < 0 ? -1 : ((((pos - t.phase * E.barDur) % len) + len) % len) / len;
    g.lineCap = 'round'; g.lineWidth = Math.max(2, r * TAU / N * .5); g.strokeStyle = t.color;
    for (let k = 0; k < N; k++) {
      const a = k / N * TAU - Math.PI / 2, h = Math.max(.03, t.peaks[k]) * th * .39, c = Math.cos(a), s = Math.sin(a);
      g.globalAlpha = t.muted ? .16 : f < 0 ? .6 : .38 + .62 * Math.max(0, 1 - ((f - k / N + 1) % 1) * 5);
      g.beginPath(); g.moveTo(c * (r - h), s * (r - h)); g.lineTo(c * (r + h), s * (r + h)); g.stroke();
    }
    g.globalAlpha = 1;
    if (f >= 0 && !t.muted) { const a = f * TAU - Math.PI / 2; g.fillStyle = '#fff'; g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, th * .16, 0, TAU); g.fill(); }
  }
  g.restore();
}
const beatsEls = [$('#beats'), $('#recBeats')].map(x => [...x.children]);
let lastBeat = null;
function frame() {
  requestAnimationFrame(frame);
  const pos = E.playing ? E.heardNow - E.t0 : null, r = E.rec;
  // 녹음 창이 열려 있을 때나 멈춰 있을 때는 뒤쪽 바퀴를 매 프레임 다시 그리지 않아 저사양 기기 터치 지연을 없앤다
  if (!recDlg.open && (E.playing || wheelDirty)) { wheel(pos); wheelDirty = false; }
  let bt = -1;
  if (pos != null) { const b = Math.floor(pos / E.beatDur + .02); bt = ((b % 4) + 4) % 4; }
  if (bt !== lastBeat) { lastBeat = bt; beatsEls.forEach(x => x.forEach((e, i) => e.classList.toggle('on', i === bt))); }
  if (E.show) {
    const s = Math.max(0, Math.floor(E.ctx.currentTime - E.show.at));
    setText($('#showTime'), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    if (s >= 300) endShow();
  }
  showChord();
  if (!recDlg.open) return;
  if (PU.inst === 'drum' && R.mode === 'machine') PU.playhead(pos == null || pos < 0 ? -1 : Math.floor(pos / E.barDur * 16) % (R.bars * 16));
  E.level *= .96;
  $('#meter').style.transform = `scaleX(${Math.min(1, Math.sqrt(E.level) * 1.1)})`;
  if (!r) return;
  const left = r.start - E.heardNow;
  if (left > E.barDur - .02) { phase('wait'); setText($('#recNum'), '준비'); setText($('#recMsg'), left > E.barDur * 2 ? '첫 마디로 돌아오면 시작해요.' : '곧 시작해요.'); }
  else if (left > .02) { phase('count'); setText($('#recNum'), String(Math.max(1, Math.min(4, Math.ceil((left - .02) / E.beatDur))))); setText($('#recMsg'), '준비하세요.'); }
  else {
    phase('rec');
    const f = Math.min(1, -left / (r.end - r.start)), bar = Math.min(r.bars, Math.floor(-left / E.barDur + .02) + 1);
    $('#ring').style.strokeDasharray = `${f * 100} 100`;
    setText($('#recNum'), f >= 1 ? '완성' : `${Math.max(1, bar)} / ${r.bars}`);
    setText($('#recMsg'), f >= 1 ? '소리를 다듬고 있어요.' : '지금 소리를 내세요!');
  }
}
frame();
restore().then(() => { if (!st.helped) { store.setSettings({ helped: true }); $('#dlgHelp').showModal(); } });
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.__E = E; // 시험용

/* ---------- 인터넷 없이도 열리게 ---------- */
if ('serviceWorker' in navigator && !window.__E) addEventListener('load', async () => {
  try {
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const reg = await navigator.serviceWorker.ready;
    // 첫 화면이 뜬 뒤 악기 소리를 조용히 받아 둔다
    if (!navigator.connection?.saveData) setTimeout(() => reg.active?.postMessage({ sounds: allSoundUrls() }), 3000);
  } catch (e) { console.warn(e); }
});
