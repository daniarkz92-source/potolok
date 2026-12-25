// Потолок — 3D-вид комнаты (three.js, общий для iPhone и Android): тени, отражение в глянце, свет софитов, мебель по типу комнаты,
// фото-текстуры и модели Poly Haven (CC0), уровни качества «Максимум / Хорошо / Лёгкий» и «Фото-рендер» (трассировка лучей).
import * as THREE from './vendor/three.module.js';
import { Reflector } from './vendor/Reflector.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';
import { GLTFLoader } from './vendor/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from './vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from './vendor/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from './vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/jsm/postprocessing/OutputPass.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { L3, L3_CODES, L3_ROOMS } from './view3d-lang.js'; // тексты 3D на языках СНГ
import { Real3D, rlv, canBake } from './real3d.js'; // свет считается один раз (карты света) — легко для телефона и как в жизни
function boxAlong(a, b, w, h, y, mat) {
  const len = Math.hypot(b.x - a.x, b.y - a.y); const m = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), mat);
  m.position.set((a.x + b.x) / 2, y, (a.y + b.y) / 2); m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x); return m;
}
const lamp = (k) => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xfff1d0), emissiveIntensity: k });
// ---------- светильники (модели из fixtures3d.js, как в Android 3.29) ----------
// Модель: x, y по потолку, z вниз отрицательный → в three.js (x, z, y).
const MATC = new Map();
function fxMat(color, m, night, lc) {
  const k = color + '|' + m + '|' + night + '|' + lc; if (MATC.has(k)) return MATC.get(k);
  let mt;
  if (m === 'EMIT') mt = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(lc), emissiveIntensity: night === 'off' ? 0 : night ? 2.4 : 0.5, roughness: 0.4, side: THREE.DoubleSide });
  else if (m === 'METAL') mt = new THREE.MeshStandardMaterial({ color, metalness: 0.45, roughness: 0.3, side: THREE.DoubleSide });
  else if (m === 'GLASS') mt = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.55, roughness: 0.08, emissive: new THREE.Color(lc), emissiveIntensity: night ? 0.5 : 0.05, side: THREE.DoubleSide, depthWrite: false });
  else if (m === 'FABRIC') mt = new THREE.MeshStandardMaterial({ color, roughness: 1, emissive: new THREE.Color(lc), emissiveIntensity: night ? 0.7 : 0, side: THREE.DoubleSide });
  else mt = new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide });
  MATC.set(k, mt); return mt;
}
const UNIT_BALL = new THREE.SphereGeometry(1, 14, 10), UNIT_ROD = new THREE.CylinderGeometry(1, 1, 1, 10, 1);
const UP = new THREE.Vector3(0, 1, 0);
const lin = c => Math.pow(c / 255, 2.2);
const tv = (q, s) => new THREE.Vector3(q[0] * s, q[2] * s, q[1] * s);
function fixture(g, key, par, night, lc) {
  const md = Fx3D.mesh(key);
  if (md.ph) {
    // сначала простая модель, затем настоящая из файла (если загрузилась)
    Fx3D.loadPH(key).then(ph => {
      if (!ph) return fixture(g, 'c_classic', par, night, lc);
      const s = par.diam ? par.diam / ph.diam : 1, body = par.body;
      const groups = new Map();
      for (let i = 0; i < ph.tri.length / 3; i++) {
        const m = ph.MATS[ph.mat[i]]; if (!groups.has(m)) groups.set(m, { p: [], c: [] }); const G = groups.get(m);
        for (let k = 0; k < 3; k++) { const vi = ph.tri[i * 3 + k]; G.p.push(ph.pos[vi * 3] * s, ph.pos[vi * 3 + 2] * s, ph.pos[vi * 3 + 1] * s); G.c.push(lin(ph.col[i * 3]), lin(ph.col[i * 3 + 1]), lin(ph.col[i * 3 + 2])); }
      }
      groups.forEach((G, m) => {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3));
        const cols = new THREE.Float32BufferAttribute(G.c, 3); geo.setAttribute('color', cols); geo.computeVertexNormals();
        const base = fxMat(0xffffff, m, night, lc).clone(); base.vertexColors = true; if (body != null && m === 'METAL') { base.vertexColors = false; base.color = new THREE.Color(body); }
        g.add(new THREE.Mesh(geo, base));
      });
    });
    return;
  }
  const s = par.diam ? par.diam / md.d0 : 1, body = par.body ?? md.body;
  const byMat = new Map(); // грани одного цвета и материала — одной сеткой
  md.prims.forEach(pr => {
    const color = pr.c ?? body, mat = fxMat(color, pr.m, night, lc);
    if (pr.f) {
      const k = color + '|' + pr.m; if (!byMat.has(k)) byMat.set(k, { mat, p: [] }); const P = byMat.get(k).p, v0 = tv(pr.f[0], s);
      for (let i = 1; i + 1 < pr.f.length; i++) { const v1 = tv(pr.f[i], s), v2 = tv(pr.f[i + 1], s); P.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z); }
    } else if (pr.b) {
      const m = new THREE.Mesh(UNIT_BALL, mat), r = pr.b[1] * s; m.scale.set(r, r, r); m.position.copy(tv(pr.b[0], s)); g.add(m);
    } else if (pr.r) {
      const a = tv(pr.r[0], s), b = tv(pr.r[1], s), d = b.clone().sub(a), len = d.length(); if (len < 1e-6) return;
      const m = new THREE.Mesh(UNIT_ROD, mat), r = Math.max(0.002, pr.r[2] * s / 2); m.scale.set(r, len, r); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); g.add(m);
    }
  });
  byMat.forEach(({ mat, p }) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.computeVertexNormals(); g.add(new THREE.Mesh(geo, mat)); });
}


// ================== НОВОЕ: «настоящий» 3D (тени, отражения, свет, мебель) ==================
let H = 2.7; // высота потолка: у каждой комнаты своя (room.height, 1,8–6 м), иначе 2,7 м — ставится в open3D
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12345);

// ---------- фактуры (рисуются в программе, файлов не нужно) ----------
function canvasTex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function parquet(tone) { // доска «ёлочкой» нет — ровная доска с волокнами, разные оттенки
  return canvasTex(1024, 1024, (g, W) => {
    const rows = 8, bh = W / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * 400;
      while (x < W) {
        const len = 300 + rnd() * 380, l = tone + (rnd() - 0.5) * 30;
        g.fillStyle = `rgb(${l + 50 | 0},${l + 18 | 0},${l - 30 | 0})`; g.fillRect(x, r * bh, len, bh);
        for (let k = 0; k < 26; k++) { const y = r * bh + rnd() * bh; g.strokeStyle = `rgba(${rnd() < .5 ? '60,30,10' : '255,230,200'},${0.05 + rnd() * 0.07})`; g.lineWidth = 0.6 + rnd() * 1.6; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + len * .3, y + (rnd() - .5) * 8, x + len * .7, y + (rnd() - .5) * 8, x + len, y + (rnd() - .5) * 6); g.stroke(); }
        g.fillStyle = 'rgba(40,20,5,.45)'; g.fillRect(x, r * bh, 2, bh); x += len;
      }
      g.fillStyle = 'rgba(40,20,5,.4)'; g.fillRect(0, r * bh, W, 2);
    }
  }, [0.45, 0.45]);
}
function tiles() {
  return canvasTex(512, 512, (g, W) => {
    const n = 4, s = W / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const l = 205 + rnd() * 14; g.fillStyle = `rgb(${l},${l - 4},${l - 10})`; g.fillRect(i * s, j * s, s, s); for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(120,110,100,${rnd() * .08})`; g.beginPath(); g.arc(i * s + rnd() * s, j * s + rnd() * s, rnd() * 10, 0, 7); g.fill(); } }
    g.strokeStyle = '#9b958c'; g.lineWidth = 3; for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, W); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(W, i * s); g.stroke(); }
  }, [1 / 1.2, 1 / 1.2]);
}
function plaster(hex) {
  return canvasTex(512, 512, (g, W) => {
    g.fillStyle = hex; g.fillRect(0, 0, W, W);
    const id = g.getImageData(0, 0, W, W), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 7; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(id, 0, 0);
  }, [0.6, 0.6]);
}
function rugTex(a, b) {
  return canvasTex(512, 512, (g, W) => {
    g.fillStyle = a; g.fillRect(0, 0, W, W); g.strokeStyle = b; g.lineWidth = 10; g.strokeRect(26, 26, W - 52, W - 52); g.lineWidth = 3; g.strokeRect(48, 48, W - 96, W - 96);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},.05)`; g.fillRect(rnd() * W, rnd() * W, 2, 2); }
    g.globalAlpha = .5; g.strokeStyle = b; g.lineWidth = 4; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(W / 2, W / 2, 60 + k * 40, 30 + k * 26, 0, 0, 7); g.stroke(); }
  });
}
function outside(night) { // вид из окна: небо, дома, деревья
  return canvasTex(1024, 512, (g, W, Hh) => {
    const sky = g.createLinearGradient(0, 0, 0, Hh); if (night) { sky.addColorStop(0, '#05070f'); sky.addColorStop(1, '#1b2340'); } else { sky.addColorStop(0, '#7fb2ea'); sky.addColorStop(.7, '#cfe4f7'); sky.addColorStop(1, '#eef4f8'); }
    g.fillStyle = sky; g.fillRect(0, 0, W, Hh);
    if (!night) for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(255,255,255,.55)'; const x = rnd() * W, y = 40 + rnd() * 120; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + k * 26, y + (rnd() - .5) * 10, 40, 16, 0, 0, 7); g.fill(); } }
    for (let i = 0; i < 9; i++) {
      const w = 70 + rnd() * 90, h = 120 + rnd() * 220, x = i * 120 + rnd() * 40 - 30, y = Hh - h;
      const l = night ? 18 + rnd() * 10 : 175 + rnd() * 50; g.fillStyle = `rgb(${l},${l + 3},${l + 10})`; g.fillRect(x, y, w, h);
      for (let yy = y + 12; yy < Hh - 10; yy += 22) for (let xx = x + 8; xx < x + w - 12; xx += 18) { g.fillStyle = night ? (rnd() < .35 ? '#ffd48a' : '#141826') : 'rgba(60,90,120,.55)'; g.fillRect(xx, yy, 10, 13); }
    }
    for (let i = 0; i < 14; i++) { g.fillStyle = night ? '#0b120c' : `rgb(${60 + rnd() * 30},${110 + rnd() * 40},${60 + rnd() * 20})`; g.beginPath(); g.ellipse(rnd() * W, Hh - 20, 40 + rnd() * 40, 50 + rnd() * 40, 0, 0, 7); g.fill(); }
  });
}
function haloTex() { const t = canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.15, 'rgba(255,255,255,.6)'); gr.addColorStop(.4, 'rgba(255,255,255,.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }
function glowTex() { const t = canvasTex(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.15, 'rgba(255,255,255,.55)'); gr.addColorStop(.45, 'rgba(255,255,255,.15)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; } // без повтора: иначе у нижнего края свечения светлая черта

// ---------- простые детали ----------
// сетка по одной оси: скругление r (4 дуги) и ровный шаг не больше q
function gridAx(l, r, q, arc) { const o = []; if (r > 0) for (let i = 0; i <= arc; i++) o.push([-l / 2 + r, -Math.cos(i / arc * Math.PI / 2) , i]); const a = -l / 2 + r, b = l / 2 - r, n = Math.max(1, Math.ceil((b - a) / q)); for (let i = r > 0 ? 1 : 0; i <= (r > 0 ? n - 1 : n); i++) o.push([a + (b - a) * i / n, 0]); if (r > 0) for (let i = arc; i >= 0; i--) o.push([l / 2 - r, Math.cos(i / arc * Math.PI / 2), i]); return o; }
// коробка ровной сеткой (для света в вершинах): r — радиус скругления, puff — насколько выпуклые грани (подушки)
function gridBox(w, h, d, r, q, puff = 0) {
  const P = [], N = [], I = [], arc = r > 0.025 ? 4 : r < 0.007 ? 1 : 3, L = [w, h, d], G = L.map(l => gridAx(l, r, q, arc));
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, A = G[u], B = G[v], n0 = P.length / 3;
    for (const b of B) for (const a of A) {
      // угол куба → сфера радиуса r: берём направление от внутренней коробки
      const c = [0, 0, 0], dir = [0, 0, 0]; c[u] = a[0]; c[v] = b[0]; c[ax] = s * (L[ax] / 2 - r);
      if (r > 0) { const ta = Math.asin(clamp(a[1], -1, 1)) / 2, tb = Math.asin(clamp(b[1], -1, 1)) / 2; dir[u] = Math.tan(ta); dir[v] = Math.tan(tb); dir[ax] = s; } else dir[ax] = s;
      const l = Math.hypot(...dir); for (let k = 0; k < 3; k++) { dir[k] /= l; c[k] += dir[k] * r; }
      if (puff) { const f = (x, e, l) => Math.abs(e) > 0.999 ? 0 : 1 - (2 * x / l) ** 2, k = Math.max(0, f(c[u], a[1], L[u])) * Math.max(0, f(c[v], b[1], L[v])); c[ax] += s * puff * Math.sqrt(k); }
      P.push(...c); N.push(...dir);
    }
    const W = A.length; for (let j = 0; j + 1 < B.length; j++) for (let i = 0; i + 1 < W; i++) { const p = n0 + j * W + i; if (s > 0) I.push(p, p + 1, p + W, p + 1, p + W + 1, p + W); else I.push(p, p + W, p + 1, p + 1, p + W, p + W + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
  if (puff) { // общие нормали на стыке граней — подушка без «рёбер»
    g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, m = new Map(), key = i => Math.round(p.getX(i) * 4000) + '|' + Math.round(p.getY(i) * 4000) + '|' + Math.round(p.getZ(i) * 4000);
    for (let i = 0; i < p.count; i++) { const k = key(i), v = m.get(k) || [0, 0, 0]; v[0] += n.getX(i); v[1] += n.getY(i); v[2] += n.getZ(i); m.set(k, v); } for (let i = 0; i < p.count; i++) { const v = m.get(key(i)), l = Math.hypot(...v) || 1; n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l); }
  }
  return g;
}
// подушка: пухлая середина, тонкий шов, стороны чуть вогнуты, уголки торчат (лежит в плоскости xy)
function pillow(w, h, t, mat, seed = 0) {
  if (!Q.tess) return rbox(w, h, t * 0.8, 0.06, mat);
  const n = Math.max(8, Math.min(14, Math.round(Math.max(w, h) / Q.tess * 1.6))), P = [], U = [], I = [], id = (s, i, j) => s * (n + 1) * (n + 1) + j * (n + 1) + i;
  for (const s of [1, -1]) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const e = x => Math.sign(x) * Math.pow(Math.abs(x), 0.8), u = e(i / n * 2 - 1), v = e(j / n * 2 - 1), k = Math.pow(Math.max(0, (1 - Math.pow(Math.abs(u), 2.4)) * (1 - Math.pow(Math.abs(v), 2.4))), 0.5), wr = 1 + 0.05 * Math.sin(u * 5 + v * 3 + seed) * (1 - k); P.push(w / 2 * u * (1 - 0.08 * (1 - v * v) * u * u), h / 2 * v * (1 - 0.08 * (1 - u * u) * v * v), s * (t / 2 * k * wr + 0.003)); U.push(w / 2 * u, h / 2 * v); }
  for (const s of [0, 1]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = id(s, i, j), b = id(s, i + 1, j), c = id(s, i, j + 1), d = id(s, i + 1, j + 1); if (s) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
// штора: складки разной ширины и глубины, к полу чуть шире
function drape(w, h, amp, freq, seed = 0) {
  const nx = Math.max(10, Math.round(w * freq * 1.27)), ny = Math.max(6, Math.round(h / (Q.tess * 1.25))), g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position, uv = g.attributes.uv;
  for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), t = 0.5 - y / h, q = x * freq + 0.9 * Math.sin(x * 2.3 + seed) + 0.35 * Math.sin(y * 1.3 + x * 4.1 + seed * 2), a = amp * (0.72 + 0.28 * Math.sin(x * 3.7 + seed * 1.7)) * (0.8 + 0.45 * t); uv.setXY(k, x * 1.35, y); p.setZ(k, (Math.sin(q) + 0.22 * Math.sin(q * 2 + 1 + t)) * a); p.setX(k, x + Math.cos(q) * a * 0.35); }
  g.computeVertexNormals(); return g;
}
function rbox(w, h, d, r, mat, puff = 0) { // коробка со скруглёнными рёбрами
  if (Q.tess) { r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3); const m = new THREE.Mesh(uvMeters(gridBox(w, h, d, r, Q.tess, puff)), mat); m.castShadow = m.receiveShadow = true; return m; }
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const s = new THREE.Shape(), x = -w / 2 + r, y = -h / 2 + r, ww = w - 2 * r, hh = h - 2 * r;
  s.moveTo(x, y - r); s.lineTo(x + ww, y - r); s.quadraticCurveTo(x + ww + r, y - r, x + ww + r, y); s.lineTo(x + ww + r, y + hh); s.quadraticCurveTo(x + ww + r, y + hh + r, x + ww, y + hh + r); s.lineTo(x, y + hh + r); s.quadraticCurveTo(x - r, y + hh + r, x - r, y + hh); s.lineTo(x - r, y); s.quadraticCurveTo(x - r, y - r, x, y - r);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.98, bevelSegments: 4, curveSegments: 6 }); g.translate(0, 0, -(d - 2 * r) / 2); g.computeVertexNormals(); uvMeters(g);
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
function box(w, h, d, mat) { const t = Q.tess, k = l => t ? Math.max(1, Math.ceil(l / t)) : 1, m = new THREE.Mesh(uvMeters(new THREE.BoxGeometry(w, h, d, k(w), k(h), k(d))), mat); m.castShadow = m.receiveShadow = true; return m; }
function cyl(rt, rb, h, mat, seg = 32) { const m = new THREE.Mesh(uvMeters(new THREE.CylinderGeometry(rt, rb, h, seg)), mat); m.castShadow = m.receiveShadow = true; return m; }
// погонаж: профиль prof [[влево от хода, вперёд], …] ведём вдоль ломаной path [[x, y], …] (плоскость xy), углы — «на ус»: плинтус, наличник, рамка, филёнка. Профиль — справа налево, лицом к себе
function sweep(path, closed, prof, mat, o = {}) {
  const q = o.q || (Q.tess ? Q.tess * 1.5 : 1e9), P = [], N = [], U = [], I = [], np = path.length, ns = closed ? np : np - 1, dir = [];
  for (let i = 0; i < ns; i++) { const a = path[i], b = path[(i + 1) % np], l = Math.hypot(b[0] - a[0], b[1] - a[1]); dir.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l, l]); }
  const nr = d => [-d[1], d[0]], mit = i => { const p = closed ? dir[(i + ns - 1) % ns] : dir[i - 1], n = closed ? dir[i % ns] : dir[i]; if (!p) return nr(n); if (!n) return nr(p); const a = nr(p), b = nr(n), k = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / k, (a[1] + b[1]) / k]; };
  const sn = [], sl = [0]; for (let j = 0; j + 1 < prof.length; j++) { const da = prof[j + 1][0] - prof[j][0], dz = prof[j + 1][1] - prof[j][1], l = Math.hypot(da, dz) || 1; sn.push([-dz / l, da / l]); sl.push(sl[j] + l); }
  const sg = o.flip ? -1 : 1, pn = (j, e) => { const a = sn[j], b = sn[e ? j + 1 : j - 1]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a; const x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z); return [x / l, z / l]; };
  let u0 = 0;
  for (let i = 0; i < ns; i++) {
    const a = path[i], b = path[(i + 1) % np], m0 = mit(i), m1 = mit(closed ? (i + 1) % np : i + 1), n = nr(dir[i]), len = dir[i][2], k = Math.max(1, Math.ceil(len / q));
    for (let j = 0; j + 1 < prof.length; j++) {
      const base = P.length / 3, na = pn(j, 0), nb = pn(j, 1);
      for (let s = 0; s <= k; s++) for (let e = 0; e < 2; e++) { const t = s / k, p = prof[j + e], v = e ? nb : na, x0 = a[0] + m0[0] * p[0], y0 = a[1] + m0[1] * p[0], x1 = b[0] + m1[0] * p[0], y1 = b[1] + m1[1] * p[0], x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; P.push(x, y, p[1]); N.push(n[0] * v[0] * sg, n[1] * v[0] * sg, v[1] * sg); U.push(u0 + (x - a[0]) * dir[i][0] + (y - a[1]) * dir[i][1], sl[j + e]); }
      for (let s = 0; s < k; s++) { const c = base + s * 2; if (sg > 0) I.push(c, c + 2, c + 1, c + 1, c + 2, c + 3); else I.push(c, c + 1, c + 2, c + 1, c + 3, c + 2); }
    }
    u0 += len;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
}
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
// ---------- настоящие материалы (фото-текстуры Poly Haven, CC0) ----------
export const Q = { tex: true, models: true, tess: 0, small: false, hi: false, fold: 0 }; // уровень качества: «Лёгкий» — без фото-текстур и готовых моделей
const LITEC = { herringbone_parquet: 0xa87a4e, laminate_floor_02: 0x9c7a58, marble_01: 0xcdbb96, oak_veneer_01: 0xb8874f, white_oak_veneer: 0xa08a72, long_white_tiles: 0xece7de };
const PEND = []; const TL = new THREE.TextureLoader(), TCACHE = new Map();
function uvMeters(g) { // развёртка «в метрах» по направлению нормали — текстура одного масштаба на всех гранях
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v; if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); } uv[i * 2] = u; uv[i * 2 + 1] = v; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
// «Лёгкий»: фактуры вдвое мельче — вчетверо меньше памяти видеокарты, на экране телефона разницы не видно
function shrink(t, n) { const im = t && t.image; if (!im || !(im.width > n) || t.userData.small) return; try { const c = document.createElement('canvas'); c.width = n; c.height = Math.max(1, Math.round(im.height * n / im.width)); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); t.image = c; t.userData.small = true; t.needsUpdate = true; if (im.close) im.close(); } catch (e) { } }
function tex(file, size, srgb) {
  const big = /^(herringbone|laminate|marble).*_diff|plaster|oboi/.test(file), k = file + '|' + size + (Q.small ? '|s' : Q.fold ? '|t' : ''), sm = Q.small && !big ? 512 : Q.fold ? big ? 1024 : 512 : 0; if (TCACHE.has(k)) return TCACHE.get(k);
  let res; PEND.push(new Promise(r => res = r));
  const t = TL.load('tex3d/' + file, x => { if (sm) shrink(x, sm); res(); }, undefined, () => res()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  TCACHE.set(k, t); return t;
}
function pbr(name, size, o = {}) { // size — сколько метров на один повтор текстуры
  if (!Q.tex) { const m = new THREE.MeshStandardMaterial({ color: o.color ?? LITEC[name] ?? 0xdddddd, roughness: o.rough ?? 0.85 }); if (o.side) m.side = o.side; return m; }
  const m = new THREE.MeshStandardMaterial({ map: tex(name + (o.gray ? '_gray.jpg' : '_diff.jpg'), size, true), normalMap: tex(name + '_nor.jpg', size), roughnessMap: tex(name + '_arm.jpg', size), aoMap: tex(name + '_arm.jpg', size), color: o.color ?? 0xffffff, roughness: o.rough ?? 1, metalness: 0, aoMapIntensity: 0.8 });
  m.normalScale.set(o.ns ?? 1, o.ns ?? 1); if (o.side) m.side = o.side; return m;
}
const T = {
  velvet: c => pbr('velour_velvet', 0.5, { gray: true, color: c, ns: 0.8 }),
  linen: c => pbr('rough_linen', 0.4, { gray: true, color: c }),
  leather: c => pbr('leather_white', 0.5, { gray: true, color: c, rough: 0.8 }),
  wool: c => pbr('poly_wool_herringbone', 0.5, { gray: true, color: c }),
  oak: () => pbr('oak_veneer_01', 1.2, { rough: 0.7 }),
  whiteOak: () => pbr('white_oak_veneer', 1.2, { rough: 0.8 }),
};
const GL = new GLTFLoader();
const MCACHE = new Map();
// ================== своя мебель мастера ==================
// Предмет: начало координат — у задней грани по центру (или в центре, ctr), перед — +z. w × d — место на полу, м.
function pouf(col = 0xc49a3a) {
  if (Q.hi) { const g = new THREE.Group(), f = T.velvet(col), k = T.velvet(new THREE.Color(col).multiplyScalar(0.75).getHex()), pr = [[0.2, 0.035], [0.255, 0.04], [0.268, 0.055], [0.274, 0.12], [0.276, 0.2], [0.274, 0.28], [0.267, 0.335], [0.262, 0.345]], tp = [[0.262, 0.347], [0.266, 0.36], [0.262, 0.383], [0.245, 0.4], [0.2, 0.411], [0.1, 0.419], [0.02, 0.42], [0, 0.416]];
    g.add(lathe(pr, f, 56)); g.add(lathe(tp, f, 56)); const r = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.005, 10, 72), k); r.rotation.x = Math.PI / 2; r.castShadow = true; g.add(at(r, 0, 0.346, 0)); const b = new THREE.Mesh(new THREE.SphereGeometry(0.016, 18, 10), k); b.scale.y = 0.4; g.add(at(b, 0, 0.418, 0)); g.add(at(cyl(0.2, 0.2, 0.036, M.paint(0x1c1a18, 0.8), 40), 0, 0.018, 0)); return g; }
 const g = new THREE.Group(); g.add(at(cyl(0.27, 0.27, 0.4, T.velvet(col), 40), 0, 0.2, 0)); return g; }
function desk(col) {
  if (Q.hi) { const g = new THREE.Group(), top = col != null ? M.paint(col, 0.4) : T.oak(), leg = M.metal(0x222222, 0.35), hd = M.metal(0x8d8f92, 0.3); g.add(at(rbox(1.2, 0.028, 0.6, 0.004, top), 0, 0.746, 0.3)); [-0.55, 0.55].forEach(x => { [0.05, 0.55].forEach(z => g.add(at(rbox(0.03, 0.73, 0.03, 0.003, leg), x, 0.366, z))); g.add(at(rbox(0.03, 0.03, 0.47, 0.003, leg), x, 0.717, 0.3)); }); g.add(at(rbox(1.07, 0.03, 0.02, 0.003, leg), 0, 0.717, 0.055));
    [0.36].forEach(x => { g.add(at(box(0.38, 0.12, 0.5, top), x, 0.67, 0.29)); g.add(at(rbox(0.374, 0.112, 0.018, 0.003, top), x, 0.67, 0.55)); const h = tubeAt([[-0.06, 0, 0], [-0.058, 0, 0.022], [0, 0, 0.026], [0.058, 0, 0.022], [0.06, 0, 0]], 0.004, hd, 8, 24); g.add(at(small(h), x, 0.67, 0.56)); });
    const dk = M.paint(0x2b2d30, 0.45), al = M.metal(0xb9bcc0, 0.35), nb = new THREE.Group(); nb.add(at(rbox(0.32, 0.013, 0.22, 0.005, al), 0, 0.0075, 0)); nb.add(at(box(0.27, 0.001, 0.095, dk), 0, 0.0143, -0.035)); nb.add(at(box(0.1, 0.001, 0.06, M.metal(0xa4a7ab, 0.4)), 0, 0.0143, 0.065)); const sc = new THREE.Group(); sc.add(at(rbox(0.32, 0.21, 0.007, 0.004, al), 0, 0.105, 0)); sc.add(at(box(0.3, 0.188, 0.001, M.paint(0x08090b, 0.12)), 0, 0.108, 0.004)); sc.rotation.x = -0.28; nb.add(at(sc, 0, 0.012, -0.108)); g.add(at(small(nb), -0.08, 0.76, 0.3));
    const b = thing('knigi'); b.scale.setScalar(0.92); g.add(at(b, -0.33, 0.76, 0.1)); return g; }
 const g = new THREE.Group(), top = col != null ? M.paint(col, 0.4) : T.oak(), leg = M.metal(0x222222, 0.35); g.add(at(box(1.2, 0.03, 0.6, top), 0, 0.745, 0.3)); [-0.57, 0.57].forEach(x => [0.04, 0.56].forEach(z => g.add(at(box(0.03, 0.73, 0.03, leg), x, 0.365, z)))); g.add(at(box(0.4, 0.12, 0.5, top), 0.38, 0.66, 0.3)); return g; }
