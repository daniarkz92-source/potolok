// 3.29: «Потолок на фото без точек». Потолок на фото находится сам, без интернета и сервера:
// 1) нейросеть в телефоне (DeepLab MobileNetV2, ADE20K, TF.js float16, ai/) — где потолок, окно, люстра;
// 2) прямые линии на фото (упрощённый LSD) → 3 направления комнаты (точки схода) и фокус камеры;
// 3) 4 стены как стыки «стена-потолок»: перебор сдвига каждой стены, оценка — перепад яркости вдоль линии
//    и «вероятность потолка» от нейросети; 4) коробка комнаты → те же 4 точки, что ставил мастер (FotoPot.solve),
//    угол чертежа и высота телефона — по совпадению с чертежом. Точки потом можно поправить пальцем.
// Тот же файл работает в Android (assets/web3d/fotoauto.html, скрытый WebView) — менять в одном месте.
const FotoAuto = (() => {
  'use strict';
  const C = { ceil: 6, wall: 1, floor: 4, win: 9, sky: 3, bld: 2, tree: 5, chand: 86, lamp: 37 };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm3 = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  let base = '';

  // ---------- нейросеть ----------
  let mP = null, backend = '';
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('нет ' + src)); document.head.appendChild(s); });
  function load() {
    if (!mP) mP = (async () => {
      if (typeof tf === 'undefined') await script(base + 'js/vendor/tf.min.js');
      try { backend = (await tf.setBackend('webgl')) ? 'webgl' : ''; } catch (e) { backend = ''; }
      if (!backend) { await tf.setBackend('cpu'); backend = 'cpu'; }
      await tf.ready();
      return tf.loadGraphModel(base + 'ai/model.json');
    })().catch(e => { mP = null; throw e; });
    return mP;
  }
  const canvas = (w, h) => { if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h); const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  /** Карты вероятностей по фото: { w, h, k (клеток карты на пиксель фото), ceil, win, fg } — Float32Array w×h. */
  async function segment(src) {
    const m = await load();
    const W0 = src.width, H0 = src.height, s = 513 / Math.max(W0, H0), w = Math.round(W0 * s), h = Math.round(H0 * s);
    const cv = canvas(w, h); cv.getContext('2d').drawImage(src, 0, 0, w, h);
    const id = cv.getContext('2d').getImageData(0, 0, w, h);
    // DeepLab: 513×513 с полями, выход 129×129 с шагом 4 (align_corners); фото — левый верхний угол
    const gw = Math.floor((w - 1) / 4) + 1, gh = Math.floor((h - 1) / 4) + 1;
    const run = () => tf.tidy(() => {
      const x = tf.browser.fromPixels(id).expandDims(0);
      const lg = m.execute({ ImageTensor: x }, 'ResizeBilinear_1').slice([0, 0, 0, 0], [1, gh, gw, -1]);
      const p = tf.softmax(lg, -1);
      return tf.gather(p, [C.ceil, C.win, C.sky, C.bld, C.tree, C.chand, C.lamp], 3);
    });
    let t = run(), d = await t.data(); t.dispose();
    if (!(d[0] >= 0 && d[0] <= 1) && backend !== 'cpu') { await tf.setBackend('cpu'); backend = 'cpu'; t = run(); d = await t.data(); t.dispose(); }
    const n = gw * gh, ceil = new Float32Array(n), win = new Float32Array(n), fg = new Float32Array(n);
    for (let i = 0; i < n; i++) { const o = i * 7; ceil[i] = d[o]; win[i] = Math.min(1, d[o + 1] + d[o + 2] + d[o + 3] + d[o + 4]); fg[i] = Math.min(1, d[o + 5] + d[o + 6]); }
    return { w: gw, h: gh, k: s / 4, ceil, win, fg };
  }
  /** Значение карты в точке фото (x, y в пикселях фото W0×H0 той же картинки, что в segment). */
  function mapAt(M, a, x, y) {
    const u = clamp(x * M.k, 0, M.w - 1.001), v = clamp(y * M.k, 0, M.h - 1.001), x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = y0 * M.w + x0;
    return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + M.w] * (1 - fx) + a[i + M.w + 1] * fx) * fy;
  }

  // ---------- картинка ----------
  function gauss(a, w, h, sig) {
    const r = Math.max(1, Math.ceil(sig * 3)), k = new Float32Array(2 * r + 1); let s = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-i * i / (2 * sig * sig)); s += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= s;
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) { const row = y * w; for (let x = 0; x < w; x++) { let v = 0; for (let j = -r; j <= r; j++) { const xx = x + j < 0 ? -(x + j) - 1 : x + j >= w ? 2 * w - (x + j) - 1 : x + j; v += a[row + clamp(xx, 0, w - 1)] * k[j + r]; } t[row + x] = v; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let j = -r; j <= r; j++) { const yy = y + j < 0 ? -(y + j) - 1 : y + j >= h ? 2 * h - (y + j) - 1 : y + j; v += t[clamp(yy, 0, h - 1) * w + x] * k[j + r]; } o[y * w + x] = v; }
    return o;
  }

  /** Прямые отрезки на фото (упрощённый LSD: рост областей по направлению перепада, как OpenCV LSD без NFA). */
  function segments(gray, W, H) {
    const sc = 0.8, w = Math.floor(W * sc), h = Math.floor(H * sc), gb = gauss(gray, W, H, 0.75), im = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = Math.min(W - 1.001, x / sc), v = Math.min(H - 1.001, y / sc), x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = y0 * W + x0;
      im[y * w + x] = (gb[i] * (1 - fx) + gb[i + 1] * fx) * (1 - fy) + (gb[i + W] * (1 - fx) + gb[i + W + 1] * fx) * fy;
    }
    const NOTDEF = -1024, rho = 2 / Math.sin(22.5 * Math.PI / 180), prec = Math.PI / 8;
    const ang = new Float32Array(w * h).fill(NOTDEF), mag = new Float32Array(w * h);
    let mx = 0;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const i = y * w + x, A = im[i], B = im[i + 1], Cc = im[i + w], D = im[i + w + 1];
      const c1 = D - A, c2 = B - Cc, gx = c1 + c2, gy = c1 - c2, n = Math.sqrt((gx * gx + gy * gy) / 4);
      mag[i] = n; if (n > rho) { ang[i] = Math.atan2(gx, -gy); if (n > mx) mx = n; }
    }
    // порядок: от сильного перепада к слабому (корзины)
    const NB = 1024, cnt = new Int32Array(NB + 1);
    for (let i = 0; i < w * h; i++) if (ang[i] !== NOTDEF) cnt[Math.min(NB - 1, (mag[i] / mx * NB) | 0)]++;
    const start = new Int32Array(NB + 1); for (let b = NB - 1, s = 0; b >= 0; b--) { start[b] = s; s += cnt[b]; }
    const order = new Int32Array(w * h); let nOrd = 0; const pos = start.slice();
    for (let i = 0; i < w * h; i++) if (ang[i] !== NOTDEF) { order[pos[Math.min(NB - 1, (mag[i] / mx * NB) | 0)]++] = i; nOrd++; }
    const used = new Uint8Array(w * h), reg = new Int32Array(w * h), out = [];
    const aligned = (a, th) => { if (a === NOTDEF) return false; let d = th - a; if (d < 0) d = -d; if (d > 1.5 * Math.PI) { d -= 2 * Math.PI; if (d < 0) d = -d; } return d <= prec; };
    for (let o = 0; o < nOrd; o++) {
      const s0 = order[o]; if (used[s0]) continue;
      let n = 1, th = ang[s0], sx = Math.cos(th), sy = Math.sin(th); reg[0] = s0; used[s0] = 1;
      for (let r = 0; r < n; r++) {
        const p = reg[r], px = p % w, py = (p / w) | 0;
        for (let yy = py - 1; yy <= py + 1; yy++) for (let xx = px - 1; xx <= px + 1; xx++) {
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx; if (used[q] || !aligned(ang[q], th)) continue;
          used[q] = 1; reg[n++] = q; sx += Math.cos(ang[q]); sy += Math.sin(ang[q]); th = Math.atan2(sy, sx);
        }
      }
      if (n < 12) continue;
      // прямоугольник области: центр по весам перепада, направление — главная ось
      let sw = 0, cx = 0, cy = 0;
      for (let r = 0; r < n; r++) { const p = reg[r], m = mag[p]; sw += m; cx += m * (p % w); cy += m * ((p / w) | 0); }
      cx /= sw; cy /= sw;
      let ixx = 0, iyy = 0, ixy = 0;
      for (let r = 0; r < n; r++) { const p = reg[r], m = mag[p], dx = (p % w) - cx, dy = ((p / w) | 0) - cy; ixx += m * dx * dx; iyy += m * dy * dy; ixy += m * dx * dy; }
      const t = 0.5 * Math.atan2(2 * ixy, ixx - iyy), dx = Math.cos(t), dy = Math.sin(t);
      let l0 = 1e9, l1 = -1e9, w0 = 1e9, w1 = -1e9;
      for (let r = 0; r < n; r++) { const p = reg[r], ux = (p % w) - cx, uy = ((p / w) | 0) - cy, l = ux * dx + uy * dy, ww = -ux * dy + uy * dx; if (l < l0) l0 = l; if (l > l1) l1 = l; if (ww < w0) w0 = ww; if (ww > w1) w1 = ww; }
      const len = l1 - l0 + 1, wid = Math.max(1, w1 - w0 + 1);
      if (n / (len * wid) < 0.6 || len < 4 * wid) continue;
      const k = 1 / sc, X = cx + 0.5, Y = cy + 0.5;
      out.push([(X + l0 * dx) * k, (Y + l0 * dy) * k, (X + l1 * dx) * k, (Y + l1 * dy) * k]);
    }
    return out;
  }

  // ---------- 3×3: собственные векторы симметричной матрицы (Якоби) ----------
  function eigSym(A) {
    const a = A.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sw = 0; sw < 50; sw++) {
      let off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]); if (off < 1e-14) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(a[p][q]) < 1e-18) continue;
        const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
        for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
      }
    }
    return { val: [a[0][0], a[1][1], a[2][2]], vec: [0, 1, 2].map(j => [V[0][j], V[1][j], V[2][j]]) };
  }
  /** Ближайшая ортогональная матрица (полярное разложение), столбцы — векторы cols. */
  function orth(cols) {
    const M = [0, 1, 2].map(i => cols.map(c => c[i])); // M[i][j] = cols[j][i]
    const MtM = [0, 1, 2].map(i => [0, 1, 2].map(j => cols[i][0] * cols[j][0] + cols[i][1] * cols[j][1] + cols[i][2] * cols[j][2]));
    const e = eigSym(MtM), S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let k = 0; k < 3; k++) { const s = 1 / Math.sqrt(Math.max(e.val[k], 1e-12)), v = e.vec[k]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += s * v[i] * v[j]; }
    return [0, 1, 2].map(j => [0, 1, 2].map(i => M[i][0] * S[0][j] + M[i][1] * S[1][j] + M[i][2] * S[2][j]));
  }

  /** Поворот камеры (3 направления комнаты) и фокус по отрезкам. */
  function vps(segs, W, H, f35List, seed) {
    const diag = Math.hypot(W, H), cx = W / 2, cy = H / 2, n = segs.length;
    const L = segs.map(s => Math.hypot(s[2] - s[0], s[3] - s[1])), Ls = L.reduce((a, b) => a + b, 0), wt = L.map(l => l / Ls);
    const mid = segs.map(s => [(s[0] + s[2]) / 2 - cx, (s[1] + s[3]) / 2 - cy]), dir = segs.map((s, i) => [(s[2] - s[0]) / L[i], (s[3] - s[1]) / L[i]]);
    const idx = [...Array(n).keys()].sort((a, b) => L[b] - L[a]).slice(0, Math.min(n, 120));
    let rs = seed >>> 0 || 1; const rnd = () => { rs ^= rs << 13; rs >>>= 0; rs ^= rs >> 17; rs ^= rs << 5; rs >>>= 0; return rs / 4294967296; };
    const cos15 = Math.cos(1.5 * Math.PI / 180), sin15 = Math.sin(1.5 * Math.PI / 180);
    const lines = f => segs.map(s => norm3(cross([(s[0] - cx) / f, (s[1] - cy) / f, 1], [(s[2] - cx) / f, (s[3] - cy) / f, 1])));
    const used = new Uint8Array(n);
    let best = { sc: -1 };
    for (const f35 of f35List) {
      const f = f35 / 43.27 * diag, ln = lines(f);
      const score = vs => {
        used.fill(0); let sc = 0;
        for (const v of vs) {
          let vx = 0, vy = 0, fin = Math.abs(v[2]) > 1e-9;
          if (fin) { vx = v[0] * f / v[2]; vy = v[1] * f / v[2]; } else { const l = Math.hypot(v[0], v[1]) || 1; vx = v[0] / l; vy = v[1] / l; }
          for (let i = 0; i < n; i++) {
            if (used[i]) continue;
            let ddx = vx, ddy = vy; if (fin) { ddx = vx - mid[i][0]; ddy = vy - mid[i][1]; const l = Math.hypot(ddx, ddy) + 1e-9; ddx /= l; ddy /= l; }
            if (Math.abs(dir[i][0] * ddx + dir[i][1] * ddy) > cos15) { used[i] = 1; sc += wt[i]; }
          }
        }
        return sc;
      };
      for (let it = 0; it < 1500; it++) {
        const i = idx[(rnd() * idx.length) | 0], j = idx[(rnd() * idx.length) | 0], k = idx[(rnd() * idx.length) | 0];
        if (i === j || j === k || i === k) continue;
        let v1 = cross(ln[i], ln[j]), l1 = Math.hypot(...v1); if (l1 < 1e-9) continue; v1 = v1.map(x => x / l1);
        let v2 = cross(v1, ln[k]), l2 = Math.hypot(...v2); if (l2 < 1e-9) continue; v2 = v2.map(x => x / l2);
        const v3 = cross(v1, v2), sc = score([v1, v2, v3]);
        if (sc > best.sc) best = { sc, R: [v1, v2, v3], f35 };
      }
    }
    if (!best.R) return null;
    // уточнение: каждое направление — по своим отрезкам (наименьшие квадраты), затем ортогонализация
    const f = best.f35 / 43.27 * diag, ln = lines(f);
    const V = best.R.map(v => {
      const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let m = 0;
      for (let i = 0; i < n; i++) if (Math.abs(dot(ln[i], v)) < sin15) { m++; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) A[a][b] += L[i] * ln[i][a] * ln[i][b]; }
      if (m < 2) return v;
      const e = eigSym(A); let k = 0; for (let q = 1; q < 3; q++) if (e.val[q] < e.val[k]) k = q;
      const u = e.vec[k]; return dot(u, v) > 0 ? u : u.map(x => -x);
    });
    const R = orth(V);
    // вертикаль — направление, ближе всего к оси y кадра; «вверх» = минус y камеры
    let ui = 0; for (let q = 1; q < 3; q++) if (Math.abs(R[q][1]) > Math.abs(R[ui][1])) ui = q;
    const up = R[ui].map(x => x * -Math.sign(R[ui][1])), hx = norm3(R[[0, 1, 2].find(q => q !== ui)]), hy = norm3(cross(up, hx));
    return { up, hx: norm3(cross(hy, up)), hy, f, f35: best.f35, score: best.sc };
  }

  /**
   * Коробка комнаты по фото. gray — яркость 0..255 (W×H, длинная сторона ~1024), P — карта потолка {w,h,k,ceil}
   * (k — клеток на пиксель этого W×H). Возвращает { up, hx, hy, f, f35, W, H, walls: {'-x','+x','-y','+y': [оценка, сдвиг|null, длина]} }.
   */
  function layout(gray, W, H, P, f35List, seed) {
    const diag = Math.hypot(W, H), c = [W / 2, H / 2];
    let segs = segments(gray, W, H).filter(s => Math.hypot(s[2] - s[0], s[3] - s[1]) > 0.015 * diag);
    if (segs.length < 6) return null;
    const G = vps(segs, W, H, f35List || [13, 15, 18, 21, 24, 26, 28], seed || 1); if (!G) return null;
    const { up, hx, hy, f } = G;
    const gb = gauss(gray, W, H, 1.5), gs2 = gauss(gray, W, H, 2.0), gm = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const xm = Math.max(0, x - 1), xp = Math.min(W - 1, x + 1), ym = Math.max(0, y - 1), yp = Math.min(H - 1, y + 1);
      const a = (yy, xx) => gb[yy * W + xx];
      const gx = (a(ym, xp) + 2 * a(y, xp) + a(yp, xp)) - (a(ym, xm) + 2 * a(y, xm) + a(yp, xm));
      const gy = (a(yp, xm) + 2 * a(yp, x) + a(yp, xp)) - (a(ym, xm) + 2 * a(ym, x) + a(ym, xp));
      gm[y * W + x] = Math.hypot(gx, gy);
    }
    const srt = Float32Array.from(gm.filter((_, i) => (i % 7) === 0)).sort(), gn = srt[Math.floor(srt.length * 0.95)] + 1e-6;
    const samp = (A, x, y) => A[clamp(y | 0, 0, H - 1) * W + clamp(x | 0, 0, W - 1)];
    const Pc = (x, y) => mapAt(P, P.ceil, x, y);
    const proj = X => [X[0] / X[2] * f + c[0], X[1] / X[2] * f + c[1]];
    const median = a => { const s = Float64Array.from(a).sort(); const n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
    const offs = [0.005, 0.01, 0.015, 0.02].map(v => v * diag), tb = [0.008, 0.016, 0.025, 0.035, 0.045].map(v => v * diag);
    function scoreLine(uv, side) {
      if (uv.length < 8) return [-1, 0];
      const a0 = uv[0], a1 = uv[uv.length - 1], seglen = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
      if (seglen < 0.12 * diag) return [-1, 0];
      const dx = (a1[0] - a0[0]) / seglen, dy = (a1[1] - a0[1]) / seglen; let nx = -dy, ny = dx;
      if ((side[0] - a0[0]) * nx + (side[1] - a0[1]) * ny < 0) { nx = -nx; ny = -ny; }
      const step = Math.max(1, Math.floor(uv.length / 80)), pts = []; for (let i = 0; i < uv.length; i += step) pts.push(uv[i]);
      const dif = pts.map(([x, y]) => { let A = 0, B = 0; for (const o of offs) { A += samp(gs2, x + o * nx, y + o * ny); B += samp(gs2, x - o * nx, y - o * ny); } return (A - B) / offs.length; });
      const med = median(dif), cons = med !== 0 ? dif.filter(d => Math.sign(d) === Math.sign(med)).length / dif.length : 0;
      const contrast = Math.min(Math.abs(med) / 255 * 12, 1.2) * cons;
      let T = 0; for (const [x, y] of pts) for (const o of tb) T += samp(gm, x + o * nx, y + o * ny); T /= pts.length * tb.length * gn;
      const o = 0.03 * diag; let pa = 0, na = 0, pb = 0, nb = 0;
      for (const [x, y] of pts) {
        const ax = x + o * nx, ay = y + o * ny, bx = x - o * nx, by = y - o * ny;
        if (ax >= 0 && ax < W && ay >= 0 && ay < H) { pa += Pc(ax, ay); na++; }
        if (bx >= 0 && bx < W && by >= 0 && by < H) { pb += Pc(bx, by); nb++; }
      }
      const pt = (na > 3 ? pa / na : 0.5) - (nb > 3 ? pb / nb : 0.5);
      return [contrast - 0.6 * T + 0.8 * pt, seglen / diag];
    }
    const NONE = 40, memo = new Map();
    function edge(axis, other, a, s0, s1, sgn, key) {
      const mk = key + '|' + a + '|' + s0 + '|' + s1; if (memo.has(mk)) return memo.get(mk);
      const lo = Math.max(s0, -NONE), hi = Math.min(s1, NONE), uv = [], Ps = [];
      for (let i = 0; i < 500; i++) {
        const s = lo + (hi - lo) * i / 499, X = [up[0] + a * axis[0] + s * other[0], up[1] + a * axis[1] + s * other[1], up[2] + a * axis[2] + s * other[2]];
        if (X[2] <= 0.05) continue;
        const p = proj(X); if (p[0] >= 2 && p[0] < W - 2 && p[1] >= 2 && p[1] < H - 2) { uv.push(p); Ps.push(X); }
      }
      let r = [0, 0];
      if (uv.length >= 8) {
        const M = Ps[uv.length >> 1], mid = [M[0] - sgn * 0.3 * axis[0], M[1] - sgn * 0.3 * axis[1], M[2] - sgn * 0.3 * axis[2]];
        const sc = scoreLine(uv, mid[2] > 0.05 ? proj(mid) : c); if (sc[0] > -1) r = sc;
      }
      memo.set(mk, r); return r;
    }
    // сетка 8×8 пикселей: точка потолка (up·X = 1) в осях комнаты
    const gsz = 8, Wl = Math.floor(W / gsz), Hl = Math.floor(H / gsz), PX = new Float32Array(Wl * Hl), PY = new Float32Array(Wl * Hl), gain = new Float32Array(Wl * Hl), front = new Uint8Array(Wl * Hl);
    for (let y = 0; y < Hl; y++) for (let x = 0; x < Wl; x++) {
      const i = y * Wl + x, D = [((x + 0.5) * gsz - c[0]) / f, ((y + 0.5) * gsz - c[1]) / f, 1], du = dot(D, up);
      gain[i] = Pc((x + 0.5) * gsz, (y + 0.5) * gsz) - 0.2;
      if (du > 1e-6) { const t = 1 / du; PX[i] = dot(D, hx) * t; PY[i] = dot(D, hy) * t; front[i] = 1; }
    }
    function total(b) {
      const [xm, xp, ym, yp] = b; let area = 0;
      for (let i = 0; i < PX.length; i++) if (front[i] && PX[i] < xp && PX[i] > xm && PY[i] < yp && PY[i] > ym) area += gain[i];
      area /= Wl * Hl;
      const es = [
        xp < NONE ? edge(hx, hy, xp, ym, yp, 1, 0) : [0, 0], xm > -NONE ? edge(hx, hy, xm, ym, yp, -1, 1) : [0, 0],
        yp < NONE ? edge(hy, hx, yp, xm, xp, 1, 2) : [0, 0], ym > -NONE ? edge(hy, hx, ym, xm, xp, -1, 3) : [0, 0]];
      let sc = area; for (const [e, l] of es) sc += 0.25 * e * Math.min(l, 0.7) + (l > 0 && e < 0.15 ? -0.04 : 0);
      return [sc, es];
    }
    const vals = []; for (let i = 0; i < 150; i++) vals.push(0.2 * Math.pow(100, i / 149));
    const candNeg = vals.map(v => -v).concat([-NONE]), candPos = vals.concat([NONE]);
    let best = null;
    for (const init of [[-NONE, NONE, -NONE, NONE], [-1.5, 1.5, -1.5, 1.5], [-3, 3, -3, 3]]) {
      const b = init.slice(); let cur = total(b)[0];
      for (let sweep = 0; sweep < 3; sweep++) {
        let changed = false;
        for (let i = 0; i < 4; i++) {
          let bv = cur, bx = b[i];
          for (const v of (i % 2 === 0 ? candNeg : candPos)) {
            const bb = b.slice(); bb[i] = v; if (bb[0] >= bb[1] || bb[2] >= bb[3]) continue;
            const sc = total(bb)[0]; if (sc > bv + 1e-6) { bv = sc; bx = v; }
          }
          if (bx !== b[i]) { b[i] = bx; cur = bv; changed = true; }
        }
        if (!changed) break;
      }
      if (!best || cur > best[0]) best = [cur, b.slice()];
    }
    const b = best[1], es = total(b)[1];
    G.walls = { '-x': [es[1][0], b[0] > -NONE ? b[0] : null, es[1][1]], '+x': [es[0][0], b[1] < NONE ? b[1] : null, es[0][1]],
      '-y': [es[3][0], b[2] > -NONE ? b[2] : null, es[3][1]], '+y': [es[2][0], b[3] < NONE ? b[3] : null, es[2][1]] };
    G.W = W; G.H = H; G.total = best[0]; G.nseg = segs.length;
    return G;
  }

  // ---------- коробка → 4 точки для FotoPot ----------
  /**
   * Из найденной коробки: 4 точки (доли кадра), угол чертежа и высота телефона — по лучшему совпадению потолка
   * с чертежом комнаты. scene — как для FotoPot (poly, H). Возвращает { pts, corner, f35, camH, fit } или null.
   */
  function toPoints(Lr, scene) {
    if (!Lr) return null;
    const { up, hx, hy, f, W, H } = Lr, wl = Lr.walls, c = [W / 2, H / 2];
    const proj = X => X[2] > 0.02 ? [X[0] / X[2] * f + c[0], X[1] / X[2] * f + c[1]] : null;
    const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
    const val = k => wl[k] && wl[k][1] != null ? wl[k][1] : null;
    const xm = val('-x'), xp = val('+x'), ym = val('-y'), yp = val('+y');
    const mg = Math.max(W, H) * 0.06, inF = (p, m) => p && p[0] >= -m && p[0] <= W + m && p[1] >= -m && p[1] <= H + m;
    const corners = [];
    for (const sx of [1, -1]) for (const sy of [1, -1]) {
      const a = sx > 0 ? xp : xm, b = sy > 0 ? yp : ym; if (a == null || b == null) continue;
      const Xc = add(add(up, hx, a), hy, b), pc = proj(Xc); if (!inF(pc, mg)) continue;
      // вдоль каждой из двух стен от угла: видимая часть линии потолка
      const along = (d, tEnd) => {
        let last = 0;
        for (let i = 1; i <= 120; i++) { const t = tEnd * i / 120, p = proj(add(Xc, d, t)); if (!inF(p, 0)) break; last = t; }
        return last;
      };
      const dA = hy.map(v => -sy * v), dB = hx.map(v => -sx * v);
      const endA = sy > 0 ? (ym != null ? yp - ym : 40) : (yp != null ? yp - ym : 40), endB = sx > 0 ? (xm != null ? xp - xm : 40) : (xp != null ? xp - xm : 40);
      const tA = along(dA, endA), tB = along(dB, endB);
      const pA = proj(add(Xc, dA, tA * 0.55)), pB = proj(add(Xc, dB, tB * 0.55));
      if (!pA || !pB) continue;
      const lenA = Math.hypot(pA[0] - pc[0], pA[1] - pc[1]), lenB = Math.hypot(pB[0] - pc[0], pB[1] - pc[1]), dg = Math.hypot(W, H);
      if (lenA < 0.04 * dg || lenB < 0.04 * dg) continue;
      const ins = inF(pc, 0) ? 2 : 0, cen = 1 - Math.hypot(pc[0] / W - 0.5, pc[1] / H - 0.5);
      corners.push({ Xc, pc, pA, pB, vis: ins + cen + Math.min(lenA, lenB) / dg });
    }
    if (!corners.length) return null;
    corners.sort((a, b) => b.vis - a.vis);
    // маска потолка коробки (сетка ~64 клетки по длинной стороне)
    const big = 30, bx = [xm ?? -big, xp ?? big, ym ?? -big, yp ?? big], gs = Math.max(W, H) / 64, gw = Math.ceil(W / gs), gh = Math.ceil(H / gs);
    const box = new Uint8Array(gw * gh), rays = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const D = [((x + 0.5) * gs - c[0]) / f, ((y + 0.5) * gs - c[1]) / f, 1], du = dot(D, up); rays.push(D);
      if (du > 1e-6) { const px = dot(D, hx) / du, py = dot(D, hy) / du; box[y * gw + x] = px > bx[0] && px < bx[1] && py > bx[2] && py < bx[3] ? 1 : 0; }
    }
    const fit = g => {
      let I = 0, U = 0;
      for (let i = 0; i < rays.length; i++) {
        const D = rays[i], den = dot(D, g.nv); let m = 0;
        if (den > 1e-6) {
          const t = g.h / den, X0 = D[0] * t - g.X2[0], X1 = D[1] * t - g.X2[1], Xz = D[2] * t - g.X2[2];
          const u = X0 * g.ex[0] + X1 * g.ex[1] + Xz * g.ex[2], v = X0 * g.ey[0] + X1 * g.ey[1] + Xz * g.ey[2];
          m = FotoPot.inside(scene.poly, g.S[0] + u * g.w[0] + v * g.nin[0], g.S[1] + u * g.w[1] + v * g.nin[1]) ? 1 : 0;
        }
        if (m && box[i]) I++; if (m || box[i]) U++;
      }
      return U ? I / U : 0;
    };
    const Hroom = scene.H || 2.7, f35 = Lr.f35;
    let best = null;
    for (const cn of corners.slice(0, 2)) {
      const [l, r] = cn.pA[0] <= cn.pB[0] ? [cn.pA, cn.pB] : [cn.pB, cn.pA];
      for (let hcam = 1.0; hcam <= 1.91; hcam += 0.1) {
        const hc = Hroom - hcam; if (hc < 0.3) continue;
        const pf = proj(add(cn.Xc, up, -Hroom / hc)); if (!pf) continue;
        const px = [l, cn.pc, r, pf];
        for (let ci = 0; ci < scene.poly.length; ci++) {
          const g = FotoPot.solve(px, W, H, f35, scene, ci); if (!g) continue;
          const io = fit(g), sc = io - 0.12 * Math.abs(g.camH - 1.45) - (g.camInside ? 0 : 0.25) + 0.05 * cn.vis;
          if (!best || sc > best.sc) best = { sc, fit: io, px, corner: ci, camH: g.camH };
        }
      }
    }
    if (!best) return null;
    return { pts: best.px.map(([x, y]) => [x / W, y / H]), corner: best.corner, f35, camH: best.camH, fit: best.fit };
  }

  /** Карта (Float32Array w×h) → Uint8 base64 размером n по длинной стороне, в долях кадра (для хранения в комнате). */
  function pack(M, a, W0, H0, n) {
    const w = W0 >= H0 ? n : Math.max(2, Math.round(n * W0 / H0)), h = W0 >= H0 ? Math.max(2, Math.round(n * H0 / W0)) : n, u = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) u[y * w + x] = Math.round(clamp(mapAt(M, a, (x + 0.5) / w * W0, (y + 0.5) / h * H0), 0, 1) * 255);
    let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
    return { w, h, d: btoa(s) };
  }
  /** Обратно: { w, h, d } → { w, h, a: Uint8Array }. */
  function unpack(p) {
    if (!p || !p.d) return null;
    const s = atob(p.d), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return { w: p.w, h: p.h, a };
  }

  /**
   * Всё сразу: фото (ImageBitmap/canvas) + сцена комнаты → { pts, corner, f35, camH, fit, maps: {win, fg} } или null.
   * f35 — из EXIF (если есть), иначе подбирается. onStep(текст) — что сейчас делается.
   */
  async function detect(src, scene, opt) {
    opt = opt || {};
    const say = opt.onStep || (() => { });
    say('Загружаю распознавание…');
    const W0 = src.width, H0 = src.height;
    say('Ищу потолок на фото…');
    const M = await segment(src);
    const s = 1024 / Math.max(W0, H0), W = Math.round(W0 * s), H = Math.round(H0 * s);
    const cv = canvas(W, H), cx = cv.getContext('2d'); cx.drawImage(src, 0, 0, W, H);
    const d = cx.getImageData(0, 0, W, H).data, gray = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    say('Ищу стены и углы…');
    await new Promise(r => setTimeout(r, 0));
    const P = { w: M.w, h: M.h, k: M.k / s, ceil: M.ceil };
    const f35s = opt.f35 ? [opt.f35] : [13, 15, 18, 21, 24, 26, 28];
    const Lr = layout(gray, W, H, P, f35s, 1);
    const res = toPoints(Lr, scene);
    const maps = { win: pack(M, M.win, W0, H0, 128), fg: pack(M, M.fg, W0, H0, 128) };
    if (!res) return { ok: false, maps, layout: Lr };
    return { ok: true, ...res, maps, layout: Lr, backend };
  }

  return { detect, segment, layout, segments, vps, toPoints, pack, unpack, load, setBase: b => { base = b; }, get backend() { return backend; } };
})();
if (typeof module !== 'undefined') module.exports = FotoAuto;
