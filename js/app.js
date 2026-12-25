// Потолок — экраны приложения
'use strict';
const KEY = 'potolok.v2';
let saveWarned = false;
let S = { prices: DEFAULT_PRICES.map(x => ({ ...x })), settings: { currency: '₸', company: '', companyPhone: '', pricesVersion: PRICES_VERSION, hideSums: false, lastBackup: 0, theme: 'light', themeV: 1 }, estimates: [] };

// ---------- загрузка и перенос старых данных ----------
function fixRoom(r) {
  const b = newRoom(r.name);
  const x = Object.assign(b, r);
  x.quantities = x.quantities || {}; x.shape = x.shape || []; x.lights = x.lights || []; x.tracks = x.tracks || [];
  x.wallProfiles = x.wallProfiles || []; x.wallCurtains = x.wallCurtains || []; x.wallLens = x.wallLens || []; x.diags = Array.isArray(x.diags) ? x.diags : [];
  return x;
}
function fixEstimate(e) {
  return Object.assign({ id: uid(), client: '', phone: '', address: '', rooms: [], created: Date.now(), status: 'wait', mountAt: null, payments: [], updated: 0, shopItems: [], shopId: null }, e, { rooms: (e.rooms || []).map(fixRoom) });
}
function mergePrices(list) {
  const have = new Set(list.map(p => p.id));
  const out = list.map(p => Object.assign({ look: 'NONE', color: '#f5f5f2', perMeter: false, unitName: '', offPlan: false }, p));
  DEFAULT_PRICES.forEach(d => { if (!have.has(d.id)) { const i = out.map(p => p.category).lastIndexOf(d.category); out.splice(i < 0 ? out.length : i + 1, 0, { ...d }); } });
  const std = out.find(p => p.id === 'pr_std'); if (std && std.name === 'Стандартный багет') { std.name = 'Галтель'; if (!std.price) std.price = 500; }
  return out;
}
try {
  const raw = localStorage.getItem(KEY);
  if (raw) { const d = JSON.parse(raw); if (!d || typeof d !== 'object') throw new Error('bad'); S = { ...S, ...d, settings: { ...S.settings, ...(d.settings || {}) } }; S.estimates = (Array.isArray(S.estimates) ? S.estimates : []).map(fixEstimate); if ((S.settings.pricesVersion || 1) < PRICES_VERSION) { S.prices = mergePrices(S.prices); S.settings.pricesVersion = PRICES_VERSION; }
    // 3.28: по умолчанию светлое оформление; прежнее «как в телефоне» (оно стояло само) один раз меняем на светлое
    if (!(d.settings || {}).themeV) { if (!d.settings || !d.settings.theme || d.settings.theme === 'auto') S.settings.theme = 'light'; S.settings.themeV = 1; saveLocal(); } }
  else {
    const old = localStorage.getItem('potolok.v1');
    if (old) { const d = JSON.parse(old); S.prices = mergePrices(d.prices || []); S.settings = { ...S.settings, ...(d.settings || {}) }; S.estimates = (d.estimates || []).map(fixEstimate); saveLocal(); }
  }
} catch (e) {
  console.warn(e);
  // 3.33: данные не прочитались — не затираем их, а откладываем в отдельную копию
  try { const raw = localStorage.getItem(KEY); if (raw) { localStorage.removeItem(KEY); localStorage.setItem(KEY + '.bad', raw); S.settings.demoShown = true; setTimeout(() => sheet(`<h3>Не получилось прочитать данные</h3><p class="sm" style="margin:0">Приложение открылось пустым. Прежние данные не удалены: они отложены на этом телефоне. Если у вас есть файл копии, загрузите его в Настройках или напишите продавцу приложения.</p><button class="btn p" data-s="x">Понятно</button>`, (k, close) => close()), 600); } } catch (_) { }
}
// демо-проект «Квартира, пример» (как Demo.kt в Android): только при первом открытии, после удаления не возвращается
const DEMO_ID = 'demo-kvartira';
const demoAddr = c => c.city + ', пример';
function demoEstimate() {
  const room = (name, w, h, o) => Object.assign(newRoom(name), { useShape: true, shape: Geo.rect(w, h), length: w, width: h }, o);
  const pts = (xs, ys, id) => xs.flatMap(x => ys.map(y => ({ id, x, y })));
  const hall = room('Зал', 5, 4, { canvasId: 'c_gloss', profileId: 'pr_float', wallCurtains: [null, null, { id: 'ct_pk_alu' }, null],
    tracks: [{ trackId: 'l_track', pts: [{ x: 1.2, y: 3.3 }, { x: 3.8, y: 3.3 }], closed: false, lampId: 'l_cup', lamps: 5 }], planX: 0, planY: 0, planPlaced: true });
  withLights(hall, [{ id: 'l_chandelier', x: 2.5, y: 1.8 }].concat(pts([0.8, 4.2], [0.8, 2.8], 'l_spot')), S.prices);
  const bed = room('Спальня', 4, 3.5, { canvasId: 'c_satin', profileId: 'pr_shadow', wallCurtains: [null, null, { id: 'ct_euro' }, null], planX: 5, planY: 0, planPlaced: true });
  withLights(bed, [{ id: 'l_chandelier', x: 2, y: 1.75 }].concat(pts([0.7, 3.3], [0.7, 1.75, 2.8], 'l_spot_led')), S.prices);
  const kit = room('Кухня', 3.6, 3, { canvasId: 'c_matte', profileId: 'pr_std', insertId: 'in_white',
    tracks: [{ trackId: 'l_track_surf', pts: [{ x: 0.6, y: 0.6 }, { x: 3, y: 0.6 }], closed: false, lampId: 'l_linear', lamps: 2 }], planX: 0, planY: 4, planPlaced: true });
  withLights(kit, [{ id: 'e_vent', x: 1.8, y: 0.35 }].concat(pts([0.9, 2.7], [1.6, 2.4], 'l_spot')), S.prices);
  return fixEstimate({ id: DEMO_ID, client: 'Квартира, пример', phone: CC('KZ').demo, address: demoAddr(CC('KZ')), rooms: [hall, bed, kit] });
}
if (!S.settings.demoShown) { if (!S.estimates.length) { S.estimates.push(demoEstimate()); S.settings.country = 'ask'; } S.settings.demoShown = true; saveLocal(); }
function saveLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {
  if (saveWarned) return toast('Не удалось сохранить: память телефона заполнена');
  saveWarned = true; setTimeout(() => sheet(`<h3>Изменения не сохраняются</h3><p class="sm" style="margin:0">Память, которую телефон даёт приложению, заполнена. Откройте Настройки → «Сохранить всё в файл», затем удалите ненужные проекты или магазины с большим каталогом.</p><button class="btn p" data-s="x">Понятно</button>`, (k, close) => close()), 0);
} }
try { navigator.storage?.persist?.().catch(() => { }); } catch (e) { } // просим Safari не очищать проекты

