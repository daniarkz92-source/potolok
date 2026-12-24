// Потолок — данные и расчёты (перенос из Android: Model.kt, Geometry.kt, Lights.kt, Tracks.kt)
'use strict';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const P = (x, y) => ({ x, y });
const hyp = Math.hypot;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

// ---------- прайс ----------
const CAT = {
  CANVAS: { title: 'Полотна', unit: 'м²' },
  PROFILE: { title: 'Профиль (держатель полотна)', unit: 'м.п.' },
  INSERT: { title: 'Вставки', unit: 'м.п.' },
  CURTAIN: { title: 'Подшторники', unit: 'м.п.' },
  LIGHT: { title: 'Софиты и светильники', unit: 'шт' },
  EXTRA: { title: 'Дополнительные работы', unit: 'шт' },
};
const CATS = Object.keys(CAT);
function pi(id, category, name, price, look = 'NONE', color = '#f5f5f2') {
  return { id, category, name, price, look, color, perMeter: name.includes('за метр'), unitName: '', offPlan: false };
}
const DEFAULT_PRICES = [
  pi('c_matte', 'CANVAS', 'Матовое белое', 3000, 'MATTE', '#f4f4f1'),
  pi('c_gloss', 'CANVAS', 'Глянцевое', 3500, 'GLOSS', '#ffffff'),
  pi('c_satin', 'CANVAS', 'Сатиновое', 3300, 'SATIN', '#f7f3ec'),
  pi('c_color', 'CANVAS', 'Цветное (матовое/глянец)', 4000, 'COLOR', '#9fb8c9'),
  pi('c_black', 'CANVAS', 'Чёрный глянец', 4200, 'GLOSS', '#1e1f22'),
  pi('c_fabric', 'CANVAS', 'Тканевое (Descor/Clipso)', 8000, 'FABRIC', '#f0ece3'),
  pi('pr_std', 'PROFILE', 'Галтель', 500, 'STANDARD'),
  pi('pr_bag_ins', 'PROFILE', 'Багет + вставка', 800, 'BAGUETTE_INSERT'),
  pi('pr_shadow_pvc', 'PROFILE', 'Теневой профиль ПВХ', 3000, 'SHADOW'),
  pi('pr_shadow', 'PROFILE', 'Теневой профиль алюминиевый', 5000, 'SHADOW'),
  pi('pr_float', 'PROFILE', 'Парящий профиль с LED-подсветкой', 9000, 'FLOATING'),
  pi('in_white', 'INSERT', 'Вставка-заглушка белая', 300),
  pi('in_color', 'INSERT', 'Вставка цветная', 400),
  pi('ct_mdf', 'CURTAIN', 'Подшторник МДФ', 2500),
  pi('ct_euro', 'CURTAIN', 'Подшторник евробрус', 3500),
  pi('ct_pk_pvc', 'CURTAIN', 'ПК-профиль ПВХ (скрытый карниз)', 5000),
  pi('ct_pk_alu', 'CURTAIN', 'ПК-профиль алюминиевый (скрытый карниз)', 7000),
  pi('l_spot', 'LIGHT', 'Софит точечный GX53 (с установкой)', 3500, 'SPOT'),
  pi('l_spot_led', 'LIGHT', 'Софит LED встраиваемый (с установкой)', 4500, 'SPOT'),
  pi('l_spot_double', 'LIGHT', 'Софит двойной (с установкой)', 7000, 'SPOT_DOUBLE'),
  pi('l_spot_square', 'LIGHT', 'Софит квадратный (с установкой)', 5000, 'SPOT_SQUARE'),
  pi('l_bh10', 'LIGHT', 'Софит встроенный BH10 (с установкой)', 5000, 'BH10'),
  pi('l_chandelier', 'LIGHT', 'Установка люстры (закладная)', 4000, 'CHANDELIER'),
  pi('l_line', 'LIGHT', 'Световая линия, за метр', 12000, 'LIGHT_LINE'),
  pi('l_track', 'LIGHT', 'Магнитный трек для стаканчиков, за метр', 15000, 'TRACK'),
  pi('l_cup', 'LIGHT', 'Светильник-стаканчик на трек', 7000, 'CUP'),
  pi('l_track_surf', 'LIGHT', 'Накладной магнитный трек, за метр', 12000, 'TRACK_SURFACE'),
  pi('l_linear', 'LIGHT', 'Линейный светильник на трек', 9000, 'LINEAR'),
  pi('e_vent', 'EXTRA', 'Встроенная вытяжка (кольцо)', 3500, 'VENT'),
  pi('e_pipe', 'EXTRA', 'Обвод трубы', 1500),
  pi('e_corner', 'EXTRA', 'Дополнительный угол (свыше 4)', 500),
  pi('e_cornice', 'EXTRA', 'Скрытый карниз, за метр', 6000),
  pi('e_tile', 'EXTRA', 'Монтаж по плитке, за метр', 500),
];
const PRICES_VERSION = 5;
const unitOf = p => p.unitName || (p.category === 'CANVAS' ? 'м²' : ['PROFILE', 'INSERT', 'CURTAIN'].includes(p.category) ? 'м.п.' : p.perMeter ? 'м.п.' : 'шт');
const shortName = n => String(n).split(' (')[0].trim();

const FOLDERS = [['wait', 'Ожидают ответа'], ['work', 'В работе'], ['done', 'Завершённые']];
const ROOM_TYPES = ['Прихожая', 'Зал', 'Кухня', 'Спальня', 'Детская', 'Балкон', 'Туалет', 'Ванная', 'Гардероб', 'Коридор'];
function roomNameAdd(rooms, type) {
  const re = new RegExp('^' + type.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: (\\d+))?$');
  const same = rooms.filter(r => re.test(r.name.trim()));
  if (!same.length) return type;
  const nums = same.map(r => +(r.name.trim().match(re)[1] || 1));
  rooms.forEach(r => { if (r.name.trim() === type) r.name = type + ' 1'; });
  return type + ' ' + (Math.max(...nums) + 1);
}

