'use strict';
// ---------- 3.24 «Потолок на фото клиента»: экраны (расчёт и рисование — js/fotopot.js) ----------
// В комнате хранится r.fp = { ph: фото в PhotoDB, W, H, pts: 4 точки в долях кадра, corner, cornerSet, f35, exif, auto }.
// 3.29: потолок на фото находится сам (js/fotoauto.js) — точки ставятся автоматически, мастер их только поправляет;
// auto = { win, fg } — карты нейросети (окно, люстра) для рисования: окна вечером, своя люстра остаётся.
// Точки: 1 — на линии потолка у левой стены, 2 — угол потолка, 3 — на линии потолка у правой стены, 4 — угол пола под ним.
// В Android то же самое — ui/CeilPhotoScreen.kt (менять в обоих местах).
let FP = null;
const FP_DEF = [[0.12, 0.30], [0.45, 0.38], [0.88, 0.30], [0.45, 0.97]];
const FP_COL = [['#f6f5f2', 'Белый'], ['#f1e9d8', 'Молочный'], ['#e4d6c1', 'Бежевый'], ['#cfdeec', 'Голубой'], ['#45484d', 'Графит'], ['#18191b', 'Чёрный']];
const FP_LOOK = [['MATTE', 'Матовое'], ['SATIN', 'Сатин'], ['GLOSS', 'Глянец']];
const FP_WIDE = 13; // широкая камера 0,5× (35-мм эквивалент)
const fpRgb = h => { const n = parseInt(String(h).replace('#', ''), 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const fp1 = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const fpUsed = id => S.estimates.some(x => x.rooms.some(q => q.fp && q.fp.ph === id));
/** Удалили комнаты/проект — убрать их фото потолка, если больше нигде не нужны. */
const fpForget = rooms => (rooms || []).forEach(r => { const id = r.fp && r.fp.ph; if (id && !fpUsed(id)) PhotoDB.del(id).catch(() => { }); });

/** Сцена для FotoPot из комнаты: стены, профили, ниши, софиты, люстры, треки, линии, подшторники. */
function fpScene(r) {
  const P = PXC(), by = Object.fromEntries(P.map(p => [p.id, p]));
  const poly = r.shape.map(p => [p.x, p.y]);
  const walls = r.shape.map((_, i) => {
    const pr = by[R.wallProfile(r, i)], look = pr && pr.category === 'PROFILE' ? pr.look : 'STANDARD';
    const c = r.wallCurtains[i]; let niche = null;
    if (c && by[c.id]) { const L = R.wallLen(r, i), f = clamp((c.length ?? L) / Math.max(L, 1e-6), 0.05, 1); niche = [(1 - f) / 2, (1 + f) / 2]; }
    return { look, niche };
  });
  const spots = [];
  (r.lights || []).forEach(l => {
    const p = by[l.id]; if (!p) return;
    const kind = p.look === 'VENT' ? 'vent' : p.look === 'POINT' ? 'point' : Fx3D.isChandelier(p) ? 'chand' : p.look === 'SPOT_DOUBLE' ? 'double' : p.look === 'SPOT_SQUARE' ? 'square' : p.look === 'BH10' ? 'bh10' : 'spot';
    spots.push({ x: l.x, y: l.y, kind });
  });
  const tracks = [], rails = [];
  (r.tracks || []).forEach(t => {
    const p = by[t.trackId]; if (!p || !t.pts || t.pts.length < 2) return;
    const pts = t.pts.map(q => [q.x, q.y]);
    if (p.category === 'CURTAIN') { rails.push(pts); return; }
    const lp = by[t.lampId], line = p.look === 'LIGHT_LINE';
    const lamps = line || !lp ? [] : Trk.lampPoints(t).map(([q, d]) => ({ x: q.x, y: q.y, dx: d[0], dy: d[1], kind: lp.look === 'LINEAR' ? 'linear' : 'cup' }));
    tracks.push({ kind: line ? 'line' : p.look === 'TRACK_SURFACE' ? 'surface' : 'track', pts, closed: !!t.closed, lamps });
  });
  return { poly, H: R.ceilH(r), walls, spots, tracks, rails };
}
/** Что есть на потолке — для переключателей «На потолке». */
function fpParts(sc) {
  const out = [], ns = sc.spots.filter(s => ['spot', 'double', 'square', 'bh10'].includes(s.kind)).length;
  if (ns) out.push(['spots', 'Софиты ' + ns]);
  if (sc.spots.some(s => s.kind === 'chand')) out.push(['chand', 'Люстра']);
  if (sc.tracks.some(t => t.kind !== 'line')) out.push(['tracks', 'Треки']);
  if (sc.tracks.some(t => t.kind === 'line')) out.push(['lines', 'Световые линии']);
  if (sc.walls.some(w => w.look === 'SHADOW' || w.look === 'FLOATING')) out.push(['profile', 'Профиль']);
  if (sc.walls.some(w => w.niche) || sc.rails.length) out.push(['niche', 'Ниша для штор']);
  return out;
}
const fpRoom = () => { const s = top_(), e = s && s.eid && est(s.eid), r = e && e.rooms.find(x => x.id === s.rid); return [e, r]; };
const fpPx = fp => fp.pts.map(([u, v]) => [u * fp.W, v * fp.H]);
function fpSolve(fp, sc) {
  if (fp.corner >= sc.poly.length) { fp.corner = 0; fp.cornerSet = false; }
  const px = fpPx(fp);
  if (!fp.cornerSet) fp.corner = FotoPot.autoCorner(px, fp.W, fp.H, fp.f35, sc);
  return FotoPot.solve(px, fp.W, fp.H, fp.f35, sc, fp.corner);
}
function fpNew(r) {
  const cv = PXC().find(p => p.id === r.canvasId);
  return { rid: r.id, img: null, loading: false, busy: false, picking: false, step: r.fp ? 'view' : 'mark', night: false,
    look: cv && ['MATTE', 'SATIN', 'GLOSS'].includes(cv.look) ? cv.look : 'MATTE', color: (cv && cv.color) || FP_COL[0][0],
    show: { spots: true, chand: true, tracks: true, lines: true, profile: true, niche: true }, split: 0.5, cache: new Map(), src: null };
}
async function fpLoad(r) {
  FP.loading = true;
  try { const b = await PhotoDB.get(r.fp.ph); if (b) FP.img = await createImageBitmap(b); else r.fp = null; }
  catch (err) { console.warn(err); r.fp = null; }
  FP.loading = false; if (top_()?.t === 'fp') render();
}
async function fpPick(file) {
  const [e, r] = fpRoom(); if (!r || !FP) return;
  FP.busy = true; FP.msg = 'Открываю фото…'; render();
  try {
    let f35 = null; try { f35 = FotoPot.exifF35(await file.slice(0, 262144).arrayBuffer()); } catch (_) { }
    const blob = await shrinkPhoto(file), bmp = await createImageBitmap(blob);
    const id = 'fp' + uid(); await PhotoDB.put(id, blob);
    const old = r.fp && r.fp.ph;
    r.fp = { ph: id, W: bmp.width, H: bmp.height, pts: FP_DEF.map(p => p.slice()), corner: 0, cornerSet: false, f35: f35 || FotoPot.DEF_F35, exif: !!f35 };
    touchEst(e);
    if (old && !fpUsed(old)) PhotoDB.del(old);
    Object.assign(FP, { img: bmp, step: 'mark', picking: false, cache: new Map(), src: null, maps: null });
    // 3.29: потолок ищется сам; не нашёлся — мастер ставит 4 точки, как раньше
    let a = null;
    try { a = await FotoAuto.detect(bmp, fpScene(r), { f35, onStep: t => fpMsg(t) }); } catch (err) { console.warn(err); }
    if (a && a.maps) r.fp.auto = a.maps;
    if (a && a.ok) { Object.assign(r.fp, { pts: a.pts, corner: a.corner, cornerSet: true, f35: a.f35 }); FP.step = 'view'; }
    else toast('Потолок не нашёлся сам — поставьте 4 точки');
    touchEst(e);
  } catch (err) { console.warn(err); toast('Не получилось открыть фото'); }
  FP.busy = false; if (top_()?.t === 'fp') { render(); scrollTo(0, 0); }
}

/** Текст «что сейчас делается», пока ищется потолок (без перерисовки экрана). */
function fpMsg(t) { if (FP) FP.msg = t; const el = document.getElementById('fpMsg'); if (el) el.textContent = t; }
/** Карты нейросети для рисования (распакованы один раз). */
function fpMaps(fp) {
  if (!fp.auto) return null;
  if (!FP.maps || FP.maps.src !== fp.auto) FP.maps = { src: fp.auto, win: FotoAuto.unpack(fp.auto.win), fg: FotoAuto.unpack(fp.auto.fg) };
  return FP.maps;
}

// ---------- экран ----------
const FP_SVG = `<svg class="fpsvg" viewBox="0 0 160 120" aria-hidden="true"><path d="M2 2 H158 L112 34 H48 Z" fill="#3b82f6" fill-opacity=".16" stroke="#3b82f6" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M48 34 V84 H112 V34 M48 84 L2 118 M112 84 L158 118" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".7"/><rect x="66" y="46" width="28" height="26" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3" opacity=".55"/>
<g fill="#f59e0b"><circle cx="52" cy="12" r="2.6"/><circle cx="80" cy="12" r="2.6"/><circle cx="108" cy="12" r="2.6"/><circle cx="62" cy="25" r="2.2"/><circle cx="80" cy="25" r="2.2"/><circle cx="98" cy="25" r="2.2"/></g></svg>`;

function vFoto(eid, rid) {
  const e = est(eid), r = e && e.rooms.find(x => x.id === rid); if (!r || !R.hasShape(r)) return back();
  if (!FP || FP.rid !== rid) FP = fpNew(r);
  hd.innerHTML = HB('Потолок на фото');
  if (r.fp && !FP.img && !FP.loading) fpLoad(r);
  if (!r.fp || FP.picking || FP.busy) {
    mn.innerHTML = `<div class="card col fpintro">${FP_SVG}<b>Сфотографируйте комнату</b>
    <span class="sm">Встаньте в дверях или в углу, включите широкую камеру 0,5× и чуть поднимите телефон: в кадре весь потолок и стены под ним. Потолок найдётся на фото сам — точки ставить не нужно.</span></div>
    ${FP.busy ? `<div class="card col fpintro"><span class="spin"></span><b id="fpMsg">${esc(FP.msg || 'Открываю фото…')}</b><span class="sm">Всё считается в телефоне, без интернета. Первый раз — до 20 секунд.</span></div>` : `<label class="btn p" style="cursor:pointer">${I.camera}Сфотографировать<input type="file" accept="image/*" capture="environment" id="fpFile" hidden></label>
    <label class="btn o" style="cursor:pointer">${I.pics}Выбрать из галереи<input type="file" accept="image/*" id="fpFile2" hidden></label>
    ${r.fp ? '<button class="btn t" data-fp="cancelPick">Отмена</button>' : ''}`}
    <p class="sm">Потолок рисуется по чертежу этой комнаты в настоящих размерах: софиты, люстра, треки, профиль — где они стоят на чертеже. Фото остаётся как есть.</p>`;
    return;
  }
  if (!FP.img) { mn.innerHTML = '<p class="sm" style="text-align:center">Открываю фото…</p>'; return; }
  const fp = r.fp;
  if (FP.step === 'mark') {
    mn.innerHTML = `<div class="fpgrid"><div class="fpl"><div class="fpwrap"><canvas id="fpMark" class="fpc"></canvas></div></div><div class="fpr">${fp.auto && fp.cornerSet ? '<div class="card col fpauto fptop"><b>Потолок нашёлся сам</b><span class="sm">Если зелёная линия легла неточно — передвиньте точки пальцем.</span></div>' : ''}<div class="fpleg sm fptop"><span><b class="c1">1</b><b class="c3">3</b>на линию, где потолок встречается со стенами</span><span><b>2</b>в угол потолка</span><span><b>4</b>в угол пола прямо под точкой 2</span><span><i></i>зелёный пунктир — где получился потолок</span></div>
    
    <div class="card col"><b>Какой это угол на чертеже?</b><canvas id="fpPlan" class="fpplan"></canvas>
    <span class="sm">Нажмите на угол, который на фото. Синяя стена — слева на фото, оранжевая — справа, красная точка — где стоял телефон.</span></div>
    ${fp.exif ? '' : `<div class="card col"><b>Какой камерой снимали</b><div class="chips"><button class="chip ${fp.f35 > 18 ? 'on' : ''}" data-fp="f1">Обычная 1×</button><button class="chip ${fp.f35 <= 18 ? 'on' : ''}" data-fp="f05">Широкая 0,5×</button></div></div>`}
    <div class="card fpstat" id="fpStat"></div>
    <button class="btn p" data-fp="show">Показать потолок</button>
    <button class="btn t" data-fp="newPhoto">${I.camera}Другое фото</button></div></div>`;
  } else {
    const sc = fpScene(r), parts = fpParts(sc), cv = PXC().find(p => p.id === r.canvasId), L = Calc.lines(r, PXC());
    const cols = FP_COL.some(c => c[0] === String(cv && cv.color).toLowerCase()) || !cv ? FP_COL : [[cv.color, 'Как в смете']].concat(FP_COL);
    mn.innerHTML = `<div class="fpgrid"><div class="fpl"><div class="fpwrap"><canvas id="fpView" class="fpc"></canvas><div class="fpbusy" id="fpBusy" hidden><span>Рисую потолок…</span></div></div>
    <p class="sm" style="margin:6px 0 0;text-align:center">Двигайте полоску: слева — как сейчас, справа — новый потолок.</p></div><div class="fpr">
    <div class="chips fpseg"><button class="chip ${FP.night ? '' : 'on'}" data-fp="day">${I.sun} День</button><button class="chip ${FP.night ? 'on' : ''}" data-fp="night">${I.moon} Ночь</button></div>
    <h2>Полотно</h2><div class="chips">${FP_LOOK.map(([k, t]) => `<button class="chip ${FP.look === k ? 'on' : ''}" data-fp="look" data-v="${k}">${t}</button>`).join('')}</div>
    <div class="fpcols">${cols.map(([c, t]) => `<button class="fpsw ${FP.color.toLowerCase() === c.toLowerCase() ? 'on' : ''}" data-fp="color" data-v="${esc(c)}" style="background:${esc(c)}" aria-label="${esc(t)}" title="${esc(t)}"></button>`).join('')}</div>
    <span class="sm">Здесь меняется только картинка, расчёт комнаты остаётся прежним.</span>
    ${parts.length ? `<h2>На потолке</h2><div class="chips">${parts.map(([k, t]) => `<button class="chip ${FP.show[k] ? 'on' : ''}" data-fp="tog" data-v="${k}">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="card col fpsum"><b>${esc(r.name)}${cv ? ' · ' + esc(shortName(cv.name)) : ''}</b>
    ${L.map(l => `<div class="ln"><span class="f1 sm">${esc(l.name)}</span><span class="sm nw">${num(l.qty)} ${esc(l.unit)}</span></div>`).join('')}
    <div class="ln"><b class="f1">Стоимость помещения</b>${sumS(Calc.roomTotal(r, PXC()))}</div></div>
    <button class="btn p" data-fp="share">${I.share}Отправить клиенту</button>
    <button class="btn t" data-fp="edit">${I.edit}Поправить линию потолка</button>
    <button class="btn t" data-fp="newPhoto">${I.camera}Другое фото</button></div></div>`;
  }
  requestAnimationFrame(fpMount);
}
const fpLand = () => matchMedia('(orientation: landscape)').matches;
/** Высота под фото: в альбомной — весь экран под шапкой (фото слева, кнопки справа). */
const fpMaxH = () => fpLand() ? Math.max(200, innerHeight - hd.offsetHeight - 24) : innerHeight * 0.72;
function fpMount() {
  const [e, r] = fpRoom(); if (!r || !r.fp || !FP || !FP.img) return;
  document.documentElement.style.setProperty('--hdh', hd.offsetHeight + 'px');
  const m = document.getElementById('fpMark'); if (m) fpMarkInit(m, e, r);
  const v = document.getElementById('fpView'); if (v) fpViewInit(v, e, r);
}

// ---------- разметка: 4 точки + угол на чертеже ----------
function fpMarkInit(c, e, r) {
  const fp = r.fp, W = fp.W, H = fp.H, M = Math.round(Math.max(W, H) * 0.06), TW = W + 2 * M, TH = H + 2 * M, sc = fpScene(r);
  const dpr = devicePixelRatio || 1, k = Math.min(c.parentElement.clientWidth / TW, fpMaxH() / TH), s = k * dpr;
  c.style.width = TW * k + 'px'; c.style.height = TH * k + 'px'; c.width = Math.round(TW * s); c.height = Math.round(TH * s);
  const ctx = c.getContext('2d'), toC = ([x, y]) => [(x + M) * s, (y + M) * s];
  let g = null, drag = -1, off = [0, 0];
  const pl = document.getElementById('fpPlan'), pctx = pl && pl.getContext('2d'); let pmap = null;
  const solve = () => { g = fpSolve(fp, sc); fpStatus(g, sc); drawPlan(); };
  const line = (a, b, col, w, dash) => { ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = w * dpr; ctx.setLineDash(dash ? [7 * dpr, 6 * dpr] : []); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore(); };
  const COL = ['#3b82f6', '#ffffff', '#f59e0b', '#ffffff'];
  const draw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#262a31'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(FP.img, M * s, M * s, W * s, H * s);
    if (g) { // где получился потолок: все стыки потолка со стенами
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, c.width, c.height); ctx.clip();
      ctx.strokeStyle = 'rgba(74,222,128,.9)'; ctx.lineWidth = 2 * dpr; ctx.setLineDash([6 * dpr, 5 * dpr]);
      sc.poly.forEach((p, i) => {
        const q = sc.poly[(i + 1) % sc.poly.length]; ctx.beginPath(); let on = false;
        for (let j = 0; j <= 40; j++) {
          const t = j / 40, X = FotoPot.toCam(g, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0), pp = X[2] > 0.05 ? FotoPot.project(g, X) : null;
          if (!pp || Math.abs(pp[0] - W / 2) > 3 * W || Math.abs(pp[1] - H / 2) > 3 * H) { on = false; continue; }
          const cc = toC(pp); on ? ctx.lineTo(cc[0], cc[1]) : ctx.moveTo(cc[0], cc[1]); on = true;
        }
        ctx.stroke();
      });
      ctx.restore();
    }
    const p = fpPx(fp).map(toC);
    line(p[1], p[3], 'rgba(0,0,0,.5)', 4); line(p[1], p[3], '#fff', 2, true);
    line(p[0], p[1], 'rgba(0,0,0,.45)', 5); line(p[0], p[1], COL[0], 3);
    line(p[1], p[2], 'rgba(0,0,0,.45)', 5); line(p[1], p[2], COL[2], 3);
    p.forEach((q, i) => {
      const R0 = 13 * dpr; ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.arc(q[0], q[1], R0 + 1.5 * dpr, 0, 7); ctx.stroke();
      ctx.strokeStyle = COL[i]; ctx.beginPath(); ctx.arc(q[0], q[1], R0, 0, 7); ctx.stroke();
      ctx.fillStyle = COL[i]; ctx.beginPath(); ctx.arc(q[0], q[1], 2.5 * dpr, 0, 7); ctx.fill();
      const lx = q[0] + R0 * 0.8, ly = q[1] - R0 * 1.6; ctx.fillStyle = i === 0 || i === 2 ? COL[i] : '#1e3f66'; ctx.beginPath(); ctx.arc(lx + 8 * dpr, ly, 10 * dpr, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 ${13 * dpr}px Manrope, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), lx + 8 * dpr, ly + 0.5 * dpr);
    });
    if (drag >= 0) { // лупа
      const q = fpPx(fp)[drag], RL = 58 * dpr, Z = 3, hs = RL / (s * Z), cx = (q[0] + M) * s < c.width / 2 ? c.width - RL - 10 * dpr : RL + 10 * dpr, cy = RL + 10 * dpr;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, RL, 0, 7); ctx.clip(); ctx.fillStyle = '#262a31'; ctx.fillRect(cx - RL, cy - RL, 2 * RL, 2 * RL);
      ctx.drawImage(FP.img, q[0] - hs, q[1] - hs, 2 * hs, 2 * hs, cx - RL, cy - RL, 2 * RL, 2 * RL);
      ctx.strokeStyle = COL[drag] === '#ffffff' ? '#ef4444' : COL[drag]; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.moveTo(cx - RL, cy); ctx.lineTo(cx - 6 * dpr, cy); ctx.moveTo(cx + 6 * dpr, cy); ctx.lineTo(cx + RL, cy); ctx.moveTo(cx, cy - RL); ctx.lineTo(cx, cy - 6 * dpr); ctx.moveTo(cx, cy + 6 * dpr); ctx.lineTo(cx, cy + RL); ctx.stroke();
      ctx.restore(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3 * dpr; ctx.beginPath(); ctx.arc(cx, cy, RL, 0, 7); ctx.stroke();
    }
  };
  // чертёж: какой угол на фото, где стоял телефон
  function drawPlan() {
    if (!pl) return;
    const cw = pl.clientWidth || 300, ch = 170, d = isDark(); pl.width = Math.round(cw * dpr); pl.height = Math.round(ch * dpr); pl.style.height = ch + 'px';
    const pts = sc.poly.slice(); if (g && g.camInside) pts.push(g.cam);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const kk = Math.min((cw - 56) / Math.max(x1 - x0, 0.1), (ch - 44) / Math.max(y1 - y0, 0.1)) * dpr, ox = (cw * dpr - (x1 - x0) * kk) / 2, oy = (ch * dpr - (y1 - y0) * kk) / 2;
    const T = p => [ox + (p[0] - x0) * kk, oy + (p[1] - y0) * kk]; pmap = T;
    pctx.clearRect(0, 0, pl.width, pl.height);
    pctx.beginPath(); sc.poly.forEach((p, i) => { const q = T(p); i ? pctx.lineTo(q[0], q[1]) : pctx.moveTo(q[0], q[1]); }); pctx.closePath();
    pctx.fillStyle = d ? '#23272e' : '#eef2f7'; pctx.fill(); pctx.strokeStyle = d ? '#6b7280' : '#9aa5b4'; pctx.lineWidth = 2 * dpr; pctx.stroke();
    const n = sc.poly.length, ci = fp.corner;
    if (g) {
      const other = g.left === (ci + 1) % n ? (ci - 1 + n) % n : (ci + 1) % n;
      [[g.left, '#3b82f6'], [other, '#f59e0b']].forEach(([j, col]) => { const a = T(sc.poly[ci]), b = T(sc.poly[j]); pctx.strokeStyle = col; pctx.lineWidth = 5 * dpr; pctx.beginPath(); pctx.moveTo(a[0], a[1]); pctx.lineTo(b[0], b[1]); pctx.stroke(); });
      if (g.camInside) {
        const a = T(g.cam), b = T(sc.poly[ci]);
        pctx.strokeStyle = '#ef4444'; pctx.lineWidth = 1.5 * dpr; pctx.setLineDash([5 * dpr, 4 * dpr]); pctx.beginPath(); pctx.moveTo(a[0], a[1]); pctx.lineTo(b[0], b[1]); pctx.stroke(); pctx.setLineDash([]);
        pctx.fillStyle = '#ef4444'; pctx.beginPath(); pctx.arc(a[0], a[1], 6 * dpr, 0, 7); pctx.fill();
      }
    }
    sc.poly.forEach((p, i) => {
      const q = T(p), on = i === ci; pctx.beginPath(); pctx.arc(q[0], q[1], (on ? 11 : 8) * dpr, 0, 7);
      pctx.fillStyle = on ? (d ? '#d4af6a' : '#1e3f66') : (d ? '#181b20' : '#fff'); pctx.fill(); pctx.strokeStyle = on ? '#fff' : (d ? '#8c887f' : '#6b7686'); pctx.lineWidth = 2 * dpr; pctx.stroke();
      if (on) { pctx.fillStyle = d ? '#1b1b1b' : '#fff'; pctx.font = `800 ${11 * dpr}px Manrope, system-ui, sans-serif`; pctx.textAlign = 'center'; pctx.textBaseline = 'middle'; pctx.fillText('2', q[0], q[1] + 0.5 * dpr); }
    });
  }
  if (pl) pl.onclick = ev => {
    if (!pmap) return; const b = pl.getBoundingClientRect(), x = (ev.clientX - b.left) * dpr, y = (ev.clientY - b.top) * dpr;
    let bi = -1, bd = 34 * dpr; sc.poly.forEach((p, i) => { const q = pmap(p), dd = Math.hypot(q[0] - x, q[1] - y); if (dd < bd) { bd = dd; bi = i; } });
    if (bi < 0) return; fp.corner = bi; fp.cornerSet = true; touchEst(e); FP.cache = new Map(); solve(); draw();
  };
  // перетаскивание точек
  const pos = (cx, cy) => { const b = c.getBoundingClientRect(); return [(cx - b.left) / b.width * TW - M, (cy - b.top) / b.height * TH - M]; };
  const start = (cx, cy) => {
    const q = pos(cx, cy); let bi = -1, bd = 40 / k;
    fpPx(fp).forEach((p, i) => { const dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd < bd) { bd = dd; bi = i; } });
    if (bi < 0) return false; const p = fpPx(fp)[bi]; drag = bi; off = [p[0] - q[0], p[1] - q[1]]; draw(); return true;
  };
  const move = (cx, cy) => { const q = pos(cx, cy); fp.pts[drag] = [clamp((q[0] + off[0]) / W, -M / W, 1 + M / W), clamp((q[1] + off[1]) / H, -M / H, 1 + M / H)]; g = fpSolve(fp, sc); draw(); };
  const end = () => { if (drag < 0) return; drag = -1; touchEst(e); FP.cache = new Map(); solve(); draw(); };
  c.addEventListener('touchstart', ev => { if (ev.touches.length === 1 && start(ev.touches[0].clientX, ev.touches[0].clientY)) ev.preventDefault(); }, { passive: false });
  c.addEventListener('touchmove', ev => { if (drag >= 0) { ev.preventDefault(); move(ev.touches[0].clientX, ev.touches[0].clientY); } }, { passive: false });
  c.addEventListener('touchend', end); c.addEventListener('touchcancel', end);
  c.addEventListener('mousedown', ev => {
    if (!start(ev.clientX, ev.clientY)) return; ev.preventDefault();
    const mm = e2 => move(e2.clientX, e2.clientY), mu = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); end(); };
    addEventListener('mousemove', mm); addEventListener('mouseup', mu);
  });
  solve(); draw();
}
function fpStatus(g, sc) {
  const el = document.getElementById('fpStat'), btn = document.querySelector('[data-fp=show]'); if (!el) return;
  let ok = false, t;
  if (!g) t = 'Потолок не получается. Проверьте: точки 1, 2, 3 — на линии потолка, точка 4 — на полу прямо под точкой 2.';
  else {
    ok = g.camInside && g.camH > 0.6 && g.camH < sc.H - 0.3;
    t = ok ? `Всё сходится: телефон был на высоте ≈ ${fp1(g.camH)} м.` : g.camInside ? `Проверьте точки и угол на чертеже: телефон получается на высоте ${fp1(g.camH)} м, обычно снимают с 1,2–1,7 м.` : 'Проверьте точки и угол на чертеже: телефон получается за стеной комнаты.';
  }
  el.className = 'card fpstat ' + (ok ? 'ok' : 'warn'); el.textContent = t;
  if (btn) btn.disabled = !g;
}