// ---------- навигация ----------
let tab = 'est', folder = 'wait', stack = [];
try { tab = sessionStorage.getItem('pt.tab') || 'est'; folder = sessionStorage.getItem('pt.folder') || 'wait'; } catch (e) { }
const top_ = () => stack[stack.length - 1];
function push(s) { stack.push(s); render(); scrollTo(0, 0); }
function back() { const s = stack.pop(); if (s && s.t === 'plan') { PE = null; } render(); }
let V3 = { inside: false, night: false, canvasId: null };
const est = id => S.estimates.find(e => e.id === id);
// оформление: светлое (синяя шапка) / тёмное (графит и золото) / как в телефоне
const themeMQ = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => { const t = S.settings.theme || 'light'; return t === 'dark' || (t === 'auto' && themeMQ.matches); };
function applyTheme() { const d = isDark(); document.documentElement.dataset.theme = d ? 'dark' : 'light'; document.querySelector('meta[name=theme-color]')?.setAttribute('content', d ? '#0F1114' : '#1E3F66'); }
try { themeMQ.addEventListener('change', () => { if ((S.settings.theme || 'light') === 'auto') render(); }); } catch (e) { }
const themeBtn = () => `<button class="ib thm" data-a="theme" aria-label="${isDark() ? 'Светлое оформление' : 'Тёмное оформление'}">${isDark() ? I.sun : I.moon}</button>`;
function touchEst(e) { e.updated = Date.now(); saveLocal(); }
function touchConf() { saveLocal(); }
const hd = document.getElementById('hd'), mn = document.getElementById('mn'), tabsEl = document.getElementById('tabs');
const HB = (t, act) => `${stack.length ? `<button class="ib" data-a="back" aria-label="Назад">${I.back}</button>` : ''}<h1>${esc(t)}</h1>${act || ''}`;
const money = v => S.settings.hideSums ? '****' : nf0.format(v) + ' ' + S.settings.currency;
const sumS = v => `<span class="sum nw" data-a="toggleSums">${esc(money(v))}</span>`;
const dateTime = t => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const CANV = new Map(); let cvN = 0;
const roomCanvas = (room, cls) => { const id = 'rc' + (cvN++); CANV.set(id, room); return `<canvas id="${id}" class="${cls || ''}"></canvas>`; };
function paintCanvases() { for (const [id, r] of CANV) { const c = document.getElementById(id); if (c) drawRoomPlan(c, r, PXC(), c.clientWidth < 200); } }
let rzT; addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { paintCanvases(); if (top_()?.t === 'plan') peRender(); if (top_()?.t === 'apt') aptDraw(); }, 150); });