// ---------- геометрия ----------
const Geo = {
  round: (v, step = 0.01) => Math.round(v / step) * step,
  area(p) { if (p.length < 3) return 0; let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; },
  wall(p, i) { const a = p[i], b = p[(i + 1) % p.length]; return hyp(b.x - a.x, b.y - a.y); },
  letter: i => i < 26 ? String.fromCharCode(65 + i) : 'A' + (i - 25),
  wallName(p, i) { return Geo.letter(i) + '–' + Geo.letter((i + 1) % p.length); },
  lens(p, typed) { return p.map((_, i) => typed[i] ?? Geo.wall(p, i)); },
  angle(p, i) {
    const n = p.length, a = p[(i - 1 + n) % n], o = p[i], b = p[(i + 1) % n];
    const v1x = a.x - o.x, v1y = a.y - o.y, v2x = b.x - o.x, v2y = b.y - o.y;
    let d = Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y) * 180 / Math.PI;
    let s = 0; for (let k = 0; k < n; k++) s += p[k].x * p[(k + 1) % n].y - p[(k + 1) % n].x * p[k].y;
    if (s > 0) d = -d; if (d < 0) d += 360; return d;
  },
  straighten(p, tolDeg = 15) {
    const n = p.length; if (n < 3) return p;
    const tan = Math.tan(tolDeg * Math.PI / 180);
    const gx = [...Array(n).keys()], gy = [...Array(n).keys()];
    const find = (g, i) => { while (g[i] !== i) i = g[i]; return i; };
    const union = (g, a, b) => { g[find(g, a)] = find(g, b); };
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = Math.abs(p[j].x - p[i].x), dy = Math.abs(p[j].y - p[i].y); if (dy <= tan * dx) union(gy, i, j); else if (dx <= tan * dy) union(gx, i, j); }
    const avg = (g, key) => { const m = {}; for (let i = 0; i < n; i++) { const r = find(g, i); (m[r] = m[r] || []).push(p[i][key]); } for (const k in m) m[k] = m[k].reduce((a, b) => a + b, 0) / m[k].length; return m; };
    const mx = avg(gx, 'x'), my = avg(gy, 'y');
    const q = p.map((_, i) => P(Geo.round(mx[find(gx, i)]), Geo.round(my[find(gy, i)])));
    if (q.some((_, i) => Geo.wall(q, i) < 0.05) || Geo.area(q) < 0.1) return p;
    return q;
  },
  stretchTol: old => Math.min(0.25, old / 2),
  stretchAffected(p, i) {
    const n = p.length, old = Geo.wall(p, i); if (old < 1e-6) return [];
    const a = p[i], b = p[(i + 1) % n], ux = (b.x - a.x) / old, uy = (b.y - a.y) / old, cut = old - Geo.stretchTol(old);
    const moved = p.map(q => (q.x - a.x) * ux + (q.y - a.y) * uy >= cut);
    const out = []; for (let w = 0; w < n; w++) if (w !== i && moved[w] !== moved[(w + 1) % n]) out.push(w); return out;
  },
  squareness(p) { let s = 0; for (let k = 0; k < p.length; k++) { const a = Geo.angle(p, k); s += Math.abs(a - 90 * Math.round(a / 90)); } return s; },
  circleNear(c1, r1, c2, r2, near) {
    const dx = c2.x - c1.x, dy = c2.y - c1.y, d = hyp(dx, dy);
    if (d < 1e-9 || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return null;
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
    const mx = c1.x + a * dx / d, my = c1.y + a * dy / d;
    const p1 = P(mx + h * dy / d, my - h * dx / d), p2 = P(mx - h * dy / d, my + h * dx / d);
    return hyp(p1.x - near.x, p1.y - near.y) <= hyp(p2.x - near.x, p2.y - near.y) ? p1 : p2;
  },
  normalize(p) { if (!p.length) return p; const mx = Math.min(...p.map(q => q.x)), my = Math.min(...p.map(q => q.y)); return p.map(q => P(Geo.round(q.x - mx, 0.001), Geo.round(q.y - my, 0.001))); },
  // стены пересекаются (контур «восьмёркой») — площадь такого рисунка неверна
  selfCross(p) {
    const n = p.length; if (n < 4) return false;
    const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    for (let i = 0; i < n; i++) for (let k = i + 2; k < n; k++) {
      if (i === 0 && k === n - 1) continue;
      const a = p[i], b = p[i + 1], c = p[k], d = p[(k + 1) % n], d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
      if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return true;
    }
    return false;
  },
  // направления стен по осям (0 — вправо, 1 — вниз, 2 — влево, 3 — вверх); null — есть косая стена (дальше tolDeg от оси)
  dirs(p, tolDeg = 15) {
    const n = p.length; if (n < 4) return null; const out = [];
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], g = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI, k = Math.round(g / 90);
      if (Math.abs(g - k * 90) > tolDeg) return null; out.push(((k % 4) + 4) % 4);
    }
    return out.some((k, i) => (out[(i + 1) % n] - k + 4) % 4 === 2) ? null : out;
  },
  /**
   * Комната с прямыми углами по вписанным длинам: длины точно как у мастера, углы — как можно ближе к 90°.
   * Если замеры не сходятся (стены чуть косые) — невязка делится между углами поровну. null — не получается (больше 15°).
   */
  squareFit(lens, dirs) {
    const n = lens.length, d = lens.map(() => 0), th = i => dirs[i] * Math.PI / 2 + d[i];
    for (let it = 0; it < 30; it++) {
      let rx = 0, ry = 0, a = 0, b = 0, c = 0;
      for (let i = 0; i < n; i++) { const co = Math.cos(th(i)) * lens[i], si = Math.sin(th(i)) * lens[i]; rx += co; ry += si; a += si * si; b -= si * co; c += co * co; }
      if (hyp(rx, ry) < 1e-7) break;
      const det = a * c - b * b; if (Math.abs(det) < 1e-9) return null;
      const lx = -(c * rx - b * ry) / det, ly = -(a * ry - b * rx) / det;
      for (let i = 0; i < n; i++) { const t = th(i); d[i] += lens[i] * (-Math.sin(t) * lx + Math.cos(t) * ly); }
      if (d.some(v => Math.abs(v) > 0.262)) return null;
    }
    const out = []; let x = 0, y = 0; for (let i = 0; i < n; i++) { out.push(P(x, y)); x += Math.cos(th(i)) * lens[i]; y += Math.sin(th(i)) * lens[i]; }
    if (hyp(x, y) > 0.002) return null;
    const q = Geo.normalize(out); return Geo.selfCross(q) || Geo.area(q) < 0.1 ? null : q;
  },
  splitWall(p, i) { const a = p[i], b = p[(i + 1) % p.length]; const m = P(Geo.round((a.x + b.x) / 2), Geo.round((a.y + b.y) / 2)); const q = p.slice(); q.splice(i + 1, 0, m); return q; },
  rect: (l, w) => [P(0, 0), P(l, 0), P(l, w), P(0, w)],
  bounds(p) { if (!p.length) return [0, 0]; const xs = p.map(q => q.x), ys = p.map(q => q.y); return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; },
};

