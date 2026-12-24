// Потолок — PDF «Замеры для изготовления полотна» и «Проект для клиента» (перенос MeasurePdf.kt).
// Листы рисуются на canvas (кириллица без шрифтов) и собираются в PDF из JPEG-картинок.
const PDF_W = 595, PDF_H = 842, PDF_M = 36, PDF_K = 2.5;
const pdfInk = '#1B2733', pdfBlue = '#2F5D8A', pdfGray = '#7A8794', pdfLine = '#D5DBE1';
const cmTxt = m => { const v = Math.round(m * 1000) / 10; return (v % 1 === 0 ? String(v) : String(v).replace('.', ',')); };

function measureSheet(r) {
  if (!R.hasShape(r)) return null;
  const p = r.shape, n = p.length;
  const walls = p.map((_, i) => [Geo.wallName(p, i), Math.round(R.wallLen(r, i) * 1000) / 1000]);
  const angles = p.map((_, i) => [Geo.letter(i), Math.round(Geo.angle(p, i) * 10) / 10]);
  const matches = p.every((_, i) => Math.abs(R.wallLen(r, i) - Geo.wall(p, i)) < 0.015);
  const pairs = n === 4 ? [[0, 2], [1, 3]] : n > 4 ? Array.from({ length: n - 3 }, (_, k) => [0, k + 2]) : [];
  const measured = Diag.clean(n, r.diags), has = ([a, b]) => measured.some(d => d.a === a && d.b === b);
  const diagonals = matches ? pairs.filter(q => !has(q)).map(([a, b]) => [Geo.letter(a) + '–' + Geo.letter(b), Math.round(hyp(p[b].x - p[a].x, p[b].y - p[a].y) * 1000) / 1000]) : [];
  return { walls, angles, diagonals, measured: measured.map(d => [Diag.name(d), d.len]), matches, area: R.area(r), perimeter: R.perimeter(r) };
}

function pdfPage() {
  const c = document.createElement('canvas'); c.width = PDF_W * PDF_K; c.height = PDF_H * PDF_K;
  const g = c.getContext('2d'); g.scale(PDF_K, PDF_K); g.fillStyle = '#fff'; g.fillRect(0, 0, PDF_W, PDF_H); return [c, g];
}
/** Текст на листе. max — ширина места: длинный перевод рисуется чуть мельче, а не обрезается и не налезает. */
function T(g, s, x, y, size, bold, color, align, max) { s = tr(s); if (max) { const w = W_(g, s, size, bold); if (w > max) size *= max / w; } g.font = `${bold ? 700 : 500} ${size}px Manrope,system-ui,-apple-system,sans-serif`; g.fillStyle = color || pdfInk; g.textAlign = align || 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); return g.measureText(s).width; }
function W_(g, s, size, bold) { s = tr(s); g.font = `${bold ? 700 : 500} ${size}px Manrope,system-ui,-apple-system,sans-serif`; return g.measureText(s).width; }
function L(g, x1, y1, x2, y2, color, w, dash) { g.save(); g.strokeStyle = color; g.lineWidth = w; if (dash) g.setLineDash(dash); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); }

