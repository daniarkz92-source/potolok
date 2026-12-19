// Потолок — общий план квартиры (перенос Apartment.kt / ApartmentUi.kt)
const Apt = {
  outline(r) { if (R.hasShape(r)) return r.shape; if (r.manual) { const s = Geo.round(Math.sqrt(Math.max(+r.manualArea || 0, 0.01))); return Geo.rect(s, s); } return Geo.rect(Math.max(+r.length || 0, 0.1), Math.max(+r.width || 0, 0.1)); },
  rot(p, k) { switch (((k % 4) + 4) % 4) { case 1: return P(-p.y, p.x); case 2: return P(-p.x, -p.y); case 3: return P(p.y, -p.x); default: return p; } },
  place(r) {
    const ro = Apt.outline(r).map(p => Apt.rot(p, r.planRot || 0)), mx = Math.min(...ro.map(p => p.x)), my = Math.min(...ro.map(p => p.y));
    const tr = p => P(Math.round((p.x - mx + (r.planX || 0)) * 1000) / 1000, Math.round((p.y - my + (r.planY || 0)) * 1000) / 1000), hs = R.hasShape(r);
    return { room: r, outline: ro.map(tr), lights: hs ? r.lights.map(l => ({ ...l, ...tr(Apt.rot(l, r.planRot || 0)) })) : [], tracks: hs ? (r.tracks || []).map(t => ({ ...t, pts: t.pts.map(q => tr(Apt.rot(q, r.planRot || 0))) })) : [] };
  },
  arrange(rooms, all) {
    const out = rooms.map(r => all ? { ...r, planPlaced: false } : r), placed = out.filter(r => r.planPlaced).flatMap(r => Apt.place(r).outline);
    let x = 0, y = placed.length ? Math.max(...placed.map(p => p.y)) + 0.5 : 0, rowH = 0;
    out.forEach((r, i) => { if (r.planPlaced) return; const [w, h] = Geo.bounds(Apt.place({ ...r, planX: 0, planY: 0 }).outline); if (x > 0 && x + w > 12) { x = 0; y += rowH + 0.3; rowH = 0; } out[i] = { ...r, planX: x, planY: y, planPlaced: true }; x += w + 0.3; rowH = Math.max(rowH, h); });
    return out;
  },
  snap(moving, others, thr) { let bx = 0, bdx = thr, by = 0, bdy = thr; for (const m of moving) for (const o of others) { const dx = o.x - m.x, dy = o.y - m.y; if (Math.abs(dx) < bdx) { bdx = Math.abs(dx); bx = dx; } if (Math.abs(dy) < bdy) { bdy = Math.abs(dy); by = dy; } } return [bx, by]; },
  deep(poly, q, m) { if (!Lights.inside(poly, q)) return false; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy, t = l2 ? clamp(((q.x - a.x) * vx + (q.y - a.y) * vy) / l2, 0, 1) : 0, dx = a.x + vx * t - q.x, dy = a.y + vy * t - q.y; if (dx * dx + dy * dy < m * m) return false; } return true; },
  overlaps(a, b, step = 0.05) {
    if (a.length < 3 || b.length < 3) return false;
    const x0 = Math.max(Math.min(...a.map(p => p.x)), Math.min(...b.map(p => p.x))), x1 = Math.min(Math.max(...a.map(p => p.x)), Math.max(...b.map(p => p.x)));
    const y0 = Math.max(Math.min(...a.map(p => p.y)), Math.min(...b.map(p => p.y))), y1 = Math.min(Math.max(...a.map(p => p.y)), Math.max(...b.map(p => p.y)));
    if (x1 - x0 < 0.004 || y1 - y0 < 0.004) return false;
    const nx = clamp(Math.floor((x1 - x0) / step), 1, 200), ny = clamp(Math.floor((y1 - y0) / step), 1, 200);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const q = P(x0 + (x1 - x0) * (i + 0.5) / nx, y0 + (y1 - y0) * (j + 0.5) / ny); if (Apt.deep(a, q, 0.002) && Apt.deep(b, q, 0.002)) return true; }
    return false;
  },
  overlapsAny: (o, others) => others.some(b => Apt.overlaps(o, b)),
  moveTo(r, fx, fy, tx, ty, others) {
    const ok = (x, y) => !Apt.overlapsAny(Apt.place({ ...r, planX: x, planY: y }).outline, others);
    if (ok(tx, ty) || !ok(fx, fy)) return [tx, ty];
    const far = (a0, a1, okAt) => { if (okAt(a1)) return a1; let lo = 0, hi = 1; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; okAt(a0 + (a1 - a0) * m) ? lo = m : hi = m; } return a0 + (a1 - a0) * lo; };
    let x = far(fx, tx, v => ok(v, fy)); const y = far(fy, ty, v => ok(x, v)); x = far(x, tx, v => ok(v, y));
    return [x, y];
  },
};