// ---------- треки ----------
const Trk = {
  segs(t) { const s = []; for (let i = 0; i + 1 < t.pts.length; i++) s.push([t.pts[i], t.pts[i + 1]]); if (t.closed && t.pts.length > 2) s.push([t.pts[t.pts.length - 1], t.pts[0]]); return s; },
  length(t) { return Trk.segs(t).reduce((s, [a, b]) => s + hyp(b.x - a.x, b.y - a.y), 0); },
  lampPoints(t) {
    const n = t.lamps || 0, total = Trk.length(t); if (n <= 0 || total <= 0) return [];
    const ss = Trk.segs(t), out = [];
    for (let k = 0; k < n; k++) {
      let d = total * (k + 0.5) / n;
      for (let si = 0; si < ss.length; si++) {
        const [a, b] = ss[si], l = hyp(b.x - a.x, b.y - a.y);
        if (d <= l || si === ss.length - 1) { const tt = l === 0 ? 0 : clamp(d / l, 0, 1); out.push([P(a.x + (b.x - a.x) * tt, a.y + (b.y - a.y) * tt), [(b.x - a.x) / (l || 1), (b.y - a.y) / (l || 1)]]); break; }
        d -= l;
      }
    }
    return out;
  },
  map: (t, f) => ({ ...t, pts: t.pts.map(f) }),
  distTo(t, q) { let best = Infinity; for (const [a, b] of Trk.segs(t)) { const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; const u = l2 === 0 ? 0 : clamp(((q.x - a.x) * dx + (q.y - a.y) * dy) / l2, 0, 1); best = Math.min(best, hyp(q.x - (a.x + u * dx), q.y - (a.y + u * dy))); } return best; },
};
const Tracks = {
  isTrack: p => ['TRACK', 'TRACK_SURFACE', 'LIGHT_LINE'].includes(p.look),
  isLamp: p => p.look === 'CUP' || p.look === 'LINEAR',
  fromTracks: p => Tracks.isTrack(p) || Tracks.isLamp(p),
  isCurtainT: (t, prices) => prices.find(p => p.id === t.trackId)?.category === 'CURTAIN',
  autoLamps(len, lampId, prices) { const lamp = prices.find(p => p.id === lampId); if (!lamp) return 0; const rate = lamp.look === 'LINEAR' ? 1 : 2; return Math.max(1, Math.round(len * rate + 1e-6)); },
  make(trackId, pts, closed, lampId, prices) { const t = { trackId, pts, closed, lampId: lampId || null, lamps: 0 }; t.lamps = Tracks.autoLamps(Trk.length(t), lampId, prices); return t; },
  resize0(t, newLen, prices) {
    const old = Trk.length(t); if (old < 1e-6 || newLen <= 0) return t;
    const k = newLen / old, cx = avg(t.pts.map(p => p.x)), cy = avg(t.pts.map(p => p.y));
    const r = Trk.map(t, q => P(Geo.round(cx + (q.x - cx) * k, 0.001), Geo.round(cy + (q.y - cy) * k, 0.001)));
    r.lamps = Tracks.autoLamps(Trk.length(r), r.lampId, prices); return r;
  },
  fits(shape, pts, closed) {
    if (shape.length < 3) return true;
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], steps = Math.max(1, Math.floor(hyp(b.x - a.x, b.y - a.y) / 0.02));
      for (let k = 0; k <= steps; k++) { const q = P(a.x + (b.x - a.x) * k / steps, a.y + (b.y - a.y) * k / steps); if (!Lights.inside(shape, q) && Lights.distToEdges(shape, q) > 0.0015) return false; }
    }
    return true;
  },
  fitsT: (shape, t) => Tracks.fits(shape, t.pts, t.closed),
  resize(t, newLen, prices, shape) {
    const want = Tracks.resize0(t, newLen, prices), old = Trk.length(t);
    if (newLen <= old || Tracks.fitsT(shape, want) || !Tracks.fitsT(shape, t)) return want;
    let lo = old, hi = newLen; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (Tracks.fitsT(shape, Tracks.resize0(t, m, prices))) lo = m; else hi = m; }
    return Tracks.resize0(t, Math.max(Math.floor(lo * 100 + 1e-6) / 100, old), prices);
  },
  clipEnd(shape, s0, e, build, closed) {
    if (Tracks.fits(shape, build(e), closed) || !Tracks.fits(shape, [s0], false)) return e;
    let lo = 0, hi = 1; for (let i = 0; i < 25; i++) { const m = (lo + hi) / 2; if (Tracks.fits(shape, build(P(s0.x + (e.x - s0.x) * m, s0.y + (e.y - s0.y) * m)), closed)) lo = m; else hi = m; }
    return P(Geo.round(s0.x + (e.x - s0.x) * lo, 0.001), Geo.round(s0.y + (e.y - s0.y) * lo, 0.001));
  },
  trackMeters: (room, id) => Geo.round((room.tracks || []).filter(t => t.trackId === id).reduce((s, t) => s + Trk.length(t), 0)),
  lampCount: (room, id) => (room.tracks || []).filter(t => t.lampId === id).reduce((s, t) => s + (t.lamps || 0), 0),
  centerRect(shape) {
    const xs = shape.map(p => p.x), ys = shape.map(p => p.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys), w = maxX - minX, h = maxY - minY;
    const x1 = Geo.round(minX + w * 0.25, 0.05), x2 = Geo.round(maxX - w * 0.25, 0.05), y1 = Geo.round(minY + h * 0.25, 0.05), y2 = Geo.round(maxY - h * 0.25, 0.05);
    return [P(x1, y1), P(x2, y1), P(x2, y2), P(x1, y2)];
  },
  centerL(shape) { const r = Tracks.centerRect(shape); return Tracks.fitIn(shape, [r[0], r[3], r[2]], false); },
  centerU(shape) { const r = Tracks.centerRect(shape); return Tracks.fitIn(shape, [r[3], r[0], r[1], r[2]], false); },
  fitIn(shape, pts, closed) {
    if (shape.length < 3 || Tracks.fits(shape, pts, closed)) return pts;
    const cx = avg(pts.map(p => p.x)), cy = avg(pts.map(p => p.y));
    for (let k = 1; k <= 16; k++) { const f = 1 - k * 0.05; const q = pts.map(p => P(Geo.round(cx + (p.x - cx) * f), Geo.round(cy + (p.y - cy) * f))); if (Tracks.fits(shape, q, closed)) return q; }
    return pts;
  },
  rayDist(q, dx, dy, a, b) { const ex = b.x - a.x, ey = b.y - a.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) return null; const t = ((a.x - q.x) * ey - (a.y - q.y) * ex) / den, u = ((a.x - q.x) * dy - (a.y - q.y) * dx) / den; return t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null; },
  wallDims(shape, t) {
    if (shape.length < 3 || t.pts.length < 2) return [];
    const ss = Trk.segs(t), out = [];
    ss.forEach(([a, b], si) => {
      const l = hyp(b.x - a.x, b.y - a.y); if (l < 0.05) return;
      const m = P((a.x + b.x) / 2, (a.y + b.y) / 2), nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
      for (const sg of [1, -1]) {
        const w = Lights.rayHit(shape, m, nx * sg, ny * sg); if (!w) continue; const d = hyp(w.x - m.x, w.y - m.y); if (d < 0.01) continue;
        const blocked = ss.some((s2, k) => k !== si && (() => { const r = Tracks.rayDist(m, nx * sg, ny * sg, s2[0], s2[1]); return r != null && r < d - 1e-6; })());
        if (!blocked) out.push([m, P(Geo.round(w.x, 0.001), Geo.round(w.y, 0.001))]);
      }
    });
    if (!t.closed) for (const [e, prev] of [[t.pts[0], t.pts[1]], [t.pts[t.pts.length - 1], t.pts[t.pts.length - 2]]]) {
      const l = hyp(e.x - prev.x, e.y - prev.y); if (l < 1e-6) continue;
      const dx = (e.x - prev.x) / l, dy = (e.y - prev.y) / l, w = Lights.rayHit(shape, e, dx, dy); if (!w) continue;
      const d = hyp(w.x - e.x, w.y - e.y); if (d < 0.01) continue;
      const blocked = ss.some(s2 => { const r = Tracks.rayDist(e, dx, dy, s2[0], s2[1]); return r != null && r > 1e-4 && r < d - 1e-6; });
      if (!blocked) out.push([e, P(Geo.round(w.x, 0.001), Geo.round(w.y, 0.001))]);
    }
    return out;
  },
  shift: (t, dx, dy) => Trk.map(t, q => P(Geo.round(q.x + dx, 0.001), Geo.round(q.y + dy, 0.001))),
  alongLongestWall(shape) {
    if (!shape.length) return [];
    let i = 0; shape.forEach((_, k) => { if (Geo.wall(shape, k) > Geo.wall(shape, i)) i = k; });
    const a = shape[i], b = shape[(i + 1) % shape.length], l = Geo.wall(shape, i), ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
    let nx = -uy, ny = ux; const cx = avg(shape.map(p => p.x)), cy = avg(shape.map(p => p.y)), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    if ((cx - mx) * nx + (cy - my) * ny < 0) { nx = -nx; ny = -ny; }
    const pp = t => P(Geo.round(a.x + ux * l * t + nx * 0.6), Geo.round(a.y + uy * l * t + ny * 0.6));
    return [pp(0.15), pp(0.85)];
  },
  stretchScene(p, lights, tracks, i, newLen) {
    const old = Geo.wall(p, i); if (old < 1e-6 || newLen <= 0) return [p, lights, tracks];
    const a = p[i], b = p[(i + 1) % p.length], ux = (b.x - a.x) / old, uy = (b.y - a.y) / old, d = newLen - old, cut = old - Geo.stretchTol(old);
    const f = q => { const t = (q.x - a.x) * ux + (q.y - a.y) * uy; return t >= cut ? P(q.x + ux * d, q.y + uy * d) : q; };
    const fl = q => { const t = (q.x - a.x) * ux + (q.y - a.y) * uy; return t >= old / 2 ? P(q.x + ux * d, q.y + uy * d) : q; };
    return Tracks.normalizeScene(p.map(f), lights.map(l => ({ ...l, ...fl(l) })), tracks.map(t => Trk.map(t, fl)));
  },
  setWallKeep(p, lights, tracks, i, newLen, typed) {
    const n = p.length; if (n < 3 || i < 0 || i >= n || newLen <= 0) return [p, lights, tracks];
    const hit = Geo.stretchAffected(p, i).some(k => typed[k] != null);
    if (!hit) return Tracks.stretchScene(p, lights, tracks, i, newLen);
    const e = (i + 1) % n, f = (i + 2) % n, s = (i - 1 + n) % n, lens = Geo.lens(p, typed), a = p[i], b = p[e];
    const at = (k, q) => { const r = p.slice(); r[k] = P(Geo.round(q.x, 0.001), Geo.round(q.y, 0.001)); return r; };
    const c1 = Geo.circleNear(a, newLen, p[f], lens[e], b), c2 = Geo.circleNear(b, newLen, p[s], lens[s], a);
    const cands = [c1 && at(e, c1), c2 && at(i, c2)].filter(Boolean);
    let np = null, best = Infinity; cands.forEach((c, k) => { const sc = Geo.squareness(c) + 1e-6 * k; if (sc < best) { best = sc; np = c; } });
    if (!np) { const old = Geo.wall(p, i); if (old <= 1e-6) return [p, lights, tracks]; np = at(e, P(a.x + (b.x - a.x) / old * newLen, a.y + (b.y - a.y) / old * newLen)); }
    return Tracks.normalizeScene(np, lights, tracks);
  },
  normalizeScene(p, lights, tracks) {
    if (!p.length) return [p, lights, tracks];
    const mx = Math.min(...p.map(q => q.x)), my = Math.min(...p.map(q => q.y)), f = q => P(Geo.round(q.x - mx, 0.001), Geo.round(q.y - my, 0.001));
    return [p.map(f), lights.map(l => ({ ...l, ...f(l) })), tracks.map(t => Trk.map(t, f))];
  },
};
const avg = a => a.reduce((s, v) => s + v, 0) / (a.length || 1);

