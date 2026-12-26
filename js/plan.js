// Потолок — чертёж комнаты (перенос Plan.kt)
'use strict';
const PlanBlue = '#2f5d8a', PlanFill = '#dce8f4', GridMinor = '#e6e9ee', GridMajor = '#ccd3dc';
const ModeAmber = '#ffc233', DimSpot = '#d0453a', DimBig = '#8e44ad', DimTrack = '#1e76cc', DimDiag = '#0b7a6f';
const profilePalette = ['#8e99a6', '#2e9e4f', '#1f1f1f', '#e69500', '#8e24aa', '#d84315', '#00838f'];
const curtainPalette = ['#8d6e63', '#c62828', '#1565c0', '#6a1b9a', '#00897b'];
const lightPalette = ['#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#00acc1', '#6d4c41', '#d81b60'];

// ---------- преобразование метры ↔ пиксели ----------
function Tf(scale, ox, oy) { return { scale, ox, oy, px: p => ({ x: ox + p.x * scale, y: oy + p.y * scale }), m: o => ({ x: (o.x - ox) / scale, y: (o.y - oy) / scale }) }; }
function fitTf(p, w, h, pad, minSpan = 1) {
  const [bw, bh] = Geo.bounds(p), sw = Math.max(bw, minSpan), sh = Math.max(bh, minSpan);
  const s = Math.min((w - 2 * pad) / sw, (h - 2 * pad) / sh);
  const mx = p.length ? Math.min(...p.map(q => q.x)) : 0, my = p.length ? Math.min(...p.map(q => q.y)) : 0;
  return Tf(s, (w - bw * s) / 2 - mx * s, (h - bh * s) / 2 - my * s);
}
const drawTf = (w, h, pad) => Tf(Math.min(w - 2 * pad, h - 2 * pad) / 10, pad, pad);
const applyView = (t, v) => Tf(t.scale * v.k, t.ox * v.k + v.dx, t.oy * v.k + v.dy);

// ---------- цвета ----------
function styleOf(prices, id) {
  const p = prices.find(x => x.id === id && x.category === 'PROFILE'); if (!p) return { color: PlanBlue, floating: false, shadow: false };
  const i = Math.max(0, prices.filter(x => x.category === 'PROFILE').indexOf(p));
  return { color: profilePalette[i % profilePalette.length], floating: p.look === 'FLOATING', shadow: p.look === 'SHADOW' };
}
function curtainColor(prices, id) { const list = prices.filter(x => x.category === 'CURTAIN'); const i = list.findIndex(x => x.id === id); return i < 0 ? '#888' : curtainPalette[i % curtainPalette.length]; }
function lightColor(prices, id) {
  const p = prices.find(x => x.id === id); if (!p) return '#888'; if (p.look === 'VENT') return '#1c1c1c';
  const i = prices.filter(Lights.placeable).findIndex(x => x.id === id); return i < 0 ? '#888' : lightPalette[i % lightPalette.length];
}
function wallStylesOf(pts, wp, wc, wl, prices, defProfile) {
  return pts.map((_, i) => {
    const st = styleOf(prices, wp[i] ?? defProfile), c = wc[i];
    if (c && prices.some(p => p.id === c.id)) { const len = wl[i] ?? Geo.wall(pts, i); st.curtain = curtainColor(prices, c.id); st.curtainFrac = len <= 0 ? 1 : clamp((c.length ?? len) / len, 0, 1); }
    return st;
  });
}

// ---------- окна и двери (№84): {id, kind, wall, u, w, h, v, flip}; u — центр проёма, м от угла wall ----------
const OPK = { window: ['🪟 Окно', 'Окно'], balcony: ['Балконный блок', 'Балк. блок'], door: ['🚪 Дверь', 'Дверь'], arch: ['Арка / проём', 'Проём'] };
const OPD = { window: { w: 1.5, h: 1.5, v: 0.85 }, balcony: { w: 1.6, h: 2.2, v: 0 }, door: { w: 0.9, h: 2.1, v: 0 }, arch: { w: 1.0, h: 2.2, v: 0 } };
const OPC = { window: '#2f86c9', door: '#8b5e34', arch: '#6b7280' };
function opGeo(pts, o) { // где проём на стене: концы, направление, нормаль внутрь комнаты
  const n = pts.length; if (!o || o.wall < 0 || o.wall >= n) return null;
  const a = pts[o.wall], b = pts[(o.wall + 1) % n], len = hyp(b.x - a.x, b.y - a.y); if (len < 0.05) return null;
  const dx = (b.x - a.x) / len, dy = (b.y - a.y) / len, w = Math.min(o.w, Math.max(0.1, len - 0.04)), u = clamp(o.u, w / 2, len - w / 2);
  let nx = -dy, ny = dx; if (!Lights.inside(pts, P(a.x + dx * len / 2 + nx * 0.05, a.y + dy * len / 2 + ny * 0.05))) { nx = -nx; ny = -ny; }
  return { a, b, len, dx, dy, nx, ny, w, u, p0: P(a.x + dx * (u - w / 2), a.y + dy * (u - w / 2)), p1: P(a.x + dx * (u + w / 2), a.y + dy * (u + w / 2)), left1: dx * -ny + dy * nx > 0 };
}
function drawOpenings(g, pts, ops, t, sel, labels, k = 1) {
  (ops || []).forEach((o, i) => {
    const q = opGeo(pts, o); if (!q) return;
    const A = t.px(q.p0), B = t.px(q.p1), off = (p, s) => ({ x: p.x + q.nx * s * k, y: p.y + q.ny * s * k });
    if (i === sel) { g.save(); g.shadowColor = 'rgba(255,180,0,.9)'; g.shadowBlur = 12; line(g, A, B, '#ffcf4a', 18); g.restore(); }
    line(g, A, B, '#fff', 9 * k);
    const ticks = (p, c) => line(g, off(p, -6), off(p, 6), c, 2.4 * k);
    const win = (P0, P1) => { const c = OPC.window; line(g, off(P0, -3.5), off(P1, -3.5), c, 2 * k); line(g, off(P0, 3.5), off(P1, 3.5), c, 2 * k); line(g, P0, P1, c, 1 * k); ticks(P0, c); ticks(P1, c); };
    const door = (P0, P1, hingeAt1) => {
      const c = OPC.door, Hg = hingeAt1 ? P1 : P0, F = hingeAt1 ? P0 : P1, r = hyp(F.x - Hg.x, F.y - Hg.y), tip = { x: Hg.x + q.nx * r, y: Hg.y + q.ny * r };
      ticks(P0, c); ticks(P1, c); line(g, Hg, tip, c, 3 * k);
      const a0 = Math.atan2(tip.y - Hg.y, tip.x - Hg.x), a1 = Math.atan2(F.y - Hg.y, F.x - Hg.x); let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      g.save(); g.strokeStyle = c; g.lineWidth = 1.3 * k; g.setLineDash([4 * k, 3 * k]); g.beginPath(); g.arc(Hg.x, Hg.y, r, a0, a1, d < 0); g.stroke(); g.restore();
    };
    // «левый» край — слева, если стоять в комнате лицом к стене (так же, как в 3D)
    const L1 = q.left1;
    if (o.kind === 'window') win(A, B);
    else if (o.kind === 'door') door(A, B, o.flip ? !L1 : L1);
    else if (o.kind === 'balcony') {
      const dw = Math.min(0.7, q.w * 0.5) / q.w, atB = o.flip ? !L1 : L1, M = atB ? { x: B.x + (A.x - B.x) * dw, y: B.y + (A.y - B.y) * dw } : { x: A.x + (B.x - A.x) * dw, y: A.y + (B.y - A.y) * dw };
      if (atB) { win(A, M); door(M, B, true); } else { door(A, M, false); win(M, B); }
    } else { ticks(A, OPC.arch); ticks(B, OPC.arch); line(g, A, B, OPC.arch, 1.2 * k, 'butt', [5, 4]); }
    if (labels) {
      const txt = OPK[o.kind][1] + ' ' + num(Geo.round(q.w));
      g.save(); g.font = '600 11.5px Manrope,system-ui,sans-serif'; const tw = g.measureText(txt).width;
      // подпись внутри комнаты целиком, не наезжает на стену и цифру длины стены
      const s0 = 12 * k + Math.abs(q.nx) * (tw + 12) / 2 + Math.abs(q.ny) * 9, c = { x: (A.x + B.x) / 2 + q.nx * s0, y: (A.y + B.y) / 2 + q.ny * s0 };
      rrect(g, c.x - tw / 2 - 6, c.y - 9, tw + 12, 18, 9);
      g.fillStyle = o.kind === 'window' || o.kind === 'balcony' ? OPC.window : o.kind === 'door' ? OPC.door : OPC.arch; g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, c.x, c.y + 0.5); g.restore();
    }
  });
}

