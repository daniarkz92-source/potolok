'use strict';
// ---------- лицензия ----------
const PUBK={"kty":"EC","crv":"P-256","x":"l_4wVqRhyiru6AJLxld-obHE1H2hVjnKZfJMCSmul2M","y":"ERH474TRiorCLQFFGFCu7JWWLH0K_fEm9j2Q7iXuBas"},LK='ptlk.lic',TRIAL=0,LABC='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const dayNow=()=>Math.floor((Date.now()-new Date().getTimezoneOffset()*60000)/86400000);
const dayFmt=d=>new Date(d*86400000).toLocaleDateString('ru-RU',{timeZone:'UTC',day:'2-digit',month:'2-digit',year:'numeric'});
let LIC={};try{LIC=JSON.parse(localStorage.getItem(LK)||'{}')}catch(e){}
if(!LIC.dev){const r=crypto.getRandomValues(new Uint8Array(8));LIC.dev=[...r].map(x=>LABC[x&31]).join('');LIC.first=dayNow();LIC.trial=TRIAL}
// 3.37: дней без кода нет (trial 0) — код спрашиваем сразу, пробные дни выдаёт владелец кодом, как на Android.
// Кто начал раньше, дорабатывает своё: в 3.36 trial = 5, до неё поля trial не было — 7.
const trialDays=()=>LIC.trial??7;
LIC.maxDay=Math.max(LIC.maxDay||0,dayNow());
const saveLic=()=>{try{localStorage.setItem(LK,JSON.stringify(LIC))}catch(e){}};saveLic();
const devFmt=()=>LIC.dev.slice(0,4)+'-'+LIC.dev.slice(4);
const b64u=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';return Uint8Array.from(atob(s),c=>c.charCodeAt(0))};
async function checkCode(code){const m=String(code||'').replace(/\s/g,'').match(/^P([0-9a-z]+)-([A-Za-z0-9_-]{80,90})$/i);if(!m)return null;
 const end=parseInt(m[1],36);try{const k=await crypto.subtle.importKey('jwk',PUBK,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},k,b64u(m[2]),new TextEncoder().encode('PTLK-IOS1|'+LIC.dev+'|'+end));return ok?{end}:null}catch(e){return null}}
// ---------- ключ компании (3.30): директор сам разрешает и отвязывает телефоны, сервер выдаёт пропуск на 30 дней ----------
const COPUBK={"kty": "EC", "crv": "P-256", "x": "Ns3FNmL6DcFJHIaClJAjbZu2sq4sRfdVNl-vMKHDaDQ", "y": "Y6kd-4gUCn9feIY1Ebxc8JCCh3qPXBdTcziIR-KeOwY"};
const coFmt=c=>c.slice(0,3)+'-'+c.slice(3);
async function checkLease(){const co=LIC.co;if(!co||!co.lease)return null;const m=String(co.lease).match(/^C([0-9a-z]+)-([A-Za-z0-9_-]{60,100})$/);if(!m)return null;
 const until=parseInt(m[1],36);try{const k=await crypto.subtle.importKey('jwk',COPUBK,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
 const ok=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},k,b64u(m[2]),new TextEncoder().encode('PTLK-CO1|'+LIC.dev+'|'+co.code+'|'+until));return ok?{until}:null}catch(e){return null}}
let coBusy=false;
// спросить сервер: заявка / продлить пропуск / не отвязали ли. force — по кнопке.
async function coCheck(force){const co=LIC.co;if(!co||coBusy||typeof KAPI==='undefined')return;if(!navigator.onLine&&!force)return;
 if(!force&&co.st==='active'&&co.last&&Date.now()-co.last<50000)return;
 coBusy=true;let r;try{r=await KAPI.post('check',{code:co.code,dev:LIC.dev})}finally{coBusy=false}
 if(!r||!r.ok){if(force)toast(r&&r.error==='net'?'Нет связи с сервером. Проверьте интернет.':'Не удалось проверить');return}
 const was=licState.kind;co.last=Date.now();co.st=r.status;if(r.company)co.cname=r.company;
 if(r.status==='active'){co.lease=r.lease}else if(r.status!=='pending'){co.lease=null}
 saveLic();await evalLic();if(was!==licState.kind){document.querySelector('.mask')?.remove();render()}
 else if(force)toast(r.status==='pending'?'Директор ещё не разрешил':'Проверено')}
