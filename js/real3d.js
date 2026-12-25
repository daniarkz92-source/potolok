// Потолок — «настоящий свет» в 3D (3.41 / Android 3.62).
// Раньше каждый кадр заново считал все светильники — слабые телефоны не тянули. Теперь свет комнаты считается ОДИН раз при открытии
// (bake.c → WASM в фоновых потоках): мягкие тени, свет, отражённый от стен, пола и мебели. Готовый свет лежит в картах света
// (пол, потолок, стены) и в вершинах мебели, поэтому поворот камеры почти ничего не стоит даже на самом слабом телефоне.
// Клавиши выключателя, цвет стен и пол меняются без пересчёта лучей — складываются уже посчитанные доли.
import * as THREE from './vendor/three.module.js';
import { spawn, canBake } from './bake-core.js';
export { canBake };
// Уровни: размер клетки карты света (м) для пола / стен / потолка, шаг точек на мебели, лучи, картинка
const STEPS = [[1, 1], [.82, 1], [.82, 0], [.66, 0], [.52, 0]]; // доля чёткости на ходу, сглаживание
export const RLV = {
  max: { fl: 0.022, wl: 0.032, cl: 0.05, tess: 0.055, cq: 0.02, S: 16, passes: [8, 24, 32, 64, 64], dpr: 3, tex: 1024, probe: 256, msaa: 4, hdr: 1, refl: 1, acc: 32 },
  good: { fl: 0.035, wl: 0.05, cl: 0.08, tess: 0.085, cq: 0.03, S: 8, passes: [8, 24, 32, 32], dpr: 2, tex: 1024, probe: 256, msaa: 4, hdr: 1, refl: 0, acc: 16 },
  lite: { fl: 0.055, wl: 0.075, cl: 0.12, tess: 0.13, cq: 0.045, S: 4, passes: [8, 24, 32], dpr: 2, tex: 512, probe: 128, msaa: 4, hdr: 0, refl: 0, acc: 12 },
};
// настройки уровня с учётом памяти. thrift: 0 — памяти хватает; 1 — устройство до 4 ГБ; 2 — закрывался сам даже «Лёгкий».
// px — сколько точек в кадре не больше, th — сколько потоков считают свет (каждый держит свою копию комнаты)
export function rlv(level, thrift = 0, mem = 4) {
  const L = RLV[level] || RLV.good; if (!thrift) return { ...L, px: 3.6e6, th: 5 }; if (thrift > 1) return { ...RLV.lite, dpr: 1.5, msaa: 0, probe: 64, acc: 8, px: 6e5, th: 1 };
  const o = { msaa: 2, px: mem <= 3.2 ? 1.1e6 : 1.6e6, th: mem <= 3.2 ? 2 : 3, fold: 1024 }; return level === 'max' ? { ...RLV.good, dpr: 3, S: 16, refl: 1, acc: 24, ...o } : { ...L, ...o };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lum = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;
const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const LAY = 5; // слой «исходников»: сами не рисуются, но нажатия и размеры по ним работают

// ---------- средний цвет картинки (для отражённого света)
const AVG = new Map();
function texAvg(t) {
  if (!t || !t.image) return [1, 1, 1]; const im = t.image, k = im.src || t.uuid; if (AVG.has(k)) return AVG.get(k); let r = [1, 1, 1];
  try { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data, L = v => { v /= 255; return t.colorSpace === THREE.SRGBColorSpace ? (v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4)) : v; }; let a = 0; r = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { const w = d[i + 3] / 255; a += w; r[0] += L(d[i]) * w; r[1] += L(d[i + 1]) * w; r[2] += L(d[i + 2]) * w; } r = a > 0 ? r.map(v => v / a) : [1, 1, 1]; } catch (e) { }
  AVG.set(k, r); return r;
}

// ================== мебель и мелочи → точки света и сетки для рисования ==================
// Один «предмет» — всё, что лежит прямо в сцене (диван, окно, люстра). Координаты — в осях предмета, чтобы двигать без пересчёта.
const isGlass = m => m.isMeshPhysicalMaterial && m.transparent && !(m.emissiveIntensity > 0 && m.emissive && m.emissive.getHex());
function matKey(m) { return [m.map ? m.map.uuid : '', m.normalMap ? m.normalMap.uuid : '', m.roughnessMap ? m.roughnessMap.uuid : '', m.alphaTest > 0 || (m.transparent && m.map && m.alphaTest !== 0) ? 'A' : '', m.transparent ? 'T' : '', m.normalMap ? m.normalScale.x.toFixed(2) : '', m.userData.bk ? m.userData.bk.t.uuid : ''].join('|'); }
function subdivide(P, N, U, I, L) { // рёбра длиннее L делим пополам, пока не станут короче (без щелей: решение зависит только от ребра)
  const L2 = L * L * 1.7;
  for (let it = 0; it < 7; it++) {
    const cut = new Map(), out = []; let n = P.length / 3; const M = 1 << 21;
    const mid = (a, b) => { const k = a < b ? a * M + b : b * M + a; let v = cut.get(k); if (v !== undefined) return v; const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2]; if (dx * dx + dy * dy + dz * dz <= L2) v = -1; else { v = n++; for (let c = 0; c < 3; c++) { P.push((P[a * 3 + c] + P[b * 3 + c]) / 2); N.push(N[a * 3 + c] + N[b * 3 + c]); } const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; N[v * 3] /= l; N[v * 3 + 1] /= l; N[v * 3 + 2] /= l; U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2); } cut.set(k, v); return v; };
    let any = false;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i], b = I[i + 1], c = I[i + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a), q = (x >= 0) + (y >= 0) + (z >= 0); if (!q) { out.push(a, b, c); continue; } any = true;
      if (q === 3) out.push(a, x, z, x, b, y, z, y, c, x, y, z);
      else if (q === 1) { if (x >= 0) out.push(a, x, c, x, b, c); else if (y >= 0) out.push(a, b, y, a, y, c); else out.push(a, b, z, z, b, c); }
      else if (x < 0) out.push(a, b, y, a, y, z, z, y, c); else if (y < 0) out.push(a, x, z, x, b, c, x, c, z); else out.push(a, x, c, x, b, y, x, y, c);
    }
    I = out; if (!any || I.length > 240000) break;
  }
  return I;
}
const _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _v = new THREE.Vector3(), _c = new THREE.Color();
function makeUnit(root, L, o) { // o.fix — светильник (свет берёт из «кубика» в своей точке), o.occ — отбрасывает тень
  const inv = root.matrixWorld.clone().invert(), parts = new Map(), src = [];
  root.traverse(m => {
    if (!m.isMesh || m.userData.ptHide || m.userData.ptOnly || !m.geometry || !m.geometry.attributes.position) return; const mt = m.material; if (!mt || mt.isMeshBasicMaterial || mt.isShaderMaterial || isGlass(mt)) return;
    m.layers.set(LAY); src.push(m);
    const g = m.geometry, p = g.attributes.position, nn = g.attributes.normal, uv = g.attributes.uv, ix = g.index; _m.multiplyMatrices(inv, m.matrixWorld); _n.getNormalMatrix(_m); const flip = _m.determinant() < 0;
    let P = new Array(p.count * 3), N = new Array(p.count * 3), U = new Array(p.count * 2);
    if (!nn) g.computeVertexNormals(); const n1 = g.attributes.normal;
    for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(_m); P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z; _v.fromBufferAttribute(n1, i).applyMatrix3(_n).normalize(); N[i * 3] = _v.x; N[i * 3 + 1] = _v.y; N[i * 3 + 2] = _v.z; U[i * 2] = uv ? uv.getX(i) : 0; U[i * 2 + 1] = uv ? uv.getY(i) : 0; }
    if (mt.map && uv) { const t = mt.map; if (t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x || t.offset.y) for (let i = 0; i < p.count; i++) { U[i * 2] = U[i * 2] * t.repeat.x + t.offset.x; U[i * 2 + 1] = U[i * 2 + 1] * t.repeat.y + t.offset.y; } }
    let I = ix ? Array.from(ix.array) : Array.from({ length: p.count }, (_, i) => i); if (mt.side === THREE.BackSide !== flip) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } if (mt.side === THREE.BackSide) for (let i = 0; i < N.length; i++) N[i] = -N[i];
    const dbl = mt.side === THREE.DoubleSide, thin = dbl && (mt.transparent || mt.alphaTest > 0); if (!o.fix) I = subdivide(P, N, U, I, L * (m.userData.ld || (thin && mt.transparent ? 2 : 1)));
    const k = matKey(mt) + (thin ? '|2' : '|') + (m.userData.sw ? '|S' : ''); if (!parts.has(k)) parts.set(k, { k, mt, thin, P: [], N: [], U: [], C: [], M: [], G: [], I: [], tw: [], rho: [], occ: [], vc: [] }); const Q = parts.get(k), n0 = Q.P.length / 3, nv = P.length / 3;
    const av = texAvg(mt.map), em = mt.emissive && mt.emissiveIntensity > 0 ? mt.emissive.clone().multiplyScalar(mt.emissiveIntensity * (o.glow ? mt.emissiveIntensity > 2 ? 4 : 1.7 : 1)) : null, vc = mt.vertexColors && g.attributes.color, occ = o.occ && !m.userData.noOcc && !(mt.transparent && !mt.map), wall = mt.userData.wall ? 1 : 0;
    for (let s = 0; s < (dbl && !thin ? 2 : 1); s++) { // листья и тюль — один слой: свет спереди и сзади складывается
      const b = Q.P.length / 3, sg = s ? -1 : 1;
      for (let i = 0; i < nv; i++) {
        Q.P.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); Q.N.push(N[i * 3] * sg, N[i * 3 + 1] * sg, N[i * 3 + 2] * sg); Q.U.push(U[i * 2], U[i * 2 + 1]);
        _c.copy(mt.color); if (vc && i < vc.count) { _c.r *= vc.getX(i); _c.g *= vc.getY(i); _c.b *= vc.getZ(i); }
        Q.C.push(_c.r, _c.g, _c.b, mt.transparent && !mt.map ? mt.opacity : 1); Q.M.push(mt.roughness ?? 1, mt.metalness ?? 0); Q.G.push(em ? em.r : 0, em ? em.g : 0, em ? em.b : 0); Q.rho.push(_c.r * av[0], _c.g * av[1], _c.b * av[2]); Q.vc.push(wall);
      }
      for (let i = 0; i < I.length; i += 3) { if (s) Q.I.push(b + I[i], b + I[i + 2], b + I[i + 1]); else Q.I.push(b + I[i], b + I[i + 1], b + I[i + 2]); Q.occ.push(occ ? (thin ? -2 : dbl ? (s ? 0 : nv) : -1) : 0); }
    }
  });
  if (!parts.size) return null;
  // точки света: близкие вершины с похожей нормалью — одна точка
  const pp = [], pn = [], pr = [], pc = [], U = { root, parts: [...parts.values()], src, fix: !!o.fix, sw: root.userData.sw || null };
  if (!o.fix) {
    const map = new Map(); U.parts.forEach(Q => { const n = Q.P.length / 3, vp = Q.vp = new Uint32Array(n), q = o.cq * (Q.thin ? (Q.mt.transparent && !Q.mt.map ? 3.5 : 1.6) : root.userData.cq || 1);
      for (let i = 0; i < n; i++) { const a = i * 3; let X = Q.N[a], Y = Q.N[a + 1], Z = Q.N[a + 2]; const f = Q.thin && X * .7 + Y * .2 + Z * .69 < 0 ? -1 : 1; X *= f; Y *= f; Z *= f;
        const x = Math.round(Q.P[a] / q) + 2048, y = Math.round(Q.P[a + 1] / q) + 512, z = Math.round(Q.P[a + 2] / q) + 2048, nx = Math.round(X * 1.6) + 2, ny = Math.round(Y * 1.6) + 2, nz = Math.round(Z * 1.6) + 2, k = (((x * 4096 + z) * 2048 + y) * 128 + nx * 25 + ny * 5 + nz) * 2 + (Q.thin ? 1 : 0);
        let j = map.get(k); if (j === undefined) { j = pc.length; map.set(k, j); for (let r = Q.thin ? 2 : 1; r > 0; r--) { pc.push(r > 1 || !Q.thin ? 0 : -1); pp.push(0, 0, 0); pn.push(0, 0, 0); pr.push(0, 0, 0); } } pc[j]++; for (let c = 0; c < 3; c++) { pp[j * 3 + c] += Q.P[a + c]; pr[j * 3 + c] += Q.rho[a + c]; } pn[j * 3] += X; pn[j * 3 + 1] += Y; pn[j * 3 + 2] += Z; vp[i] = j; } });
    for (let j = 0; j < pc.length; j++) { if (pc[j] < 0) { for (let c = j * 3; c < j * 3 + 3; c++) { pp[c] = pp[c - 3]; pn[c] = -pn[c - 3]; pr[c] = pr[c - 3]; } continue; } const l = Math.hypot(pn[j * 3], pn[j * 3 + 1], pn[j * 3 + 2]) || 1; for (let c = 0; c < 3; c++) { pp[j * 3 + c] /= pc[j]; pn[j * 3 + c] /= l; pr[j * 3 + c] /= pc[j]; } }
    // точка света — настоящая вершина, ближайшая к середине группы (середина складки или шара лежит внутри ткани и была бы тёмной)
    const bd = new Float32Array(pc.length).fill(1e9), bp = pp.slice(); U.parts.forEach(Q => { const vp = Q.vp; for (let i = 0; i < vp.length; i++) { const j = vp[i], a = i * 3, b = j * 3, d = (Q.P[a] - pp[b]) ** 2 + (Q.P[a + 1] - pp[b + 1]) ** 2 + (Q.P[a + 2] - pp[b + 2]) ** 2; if (d < bd[j]) { bd[j] = d; bp[b] = Q.P[a]; bp[b + 1] = Q.P[a + 1]; bp[b + 2] = Q.P[a + 2]; } } }); for (let j = 0; j < pc.length; j++) for (let c = j * 3; c < j * 3 + 3; c++) pp[c] = pc[j] < 0 ? bp[c - 3] : bp[c];
  } else { // кубик света: 6 направлений чуть ниже светильника
    const b = new THREE.Box3(); U.parts.forEach(Q => { for (let i = 0; i < Q.P.length; i += 3) b.expandByPoint(_v.set(Q.P[i], Q.P[i + 1], Q.P[i + 2])); }); const c = b.getCenter(new THREE.Vector3()); U.box = b; c.y = Math.min(c.y, -0.06);
    [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(n => { pp.push(c.x, c.y, c.z); pn.push(...n); pr.push(0, 0, 0); }); }
  U.pp = new Float32Array(pp); U.pn = new Float32Array(pn); U.pr = new Float32Array(pr); U.np = U.pp.length / 3;
  // обычные массивы JS занимают вдвое больше, а живут столько же, сколько комната, — оставляем плотные
  U.parts.forEach(Q => { ['P', 'N', 'U', 'C', 'M', 'G'].forEach(k => { Q[k] = new Float32Array(Q[k]); }); Q.I = new Uint32Array(Q.I); Q.occ = new Int32Array(Q.occ); Q.rho = Q.vc = Q.tw = null; }); return U;
}