// ---------- софиты ----------
const Lights = {
  placeable: p => !p.offPlan && ((p.category === 'LIGHT' && !p.perMeter && !Tracks.fromTracks(p)) || p.look === 'VENT' || p.look === 'POINT'),
  inside(poly, q) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; },
  distToEdges(poly, q) { let best = Infinity; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; const t = l2 === 0 ? 0 : clamp(((q.x - a.x) * dx + (q.y - a.y) * dy) / l2, 0, 1); best = Math.min(best, hyp(q.x - (a.x + t * dx), q.y - (a.y + t * dy))); } return best; },
  autoLayout(shape, n, avoid = []) {
    if (n <= 0 || shape.length < 3) return [];
    const xs = shape.map(p => p.x), ys = shape.map(p => p.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const w = maxX - minX, h = maxY - minY, cx = minX + w / 2, cy = minY + h / 2;
    for (const [margin, gap] of [[0.25, 0.35], [0.15, 0.2], [0, 0]]) {
      let best = null, bestScore = Infinity;
      for (let cols = 1; cols <= 16; cols++) for (let rows = 1; rows <= 16; rows++) {
        if (cols * rows < n || cols * rows > n * 3 + 6) continue;
        const cw = w / cols, ch = h / rows, pts = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const q = P(Geo.round(minX + cw * (c + 0.5)), Geo.round(minY + ch * (r + 0.5)));
          if (!Lights.inside(shape, q) || Lights.distToEdges(shape, q) < margin || avoid.some(a => hyp(a.x - q.x, a.y - q.y) < gap)) continue;
          pts.push(q);
        }
        if (pts.length < n) continue;
        const score = (pts.length - n) * 3 + Math.abs(Math.log(Math.max(cw, 1e-3) / Math.max(ch, 1e-3)));
        if (score < bestScore) { bestScore = score; best = pts; }
      }
      if (best) return best.length === n ? best : best.slice().sort((a, b) => (hyp(b.x - cx, b.y - cy) + b.y * 1e-6 + b.x * 1e-9) - (hyp(a.x - cx, a.y - cy) + a.y * 1e-6 + a.x * 1e-9)).slice(0, n);
    }
    return Array.from({ length: n }, () => P(cx, cy));
  },
  relayout(room, id, n) { const others = room.lights.filter(l => l.id !== id); return others.concat(Lights.autoLayout(room.shape, n, others).map(q => ({ id, x: q.x, y: q.y }))); },
  relayoutPairs(room, id, n) {
    const others = room.lights.filter(l => l.id !== id), m = Math.ceil(n / 2), centers = Lights.autoLayout(room.shape, m, others);
    const [bw, bh] = Geo.bounds(room.shape), alongX = bw >= bh, d = 0.09, out = [];
    centers.forEach((c, k) => { if (out.length + 2 <= n || k < centers.length - 1) { if (alongX) out.push({ id, x: c.x - d, y: c.y }, { id, x: c.x + d, y: c.y }); else out.push({ id, x: c.x, y: c.y - d }, { id, x: c.x, y: c.y + d }); } else out.push({ id, x: c.x, y: c.y }); });
    return others.concat(out.slice(0, n));
  },
  fromQuantities(room, prices) {
    let r = { ...room, lights: [] };
    prices.filter(p => Lights.placeable(p) && (room.quantities[p.id] || 0) >= 1).sort((a, b) => (a.look === 'CHANDELIER' ? 0 : 1) - (b.look === 'CHANDELIER' ? 0 : 1))
      .forEach(p => { r = { ...r, lights: Lights.relayout(r, p.id, Math.floor(room.quantities[p.id])) }; });
    return r.lights;
  },
  relayoutAll(room, prices) {
    const counts = {}; room.lights.forEach(l => counts[l.id] = (counts[l.id] || 0) + 1);
    let r = { ...room, lights: [] };
    prices.filter(p => counts[p.id]).sort((a, b) => (a.look === 'CHANDELIER' ? 0 : 1) - (b.look === 'CHANDELIER' ? 0 : 1)).forEach(p => { r = { ...r, lights: Lights.relayout(r, p.id, counts[p.id]) }; });
    return r.lights;
  },
  rulers(shape, q) {
    const all = [];
    shape.forEach((a, i) => { const b = shape[(i + 1) % shape.length], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy; if (l2 < 1e-9) return; const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2; if (t < 0 || t > 1) return; const f = P(a.x + t * dx, a.y + t * dy); all.push([i, f, hyp(q.x - f.x, q.y - f.y)]); });
    all.sort((a, b) => a[2] - b[2]);
    const first = all[0]; if (!first) return [];
    const dir = i => { const a = shape[i], b = shape[(i + 1) % shape.length], l = hyp(b.x - a.x, b.y - a.y); return [(b.x - a.x) / l, (b.y - a.y) / l]; };
    const d1 = dir(first[0]);
    const second = all.slice(1).find(x => { const d = dir(x[0]); return Math.abs(d1[0] * d[1] - d1[1] * d[0]) > 0.5; }) || all[1];
    return [first, second].filter(Boolean);
  },
  rayHit(shape, q, dx, dy) {
    let best = Infinity;
    for (let i = 0; i < shape.length; i++) { const a = shape[i], b = shape[(i + 1) % shape.length], ex = b.x - a.x, ey = b.y - a.y, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue; const t = ((a.x - q.x) * ey - (a.y - q.y) * ex) / den, u = ((a.x - q.x) * dy - (a.y - q.y) * dx) / den; if (t > 1e-6 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t; }
    return best === Infinity ? null : P(q.x + dx * best, q.y + dy * best);
  },
  crosses(a, b, c, d) {
    const cr = (o, p, q) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x), same = (p, q) => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
    if (same(a, c) || same(a, d) || same(b, c) || same(b, d)) return false;
    const d1 = cr(c, d, a), d2 = cr(c, d, b), d3 = cr(a, b, c), d4 = cr(a, b, d);
    return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) && ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
  },
  dimensionChains(shape, pts, tol = 0.05) {
    if (shape.length < 3 || !pts.length) return [];
    const out = [];
    const add = (a, b) => { if (hyp(b.x - a.x, b.y - a.y) < 0.02) return; if (out.some(s => Lights.crosses(a, b, s[0], s[1]))) return; if (out.some(s => hyp(s[0].x - a.x, s[0].y - a.y) < 1e-6 && hyp(s[1].x - b.x, s[1].y - b.y) < 1e-6)) return; out.push([a, b]); };
    const uniq = []; pts.forEach(q => { if (!uniq.some(u => Math.abs(u.x - q.x) < 0.001 && Math.abs(u.y - q.y) < 0.001)) uniq.push(q); });
    for (const horizontal of [true, false]) {
      const key = q => horizontal ? q.y : q.x;
      const sorted = uniq.slice().sort((a, b) => key(a) - key(b)), gs = [];
      sorted.forEach(q => { if (gs.length && Math.abs(key(q) - key(gs[gs.length - 1][0])) <= tol) gs[gs.length - 1].push(q); else gs.push([q]); });
      for (const g of gs) {
        const line = g.slice().sort((a, b) => horizontal ? a.x - b.x : a.y - b.y), first = line[0], last = line[line.length - 1];
        const h1 = Lights.rayHit(shape, first, horizontal ? -1 : 0, horizontal ? 0 : -1); if (h1) add(h1, first);
        for (let i = 0; i + 1 < line.length; i++) { const a = line[i], b = line[i + 1]; if (Lights.inside(shape, P((a.x + b.x) / 2, (a.y + b.y) / 2))) add(a, b); }
        const h2 = Lights.rayHit(shape, last, horizontal ? 1 : 0, horizontal ? 0 : 1); if (h2) add(last, h2);
      }
    }
    return out;
  },
  crossDims(shape, others, q, tol = 0.05) {
    if (shape.length < 3) return [];
    const out = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const w = Lights.rayHit(shape, q, dx, dy); if (!w) continue;
      const wd = hyp(w.x - q.x, w.y - q.y);
      const along = others.filter(o => { const a = (o.x - q.x) * dx + (o.y - q.y) * dy, off = Math.abs((o.x - q.x) * dy - (o.y - q.y) * dx); return a > 0.01 && a < wd - 0.01 && off <= tol; })
        .sort((a, b) => ((a.x - q.x) * dx + (a.y - q.y) * dy) - ((b.x - q.x) * dx + (b.y - q.y) * dy)).map(o => P(dx !== 0 ? o.x : q.x, dy !== 0 ? o.y : q.y));
      let from = q; for (const end of along.concat([w])) { if (hyp(end.x - from.x, end.y - from.y) >= 0.01) { out.push([from, end]); from = end; } }
    }
    return out;
  },
  cornerDims(shape, q) {
    if (shape.length < 3) return [];
    let corners = shape;
    if (shape.length > 4) {
      const xs = shape.map(p => p.x), ys = shape.map(p => p.y), bx = [P(Math.min(...xs), Math.min(...ys)), P(Math.max(...xs), Math.min(...ys)), P(Math.max(...xs), Math.max(...ys)), P(Math.min(...xs), Math.max(...ys))];
      corners = []; bx.forEach(b => { let m = shape[0]; shape.forEach(s => { if (hyp(s.x - b.x, s.y - b.y) < hyp(m.x - b.x, m.y - b.y)) m = s; }); if (!corners.includes(m)) corners.push(m); });
    }
    return corners.map(c => [q, c]);
  },
  center(shape, avoid = []) {
    const xs = shape.map(p => p.x), ys = shape.map(p => p.y);
    const c = P(Geo.round((Math.min(...xs) + Math.max(...xs)) / 2), Geo.round((Math.min(...ys) + Math.max(...ys)) / 2));
    return Lights.inside(shape, c) ? c : Lights.autoLayout(shape, 1, avoid)[0];
  },
  nearest(lights, q, maxDist) { let bi = -1, bd = maxDist; lights.forEach((l, i) => { const d = hyp(l.x - q.x, l.y - q.y); if (d < bd) { bd = d; bi = i; } }); return bi; },
};

