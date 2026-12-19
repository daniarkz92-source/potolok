'use strict';
// ---------- лицензия ----------
const PUBK={"kty":"EC","crv":"P-256","x":"l_4wVqRhyiru6AJLxld-obHE1H2hVjnKZfJMCSmul2M","y":"ERH474TRiorCLQFFGFCu7JWWLH0K_fEm9j2Q7iXuBas"},LK='ptlk.lic',TRIAL=7,LABC='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const dayNow=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/86400000);
const dayFmt=d=>new Date(d*86400000).toLocaleDateString('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'});
let LIC={};try{LIC=JSON.parse(localStorage.getItem(LK)||'{}')}catch(e){}
if(!LIC.dev){const r=crypto.getRandomValues(new Uint8Array(8));LIC.dev=[...r].map(x=>LABC[x&31]).join('');LIC.first=dayNow()}
LIC.maxDay=Math.max(LIC.maxDay||0,dayNow());
const saveLic=()=>{try{localStorage.setItem(LK,JSON.stringify(LIC))}catch(e){}};saveLic();
const devFmt=()=>LIC.dev.slice(0,4)+'-'+LIC.dev.slice(4);
const b64u=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
async function checkCode(code){const m=String(code||'').replace(/\s/g,'').match(/^P([0-9a-z]+)-([A-Za-z0-9_-]{80,90})$/i);if(!m)return null;
 const end=parseInt(m[1],36);try{const k=await crypto.subtle.importKey('jwk',PUBK,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},k,b64u(m[2]),new TextEncoder().encode('PTLK-IOS1|'+LIC.dev+'|'+end));return ok?{end}:null}catch(e){return null}}
let licState={kind:'trial'};
async function evalLic(){const d=Math.max(dayNow(),LIC.maxDay);let paid=null;if(LIC.code)paid=await checkCode(LIC.code);
 if(LIC.blocked){licState={kind:'locked',blocked:true};document.querySelector('.lock')?.remove()}
 else if(paid&&paid.end===0)licState={kind:'full'};else if(paid&&paid.end>d)licState={kind:'paid',till:paid.end-1};
 else if(d<LIC.first+TRIAL)licState={kind:'trial',left:LIC.first+TRIAL-d,till:LIC.first+TRIAL-1};
 else licState={kind:'locked',expired:!!paid};
 if(licState.kind==='locked')showLock();else document.querySelector('.lock')?.remove();
 const b=document.getElementById('licb');if(b)b.outerHTML=licBanner()}
function licText(){const s=licState;return s.kind==='full'?'<span>Активировано навсегда</span>':s.kind==='paid'?`<span>Лицензия до ${dayFmt(s.till)}</span>`:s.kind==='trial'?`<span>Пробная версия: осталось ${s.left} дн.</span>`:'<span>Не активировано</span>'}
function licBanner(){const s=licState;if(s.kind==='full')return'<span id="licb"></span>';
 const t=s.kind==='trial'?`Пробная версия: осталось ${s.left} дн. (до ${dayFmt(s.till)})`:s.kind==='paid'?`Лицензия до ${dayFmt(s.till)}`:'';
 return`<div class="lic" id="licb"><span class="f1">${t}</span><button class="chip" data-a="enterCode">Ввести код</button></div>`}
const SELLER='77478488463',SELLER_TXT='8 747 848 84 63';
const waLink=t=>`https://wa.me/${SELLER}?text=${encodeURIComponent(t)}`;
const sellerBox=t=>`<div class="col" style="gap:6px"><span>Чтобы получить код, напишите или отправьте код телефона на номер <b class="nw">${SELLER_TXT}</b></span><a class="btn p" href="${waLink(t)}" target="_blank" rel="noopener">Написать в WhatsApp</a></div>`;
function codeForm(){return`<div class="col" style="gap:6px"><span class="b">1. Отправьте продавцу код телефона</span><div class="devc">${devFmt()}</div>
 <button class="btn t" data-l="copyDev">${I.copy}Скопировать код телефона</button></div>${sellerBox('Здравствуйте! Нужен код для приложения «Потолок» (iPhone). Код телефона: '+devFmt())}
 <div class="col" style="gap:6px"><span class="b">2. Вставьте код, который пришлёт продавец</span><textarea class="in" id="licIn" rows="3" placeholder="P…" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
 <button class="btn p" data-l="activate">Активировать</button><div class="sm" id="licErr" style="min-height:1.3em;color:var(--red)"></div></div>`}
async function licClick(k,root,close){if(k==='copyDev'){try{await navigator.clipboard.writeText(devFmt());toast('Код скопирован')}catch(_){toast('Код: '+devFmt())}}
 else if(k==='activate'){const v=root.querySelector('#licIn').value.trim(),r=await checkCode(v);
  if(!r){root.querySelector('#licErr').textContent='Код не подходит. Проверьте, что он скопирован целиком и выдан для кода '+devFmt();return}
  if(r.end!==0&&r.end<=Math.max(dayNow(),LIC.maxDay)){root.querySelector('#licErr').textContent='Срок этого кода уже закончился';return}
  LIC.code=v.replace(/\s/g,'');saveLic();await evalLic();close&&close();toast(r.end===0?'Приложение активировано навсегда':'Активировано до '+dayFmt(r.end-1));render()}}
function showLock(){if(document.querySelector('.lock'))return;const d=document.createElement('div');d.className='lock';
 d.innerHTML=`<h1 style="margin:0;font-size:28px">Потолок</h1><p style="margin:0">${licState.blocked?'Приложение заблокировано владельцем.</p><p style="margin:0">Чтобы разблокировать, свяжитесь с продавцом приложения и назовите код телефона. Все ваши проекты и цены сохранены.</p><div class="devc">'+devFmt()+'</div>'+sellerBox('Здравствуйте! Приложение «Потолок» (iPhone) заблокировано. Код телефона: '+devFmt()):(licState.expired?'Срок действия кода закончился.':'Бесплатные 7 дней закончились.')+' Чтобы продолжить, получите код у продавца приложения. Все ваши проекты и цены сохранены.</p>'+codeForm()}`;
 d.addEventListener('click',ev=>{const b=ev.target.closest('[data-l]');if(b)licClick(b.dataset.l,d)});document.body.appendChild(d)}
function codeSheet(){sheet(`<h3>Ввести код</h3>${codeForm()}<button class="btn r" data-s="x">Закрыть</button>`,(k,close)=>close());
 const m=document.querySelector('.mask');m.addEventListener('click',ev=>{const b=ev.target.closest('[data-l]');if(b)licClick(b.dataset.l,m,()=>m.remove())})}
// чёрный список кодов на сайте (blocked.txt): одна строка — один код телефона, # — заметка
async function checkBlock(){if(!navigator.onLine)return;try{const r=await fetch('blocked.txt?t='+Date.now(),{cache:'no-store'});if(!r.ok)return;
 const list=(await r.text()).split(/\r?\n/).map(l=>[...l.split('#')[0].toUpperCase()].filter(c=>LABC.includes(c)).join('').slice(0,8)).filter(x=>x.length===8);
 const b=list.includes(LIC.dev);if(b!==!!LIC.blocked){LIC.blocked=b;saveLic();await evalLic();if(!b)render()}}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){LIC.maxDay=Math.max(LIC.maxDay,dayNow());saveLic();evalLic();checkBlock()}});
setTimeout(checkBlock,800);
