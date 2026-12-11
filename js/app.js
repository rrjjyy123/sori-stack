import { Engine, peaksOf, defaultLatency } from './engine.js';
import { PADS, FX } from './sounds.js';
import { encodeWav } from './wav.js';
import * as store from './store.js';

const $ = s => document.querySelector(s);
const E = new Engine();
const COLORS = ['#ff6b57', '#ffc23d', '#3ecf8e', '#5cc8ff', '#a78bff', '#ff8cc6', '#2fd3c9', '#b5d94c'];
const MAX = 8;
const st = store.getSettings();
E.latency = st.latency ?? defaultLatency;
E.metronome = st.metronome ?? true;
E.headphones = st.headphones ?? false;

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
let saveT, restored = false;
function persist() {
  if (!restored) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const tracks = E.tracks.map(({ name, color, kind, bars, phase, data, volume, muted, fx }) => ({ name, color, kind, bars, phase, data, volume, muted, fx }));
    store.save({ bpm: E.bpm, sr: E.sr, tracks }).catch(() => toast('자동 저장을 못 했어요. 작품을 파일로 저장해 두세요.'));
  }, 400);
}
function changed() { render(); persist(); }
async function restore() {
  try {
    const p = await store.load();
    if (p) {
      E.bpm = p.bpm;
      for (const t of p.tracks) { t.data = await E.fit(t.data, p.sr, t.bars); t.peaks = peaksOf(t.data); E.tracks.push(t); }
    }
  } catch (e) { console.warn(e); toast('저장된 소리를 불러오지 못했어요.'); }
  restored = true; render();
}
function newTrack() {
  const used = E.tracks.map(t => t.color);
  let n = 1;
  while (E.tracks.some(t => t.name === '소리 ' + n)) n++;
  return { name: '소리 ' + n, color: COLORS.find(c => !used.includes(c)) || COLORS[0], volume: .9, muted: false, fx: 'none' };
}

/* ---------- 화면 ---------- */
function showPlay() {
  const p = $('#play');
  p.innerHTML = ico(E.playing ? 'stop' : 'play');
  p.setAttribute('aria-label', E.playing ? '멈추기' : '재생');
}
E.onState = showPlay;
function render() {
  const has = E.tracks.length > 0, add = $('#add');
  $('#empty').hidden = has; $('#reset').hidden = !has;
  $('#bpm b').textContent = E.bpm; $('#tempo').classList.toggle('lock', has);
  $('#metro').setAttribute('aria-pressed', E.metronome);
  showPlay();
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
    <div><div class="tname"><b>${t.name}</b><small>${t.kind === 'drum' ? '드럼' : '마이크'}, ${t.bars}마디</small></div>
    <div class="vol"><input type="range" min="0" max="1.5" step="0.01" value="${t.volume}" aria-label="${t.name} 소리 크기"></div></div>
    <div class="acts"><button class="icon redo" aria-label="${t.name} 다시 녹음">${ico('redo')}</button><button class="icon del" aria-label="${t.name} 지우기">${ico('trash')}</button></div>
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
function setBpm(d) {
  if (E.tracks.length) return toast('쌓은 소리가 있으면 빠르기를 바꿀 수 없어요.');
  const on = E.playing;
  if (on) E.stop();
  E.bpm = Math.max(60, Math.min(160, E.bpm + d));
  hideToast(); changed();
  if (on) E.play();
}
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

/* ---------- 녹음 창 ---------- */
const R = { track: null, kind: 'mic', bars: 2 }, recDlg = $('#rec');
$('#add').onclick = () => { if (E.tracks.length < MAX) openRec(newTrack()); };
function openRec(t) {
  if (E.rec) return;
  hideToast();
  R.track = t;
  if (t.kind) { R.kind = t.kind; R.bars = t.bars; }
  $('#recTitle').textContent = t.kind ? `${t.name} 다시 녹음` : t.name;
  $('#phones').checked = E.headphones; $('#quant').checked = E.quantize;
  phase('setup'); recDlg.showModal(); setKind(R.kind); press($('#bars'), R.bars);
  E.wake().catch(() => {});
}
function phase(p) {
  if (recDlg.dataset.phase !== p) recDlg.dataset.phase = p;
  if (p === 'setup') { setText($('#recNum'), '녹음'); $('#ring').style.strokeDasharray = '0 100'; }
}
async function setKind(k) {
  R.kind = k; recDlg.dataset.kind = k; press($('#kind'), k);
  $('#recBtn').disabled = false;
  if (k === 'drum') return setText($('#recMsg'), '드럼을 눌러 연습하고, 준비되면 녹음을 누르세요.');
  setText($('#recMsg'), '마이크를 허용해 주세요.');
  try {
    await E.openMic();
    if (R.kind === 'mic' && !E.rec) setText($('#recMsg'), '소리를 내면 아래 막대가 움직여요.');
  } catch {
    if (R.kind === 'mic') { setText($('#recMsg'), '마이크를 쓸 수 없어요. 주소창에서 마이크를 허용하거나 드럼을 골라 주세요.'); $('#recBtn').disabled = true; }
  }
}
$('#kind').onclick = e => { const b = e.target.closest('button'); if (b) setKind(b.dataset.v); };
$('#bars').onclick = e => { const b = e.target.closest('button'); if (b) { R.bars = +b.dataset.v; press($('#bars'), R.bars); } };
$('#phones').onchange = e => { E.headphones = e.target.checked; store.setSettings({ headphones: E.headphones }); };
$('#quant').onchange = e => { E.quantize = e.target.checked; };
let starting = false;
$('#recBtn').onclick = async () => {
  if (E.rec || starting) return;
  starting = true;
  try { await E.record(R.track, R.kind, R.bars); phase('wait'); }
  catch (e) { console.error(e); toast('녹음을 시작하지 못했어요. 마이크 허용을 확인해 주세요.'); }
  starting = false;
};
$('#recCancel').onclick = () => { E.cancelRec(); phase('setup'); setKind(R.kind); };
recDlg.addEventListener('cancel', e => { if (E.rec) { e.preventDefault(); $('#recCancel').click(); } });
recDlg.addEventListener('close', () => { if (E.rec) E.cancelRec(); });
E.onRecorded = r => {
  if (r.silent) {
    phase('setup');
    return setText($('#recMsg'), r.kind === 'mic' ? '소리가 거의 안 들어왔어요. 마이크에 가까이 대고 다시 해 보세요.' : '드럼을 누르지 않았어요. 다시 해 보세요.');
  }
  recDlg.close(); changed();
  const t = r.track;
  toast(`${t.name} 완성!`, () => {
    if (r.isNew) { E.remove(t); if (!E.tracks.length) E.stop(); } else E.swapData(t, r.prev);
    changed();
  });
};
PADS.forEach((p, i) => {
  const b = document.createElement('button');
  b.className = 'pad'; b.style.setProperty('--c', COLORS[i]); b.innerHTML = `${p.name}<small>${p.sub}</small>`;
  b.hit = () => { E.hit(i); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 90); };
  b.onpointerdown = e => { e.preventDefault(); b.hit(); };
  b.onclick = e => { if (e.detail === 0) b.hit(); };
  $('#pads').append(b);
});
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox])')) return;
  if (recDlg.open && R.kind === 'drum' && /^[1-8]$/.test(e.key) && !e.repeat) $('#pads').children[e.key - 1].hit();
  else if (e.code === 'Space' && !document.querySelector('dialog[open]') && !e.target.closest('button')) { e.preventDefault(); if (!e.repeat) $('#play').click(); }
});