// ---------- рисование ----------
function drawGrid(g, t, w, h) {
  const step = 0.5, o = t.m({ x: 0, y: 0 });
  g.lineWidth = 1;
  for (let x = Math.floor(o.x / step) * step; t.px(P(x, 0)).x < w; x += step) { const px = t.px(P(x, 0)).x; g.strokeStyle = Math.abs(x - Math.round(x)) < 1e-6 ? GridMajor : GridMinor; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, h); g.stroke(); }
  for (let y = Math.floor(o.y / step) * step; t.px(P(0, y)).y < h; y += step) { const py = t.px(P(0, y)).y; g.strokeStyle = Math.abs(y - Math.round(y)) < 1e-6 ? GridMajor : GridMinor; g.beginPath(); g.moveTo(0, py); g.lineTo(w, py); g.stroke(); }
}
function pathOf(g, p, t, closed) { g.beginPath(); p.forEach((q, i) => { const o = t.px(q); i ? g.lineTo(o.x, o.y) : g.moveTo(o.x, o.y); }); if (closed) g.closePath(); }
function line(g, a, b, color, w, cap = 'butt', dash = null) { g.save(); g.strokeStyle = color; g.lineWidth = w; g.lineCap = cap; if (dash) g.setLineDash(dash); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.restore(); }
function circle(g, o, r, fill, stroke, sw) { g.beginPath(); g.arc(o.x, o.y, r, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = sw || 1; g.stroke(); } }
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function drawShape(g, p, t, closed, stroke, walls) {
  if (!p.length) return;
  pathOf(g, p, t, closed);
  if (closed) { g.fillStyle = PlanFill; g.fill(); }
  if (!walls || !closed) { g.strokeStyle = PlanBlue; g.lineWidth = stroke; g.lineJoin = 'round'; g.stroke(); return; }
  const w = stroke * 1.9;
  p.forEach((_, i) => { const st = walls[i]; if (!st) return; const a = t.px(p[i]), b = t.px(p[(i + 1) % p.length]); if (st.floating) line(g, a, b, 'rgba(255,201,77,.45)', w * 3.2, 'round'); line(g, a, b, st.color, w, 'round'); if (st.shadow) line(g, a, b, '#fff', w * 0.28); });
  const c = t.px(P(avg(p.map(q => q.x)), avg(p.map(q => q.y))));
  p.forEach((_, i) => {
    const st = walls[i]; if (!st || !st.curtain) return;
    const a = t.px(p[i]), b = t.px(p[(i + 1) % p.length]), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let nx = -(b.y - a.y), ny = b.x - a.x; const nl = hyp(nx, ny); if (nl < 1) return; nx /= nl; ny /= nl;
    if ((c.x - mid.x) * nx + (c.y - mid.y) * ny < 0) { nx = -nx; ny = -ny; }
    const off = stroke * 3.2, f = clamp(st.curtainFrac, 0.05, 1), dx = b.x - a.x, dy = b.y - a.y;
    line(g, { x: mid.x - dx * f / 2 + nx * off, y: mid.y - dy * f / 2 + ny * off }, { x: mid.x + dx * f / 2 + nx * off, y: mid.y + dy * f / 2 + ny * off }, st.curtain, stroke * 1.6, 'butt', [stroke * 3, stroke * 1.5]);
  });
}
function drawLabels(g, p, t, closed, selected, walls, lens) {
  const n = closed ? p.length : p.length - 1, c = t.px(P(avg(p.map(q => q.x)), avg(p.map(q => q.y))));
  g.font = '600 12px Manrope,system-ui,sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (let i = 0; i < n; i++) {
    if (Geo.wall(p, i) < 0.01) continue;
    const a = t.px(p[i]), b = t.px(p[(i + 1) % p.length]), len = lens[i] ?? Geo.wall(p, i), mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    let nx = -(b.y - a.y), ny = b.x - a.x; const nl = hyp(nx, ny); nx /= nl; ny /= nl;
    if ((mid.x - c.x) * nx + (mid.y - c.y) * ny < 0) { nx = -nx; ny = -ny; }
    const txt = num(Geo.round(len)) + ' м', tw = g.measureText(txt).width, cx = mid.x + nx * 14, cy = mid.y + ny * 14;
    rrect(g, cx - tw / 2 - 4, cy - 9, tw + 8, 18, 6); g.fillStyle = i === selected ? PlanBlue : '#fff'; g.fill();
    const bc = walls && walls[i] ? walls[i].color : null; g.strokeStyle = bc || 'rgba(47,93,138,.35)'; g.lineWidth = bc ? 2 : 1; g.stroke();
    g.fillStyle = i === selected ? '#fff' : PlanBlue; g.fillText(txt, cx, cy + 0.5);
  }
  g.font = '700 11px Manrope,system-ui,sans-serif';
  p.forEach((q, i) => {
    const o = t.px(q); circle(g, o, 5, '#fff', PlanBlue, 2);
    const dx = o.x - c.x, dy = o.y - c.y, dl = Math.max(1, hyp(dx, dy));
    g.fillStyle = '#8a6a3a'; g.fillText(Geo.letter(i), o.x + dx / dl * 13, o.y + dy / dl * 13);
  });
}
function drawLightIcon(g, look, color, o, r) {
  const sw = Math.max(1, r * 0.28);
  g.save(); g.lineWidth = sw;
  if (look === 'SPOT_SQUARE') { g.fillStyle = '#fff'; g.fillRect(o.x - r, o.y - r, 2 * r, 2 * r); g.strokeStyle = color; g.strokeRect(o.x - r, o.y - r, 2 * r, 2 * r); g.fillStyle = color; g.fillRect(o.x - r * .45, o.y - r * .45, r * .9, r * .9); }
  else if (look === 'SPOT_DOUBLE') { rrect(g, o.x - r * 1.9, o.y - r, r * 3.8, r * 2, r); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = color; g.stroke(); circle(g, { x: o.x - r * .9, y: o.y }, r * .5, color); circle(g, { x: o.x + r * .9, y: o.y }, r * .5, color); }
  else if (look === 'BH10') { circle(g, o, r * 1.25, '#fff', color, sw * .8); circle(g, o, r * .62, '#ffe9a8', color, sw * .8); }
  else if (look === 'VENT') { circle(g, o, r * 1.1, '#fff', '#1c1c1c', sw * 1.1); }
  else if (look === 'CUP') { circle(g, o, r * .8, '#1c1c1c'); circle(g, o, r * .35, '#fff3c4'); }
  else if (look === 'LINEAR') { rrect(g, o.x - r * 1.6, o.y - r * .45, r * 3.2, r * .9, r * .3); g.fillStyle = '#fffbe6'; g.fill(); g.strokeStyle = '#1c1c1c'; g.lineWidth = sw * .8; g.stroke(); }
  else if (look === 'POINT') { g.beginPath(); g.moveTo(o.x, o.y - r * 1.2); g.lineTo(o.x + r * 1.2, o.y); g.lineTo(o.x, o.y + r * 1.2); g.lineTo(o.x - r * 1.2, o.y); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = color; g.stroke(); circle(g, o, r * .4, color); }
  else if (look === 'CHANDELIER') { for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, q = { x: o.x + r * 1.5 * Math.cos(a), y: o.y + r * 1.5 * Math.sin(a) }; line(g, o, q, color, sw); circle(g, q, r * .5, '#fff', color, sw); } circle(g, o, r * .6, color); }
  else { circle(g, o, r, '#fff', color, sw); circle(g, o, r * .45, color); if (look !== 'SPOT') line(g, { x: o.x - r, y: o.y }, { x: o.x + r, y: o.y }, color, sw * .7); }
  g.restore();
}
function drawTracks(g, tracks, prices, t, k, selected) {
  const byId = Object.fromEntries(prices.map(p => [p.id, p]));
  tracks.forEach((trk, i) => {
    if (trk.pts.length < 2) return;
    const it = byId[trk.trackId], look = it?.look, surface = look === 'TRACK_SURFACE', w = (surface ? 4 : 3) * k;
    const stroke = (col, lw, cap = 'butt', join = 'miter', dash = null) => { g.save(); pathOf(g, trk.pts, t, trk.closed); g.strokeStyle = col; g.lineWidth = lw; g.lineCap = cap; g.lineJoin = join; if (dash) g.setLineDash(dash); g.stroke(); g.restore(); };
    if (i === selected) stroke('rgba(255,201,77,.7)', w * 3.2, 'round', 'round');
    if (it?.category === 'CURTAIN') { stroke(curtainColor(prices, trk.trackId), w, 'butt', 'miter', [10 * k + 4, 6 * k + 3]); return; }
    if (look === 'LIGHT_LINE') { stroke('rgba(255,233,168,.55)', w * 2.6); stroke('#8a7a50', w * 1.2); stroke('#fffdf2', w * .8); return; }
    stroke('#1c1c1c', w, 'square'); if (surface) stroke('#6b6b6b', w * .25);
    const lamp = byId[trk.lampId]; if (!lamp) return;
    for (const [p, dir] of Trk.lampPoints(trk)) {
      const o = t.px(p);
      if (lamp.look === 'LINEAR') { const half = Math.max(0.3 * t.scale, 6 * k); line(g, { x: o.x - dir[0] * half, y: o.y - dir[1] * half }, { x: o.x + dir[0] * half, y: o.y + dir[1] * half }, 'rgba(255,243,196,.5)', w * 2.6, 'round'); line(g, { x: o.x - dir[0] * half, y: o.y - dir[1] * half }, { x: o.x + dir[0] * half, y: o.y + dir[1] * half }, '#fffdf2', w * .9); }
      else drawLightIcon(g, lamp.look, '#1c1c1c', o, 6 * k);
    }
  });
}
function drawMarks(g, lights, prices, t, r) { const byId = Object.fromEntries(prices.map(p => [p.id, p])); lights.forEach(l => { const p = byId[l.id]; if (p) drawLightIcon(g, p.look, lightColor(prices, p.id), t.px(l), r); }); }
function dimLine(g, t, p1, p2, c0, bright) {
  const a = t.px(p1), b = t.px(p2), len = hyp(b.x - a.x, b.y - a.y); if (len < 1) return;
  g.save(); g.globalAlpha = bright ? 1 : 0.28;
  const w = bright ? 1.6 : 1.1, nx = -(b.y - a.y) / len * 4, ny = (b.x - a.x) / len * 4;
  line(g, a, b, c0, w); line(g, { x: a.x + nx, y: a.y + ny }, { x: a.x - nx, y: a.y - ny }, c0, w); line(g, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, c0, w);
  const txt = String(Math.round(hyp(p2.x - p1.x, p2.y - p1.y) * 100)); g.font = `700 ${bright ? 11 : 10}px Manrope,system-ui,sans-serif`;
  const tw = g.measureText(txt).width, th = 14, mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, horiz = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const tl = horiz ? { x: mid.x - tw / 2, y: mid.y - th - 2 } : { x: mid.x + 3, y: mid.y - th / 2 };
  rrect(g, tl.x - 2, tl.y, tw + 4, th, 3); g.fillStyle = `rgba(255,255,255,${bright ? .92 : .6})`; g.fill(); if (bright) { g.strokeStyle = c0; g.lineWidth = .8; g.stroke(); }
  g.fillStyle = c0; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(txt, tl.x, tl.y + th / 2 + .5);
  g.restore();
  return { x: tl.x + tw / 2, y: tl.y + th / 2 };
}
function setupCanvas(cv) {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 300, h = cv.clientHeight || 200;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h];
}
// Статичная картинка комнаты (список комнат, страница комнаты)
function drawRoomPlan(cv, room, prices, small) {
  const [g, w, h] = setupCanvas(cv);
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  if (!R.hasShape(room)) { g.fillStyle = '#9aa3ad'; g.font = '600 12px Manrope,system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(small ? 'нет чертежа' : 'Нажмите, чтобы начертить комнату', w / 2, h / 2); return; }
  const t = fitTf(room.shape, w, h, small ? 8 : 34);
  if (!small) drawGrid(g, t, w, h);
  const ws = wallStylesOf(room.shape, room.wallProfiles, room.wallCurtains, room.wallLens, prices, room.profileId);
  drawShape(g, room.shape, t, true, small ? 1.5 : 2.5, ws);
  drawOpenings(g, room.shape, room.openings, t, -1, false, small ? 0.45 : 1);
  if (!small) drawLabels(g, room.shape, t, true, -1, ws, room.wallLens);
  drawTracks(g, room.tracks, prices, t, small ? .4 : 1, -1);
  drawMarks(g, room.lights, prices, t, small ? 2.5 : 7);
}

// ---------- редактор ----------
let PE = null;
function openPlan(eid, rid, mode = 0) {
  const e = est(eid), room = e && e.rooms.find(r => r.id === rid); if (!room) return;
  PE = {
    eid, rid, pts: room.shape.length >= 3 ? room.shape.map(q => ({ ...q })) : [], drawing: room.shape.length < 3,
    wl: room.wallLens.slice(), wp: room.wallProfiles.slice(), wc: room.wallCurtains.slice(), lt: room.lights.map(l => ({ ...l })), tr: room.tracks.map(t => ({ ...t, pts: t.pts.map(q => ({ ...q })) })),
    op: Array.isArray(room.openings) ? room.openings.map(o => ({ ...o })) : null, selOp: -1, opType: 'window',
    mode, selWall: -1, selCorner: -1, newCorner: -1, selLight: -1, selByTap: false, selTrack: -1, preview: null, allRulers: false,
    lightType: null, trackType: null, lampType: null, curtainType: null, history: [], view: { k: 1, dx: 0, dy: 0 }, frozen: null, hint: '',
    room0: room, dirs: null, dg: Diag.clean(room.shape.length, room.diags), dgOpen: false, dgList: null, dgSel: null,
  };
  const lampDef = PXC().find(p => p.look === 'CUP'); PE.lampType = lampDef ? lampDef.id : null;
  push({ t: 'plan', eid, rid });
}
const peRoom = () => { const e = est(PE.eid); return e && e.rooms.find(r => r.id === PE.rid); };
const peDefProfile = () => (peRoom()?.profileId) ?? PXC().find(p => p.category === 'PROFILE')?.id ?? null;
const fixN = (n, a, d = null) => Array.from({ length: n }, (_, i) => a[i] ?? d);
function peSave() {
  const p = PE.pts; if (p.length < 3) return;
  const e = est(PE.eid), r = peRoom(); if (!r) return;
  const corner = PXC().find(x => x.id === 'e_corner'); if (corner) r.quantities[corner.id] = Math.max(0, p.length - 4);
  const [np, nl, nk] = Tracks.normalizeScene(p, PE.lt, PE.tr);
  Object.assign(r, { useShape: true, shape: np, wallProfiles: fixN(p.length, PE.wp, peDefProfile()), wallCurtains: fixN(p.length, PE.wc), tracks: nk, wallLens: fixN(p.length, PE.wl), diags: Diag.clean(p.length, PE.dg).map(d => ({ ...d })), openings: PE.op ? PE.op.filter(o => o.wall < p.length).map(o => ({ ...o })) : null });
  withLights(r, nl, PXC()); touchEst(e);
}
const peSnap = () => JSON.parse(JSON.stringify({ pts: PE.pts, wp: PE.wp, wc: PE.wc, lt: PE.lt, tr: PE.tr, wl: PE.wl, op: PE.op, dg: PE.dg }));
function peSet(o, record = true) {
  if (record) { PE.history.push(peSnap()); if (PE.history.length > 60) PE.history.shift(); }
  Object.assign(PE, o);
  if (PE.pts.length >= 3) { const [np, nl, nk] = Tracks.normalizeScene(PE.pts, PE.lt, PE.tr); PE.pts = np; PE.lt = nl; PE.tr = nk; }
  peSave(); peRender();
}
function peUndo() { const h = PE.history.pop(); if (!h) return; Object.assign(PE, h); if (PE.selTrack >= PE.tr.length) PE.selTrack = -1; if (PE.selOp >= (PE.op || []).length) PE.selOp = -1; PE.selLight = -1; PE.dgList = null; peSave(); peRender(); }
function peSplitAt(i) {
  const n = PE.pts.length, w = fixN(n, PE.wp, peDefProfile()), c = fixN(n, PE.wc), l = fixN(n, PE.wl);
  w.splice(i + 1, 0, w[i]); if (c[i]) c[i] = { ...c[i], length: null }; c.splice(i + 1, 0, c[i]); l[i] = null; l.splice(i + 1, 0, null);
  const np = Geo.splitWall(PE.pts, i), sp = Geo.wall(np, i);
  const op = PE.op && PE.op.map(o => o.wall > i ? { ...o, wall: o.wall + 1 } : o.wall === i && o.u > sp ? { ...o, wall: i + 1, u: Geo.round(o.u - sp, 0.001) } : o);
  PE.dirs = null; PE.dgList = null; peSet({ pts: np, wp: w, wc: c, wl: l, op, dg: Diag.splitAt(PE.dg, i) }); PE.newCorner = i + 1; PE.selWall = -1; peRender();
}
function peSetLen(i, v) {
  const typed = fixN(PE.pts.length, PE.wl), l = typed.slice(); l[i] = Geo.round(v, 0.001);
  const fixed = Geo.lens(PE.pts, typed).map((x, k) => k === i ? null : x);
  const dirs = peDirs(l), [np, nl, nk] = Tracks.setWallKeep(PE.pts, PE.lt, PE.tr, i, v, fixed), sq = peSquare(np, l, dirs);
  const f = PE.dg.length ? Diag.fit(sq || np, l, PE.dg) : null; // измеренные диагонали важнее прямых углов
  peSet({ pts: f ? f.pts : sq || np, lt: nl, tr: nk, wl: l });
}
// 3.34: вписали (v, м) или убрали (null) измеренную диагональ — углы подстраиваются, длины стен не меняются
function peSetDiag(a, b, v) {
  const wl = fixN(PE.pts.length, PE.wl), full = wl.every(x => x != null), was = Diag.drawn(PE.pts, { a, b }), dg = PE.dg.filter(d => !(d.a === a && d.b === b));
  if (v == null) {
    const f = dg.length ? Diag.fit(PE.pts, wl, dg) : null, sq = dg.length ? null : peSquare(PE.pts, wl, peDirs(wl));
    peSet({ dg, pts: f ? f.pts : sq || PE.pts }); return true;
  }
  dg.push({ a, b, len: v }); dg.sort((x, y) => x.a - y.a || x.b - y.b);
  const f = Diag.fit(PE.pts, wl, dg);
  if (!f || f.err > 0.3) { toast('Такой диагонали при этих стенах быть не может. Проверьте размер.'); return false; }
  peSet({ dg, pts: f.pts });
  if (full && Math.abs(v - was) > 0.3) toast('Размер сильно отличается от чертежа. Проверьте, нет ли ошибки в цифре.');
  return true;
}
const dgPairs = () => { if (!PE.dgList) PE.dgList = Diag.suggest(PE.pts, PE.dg); PE.dg.forEach(d => { if (!PE.dgList.some(q => q.a === d.a && q.b === d.b)) PE.dgList.push({ a: d.a, b: d.b }); }); return PE.dgList; };
const dgLen = q => PE.dg.find(d => d.a === q.a && d.b === q.b)?.len ?? null;
// что сказать мастеру под списком: [вид, текст]
function dgStatus() {
  const wl = fixN(PE.pts.length, PE.wl), c = Diag.conflict(PE.pts, wl, PE.dg);
  if (c) return ['bad', `Размеры не сходятся: диагональ ${Diag.name(c.d)} по остальным размерам ${num(Geo.round(c.want))} м, а вписано ${num(Geo.round(c.d.len))} м. Перемерьте диагонали и стены.`];
  if (!PE.dg.length) return ['', 'Впишите диагонали, которые замерили рулеткой, в метрах. Форма комнаты и площадь подстроятся, длины стен не изменятся.'];
  if (wl.some(x => x == null)) return ['', 'Впишите ещё длины всех стен, тогда форма будет точной.'];
  const left = PE.pts.length - 3 - PE.dg.length;
  if (left > 0) return ['', `Для точной формы впишите ещё диагонали: ${left}`];
  return left === 0 ? ['ok', 'Форма комнаты точная. Впишите ещё одну диагональ, чтобы проверить замеры.'] : ['ok', 'Размеры сходятся, форма комнаты точная.'];
}
// 3.33: как шли стены до правки длин. Пока длины вписывают по одной, рисунок временно перекашивается — направления помним
function peDirs(l) {
  const n = PE.pts.length, d = Geo.dirs(PE.pts); if (d) return PE.dirs = d;
  if (PE.dirs && PE.dirs.length === n) return PE.dirs;
  const w = Geo.dirs(PE.pts, 40); if (!w || l.some(v => v == null)) return null;
  const s = k => l.reduce((a, v, i) => a + (w[i] === k ? v : w[i] === k + 2 ? -v : 0), 0); return Math.abs(s(0)) <= 0.05 && Math.abs(s(1)) <= 0.05 ? w : null;
}
// вписаны длины всех стен — углы ставим прямыми, чтобы площадь была верной (сами длины не меняются)
function peSquare(np, l, dirs) {
  if (!dirs || l.some(v => v == null)) return null; const q = Geo.squareFit(l, dirs); if (!q) return null;
  const c = p => P(avg(p.map(o => o.x)), avg(p.map(o => o.y))), a = c(np), b = c(q); return q.map(o => P(o.x + a.x - b.x, o.y + a.y - b.y));
}
function peAligned() {
  if (PE.dg.length) return [PE.pts, PE.lt, PE.tr]; // форма по замерам — выравнивать нельзя
  const typed = fixN(PE.pts.length, PE.wl), sq = peSquare(PE.pts, typed, peDirs(typed)); if (sq) return Tracks.normalizeScene(sq, PE.lt, PE.tr);
  let sc = [Geo.straighten(PE.pts), PE.lt, PE.tr]; const done = typed.map(() => null);
  typed.forEach((v, i) => { if (v != null) { sc = Tracks.setWallKeep(sc[0], sc[1], sc[2], i, v, done); done[i] = v; } });
  return sc;
}
function peCloseLights(np) { const r = peRoom(); return (!PE.lt.length && !r.useShape) ? Lights.fromQuantities({ ...r, useShape: true, shape: np, lights: [] }, PXC()) : Lights.relayoutAll({ useShape: true, shape: np, lights: PE.lt }, PXC()); }
function peSelDims() {
  const k = PE.selLight, pts = PE.pts;
  if (k >= 0 && k < PE.lt.length) {
    const l = PE.lt[k], look = PXC().find(p => p.id === l.id)?.look;
    const raw = look === 'CHANDELIER' ? Lights.cornerDims(pts, l) : (look !== 'VENT' && PE.allRulers) ? Lights.crossDims(pts, PE.lt.filter((_, i) => i !== k), l) : Lights.rulers(pts, l).map(r => [P(l.x, l.y), r[1]]);
    const c = (look === 'CHANDELIER' || look === 'VENT') ? DimBig : DimSpot;
    return raw.map(([a, b]) => ({ a, b, color: c, edit: Math.abs(a.x - l.x) < 1e-9 && Math.abs(a.y - l.y) < 1e-9 }));
  }
  const j = PE.selTrack;
  if (j >= 0 && j < PE.tr.length && !Tracks.isCurtainT(PE.tr[j], PXC())) return Tracks.wallDims(pts, PE.tr[j]).map(([a, b]) => ({ a, b, color: DimTrack, edit: true }));
  return [];
}
function peApplyDim(sd, v) {
  const d = hyp(sd.b.x - sd.a.x, sd.b.y - sd.a.y); if (d < 1e-6 || v < 0) return;
  const ux = (sd.b.x - sd.a.x) / d, uy = (sd.b.y - sd.a.y) / d, mv = d - v, k = PE.selLight;
  if (k >= 0 && k < PE.lt.length) { const q = P(Geo.round(PE.lt[k].x + ux * mv, 0.001), Geo.round(PE.lt[k].y + uy * mv, 0.001)); if (Lights.inside(PE.pts, q)) { const lt = PE.lt.slice(); lt[k] = { ...lt[k], ...q }; peSet({ lt }); } return; }
  const j = PE.selTrack; if (j >= 0) { const moved = Tracks.shift(PE.tr[j], ux * mv, uy * mv); if (Tracks.fitsT(PE.pts, moved)) { const tr = PE.tr.slice(); tr[j] = moved; peSet({ tr }); } }
}
const placeable = () => PXC().filter(Lights.placeable);
// софиты, люстры и вытяжки — отдельные вкладки (1, 4, 5)
const isLightMode = m => m === 1 || m === 4 || m === 5;
const lightItems = m => placeable().filter(p => m === 4 ? p.look === 'CHANDELIER' : m === 5 ? p.look === 'VENT' : p.look !== 'CHANDELIER' && p.look !== 'VENT');
const lookOfId = id => PXC().find(p => p.id === id)?.look;
const ltCount = m => PE.lt.filter(l => { const lk = lookOfId(l.id); return m === 4 ? lk === 'CHANDELIER' : m === 5 ? lk === 'VENT' : lk !== 'CHANDELIER' && lk !== 'VENT'; }).length;
const LM = { 1: ['Софиты', 'софит', 'Ставлю'], 4: ['Люстры', 'люстру', 'Ставлю'], 5: ['Вытяжки', 'вытяжку', 'Ставлю'] };
const trackItems = () => PXC().filter(p => Tracks.isTrack(p) && !p.offPlan);
const lampItems = () => PXC().filter(p => Tracks.isLamp(p) && !p.offPlan);
const curtainItems = () => PXC().filter(p => p.category === 'CURTAIN' && !p.offPlan);
const curType = m => isLightMode(m) ? PE.lightType : m === 3 ? PE.curtainType : PE.trackType;
function ensureType(m) {
  const cur = curType(m); if (cur) return cur;
  const list = isLightMode(m) ? lightItems(m) : m === 3 ? curtainItems() : trackItems(); const id = list[0]?.id || null;
  if (isLightMode(m)) PE.lightType = id; else if (m === 3) PE.curtainType = id; else PE.trackType = id; return id;
}

// ---------- экран ----------
function vPlan() {
  const r = peRoom(); if (!r) return back();
  hd.innerHTML = HB(r.name, `<button class="ib" data-pa="undo" aria-label="Отменить" ${PE.history.length ? '' : 'disabled style="opacity:.35"'}>${I.undo}</button><button class="chip on" data-pa="done">Готово</button>`);
  mn.innerHTML = `<div class="planbox" id="planbox"><canvas id="pcv"></canvas><div id="povl"></div></div><div id="pctl" class="col" style="gap:8px"></div>`;
  const cv = document.getElementById('pcv'); bindPlanGestures(cv);
  peRender();
}
function peRender() {
  if (!PE || top_()?.t !== 'plan') return;
  const cv = document.getElementById('pcv'); if (!cv) return;
  drawPlan(cv); peControls();
  const u = hd.querySelector('[data-pa=undo]'); if (u) { u.disabled = !PE.history.length; u.style.opacity = PE.history.length ? 1 : .35; }
}
// Размер окна меняется и от клавиатуры: перерисовываем только чертёж. Панель с полями не трогаем —
// иначе поле ввода создаётся заново, теряет фокус, и клавиатура сразу закрывается (Android)
function peResize() { const cv = document.getElementById('pcv'); if (PE && cv) drawPlan(cv); }
function peBaseTf(w, h) { return PE.drawing ? drawTf(w, h, 34) : fitTf(PE.pts, w, h, 34); }
function peTf(cv) { return PE.frozen || applyView(peBaseTf(cv.clientWidth, cv.clientHeight), PE.view); }
function drawPlan(cv) {
  const [g, w, h] = setupCanvas(cv);
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  const pts = PE.pts;
  PE.dimHits = [];
  if (PE.drawing) {
    const t = applyView(drawTf(w, h, 34), PE.view);
    drawGrid(g, t, w, h); drawShape(g, pts, t, false, 2.5);
    if (pts.length >= 2) drawLabels(g, pts, t, false, -1, null, []);
    pts.forEach((q, i) => circle(g, t.px(q), i === 0 ? 8 : 5, i === 0 ? '#b0874b' : PlanBlue));
    g.fillStyle = '#888'; g.font = '11px Manrope,system-ui'; g.textAlign = 'left'; g.fillText('клетка = 50 см', 8, h - 10);
    return;
  }
  if (pts.length < 3) return;
  const t = peTf(cv);
  drawGrid(g, t, w, h);
  const ws = wallStylesOf(pts, PE.wp, PE.wc, PE.wl, PXC(), peDefProfile());
  if (PE.selWall >= 0 && PE.selWall < pts.length && !PE.frozen) line(g, t.px(pts[PE.selWall]), t.px(pts[(PE.selWall + 1) % pts.length]), '#ffc94d', 12, 'round');
  drawShape(g, pts, t, true, 2.5, ws);
  drawOpenings(g, pts, PE.op, t, PE.mode === 6 ? PE.selOp : -1, PE.mode === 6);
  drawLabels(g, pts, t, true, PE.selWall, ws, PE.wl);
  drawTracks(g, PE.tr, PXC(), t, 1, PE.selTrack);
  if (PE.mode === 0 && (PE.dgOpen || PE.dg.length)) (PE.dgOpen ? dgPairs() : PE.dg).forEach(q => {
    const v = dgLen(q), sel = PE.dgOpen && PE.dgSel === q.a + '-' + q.b, a = t.px(pts[q.a]), b = t.px(pts[q.b]), c = v != null ? DimDiag : '#8b95a1';
    if (sel) line(g, a, b, 'rgba(255,201,77,.75)', 9, 'round');
    line(g, a, b, c, v != null ? 1.8 : 1.2, 'butt', v != null ? [9, 5] : [3, 5]);
    if (v == null && !sel) return;
    const txt = v != null ? num(Geo.round(v)) + ' м' : Diag.name(q); g.save(); g.font = '700 11.5px Manrope,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(txt).width, x = a.x + (b.x - a.x) * .36, y = a.y + (b.y - a.y) * .36; // не посередине: там диагонали пересекаются
    rrect(g, x - tw / 2 - 4, y - 8, tw + 8, 16, 5); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = c; g.lineWidth = 1; g.stroke(); g.fillStyle = c; g.fillText(txt, x, y + .5); g.restore();
  });
  if (PE.preview) {
    const pv = PE.preview, trk = PE.mode === 3 ? Tracks.make(PE.curtainType || '', pv, false, null, PXC()) : Tracks.make(PE.trackType || '', pv, pv.length > 2, PE.lampType, PXC());
    drawTracks(g, [trk], PXC(), t, 1, 0);
    const o = t.px(pv[pv.length - 1]); g.font = '700 13px Manrope,system-ui'; g.fillStyle = '#8a6a3a'; g.textAlign = 'left'; g.fillText(num(Geo.round(Trk.length(trk))) + ' м', o.x + 8, o.y - 10);
  }
  drawMarks(g, PE.lt, PXC(), t, 7);
  const looks = Object.fromEntries(PXC().map(p => [p.id, p.look])), big = l => looks[l.id] === 'CHANDELIER' || looks[l.id] === 'VENT';
  const sLight = PE.selLight >= 0 && PE.selLight < PE.lt.length ? PE.selLight : null;
  const sTrack = PE.selTrack >= 0 && PE.selTrack < PE.tr.length && !Tracks.isCurtainT(PE.tr[PE.selTrack], PXC()) ? PE.selTrack : null;
  const dim = sLight != null || sTrack != null;
  if (PE.allRulers && !dim) {
    Lights.dimensionChains(pts, PE.lt.filter(l => !big(l))).forEach(([a, b]) => dimLine(g, t, a, b, DimSpot, true));
    PE.lt.filter(big).forEach(l => (looks[l.id] === 'CHANDELIER' ? Lights.cornerDims(pts, l) : Lights.rulers(pts, l).map(r => [l, r[1]])).forEach(([a, b]) => dimLine(g, t, a, b, DimBig, true)));
    PE.tr.filter(k => !Tracks.isCurtainT(k, PXC())).forEach(k => Tracks.wallDims(pts, k).forEach(([a, b]) => dimLine(g, t, a, b, DimTrack, true)));
  }
  if (sLight != null) circle(g, t.px(PE.lt[sLight]), 11, null, '#e0a100', 2);
  if (dim) peSelDims().forEach(sd => { const c = dimLine(g, t, sd.a, sd.b, sd.color, true); if (c && sd.edit) PE.dimHits.push({ c, sd }); });
  if (PE.mode === 6 && PE.op && PE.selOp >= 0 && PE.selOp < PE.op.length && !PE.frozen) { // размеры до углов стены
    const q = opGeo(pts, PE.op[PE.selOp]);
    if (q) { const s = 18 / t.scale, o = p => P(p.x + q.nx * s, p.y + q.ny * s); dimLine(g, t, o(q.a), o(q.p0), '#c98a00', true); dimLine(g, t, o(q.p1), o(q.b), '#c98a00', true); }
  }
  if (PE.selCorner >= 0 && PE.selCorner < pts.length) { g.save(); g.setLineDash([6, 6]); circle(g, t.px(pts[PE.selCorner]), 12, null, '#b0874b', 2); g.restore(); }
  if (PE.newCorner >= 0 && PE.newCorner < pts.length) circle(g, t.px(pts[PE.newCorner]), 13, '#ffc94d', '#1c1c1c', 2);
}
function peOverlay() {
  const o = document.getElementById('povl'); if (!o) return;
  const pts = PE.pts, m = PE.mode;
  let html = '';
  if (!PE.drawing && m === 6) html += `<div class="placing"><span class="tap" data-pa="opTypeSheet">Ставлю: <b>${OPK[PE.opType][0]}</b> ▾</span><button data-pa="modeOff" aria-label="Выключить режим">✕</button></div>`;
  if (!PE.drawing && m >= 1 && m <= 5) {
    const id = curType(m), it = PXC().find(p => p.id === id);
    html += `<div class="placing"><span class="tap" data-pa="typeSheet">${isLightMode(m) ? 'Ставлю' : 'Рисую'}: <b>${esc(it ? shortName(it.name) : 'выберите вид')} ▾</b></span><button data-pa="modeOff" aria-label="Выключить режим">✕</button></div>`;
  }
  if (!PE.drawing && pts.length >= 3 && PE.newCorner < 0) html += `<div class="stat">S (площадь) = ${num(Geo.round(Geo.area(pts)))} м²<br>P (периметр) = ${num(Geo.round(Geo.lens(pts, PE.wl).reduce((a, b) => a + b, 0)))} м</div>`;
  if (PE.newCorner >= 0) html += `<div class="hintb">Тяните жёлтый угол пальцем</div>`;
  if (!PE.drawing && pts.length >= 3) { const al = peAligned()[0]; if (al.some((q, i) => Math.abs(q.x - pts[i].x) > 0.002 || Math.abs(q.y - pts[i].y) > 0.002)) html += `<button class="alignb" data-pa="align">Выровнять рисунок</button>`; }
  if (PE.drawing) html += `<div class="hintb">${pts.length ? 'Нажимайте по углам комнаты по порядку' : 'Нажмите, где первый угол комнаты'}</div>`;
  o.innerHTML = html;
}
function peControls() {
  peOverlay();
  const c = document.getElementById('pctl'); if (!c) return;
  // правят диагонали: поля не перерисовываем, иначе на телефоне закроется клавиатура
  if (PE.dgKeep && c.querySelector('#dgSt')) {
    dgPairs().forEach(q => { const k = q.a + '-' + q.b, v = dgLen(q), i = c.querySelector(`[data-dg="${k}"]`), s = c.querySelector(`[data-dgs="${k}"]`), x = c.querySelector(`[data-dgx="${k}"]`); if (!i) return; if (i !== document.activeElement) i.value = v != null ? numTxt(v) : ''; s.textContent = dgHint(q); x.style.visibility = v != null ? '' : 'hidden'; });
    const [k, t] = dgStatus(), st = c.querySelector('#dgSt'); st.className = 'dgst ' + k; st.textContent = t; const h = c.querySelector('[data-pa=diags]'); if (h) h.textContent = dgChip(); return;
  }
  const pts = PE.pts;
  if (PE.drawing) {
    c.innerHTML = `<div class="row" style="gap:8px"><button class="btn t f1" data-pa="dropPt" ${pts.length ? '' : 'disabled'}>Убрать точку</button><button class="btn p f1" data-pa="closeShape" ${pts.length >= 4 ? '' : 'disabled'}>Замкнуть</button></div>
    <p class="sm" style="margin:0">Обойдите комнату по углам. Замкнуть можно от 4 углов — или нажмите по первой (коричневой) точке. Размеры стен потом впишете точно. Двумя пальцами — увеличить и сдвинуть.</p>`;
    return;
  }
  let bar = '';
  const sw = PE.selWall, so = PE.mode === 6 && PE.op ? PE.op[PE.selOp] : null, sq = so && opGeo(pts, so);
  if (sq) {
    const two = so.kind === 'door' || so.kind === 'balcony';
    bar = `<div class="pbar opbar"><div class="row" style="gap:6px"><b class="f1"><span>${OPK[so.kind][0]}</span> · ${Geo.wallName(pts, so.wall)}</b>${two ? '<button class="chip" data-pa="opFlip" aria-label="Другая сторона">⇄</button>' : ''}<button class="ib red" data-pa="delOp" aria-label="Удалить">${I.del}</button><button class="ib" data-pa="closeBar" aria-label="Закрыть">✕</button></div>
      <div class="row" style="gap:5px;flex-wrap:wrap"><span class="sm">Ширина</span><button class="qb" data-pa="opWm" aria-label="Уже">−</button><input class="in lenin" id="opW" inputmode="decimal" value="${numTxt(Geo.round(sq.w))}"><button class="qb" data-pa="opWp" aria-label="Шире">+</button><span class="sm">Высота</span><input class="in lenin" id="opH" inputmode="decimal" value="${numTxt(Geo.round(so.h))}"></div>
      <div class="row" style="gap:5px;flex-wrap:wrap"><span class="sm">От угла ${Geo.letter(so.wall)}</span><input class="in lenin" id="opA" inputmode="decimal" value="${numTxt(Geo.round(sq.u - sq.w / 2))}">${so.kind === 'window' ? `<span class="sm">От пола</span><input class="in lenin" id="opV" inputmode="decimal" value="${numTxt(Geo.round(so.v))}">` : ''}<span class="sm">м</span></div></div>`;
  } else if (sw >= 0 && sw < pts.length) {
    const len = PE.wl[sw] ?? Geo.wall(pts, sw), cur = PE.wp[sw] ?? peDefProfile(), prof = PXC().find(p => p.id === cur), cu = PE.wc[sw], cuItem = cu && PXC().find(p => p.id === cu.id);
    bar = `<div class="pbar wallbar"><div class="row" style="gap:4px;flex-wrap:nowrap"><div class="col" style="flex:none"><span class="sm">Стена</span><b class="nw">${Geo.wallName(pts, sw)}</b></div>
      <button class="qb" data-pa="wallMinus" aria-label="Короче">−</button><input class="in lenin" id="wallLen" inputmode="decimal" value="${numTxt(Geo.round(len))}"><button class="qb" data-pa="wallPlus" aria-label="Длиннее">+</button>
      <span class="f1"></span><button class="chip on nw" data-pa="addCorner" style="flex:none">+ Угол</button><button class="ib" data-pa="closeBar" aria-label="Закрыть">✕</button></div>
      <div class="row" style="gap:6px;flex-wrap:wrap"><label class="selwrap"><span class="dot" style="background:${styleOf(PXC(), cur).color}"></span><select id="wallProf">${PXC().filter(p => p.category === 'PROFILE').map(p => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(shortName(p.name))}</option>`).join('')}${SHOP_OPT()}</select></label>
      <button class="chip" data-pa="wallCurtain">${cuItem ? 'Подшторник: ' + esc(shortName(cuItem.name)) : '+ подшторник'}</button></div></div>`;
  } else if (PE.selLight >= 0 && PE.selLight < PE.lt.length) {
    const l = PE.lt[PE.selLight], dims = peSelDims();
    bar = `<div class="pbar"><div class="row" style="gap:6px"><label class="selwrap f1"><select id="lightSelType">${placeable().map(p => `<option value="${esc(p.id)}" ${p.id === l.id ? 'selected' : ''}>${esc(shortName(p.name))}</option>`).join('')}${SHOP_OPT()}</select></label>
      <button class="ib red" data-pa="delLight" aria-label="Удалить софит">${I.del}</button><button class="ib" data-pa="closeBar" aria-label="Закрыть">✕</button></div>
      ${dims.filter(d => d.edit).length ? `<div class="row" style="gap:6px;flex-wrap:wrap"><span class="sm">до стен, см:</span>${dims.map((d, i) => d.edit ? `<button class="chip" data-dim="${i}" style="color:${d.color}">${Math.round(hyp(d.b.x - d.a.x, d.b.y - d.a.y) * 100)}</button>` : '').join('')}</div>` : ''}</div>`;
  } else if (PE.selTrack >= 0 && PE.selTrack < PE.tr.length) {
    const k = PE.tr[PE.selTrack], it = PXC().find(p => p.id === k.trackId), lamp = PXC().find(p => p.id === k.lampId), len = Geo.round(Trk.length(k));
    bar = `<div class="pbar"><div class="row" style="gap:6px"><span class="f1 sm b">${esc(it ? shortName(it.name) : 'Трек')}</span><button class="ib red" data-pa="delTrack" aria-label="Удалить">${I.del}</button><button class="ib" data-pa="closeBar" aria-label="Закрыть">✕</button></div>
      <div class="row" style="gap:6px"><button class="qb" data-pa="trMinus" aria-label="Короче">−</button><input class="in lenin" id="trackLen" inputmode="decimal" value="${numTxt(len)}"><button class="qb" data-pa="trPlus" aria-label="Длиннее">+</button><span class="sm">м</span>
      ${lamp ? `<span class="f1"></span><span class="sm">${esc(shortName(lamp.name))}</span><button class="qb" data-pa="lampMinus">−</button><b>${k.lamps}</b><button class="qb" data-pa="lampPlus">+</button>` : ''}</div></div>`;
  }
  const nT = PE.tr.filter(t => !Tracks.isCurtainT(t, PXC())).length, nC = fixN(pts.length, PE.wc).filter(Boolean).length + PE.tr.filter(t => Tracks.isCurtainT(t, PXC())).length;
  const chip = (m, t) => `<button class="chip mode ${PE.mode === m ? 'amber' : ''}" data-mode="${m}">${t}</button>`;
  let panel = '';
  const opt = (list, sel, none) => (none ? `<option value="">${none}</option>` : '') + list.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${p.shop ? '🟠 ' : ''}${esc(shortName(p.name))}</option>`).join('') + SHOP_OPT();
  if (isLightMode(PE.mode)) {
    const n = PE.lightType ? PE.lt.filter(l => l.id === PE.lightType).length : 0;
    panel = `<div class="row" style="gap:6px"><label class="selwrap f1"><select id="lightPick">${opt(lightItems(PE.mode), PE.lightType, 'Не выбрано — выберите вид')}</select></label>
      ${PE.lightType ? `<button class="qb" data-pa="cntMinus">−</button><b style="min-width:24px;text-align:center">${n}</b><button class="qb" data-pa="cntPlus">+</button>` : ''}</div>
      <p class="sm" style="margin:0">Выберите вид и нажимайте по чертежу — софит встанет туда. Нажмите на софит, чтобы выбрать: его можно двигать пальцем, вписать размер или удалить. Кнопки − / + расставляют выбранный вид ровно по комнате.</p>`;
  } else if (PE.mode === 2) {
    const tt = PXC().find(p => p.id === PE.trackType), needLamp = tt && tt.look !== 'LIGHT_LINE';
    panel = `<label class="selwrap"><select id="trackPick">${opt(trackItems(), PE.trackType, 'Не выбрано — выберите трек или линию')}</select></label>
      ${needLamp ? `<label class="selwrap"><select id="lampPick">${opt(lampItems(), PE.lampType, 'Без светильников')}</select></label>` : ''}
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="chip" data-pa="quickRect">Прямоугольник по центру</button><button class="chip" data-pa="quickL">Г-образный</button><button class="chip" data-pa="quickU">П-образный</button></div>
      <p class="sm" style="margin:0">Проведите пальцем по чертежу от начала до конца трека. Трек можно потом сдвинуть пальцем и изменить длину.</p>`;
  } else if (PE.mode === 3) {
    panel = `<label class="selwrap"><select id="curtainPick">${opt(curtainItems(), PE.curtainType, 'Не выбрано — выберите подшторник')}</select></label>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="chip" data-pa="quickCurtain">Вдоль длинной стены</button></div>
      <p class="sm" style="margin:0">Проведите пальцем вдоль окна — подшторник нарисуется. Или нажмите на стену и выберите «+ подшторник» на всю стену.</p>`;
  } else if (PE.mode === 6) {
    panel = `<div class="row" style="gap:6px;flex-wrap:wrap">${Object.keys(OPK).map(k => `<button class="chip ${PE.opType === k ? 'on' : ''}" data-optype="${k}">${OPK[k][0]}</button>`).join('')}</div>
      <p class="sm" style="margin:0">Выберите, что ставить, и нажмите на стену. Потяните окно или дверь пальцем, чтобы сдвинуть вдоль стены. Нажмите на окно или дверь, чтобы вписать размеры или удалить.</p>${PE.op ? '' : '<p class="sm" style="margin:0">Пока окна не поставлены, в 3D окно ставится само.</p>'}`;
  } else if (PE.dgOpen) {
    const [sk, st] = dgStatus(), L = pts.map((_, i) => `<option value="${i}">${Geo.letter(i)}</option>`).join('');
    panel = `<button class="chip amber" data-pa="diags" style="align-self:flex-start">${dgChip()}</button>
      ${dgPairs().map(q => { const k = q.a + '-' + q.b, v = dgLen(q); return `<div class="row dgrow"><b>${Diag.name(q)}</b><input class="in lenin" data-dg="${k}" inputmode="decimal" enterkeyhint="done" aria-label="${Diag.name(q)}" value="${v != null ? numTxt(v) : ''}"><span class="sm">м</span><span class="sm f1" data-dgs="${k}">${dgHint(q)}</span><button class="ib" data-dgx="${k}" aria-label="Убрать замер" ${v != null ? '' : 'style="visibility:hidden"'}>✕</button></div>`; }).join('')}
      <div class="dgst ${sk}" id="dgSt">${st}</div>
      ${pts.length > 4 ? `<div class="row" style="gap:6px;flex-wrap:wrap"><span class="sm">Другая диагональ:</span><select class="in dgsel" id="dgA" aria-label="От угла">${L}</select><span class="sm">–</span><select class="in dgsel" id="dgB" aria-label="До угла">${L}</select><button class="chip" data-pa="dgAdd">Добавить</button></div>` : ''}`;
  } else {
    panel = `<button class="chip" data-pa="diags" style="align-self:flex-start">${dgChip()}</button><p class="sm" style="margin:0">Нажмите на стену — впишите точную длину, поставьте угол, профиль или подшторник. Углы двигаются пальцем. Двумя пальцами — увеличить и сдвинуть чертёж.</p>
      <div class="row" style="gap:6px;flex-wrap:wrap"><span class="sm">Профиль на все стены:</span>${PXC().filter(p => p.category === 'PROFILE').map(p => `<button class="chip" data-allprof="${esc(p.id)}"><span class="dot" style="background:${styleOf(PXC(), p.id).color};width:12px;height:12px;display:inline-block;border-radius:50%;margin-right:4px"></span>${esc(shortName(p.name))}</button>`).join('')}</div>`;
  }
  c.innerHTML = bar + `<button class="chip ${PE.allRulers ? 'on' : ''}" data-pa="allRulers" style="align-self:flex-start">${PE.allRulers ? '✓ ' : ''}Показать все размеры</button>
    <div class="chips">${chip(0, 'Стены')}${chip(1, `Софиты (${ltCount(1)})`)}${chip(4, `Люстры (${ltCount(4)})`)}${chip(5, `Вытяжки (${ltCount(5)})`)}${chip(2, `Треки и линии (${nT})`)}${chip(3, `Подшторник (${nC})`)}${chip(6, `Окна и двери (${(PE.op || []).length})`)}</div>
    <div class="card col" style="gap:8px">${panel}</div><button class="btn t" data-pa="open3d" style="display:none">3D</button>`;
}