function render() {
  applyTheme();
  CANV.clear(); cvN = 0; document.querySelector('.bar')?.remove();
  const s = top_(); if (s?.t !== '3d') { photoAbort?.abort(); window.close3D?.(); }
  if (!s) { if (tab === 'est') vEstimates(); else if (tab === 'ex') vExamples(); else vPrices(); }
  else if (s.t === 'est') vEstimate(s.id); else if (s.t === 'room') vRoom(s.eid, s.rid); else if (s.t === 'plan') vPlan(); else if (s.t === 'ex') vExample(s.i); else if (s.t === 'myex') vMyExample(s.id); else if (s.t === 'exedit') vExEdit(); else if (s.t === 'settings') vSettings(); else if (s.t === '3d') v3D(s.eid, s.rid); else if (s.t === 'apt') vApartment(s.eid); else if (s.t === 'fp') vRoom(s.eid, s.rid); else if (s.t === 'goods') vGoods(s);
  tabsEl.innerHTML = [['est', 'Сметы', I.calc], ['ex', 'Примеры', I.pics], ['pr', 'Цены', I.tag]].map(([k, t, ic]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${ic}${t}</button>`).join('');
  tabsEl.style.display = s && (s.t === 'plan' || s.t === '3d') ? 'none' : '';
  document.body.classList.toggle('planmode', !!(s && s.t === 'plan'));
  document.body.classList.toggle('mode3d', !!(s && s.t === '3d'));
  document.body.classList.toggle('hashero', !!(s && (s.t === 'est' || s.t === 'room')));
  requestAnimationFrame(paintCanvases);
  if (s?.t === 'est') requestAnimationFrame(() => { const c = document.getElementById('aptThumb'), e = est(s.id); if (c && e) drawApartmentThumb(c, e.rooms, PXC()); });
}

// ---------- проекты ----------
function vEstimates() {
  hd.innerHTML = HB('Потолок', themeBtn() + `<button class="ib" data-a="settings" aria-label="Настройки">${I.gear}</button>`);
  const L = S.estimates.filter(e => (e.status || 'wait') === folder);
  const cnt = k => S.estimates.filter(e => (e.status || 'wait') === k).length;
  const hint = { wait: 'Здесь новые проекты, пока клиент думает.', work: 'Здесь проекты, на которые клиент согласился.', done: 'Здесь проекты, где монтаж сделан.' }[folder];
  mn.innerHTML = licBanner() + `<button class="btn p" data-a="newEst">${I.plus}Новый проект</button>
  <div class="folders">${FOLDERS.map(([k, t]) => `<button class="chip ${folder === k ? 'on' : ''}" data-folder="${k}">${t} (${cnt(k)})</button>`).join('')}</div>` +
    (L.length ? L.map(e => {
      const r = e.rooms[0], area = e.rooms.reduce((a, x) => a + R.area(x), 0);
      return `<div class="card pcard tap" data-open="${esc(e.id)}">${r ? roomCanvas(r) : ''}<div class="col f1"><span class="b">${esc(e.client || 'Проект без имени')}</span>
      <span class="sm">${e.rooms.length} пом. · ${num(area)} м²</span><span class="sm">Создан: ${dateTime(e.created)}</span>${e.address ? `<span class="sm">${esc(e.address)}</span>` : ''}${e.mountAt ? `<span class="sm" style="color:var(--acc)">Монтаж: ${dateTime(e.mountAt)}</span>` : ''}</div>
      <div class="col" style="align-items:flex-end;gap:4px"><span class="b pr">${sumS(Calc.total(e, PX(e)))}</span><button class="more" data-more="${esc(e.id)}" aria-label="Ещё">⋯</button></div></div>`;
    }).join('') : `<div class="card empty"><h3 style="margin:6px 0">${S.estimates.length ? 'В этой папке пусто' : 'Пока нет расчётов'}</h3><p class="sm" style="margin:0">${S.estimates.length ? hint : 'Нажмите «Новый проект», укажите клиента, начертите комнаты, выберите полотно, профиль, вставку и софиты — стоимость посчитается сразу.'}</p></div>`) +
    `<p class="sm" style="margin:0 4px">${hint} Нажмите ⋯ у проекта, чтобы перенести его в другую папку или удалить.</p>`;
}
function newProjectSheet() {
  sheet(`<h3>Новый проект</h3><p class="sm" style="margin:0">Можно заполнить позже.</p>
  <label class="fld">Имя клиента<input class="in" id="npC" autocomplete="off"></label><label class="fld">Телефон${telField('id="npP"', '')}</label><label class="fld">Адрес объекта<input class="in" id="npA"></label>
  <button class="btn p" data-s="ok">Создать</button><button class="btn t" data-s="x">Отмена</button>`, (k, close, m) => {
    if (k === 'x') return close();
    const e = fixEstimate({ id: uid(), client: m.querySelector('#npC').value.trim(), phone: telVal(m.querySelector('#npP')), address: m.querySelector('#npA').value.trim(), status: 'wait', created: Date.now() });
    folder = 'wait'; try { sessionStorage.setItem('pt.folder', folder); } catch (_) { }
    S.estimates.unshift(e); touchEst(e); close(); push({ t: 'est', id: e.id });
  });
}
function moreSheet(e) {
  sheet(`<h3>${esc(e.client || 'Проект без имени')}</h3>${FOLDERS.filter(([k]) => k !== (e.status || 'wait')).map(([k, t]) => `<button class="btn t" data-s="mv:${k}">Переместить в «${t}»</button>`).join('')}
  <button class="btn r" data-s="del">${I.del}Удалить проект</button><button class="btn t" data-s="x">Отмена</button>`, (k, close) => {
    close(); if (k.startsWith('mv:')) { e.status = k.slice(3); touchEst(e); render(); toast('Перенесено'); }
    if (k === 'del') confirmS('Удалить проект?', 'Проект удалится без возможности отменить.', 'Да', () => { S.estimates = S.estimates.filter(x => x.id !== e.id); saveLocal(); fpForget(e.rooms); if (top_()?.t === 'est') stack.pop(); render(); });
  });
}
function vEstimate(id) {
  const e = est(id); if (!e) return back();
  const st = FOLDERS.find(f => f[0] === (e.status || 'wait'))[1];
  hd.innerHTML = HB(e.client || 'Проект', themeBtn() + `<button class="stbtn" data-a="status">${esc(st.replace('Ожидают ответа', 'Ожидает').replace('Завершённые', 'Завершён'))} ▾</button>`);
  const area = e.rooms.reduce((a, r) => a + R.area(r), 0), per = e.rooms.reduce((a, r) => a + R.perimeter(r), 0), tot = Calc.total(e, PXC()), paid = (e.payments || []).reduce((a, p) => a + p.amount, 0);
  const nl = e.rooms.reduce((a, r) => a + (r.lights || []).length, 0);
  const HERO_P = `<div class="hero"><span class="hl">Итого по проекту</span><span class="hsum">${sumS(tot)}</span><div class="hst"><span>${I.door}${e.rooms.length} пом.</span><span>${I.ruler}${num(area)} м²</span>${nl ? `<span>${I.bulb}${nl} шт</span>` : `<span>P ${num(per)} м</span>`}</div></div>`;
  mn.innerHTML = HERO_P + (e.id === DEMO_ID ? `<div class="card col demo" style="gap:6px;background:#FFF3D6"><span class="b">Это пример проекта</span><span class="sm">Откройте комнаты: чертёж, софиты, трек, подшторник, 3D днём и ночью, смета и PDF для клиента. Так будут выглядеть ваши проекты.</span><button class="btn o" data-a="delDemo">Удалить пример</button></div>` : '') + `<div class="card icard"><div class="ihd"><span class="b">Клиент</span><span class="sm">Создан: ${dateTime(e.created)}</span></div>
  <div class="irow"><span class="ic">${I.person}</span><label class="fld f1">Имя клиента<input class="in" data-f="client" value="${esc(e.id === DEMO_ID ? trName(e.client) : e.client)}" autocomplete="off"></label></div>
  <div class="irow"><span class="ic">${I.phone}</span><label class="fld f1">Телефон${telField('data-f="phone"', e.phone)}</label></div>
  <div class="irow"><span class="ic">${I.pin}</span><label class="fld f1">Адрес объекта<input class="in" data-f="address" value="${esc(e.id === DEMO_ID ? trName(e.address) : e.address)}"></label></div></div>
  <h2>Помещения <span class="cnt">${e.rooms.length}</span></h2>` +
    (e.rooms.length ? e.rooms.map(r => {
      const lights = r.lights.length || Object.entries(r.quantities).filter(([k, v]) => v > 0 && PXC().some(x => x.id === k && x.category === 'LIGHT' && !x.perMeter)).reduce((a, [, v]) => a + v, 0);
      return `<div class="card pcard tap" data-room="${esc(r.id)}">${roomCanvas(r)}<div class="col f1"><span class="b">${esc(r.name)}</span><span class="sm">S = ${num(R.area(r))} м² · P = ${num(R.perimeter(r))} м</span>${lights ? `<span class="sm">Светильников: ${Math.floor(lights)} шт</span>` : ''}</div><span class="b">${sumS(Calc.roomTotal(r, PXC()))}</span></div>`;
    }).join('') : `<p class="sm" style="margin:0">Помещений пока нет. Нажмите «Добавить помещение» и начертите комнату.</p>`) +
    `<button class="btn o" data-a="addRoom">${I.plus}Добавить помещение</button>
  ${e.rooms.length ? `<div class="card tap aptcard" data-a="openApt"><canvas id="aptThumb" class="art"></canvas><div class="row"><span class="b f1">План квартиры</span><span class="sm">все комнаты вместе ›</span></div></div>` : ''}
  <div class="card col" style="gap:8px"><span class="b ttl">${I.cal}Монтаж</span><input class="in" type="datetime-local" data-mount value="${e.mountAt ? toLocalInput(e.mountAt) : ''}">${e.mountAt ? '' : '<span class="sm">Дата не назначена</span>'}</div>
  <div class="card col" style="gap:6px"><span class="b">Оплата клиента</span>
    ${(e.payments || []).length ? e.payments.map((p, i) => `<div class="ln"><span class="f1">${esc(p.note || 'Оплата')} <span class="sm">${dateTime(p.at)}</span></span>${sumS(p.amount)}<button class="more" data-delpay="${i}" aria-label="Удалить оплату">✕</button></div>`).join('') : '<span class="sm">Оплат пока нет</span>'}
    <div class="row"><span class="f1">${tot - paid >= 0 ? 'Остаток' : 'Переплата'}</span><b>${sumS(Math.abs(tot - paid))}</b></div>
    <button class="btn t" data-a="addPay">${paid ? 'Добавить оплату' : 'Внести аванс'}</button></div>
  ${projectShopCard(e)}
  ${e.rooms.length ? `<button class="btn o" data-a="pdfFirm">Замеры для фирмы (PDF)</button><button class="btn o" data-a="pdfClient">Проект для клиента (PDF)</button><span class="sm">Для фирмы — только размеры полотна, без клиента и цен. Для клиента — весь проект без цен.</span>` : ''}
  <button class="btn r" data-a="delEst">${I.del}Удалить проект</button>`;
}
const toLocalInput = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
function roomTypeSheet(e) {
  sheet(`<h3>Какое помещение?</h3><div class="chips">${ROOM_TYPES.map(t => `<button class="chip" data-s="t:${esc(t)}">${esc(t)}</button>`).join('')}</div>
  <label class="fld">Или своё название<input class="in" id="rtN"></label><button class="btn p" data-s="own">Добавить</button><button class="btn t" data-s="x">Отмена</button>`, (k, close, m) => {
    if (k === 'x') return close();
    let name = k.startsWith('t:') ? k.slice(2) : m.querySelector('#rtN').value.trim(); if (!name) return;
    name = roomNameAdd(e.rooms, name);
    const r = newRoom(name), f = c => PXC().find(x => x.category === c)?.id || null;
    r.canvasId = f('CANVAS'); r.profileId = f('PROFILE'); r.insertId = f('INSERT');
    e.rooms.push(r); touchEst(e); close(); stack.push({ t: 'room', eid: e.id, rid: r.id }); openPlan(e.id, r.id);
  });
}
function paySheet(e) {
  const rest = Math.max(0, Calc.total(e, PXC()) - (e.payments || []).reduce((a, p) => a + p.amount, 0));
  sheet(`<h3>Оплата</h3><label class="fld">Сумма, ${esc(S.settings.currency)}<input class="in money" id="pyA" inputmode="decimal"></label>${rest ? `<button class="chip" data-s="all">Весь остаток: ${esc(nf0.format(rest))}</button>` : ''}
  <label class="fld">Заметка<input class="in" id="pyN" placeholder="${(e.payments || []).length ? 'Оплата' : 'Аванс'}"></label><button class="btn p" data-s="ok">Сохранить</button><button class="btn t" data-s="x">Отмена</button>`, (k, close, m) => {
    if (k === 'all') { m.querySelector('#pyA').value = moneyTxt(Math.round(rest)); return; }
    if (k === 'x') return close();
    const v = parseNum(m.querySelector('#pyA').value); if (!v || v <= 0) return toast('Введите сумму');
    e.payments = (e.payments || []).concat([{ amount: v, at: Date.now(), note: m.querySelector('#pyN').value.trim() || ((e.payments || []).length ? 'Оплата' : 'Аванс') }]); touchEst(e); close(); render();
  });
}

// ---------- комната ----------
function vRoom(eid, rid) {
  const e = est(eid), r = e && e.rooms.find(x => x.id === rid); if (!r) return back();
  hd.innerHTML = HB(r.name, themeBtn() + `<button class="ib" data-a="copyRoom" aria-label="Копировать">${I.copy}</button><button class="ib red" data-a="delRoom" aria-label="Удалить">${I.del}</button>`);
  const cats = c => PXC().filter(x => x.category === c);
  const opt = (list, sel) => list.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(shortName(p.name))} — ${esc(money(p.price))}/${unitOf(p)}</option>`).join('');
  const hs = R.hasShape(r), profs = hs ? [...new Set(r.shape.map((_, i) => R.wallProfile(r, i)))] : [r.profileId];
  const extras = PXC().filter(p => (p.category === 'EXTRA' && !Lights.placeable(p) && p.id !== 'e_corner') || (p.category === 'LIGHT' && (p.offPlan || (p.perMeter && !Tracks.fromTracks(p)))) || (!hs && p.category === 'LIGHT'));
  const qty = x => { const q = r.quantities[x.id] || 0; return `<div class="row" style="padding:4px 0"><div class="col f1"><span>${esc(x.name)}</span><span class="sm">${esc(money(x.price))} за ${x.perMeter ? 'м' : unitOf(x)}${q > 0 ? ' · = ' + esc(money(x.price * q)) : ''}</span></div>
    ${x.perMeter ? `<input class="in qm" data-q="${esc(x.id)}" inputmode="decimal" placeholder="метров" value="${numTxt(q)}">` : `<div class="qty"><button class="qb" data-dq="${esc(x.id)}" data-d="-1" aria-label="Меньше">−</button><b>${Math.floor(q)}</b><button class="qb" data-dq="${esc(x.id)}" data-d="1" aria-label="Больше">+</button></div>`}</div>`; };
  const L = Calc.lines(r, PXC());
  const ri = e.rooms.indexOf(r), nlr = (r.lights || []).length;
  mn.innerHTML = `<div class="hero"><span class="hov">${esc(e.client || 'Проект')} · помещение ${ri + 1} из ${e.rooms.length}</span><span class="hl">Стоимость помещения</span><span class="hsum">${sumS(Calc.roomTotal(r, PXC()))}</span><div class="hst">${hs ? `<span>${I.ruler}S ${num(R.area(r))} м²</span><span>P ${num(R.perimeter(r))} м</span>` : ''}${nlr ? `<span>${I.bulb}${nlr} шт</span>` : ''}</div></div>
  <div class="roompic tap" data-a="openPlan">${roomCanvas(r)}${hs ? `<span class="sp">S = ${num(R.area(r))} м² · P = ${num(R.perimeter(r))} м</span>` : ''}</div>
  ${hs ? '<p class="sm" style="margin:0">Нажмите на чертёж, чтобы изменить стены, софиты, треки и подшторник.</p><button class="btn" data-a="open3d">Посмотреть в 3D</button>' : (r.manual || r.length ? `<p class="sm" style="margin:0">${r.shape.length || !(r.quantities && Object.keys(r.quantities).length) ? 'Комната ещё не начерчена. Нарисуйте стены и углы, затем впишите замеры.' : 'Эта комната посчитана в старой версии без чертежа. Цифры сохранены. Чтобы перейти на чертёж, нарисуйте комнату.'}</p><button class="btn p" data-a="openPlan">Нарисовать комнату</button>` : '')}
  <label class="fld">Название помещения<input class="in" data-rf="name" value="${esc(trName(r.name))}"></label>
  <label class="fld">Высота потолка, м<input class="in" id="roomH" inputmode="decimal" placeholder="2,70" value="${r.height ? numTxt(r.height) : ''}"><span class="sm" id="roomHh">По ней строится 3D. Пусто — 2,7 м. Можно в см: 270</span></label>
  <label class="fld">Полотно<span class="selwrap"><select data-sel="canvasId">${opt(cats('CANVAS'), r.canvasId)}</select></span></label>
  <label class="fld">Профиль<span class="selwrap"><select data-sel="profileId">${profs.length > 1 ? '<option value="" selected>Разные по стенам</option>' : ''}${opt(cats('PROFILE'), profs.length > 1 ? null : profs[0])}</select></span></label>
  <label class="fld">Вставка<span class="selwrap"><select data-sel="insertId"><option value="">Без вставки</option>${opt(cats('INSERT'), r.insertId)}</select></span></label>
  ${hs && r.insertId ? `<span class="sm">Считается по стенам с галтелью: ${num(Calc.insertMeters(r, PXC()))} м</span>` : ''}
  ${extras.length ? `<h2>Дополнительно</h2><div class="card">${extras.map(qty).join('')}</div>` : ''}
  <h2>Подробный расчёт</h2><div class="card">${L.length ? L.map(l => `<div class="ln"><span class="f1 sm">${esc(l.name)}<br>${num(l.qty)} ${l.unit} × ${esc(money(l.price))}</span>${sumS(l.sum)}</div>`).join('') : '<span class="sm">Пока пусто</span>'}</div>
  <label class="fld">Заметки к комнате<textarea class="in" data-rf="notes" placeholder="Трубы, люстра клиента…">${esc(r.notes || '')}</textarea></label>
  <div style="height:64px"></div>`;
  const bar = document.createElement('div'); bar.className = 'bar'; bar.innerHTML = `<span>Стоимость помещения</span><span class="big">${sumS(Calc.roomTotal(r, PXC()))}</span>`; document.body.appendChild(bar);
}

// ---------- 3D ----------
function v3D(eid, rid) {
  const e = est(eid), r = e && e.rooms.find(x => x.id === rid); if (!r || !R.hasShape(r)) return back();
  const cv = PXC().find(p => p.id === (V3.canvasId || r.canvasId));
  hd.innerHTML = HB(r.name + ' — 3D');
  mn.innerHTML = `<div class="v3host" id="v3host"></div>
  <div class="v3bar"><button class="chip ${V3.inside ? '' : 'on'}" data-a="v3in">${V3.inside ? 'Изнутри' : 'Снаружи'}</button><button class="chip ${V3.night ? 'on' : ''}" data-a="v3night">${V3.night ? I.moon + ' Ночь' : I.sun + ' День'}</button><button class="chip" data-a="v3canvas">${esc(cv ? shortName(cv.name) : 'Полотно')} ▾</button><button class="chip" data-a="v3q">${esc(Q3N[S.settings.q3d || 'auto'])} ▾</button></div>
  `;
  const go = () => {
    if (!window.open3D) return setTimeout(go, 50);
    // в прошлый раз страница закрылась сама, пока строилась комната (телефону не хватило памяти) — открываем «Лёгкий»; вернуть качество можно той же кнопкой
    if (window.died3D && window.died3D()) { S.settings.q3d = 'lite'; saveLocal(); const q = document.querySelector('[data-a="v3q"]'); if (q) q.textContent = Q3N.lite + ' ▾'; toast('3D в прошлый раз закрылся сам, поэтому включено качество «Лёгкий».', 6000); }
    try { Promise.resolve(window.open3D(document.getElementById('v3host'), r, PXC(), { guard: true, lang: curLang(), inside: V3.inside, night: V3.night, canvasId: V3.canvasId, models: S.settings.itemModels || {}, level: S.settings.q3d || 'auto', lang: S.settings.lang === 'kk' ? 'kk' : 'ru', onFurn: f => { r.furn = f; touchEst(e); saveLocal(); }, onLook: lk => { r.floor = lk.floor; r.wallColor = lk.wallColor; touchEst(e); saveLocal(); }, onSwitch: sw => { r.switches = sw; touchEst(e); saveLocal(); }, onPlan: () => openPlan(e.id, r.id, 6), onNight: () => { V3.night = !V3.night; render(); }, onInside: () => { V3.inside = true; render(); } }, id => { if (id) fxCard(id); })).catch(err => { console.error(err); const h = document.getElementById('v3host'); if (h) h.classList.remove('walk'), h.innerHTML = '<p class="sm" style="padding:20px">3D-вид не открылся на этом телефоне. Попробуйте качество «Лёгкий».</p>'; }); } catch (err) { console.error(err); document.getElementById('v3host').innerHTML = '<p class="sm" style="padding:20px">3D-вид не открылся на этом телефоне.</p>'; } };
  requestAnimationFrame(go);
}

// качество 3D и фото-рендер (как в Android)
const Q3N = { auto: 'Качество: авто', max: 'Максимум', good: 'Хорошо', lite: 'Лёгкий' };
function q3Sheet() {
  const cur = S.settings.q3d || 'auto', now = window.level3D ? window.level3D() : null;
  sheet(`<h3>Качество 3D</h3>${[['auto', 'Авто' + (now ? ' (сейчас: ' + Q3N[now] + ')' : ''), 'Приложение само выбирает по телефону'], ['max', 'Максимум', 'Как настоящая комната: мягкий свет, отражения, свечение ламп'], ['good', 'Хорошо', 'Тот же свет и мебель, отражения проще'], ['lite', 'Лёгкий', 'Для слабых телефонов: тот же свет и мебель, работает быстрее всего']].map(([k, t, d]) => `<div class="ch ${cur === k ? 'on' : ''}" data-s="${k}"><span class="rad"></span><span class="col"><span>${esc(t)}</span><span class="sm">${esc(d)}</span></span></div>`).join('')}`, (k, close) => { S.settings.q3d = k; saveLocal(); close(); render(); });
}
let photoAbort = null;
async function photoRender() {
  if (!window.photo3D) return;
  const host = document.getElementById('v3host'); if (!host) return;
  const ov = document.createElement('div'); ov.className = 'v3busy'; ov.innerHTML = `<div class="b">Фото-рендер…</div><div class="v3prog"><i style="width:0%"></i></div><div class="sm v3pt">Готовлю сцену</div><button class="btn t" data-x="1">Отмена</button>`; host.appendChild(ov);
  photoAbort = new AbortController(); ov.querySelector('[data-x]').onclick = () => photoAbort.abort();
  try {
    const res = await window.photo3D({ samples: 300, maxMs: 75000, signal: photoAbort.signal, onProgress: (k, n) => { const i = ov.querySelector('i'); if (i) i.style.width = Math.round(k * 100) + '%'; const t = ov.querySelector('.v3pt'); if (t) t.textContent = n ? 'Готово ' + Math.round(k * 100) + '% · не закрывайте экран' : 'Готовлю сцену'; } });
    ov.remove(); if (!res) return;
    const blob = await (await fetch(res.url)).blob(), name = 'potolok-3d-' + new Date().toISOString().slice(0, 10) + '.jpg', file = new File([blob], name, { type: 'image/jpeg' });
    const m = sheet(`<h3>Фото-рендер готов</h3><img src="${res.url}" style="width:100%;border-radius:12px"><button class="btn p" data-s="share">Отправить клиенту</button><button class="btn o" data-s="save">Сохранить</button><button class="btn t" data-s="close">Закрыть</button>`, async (k, close) => {
      if (k === 'close') return close();
      try {
        if (k === 'share' && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Потолок — 3D' });
        else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
      } catch (e) { if (e.name !== 'AbortError') toast('Не удалось сохранить картинку'); }
    });
  } catch (e) { console.error(e); ov.remove(); toast('Фото-рендер не получился на этом телефоне'); }
  finally { photoAbort = null; }
}
// карточка светильника в 3D: фото, название, размеры, какая модель (как FixtureCard в Android 3.29)
function fxCard(id) {
  const p = PXC().find(x => x.id === id); if (!p) return;
  if (p.look === 'VENT' || typeof Fx3D === 'undefined') return toast(p.name);
  const st = S.settings, ov = (st.itemModels || {})[id], ch = Fx3D.isChandelier(p), cur = Fx3D.info(Fx3D.pick(p, ov)), ph = (st.itemPhotos || {})[id], f = Fx3D.facts(p);
  sheet(`<div class="fxrow"><div class="fxph">${ph ? `<img data-ph="${ph}" data-view="1" alt="">` : `<span data-s="photo">＋</span>`}</div><div style="flex:1;min-width:0"><b class="fxname">${esc(p.name)}</b>${f ? `<div class="sm fxfacts">${esc(f)}</div>` : ''}</div></div>
    <div class="sm" style="margin:4px 0 2px">Модель в 3D: <b class="fxcur">${esc(cur ? cur.ru : '')}</b></div>
    <div class="fxlist"><button class="chip ${!ov ? 'on' : ''}" data-s="m:">Авто (по названию)</button>${Fx3D.models.filter(m => m.chandelier === ch).map(m => `<button class="chip ${ov === m.key ? 'on' : ''}" data-s="m:${m.key}">${esc(m.ru)}</button>`).join('')}</div>
    <button class="btn t" data-s="photo">${ph ? '↺ Другое фото' : '＋ Добавить фото'}</button>${p.link ? `<a class="btn t" href="${esc(p.link)}" target="_blank" rel="noopener">🔗 Открыть на сайте магазина</a>` : ''}<button class="btn t" data-s="x">Закрыть</button>`,
  (k, close) => {
    if (k === 'x') return close();
    if (k.startsWith('m:')) { const key = k.slice(2); st.itemModels = { ...(st.itemModels || {}) }; if (key) st.itemModels[id] = key; else delete st.itemModels[id]; saveLocal(); close(); render(); return; }
    if (k === 'photo') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => { const fl = inp.files && inp.files[0]; if (!fl) return; try { const b = await shrinkPhoto(fl), pid = 'it' + uid(); await PhotoDB.put(pid, b); const old = (st.itemPhotos || {})[id]; st.itemPhotos = { ...(st.itemPhotos || {}), [id]: pid }; saveLocal(); if (old) PhotoDB.del(old); close(); fxCard(id); } catch (e) { toast('Фото не загрузилось'); } };
      inp.click();
    }
  });
  fillPhotos();
}

// ---------- примеры ----------
// ---------- цены ----------
let priceQ = '';
function vPrices() {
  hd.innerHTML = HB('Мои цены', `<button class="ib" data-a="resetPr" aria-label="Сбросить цены">${I.reset}</button>`);
  const q = priceQ.trim().toLowerCase();
  mn.innerHTML = `<input class="in" id="pq" placeholder="Поиск по прайсу" value="${esc(priceQ)}" autocomplete="off">
  <p class="sm" style="margin:0 2px">Нажмите на позицию, чтобы изменить название или цену. Цены сразу применяются ко всем расчётам.</p>` +
    CATS.map(c => { const list = S.prices.filter(x => x.category === c && (!q || (x.name + '\n' + trName(x.name)).toLowerCase().includes(q))); if (q && !list.length) return '';
      return `<div class="row"><h2 class="f1">${CAT[c].title}</h2><button class="ib" data-addp="${c}" aria-label="Добавить">${I.plus}</button></div><div class="card">` +
        list.map(x => `<div class="ln tap" data-pe="${esc(x.id)}" style="align-items:center;min-height:44px">${c === 'CANVAS' ? `<span class="dot" style="background:${esc(x.color)}"></span>` : ''}<span class="f1">${esc(x.name)}</span><span class="b nw">${esc(money(x.price))} / ${esc(unitOf(x))}</span></div>`).join('') + '</div>';
    }).join('') + (q ? '' : '<h2>Магазины</h2>' + shopsCard());
}
const LOOKS_CANVAS = [['MATTE', 'Матовое'], ['GLOSS', 'Глянец'], ['SATIN', 'Сатин'], ['FABRIC', 'Ткань'], ['COLOR', 'Цветное']];
const LOOKS_PROFILE = [['STANDARD', 'Галтель'], ['BAGUETTE_INSERT', 'Багет + вставка'], ['SHADOW', 'Теневой'], ['FLOATING', 'Парящий']];
const LOOKS_LIGHT = [['SPOT', 'Софит'], ['SPOT_DOUBLE', 'Двойной'], ['SPOT_SQUARE', 'Квадрат'], ['BH10', 'BH10'], ['CHANDELIER', 'Люстра'], ['LIGHT_LINE', 'Линия'], ['TRACK', 'Трек'], ['TRACK_SURFACE', 'Накладной трек'], ['CUP', 'Стаканчик'], ['LINEAR', 'Линейный']];
const COLORS = ['#f4f4f1', '#ffffff', '#f7f3ec', '#f0ece3', '#e9dcc6', '#d8c3a5', '#9fb8c9', '#b9d3c2', '#e7c3c3', '#c9c1df', '#7a8a99', '#1e1f22'];
function priceSheet(item, isNew) {
  let x = { ...item };
  const body = () => {
    const lc = (opts, sel) => `<div class="chips">${opts.map(([k, t]) => `<button class="chip ${sel === k ? 'on' : ''}" data-s="look:${k}">${t}</button>`).join('')}</div>`;
    return `<h3>${isNew ? 'Новый пункт' : 'Изменить позицию'}</h3>
    <label class="fld">Раздел<span class="selwrap"><select id="pc">${CATS.map(c => `<option value="${c}" ${c === x.category ? 'selected' : ''}>${CAT[c].title}</option>`).join('')}</select></span></label>
    <label class="fld">Название<input class="in" id="pn" value="${esc(trName(x.name))}"></label>
    <div class="g2"><label class="fld">Цена, ${esc(S.settings.currency)}<input class="in money" id="pp" inputmode="decimal" value="${moneyTxt(x.price)}"></label><label class="fld">Ед.<input class="in" id="pu" value="${esc(tr(x.unitName || unitOf(x)))}"></label></div>
    ${x.category === 'LIGHT' || x.category === 'EXTRA' ? `<label class="chk"><input type="checkbox" id="pm" ${x.perMeter ? 'checked' : ''}>Считать за метр (а не за штуку)</label>
      <span class="sm">Как ставить на чертёж</span><div class="chips"><button class="chip ${!x.offPlan && (x.category === 'LIGHT' ? !Tracks.fromTracks(x) && !x.perMeter : x.look === 'POINT' || x.look === 'VENT') ? 'on' : ''}" data-s="put:point">Точкой</button><button class="chip ${!x.offPlan && x.category === 'LIGHT' && Tracks.isTrack(x) ? 'on' : ''}" data-s="put:line">Линией</button><button class="chip ${x.offPlan || (x.category === 'EXTRA' && x.look !== 'POINT' && x.look !== 'VENT') ? 'on' : ''}" data-s="put:off">Не на чертёж</button></div>` : ''}
    ${x.category === 'CANVAS' ? `<span class="sm">Цвет на картинке</span><div class="chips">${COLORS.map(c => `<button class="sw ${c === x.color ? 'on' : ''}" style="background:${c}" data-s="col:${c}" aria-label="Цвет"></button>`).join('')}</div><span class="sm">Фактура</span>${lc(LOOKS_CANVAS, x.look)}` : ''}
    ${x.category === 'PROFILE' ? `<span class="sm">Как выглядит</span>${lc(LOOKS_PROFILE, x.look)}` : ''}
    ${x.category === 'LIGHT' ? `<span class="sm">Как рисовать на чертеже</span>${lc(LOOKS_LIGHT, x.look)}` : ''}
    <button class="btn p" data-s="save">Сохранить</button>${isNew ? '' : '<button class="btn r" data-s="del">Удалить позицию</button>'}<button class="btn t" data-s="x">Отмена</button>`;
  };
  const grab = m => { const u0 = unitOf({ ...x, unitName: '' }); { const v = m.querySelector('#pn').value; if (v !== trName(x.name)) x.name = v; } /* не меняли — остаётся исходное название, а не перевод */ x.price = parseNum(m.querySelector('#pp').value) || 0; const pm = m.querySelector('#pm'); if (pm) x.perMeter = pm.checked; const u = unitBack(m.querySelector('#pu').value.trim()); x.unitName = u && u !== u0 && u !== unitOf({ ...x, unitName: '' }) ? u : ''; };
  const m = sheet(body(), (k, close, m) => {
    grab(m);
    if (k.startsWith('look:')) { const was = Tracks.isTrack(x); x.look = k.slice(5); if (Tracks.isTrack(x)) x.perMeter = true; else if (was) x.perMeter = false; m.firstChild.innerHTML = body(); }
    else if (k.startsWith('col:')) { x.color = k.slice(4); m.firstChild.innerHTML = body(); }
    else if (k.startsWith('put:')) { const v = k.slice(4); x.offPlan = v === 'off'; if (v === 'point') { x.perMeter = false; if (x.category === 'EXTRA') x.look = 'POINT'; else if (Tracks.fromTracks(x)) x.look = 'SPOT'; } if (v === 'line') { x.category = 'LIGHT'; x.look = 'LIGHT_LINE'; x.perMeter = true; } if (v === 'off' && x.category === 'EXTRA' && x.look === 'POINT') x.look = 'NONE'; m.firstChild.innerHTML = body(); }
    else if (k === 'x') close();
    else if (k === 'save') { x.name = x.name.trim(); if (!x.name) return toast('Введите название'); const i = S.prices.findIndex(y => y.id === x.id); if (i >= 0) S.prices[i] = x; else S.prices.push(x); touchConf(); close(); render(); }
    else if (k === 'del') { close(); confirmS(`Удалить «${x.name}»?`, 'Позиция пропадёт из прайса и из расчётов, где она была выбрана.', 'Да', () => { S.prices = S.prices.filter(y => y.id !== x.id); touchConf(); render(); }); }
  });
  m.addEventListener('change', ev => { if (ev.target.id === 'pc') { grab(m); x.category = ev.target.value; x.look = { CANVAS: 'MATTE', PROFILE: 'STANDARD', LIGHT: 'SPOT' }[x.category] || 'NONE'; m.firstChild.innerHTML = body(); } });
  if (isNew) setTimeout(() => m.querySelector('#pn')?.focus(), 50);
}

// ---------- настройки ----------
function vSettings() {
  const s = S.settings; hd.innerHTML = HB('Настройки');
  const th = s.theme || 'light';
  mn.innerHTML = `<div class="card col" style="gap:8px"><span class="b">Оформление</span><div class="v3bar"><button class="chip ${th === 'light' ? 'on' : ''}" data-a="themeL">${I.sun} Светлое</button><button class="chip ${th === 'dark' ? 'on' : ''}" data-a="themeD">${I.moon} Тёмное</button><button class="chip ${th === 'auto' ? 'on' : ''}" data-a="themeA">Как в телефоне</button></div><span class="sm">«Как в телефоне» — само включает тёмное, когда телефон переходит в ночной режим. Кнопка с луной или солнцем в шапке тоже переключает.</span></div>
  <div class="card col" style="gap:8px"><span class="b">Язык</span>${langRow()}<span class="b">Страна</span>${countryRow()}<span class="sm">От страны зависят формат телефона и валюта. Язык выбирается отдельно.</span></div>
  <div class="card col" style="gap:10px"><span class="b">Данные для сметы</span>
  <label class="fld">Название компании / мастер<input class="in" data-set="company" value="${esc(s.company)}"></label>
  <label class="fld">Ваш телефон${telField('data-set="companyPhone"', s.companyPhone)}</label>
  <label class="fld">Валюта<input class="in" data-set="currency" value="${esc(s.currency)}"></label></div>
  <div class="card col" style="gap:8px"><span class="b">Сохранить всё в файл</span><span class="sm">Все проекты, цены, магазины, настройки и фото своих примеров хранятся только на этом телефоне. Сохраните их в один файл и отправьте себе в WhatsApp, Telegram, на почту или в «Файлы». Если телефон потеряется или Safari очистится, всё можно будет загрузить из этого файла на этом или другом телефоне.</span>
  ${s.lastBackup ? `<span class="sm">Последняя копия: ${dateTime(s.lastBackup)}</span>` : ''}
  <button class="btn t" data-a="backup">${I.share}Сохранить всё в файл</button><label class="btn o" style="cursor:pointer">Загрузить из файла<input type="file" id="restoreFile" accept=".json,application/json" hidden></label></div>
  <div class="card col" style="gap:8px"><span class="b">Суммы</span><label class="chk"><input type="checkbox" data-a="toggleSums" ${s.hideSums ? 'checked' : ''}>Скрыть суммы звёздочками</label><span class="sm">Удобно, когда клиент смотрит в телефон. Нажатие на любую сумму тоже прячет и показывает их.</span></div>
  ${secSettingsHtml()}
  <div class="card col" style="gap:8px"><span class="b">Лицензия</span>${licText()}<button class="btn t" data-a="enterCode">Ввести код</button></div>
  <p class="sm" style="text-align:center">Потолок для iPhone · версия ${APP_VERSION}</p>`;
}
// фото из IndexedDB (свои примеры, фото светильников) — внутри файла копии, base64
const blobToData = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
// 3.32: функция «Потолок на фото клиента» убрана (просьба Босса). Уже сделанные фото (r.fp) остаются в проекте и в копии;
// при удалении проекта или комнаты их файл тоже удаляется, если больше нигде не нужен.
const fpUsed = id => S.estimates.some(x => x.rooms.some(q => q.fp && q.fp.ph === id));
const fpForget = rooms => (rooms || []).forEach(r => { const id = r.fp && r.fp.ph; if (id && !fpUsed(id)) PhotoDB.del(id).catch(() => { }); });
const photoIds = d => [...new Set([...(d.myExamples || []).flatMap(m => m.photos || []), ...Object.values((d.settings || {}).itemPhotos || {}), ...(d.estimates || []).flatMap(e => (e.rooms || []).map(r => r.fp && r.fp.ph).filter(Boolean))])];
async function doBackup() {
  toast('Готовлю файл…');
  const photos = {};
  for (const id of photoIds(S)) { try { const b = await PhotoDB.get(id); if (b) photos[id] = await blobToData(b); } catch (e) { } }
  const name = 'potolok-' + new Date().toISOString().slice(0, 10) + '.json', blob = new Blob([JSON.stringify({ potolok: 3, ...S, photos })], { type: 'application/json' }), file = new File([blob], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: tr('Копия «Потолок»') });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
    S.settings.lastBackup = Date.now(); saveLocal(); render();
  } catch (e) { if (e.name !== 'AbortError') toast('Не удалось сохранить файл'); }
}
async function putPhotos(d, ids) { let n = 0; for (const id of ids) { const u = (d.photos || {})[id]; if (!u) continue; try { await PhotoDB.put(id, await (await fetch(u)).blob()); n++; } catch (e) { } } return n; }
// 3.33: копия из Android — цвета там числами, фото отдельным списком без типа
function fromAndroid(d) {
  if (!d || !Array.isArray(d.estimates) || d.potolok || !('photoData' in d)) return d;
  const col = p => typeof p.color === 'number' ? { ...p, color: '#' + (p.color & 0xFFFFFF).toString(16).padStart(6, '0') } : p;
  const photos = {}; Object.entries(d.photoData || {}).forEach(([k, v]) => { photos[k] = 'data:image/jpeg;base64,' + v; });
  const { photoData, ...rest } = d;
  return { ...rest, prices: (d.prices || []).map(col), estimates: d.estimates.map(e => ({ ...e, shopItems: (e.shopItems || []).map(col) })), photos };
}
function restoreFrom(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const d = fromAndroid(JSON.parse(fr.result)); if (!Array.isArray(d.estimates)) throw 0;
      const np = Object.keys(d.photos || {}).length;
      sheet(`<h3>Загрузить из файла?</h3><p class="sm" style="margin:0">В файле проектов: ${d.estimates.length}${(d.shops || []).length ? `, магазинов: ${d.shops.length}` : ''}${np ? `, фото: ${np}` : ''}.</p><p class="sm" style="margin:0">«Заменить всё» — в телефоне будет ровно то, что в файле: проекты, цены, магазины, настройки, свои примеры. «Добавить к моим» — ваши данные останутся, из файла добавится то, чего у вас нет.</p><button class="btn p" data-s="rep">Заменить всё</button><button class="btn t" data-s="add">Добавить к моим</button><button class="btn t" data-s="x">Отмена</button>`, async (k, close) => {
        close(); if (k === 'x') return;
        const ests = d.estimates.map(fixEstimate), ds = d.settings || {};
        if (k === 'rep') {
          const old = photoIds(S);
          S.prices = mergePrices(d.prices || S.prices); S.settings = { ...S.settings, ...ds, lang: S.settings.lang, lastBackup: S.settings.lastBackup }; S.estimates = ests;
          S.shops = d.shops || []; S.myExamples = d.myExamples || [];
          await putPhotos(d, photoIds(d));
          const keep = new Set(photoIds(S)); old.filter(id => !keep.has(id)).forEach(id => PhotoDB.del(id));
        } else {
          const have = new Set(S.estimates.map(e => e.id)), addE = ests.filter(e => !have.has(e.id)); S.estimates = S.estimates.concat(addE);
          const hs = new Set((S.shops || []).map(x => x.id)); S.shops = (S.shops || []).concat((d.shops || []).filter(x => !hs.has(x.id)));
          const hm = new Set((S.myExamples || []).map(x => x.id)), addEx = (d.myExamples || []).filter(x => !hm.has(x.id)); S.myExamples = (S.myExamples || []).concat(addEx);
          const st = S.settings, addPh = {}; Object.entries(ds.itemPhotos || {}).forEach(([i, p]) => { if (!(st.itemPhotos || {})[i]) addPh[i] = p; });
          st.itemPhotos = { ...(st.itemPhotos || {}), ...addPh }; st.itemModels = { ...(ds.itemModels || {}), ...(st.itemModels || {}) };
          await putPhotos(d, [...addEx.flatMap(m => m.photos || []), ...Object.values(addPh), ...photoIds({ estimates: addE })]);
        }
        PhotoDB.urls.clear(); saveLocal(); render(); toast('Загружено из файла');
      });
    } catch (_) { toast('Это не похоже на файл «Потолок»'); }
  };
  fr.readAsText(file);
}

