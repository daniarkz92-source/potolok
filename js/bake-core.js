// Потолок — расчёт света комнаты в фоне (рабочие потоки). Функция bakeCore целиком превращается в текст и запускается в Worker,
// поэтому внутри неё нельзя пользоваться ничем снаружи. Если Worker недоступен — работает в основном потоке кусками.
// Роли: «лучевик» (mode 'trace') считает прямой свет и лучи; «сборщик» (mode 'solve') складывает всё в готовые карты света.
import { SIMD, BASE } from './bake-wasm.js';
export function bakeCore(post, bytes) {
  let ex = null, S = null, queue = [], busy = false;
  const ready = WebAssembly.instantiate(bytes, {}).then(m => { ex = m.instance.exports; });
  const f32 = (p, n) => new Float32Array(ex.memory.buffer, p >>> 0, n), u32 = (p, n) => new Uint32Array(ex.memory.buffer, p >>> 0, n), i32 = (p, n) => new Int32Array(ex.memory.buffer, p >>> 0, n), u8 = (p, n) => new Uint8Array(ex.memory.buffer, p >>> 0, n);
  const need = n => { const p = ex.alloc(n); if (!p) throw new Error('memory'); return p >>> 0; };
  const putF = a => { const p = need(a.length * 4); f32(p, a.length).set(a); return p; }, putU = a => { const p = need(a.length * 4); u32(p, a.length).set(a); return p; }, putI = a => { const p = need(a.length * 4); i32(p, a.length).set(a); return p; }, putB = a => { const p = need(a.length); u8(p, a.length).set(a); return p; };
  // присланные массивы уже лежат в памяти вычислителя — отдаём копию сразу, не дожидаясь уборки мусора (только в отдельном потоке: там это своя копия)
  const drop = (m, ks) => { if (bakeCore.own) ks.forEach(k => { const b = m[k] && m[k].buffer; if (b && b.transfer) try { b.transfer(0); } catch (e) { } m[k] = null; }); };
  // ---- лучевик
  function initTrace(m) {
    ex.reset(); S = { gen: m.gen, NF: m.NF, NG: m.NG, NE: m.NE };
    const tp = putF(m.tris), ti = putI(m.info); S.P = putF(m.P); S.N = putF(m.N); S.rot = putU(m.rot); S.self = putB(m.self);
    const cb = new ArrayBuffer(m.charts.length * 64), cf = new Float32Array(cb), ci = new Int32Array(cb);
    m.charts.forEach((c, i) => { const o = i * 16; cf.set([c.o[0], c.o[1], c.o[2], c.u[0], c.u[1], c.u[2], c.v[0], c.v[1], c.v[2], c.su, c.sv], o); ci[o + 11] = c.cw; ci[o + 12] = c.ch; ci[o + 13] = c.base; });
    const cp = need(cb.byteLength || 16); u8(cp, cb.byteLength).set(new Uint8Array(cb)); ex.charts(cp);
    ex.lights(putF(m.lights), m.lights.length / 24, m.NE); ex.bvh(tp, ti, m.tris.length / 9);
    S.scratch = ex.mark(); drop(m, ['tris', 'info', 'P', 'N', 'rot', 'self']);
  }
  function job(m) {
    if (!S || m.gen !== S.gen) return; ex.release(S.scratch); const n = m.to - m.from;
    if (m.k === 'direct') { const o = need(n * S.NE * 4); ex.direct(S.P, S.N, S.rot, m.from, m.to, m.S, o, S.self); const r = f32(o, n * S.NE).slice(); post({ t: 'direct', gen: m.gen, from: m.from, to: m.to, r }, [r.buffer]); }
    else { const K = m.k1 - m.k0, o = need(n * K * 4); ex.gather(S.P, S.N, S.rot, m.from, m.to, m.k0, m.k1, S.NG, o); const r = u32(o, n * K).slice(); post({ t: 'hits', gen: m.gen, from: m.from, to: m.to, k0: m.k0, k1: m.k1, r }, [r.buffer]); }
  }
  // ---- сборщик
  function initSolve(m) {
    ex.reset(); const { NF, NG, NE, KM } = m;
    S = { ...m, e: new Float32Array((NF + NG) * NE), hits: need(NG * KM * 4), D: need((NG + 2) * 16), R: need((NG + 2) * 16), I: need((NG + 2) * 16), B: need((NG + 2) * 16), K: 0, inv: null, cnt: null };
    f32(S.I, (NG + 2) * 4).fill(0); S.first = true;
  }
  function direct(m) { if (S && m.gen === S.gen) S.e.set(m.r, m.from * S.NE); drop(m, ['r']); }
  function hits(m) { // раскладываем проходы: K0 лучей первого прохода, затем следующего — по точкам подряд
    if (!S || m.gen !== S.gen) return; const { NF, NG, KM } = S;
    if (m.from < NF) { // короткая проверка мелких точек: не внутри ли мебели
      if (!S.fbad) S.fbad = new Uint8Array(NF); const K = m.k1 - m.k0; for (let i = m.from, q = 0; i < m.to; i++) { let b = 0; for (let k = 0; k < K; k++) if (m.r[q++] === NG + 1) b++; S.fbad[i] = b * 2 >= K ? 1 : 0; } return;
    }
    const h = u32(S.hits, NG * KM), K = m.k1 - m.k0; for (let i = m.from - NF, q = 0; i < m.to - NF; i++, q += K) h.set(m.r.subarray(q, q + K), i * KM + m.k0); drop(m, ['r']);
  }
  const half = new Float32Array(1), halfI = new Uint32Array(half.buffer);
  const toHalf = v => { if (!(v > 6e-5)) return 0; if (v > 60000) return 0x7bff; half[0] = v; const x = halfI[0]; return ((x >>> 23) - 112 << 10) | (x >>> 13 & 1023); };
  // заполнить «плохие» клетки соседями (пирамида: вниз — среднее, вверх — подстановка)
  function fill(a, ok, w, h, n) {
    let bad = false; for (let i = 0; i < w * h; i++) if (!ok[i]) { bad = true; break; } if (!bad) return;
    if (w <= 1 && h <= 1) return; const W = w + 1 >> 1, H = h + 1 >> 1, b = new Float32Array(W * H * n), o = new Float32Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!ok[i]) continue; const j = (y >> 1) * W + (x >> 1); o[j]++; for (let c = 0; c < n; c++) b[j * n + c] += a[i * n + c]; }
    let any = false; for (let j = 0; j < W * H; j++) if (o[j]) { any = true; for (let c = 0; c < n; c++) b[j * n + c] /= o[j]; } if (!any) return;
    fill(b, o, W, H, n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (ok[i]) continue; const fx = Math.min(W - 1, Math.max(0, (x - .5) / 2)), fy = Math.min(H - 1, Math.max(0, (y - .5) / 2)), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), u = fx - x0, v = fy - y0; for (let c = 0; c < n; c++) a[i * n + c] = (b[(y0 * W + x0) * n + c] * (1 - u) + b[(y0 * W + x1) * n + c] * u) * (1 - v) + (b[(y1 * W + x0) * n + c] * (1 - u) + b[(y1 * W + x1) * n + c] * u) * v; }
  }
  // сгладить зерно от лучей: соседние клетки одной плоскости (только годные), шаг растёт
  function blur(a, ok, w, h, n, steps) {
    let b = new Float32Array(a.length); for (const s of steps) for (const [dx, dy] of [[s, 0], [0, s]]) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!ok[i]) { for (let c = 0; c < n; c++) b[i * n + c] = a[i * n + c]; continue; } let W = 2; const x0 = x - dx, y0 = y - dy, x1 = x + dx, y1 = y + dy, p = x0 >= 0 && y0 >= 0 && ok[y0 * w + x0] ? y0 * w + x0 : -1, q = x1 < w && y1 < h && ok[y1 * w + x1] ? y1 * w + x1 : -1; if (p >= 0) W++; if (q >= 0) W++; for (let c = 0; c < n; c++) b[i * n + c] = (a[i * n + c] * 2 + (p >= 0 ? a[p * n + c] : 0) + (q >= 0 ? a[q * n + c] : 0)) / W; }
      const t = a; a = b; b = t;
    }
    return a;
  }
  function solve(m) {
    if (!S || m.gen !== S.gen) return; const t0 = Date.now(), { NF, NG, NE, KM, charts } = S, w = m.w, K = m.K, NC = S.NC;
    // прямой свет всех точек при нынешних клавишах
    // прямой свет ламп по картам: убрать зерно теней (один раз, когда всё досчитано; полосы света у стен не трогаем — они и так ровные)
    const fin = K > S.K0, okF = c => { const o = new Uint8Array(c.w * c.h); for (let i = 0; i < o.length; i++) o[i] = !(S.fbad && S.fbad[c.fbase + i]) && !S.skip[c.fbase + i] ? 1 : 0; return o; };
    if (fin && !S.blurred) { S.blurred = true; charts.forEach(c => { const o = okF(c); S.fine.forEach((st, j) => { if (!st.length) return; let a = new Float32Array(c.w * c.h), any = false; for (let i = 0; i < a.length; i++) { a[i] = S.e[(c.fbase + i) * NE + j]; if (a[i]) any = true; } if (!any) return; a = blur(a, o, c.w, c.h, 1, st); for (let i = 0; i < a.length; i++) S.e[(c.fbase + i) * NE + j] = a[i]; }); }); }
    const n = NF + NG, E = new Float32Array(n * 3), e = S.e;
    for (let i = 0, q = 0; i < n; i++) { let r = 0, g = 0, b = 0; for (let j = 0; j < NE; j++, q++) { const v = e[q]; if (v) { r += v * w[j * 3]; g += v * w[j * 3 + 1]; b += v * w[j * 3 + 2]; } } E[i * 3] = r; E[i * 3 + 1] = g; E[i * 3 + 2] = b; }
    if (!fin && K) charts.forEach(c => { const o = okF(c), a = E.slice(c.fbase * 3, (c.fbase + o.length) * 3); E.set(blur(a, o, c.w, c.h, 3, [1, 2]), c.fbase * 3); });
    // годные точки: видят комнату, а не изнанку мебели
    if (K && S.K !== K) { S.K = K; const h = u32(S.hits, NG * KM); S.ok = new Uint8Array(NG); for (let i = 0; i < NG; i++) { let b = 0; for (let k = 0; k < K; k++) if (h[i * KM + k] === NG + 1) b++; S.ok[i] = b < K * .3 ? 1 : 0; } }
    const ok = S.ok || new Uint8Array(NG).fill(1), fok = i => !(S.fbad && S.fbad[i]) && !S.skip[i];
    // грубая сетка = среднее мелкой
    charts.forEach(c => { for (let y = 0; y < c.ch; y++) for (let x = 0; x < c.cw; x++) {
      const kx = (c.w - 1) / Math.max(1, c.cw - 1), ky = (c.h - 1) / Math.max(1, c.ch - 1), x0 = Math.max(0, Math.round((x - .5) * kx)), x1 = Math.min(c.w - 1, Math.round((x + .5) * kx)), y0 = Math.max(0, Math.round((y - .5) * ky)), y1 = Math.min(c.h - 1, Math.round((y + .5) * ky));
      let r = 0, g = 0, b = 0, q = 0; for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const i = c.fbase + yy * c.w + xx; if (!fok(i)) continue; r += E[i * 3]; g += E[i * 3 + 1]; b += E[i * 3 + 2]; q++; }
      const o = (NF + c.base + y * c.cw + x) * 3; if (q) { E[o] = r / q; E[o + 1] = g / q; E[o + 2] = b / q; } } });
    const D = f32(S.D, (NG + 2) * 4), R = f32(S.R, (NG + 2) * 4), I = f32(S.I, (NG + 2) * 4), rho = m.rho || S.rho; if (m.rho) S.rho = m.rho;
    for (let i = 0; i < NG; i++) { const a = i * 4, b = (NF + i) * 3, k = ok[i]; D[a] = k ? E[b] : 0; D[a + 1] = k ? E[b + 1] : 0; D[a + 2] = k ? E[b + 2] : 0; R[a] = rho[i * 3]; R[a + 1] = rho[i * 3 + 1]; R[a + 2] = rho[i * 3 + 2]; }
    if (K) {
      ex.solve(S.hits, NG, K, KM, S.D, S.R, S.I, S.B, S.first ? m.bounces + 1 : m.bounces); S.first = false;
    }
    const In = f32(S.I, (NG + 2) * 4), amb = m.amb || [0, 0, 0];
    // карты света плоскостей: прямой + плавно растянутый отражённый
    const atl = new Uint16Array(S.aw * S.ah * 4), wB = t => { const t2 = t * t, t3 = t2 * t; return [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6]; };
    let lumF = 0, lumN = 0; const avg = new Float32Array(charts.length * 3);
    charts.forEach((c, ci) => {
      let g = new Float32Array(c.cw * c.ch * 3); const o = new Uint8Array(c.cw * c.ch); for (let i = 0; i < c.cw * c.ch; i++) { const j = c.base + i; o[i] = ok[j] && !S.cskip[j] ? 1 : 0; g[i * 3] = In[j * 4]; g[i * 3 + 1] = In[j * 4 + 1]; g[i * 3 + 2] = In[j * 4 + 2]; } fill(g, o, c.cw, c.ch, 3); g = blur(g, o, c.cw, c.ch, 3, [1, 2, 1]);
      const out = new Float32Array(c.w * c.h * 3), fo = new Uint8Array(c.w * c.h), wx = [], cl = (v, a) => v < 0 ? 0 : v > a ? a : v;
      for (let x = 0; x < c.w; x++) { const f = x * (c.cw - 1) / Math.max(1, c.w - 1), i = Math.min(c.cw - 1, Math.floor(f)); wx.push([[cl(i - 1, c.cw - 1), cl(i, c.cw - 1), cl(i + 1, c.cw - 1), cl(i + 2, c.cw - 1)], wB(f - i)]); }
      const row = new Float32Array(c.cw * 3);
      for (let y = 0; y < c.h; y++) {
        const f = y * (c.ch - 1) / Math.max(1, c.h - 1), i = Math.min(c.ch - 1, Math.floor(f)), wy = wB(f - i), ys = [cl(i - 1, c.ch - 1), cl(i, c.ch - 1), cl(i + 1, c.ch - 1), cl(i + 2, c.ch - 1)];
        for (let x = 0; x < c.cw * 3; x++) row[x] = g[ys[0] * c.cw * 3 + x] * wy[0] + g[ys[1] * c.cw * 3 + x] * wy[1] + g[ys[2] * c.cw * 3 + x] * wy[2] + g[ys[3] * c.cw * 3 + x] * wy[3];
        for (let x = 0; x < c.w; x++) { const [xs, ww] = wx[x], q = y * c.w + x, fi = c.fbase + q; fo[q] = fok(fi) ? 1 : 0; for (let k = 0; k < 3; k++) { const v = E[fi * 3 + k] + row[xs[0] * 3 + k] * ww[0] + row[xs[1] * 3 + k] * ww[1] + row[xs[2] * 3 + k] * ww[2] + row[xs[3] * 3 + k] * ww[3] + amb[k]; out[q * 3 + k] = v; if (fo[q]) avg[ci * 3 + k] += v; } if (fo[q]) lumN++; }
      }
      let cn = 0; for (let q = 0; q < fo.length; q++) cn += fo[q]; for (let k = 0; k < 3; k++) { lumF += avg[ci * 3 + k]; avg[ci * 3 + k] /= Math.max(1, cn); }
      fill(out, fo, c.w, c.h, 3);
      for (let y = -1; y <= c.h; y++) for (let x = -1; x <= c.w; x++) { const q = cl(y, c.h - 1) * c.w + cl(x, c.w - 1), p = ((c.ay + y) * S.aw + c.ax + x) * 4; atl[p] = toHalf(out[q * 3]); atl[p + 1] = toHalf(out[q * 3 + 1]); atl[p + 2] = toHalf(out[q * 3 + 2]); atl[p + 3] = 0x3c00; }
    });
    // мебель: свет в точках, сглаженный по соседям; спрятанные точки берут свет у соседей
    const NV = NG - NC, vI = new Float32Array(NV * 3), V = new Float32Array(NV * 4); for (let i = 0; i < NV; i++) { const j = (NC + i) * 4; vI[i * 3] = In[j]; vI[i * 3 + 1] = In[j + 1]; vI[i * 3 + 2] = In[j + 2]; }
    const { nb, nb0 } = S; // соседи (CSR)
    for (let it = 0; it < 2; it++) { const src = vI.slice(); for (let i = 0; i < NV; i++) { if (!ok[NC + i]) continue; let r = src[i * 3] * 2, g = src[i * 3 + 1] * 2, b = src[i * 3 + 2] * 2, s = 2; for (let q = nb0[i]; q < nb0[i + 1]; q++) { const j = nb[q]; if (!ok[NC + j]) continue; r += src[j * 3]; g += src[j * 3 + 1]; b += src[j * 3 + 2]; s++; } vI[i * 3] = r / s; vI[i * 3 + 1] = g / s; vI[i * 3 + 2] = b / s; } }
    for (let i = 0; i < NV; i++) { const a = (NF + NC + i) * 3; for (let k = 0; k < 3; k++) V[i * 4 + k] = E[a + k] + vI[i * 3 + k] + amb[k]; V[i * 4 + 3] = ok[NC + i]; }
    for (let it = 0; it < 12; it++) { let left = 0; const nk = []; for (let i = 0; i < NV; i++) { if (V[i * 4 + 3]) continue; let r = 0, g = 0, b = 0, s = 0; for (let q = nb0[i]; q < nb0[i + 1]; q++) { const j = nb[q] * 4; if (!V[j + 3]) continue; r += V[j]; g += V[j + 1]; b += V[j + 2]; s++; } if (s) { V[i * 4] = r / s; V[i * 4 + 1] = g / s; V[i * 4 + 2] = b / s; nk.push(i); } else left++; } nk.forEach(i => { V[i * 4 + 3] = 1; }); if (!left || !nk.length) break; }
    // тюль: солнце сквозь него рассеивается
    if (S.veil) for (let it = 0; it < 3; it++) { const src = V.slice(); for (let i = 0; i < NV; i++) { if (!S.veil[i]) continue; let r = src[i * 4], g = src[i * 4 + 1], b = src[i * 4 + 2], s = 1; for (let q = nb0[i]; q < nb0[i + 1]; q++) { const j = nb[q] * 4; r += src[j]; g += src[j + 1]; b += src[j + 2]; s++; } V[i * 4] = r / s; V[i * 4 + 1] = g / s; V[i * 4 + 2] = b / s; } }
    // откуда в основном светит — для рельефа ткани и кожи
    let dir = null; if (S.lpos) { dir = new Int8Array(NV * 4); const lp = S.lpos, P = S.vpos; for (let i = 0; i < NV; i++) { let x = 0, y = 0, z = 0, s = 0; const q = (NF + NC + i) * NE; for (let j = 0; j < NE; j++) { const v = e[q + j] * (w[j * 3] * .21 + w[j * 3 + 1] * .72 + w[j * 3 + 2] * .07); if (!v) continue; const dx = lp[j * 3] - P[i * 3], dy = lp[j * 3 + 1] - P[i * 3 + 1], dz = lp[j * 3 + 2] - P[i * 3 + 2], l = Math.hypot(dx, dy, dz) || 1; x += dx / l * v; y += dy / l * v; z += dz / l * v; } const l = Math.hypot(x, y, z); s = V[i * 4] * .21 + V[i * 4 + 1] * .72 + V[i * 4 + 2] * .07; if (l > 1e-6) { dir[i * 4] = x / l * 127; dir[i * 4 + 1] = y / l * 127; dir[i * 4 + 2] = z / l * 127; dir[i * 4 + 3] = Math.min(127, l / Math.max(s, 1e-6) * 127); } } }
    const msg = { t: 'lit', gen: m.gen, id: m.id, K, atl, V, dir, avg, mean: lumN ? lumF / 3 / lumN : 1, ms: Date.now() - t0 }; post(msg, [atl.buffer, V.buffer, avg.buffer].concat(dir ? [dir.buffer] : []));
  }
  const run = m => { if (m.t === 'trace') { initTrace(m); post({ t: 'inited', gen: m.gen }); } else if (m.t === 'job') job(m); else if (m.t === 'solver') initSolve(m); else if (m.t === 'direct') direct(m); else if (m.t === 'hits') hits(m); else if (m.t === 'solve') solve(m); };
  const pump = () => { if (busy) return; busy = true; ready.then(() => { while (queue.length) { const m = queue.shift(); try { run(m); } catch (e) { post({ t: 'fail', gen: m.gen, msg: String(e && e.message || e) }); } if (bakeCore.slow) break; } busy = false; if (queue.length) setTimeout(pump, 0); }).catch(e => post({ t: 'fail', msg: String(e && e.message || e) })); };
  return m => { queue.push(m); pump(); };
}
// ---------- запуск: потоки или (если нельзя) основной поток
const bin = b64 => { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
const SIMD_OK = (() => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } })();
export const canBake = () => typeof WebAssembly === 'object' && !!WebAssembly.instantiate;
let URLB = null;
export function spawn(onmsg, forceMain) {
  const bytes = bin(SIMD_OK ? SIMD : BASE);
  if (!forceMain && typeof Worker !== 'undefined') try {
    if (!URLB) URLB = URL.createObjectURL(new Blob([`${bakeCore.toString()}\nbakeCore.own=1;let h=null;onmessage=e=>{if(!h){h=bakeCore((m,t)=>postMessage(m,t||[]),e.data);return}h(e.data)}`], { type: 'text/javascript' }));
    const w = new Worker(URLB); w.onmessage = e => onmsg(e.data); w.onerror = e => { e.preventDefault && e.preventDefault(); onmsg({ t: 'fail', msg: 'worker ' + (e.message || '') }); }; w.postMessage(bytes);
    return { post: (m, t) => w.postMessage(m, t || []), stop: () => w.terminate(), worker: true };
  } catch (e) { /* ниже — основной поток */ }
  let dead = false; bakeCore.slow = true; const h = bakeCore(m => { if (!dead) setTimeout(() => dead || onmsg(m), 0); }, bytes);
  return { post: m => h(m), stop: () => { dead = true; }, worker: false };
}
