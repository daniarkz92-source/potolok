'use strict';
// ---------- примеры: встроенные + свои с фото (перенос Gallery.kt 3.25) ----------
// Фото хранятся в IndexedDB (в localStorage не помещаются), описания — в S.myExamples.
const PhotoDB = {
  db: null, urls: new Map(),
  open() { return this.db || (this.db = new Promise((ok, no) => { const r = indexedDB.open('potolok-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async tx(mode, fn) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction('p', mode), st = t.objectStore('p'), r = fn(st); t.oncomplete = () => ok(r && r.result); t.onerror = () => no(t.error); }); },
  put(id, blob) { return this.tx('readwrite', st => st.put(blob, id)); },
  get(id) { return this.tx('readonly', st => st.get(id)); },
  del(id) { this.urls.delete(id); return this.tx('readwrite', st => st.delete(id)); },
  async url(id) { if (this.urls.has(id)) return this.urls.get(id); const b = await this.get(id); if (!b) return ''; const u = URL.createObjectURL(b); this.urls.set(id, u); return u; },
};
async function shrinkPhoto(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise(ok => c.toBlob(b => ok(b || file), 'image/jpeg', 0.82));
}
function fillPhotos() { document.querySelectorAll('img[data-ph]').forEach(async im => { im.src = await PhotoDB.url(im.dataset.ph); }); }
const myEx = () => (S.myExamples = S.myExamples || []);
const hiddenEx = () => (S.settings.hiddenExamples = S.settings.hiddenExamples || []);
const phImg = (id, cls, extra) => id.startsWith('img/') ? `<img class="${cls}" src="${id}" alt="" ${extra || ''}>` : `<img class="${cls}" data-ph="${esc(id)}" alt="" ${extra || ''}>`;

function vExamples() {
  hd.innerHTML = HB('Примеры потолков');
  const card = (attr, ph, title, mine) => `<div class="card tap" ${attr}>${ph ? phImg(ph, 'photo exthumb') : '<div class="exthumb noph">нет фото</div>'}<div><div class="b" style="line-height:1.25">${esc(title || 'Без названия')}</div>${mine ? '<div class="sm" style="color:var(--pri);font-weight:700">Мой пример</div>' : ''}</div></div>`;
  const own = myEx().filter(x => !x.builtIn).slice().reverse().map(x => card(`data-myex="${esc(x.id)}"`, x.photos[0], x.title, true));
  const built = EXAMPLES.map((x, i) => { const c = myEx().find(m => m.builtIn === x.key); if (c) return card(`data-myex="${esc(c.id)}"`, c.photos[0], c.title); if (hiddenEx().includes(x.key)) return ''; return card(`data-ex="${i}"`, x.photos[0], x.title); });
  const gone = hiddenEx().filter(k => !myEx().some(m => m.builtIn === k)).length;
  mn.innerHTML = `<button class="btn t" data-a="exAdd">${I.plus}Добавить пример</button><div class="grid">${own.join('') + built.join('')}</div>${gone ? `<button class="btn o" data-a="exRestore">Вернуть удалённые встроенные примеры (${gone})</button>` : ''}`;
  fillPhotos();
}
function vExample(i) {
  const x = EXAMPLES[i]; if (!x) return back();
  hd.innerHTML = HB(x.title, `<button class="ib" data-a="exEditB" aria-label="Изменить">${I.edit}</button><button class="ib red" data-a="exDelB" aria-label="Удалить пример">${I.del}</button>`);
  mn.innerHTML = x.photos.map(p => phImg(p, 'photo tap', 'data-view')).join('') + `<p class="sm" style="margin:0">Нажмите на фото, чтобы открыть на весь экран и увеличить</p><p style="margin:0">${esc(x.desc)}</p>`;
}
function vMyExample(id) {
  const x = myEx().find(m => m.id === id); if (!x) return back();
  hd.innerHTML = HB(x.title || 'Без названия', `<button class="ib" data-a="exEdit" aria-label="Изменить">${I.edit}</button>`);
  mn.innerHTML = x.photos.map(p => phImg(p, 'photo tap', 'data-view')).join('') + (x.photos.length ? `<p class="sm" style="margin:0">Нажмите на фото, чтобы открыть на весь экран и увеличить</p>` : '') + (x.desc ? `<p style="margin:0;white-space:pre-wrap">${esc(x.desc)}</p>` : '');
  fillPhotos();
}
// ----- редактор -----
let EXE = null;
async function startExEdit(id, builtIn) {
  const o = id ? myEx().find(m => m.id === id) : null, base = builtIn ? EXAMPLES.find(x => x.key === builtIn) : null;
  EXE = { id: o?.id || null, builtIn: o?.builtIn || base?.key || null, title: o?.title ?? base?.title ?? '', desc: o?.desc ?? base?.desc ?? '', photos: [...(o?.photos || [])], added: [], busy: 0, isNew: !o && !base };
  push({ t: 'exedit' });
  if (base && !o) { EXE.busy++; render(); for (const p of base.photos) { try { const b = await (await fetch(p)).blob(), pid = 'ph' + uid(); await PhotoDB.put(pid, b); EXE.photos.push(pid); EXE.added.push(pid); } catch (e) { } } EXE.busy--; if (top_()?.t === 'exedit') render(); }
}
function vExEdit() {
  if (!EXE) return back();
  hd.innerHTML = HB(EXE.isNew ? 'Новый пример' : 'Изменить пример');
  mn.innerHTML = `<label class="fld">Название<input class="in" id="exT" value="${esc(EXE.title)}"></label>
  <label class="fld">Описание<textarea class="in" id="exD" rows="4">${esc(EXE.desc)}</textarea></label>
  <span class="b">Фото (${EXE.photos.length})</span>
  ${EXE.photos.length ? `<div class="exphotos">${EXE.photos.map((p, i) => `<div class="exph">${phImg(p, '')}<button class="exdel" data-a="exPhDel" data-i="${i}" aria-label="Убрать фото">✕</button></div>`).join('')}</div>` : ''}
  <label class="btn o" style="cursor:pointer">${I.plus}Добавить фото<input type="file" id="exFile" accept="image/*" multiple hidden></label>
  ${EXE.busy ? '<span class="sm">Добавляю фото…</span>' : ''}
  <button class="btn p" data-a="exSave" ${EXE.busy ? 'disabled' : ''}>Сохранить</button>
  ${!EXE.isNew ? '<button class="btn r" data-a="exDel">Удалить пример</button>' : ''}`;
  fillPhotos();
}
function exGrab() { const t = document.getElementById('exT'), d = document.getElementById('exD'); if (t) EXE.title = t.value; if (d) EXE.desc = d.value; }
document.addEventListener('change', async ev => {
  if (ev.target.id !== 'exFile' || !EXE) return; exGrab();
  const files = [...ev.target.files]; if (!files.length) return; EXE.busy++; render(); let bad = 0;
  for (const f of files) { try { const b = await shrinkPhoto(f), pid = 'ph' + uid(); await PhotoDB.put(pid, b); EXE.photos.push(pid); EXE.added.push(pid); } catch (e) { bad++; } }
  EXE.busy--; render(); if (bad) toast('Не все фото получилось добавить.');
});
function exCleanup() { if (EXE) EXE.added.forEach(p => { if (!myEx().some(m => m.photos.includes(p))) PhotoDB.del(p); }); }
function exAction(a, el) {
  const s = top_();
  if (a === 'exAdd') startExEdit(null, null);
  else if (a === 'exRestore') { S.settings.hiddenExamples = hiddenEx().filter(k => myEx().some(m => m.builtIn === k)); saveLocal(); render(); }
  else if (a === 'exEditB') startExEdit(null, EXAMPLES[s.i].key);
  else if (a === 'exDelB') { const x = EXAMPLES[s.i]; confirmS('Удалить пример?', `Пример «${x.title}» исчезнет из списка. Вернуть его можно кнопкой внизу «Примеров».`, 'Да', () => { hiddenEx().push(x.key); saveLocal(); back(); }); }
  else if (a === 'exEdit') startExEdit(s.id, null);
  else if (a === 'exPhDel') { exGrab(); EXE.photos.splice(+el.dataset.i, 1); render(); }
  else if (a === 'exSave') {
    exGrab(); if (!EXE.title.trim() && !EXE.photos.length) return toast('Впишите название или добавьте фото');
    const old = EXE.id ? myEx().find(m => m.id === EXE.id) : null, ex = { id: EXE.id || uid(), builtIn: EXE.builtIn, title: EXE.title.trim(), desc: EXE.desc.trim(), photos: EXE.photos };
    if (old) { old.photos.filter(p => !ex.photos.includes(p)).forEach(p => PhotoDB.del(p)); Object.assign(old, ex); } else myEx().push(ex);
    if (ex.builtIn && !hiddenEx().includes(ex.builtIn)) hiddenEx().push(ex.builtIn);
    saveLocal(); EXE = null;
    // назад к списку примеров
    while (stack.length && ['exedit', 'ex', 'myex'].includes(top_().t)) stack.pop(); render();
  }
  else if (a === 'exDel') confirmS('Удалить пример?', `Пример «${EXE.title || 'Без названия'}» и его фото удалятся из приложения.`, 'Да', () => {
    const o = EXE.id && myEx().find(m => m.id === EXE.id);
    exCleanup(); if (o) { o.photos.forEach(p => PhotoDB.del(p)); S.myExamples = myEx().filter(m => m !== o); }
    if (EXE.builtIn && !hiddenEx().includes(EXE.builtIn)) hiddenEx().push(EXE.builtIn);
    saveLocal(); EXE = null; while (stack.length && ['exedit', 'ex', 'myex'].includes(top_().t)) stack.pop(); render();
  });
}
// просмотр фото на весь экран (увеличение двумя пальцами — средствами iPhone)
document.addEventListener('click', ev => {
  const im = ev.target.closest('img[data-view]'); if (!im) return;
  const d = document.createElement('div'); d.className = 'phview'; d.innerHTML = `<img src="${im.src}" alt=""><button class="ib" aria-label="Закрыть">✕</button>`;
  d.addEventListener('click', e => { if (e.target.tagName !== 'IMG') d.remove(); }); document.body.appendChild(d);
});
// [data-myex] карточки
document.addEventListener('click', ev => { const c = ev.target.closest('[data-myex]'); if (c) push({ t: 'myex', id: c.dataset.myex }); });