// ================== шейдер ==================
const TM = `vec3 aces(vec3 c) { const mat3 A = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), B = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602); c = A * (c / .6); vec3 a = c * (c + .0245786) - .000090537, b = c * (.983729 * c + .4329510) + .238081; c = clamp(B * (a / b), 0., 1.); c = mix(c, c * c * (3. - 2. * c), .22); return clamp(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.1), 0., 1.); }`;
const SRGB = 'vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }';
// как отдаём цвет: uTm — сразу готовая картинка (быстрый путь), uEnc — сжатый запас яркости (очень старые телефоны), иначе как есть
const FIN = `uniform float uTm, uEnc; uniform vec3 uX; ${TM} ${SRGB} vec3 fin(vec3 c) { return uTm > 0. ? srgb(aces(c * uX)) : uEnc > 0. ? c / (1. + c) : c; }`;
const VS = `
#ifdef CEN
#define CI centroid
#else
#define CI
#endif
// centroid: у очень узких граней (зазоры дверей издали) свет иначе «вылетает» за край и даёт белые точки
in vec4 aC; in vec2 aM;
#ifdef CHART
in vec2 uv1; out vec2 vL;
#else
in vec3 aE; CI out vec3 vE;
#ifdef NRM
in vec4 aD; CI out vec4 vD;
#endif
#endif
#ifdef EMI
in vec3 aG; CI out vec3 vG;
#endif
#ifdef NRM
in vec4 tangent; CI out vec4 vT;
#endif
out vec3 vW; CI out vec3 vN; out vec2 vU; CI out vec4 vC; CI out vec2 vM;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; mat3 m = mat3(modelMatrix); vN = m * normal; vU = uv; vC = aC; vM = aM;
#ifdef CHART
  vL = uv1;
#else
  vE = aE;
#ifdef NRM
  vD = aD;
#endif
#endif
#ifdef EMI
  vG = aG;
#endif
#ifdef NRM
  vT = vec4(m * tangent.xyz, tangent.w);
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FS = `
precision highp float; precision highp samplerCube;
layout(location = 0) out vec4 o;
#ifdef CEN
#define CI centroid
#else
#define CI
#endif
in vec3 vW; CI in vec3 vN; in vec2 vU; CI in vec4 vC; CI in vec2 vM;
uniform samplerCube uProbe; uniform vec3 uPc, uB0, uB1; uniform float uPk, uRef, uDe; uniform vec3 uAmb, uWn; uniform vec4 uPlane;
${FIN}
#ifdef CHART
uniform sampler2D uLm; in vec2 vL;
#else
CI in vec3 vE;
#ifdef NRM
CI in vec4 vD;
#endif
#endif
#ifdef EMI
CI in vec3 vG;
#endif
#ifdef MAP
uniform sampler2D map;
#endif
#ifdef ARM
uniform sampler2D arm;
#endif
#ifdef NRM
CI in vec4 vT;
#ifndef NOTILE
uniform sampler2D nrm; uniform float uNs;
#endif
#endif
#ifdef SHADE
uniform vec4 uTint;
#endif
#ifdef BK
uniform sampler2D uBt; uniform float uBs, uSh, uBa; // складки и швы ткани: рельеф в rg, затенение в b; ворс на просвет
#endif
#ifdef TINT
uniform vec3 uCol;
#endif
#ifdef PLANAR
uniform sampler2D uRt; uniform mat4 uRm; uniform vec4 uRp; uniform float uRk; // uRp: шероховатость, сила, высота кадра, поворот узора
#endif
const float PI = 3.14159265;
float lm(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
#ifdef GRAIN
float gh(vec2 p) { p = fract(p * vec2(.1031, .11369)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float gn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1., 0.)), f.x), mix(gh(i + vec2(0., 1.)), gh(i + vec2(1., 1.)), f.x), f.y); }
#endif
void main() {
  vec3 alb = vC.rgb; float al = vC.a;
#ifdef MAP
  vec4 tx = texture(map, vU); alb *= tx.rgb;
#ifdef ALPHA
  if (tx.a < .5) discard;
#endif
#endif
#ifdef SHADE
  alb = mix(vec3(lm(alb)), alb, uTint.a) * uTint.rgb;
#endif
#ifdef TINT
  alb *= uCol;
#endif
  vec3 Ng = vN / max(length(vN), 1e-6), N = Ng; float ro = vM.x, ao = 1.;
#ifdef ARM
  vec3 ar = texture(arm, vU).rgb; ro *= ar.g; ao = mix(1., ar.r, .8);
#endif
#ifdef BK
  vec3 bk = texture(uBt, vU * uBs).rgb; ao *= mix(1., bk.b, uBa);
#endif
#ifdef NRM
  {
#ifdef NOTILE
    vec3 t = vec3(0., 0., 1.);
#else
    vec3 t = texture(nrm, vU).xyz * 2. - 1.; t.xy *= uNs;
#endif
#ifdef BK
    vec2 bn = bk.rg * 2. - 1.; t = vec3(t.xy / max(t.z, .3) + bn / max(sqrt(max(1. - dot(bn, bn), 0.)), .3), 1.);
#endif
    vec3 T = normalize(vT.xyz - Ng * dot(vT.xyz, Ng)), B = cross(Ng, T) * vT.w; N = normalize(T * t.x + B * t.y + Ng * t.z); }
#endif
#ifdef CHART
  vec3 E = texture(uLm, vL).rgb;
#ifdef NRM
  // рельеф штукатурки и пола: наклон фактуры к ближайшему светлому месту карты света
  { vec3 Nt = N - Ng; E *= clamp(1. + dot(Nt, vec3(0., 1., 0.)) * .6 + (Nt.x + Nt.z) * .3, .6, 1.4); }
#endif
#else
  vec3 E = max(vE, vec3(0.));
#ifdef NRM
  { vec3 D = vD.xyz; float f = length(D) > .2 ? vD.w : 0.; D = normalize(D + vec3(0., 1e-3, 0.)); float k = dot(Ng, D), a = max(k, .2), b = max(dot(N, D), 0.); f *= clamp(k * 3., 0., 1.); E *= clamp(mix(1. + (N.y - Ng.y) * .35, b / a, f), .55, 1.7); }
#endif
#endif
#ifdef CEIL
  E = mix(lm(E) * uWn, E, .55) * 1.2; // глаз и камера телефона «отбеливают» белое полотно: рыжий отсвет пола на нём почти не виден
#ifdef GRAIN
  { vec2 g = vW.xz * 620.; float w = fwidth(g.x) + fwidth(g.y), k = clamp(1.6 - w * .55, 0., 1.); if (k > 0.) E *= 1. + (gn(g) * .6 + gn(g * .43 + 7.) * .4 - .5) * .085 * k; } // мелкая фактура матового полотна: видна вблизи, издали исчезает
#endif
#endif
  if (uAmb.g > 0.) E += uAmb * exp(-2. * lm(E) / uAmb.g); // вид снаружи: спинки мебели, повёрнутые к стене, не чёрные
  vec3 V = normalize(cameraPosition - vW);
#ifdef THIN
  if (dot(Ng, V) < 0.) N = -N; al = 1. - pow(1. - al, 1. / max(abs(dot(Ng, V)), .2)); // тюль плотнее, когда смотрим вдоль складки
#endif
  float nv = clamp(dot(N, V), .02, 1.);
  // отражения: кубическая «панорама» комнаты с поправкой на место точки
  vec3 R = reflect(-V, N), sp = vec3(0.); float nv0 = nv;
  vec3 F0 = mix(vec3(.04), alb, vM.y);
  vec4 rr = ro * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a4 = min(rr.x * rr.x, exp2(-9.28 * nv)) * rr.x + rr.y; vec2 ab = vec2(-1.04, 1.04) * a4 + rr.zw;
  vec3 Fr = max(F0 * ab.x + ab.y, 0.);
  float oc = clamp(lm(E) * uRef, 0., 1.); oc = mix(oc, 1., vM.y * .5);
#ifdef PLANAR
  {
    vec4 q = uRm * vec4(vW + (N - Ng) * .35, 1.); vec2 u = q.xy / q.w; float D = length(cameraPosition - vW), r = uRp.x > 0. ? uRp.x : ro * ro;
    float h = max(textureLod(uRt, u, 3.).a, 0.), s = h / max(abs(dot(R, Ng)), .08), rad = s * r * .9 / (D + s) * uRp.z; vec4 c = vec4(0.);
    if (rad < .7) c = textureLod(uRt, u, 0.);
    else { float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uRp.w) * 6.2831853, ld = max(0., log2(rad * .55)); vec2 px = rad / vec2(textureSize(uRt, 0)); for (int i = 0; i < 12; i++) { float k = sqrt((float(i) + .5) / 12.), t = float(i) * 2.3999632 + ph; c += textureLod(uRt, u + vec2(cos(t), sin(t)) * k * px, ld); } c /= 12.; }
    sp = uDe > 0. ? c.rgb / max(1. - c.rgb, .02) : c.rgb; oc = 1.; Fr *= uRp.y;
  }
