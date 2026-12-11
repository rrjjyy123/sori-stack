// 이 기기(브라우저)에만 저장한다. 서버로 보내지 않는다.
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('sori-stack', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
// 작품 여러 개: 'works' = {cur, list:[{id,name,at,n,bpm,colors}]}, 'work:<id>' = 작품 내용
const get = (st, k) => new Promise((ok, no) => { const q = st.get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
// 목록 고치기와 내용 저장을 한 번에 묶어, 중간에 끊겨도 어긋나지 않게 한다
async function edit(f) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction('kv', 'readwrite'), st = t.objectStore('kv'); let out;
    t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error);
    const q = st.get('works');
    q.onsuccess = () => { const w = q.result || { cur: null, list: [] }; out = f(w, st) ?? w; st.put(w, 'works'); };
  });
}
const read = async k => { const db = await open(); return get(db.transaction('kv').objectStore('kv'), k); };
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const metaOf = (id, name, p) => ({ id, name, at: Date.now(), n: p.tracks.length, bpm: p.bpm, colors: p.tracks.map(t => t.color) });
export async function list() {
  const w = await read('works'); if (w) return w;
  const old = await read('project');                 // 예전 작품은 첫 번째 작품으로 옮긴다(원본은 남겨 둔다)
  if (old?.tracks?.length) return saveWork(newId(), '작품 1', old, true);
  return { cur: null, list: [] };
}
export const loadWork = id => read('work:' + id);
export const saveWork = (id, name, p, makeCur) => edit((w, st) => {
  const i = w.list.findIndex(x => x.id === id), m = metaOf(id, name, p);
  if (i < 0) w.list.push(m); else w.list[i] = m;
  if (makeCur) w.cur = id;
  st.put(p, 'work:' + id);
});
export const rename = (id, name) => edit(w => { const x = w.list.find(x => x.id === id); if (x) x.name = name; });
export const setCur = id => edit(w => { w.cur = id; });
export const removeWork = id => edit((w, st) => { w.list = w.list.filter(x => x.id !== id); if (w.cur === id) w.cur = null; st.delete('work:' + id); });
const KEY = 'sori-stack-settings';
export const getSettings = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const setSettings = (p) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), ...p })); } catch {} };