// ---------- измеренные диагонали (3.34): r.diags = [{a, b, len}] — углы a < b и длина в метрах, как вписал мастер ----------
// То же самое в Android (data/Diag.kt): менять в обоих местах.
const Diag = {
  ok: (n, d) => d && d.a >= 0 && d.b < n && d.b - d.a >= 2 && !(d.a === 0 && d.b === n - 1) && d.len > 0,
  clean: (n, dg) => (dg || []).filter(d => Diag.ok(n, d)),
  name: d => Geo.letter(d.a) + '–' + Geo.letter(d.b),
  drawn: (p, d) => hyp(p[d.b].x - p[d.a].x, p[d.b].y - p[d.a].y),
  /**
   * Подгоняет углы: вписанные стены и диагонали — точно как у мастера, невписанные стены тянутся только если иначе никак.
   * Форма меняется как можно меньше. Если замеры противоречат друг другу, расхождение делится между ними.
   * Возвращает {pts, err} (err — самое большое расхождение, м) или null, если комната получается невозможной.
   */
  fit(p, wl, dg) {
    const n = p.length, m = 2 * n, x = []; p.forEach(q => x.push(q.x, q.y));
    const C = p.map((_, i) => ({ a: i, b: (i + 1) % n, len: wl[i] ?? Geo.wall(p, i), w: wl[i] != null ? 1 : 0.02 })).concat(dg.map(d => ({ a: d.a, b: d.b, len: d.len, w: 1 })));
    const cost = v => C.reduce((s, c) => { const r = c.w * (hyp(v[2 * c.b] - v[2 * c.a], v[2 * c.b + 1] - v[2 * c.a + 1]) - c.len); return s + r * r; }, 0);
    let f = cost(x), mu = 1e-3;
    for (let it = 0; it < 200 && f > 1e-14 && mu < 1e6; it++) {
      const A = Array.from({ length: m }, () => new Array(m + 1).fill(0));
      for (const c of C) {
        const ia = 2 * c.a, ib = 2 * c.b, dx = x[ib] - x[ia], dy = x[ib + 1] - x[ia + 1], l = Math.max(hyp(dx, dy), 1e-9), r = l - c.len, k = c.w * c.w;
        const id = [ia, ia + 1, ib, ib + 1], g = [-dx / l, -dy / l, dx / l, dy / l];
        for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) A[id[i]][id[j]] += k * g[i] * g[j]; A[id[i]][m] -= k * g[i] * r; }
      }
      for (let i = 0; i < m; i++) A[i][i] += mu;
      for (let i = 0; i < m; i++) { // матрица положительно определена — без выбора главного элемента
        for (let j = i + 1; j < m; j++) { const q = A[j][i] / A[i][i]; if (q) for (let k = i; k <= m; k++) A[j][k] -= q * A[i][k]; }
      }
      const s = new Array(m).fill(0); let big = 0;
      for (let i = m - 1; i >= 0; i--) { let v = A[i][m]; for (let k = i + 1; k < m; k++) v -= A[i][k] * s[k]; s[i] = v / A[i][i]; big = Math.max(big, Math.abs(s[i])); }
      const y = x.map((v, i) => v + s[i]), fy = big > 0.5 ? Infinity : cost(y);
      if (fy < f) { const done = f - fy < 1e-16; for (let i = 0; i < m; i++) x[i] = y[i]; f = fy; mu = Math.max(mu * 0.2, 1e-9); if (done) break; } else mu *= 8;
    }
    const pts = p.map((_, i) => P(x[2 * i], x[2 * i + 1]));
    if (Geo.selfCross(pts) || Geo.area(pts) < 0.1 || pts.some((_, i) => Geo.wall(pts, i) < 0.03)) return null;
    let err = 0; C.forEach(c => { if (c.w === 1) err = Math.max(err, Math.abs(hyp(pts[c.b].x - pts[c.a].x, pts[c.b].y - pts[c.a].y) - c.len)); });
    return { pts, err };
  },
  /** Не сходится ли замер: {d, want} — диагональ и сколько она должна быть по остальным размерам; null — всё сходится (до 3 см). */
  conflict(p, wl, dg) {
    if (!dg.length) return null;
    const all = Diag.fit(p, wl, dg); if (all && all.err <= 0.004) return null;
    let best = null;
    dg.forEach((d, k) => { const f = Diag.fit(p, wl, dg.filter((_, i) => i !== k)); if (!f) return; const want = Diag.drawn(f.pts, d), diff = Math.abs(want - d.len); if (diff > 0.03 && (!best || diff > best.diff)) best = { d, want, diff }; });
    return best;
  },
  /** Диагональ проходит внутри комнаты (её можно измерить рулеткой) и не идёт вдоль стены. */
  inside(p, a, b) {
    const n = p.length, cr = (o, u, v) => (u.x - o.x) * (v.y - o.y) - (u.y - o.y) * (v.x - o.x);
    for (let i = 0; i < n; i++) { const c = p[i], d = p[(i + 1) % n], e = 1e-9, d1 = cr(c, d, p[a]), d2 = cr(c, d, p[b]), d3 = cr(p[a], p[b], c), d4 = cr(p[a], p[b], d); if ([a, b].includes(i) || [a, b].includes((i + 1) % n)) continue; if (d1 * d2 < -e && d3 * d4 < -e) return false; }
    let good = 0;
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const q = P(p[a].x + (p[b].x - p[a].x) * t, p[a].y + (p[b].y - p[a].y) * t); let e = Infinity;
      for (let i = 0; i < n; i++) { const u = p[i], v = p[(i + 1) % n], l2 = (v.x - u.x) ** 2 + (v.y - u.y) ** 2, k = l2 ? clamp(((q.x - u.x) * (v.x - u.x) + (q.y - u.y) * (v.y - u.y)) / l2, 0, 1) : 0; e = Math.min(e, hyp(q.x - u.x - (v.x - u.x) * k, q.y - u.y - (v.y - u.y) * k)); }
      if (e > 0.02) { if (!Lights.inside(p, q)) return false; good++; }
    }
    return good >= 3;
  },
  /**
   * Какие диагонали стоит измерить: у 4 углов — обе (вторая для проверки), дальше — те, что делят комнату на треугольники
   * без острых углов (по узкому треугольнику ошибка рулетки в 1 см сильно портит форму). Уже вписанные остаются.
   */
  suggest(p, dg) {
    const n = p.length, out = dg.map(d => ({ a: d.a, b: d.b }));
    const has = (a, b) => out.some(d => d.a === a && d.b === b), srt = () => out.sort((u, v) => u.a - v.a || u.b - v.b);
    if (n < 4) return out;
    if (n === 4) { [[0, 2], [1, 3]].forEach(([a, b]) => has(a, b) || out.push({ a, b })); return srt(); }
    const cross = (u, v) => (u.a < v.a && v.a < u.b && u.b < v.b) || (v.a < u.a && u.a < v.b && v.b < u.b);
    const mat = v => Array.from({ length: n }, () => new Array(n).fill(v)), can = mat(false), cost = mat(Infinity), cut = mat(-1);
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) can[a][b] = b === a + 1 || (a === 0 && b === n - 1) || has(a, b) || (Diag.inside(p, a, b) && !dg.some(d => cross(d, { a, b })));
    let s = 0; for (let k = 0; k < n; k++) s += p[k].x * p[(k + 1) % n].y - p[(k + 1) % n].x * p[k].y;
    for (let i = 0; i + 1 < n; i++) cost[i][i + 1] = 0;
    for (let l = 2; l < n; l++) for (let a = 0; a + l < n; a++) {
      const b = a + l; if (!can[a][b]) continue;
      for (let k = a + 1; k < b; k++) {
        if (!can[a][k] || !can[k][b]) continue;
        const ar = ((p[k].x - p[a].x) * (p[b].y - p[a].y) - (p[k].y - p[a].y) * (p[b].x - p[a].x)) * Math.sign(s); if (ar < 1e-6) continue;
        const e = [Diag.drawn(p, { a, b: k }), Diag.drawn(p, { a: k, b }), Diag.drawn(p, { a, b })].sort((u, v) => v - u);
        const c = cost[a][k] + cost[k][b] + 1 / Math.max(ar / (e[0] * e[1]), 0.02); if (c < cost[a][b] - 1e-6) { cost[a][b] = c; cut[a][b] = k; }
      }
    }
    const put = (a, b) => { if (b - a >= 2 && !(a === 0 && b === n - 1) && !has(a, b)) out.push({ a, b }); };
    if (cost[0][n - 1] < Infinity) { const go = (a, b) => { const k = cut[a][b]; if (k < 0) return; put(a, k); put(k, b); go(a, k); go(k, b); }; go(0, n - 1); }
    else for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) if (can[a][b] && !out.some(d => cross(d, { a, b }))) put(a, b); // рисунок необычный — что получится измерить
    return srt();
  },
  /** Размер из поля: «5,12» — метры, «512» (больше 40) — сантиметры. */
  parse(t) { let v = parseNum(t); if (v == null) return null; if (v > 40) v /= 100; return v >= 0.1 && v <= 40 ? Geo.round(v, 0.001) : null; },
  /** На стене i появился новый угол i + 1 — номера углов сдвигаются. */
  splitAt: (dg, i) => (dg || []).map(d => ({ ...d, a: d.a > i ? d.a + 1 : d.a, b: d.b > i ? d.b + 1 : d.b })),
  /** Угол i сдвинули — диагонали от него больше не верны. */
  dropCorner: (dg, i) => (dg || []).filter(d => d.a !== i && d.b !== i),
};