async function coJoin(root,close){const v=k=>root.querySelector(k)?.value.trim()||'';const code=[...v('#coIn').toUpperCase()].filter(c=>LABC.includes(c)).join('');
 const name=v('#coName'),phone=telVal(root.querySelector('#coPhone')),err=root.querySelector('#coErr');err.textContent='';
 if(code.length!==6){err.textContent='Код компании — 6 знаков, например 5PD-88R';return}if(!name){err.textContent='Впишите своё имя';return}
 const r=await KAPI.post('join',{code,dev:LIC.dev,name,phone,plat:'ios'});
 if(!r.ok){err.textContent=r.error==='net'?'Нет связи с сервером. Проверьте интернет.':'Не получилось отправить заявку';return}
 if(r.status==='nocompany'){err.textContent='Компании с таким кодом нет. Проверьте код у директора.';return}
 if(r.status==='off'){err.textContent='Ключи этой компании отключены. Обратитесь к директору.';return}
 LIC.co={code,name,phone,st:r.status,cname:r.company,lease:r.lease||null,last:Date.now()};saveLic();await evalLic();
 if(licState.kind==='company'){close&&close();toast('Ключ компании подключён');render()}else{close&&close();toast('Заявка отправлена директору');if(licState.kind!=='locked')coSheet()}}
function coForm(){const co=LIC.co;
 if(co&&co.st==='pending')return`<div class="note col" style="gap:6px"><span class="b">Заявка отправлена в «${esc(co.cname||coFmt(co.code))}»</span><span>Директор должен нажать «Разрешить» в кабинете компании. После этого нажмите «Проверить».</span>
  <button class="btn p" data-l="coCheck">Проверить</button><button class="btn t" data-l="coCancel">Отменить заявку</button></div>`;
 const was=co&&(co.st==='removed'||co.st==='off')?`<div class="sm" style="color:var(--red)">${co.st==='off'?'Ключи компании «'+esc(co.cname||'')+'» отключены.':'Директор отвязал этот телефон от «'+esc(co.cname||'')+'».'}</div>`:'';
 const lost=co&&co.st==='active'&&!co.leaseOk?`<div class="note col" style="gap:6px"><span>Ключ компании «${esc(co.cname||'')}» давно не проверялся. Подключитесь к интернету и нажмите «Проверить».</span><button class="btn p" data-l="coCheck">Проверить</button></div>`:'';
 return`${lost}<details class="col" style="gap:6px" ${was?'open':''}><summary class="b" style="cursor:pointer">Ключ компании</summary>${was}
 <span class="sm">Если вы работаете в компании, которая купила ключи: впишите код компании от директора. Директор разрешит, и приложение заработает.</span>
 <input class="in" id="coIn" placeholder="Код компании, например 5PD-88R" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${co?coFmt(co.code):''}">
 <input class="in" id="coName" placeholder="Ваше имя" autocomplete="name" value="${esc(co?.name||'')}">
 <label class="fld">Телефон${telField('id="coPhone" autocomplete="tel"',co?.phone||'')}</label>
 <button class="btn p" data-l="coJoin">Отправить заявку</button><div class="sm" id="coErr" style="min-height:1.3em;color:var(--red)"></div></details>`}
function coSheet(){sheet(`<h3>Ключ компании</h3>${coForm()}<button class="btn r" data-s="x">Закрыть</button>`,(k,close)=>close());
 const m=document.querySelector('.mask');m.addEventListener('click',ev=>{const b=ev.target.closest('[data-l]');if(b)licClick(b.dataset.l,m,()=>m.remove())})}