/* ---------- 작품 저장 ---------- */
let file = null, fileUrl;
$('#openSave').onclick = () => {
  if (E.show) return endShow();
  if (!E.tracks.length) return toast('소리를 먼저 쌓아 주세요.');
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
const fname = () => ($('#saveName').value.trim().replace(/[\\/:*?"<>|]/g, '') || '소리쌓기 ' + new Date().toLocaleDateString('sv')) + '.wav';
$('#saveDown').onclick = () => { const a = document.createElement('a'); a.href = fileUrl; a.download = fname(); a.click(); toast('파일로 저장했어요.'); };
$('#saveShare').onclick = () => navigator.share({ files: [new File([file], fname(), { type: 'audio/wav' })] }).catch(() => {});
$('#dlgSave').addEventListener('close', () => $('#saveAudio').pause());

/* ---------- 설정 ---------- */
const lat = $('#lat');
function showLat() { lat.value = Math.round(E.latency * 1000); $('#latOut').textContent = lat.value; fillRange(lat); }
lat.oninput = () => { E.latency = lat.value / 1000; store.setSettings({ latency: E.latency }); showLat(); };
$('#openSet').onclick = () => { showLat(); $('#calMsg').textContent = ''; $('#calDots').hidden = true; $('#dlgSet').showModal(); };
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
$('#dlgSet').addEventListener('close', () => { E.calib = null; });
$('#openHelp').onclick = () => $('#dlgHelp').showModal();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (E.show) endShow(); else if (E.playing) E.stop();
  if (recDlg.open) recDlg.close();
  E.closeMic();
});

/* ---------- 움직이는 그림 ---------- */
const cv = $('#wheel'), g = cv.getContext('2d'), N = 72, TAU = Math.PI * 2;
new ResizeObserver(() => { const d = Math.min(2, devicePixelRatio || 1); cv.width = cv.height = Math.round(cv.clientWidth * d); }).observe(cv);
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
  wheel(pos);
  let bt = -1;
  if (pos != null) { const b = Math.floor(pos / E.beatDur + .02); bt = ((b % 4) + 4) % 4; }
  if (bt !== lastBeat) { lastBeat = bt; beatsEls.forEach(x => x.forEach((e, i) => e.classList.toggle('on', i === bt))); }
  if (E.show) {
    const s = Math.max(0, Math.floor(E.ctx.currentTime - E.show.at));
    setText($('#showTime'), `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    if (s >= 300) endShow();
  }
  if (!recDlg.open) return;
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