// ---------- результат: до/после ----------
const fpKey = night => JSON.stringify([night, FP.look, FP.color, FP.show]);
function fpSize(fp) { const K = Math.min(1, 1440 / Math.max(fp.W, fp.H)); return [Math.round(fp.W * K), Math.round(fp.H * K)]; }
function fpSrc(fp) {
  if (FP.src) return FP.src;
  const [RW, RH] = fpSize(fp), t = document.createElement('canvas'); t.width = RW; t.height = RH;
  const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(FP.img, 0, 0, RW, RH);
  return (FP.src = { canvas: t, data: x.getImageData(0, 0, RW, RH) });
}
/** Новый потолок (холст) для текущих настроек; кэшируется. */
function fpMake(r, night) {
  const key = fpKey(night); if (FP.cache.has(key)) return FP.cache.get(key);
  const fp = r.fp, sc = fpScene(r), g = fpSolve(fp, sc); if (!g) return null;
  const src = fpSrc(fp), res = FotoPot.render(src.data, g, sc, { night, look: FP.look, color: fpRgb(FP.color), show: FP.show, maps: fpMaps(fp) });
  const cv = document.createElement('canvas'); cv.width = src.data.width; cv.height = src.data.height;
  const x = cv.getContext('2d'); x.putImageData(res.img, 0, 0); FotoPot.drawChand(x, res.chand, night);
  if (FP.cache.size > 5) FP.cache.delete(FP.cache.keys().next().value);
  FP.cache.set(key, cv); return cv;
}
function fpPill(ctx, text, x, y, px, right) {
  ctx.font = `800 ${px}px Manrope, system-ui, sans-serif`; const w = ctx.measureText(text).width + px * 1.3, h = px * 1.9;
  const x0 = right ? x - w : x; ctx.fillStyle = 'rgba(15,17,20,.62)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y, w, h, h / 2) : ctx.rect(x0, y, w, h); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x0 + w / 2, y + h / 2 + px * 0.05);
}
function fpViewInit(c, e, r) {
  const fp = r.fp, [RW, RH] = fpSize(fp), k = Math.min(c.parentElement.clientWidth / RW, (fpMaxH() - (fpLand() ? 26 : 0)) / RH);
  c.style.width = RW * k + 'px'; c.style.height = RH * k + 'px'; c.width = RW; c.height = RH;
  const ctx = c.getContext('2d'), src = fpSrc(fp), busy = document.getElementById('fpBusy');
  let after = FP.cache.get(fpKey(FP.night)) || null;
  const draw = () => {
    ctx.drawImage(src.canvas, 0, 0);
    const px = 14 / k, sx = FP.split * RW;
    if (after) {
      ctx.save(); ctx.beginPath(); ctx.rect(sx, 0, RW - sx, RH); ctx.clip(); ctx.drawImage(after, 0, 0); ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(sx - 2.5 / k, 0, 5 / k, RH); ctx.fillStyle = '#fff'; ctx.fillRect(sx - 1.5 / k, 0, 3 / k, RH);
      const cy = RH * 0.5; ctx.beginPath(); ctx.arc(sx, cy, 17 / k, 0, 7); ctx.fill(); ctx.fillStyle = '#1e3f66';
      ctx.beginPath(); ctx.moveTo(sx - 11 / k, cy); ctx.lineTo(sx - 4 / k, cy - 6 / k); ctx.lineTo(sx - 4 / k, cy + 6 / k); ctx.fill();
      ctx.beginPath(); ctx.moveTo(sx + 11 / k, cy); ctx.lineTo(sx + 4 / k, cy - 6 / k); ctx.lineTo(sx + 4 / k, cy + 6 / k); ctx.fill();
      if (FP.split > 0.16) fpPill(ctx, 'ДО', 10 / k, 10 / k, px, false);
      if (FP.split < 0.84) fpPill(ctx, FP.night ? 'ПОСЛЕ · НОЧЬ' : 'ПОСЛЕ', RW - 10 / k, 10 / k, px, true);
    }
  };
  draw();
  if (!after) {
    if (busy) busy.hidden = false;
    setTimeout(() => {
      try { after = fpMake(r, FP.night); } catch (err) { console.error(err); toast('Не получилось нарисовать потолок'); }
      if (busy) busy.hidden = true; if (!after) { FP.step = 'mark'; render(); toast('Проверьте точки на фото'); return; }
      draw();
    }, 40);
  }
  // полоска до/после: ведите пальцем влево-вправо или нажмите в нужное место
  const setX = cx => { const b = c.getBoundingClientRect(); FP.split = clamp((cx - b.left) / b.width, 0, 1); draw(); };
  let sd = null;
  c.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 1) { sd = null; return; } const t = ev.touches[0], b = c.getBoundingClientRect();
    sd = { x0: t.clientX, y0: t.clientY, mode: Math.abs((t.clientX - b.left) / b.width - FP.split) < 0.08 ? 1 : 0 }; if (sd.mode === 1) ev.preventDefault();
  }, { passive: false });
  c.addEventListener('touchmove', ev => {
    if (!sd) return; const t = ev.touches[0];
    if (sd.mode === 0) { const dx = Math.abs(t.clientX - sd.x0), dy = Math.abs(t.clientY - sd.y0); if (dx < 6 && dy < 6) return; sd.mode = dx > dy ? 1 : 2; }
    if (sd.mode === 1) { ev.preventDefault(); setX(t.clientX); }
  }, { passive: false });
  c.addEventListener('touchend', ev => { if (sd && sd.mode === 0) { setX(sd.x0); ev.preventDefault(); } sd = null; });
  c.addEventListener('mousedown', ev => {
    ev.preventDefault(); setX(ev.clientX);
    const mm = e2 => setX(e2.clientX), mu = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); };
    addEventListener('mousemove', mm); addEventListener('mouseup', mu);
  });
}