let licState={kind:'trial'};
async function evalLic(){const d=Math.max(dayNow(),LIC.maxDay);let paid=null;if(LIC.code)paid=await checkCode(LIC.code);
 const lease=await checkLease();if(LIC.co)LIC.co.leaseOk=!!(lease&&lease.until>d);
 if(LIC.blocked){licState={kind:'locked',blocked:true};document.querySelector('.lock')?.remove()}
 else if(paid&&paid.end===0)licState={kind:'full'};
 else if(LIC.co&&LIC.co.leaseOk)licState={kind:'company',name:LIC.co.cname||coFmt(LIC.co.code),till:lease.until-1};
 else if(paid&&paid.end>d)licState={kind:'paid',till:paid.end-1};
 else if(d<LIC.first+trialDays())licState={kind:'trial',left:LIC.first+trialDays()-d,till:LIC.first+trialDays()-1};
 else licState={kind:'locked',expired:!!paid};
 if(licState.kind==='locked'){const l=document.querySelector('.lock');if(l&&l.dataset.co!==coKey())l.remove();showLock()}else document.querySelector('.lock')?.remove();
 const b=document.getElementById('licb');if(b)b.outerHTML=licBanner();if(licState.kind!=='locked')setTimeout(firstCountry,400)}
const coKey=()=>LIC.co?LIC.co.st+'|'+LIC.co.leaseOk:'';
function licText(){const s=licState;return s.kind==='company'?`<span>Ключ компании «${esc(s.name)}»</span>`:s.kind==='full'?'<span>Активировано навсегда</span>':s.kind==='paid'?`<span>Лицензия до ${dayFmt(s.till)}</span>`:s.kind==='trial'?`<span>Пробная версия: осталось ${s.left} дн.</span>`:'<span>Не активировано</span>'}
function licBanner(){const s=licState;if(s.kind==='full'||s.kind==='company')return'<span id="licb"></span>';
 const t=s.kind==='trial'?`Пробная версия: осталось ${s.left} дн. (до ${dayFmt(s.till)})`:s.kind==='paid'?`Лицензия до ${dayFmt(s.till)}`:'';
 return`<div class="lic" id="licb"><span class="f1">${t}</span><button class="chip" data-a="enterCode">Ввести код</button></div>`}
const SELLER='77478488463',SELLER_TXT='8 747 848 84 63';
const waLink=t=>`https://wa.me/${SELLER}?text=${encodeURIComponent(t)}`;
const sellerBox=t=>`<div class="col" style="gap:6px"><span>Чтобы получить код, напишите или отправьте код телефона на номер <b class="nw">${SELLER_TXT}</b></span><a class="btn p" href="${waLink(t)}" target="_blank" rel="noopener">Написать в WhatsApp</a></div>`;
function codeForm(){return`${LIC.co&&LIC.co.st==='pending'?'':'<button class="btn t" data-l="coOpen">У меня ключ компании</button>'}<div class="col" style="gap:6px"><span class="b">1. Отправьте продавцу код телефона</span><div class="devc">${devFmt()}</div>
 <button class="btn t" data-l="copyDev">${I.copy}Скопировать код телефона</button></div>${sellerBox('Здравствуйте! Нужен код для приложения «Потолок» (iPhone). Код телефона: '+devFmt())}
 <div class="col" style="gap:6px"><span class="b">2. Вставьте код, который пришлёт продавец</span><textarea class="in" id="licIn" rows="3" placeholder="P…" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
 <button class="btn p" data-l="activate">Активировать</button><div class="sm" id="licErr" style="min-height:1.3em;color:var(--red)"></div></div>${coForm()}`}
async function licClick(k,root,close){if(k==='lang'){langSheet(()=>{if(root.classList.contains('lock')){root.remove();showLock()}askCountry()});return}
 if(k==='coOpen'){const d=root.querySelector('details');if(d){d.open=true;d.scrollIntoView({behavior:'smooth'});d.querySelector('#coIn')?.focus()}return}
 if(k==='coJoin'){await coJoin(root,close);return}
 if(k==='coCheck'){await coCheck(true);if(LIC.co&&LIC.co.st==='pending'&&root.classList.contains('mask')){}return}
 if(k==='coCancel'){LIC.co=null;saveLic();document.querySelector('.lock')?.remove();close&&close();await evalLic();render();return}
 if(k==='copyDev'){try{await navigator.clipboard.writeText(devFmt());toast('Код скопирован')}catch(_){toast('Код: '+devFmt())}}
 else if(k==='activate'){const v=root.querySelector('#licIn').value.trim(),r=await checkCode(v);
  if(!r){root.querySelector('#licErr').textContent='Код не подходит. Проверьте, что он скопирован целиком и выдан для кода '+devFmt();return}
  if(r.end!==0&&r.end<=Math.max(dayNow(),LIC.maxDay)){root.querySelector('#licErr').textContent='Срок этого кода уже закончился';return}
  LIC.code=v.replace(/\s/g,'');saveLic();await evalLic();close&&close();toast(r.end===0?'Приложение активировано навсегда':'Активировано до '+dayFmt(r.end-1));render()}}