// ---------- комната и расчёт ----------
function newRoom(name) {
  return { id: uid(), name: name || 'Комната', length: 4, width: 3, manual: false, manualArea: 0, manualPerimeter: 0, canvasId: null, profileId: null, insertId: null, quantities: {}, useShape: false, shape: [], wallProfiles: [], wallCurtains: [], wallLens: [], diags: [], lights: [], tracks: [], planX: 0, planY: 0, planRot: 0, planPlaced: false, notes: '' };
}
// 3.22: высота потолка комнаты (м). «2,8» — метры, «280» (больше 20) — сантиметры; пусто или вне 1,8–6 м — null (тогда 2,7 м)
const ceilParse = t => { let v = parseFloat(String(t || '').replace(/\s/g, '').replace(',', '.')); if (!isFinite(v)) return null; if (v > 20) v /= 100; return v >= 1.8 && v <= 6 ? Math.round(v * 100) / 100 : null; };
const R = {
  hasShape: r => r.useShape && r.shape.length >= 3,
  ceilH: r => (r.height >= 1.8 && r.height <= 6 ? +r.height : 2.7),
  wallLen: (r, i) => r.wallLens[i] ?? Geo.wall(r.shape, i),
  wallProfile: (r, i) => r.wallProfiles[i] ?? r.profileId,
  curtainLen(r, i) { const c = r.wallCurtains[i]; if (!c) return 0; const w = R.wallLen(r, i); return c.length != null ? Math.min(c.length, w) : w; },
  area(r) { return R.hasShape(r) ? Geo.round(Geo.area(r.shape)) : r.manual ? +r.manualArea || 0 : (+r.length || 0) * (+r.width || 0); },
  perimeter(r) { return R.hasShape(r) ? Geo.round(r.shape.reduce((s, _, i) => s + R.wallLen(r, i), 0)) : r.manual ? +r.manualPerimeter || 0 : 2 * ((+r.length || 0) + (+r.width || 0)); },
  qty(r, p) {
    if (R.hasShape(r) && Lights.placeable(p)) return r.lights.filter(l => l.id === p.id).length;
    // «Не на чертёж»: пока такого трека на чертеже нет, считаем вписанное количество
    if (p.offPlan && !r.tracks.some(t => t.trackId === p.id || t.lampId === p.id)) return r.quantities[p.id] || 0;
    if (R.hasShape(r) && Tracks.isTrack(p) && (p.look !== 'LIGHT_LINE' || r.tracks.some(t => t.trackId === p.id))) return Tracks.trackMeters(r, p.id);
    if (R.hasShape(r) && Tracks.isLamp(p)) return Tracks.lampCount(r, p.id);
    return r.quantities[p.id] || 0;
  },
};
const Calc = {
  // товар магазина, который продаётся кусками по N м, считаем целыми штуками (как в Android)
  line(name, p, q, unit) {
    if (p.piece > 0 && q > 0) { const n = Math.ceil(q / p.piece - 1e-6), pr = p.price * p.piece; return { name, qty: n, unit: 'шт', price: pr, id: p.id, sum: n * pr }; }
    return { name, qty: q, unit, price: p.price, id: p.id, sum: q * p.price };
  },
  profileMeters(r, prices) {
    if (!R.hasShape(r)) { const p = prices.find(x => x.id === r.profileId); return p ? [[p, R.perimeter(r)]] : []; }
    const m = {}; r.shape.forEach((_, i) => { const id = R.wallProfile(r, i); if (id) m[id] = (m[id] || 0) + R.wallLen(r, i); });
    return prices.filter(p => p.category === 'PROFILE' && m[p.id] > 0).map(p => [p, Geo.round(m[p.id])]);
  },
  curtainMeters(r, prices) {
    if (!R.hasShape(r)) return [];
    const m = {}; r.shape.forEach((_, i) => { const c = r.wallCurtains[i]; if (c) m[c.id] = (m[c.id] || 0) + R.curtainLen(r, i); });
    const cids = new Set(prices.filter(p => p.category === 'CURTAIN').map(p => p.id));
    r.tracks.filter(t => cids.has(t.trackId)).forEach(t => m[t.trackId] = (m[t.trackId] || 0) + Trk.length(t));
    return prices.filter(p => p.category === 'CURTAIN' && m[p.id] > 0).map(p => [p, Geo.round(m[p.id])]);
  },
  insertMeters(r, prices) {
    if (!R.hasShape(r)) return R.perimeter(r);
    const byId = Object.fromEntries(prices.map(p => [p.id, p]));
    return Geo.round(r.shape.reduce((s, _, i) => { const p = byId[R.wallProfile(r, i)]; return (!p || p.look === 'STANDARD') ? s + R.wallLen(r, i) : s; }, 0));
  },
  lines(r, prices) {
    const byId = Object.fromEntries(prices.map(p => [p.id, p])), out = [];
    const cv = byId[r.canvasId]; if (cv) out.push(Calc.line('Полотно: ' + cv.name, cv, R.area(r), 'м²'));
    if (R.hasShape(r)) {
      Calc.profileMeters(r, prices).forEach(([p, len]) => out.push(Calc.line('Профиль: ' + p.name, p, len, 'м.п.')));
      const std = Calc.insertMeters(r, prices), ins = byId[r.insertId]; if (std > 0 && ins) out.push(Calc.line('Вставка: ' + ins.name, ins, std, 'м.п.'));
      Calc.curtainMeters(r, prices).forEach(([p, len]) => out.push(Calc.line('Подшторник: ' + p.name, p, len, 'м.п.')));
    } else {
      const pr = byId[r.profileId]; if (pr) out.push(Calc.line('Профиль: ' + pr.name, pr, R.perimeter(r), 'м.п.'));
      const ins = byId[r.insertId]; if (ins) out.push(Calc.line('Вставка: ' + ins.name, ins, R.perimeter(r), 'м.п.'));
    }
    for (const p of prices) {
      if (!['LIGHT', 'EXTRA', 'CURTAIN'].includes(p.category)) continue;
      if (R.hasShape(r) && p.category === 'CURTAIN') continue;
      const q = R.qty(r, p); if (q > 0) out.push(Calc.line(p.name, p, q, unitOf(p)));
    }
    return out;
  },
  roomTotal: (r, prices) => Calc.lines(r, prices).reduce((s, l) => s + l.sum, 0),
  total: (e, prices) => e.rooms.reduce((s, r) => s + Calc.roomTotal(r, prices), 0),
};
function withLights(r, lights, prices) {
  r.lights = lights;
  prices.filter(Lights.placeable).forEach(p => { r.quantities[p.id] = lights.filter(l => l.id === p.id).length; });
  return r;
}