function pdfHeader(g, e, client) {
  const M = PDF_M; let y = M + 6;
  T(g, client ? 'Проект натяжного потолка' : 'Замеры для изготовления полотна', M, y + 12, 17, true, null, null, PDF_W - 2 * M); y += 22;
  const who = [S.settings.company, S.settings.companyPhone].filter(Boolean).join(', ');
  T(g, [tr('Дата: ' + new Date().toLocaleDateString('ru-RU')), who ? tp('Мастер: {0}', who) : null].filter(Boolean).join('    '), M, y + 10, 10, false, pdfGray, null, PDF_W - 2 * M); y += 15;
  if (client) { const cl = (e.id === DEMO_ID ? [trName(e.client), e.phone, trName(e.address)] : [e.client, e.phone, e.address]).filter(Boolean).join(', '); if (cl) { T(g, tp('Заказчик: {0}', cl), M, y + 10, 10, false, pdfGray, null, PDF_W - 2 * M); y += 15; } }
  L(g, M, y + 4, PDF_W - M, y + 4, pdfGray, 1); return y + 14;
}
function pdfFooter(g, text, no, pages) { const M = PDF_M; T(g, text, M, PDF_H - M + 6, 8.5, false, pdfGray, null, PDF_W - 2 * M - 12 - W_(g, `Лист ${no} из ${pages}`, 8.5)); T(g, `Лист ${no} из ${pages}`, PDF_W - M, PDF_H - M + 6, 8.5, false, pdfGray, 'right'); }
const qtyLines = (r, prices) => Calc.lines(r, prices).filter(l => l.qty > 0);
const qtyText = (q, u) => num(Geo.round(q)) + ' ' + u;