// у значка на экране «Домой» своя память: код телефона там другой, чем в Safari
const homeHint=()=>navigator.standalone===false?'<div class="note"><span>Сначала добавьте приложение на экран «Домой»: в Safari нажмите «Поделиться», затем «На экран „Домой“». Откройте его оттуда и отправьте код, который увидите там: в Safari код другой.</span></div>':'';
function showLock(){if(document.querySelector('.lock'))return;const d=document.createElement('div');d.className='lock';d.dataset.co=coKey();
 d.innerHTML=`${langRow()}<h1 style="margin:0;font-size:28px">Потолок</h1><p style="margin:0">${licState.blocked?'Приложение заблокировано владельцем.</p><p style="margin:0">Чтобы разблокировать, свяжитесь с продавцом приложения и назовите код телефона. Все ваши проекты и цены сохранены.</p><div class="devc">'+devFmt()+'</div>'+sellerBox('Здравствуйте! Приложение «Потолок» (iPhone) заблокировано. Код телефона: '+devFmt()):(LIC.co&&LIC.co.st==='pending'?'Ждём разрешения директора.':LIC.co&&LIC.co.st==='active'?'Нужно проверить ключ компании.':licState.expired?'Срок действия кода закончился.':!trialDays()&&!LIC.code?'':'Пробный период закончился.')+(!trialDays()&&!LIC.code&&!LIC.co?'Чтобы начать работу, получите код у продавца приложения. Можно попросить пробный код на 5 дней.</p>'+homeHint():' Чтобы продолжить, получите код у продавца приложения. Все ваши проекты и цены сохранены.</p>')+codeForm()}`;
 d.addEventListener('click',ev=>{const b=ev.target.closest('[data-l]');if(b)licClick(b.dataset.l,d)});document.body.appendChild(d)}
function codeSheet(){sheet(`<h3>Ввести код</h3>${codeForm()}<button class="btn r" data-s="x">Закрыть</button>`,(k,close)=>close());
 const m=document.querySelector('.mask');m.addEventListener('click',ev=>{const b=ev.target.closest('[data-l]');if(b)licClick(b.dataset.l,m,()=>m.remove())})}
// чёрный список кодов на сайте (blocked.txt): одна строка — один код телефона, # — заметка
async function checkBlock(){if(!navigator.onLine)return;try{const r=await fetch('blocked.txt?t='+Date.now(),{cache:'no-store'});if(!r.ok)return;
 const list=(await r.text()).split(/\r?\n/).map(l=>[...l.split('#')[0].toUpperCase()].filter(c=>LABC.includes(c)).join('').slice(0,8)).filter(x=>x.length===8);
 const b=list.includes(LIC.dev);if(b!==!!LIC.blocked){LIC.blocked=b;saveLic();await evalLic();if(!b)render()}}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){LIC.maxDay=Math.max(LIC.maxDay,dayNow());saveLic();evalLic();checkBlock();coCheck()}});
setTimeout(checkBlock,800);setTimeout(()=>coCheck(),1200);
// пока ждём директора — раз в 20 секунд; с ключом компании — раз в минуту (3.31: отвязка доходит сразу)
setInterval(()=>{if(!document.hidden&&LIC.co&&LIC.co.st==='pending')coCheck()},20000);
setInterval(()=>{if(!document.hidden&&LIC.co&&LIC.co.st!=='pending')coCheck()},60000);
addEventListener('online',()=>coCheck());