// ---------- примеры ----------
const EXAMPLES = [
  { key: 'vent', title: 'Встроенная вытяжка', photos: ['img/ex_vent.jpg'], desc: 'Вытяжка встраивается прямо в полотно — снаружи видно только тонкое чёрное кольцо. Рядом софиты BH10 парами.',
    make: r => withLights(r, Lights.relayoutPairs(r, 'l_bh10', 6).concat([{ id: 'e_vent', x: 0.7, y: 2.8 }]), DEFAULT_PRICES) },
  { key: 'track_surface', title: 'Накладной трек контуром', photos: ['img/ex_track_surface.jpg'], desc: 'Чёрный магнитный трек крепится поверх полотна прямоугольником, на нём линейные светильники. Свет можно переставлять по треку.',
    make: r => { r.tracks = [{ trackId: 'l_track_surf', pts: Tracks.centerRect(r.shape), closed: true, lampId: 'l_linear', lamps: 4 }]; return r; } },
  { key: 'bh10', title: 'Софиты BH10 парами', photos: ['img/ex_bh10.jpg'], desc: 'Встроенные софиты BH10 с широким белым кольцом. Ставятся парами — по два рядом, ровными рядами по комнате.',
    make: r => withLights(r, Lights.relayoutPairs(r, 'l_bh10', 8), DEFAULT_PRICES) },
  { key: 'track_cups', title: 'Магнитный трек со стаканчиками', photos: ['img/ex_track_cups.jpg', 'img/ex_track_cups2.jpg'], desc: 'Тонкий магнитный трек одной линией, на нём поворотные светильники-стаканчики. Можно вдоль окна или через всю комнату. На фото — с теневым профилем.',
    make: r => { r.profileId = 'pr_shadow'; r.insertId = null; r.tracks = [{ trackId: 'l_track', pts: Tracks.alongLongestWall(r.shape), closed: false, lampId: 'l_cup', lamps: 4 }]; return r; } },
];
function exampleRoom(ex, name) {
  const r = newRoom(name || ex.title);
  Object.assign(r, { length: 4, width: 3.5, canvasId: 'c_matte', profileId: 'pr_std', insertId: 'in_white', useShape: true, shape: Geo.rect(4, 3.5) });
  return ex.make(r);
}