function pdfRoom(g, r, prices, box, client) {
  const pts = r.shape, pad = 34, [bw, bh] = Geo.bounds(pts), bx = box.x, by = box.y, BW = box.w, BH = box.h;
  const sc = Math.min((BW - 2 * pad) / Math.max(bw, 1), (BH - 2 * pad) / Math.max(bh, 1));
  const ox = bx + (BW - bw * sc) / 2 - Math.min(...pts.map(q => q.x)) * sc, oy = by + (BH - bh * sc) / 2 - Math.min(...pts.map(q => q.y)) * sc;
  const X = q => ox + q.x * sc, Y = q => oy + q.y * sc;
  g.save(); g.strokeStyle = pdfLine; g.lineWidth = .8; rrect(g, bx, by, BW, BH, 8); g.stroke(); g.restore();
  g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(X(q), Y(q)) : g.moveTo(X(q), Y(q))); g.closePath(); g.fillStyle = '#EAF1F8'; g.fill(); g.strokeStyle = pdfBlue; g.lineWidth = 2.2; g.stroke();
  const cx = pts.reduce((a, q) => a + X(q), 0) / pts.length, cy = pts.reduce((a, q) => a + Y(q), 0) / pts.length;
  if (!client) Diag.clean(pts.length, r.diags).forEach(d => {
    const a = pts[d.a], b = pts[d.b], c = '#0B7A6F'; L(g, X(a), Y(a), X(b), Y(b), c, 1, [6, 4]);
    const t = cmTxt(d.len), tw = W_(g, t, 10, true), x = X(a) + (X(b) - X(a)) * .36, y = Y(a) + (Y(b) - Y(a)) * .36; g.fillStyle = '#EAF1F8'; g.fillRect(x - tw / 2 - 2, y - 7, tw + 4, 13); T(g, t, x, y + 3.5, 10, true, c, 'center');
  });
  if (client) {
    const byId = Object.fromEntries(prices.map(p => [p.id, p]));
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], pid = R.wallProfile(r, i);
      if (pid) L(g, X(a), Y(a), X(b), Y(b), styleOf(prices, pid).color, 3.2);
      const cu = r.wallCurtains[i];
      if (cu) { let nx = -(Y(b) - Y(a)), ny = X(b) - X(a); const nl = Math.max(1, hyp(nx, ny)); nx /= nl; ny /= nl; const mx = (X(a) + X(b)) / 2, my = (Y(a) + Y(b)) / 2; if ((cx - mx) * nx + (cy - my) * ny < 0) { nx = -nx; ny = -ny; } const f = clamp(R.curtainLen(r, i) / Math.max(R.wallLen(r, i), 1e-6), 0, 1); L(g, X(a) + nx * 6, Y(a) + ny * 6, X(a) + (X(b) - X(a)) * f + nx * 6, Y(a) + (Y(b) - Y(a)) * f + ny * 6, curtainColor(prices, cu.id), 2.5, [6, 4]); }
    });
    (r.tracks || []).forEach(t => {
      const p = byId[t.trackId], line = p?.look === 'LIGHT_LINE', curt = p?.category === 'CURTAIN';
      Trk.segs(t).forEach(([a, b]) => L(g, X(a), Y(a), X(b), Y(b), curt ? curtainColor(prices, t.trackId) : line ? '#E0B84A' : pdfInk, line ? 5 : curt ? 2.5 : 3.5, curt ? [6, 4] : null));
      Trk.lampPoints(t).forEach(([q]) => { g.beginPath(); g.arc(X(q), Y(q), 3, 0, 7); g.fillStyle = '#B0874B'; g.fill(); });
    });
    r.lights.forEach(l => {
      const look = byId[l.id]?.look, col = lightColor(prices, l.id), x = X(l), y = Y(l); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 1.6;
      if (look === 'CHANDELIER') { g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
      else if (look === 'VENT') g.strokeRect(x - 6, y - 6, 12, 12);
      else if (look === 'SPOT_SQUARE') { g.strokeRect(x - 5, y - 5, 10, 10); g.beginPath(); g.arc(x, y, 1.5, 0, 7); g.fill(); }
      else { g.beginPath(); g.arc(x, y, 5, 0, 7); g.stroke(); g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); }
    });
  }
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], mx = (X(a) + X(b)) / 2, my = (Y(a) + Y(b)) / 2; let nx = -(Y(b) - Y(a)), ny = X(b) - X(a); const nl = Math.max(1, hyp(nx, ny)); nx /= nl; ny /= nl;
    if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const t = cmTxt(R.wallLen(r, i)), tw = W_(g, t, 10.5, true), tx = mx + nx * 13 - tw / 2, ty = my + ny * 13 + 4;
    g.fillStyle = '#fff'; g.fillRect(tx - 2, ty - 10, tw + 4, 13); T(g, t, tx, ty, 10.5, true, pdfBlue);
  });
  pts.forEach((q, i) => { const dx = X(q) - cx, dy = Y(q) - cy, dl = Math.max(1, hyp(dx, dy)), l = Geo.letter(i); T(g, l, X(q) + dx / dl * 12, Y(q) + dy / dl * 12 + 4, 10, true, '#8A6A3A', 'center'); });
  const yy = by + BH - 10; L(g, bx + 10, yy, bx + 10 + sc, yy, pdfGray, 1.5); T(g, '1 м', bx + 14 + sc, yy + 3, 8.5, false, pdfGray); T(g, 'см', bx + BW - 22, by + 14, 8.5, false, pdfGray);
}
function pdfLegend(g, r, prices, x0, y0) {
  if (y0 > PDF_H - PDF_M - 40) return;
  const byId = Object.fromEntries(prices.map(p => [p.id, p])), items = [];
  [...new Set(r.shape.map((_, i) => R.wallProfile(r, i)).filter(Boolean))].forEach(id => byId[id] && items.push([styleOf(prices, id).color, byId[id].name]));
  [...new Set(r.wallCurtains.filter(Boolean).map(c => c.id))].forEach(id => byId[id] && items.push([curtainColor(prices, id), 'Подшторник: ' + byId[id].name]));
  let x = x0, y = y0;
  items.forEach(([col, name]) => { const w = 22 + W_(g, name, 9.5) + 14; if (x + w > PDF_W - PDF_M) { x = x0; y += 14; } L(g, x, y + 6, x + 16, y + 6, col, 3); T(g, name, x + 20, y + 10, 9.5); x += w; });
}
function pdfRoomPage(e, r, prices, no, pages, client) {
  const [c, g] = pdfPage(), M = PDF_M; let y = pdfHeader(g, e, client);
  const cv = prices.find(p => p.id === r.canvasId && p.category === 'CANVAS');
  T(g, r.name || 'Комната', M, y + 14, 15, true, pdfBlue, null, (PDF_W - 2 * M) * .5); if (cv) T(g, 'Полотно: ' + cv.name, PDF_W - M, y + 14, 11, false, null, 'right', (PDF_W - 2 * M) * .47); y += 24;
  const sh = measureSheet(r);
  if (!sh) { T(g, `Чертёж не нарисован. Площадь ${num(R.area(r))} м², периметр ${num(R.perimeter(r))} м.`, M, y + 12, 11); return c; }
  // длинный список: чертёж чуть меньше, строки плотнее — ни одна стена и ни одна позиция не пропадает
  const items = client ? qtyLines(r, prices) : [], rows = client ? items.length : Math.max(r.shape.length, sh.measured.length + sh.diagonals.length), BH = client ? 330 : 360, room0 = PDF_H - M - 14 - (y + 14 + 22 + 17) - (client ? 26 : 0);
  const boxH = clamp(room0 - rows * 16, 200, BH), st = Math.min(16, (room0 - boxH) / Math.max(1, rows)), fs = Math.min(10.5, st * 0.72);
  const box = { x: M, y, w: PDF_W - 2 * M, h: boxH }; pdfRoom(g, r, prices, box, client); y = box.y + box.h + 14;
  T(g, `Площадь ${num(sh.area)} м²    Периметр ${num(sh.perimeter)} м    Углов ${r.shape.length}`, M, y + 11, 11, true, null, null, PDF_W - 2 * M); y += 22;
  const colW = (PDF_W - 2 * M) / 3;
  const table = (x, title, rows) => { let yy = y; T(g, title, x, yy + 11, 11, true, null, null, colW - 12); yy += 17; for (const [k, v] of rows) { T(g, k, x, yy + st * .64, fs, false, null, null, colW - 30 - W_(g, v, fs, true)); T(g, v, x + colW - 22, yy + st * .64, fs, true, null, 'right'); L(g, x, yy + st * .88, x + colW - 22, yy + st * .88, pdfLine, .5); yy += st; } return yy; };
  if (client) {
    let yy = y; const w2 = PDF_W - 2 * M; T(g, 'Что будет в комнате', M, yy + 11, 11, true); yy += 17;
    for (const l of items) { const v = qtyText(l.qty, l.unit); let name = tr(l.name); while (W_(g, name, fs) > w2 - W_(g, v, fs, true) - 16 && name.length > 4) name = name.slice(0, -2) + '…'; T(g, name, M, yy + st * .64, fs); T(g, v, M + w2, yy + st * .64, fs, true, null, 'right'); L(g, M, yy + st * .88, M + w2, yy + st * .88, pdfLine, .5); yy += st; }
    pdfLegend(g, r, prices, M, yy + 8); pdfFooter(g, 'Чертёж в масштабе. Цены — в смете у мастера.', no, pages); return c;
  }
  table(M, 'Стены, см', sh.walls.map(([k, v]) => [k, cmTxt(v)]));
  table(M + colW, 'Углы (по чертежу)', sh.angles.map(([k, v]) => [k, num(v) + '°']));
  if (sh.measured.length) table(M + 2 * colW, 'Диагонали, см', sh.measured.map(([k, v]) => [k + ' ' + tr('(замер)'), cmTxt(v)]).concat(sh.diagonals.map(([k, v]) => [k + ' ' + tr('(по чертежу)'), cmTxt(v)])));
  else if (sh.diagonals.length) table(M + 2 * colW, 'Диагонали, см (по чертежу)', sh.diagonals.map(([k, v]) => [k, cmTxt(v)]));
  else if (r.shape.length > 3) { T(g, 'Диагонали', M + 2 * colW, y + 11, 11, true); ['Чертёж приблизительный —', 'диагонали замерьте', 'на объекте.'].forEach((l, k) => T(g, l, M + 2 * colW, y + 28 + k * 13, 9.5, false, pdfGray, null, colW)); }
  pdfFooter(g, sh.measured.length ? 'Длины стен и диагонали (замер) — как вписал мастер. Чертёж в масштабе, углы — по чертежу.' : 'Длины стен — как вписал мастер. Чертёж в масштабе, углы и диагонали — по чертежу.', no, pages); return c;
}
function pdfSummary(e, prices, pages) {
  const [c, g] = pdfPage(), M = PDF_M, w = PDF_W - 2 * M; let y = pdfHeader(g, e, true);
  T(g, 'Итого по проекту', M, y + 14, 15, true, pdfBlue); y += 26;
  T(g, `Помещений: ${e.rooms.length}    Общая площадь: ${num(Geo.round(e.rooms.reduce((a, r) => a + R.area(r), 0)))} м²    Периметр: ${num(Geo.round(e.rooms.reduce((a, r) => a + R.perimeter(r), 0)))} м`, M, y + 11, 11, false, null, null, w); y += 22;
  const sum = new Map(); e.rooms.forEach(r => qtyLines(r, prices).forEach(l => { const k = l.name + '\u0001' + l.unit; sum.set(k, (sum.get(k) || 0) + l.qty); }));
  // все комнаты и все позиции помещаются на лист: чем их больше, тем плотнее строки
  const st = Math.min(16, (PDF_H - M - 14 - y - 28) / Math.max(1, e.rooms.length + sum.size)), fs = Math.min(10.5, st * 0.72);
  for (const r of e.rooms) { T(g, `${r.name}: ${num(R.area(r))} м², периметр ${num(R.perimeter(r))} м`, M, y + st * .64, fs, false, null, null, w); y += st; }
  y += 10; T(g, 'Количество', M, y + 11, 12, true); y += 18;
  for (const [k, q] of sum) { const [n, u] = k.split('\u0001'); T(g, n, M, y + st * .64, fs, false, null, null, w - 12 - W_(g, qtyText(q, u), fs, true)); T(g, qtyText(q, u), M + w, y + st * .64, fs, true, null, 'right'); L(g, M, y + st * .88, M + w, y + st * .88, pdfLine, .5); y += st; }
  pdfFooter(g, 'Цены — в смете у мастера.', pages, pages); return c;
}

