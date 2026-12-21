const VERSION="pncp-radar-br-v20";
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(k=>k.startsWith("pncp-radar-br-")&&k!==VERSION).map(k=>caches.delete(k)));await self.clients.claim()})()));
self.addEventListener("fetch",event=>{if(event.request.method==="GET"&&new URL(event.request.url).origin===self.location.origin)event.respondWith(fetch(event.request).catch(()=>caches.match(event.request).then(r=>r||Response.error())))});