// ---------- окна ----------
function sheet(html, onClick) {
  const m = document.createElement('div'); m.className = 'mask'; m.innerHTML = `<div class="sheet">${html}</div>`; document.body.appendChild(m);
  const close = () => m.remove();
  m.addEventListener('click', ev => { if (ev.target === m) return close(); const b = ev.target.closest('[data-s]'); if (b) onClick(b.dataset.s, close, m, b); });
  return m;
}
function confirmS(title, text, yes, fn) { sheet(`<h3>${esc(title)}</h3>${text ? `<p class="sm" style="margin:0">${esc(text)}</p>` : ''}<button class="btn p" data-s="y" style="background:var(--red)">${esc(yes)}</button><button class="btn t" data-s="n">${yes === 'Да' ? 'Нет' : 'Отмена'}</button>`, (k, close) => { close(); if (k === 'y') fn(); }); }
function toast(t, ms = 2000) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), ms); }

// ---------- события ----------
document.addEventListener('click', ev => {
  const t = ev.target; if (t.closest('.mask') || t.closest('.lock')) return; let el;
  if (top_()?.t === 'plan' && !t.closest('header')) return;
  if ((el = t.closest('[data-tab]'))) { tab = el.dataset.tab; stack = []; PE = null; try { sessionStorage.setItem('pt.tab', tab); } catch (e) { } render(); scrollTo(0, 0); return; }
  if ((el = t.closest('[data-folder]'))) { folder = el.dataset.folder; try { sessionStorage.setItem('pt.folder', folder); } catch (e) { } return render(); }
  if ((el = t.closest('[data-more]'))) { ev.stopPropagation(); return moreSheet(est(el.dataset.more)); }
  if ((el = t.closest('[data-a=toggleSums]'))) { S.settings.hideSums = !S.settings.hideSums; saveLocal(); const y = scrollY; render(); scrollTo(0, y); return; }
  if ((el = t.closest('[data-open]'))) return push({ t: 'est', id: el.dataset.open });
  if ((el = t.closest('[data-room]'))) return push({ t: 'room', eid: top_().id, rid: el.dataset.room });
  if ((el = t.closest('[data-ex]'))) return push({ t: 'ex', i: +el.dataset.ex });
  if ((el = t.closest('[data-shopid]'))) return shopSheet(el.dataset.shopid);
  if ((el = t.closest('[data-pe]'))) return priceSheet(S.prices.find(x => x.id === el.dataset.pe), false);
  if ((el = t.closest('[data-addp]'))) { const c = el.dataset.addp; return priceSheet({ id: uid(), category: c, name: '', price: 0, look: { CANVAS: 'MATTE', PROFILE: 'STANDARD', LIGHT: 'SPOT' }[c] || 'NONE', color: '#f4f4f1', perMeter: false, unitName: '', offPlan: false }, true); }
  const s = top_(), e = s && (s.eid ? est(s.eid) : s.id ? est(s.id) : null), r = e && s.rid ? e.rooms.find(x => x.id === s.rid) : null;
  if ((el = t.closest('[data-delpay]'))) { const i = +el.dataset.delpay; return confirmS('Удалить оплату?', '', 'Да', () => { e.payments.splice(i, 1); touchEst(e); render(); }); }
  if ((el = t.closest('[data-dq]'))) { const id = el.dataset.dq; r.quantities[id] = Math.max(0, (r.quantities[id] || 0) + (+el.dataset.d)); touchEst(e); const y = scrollY; render(); scrollTo(0, y); return; }
  if (!(el = t.closest('[data-a]'))) return; const a = el.dataset.a;
  if (a === 'back') { if (top_()?.t === 'plan') peLeave(); else back(); }
  else if (a === 'settings') push({ t: 'settings' });
  else if (a === 'newEst') newProjectSheet();
  else if (a === 'status') sheet(`<h3>Папка проекта</h3>${FOLDERS.map(([k, tt]) => `<div class="ch ${(e.status || 'wait') === k ? 'on' : ''}" data-s="${k}"><span class="rad"></span>${tt}</div>`).join('')}`, (k, close) => { e.status = k; folder = k; touchEst(e); close(); render(); });
  else if (a === 'delEst') confirmS('Удалить проект?', 'Проект удалится без возможности отменить.', 'Да', () => { S.estimates = S.estimates.filter(x => x.id !== e.id); saveLocal(); fpForget(e.rooms); back(); });
  else if (a === 'addRoom') roomTypeSheet(e);
  else if (a === 'addPay') paySheet(e);
  else if (a === 'delDemo') { S.estimates = S.estimates.filter(x => x.id !== DEMO_ID); saveLocal(); back(); }
  else if (a === 'openPlan') openPlan(e.id, r.id);
  else if (a === 'openApt') openApartment(e.id);
  else if (['goods', 'goodsP', 'shopSel', 'shopCmp', 'shopOrder'].includes(a)) shopAction(a, e);
  else if (a.startsWith('ex')) exAction(a, el);
  else if (a === 'theme') { S.settings.theme = isDark() ? 'light' : 'dark'; saveLocal(); render(); }
  else if (a === 'themeL' || a === 'themeD' || a === 'themeA') { S.settings.theme = { themeL: 'light', themeD: 'dark', themeA: 'auto' }[a]; saveLocal(); render(); }
  else if (a === 'lang') langSheet(askCountry);
  else if (a === 'country') countrySheet(homeC().code, {}, c => setCountry(c, false));
  else if (a.startsWith('sec')) secAction(a, el);
  else if (a === 'pdfFirm') sharePdf(e, false);
  else if (a === 'pdfClient') sharePdf(e, true);
  else if (a.startsWith('apt')) aptAction(a);
  else if (a === 'open3d') { V3.canvasId = null; push({ t: '3d', eid: e.id, rid: r.id }); }
  else if (a === 'v3in') { V3.inside = !V3.inside; render(); }
  else if (a === 'v3night') { V3.night = !V3.night; render(); }
  else if (a === 'v3q') q3Sheet();
  else if (a === 'v3photo') photoRender();
  else if (a === 'v3canvas') sheet(`<h3>Полотно для просмотра</h3>${PXC().filter(p => p.category === 'CANVAS').map(p => `<div class="ch ${(V3.canvasId || r.canvasId) === p.id ? 'on' : ''}" data-s="${esc(p.id)}"><span class="rad"></span>${esc(shortName(p.name))}</div>`).join('')}<p class="sm">Меняется только картинка, расчёт комнаты остаётся прежним.</p>`, (k, close) => { V3.canvasId = k; close(); render(); });
  else if (a === 'copyRoom') { const c = JSON.parse(JSON.stringify(r)); c.id = uid(); c.name = r.name + ' (копия)'; c.planPlaced = false; c.planX = 0; c.planY = 0; e.rooms.push(c); touchEst(e); back(); }
  else if (a === 'delRoom') confirmS('Удалить помещение?', '', 'Да', () => { e.rooms = e.rooms.filter(x => x.id !== r.id); touchEst(e); fpForget([r]); back(); });
  else if (a === 'resetPr') confirmS('Вернуть цены по умолчанию?', 'Все ваши изменения в прайсе будут заменены стандартными ценами. Проекты останутся.', 'Сбросить', () => { S.prices = DEFAULT_PRICES.map(x => ({ ...x })); touchConf(); render(); });
  else if (a === 'backup') doBackup();
  else if (a === 'enterCode') codeSheet();
});
document.addEventListener('input', ev => {
  const t = ev.target, s = top_(); if (t.closest('.mask')) return;
  if (t.id === 'pq') { priceQ = t.value; const pos = t.selectionStart; vPrices(); const n = document.getElementById('pq'); n.focus(); n.setSelectionRange(pos, pos); return; }
  if (!s) return;
  if (s.t === 'est') { const e = est(s.id); if (t.dataset.f) { e[t.dataset.f] = t.dataset.f === 'phone' ? telVal(t) : t.value; touchEst(e); } }
  else if (s.t === 'room') {
    const e = est(s.eid), r = e.rooms.find(x => x.id === s.rid);
    if (t.dataset.rf) { r[t.dataset.rf] = t.value; if (t.dataset.rf === 'name') hd.querySelector('h1').textContent = t.value; touchEst(e); }
    else if (t.id === 'roomH') {
      // высота потолка: пока печатают «27…» (сантиметры) — ошибку не показываем
      const v = ceilParse(t.value), bad = t.value.trim() && v == null && !/^\d{1,2}$/.test(t.value.trim()); r.height = v; touchEst(e);
      const h = document.getElementById('roomHh'); h.textContent = tr(bad ? 'Впишите от 1,8 до 6 м (или 180–600 см)' : 'По ней строится 3D. Пусто — 2,7 м. Можно в см: 270'); h.style.color = bad ? '#c62828' : '';
    }
    else if (t.dataset.q) { r.quantities[t.dataset.q] = Math.max(0, parseNum(t.value) || 0); touchEst(e); document.querySelector('.bar .big').innerHTML = sumS(Calc.roomTotal(r, PXC())); }
  } else if (s.t === 'settings' && t.dataset.set) { S.settings[t.dataset.set] = (t.dataset.set === 'companyPhone' ? telVal(t) : t.value.trim()) || (t.dataset.set === 'currency' ? curOf(homeC(), curLang()) : ''); saveLocal(); }
});
document.addEventListener('change', ev => {
  const t = ev.target, s = top_(); if (t.closest('.mask')) return;
  if (t.id === 'restoreFile' && t.files[0]) return restoreFrom(t.files[0]);
  if (t.dataset.mount !== undefined && s?.t === 'est') { const e = est(s.id); e.mountAt = t.value ? new Date(t.value).getTime() : null; touchEst(e); return; }
  if (s?.t === 'room' && t.dataset.sel) {
    const e = est(s.eid), r = e.rooms.find(x => x.id === s.rid), k = t.dataset.sel, v = t.value || null;
    if (k === 'profileId') { if (!v) return; r.profileId = v; if (R.hasShape(r)) r.wallProfiles = r.shape.map(() => v); const pf = PXC().find(x => x.id === v); if (pf && pf.look !== 'STANDARD' && !R.hasShape(r)) r.insertId = null; }
    else r[k] = v;
    touchEst(e); const y = scrollY; render(); scrollTo(0, y);
  }
  if (s?.t === 'room' && t.dataset.q) render();
});
document.addEventListener('focusin', ev => { const t = ev.target; if (t.matches && t.matches('input[inputmode=decimal]')) setTimeout(() => { try { t.select(); } catch (_) { } }, 30); });