// --- сборка PDF из JPEG-листов ---
function buildPdf(canvases) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n`); body(); add('\nendobj\n'); };
  const n = canvases.length, kids = [];
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const jpgs = canvases.map(c => { const d = atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), u = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) u[i] = d.charCodeAt(i); return u; });
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`));
  jpgs.forEach((j, i) => {
    const p = 3 + i * 3, im = p + 1, ct = p + 2, cs = `q ${PDF_W} 0 0 ${PDF_H} 0 0 cm /Im0 Do Q`;
    obj(p, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    obj(im, () => { add(`<< /Type /XObject /Subtype /Image /Width ${canvases[i].width} /Height ${canvases[i].height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.length} >>\nstream\n`); add(j); add('\nendstream'); });
    obj(ct, () => add(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
  });
  const total = 3 + n * 3, xref = len;
  add(`xref\n0 ${total}\n0000000000 65535 f \n`); for (let i = 1; i < total; i++) add(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  add(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
function makePdf(e, client) {
  const list = e.rooms.length ? e.rooms : [newRoom('—')], pages = list.length + (client ? 1 : 0);
  const cs = list.map((r, i) => pdfRoomPage(e, r, PX(e), i + 1, pages, client)); if (client) cs.push(pdfSummary(e, PX(e), pages));
  return buildPdf(cs);
}
async function sharePdf(e, client) {
  const d = new Date(), pad = x => String(x).padStart(2, '0');
  const name = (client ? 'Proekt_' : 'Zamery_') + `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.pdf`;
  try {
    await document.fonts?.ready; const blob = makePdf(e, client), file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: client ? 'Проект натяжного потолка' : 'Замеры для изготовления полотна' });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  } catch (err) { if (err.name !== 'AbortError') { console.error(err); toast('Не удалось сделать PDF'); } }
}