function shelf(col) {
  if (Q.hi) { const g = new THREE.Group(), m = col != null ? M.paint(col, 0.42) : T.oak(), D = 0.34, put = (o, x, y, z, k = 1, r = 0) => { o.scale.setScalar(k); o.rotation.y = r; g.add(at(o, x, y, z)); };
    [-0.39, 0.39].forEach(x => g.add(at(rbox(0.02, 1.82, D, 0.002, m), x, 0.91, D / 2))); for (let i = 0; i < 5; i++) g.add(at(rbox(0.76, 0.02, D, 0.002, m), 0, 0.06 + i * 0.436, D / 2)); g.add(at(box(0.76, 0.05, 0.015, m), 0, 0.025, D - 0.03)); g.add(at(box(0.76, 1.76, 0.004, m), 0, 0.93, 0.004));
    const y = i => 0.07 + i * 0.436; put(thing('korzina'), -0.17, y(0), 0.17, 0.85); put(thing('knigi'), 0.14, y(1), 0.17); put(phModel('ceramic_vase_01', { y: 0.27, center: true }), -0.25, y(1), 0.17); put(thing('knigi'), -0.14, y(2), 0.17, 0.95); put(phModel('potted_plant_04', { y: 0.24, center: true }), 0.26, y(2), 0.17); put(thing('vaza2'), 0.24, y(3), 0.17, 0.9); put(thing('knigi'), -0.13, y(3), 0.17, 0.92); return g; }
  const g = new THREE.Group(), m = col != null ? M.paint(col, 0.45) : T.oak(), cs = [0x34536e, 0xc99a5b, 0x8a9a8c, 0xb5674a, 0xe9e4da];
  g.add(at(box(0.02, 1.8, 0.35, m), -0.39, 0.9, 0.175)); g.add(at(box(0.02, 1.8, 0.35, m), 0.39, 0.9, 0.175));
  for (let i = 0; i < 5; i++) { const y = 0.02 + i * 0.44; g.add(at(box(0.78, 0.02, 0.35, m), 0, y, 0.175)); if (i < 4) for (let k = 0; k < 6; k++) if ((i + k) % 3) g.add(at(box(0.04 + (k % 2) * 0.02, 0.22 + ((i * 7 + k) % 3) * 0.04, 0.22, M.paint(cs[(i + k) % 5], 0.6)), -0.3 + k * 0.1, y + 0.13, 0.16)); }
  return g;
}
const hx = c => c == null ? undefined : typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16);
export const LIB = [
  { id: 'sofa23', cat: 'Диваны', name: 'Диван', size: '2,3 м', w: 2.3, d: 0.95, col: 1, make: c => sofa(2.3, c ?? 0x7f8c96) },
  { id: 'sofa18', cat: 'Диваны', name: 'Диван', size: '1,8 м', w: 1.8, d: 0.95, col: 1, make: c => sofa(1.8, c ?? 0x9b8a78) },
  { id: 'sofa28', cat: 'Диваны', name: 'Диван', size: '2,8 м', w: 2.8, d: 0.95, col: 1, make: c => sofa(2.8, c ?? 0x4a4d52) },
  { id: 'arm', cat: 'Диваны', name: 'Кресло', size: '0,8 м', w: 0.85, d: 0.85, ctr: 1, make: () => phModel('modern_arm_chair_01', { center: true, lite: () => at(rbox(0.8, 0.8, 0.8, 0.1, T.velvet(0x8a7560)), 0, 0.4, 0) }) },
  { id: 'pouf', cat: 'Диваны', name: 'Пуф', size: '0,5 м', w: 0.55, d: 0.55, ctr: 1, col: 1, make: c => pouf(c) },
  { id: 'bed18', cat: 'Кровати', name: 'Кровать', size: '1,8 × 2,1 м', w: 1.9, d: 2.25, col: 1, make: c => bed(1.8, c ?? 0x6b6560) },
  { id: 'bed14', cat: 'Кровати', name: 'Кровать', size: '1,4 × 2,1 м', w: 1.5, d: 2.25, col: 1, make: c => bed(1.4, c ?? 0x8b7f73) },
  { id: 'bed09', cat: 'Кровати', name: 'Детская кровать', size: '0,9 × 1,9 м', w: 1.0, d: 2.05, col: 1, make: c => bed(0.9, c ?? 0x7d9bb5) },
  { id: 'nst', cat: 'Кровати', name: 'Тумбочка', size: '0,5 м', w: 0.5, d: 0.5, make: () => nightstand(false) },
  { id: 'ward24', cat: 'Шкафы', name: 'Шкаф-купе', size: '2,4 м', w: 2.4, d: 0.6, col: 1, make: c => wardrobe(2.4, c) },
  { id: 'ward18', cat: 'Шкафы', name: 'Шкаф', size: '1,8 м', w: 1.8, d: 0.6, col: 1, make: c => wardrobe(1.8, c) },
  { id: 'ward12', cat: 'Шкафы', name: 'Шкаф', size: '1,2 м', w: 1.2, d: 0.6, col: 1, make: c => wardrobe(1.2, c) },
  { id: 'cab', cat: 'Шкафы', name: 'Тумба', size: '1,0 м', w: 1.0, d: 0.5, make: () => phModel('modern_wooden_cabinet', { x: 1.0, lite: () => at(box(1.0, 0.8, 0.45, M.wood(0x8b6a48, 0.5)), 0, 0.4, 0.225) }) },
  { id: 'shelf', cat: 'Шкафы', name: 'Стеллаж', size: '0,8 м', w: 0.8, d: 0.35, col: 1, make: c => shelf(c) },
  { id: 'ctab', cat: 'Столы', name: 'Журнальный стол', size: '1,2 м', w: 1.2, d: 0.6, ctr: 1, make: () => phModel('modern_coffee_table_01', { center: true, lite: coffeeTable }) },
  { id: 'rtab', cat: 'Столы', name: 'Круглый столик', size: '0,9 м', w: 0.9, d: 0.9, ctr: 1, make: () => coffeeTable() },
  { id: 'dine', cat: 'Столы', name: 'Стол и 4 стула', size: '1,4 м', w: 1.3, d: 1.6, ctr: 1, make: () => diningSet() },
  { id: 'chair', cat: 'Столы', name: 'Стул', size: '0,5 м', w: 0.5, d: 0.5, ctr: 1, make: () => phModel('dining_chair_02', { center: true, y: 0.9, lite: () => at(box(0.45, 0.9, 0.45, M.wood(0x5a4030)), 0, 0.45, 0) }) },
  { id: 'side', cat: 'Столы', name: 'Столик', size: '0,5 м', w: 0.5, d: 0.5, ctr: 1, make: () => phModel('side_table_01', { y: 0.5, center: true, lite: () => at(rbox(0.5, 0.5, 0.42, 0.015, M.wood(0x8b6a48, 0.5)), 0, 0.25, 0) }) },
  { id: 'desk', cat: 'Столы', name: 'Письменный стол', size: '1,2 м', w: 1.2, d: 0.6, col: 1, make: c => desk(c) },
  { id: 'kit30', cat: 'Кухня', name: 'Кухня', size: '3,0 м', w: 3.0, d: 0.62, col: 1, make: c => kitchen(3.0, 0.8, -0.6, c ?? 0x56705f) },
  { id: 'kit24', cat: 'Кухня', name: 'Кухня', size: '2,4 м', w: 2.4, d: 0.62, col: 1, make: c => kitchen(2.4, 0.6, -0.4, c ?? 0x56705f) },
  { id: 'kit18', cat: 'Кухня', name: 'Кухня', size: '1,8 м', w: 1.8, d: 0.62, col: 1, make: c => kitchen(1.8, 0.45, -0.3, c ?? 0x56705f) },
  { id: 'fridge', cat: 'Кухня', name: 'Холодильник', size: '0,6 м', w: 0.62, d: 0.66, make: () => fridge() },
  { id: 'tv20', cat: 'ТВ', name: 'ТВ-зона', size: '2,0 м', w: 2.0, d: 0.5, make: () => tvWall(2.0) },
  { id: 'tv16', cat: 'ТВ', name: 'ТВ-зона', size: '1,6 м', w: 1.6, d: 0.5, make: () => tvWall(1.6) },
  { id: 'pl14', cat: 'Растения', name: 'Растение', size: '1,4 м', w: 0.55, d: 0.55, ctr: 1, make: () => plant(1.4) },
  { id: 'pl09', cat: 'Растения', name: 'Растение', size: '0,9 м', w: 0.45, d: 0.45, ctr: 1, make: () => plant(0.9) },
  { id: 'pl04', cat: 'Растения', name: 'Цветок в горшке', size: '0,4 м', w: 0.3, d: 0.3, ctr: 1, make: () => phModel('potted_plant_04', { y: 0.4, center: true, lite: () => plantOld(0.5) }) },
  { id: 'vase', cat: 'Декор', name: 'Ваза', size: '0,5 м', w: 0.3, d: 0.3, ctr: 1, make: () => phModel('ceramic_vase_01', { y: 0.5, center: true, lite: () => at(cyl(0.1, 0.12, 0.5, M.paint(0xffffff, 0.2)), 0, 0.25, 0) }) },
  { id: 'rug', cat: 'Декор', name: 'Ковёр', size: '2,4 × 1,7 м', w: 2.4, d: 1.7, ctr: 1, col: 1, make: c => { const r = rug(2.4, 1.7, c != null ? '#' + c.toString(16).padStart(6, '0') : '#c9bba5'); const g = new THREE.Group(); g.add(r); return g; } },
  { id: 'pic', cat: 'Декор', name: 'Картина', size: '0,9 м', w: 0.9, d: 0.05, wall: 1, make: () => { const p = picture(0.9, 0.6, 0); p.position.y = 1.5; return p; } },
];
const P3F_CSS = `.p3f{position:absolute;inset:0;pointer-events:none;font:14px/1.25 system-ui,-apple-system,Roboto,"Segoe UI",sans-serif;color:#1d2430;-webkit-user-select:none;user-select:none}
.p3f *{box-sizing:border-box}
.p3f button{pointer-events:auto;border:0;border-radius:18px;background:rgba(255,255,255,.95);color:#1d2430;padding:8px 12px;font:inherit;font-weight:600;box-shadow:0 1px 4px rgba(0,0,0,.28);white-space:nowrap;cursor:pointer}
.p3f button.on{background:#ffcf4a}
.p3f-b{position:absolute;left:8px;right:8px;bottom:8px;display:flex;gap:6px;flex-wrap:wrap-reverse;justify-content:flex-end}
.p3f-m{position:absolute;right:8px;bottom:52px;background:#fff;border-radius:14px;box-shadow:0 4px 18px rgba(0,0,0,.3);pointer-events:auto;overflow:hidden;min-width:220px}
.p3f-m div{padding:12px 14px;border-bottom:1px solid #eee;cursor:pointer}
.p3f-m div:last-child{border-bottom:0}
.p3f-s{position:absolute;left:8px;right:8px;bottom:8px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center}
.p3f-s .nm{background:rgba(29,36,48,.85);color:#fff;border-radius:18px;padding:8px 12px;font-weight:600;white-space:nowrap}
.p3f-c{flex-basis:100%;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:2px}
.p3f-c i{width:32px;height:32px;border-radius:50%;pointer-events:auto;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer}
.p3f-c i.on{border-color:#ffb400}
.p3f-t{position:absolute;left:50%;transform:translateX(-50%);top:56px;background:rgba(29,36,48,.85);color:#fff;border-radius:12px;padding:8px 12px;width:max-content;max-width:86%;text-align:center;font-size:13px}
.p3f-l{position:absolute;left:0;right:0;bottom:0;height:80%;background:#fff;border-radius:16px 16px 0 0;pointer-events:auto;display:flex;flex-direction:column;box-shadow:0 -4px 18px rgba(0,0,0,.25)}
.p3f-h{display:flex;justify-content:space-between;align-items:center;padding:10px 12px 6px 14px;font-size:16px}
.p3f-h button{box-shadow:none;background:#eef1f5}
.p3f-k{display:flex;gap:6px;overflow-x:auto;padding:2px 12px 8px;flex:none;scrollbar-width:none}
.p3f-k button{flex:none;box-shadow:none;background:#eef1f5;padding:6px 12px;font-weight:500}
.p3f-g{flex:1;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;padding:0 12px 12px;align-content:start}
.p3f-g button{border-radius:12px;padding:6px;display:flex;flex-direction:column;align-items:center;gap:2px;box-shadow:none;background:#f4f2ee;white-space:normal;font-weight:600;font-size:12.5px;text-align:center}
.p3f-g img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;background:#e9e6e0;display:block}
.p3f-g small{font-weight:400;color:#667;font-size:11.5px}
.p3f-p{position:absolute;left:0;right:0;bottom:0;max-height:72%;overflow-y:auto;transform:translateZ(0);overscroll-behavior:contain;background:#fff;border-radius:16px 16px 0 0;pointer-events:auto;box-shadow:0 -4px 18px rgba(0,0,0,.25);padding:8px 12px 10px;display:flex;flex-direction:column;gap:5px}
.p3f-p.land{left:auto;top:8px;bottom:8px;right:8px;width:min(320px,44%);max-height:none;border-radius:16px;box-shadow:0 4px 18px rgba(0,0,0,.3)}
.p3f-p .p3f-h{padding:0 0 2px}
.p3f-p .p3f-h button{background:#ffcf4a}
.p3f-q{font-weight:700;font-size:13px;color:#334}
.p3f-q small{font-weight:400;color:#778;font-size:12px}
.p3f-r{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:3px 2px;flex:none}
.p3f-p.land .p3f-r{flex-wrap:wrap;overflow:visible}
.p3f-r button{flex:none;background:none;box-shadow:none;padding:0;border-radius:0;display:flex;flex-direction:column;align-items:center;gap:3px;font-weight:500;font-size:11px;color:#333;white-space:normal;text-align:center;line-height:1.1}
.p3f-r button.on{font-weight:800;background:none}
.p3f-r .fl{width:58px}
.p3f-r .fl i{display:block;width:54px;height:54px;border-radius:10px;background-size:240%;background-position:center;border:3px solid #fff;box-shadow:0 0 0 1px #ccc}
.p3f-r .fl.on i{box-shadow:0 0 0 3px #f5b800}
.p3f-r .wc{width:40px}
.p3f-r .wc i{display:block;width:32px;height:32px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #bbb}
.p3f-r .wc.on i{box-shadow:0 0 0 3px #f5b800}
.p3f-r .wc.add i{background:conic-gradient(#e57373,#ffd54f,#81c784,#64b5f6,#ba68c8,#e57373)}
.p3f-pal{display:grid;grid-template-columns:repeat(11,1fr);gap:4px;padding:2px;flex:none}
.p3f-pal i{display:block;height:26px;border-radius:7px;pointer-events:auto;box-shadow:0 0 0 1px #ccc;cursor:pointer}
.p3f-r .fs{width:64px;font-size:10.5px}
.p3f-r .fs i{display:block;width:46px;height:46px;border-radius:50%;background-size:300%;background-position:center;border:3px solid #fff;box-shadow:0 0 0 1px #ccc;position:relative;overflow:hidden}
.p3f-r .fs i u{position:absolute;inset:0;mix-blend-mode:multiply}
.p3f-r .fs.on i{box-shadow:0 0 0 3px #f5b800}
.p3f-sw{display:flex;background:#f7f7f5;border-radius:14px;box-shadow:inset 0 0 0 1px #d8d8d4,0 2px 6px rgba(0,0,0,.12);overflow:hidden;flex:none;margin:2px 0 4px}
.p3f-sw button{flex:1;border-radius:0;box-shadow:none;background:#fff;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 4px 7px;border-left:1px solid #dcdcd8;font-weight:700}
.p3f-sw button:first-child{border-left:0}
.p3f-sw button i{width:22px;height:6px;border-radius:3px;box-shadow:0 0 8px 1px currentColor}
.p3f-sw button b{font-size:18px}
.p3f-sw button small{font-size:11.5px;font-weight:600;color:#3a7d44}
.p3f-sw button.off{background:#e4e6ea;color:#7a808a}
.p3f-sw button.off i{background:#a9adb4!important;box-shadow:none}
.p3f-sw button.off small{color:#8a5050}
.p3f-kn{display:flex;gap:6px;flex:none}
.p3f-kn button,.p3f-gr button,.p3f-s .k{box-shadow:none;background:#eef1f5;min-width:38px;padding:7px 0;text-align:center}
.p3f-gr{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 0;flex:none}
.p3f-gr>span:first-child{font-weight:600;font-size:13.5px;display:flex;flex-direction:column}
.p3f-gr small{font-weight:400;color:#778;font-size:11.5px}
.p3f-gr>span:last-child{display:flex;gap:5px}
.p3f-s .k{box-shadow:0 1px 4px rgba(0,0,0,.28);background:#fff}
.p3f-nl{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.p3f-nl b{position:absolute;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;border:2px solid #fff;font:700 13px/20px system-ui,sans-serif;text-align:center;color:#1d2430;box-shadow:0 1px 4px rgba(0,0,0,.5)}
.p3f-nl b.off{opacity:.55}
.p3f .p3f-fx{background:#f4f2ee;box-shadow:none;padding:6px 10px;font-weight:600;font-size:13px;align-self:flex-start}
.p3f-pal i.on{box-shadow:0 0 0 3px #f5b800}
.p3f .p3f-lk{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#f4f2ee;box-shadow:none;border-radius:12px;text-align:left;white-space:normal;padding:8px 12px;margin-top:2px}
.p3f-lk small{display:block;font-weight:400;color:#667;font-size:11.5px}
.p3f-b .p3f-wk{background:#2f6fed;color:#fff}
.p3f-m.wk{right:auto;left:calc(68px + env(safe-area-inset-left));bottom:auto;top:36%}
.v3host.walk{position:fixed!important;inset:0;width:auto!important;height:auto!important;border-radius:0!important;z-index:15}
.p3w{position:absolute;inset:0;pointer-events:none;font:14px/1.25 system-ui,-apple-system,Roboto,"Segoe UI",sans-serif;color:#fff;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;--l:calc(12px + env(safe-area-inset-left));--r:calc(12px + env(safe-area-inset-right));--t:calc(10px + env(safe-area-inset-top));--b:calc(26px + env(safe-area-inset-bottom))}
.p3w *{box-sizing:border-box}
.p3w button{pointer-events:auto;border:0;background:none;color:#fff;font:inherit;font-weight:600;padding:0;cursor:pointer;touch-action:manipulation}
.p3w-t{position:absolute;left:var(--l);top:var(--t);display:flex;gap:8px;align-items:center}
.p3w-t>button{width:42px;height:42px;border-radius:50%;background:rgba(22,28,38,.66);font-size:17px}
.p3w-t>span{display:flex;height:42px;border-radius:21px;background:rgba(22,28,38,.66);padding:3px}
.p3w-t>span button{border-radius:18px;padding:0 13px}
.p3w-t>span button.on{background:#2f6fed}
.p3w-m{position:absolute;right:var(--r);top:var(--t);border-radius:14px;background:rgba(22,28,38,.66);display:block}
.p3w-c{position:absolute;left:var(--l);top:36%;display:flex;flex-direction:column;border-radius:23px;background:rgba(22,28,38,.66);overflow:hidden}
.p3w-c button{width:46px;height:46px;font-size:21px;line-height:46px}
.p3w-j{position:absolute;right:calc(var(--r) + 8px);bottom:var(--b);width:116px;height:116px;border-radius:50%;background:rgba(22,28,38,.38);border:2.5px solid rgba(255,255,255,.85);pointer-events:auto;touch-action:none}
.p3w-j u{position:absolute;left:50%;top:50%;width:0;height:0;margin:-4px 0 0 -5px;border:5px solid transparent;border-top:0;border-bottom:8px solid rgba(255,255,255,.85)}
.p3w-j i{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;background:rgba(255,255,255,.92);box-shadow:0 1px 5px rgba(0,0,0,.35)}
.p3w-j.on i{background:#2f6fed}
.p3w-h{position:absolute;left:var(--l);bottom:var(--b);max-width:calc(100% - 172px);background:rgba(22,28,38,.72);border-radius:14px;padding:9px 13px;font-size:13px;line-height:1.35}
.p3w.pn .p3w-c,.p3w.pn .p3w-j,.p3w.pn .p3w-h{display:none}
.p3w.pn.ld .p3w-m{display:none}
@media (orientation:landscape){.p3w{--b:calc(16px + env(safe-area-inset-bottom))}.p3w-c,.p3f-m.wk{top:calc(62px + env(safe-area-inset-top))}.p3w-h{left:calc(70px + env(safe-area-inset-left))}}`;
export const FCOLORS = [0x7f8c96, 0xc8b8a0, 0x4a4d52, 0x3f6b5a, 0xb5674a, 0x3d5a80, 0xc49a3a, 0xe8e4dc];
// значки библиотеки (для сборки картинок img3d/lib2/*.jpg): каждый предмет в своей клетке одного холста
export async function libThumbs(canvas, ids, cell = 240, cols = 4) {
  Q.tex = true; Q.models = true; Q.hi = true; Q.small = false; PEND.length = 0; // подробная мебель; складки ткани — карта bk (рельеф rg, затенение b)
  const NF = THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', 'texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0; mapN.z = sqrt( max( 1.0 - dot( mapN.xy, mapN.xy ), 0.05 ) );'), folds = o => o.traverse(m => { const b = m.isMesh && m.material.userData && m.material.userData.bk; if (!b) return; const t = b.t.clone(), mt = m.material = m.material.clone(); t.repeat.setScalar(b.s * mt.map.repeat.x); t.needsUpdate = true; mt.normalMap = t; mt.normalScale.set(1, 1); mt.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', NF).replace('#include <aomap_fragment>', 'float bkA = texture2D( normalMap, vNormalMapUv ).b; reflectedLight.indirectDiffuse *= bkA; reflectedLight.directDiffuse *= mix( 1.0, bkA, 0.6 );'); }; });
  const rows = Math.ceil(ids.length / cols), r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); noLoneMips(r.getContext()); r.setPixelRatio(1); r.setSize(cell * cols, cell * rows);
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.setScissorTest(true);
  const pm = new THREE.PMREMGenerator(r), env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  const sc = ids.map(id => { const it = { id: 'x', t: id, x: 0, y: 0, rot: 0 }, s = new THREE.Scene(), o = makeItem(it); s.background = new THREE.Color(0xf4f2ee); s.environment = env; s.environmentIntensity = 0.8; s.add(o); s.add(new THREE.HemisphereLight(0xffffff, 0xb9b0a3, 0.9)); const dl = new THREE.DirectionalLight(0xffffff, 2.0); dl.position.set(2.5, 4, 3.5); s.add(dl); return [s, o]; });
  await Promise.all(PEND); PEND.length = 0;
  sc.forEach(([s, o], i) => { folds(o);
    const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3()), R = Math.max(sz.x, sz.y, sz.z * 0.9) * 1.05 + 0.1;
    const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 60), dir = new THREE.Vector3(0.55, 0.42, 1).normalize(); cam.position.copy(c).addScaledVector(dir, R * 2.15); cam.lookAt(c);
    const x = (i % cols) * cell, y = (rows - 1 - Math.floor(i / cols)) * cell; r.setViewport(x, y, cell, cell); r.setScissor(x, y, cell, cell); r.render(s, cam);
  });
  return { cols, rows };
}
function makeItem(it) {
  const L = LIB.find(x => x.id === it.t); if (!L) return null;
  const g = new THREE.Group(), o = L.make(L.col ? hx(it.color) : undefined); if (!L.ctr) o.position.z += 0.006; g.add(o); // задняя кромка — чуть от стены: точки света на самой стене ловили бы улицу
  g.position.set(it.x, 0, it.y); g.rotation.y = it.rot || 0; g.userData.furn = true; g.userData.furnId = it.id;
  o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return g;
}
function selFrame(L) { // жёлтая рамка на полу вокруг выбранного предмета
  const g = new THREE.Group(), w = L.w + 0.14, d = L.d + 0.14, z0 = L.ctr ? -d / 2 : -0.07, m = new THREE.MeshBasicMaterial({ color: 0xffb400, toneMapped: false }), t = 0.035, y = L.wall ? 1.15 : 0.015;
  [[0, z0, w, t], [0, z0 + d, w, t]].forEach(([x, z, a, b]) => { const e = new THREE.Mesh(new THREE.BoxGeometry(a, 0.012, b), m); e.position.set(x, y, z); g.add(e); });
  [[-w / 2, z0 + d / 2], [w / 2, z0 + d / 2]].forEach(([x, z]) => { const e = new THREE.Mesh(new THREE.BoxGeometry(t, 0.012, d), m); e.position.set(x, y, z); g.add(e); });
  g.userData.ptHide = true; g.name = 'selFrame'; return g;
}
function phModel(id, o = {}) { // готовая модель Poly Haven: перед — +z, задняя грань у z=0 (или по центру)
  if (!Q.models) return o.lite ? o.lite() : new THREE.Group();
  const g = new THREE.Group();
  if (!MCACHE.has(id)) MCACHE.set(id, GL.loadAsync(`models3d/ph/${id}/${id}_l.gltf`).then(gl => gl.scene));
  PEND.push(MCACHE.get(id).then(src => {
    const m = src.clone(true); if (o.rotY) m.rotation.y = o.rotY; m.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m), sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const k = o.x ? o.x / sz.x : o.y ? o.y / sz.y : o.z ? o.z / sz.z : (o.k || 1);
    const w = new THREE.Group(); w.add(m); m.position.set(-c.x, -b.min.y, o.center ? -c.z : -b.min.z); w.scale.setScalar(k);
    m.traverse(x => { if (x.isMesh) { x.castShadow = x.receiveShadow = true; if (x.material) { x.material.envMapIntensity = 1; if (x.material.map) x.material.map.anisotropy = 8; if (Q.small || Q.fold) ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'].forEach(k => shrink(x.material[k], 512)); } } });
    g.add(w);
  }).catch(e => console.warn('model', id, e)));
  return g;
}
// свои подробные модели (models3d/my): ткань посчитана симуляцией. <id>.bin — сетки по «слотам» материалов, <id>.webp — складки и швы (рельеф rg, затенение b); ld — во сколько раз реже точки света (сетка ткани и так частая)
const SOFT = new Map();
function softLoad(id) {
  if (!SOFT.has(id)) SOFT.set(id, new Promise((ok, no) => new THREE.FileLoader().setResponseType('arraybuffer').load(`models3d/my/${id}.bin`, ok, undefined, no)).then(buf => {
    const hl = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), b0 = 4 + hl;
    return { k: H.k || 1, parts: H.p.map(p => {
      let o = b0 + p.o; const n = p.nv, q = new Uint16Array(buf, o, n * 4), nn = new Int8Array(buf, o + n * 8, n * 4), uu = new Uint16Array(buf, o + n * 12, n * 2), I = n > 65535 ? new Uint32Array(buf.slice(o + n * 16, o + n * 16 + p.ni * 4)) : new Uint16Array(buf, o + n * 16, p.ni);
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), k = H.k || 1; for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) { P[i * 3 + c] = H.lo[c] + q[i * 4 + c] / 65535 * H.sz[c]; N[i * 3 + c] = nn[i * 4 + c] / 127; } U[i * 2] = (p.u[0] + uu[i * 2] / 65535 * p.u[2]) * k; U[i * 2 + 1] = (p.u[1] + uu[i * 2 + 1] / 65535 * p.u[3]) * k; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); return [p.m, g];
    }) };
  }));
  return SOFT.get(id);
}
function plainTex(url) { const n = Q.fold, k = 'my|' + url + (n ? '|' + n : ''); if (TCACHE.has(k)) return TCACHE.get(k); let res; PEND.push(new Promise(r => res = r)); const t = TL.load(url, x => { if (n) shrink(x, n); res(); }, undefined, () => res()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; TCACHE.set(k, t); return t; }
// mats: слот → материал ткани (получает складки) или обычный; bk: false — без карты складок
function soft(id, mats, o = {}) {
  const g = new THREE.Group(), t = o.bk === false ? null : plainTex(`models3d/my/${o.tex || id}.webp`);
  PEND.push(softLoad(id).then(S => S.parts.forEach(([slot, geo]) => { let mt = mats[slot] || mats['*']; if (!mt) return; if (t && mt.map && !(mt.userData.bk && mt.userData.bk.t === t)) { mt = mt.clone(); mt.userData = { ...mt.userData, bk: { t, s: 1 / (mt.map.repeat.x * S.k), sh: o.sheen ?? 0.6, ao: o.ao ?? 1 } }; } const m = new THREE.Mesh(geo, mt); m.castShadow = m.receiveShadow = true; m.userData.ld = o.ld || 1.6; g.add(m); })).catch(e => { console.warn('model', id, e); SOFT.delete(id); if (o.old) g.add(o.old()); }));
  return g;
}
const plain = f => { const h = Q.hi; Q.hi = false; try { return f(); } finally { Q.hi = h; } }; // файл модели не скачался — прежняя простая мебель
function artTex(seed) { // картина: мягкие пятна цвета
  return canvasTex(512, 640, (g, W, Hh) => { g.fillStyle = '#efe9df'; g.fillRect(0, 0, W, Hh); const cs = seed ? ['#c7a27c', '#8a9a8c', '#d9c3a5', '#5f6f7a'] : ['#b8855a', '#3f5566', '#d8b98f', '#9aa79a']; for (let i = 0; i < 7; i++) { g.fillStyle = cs[i % 4]; g.globalAlpha = 0.75; g.beginPath(); g.ellipse(80 + rnd() * 350, 80 + rnd() * 480, 60 + rnd() * 130, 40 + rnd() * 110, rnd() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; g.strokeStyle = '#2b2b2b'; g.lineWidth = 5; g.beginPath(); g.moveTo(60, 500); g.bezierCurveTo(200, 300, 300, 520, 450, 180); g.stroke(); });
}
function picture(w, h, seed) { if (Q.hi) return pictureHi(w, h, seed); const g = new THREE.Group(); g.add(at(box(w + 0.06, h + 0.06, 0.03, M.paint(0x1d1d1d, 0.4)), 0, 0, 0.015)); const c = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: artTex(seed), roughness: 0.9 })); c.position.z = 0.031; c.receiveShadow = true; g.add(c); return g; }
const M = {
  fabric: c => T.velvet(c),
  wood: (c, r = 0.55) => new THREE.MeshStandardMaterial({ color: c, roughness: r }),
  paint: (c, r = 0.35) => new THREE.MeshStandardMaterial({ color: c, roughness: r }),
  metal: (c, r = 0.3) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.9 }),
};