// ---------- форматирование ----------
const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }), nf2 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const num = v => nf2.format(v);
const parseNum = s => { const v = parseFloat(String(s).replace(/\s/g, '').replace(',', '.')); return isFinite(v) ? v : null; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const numTxt = v => v ? String(+(+v).toFixed(3)).replace('.', ',') : '';

// ---------- суммы: пробелы между разрядами прямо при вводе (1 250 000) ----------
const groupMoney = s => {
  s = String(s).replace(/[^\d.,]/g, '').replace('.', ','); const i = s.indexOf(',');
  let a = i < 0 ? s : s.slice(0, i), b = i < 0 ? '' : ',' + s.slice(i + 1).replace(/,/g, '').slice(0, 2);
  a = a.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return a + b;
};
const moneyTxt = v => v ? groupMoney(String(+(+v).toFixed(2))) : '';
document.addEventListener('input', ev => {
  const el = ev.target; if (!el.classList || !el.classList.contains('money')) return;
  const pos = el.selectionStart ?? el.value.length, before = el.value.slice(0, pos).replace(/[^\d,.]/g, '').length;
  const nv = groupMoney(el.value); if (nv === el.value) return; el.value = nv;
  let k = 0, p = 0; while (p < nv.length && k < before) { if (/[\d,]/.test(nv[p])) k++; p++; }
  try { el.setSelectionRange(p, p); } catch (e) { }
});

// ---------- страна (3.40): формат телефона, валюта, пример проекта; язык выбирается отдельно. Как data/Countries.kt в Android ----------
// код, название, флаг/язык, код набора, вид номера, валюта кириллицей и латиницей, столица, номер примера, что набирают перед номером внутри страны
const COUNTRIES = [
  ['AZ', 'Азербайджан', 'az', '994', '+994 __ ___ __ __', '₼', '₼', 'Баку', '+994 50 000 00 00', '0'],
  ['AM', 'Армения', 'hy', '374', '+374 __ ______', '֏', '֏', 'Ереван', '+374 77 000000', '0'],
  ['BY', 'Беларусь', 'be', '375', '+375 __ ___-__-__', 'Br', 'Br', 'Минск', '+375 29 000-00-00', '80'],
  ['KZ', 'Казахстан', 'kk', '7', '+7 (___) ___-__-__', '₸', '₸', 'Астана', '+7 (701) 000-00-00', ''],
  ['KG', 'Кыргызстан', 'ky', '996', '+996 ___ ___ ___', 'сом', 'som', 'Бишкек', '+996 700 000 000', '0'],
  ['MD', 'Молдова', 'ro', '373', '+373 __ ___ ___', 'лей', 'lei', 'Кишинёв', '+373 62 000 000', '0'],
  ['RU', 'Россия', 'ru', '7', '+7 (___) ___-__-__', '₽', '₽', 'Москва', '+7 (900) 000-00-00', ''],
  ['TJ', 'Таджикистан', 'tg', '992', '+992 __ ___ ____', 'сомони', 'somoni', 'Душанбе', '+992 91 000 0000', ''],
  ['TM', 'Туркменистан', 'tk', '993', '+993 __ __-__-__', 'манат', 'manat', 'Ашхабад', '+993 65 00-00-00', '8'],
  ['UZ', 'Узбекистан', 'uz', '998', '+998 __ ___ __ __', 'сум', 'so‘m', 'Ташкент', '+998 90 000 00 00', ''],
].map(([code, name, lang, dial, mask, cur, curLat, city, demo, trunk]) => ({ code, name, lang, dial, mask, cur, curLat, city, demo, trunk, len: mask.split('_').length - 1, head: mask.slice(0, mask.indexOf('_')) }));
const CC = c => COUNTRIES.find(x => x.code === c);
const LATIN = ['uz', 'tk', 'az', 'ro', 'hy'];
const curOf = (c, lang) => LATIN.includes(lang) ? c.curLat : c.cur;
const curOwn = (c, v) => v === c.cur || v === c.curLat;
const ZONES = { KZ: 'Almaty Qyzylorda Qostanay Aqtobe Aqtau Atyrau Oral', KG: 'Bishkek', UZ: 'Tashkent Samarkand', TJ: 'Dushanbe', TM: 'Ashgabat', AZ: 'Baku', AM: 'Yerevan', BY: 'Minsk', MD: 'Chisinau Tiraspol',
  RU: 'Moscow Kaliningrad Samara Saratov Volgograd Astrakhan Ulyanovsk Kirov Yekaterinburg Omsk Novosibirsk Barnaul Tomsk Novokuznetsk Krasnoyarsk Irkutsk Chita Yakutsk Vladivostok Khandyga Ust-Nera Sakhalin Magadan Srednekolymsk Kamchatka Anadyr' };
/** Страна нового телефона: часовой пояс, регион, язык. */
function guessCountry(zone, region, lang) {
  const z = String(zone || '').split('/').pop(), k = Object.keys(ZONES).find(c => ZONES[c].split(' ').includes(z));
  return CC(k) || CC(String(region || '').toUpperCase()) || COUNTRIES.find(c => c.lang === lang && lang !== 'ru') || CC('KZ');
}
/** Страна мастера: пусто — Казахстан (так было до 3.40), 'ask' — новая установка, ещё не подтверждена. */
const homeC = () => { const c = typeof S === 'undefined' ? '' : S.settings.country; if (c !== 'ask') return CC(c) || CC('KZ');
  let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { } return guessCountry(z, (navigator.language || '').split('-')[1], S.settings.lang); };

// ---------- телефон: вписываются только цифры, вид номера — по стране ----------
const telFmt = (c, d) => { if (!d) return ''; let o = '', i = 0; for (const ch of c.mask) { if (ch !== '_') o += ch; else { if (i >= d.length) break; o += d[i++]; if (i === d.length) break; } } return o; };
const plus7 = n => n.length > 10 ? null : { c: CC(n[0] === '7' ? 'KZ' : 'RU'), d: n };
/** Разобрать номер из любой записи (номер без кода — страны home); null — не похоже, оставляем как записан. */
function telParse(s, home) {
  s = String(s || ''); home = home || homeC(); const d = s.replace(/\D/g, ''); if (!d) return null;
  const ab = COUNTRIES.find(c => c.dial !== '7' && d.startsWith(c.dial));
  if (s.trim()[0] === '+') return d[0] === '7' ? plus7(d.slice(1)) : ab && d.length - ab.dial.length <= ab.len ? { c: ab, d: d.slice(ab.dial.length) } : null;
  if (home.dial !== '7') {
    if (d.length === home.len) return { c: home, d };
    if (home.trunk && d.length === home.len + home.trunk.length && d.startsWith(home.trunk)) return { c: home, d: d.slice(home.trunk.length) };
  }
  if (d.length === 11 && /^[78]/.test(d)) return plus7(d.slice(1));
  if (ab && d.length === ab.dial.length + ab.len) return { c: ab, d: d.slice(ab.dial.length) };
  if (home.dial === '7') { if (d.length === 10) return plus7(d); if (home.code === 'KZ' && d.length === 9) return { c: home, d: '7' + d }; }
  return null;
}
/** Для показа сохранённого номера: в шаблоне своей страны, иначе как записан. */
const phoneTxt = s => { const p = telParse(s); return p && p.d.length === p.c.len ? telFmt(p.c, p.d) : String(s || ''); };
/** Поле телефона с флагом страны; attrs — свои атрибуты input. */
const telField = (attrs, value) => { const v = phoneTxt(value), p = v ? telParse(v) : { c: homeC() }, c = p ? p.c : null;
  return `<span class="tel"><span class="telc" role="button" tabindex="0" aria-label="Выберите страну">${telFlag(c)}</span><input class="in phone" type="tel" inputmode="tel" data-cc="${c ? c.code : ''}" placeholder="${telHint(c)}" ${attrs} value="${esc(v)}"></span>`; };
const telHint = c => !c ? '+…' : c.code === 'KZ' ? '+7 (7__) ___-__-__' : c.mask;
const telFlag = c => (c ? flagImg(c.lang, 26) : '<b>+…</b>') + '<i>▾</i>';
const telDigits = (c, v) => { v = v.trim(); return (v.startsWith(c.head.trim()) ? v.slice(c.head.trim().length) : v.startsWith('+' + c.dial) ? v.slice(c.dial.length + 1) : v).replace(/\D/g, ''); };
function telSet(el, c) { el.dataset.cc = c ? c.code : ''; el.placeholder = telHint(c); const b = el.parentNode.querySelector('.telc'); if (b) b.innerHTML = telFlag(c); }
const isTel = el => el.classList && el.classList.contains('phone');
document.addEventListener('focusin', ev => { const el = ev.target, c = isTel(el) && CC(el.dataset.cc); if (!c) return; el._pd = telDigits(c, el.value); if (!el.value) { el.value = c.head; try { el.setSelectionRange(c.head.length, c.head.length); } catch (e) { } } });
document.addEventListener('focusout', ev => { const el = ev.target, c = isTel(el) && CC(el.dataset.cc); if (c && el.value && !telDigits(c, el.value)) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); } });
document.addEventListener('input', ev => {
  const el = ev.target; let c = isTel(el) && CC(el.dataset.cc); if (!c || !el.value) return;
  const v = el.value, pos = el.selectionStart ?? v.length;
  let before = telDigits(c, v.slice(0, pos)).length, d = telDigits(c, v);
  // вставили целый номер, может быть другой страны
  const raw = v.startsWith(c.head) ? v.slice(c.head.length) : v, n = raw.replace(/\D/g, '');
  const p = (raw.trim()[0] === '+' || n.length > c.len + 1 || !v.startsWith(c.head.trim())) && n.length >= 8 ? telParse(raw, c) : null;
  if (p) { c = p.c; d = p.d; before = d.length; }
  else {
    // набрали с 0 или 8 впереди
    if (c.trunk && d.startsWith(c.trunk)) { d = d.slice(c.trunk.length); before = Math.max(0, before - c.trunk.length); }
    if (c.code === 'KZ' && d[0] === '8') { d = d.slice(1); before = Math.max(0, before - 1); }
    if (c.dial === '7' && d.length === 11 && /^[78]/.test(d)) { d = d.slice(1); before = Math.max(0, before - 1); }
    else if (d.length > c.len) d = (el._pd || '').length === c.len ? el._pd : d.slice(0, c.len);
    // стёрли скобку, пробел или дефис — стираем цифру перед ним
    if (ev.inputType === 'deleteContentBackward' && el._pd === d && before > 0) { d = d.slice(0, before - 1) + d.slice(before); before--; }
  }
  if (c.dial === '7' && d.length === 10) c = plus7(d).c; // 7xx — Казахстан, остальные — Россия
  if (c.code !== el.dataset.cc) telSet(el, c);
  const nv = telFmt(c, d) || c.head; el.value = nv; el._pd = d;
  let q = nv.length; if (before < d.length) { let k = 0; q = c.head.length; while (q < nv.length && k < before) { if (/\d/.test(nv[q])) k++; q++; } }
  try { el.setSelectionRange(q, q); } catch (e) { }
}, true);
/** Для сохранения: «+7 (» без цифр — это пусто. */
const telVal = el => { const c = CC(el.dataset.cc), v = el.value.trim(); return c && !telDigits(c, v) ? '' : v; };
// флаг в поле: сменить страну этого номера
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('.telc'); if (!b) return; ev.preventDefault(); ev.stopPropagation();
  const el = b.parentNode.querySelector('input'), was = CC(el.dataset.cc);
  countrySheet(was ? was.code : '', { other: true }, code => {
    const c = CC(code); let v = telVal(el);
    if (c && v) { const p = was ? { d: telDigits(was, v) } : telParse(v, c); v = telFmt(c, (p && (was || p.c === c) ? p.d : v.replace(/\D/g, '')).slice(0, c.len)); }
    telSet(el, c); el.value = v; el._pd = c ? telDigits(c, v) : ''; el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}, true);
