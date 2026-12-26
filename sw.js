const C='potolok-v49';
const F=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','css/app.css?v=49','js/icons.js?v=49','js/core.js?v=49','js/shops.js?v=49','js/plan.js?v=49','js/apartment.js?v=49','js/pdf.js?v=49','js/app.js?v=49','js/i18n.js?v=49','js/examples.js?v=49','js/kabinet-api.js?v=49','js/license.js?v=49','js/security.js?v=49','js/fixtures3d.js?v=49','js/view3d.js?v=49','js/view3d-lang.js','js/real3d.js','js/bake-core.js','js/bake-wasm.js','js/lang/keys.js?v=49','js/lang/ky.js?v=49','js/lang/uz.js?v=49','js/lang/tg.js?v=49','js/lang/tk.js?v=49','js/lang/az.js?v=49','js/lang/hy.js?v=49','js/lang/be.js?v=49','js/lang/ro.js?v=49','img/flags/ru.png','img/flags/kk.png','img/flags/ky.png','img/flags/uz.png','img/flags/tg.png','img/flags/tk.png','img/flags/az.png','img/flags/hy.png','img/flags/be.png','img/flags/ro.png','models3d/ph_classic1.bin','models3d/ph_classic2.bin','models3d/ph_crystal.bin','models3d/ph_lantern.bin','models3d/ph_modern.bin','js/vendor/three.module.js','js/vendor/OrbitControls.js','js/vendor/Reflector.js','js/vendor/RoomEnvironment.js','img/ex_vent.jpg','img/ex_bh10.jpg','img/ex_track_cups.jpg','img/ex_track_cups2.jpg','img/ex_track_surface.jpg','js/vendor/jsm/loaders/GLTFLoader.js','js/vendor/jsm/math/SimplexNoise.js','js/vendor/jsm/postprocessing/EffectComposer.js','js/vendor/jsm/postprocessing/GTAOPass.js','js/vendor/jsm/postprocessing/MaskPass.js','js/vendor/jsm/postprocessing/OutputPass.js','js/vendor/jsm/postprocessing/Pass.js','js/vendor/jsm/postprocessing/RenderPass.js','js/vendor/jsm/postprocessing/SMAAPass.js','js/vendor/jsm/postprocessing/ShaderPass.js','js/vendor/jsm/postprocessing/UnrealBloomPass.js','js/vendor/jsm/shaders/CopyShader.js','js/vendor/jsm/shaders/GTAOShader.js','js/vendor/jsm/shaders/LuminosityHighPassShader.js','js/vendor/jsm/shaders/OutputShader.js','js/vendor/jsm/shaders/PoissonDenoiseShader.js','js/vendor/jsm/shaders/SMAAShader.js','js/vendor/jsm/utils/BufferGeometryUtils.js'];
// 3.33: 3D-материалы (tex3d, models3d, img3d) большие и не меняются: берём из памяти телефона, при обновлении переносим в новый кэш.
// Если такой файл когда-нибудь поменяется — дать ему новое имя.
const BIG=/\/(tex3d|models3d|img3d)\//;
// 3.41: модели мебели стали легче (<имя>_l.gltf, _l.bin) — прежние тяжёлые в новый кэш не переносим
// 3.42: значки мебели — img3d/lib2, прежние img3d/lib не переносим
const OLD={test:u=>/\/img3d\/lib\//.test(u)||/\/models3d\/ph\/[^?]*\.(gltf|bin)(\?|$)/.test(u)&&!/_l\.(gltf|bin)(\?|$)/.test(u)};
const put=(q,r)=>{if(r&&r.ok&&r.type==='basic'){const cp=r.clone();caches.open(C).then(c=>c.put(q,cp)).catch(()=>{})}return r};
const saved=q=>caches.match(q).then(r=>r||caches.match(q,{ignoreSearch:true}));
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{const nw=await caches.open(C);
 for(const k of await caches.keys()){if(k===C)continue;try{const old=await caches.open(k);for(const q of await old.keys()){if(BIG.test(q.url)&&!OLD.test(q.url)&&!(await nw.match(q))){const r=await old.match(q);if(r&&r.ok)await nw.put(q,r)}}}catch(_){}await caches.delete(k)}
 await self.clients.claim()})())});
// сеть, но не дольше 4 секунд: при слабой связи открываем сохранённое, а не белый экран
function netFirst(q){return new Promise((ok,no)=>{let done=false;const fin=r=>{if(!done){done=true;ok(r)}};
 const t=setTimeout(()=>saved(q).then(r=>r&&fin(r)),4000);
 fetch(q).then(r=>{clearTimeout(t);put(q,r);if(r.ok||r.status===304)return fin(r);return saved(q).then(c=>fin(c||r))})
  .catch(()=>{clearTimeout(t);saved(q).then(r=>r||(q.mode==='navigate'?caches.match('index.html'):null)).then(r=>r?fin(r):(done||no(new TypeError('offline'))))})})}
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);if(u.pathname.endsWith('/blocked.txt')||u.pathname.endsWith('.apk')||u.pathname.endsWith('/android.json'))return;
 if(u.origin===location.origin){
  if(BIG.test(u.pathname)||u.pathname.includes('/js/vendor/')||u.searchParams.has('v'))e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(x=>put(e.request,x)).catch(()=>saved(e.request).then(c=>c||Response.error()))));
  else e.respondWith(netFirst(e.request))}
 else if(u.host.includes('fonts.')){e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(x=>{const cp=x.clone();caches.open(C).then(c=>c.put(e.request,cp));return x})))}});