function drawApartment(g, placed, t, prices, dims, selId, small) {
  for (const pr of placed) {
    const r = pr.room, ws = R.hasShape(r) ? wallStylesOf(r.shape, r.wallProfiles, r.wallCurtains, r.wallLens, prices, r.profileId) : null;
    if (r.id === selId) { pathOf(g, pr.outline, t, true); g.fillStyle = 'rgba(255,201,77,.28)'; g.fill(); }
    drawShape(g, pr.outline, t, true, small ? 1.2 : 2, ws);
    if (dims && !small) drawLabels(g, pr.outline, t, true, -1, ws, r.wallLens);
    drawTracks(g, pr.tracks, prices, t, small ? .4 : .8, -1);
    drawMarks(g, pr.lights, prices, t, small ? 2 : 5);
  }
  for (const pr of placed) {
    const xs = pr.outline.map(p => p.x), ys = pr.outline.map(p => p.y), c = t.px(P((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2));
    const lines = small ? [pr.room.name] : [pr.room.name, num(R.area(pr.room)) + ' м²'], fs = small ? 9 : 12;
    g.font = `700 ${fs}px Manrope,system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.max(...lines.map(s => g.measureText(s).width)) + 6, h = lines.length * (fs + 3) + 2;
    g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(c.x - w / 2, c.y - h / 2, w, h); g.fillStyle = '#0E2A45';
    lines.forEach((s, i) => g.fillText(s, c.x, c.y - h / 2 + 1 + (fs + 3) * (i + 0.5)));
  }
}
function drawApartmentThumb(cv, rooms, prices) {
  const [g, w, h] = setupCanvas(cv); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  const placed = Apt.arrange(rooms).map(Apt.place); if (!placed.length) return;
  drawApartment(g, placed, fitTf(placed.flatMap(p => p.outline), w, h, 10), prices, false, null, true);
}

// ---------- экран ----------
let AP = null;
function openApartment(eid) {
  const e = est(eid); if (!e) return;
  if (e.rooms.some(r => !r.planPlaced)) { aptSave(eid, Apt.arrange(e.rooms)); }
  AP = { eid, hist: [], sel: null, dims: true, view: { k: 1, dx: 0, dy: 0 }, frozen: null };
  push({ t: 'apt', eid });
}
function aptSave(eid, rs) { const e = est(eid); e.rooms = e.rooms.map(r => { const n = rs.find(x => x.id === r.id); return n ? { ...r, planX: n.planX, planY: n.planY, planRot: n.planRot || 0, planPlaced: true } : r; }); touchEst(e); }
function aptSet(rs, record = true) { const e = est(AP.eid); if (record) { AP.hist.push(e.rooms.map(r => ({ id: r.id, planX: r.planX, planY: r.planY, planRot: r.planRot }))); if (AP.hist.length > 60) AP.hist.shift(); } aptSave(AP.eid, rs); }
const aptRooms = () => est(AP.eid).rooms;
function aptTf(cv) { const placed = aptRooms().map(Apt.place); return AP.frozen || applyView(fitTf(placed.flatMap(p => p.outline), cv.clientWidth, cv.clientHeight, 30), AP.view); }
function aptDraw() {
  const cv = document.getElementById('acv'); if (!cv) return; const [g, w, h] = setupCanvas(cv); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  const placed = aptRooms().map(Apt.place); if (!placed.length) return; const t = aptTf(cv); drawGrid(g, t, w, h); drawApartment(g, placed, t, PXC(), AP.dims, AP.sel, false);
}
function vApartment(eid) {
  const e = est(eid); if (!e || !AP) return back();
  const sel = e.rooms.find(r => r.id === AP.sel), tot = Calc.total(e, PXC());
  const lightsN = e.rooms.reduce((a, r) => a + PXC().filter(Lights.placeable).reduce((b, p) => b + R.qty(r, p), 0), 0);
  hd.innerHTML = HB('План квартиры', `<button class="ib" data-a="aptUndo" aria-label="Отменить" ${AP.hist.length ? '' : 'disabled'}>${I.undo}</button>`);
  mn.innerHTML = `<div class="planbox aptbox"><canvas id="acv"></canvas></div>
  <p class="sm" style="margin:0">Перетаскивайте комнаты пальцем — они встают стенка к стенке и не налезают друг на друга. Двумя пальцами план можно увеличить.</p>
  <div class="v3bar"><button class="chip" data-a="aptUndo" ${AP.hist.length ? '' : 'disabled'}>↶ Отменить</button><button class="chip" data-a="aptRot" ${sel ? '' : 'disabled'}>↻ Повернуть</button><button class="chip" data-a="aptOpen" ${sel ? '' : 'disabled'}>Открыть</button><button class="chip ${AP.dims ? 'on' : ''}" data-a="aptDims">Размеры</button><button class="chip" data-a="aptArr">Разложить заново</button></div>
  ${sel ? `<b>Выбрано: ${esc(sel.name)}</b>` : ''}
  <div class="tot">${e.rooms.map(r => `<div class="row sm"><span class="f1">${esc(r.name)}: ${num(R.area(r))} м²</span>${sumS(Calc.roomTotal(r, PXC()))}</div>`).join('')}
  <div class="row"><span>Комнат</span><span>${e.rooms.length}</span></div><div class="row"><span>Общая площадь</span><span class="nw">${num(e.rooms.reduce((a, r) => a + R.area(r), 0))} м²</span></div><div class="row"><span>Общий периметр</span><span class="nw">${num(e.rooms.reduce((a, r) => a + R.perimeter(r), 0))} м</span></div>
  ${lightsN ? `<div class="row"><span>Софитов и люстр</span><span>${Math.floor(lightsN)} шт</span></div>` : ''}
  <div class="row big"><span>ИТОГО ПО КВАРТИРЕ</span>${sumS(tot)}</div></div>`;
  const cv = document.getElementById('acv'); bindAptGestures(cv); requestAnimationFrame(aptDraw);
}
function aptAction(a) {
  const e = est(AP.eid);
  if (a === 'aptUndo') { const h = AP.hist.pop(); if (h) aptSave(AP.eid, h); }
  else if (a === 'aptRot' && AP.sel) aptSet(e.rooms.map(r => r.id === AP.sel ? { ...r, planRot: ((r.planRot || 0) + 1) % 4 } : r));
  else if (a === 'aptOpen' && AP.sel) { push({ t: 'room', eid: AP.eid, rid: AP.sel }); return; }
  else if (a === 'aptDims') AP.dims = !AP.dims;
  else if (a === 'aptArr') aptSet(Apt.arrange(e.rooms, true));
  render();
}
function bindAptGestures(cv) {
  const ptrs = new Map(); let g = null;
  const pos = ev => { const r = cv.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const hit = o => { const t = aptTf(cv), m = t.m(o), placed = aptRooms().map(Apt.place); for (let i = placed.length - 1; i >= 0; i--) if (Lights.inside(placed[i].outline, m)) return i; return -1; };
  cv.addEventListener('pointerdown', ev => {
    cv.setPointerCapture(ev.pointerId); ptrs.set(ev.pointerId, pos(ev));
    if (ptrs.size === 2) { if (g && g.kind === 'drag') { aptSave(AP.eid, g.before); } const [a, b] = [...ptrs.values()]; g = { kind: 'pinch', d0: hyp(a.x - b.x, a.y - b.y), c0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v0: { ...AP.view } }; AP.frozen = null; return; }
    if (ptrs.size === 1) g = { kind: 'tap', start: pos(ev) };
  });
  cv.addEventListener('pointermove', ev => {
    if (!ptrs.has(ev.pointerId) || !g) return; ptrs.set(ev.pointerId, pos(ev)); const o = pos(ev);
    if (g.kind === 'pinch' && ptrs.size >= 2) { const [a, b] = [...ptrs.values()], d = hyp(a.x - b.x, a.y - b.y), c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, k = clamp(g.v0.k * d / Math.max(10, g.d0), 0.4, 8), f = k / g.v0.k; AP.view = { k, dx: c.x - (g.c0.x - g.v0.dx) * f, dy: c.y - (g.c0.y - g.v0.dy) * f }; aptDraw(); return; }
    if (g.kind === 'tap') {
      if (hyp(o.x - g.start.x, o.y - g.start.y) < 8) return;
      const i = hit(g.start), rs = aptRooms();
      if (i >= 0) { AP.frozen = aptTf(cv); AP.sel = rs[i].id; g = { kind: 'drag', i, start: g.start, sx: rs[i].planX, sy: rs[i].planY, before: JSON.parse(JSON.stringify(rs)) }; }
      else g = { kind: 'pan', start: g.start, v0: { ...AP.view } };
    }
    if (g.kind === 'pan') { AP.view = { ...g.v0, dx: g.v0.dx + o.x - g.start.x, dy: g.v0.dy + o.y - g.start.y }; aptDraw(); }
    else if (g.kind === 'drag') {
      const e = est(AP.eid), rs = e.rooms, t = AP.frozen, r = rs[g.i], thr = 14 / t.scale;
      let nx = g.sx + (o.x - g.start.x) / t.scale, ny = g.sy + (o.y - g.start.y) / t.scale;
      const others = rs.filter((_, k) => k !== g.i).flatMap(x => Apt.place(x).outline), otherRooms = rs.filter((_, k) => k !== g.i).map(x => Apt.place(x).outline);
      const [dx, dy] = Apt.snap(Apt.place({ ...r, planX: nx, planY: ny }).outline, others, thr); nx = Math.round((nx + dx) * 100) / 100; ny = Math.round((ny + dy) * 100) / 100;
      let [mx, my] = Apt.moveTo(r, r.planX, r.planY, nx, ny, otherRooms);
      const [sx2, sy2] = Apt.snap(Apt.place({ ...r, planX: mx, planY: my }).outline, others, thr), s2 = [Math.round((mx + sx2) * 1000) / 1000, Math.round((my + sy2) * 1000) / 1000];
      if (!Apt.overlapsAny(Apt.place({ ...r, planX: s2[0], planY: s2[1] }).outline, otherRooms)) [mx, my] = s2;
      rs[g.i] = { ...r, planX: mx, planY: my }; aptDraw();
    }
  });
  const up = ev => {
    if (!ptrs.has(ev.pointerId)) return; ptrs.delete(ev.pointerId); if (!g) return;
    if (g.kind === 'pinch') { g = ptrs.size ? { kind: 'none' } : null; return; }
    if (ptrs.size) return;
    if (g.kind === 'tap' && ev.type === 'pointerup') { const i = hit(g.start); AP.sel = i >= 0 ? aptRooms()[i].id : null; render(); }
    else if (g.kind === 'drag') { const e = est(AP.eid), now = e.rooms; AP.frozen = null; if (ev.type === 'pointerup') { AP.hist.push(g.before.map(r => ({ id: r.id, planX: r.planX, planY: r.planY, planRot: r.planRot }))); touchEst(e); } else e.rooms = g.before; render(); }
    g = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', ev => { ev.preventDefault(); const r = cv.getBoundingClientRect(), c = { x: ev.clientX - r.left, y: ev.clientY - r.top }, v0 = AP.view, k = clamp(v0.k * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), 0.4, 8), f = k / v0.k; AP.view = { k, dx: c.x - (c.x - v0.dx) * f, dy: c.y - (c.y - v0.dy) * f }; aptDraw(); }, { passive: false });
  cv.addEventListener('dblclick', () => { AP.view = { k: 1, dx: 0, dy: 0 }; aptDraw(); });
}
