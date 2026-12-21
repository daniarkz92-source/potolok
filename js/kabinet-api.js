'use strict';
// Адрес сервера «Ключи компаний» (Cloudflare Workers). Общий для кабинета, страницы владельца и iPhone-версии.
const KAPI={url:'https://potolok-keys.potolok-kz.workers.dev',
 async post(path,body){try{const r=await fetch(KAPI.url+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{}),cache:'no-store'});
  try{return await r.json()}catch(e){return{ok:false,error:'net'}}}catch(e){return{ok:false,error:'net'}}}};
try{const o=new URLSearchParams(location.search).get('api');if(o&&/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(o))KAPI.url=o}catch(e){}
