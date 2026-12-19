const C='potolok-v4';
const F=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','css/app.css?v=4','js/icons.js?v=4','js/core.js?v=4','js/plan.js?v=4','js/app.js?v=4','js/license.js?v=4','js/view3d.js?v=4','js/vendor/three.module.js','js/vendor/OrbitControls.js','js/vendor/Reflector.js','img/ex_vent.jpg','img/ex_bh10.jpg','img/ex_track_cups.jpg','img/ex_track_cups2.jpg','img/ex_track_surface.jpg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);
 if(u.origin===location.origin){e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request,{ignoreSearch:false}).then(r=>r||caches.match(e.request,{ignoreSearch:true})).then(r=>r||caches.match('index.html'))))}
 else if(u.host.includes('fonts.')){e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(x=>{const cp=x.clone();caches.open(C).then(c=>c.put(e.request,cp));return x})))}});