#elif !defined(DULL)
  if (uPk > 0.) { vec3 iR = 1. / (R + vec3(1e-5)), t = max((uB1 - vW) * iR, (uB0 - vW) * iR); float d = min(min(t.x, t.y), t.z); vec3 q = vW + R * max(d, 0.) - uPc; sp = textureLod(uProbe, q, uPk * sqrt(clamp(ro, 0., 1.)) * (1.7 - .7 * ro)).rgb; if (uDe > 0.) sp /= max(1. - sp, .02); }
#endif
  vec3 c = alb * (1. - vM.y) * E * ao / PI + sp * Fr * oc * ao;
#ifdef BK
  c += mix(alb, vec3(lm(alb)), .15) * (pow(1. - nv, 3.) * uSh) * E * ao / PI;
#endif
#ifdef EMI
  c += vG;
#endif
  c = mix(vec3(0.), min(c, vec3(60.)), greaterThanEqual(c, vec3(0.))); // без NaN: одна битая точка портит всю «панораму»
  o = vec4(fin(c), uPlane.w != 0. ? dot(uPlane.xyz, vW) + uPlane.w - 100. : al);
}`;
// плоские вещи: вид из окна, ореолы, рамка выбора
const FVS = `out vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FFS = `precision highp float; layout(location = 0) out vec4 o; in vec2 vU; uniform vec4 uC; uniform float uTx; uniform sampler2D map; ${FIN} void main() { vec4 c = uC; if (uTx > 0.) c *= texture(map, vU); o = vec4(fin(c.rgb), c.a); }`;
// стекло окна: ночью в нём отражается комната
const GFS = `precision highp float; precision highp samplerCube; layout(location = 0) out vec4 o; in vec3 vW, vN; uniform samplerCube uProbe; uniform vec3 uPc, uB0, uB1; uniform float uPk, uDe; ${FIN} void main() { vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.) N = -N; vec3 R = reflect(-V, N); float f = .06 + .94 * pow(1. - max(dot(N, V), 0.), 5.); vec3 c = vec3(0.); if (uPk > 0.) { vec3 iR = 1. / (R + vec3(1e-5)), t = max((uB1 - vW) * iR, (uB0 - vW) * iR); c = textureLod(uProbe, vW + R * max(min(min(t.x, t.y), t.z), 0.) - uPc, 0.).rgb; if (uDe > 0.) c /= max(1. - c, .02); } o = vec4(fin(c), f); }`;
const GVS = `out vec3 vW, vN; void main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
// последний проход: свечение, «плёнка» (ACES), мелкий шум против полос
const QVS = `out vec2 vU; void main() { vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const CFS = `precision highp float; layout(location = 0) out vec4 o; in vec2 vU; uniform sampler2D uS, uBl; uniform vec3 uX; uniform float uBk, uA; ${TM}
void main() { vec3 c = texture(uS, vU).rgb; if (uBk > 0.) c = mix(c, texture(uBl, vU).rgb, uBk); c = aces(c * uX); o = vec4(c, uA); }`;
const DITH = 'float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; o = vec4(c + d / 255., 1.);';
const PFS = `precision highp float; layout(location = 0) out vec4 o; in vec2 vU; uniform sampler2D uS; ${SRGB} void main() { vec3 c = srgb(clamp(texture(uS, vU).rgb, 0., 1.)); ${DITH} }`;
const DFS = CFS.replace('o = vec4(c, uA);', 'c = srgb(c);' + DITH).replace('void main', SRGB + ' void main');
const KFS = 'precision highp float; layout(location = 0) out vec4 o; in vec2 vU; uniform sampler2D uS; uniform float uA; void main() { o = vec4(texture(uS, vU).rgb, uA); }'; // просто перенести
const BDS = `precision highp float; layout(location = 0) out vec4 o; in vec2 vU; uniform sampler2D uS; uniform vec2 uPx; uniform float uK; vec3 g(vec2 u) { vec3 c = texture(uS, u).rgb; if (uK > 0.) c *= 1. / (1. + max(c.r, max(c.g, c.b)) * uK); return c; } void main() { vec3 c = g(vU) * 4.; c += g(vU + uPx * vec2(1., 1.)) + g(vU + uPx * vec2(-1., 1.)) + g(vU + uPx * vec2(1., -1.)) + g(vU - uPx); o = vec4(c / 8., 1.); }`;
const BUS = `precision highp float; layout(location = 0) out vec4 o; in vec2 vU; uniform sampler2D uS; uniform vec2 uPx; uniform float uW; void main() { vec3 c = texture(uS, vU + uPx * vec2(-2., 0.)).rgb + texture(uS, vU + uPx * vec2(2., 0.)).rgb + texture(uS, vU + uPx * vec2(0., 2.)).rgb + texture(uS, vU + uPx * vec2(0., -2.)).rgb; c += 2. * (texture(uS, vU + uPx * vec2(-1., 1.)).rgb + texture(uS, vU + uPx).rgb + texture(uS, vU + uPx * vec2(1., -1.)).rgb + texture(uS, vU - uPx).rgb); o = vec4(c / 12., uW); }`;
const S3 = (vs, fs, uniforms, o = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms, toneMapped: false, ...o });