// ================== подробные детали («Максимум» и «Хорошо»): фаски, багет, фурнитура ==================
const tubeAt = (pts, r, mat, seg = 12, n = 40) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal'), n, r, seg, false), mat); m.castShadow = m.receiveShadow = true; return m; };
const lathe = (pts, mat, seg = 40) => { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; };
const rectP = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const small = (g, k = 0.5) => { g.traverse(m => { if (m.isMesh) m.userData.cq = k; }); g.userData.cq = k; return g; };
// дверь: полотно в коробке, багет, наличник с профилем, петли, ручка на розетке, личинка замка
function doorHi() {
  const g = new THREE.Group(), w = M.paint(0xf1eee8, 0.38), br = M.metal(0x8d8f92, 0.32), dk = M.paint(0x15130f, 0.9);
  g.add(at(box(0.806, 2.006, 0.004, dk), 0, 1.003, 0.002)); g.add(at(rbox(0.794, 1.988, 0.012, 0.003, w), 0, 1.0, 0.008));
  g.add(sweep([[-0.4, 0], [-0.4, 2.003], [0.4, 2.003], [0.4, 0]], false, [[0, 0.002], [0, 0.017], [0.003, 0.0205], [0.011, 0.0215], [0.0165, 0.0185], [0.022, 0.0175], [0.05, 0.0185], [0.056, 0.0225], [0.064, 0.0225], [0.069, 0.019], [0.07, 0.015], [0.07, 0]], w));
  const bag = [[0, 0.013], [0.0025, 0.0185], [0.009, 0.0215], [0.0155, 0.0195], [0.0185, 0.0165], [0.0255, 0.0155], [0.03, 0.013]];
  [[0.98, 1.86], [0.14, 0.86]].forEach(([y0, y1]) => { g.add(sweep(rectP(-0.29, y0, 0.29, y1), true, bag, w)); g.add(sweep(rectP(-0.225, y0 + 0.065, 0.225, y1 - 0.065), true, [[0, 0.013], [0.002, 0.016], [0.006, 0.0165], [0.01, 0.013]], w)); });
  [0.25, 1.0, 1.75].forEach(y => { const c = cyl(0.0065, 0.0065, 0.1, br, 12); g.add(at(c, -0.399, y, 0.0165)); [-0.053, 0.053].forEach(d => g.add(at(cyl(0.0045, 0.0065, 0.006, br, 12), -0.399, y + d, 0.0165))); });
  const h = new THREE.Group(), disc = (r, l) => { const c = lathe([[0, l], [r - 0.003, l], [r, l - 0.003], [r, 0]], br, 28); c.rotation.x = Math.PI / 2; return c; };
  h.add(disc(0.026, 0.009)); h.add(tubeAt([[0, 0, 0.005], [0, 0, 0.034], [-0.004, 0, 0.046], [-0.018, 0, 0.052], [-0.075, 0.001, 0.053], [-0.128, 0, 0.049]], 0.0088, br, 14, 36)); const e = new THREE.Mesh(new THREE.SphereGeometry(0.0088, 14, 8), br); e.position.set(-0.128, 0, 0.049); h.add(e); const k = disc(0.022, 0.007); k.position.y = -0.085; h.add(k); h.add(at(box(0.008, 0.02, 0.002, M.metal(0x4a4b4d, 0.4)), 0, -0.085, 0.008)); g.add(at(small(h), 0.345, 1.0, 0.014));
  return g;
}
// ---------- батарея под окном: алюминиевые секции, трубы, вентиль
function radiator(n) {
  const g = new THREE.Group(), w = M.paint(0xf6f5f2, 0.28), p = 0.08, h = 0.56, gm = M.paint(0xdedcd6, 0.5), cr = M.metal(0xb9bcc0, 0.28);
  const tq = Math.max(0.14, Q.tess), fr = gridBox(0.0745, h, 0.012, 0.0055, tq), sd = gridBox(0.008, h - 0.05, 0.05, 0, tq), tp = gridBox(0.0745, 0.012, 0.03, 0.0055, tq);
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * p; [[fr, w, 0, 0.076], [sd, gm, 0, 0.045], [tp, w, h / 2 - 0.012, 0.046], [tp, w, -h / 2 + 0.03, 0.046]].forEach(([geo, m, y, z]) => { const q = new THREE.Mesh(geo, m); q.castShadow = q.receiveShadow = true; g.add(at(q, x, 0.12 + h / 2 + y, z)); }); [-0.021, 0.021].forEach(d => { const q = new THREE.Mesh(sd, gm); g.add(at(q, x + d, 0.12 + h / 2, 0.04)); }); }
  [0.045, h - 0.045].forEach(y => { const c = cyl(0.017, 0.017, n * p + 0.02, gm, 14); c.rotation.z = Math.PI / 2; g.add(at(c, 0, 0.12 + y, 0.044)); });
  const xe = n * p / 2; [0.045, h - 0.045].forEach((y, i) => { const v = cyl(0.013, 0.013, 0.05, cr, 14); v.rotation.z = Math.PI / 2; g.add(at(v, xe + 0.03, 0.12 + y, 0.044)); const t = i ? cyl(0.018, 0.016, 0.05, w, 16) : cyl(0.012, 0.012, 0.03, cr, 14); t.rotation.z = -Math.PI / 2; g.add(at(t, xe + 0.085, 0.12 + y, 0.044)); });
  g.add(tubeAt([[xe + 0.05, 0.12 + h - 0.045, 0.044], [xe + 0.05, 0.12 + h - 0.12, 0.044], [xe + 0.05, 0.2, 0.04], [xe + 0.05, 0.0, 0.04]], 0.0095, w, 10, 20)); g.add(tubeAt([[xe + 0.035, 0.12 + 0.045, 0.044], [xe + 0.028, 0.1, 0.05], [xe + 0.022, 0.0, 0.052]], 0.0095, w, 10, 10));
  return g;
}
// ---------- розетки и выключатель у двери
function socket(n = 1, sw = false) {
  const g = new THREE.Group(), w = M.paint(0xf7f6f3, 0.3), s = 0.071, dk = M.paint(0x2a2a2a, 0.6), W = s * n + 0.011;
  g.add(sweep(rectP(-W / 2, -0.041, W / 2, 0.041), true, [[0, 0], [0.0004, 0.005], [0.003, 0.0085], [0.012, 0.0095]], w)); g.add(at(box(W - 0.02, 0.066, 0.002, w), 0, 0, 0.0078));
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * s;
    if (sw) { const k = sw > 1 ? [-0.0145, 0.0145] : [0]; k.forEach(d => { const b = rbox(sw > 1 ? 0.0275 : 0.056, 0.056, 0.006, 0.0015, w); b.rotation.x = 0.05; g.add(at(b, x + d, 0, 0.0105)); }); }
    else { const c = lathe([[0.0255, 0.0095], [0.0245, 0.0115], [0.0225, 0.0115], [0.0205, 0.009], [0.0195, 0.001], [0, 0.001]], w, 28); c.rotation.x = Math.PI / 2; g.add(at(c, x, 0, 0)); [-0.0095, 0.0095].forEach(d => { const o = new THREE.Mesh(new THREE.CircleGeometry(0.0026, 12), dk); g.add(at(o, x + d, 0, 0.0095)); }); const pl = rbox(0.039, 0.039, 0.004, 0.0015, w); g.add(at(pl, x, 0, 0.0072)); }
  }
  return small(g, 0.4);
}
// ---------- рама картины: багет, паспарту, полотно
function pictureHi(w, h, seed) {
  const g = new THREE.Group(), b = seed ? M.wood(0x8a6a48, 0.45) : M.paint(0x1b1a19, 0.38), a = w / 2 + 0.03, c = h / 2 + 0.03, mt = Math.min(w, h) * 0.13;
  g.add(sweep(rectP(-a, -c, a, c), true, [[0, 0], [0, 0.022], [0.002, 0.026], [0.007, 0.028], [0.014, 0.027], [0.019, 0.022], [0.024, 0.021], [0.028, 0.014], [0.03, 0.009]], b));
  g.add(at(box(w, h, 0.002, M.paint(0xf4f1ea, 0.95)), 0, 0, 0.008)); g.add(sweep(rectP(-w / 2 + mt, -h / 2 + mt, w / 2 - mt, h / 2 - mt), true, [[-0.004, 0.0095], [0, 0.0105], [0.003, 0.0085]], M.paint(0xe4dfd4, 0.9)));
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * mt, h - 2 * mt), new THREE.MeshStandardMaterial({ map: artTex(seed), roughness: 0.85 })); p.position.z = 0.0096; p.receiveShadow = true; g.add(p); return g;
}
// ---------- окно: рама и створки с профилем, уплотнитель, ручка, подоконник со скруглённым краем
function winLeaf(w, h, white, dark, handle, z = 0) {
  const g = new THREE.Group(); g.add(sweep(rectP(-w / 2, 0, w / 2, h), true, [[0, 0.02], [0, 0.034], [0.003, 0.038], [0.044, 0.038], [0.05, 0.034], [0.056, 0.026], [0.06, 0.022], [0.06, -0.004]], white)); g.add(sweep(rectP(-w / 2, 0, w / 2, h), true, [[0.0595, 0.0215], [0.0645, 0.0205], [0.0645, -0.002]], dark));
  if (handle) { const hd = new THREE.Group(); hd.add(at(rbox(0.026, 0.065, 0.01, 0.004, white), 0, 0, 0.005)); hd.add(tubeAt([[0, 0, 0.008], [0, 0, 0.03], [0, -0.012, 0.04], [0, -0.06, 0.042], [0, -0.115, 0.038]], 0.0075, white, 10, 24)); g.add(at(small(hd, 0.6), handle * (w / 2 - 0.028), h * 0.45, 0.038)); }
  g.position.z = z; return g;
}
function windowFrameHi(g, wd, ht, depth) {
  const white = M.paint(0xf8f8f6, 0.26), dark = M.paint(0x2b2c2e, 0.7), fz = -0.12, t = 0.045, n = wd < 0.85 ? 1 : wd < 2.1 ? 2 : 3, sw = (wd - 2 * t + 0.02 + (n - 1) * -0.03) / n;
  g.add(at(sweep(rectP(-wd / 2, 0, wd / 2, ht), true, [[0, 0.03], [0.05, 0.03], [0.054, 0.026], [0.054, -0.02]], white), 0, 0, fz));
  for (let i = 0; i < n; i++) { const x = -wd / 2 + t - 0.01 + sw / 2 + i * (sw + 0.03); if (i) g.add(at(box(0.05, ht - 2 * t, 0.03, white), x - sw / 2 - 0.015, ht / 2, fz + 0.012)); g.add(at(winLeaf(sw, ht - 2 * t + 0.02, white, dark, n === 1 ? 1 : i === n - 1 ? -1 : i ? 0 : 1), x, t - 0.01, fz)); }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(wd - 0.1, ht - 0.1), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0, depthWrite: false })); glass.position.set(0, ht / 2, fz); glass.userData.ptHide = true; g.add(glass);
  const sill = rbox(wd + 0.18, 0.024, depth + 0.07, 0.0115, M.paint(0xfafaf8, 0.18)); g.add(at(sill, 0, -0.012, -depth / 2 + 0.038)); [-1, 1].forEach(s => g.add(at(rbox(0.012, 0.03, 0.075, 0.005, white), s * (wd / 2 + 0.09), -0.013, 0.034)));
}
// ---------- телевизор, саундбар, вещи на тумбе
function tvHi(g, len, topY) {
  const tv = new THREE.Group(), bz = M.paint(0x0d0d0e, 0.35), W = Math.min(1.45, len * 0.76), Ht = W * 0.572; tv.add(at(rbox(W, Ht, 0.022, 0.006, bz), 0, 0, 0)); tv.add(at(rbox(W * 0.6, Ht * 0.5, 0.03, 0.01, bz), 0, -0.05, -0.02)); tv.add(sweep(rectP(-W / 2, -Ht / 2, W / 2, Ht / 2), true, [[0, 0.009], [0.0015, 0.0135], [0.006, 0.0135], [0.0075, 0.0115]], M.metal(0x3a3b3d, 0.3)));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.014, Ht - 0.014), new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.1, metalness: 0.2 })); scr.position.z = 0.0118; tv.add(scr); g.add(at(tv, 0, 1.3, 0.045));
  g.add(at(rbox(Math.min(0.9, len * 0.5), 0.058, 0.085, 0.02, M.paint(0x17181a, 0.75)), 0, topY + 0.031, 0.27)); const rc = rbox(0.045, 0.014, 0.16, 0.006, M.paint(0x1b1b1d, 0.5)); rc.rotation.y = 0.5; g.add(at(small(rc), len * 0.27, topY + 0.008, 0.36));
}
// ---------- ковёр: ворс, подвёрнутый край, бахрома по коротким сторонам
function rugHi(w, d, col) {
  const g = new THREE.Group(), m = pbr('kovyor', 0.5, { gray: true, color: col, ns: 1.3 }); g.add(at(rbox(w, 0.016, d, 0.0075, m), 0, 0.0082, 0));
  const P = [], N = [], I = [], n = Math.round(d / 0.013); for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const z = -d / 2 + (i + 0.5) * d / n, a = (rnd() - 0.5) * 0.5, l = 0.05 + rnd() * 0.02, b = P.length / 3; for (let k = 0; k <= 2; k++) { const t = k / 2, x = s * (w / 2 - 0.004 + l * t), y = 0.010 * (1 - t) ** 1.5 + 0.0022, q = 0.0042 * (1 - t * 0.45), zz = z + a * l * t * t; P.push(x, y, zz - q, x, y + 0.001, zz + q); N.push(0, 1, 0, 0, 1, 0); if (k) { const c = b + k * 2; if (s > 0) I.push(c - 2, c - 1, c, c, c - 1, c + 1); else I.push(c - 2, c, c - 1, c, c + 1, c - 1); } } }
  const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); q.setIndex(I); const f = new THREE.Mesh(q, M.paint(0xe9e2d4, 0.95)); f.userData.cq = 1.5; f.userData.noOcc = true; g.add(f); g.traverse(x => { if (x.isMesh) { x.castShadow = false; x.receiveShadow = true; } }); return g;
}
// ---------- наборы вещей (Poly Haven, CC0): свой атлас цвета и рельефа
function thing(id, o = {}) {
  const t = plainTex(`models3d/my/${id}_c.webp`), mk = r => { const m = new THREE.MeshStandardMaterial({ map: t, roughness: r }); m.userData = {}; return m; }; t.colorSpace = THREE.SRGBColorSpace;
  const g = soft(id, { a: mk(o.rough ?? 0.75), b: mk(0.16) }, { sheen: 0 }); return small(g, o.cq || 0.6);
}
// ---------- шторы и тюль: складки посчитаны симуляцией ткани; ширина и высота подгоняются, широкие — из нескольких полотен
function drapeHi(id, base, w, h, mat, seed = 0) {
  const g = new THREE.Group(), n = Math.max(1, Math.round(w / base - 0.2)), pw = w / n; for (let i = 0; i < n; i++) { const k = (i + seed) % 2, p = soft(id, id === 'sht' ? { [k ? 'b' : 'a']: mat } : { a: mat }, { bk: id === 'sht', sheen: 0.1, ao: 0.4, ld: 3 }); p.scale.set(pw / base * 1.02, h / 2.6, id === 'sht' ? 1 : 0.85); if (id !== 'sht' && k) p.rotation.y = Math.PI; p.position.x = -w / 2 + pw * (i + 0.5); g.add(p); }
  const s = id === 'sht'; PEND.push(softLoad(id).catch(() => { SOFT.delete(id); g.clear(); const m = new THREE.Mesh(drape(w, h, s ? 0.045 : 0.02, s ? 18 : 30, seed), mat); m.castShadow = m.receiveShadow = true; g.add(at(m, 0, h / 2, 0)); })); return g;
}
// ---------- кухня: фасады с рамкой, духовка, кран-гусак, мойка чашей, розетки, вещи на столешнице
function kitchenHi(len, sink, hob, col) {
  const g = new THREE.Group(), front = M.paint(col, 0.42), top = pbr('marble_01', 1.6, { rough: 0.45, ns: 0.3 }), body = M.paint(0xf2f0ec, 0.4), hd = M.metal(0x2a2a2a, 0.3), st = M.metal(0xb8bcc0, 0.24), upc = M.paint(0xeeebe5, 0.32), gl = M.paint(0x0a0a0b, 0.07);
  top.map = whiteTex(); top.map.repeat.set(1 / 1.6, 1 / 1.6); top.color.set(0xeeebe4); // светлый камень: рисунок даёт только рельеф
  g.add(at(box(len, 0.1, 0.52, M.paint(0x222222, 0.8)), 0, 0.05, 0.26)); const n = Math.round(len / 0.6), cw = len / n;
  const door = (w, h, m, frame) => { const d = new THREE.Group(); d.add(at(rbox(w, h, 0.02, 0.0025, m), 0, 0, 0)); if (frame) d.add(sweep(rectP(-w / 2 + 0.055, -h / 2 + 0.055, w / 2 - 0.055, h / 2 - 0.055), true, [[0, 0.0098], [0.0015, 0.012], [0.006, 0.0125], [0.012, 0.0108], [0.015, 0.0098]], m)); return d; };
  const bar = l => { const b = new THREE.Group(), c = cyl(0.0055, 0.0055, l, hd, 12); c.rotation.z = Math.PI / 2; b.add(at(c, 0, 0, 0.028)); [-1, 1].forEach(s => { const k = cyl(0.0045, 0.0045, 0.028, hd, 10); k.rotation.x = Math.PI / 2; b.add(at(k, s * (l / 2 - 0.025), 0, 0.014)); }); return small(b); };
  for (let i = 0; i < n; i++) { const x = -len / 2 + cw * (i + .5);
    if (Math.abs(x - hob) < cw * 0.5) { // духовой шкаф под плитой
      g.add(at(rbox(cw - 0.006, 0.61, 0.022, 0.004, gl), x, 0.42, 0.59)); g.add(at(rbox(cw - 0.006, 0.115, 0.022, 0.004, st), x, 0.787, 0.59)); const b = bar(cw - 0.12); g.add(at(b, x, 0.665, 0.602)); [-0.19, -0.06, 0.06, 0.19].forEach(d => { const k = lathe([[0, 0.02], [0.014, 0.02], [0.0165, 0.017], [0.0175, 0]], hd, 20); k.rotation.x = Math.PI / 2; g.add(at(small(k), x + d, 0.787, 0.601)); });
    } else if (i % 3 === 1) { [[0.17, 0.725], [0.27, 0.50], [0.29, 0.2175]].forEach(([h, y]) => { g.add(at(door(cw - 0.006, h - 0.005, front), x, y + 0.03, 0.59)); g.add(at(bar(0.19), x, y + 0.03 + h / 2 - 0.045, 0.6)); }); }
    else { g.add(at(door(cw - 0.006, 0.735, front, true), x, 0.4725, 0.59)); g.add(at(bar(0.19), x, 0.8, 0.602)); } }
  g.add(at(box(len, 0.74, 0.575, body), 0, 0.47, 0.2895));
  const cut = 0.23; // столешница с вырезом под мойку
  const T0 = (x0, x1, z0, z1) => { if (x1 - x0 > 0.01) g.add(at(box(x1 - x0, 0.04, z1 - z0, top), (x0 + x1) / 2, 0.86, (z0 + z1) / 2)); }; T0(-len / 2 - 0.01, sink - cut, 0, 0.62); T0(sink + cut, len / 2 + 0.01, 0, 0.62); T0(sink - cut, sink + cut, 0, 0.12); T0(sink - cut, sink + cut, 0.52, 0.62);
  g.add(at(box(2 * cut - 0.004, 0.006, 0.4, st), sink, 0.71, 0.32)); [[-cut + 0.003, 0], [cut - 0.003, 0]].forEach(([x]) => g.add(at(box(0.006, 0.168, 0.4, st), sink + x, 0.795, 0.32))); [0.123, 0.517].forEach(z => g.add(at(box(2 * cut, 0.168, 0.006, st), sink, 0.795, z))); const rim = sweep(rectP(-cut - 0.012, -0.212, cut + 0.012, 0.212), true, [[0, 0], [0.002, 0.0025], [0.012, 0.003], [0.016, 0]], st); rim.rotation.x = -Math.PI / 2; g.add(at(rim, sink, 0.8805, 0.32)); const dr = lathe([[0, 0.002], [0.026, 0.002], [0.03, 0]], M.metal(0x8a8d90, 0.3), 24); g.add(at(small(dr), sink, 0.713, 0.32));
  const tap = new THREE.Group(), ch = M.metal(0xd4d6d8, 0.12); tap.add(lathe([[0.026, 0], [0.026, 0.006], [0.018, 0.012], [0.0155, 0.02], [0.0155, 0.1], [0.011, 0.11], [0, 0.11]], ch, 24)); tap.add(tubeAt([[0, 0.1, 0], [0, 0.24, 0], [0, 0.31, 0.02], [0, 0.345, 0.075], [0, 0.325, 0.135], [0, 0.27, 0.155], [0, 0.235, 0.157]], 0.0098, ch, 14, 48)); tap.add(tubeAt([[0.012, 0.07, 0], [0.035, 0.074, 0], [0.075, 0.1, 0]], 0.0052, ch, 10, 12)); g.add(at(small(tap), sink, 0.88, 0.085));
  g.add(at(rbox(0.58, 0.008, 0.5, 0.003, gl), hob, 0.884, 0.31)); [[-0.14, 0.2, 0.082], [0.14, 0.2, 0.067], [-0.14, 0.43, 0.067], [0.14, 0.43, 0.095]].forEach(([x, z, R]) => { [R, R * 0.62].forEach(q => { const r = new THREE.Mesh(new THREE.RingGeometry(q - 0.0022, q, 48), M.paint(0x6b6d70, 0.4)); r.rotation.x = -Math.PI / 2; r.receiveShadow = true; g.add(at(r, hob + x, 0.8885, z)); }); });
  g.add(at(box(len, 0.62, 0.01, pbr('long_white_tiles', 0.6, { rough: 0.6 })), 0, 1.19, 0.005));
  for (let i = 0; i < n; i++) { const x = -len / 2 + cw * (i + .5); if (Math.abs(x - hob) < cw * 0.6) continue; g.add(at(box(cw - 0.002, 0.72, 0.32, body), x, 1.86, 0.16)); g.add(at(door(cw - 0.005, 0.718, upc, true), x, 1.86, 0.332)); g.add(at(bar(0.13), x, 1.86 - 0.32, 0.342)); }
  g.add(at(rbox(0.6, 0.05, 0.46, 0.006, M.metal(0xa9adb1, 0.28)), hob, 1.535, 0.235)); g.add(at(box(0.52, 0.006, 0.36, M.metal(0x55585b, 0.5)), hob, 1.508, 0.235)); g.add(at(rbox(0.24, 0.95, 0.22, 0.004, M.metal(0xa9adb1, 0.28)), hob, 2.03, 0.12)); g.add(at(box(0.24, 0.004, 0.24, hd), hob, 1.561, 0.135));
  const room = (x, w) => Math.abs(x - sink) > cut + w && Math.abs(x - hob) > 0.29 + w && Math.abs(x) < len / 2 - w - 0.05, spot = [-len / 2 + 0.36, len / 2 - 0.36, (sink + hob) / 2, -len / 2 + 0.95, len / 2 - 0.95].find(x => room(x, 0.2)); if (spot !== undefined) g.add(at(thing('kuhnya'), spot, 0.88, 0.2));
  [[sink > 0 ? sink + 0.42 : sink - 0.42], [hob > 0 ? hob + 0.46 : hob - 0.46]].forEach(([x]) => { if (Math.abs(x) < len / 2 - 0.1) g.add(at(socket(2), x, 1.06, 0.0105)); });
  return g;
}
// ---------- шкаф: распашные двери с зазорами, цоколь, карниз, ручки-скобы
function wardrobeHi(len, col) {
  const g = new THREE.Group(), w = col != null ? M.paint(col, 0.42) : T.whiteOak(), n = Math.max(2, Math.round(len / 0.5)), dw = len / n, dk = M.paint(0x1c1a18, 0.9), hd = M.metal(0x2a2a2a, 0.3), Ht = 2.4;
  g.add(at(box(len, Ht - 0.08, 0.575, w), 0, 0.08 + (Ht - 0.08) / 2, 0.2875)); g.add(at(box(len - 0.03, 0.08, 0.54, dk), 0, 0.04, 0.27)); g.add(at(box(len - 0.012, Ht - 0.1, 0.004, dk), 0, 0.08 + (Ht - 0.08) / 2, 0.577));
  for (let i = 0; i < n; i++) { const x = -len / 2 + dw * (i + .5); g.add(at(rbox(dw - 0.004, Ht - 0.09, 0.02, 0.0025, w), x, 0.084 + (Ht - 0.09) / 2, 0.59)); const s = i % 2 ? -1 : 1; const h = new THREE.Group(); h.add(at(rbox(0.01, 0.42, 0.008, 0.0035, hd), 0, 0, 0.03)); [-0.18, 0.18].forEach(y => h.add(at(box(0.008, 0.012, 0.026, hd), 0, y, 0.014))); if (n % 2 && i === n - 1) g.add(at(small(h), x - (dw / 2 - 0.045), 1.08, 0.6)); else g.add(at(small(h), x + s * (dw / 2 - 0.045), 1.08, 0.6)); }
  return g;
}

// мебель: начало координат — у стены по центру, +z — в комнату
const near = (v, L) => L.reduce((a, b) => Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a);
function sofa(len = 2.3, col = 0x7f8c96) {
  if (Q.hi) { const [l, id] = near(len, [[1.8, 's18'], [2.3, 's23'], [2.8, 's28']]), c = new THREE.Color(col), f = T.linen(col), g = soft(id, { tkan: f, tkan2: f, kant: T.linen(c.clone().multiplyScalar(0.8).getHex()), pod1: T.velvet(0xc99a5b), pod1k: T.velvet(0xb5884c), pod2: T.linen(0xe7e1d6), pod2k: T.linen(0xd8d0c2), nozhki: M.metal(0x241d18, 0.4) }, { old: () => plain(() => sofa(l, col)) }); g.scale.x = len / l; return g; }
  const g = new THREE.Group(), f = T.velvet(col), f2 = T.velvet(new THREE.Color(col).offsetHSL(0, 0, 0.05).getHex()), d = 0.95;
  g.add(at(rbox(len, 0.22, d, 0.05, f), 0, 0.2, d / 2));
  g.add(at(rbox(0.2, 0.62, d, 0.07, f), -len / 2 + 0.1, 0.31, d / 2)); g.add(at(rbox(0.2, 0.62, d, 0.07, f), len / 2 - 0.1, 0.31, d / 2));
  g.add(at(rbox(len - 0.4, 0.5, 0.22, 0.08, f), 0, 0.55, 0.14));
  const n = 3, cw = (len - 0.4) / n; for (let i = 0; i < n; i++) { g.add(at(rbox(cw - 0.012, 0.16, d - 0.25, 0.05, f2, 0.022), -len / 2 + 0.2 + cw * (i + .5), 0.38, 0.25 + (d - 0.25) / 2)); const b = rbox(cw - 0.03, 0.44, 0.15, 0.07, f2, 0.03); b.rotation.x = -0.22; g.add(at(b, -len / 2 + 0.2 + cw * (i + .5), 0.66, 0.33)); }
  const p1 = pillow(0.48, 0.48, 0.17, T.velvet(0xc99a5b)); p1.rotation.set(-0.2, 0, 0.25); g.add(at(p1, -len / 2 + 0.45, 0.66, 0.5));
  const p2 = pillow(0.45, 0.45, 0.16, T.linen(0xe7e1d6), 2); p2.rotation.set(-0.2, 0, -0.2); g.add(at(p2, len / 2 - 0.45, 0.66, 0.5));
  [-1, 1].forEach(s => [0.12, d - 0.12].forEach(z => g.add(at(cyl(0.02, 0.015, 0.09, M.metal(0x222222)), s * (len / 2 - 0.12), 0.045, z))));
  return g;
}
function coffeeTable() { const g = new THREE.Group(); g.add(at(cyl(0.45, 0.45, 0.04, M.wood(0x6b4a2e, 0.4), 48), 0, 0.42, 0)); g.add(at(cyl(0.05, 0.12, 0.4, M.metal(0x1a1a1a)), 0, 0.2, 0)); const book = box(0.28, 0.05, 0.2, M.paint(0x34536e)); book.rotation.y = 0.3; g.add(at(book, 0.1, 0.465, -0.05)); const vase = cyl(0.05, 0.07, 0.22, M.paint(0xe9e4da, 0.2)); g.add(at(vase, -0.18, 0.55, 0.08)); return g; }
function tvWall(len = 2.0) {
  const g = new THREE.Group(); g.add(phModel('modern_wooden_cabinet', { x: len, lite: () => { const c = new THREE.Group(); c.add(at(rbox(len, 0.5, 0.45, 0.01, M.wood(0x6e4a30, 0.45)), 0, 0.35, 0.225)); return c; } }));
  const vase = phModel('ceramic_vase_01', { y: 0.32, center: true, lite: () => at(cyl(0.06, 0.08, 0.3, M.paint(0xffffff, 0.2)), 0, 0.15, 0) }); g.add(at(vase, len / 2 - 0.25, 0.68 * len / 2.44, 0.25)); if (Q.models) { const pl = phModel('potted_plant_04', { y: 0.3, center: true }); g.add(at(pl, -len / 2 + 0.25, 0.68 * len / 2.44, 0.25)); }
  if (Q.hi) { const y = 0.68 * len / 2.44; tvHi(g, len, y); if (len > 1.4) g.add(at(thing('knigi'), -len / 2 + 0.62, y, 0.2)); return g; }
  const tv = new THREE.Group(); tv.add(at(box(1.45, 0.83, 0.03, M.paint(0x101010, 0.25)), 0, 0, 0));
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.41, 0.79), new THREE.MeshStandardMaterial({ color: 0x050608, roughness: 0.08, metalness: 0.2 })); scr.position.z = 0.016; tv.add(scr);
  g.add(at(tv, 0, 1.3, 0.03));
  return g;
}
function plant(h = 1.2) { return phModel(h > 1.2 ? 'potted_plant_01' : 'potted_plant_02', { y: h, center: true, lite: () => plantOld(h) }); }
function plantOld(h = 1.2) {
  const g = new THREE.Group(); g.add(at(cyl(0.17, 0.13, 0.35, M.paint(0xd8d2c6, 0.6)), 0, 0.175, 0));
  const leaf = M.paint(0x3f6b3a, 0.6), leaf2 = M.paint(0x527f45, 0.6);
  for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.16 + rnd() * 0.08, 10, 8), i % 2 ? leaf : leaf2); s.scale.y = 1.4; s.castShadow = true; const a = rnd() * 6.28, r = rnd() * 0.18; g.add(at(s, Math.cos(a) * r, 0.5 + rnd() * (h - 0.6), Math.sin(a) * r)); }
  g.add(at(cyl(0.015, 0.02, h - 0.3, M.wood(0x4a3424)), 0, 0.3 + (h - 0.3) / 2, 0));
  return g;
}
function rug(w, d, a, b) { if (Q.hi) return rugHi(w, d, a); const m = new THREE.Mesh(uvMeters(new THREE.BoxGeometry(w, d, 0.012)), T.wool(a)); m.rotation.x = -Math.PI / 2; m.position.y = 0.006; m.receiveShadow = true; m.castShadow = false; return m; }
function bed(w = 1.8, col = 0x6b6560) {
  if (Q.hi) { const [l, id] = near(w, [[1.8, 'b18'], [1.4, 'b14'], [0.9, 'b09']]), c = new THREE.Color(col), f = T.velvet(col), wh = T.linen(0xf3f1ec), g = soft(id, { tkan: f, kant: T.velvet(c.clone().multiplyScalar(0.75).getHex()), prost: wh, odeyalo: T.linen(0xe2d8c8), otvorot: wh, pled: T.wool(0x55687a), pod1: T.linen(c.clone().lerp(new THREE.Color(0xd8cfc2), 0.6).getHex()), pod2: T.linen(0xfaf9f6), pod3: T.velvet(0xc99a5b), nozhki: M.metal(0x241d18, 0.4) }, { old: () => plain(() => bed(l, col)) }); g.scale.x = w / l; return g; }
  const g = new THREE.Group(), fr = T.velvet(col), l = w < 1.2 ? 1.9 : 2.1;
  g.add(at(rbox(w + 0.1, 1.15, 0.12, 0.05, fr), 0, 0.575, 0.06));
  g.add(at(rbox(w, 0.3, l, 0.03, fr), 0, 0.2, 0.12 + l / 2));
  g.add(at(rbox(w - 0.06, 0.22, l - 0.06, 0.06, T.linen(0xf3f1ec), Q.tess ? 0.015 : 0), 0, 0.45, 0.12 + l / 2));
  const lo = Q.tess ? 0.1 : 0, duv = rbox(w + 0.04 + lo * 0.2, 0.12 + lo, l * 0.62, 0.05, T.linen(0xe2d8c8), Q.tess ? 0.025 : 0); g.add(at(duv, 0, 0.58 - lo / 2, 0.12 + l - l * 0.31)); // одеяло свисает с матраса
  g.add(at(rbox(w + 0.06 + lo * 0.4, 0.13 + lo, 0.5, 0.05, T.wool(0x55687a), Q.tess ? 0.03 : 0), 0, 0.6 - lo / 2, 0.12 + l - 0.35));
  (w < 1.2 ? [0] : [-w * 0.233, w * 0.233]).forEach(x => { if (Q.tess) { const p = pillow(Math.min(0.72, w * 0.42), 0.5, 0.2, T.linen(0xffffff), x * 9); p.rotation.set(-0.95, 0, x * 0.08); g.add(at(p, x, 0.72, 0.38)); return; } const p = rbox(Math.min(0.7, w * 0.39), 0.16, 0.42, 0.07, T.linen(0xffffff)); p.rotation.x = -0.35; g.add(at(p, x, 0.66, 0.4)); });
  return g;
}
function nightstand(lampOn) {
  const g = new THREE.Group(); g.add(at(phModel('side_table_01', { y: 0.5, center: true, lite: () => at(rbox(0.5, 0.5, 0.42, 0.015, M.wood(0x8b6a48, 0.5)), 0, 0.25, 0) }), 0, 0, 0.26));
  if (Q.hi) { g.add(at(lathe([[0.062, 0], [0.066, 0.004], [0.064, 0.01], [0.05, 0.016], [0.066, 0.045], [0.082, 0.085], [0.084, 0.115], [0.072, 0.15], [0.045, 0.18], [0.022, 0.195], [0.016, 0.205], [0.016, 0.225], [0, 0.225]], M.paint(0xe8e2d6, 0.16), 36), -0.06, 0.5, 0.18)); g.add(at(cyl(0.006, 0.006, 0.09, M.metal(0xb59a63, 0.3), 12), -0.06, 0.765, 0.18)); g.add(at(thing('tumba'), 0.04, 0.5, 0.27)); }
  else g.add(at(cyl(0.06, 0.08, 0.22, M.paint(0xe8e2d6, 0.2)), 0, 0.61, 0.2));
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xf5ecd8, roughness: 1, side: THREE.DoubleSide, emissive: 0xffc985, emissiveIntensity: lampOn ? 1.2 : 0 })); g.add(at(sh, Q.hi ? -0.06 : 0, 0.81, Q.hi ? 0.18 : 0.2));
  return g;
}
function wardrobe(len, col) {
  if (Q.hi) return wardrobeHi(len, col);
  const g = new THREE.Group(), w = col != null ? M.paint(col, 0.45) : T.whiteOak(), dw = len / Math.round(len / 0.5);
  g.add(at(box(len, 2.4, 0.6, w), 0, 1.2, 0.3));
  for (let x = -len / 2 + dw; x < len / 2 - 0.01; x += dw) g.add(at(box(0.004, 2.36, 0.004, M.paint(0xb8b2a8)), x, 1.2, 0.601));
  for (let x = -len / 2 + dw; x < len / 2 - 0.01; x += dw * 2) [-0.05, 0.05].forEach(o => g.add(at(box(0.012, 0.3, 0.02, M.metal(0x2a2a2a)), x + o, 1.1, 0.61)));
  return g;
}
function kitchen(len, sink, hob, col = 0x56705f) { // гарнитур вдоль стены, hob — центр плиты (м от центра)
  if (Q.hi) return kitchenHi(len, sink, hob, col);
  const g = new THREE.Group(), front = M.paint(col, 0.45), top = M.paint(0xf3f1ec, 0.15), body = M.paint(0xf2f0ec, 0.4);
  g.add(at(box(len, 0.1, 0.55, M.paint(0x222222, 0.8)), 0, 0.05, 0.27));
  const n = Math.round(len / 0.6), cw = len / n;
  for (let i = 0; i < n; i++) { const x = -len / 2 + cw * (i + .5); g.add(at(rbox(cw - 0.006, 0.74, 0.02, 0.004, front), x, 0.47, 0.59)); g.add(at(box(0.25, 0.012, 0.02, M.metal(0x2a2a2a)), x, 0.79, 0.61)); }
  g.add(at(box(len, 0.74, 0.58, body), 0, 0.47, 0.29));
  g.add(at(box(len + 0.02, 0.04, 0.62, top), 0, 0.86, 0.31));
  // мойка
  g.add(at(box(0.5, 0.02, 0.4, M.metal(0xb8bcc0, 0.25)), sink, 0.875, 0.32)); const tap = cyl(0.012, 0.012, 0.3, M.metal(0xd0d0d0, 0.15)); g.add(at(tap, sink, 1.03, 0.1)); const sp = cyl(0.01, 0.01, 0.18, M.metal(0xd0d0d0, 0.15)); sp.rotation.x = Math.PI / 2; g.add(at(sp, sink, 1.17, 0.18));
  // плита
  g.add(at(box(0.58, 0.008, 0.5, M.paint(0x0a0a0a, 0.08)), hob, 0.884, 0.31)); [[-0.13, 0.2], [0.13, 0.2], [-0.13, 0.42], [0.13, 0.42]].forEach(([x, z]) => { const r = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.075, 32), M.paint(0x555555)); r.rotation.x = -Math.PI / 2; g.add(at(r, hob + x, 0.889, z)); });
  // фартук
  g.add(at(box(len, 0.6, 0.01, pbr('long_white_tiles', 0.6, { rough: 0.6 })), 0, 1.18, 0.005)); if (Q.models) { const v = phModel('ceramic_vase_01', { y: 0.3, center: true }); g.add(at(v, -len / 2 + 0.3, 0.88, 0.3)); }
  // верхние шкафы, над плитой — вытяжка
  for (let i = 0; i < n; i++) { const x = -len / 2 + cw * (i + .5); if (Math.abs(x - hob) < cw * 0.6) continue; g.add(at(box(cw - 0.006, 0.72, 0.33, body), x, 1.86, 0.165)); g.add(at(rbox(cw - 0.008, 0.7, 0.02, 0.004, M.paint(0xeeebe5, 0.3)), x, 1.86, 0.34)); }
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.32, 0.25, 4, 1), M.metal(0x9a9ea2, 0.3)); hood.rotation.y = Math.PI / 4; hood.scale.z = 0.75; hood.castShadow = true; g.add(at(hood, hob, 1.62, 0.25)); g.add(at(box(0.22, 0.8, 0.2, M.metal(0x9a9ea2, 0.3)), hob, 2.1, 0.12));
  return g;
}
function fridge() {
  if (Q.hi) { const g = new THREE.Group(), m = M.metal(0xc4c8cc, 0.36), dk = M.paint(0x1a1b1d, 0.7), sd = M.paint(0x8f9397, 0.5); g.add(at(rbox(0.6, 1.94, 0.58, 0.006, sd), 0, 1.02, 0.3)); g.add(at(box(0.57, 0.06, 0.5, dk), 0, 0.03, 0.3)); g.add(at(box(0.585, 1.9, 0.012, dk), 0, 1.02, 0.594)); [[0.07, 0.72], [0.80, 1.19]].forEach(([y, h]) => g.add(at(rbox(0.598, h, 0.05, 0.011, m), 0, y + h / 2, 0.625)));
    const bar = l => { const h = new THREE.Group(); h.add(at(rbox(0.018, l, 0.014, 0.006, M.metal(0x9da1a5, 0.25)), 0, 0, 0.036)); [-1, 1].forEach(s => h.add(at(rbox(0.014, 0.03, 0.036, 0.004, M.metal(0x9da1a5, 0.25)), 0, s * (l / 2 - 0.04), 0.018))); return small(h); }; g.add(at(bar(0.52), -0.245, 1.13, 0.65)); g.add(at(bar(0.36), -0.245, 0.56, 0.65)); g.add(at(small(box(0.1, 0.012, 0.002, M.metal(0x6b6e71, 0.4))), 0.2, 1.93, 0.651)); return g; }
  const g = new THREE.Group(), m = M.metal(0xc9cdd1, 0.35); g.add(at(rbox(0.62, 2.0, 0.64, 0.03, m), 0, 1.0, 0.32)); g.add(at(box(0.6, 0.006, 0.01, M.paint(0x777777)), 0, 1.3, 0.645)); g.add(at(box(0.02, 0.4, 0.03, M.metal(0x555555)), -0.24, 1.55, 0.66)); g.add(at(box(0.02, 0.3, 0.03, M.metal(0x555555)), -0.24, 1.05, 0.66)); return g; }
