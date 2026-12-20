// 3.24: «Потолок на фото клиента». По 4 точкам на фото (1 — на линии потолка у левой стены, 2 — угол потолка,
// 3 — на линии потолка у правой стены, 4 — угол пола под ним) строится плоскость потолка; масштаб — высота потолка.
// Потом новый потолок рисуется прямо в фото в настоящих размерах: софиты, люстра, треки, линии, профиль, ниша для штор.
// Фото не искажается — камера как у телефона (фокус из EXIF или обычный 24–26 мм).
// Тот же расчёт перенесён в Android (data/CeilPhoto.kt) — менять в обоих местах.
const FotoPot = (() => {
  'use strict';
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len3 = a => Math.hypot(a[0], a[1], a[2]);
  const unit = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /** Фокус в пикселях по 35-мм эквиваленту (диагональ кадра 43,27 мм). */
  const focalPx = (W, H, f35) => f35 / 43.27 * Math.hypot(W, H);
  const DEF_F35 = 25;

  // ---- чертёж
  const area2 = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s; };
  function inwardNormal(p, i) {
    const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return area2(p) > 0 ? [-dy / l, dx / l] : [dy / l, -dx / l];
  }
  function inside(p, x, y) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function segDist(x, y, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1) : 0;
    return Math.hypot(x - ax - dx * t, y - ay - dy * t);
  }
  const cosAt = (p, q, r) => { const ax = q[0] - p[0], ay = q[1] - p[1], bx = r[0] - p[0], by = r[1] - p[1]; return (ax * bx + ay * by) / ((Math.hypot(ax, ay) * Math.hypot(bx, by)) || 1); };

  /**
   * Геометрия по 4 точкам на фото W×H (пиксели): [0] — на линии потолка у левой стены, [1] — угол потолка,
   * [2] — на линии потолка у правой стены, [3] — угол пола под углом потолка. ci — какой это угол чертежа.
   * Вертикаль угла даёт наклон потолка, угол между стенами — из чертежа, масштаб — высота потолка (угол потолка → угол пола).
   * Возвращает всё, чтобы переводить пиксель ↔ точку чертежа, или null.
   */
  function solve(px, W, H, f35, scene, ci) {
    const poly = scene.poly, n = poly.length; if (n < 3 || px.length !== 4) return null;
    const f = focalPx(W, H, f35 || DEF_F35), Hroom = scene.H || 2.7;
    const r = px.map(p => [(p[0] - W / 2) / f, (p[1] - H / 2) / f, 1]);
    const nV = cross(r[1], r[3]); if (len3(nV) < 1e-9) return null;
    const nVu = unit(nV), e1 = unit(r[1]), e2 = unit(cross(nVu, e1));
    const C = poly[ci], N1 = poly[(ci + 1) % n], N0 = poly[(ci - 1 + n) % n], cosA = cosAt(C, N1, N0);
    const nAt = phi => [Math.cos(phi) * e1[0] + Math.sin(phi) * e2[0], Math.cos(phi) * e1[1] + Math.sin(phi) * e2[1], Math.cos(phi) * e1[2] + Math.sin(phi) * e2[2]];
    const g = phi => {
      const m = nAt(phi), k0 = dot(m, r[0]), k1 = dot(m, r[1]), k2 = dot(m, r[2]);
      if (k0 <= 1e-6 || k1 <= 1e-6 || k2 <= 1e-6 || dot(m, r[3]) >= -1e-6) return NaN;
      const X0 = mul(r[0], 1 / k0), X1 = mul(r[1], 1 / k1), X2 = mul(r[2], 1 / k2);
      return dot(unit(sub(X0, X1)), unit(sub(X2, X1))) - cosA;
    };
    // корни g(φ) = 0: перебор и деление пополам
    const roots = [], STEPS = 1440;
    let pv = g(0);
    for (let i = 1; i <= STEPS; i++) {
      const phi = i / STEPS * Math.PI * 2, v = g(phi);
      if (isFinite(pv) && isFinite(v) && pv * v <= 0) {
        let lo = phi - Math.PI * 2 / STEPS, hi = phi, gl = pv;
        for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2, gm = g(m); if (!isFinite(gm)) break; if (gl * gm <= 0) hi = m; else { lo = m; gl = gm; } }
        roots.push((lo + hi) / 2);
      }
      pv = v;
    }
    let best = null;
    for (const phi of roots) {
      const nv = nAt(phi);
      // угол потолка t·r1, угол пола s·r3, между ними ровно высота потолка по вертикали
      const a11 = dot(r[1], r[1]), a12 = -dot(r[1], r[3]), a22 = dot(r[3], r[3]), b1 = Hroom * dot(nv, r[1]), b2 = -Hroom * dot(nv, r[3]);
      const det = a11 * a22 - a12 * a12; if (Math.abs(det) < 1e-12) continue;
      const t = (b1 * a22 - a12 * b2) / det, sF = (a11 * b2 - a12 * b1) / det; if (t <= 0 || sF <= 0) continue;
      const Xc = mul(r[1], t), h = dot(nv, Xc); if (h <= 0) continue;
      const res = len3(sub(sub(Xc, mul(r[3], sF)), mul(nv, Hroom))) / Hroom;
      const X0 = mul(r[0], h / dot(nv, r[0])), X2 = mul(r[2], h / dot(nv, r[2]));
      const dL = unit(sub(X0, Xc)), dR = unit(sub(X2, Xc));
      // чертёж — вид сверху, потолок на фото — снизу: какая стена слева, решает ориентация
      const a = [(N1[0] - C[0]) / (Math.hypot(N1[0] - C[0], N1[1] - C[1]) || 1), (N1[1] - C[1]) / (Math.hypot(N1[0] - C[0], N1[1] - C[1]) || 1)];
      const bb = [(N0[0] - C[0]) / (Math.hypot(N0[0] - C[0], N0[1] - C[1]) || 1), (N0[1] - C[1]) / (Math.hypot(N0[0] - C[0], N0[1] - C[1]) || 1)];
      const sPlan = -(a[0] * bb[1] - a[1] * bb[0]), sCam = dot(cross(dR, dL), nv);
      const ea = (sPlan > 0) === (sCam > 0) ? dR : dL, eb = ea === dR ? dL : dR;
      const ap = [-a[1], a[0]], ba = bb[0] * a[0] + bb[1] * a[1], bp = bb[0] * ap[0] + bb[1] * ap[1];
      let ep = unit(cross(nv, ea));
      const img = s => [ba * ea[0] + s * bp * ep[0], ba * ea[1] + s * bp * ep[1], ba * ea[2] + s * bp * ep[2]];
      if (dot(img(1), eb) < dot(img(-1), eb)) ep = mul(ep, -1);
      const foot = mul(nv, h), dF = sub(foot, Xc), cu = dot(dF, ea), cv = dot(dF, ep);
      const cam = [C[0] + cu * a[0] + cv * ap[0], C[1] + cu * a[1] + cv * ap[1]];
      const geo = { f, W, H, nv, h, X2: Xc, ex: ea, ey: ep, S: C, w: a, nin: ap, corner: ci, Hroom, cam, camH: Hroom - h, camInside: inside(poly, cam[0], cam[1]), err: res, left: ea === dL ? (ci + 1) % n : (ci - 1 + n) % n };
      if (!best || score(geo) < score(best)) best = geo;
    }
    return best;
  }

  /** Насколько правдоподобна геометрия (меньше — лучше): камера в комнате, на высоте руки. */
  function score(g) { return !g ? 1e9 : (g.camInside ? 0 : 3) + Math.abs(g.camH - 1.45) + (g.camH < 0.3 || g.camH > g.Hroom - 0.1 ? 5 : 0) + g.err * 20; }

  /** Какой угол чертежа на фото: самый правдоподобный. */
  function autoCorner(px, W, H, f35, scene) {
    let best = 0, bs = 1e18;
    scene.poly.forEach((_, i) => { const s = score(solve(px, W, H, f35, scene, i)); if (s < bs - 1e-9) { bs = s; best = i; } });
    return best;
  }

  /** Точка чертежа (и глубина вниз от потолка, м) → координаты в камере. */
  function toCam(g, x, y, down) {
    const u = (x - g.S[0]) * g.w[0] + (y - g.S[1]) * g.w[1], v = (x - g.S[0]) * g.nin[0] + (y - g.S[1]) * g.nin[1];
    return [g.X2[0] + u * g.ex[0] + v * g.ey[0] - (down || 0) * g.nv[0], g.X2[1] + u * g.ex[1] + v * g.ey[1] - (down || 0) * g.nv[1], g.X2[2] + u * g.ex[2] + v * g.ey[2] - (down || 0) * g.nv[2]];
  }
  const project = (g, X) => X[2] > 1e-6 ? [g.f * X[0] / X[2] + g.W / 2, g.f * X[1] / X[2] + g.H / 2] : null;
  /** Линии стыка потолка со стенами на фото (для проверки разметки). */
  function edgeLines(g, scene) {
    return scene.poly.map((p, i) => {
      const q = scene.poly[(i + 1) % scene.poly.length], out = [];
      for (let k = 0; k <= 24; k++) { const t = k / 24, pp = project(g, toCam(g, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0)); if (pp) out.push(pp); }
      return out;
    });
  }

  // ---- рисование
  const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

  /** Размытие плавающего поля w×h квадратным окном радиуса rad (3 прохода ≈ гаусс). */
  function blurF(a, w, h, rad) {
    rad = Math.max(1, Math.round(rad)); const t = new Float32Array(a.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) { let s = 0, c = 0; const o = y * w; for (let x = -rad; x < w; x++) { if (x + rad < w) { s += a[o + x + rad]; c++; } if (x - rad - 1 >= 0) { s -= a[o + x - rad - 1]; c--; } if (x >= 0) t[o + x] = s / c; } }
      for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let y = -rad; y < h; y++) { if (y + rad < h) { s += t[(y + rad) * w + x]; c++; } if (y - rad - 1 >= 0) { s -= t[(y - rad - 1) * w + x]; c--; } if (y >= 0) a[y * w + x] = s / c; } }
    }
    return a;
  }
  function bilin(a, w, h, x, y) {
    x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001);
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
  }

  /** Источники света ночью (координаты камеры): [x,y,z, мощность, вид]. вид: 0 — софит вниз, 1 — во все стороны, 2 — узкий вниз, 3 — линия (ламберт вниз). */
  function lightsOf(g, scene, show) {
    const L = [];
    if (show.spots || show.chand) scene.spots.forEach(s => {
      if (s.kind === 'vent' || s.kind === 'point') return;
      if (s.kind === 'chand') { if (show.chand) L.push([...toCam(g, s.x, s.y, 0.5), 4.5, 1]); return; }
      if (!show.spots) return;
      L.push([...toCam(g, s.x, s.y, 0.02), s.kind === 'double' ? 4.4 : s.kind === 'bh10' ? 3.2 : 2.8, 0]);
    });
    scene.tracks.forEach(t => {
      if (t.kind === 'line') {
        if (!show.lines) return;
        for (let i = 0; i + 1 < t.pts.length + (t.closed ? 1 : 0); i++) {
          const a = t.pts[i], b = t.pts[(i + 1) % t.pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / 0.25));
          for (let j = 0; j < k; j++) { const u = (j + 0.5) / k; L.push([...toCam(g, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 0.02), 1.1 * l / k, 3]); }
        }
        return;
      }
      if (!show.tracks) return;
      t.lamps.forEach(m => L.push([...toCam(g, m.x, m.y, m.kind === 'cup' ? 0.15 : 0.05), m.kind === 'cup' ? 2.6 : 2.2, m.kind === 'cup' ? 2 : 0]));
    });
    return L;
  }

  /** Попадание луча из камеры (dir) в стену или пол: {t, n (нормаль), wall (индекс стены или -1 — пол), z (глубина от потолка)}. */
  function hitRoom(g, scene, wallsCam, d) {
    let best = null;
    const dn = dot(d, g.nv);
    // пол: n·X = h − H
    if (dn < -1e-6) { const t = (g.h - g.Hroom) / dn; if (t > 0) best = { t, wall: -1 }; }
    for (const wc of wallsCam) {
      const den = dot(d, wc.n); if (den >= -1e-9) continue; // стена смотрит в комнату, луч должен идти навстречу
      const t = dot(wc.p, wc.n) / den; if (t <= 0 || (best && t >= best.t)) continue;
      const X = mul(d, t), rel = sub(X, wc.p), s = dot(rel, wc.u), z = -dot(rel, g.nv);
      if (s < -0.02 || s > wc.len + 0.02 || z < -0.02 || z > g.Hroom + 0.02) continue;
      best = { t, wall: wc.i };
    }
    return best;
  }

  /**
   * Новый потолок на фото. src — ImageData фото, g — solve(...), scene — из чертежа.
   * o: { night, look: 'MATTE'|'SATIN'|'GLOSS', color: [r,g,b] 0..1, show: {spots, chand, tracks, lines, profile, niche} }.
   * Возвращает { img: ImageData, chand: [...] } — люстры дорисовываются отдельно (overlay).
   */
  function render(src, g, scene, o) {
    const W = src.width, H = src.height, sp = src.data, out = new ImageData(W, H), dp = out.data;
    const f = g.f * W / g.W, cxp = W / 2, cyp = H / 2; // фото могло быть уменьшено
    const G = { ...g, f, W, H };
    const show = o.show || {}, night = !!o.night, look = o.look || 'MATTE', col = o.color || [0.97, 0.965, 0.955];
    const poly = scene.poly, np = poly.length, Hroom = g.Hroom;
    const nv = g.nv, h = g.h, X2 = g.X2, ex = g.ex, ey = g.ey, S = g.S, w = g.w, nin = g.nin;
    // стены в координатах камеры
    const wallsCam = poly.map((p, i) => {
      const q = poly[(i + 1) % np], A = toCam(G, p[0], p[1], 0), B = toCam(G, q[0], q[1], 0), u = unit(sub(B, A));
      const ni = inwardNormal(poly, i), nn = unit(sub(toCam(G, (p[0] + q[0]) / 2 + ni[0], (p[1] + q[1]) / 2 + ni[1], 0), toCam(G, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0)));
      return { i, p: A, u, n: nn, len: Math.hypot(q[0] - p[0], q[1] - p[1]) };
    });
    // 1. где потолок: точка чертежа для каждого пикселя
    const N = W * H, PX = new Float32Array(N), PY = new Float32Array(N), AL = new Float32Array(N), DE = new Float32Array(N), EI = new Uint8Array(N);
    const area = Math.abs(area2(poly)) / 2;
    for (let y = 0; y < H; y++) {
      const ry = (y + 0.5 - cyp) / f;
      for (let x = 0; x < W; x++) {
        const k = y * W + x, rx = (x + 0.5 - cxp) / f;
        const den = nv[0] * rx + nv[1] * ry + nv[2];
        if (den <= 1e-6) continue;
        const t = h / den, X0 = rx * t - X2[0], X1 = ry * t - X2[1], Xz = t - X2[2];
        const u = X0 * ex[0] + X1 * ex[1] + Xz * ex[2], v = X0 * ey[0] + X1 * ey[1] + Xz * ey[2];
        const px = S[0] + u * w[0] + v * nin[0], py = S[1] + u * w[1] + v * nin[1];
        let dmin = 1e9, ei = 0;
        for (let i = 0; i < np; i++) { const a = poly[i], b = poly[(i + 1) % np], d = segDist(px, py, a[0], a[1], b[0], b[1]); if (d < dmin) { dmin = d; ei = i; } }
        const ins = inside(poly, px, py), sd = ins ? dmin : -dmin;
        const mpp = h * Math.sqrt(rx * rx + ry * ry + 1) / (f * den * den); // метров в пикселе здесь
        const a = clamp(0.5 + sd / Math.max(mpp, 1e-5), 0, 1);
        if (a <= 0) continue;
        PX[k] = px; PY[k] = py; AL[k] = a; DE[k] = dmin; EI[k] = ei;
      }
    }
    // 2. освещение дня: яркость старого потолка, сильно размытая (без пятен и швов бетона)
    const K = 8, w8 = Math.ceil(W / K), h8 = Math.ceil(H / K), SL = new Float32Array(w8 * h8), SM = new Float32Array(w8 * h8);
    const wallLum = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x, j = (y / K | 0) * w8 + (x / K | 0), l = lum(sp[k * 4], sp[k * 4 + 1], sp[k * 4 + 2]);
      if (AL[k] > 0.99) { SL[j] += l; SM[j] += 1; } else if (AL[k] === 0 && (x & 3) === 0 && (y & 3) === 0 && l < 0.92) wallLum.push(l);
    }
    blurF(SL, w8, h8, w8 * 0.07); blurF(SM, w8, h8, w8 * 0.07);
    let tot = 0, cnt = 0; for (let j = 0; j < SL.length; j++) if (SM[j] > 1e-3) { SL[j] /= SM[j]; tot += SL[j]; cnt++; }
    const mean = cnt ? tot / cnt : 0.5; for (let j = 0; j < SL.length; j++) if (!(SM[j] > 1e-3)) SL[j] = mean;
    wallLum.sort((a, b) => a - b);
    const wallMed = wallLum.length ? wallLum[wallLum.length >> 1] : 0.55;
    const level = clamp(wallMed * 1.75, 0.84, 0.98); // белое полотно днём светлее стен (сверено с фото настоящих работ)
    // 3. ночью: освещённость стен и пола (в 4 раза мельче — свет плавный)
    const Ls = night ? lightsOf(G, scene, show) : [];
    const ledWalls = night && show.profile ? scene.walls.map(wl => wl.look === 'FLOATING' ? 1 : wl.look === 'SHADOW' ? 0.55 : 0) : scene.walls.map(() => 0);
    const power = Ls.reduce((s, l) => s + l[3], 0) + ledWalls.reduce((s, v, i) => s + v * 0.6 * Math.hypot(poly[(i + 1) % np][0] - poly[i][0], poly[(i + 1) % np][1] - poly[i][1]), 0);
    const amb = night ? 0.03 + 0.035 * Math.min(3, power / Math.max(area, 4)) : 0;
    let E4 = null; const K4 = 4, w4 = Math.ceil(W / K4), h4 = Math.ceil(H / K4);
    const lightAt = (X, nrm, wall, z) => {
      let e = 0;
      for (const l of Ls) {
        const vx = X[0] - l[0], vy = X[1] - l[1], vz = X[2] - l[2], d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2) || 1e-3;
        const cosInc = -(nrm[0] * vx + nrm[1] * vy + nrm[2] * vz) / d; if (cosInc <= 0) continue;
        const cd = -(nv[0] * vx + nv[1] * vy + nv[2] * vz) / d; // от оси «вниз»
        let I;
        if (l[4] === 1) I = 1; else { if (cd <= 0) continue; I = l[4] === 2 ? cd ** 10 : l[4] === 3 ? cd : cd ** 3; }
        e += l[3] * I * cosInc / Math.max(d2, 0.04);
      }
      if (wall >= 0 && ledWalls[wall]) e += ledWalls[wall] * 1.6 * Math.exp(-z / 0.38);
      return e;
    };
    if (night) {
      E4 = new Float32Array(w4 * h4);
      for (let y = 0; y < h4; y++) for (let x = 0; x < w4; x++) {
        const d = [((x + 0.5) * K4 - cxp) / f, ((y + 0.5) * K4 - cyp) / f, 1], hit = hitRoom(G, scene, wallsCam, d);
        if (!hit) { E4[y * w4 + x] = 0; continue; }
        const X = mul(d, hit.t), z = h - dot(X, nv);
        const nrm = hit.wall < 0 ? nv : wallsCam[hit.wall].n;
        E4[y * w4 + x] = lightAt(X, nrm, hit.wall, z);
      }
    }
    const tone = b => 1.1 * (1 - Math.exp(-1.2 * b));
    // 4. стены и пол (ночью темнеют, окна — тёмное небо)
    for (let k = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, k++) {
      const i4 = k * 4; let r = sp[i4], gg = sp[i4 + 1], b = sp[i4 + 2];
      if (night && AL[k] < 1) {
        const e = bilin(E4, w4, h4, (x + 0.5) / K4 - 0.5, (y + 0.5) / K4 - 0.5), m = tone(amb + e);
        // окна (самое яркое на дневном фото) ночью тёмные: стекло почти чёрное с синевой
        const win = sstep(0.74, 0.95, lum(r, gg, b)) * 0.85;
        r = r * m * 1.04; gg = gg * m * 0.97; b = b * m * 0.86; // тёплый свет 3000–4000 K
        r = r * (1 - win) + (6 + r * 0.25) * win; gg = gg * (1 - win) + (10 + gg * 0.25) * win; b = b * (1 - win) + (24 + b * 0.3) * win;
      }
      dp[i4] = r; dp[i4 + 1] = gg; dp[i4 + 2] = b; dp[i4 + 3] = 255;
    }
    // отражение для глянца/сатина: стены и пол, как на фото (ночью — уже затемнённые)
    const refl = look !== 'MATTE';
    let RB = null, wr = 0, hr = 0; const KR = 4;
    if (refl && look === 'SATIN') { // сатин — размытое отражение
      wr = Math.ceil(W / KR); hr = Math.ceil(H / KR); RB = [new Float32Array(wr * hr), new Float32Array(wr * hr), new Float32Array(wr * hr)];
      for (let y = 0; y < hr; y++) for (let x = 0; x < wr; x++) { const k = (Math.min(H - 1, y * KR) * W + Math.min(W - 1, x * KR)) * 4; RB[0][y * wr + x] = dp[k]; RB[1][y * wr + x] = dp[k + 1]; RB[2][y * wr + x] = dp[k + 2]; }
      RB.forEach(a => blurF(a, wr, hr, wr * 0.012));
    }
    const fallback = [wallMed * 255 * (night ? 0.15 : 1), wallMed * 255 * (night ? 0.14 : 1), wallMed * 255 * (night ? 0.12 : 1)];
    const reflAt = (rx, ry) => {
      // точка на потолке → отражённый луч вниз → стена/пол → где это на фото
      const d = [rx, ry, 1], t = h / dot(d, nv), Q = mul(d, t), rd = sub(d, mul(nv, 2 * dot(d, nv)));
      let best = null; const dn = dot(rd, nv);
      if (dn < 0) best = (-Hroom) / dn;
      for (const wc of wallsCam) { const den = dot(rd, wc.n); if (den >= -1e-9) continue; const tt = dot(sub(wc.p, Q), wc.n) / den; if (tt > 0 && (best == null || tt < best)) { const Y = sub([Q[0] + rd[0] * tt, Q[1] + rd[1] * tt, Q[2] + rd[2] * tt], wc.p), s = dot(Y, wc.u); if (s > -0.05 && s < wc.len + 0.05) best = tt; } }
      if (best == null) return fallback;
      const Y = [Q[0] + rd[0] * best, Q[1] + rd[1] * best, Q[2] + rd[2] * best]; if (Y[2] <= 0.05) return fallback;
      const ix = f * Y[0] / Y[2] + cxp, iy = f * Y[1] / Y[2] + cyp;
      if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return fallback;
      if (RB) return [bilin(RB[0], wr, hr, ix / KR, iy / KR), bilin(RB[1], wr, hr, ix / KR, iy / KR), bilin(RB[2], wr, hr, ix / KR, iy / KR)];
      const j = ((iy | 0) * W + (ix | 0)) * 4; return [dp[j], dp[j + 1], dp[j + 2]];
    };
    // 5. потолок
    const spots = show.spots || show.chand ? scene.spots.filter(s => s.kind !== 'point' && (s.kind === 'chand' ? show.chand : show.spots)) : []; // «точка» — пометка мастера, не светильник
    const segs = []; // треки и линии: [ax, ay, bx, by, вид, полуширина]
    scene.tracks.forEach(t => {
      const on = t.kind === 'line' ? show.lines : show.tracks; if (!on) return;
      for (let i = 0; i + 1 < t.pts.length + (t.closed ? 1 : 0); i++) { const a = t.pts[i], b = t.pts[(i + 1) % t.pts.length]; segs.push([a[0], a[1], b[0], b[1], t.kind, t.kind === 'line' ? 0.0225 : t.kind === 'surface' ? 0.016 : 0.011]); }
    });
    const lamps = []; if (show.tracks) scene.tracks.forEach(t => t.kind !== 'line' && t.lamps.forEach(m => lamps.push(m)));
    const niches = []; // [ax, ay, bx, by, ширина]
    if (show.niche) {
      scene.walls.forEach((wl, i) => {
        if (!wl.niche) return; const a = poly[i], b = poly[(i + 1) % np];
        niches.push([a[0] + (b[0] - a[0]) * wl.niche[0], a[1] + (b[1] - a[1]) * wl.niche[0], a[0] + (b[0] - a[0]) * wl.niche[1], a[1] + (b[1] - a[1]) * wl.niche[1], 0.15]);
      });
      (scene.rails || []).forEach(pts => { for (let i = 0; i + 1 < pts.length; i++) niches.push([pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.075]); });
    }
    const ceilAmb = night ? Math.min(0.5, amb * 2.2 + 0.02) : 0;
    for (let k = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, k++) {
      const a = AL[k]; if (a <= 0) continue;
      const px = PX[k], py = PY[k], de = DE[k], wl = scene.walls[EI[k]] || {};
      let il = night ? ceilAmb : clamp(level * Math.pow(bilin(SL, w8, h8, (x + 0.5) / K - 0.5, (y + 0.5) / K - 0.5) / mean, 0.6), 0.4, 1.04); // перепад света как на старом потолке, но мягче
      il *= 1 - (night ? 0.25 : 0.09) * Math.exp(-de / 0.22); // у стен чуть темнее
      let cr = col[0], cg = col[1], cb = col[2], glow = 0, emit = 0, plain = true;
      // профиль у стены
      if (show.profile) {
        const lk = wl.look;
        if (lk === 'SHADOW' || lk === 'FLOATING') {
          if (de < 0.012) { const v = night ? (lk === 'FLOATING' ? 1 : 0.55) : (lk === 'FLOATING' ? 0.82 : 0.16); plain = false, cr = cg = cb = v; il = 1; if (night) emit = lk === 'FLOATING' ? 1 : 0.6; }
          else if (night) glow += (lk === 'FLOATING' ? 0.55 : 0.25) * Math.exp(-(de - 0.012) / 0.05);
          else if (de < 0.03) il *= 0.9 + 0.1 * sstep(0.012, 0.03, de);
        } else if (lk === 'STANDARD' || lk === 'BAGUETTE_INSERT') {
          if (de < 0.028) { il *= de > 0.024 ? 0.86 : 1.04; if (lk === 'BAGUETTE_INSERT' && de < 0.008) il *= 0.93; }
        }
      }
      // ниша для штор
      for (const s of niches) { const d = segDist(px, py, s[0], s[1], s[2], s[3]); if (d < s[4] && (s[4] < 0.1 || de < s[4] + 0.005)) { plain = false, cr = cg = cb = 0.97; il *= night ? 0.35 : 0.42 + 0.25 * (d / s[4]); break; } }
      // треки и световые линии
      for (const s of segs) {
        const d = segDist(px, py, s[0], s[1], s[2], s[3]);
        if (s[4] === 'line') {
          if (d < s[5]) { const v = night ? 1 : 0.985; plain = false, cr = cg = cb = v; il = 1; emit = night ? 1 : 0; }
          else if (night) glow += 0.35 * Math.exp(-(d - s[5]) / 0.06);
        } else if (d < s[5]) { plain = false, cr = cg = cb = 0.09; il = 1; }
      }
      for (const m of lamps) {
        const dx = px - m.x, dy = py - m.y; if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) continue;
        if (m.kind === 'linear') { const along = dx * m.dx + dy * m.dy, across = -dx * m.dy + dy * m.dx; if (Math.abs(along) < 0.15 && Math.abs(across) < 0.012) { const v = night ? 1 : 0.88; plain = false, cr = cg = cb = v; il = 1; emit = night ? 1 : 0; } else if (night) glow += 0.12 * Math.exp(-Math.hypot(Math.max(0, Math.abs(along) - 0.15), across) / 0.05); }
        else if (night) glow += 0.05 * Math.exp(-(dx * dx + dy * dy) / 0.02);
      }
      // софиты, люстра, вытяжка
      for (const s of spots) {
        const dx = px - s.x, dy = py - s.y;
        if (night && s.kind === 'chand') { const d = Math.hypot(dx, dy); glow += 0.3 / (0.25 + d * d * 4); }
        if (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6) continue;
        const pts = s.kind === 'double' ? [[-0.045, 0], [0.045, 0]] : [[0, 0]];
        for (const [ox, oy] of pts) {
          const d = s.kind === 'square' ? Math.max(Math.abs(dx - ox), Math.abs(dy - oy)) : Math.hypot(dx - ox, dy - oy);
          const R = s.kind === 'chand' ? 0.07 : s.kind === 'vent' ? 0.1 : s.kind === 'bh10' ? 0.035 : 0.045, Ri = R * 0.72;
          if (d < R) {
            il = 1;
            if (s.kind === 'vent') { const v = d < Ri ? ((Math.round((dx - ox) / 0.012) & 1) ? 0.3 : 0.45) : 0.9; plain = false, cr = cg = cb = night ? v * 0.25 : v; }
            else if (s.kind === 'chand') { plain = false, cr = cg = cb = night ? 0.6 : 0.95; }
            else if (d < Ri) { if (night) { plain = false; cr = 1; cg = 0.97; cb = 0.9; emit = 1; } else { const v = 0.42 + 0.3 * (1 - d / Ri); plain = false, cr = cg = cb = v; } }
            else { plain = false, cr = cg = cb = night ? 0.95 : 0.985; if (night) emit = 0.7; }
          } else if (night && s.kind !== 'vent') glow += (s.kind === 'chand' ? 0 : s.kind === 'double' ? 0.3 : 0.22) * Math.exp(-(((d - R) / 0.09) ** 2));
        }
      }
      let r = cr * il * 255, gg = cg * il * 255, b = cb * il * 255;
      if (night) {
        if (emit) { r = r * (1 - emit) + 255 * emit; gg = gg * (1 - emit) + 247 * emit; b = b * (1 - emit) + 228 * emit; }
        else { const gl = Math.min(1.3, glow); r += col[0] * 255 * gl; gg += col[1] * 245 * gl; b += col[2] * 215 * gl; r *= 1.03; b *= 0.9; }
      }
      if (refl && plain && !emit) {
        const rx = (x + 0.5 - cxp) / f, ry = (y + 0.5 - cyp) / f, rc = reflAt(rx, ry);
        const dark = (col[0] + col[1] + col[2]) / 3, fr = look === 'GLOSS' ? 0.38 + 0.25 * (1 - dark) : 0.16;
        r = r * (1 - fr) + rc[0] * fr * (look === 'GLOSS' ? 1 : 1.05); gg = gg * (1 - fr) + rc[1] * fr; b = b * (1 - fr) + rc[2] * fr;
      }
      const i4 = k * 4;
      dp[i4] = dp[i4] * (1 - a) + clamp(r, 0, 255) * a; dp[i4 + 1] = dp[i4 + 1] * (1 - a) + clamp(gg, 0, 255) * a; dp[i4 + 2] = dp[i4 + 2] * (1 - a) + clamp(b, 0, 255) * a;
    }
    // люстры — дорисовываются поверх (подвес висит под потолком)
    const chand = [];
    if (show.chand) scene.spots.forEach(s => {
      if (s.kind !== 'chand') return;
      const top = project(G, toCam(G, s.x, s.y, 0)), c = toCam(G, s.x, s.y, 0.55), mid = project(G, c);
      if (!top || !mid) return; chand.push({ top, mid, r: f * 0.2 / c[2] });
    });
    return { img: out, chand };
  }

  /** Люстра поверх картинки (ctx — 2D-холст того же размера). */
  function drawChand(ctx, list, night) {
    list.forEach(({ top, mid, r }) => {
      ctx.save();
      ctx.strokeStyle = night ? 'rgba(40,30,20,0.9)' : 'rgba(60,60,60,0.9)'; ctx.lineWidth = Math.max(1, r * 0.06);
      ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(mid[0], mid[1] - r * 0.55); ctx.stroke();
      if (night) {
        const gl = ctx.createRadialGradient(mid[0], mid[1], r * 0.2, mid[0], mid[1], r * 3.2);
        gl.addColorStop(0, 'rgba(255,236,200,0.55)'); gl.addColorStop(1, 'rgba(255,220,170,0)');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(mid[0], mid[1], r * 3.2, 0, Math.PI * 2); ctx.fill();
      }
      const sh = ctx.createRadialGradient(mid[0] - r * 0.3, mid[1] - r * 0.35, r * 0.1, mid[0], mid[1], r);
      if (night) { sh.addColorStop(0, '#fffdf4'); sh.addColorStop(0.7, '#ffe8b8'); sh.addColorStop(1, '#f0c07a'); }
      else { sh.addColorStop(0, '#ffffff'); sh.addColorStop(0.75, '#e9e7e2'); sh.addColorStop(1, '#bdbab3'); }
      ctx.fillStyle = sh; ctx.beginPath(); ctx.ellipse(mid[0], mid[1], r, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }

  /** 35-мм фокус из EXIF JPEG (тег 0xA405), иначе null. */
  function exifF35(buf) {
    try {
      const v = new DataView(buf); if (v.getUint16(0) !== 0xFFD8) return null;
      let o = 2;
      while (o + 4 < v.byteLength) {
        const m = v.getUint16(o), l = v.getUint16(o + 2);
        if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
          const ifd = (p, tag) => { const n = u16(p); for (let i = 0; i < n; i++) { const e = p + 2 + i * 12; if (u16(e) === tag) return e; } return 0; };
          const ifd0 = t + u32(t + 4), ex = ifd(ifd0, 0x8769); if (!ex) return null;
          const sub = t + u32(ex + 8), e = ifd(sub, 0xA405); if (!e) return null;
          const val = u16(e + 8); return val >= 8 && val <= 200 ? val : null;
        }
        if ((m & 0xFF00) !== 0xFF00) break; o += 2 + l;
      }
    } catch (e) { }
    return null;
  }

  return { solve, autoCorner, render, drawChand, toCam, project, edgeLines, exifF35, focalPx, DEF_F35, inside, score };
})();
if (typeof module !== 'undefined') module.exports = FotoPot;