// ---------- отправить клиенту: «как сейчас», «днём», «вечером» ----------
async function fpShare(e, r) {
  const busy = document.getElementById('fpBusy'); if (busy) busy.hidden = false;
  await new Promise(ok => setTimeout(ok, 40));
  let day, night;
  try { day = fpMake(r, false); night = fpMake(r, true); } catch (err) { console.error(err); }
  if (busy) busy.hidden = true;
  if (!day || !night) return toast('Не получилось нарисовать потолок');
  const src = fpSrc(r.fp).canvas, W = src.width, H = src.height, px = Math.round(Math.max(W, H) / 40);
  const shot = (cv, label) => { const t = document.createElement('canvas'); t.width = W; t.height = H; const x = t.getContext('2d'); x.drawImage(cv, 0, 0); fpPill(x, tr(label), px * 0.8, px * 0.8, px, false); if (S.settings.company) fpPill(x, S.settings.company, W - px * 0.8, H - px * 2.7, px * 0.75, true); return t; };
  const list = [[src, 'Сейчас', 'sejchas'], [day, 'Новый потолок — днём', 'den'], [night, 'Новый потолок — вечером', 'vecher']].map(([cv, label, n], i) => [shot(cv, label), `potolok-${i + 1}-${n}.jpg`]);
  const files = await Promise.all(list.map(([cv, name]) => new Promise(ok => cv.toBlob(b => ok(new File([b], name, { type: 'image/jpeg' })), 'image/jpeg', 0.88))));
  const cvP = PXC().find(p => p.id === r.canvasId), look = FP_LOOK.find(l => l[0] === FP.look)[1];
  const text = [tr('Так будет выглядеть потолок') + ` — ${r.name}`, `${tr('Полотно')}: ${tr(look).toLowerCase()}${cvP ? ` (${shortName(cvP.name)})` : ''}`, S.settings.hideSums ? '' : `${tr('Стоимость')}: ${money(Calc.roomTotal(r, PXC()))}`, [S.settings.company, S.settings.companyPhone].filter(Boolean).join(', ')].filter(Boolean).join('\n');
  const urls = list.map(([cv]) => cv.toDataURL('image/jpeg', 0.6));
  sheet(`<h3>Картинки для клиента</h3><div class="fpshots">${urls.map(u => `<img src="${u}" alt="">`).join('')}</div><p class="sm" style="margin:0">Три фото: как сейчас, новый потолок днём и вечером.</p>
  <button class="btn p" data-s="share">${I.share}Отправить</button><button class="btn o" data-s="save">Сохранить на телефон</button><button class="btn t" data-s="x">Закрыть</button>`, async (k, close) => {
    if (k === 'x') return close();
    try {
      if (k === 'share' && navigator.canShare && navigator.canShare({ files })) await navigator.share({ files, text });
      else files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
    } catch (err) { if (err.name !== 'AbortError') toast('Не получилось отправить'); }
  });
}