function diningSet() {
  const g = new THREE.Group(), w = T.oak();
  g.add(at(rbox(1.2, 0.04, 0.8, 0.015, w), 0, 0.75, 0)); [[-.5, -.32], [.5, -.32], [-.5, .32], [.5, .32]].forEach(([x, z]) => g.add(at(box(0.05, 0.73, 0.05, w), x, 0.365, z)));
  const chair = () => phModel('dining_chair_02', { center: true, lite: () => chairOld() }); const chairOld = () => { const c = new THREE.Group(), s = M.fabric(0xd7c3a2); c.add(at(rbox(0.44, 0.06, 0.44, 0.02, s), 0, 0.46, 0)); c.add(at(rbox(0.42, 0.4, 0.04, 0.015, s), 0, 0.72, -0.2)); [[-.19, -.19], [.19, -.19], [-.19, .19], [.19, .19]].forEach(([x, z]) => c.add(at(box(0.03, 0.44, 0.03, M.metal(0x222222)), x, 0.22, z))); return c; };
  [[-0.3, -0.55, 0], [0.3, -0.55, 0], [-0.3, 0.55, Math.PI], [0.3, 0.55, Math.PI]].forEach(([x, z, r]) => { const c = chair(); c.rotation.y = r; g.add(at(c, x, 0, z)); });
  if (Q.hi) { const p = thing('chay'); g.add(at(p, 0, 0.77, 0)); const v = phModel('potted_plant_04', { y: 0.22, center: true }); g.add(at(v, -0.1, 0.77, 0.12)); return g; }
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 32, 12, 0, 6.3, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, side: THREE.DoubleSide })); bowl.castShadow = true; g.add(at(bowl, 0, 0.9, 0)); if (Q.models) g.add(at(phModel('potted_plant_04', { y: 0.25, center: true }), 0.38, 0.77, 0.1));
  [0xe2a33a, 0x9cbc3c, 0xd9452b].forEach((c, i) => g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), M.paint(c, 0.4)), -0.04 + i * 0.04, 0.82, (i - 1) * 0.03)));
  return g;
}
function door() {
  if (Q.hi) return doorHi();
  const g = new THREE.Group(), w = M.paint(0xf1eee8, 0.35); g.add(at(box(0.8, 2.0, 0.04, w), 0, 1.0, 0.02));
  g.add(at(box(0.07, 2.07, 0.02, w), -0.435, 1.035, 0.01)); g.add(at(box(0.07, 2.07, 0.02, w), 0.435, 1.035, 0.01)); g.add(at(box(0.94, 0.07, 0.02, w), 0, 2.07, 0.01));
  [[0, 1.45], [0, 0.55]].forEach(([x, y]) => g.add(at(box(0.6, 0.7, 0.006, M.paint(0xe9e5de, 0.4)), x, y, 0.043)));
  const h = box(0.13, 0.02, 0.02, M.metal(0x2a2a2a, 0.25)); g.add(at(h, 0.28, 1.0, 0.07)); g.add(at(cyl(0.025, 0.025, 0.02, M.metal(0x2a2a2a, 0.25)), 0.33, 1.0, 0.05));
  return g;
}

// ---------- стены с окном ----------
function wallFrame(w) { // правая тройка: x вдоль стены, y вверх, z — в комнату
  let o = w.a, dx = (w.b.x - w.a.x) / w.len, dz = (w.b.y - w.a.y) / w.len;
  if (Math.abs(-dz - w.nx) > 1e-3 || Math.abs(dx - w.nz) > 1e-3) { o = w.b; dx = -dx; dz = -dz; }
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(dx, 0, dz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(w.nx, 0, w.nz)));
  return { pt: (u, wOff = 0) => ({ x: o.x + dx * u + w.nx * wOff, y: o.y + dz * u + w.nz * wOff }), uOf: p => (p.x - o.x) * dx + (p.y - o.y) * dz, nOf: p => (p.x - o.x) * w.nx + (p.y - o.y) * w.nz, place(obj, u, wOff = 0) { obj.position.set(o.x + dx * u + w.nx * wOff, obj.position.y, o.y + dz * u + w.nz * wOff); obj.quaternion.copy(q); return obj; }, len: w.len };
}

function roomKind(name) { let n = (name || '').toLowerCase(); n = (L3_ROOMS[n.replace(/( \d+)?( \([^()]*\))*$/, '')] || n).toLowerCase(); if (/зал|гостин|холл|қонақ/.test(n)) return 'hall'; if (/спал|жатын/.test(n)) return 'bed'; if (/кухн|ас үй/.test(n)) return 'kit'; if (/детск|балал/.test(n)) return 'bed'; return 'none'; }

const holePts = h => h.pts || [[h.u0, h.v0], [h.u0, h.v1], [h.u1, h.v1], [h.u1, h.v0]];
function wallWithHoles(len, holes, mat) { // holes: [{u0,u1,v0,v1}] или {pts} в координатах стены; дыра от пола (v=0) — вырез в контуре
  const V = (x, y) => new THREE.Vector2(x, y), low = holes.filter(h => holePts(h)[0][1] <= 0.001).map(h => holePts(h)).sort((a, b) => a[0][0] - b[0][0]);
  const out = [V(0, 0)]; low.forEach(q => q.forEach(([x, y]) => out.push(V(x, Math.max(0, y))))); out.push(V(len, 0), V(len, H), V(0, H));
  const s = new THREE.Shape(out);
  holes.filter(h => holePts(h)[0][1] > 0.001).forEach(h => s.holes.push(new THREE.Path(holePts(h).map(([x, y]) => V(x, y)))));
  const g = new THREE.ShapeGeometry(s); const uv = g.attributes.uv; // uv в метрах
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; return m;
}
function windowUnit(wd, ht, night, noOut) {
  const g = new THREE.Group(), white = M.paint(0xf7f7f5, 0.3), depth = 0.32;
  // откосы
  const rev = M.paint(0xf1eee9, 0.8);
  g.add(at(box(0.02, ht, depth, rev), -wd / 2 - 0.01, ht / 2, -depth / 2 - (Q.tess ? 0.003 : 0))); g.add(at(box(0.02, ht, depth, rev), wd / 2 + 0.01, ht / 2, -depth / 2 - (Q.tess ? 0.003 : 0))); g.add(at(box(wd + 0.04, 0.02, depth, rev), 0, ht + 0.01, -depth / 2 - (Q.tess ? 0.003 : 0)));
  // рама
  if (Q.hi) windowFrameHi(g, wd, ht, depth); else {
  const fz = -0.12, t = 0.07;
  g.add(at(box(wd, t, t, white), 0, t / 2, fz)); g.add(at(box(wd, t, t, white), 0, ht - t / 2, fz)); g.add(at(box(t, ht, t, white), -wd / 2 + t / 2, ht / 2, fz)); g.add(at(box(t, ht, t, white), wd / 2 - t / 2, ht / 2, fz)); g.add(at(box(t * 0.9, ht, t, white), 0, ht / 2, fz));
  [-wd / 4, wd / 4].forEach(x => g.add(at(box(0.02, 0.13, 0.03, white), x + (x < 0 ? wd / 4 - 0.07 : -wd / 4 + 0.07), ht / 2, fz + 0.05)));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(wd, ht), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0, depthWrite: false })); glass.position.set(0, ht / 2, fz); glass.userData.ptHide = true; g.add(glass);
  // подоконник
  g.add(at(box(wd + 0.16, 0.03, depth + 0.06, M.paint(0xf9f9f7, 0.2)), 0, -0.015, -depth / 2 + 0.06));
  }
  // вид на улицу
  if (noOut) return g;
  const ot = TL.load('img3d/' + (night ? 'okno-noch.jpg' : 'okno-den.jpg')); ot.colorSpace = THREE.SRGBColorSpace; const og = new THREE.PlaneGeometry(14, 14 * 0.33); if (Q.tess) { const p = og.attributes.position, u = og.attributes.uv; for (let i = 0; i < 4; i++) { const sx = Math.sign(p.getX(i)) * 6, sy = p.getY(i) > 0 ? 3 : 0; p.setXY(i, p.getX(i) + sx, p.getY(i) + sy); u.setXY(i, u.getX(i) + sx / 14, u.getY(i) + sy / (14 * 0.33)); } } // край снимка тянется дальше — из окна не видно пустоты
  const out = new THREE.Mesh(og, new THREE.MeshBasicMaterial({ map: ot, color: night ? new THREE.Color(...(Q.tess ? [0.21, 0.21, 0.135] : [0.9, 0.9, 0.9])) : new THREE.Color(1.6, 1.6, 1.6) })); out.position.set(0, ht / 2 + 0.6, -5); out.userData.noAO = true; out.userData.outside = true; g.add(out);
  if (Q.tess) { const lo = new THREE.Mesh(new THREE.PlaneGeometry(26, 6), new THREE.MeshBasicMaterial({ color: night ? new THREE.Color(0.012, 0.016, 0.03) : new THREE.Color(0.16, 0.2, 0.13) })); lo.position.set(0, ht / 2 + 0.6 - 2.3 - 2.99, -5.01); lo.userData.outside = lo.userData.noAO = true; g.add(lo); }
  return g;
}
// балконная дверь: рама, стекло сверху, глухая филёнка снизу
function glazedDoor(wd, ht, hinge) {
  if (Q.hi) { const g = new THREE.Group(), white = M.paint(0xf8f8f6, 0.26), dark = M.paint(0x2b2c2e, 0.7), fz = -0.12, pan = 0.72; g.add(at(sweep(rectP(-wd / 2, 0, wd / 2, ht), true, [[0, 0.03], [0.05, 0.03], [0.054, 0.026], [0.054, -0.02]], white), 0, 0, fz)); const lw = wd - 0.07, lh = ht - 0.07; g.add(at(winLeaf(lw, lh, white, dark, 0), 0, 0.035, fz));
    g.add(at(rbox(lw - 0.11, 0.07, 0.045, 0.006, white), 0, 0.09 + pan, fz + 0.012)); g.add(at(box(lw - 0.11, pan, 0.02, white), 0, 0.09 + pan / 2, fz + 0.004)); g.add(at(sweep(rectP(-lw / 2 + 0.1, 0.05, lw / 2 - 0.1, pan - 0.08), true, [[0, 0.014], [0.003, 0.0175], [0.012, 0.0165], [0.016, 0.014]], white), 0, 0.09, fz));
    const gh = ht - pan - 0.23, glass = new THREE.Mesh(new THREE.PlaneGeometry(lw - 0.11, gh), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0, depthWrite: false })); glass.position.set(0, 0.125 + pan + gh / 2, fz); glass.userData.ptHide = true; g.add(glass);
    const hd = new THREE.Group(); hd.add(at(rbox(0.026, 0.065, 0.01, 0.004, white), 0, 0, 0.005)); hd.add(tubeAt([[0, 0, 0.008], [0, 0, 0.03], [0, -0.012, 0.04], [0, -0.06, 0.042], [0, -0.115, 0.038]], 0.0075, white, 10, 24)); g.add(at(small(hd, 0.6), hinge * (lw / 2 - 0.028), 1.08, fz + 0.038)); return g; }
  const g = new THREE.Group(), white = M.paint(0xf7f7f5, 0.3), fz = -0.12, t = 0.07, pan = 0.72;
  g.add(at(box(wd, t, t, white), 0, t / 2, fz)); g.add(at(box(wd, t, t, white), 0, ht - t / 2, fz)); g.add(at(box(t, ht, t, white), -wd / 2 + t / 2, ht / 2, fz)); g.add(at(box(t, ht, t, white), wd / 2 - t / 2, ht / 2, fz));
  g.add(at(box(wd - 2 * t, pan, 0.03, white), 0, t + pan / 2, fz)); g.add(at(box(wd - 2 * t, t * 0.8, t, white), 0, t + pan + t * 0.4, fz));
  const gh = ht - pan - 2.8 * t, glass = new THREE.Mesh(new THREE.PlaneGeometry(wd - 2 * t, gh), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.02, metalness: 0, depthWrite: false }));
  glass.position.set(0, ht - t - gh / 2, fz); glass.userData.ptHide = true; g.add(glass);
  g.add(at(box(0.02, 0.14, 0.03, white), hinge * (wd / 2 - 0.12), 1.05, fz + 0.05));
  return g;
}
// балконный блок: дверь (0,7 м) + окно с подоконником; flip — дверь справа
function balconyUnit(wd, ht, night, flip, dw = 0.7) {
  const g = new THREE.Group(), rev = M.paint(0xf1eee9, 0.8), depth = 0.32, s = flip ? 1 : -1, dx = s * (wd / 2 - dw / 2), wv = Math.min(0.85, ht - 0.5);
  const d = glazedDoor(dw, ht, -s); d.position.x = dx; g.add(d);
  g.add(at(box(0.02, ht, depth, rev), dx + s * (dw / 2 + 0.01), ht / 2, -depth / 2 - (Q.tess ? 0.003 : 0))); g.add(at(box(0.02, wv, depth, rev), dx - s * (dw / 2 + 0.01), wv / 2, -depth / 2 - (Q.tess ? 0.003 : 0)));
  g.add(at(box(dw + 0.02, 0.02, depth, rev), dx, ht + 0.01, -depth / 2 - (Q.tess ? 0.003 : 0))); g.add(at(box(dw, 0.02, depth, M.paint(0xd9d4cc, 0.7)), dx, 0.01, -depth / 2 - (Q.tess ? 0.003 : 0)));
  const w = windowUnit(wd - dw, ht - wv, night); w.position.set(-s * dw / 2, wv, 0); g.add(w);
  return g;
}
// арка / проём: откосы и соседнее помещение за ним (чтобы не было видно «улицы»)
function archUnit(wd, ht, wallMat) {
  const g = new THREE.Group(), rev = M.paint(0xf1eee9, 0.8), depth = 0.3, L = 1.6, z0 = -depth, ww = wd + 1.2;
  g.add(at(box(0.02, ht, depth, rev), -wd / 2 - 0.01, ht / 2, -depth / 2 - (Q.tess ? 0.003 : 0))); g.add(at(box(0.02, ht, depth, rev), wd / 2 + 0.01, ht / 2, -depth / 2 - (Q.tess ? 0.003 : 0))); g.add(at(box(wd + 0.04, 0.02, depth, rev), 0, ht + 0.01, -depth / 2 - (Q.tess ? 0.003 : 0)));
  const pl = (w, h, mat, x, y, z, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.receiveShadow = true; g.add(m); return m; };
  const fm = Q.tex ? pbr('oak_veneer_01', 1.2, { rough: 0.7 }) : M.paint(0x9a7b5c, 0.6); pl(ww, L, fm, 0, 0.002, z0 - L / 2, -Math.PI / 2, 0); pl(wd, depth, fm, 0, 0.002, z0 / 2, -Math.PI / 2, 0); // и порог под самим проёмом
  pl(ww, H, wallMat, 0, H / 2, z0 - L, 0, 0); pl(L, H, wallMat, -ww / 2, H / 2, z0 - L / 2, 0, Math.PI / 2); pl(L, H, wallMat, ww / 2, H / 2, z0 - L / 2, 0, -Math.PI / 2);
  pl(ww, L, M.paint(0xf4f4f1, 0.9), 0, H - 0.001, z0 - L / 2, Math.PI / 2, 0);
  return g;
}
// ---------- пол и стены (выбор в 3D, хранится в комнате: room.floor, room.wallColor)
export const FLOORS = [
  { k: 'parquet', avg: '#93704d', name: 'Паркет ёлочка', tex: 'herringbone_parquet', size: 1.8, rough: 0.75, rho: 0.19, lite: () => parquet(118) },
  { k: 'laminate', avg: '#9c8064', name: 'Ламинат', tex: 'laminate_floor_02', size: 2.2, rough: 0.8, rho: 0.24, lite: () => parquet(150) },
  { k: 'oak', avg: '#907962', name: 'Дуб', tex: 'white_oak_veneer', size: 1.4, rough: 0.7, rho: 0.21, lite: () => parquet(178) },
  { k: 'marble', avg: '#b19d7a', name: 'Мрамор', tex: 'marble_01', size: 2.4, rough: 0.55, rho: 0.33, lite: () => tiles() },
  { k: 'tile', avg: '#cdc6b6', name: 'Плитка', tex: 'long_white_tiles', size: 1.2, rough: 0.35, rho: 0.55, lite: () => tiles() },
];
// оттенки пола (у одного ламината в магазине десятки цветов): s — насыщенность, b — яркость, m — оттенок поверх текстуры
export const FSHADES = {
  parquet: [['nat', 'Натуральный'], ['light', 'Светлый', { s: 0.6, b: 1.38 }], ['honey', 'Медовый', { s: 1.25, b: 1.08, m: '#ffd9a8' }], ['walnut', 'Орех', { s: 0.95, b: 0.62, m: '#f0c8a8' }], ['wenge', 'Венге', { s: 0.6, b: 0.34 }], ['gray', 'Серый', { s: 0.1, b: 1.08 }], ['white', 'Белёный', { s: 0.22, b: 1.72 }]],
  laminate: [['nat', 'Натуральный'], ['light', 'Светлый дуб', { s: 0.55, b: 1.3, m: '#fff3e2' }], ['honey', 'Медовый', { s: 1.3, b: 0.95, m: '#ffd7a0' }], ['walnut', 'Орех', { s: 1.05, b: 0.6, m: '#e8bc98' }], ['wenge', 'Венге', { s: 0.55, b: 0.32 }], ['gray', 'Серый', { s: 0.08, b: 1.0 }], ['white', 'Белёный', { s: 0.2, b: 1.6 }]],
  oak: [['nat', 'Натуральный'], ['bleach', 'Белёный', { s: 0.25, b: 1.62 }], ['cognac', 'Коньяк', { s: 1.35, b: 0.8, m: '#ffc890' }], ['smoke', 'Копчёный', { s: 0.7, b: 0.48 }], ['gray', 'Серый', { s: 0.1, b: 1.05 }], ['black', 'Тёмный', { s: 0.4, b: 0.25 }]],
  marble: [['nat', 'Бежевый'], ['white', 'Белый', { s: 0.08, b: 1.28 }], ['cream', 'Кремовый', { s: 0.6, b: 1.18 }], ['gray', 'Серый', { s: 0, b: 0.82 }], ['black', 'Чёрный', { s: 0, b: 0.2 }]],
  tile: [['nat', 'Белая'], ['beige', 'Бежевая', { s: 1, b: 0.98, m: '#efd9bd' }], ['gray', 'Серая', { s: 0, b: 0.75 }], ['sage', 'Оливковая', { s: 0, b: 0.85, m: '#c9d1b8' }], ['graphite', 'Графит', { s: 0, b: 0.3 }]],
};
export const WALLC = [['#f2efe9', 'Белый'], ['#e8dcc8', 'Беж'], ['#e6d3ad', 'Песок'], ['#d6d3cc', 'Серый'], ['#cfd6c9', 'Шалфей'], ['#cfdbe3', 'Голубой'], ['#e3cbbd', 'Пудра'], ['#8d9094', 'Графит']];
const WALLP = ['#ffffff', '#f7f3ea', '#efe4cf', '#e9dcc0', '#dccbb0', '#cdb89a', '#b9a48a', '#9c8a75', '#eef0ec', '#dfe3dd', '#c7cfc2', '#a9b5a3', '#8a9a86', '#64705f', '#e7eef3', '#d3e0ea', '#b8cbdb', '#8fa9c2', '#5f7d99', '#3e5770', '#f6e3dc', '#ecc9bd', '#d9a58f', '#c47f66', '#f4ecd0', '#eadba5', '#d8c070', '#e4e1dc', '#c9c6c0', '#a9a7a2', '#7d7c79', '#55575a', '#2f3134'];
const isHex = c => /^#[0-9a-f]{6}$/i.test(c || '');
// ключ пола: «laminate» или «laminate:walnut» (вид и оттенок)
const floorParse = key => { const [k, sh] = String(key || '').split(':'), F = FLOORS.find(f => f.k === k); if (!F) return null; const S = (FSHADES[k] || []).find(x => x[0] === sh); return { F, sh: S ? S[0] : 'nat', o: (S && S[2]) || null }; };
const floorKey = (room, kind) => { const p = floorParse(room.floor); if (p) return p.F.k + (p.sh === 'nat' ? '' : ':' + p.sh); return kind === 'kit' ? 'marble' : kind === 'bed' ? 'laminate' : 'parquet'; };
// оттенок в шейдере: цвет текстуры → насыщенность, яркость, тон (без новых картинок)
function shadeMat(m, o) {
  if (!o) return m;
  const tint = new THREE.Color(o.m || '#ffffff').multiplyScalar(Math.pow(o.b ?? 1, 2.2));
  m.onBeforeCompile = sh => {
    sh.uniforms.uSat = { value: o.s ?? 1 }; sh.uniforms.uTint = { value: tint };
    sh.fragmentShader = 'uniform float uSat;\nuniform vec3 uTint;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ float gL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)); diffuseColor.rgb = mix(vec3(gL), diffuseColor.rgb, uSat) * uTint; }');
  };
  m.customProgramCacheKey = () => 'fshade';
  return m;
}
// сколько света отражает пол (для расчёта отражённого света в комнате)
function floorRho(key) { const p = floorParse(key) || floorParse('parquet'), o = p.o; if (!o) return p.F.rho; const t = new THREE.Color(o.m || '#ffffff'), l = 0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b; return clamp(p.F.rho * Math.pow(o.b ?? 1, 2.2) * l, 0.02, 0.8); }
function floorAvg(key) { // средний цвет пола
  const p = floorParse(key) || floorParse('parquet'), c = new THREE.Color(p.F.avg), o = p.o; if (!o) return c;
  const g = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, s0 = o.s ?? 1; c.setRGB(g + (c.r - g) * s0, g + (c.g - g) * s0, g + (c.b - g) * s0).multiply(new THREE.Color(o.m || '#ffffff')).multiplyScalar(Math.pow(o.b ?? 1, 2.2)); return c;
}
function floorMat(key) {
  const p = floorParse(key) || floorParse('parquet'), F = p.F;
  const m = Q.tex ? pbr(F.tex, F.size, { rough: F.rough }) : new THREE.MeshStandardMaterial({ map: F.lite(), roughness: F.k === 'marble' || F.k === 'tile' ? 0.3 : 0.5 });
  m.side = THREE.BackSide; m.shadowSide = THREE.DoubleSide; return shadeMat(m, p.o);
}
// плинтус — в тон пола: дерево со своим рисунком, у мрамора — полоса того же камня, у плитки — гладкий того же цвета
const SKIRT = { marble: 'plintus_mramor_gray.jpg', wood: 'plintus_derevo_gray.jpg' }; let WHITE = null; const whiteTex = () => (WHITE || (WHITE = canvasTex(4, 4, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }))).clone();
function setSkirt(m, key) {
  const p = floorParse(key) || floorParse('parquet'), k = p.F.k, f = k === 'tile' ? null : SKIRT[k] || SKIRT.wood, c = floorAvg(key);
  if (Q.tex) { m.map = f ? tex(f, 1.2, true) : whiteTex(); m.map.repeat.set(1 / 1.2, 1 / 0.15); if (f) c.multiplyScalar(1 / 0.62); } // средняя яркость картинок 0,62
  m.color.copy(c).multiplyScalar(1.12); m.roughness = f ? 0.5 : 0.3; return m; // стоит вертикально, света ловит меньше — чуть светлее, чтобы на глаз был в тон
}
const skirtProf = () => Q.hi ? [[0, 0.0145], [0.004, 0.016], [0.055, 0.016], [0.06, 0.0135], [0.066, 0.0115], [0.074, 0.0105], [0.0785, 0.0085], [0.08, 0.006], [0.08, 0]] : [[0, 0.015], [0.07, 0.015], [0.07, 0]];
const WALLT = () => Q.hi ? 'oboi' : 'painted_plaster_wall'; // стены: обои с тиснением «под лён» или гладкая покраска («Лёгкий»)
function setWallColor(mat, hex) { if (Q.tex) mat.color.set(hex); else { if (mat.map) mat.map.dispose(); mat.map = plaster(hex); mat.needsUpdate = true; } }
// проём из чертежа: {kind: window|balcony|door|arch, wall, u (центр, м от угла wall), w, h, v, flip}
export const OPN_DEF = { window: { w: 1.5, h: 1.5, v: 0.85 }, balcony: { w: 1.6, h: 2.2, v: 0 }, door: { w: 0.9, h: 2.1, v: 0 }, arch: { w: 1.0, h: 2.2, v: 0 } };

