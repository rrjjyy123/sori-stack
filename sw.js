// 인터넷 없이도 열리게 한다. 고칠 때 V를 index.html과 js의 ?v= 숫자와 같게 올린다.
// 같은 주소(github.io)를 쓰는 다른 사이트의 저장 내용은 건드리지 않도록 이름 앞에 sori-stack-을 붙인다.
const V = '12', APP = 'sori-stack-app-' + V, SND = 'sori-stack-sounds-3', FONT = 'sori-stack-font-1'; // 소리 파일을 바꾸면 SND 번호를 올린다
const DRUM_IMGS = [
  'kit-standard', 'kit-powerful', 'kit-monumental', 'kit-smooth', 'kit-minimalistic', 'kit-energetic',
  'bass-pedal', 'pedal-head', 'crash1', 'crash2', 'crash-fixator', 'ride', 'ride-fixator',
  'hihat', 'hihat-pedal', 'hihat-chain', 'drumstick',
].map(n => `img/drums/${n}.webp`);
const CORE = ['./', `styles.css?v=${V}`, ...['app', 'engine', 'instruments', 'play-ui', 'sounds', 'store', 'wav', 'workfile'].map(n => `js/${n}.js?v=${V}`), 'js/recorder-worklet.js', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest', ...DRUM_IMGS];

self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('sori-stack-') && ![APP, SND, FONT].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

// 악기 소리를 조금씩 미리 받아 둔다
self.addEventListener('message', e => {
  if (!Array.isArray(e.data?.sounds)) return;
  e.waitUntil((async () => {
    const c = await caches.open(SND), todo = e.data.sounds.filter(u => /^sounds\/[a-z]+(?:\/[a-z]+)?\/\d+\.mp3$/.test(u));
    const work = async () => { for (let u; (u = todo.shift());) try { if (!await c.match(u)) { const r = await fetch(u); if (r.status === 200) await c.put(u, r); } } catch {} };
    await Promise.all([work(), work(), work()]);
  })());
});

const cacheFirst = async (name, req) => {
  const c = await caches.open(name), hit = await c.match(req); if (hit) return hit;
  const r = await fetch(req); if (r.status === 200) c.put(req, r.clone()).catch(() => {});
  return r;
};
async function page(req) {                       // 화면은 인터넷 먼저, 4초 안에 안 오면 저장해 둔 것
  const c = await caches.open(APP), old = await c.match('./');
  const net = fetch(req).then(r => { if (r.status === 200) c.put('./', r.clone()).catch(() => {}); return r; });
  if (!old) return net;
  net.catch(() => {});
  return Promise.race([net.then(r => r.ok ? r : old), new Promise(ok => setTimeout(ok, 4000, old))]).catch(() => old);
}
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url); if (req.method !== 'GET') return;
  if (u.origin === location.origin) {
    if (!u.pathname.startsWith(new URL('./', location).pathname)) return;
    if (req.mode === 'navigate') return e.respondWith(page(req));
    e.respondWith(cacheFirst(u.pathname.includes('/sounds/') ? SND : APP, req));
  } else if (u.hostname === 'cdn.jsdelivr.net' && req.mode === 'cors') e.respondWith(cacheFirst(FONT, req));
});
