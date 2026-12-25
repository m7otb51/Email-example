/* يخزّن ملفات التطبيق الثابتة فقط. لا يلمس بيانات المستخدم ولا يخزّن أي طلب آخر.
   بعد أي تعديل على index.html شغّل من داخل هذا المجلد، ليُحدَّث hash الخاص بـ CSP ورقم الإصدار:
   node -e 'const f=require("fs"),c=require("crypto"),h=(s,e)=>c.createHash("sha256").update(s).digest(e);let t=f.readFileSync("index.html","utf8");for(const[g,d]of[["script","script-src"],["style","style-src"]]){const b=t.match(new RegExp("<"+g+">([^]*?)</"+g+">"))[1];t=t.replace(new RegExp(d+" .sha256-[^;]*;"),()=>d+" \u0027sha256-"+h(b,"base64")+"\u0027;")}f.writeFileSync("index.html",t);f.writeFileSync("sw.js",f.readFileSync("sw.js","utf8").replace(/^const VERSION = .*$/m,()=>"const VERSION = \""+h(t,"hex").slice(0,12)+"\";"))'
*/
'use strict';
const VERSION = "41e94c32b5da";
const CACHE = 'raseedi-' + VERSION;
const FILES = ['./', './apple-touch-icon.png'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  for (const f of FILES) {
    const res = await fetch(f, { cache: 'reload' });
    if (!res.ok || res.redirected) throw new Error('install');
    await cache.put(f, res);
  }
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('raseedi-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), scope = new URL('./', self.location.href);
  if (e.request.method !== 'GET' || url.origin !== scope.origin) { e.respondWith(Response.error()); return; }
  const file = e.request.mode === 'navigate' ? './' : url.pathname === new URL(FILES[1], scope).pathname ? FILES[1] : null;
  if (!file) { e.respondWith(Response.error()); return; }
  e.respondWith((async () => (await (await caches.open(CACHE)).match(file)) || fetch(e.request))());
});