const acesG = (r, g, b) => { const q = [[.59719, .35458, .04823], [.076, .90834, .01566], [.0284, .13383, .83777]].map(m => { const c = (m[0] * r + m[1] * g + m[2] * b) / .6; return (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081); }); const v = clamp(-.10208 * q[0] + 1.10813 * q[1] - .00605 * q[2], 0, 1); return v + .22 * (v * v * (3 - 2 * v) - v); };
// ================== сама комната ==================
export class Real3D {
  // o: { renderer, scene, cam, level, H, shape, night, inside, charts: [{mesh, kind, o, u, v, n, lu, lv, inside(x, y), rho, look}], lights: [...], entries, picks, dyn: Map, exposure(), onLit, still }
  constructor(o) {
    Object.assign(this, o); this.L = o.L || rlv(o.level); this.alive = true; this.gen = 0; this.units = new Map(); this.batches = []; this.group = new THREE.Group(); this.group.userData.real = true; this.scene.add(this.group); this.lit = 0;
    const r = this.renderer, gl = r.getContext(); this.gl = gl; gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
    this.fmt = this.pickFormat(); this.one = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.one.needsUpdate = true; this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    const zero = new THREE.CubeTexture(Array.from({ length: 6 }, () => { const c = document.createElement('canvas'); c.width = c.height = 1; return c; })); zero.generateMipmaps = false; zero.minFilter = THREE.LinearFilter; /* размер один, уменьшать нечего — см. noLoneMips в view3d.js */ zero.needsUpdate = true; this.zero = zero;
    this.U = { uProbe: { value: zero }, uPc: { value: new THREE.Vector3() }, uB0: { value: new THREE.Vector3() }, uB1: { value: new THREE.Vector3() }, uPk: { value: 0 }, uRef: { value: 1 }, uAmb: { value: new THREE.Vector3() }, uWn: { value: new THREE.Vector3(1, 1, 1) }, uEnc: { value: 0 }, uDe: { value: this.fmt.hf ? 0 : 1 }, uTm: { value: 0 }, uX: { value: new THREE.Vector3(1, 1, 1) }, uPlane: { value: new THREE.Vector4(0, 0, 0, 0) }, uLm: { value: this.black } };
    this.mats = new Map(); this.flats = new Map(); this.hdr = this.L.hdr && !this.fmt.enc; this.step = this.memo(); this.post = this.makePost();
  }
  // формат кадра с запасом яркости: 32 бита (как обычный) → 64 бита → сжатый обычный
  pickFormat() {
    const gl = this.gl, test = (i, f, t) => { const x = gl.createTexture(), b = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, 4, 4, 0, f, t, null); gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(b); gl.deleteTexture(x); while (gl.getError()) { } return ok; };
    const hf = test(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), r11 = test(gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT); this.renderer.state.reset();
    return { hf, r11, enc: !hf && !r11 };
  }
  rt(w, h, o = {}) {
    const { hf, r11 } = this.fmt, a = o.alpha, t = { depthBuffer: !!o.depth, samples: o.samples || 0, generateMipmaps: !!o.mips, minFilter: o.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter };
    if (o.ldr) t.type = THREE.UnsignedByteType; else if (r11 && !a) Object.assign(t, { type: THREE.HalfFloatType, format: THREE.RGBFormat, internalFormat: 'R11F_G11F_B10F' }); else if (hf) t.type = THREE.HalfFloatType; else t.type = THREE.UnsignedByteType;
    const x = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), t); x.texture.colorSpace = THREE.NoColorSpace; return x;
  }
  // ---------- материалы
  mat(key, def, uni = {}, o = {}) {
    if (this.mats.has(key)) return this.mats.get(key); const D = {}; def.forEach(d => D[d] = 1); if (this.L.hdr && !this.L.plain) D.CEN = 1;
    const m = S3(VS, FS, { ...this.U, ...uni }, { defines: D, ...o }); this.mats.set(key, m); return m;
  }
  flat(mt) { // вид из окна, ореолы, рамка
    if (this.flats.has(mt)) return this.flats.get(mt); const c = mt.color, m = S3(FVS, FFS, { uC: { value: new THREE.Vector4(c.r, c.g, c.b, mt.opacity) }, uTx: { value: mt.map ? 1 : 0 }, map: { value: mt.map || this.one }, uEnc: this.U.uEnc, uTm: this.U.uTm, uX: this.U.uX }, { transparent: mt.transparent, blending: mt.blending, depthWrite: mt.depthWrite, side: mt.side });
    m.userData.flat = true; this.flats.set(mt, m); return m;
  }
  glass() { return this.glassM || (this.glassM = S3(GVS, GFS, { uProbe: this.U.uProbe, uPc: this.U.uPc, uB0: this.U.uB0, uB1: this.U.uB1, uPk: this.U.uPk, uDe: this.U.uDe, uEnc: this.U.uEnc, uTm: this.U.uTm, uX: this.U.uX }, { transparent: true, depthWrite: false, side: THREE.DoubleSide })); }
  // всё, что не освещается (ореолы, вид из окна, рамка выбора, стёкла), — на наши простые материалы
  sync() { this.scene.traverse(m => { if (!m.isMesh || !m.material || m.userData.real) return; const t = m.material; if (t.isMeshBasicMaterial) { m.userData.mat0 = t; m.material = this.flat(t); } else if (isGlass(t)) m.material = this.glass(); }); }
  // ---------- собрать комнату: карты плоскостей + предметы
  build() {
    const L = this.L, t0 = performance.now(); this.scene.updateMatrixWorld(true); this.sync();
    // предметы
    const seen = new Set(), units = []; const chartMesh = new Set(this.charts.map(c => { c.mesh.layers.set(LAY); return c.mesh; }));
    this.scene.children.forEach(root => {
      if (root === this.group || root.isLight || chartMesh.has(root)) return; seen.add(root); let u = this.units.get(root), pend = root.userData.pendN;
      let nm = 0; root.traverse(m => { if (m.isMesh) nm++; }); if (!u || u.nm !== nm) { u = makeUnit(root, L.tess, { glow: this.night, fix: root.userData.fix, occ: !root.userData.noOcc && !root.userData.fix, cq: L.cq }) || { empty: true }; u.nm = nm; this.units.set(root, u); }
      if (!u.empty) units.push(u);
    });
    [...this.units.keys()].forEach(k => { if (!seen.has(k)) this.units.delete(k); }); this.live = units;
    // карты: раскладка в одну картинку
    const AW = this.level === 'lite' ? 512 : 1024; let x = 1, y = 1, rh = 0; const CH = this.charts; CH.forEach(c => { const r = c.kind === 'floor' ? L.fl : c.kind === 'ceil' ? L.cl : L.wl; c.w = clamp(Math.ceil(c.lu / r) + 1, 4, AW - 2); c.h = clamp(Math.ceil(c.lv / r) + 1, 4, 1022); const q = c.kind === 'floor' ? Math.max(.05, L.fl * 1.6) : Math.max(.08, r * 2); c.cw = clamp(Math.ceil(c.lu / q) + 1, 3, c.w); c.ch = clamp(Math.ceil(c.lv / q) + 1, 3, c.h); c.su = (c.cw - 1) / c.lu; c.sv = (c.ch - 1) / c.lv; });
    CH.slice().sort((a, b) => b.h - a.h).forEach(c => { if (x + c.w + 1 > AW) { x = 1; y += rh + 2; rh = 0; } c.ax = x; c.ay = y; x += c.w + 2; rh = Math.max(rh, c.h); }); const AH = y + rh + 1; this.aw = AW; this.ah = AH;
    // точки: мелкие карты (F), грубые (C), мебель (V)
    let NF = 0, NC = 0; CH.forEach(c => { c.fbase = NF; NF += c.w * c.h; c.base = NC; NC += c.cw * c.ch; }); let NV = 0; units.forEach(u => { u.p0 = NV; NV += u.np; }); const NG = NC + NV, n = NF + NG;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), rot = new Uint32Array(n), self = new Uint8Array(n), skip = new Uint8Array(NF), cskip = new Uint8Array(NG), rho = this.rho = new Float32Array(NG * 3), fr = v => v - Math.floor(v);
    const mk = (a, b) => (fr(a) * 65536 | 0) + (fr(b) * 65536 | 0) * 65536;
    CH.forEach(c => { [[c.w, c.h, c.fbase, skip, 0], [c.cw, c.ch, NF + c.base, cskip, NF]].forEach(([w, h, b, sk, off]) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = b + j * w + i, su = c.lu / (w - 1), sv = c.lv / (h - 1), s = c.spot(clamp(i * su, .012, c.lu - .012), clamp(j * sv, .012, c.lv - .012), Math.max(su, sv) * 1.5); rot[q] = mk((BAY[(j & 3) * 4 + (i & 3)] + .5) / 16, (BAY[(i & 3) * 4 + (j + 2 & 3)] + .5) / 16); /* узор 4×4: лёгкое сглаживание убирает его целиком */ if (!s) { sk[q - off] = 1; continue; }
      for (let k = 0; k < 3; k++) { P[q * 3 + k] = c.o[k] + c.u[k] * s[0] + c.v[k] * s[1]; N[q * 3 + k] = c.n[k]; } } }); });
    units.forEach(u => { const m = u.root.matrixWorld, e = m.elements; _n.getNormalMatrix(m); const ne = _n.elements; for (let i = 0; i < u.np; i++) { const a = i * 3, b = (NF + NC + u.p0 + i) * 3, x0 = u.pp[a], y0 = u.pp[a + 1], z0 = u.pp[a + 2], nx = u.pn[a], ny = u.pn[a + 1], nz = u.pn[a + 2]; P[b] = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12]; P[b + 1] = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13]; P[b + 2] = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14]; let X = ne[0] * nx + ne[3] * ny + ne[6] * nz, Y = ne[1] * nx + ne[4] * ny + ne[7] * nz, Z = ne[2] * nx + ne[5] * ny + ne[8] * nz; const l = Math.hypot(X, Y, Z) || 1; N[b] = X / l; N[b + 1] = Y / l; N[b + 2] = Z / l; const q = NF + NC + u.p0 + i; rot[q] = mk((i + u.p0) * .7548776662 + .31, (i + u.p0) * .5698402910); self[q] = u.fix ? 1 : 0; } });
    units.forEach(u => { for (let i = 0; i < u.np * 3; i++) rho[(NC + u.p0) * 3 + i] = clamp(u.pr[i], 0, .88); }); const veil = this.veil = new Uint8Array(NV); units.forEach(u => u.parts.forEach(Q => { if (Q.vp && Q.thin && Q.mt.transparent && !Q.mt.map) for (let i = 0; i < Q.vp.length; i++) veil[u.p0 + Q.vp[i]] = veil[u.p0 + Q.vp[i] + 1] = 1; })); this.chartRho();
    // треугольники для лучей
    let nt = 0, nd = 0; CH.forEach(c => { nt += c.mesh.geometry.index.count / 3; }); units.forEach(u => { if (!u.fix) u.parts.forEach(Q => { const t = Q.I.length / 3; nd += t * (Q.thin ? 12 : 6); for (let i = 0; i < t; i++) if (Q.occ[i]) nt++; }); });
    const T = new Float32Array(nt * 9), TI = new Int32Array(nt * 6), ed = new Uint32Array(nd); let tn = 0, en = 0; // сразу плотные массивы нужного размера: обычные на большой комнате съедали до 100 МБ
    const edge = (a, b) => { ed[en++] = a; ed[en++] = b; };
    CH.forEach((c, ci) => { const g = c.mesh.geometry, p = g.attributes.position, ix = g.index.array, m = c.mesh.matrixWorld, v = (i, o) => { _v.fromBufferAttribute(p, i).applyMatrix4(m); T[o] = _v.x; T[o + 1] = _v.y; T[o + 2] = _v.z; }; c.flip = turned(g, m, c.n); for (let i = 0; i < ix.length; i += 3, tn++) { const o = tn * 9; v(ix[i], o); v(ix[i + (c.flip ? 2 : 1)], o + 3); v(ix[i + (c.flip ? 1 : 2)], o + 6); TI[tn * 6] = -1 - ci; TI[tn * 6 + 3] = -1; } });
    units.forEach(u => { if (u.fix) return; const e = u.root.matrixWorld.elements, b0 = NC + u.p0; u.parts.forEach(Q => { const vp = Q.vp, n1 = Q.P.length / 3, W = new Float32Array(n1 * 3); for (let i = 0; i < n1; i++) { const x0 = Q.P[i * 3], y0 = Q.P[i * 3 + 1], z0 = Q.P[i * 3 + 2]; W[i * 3] = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12]; W[i * 3 + 1] = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13]; W[i * 3 + 2] = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14]; }
      for (let i = 0, t = 0; i < Q.I.length; i += 3, t++) {
        const a = Q.I[i], b = Q.I[i + 1], c = Q.I[i + 2], pa = vp[a], pb = vp[b], pc = vp[c]; for (let q = 0; q < (Q.thin ? 2 : 1); q++) { const e0 = u.p0 + q; if (pa !== pb) edge(e0 + pa, e0 + pb); if (pb !== pc) edge(e0 + pb, e0 + pc); if (pc !== pa) edge(e0 + pc, e0 + pa); }
        const oc = Q.occ[t]; if (!oc) continue; for (let k = 0; k < 3; k++) { T[tn * 9 + k] = W[a * 3 + k]; T[tn * 9 + 3 + k] = W[b * 3 + k]; T[tn * 9 + 6 + k] = W[c * 3 + k]; } const o = tn++ * 6; TI[o] = b0 + pa; TI[o + 1] = b0 + pb; TI[o + 2] = b0 + pc;
        if (oc === -2) { TI[o + 3] = b0 + pa + 1; TI[o + 4] = b0 + pb + 1; TI[o + 5] = b0 + pc + 1; } else if (oc < 0) TI[o + 3] = -1; else { TI[o + 3] = b0 + vp[a + oc]; TI[o + 4] = b0 + vp[b + oc]; TI[o + 5] = b0 + vp[c + oc]; }
      } }); }); const edges = ed.subarray(0, en);
    // соседи точек (сглаживание)
    const nb0 = new Uint32Array(NV + 1); for (let i = 0; i < edges.length; i++) nb0[edges[i] + 1]++; for (let i = 0; i < NV; i++) nb0[i + 1] += nb0[i]; const nb = new Uint32Array(edges.length), fill = nb0.slice(); for (let i = 0; i < edges.length; i += 2) { nb[fill[edges[i]]++] = edges[i + 1]; nb[fill[edges[i + 1]]++] = edges[i]; }
    this.D = { P, N, rot, self, skip, cskip, T, TI, nb, nb0, NF, NC, NV, NG }; this.meshes(); this.prepMs = performance.now() - t0;
  }
  chartRho() { this.charts.forEach(c => { for (let i = 0; i < c.cw * c.ch; i++) for (let k = 0; k < 3; k++) this.rho[(c.base + i) * 3 + k] = clamp(c.rho[k], 0, .88); }); }
  // ---------- сетки для рисования: всё неподвижное склеено по материалам, своя мебель — отдельно (её двигают)
  meshes() {
    this.batches.forEach(b => { b.mesh.geometry.dispose(); this.group.remove(b.mesh); }); this.batches = []; const f = (g, n, a, s, t) => g.setAttribute(n, new THREE.BufferAttribute(a, s, !!t));
    // пол, потолок, стены
    const byMat = new Map(); this.charts.forEach(c => { const k = c.kind === 'wall' ? 'wall' : c.kind; if (!byMat.has(k)) byMat.set(k, []); byMat.get(k).push(c); });
    byMat.forEach((cs, k) => {
      const P = [], N = [], U = [], U1 = [], T = [], I = []; cs.forEach(c => { const g = c.mesh.geometry, p = g.attributes.position, uv = g.attributes.uv, b = P.length / 3, m = c.mesh.matrixWorld; for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(m); P.push(_v.x, _v.y, _v.z); N.push(...c.n); const dx = _v.x - c.o[0], dy = _v.y - c.o[1], dz = _v.z - c.o[2], a = dx * c.u[0] + dy * c.u[1] + dz * c.u[2], e = dx * c.v[0] + dy * c.v[1] + dz * c.v[2]; U.push(uv.getX(i) / (c.size || 1), uv.getY(i) / (c.size || 1)); U1.push((c.ax + .5 + a / c.lu * (c.w - 1)) / this.aw, (c.ay + .5 + e / c.lv * (c.h - 1)) / this.ah); T.push(...c.u, _v.set(...c.n).cross(new THREE.Vector3(...c.u)).dot(new THREE.Vector3(...c.v)) < 0 ? -1 : 1); } const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) I.push(b + ix[i], b + ix[i + (c.flip ? 2 : 1)], b + ix[i + (c.flip ? 1 : 2)]); });
      const g = new THREE.BufferGeometry(), nv = P.length / 3; f(g, 'position', new Float32Array(P), 3); f(g, 'normal', new Float32Array(N), 3); f(g, 'uv', new Float32Array(U), 2); f(g, 'uv1', new Float32Array(U1), 2); f(g, 'tangent', new Float32Array(T), 4); f(g, 'aC', new Float32Array(nv * 4).fill(1), 4); const M = new Float32Array(nv * 2); for (let i = 0; i < nv; i++) { M[i * 2] = cs[0].rough; } f(g, 'aM', M, 2); g.setIndex(I);
      const mesh = new THREE.Mesh(g, this.chartMat(cs[0])); mesh.frustumCulled = false; this.addBatch(mesh, { chart: k, cs });
    });
    // предметы
    const stat = [], dyn = []; this.live.forEach(u => (this.dyn && this.dyn.has(u.root) ? dyn : stat).push(u)); this.bake1(stat, false); dyn.forEach(u => this.bake1([u], true));
  }
  addBatch(mesh, b) { mesh.userData.real = true; b.mesh = mesh; this.group.add(mesh); this.batches.push(b); return b; }
  bake1(units, dyn) {
    const by = new Map(); units.forEach(u => u.parts.forEach(Q => { const k = Q.k.replace(/\|S$/, ''); if (!by.has(k)) by.set(k, []); by.get(k).push([u, Q]); }));
    by.forEach((list, k) => {
      let nv = 0, ni = 0; list.forEach(([, Q]) => { nv += Q.P.length / 3; ni += Q.I.length; }); const mt = list[0][1].mt, tex = !!mt.map, P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Float32Array(nv * 4), M = new Float32Array(nv * 2), G = tex ? null : new Float32Array(nv * 3), I = new Uint32Array(ni), src = [], hasN = !!mt.normalMap || !!mt.userData.bk; let v0 = 0, i0 = 0, emi = false;
      list.forEach(([u, Q]) => {
        const n = Q.P.length / 3, m = u.root.matrixWorld, e = m.elements; _n.getNormalMatrix(m); const ne = _n.elements; for (let i = 0; i < n; i++) { const a = i * 3, b = (v0 + i) * 3; if (dyn) { for (let c = 0; c < 3; c++) { P[b + c] = Q.P[a + c]; N[b + c] = Q.N[a + c]; } } else { const x = Q.P[a], y = Q.P[a + 1], z = Q.P[a + 2], nx = Q.N[a], ny = Q.N[a + 1], nz = Q.N[a + 2]; P[b] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[b + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[b + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; const X = ne[0] * nx + ne[3] * ny + ne[6] * nz, Y = ne[1] * nx + ne[4] * ny + ne[7] * nz, Z = ne[2] * nx + ne[5] * ny + ne[8] * nz, l = Math.hypot(X, Y, Z) || 1; N[b] = X / l; N[b + 1] = Y / l; N[b + 2] = Z / l; } }
        U.set(Q.U, v0 * 2); C.set(Q.C, v0 * 4); M.set(Q.M, v0 * 2); if (G) G.set(Q.G, v0 * 3); for (let i = 0; i < Q.I.length; i++) I[i0 + i] = Q.I[i] + v0; src.push({ u, Q, v0, n }); v0 += n; i0 += Q.I.length;
      });
      const g = new THREE.BufferGeometry(), f = (nm, a, s) => g.setAttribute(nm, new THREE.BufferAttribute(a, s)); f('position', P, 3); f('normal', N, 3); f('uv', U, 2); f('aC', C, 4); f('aM', M, 2); if (G) f('aG', G, 3); f('aE', new Float32Array(nv * 3), 3); g.setIndex(new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(I) : I, 1));
      if (hasN) { f('tangent', tangents(P, N, U, I), 4); g.setAttribute('aD', new THREE.BufferAttribute(new Int8Array(nv * 4), 4, true)); }
      const def = [], uni = {}; if (tex) { def.push('MAP'); uni.map = { value: mt.map }; } else def.push('EMI'); if (mt.roughnessMap) { def.push('ARM'); uni.arm = { value: mt.roughnessMap }; } if (hasN) { def.push('NRM'); if (mt.normalMap) { uni.nrm = { value: mt.normalMap }; uni.uNs = { value: mt.normalScale.x }; } else def.push('NOTILE'); } if (mt.userData.bk) { const b = mt.userData.bk; def.push('BK'); uni.uBt = { value: b.t }; uni.uBs = { value: b.s }; uni.uSh = { value: b.sh || 0 }; uni.uBa = { value: b.ao ?? 1 }; } const kk = k.split('|'), thin = list[0][1].thin; if (kk[3]) def.push('ALPHA'); if (thin) def.push('THIN'); const tr = kk[4] === 'T' && !kk[3];
      const mesh = new THREE.Mesh(g, this.mat(k, def, uni, { side: thin ? THREE.DoubleSide : THREE.FrontSide, ...(tr ? { transparent: true, depthWrite: false } : {}) })); if (tex) mesh.material.uniforms.map.value = mt.map; mesh.frustumCulled = dyn; if (dyn) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(units[0].root.matrixWorld); mesh.matrixWorldNeedsUpdate = true; }
      this.addBatch(mesh, { src, G0: G ? G.slice() : null, dyn: dyn ? units[0].root : null });
    });
  }
  chartMat(c) {
    const m = c.mat; if (c.kind === 'ceil') { const s = c.look === 'SATIN' ? 1 : c.look === 'GLOSS' ? 2 : 0; return this.mat('ceil' + s, ['CHART', 'TINT', 'CEIL'].concat(s ? ['PLANAR'] : this.L.hdr && !this.L.plain ? ['DULL', 'GRAIN'] : ['DULL']), { uCol: c.col, ...(s ? this.planarU('c') : {}) }); }
    const uni = { uCol: c.col, map: { value: m.map || this.one }, nrm: { value: m.nrm || this.one }, arm: { value: m.arm || this.one }, uNs: { value: m.ns ?? 1 } }, def = ['CHART', 'TINT', 'MAP'], wall = c.kind === 'wall'; if (wall) def.push('DULL'); if (m.nrm && (!wall || this.L.hdr)) def.push('NRM'); if (m.arm && !wall) def.push('ARM'); if (m.tint) { def.push('SHADE'); uni.uTint = { value: m.tint }; }
    if (c.kind === 'floor' && this.L.refl) { def.push('PLANAR'); Object.assign(uni, this.planarU('f')); }
    return this.mat(c.kind + '|' + (m.key || '') + def.join(), def, uni);
  }
  planarU(k) { const p = this['pl_' + k] || (this['pl_' + k] = { uRt: { value: this.black }, uRm: { value: new THREE.Matrix4() }, uRp: { value: new THREE.Vector4(0, 1, 1000, 0) }, uRk: { value: 0 } }); return p; }
  setFloor(m) { const c = this.charts.find(x => x.kind === 'floor'), was = c.mat; c.mat = m; ['map', 'nrm', 'arm'].forEach(k => { if (was[k] && was[k] !== m[k]) was[k].dispose(); }); /* прежний пол — прочь из видеопамяти */ c.rough = m.rough; c.rho = m.rho; c.size = m.size; const b = this.batches.find(x => x.chart === 'floor'); b.mesh.material = this.chartMat(c); const uv = b.mesh.geometry.attributes.uv, u0 = c.mesh.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0.getX(i) / c.size, u0.getY(i) / c.size); uv.needsUpdate = true; const M = b.mesh.geometry.attributes.aM; for (let i = 0; i < M.count; i++) M.setX(i, m.rough); M.needsUpdate = true; this.relight(true); }
  // материал сменил цвет (плинтус вслед за полом): правим цвет вершин и отражённый свет, лучи не пересчитываем
  recolor(mt) {
    const c = mt.color, av = texAvg(mt.map), NC = this.D.NC;
    this.batches.forEach(b => { if (!b.src) return; let hit = false; const C = b.mesh.geometry.attributes.aC, M = b.mesh.geometry.attributes.aM; b.src.forEach(({ u, Q, v0, n }) => { if (Q.mt !== mt) return; hit = true; for (let i = 0; i < n; i++) { C.setXYZ(v0 + i, c.r, c.g, c.b); M.setX(v0 + i, mt.roughness); Q.C[i * 4] = c.r; Q.C[i * 4 + 1] = c.g; Q.C[i * 4 + 2] = c.b; Q.M[i * 2] = mt.roughness; if (!Q.vp) continue; const j = Q.vp[i] * 3; [c.r * av[0], c.g * av[1], c.b * av[2]].forEach((x, k) => { u.pr[j + k] = x; this.rho[(NC + u.p0) * 3 + j + k] = clamp(x, 0, .88); }); } }); if (hit) { C.needsUpdate = M.needsUpdate = true; if (b.mesh.material.uniforms.map) b.mesh.material.uniforms.map.value = mt.map || this.one; } });
  }
  setWall(rho) { this.charts.forEach(c => { if (c.kind === 'wall') c.rho = rho; }); this.relight(true); }
  move() { this.scene.updateMatrixWorld(true); this.batches.forEach(b => { if (b.dyn) { b.mesh.matrix.copy(b.dyn.matrixWorld); b.mesh.matrixWorldNeedsUpdate = true; } }); }
  // ---------- расчёт света
  fitLamps() { [...this.entries.values()].forEach(e => (e.real || []).forEach(l => { const u = l.fix && this.units.get(l.fix); if (!u || !u.box) return; const m = l.fix.matrixWorld.elements, b = u.box; if (l.ch) { l.p[1] = Math.min(m[13] + (b.min.y + b.max.y) / 2, m[13] - .32); l.r = clamp(Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * .36, .08, .5); } else l.p[1] = Math.min(l.p[1], m[13] + b.min.y - .004); })); }
  lightRows() { this.fitLamps(); const E = [...this.entries.values()].filter(e => e.real && e.real.length), rows = [], pos = []; const bg = new Map(); (this.base || []).forEach(l => { const k = l.type + l.c.join(); if (!bg.has(k)) bg.set(k, []); bg.get(k).push(l); }); bg.forEach(real => E.push({ real, on: true, base: true, soft: real[0].type === 4 })); this.ents = E; E.forEach((e, i) => { const c = new THREE.Vector3(); e.real.forEach(l => { const r = new Float32Array(24); r.set([l.type, ...l.p, ...(l.d || [0, -1, 0]), l.I, l.r || 0, l.co ?? 0, l.ci ?? 0, l.pw ?? 1, ...(l.q || [0, 0, 0]), ...(l.w || [0, 0, 0]), i, l.sh === false ? 0 : 1, l.tmin ?? .02]); rows.push(r); c.x += l.p[0] + (l.type === 2 ? (l.q[0] - l.p[0]) / 2 : 0); c.y += l.type === 3 ? l.d[1] * 50 : l.p[1]; c.z += l.p[2] + (l.type === 2 ? (l.q[2] - l.p[2]) / 2 : 0); }); pos.push(c.x / e.real.length, c.y / e.real.length, c.z / e.real.length); }); const a = new Float32Array(rows.length * 24); rows.forEach((r, i) => a.set(r, i * 24)); this.lpos = new Float32Array(pos); return a; }
  threads() { const c = navigator.hardwareConcurrency || 4; return clamp(c >= 8 ? 5 : c >= 6 ? 4 : c - 1, 1, this.L.th || 5); }
  start() { // пересчитать всё (открытие, мебель передвинули): старый свет остаётся, пока не готов новый
    clearTimeout(this.restT); const g = ++this.gen, D = this.D, L = this.L, t0 = performance.now(), PS = this.passes = this.night ? L.passes : L.passes.concat(this.level === 'lite' ? [32] : [64]), KM = PS.reduce((a, b) => a + b, 0); this.t0 = t0; const lights = this.lightRows(), NE = Math.max(1, this.ents.length);
    if (!this.pool) { const n = this.threads(); this.pool = Array.from({ length: n }, (_, i) => { const w = { busy: 0 }; w.h = spawn(m => this.msg(w, m), this.noWorker); return w; }); if (!this.solver) { const q = this.solver = {}; q.h = spawn(m => this.msg(q, m), this.noWorker); } if (!this.pool[0].h.worker) { this.pool.slice(1).forEach(w => w.h.stop()); this.pool.length = 1; } }
    const charts = this.charts.map(c => ({ o: c.o, u: c.u, v: c.v, su: c.su, sv: c.sv, w: c.w, h: c.h, cw: c.cw, ch: c.ch, base: c.base, fbase: c.fbase, ax: c.ax, ay: c.ay }));
    this.pool.forEach(w => { w.busy = 0; w.q = []; w.h.post({ t: 'trace', gen: g, tris: D.T, info: D.TI, P: D.P, N: D.N, rot: D.rot, self: D.self, charts, lights, NF: D.NF, NG: D.NG, NE }); });
    this.solver.h.post({ t: 'solver', gen: g, NF: D.NF, NG: D.NG, NC: D.NC, NE, KM, charts, aw: this.aw, ah: this.ah, skip: D.skip, cskip: D.cskip, nb: D.nb, nb0: D.nb0, rho: this.rho, K0: PS[0], fine: this.ents.map(e => e.soft ? [1, 2, 1] : e.real[0].type === 2 ? [] : L.S <= 4 ? [1, 2] : L.S <= 8 ? [1] : []), veil: this.veil, lpos: this.lpos, vpos: D.P.slice((D.NF + D.NC) * 3) });
    if (this.solver.h.worker && this.pool[0].h.worker) ['P', 'N', 'rot', 'self', 'skip', 'cskip', 'T', 'TI', 'nb', 'nb0'].forEach(k => { const b = D[k].buffer; if (b.transfer) try { b.transfer(0); } catch (e) { } });
    this.D = { NF: D.NF, NC: D.NC, NV: D.NV, NG: D.NG }; // потоки получили свои копии — здесь эти десятки мегабайт больше не нужны (перед новым расчётом их соберёт build)
    // очередь: сначала быстрый проход, потом точнее
    const jobs = [], n = D.NF + D.NG, st = 768, push = (stage, o, a, b) => { for (let i = a; i < b; i += st) jobs.push({ stage, m: { t: 'job', gen: g, from: i, to: Math.min(b, i + st), ...o } }); };
    push(0, { k: 'direct', S: 2 }, 0, D.NF); push(0, { k: 'direct', S: 2 }, D.NF + D.NC, n); let k = 0; PS.forEach((q, i) => { push(i, { k: 'hits', k0: k, k1: k + q }, D.NF, n); k += q; if (i === 0) { push(1, { k: 'hits', k0: 0, k1: 4 }, 0, D.NF); push(1, { k: 'direct', S: L.S }, 0, D.NF); push(1, { k: 'direct', S: L.S }, D.NF + D.NC, n); } });
    jobs.sort((a, b) => a.stage - b.stage); this.jobs = jobs; this.left = []; jobs.forEach(j => { this.left[j.stage] = (this.left[j.stage] || 0) + 1; }); this.stage = 0; this.Kready = 0; this.total = jobs.length; this.doneN = 0; this.pool.forEach(w => this.feed(w));
  }
  feed(w) { while (w.busy < 2 && this.jobs && this.jobs.length) { const j = this.jobs.shift(); w.busy++; w.h.post({ ...j.m }); w.q.push(j); } }
  msg(w, m) {
    if (!this.alive) return; if (m.t === 'fail') { this.onFail && this.onFail(m.msg); return; } if (m.t === 'inited') return;
    if (m.t === 'direct' || m.t === 'hits') {
      if (m.gen !== this.gen) { return; } w.busy--; const j = w.q.shift(); this.solver.h.post(m, [m.r.buffer]); this.doneN++;
      if (--this.left[j.stage] === 0) { let s = this.stage; while (s < this.left.length && !this.left[s]) { this.Kready += this.passes[s] || 0; s++; } if (s !== this.stage) { this.stage = s; this.solve(); } }
      this.feed(w); if (this.doneN === this.total) this.restT = setTimeout(() => this.rest(), this.L.th < 5 ? 200 : 5000); return;
    }
    if (m.t === 'lit') { this.solving = false; if (m.gen === this.gen) this.apply(m); if (this.again) { this.again = false; this.solve(); } }
  }
  // всё посчитано: лучевики держат по копии комнаты (до 100 МБ каждый) — отпускаем; мебель передвинут — start позовёт новых
  rest() { if (!this.alive || !this.pool || this.jobs.length) return; this.pool.forEach(w => w.h.stop()); this.pool = null; }
  weights() { const w = new Float32Array(this.ents.length * 3 || 3); this.ents.forEach((e, i) => { if (e.on === false) return; const c = e.real[0].c; w[i * 3] = c[0]; w[i * 3 + 1] = c[1]; w[i * 3 + 2] = c[2]; }); return w; }
  solve() { if (!this.alive || !this.Kready) return; if (this.solving) { this.again = true; return; } this.solving = true; this.solver.h.post({ t: 'solve', gen: this.gen, id: ++this.sid, w: this.weights(), K: this.Kready, bounces: 5, rho: this.rhoNew ? this.rho : null, amb: this.amb }); this.rhoNew = false; }
  relight(rho) { if (rho) { this.chartRho(); this.rhoNew = true; } this.emissive(); this.solve(); }
  sid = 0;
  // выдержка «фотоаппарата» по средней яркости комнаты: погасили половину ламп — стало темнее, но не чёрно
  autoExposure() { return this.night ? .92 * clamp(Math.pow(1.9 / Math.max(this.mean, .02), .65), .4, 3) : clamp(1.9 / Math.max(this.wallE, .05), .1, 3); }
  // баланс белого, как в камере телефона: белый потолок под тёплыми лампами выглядит почти белым