// ---------- события ----------
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-fp]'); if (!el || ev.target.closest('.mask') || top_()?.t !== 'fp' || !FP) return;
  const [e, r] = fpRoom(); if (!r) return; const a = el.dataset.fp, v = el.dataset.v, y = scrollY, again = () => { render(); scrollTo(0, y); };
  if (a === 'show') { FP.step = 'view'; render(); scrollTo(0, 0); }
  else if (a === 'edit') { FP.step = 'mark'; render(); scrollTo(0, 0); }
  else if (a === 'newPhoto') { FP.picking = true; render(); scrollTo(0, 0); }
  else if (a === 'cancelPick') { FP.picking = false; render(); }
  else if (a === 'f1' || a === 'f05') { r.fp.f35 = a === 'f1' ? FotoPot.DEF_F35 : FP_WIDE; FP.cache = new Map(); touchEst(e); again(); }
  else if (a === 'day' || a === 'night') { FP.night = a === 'night'; again(); }
  else if (a === 'look') { FP.look = v; again(); }
  else if (a === 'color') { FP.color = v; again(); }
  else if (a === 'tog') { FP.show[v] = !FP.show[v]; again(); }
  else if (a === 'share') fpShare(e, r);
});
document.addEventListener('change', ev => { const t = ev.target; if ((t.id === 'fpFile' || t.id === 'fpFile2') && t.files && t.files[0]) fpPick(t.files[0]); });
// поворот телефона: перерисовать (на iPhone высота меняется и при прокрутке — смотрим только ширину)
let fpW = innerWidth; addEventListener('resize', () => { clearTimeout(fpMount.t); fpMount.t = setTimeout(() => { if (innerWidth === fpW) return; fpW = innerWidth; if (top_()?.t === 'fp') { const y = scrollY; render(); scrollTo(0, y); } }, 200); });