// ---------- выключатели (одинаково в Android и iPhone): клавиши 1–4, на каждой — свои светильники, группой или по одному.
// room.switches — JSON-строка {n: сколько клавиш, g: {вид: клавиша}, a: {светильник: клавиша}}; светильник — по месту на чертеже.
const SWT = [['ch', 'Люстра'], ['sp', 'Софиты'], ['tr', 'Трек'], ['ln', 'Световая линия'], ['led', 'Подсветка профиля']];
export const SWC = ['#ffc83d', '#5aa9ff', '#55c27a', '#f07fb5'];
let SWOFF = null; // какие клавиши сейчас выключены (пока открыта эта комната; при смене режима 3D не сбрасывается)
const swKey = (p, x, y) => p + ':' + (+x).toFixed(2) + ':' + (+y).toFixed(2);
export function swGroups(room, prices) {
  const by = Object.fromEntries(prices.map(p => [p.id, p])), out = {}, add = (t, k) => (out[t] = out[t] || []).push(k);
  (room.lights || []).forEach(l => { const p = by[l.id]; if (!p || p.look === 'VENT') return; add(Fx3D.isChandelier(p) ? 'ch' : 'sp', swKey('l', l.x, l.y)); });
  (room.tracks || []).forEach(t => { const p = by[t.trackId]; if (!p || p.category === 'CURTAIN' || !t.pts || t.pts.length < 2) return; if (p.look === 'LIGHT_LINE') add('ln', swKey('t', t.pts[0].x, t.pts[0].y)); else if (by[t.lampId]) add('tr', swKey('t', t.pts[0].x, t.pts[0].y)); });
  if ((room.shape || []).some((_, i) => { const pr = by[R.wallProfile(room, i)]; return pr && pr.category === 'PROFILE' && (pr.look === 'FLOATING' || pr.look === 'SHADOW'); })) add('led', 'led');
  return SWT.filter(([t]) => out[t]).map(([t, name]) => ({ t, name, keys: out[t] }));
}
export function swParse(room, groups) {
  let s = null; try { s = typeof room.switches === 'string' ? JSON.parse(room.switches) : room.switches; } catch (e) { }
  if (!s || typeof s !== 'object') s = {};
  const n = clamp(Math.round(+s.n || Math.min(3, Math.max(1, groups.length))), 1, 4), g = {}, a = {};
  groups.forEach((x, i) => { const v = s.g ? +s.g[x.t] : 0; g[x.t] = v >= 1 && v <= n ? v : Math.min(i + 1, n); });
  if (s.a) Object.keys(s.a).forEach(k => { const v = +s.a[k]; if (v >= 1 && v <= n) a[k] = v; });
  return { n, g, a, of(t, k) { return this.a[k] || this.g[t] || 1; }, json() { return JSON.stringify({ n: this.n, g: this.g, a: this.a }); } };
}
function buildPro(room, prices, opts) {
  const by = Object.fromEntries(prices.map(p => [p.id, p])), shape = room.shape, n = shape.length, night = opts.night, kind = opts.kind || roomKind(room.name);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x05070c : 0xdfe6ee);
  const keys = [], picks = [], my3 = { relight: null, swApply: null };
  const SWG = swGroups(room, prices), SW = swParse(room, SWG), SWE = new Map();
  const swE = (t, k) => { const id = t + '|' + k; if (!SWE.has(id)) SWE.set(id, { t, k, lights: [], objs: [], vis: [], flux: 0, on: true }); return SWE.get(id); };
  // «настоящий свет»: карты плоскостей и описание светильников для real3d.js (THREE-светильники тогда не создаются)
  const RL = opts.real ? { charts: [], base: [], entries: SWE } : null, linc = c => { const q = new THREE.Color(c); return [q.r, q.g, q.b]; };
  const rl = (e, o) => { const l = { c: [1, 1, 1], ...o }; (e ? (e.real = e.real || []) : RL.base).push(l); return l; };
  let s = 0; for (let i = 0; i < n; i++) { const a = shape[i], b = shape[(i + 1) % n]; s += a.x * b.y - b.x * a.y; }
  const walls = [];
  for (let i = 0; i < n; i++) {
    const a = shape[i], b = shape[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 1e-6) { walls.push(null); continue; }
    let nx = -(b.y - a.y) / len, nz = (b.x - a.x) / len; if (s < 0) { nx = -nx; nz = -nz; }
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; if (!Lights.inside(shape, { x: mid.x + nx * 0.05, y: mid.y + nz * 0.05 })) { nx = -nx; nz = -nz; }
    walls.push({ i, a, b, nx, nz, len, mid, holes: [] });
  }
  const W = walls.filter(Boolean);
  // ---- подшторники (нарисованные и «по стене целиком»)
  const rails = [];
  (room.tracks || []).forEach(t => { const p = by[t.trackId]; if (p && p.category === 'CURTAIN') rails.push(t.pts); });
  W.forEach(w => { const c = room.wallCurtains[w.i]; if (!c || !by[c.id]) return; const f = clamp((c.length ?? R.wallLen(room, w.i)) / Math.max(R.wallLen(room, w.i), 1e-6), 0.05, 1), off = 0.12, half = w.len * f / 2 - (f >= 0.999 ? off : 0), dx = (w.b.x - w.a.x) / w.len, dy = (w.b.y - w.a.y) / w.len, m = { x: w.mid.x + w.nx * off, y: w.mid.y + w.nz * off }; rails.push([{ x: m.x - dx * half, y: m.y - dy * half }, { x: m.x + dx * half, y: m.y + dy * half }]); });
  // ---- где окно и дверь: расставил мастер («Окна и двери» на чертеже) — как там; иначе окно только за подшторником (нет подшторника — нет окна)
  const OPN = Array.isArray(room.openings) ? room.openings.filter(o => o && OPN_DEF[o.kind] && walls[o.wall]) : null;
  const opnWin = OPN && OPN.find(o => o.kind === 'window' || o.kind === 'balcony');
  const distW = (w, p) => Lights.distToEdges([w.a, w.b], p), autoWins = [];
  if (!OPN) rails.forEach(pts => {
    let sg = null; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], rl = Math.hypot(b.x - a.x, b.y - a.y); if (!sg || rl > sg.rl) sg = { a, b, rl }; }
    if (!sg || sg.rl < 0.4) return;
    const { a, b, rl } = sg, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; let ww = null, bd = 0.7;
    W.forEach(w => { if (w.len < 0.6 || Math.abs(((b.x - a.x) * (w.b.x - w.a.x) + (b.y - a.y) * (w.b.y - w.a.y)) / (rl * w.len)) < 0.9) return; const d = distW(w, m); if (d < bd) { bd = d; ww = w; } });
    if (!ww || autoWins.some(x => x.w === ww)) return;
    const t = clamp(((m.x - ww.a.x) * (ww.b.x - ww.a.x) + (m.y - ww.a.y) * (ww.b.y - ww.a.y)) / (ww.len * ww.len), 0, 1);
    autoWins.push({ w: ww, q: { x: ww.a.x + (ww.b.x - ww.a.x) * t, y: ww.a.y + (ww.b.y - ww.a.y) * t }, width: Math.max(0.5, Math.min(rl * 0.6, 2.0, ww.len * 0.8)) });
  });
  let winWall = (opnWin && walls[opnWin.wall]) || (autoWins[0] && autoWins[0].w);
  const hasWin = !!winWall, vent = room.lights.find(l => (by[l.id] || {}).look === 'VENT');
  // без окна стена «у окна» нужна только для расстановки мебели
  if (!winWall) winWall = vent ? W.slice().sort((p, q) => distW(q, vent) - distW(p, vent))[0] : W.slice().sort((p, q) => q.len - p.len)[0];
  const parallel = (w1, w2) => Math.abs(w1.nx * w2.nx + w1.nz * w2.nz) > 0.95;
  const opp = W.filter(w => w !== winWall && parallel(w, winWall)).sort((p, q) => q.len - p.len)[0];
  const sides = W.filter(w => w !== winWall && w !== opp);
  // ---- материалы
  const wallHex = isHex(room.wallColor) ? room.wallColor : { hall: '#efe6d8', bed: '#dfe4dc', kit: '#f3eee6', none: '#efe8dc' }[kind];
  const wallMat = Q.tex ? pbr(WALLT(), Q.hi ? 0.85 : 2.2, { gray: true, color: new THREE.Color(wallHex), ns: 0.25 }) : new THREE.MeshStandardMaterial({ map: plaster(wallHex), roughness: 0.92 }); wallMat.shadowSide = THREE.DoubleSide; wallMat.userData.wall = true;
  // ---- пол
  
  const fg = new THREE.ShapeGeometry(new THREE.Shape(shape.map(p => new THREE.Vector2(p.x, p.y)))); fg.rotateX(Math.PI / 2);
  const fkey = floorKey(room, kind), floor = new THREE.Mesh(fg, floorMat(fkey)); floor.receiveShadow = true; scene.add(floor);
  // ---- потолок
  let cv = by[opts.canvasId] || by[room.canvasId] || { look: 'MATTE', color: '#f4f4f1' }; if (opts.look) cv = { ...cv, look: opts.look };
  const col = new THREE.Color(opts.color || cv.color || '#f4f4f1');
  const cg = new THREE.ShapeGeometry(new THREE.Shape(shape.map(p => new THREE.Vector2(p.x, p.y)))); cg.rotateX(Math.PI / 2); cg.translate(0, H, 0);
  let reflector = null;
  if (RL) { const c = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: col })); scene.add(c); RL.ceil = { mesh: c, look: cv.look }; }
  else if (cv.look === 'GLOSS') {
    reflector = new Reflector(new THREE.ShapeGeometry(new THREE.Shape(shape.map(p => new THREE.Vector2(p.x, p.y)))), { textureWidth: opts.rw || 1024, textureHeight: opts.rh || 1024, color: col.clone().multiplyScalar(night ? 0.42 : 0.3).getHex(), multisample: 4 });
    reflector.rotation.x = Math.PI / 2; reflector.position.y = H; reflector.userData.ptHide = true; scene.add(reflector);
    const tint = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: col, roughness: 0.9, transparent: true, opacity: night ? 0.3 : 0.5, depthWrite: false, side: THREE.FrontSide })); tint.position.y = -0.002; tint.receiveShadow = true; tint.userData.ptHide = true; scene.add(tint);
    const pc = new THREE.Mesh(cg, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.03, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02 })); pc.visible = false; pc.userData.ptOnly = true; scene.add(pc);
  } else { const c = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: col, roughness: cv.look === 'SATIN' ? 0.28 : 0.95, metalness: 0, side: THREE.FrontSide, shadowSide: THREE.DoubleSide })); c.receiveShadow = true; scene.add(c); }
  if (!RL) { const blk = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide })); blk.castShadow = true; blk.userData.ptHide = true; blk.position.y = 0.01; scene.add(blk); } // потолок не пропускает солнце
  // ---- день: солнце и небо через настоящие окна (без окон — мягкий ровный свет сверху)
  function dayLights() {
    const sky = 3.4, wins = [];
    W.forEach(w => w.holes.forEach(h => { const q = holePts(h), us = q.map(p => p[0]), vs = q.map(p => p[1]), u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.max(Math.min(...vs), h.pts ? 0.75 : 0), v1 = Math.max(...vs); if (!h.dark) wins.push({ w, u0, u1, v0, v1 }); }));
    wins.forEach(({ w, u0, u1, v0, v1 }) => { const f = wallFrame(w), c = f.pt((u0 + u1) / 2, 0.02), e = f.pt((u0 + u1) / 2 + 1, 0.02), hu = (u1 - u0) / 2 * 0.94, hv = (v1 - v0) / 2 * 0.94; rl(null, { type: 4, p: [c.x, (v0 + v1) / 2, c.y], q: [(e.x - c.x) * hu, 0, (e.y - c.y) * hu], w: [0, hv, 0], d: [w.nx, 0, w.nz], I: night ? 0.035 : sky, c: linc(night ? 0x9fb4ff : 0xe3edff) }); });
    if (night) return; // ночью из окна — только слабый свет города
    if (wins.length) { const w = wins[0].w, d = new THREE.Vector3(-w.nx * 5 + w.nz * 1.6, 3.4, -w.nz * 5 - w.nx * 1.6).normalize(); rl(null, { type: 3, p: [w.mid.x, 1, w.mid.y], d: [d.x, d.y, d.z], I: 26, r: 0.02, c: linc(0xfff0d8) }); }
    else { const c = Lights.center(shape), [bw, bd] = Geo.bounds(shape); rl(null, { type: 4, p: [c.x, H - 0.05, c.y], q: [bw * 0.42, 0, 0], w: [0, 0, bd * 0.42], d: [0, -1, 0], I: 1.5, c: linc(0xfff6ea), sh: true }); }
  }
  // ---- мебель
  const fr = w => wallFrame(w), add = o => { scene.add(o); return o; };
  const winH = 1.5, winV = 0.85;
  const keep = []; // перед дверью, аркой и балконной дверью мебель не ставим
  let winAt = null;
  const heater = (w, f, u, ww, v) => { if (!Q.hi || v < 0.74) return; const n = clamp(Math.round(ww * 0.62 / 0.08), 6, 14), l = n * 0.08 / 2 + 0.14; if (u - l > 0.02 && u + l < w.len - 0.02) { const r = radiator(n); r.scale.z = 0.82; r.traverse(m => { m.userData.ld = 2; }); add(f.place(r, u, 0.004)); } };
  if (OPN) OPN.forEach(o => {
    const w = walls[o.wall], f = fr(w), D = OPN_DEF[o.kind], ow = clamp(o.w || D.w, 0.3, Math.max(0.3, w.len - 0.1)), oh = clamp(o.h || D.h, 0.3, H - 0.05);
    const pa = { x: w.a.x + (w.b.x - w.a.x) / w.len * o.u, y: w.a.y + (w.b.y - w.a.y) / w.len * o.u }, u = clamp(f.uOf(pa), ow / 2 + 0.02, Math.max(ow / 2 + 0.02, w.len - ow / 2 - 0.02)), u0 = u - ow / 2, u1 = u + ow / 2;
    if (o === opnWin) { const q = f.pt(u, 0); winAt = { x: q.x, y: q.y }; }
    if (o.kind === 'window') { const v = clamp(o.v ?? D.v, 0, H - oh - 0.03); w.holes.push({ u0, u1, v0: v, v1: v + oh }); const wu = windowUnit(ow, oh, night); wu.position.y = v; add(f.place(wu, u)); heater(w, f, u, ow, v); }
    else if (o.kind === 'balcony') {
      const dw = Math.min(0.7, ow * 0.5), wv = Math.min(0.85, oh - 0.5), fl = !!o.flip;
      w.holes.push({ pts: fl ? [[u1 - dw, 0], [u1 - dw, wv], [u0, wv], [u0, oh], [u1, oh], [u1, 0]] : [[u0, 0], [u0, oh], [u1, oh], [u1, wv], [u0 + dw, wv], [u0 + dw, 0]] });
      add(f.place(balconyUnit(ow, oh, night, fl, dw), u)); keep.push({ f, u0: fl ? u1 - dw - 0.1 : u0 - 0.1, u1: fl ? u1 + 0.1 : u0 + dw + 0.1, d: 0.9 });
    } else if (o.kind === 'arch') { w.holes.push({ pts: [[u0, 0], [u0, oh], [u1, oh], [u1, 0]], dark: true }); add(f.place(archUnit(ow, oh, wallMat), u)); keep.push({ f, u0: u0 - 0.05, u1: u1 + 0.05, d: 0.8 }); }
    else { const d = door(); d.scale.set((o.flip ? -1 : 1) * ow / 0.94, oh / 2.1, 1); (w.doors = w.doors || []).push([u0, u1]); add(f.place(d, u, 0)); keep.push({ f, u0: u0 - 0.05, u1: u1 + 0.05, d: Math.min(1.0, ow + 0.1) }); }
  });
  else autoWins.forEach(({ w, q, width }) => {
    const f = fr(w), u = clamp(f.uOf(q), width / 2 + 0.05, Math.max(width / 2 + 0.05, w.len - width / 2 - 0.05));
    w.holes.push({ u0: u - width / 2, u1: u + width / 2, v0: winV, v1: winV + winH }); const wu = windowUnit(width, winH, night); wu.position.y = winV; add(f.place(wu, u)); heater(w, f, u, width, winV);
    if (!winAt) { const p = f.pt(u, 0); winAt = { x: p.x, y: p.y }; }
  });
  const blocked = (f, u, off, w, d) => keep.length && [0, 0.25, 0.5, 0.75, 1].some(a => [0, 0.25, 0.5, 0.75, 1].some(b => { const p = f.pt(u - w / 2 + w * a, off + d * b); return keep.some(k => { const uu = k.f.uOf(p), nn = k.f.nOf(p); return uu > k.u0 && uu < k.u1 && nn > -0.05 && nn < k.d; }); }));
  const inRoom = (f, u, off, w, d) => [[u - w / 2, off], [u + w / 2, off], [u - w / 2, off + d], [u + w / 2, off + d], [u, off + d / 2]].every(([uu, ww]) => { const q = f.pt(Math.min(Math.max(uu, 0.03), f.len - 0.03), ww + 0.02); return Lights.inside(shape, q); });
  const put = (f, obj, u, off, w, d) => { if (u - w / 2 < -0.01 || u + w / 2 > f.len + 0.01 || !inRoom(f, u, off, w, d) || blocked(f, u, off, w, d)) return null; obj.userData.furn = true; return add(f.place(obj, u, off)); };
  const wrap = o => { const g = new THREE.Group(); g.add(o); return g; };
  const freeFor = (w, ww, d) => +!blocked(fr(w), w.len / 2, 0.02, Math.min(ww, w.len - 1.2), d);
  const alongU = (f, ww, d) => { for (const k of [0, -0.4, 0.4, -0.8, 0.8, -1.2, 1.2, ww / 2 + 0.08 - f.len / 2, f.len / 2 - ww / 2 - 0.08]) { const u = f.len / 2 + k; if (u - ww / 2 >= 0.05 && u + ww / 2 <= f.len - 0.05 && !blocked(f, u, 0.02, ww, d) && inRoom(f, u, 0.02, ww, d)) return u; } return null; };
  const doorOn = (w, u) => { if (!OPN && w && w.len >= 1.2) { u = clamp(u, 0.55, w.len - 0.55); if (put(fr(w), door(), u, 0, 0.95, 0.05)) (w.doors = w.doors || []).push([u - 0.47, u + 0.47]); } };
  const fmode = (room.furn && room.furn.mode) || 'auto', furnObjs = new Map();
  if (fmode !== 'auto') {
    // «Без мебели» или своя расстановка мастера; окно и дверь остаются
    if (fmode === 'own') (room.furn.items || []).forEach(it => { const g = makeItem(it); if (g) { add(g); furnObjs.set(it.id, g); } });
    if (opp) doorOn(opp, opp.len - 0.75);
  } else if (kind === 'hall' && sides.length >= 2) {
    // диван — к стене, где нет двери и проёма; если по центру мешает дверь — сдвигаем вдоль стены
    const two = sides.slice().sort((p, q) => (freeFor(q, 2.4, 0.95) - freeFor(p, 2.4, 0.95)) || (q.len - p.len)).slice(0, 2);
    let s1 = two[0], sl = 0, su = null;
    for (const w of two) { const f = fr(w); let l = Math.min(2.4, w.len - 1.2), u = l >= 1.4 ? alongU(f, l, 0.95) : null; for (const k of [1.9, 1.6]) if (u == null && l > k) { l = k; u = alongU(f, l, 0.95); } if (u != null) { s1 = w; sl = l; su = u; break; } }
    const s2 = two.find(w => w !== s1), f1 = fr(s1), f2 = fr(s2);
    if (su != null && put(f1, sofa(sl), su, 0.02, sl, 0.95)) {
      const art = picture(0.9, 0.6, 0); art.position.y = 1.55; add(f1.place(art, su, 0));
      put(f1, wrap(rug(2.4, 1.7, '#c9bba5')), su, 0.6, 2.4, 1.7);
      const ct = phModel('modern_coffee_table_01', { center: true, lite: coffeeTable }); ct.rotation.y = Math.PI / 2; put(f1, wrap(ct), su, 1.65, 1.2, 0.6);
      if (Q.hi) { const p = thing('stol'); p.rotation.y = 0.15; p.position.y = 0.39; put(f1, wrap(p), su, 1.65, 0.1, 0.1); } else if (Q.models) { const p4 = phModel('potted_plant_04', { y: 0.27, center: true }); p4.position.set(0, 0.39, 0.15); put(f1, wrap(p4), su, 1.65, 0.1, 0.1); }
    }
    const tl = Math.min(2.0, s2.len - 1.4), tu = tl >= 1.2 ? alongU(f2, tl, 0.5) : null; if (tu != null) put(f2, tvWall(tl), tu, 0.01, tl, 0.5);
    put(fr(winWall), plant(1.1), winWall.len - 0.45, 0.2, 0.5, 0.5);
    if (Q.models) { const fw = fr(winWall), near0 = distW(s1, fw.pt(0, 0)) < 0.1, ac = phModel('modern_arm_chair_01', { center: true }), wa = wrap(ac), sd = near0 ? 1 : -1; ac.rotation.y = -0.75 * sd; // кресло — у торца журнального стола, лицом к нему; в тесной комнате — в углу у окна
      if (!(winWall.len >= 3.4 && su != null && s1.len / 2 > 1.7 && put(fw, wa, near0 ? 1.62 : winWall.len - 1.62, 0.8, 0.8, 0.8))) { ac.rotation.y = -0.6; put(fw, wa, 0.8, 0.35, 0.9, 0.9); } }
    if (opp) doorOn(opp, opp.len - 0.75);
  } else if (kind === 'bed' && sides.length >= 2) {
    const [s1, s2] = sides.slice().sort((p, q) => (freeFor(q, 1.9, 2.25) - freeFor(p, 1.9, 2.25)) || (q.len - p.len)); const f1 = fr(s1), f2 = fr(s2);
    if (s1.len >= 2.3 && put(f1, bed(), s1.len / 2, 0.006, 1.9, 2.25)) {
      put(f1, nightstand(night), s1.len / 2 - 1.3, 0.02, 0.5, 0.45); put(f1, nightstand(night), s1.len / 2 + 1.3, 0.02, 0.5, 0.45);
      const a1 = picture(0.5, 0.65, 1), a2 = picture(0.5, 0.65, 0); a1.position.y = a2.position.y = 1.6; add(f1.place(a1, s1.len / 2 - 0.33, 0)); add(f1.place(a2, s1.len / 2 + 0.33, 0));
      put(f1, wrap(rug(2.6, 1.9, '#e9e2d6')), s1.len / 2, 1.0, 2.6, 1.9);
    }
    const wl = Math.min(2.2, s2.len - 1.4);
    if (wl >= 1.0) { const o0 = f2.pt(0, 0), cornerIsOpp = opp && distW(opp, o0) < 0.1; put(f2, wardrobe(wl), cornerIsOpp ? wl / 2 + 0.05 : s2.len - wl / 2 - 0.05, 0.006, wl, 0.6); }
    { const fw = fr(winWall), far = Lights.distToEdges([s1.a, s1.b], fw.pt(0.45, 0.45)) > Lights.distToEdges([s1.a, s1.b], fw.pt(winWall.len - 0.45, 0.45)) ? 0.45 : winWall.len - 0.45; put(fw, plant(1.35), far, 0.2, 0.5, 0.5); }
    if (opp) { const o0 = fr(opp).pt(0, 0), nearS1 = distW(s1, o0) < 0.1; doorOn(opp, opp.len / 2 + (nearS1 ? 0.3 : -0.3)); }
  } else if (kind === 'kit') {
    const kw = (opp && opp.len >= 1.8 ? opp : null) || sides.filter(w => w.len >= 1.8).sort((p, q) => q.len - p.len)[0];
    if (kw) {
      const f = fr(kw), vu = vent ? f.uOf(vent) : kw.len / 2, frg = kw.len >= 2.6, klen = kw.len - (frg ? 0.68 : 0.05), kc = (frg ? 0.68 : 0.025) + klen / 2;
      put(f, kitchen(klen, clamp(vu - kc + 0.95, -klen / 2 + 0.3, klen / 2 - 0.3), clamp(vu - kc, -klen / 2 + 0.3, klen / 2 - 0.3)), kc, 0.006, klen, 0.62);
      if (frg) put(f, fridge(), 0.33, 0.006, 0.62, 0.66);
    }
    const fw = fr(winWall); if (!put(fw, diningSet(), winWall.len / 2, 1.05, 1.2, 1.5)) put(fw, diningSet(), winWall.len / 2, 0.45, 1.2, 1.5);
    const sd = sides.find(w => w !== kw); if (sd) doorOn(sd, sd.len - 0.7); if (sd && Q.hi) { const f = fr(sd), u = [0.9, sd.len / 2, 1.4, sd.len - 1.7].find(x => x > 0.3 && x < sd.len - 0.3 && !sd.holes.some(h => { const us = holePts(h).map(p => p[0]); return x > Math.min(...us) - 0.25 && x < Math.max(...us) + 0.25; }) && !(sd.doors || []).some(([a, b]) => x > a - 0.25 && x < b + 0.25)); if (u !== undefined) { const c = thing('chasy'); c.position.y = 1.85; add(f.place(c, u, 0)); } }
    put(fw, plant(0.9), winWall.len - 0.4, 0.15, 0.5, 0.5);
  } else if (opp) doorOn(opp, opp.len - 0.75);
  // ---- стены, плинтус
  const skirt = setSkirt(new THREE.MeshStandardMaterial(), fkey), skirting = (w, f) => { // без плинтуса поперёк двери, арки и балкона
    const cut = w.holes.map(h => holePts(h)).filter(q => Math.min(...q.map(p => p[1])) < 0.1).map(q => { const us = q.filter(p => p[1] < 0.1).map(p => p[0]); return [Math.min(...us), Math.max(...us)]; }).concat((w.doors || [])).sort((a, b) => a[0] - b[0]);
    const g = new THREE.Group(), e = RL ? 0.006 : 0, end = (a, b) => { if (b - a > 0.03) g.add(sweep([[a, 0], [b, 0]], false, skirtProf(), skirt)); }; const out = p => W.some(o => { if (o === w) return false; const t = Math.hypot(o.a.x - p.x, o.a.y - p.y) < 0.02 ? o.b : Math.hypot(o.b.x - p.x, o.b.y - p.y) < 0.02 ? o.a : null; return t && (t.x - p.x) * w.nx + (t.y - p.y) * w.nz < -0.02; }); // наружный угол: плинтус заходит за угол, чтобы не было щели
    let u = out(w.a) ? -0.0145 : e; cut.forEach(([a, b]) => { end(u, a); u = Math.max(u, b); }); end(u, w.len + (out(w.b) ? 0.0145 : -e)); add(f.place(g, 0, 0));
  };
  W.forEach(w => { const f = fr(w), sh = new THREE.Shape([new THREE.Vector2(-0.3, -0.3), new THREE.Vector2(w.len + 0.3, -0.3), new THREE.Vector2(w.len + 0.3, H + 0.3), new THREE.Vector2(-0.3, H + 0.3)]); w.holes.forEach(h => sh.holes.push(new THREE.Path(holePts(h).map(([x, y]) => new THREE.Vector2(x, y))))); if (!RL) { const shell = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: false }), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); shell.castShadow = true; shell.userData.ptHide = true; shell.position.y = 0; add(f.place(shell, 0, -0.27)); } const m = wallWithHoles(w.len, w.holes, wallMat); m.position.y = 0; add(f.place(m, 0, 0)); if (RL) RL.charts.push({ kind: 'wall', mesh: m, w, f }); skirting(w, f); });
  // розетки у пола и выключатель у двери
  if (Q.hi && fmode !== 'off') W.forEach(w => { const f = fr(w), free = (u, y, r) => u > r + 0.05 && u < w.len - r - 0.05 && !w.holes.some(h => { const q = holePts(h), us = q.map(p => p[0]); return u > Math.min(...us) - r && u < Math.max(...us) + r; }) && !(w.doors || []).some(([a, b]) => u > a - 0.03 - r && u < b + 0.03 + r), one = (o, u, y) => { o.position.y = y; add(f.place(o, u, 0)); };
    (w.doors || []).forEach(([a, b]) => { const u = [b + 0.15, a - 0.15].find(x => free(x, 0.9, 0.05)); if (u !== undefined) one(socket(1, 2), u, 0.9); });
    if (w === winWall || w.len < 1.6 || kind === 'kit') return; const u = [0.34, w.len - 0.34].find(x => free(x, 0.3, 0.08)); if (u !== undefined) one(socket(2), u, 0.3);
  });
  // ---- профиль
  const glow = glowTex(), ledLights = [];
  // светодиодная лента у стены: ровная полоса света вдоль стены вниз
  const led = (w, le, fl) => { const off = fl ? 0.045 : 0.028, y = H - (fl ? 0.045 : 0.012), dl = Math.hypot(w.nx * 0.5, 0.87), t = 0.02 / w.len, P0 = k => [w.a.x + (w.b.x - w.a.x) * k + w.nx * off, y, w.a.y + (w.b.y - w.a.y) * k + w.nz * off]; rl(le, { type: 2, p: P0(t), q: P0(1 - t), d: fl ? [w.nx * 0.5 / dl, -0.87 / dl, w.nz * 0.5 / dl] : [w.nx * 0.18, -0.98, w.nz * 0.18], w: [w.nx * 0.012, 0, w.nz * 0.012], I: 2.3 / Math.PI * 1.35, c: linc(0xffe0b0), tmin: 0.02 }); };
  const addN = m => { m.userData.noOcc = true; scene.add(m); return m; }; // мелочь у потолка: теней не даёт
  W.forEach(w => {
    const i = w.i, a = w.a, b = w.b, nx = w.nx, nz = w.nz, len = w.len, mid = w.mid;
    const pr = by[R.wallProfile(room, i)], look = pr && pr.category === 'PROFILE' ? pr.look : 'STANDARD';
    const ia = { x: a.x + nx * 0.015, y: a.y + nz * 0.015 }, ib = { x: b.x + nx * 0.015, y: b.y + nz * 0.015 };
    if (look === 'FLOATING') {
      const le = swE('led', 'led'), strip = boxAlong(ia, ib, 0.02, 0.02, H - 0.03, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffe0b0, emissiveIntensity: night ? 5 : 0.6 })); scene.add(strip); le.objs.push(strip); strip.userData.sw = le; strip.userData.noOcc = true;
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.9), new THREE.MeshBasicMaterial({ color: night ? 0xffcf88 : 0xfff2dc, map: glow, transparent: true, opacity: night ? 0.65 : 0.12, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      gl.position.set(mid.x + nx * 0.004, H - 0.45, mid.y + nz * 0.004); gl.lookAt(mid.x + nx, H - 0.45, mid.y + nz); gl.userData.ptHide = true; if (!RL) scene.add(gl); le.vis.push(gl);
      if (night) ledLights.push([w, le]); if (RL && night) led(w, le, 1);
    } else if (look === 'SHADOW') {
      // теневой профиль со светодиодной лентой: светится сам зазор, свет ложится на стену сверху вниз; клавишей гаснет — снова тёмная щель
      const le = swE('led', 'led'), gap = boxAlong(ia, ib, 0.03, 0.012, H - 0.006, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 1, emissive: 0xffe0b0, emissiveIntensity: night ? 5 : 0.5 })); scene.add(gap); le.objs.push(gap); gap.userData.sw = le; gap.userData.noOcc = true;
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.7), new THREE.MeshBasicMaterial({ color: night ? 0xffcf88 : 0xfff2dc, map: glow, transparent: true, opacity: night ? 0.7 : 0.1, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      gl.position.set(mid.x + nx * 0.004, H - 0.35, mid.y + nz * 0.004); gl.lookAt(mid.x + nx, H - 0.35, mid.y + nz); gl.userData.ptHide = true; if (!RL) scene.add(gl); le.vis.push(gl);
      if (night) ledLights.push([w, le]); if (RL && night) led(w, le, 0);
    }
    else addN(boxAlong(ia, ib, 0.03, 0.035, H - 0.018, new THREE.MeshStandardMaterial({ color: look === 'BAGUETTE_INSERT' ? 0xf2f2f2 : 0xffffff, roughness: 0.6 })));
  });
  // ---- свет
  const spots = [], points = []; let halo = null;
  room.lights.forEach(l => {
    const p = by[l.id]; if (!p) return; const x = l.x, z = l.y; const g = new THREE.Group();
    g.userData.noOcc = true; if (p.look === 'VENT') { const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 32), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.6, roughness: 0.3 })); r.rotation.x = Math.PI / 2; g.add(r); const grill = new THREE.Mesh(new THREE.CircleGeometry(0.095, 32), new THREE.MeshStandardMaterial({ color: 0x333333 })); grill.rotation.x = Math.PI / 2; grill.position.y = 0.002; g.add(grill); }
    else {
      const par = Fx3D.params(p), key = Fx3D.pick(p, (opts.models || {})[p.id]), lc = Fx3D.lightColor(par.kelvin), ch = Fx3D.isChandelier(p);
      if (Fx3D.mesh(key).ph) keys.push(key);
      fixture(g, key, par, night, lc);
      const e = swE(ch ? 'ch' : 'sp', swKey('l', l.x, l.y)); e.objs.push(g); g.userData.sw = e;
      // софит: широкий мягкий луч, как у настоящих GX53/LED (≈600 лм), двойной — вдвое больше
      g.userData.fix = true; if (RL && night) { const md = ch && Fx3D.mesh(key), dn = ch && DOWN[key], k = md && par.diam ? par.diam / md.d0 : 1; if (dn) { md.glows.forEach(([v]) => rl(e, { type: 0, p: [x + v[0] * k, H - 0.03, z + v[1] * k], ...cone(dn[0], dn[1], dn[2], 1), r: dn[3], c: linc(lc), fix: g })); if (dn[4]) rl(e, { type: 1, p: [x, H - 0.12, z], I: dn[4], r: 0.16, c: linc(lc), fix: g, tmin: 0.02 }); } else rl(e, ch ? { type: 1, p: [x, H - 0.5, z], I: 2.6, r: 0.2, c: linc(lc), fix: g, ch: true, tmin: 0.02 } : { type: 0, p: [x, H - 0.008, z], ...cone((p.look === 'SPOT_DOUBLE' ? 5.4 : p.look === 'BH10' ? 3.4 : 3.0) * 1.529, 72, 42, 1), r: 0.042, c: linc(lc), fix: g }); }
      if (ch) points.push([x, H - 0.5, z, lc, 1, e]);
      else {
        spots.push([x, z, lc, 0.95, p.look === 'SPOT_DOUBLE' ? 5.4 : p.look === 'BH10' ? 3.4 : 3.0, 0.5, e]);
        // как на фото настоящих работ: вокруг горящего софита на полотне мягкий светлый ореол
        if (night) { const hl = new THREE.Mesh(new THREE.CircleGeometry(p.look === 'SPOT_DOUBLE' ? 0.3 : 0.2, 32), new THREE.MeshBasicMaterial({ color: lc, map: halo || (halo = haloTex()), transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending })); hl.rotation.x = Math.PI / 2; hl.position.set(0, -0.003, 0); hl.userData.ptHide = true; if (!RL) g.add(hl); e.vis.push(hl); }
      }
    }
    g.position.set(x, H, z); g.userData.id = p.id; scene.add(g); picks.push(g);
  });
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.5 });
  (room.tracks || []).forEach(t => {
    const p = by[t.trackId]; if (!p || t.pts.length < 2 || p.category === 'CURTAIN') return;
    const segs = Trk.segs(t), surface = p.look === 'TRACK_SURFACE';
    const te = swE(p.look === 'LIGHT_LINE' ? 'ln' : 'tr', swKey('t', t.pts[0].x, t.pts[0].y));
    segs.forEach(([a, b]) => {
      if (p.look === 'LIGHT_LINE') {
        // световая линия как на фото реальных работ: яркая ровная полоса ~4,5 см, светит только вниз — мягкими широкими лучами
        // по всей длине (раньше лампа-точка под полотном у середины давала светлое пятно на потолке)
        const lm = boxAlong(a, b, 0.045, 0.01, H - 0.004, lamp(night ? 6 : 1)); scene.add(lm); te.objs.push(lm); lm.userData.sw = te; lm.userData.noOcc = true;
        const len = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.min(4, Math.round(len / 1.3)));
        if (RL && night) rl(te, { type: 2, p: [a.x, H - 0.012, a.y], q: [b.x, H - 0.012, b.y], w: [-(b.y - a.y) / len * 0.022, 0, (b.x - a.x) / len * 0.022], I: 4.5 * 1.097 / Math.PI, c: linc(0xfff1d0) });
        for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; spots.push([a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 0xfff1d0, 1.2, 4.5 * len / n, 1, te]); }
      } else addN(boxAlong(a, b, surface ? 0.03 : 0.02, surface ? 0.04 : 0.012, H - (surface ? 0.02 : 0.006), black));
    });
    const lp = by[t.lampId]; if (!lp || p.look === 'LIGHT_LINE') return;
    Trk.lampPoints(t).forEach(([q, d]) => {
      const g = new THREE.Group();
      if (lp.look === 'LINEAR') { g.add(boxAlong({ x: -d[0] * 0.15, y: -d[1] * 0.15 }, { x: d[0] * 0.15, y: d[1] * 0.15 }, 0.025, 0.02, -0.04, black)); g.add(boxAlong({ x: -d[0] * 0.14, y: -d[1] * 0.14 }, { x: d[0] * 0.14, y: d[1] * 0.14 }, 0.02, 0.004, -0.051, lamp(night ? 6 : 0.8))); spots.push([q.x, q.y, 0xfff1d0, 1.15, 5, 1, te]); if (RL && night) rl(te, { type: 2, p: [q.x - d[0] * 0.14, H - 0.056, q.y - d[1] * 0.14], q: [q.x + d[0] * 0.14, H - 0.056, q.y + d[1] * 0.14], w: [-d[1] * 0.01, 0, d[0] * 0.01], I: 5 * 1.01 / 0.28 / Math.PI, c: linc(0xfff1d0) }); }
      else { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 20), black); c.position.y = -0.08; g.add(c); const e = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.005, 20), lamp(night ? 3 : 0.8)); e.position.y = -0.142; g.add(e); spots.push([q.x, q.y, 0xfff1d0, 0.42, 12, 0.7, te]); if (RL && night) rl(te, { type: 0, p: [q.x, H - 0.146, q.y], I: 12, r: 0.02, co: Math.cos(0.44), ci: Math.cos(0.12), pw: 0, c: linc(0xfff1d0) }); }
      g.position.set(q.x, H, q.y); g.userData.id = lp.id; g.userData.sw = te; g.userData.noOcc = g.userData.fix = true; te.objs.push(g); scene.add(g); picks.push(g);
    });
  });
  // ---- подшторники и шторы
  const fabric = pbr('rough_linen', 0.5, { gray: true, color: kind === 'bed' ? 0x7c8a8f : 0xd3c2a6, side: THREE.DoubleSide }), tulle = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 1, side: THREE.DoubleSide, depthWrite: false });
  rails.forEach(pts => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 0.1) continue;
      addN(boxAlong(a, b, 0.06, 0.03, H - 0.015, new THREE.MeshStandardMaterial({ color: 0xf5f5f5 })));
      const mk = Q.tess ? (frac, amp, freq) => drape(len * frac, H - 0.06, amp, freq, i * 7 + frac * 3) : (frac, amp, freq) => { const geo = new THREE.PlaneGeometry(len * frac, H - 0.06, Math.max(16, Math.round(len * frac * 30)), 1); const pos = geo.attributes.position, uv = geo.attributes.uv; for (let k = 0; k < pos.count; k++) { uv.setXY(k, pos.getX(k), pos.getY(k)); pos.setZ(k, Math.sin(pos.getX(k) * freq) * amp); } geo.computeVertexNormals(); return geo; };
      const rot = -Math.atan2(b.y - a.y, b.x - a.x);
      if (Q.hi) {
        const c0 = Lights.center(shape), sd = Math.sin(rot) * (c0.x - (a.x + b.x) / 2) + Math.cos(rot) * (c0.y - (a.y + b.y) / 2) < 0 ? -1 : 1; // портьера — со стороны комнаты, тюль — ближе к окну
        const pl = (o, t, dz) => { o.position.set(a.x + (b.x - a.x) * t, 0.012, a.y + (b.y - a.y) * t); o.rotation.y = rot; o.translateZ(dz * sd); scene.add(o); };
        const tl = drapeHi('tyl', 2.4, len, H - 0.045, tulle, i); tl.userData.noOcc = true; pl(tl, 0.5, -0.008);
        [[0, 0.2], [0.8, 1]].forEach(([t0, t1], k) => { const o = drapeHi('sht', 0.6, len * (t1 - t0), H - 0.04, fabric, k); o.userData.cq = 1.1; pl(o, (t0 + t1) / 2, 0.082); }); continue;
      }
      const tm = new THREE.Mesh(mk(1, 0.02, 30), tulle); tm.position.set((a.x + b.x) / 2, (H - 0.06) / 2 + 0.01, (a.y + b.y) / 2); tm.rotation.y = rot; tm.translateZ(0.02); tm.userData.noOcc = true; scene.add(tm);
      [[0, 0.2], [0.8, 1]].forEach(([t0, t1]) => { const m = new THREE.Mesh(mk(t1 - t0, 0.045, 18), fabric); m.castShadow = m.receiveShadow = true; m.userData.cq = 1.8; const tc = (t0 + t1) / 2; m.position.set(a.x + (b.x - a.x) * tc, (H - 0.06) / 2 + 0.01, a.y + (b.y - a.y) * tc); m.rotation.y = rot; m.translateZ(-0.025); scene.add(m); });
    }
  });
  // ---- освещение сцены
  const pm = opts.pmrem; scene.environment = pm; scene.environmentIntensity = night ? 0.03 : 0.3;
  if (RL) dayLights(); else if (!night) {
    scene.add(new THREE.HemisphereLight(0xfff6ea, 0xb89a78, hasWin ? 0.55 : 0.9));
  }
  if (!RL && !night && hasWin) {
    const wc = winWall.mid, sunPos = new THREE.Vector3(wc.x - winWall.nx * 5 + winWall.nz * 1.6, 1.6 + 3.4, wc.y - winWall.nz * 5 - winWall.nx * 1.6);
    const sun = new THREE.DirectionalLight(0xffe9c8, 7); sun.position.copy(sunPos); sun.target.position.set(wc.x + winWall.nx * 2.35 - winWall.nz * 0.75, 0, wc.y + winWall.nz * 2.35 + winWall.nx * 0.75); scene.add(sun, sun.target);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -6; sc.right = sc.top = 6; sc.near = 0.5; sc.far = 20; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
    // мягкий свет от окна
    const sky = new THREE.SpotLight(0xdbe8ff, 18, 0, 1.2, 1, 1.4); sky.position.set(wc.x + winWall.nx * 0.1, 1.7, wc.y + winWall.nz * 0.1); sky.target.position.set(wc.x + winWall.nx * 3, 0.6, wc.y + winWall.nz * 3); scene.add(sky, sky.target);
  }
  if (night) {
    // НОЧЬ — свет как в жизни: каждый светильник даёт свой световой поток (люмены), прямой свет — от самих светильников (с тенями),
    // а свет, отражённый от потолка, стен и пола, считается по формуле многократных отражений: E = Φ·ρ / (S·(1−ρ)).
    // Масштаб: 1 ед. потока ≈ 160 лм (софит GX53 ≈ 600 лм, люстра ≈ 5000 лм, LED-профиль ≈ 300 лм/м).
    // 1 ед. потока ≈ 130 лм: софит ≈ 600 лм, люстра ≈ 4000 лм, стаканчик на треке ≈ 450 лм узким лучом, LED-профиль ≈ 300 лм/м
    const maxShadow = opts.shadows ?? 6; let sh = 0, flux = 0;
    if (RL) spots.forEach(([, , , ang, I, pen, e]) => { e.flux += I * 2 * Math.PI * (1 - Math.cos(ang * (1 - pen / 2))); }); else spots.forEach(([x, z, c, ang, I, pen, e]) => {
      const sp = new THREE.SpotLight(c, I, 0, ang, pen, 2); sp.position.set(x, H - 0.03, z); sp.target.position.set(x, 0, z); scene.add(sp, sp.target);
      if (sh < maxShadow) { sp.castShadow = true; sp.shadow.mapSize.set(512, 512); sp.shadow.bias = -0.0006; sp.shadow.radius = 3; sp.shadow.camera.near = 0.05; sh++; }
      e.lights.push([sp, I]); e.flux += I * 2 * Math.PI * (1 - Math.cos(ang * (1 - pen / 2)));
    });
    points.forEach(([x, y, z, c, k, e]) => { if (RL) { e.flux += 2.6 * k * 4 * Math.PI; return; } const pl = new THREE.PointLight(c, 2.6 * k, 0, 2); pl.position.set(x, y, z); if (k === 1) { pl.castShadow = true; pl.shadow.mapSize.set(512, 512); pl.shadow.bias = -0.002; pl.shadow.radius = 4; } scene.add(pl); e.lights.push([pl, 2.6 * k]); e.flux += 2.6 * k * 4 * Math.PI; });
    // подсветка профиля: видимый свет — ровная полоса свечения на стене, а в комнату она даёт только рассеянный (отражённый) свет —
    // отдельные лампы-точки давали светлые пятна на полотне, которых в жизни нет
    ledLights.forEach(([w, e]) => { e.flux += 2.3 * w.len; });
    if (kind === 'bed') scene.traverse(o => { if (o.material && o.material.emissiveIntensity === 1.2 && o.geometry.type === 'CylinderGeometry') { const wp = new THREE.Vector3(); o.getWorldPosition(wp); if (RL) { rl(null, { type: 1, p: [wp.x, wp.y, wp.z], I: 1.6, r: 0.07, c: linc(0xffc985) }); o.userData.noOcc = true; } else { const pl = new THREE.PointLight(0xffc985, 1.6, 0, 2); pl.position.copy(wp); scene.add(pl); } flux += 1.6 * 4 * Math.PI * 0.6; } });
    // отражённый свет: потолок, стены, пол — по их цвету
    const Af = Math.max(1, Geo.area(shape)), Aw = W.reduce((t, w) => t + w.len, 0) * H, A = 2 * Af + Aw, lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const rhoC = clamp(lum(col) * 0.9, 0.03, 0.9), unit = c => c.clone().multiplyScalar(1 / Math.max(c.r, c.g, c.b, 1e-3));
    const hemi = new THREE.HemisphereLight(0xfff0de, 0xffe6cc, 0); if (!RL) scene.add(hemi);
    my3.relight = (wh, fk) => {
      const wc = new THREE.Color(wh), rhoW = clamp(lum(wc) * 0.88, 0.03, 0.9), rhoF = floorRho(fk), rho = (Af * rhoC + Aw * rhoW + Af * rhoF) / A;
      let F = flux; SWE.forEach(e => { if (e.on) F += e.flux; });
      const Eind = F * rho / (A * (1 - rho)), Efl = F * 0.7 / Af + Eind;
      hemi.intensity = Eind;
      // свет сверху (на пол) — от потолка и стен, снизу (на потолок) — от пола и стен: берёт их оттенок
      hemi.color.set(0xfff0de).lerp(unit(wc), 0.35); hemi.groundColor.set(0xffe6cc).lerp(unit(floorAvg(fk)), 0.45).lerp(unit(wc), 0.25);
      // глаз привыкает к свету лишь отчасти: светильников мало — комната темнее, много — ярче
      return 1.05 * clamp(Math.pow(6 / Math.max(Efl, 0.05), 0.35), 0.85, 1.8);
    };
  }
  // выключатель: свет и свечение плафонов гаснут без перестройки сцены
  my3.swApply = isOn => SWE.forEach(e => {
    const on = !!isOn(e.t, e.k); e.on = on; e.lights.forEach(([L, I]) => { L.intensity = on ? I : 0; }); e.vis.forEach(o => { o.visible = on; }); if (RL) return;
    e.objs.forEach(o => o.traverse(m => {
      if (!m.isMesh || !m.material || m.material.emissiveIntensity === undefined) return;
      if (m.userData.ei === undefined) { if (!(m.material.emissiveIntensity > 0)) return; m.material = m.material.clone(); m.userData.ei = m.material.emissiveIntensity; }
      m.material.emissiveIntensity = on ? m.userData.ei : 0;
    }));
  });
  if (RL) realCharts(RL, { shape, floor, fkey, wallMat, wallHex, col });
  return { scene, keys, reflector, picks, real: RL, win: winAt, furnObjs, fmode, walls: W, look: { wallMat, skirt, floor, kind, fkey, wallHex, relight: my3.relight, sw: { groups: SWG, SW, entries: SWE, apply: my3.swApply } } };
}


