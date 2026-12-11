// 이 기기(브라우저)에만 저장한다. 서버로 보내지 않는다.
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('sori-stack', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
export async function load() {
  const db = await open();
  return new Promise((ok, no) => { const q = db.transaction('kv').objectStore('kv').get('project'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
}
export async function save(p) {
  const db = await open();
  return new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(p, 'project'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); });
}
const KEY = 'sori-stack-settings';
export const getSettings = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
export const setSettings = (p) => { try { localStorage.setItem(KEY, JSON.stringify({ ...getSettings(), ...p })); } catch {} };