white() { const c = this.wbc || [1, 1, 1], L = lum(...c), k = this.night ? .8 : .82, X = this.exposure(); this.U.uWn.value.set(Math.pow(c[0] / L, k), Math.pow(c[1] / L, k), Math.pow(c[2] / L, k)); return _v.set(X * Math.pow(L / c[0], k), X * Math.pow(L / c[1], k), X * Math.pow(L / c[2], k)); }
  apply(m) {
    if (!this.lmT || this.lmT.image.height !== this.ah || this.lmT.image.width !== this.aw) { this.lmT && this.lmT.dispose(); const t = this.lmT = new THREE.DataTexture(m.atl, this.aw, this.ah, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; this.U.uLm.value = t; } else this.lmT.image.data = m.atl; this.lmT.needsUpdate = true;
    this.batches.forEach(b => { if (!b.src) return; const E = b.mesh.geometry.attributes.aE, A = E.array, D = b.mesh.geometry.attributes.aD, V = m.V; b.src.forEach(({ u, Q, v0, n }) => {
      if (u.fix) { const c = u.p0 * 4; for (let i = 0; i < n; i++) { const a = i * 3, x = Q.N[a], y = Q.N[a + 1], z = Q.N[a + 2], ax = c + (x > 0 ? 0 : 4), ay = c + (y > 0 ? 8 : 12), az = c + (z > 0 ? 16 : 20); for (let k = 0; k < 3; k++) A[(v0 + i) * 3 + k] = V[ax + k] * x * x + V[ay + k] * y * y + V[az + k] * z * z; } }
      else if (Q.thin) { const p = u.p0, vp = Q.vp; for (let i = 0; i < n; i++) { const a = (p + vp[i]) * 4, o = (v0 + i) * 3; for (let k = 0; k < 3; k++) A[o + k] = (V[a + k] + V[a + 4 + k]) * .58; } }
      else { const p = u.p0, vp = Q.vp; for (let i = 0; i < n; i++) { const a = (p + vp[i]) * 4, o = (v0 + i) * 3; A[o] = V[a]; A[o + 1] = V[a + 1]; A[o + 2] = V[a + 2]; } if (D && m.dir) { const d = D.array; for (let i = 0; i < n; i++) { const a = (p + vp[i]) * 4, o = (v0 + i) * 4; d[o] = m.dir[a]; d[o + 1] = m.dir[a + 1]; d[o + 2] = m.dir[a + 2]; d[o + 3] = m.dir[a + 3]; } } }
    }); E.needsUpdate = true; if (D) D.needsUpdate = true; });
    const fi = this.charts.findIndex(c => c.kind === 'floor'), fa = lum(m.avg[fi * 3], m.avg[fi * 3 + 1], m.avg[fi * 3 + 2]); this.mean = m.mean; this.floorE = fa; { const c = [1e-5, 1e-5, 1e-5]; this.charts.forEach((q, i) => { if (q.kind !== 'floor') for (let k = 0; k < 3; k++) c[k] += m.avg[i * 3 + k] * q.lu * q.lv; }); this.wbc = c; const L = lum(...c), a = this.inside === false ? .5 * this.wallE / L : 0; this.U.uAmb.value.set(c[0] * a, c[1] * a, c[2] * a); } this.U.uRef.value = 1.6 / Math.max(fa, 1e-4); this.lit++; { let q = 0, a = 0; this.charts.forEach((c, i) => { if (c.kind === 'floor') return; const w = c.lu * c.lv; a += w; q += w * lum(m.avg[i * 3], m.avg[i * 3 + 1], m.avg[i * 3 + 2]); }); this.wallE = q / Math.max(a, 1e-6); } this.bakeMs = performance.now() - this.t0; if (!this.firstMs) this.firstMs = this.bakeMs; if (this.stage >= this.left.length) this.done = true;
    this.probeDirty = true; this.onLit && this.onLit(this);
  }
  emissive() { // плафоны гаснут вместе с клавишей
    this.batches.forEach(b => { if (!b.G0) return; const a = b.mesh.geometry.attributes.aG; let ch = false; b.src.forEach(({ u, v0, n }) => { const e = u.sw; if (!e) return; const k = e.on === false ? 0 : 1; if (u.gk === k && b.gs) return; ch = true; for (let i = v0 * 3; i < (v0 + n) * 3; i++) a.array[i] = b.G0[i] * k; }); if (ch) a.needsUpdate = true; });
  }
  // ---------- картинка
  makePost() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const q = new THREE.Mesh(g); q.frustumCulled = false; const sc = new THREE.Scene(); sc.add(q); const cam = new THREE.Camera(), nd = { depthTest: false, depthWrite: false };
    const mix = { ...nd, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor }, u = () => ({ uS: { value: null }, uBl: { value: this.black }, uX: this.U.uX, uBk: { value: 0 }, uA: { value: 1 } });
    return { q, sc, cam, direct: S3(QVS, DFS, u(), nd), acc: S3(QVS, CFS, u(), mix), copy: S3(QVS, KFS, { uS: { value: null }, uA: { value: 1 } }, mix), put: S3(QVS, KFS, { uS: { value: null }, uA: { value: 1 } }, nd), show: S3(QVS, PFS, { uS: { value: null } }, nd), down: S3(QVS, BDS, { uS: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0 } }, nd), up: S3(QVS, BUS, { uS: { value: null }, uPx: { value: new THREE.Vector2() }, uW: { value: 1 } }, mix) };
  }
  quad(m, rt) { const p = this.post; p.q.material = m; this.renderer.setRenderTarget(rt); this.renderer.render(p.sc, p.cam); }
  size() { const s = this.renderer.getDrawingBufferSize(new THREE.Vector2()); if (this.rtS && this.rtS.width === s.x && this.rtS.height === s.y) return; ['rtS', 'rtA', 'rtM', 'rtRf', 'rtRc'].forEach(k => { this[k] && this[k].dispose(); this[k] = null; }); (this.rtB || []).forEach(x => x.dispose()); this.rtB = null; this.rtS = this.rt(s.x, s.y, { depth: true, samples: this.L.msaa, ldr: !this.hdr }); this.accN = 0; }
  // ---------- скорость на ходу: если телефон не успевает, кадр во время движения становится мельче; стоим — всегда полная чёткость
  memo(v) { try { if (v !== undefined) localStorage.setItem('ptlk.3dstep', this.level + ':' + v); else { const q = (localStorage.getItem('ptlk.3dstep') || '').split(':'); return q[0] === this.level ? clamp(+q[1] || 0, 0, STEPS.length - 1) : this.level === 'lite' ? 1 : 0; } } catch (e) { return 0; } }
  weak() { return this.step >= STEPS.length - 1 || (this.done && this.firstMs > 9000); } // уровень телефону не по силам
  tick(dt) { // dt — сколько прошло между кадрами движения, мс
    if (!(dt > 0) || dt > 400) return; this.ema = this.ema ? this.ema * .85 + dt * .15 : dt; this.nT = (this.nT || 0) + 1; if (this.nT < 10) return;
    if (this.ema > 27 && this.step < STEPS.length - 1) { this.step++; if (this.up) this.top = this.step; this.up = false; } else if (this.ema < 17.6 && this.step > (this.top || 0) && this.nT > 90) { this.step--; this.up = true; } else return;
    this.nT = 0; this.ema = 0; this.memo(this.step);
  }
  moveRT() { const [k, ms] = STEPS[this.step], S = this.rtS; if (k === 1 && ms) return S; const w = Math.round(S.width * k), h = Math.round(S.height * k), m = this.rtM; if (m && m.width === w && m.samples === (ms ? this.L.msaa : 0)) return m; m && m.dispose(); return this.rtM = this.rt(w, h, { depth: true, samples: ms ? this.L.msaa : 0, ldr: !this.hdr }); }
  // отражения всей комнаты в одной «панораме» — для пола, мебели, стекла
  probe() {
    this.probeDirty = false; const n = this.L.probe; if (!this.cube) { const o = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: this.fmt.hf ? THREE.HalfFloatType : THREE.UnsignedByteType }; this.cube = new THREE.WebGLCubeRenderTarget(n, o); this.cube.texture.colorSpace = THREE.NoColorSpace; this.ccam = new THREE.CubeCamera(.05, 60, this.cube); this.scene.add(this.ccam); this.ccam.userData.real = true; }
    const xs = this.shape.map(p => p.x), ys = this.shape.map(p => p.y), U = this.U; U.uB0.value.set(Math.min(...xs) - .02, -.02, Math.min(...ys) - .02); U.uB1.value.set(Math.max(...xs) + .02, this.H + .02, Math.max(...ys) + .02); U.uPc.value.set(this.pc[0], Math.min(1.35, this.H * .5), this.pc[1]); this.ccam.position.copy(U.uPc.value); this.ccam.updateMatrixWorld(true);
    U.uProbe.value = this.zero; U.uPk.value = 0; U.uEnc.value = this.fmt.hf ? 0 : 1; this.ccam.update(this.renderer, this.scene); U.uEnc.value = 0; U.uProbe.value = this.cube.texture; U.uPk.value = Math.log2(n); this.renderer.setRenderTarget(null);
  }
  // зеркальный кадр относительно пола или потолка
  mirror(k, y, ny) {
    const p = this.planarU(k), rk = k === 'f' ? 'rtRf' : 'rtRc', kq = this.moving ? .5 : this.L.refl ? .75 : .5; let rt = this[rk]; const w = Math.round(this.rtS.width * kq), h = Math.round(this.rtS.height * kq); if (!rt || rt.width !== w) { rt && rt.dispose(); rt = this[rk] = this.rt(w, h, { depth: true, alpha: true, mips: true, samples: this.moving || (this.fmt.hf && this.L.acc > 1) ? 0 : 4 }); /* стоим — края сглаживает накопление кадров */ }
    const cam = this.cam, vc = this.vcam || (this.vcam = new THREE.PerspectiveCamera()), cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld); if ((cp.y - y) * ny <= 0) return;
    const rot = new THREE.Matrix4().extractRotation(cam.matrixWorld), la = new THREE.Vector3(0, 0, -1).applyMatrix4(rot), up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot); vc.position.set(cp.x, 2 * y - cp.y, cp.z); la.y = -la.y; up.y = -up.y; vc.up.copy(up).negate(); vc.lookAt(vc.position.clone().add(la)); vc.far = cam.far; vc.near = cam.near; vc.updateMatrixWorld(); vc.matrixWorldInverse.copy(vc.matrixWorld).invert(); vc.projectionMatrix.copy(cam.projectionMatrix);
    p.uRm.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);
    // ближняя плоскость — сам пол/потолок; линии и кольца софитов, врезанные в полотно, сами в нём не отражаются
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, ny, 0), new THREE.Vector3(0, y + (k === 'c' ? -.022 : 0), 0)).applyMatrix4(vc.matrixWorldInverse), c4 = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = vc.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(c4.x) + e[8]) / e[0], (Math.sign(c4.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); c4.multiplyScalar(2 / c4.dot(q)); e[2] = c4.x; e[6] = c4.y; e[10] = c4.z + 1 - .003; e[14] = c4.w; vc.projectionMatrixInverse.copy(vc.projectionMatrix).invert();
    const b = this.batches.find(x => x.chart === (k === 'f' ? 'floor' : 'ceil')).mesh, other = this.batches.find(x => x.chart === (k === 'f' ? 'ceil' : 'floor')).mesh, U = this.U; b.visible = false; U.uPlane.value.set(0, ny, 0, -y * ny + 100); const om = other.material; if (om.defines.PLANAR) other.material = this.plain(other, om);
    U.uEnc.value = this.fmt.hf ? 0 : 1; this.renderer.setRenderTarget(rt); this.renderer.render(this.scene, vc); U.uEnc.value = 0; U.uPlane.value.set(0, 0, 0, 0); b.visible = true; other.material = om; p.uRt.value = rt.texture; p.uRp.value.z = rt.height / (2 * Math.tan(cam.fov * Math.PI / 360)) ;
  }
  plain(mesh, m) { // тот же материал без зеркала (внутри зеркального кадра)
    if (m.userData.plain) return m.userData.plain; const D = { ...m.defines }; delete D.PLANAR; const q = S3(VS, FS, m.uniforms, { defines: D }); m.userData.plain = q; return q;
  }
  // фон вокруг комнаты: на экране всегда один и тот же цвет, какой бы ни была выдержка
  back() {
    if (!this.bg0) this.bg0 = this.scene.background.clone(); const t = this.bg0, X = this.U.uX.value, b = this.scene.background; if (!this.hdr) { b.copy(t).convertLinearToSRGB(); return; }
    let lo = 0, hi = 40; for (let i = 0; i < 24; i++) { const k = (lo + hi) / 2; if (acesG(t.r * k, t.g * k, t.b * k) < t.g) lo = k; else hi = k; } b.setRGB(t.r * lo / X.x, t.g * lo / X.y, t.b * lo / X.z);
  }
  frame(o = {}) { // o.moving — на ходу; иначе накапливаем чистый кадр. Ответ: true — есть что улучшать
    if (!this.alive || !this.lit) return false; const r = this.renderer, L = this.L, cam = this.cam, U = this.U, P = this.post; this.size(); this.moving = !!o.moving; U.uX.value.copy(this.white()); if (this.probeDirty) this.probe();
    const S = o.moving ? this.moveRT() : this.rtS, n = this.accN = o.moving || o.reset ? 0 : this.accN || 0, pm = cam.projectionMatrix.elements, j8 = pm[8], j9 = pm[9]; if (!o.moving && n) { const hx = (i, b) => { let f = 1, q = 0; while (i) { f /= b; q += f * (i % b); i = Math.floor(i / b); } return q; }; pm[8] += (hx(n, 2) - .5) * 2 / S.width; pm[9] += (hx(n, 3) - .5) * 2 / S.height; }
    const ce = this.charts.find(c => c.kind === 'ceil'); cam.updateMatrixWorld();
    if (this.inside !== false && ce.look !== 'MATTE') { this.mirror('c', this.H, -1); const p = this.pl_c.uRp.value; p.x = ce.look === 'SATIN' ? .1 : .0001; p.y = ce.look === 'SATIN' ? 3.2 : 7; p.w = (n * .618034) % 1; }
    if (L.refl) { this.mirror('f', 0, 1); const p = this.pl_f.uRp.value; p.x = 0; p.y = 1; p.w = (n * .618034) % 1; }
    this.back(); U.uTm.value = this.hdr ? 0 : 1; r.setRenderTarget(S); r.render(this.scene, cam); U.uTm.value = 0; pm[8] = j8; pm[9] = j9;
    const still = !o.moving && this.fmt.hf && L.acc > 1; if (still && !this.rtA) this.rtA = this.rt(this.rtS.width, this.rtS.height, { alpha: true });
    const put = (m, a) => { m.uniforms.uA.value = a; const ac = r.autoClear; r.autoClear = false; this.quad(m, this.rtA); r.autoClear = ac; };
    if (this.hdr) { // свечение ламп + «плёнка» отдельным проходом
      const B = this.bloom(S), m = still ? P.acc : P.direct, u = m.uniforms; u.uS.value = S.texture; u.uBl.value = B.texture; u.uBk.value = .055; if (!still) { this.quad(m, null); this.accN = 1; return false; } put(m, 1 / (n + 1)); P.show.uniforms.uS.value = this.rtA.texture; this.quad(P.show, null);
    } else { const t = P.put.uniforms.uS; if (!still) { t.value = S.texture; this.quad(P.put, null); this.accN = 1; return false; } P.copy.uniforms.uS.value = S.texture; put(P.copy, 1 / (n + 1)); t.value = this.rtA.texture; this.quad(P.put, null); }
    this.accN = n + 1; return this.accN < L.acc;
  }
  bloom(S) {
    const r = this.renderer, P = this.post; if (!this.rtB) { this.rtB = []; let w = this.rtS.width >> 2, h = this.rtS.height >> 2; for (let i = 0; i < 5 && Math.min(w, h) > 6; i++) { this.rtB.push(this.rt(w, h)); w >>= 1; h >>= 1; } } const B = this.rtB, d = P.down.uniforms, u = P.up.uniforms;
    B.forEach((b, i) => { const s = i ? B[i - 1] : S; d.uS.value = s.texture; d.uPx.value.set((i ? 1 : 1.5) / s.width, (i ? 1 : 1.5) / s.height); d.uK.value = i ? 0 : .02; this.quad(P.down, b); });
    const ac = r.autoClear; r.autoClear = false; for (let i = B.length - 1; i > 0; i--) { u.uS.value = B[i].texture; u.uPx.value.set(.5 / B[i].width, .5 / B[i].height); u.uW.value = .62; this.quad(P.up, B[i - 1]); } r.autoClear = ac; return B[0];
  }
  // hold(материал) → true: видеоконтекст ещё понадобится, материал остаётся держать сборку шейдера
  dispose(hold = () => false) { this.alive = false; const free = m => { if (m && m.isMaterial && !hold(m)) m.dispose(); }; clearTimeout(this.restT); (this.pool || []).forEach(w => w.h.stop()); this.solver && this.solver.h.stop(); this.batches.forEach(b => b.mesh.geometry.dispose()); this.mats.forEach(m => { free(m.userData.plain); free(m); }); this.flats.forEach(free); free(this.glassM); Object.values(this.post).forEach(free); this.post.q.geometry.dispose(); [this.one, this.black, this.zero].forEach(t => t.dispose()); ['rtS', 'rtA', 'rtM', 'rtRf', 'rtRc', 'cube'].forEach(k => this[k] && this[k].dispose()); (this.rtB || []).forEach(x => x.dispose()); this.lmT && this.lmT.dispose(); }
}
// лицевая сторона плоскости смотрит не в комнату → порядок вершин надо перевернуть
function turned(g, m, n) { const p = g.attributes.position, ix = g.index.array, v = i => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m); let s = 0; for (let i = 0; i < ix.length; i += 3) { const a = v(ix[i]); s += v(ix[i + 1]).sub(a).cross(v(ix[i + 2]).sub(a)).dot(new THREE.Vector3(...n)); } return s < 0; }
function tangents(P, N, U, I) {
  const n = P.length / 3, T = new Float32Array(n * 3), B = new Float32Array(n * 3), O = new Float32Array(n * 4);
  for (let i = 0; i < I.length; i += 3) { const a = I[i], b = I[i + 1], c = I[i + 2], x1 = P[b * 3] - P[a * 3], y1 = P[b * 3 + 1] - P[a * 3 + 1], z1 = P[b * 3 + 2] - P[a * 3 + 2], x2 = P[c * 3] - P[a * 3], y2 = P[c * 3 + 1] - P[a * 3 + 1], z2 = P[c * 3 + 2] - P[a * 3 + 2], s1 = U[b * 2] - U[a * 2], t1 = U[b * 2 + 1] - U[a * 2 + 1], s2 = U[c * 2] - U[a * 2], t2 = U[c * 2 + 1] - U[a * 2 + 1], d = s1 * t2 - s2 * t1; if (Math.abs(d) < 1e-12) continue; const r = 1 / d, tx = (t2 * x1 - t1 * x2) * r, ty = (t2 * y1 - t1 * y2) * r, tz = (t2 * z1 - t1 * z2) * r, bx = (s1 * x2 - s2 * x1) * r, by = (s1 * y2 - s2 * y1) * r, bz = (s1 * z2 - s2 * z1) * r; for (const k of [a, b, c]) { T[k * 3] += tx; T[k * 3 + 1] += ty; T[k * 3 + 2] += tz; B[k * 3] += bx; B[k * 3 + 1] += by; B[k * 3 + 2] += bz; } }
  for (let i = 0; i < n; i++) { const a = i * 3, nx = N[a], ny = N[a + 1], nz = N[a + 2]; let x = T[a], y = T[a + 1], z = T[a + 2]; const d = x * nx + y * ny + z * nz; x -= nx * d; y -= ny * d; z -= nz * d; let l = Math.hypot(x, y, z); if (l < 1e-9) { x = 1; y = z = 0; l = 1; } x /= l; y /= l; z /= l; const cx = ny * z - nz * y, cy = nz * x - nx * z, cz = nx * y - ny * x; O[i * 4] = x; O[i * 4 + 1] = y; O[i * 4 + 2] = z; O[i * 4 + 3] = cx * B[a] + cy * B[a + 1] + cz * B[a + 2] < 0 ? -1 : 1; }
  return O;
}