// ================== карты света для real3d.js ==================
// сила света направленной лампы по её потоку: угол среза, где начинается спад, степень (градусы)
// люстры с глухим плафоном светят только вниз, плоские — вниз и чуть вбок: поток на лампу, угол, начало спада, радиус, слабый боковой свет
const DOWN = { c_cone: [15, 66, 40, 0.05], c_dome: [17, 74, 46, 0.06], c_trio: [7, 72, 44, 0.04], c_linear: [6, 82, 50, 0.05], c_dish: [24, 88, 45, 0.16, 0.2], c_square: [28, 88, 45, 0.2, 0.2] };
function cone(flux, co, ci, pw) { const c0 = Math.cos(co * Math.PI / 180), c1 = Math.cos(ci * Math.PI / 180); let s = 0; for (let i = 0; i < 400; i++) { const c = (i + 0.5) / 400, t = clamp((c - c0) / (c1 - c0), 0, 1); s += t * t * (3 - 2 * t) * Math.pow(c, pw) / 400; } return { I: flux / (2 * Math.PI * s), co: c0, ci: c1, pw }; }
// материал пола для карты: текстуры, оттенок, сколько света отражает
function floorSpec(key) {
  const p = floorParse(key) || floorParse('parquet'), F = p.F, o = p.o, av = floorAvg(key); const t = f => tex(F.tex + f, F.size, f === '_diff.jpg');
  return { key, map: t('_diff.jpg'), nrm: t('_nor.jpg'), arm: t('_arm.jpg'), ns: 1, rough: F.rough, size: F.size, rho: (l => [av.r, av.g, av.b].map(v => v + (l - v) * 0.35))(0.2126 * av.r + 0.7152 * av.g + 0.0722 * av.b), tint: o ? (() => { const c = new THREE.Color(o.m || '#ffffff').multiplyScalar(Math.pow(o.b ?? 1, 2.2)); return new THREE.Vector4(c.r, c.g, c.b, o.s ?? 1); })() : null };
}
const wallRho = hex => { const c = new THREE.Color(hex), k = 0.88; return [c.r * k, c.g * k, c.b * k]; };
function realCharts(RL, { shape, floor, fkey, wallHex, col }) {
  const xs = shape.map(p => p.x), ys = shape.map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), lu = Math.max(...xs) - x0, lv = Math.max(...ys) - y0, IN = 0.012;
  // точка внутри комнаты; чуть снаружи — подвинуть внутрь, далеко — не считать
  const spot = (u, v, tol) => { const p = { x: x0 + u, y: y0 + v }, ins = Lights.inside(shape, p); let best = null; for (let i = 0; i < shape.length; i++) { const a = shape[i], b = shape[(i + 1) % shape.length], ex = b.x - a.x, ey = b.y - a.y, L = Math.hypot(ex, ey); if (L < 1e-6) continue; const t = clamp(((p.x - a.x) * ex + (p.y - a.y) * ey) / (L * L), 0, 1), qx = a.x + ex * t, qy = a.y + ey * t, d = Math.hypot(p.x - qx, p.y - qy); if (!best || d < best.d) best = { d, qx, qy, nx: -ey / L, ny: ex / L }; } if (ins && best.d >= IN) return [u, v]; if (!ins && best.d > tol) return null; for (const k of [1, -1]) { const q = { x: best.qx + best.nx * IN * k, y: best.qy + best.ny * IN * k }; if (Lights.inside(shape, q)) return [q.x - x0, q.y - y0]; } return null; };
  const fs = floorSpec(fkey); fs.map; RL.floorC = { value: new THREE.Color(1, 1, 1) }; RL.wallC = { value: new THREE.Color(wallHex) }; RL.ceilC = { value: col.clone().multiplyScalar(0.93) };
  const out = [{ kind: 'floor', mesh: floor, o: [x0, 0, y0], u: [1, 0, 0], v: [0, 0, 1], n: [0, 1, 0], lu, lv, spot, rough: fs.rough, rho: fs.rho, mat: fs, size: fs.size, col: RL.floorC },
    { kind: 'ceil', mesh: RL.ceil.mesh, look: RL.ceil.look, o: [x0, H, y0], u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], lu, lv, spot, rough: RL.ceil.look === 'MATTE' ? 0.95 : 0.3, rho: [col.r * 0.9, col.g * 0.9, col.b * 0.9], mat: {}, col: RL.ceilC }];
  const wz = Q.hi ? 0.85 : 2.2, wt = f => tex(WALLT() + f, wz, f === '_gray.jpg'), wm = { map: wt('_gray.jpg'), nrm: wt('_nor.jpg'), arm: wt('_arm.jpg'), ns: Q.hi ? 0.7 : 0.35 };
  RL.charts.forEach(({ mesh, w }) => {
    mesh.updateMatrixWorld(true); const e = mesh.matrixWorld.elements, holes = w.holes.map(holePts), inP = (q, x, y) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > y) !== (q[j][1] > y) && x < (q[j][0] - q[i][0]) * (y - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
    const sp = (x, y, tol) => { for (const q of holes) { if (!inP(q, x, y)) continue; let b = null; for (let i = 0; i < q.length; i++) { const A = q[i], B = q[(i + 1) % q.length], ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey); if (L < 1e-6) continue; const t = clamp(((x - A[0]) * ex + (y - A[1]) * ey) / (L * L), 0, 1), X = A[0] + ex * t, Y = A[1] + ey * t, d = Math.hypot(x - X, y - Y); if (Y < 0.02 && ey === 0) continue; if (!b || d < b.d) b = { d, X, Y }; } if (!b || b.d > tol) return null; const k = (b.d + IN) / Math.max(b.d, 1e-5); return b.d < 1e-5 ? null : [x + (b.X - x) * k, y + (b.Y - y) * k]; } return [x, y]; };
    out.push({ kind: 'wall', mesh, o: [e[12], 0, e[14]], u: [e[0], e[1], e[2]], v: [0, 1, 0], n: [w.nx, 0, w.nz], lu: w.len, lv: H, spot: sp, rough: 0.9, rho: wallRho(wallHex), mat: wm, size: wz, col: RL.wallC });
  });
  RL.charts = out;
}
// ================== открытие в приложении ==================
const LEVELS = {
  max: { tex: true, models: true, ao: true, bloom: true, dpr: 2, sun: 2048, spot: 512, shadows: 6, msaa: 4 },
  good: { tex: true, models: true, ao: false, bloom: true, dpr: 1.5, sun: 1024, spot: 512, shadows: 3, msaa: 2 },
  lite: { tex: false, models: false, ao: false, bloom: false, dpr: 1, sun: 1024, spot: 256, shadows: 2, msaa: 0 },
};
// «Авто» помнит, как телефон справился: не успевал даже на мелком кадре — в следующий раз откроется уровень легче
const ORD = ['lite', 'good', 'max'];
function learned(v) { try { if (v) localStorage.setItem('ptlk.3dauto', v); else return ORD.indexOf(localStorage.getItem('ptlk.3dauto')); } catch (e) { } return -1; }
export function autoLevel(hint) { const a = ORD.indexOf(guessLevel(hint)), m = learned(); return ORD[m >= 0 ? Math.min(a, m) : a]; }
// видеокарта из простых (Adreno 610, Mali-G52…): «Максимум» ей не по силам, сколько бы памяти ни было
let GPU = null;
const gpuName = g => { const e = g && g.getExtension('WEBGL_debug_renderer_info'); return String(g ? g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) : ''); };
function weakGPU(gl) { // gl — уже открытый видеоконтекст: лишний ради проверки не заводим
  if (GPU === null) try { if (gl) GPU = gpuName(gl); else { const g = document.createElement('canvas').getContext('webgl2'); GPU = gpuName(g); const x = g && g.getExtension('WEBGL_lose_context'); x && x.loseContext(); } } catch (e) { GPU = ''; }
  return /Adreno[^0-9]*([1-5]\d\d|6[01]\d)\b|Mali-(4|T|G31|G51|G52)|PowerVR.*(GE8|SGX|G6)/i.test(GPU);
}
// бережём память: 0 — хватает; 1 — устройство до 4 ГБ (mem — сколько ГБ, говорит Android-приложение или браузер); 2 — закрывался сам даже «Лёгкий»
export function thriftOf(level, mem, last) { return last && level === 'lite' ? 2 : mem > 0 && mem <= 4.6 ? 1 : 0; }
// ---------- страховка от вылета (веб): пока комната строится, стоит метка; осталась с прошлого раза — страница закрылась сама
const LIVE = 'ptlk.3dlive', mem0 = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { } } };
let liveT = 0; const live = v => { clearTimeout(liveT); mem0.set(LIVE, v); };
const liveOff = () => { if (document.hidden !== false) live(null); }; if (typeof document !== 'undefined' && document.addEventListener) { document.addEventListener('visibilitychange', liveOff); window.addEventListener('pagehide', () => live(null)); }
export function died3D() { if (ctx) return null; const v = mem0.get(LIVE); if (v) { live(null); if (v === 'lite') mem0.set('ptlk.3dmin', '1'); } return v; }
function guessLevel(hint) {
  if (hint && LEVELS[hint]) return hint === 'max' && weakGPU() ? 'good' : hint;
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
  if (ios) return 'max'; // iPhone с iOS 16.4+ тянут полный режим
  const c = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (c >= 8 && mem >= 6 && !weakGPU()) return 'max';
  if (c >= 6 && mem >= 3) return 'good';
  return 'lite';
}
let ctx = null, NOREAL = false;
const freeMat = m => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); for (const k in m.uniforms || {}) { const t = m.uniforms[k].value; if (t && t.isTexture) t.dispose(); } if (!holdMat(m)) m.dispose(); }; // картинки материала — прочь из видеопамяти (сами файлы остаются в кэше)
// Точка съёмки «изнутри» — как на одобренных снимках: из угла комнаты на высоте глаз, взгляд по диагонали
// (видно потолок, стены, мебель и окно). Угол выбирается так, чтобы камера не попала в мебель и окно было в кадре.
function cornerView(shape, scene, win) {
  const n = shape.length, c = Lights.center(shape), furn = [];
  scene.traverse(o => { if (o.userData.furn) furn.push(new THREE.Box3().setFromObject(o).expandByScalar(0.12)); });
  const hitFurn = (x, y, z) => furn.some(bx => bx.containsPoint(new THREE.Vector3(x, y, z)));
  let best = null;
  for (let i = 0; i < n; i++) {
    const p = shape[i], a = shape[(i + n - 1) % n], b = shape[(i + 1) % n];
    const ua = { x: a.x - p.x, y: a.y - p.y }, ub = { x: b.x - p.x, y: b.y - p.y }, la = Math.hypot(ua.x, ua.y), lb = Math.hypot(ub.x, ub.y); if (la < 0.8 || lb < 0.8) continue;
    let bx = ua.x / la + ub.x / lb, by = ua.y / la + ub.y / lb; const bl = Math.hypot(bx, by); if (bl < 1e-3) continue; bx /= bl; by /= bl;
    for (const k of [0.5, 0.7, 0.95, 1.3]) {
      const e = { x: p.x + bx * k, y: p.y + by * k };
      if (!Lights.inside(shape, e) || Lights.distToEdges(shape, e) < 0.25 || hitFurn(e.x, 1.6, e.y) || hitFurn(e.x, 1.1, e.y)) continue;
      let dx = c.x - e.x, dy = c.y - e.y; const dl = Math.hypot(dx, dy); if (dl < 0.6) continue; dx /= dl; dy /= dl;
      const reach = Math.max(...shape.map(q => (q.x - e.x) * dx + (q.y - e.y) * dy));
      let score = reach - k * 0.8;
      // в кадре должна быть мебель комнаты (на кухне — гарнитур), а не пустая стена
      furn.forEach(bx => { const m = bx.getCenter(new THREE.Vector3()), fx = m.x - e.x, fy = m.z - e.y, fl = Math.hypot(fx, fy); if (fl > 0.9 && (fx * dx + fy * dy) / fl > 0.72) score += Math.min(0.6, bx.getSize(new THREE.Vector3()).length() * 0.25); });
      if (win) { const wx = win.x - e.x, wy = win.y - e.y, wl = Math.hypot(wx, wy) || 1, cos = (wx * dx + wy * dy) / wl; if (cos > 0.82) score += 1.6; else if (cos > 0.6) score += 0.9; else if (cos < 0.2) score -= 0.8; }
      // мебель прямо перед камерой закрывает вид
      const ray = new THREE.Ray(new THREE.Vector3(e.x, 1.5, e.y), new THREE.Vector3(dx, 0, dy)); if (furn.some(bx => { const h = ray.intersectBox(bx, new THREE.Vector3()); return h && h.distanceTo(ray.origin) < 1.0; })) score -= 2;
      if (!best || score > best.score) best = { score, e, dx, dy, reach };
      break;
    }
  }
  return best;
}
function standPoint(shape) {
  const c = Lights.center(shape), [w, d] = Geo.bounds(shape), dir = w >= d ? { x: 1, y: 0 } : { x: 0, y: 1 }, ext = Math.abs(dir.x) * w + Math.abs(dir.y) * d;
  for (const k of [0.38, 0.3, 0.22, 0.15, 0.08, 0]) { const e = { x: c.x - dir.x * ext * k, y: c.y - dir.y * ext * k }; if (Lights.inside(shape, e) && Lights.distToEdges(shape, e) >= Math.min(0.4, ext * 0.1)) return [e, dir]; }
  return [c, dir];
}
// ---------- прогулка по комнате (3.35): шаги с упором в стены и мебель
const EYE = 1.6, WALK_R = 0.26; let WALKREQ = null;
// мебель как прямоугольники на полу (в осях самого предмета): ковры, картины и люстры ходить не мешают
function walkBoxes(scene) {
  const out = [], v = new THREE.Vector3(), m = new THREE.Matrix4(); scene.updateMatrixWorld(true);
  scene.traverse(g => {
    if (!g.userData.furn) return; const inv = g.matrixWorld.clone().invert(), b = new THREE.Box3();
    g.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || (o.parent && o.parent.name === 'selFrame')) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const q = o.geometry.boundingBox; m.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < 8; i++) b.expandByPoint(v.set(i & 1 ? q.max.x : q.min.x, i & 2 ? q.max.y : q.min.y, i & 4 ? q.max.z : q.min.z).applyMatrix4(m));
    });
    if (!b.isEmpty() && b.max.y > 0.15 && b.min.y < 1.2) out.push({ inv, mw: g.matrixWorld.clone(), low: b.max.y < 1.2, x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z });
  });
  return out;
}
// запас до ближайшего препятствия: больше нуля — стоять можно (к низкой мебели подходим ближе: глаза выше неё)
function walkGap(shape, boxes, r, x, z) {
  const p = { x, y: z }; if (!Lights.inside(shape, p)) return -1;
  let d = Lights.distToEdges(shape, p) - r; const v = new THREE.Vector3();
  boxes.forEach(b => { v.set(x, 0, z).applyMatrix4(b.inv); const dx = Math.max(b.x0 - v.x, 0, v.x - b.x1), dz = Math.max(b.z0 - v.z, 0, v.z - b.z1); d = Math.min(d, (dx || dz ? Math.hypot(dx, dz) : -Math.min(v.x - b.x0, b.x1 - v.x, v.z - b.z0, b.z1 - v.z)) - r * (b.low ? 0.35 : 0.8)); });
  return d;
}
// шаг: прямо, а если упёрлись — вдоль стены или мебели
function walkMove(gap, x, z, dx, dz) {
  const L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 0.04)), a0 = Math.atan2(dz, dx), st = L / n;
  for (let i = 0; i < n; i++) {
    const g0 = gap(x, z); let ok = false;
    for (const k of [0, 12, -12, 25, -25, 40, -40, 55, -55, 70, -70, 85, -85]) {
      const a = a0 + k * Math.PI / 180, l = st * Math.cos(k * Math.PI / 180), nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l, g = gap(nx, nz);
      if (g >= 0 || (g0 < 0 && g > g0)) { x = nx; z = nz; ok = true; break; }
    }
    if (!ok) break;
  }
  return [x, z];
}
// ближайшее место, где можно стоять (если камера оказалась в стене или в шкафу)
function walkFree(gap, shape, x, z) {
  if (gap(x, z) >= 0) return [x, z];
  const xs = shape.map(p => p.x), ys = shape.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), st = Math.max(0.1, Math.max(x1 - x0, y1 - y0) / 60); let best = null;
  for (let a = x0; a <= x1; a += st) for (let b = y0; b <= y1; b += st) { if (gap(a, b) < 0) continue; const d = Math.hypot(a - x, b - z); if (!best || d < best.d) best = { d, a, b }; }
  return best && [best.a, best.b];
}
export const walk3D = { boxes: walkBoxes, gap: walkGap, move: walkMove, free: walkFree }; // для проверок
window.open3D = open3D; window.close3D = close3D; window.photo3D = photo3D; window.walkOff3D = () => ctx && ctx.walkOff && ctx.walkOff(); window.level3D = () => ctx && ctx.level; window.died3D = died3D;
// ---------- драйвер Adreno 610 (планшет OPPO Pad Air) роняет всё приложение на glGenerateMipmap у картинки с единственным размером (1×1):
// ищет следующий размер за концом своего списка и берёт оттуда чужие данные (3.62–3.65: заглушка отражений в real3d.js; 3.66 — найдено по отчёту
// с планшета и коду драйвера). По правилам WebGL команда для такой картинки ничего не делает — видеокарте её не отдаём.
export function noLoneMips(gl) {
  if (gl.ptlkMips || !gl.texStorage2D) return; gl.ptlkMips = true; const lone = new WeakSet(), ts = gl.texStorage2D, gm = gl.generateMipmap;
  const cur = t => t === gl.TEXTURE_2D ? gl.getParameter(gl.TEXTURE_BINDING_2D) : t === gl.TEXTURE_CUBE_MAP ? gl.getParameter(gl.TEXTURE_BINDING_CUBE_MAP) : null;
  gl.texStorage2D = function (t, n, ...a) { const x = n === 1 && cur(t); if (x) lone.add(x); return ts.call(gl, t, n, ...a); };
  gl.generateMipmap = function (t) { const x = cur(t); if (x && lone.has(x)) return; gm.call(gl, t); };
}
// ---------- один видеоконтекст на все «день/ночь» (Android): собранные шейдеры остаются, видеокарта не собирает их заново — переключается быстрее.
let KEEP = null; // { r — отрисовщик, key — с какими настройками создан, hold — по одному материалу на шейдер, чтобы three не выбросил сборку }
const REUSE = /Android/.test(typeof navigator !== 'undefined' ? navigator.userAgent : '');
function dropRenderer(r) { r.dispose(); r.forceContextLoss(); r.domElement.width = r.domElement.height = 1; }
function holdMat(m) { // true — материал остаётся держать сборку шейдера (картинки отвязаны), false — можно выбрасывать
  if (!KEEP || !m.isShaderMaterial) return false; const k = [m.vertexShader, m.fragmentShader, JSON.stringify(m.defines || {}), m.side, m.transparent, m.blending].join('\n'); if (KEEP.hold.has(k)) return KEEP.hold.get(k) === m;
  m.uniforms = Object.fromEntries(Object.entries(m.uniforms).map(([n, u]) => [n, u.value && u.value.isTexture ? { value: null } : { value: u.value }])); KEEP.hold.set(k, m); return true;
}
function takeRenderer(key) {
  const K = KEEP; KEEP = null; if (!K) return null; if (K.key !== key || K.r.getContext().isContextLost()) { dropRenderer(K.r); return null; }
  K.r.setRenderTarget(null); K.r.state.reset(); K.r.renderLists.dispose(); return K;
}