const dgChip = () => tr(PE.dgOpen ? 'Диагонали' : 'Диагонали по замеру') + (PE.dg.length ? ` (${PE.dg.length})` : '') + (PE.dgOpen ? ' ✕' : '');
const dgHint = q => dgLen(q) != null ? tr('замер') : tr('по чертежу') + ' ' + num(Geo.round(Diag.drawn(PE.pts, q)));
function dgCommit(el) {
  const [a, b] = el.dataset.dg.split('-').map(Number), old = dgLen({ a, b }), raw = el.value.trim(), v = raw ? Diag.parse(raw) : null;
  const back = () => { el.value = old != null ? numTxt(old) : ''; };
  if (raw && v == null) { toast('Не понял размер. Впишите, например, 5,12'); return back(); }
  if (v === old || (v == null && old == null)) return back();
  PE.dgKeep = true; const ok = peSetDiag(a, b, v); PE.dgKeep = false; if (!ok) back(); else el.value = v != null ? numTxt(v) : '';
}

// ---------- действия ----------
// чертёж не замкнут — перед выходом спросить, иначе нарисованное пропадёт
function peLeave() {
  if (!PE || !PE.drawing || !PE.pts.length) return back();
  confirmS('Выйти без сохранения?', 'Комната не замкнута, нарисованные стены пропадут.', 'Да', back);
}
function planAction(a, el) {
  const f = document.activeElement; if (f && f.dataset && f.dataset.dg && a !== 'dgAdd') f.blur(); // не нажали «Готово» на клавиатуре — вписанное не теряем
  const pts = PE.pts;
  if (a === 'done') { if (PE.drawing && pts.length >= 3) { toast('Сначала замкните комнату'); return; } peLeave(); return; }
  if (a === 'undo') return peUndo();
  if (a === 'dropPt') { PE.pts = pts.slice(0, -1); return peRender(); }
  if (a === 'closeShape') return peClose();
  if (a === 'typeSheet') return typeSheet(PE.mode);
  if (a === 'modeOff') { PE.mode = 0; PE.selLight = -1; PE.selOp = -1; return peRender(); }
  if (a === 'opTypeSheet') return sheet(`<h3>Что ставить на стену?</h3>${Object.keys(OPK).map(k => `<div class="ch ${PE.opType === k ? 'on' : ''}" data-s="${k}"><span class="rad"></span><span class="f1">${OPK[k][0]}</span></div>`).join('')}<button class="btn o" data-s="x">Отмена</button>`, (k, close) => { close(); if (OPK[k]) { PE.opType = k; peRender(); } });
  if (a === 'delOp') { const k = PE.selOp; PE.selOp = -1; return peSet({ op: PE.op.filter((_, i) => i !== k) }); }
  if (a === 'opFlip') return opSet(PE.selOp, { flip: !PE.op[PE.selOp].flip });
  if (a === 'opWm' || a === 'opWp') { const o = PE.op[PE.selOp]; return opSet(PE.selOp, { w: Geo.round(o.w + (a === 'opWp' ? 0.05 : -0.05)) }); }
  if (a === 'align') { const sc = peAligned(); return peSet({ pts: sc[0], lt: sc[1], tr: sc[2] }); }
  if (a === 'diags') { PE.dgOpen = !PE.dgOpen; PE.dgList = null; PE.dgSel = null; return peRender(); }
  if (a === 'dgAdd') {
    const x = +document.getElementById('dgA').value, y = +document.getElementById('dgB').value, q = { a: Math.min(x, y), b: Math.max(x, y) };
    if (!Diag.ok(pts.length, { ...q, len: 1 })) return toast('Выберите два угла, которые не стоят рядом');
    if (!dgPairs().some(d => d.a === q.a && d.b === q.b)) PE.dgList.push(q); PE.dgSel = q.a + '-' + q.b; peRender();
    const i = document.querySelector(`[data-dg="${PE.dgSel}"]`); if (i) i.focus(); return;
  }
  if (a === 'allRulers') { PE.allRulers = !PE.allRulers; return peRender(); }
  if (a === 'closeBar') { PE.selWall = -1; PE.selLight = -1; PE.selTrack = -1; PE.selOp = -1; return peRender(); }
  if (a === 'wallMinus' || a === 'wallPlus') { const i = PE.selWall, len = PE.wl[i] ?? Geo.wall(pts, i); const v = Geo.round(len + (a === 'wallPlus' ? 0.01 : -0.01)); if (v > 0.05) peSetLen(i, v); return; }
  if (a === 'addCorner') return peSplitAt(PE.selWall);
  if (a === 'wallCurtain') return curtainSheet(PE.selWall);
  if (a === 'delLight') { const k = PE.selLight; PE.selLight = -1; return peSet({ lt: PE.lt.filter((_, i) => i !== k) }); }
  if (a === 'delTrack') { const k = PE.selTrack; PE.selTrack = -1; return peSet({ tr: PE.tr.filter((_, i) => i !== k) }); }
  if (a === 'trMinus' || a === 'trPlus') { const j = PE.selTrack, len = Geo.round(Trk.length(PE.tr[j])), v = Geo.round(len + (a === 'trPlus' ? 0.01 : -0.01)); if (v < 0.2) return; const tr = PE.tr.slice(); tr[j] = Tracks.resize(tr[j], v, PXC(), pts); return peSet({ tr }); }
  if (a === 'lampMinus' || a === 'lampPlus') { const j = PE.selTrack, tr = PE.tr.slice(); tr[j] = { ...tr[j], lamps: Math.max(0, tr[j].lamps + (a === 'lampPlus' ? 1 : -1)) }; return peSet({ tr }); }
  if (a === 'cntMinus' || a === 'cntPlus') {
    const id = PE.lightType, n = PE.lt.filter(l => l.id === id).length + (a === 'cntPlus' ? 1 : -1); if (n < 0) return;
    const it = PXC().find(p => p.id === id), room = { shape: pts, lights: PE.lt };
    PE.selLight = -1; return peSet({ lt: it && it.look === 'BH10' ? Lights.relayoutPairs(room, id, n) : Lights.relayout(room, id, n) });
  }
  if (a === 'quickRect' || a === 'quickL' || a === 'quickU') {
    const id = ensureType(2); if (!id) return toast('В прайсе нет треков');
    const it = PXC().find(p => p.id === id), lamp = it.look === 'LIGHT_LINE' ? null : PE.lampType;
    const pv = a === 'quickRect' ? Tracks.fitIn(pts, Tracks.centerRect(pts), true) : a === 'quickL' ? Tracks.centerL(pts) : Tracks.centerU(pts);
    PE.selTrack = PE.tr.length; return peSet({ tr: PE.tr.concat([Tracks.make(id, pv, a === 'quickRect', lamp, PXC())]) });
  }
  if (a === 'quickCurtain') { const id = ensureType(3); if (!id) return; const pv = Tracks.alongLongestWall(pts); if (pv.length === 2) { PE.selTrack = PE.tr.length; peSet({ tr: PE.tr.concat([Tracks.make(id, pv, false, null, PXC())]) }); } return; }
}
// поменять проём: ширина не больше стены, проём целиком на стене
function opFix(pts, o) {
  const n = pts.length, len = Geo.wall(pts, o.wall), H = Math.max(2.7, R.ceilH(peRoom() || {})), w = clamp(o.w, 0.3, Math.max(0.3, len - 0.04)), h = clamp(o.h, 0.3, H);
  return { ...o, w: Geo.round(w, 0.001), h: Geo.round(h, 0.001), u: Geo.round(clamp(o.u, w / 2, Math.max(w / 2, len - w / 2)), 0.001), v: o.kind === 'window' ? Geo.round(clamp(o.v ?? 0.85, 0, Math.max(0, H - 0.1 - Math.min(h, H - 0.4))), 0.001) : 0 };
}
function opSet(k, patch) { if (!PE.op || !PE.op[k]) return; const op = PE.op.slice(); op[k] = opFix(PE.pts, { ...op[k], ...patch }); peSet({ op }); }
function opHit(t, o, tol = 18) { let best = -1, bd = tol; (PE.op || []).forEach((op, k) => { const q = opGeo(PE.pts, op); if (!q) return; const d = distToSeg(o, t.px(q.p0), t.px(q.p1)); if (d < bd) { bd = d; best = k; } }); return best; }
function opTap(t, o, q) {
  const p = PE.pts; PE.selWall = -1; PE.selLight = -1; PE.selTrack = -1; PE.newCorner = -1; PE.selCorner = -1;
  const k = opHit(t, o); if (k >= 0) { PE.selOp = PE.selOp === k ? -1 : k; return peRender(); }
  if (PE.selOp >= 0) { PE.selOp = -1; return peRender(); }
  let wi = -1, wd = Infinity; p.forEach((_, i) => { const d = distToSeg(o, t.px(p[i]), t.px(p[(i + 1) % p.length])); if (d < wd) { wd = d; wi = i; } });
  if (wi < 0 || wd > 30) return peRender();
  const a = p[wi], b = p[(wi + 1) % p.length], len = Geo.wall(p, wi), D = OPD[PE.opType];
  if (len < 0.5) return toast('Стена слишком короткая');
  const w = Math.min(D.w, len - 0.1), u = ((q.x - a.x) * (b.x - a.x) + (q.y - a.y) * (b.y - a.y)) / len;
  const no = opFix(p, { id: 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind: PE.opType, wall: wi, u, w, h: D.h, v: D.v, flip: false });
  PE.selOp = (PE.op || []).length; peSet({ op: (PE.op || []).concat([no]) });
}
function peClose() {
  const p = PE.pts; if (p.length < 4) return;
  if (Geo.selfCross(p)) return toast('Стены пересекаются. Уберите лишнюю точку и нарисуйте по порядку.');
  PE.drawing = false; const np = Geo.normalize(p); PE.view = { k: 1, dx: 0, dy: 0 };
  const lt = peCloseLights(np); PE.pts = np; PE.wp = []; PE.wc = []; PE.wl = []; PE.lt = lt; PE.tr = []; PE.op = null; PE.dg = []; PE.dgList = null; PE.selOp = -1;
  peSet({}, false);
}
function curtainSheet(i) {
  const cur = PE.wc[i], len = PE.wl[i] ?? Geo.wall(PE.pts, i);
  sheet(`<h3>Подшторник на стене ${Geo.wallName(PE.pts, i)}</h3>
    ${curtainItems().map(p => `<div class="ch ${cur && cur.id === p.id ? 'on' : ''}" data-s="c:${esc(p.id)}"><span class="rad"></span><span class="dot" style="background:${curtainColor(PXC(), p.id)}"></span><span class="f1">${esc(p.name)}</span></div>`).join('')}
    <label class="fld">Длина, м (пусто — на всю стену ${num(Geo.round(len))} м)<input class="in" id="cLen" inputmode="decimal" value="${cur && cur.length != null ? numTxt(cur.length) : ''}"></label>
    <button class="btn p" data-s="ok">Сохранить</button>${cur ? '<button class="btn r" data-s="del">Убрать подшторник</button>' : ''}<button class="btn t" data-s="x">Отмена</button>`,
    (k, close, m) => {
      if (k.startsWith('c:')) { m.querySelectorAll('.ch').forEach(x => x.classList.toggle('on', x.dataset.s === k)); m.dataset.sel = k.slice(2); return; }
      if (k === 'x') return close();
      const wc = fixN(PE.pts.length, PE.wc);
      if (k === 'del') wc[i] = null;
      if (k === 'ok') { const id = m.dataset.sel || (cur && cur.id) || curtainItems()[0]?.id; if (!id) return close(); const v = parseNum(m.querySelector('#cLen').value); wc[i] = { id, length: v && v > 0 && v < len ? v : null }; }
      close(); peSet({ wc });
    });
}
const SHOP_OPT = () => shopsList().length ? `<option value="__shop">＋ Товары ${Shops.selOf(est(PE.eid)) ? '«' + esc(Shops.selOf(est(PE.eid)).name) + '»' : 'магазинов'}…</option>` : '';
const SHOP_PICK = { lightPick: ['SPOT'], trackPick: ['TRACK', 'LINE'], lampPick: ['LAMP'], curtainPick: ['CURTAIN'], wallProf: ['PROFILE'], lightSelType: ['SPOT'] };
function typeSheet(m) {
  const list = isLightMode(m) ? lightItems(m) : m === 3 ? curtainItems() : trackItems(), cur = curType(m);
  const cnt = id => isLightMode(m) ? PE.lt.filter(l => l.id === id).length : PE.tr.filter(t => t.trackId === id).length;
  const title = isLightMode(m) ? (m === 1 ? 'Какой софит ставить?' : m === 4 ? 'Какую люстру ставить?' : 'Какую вытяжку ставить?') : m === 3 ? 'Какой подшторник?' : 'Какой трек или линию?';
  sheet(`<h3>${title}</h3>${list.map(p => `<div class="ch ${p.id === cur ? 'on' : ''}" data-s="${esc(p.id)}"><span class="rad"></span><span class="f1">${p.shop ? '🟠 ' : ''}${esc(shortName(p.name))}</span>${cnt(p.id) ? `<span class="sm">на чертеже: ${cnt(p.id)}</span>` : ''}</div>`).join('') || '<p class="sm">В прайсе нет подходящих позиций. Добавьте их в «Ценах».</p>'}
  ${shopsList().length ? `<div class="ch" data-s="__shop"><span class="f1">＋ Товары магазинов…</span></div>` : ''}<button class="btn o" data-s="x">Отмена</button>`, (k, close) => {
    close(); if (k === 'x') return;
    const id = isLightMode(m) ? 'lightPick' : m === 3 ? 'curtainPick' : 'trackPick';
    planChange({ id, value: k });
  });
}
function planChange(t) {
  if (t.dataset && t.dataset.dg) return dgCommit(t);
  if (t.value === '__shop' && SHOP_PICK[t.id]) {
    const id = t.id; peRender();
    return shopPickSheet(est(PE.eid), SHOP_PICK[id], p => { const fake = { id, value: p.id }; planChange(fake); });
  }
  if (t.id === 'wallProf') { const w = fixN(PE.pts.length, PE.wp, peDefProfile()); w[PE.selWall] = t.value; return peSet({ wp: w }); }
  if (t.id === 'wallLen') { const v = parseNum(t.value); if (v && v >= 0.05) peSetLen(PE.selWall, v); return; }
  if (t.id === 'opW' || t.id === 'opH' || t.id === 'opA' || t.id === 'opV') {
    const v = parseNum(t.value), o = PE.op && PE.op[PE.selOp]; if (v == null || !o) return peRender();
    if (t.id === 'opW') return opSet(PE.selOp, { w: v }); if (t.id === 'opH') return opSet(PE.selOp, { h: v }); if (t.id === 'opV') return opSet(PE.selOp, { v });
    const w = Math.min(o.w, Geo.wall(PE.pts, o.wall) - 0.04); return opSet(PE.selOp, { u: v + w / 2 });
  }
  if (t.id === 'trackLen') { const v = parseNum(t.value); if (v && v >= 0.05) { const tr = PE.tr.slice(); tr[PE.selTrack] = Tracks.resize(tr[PE.selTrack], v, PXC(), PE.pts); peSet({ tr }); } return; }
  if (t.id === 'lightSelType') { const k = PE.selLight, lt = PE.lt.slice(); lt[k] = { ...lt[k], id: t.value }; return peSet({ lt }); }
  if (t.id === 'lightPick') {
    PE.lightType = t.value || null; const it = PXC().find(p => p.id === PE.lightType);
    if (it && it.look === 'CHANDELIER' && !PE.lt.some(l => l.id === it.id)) { const c = Lights.center(PE.pts, PE.lt); PE.selLight = PE.lt.length; PE.selByTap = false; return peSet({ lt: PE.lt.concat([{ id: it.id, x: c.x, y: c.y }]) }); }
    return peRender();
  }
  if (t.id === 'trackPick') { PE.trackType = t.value || null; return peRender(); }
  if (t.id === 'lampPick') { PE.lampType = t.value || null; return peRender(); }
  if (t.id === 'curtainPick') { PE.curtainType = t.value || null; return peRender(); }
}
document.addEventListener('click', ev => {
  if (!PE || top_()?.t !== 'plan' || ev.target.closest('.mask')) return;
  const m = ev.target.closest('[data-mode]'); if (m) { const k = +m.dataset.mode; if (PE.mode === k && k) PE.mode = 0; else { PE.mode = k; if (isLightMode(k)) PE.lightType = null; if (k === 2) PE.trackType = null; if (k === 3) PE.curtainType = null; } PE.selCorner = -1; PE.selWall = -1; PE.selLight = -1; PE.selTrack = -1; PE.selOp = -1;
    // вид один (люстра, вытяжка) — выбирать нечего: выбран сразу, люстра встаёт по центру
    if (PE.mode === k && isLightMode(k)) { const L = lightItems(k); if (L.length === 1) return planChange({ id: 'lightPick', value: L[0].id }); }
    return peRender(); }
  const ot = ev.target.closest('[data-optype]'); if (ot) { PE.opType = ot.dataset.optype; return peRender(); }
  const ap = ev.target.closest('[data-allprof]'); if (ap) return peSet({ wp: PE.pts.map(() => ap.dataset.allprof) });
  const dx = ev.target.closest('[data-dgx]'); if (dx) { const [a, b] = dx.dataset.dgx.split('-').map(Number); peSetDiag(a, b, null); return; }
  const d = ev.target.closest('[data-dim]'); if (d) return dimSheet(peSelDims()[+d.dataset.dim]);
  const b = ev.target.closest('[data-pa]'); if (b && !b.disabled) planAction(b.dataset.pa, b);
});
document.addEventListener('change', ev => { if (PE && top_()?.t === 'plan' && !ev.target.closest('.mask')) planChange(ev.target); });
document.addEventListener('focusin', ev => { if (PE && ev.target.dataset && ev.target.dataset.dg) { PE.dgSel = ev.target.dataset.dg; const cv = document.getElementById('pcv'); if (cv) drawPlan(cv); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Enter' && PE && (ev.target.dataset?.dg || ev.target.id === 'wallLen' || ev.target.id === 'trackLen' || /^op[WHAV]$/.test(ev.target.id))) ev.target.blur(); });
function dimSheet(sd) {
  if (!sd) return;
  const cm = Math.round(hyp(sd.b.x - sd.a.x, sd.b.y - sd.a.y) * 100);
  sheet(`<h3>Размер, см</h3><p class="sm" style="margin:0">Впишите нужное расстояние — предмет сдвинется.</p><input class="in" id="dimIn" inputmode="decimal" value="${cm}"><button class="btn p" data-s="ok">Готово</button><button class="btn t" data-s="x">Отмена</button>`,
    (k, close, m) => { if (k === 'ok') { const v = parseNum(m.querySelector('#dimIn').value); if (v != null) peApplyDim(sd, v / 100); } close(); });
  setTimeout(() => { const i = document.getElementById('dimIn'); i && (i.focus(), i.select()); }, 60);
}

// ---------- жесты ----------
function bindPlanGestures(cv) {
  const ptrs = new Map(); let g = null;
  const pos = ev => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  cv.addEventListener('pointerdown', ev => {
    // вписали размер и, не нажав «Готово», тронули чертёж: число — той стене, для которой вписано; само касание только закрывает поле
    const f = document.activeElement;
    if (f && f.tagName === 'INPUT' && f.closest('#pctl')) { const n = PE.history.at(-1); f.blur(); if (PE.history.at(-1) !== n) return; }
    cv.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId, pos(ev));
    if (ptrs.size === 2) { // два пальца — масштаб и сдвиг
      if (g && g.kind !== 'tap') dragCancel(g);
      const [a, b] = [...ptrs.values()]; g = { kind: 'pinch', d0: hyp(a.x - b.x, a.y - b.y), c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { ...PE.view } }; PE.frozen = null; return;
    }
    if (ptrs.size === 1) g = { kind: 'tap', start: pos(ev), t0: Date.now() };
  });
  cv.addEventListener('pointermove', ev => {
    if (!ptrs.has(ev.pointerId) || !g) return; ptrs.set(ev.pointerId, pos(ev));
    if (g.kind === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = hyp(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = clamp(g.v0.k * d / Math.max(10, g.d0), 0.4, 8), f = k / g.v0.k;
      PE.view = { k, dx: c.x - (g.c0.x - g.v0.dx) * f, dy: c.y - (g.c0.y - g.v0.dy) * f }; drawPlan(cv); return;
    }
    const o = pos(ev);
    if (g.kind === 'tap') { if (hyp(o.x - g.start.x, o.y - g.start.y) < 8) return; g = dragStart(cv, g.start) || { kind: 'none' }; }
    if (g.kind !== 'none' && g.kind !== 'pinch') dragMove(cv, g, o);
  });
  const up = ev => {
    if (!ptrs.has(ev.pointerId)) return; ptrs.delete(ev.pointerId);
    if (!g) return;
    if (g.kind === 'pinch') { if (ptrs.size === 0) g = null; else g = { kind: 'none' }; return; }
    if (ptrs.size) return;
    if (g.kind === 'tap' && ev.type === 'pointerup') planTap(cv, g.start);
    else if (g.kind !== 'none') { ev.type === 'pointerup' ? dragEnd(g) : dragCancel(g); }
    g = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', ev => { ev.preventDefault(); const r = cv.getBoundingClientRect(), c = { x: ev.clientX - r.left, y: ev.clientY - r.top }, v0 = PE.view, k = clamp(v0.k * (ev.deltaY < 0 ? 1.1 : 0.9), 0.4, 8), f = k / v0.k; PE.view = { k, dx: c.x - (c.x - v0.dx) * f, dy: c.y - (c.y - v0.dy) * f }; drawPlan(cv); }, { passive: false });
  cv.addEventListener('dblclick', () => { PE.view = { k: 1, dx: 0, dy: 0 }; drawPlan(cv); });
}
const distToSeg = (p, a, b) => { const abx = b.x - a.x, aby = b.y - a.y, l2 = abx * abx + aby * aby; if (!l2) return hyp(p.x - a.x, p.y - a.y); const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / l2, 0, 1); return hyp(p.x - (a.x + abx * t), p.y - (a.y + aby * t)); };
function planTap(cv, o) {
  const p = PE.pts;
  if (PE.drawing) {
    const t = applyView(drawTf(cv.clientWidth, cv.clientHeight, 34), PE.view);
    let m = t.m(o); m = P(Geo.round(m.x, 0.1), Geo.round(m.y, 0.1));
    if (p.length >= 4) { const f = t.px(p[0]); if (hyp(f.x - o.x, f.y - o.y) < 28) return peClose(); }
    if (p.length) { const last = p[p.length - 1]; if (Math.abs(m.x - last.x) < 0.3) m.x = last.x; if (Math.abs(m.y - last.y) < 0.3) m.y = last.y; }
    if (m.x < 0 || m.y < 0) return;
    if (p.length && hyp(m.x - p[p.length - 1].x, m.y - p[p.length - 1].y) < 0.05) return; // второй раз в ту же точку
    PE.pts = p.concat([m]); return peRender();
  }
  const t = peTf(cv), md = PE.mode, q = t.m(o);
  if (md === 6) return opTap(t, o, q);
  const hadSel = (PE.selLight >= 0 && PE.selLight < PE.lt.length && PE.selByTap) || (PE.selTrack >= 0 && PE.selTrack < PE.tr.length) || PE.selWall >= 0;
  PE.selWall = -1; PE.newCorner = -1;
  const near = Lights.nearest(PE.lt, q, 22 / t.scale);
  if (near >= 0) { PE.selTrack = -1; PE.selLight = PE.selLight === near && PE.selByTap ? -1 : near; PE.selByTap = true; return peRender(); }
  const hit = (PE.dimHits || []).find(h => hyp(h.c.x - o.x, h.c.y - o.y) < 20); if (hit) return dimSheet(hit.sd);
  const k = PE.tr; let nt = -1, nd = Infinity; k.forEach((tk, i) => { const d = Trk.distTo(tk, q); if (d < nd) { nd = d; nt = i; } });
  if (nt >= 0 && nd < 22 / t.scale) { PE.selTrack = nt; PE.selLight = -1; return peRender(); }
  PE.selTrack = -1; PE.selLight = -1;
  if (md === 0) { let ci = -1, cd = Infinity; p.forEach((c, i) => { const s = t.px(c), d = hyp(s.x - o.x, s.y - o.y); if (d < cd) { cd = d; ci = i; } }); if (ci >= 0 && cd < 24) { PE.selCorner = ci; return peRender(); } }
  let wi = -1, wd = Infinity; p.forEach((_, i) => { const d = distToSeg(o, t.px(p[i]), t.px(p[(i + 1) % p.length])); if (d < wd) { wd = d; wi = i; } });
  if (wi >= 0 && wd < (isLightMode(md) ? 14 : 36)) { PE.selWall = wi; return peRender(); }
  if (isLightMode(md) && !hadSel) {
    const m = P(Geo.round(q.x), Geo.round(q.y)), id = PE.lightType;
    if (!id) { peRender(); return typeSheet(md); }
    if (Lights.inside(p, m)) { PE.selLight = PE.lt.length; PE.selByTap = false; return peSet({ lt: PE.lt.concat([{ id, x: m.x, y: m.y }]) }); }
  }
  peRender();
}
function dragStart(cv, o) {
  if (PE.drawing) return { kind: 'pan', start: o, v0: { ...PE.view } };
  const p = PE.pts, t = peTf(cv), md = PE.mode;
  if (md === 6) { const k = opHit(t, o, 26); if (k >= 0) { PE.selOp = k; PE.frozen = t; return { kind: 'op', k, pre: peSnap() }; } return { kind: 'pan', start: o, v0: { ...PE.view } }; }
  let idx = -1;
  if (md === 0 || PE.newCorner >= 0) { let ci = -1, cd = Infinity; p.forEach((c, i) => { const s = t.px(c), d = hyp(s.x - o.x, s.y - o.y); if (d < cd) { cd = d; ci = i; } }); if (ci >= 0 && (md === 0 || ci === PE.newCorner) && cd < 32) idx = ci; }
  if (idx >= 0) { PE.frozen = t; return { kind: 'corner', idx, pre: peSnap() }; }
  const li = Lights.nearest(PE.lt, t.m(o), 28 / t.scale);
  if (li >= 0) { PE.selLight = li; PE.selByTap = true; PE.selTrack = -1; PE.selWall = -1; PE.frozen = t; return { kind: 'light', li, pre: peSnap() }; }
  const q0 = t.m(o); let nt = -1, nd = Infinity; PE.tr.forEach((tk, i) => { const d = Trk.distTo(tk, q0); if (d < nd) { nd = d; nt = i; } });
  if (nt >= 0 && nd < 22 / t.scale) { PE.frozen = t; PE.selTrack = nt; PE.selLight = -1; return { kind: 'track', mt: nt, mStart: q0, orig: PE.tr[nt], pre: peSnap() }; }
  if ((md === 2 || md === 3) && curType(md)) { PE.frozen = t; return { kind: 'draw', s0: P(Geo.round(q0.x), Geo.round(q0.y)) }; }
  if ((md === 2 || md === 3) && !curType(md)) toast(md === 2 ? 'Сначала выберите трек или линию' : 'Сначала выберите подшторник');
  return { kind: 'pan', start: o, v0: { ...PE.view } };
}
function dragMove(cv, g, o) {
  const t = PE.frozen, p = PE.pts;
  if (g.kind === 'pan') { PE.view = { ...g.v0, dx: g.v0.dx + o.x - g.start.x, dy: g.v0.dy + o.y - g.start.y }; return drawPlan(cv); }
  if (!t) return;
  if (g.kind === 'op') {
    const op = PE.op[g.k], q = op && opGeo(p, op); if (!q) return;
    const m = t.m(o), u = (m.x - q.a.x) * q.dx + (m.y - q.a.y) * q.dy; PE.op[g.k] = { ...op, u: Geo.round(clamp(u, q.w / 2, q.len - q.w / 2), 0.01) }; return drawPlan(cv);
  }
  if (g.kind === 'track') {
    const q = t.m(o), dx = Geo.round(q.x - g.mStart.x), dy = Geo.round(q.y - g.mStart.y);
    const moved = Trk.map(g.orig, q0 => P(Geo.round(q0.x + dx, 0.001), Geo.round(q0.y + dy, 0.001)));
    if (Tracks.fitsT(p, moved) || !Tracks.fitsT(p, g.orig)) PE.tr[g.mt] = moved; return drawPlan(cv);
  }
  if (g.kind === 'draw') {
    let e = t.m(o); e = P(Geo.round(e.x), Geo.round(e.y)); const s0 = g.s0, dx = e.x - s0.x, dy = e.y - s0.y;
    if (Math.abs(dy) < Math.abs(dx) * 0.15) e.y = s0.y; if (Math.abs(dx) < Math.abs(dy) * 0.15) e.x = s0.x;
    PE.preview = [s0, Tracks.clipEnd(p, s0, e, q => [s0, q], false)]; return drawPlan(cv);
  }
  if (g.kind === 'light') {
    let m = t.m(o); m = P(Geo.round(m.x), Geo.round(m.y)); const sn = 10 / t.scale;
    PE.lt.forEach((l, k) => { if (k !== g.li) { if (Math.abs(m.x - l.x) < sn) m.x = l.x; if (Math.abs(m.y - l.y) < sn) m.y = l.y; } });
    if (Lights.inside(p, m) || !Lights.inside(p, PE.lt[g.li])) PE.lt[g.li] = { ...PE.lt[g.li], x: m.x, y: m.y }; // за стену не выходит
    return drawPlan(cv);
  }
  if (g.kind === 'corner') {
    let m = t.m(o); m = P(Geo.round(m.x), Geo.round(m.y)); const sn = 12 / t.scale, n = p.length;
    for (const k of [(g.idx - 1 + n) % n, (g.idx + 1) % n]) { if (Math.abs(m.x - p[k].x) < sn) m.x = p[k].x; if (Math.abs(m.y - p[k].y) < sn) m.y = p[k].y; }
    // стена через стену не проходит, угол не ложится на соседний
    const cand = p.slice(); cand[g.idx] = m; if ((Geo.selfCross(cand) || Geo.wall(cand, g.idx) < 0.05 || Geo.wall(cand, (g.idx - 1 + n) % n) < 0.05) && !Geo.selfCross(p)) return;
    PE.pts[g.idx] = m; PE.dirs = null; return drawPlan(cv);
  }
}
function dragEnd(g) {
  if (g.kind === 'pan') return;
  if (g.kind === 'draw') {
    const pv = PE.preview, cut = PE.mode === 3, tid = cut ? PE.curtainType : PE.trackType; PE.preview = null; PE.frozen = null;
    if (pv && tid) { const it = PXC().find(p => p.id === tid), trk = Tracks.make(tid, pv, false, cut || it?.look === 'LIGHT_LINE' ? null : PE.lampType, PXC()); if (Trk.length(trk) >= 0.2) { PE.selTrack = PE.tr.length; return peSet({ tr: PE.tr.concat([trk]) }); } }
    return peRender();
  }
  PE.frozen = null; PE.history.push(g.pre); if (PE.history.length > 60) PE.history.shift();
  if (g.kind === 'corner') { const n = PE.pts.length, wl = fixN(n, PE.wl); wl[g.idx] = null; wl[(g.idx - 1 + n) % n] = null; PE.newCorner = -1; return peSet({ wl, dg: Diag.dropCorner(PE.dg, g.idx) }, false); }
  peSet({}, false);
}
function dragCancel(g) { if (g.pre) Object.assign(PE, g.pre); PE.frozen = null; PE.preview = null; peRender(); }