export async function open3D(host, room, prices, opts, onPick) {
  // тот же вид комнаты (день/ночь, полотно, модель светильника) — камера остаётся, где была
  const prev = ctx && ctx.cam && ctx.controls ? { id: ctx.roomId, inside: ctx.inside, pos: ctx.cam.position.toArray(), target: ctx.controls.target.toArray(), walk: ctx.walk } : null;
  const had = !!ctx; close3D(true);
  const my = { roomId: room.id, inside: !!opts.inside }; ctx = my; my.stop = () => { my.alive = false; };
  // прогулка продолжается после «день/ночь», смены мебели и поворота телефона; WALKREQ — попросили войти
  const same = prev && prev.id === room.id && prev.inside && opts.inside;
  const back = opts.walk; opts.walk = null; my.walk = opts.inside ? (back || (same && prev.walk) || (WALKREQ === room.id ? {} : null)) : null; if (opts.inside) WALKREQ = null;
  host.classList.toggle('walk', !!my.walk);
  H = room.height >= 1.8 && room.height <= 6 ? +room.height : 2.7;
  // прежняя комната сначала отдаёт память (видеокарта и потоки освобождаются не мгновенно), потом строится новая — иначе «день/ночь» держит сразу две
  if (had) { host.innerHTML = ''; await new Promise(r => setTimeout(r, 90)); if (ctx !== my) return my; }
  const level = opts.level && opts.level !== 'auto' ? opts.level : autoLevel(opts.autoHint), L = LEVELS[level] || LEVELS.good;
  const mem = +opts.mem || navigator.deviceMemory || 0, thrift = thriftOf(level, mem, opts.last || mem0.get('ptlk.3dmin')); if (opts.guard) live(level);
  // «настоящий свет» — основной способ; старый (светильники считаются в каждом кадре) остаётся запасным, если телефон не смог
  const real = !opts.classic && !NOREAL && canBake(), RV = rlv(level, thrift, mem);
  Q.tex = real || L.tex; Q.models = real || L.models; Q.tess = real ? RV.tess : 0; Q.small = real && RV.tex < 1024; Q.hi = real && !Q.small; Q.fold = real && RV.fold || 0; opts.real = real;
  const W = host.clientWidth || 360, Hh = host.clientHeight || 360, dpr = Math.min(real ? RV.dpr : L.dpr, devicePixelRatio || 1, Math.sqrt((real ? RV.px : 3.6e6) / (W * Hh)));
  const gkey = [real, !real && !L.msaa, !!opts.still].join(), kept = takeRenderer(gkey), hold = kept ? kept.hold : new Map();
  const renderer = kept ? kept.r : new THREE.WebGLRenderer({ antialias: !real && !L.msaa, depth: !real, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.still }); renderer.setPixelRatio(dpr); renderer.setSize(W, Hh);
  noLoneMips(renderer.getContext());
  if (real && weakGPU(renderer.getContext())) RV.plain = 1; // простой видеокарте — без редких приёмов в шейдерах (3.65)
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = opts.night ? 1.05 : 1.2;
  renderer.shadowMap.enabled = !real; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  // закрыть можно в любой момент, даже пока догружаются текстуры: иначе каждое переключение оставляет живой WebGL
  my.stop = keep => { my.alive = false; const stay = keep && REUSE && real && !renderer.getContext().isContextLost(); if (stay) KEEP = { r: renderer, key: gkey, hold }; my.off.abort(); my.onStop && my.onStop(); if (my.real && level !== 'lite' && (!opts.level || opts.level === 'auto') && my.real.weak()) learned(ORD[ORD.indexOf(level) - 1]); my.real && my.real.dispose(holdMat); my.ui && my.ui.remove(); my.ro && my.ro.disconnect(); my.controls && my.controls.dispose(); my.comp && my.comp.dispose(); my.envRT && my.envRT.dispose(); my.scene && my.scene.traverse(o => { if (o.geometry && o.geometry !== UNIT_BALL && o.geometry !== UNIT_ROD) o.geometry.dispose(); [].concat(o.material || [], o.userData.mat0 || []).forEach(freeMat); }); TCACHE.forEach(t => t.dispose()); if (!stay) dropRenderer(renderer); live(null); };
  // слушатели живут, пока открыта эта комната: сам холст может достаться следующей
  my.off = new AbortController(); renderer.domElement.addEventListener = (t, f, o) => EventTarget.prototype.addEventListener.call(renderer.domElement, t, f, { ...(typeof o === 'object' ? o : { capture: !!o }), signal: my.off.signal });
  host.innerHTML = ''; host.appendChild(renderer.domElement);
  // телефон забрал видеопамять (свернули приложение, позвонили), а потом вернул: комната строится заново на том же месте
  my.now = {}; renderer.domElement.addEventListener('webglcontextrestored', () => { if (ctx === my) open3D(host, Object.assign(room, my.now), prices, opts, onPick).catch(e => console.warn('3d', e)); });
  // нажатия по мебели ловим раньше вращения камеры (слушатели ставятся до OrbitControls)
  const fp = {}; ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(t => renderer.domElement.addEventListener(t, ev => fp[t] && fp[t](ev), true)); renderer.domElement.style.touchAction = 'none'; renderer.domElement.style.display = 'block';
  let envRT = null; opts.pmrem = null; if (!real) { const pmrem = new THREE.PMREMGenerator(renderer); envRT = pmrem.fromScene(new RoomEnvironment(), 0.04); opts.pmrem = envRT.texture; pmrem.dispose(); }
  const ps = renderer.getDrawingBufferSize(new THREE.Vector2()); opts.rw = Math.min(ps.x, 1280); opts.rh = Math.min(ps.y, 1280); opts.shadows = L.shadows;
  PEND.length = 0;
  const { scene, keys, picks, win, furnObjs, fmode, walls, look, real: RD } = buildPro(room, prices, opts);
  const swOff0 = new Set(SWOFF && SWOFF.id === room.id ? SWOFF.off : []); SWOFF = { id: room.id, off: [...swOff0] };
  const swAll = () => look.sw.apply((t, k) => !swOff0.has(look.sw.SW.of(t, k))); swAll();
  // ночью яркость считается по включённым светильникам комнаты (и меняется вместе с цветом стен и пола)
  if (!real && opts.night && look.relight) renderer.toneMappingExposure = look.relight(look.wallHex, look.fkey);
  const autoFov = () => opts.fov || (opts.inside ? (cam.aspect < 1 ? 78 : 58) : 50);
  const cam = new THREE.PerspectiveCamera(50, W / Hh, 0.05, 80); cam.fov = autoFov(); cam.updateProjectionMatrix();
  Object.assign(my, { renderer, scene, cam, level, night: !!opts.night, alive: true, envRT });
  scene.traverse(o => { if (o.userData.outside) o.visible = !!opts.inside; });
  // камера и управление
  const controls = new OrbitControls(cam, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = 0.08; my.controls = controls;
  const [bw, bd] = Geo.bounds(room.shape), cx = Math.min(...room.shape.map(p => p.x)) + bw / 2, cz = Math.min(...room.shape.map(p => p.y)) + bd / 2;
  if (opts.inside) {
    const cv = cornerView(room.shape, scene, win);
    if (cv) { const up = (1.85 - 1.6) / Math.max(2, cv.reach * 0.8); cam.position.set(cv.e.x, 1.6, cv.e.y); controls.target.set(cv.e.x + cv.dx * 0.4, 1.6 + up * 0.4, cv.e.y + cv.dy * 0.4); }
    else { const [e, dir] = standPoint(room.shape); cam.position.set(e.x, 1.55, e.y); controls.target.set(e.x + dir.x * 0.4, 1.75, e.y + dir.y * 0.4); }
    controls.enablePan = false; controls.rotateSpeed = -0.35; controls.minDistance = 0.05; controls.maxDistance = 0.6;
  } else {
    const r = Math.max(bw, bd);
    cam.position.set(cx + r * 0.2, H + r * 1.1, cz + r * 1.3); controls.target.set(cx, H * 0.55, cz); controls.maxPolarAngle = Math.PI * 0.62;
  }
  if (!opts.cam && prev && prev.id === room.id && prev.inside === !!opts.inside) { cam.position.fromArray(prev.pos); controls.target.fromArray(prev.target); }
  if (opts.cam) { cam.position.fromArray(opts.cam.pos); controls.target.fromArray(opts.cam.target); if (opts.inside) { controls.minDistance = 0.01; controls.maxDistance = 20; } }
  controls.update();
  // постобработка
  let comp = null;
  if (!real && (L.ao || L.bloom)) {
    const rt = new THREE.WebGLRenderTarget(ps.x, ps.y, { type: THREE.HalfFloatType, samples: L.msaa });
    comp = new EffectComposer(renderer, rt); comp.setPixelRatio(dpr); comp.setSize(W, Hh); comp.addPass(new RenderPass(scene, cam));
    if (L.ao) { const ao = my.ao = new GTAOPass(scene, cam, ps.x, ps.y); ao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.6, thickness: 1.2, scale: 1.1, samples: 12 }); ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 }); ao.blendIntensity = opts.night ? 0.7 : 1.0; comp.addPass(ao); }
    if (L.bloom) comp.addPass(new UnrealBloomPass(new THREE.Vector2(ps.x, ps.y), opts.night ? 0.28 : 0.12, 0.4, opts.night ? 1.6 : 1.4));
    comp.addPass(new OutputPass());
  }
  my.comp = comp;
  const full0 = () => { if (!my.alive || my.paused) return; scene.traverse(o => { if (o.isMesh && o.material && (o.material.transparent || o.material.blending === THREE.AdditiveBlending)) o.userData.noAO = true; }); comp ? comp.render() : renderer.render(scene, cam); my.post && my.post(); };
  const fast0 = () => { if (!my.alive || my.paused) return; renderer.render(scene, cam); my.post && my.post(); };
  // настоящий свет: кадр на ходу (fast) и чистый кадр, который доводится, пока камера стоит (full)
  let R3 = null, accOn = false; const accum = () => { if (!my.alive || my.paused || loop) { accOn = false; return; } if (R3.frame({})) requestAnimationFrame(accum); else accOn = false; };
  const full = () => { if (!real) return full0(); if (!my.alive || my.paused || !R3.lit) return; R3.accN = 0; R3.frame({ reset: true }); my.post && my.post(); if (!accOn) { accOn = true; requestAnimationFrame(accum); } };
  const fast = () => { if (!real) return fast0(); if (!my.alive || my.paused) return; const t = performance.now(); if (loop) R3.tick(t - lastFast); lastFast = t; R3.frame({ moving: true }); my.post && my.post(); };
  let loop = false, last = 0, lastFast = 0;
  my.full = full; my.fastDraw = fast;
  // первый кадр сразу, потом — когда догрузятся текстуры и модели
  if (!real) fast();
  await Promise.all(PEND.concat(keys.map(k => Fx3D.loadPH(k)))); await new Promise(r => setTimeout(r, real ? 0 : 30)); if (!my.alive) return my;
  swAll(); // модели люстр догрузились — их плафоны тоже гаснут
  if (real) {
    const c0 = Lights.center(room.shape);
    try {
      R3 = my.real = new Real3D({ renderer, scene, cam, level, L: RV, H, shape: room.shape, night: !!opts.night, inside: !!opts.inside, charts: RD.charts, entries: RD.entries, base: RD.base, dyn: new Set(furnObjs.values()), pc: [c0.x, c0.y], exposure: () => renderer.toneMappingExposure });
      await new Promise((ok, no) => { R3.onFail = m => no(new Error(m)); R3.onLit = () => { renderer.toneMappingExposure = R3.autoExposure(); if (my.ready) { if (!loop && (R3.done || !opts.still)) full(); } else ok(); }; my.onStop = ok; R3.build(); R3.start(); });
    } catch (e) { if (!my.alive) return my; console.warn('real3d', e); NOREAL = true; opts.cam = opts.cam || null; return open3D(host, room, prices, { ...opts, real: false }, onPick); }
    if (!my.alive) return my; R3.onFail = m => console.warn('real3d', m);
  }
  if (!real) scene.traverse(o => { if (o.isLight && o.castShadow) { const big = o.isDirectionalLight, sz = big ? L.sun : L.spot; o.shadow.mapSize.set(sz, sz); if (o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; } } });
  renderer.shadowMap.needsUpdate = true; full();
  // рисуем только когда двигают; после остановки — кадр полного качества
  const tick = () => { if (!my.alive) { loop = false; return; } const now = performance.now(), moved = my.walk ? my.step && my.step(now) : controls.update(); if (moved) { last = now; my.walk ? my.walkDraw(now) : fast(); } if (now - last < 220) requestAnimationFrame(tick); else { loop = false; full(); my.onIdle && my.onIdle(); } };
  const kick = () => { last = performance.now(); if (!loop) { loop = true; requestAnimationFrame(tick); } };
  controls.addEventListener('start', kick); controls.addEventListener('change', kick);
  renderer.domElement.addEventListener('wheel', kick, { passive: true });
  // нажатие на светильник
  const ray = new THREE.Raycaster(); ray.layers.enableAll(); let down = null;
  renderer.domElement.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY }; kick(); });
  renderer.domElement.addEventListener('pointerup', ev => {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return; if (my.swTap && my.swTap(ev)) return; const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), cam);
    my.unsel && my.unsel();
    const hit = ray.intersectObjects(picks, true)[0]; let o = hit && hit.object; while (o && !o.userData.id) o = o.parent; onPick && onPick(o ? o.userData.id : null);
  });
  // ---------- своя мебель: выбрать, двигать пальцем, повернуть, перекрасить, удалить (одинаково в Android и iPhone)
  const FS = { mode: fmode, items: ((room.furn && room.furn.items) || []).map(x => ({ ...x })), objs: furnObjs, sel: null, drag: null, menu: false, lib: false, cat: '', cols: false };
  try { FS.tipDone = !!localStorage.getItem('p3f.tip'); } catch (e) { FS.tipDone = false; }
  const li3 = L3_CODES.indexOf(opts.lang), tr = t => (li3 >= 0 && L3[t] && L3[t][li3]) || t;
  const emit = () => { const f = my.now.furn = { mode: FS.mode, items: FS.items.map(x => ({ ...x })) }; opts.onFurn && opts.onFurn(f); };
  const libOf = id => { const it = FS.items.find(i => i.id === id); return it && LIB.find(x => x.id === it.t); };
  // мебель поставили, сдвинули, перекрасили: свет комнаты считается заново (старый остаётся, пока не готов новый)
  const remake = () => { if (!real) return settle(); const pend = PEND.splice(0); R3.sync(); R3.dyn = new Set(FS.objs.values()); kick(); Promise.all(pend).then(() => { if (!my.alive) return; R3.build(); R3.start(); kick(); }); };
  const settle = () => { if (real) { R3.sync(); kick(); return; } const pend = PEND.splice(0); renderer.shadowMap.needsUpdate = true; kick(); Promise.all(pend).then(() => { if (!my.alive) return; renderer.shadowMap.needsUpdate = true; kick(); }); };
  const ndc = ev => { const r = renderer.domElement.getBoundingClientRect(); return new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); };
  const floorAt = ev => { ray.setFromCamera(ndc(ev), cam); const v = new THREE.Vector3(); return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v); };
  const furnAt = ev => {
    if (!FS.objs.size) return null; ray.setFromCamera(ndc(ev), cam);
    const h = ray.intersectObjects([...FS.objs.values()], true).find(x => x.object.visible && !(x.object.parent && x.object.parent.name === 'selFrame')); if (!h) return null;
    const ph = ray.intersectObjects(picks, true)[0]; if (ph && ph.distance < h.distance) return null;
    let o = h.object; while (o && !o.userData.furnId) o = o.parent; return o ? o.userData.furnId : null;
  };
  // куда встаёт предмет: у стены — прижимается спиной и разворачивается в комнату; центр всегда внутри комнаты
  const fit = (it, L, x, y) => {
    let best = null;
    if (!L.ctr) walls.forEach(w => { const ax = w.b.x - w.a.x, ay = w.b.y - w.a.y, t = Math.min(1, Math.max(0, ((x - w.a.x) * ax + (y - w.a.y) * ay) / (w.len * w.len))), px = w.a.x + ax * t, py = w.a.y + ay * t, d = Math.hypot(x - px, y - py); if (d < (L.wall ? 99 : 0.45) && (!best || d < best.d)) best = { d, w, t }; });
    let rot = it.rot || 0;
    if (best) { const w = best.w, half = Math.min(0.5, L.w / 2 / w.len), t = Math.min(1 - half, Math.max(half, best.t)); x = w.a.x + (w.b.x - w.a.x) * t + w.nx * 0.01; y = w.a.y + (w.b.y - w.a.y) * t + w.nz * 0.01; rot = Math.atan2(w.nx, w.nz); }
    const off = L.ctr ? 0 : L.d / 2, cx = x + Math.sin(rot) * off, cy = y + Math.cos(rot) * off;
    if (!Lights.inside(room.shape, { x: cx, y: cy })) return false;
    it.x = +x.toFixed(3); it.y = +y.toFixed(3); it.rot = +rot.toFixed(4); return true;
  };
  const place = (g, it) => { g.position.set(it.x, 0, it.y); g.rotation.y = it.rot || 0; };
  const select = id => {
    FS.objs.forEach(g => { const f = g.getObjectByName('selFrame'); if (f) g.remove(f); });
    FS.sel = id; FS.cols = false;
    if (id) { const g = FS.objs.get(id), L = libOf(id); if (g && L) g.add(selFrame(L)); onPick && onPick(null); }
    ui(); settle();
  };
  const addItem = t => {
    const L = LIB.find(x => x.id === t); if (!L) return;
    const it = { id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t, x: 0, y: 0, rot: 0, color: null };
    const dir = new THREE.Vector3(); cam.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1); dir.normalize();
    const c0 = Lights.center(room.shape); it.rot = Math.atan2(-dir.x, -dir.z); // лицом к камере
    const off = L.ctr ? 0 : L.d / 2, tries = opts.inside ? [[c0.x, c0.y], [cam.position.x + dir.x * 2.6, cam.position.z + dir.z * 2.6]] : [[c0.x, c0.y]];
    // шкаф, диван, кухню — к стене, на которую смотрим (центр комнаты не загораживаем)
    let wallHit = null;
    if (!L.ctr) { const ox = opts.inside ? cam.position.x : c0.x, oy = opts.inside ? cam.position.z : c0.y; walls.forEach(w => { const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, den = dir.x * ey - dir.z * ex; if (Math.abs(den) < 1e-6) return; const t = ((w.a.x - ox) * ey - (w.a.y - oy) * ex) / den, u = ((w.a.x - ox) * dir.z - (w.a.y - oy) * dir.x) / den; if (t > 0.3 && u >= 0 && u <= 1 && (!wallHit || t < wallHit.t)) wallHit = { t, x: ox + dir.x * t - w.nx * 0.0, y: oy + dir.z * t }; }); }
    const ok = (wallHit && fit(it, L, wallHit.x, wallHit.y)) || tries.some(([x, y]) => fit(it, L, x - Math.sin(it.rot) * off, y - Math.cos(it.rot) * off));
    if (!ok) { it.x = c0.x; it.y = c0.y; }
    FS.items.push(it); const g = makeItem(it); scene.add(g); FS.objs.set(it.id, g); emit(); select(it.id); if (real) remake();
  };
  const act = {
    rot() { const it = FS.items.find(i => i.id === FS.sel), g = FS.objs.get(FS.sel); if (!it || !g) return; it.rot = +(((it.rot || 0) + Math.PI / 4) % (Math.PI * 2)).toFixed(4); g.rotation.y = it.rot; emit(); if (real) R3.move(); remake(); },
    del() { const g = FS.objs.get(FS.sel); if (g) { scene.remove(g); FS.objs.delete(FS.sel); } FS.items = FS.items.filter(i => i.id !== FS.sel); FS.sel = null; emit(); ui(); remake(); },
    color(c) { const it = FS.items.find(i => i.id === FS.sel), g0 = FS.objs.get(FS.sel); if (!it || !g0) return; it.color = '#' + c.toString(16).padStart(6, '0'); scene.remove(g0); const g = makeItem(it); scene.add(g); FS.objs.set(it.id, g); g.add(selFrame(libOf(it.id))); emit(); remake(); },
  };
  // ---------- пол и стены: меняются сразу, без перестройки сцены
  const LK = { open: false, pal: false, floor: look.fkey, wall: isHex(room.wallColor) ? room.wallColor.toLowerCase() : null };
  const emitLook = () => { my.now.floor = LK.floor; my.now.wallColor = LK.wall; opts.onLook && opts.onLook({ floor: LK.floor, wallColor: LK.wall }); };
  const setFloor = k => { if (!floorParse(k) || k === LK.floor) return; LK.floor = k; if (real) { const f = floorSpec(k); setSkirt(look.skirt, k); const pend = PEND.splice(0); relit(); emitLook(); ui(); Promise.all(pend).then(() => { if (my.alive && LK.floor === k) { R3.recolor(look.skirt); R3.setFloor(f); kick(); } }); return; } const m0 = look.floor.material; look.floor.material = floorMat(k); m0.dispose(); setSkirt(look.skirt, k); relit(); emitLook(); ui(); settle(); };
  const relit = () => { if (!real && my.night && look.relight) renderer.toneMappingExposure = look.relight(LK.wall || look.wallHex, LK.floor); };
  const setWall = c => { c = c.toLowerCase(); LK.wall = c; setWallColor(look.wallMat, c); relit(); emitLook(); ui(); if (real) { RD.wallC.value.set(c); R3.setWall(wallRho(c)); if (R3.units.size && walls.some(w => w.holes.some(h => h.dark))) { R3.units.clear(); R3.build(); R3.start(); } } settle(); };
  const setMode = m => { if (m === FS.mode) return ui(); FS.mode = m; emit(); open3D(host, { ...room, furn: { mode: m, items: FS.items }, floor: LK.floor, wallColor: LK.wall }, prices, opts, onPick); };
  // ---------- выключатели: клавиша гасит/включает свои светильники; что на какой клавише — группой или по одному
  const SG = look.sw, SW = SG.SW, KN = () => Array.from({ length: SW.n }, (_, i) => i + 1);
  const SWS = { open: false, pick: false, cur: 1, off: swOff0, anc: [], lab: null };
  const swRun = () => { SWOFF = { id: room.id, off: [...SWS.off] }; SG.apply((t, k) => !SWS.off.has(SW.of(t, k))); relit(); if (real) R3.relight(); settle(); };
  const emitSw = () => { my.now.switches = SW.json(); opts.onSwitch && opts.onSwitch(my.now.switches); };
  const swN = n => { SW.n = n; Object.keys(SW.g).forEach(t => { if (SW.g[t] > n) SW.g[t] = n; }); Object.keys(SW.a).forEach(k => { if (SW.a[k] > n) delete SW.a[k]; }); [...SWS.off].forEach(k => { if (k > n) SWS.off.delete(k); }); if (SWS.cur > n) SWS.cur = n; emitSw(); swRun(); };
  const swGroup = (t, key) => { const gr = SG.groups.find(x => x.t === t); if (!gr) return; SW.g[t] = key; gr.keys.forEach(k => delete SW.a[k]); emitSw(); swRun(); };
  // режим «по одному»: у каждого светильника — кружок с номером клавиши; нажатие переносит его на выбранную клавишу
  const swPick = on => {
    SWS.pick = on; if (SWS.lab) { SWS.lab.remove(); SWS.lab = null; } my.post = null; SWS.anc = [];
    if (!on) return kick();
    SG.entries.forEach(e => { if (e.t === 'led' || !e.objs.length) return; const b = new THREE.Box3(); e.objs.forEach(o => b.expandByObject(o)); if (b.isEmpty()) return; SWS.anc.push({ e, p: b.getCenter(new THREE.Vector3()) }); });
    SWS.lab = document.createElement('div'); SWS.lab.className = 'p3f p3f-nl'; host.insertBefore(SWS.lab, ui0);
    const v = new THREE.Vector3();
    my.post = () => { if (!SWS.lab) return; const w = host.clientWidth, h = host.clientHeight; SWS.lab.innerHTML = SWS.anc.map(a => { v.copy(a.p).project(cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return ''; const key = SW.of(a.e.t, a.e.k); return `<b class="${SWS.off.has(key) ? 'off' : ''}" style="left:${((v.x + 1) / 2 * w).toFixed(1)}px;top:${((1 - v.y) / 2 * h).toFixed(1)}px;background:${SWC[key - 1]}">${key}</b>`; }).join(''); };
    kick(); my.post();
  };
  my.swTap = ev => {
    if (!SWS.pick) return false; const r = renderer.domElement.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, v = new THREE.Vector3(); let best = null;
    SWS.anc.forEach(a => { v.copy(a.p).project(cam); if (v.z > 1) return; const d = Math.hypot((v.x + 1) / 2 * r.width - x, (1 - v.y) / 2 * r.height - y); if (d < 42 && (!best || d < best.d)) best = { d, a }; });
    if (best) { const e = best.a.e; if (SW.g[e.t] === SWS.cur) delete SW.a[e.k]; else SW.a[e.k] = SWS.cur; emitSw(); swRun(); my.post && my.post(); }
    return true;
  };
  fp.pointerdown = ev => {
    if (my.walk) return wk.down(ev);
    if (SWS.pick) return;
    if (FS.drag) { ev.stopImmediatePropagation(); return; }
    if (FS.mode !== 'own' || FS.lib) return; const id = furnAt(ev); if (!id) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    const p = floorAt(ev), g = FS.objs.get(id); if (FS.sel !== id) select(id);
    FS.drag = { id, pid: ev.pointerId, off: p ? { x: g.position.x - p.x, y: g.position.z - p.z } : { x: 0, y: 0 }, x0: ev.clientX, y0: ev.clientY, moved: false };
    try { renderer.domElement.setPointerCapture(ev.pointerId); } catch (e) { }
  };
  fp.pointermove = ev => {
    if (my.walk) return wk.move(ev);
    const d = FS.drag; if (!d) return; ev.stopImmediatePropagation(); if (ev.pointerId !== d.pid) return;
    if (!d.moved && Math.hypot(ev.clientX - d.x0, ev.clientY - d.y0) < 6) return; d.moved = true;
    const p = floorAt(ev); if (!p) return; const it = FS.items.find(i => i.id === d.id), L = libOf(d.id), g = FS.objs.get(d.id); if (!it || !L || !g) return;
    if (!fit(it, L, p.x + d.off.x, p.z + d.off.y)) return; place(g, it);
    if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; renderer.shadowMap.needsUpdate = true; if (real) R3.move(); fast(); });
  };
  fp.pointerup = fp.pointercancel = ev => {
    if (my.walk) return wk.up(ev);
    const d = FS.drag; if (!d) return; ev.stopImmediatePropagation(); if (ev.pointerId !== d.pid) return; FS.drag = null;
    if (d.moved) { emit(); if (!FS.tipDone) { FS.tipDone = true; try { localStorage.setItem('p3f.tip', '1'); } catch (e) { } ui(); } }
    d.moved ? remake() : settle();
  };
  my.unsel = () => { if (FS.sel) select(null); if (FS.menu) { FS.menu = false; ui(); } };
  const ui0 = document.createElement('div'); ui0.className = 'p3f'; host.appendChild(ui0); my.ui = ui0;
  if (!document.getElementById('p3f-css')) { const st = document.createElement('style'); st.id = 'p3f-css'; st.textContent = P3F_CSS; document.head.appendChild(st); }
  const hex = c => '#' + c.toString(16).padStart(6, '0');
  const ui = () => {
    if (!my.alive) return;
    const it = FS.sel && FS.items.find(i => i.id === FS.sel), L = it && LIB.find(x => x.id === it.t);
    let h = '';
    if (LK.open) {
      const land = host.clientWidth > host.clientHeight, cur = LK.wall, own = cur && !WALLC.some(([c]) => c === cur), fp0 = floorParse(LK.floor) || floorParse('parquet'), shN = ((FSHADES[fp0.F.k] || []).find(x => x[0] === fp0.sh) || [0, ''])[1];
      h += `<div class="p3f-p${land ? ' land' : ''}"${land && opts.padTop && !my.walk ? ` style="top:${opts.padTop}px"` : ''}><div class="p3f-h"><b>🎨 ${tr('Пол и стены')}</b><button data-f="lookx">✓ ${tr('Готово')}</button></div>
        ${LK.pal ? `<button class="p3f-fx" data-f="pal">${tr('Пол')}: ${tr(fp0.F.name)} · ${tr(shN)} ▾</button>` : `<div class="p3f-q">${tr('Пол')}</div><div class="p3f-r">${FLOORS.map(f => `<button class="fl${fp0.F.k === f.k ? ' on' : ''}" data-f="floor" data-v="${f.k}"><i style="background-image:url(tex3d/${f.tex}_diff.jpg)"></i>${tr(f.name)}</button>`).join('')}</div>
        <div class="p3f-q">${tr('Оттенок')} <small>${tr(shN)}</small></div><div class="p3f-r">${(FSHADES[fp0.F.k] || []).map(([id, nm, o]) => `<button class="fs${fp0.sh === id ? ' on' : ''}" data-f="fshade" data-v="${id}"><i style="background-image:url(tex3d/${fp0.F.tex}_diff.jpg)${o ? `;filter:saturate(${o.s ?? 1}) brightness(${o.b ?? 1})` : ''}">${o && o.m ? `<u style="background:${o.m}"></u>` : ''}</i>${tr(nm)}</button>`).join('')}</div>`}
        <div class="p3f-q">${tr('Стены')} <small>${tr('цвет краски')}</small></div><div class="p3f-r">${WALLC.map(([c, n]) => `<button class="wc${cur === c ? ' on' : ''}" data-f="wall" data-v="${c}"><i style="background:${c}"></i>${tr(n)}</button>`).join('')}<button class="wc add${own || LK.pal ? ' on' : ''}" data-f="pal"><i${own ? ` style="background:${cur}"` : ''}></i>${tr('Свой')}</button></div>
        ${LK.pal ? `<div class="p3f-pal">${WALLP.map(c => `<i data-f="wall" data-v="${c}" style="background:${c}"${cur === c ? ' class="on"' : ''}></i>`).join('')}</div>` : ''}
        ${opts.onPlan ? `<button class="p3f-lk" data-f="plan"><span>🪟 ${tr('Окна и двери')}<small>${tr('Ставятся на чертеже: стена, место, размер')}</small></span><span>›</span></button>` : ''}</div>`;
    } else if (SWS.open) {
      const land = host.clientWidth > host.clientHeight;
      h += `<div class="p3f-p${land ? ' land' : ''}"${land && opts.padTop && !my.walk ? ` style="top:${opts.padTop}px"` : ''}><div class="p3f-h"><b>💡 ${tr('Выключатели')}</b><button data-f="swx">✓ ${tr('Готово')}</button></div>
        <div class="p3f-sw">${KN().map(i => `<button data-f="swt" data-v="${i}" class="${SWS.off.has(i) ? 'off' : ''}" style="color:${SWC[i - 1]}"><i style="background:${SWC[i - 1]}"></i><b style="color:#1d2430">${i}</b><small>${tr(SWS.off.has(i) ? 'выкл' : 'вкл')}</small></button>`).join('')}</div>
        <div class="p3f-q"><small>${tr('Нажмите на клавишу, чтобы включить или выключить')}</small></div>
        <div class="p3f-q">${tr('Клавиш на выключателе')}</div><div class="p3f-kn">${[1, 2, 3, 4].map(n => `<button data-f="swn" data-v="${n}" class="${SW.n === n ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="p3f-q">${tr('Что на какой клавише')}</div>
        ${SG.groups.map(gr => { const mix = gr.keys.some(k => SW.a[k] && SW.a[k] !== SW.g[gr.t]); return `<div class="p3f-gr"><span>${tr(gr.name)}${gr.keys.length > 1 ? ` · ${gr.keys.length}` : ''}${mix ? `<small>${tr('есть по одному')}</small>` : ''}</span><span>${KN().map(i => `<button data-f="swg" data-v="${gr.t}|${i}"${SW.g[gr.t] === i ? ` style="background:${SWC[i - 1]}"` : ''}>${i}</button>`).join('')}</span></div>`; }).join('')}
        ${SG.entries.size > 1 && SW.n > 1 ? `<button class="p3f-lk" data-f="swp"><span>👆 ${tr('Выбрать светильники по одному')}<small>${tr('Нажимайте на светильник в комнате — он перейдёт на выбранную клавишу')}</small></span><span>›</span></button>` : ''}</div>`;
    } else if (SWS.pick) {
      h += `<div class="p3f-s"><span class="nm">👆 ${tr('Клавиша')}</span>${KN().map(i => `<button class="k" data-f="swc" data-v="${i}"${SWS.cur === i ? ` style="background:${SWC[i - 1]}"` : ''}>${i}</button>`).join('')}<button data-f="swpx" class="on">✓ ${tr('Готово')}</button></div><div class="p3f-t" style="top:auto;bottom:58px">${tr('Нажмите на светильник — он перейдёт на клавишу')} ${SWS.cur}</div>`;
    } else if (FS.lib) {
      const cats = [...new Set(LIB.map(x => x.cat))], c = FS.cat;
      h += `<div class="p3f-l"><div class="p3f-h"><b>${tr('Добавить мебель')}</b><button data-f="libx">✕</button></div><div class="p3f-k"><button data-f="cat" data-v="" class="${c ? '' : 'on'}">${tr('Все')} · ${LIB.length}</button>${cats.map(k => `<button data-f="cat" data-v="${k}" class="${c === k ? 'on' : ''}">${tr(k)}</button>`).join('')}</div><div class="p3f-g">${LIB.filter(x => !c || x.cat === c).map(x => `<button data-f="add" data-v="${x.id}"><img src="img3d/lib2/${x.id}.jpg" alt="">${tr(x.name)}<small>${x.size}</small></button>`).join('')}</div></div>`;
    } else if (L) {
      h += `<div class="p3f-s">${FS.cols && L.col ? `<div class="p3f-c">${FCOLORS.map(c => `<i data-f="col" data-v="${c}" style="background:${hex(c)}"${it.color === hex(c) ? ' class="on"' : ''}></i>`).join('')}</div>` : ''}<span class="nm">${tr(L.name)} ${L.size}</span><button data-f="rot">⟲ ${tr('Повернуть')}</button>${L.col ? `<button data-f="cols" class="${FS.cols ? 'on' : ''}">🎨 ${tr('Цвет')}</button>` : ''}<button data-f="del">🗑 ${tr('Удалить')}</button><button data-f="unsel">✓ ${tr('Готово')}</button></div>`;
      if (!FS.tipDone) h += `<div class="p3f-t">${tr('Тяните предмет пальцем, чтобы передвинуть. У стены он сам развернётся.')}</div>`;
    } else {
      if (FS.menu) h += `<div class="p3f-m${my.walk ? ' wk' : ''}">${[['auto', 'Пример по типу комнаты'], ['own', 'Своя расстановка'], ['off', 'Без мебели']].map(([k, t]) => `<div data-f="mode" data-v="${k}">${FS.mode === k ? '✓ ' : ''}${tr(t)}</div>`).join('')}</div>`;
      if (!my.walk) h += `<div class="p3f-b">${opts.inside || opts.onInside ? `<button data-f="walk" class="p3f-wk">🚶 ${tr('Прогулка')}</button>` : ''}<button data-f="menu" class="${FS.menu ? 'on' : ''}">🛋 ${tr({ auto: 'Мебель: пример', own: 'Своя мебель', off: 'Без мебели' }[FS.mode])} ▾</button>${FS.mode === 'own' ? `<button data-f="lib" class="on">＋ ${tr('Добавить')}</button>` : ''}${opts.lookUI !== false ? `<button data-f="look">🎨 ${tr('Пол и стены')}</button>` : ''}${SG.groups.length ? `<button data-f="sw"${SWS.off.size ? ' class="on"' : ''}>💡 ${tr('Выключатели')}${SWS.off.size ? ` · ${SWS.off.size} ${tr('выкл')}` : ''}</button>` : ''}</div>`;
      if (FS.mode === 'own' && !FS.items.length && !my.walk) h += `<div class="p3f-t">${tr('Нажмите «＋ Добавить», чтобы поставить свою мебель')}</div>`;
    }
    ui0.innerHTML = h; wk && wk.ui();
    requestAnimationFrame(viewShift);
  };
  // панель «Пол и стены» закрывает низ (книжный) или правый край (альбом) — картинку сдвигаем, чтобы пол и стены были видны
  const viewShift = () => {
    if (!my.alive) return; const pn = ui0.querySelector('.p3f-p'), w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    if (pn) { if (pn.classList.contains('land')) cam.setViewOffset(w, h, Math.round(pn.offsetWidth / 2), 0, w, h); else cam.setViewOffset(w, h, 0, Math.round(Math.min(pn.offsetHeight, h * 0.72) * 0.8), w, h); }
    else if (cam.view && cam.view.enabled) cam.clearViewOffset(); else return;
    cam.updateProjectionMatrix(); kick();
  };
  my.lookOff = () => { const was = LK.open || SWS.open || SWS.pick; if (SWS.pick) swPick(false); if (was) { LK.open = false; LK.pal = false; SWS.open = false; ui(); cam.clearViewOffset(); cam.updateProjectionMatrix(); } };
  ui0.addEventListener('click', ev => {
    const b = ev.target.closest('[data-f]'); if (!b) return; ev.stopPropagation(); const k = b.dataset.f, v = b.dataset.v;
    if (k === 'walk') { if (opts.inside) return wk.start({}); WALKREQ = room.id; return opts.onInside(); }
    if (k === 'look') { LK.open = true; SWS.open = false; FS.menu = false; if (FS.sel) select(null); }
    else if (k === 'lookx') { LK.open = false; LK.pal = false; }
    else if (k === 'floor') { const p0 = floorParse(LK.floor), keep = p0 && p0.sh !== 'nat' && (FSHADES[v] || []).some(x => x[0] === p0.sh); return setFloor(keep ? v + ':' + p0.sh : v); }
    else if (k === 'fshade') { const p0 = floorParse(LK.floor) || floorParse('parquet'); return setFloor(p0.F.k + (v === 'nat' ? '' : ':' + v)); }
    else if (k === 'sw') { SWS.open = true; LK.open = false; LK.pal = false; FS.menu = false; if (FS.sel) select(null); }
    else if (k === 'swx') SWS.open = false;
    else if (k === 'swt') { const i = +v; if (SWS.off.has(i)) SWS.off.delete(i); else SWS.off.add(i); swRun(); }
    else if (k === 'swn') swN(+v);
    else if (k === 'swg') { const [t, i] = v.split('|'); swGroup(t, +i); }
    else if (k === 'swp') { SWS.open = false; SWS.cur = Math.min(SWS.cur, SW.n); swPick(true); }
    else if (k === 'swc') { SWS.cur = +v; }
    else if (k === 'swpx') { swPick(false); SWS.open = true; }
    else if (k === 'wall') return setWall(v);
    else if (k === 'pal') LK.pal = !LK.pal;
    else if (k === 'plan') { LK.open = false; ui(); return opts.onPlan && opts.onPlan(); }
    else if (k === 'menu') FS.menu = !FS.menu;
    else if (k === 'mode') { FS.menu = false; return setMode(v); }
    else if (k === 'lib') FS.lib = true;
    else if (k === 'libx') FS.lib = false;
    else if (k === 'cat') FS.cat = v;
    else if (k === 'add') { FS.lib = false; return addItem(v); }
    else if (k === 'rot') return act.rot();
    else if (k === 'del') return act.del();
    else if (k === 'cols') FS.cols = !FS.cols;
    else if (k === 'col') return act.color(+v);
    else if (k === 'unsel') return select(null);
    ui();
  });
  ['pointerdown', 'touchstart', 'wheel'].forEach(t => ui0.addEventListener(t, ev => { if (ev.target !== ui0) ev.stopPropagation(); }, { passive: true }));
  // ---------- прогулка: джойстик — идти, пальцем по картинке — смотреть
  const wk = (() => {
    const eye = Math.min(EYE, H - 0.3), lim = (v, a, b) => Math.min(b, Math.max(a, v)), shape = room.shape;
    let el = null, joy = null, knob = null, map = null, hint = null, boxes = [], r = WALK_R, x = 0, z = 0, yaw = 0, pitch = 0, jx = 0, jy = 0, vx = 0, vz = 0, jp = null, lp = null, dirty = false, t0 = 0, ema = 16, frames = 0, hq = true, tip = false;
    const gap = (a, b) => walkGap(shape, boxes, r, a, b);
    const pose = () => { cam.position.set(x, eye, z); cam.lookAt(x + Math.cos(yaw) * Math.cos(pitch), eye + Math.sin(pitch), z + Math.sin(yaw) * Math.cos(pitch)); cam.updateMatrixWorld(); my.walk = { x, z, yaw, pitch }; };
    // мебель могли поменять — препятствия считаем заново; в тесной комнате проходим ближе к мебели
    const obstacles = () => {
      const all = walkBoxes(scene);
      for (const [bx, rr] of [[all, WALK_R], [all, 0.15], [[], WALK_R], [[], 0.1], [[], 0.02]]) { boxes = bx; r = rr; const p = walkFree(gap, shape, x, z); if (p) { [x, z] = p; return; } }
    };
    const stick = () => { knob.style.transform = `translate(${jx * 34}px,${jy * 34}px)`; joy.classList.toggle('on', !!(jx || jy)); };
    const setJoy = ev => { const b = joy.getBoundingClientRect(); let a = (ev.clientX - b.left - b.width / 2) / 42, c = (ev.clientY - b.top - b.height / 2) / 42; const l = Math.hypot(a, c); if (l > 1) { a /= l; c /= l; } if (l < 0.12) a = c = 0; jx = a; jy = c; stick(); kick(); };
    const endJoy = () => { jp = null; jx = jy = 0; stick(); kick(); };
    const drawMap = () => {
      if (!map) return; const xs = shape.map(p => p.x), ys = shape.map(p => p.y), ax = Math.min(...xs), ay = Math.min(...ys), bw = Math.max(...xs) - ax, bh = Math.max(...ys) - ay;
      const s = Math.min(92 / bw, 84 / bh), w = Math.max(56, bw * s + 18), h = Math.max(48, bh * s + 18), dp = Math.min(3, devicePixelRatio || 1), ox = (w - bw * s) / 2, oy = (h - bh * s) / 2, X = v => ox + (v - ax) * s, Y = v => oy + (v - ay) * s;
      map.width = Math.round(w * dp); map.height = Math.round(h * dp); map.style.setProperty('width', w + 'px', 'important'); map.style.setProperty('height', h + 'px', 'important');
      const g = map.getContext('2d'); g.scale(dp, dp); const path = () => { g.beginPath(); shape.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p.x), Y(p.y))); g.closePath(); };
      g.save(); path(); g.clip(); const v = new THREE.Vector3(); g.fillStyle = 'rgba(255,255,255,.2)';
      boxes.forEach(b => { g.beginPath(); [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]].forEach(([p, q], i) => { v.set(p, 0, q).applyMatrix4(b.mw); g[i ? 'lineTo' : 'moveTo'](X(v.x), Y(v.z)); }); g.fill(); });
      g.fillStyle = 'rgba(255,200,61,.5)'; g.beginPath(); g.moveTo(X(x), Y(z)); g.arc(X(x), Y(z), 34, yaw - 0.42, yaw + 0.42); g.fill(); g.restore();
      path(); g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
      const seg = (wl, c, wd, col) => { const ux = (wl.b.x - wl.a.x) / wl.len, uy = (wl.b.y - wl.a.y) / wl.len, a = Math.max(0, c - wd / 2), b = Math.min(wl.len, c + wd / 2); g.strokeStyle = col; g.lineWidth = 3.5; g.beginPath(); g.moveTo(X(wl.a.x + ux * a), Y(wl.a.y + uy * a)); g.lineTo(X(wl.a.x + ux * b), Y(wl.a.y + uy * b)); g.stroke(); };
      if (Array.isArray(room.openings)) room.openings.forEach(o => { const wl = o && walls.find(q => q.i === o.wall); if (wl) seg(wl, o.u, o.w, o.kind === 'window' || o.kind === 'balcony' ? '#6db3ff' : '#e0a868'); });
      else if (win) { const wl = walls.slice().sort((p, q) => Lights.distToEdges([p.a, p.b], win) - Lights.distToEdges([q.a, q.b], win))[0]; if (wl) seg(wl, ((win.x - wl.a.x) * (wl.b.x - wl.a.x) + (win.y - wl.a.y) * (wl.b.y - wl.a.y)) / wl.len, Math.min(1.8, wl.len * 0.7), '#6db3ff'); }
      g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(X(x), Y(z), 4.5, 0, 7); g.fill();
      const tb = el.querySelector('.p3w-t'); map.style.marginTop = tb.offsetLeft + tb.offsetWidth + 8 > host.clientWidth - w - 12 ? '50px' : ''; // узкий экран или крупный шрифт — план ниже кнопок
    };
    const build = () => {
      el = document.createElement('div'); el.className = 'p3w'; host.insertBefore(el, ui0);
      const side = [SG.groups.length && ['sw', '💡', 'Выключатели'], ['menu', '🛋️', 'Мебель'], opts.lookUI !== false && ['look', '🎨', 'Пол и стены'], opts.onNight && ['night', opts.night ? '🌙' : '☀️', 'День или ночь']].filter(Boolean);
      el.innerHTML = `<div class="p3w-t"><button data-w="x" aria-label="${tr('Выйти из прогулки')}">✕</button><span><button data-w="x">${tr('Осмотр')}</button><button class="on">${tr('Прогулка')}</button></span></div><canvas class="p3w-m"></canvas><div class="p3w-c">${side.map(([k, e, t]) => `<button data-w="${k}" aria-label="${tr(t)}">${e}</button>`).join('')}</div>${tip ? '' : `<div class="p3w-h">${tr('Джойстик: идти по комнате')}<br>${tr('Пальцем по экрану: смотреть')}</div>`}<div class="p3w-j">${[0, 90, 180, 270].map(a => `<u style="transform:rotate(${a}deg) translateY(-47px)"></u>`).join('')}<i></i></div>`;
      joy = el.querySelector('.p3w-j'); knob = joy.querySelector('i'); map = el.querySelector('canvas'); hint = el.querySelector('.p3w-h');
      joy.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); if (jp != null) return; jp = ev.pointerId; try { joy.setPointerCapture(jp); } catch (e) { } setJoy(ev); if (hint) { const q = hint; hint = null; tip = true; try { localStorage.setItem('p3w.tip', '1'); } catch (e) { } setTimeout(() => q.remove(), 2500); } });
      joy.addEventListener('pointermove', ev => { if (ev.pointerId === jp) setJoy(ev); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => joy.addEventListener(t, ev => { if (ev.pointerId === jp) endJoy(); }));
      joy.addEventListener('contextmenu', ev => ev.preventDefault());
      el.addEventListener('click', ev => {
        const b = ev.target.closest('[data-w]'); if (!b) return; ev.stopPropagation(); const k = b.dataset.w;
        if (k === 'x') return stop();
        if (k === 'night') return opts.onNight();
        if (k === 'menu') FS.menu = !FS.menu; else { FS.menu = false; if (k === 'look') LK.open = true; else SWS.open = true; }
        ui();
      });
    };
    const start = p => {
      my.walk = p; if (!Number.isFinite(p.x)) { const d = new THREE.Vector3(); cam.getWorldDirection(d); x = cam.position.x; z = cam.position.z; yaw = Math.atan2(d.z, d.x); pitch = lim(Math.asin(d.y), -0.3, 0.35); } else ({ x, z, yaw, pitch } = p);
      try { tip = tip || !!localStorage.getItem('p3w.tip'); } catch (e) { }
      if (SWS.pick) swPick(false); FS.menu = FS.lib = false; if (FS.sel) select(null); onPick && onPick(null);
      controls.enabled = false; vx = vz = jx = jy = 0; jp = lp = null; t0 = 0; hq = true; frames = 0; ema = 16;
      host.classList.add('walk'); obstacles(); if (!el) build(); pose(); drawMap(); ui(); full(); say(true);
    };
    const stop = () => {
      if (!my.walk) return; my.walk = null; el && el.remove(); el = joy = knob = map = hint = null; if (LK.open || SWS.open || SWS.pick) my.lookOff(); FS.menu = false;
      host.classList.remove('walk'); if (my.ao) my.ao.enabled = true;
      controls.target.set(x + Math.cos(yaw) * Math.cos(pitch) * 0.4, eye + Math.sin(pitch) * 0.4, z + Math.sin(yaw) * Math.cos(pitch) * 0.4); controls.enabled = true; controls.update(); ui(); say(false); kick();
    };
    const say = on => opts.onWalk && opts.onWalk(on, on ? { ...my.walk } : null);
    my.step = now => {
      const dt = t0 ? Math.min(0.1, (now - t0) / 1000) : 0.016; if (t0 && now - t0 < 250) { ema += (now - t0 - ema) * 0.12; frames++; } t0 = now;
      const c = Math.cos(yaw), s = Math.sin(yaw), sp = 1.4, tx = (-jy * c - jx * s) * sp, tz = (-jy * s + jx * c) * sp, k = 1 - Math.exp(-dt * 9); vx += (tx - vx) * k; vz += (tz - vz) * k;
      if (!jx && !jy && Math.hypot(vx, vz) < 0.02) vx = vz = 0;
      let mv = dirty; dirty = false;
      if (vx || vz) { const [nx, nz] = walkMove(gap, x, z, vx * dt, vz * dt); if (Math.hypot(nx - x, nz - z) > 1e-5) mv = true; x = nx; z = nz; }
      if (mv) { pose(); drawMap(); } return mv;
    };
    // на ходу — без теней в углах, а если телефон не успевает — ещё проще; остановились — полное качество
    my.walkDraw = () => {
      if (real) return fast();
      if (hq && frames > 12 && ema > 30) { hq = false; frames = 0; ema = 16; }
      if (comp && hq) { if (my.ao) my.ao.enabled = false; full(); if (my.ao) my.ao.enabled = true; } else fast();
    };
    my.onIdle = () => { t0 = 0; vx = vz = 0; if (my.walk) say(true); };
    return {
      start, stop,
      ui() { if (el) { const pn = LK.open || SWS.open || SWS.pick; el.classList.toggle('pn', !!pn); el.classList.toggle('ld', host.clientWidth > host.clientHeight); if (pn && jp != null) endJoy(); } },
      down(ev) { ev.stopImmediatePropagation(); if (FS.menu) { FS.menu = false; ui(); } if (lp) return; lp = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, mv: false }; try { renderer.domElement.setPointerCapture(ev.pointerId); } catch (e) { } },
      move(ev) { ev.stopImmediatePropagation(); if (!lp || ev.pointerId !== lp.id) return; if (Math.hypot(ev.clientX - lp.x0, ev.clientY - lp.y0) > 6) lp.mv = true; const k = cam.fov * Math.PI / 180 / Math.max(1, host.clientHeight) * 1.7; yaw -= (ev.clientX - lp.x) * k; pitch = lim(pitch + (ev.clientY - lp.y) * k, -1.2, 1.5); lp.x = ev.clientX; lp.y = ev.clientY; dirty = true; kick(); },
      up(ev) { ev.stopImmediatePropagation(); if (!lp || ev.pointerId !== lp.id) return; const tap = !lp.mv && ev.type === 'pointerup'; lp = null; if (tap && SWS.pick) my.swTap(ev); },
    };
  })();
  my.walkOff = wk.stop;
  if (my.walk) wk.start(my.walk); else { if (opts.furnUI !== false) ui(); opts.onWalk && opts.onWalk(false, null); }
  const ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h || my.paused || !my.alive) return; renderer.setSize(w, h); comp && comp.setSize(w, h); cam.aspect = w / h; cam.fov = autoFov(); if (cam.view && cam.view.enabled) cam.setViewOffset(w, h, cam.view.offsetX, cam.view.offsetY, w, h); cam.updateProjectionMatrix(); full(); if (LK.open || SWS.open) ui(); }); ro.observe(host); my.ro = ro;
  my.ready = true; if (opts.guard) { clearTimeout(liveT); liveT = setTimeout(() => live(null), 25000); } // построилась и спокойно показывается — метка больше не нужна
  if (opts.onReady) opts.onReady({ level });
  return my;
}
export const dbg3D = () => ctx; // для проверок
window.dbg3D = dbg3D;
export function close3D(keep) { if (ctx) { ctx.stop && ctx.stop(keep === true); ctx.alive = false; ctx = null; } if (keep !== true && KEEP) { dropRenderer(KEEP.r); KEEP = null; } }

// ================== «Фото-рендер»: трассировка лучей одного кадра ==================
let PT = null;
export async function photo3D(o = {}) {
  const my = ctx; if (!my || !my.alive || !my.ready) throw new Error('3D ещё не готов'); if (my.real) throw new Error('нет');
  if (!PT) PT = await import('./vendor/pathtracer.js');
  const { renderer, scene, cam } = my, night = my.night;
  my.lookOff && my.lookOff();
  my.paused = true; if (my.ui) my.ui.style.visibility = 'hidden';
  const hidden = [], swaps = [];
  scene.traverse(x => {
    if (x.userData.ptHide && x.visible) { x.visible = false; hidden.push([x, true]); }
    if (x.userData.ptOnly) { x.visible = true; hidden.push([x, false]); }
    if (x.userData.outside && x.isMesh) { const m0 = x.material, m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: m0.map, emissiveIntensity: night ? 0.9 : 2.2 }); swaps.push([x, m0]); x.material = m; }
  });
  const env0 = scene.environment, bg0 = scene.background, ei0 = scene.environmentIntensity, ex0 = renderer.toneMappingExposure;
  const sky = new PT.GradientEquirectTexture(); sky.topColor.set(night ? 0x0b1226 : 0x9cc4ff); sky.bottomColor.set(night ? 0x1a1a22 : 0xe9eef2); sky.update();
  scene.environment = sky; scene.background = sky; scene.environmentIntensity = night ? 0.4 : 1.0;
  renderer.toneMappingExposure = o.exposure ?? (night ? 0.95 : 1.0);
  const pt = new PT.WebGLPathTracer(renderer);
  pt.renderDelay = 0; pt.minSamples = 0; pt.fadeDuration = 0; pt.bounces = o.bounces ?? 6; pt.filterGlossyFactor = 0.5; pt.tiles.set(o.tiles ?? 3, o.tiles ?? 3); pt.dynamicLowRes = false; pt.rasterizeScene = false;
  const restore = () => { try { pt.dispose && pt.dispose(); } catch (e) {} hidden.forEach(([x, v]) => x.visible = v); swaps.forEach(([x, m]) => { x.material.dispose(); x.material = m; }); scene.environment = env0; scene.background = bg0; scene.environmentIntensity = ei0; renderer.toneMappingExposure = ex0; sky.dispose(); my.paused = false; if (my.ui) my.ui.style.visibility = ""; renderer.shadowMap.needsUpdate = true; my.full && my.full(); };
  try {
    o.onProgress && o.onProgress(0, 0, 0); await new Promise(r => setTimeout(r, 60)); pt.setScene(scene, cam);
    const want = o.samples ?? 300, maxMs = o.maxMs ?? 90000, t0 = performance.now();
    while (my.alive && !(o.signal && o.signal.aborted)) {
      pt.renderSample();
      o.onProgress && o.onProgress(Math.min(1, Math.max(pt.samples / want, (performance.now() - t0) / maxMs)), pt.samples, performance.now() - t0);
      if (pt.samples >= want || performance.now() - t0 > maxMs) break;
      await new Promise(r => requestAnimationFrame(r));
    }
    if (!my.alive || (o.signal && o.signal.aborted)) { restore(); return null; }
    // убрать «зерно» и сохранить кадр
    const dn = new PT.DenoiseMaterial({ map: pt.target.texture, sigma: o.sigma ?? 2.5, threshold: o.threshold ?? 0.06, kSigma: 1 });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), dn), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
    renderer.setRenderTarget(null); renderer.render(qs, qc);
    const url = renderer.domElement.toDataURL('image/jpeg', 0.92);
    dn.dispose(); quad.geometry.dispose();
    const ms = performance.now() - t0, samples = pt.samples;
    restore();
    return { url, ms, samples };
  } catch (e) { restore(); throw e; }
}
