// Потолок — 3D-вид комнаты (three.js). Перенос идеи Scene3D.kt/Room3D.kt: комната по чертежу, высота 2,7 м.
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';
import { Reflector } from './vendor/Reflector.js';

const H = 2.7;
let ctx = null; // текущая сцена

function planks() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  for (let i = 0; i < 8; i++) { const l = 150 + Math.random() * 25; g.fillStyle = `rgb(${l + 40},${l + 8},${l - 40})`; g.fillRect(0, i * 64, 512, 64); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, i * 64, 512, 2); const off = Math.random() * 512; g.fillRect(off, i * 64, 2, 64); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.6, 0.6); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function shapeGeo(pts) { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p.x, p.y))); const g = new THREE.ShapeGeometry(s); g.rotateX(Math.PI / 2); return g; } // плоскость XZ, нормаль вниз (-Y)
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
  if (m === 'EMIT') mt = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(lc), emissiveIntensity: night ? 2.4 : 0.5, roughness: 0.4, side: THREE.DoubleSide });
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

function build(room, prices, opts) {
  const by = Object.fromEntries(prices.map(p => [p.id, p])), shape = room.shape, n = shape.length, night = opts.night;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x0b0d12 : 0xdfe6ee);
  const picks = [];
  // свет
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cdb8, night ? 0.06 : 0.9));
  if (!night) scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  if (!night) { const d = new THREE.DirectionalLight(0xffffff, 1.2); d.position.set(5, 8, 3); scene.add(d); }
  // пол
  const floor = new THREE.Mesh(shapeGeo(shape), new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.8, side: THREE.BackSide })); scene.add(floor);
  // потолок
  const cv = by[opts.canvasId] || by[room.canvasId] || { look: 'MATTE', color: '#f4f4f1' };
  const col = new THREE.Color(opts.color || cv.color || '#f4f4f1');
  const cg = shapeGeo(shape); cg.translate(0, H, 0);
  let ceil;
  if (cv.look === 'GLOSS') {
    ceil = new Reflector(new THREE.ShapeGeometry(new THREE.Shape(shape.map(p => new THREE.Vector2(p.x, p.y)))), { textureWidth: 1024, textureHeight: 1024, color: col.clone().multiplyScalar(0.6).getHex() });
    ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
    const tint = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, side: THREE.FrontSide, depthWrite: false })); tint.position.y = -0.002; scene.add(tint);
  } else ceil = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: col, roughness: cv.look === 'SATIN' ? 0.35 : 0.95, metalness: 0, emissive: col.clone().multiplyScalar(night ? 0 : 0.28), side: THREE.FrontSide }));
  scene.add(ceil);
  // стены
  let s = 0; for (let i = 0; i < n; i++) { const a = shape[i], b = shape[(i + 1) % n]; s += a.x * b.y - b.x * a.y; }
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe9e1d3, roughness: 0.9, side: THREE.FrontSide });
  const walls = [];
  for (let i = 0; i < n; i++) {
    const a = shape[i], b = shape[(i + 1) % n], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 1e-6) continue;
    let nx = -(b.y - a.y) / len, nz = (b.x - a.x) / len; if (s < 0) { nx = -nx; nz = -nz; }
    // нормаль внутрь: в плане y вниз ⇒ знак через площадь
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; if (!Lights.inside(shape, { x: mid.x + nx * 0.05, y: mid.y + nz * 0.05 })) { nx = -nx; nz = -nz; }
    const w = new THREE.Mesh(new THREE.PlaneGeometry(len, H), wallMat); w.position.set(mid.x, H / 2, mid.y); w.lookAt(mid.x + nx, H / 2, mid.y + nz); scene.add(w);
    walls.push({ a, b, nx, nz, len, mesh: w });
    // профиль
    const pr = by[R.wallProfile(room, i)], look = pr && pr.category === 'PROFILE' ? pr.look : 'STANDARD';
    const ia = { x: a.x + nx * 0.015, y: a.y + nz * 0.015 }, ib = { x: b.x + nx * 0.015, y: b.y + nz * 0.015 };
    if (look === 'FLOATING') { const m = boxAlong(ia, ib, 0.02, 0.02, H - 0.03, lamp(night ? 2.5 : 0.8)); scene.add(m); if (night) { const gl = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.5), new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.35, depthWrite: false })); gl.position.set(mid.x + nx * 0.01, H - 0.3, mid.y + nz * 0.01); gl.lookAt(mid.x + nx, H - 0.3, mid.y + nz); scene.add(gl); } }
    else if (look === 'SHADOW') scene.add(boxAlong(ia, ib, 0.03, 0.012, H - 0.006, new THREE.MeshBasicMaterial({ color: 0x111111 })));
    else scene.add(boxAlong(ia, ib, 0.03, 0.035, H - 0.018, new THREE.MeshStandardMaterial({ color: look === 'BAGUETTE_INSERT' ? 0xf2f2f2 : 0xffffff, roughness: 0.6 })));
  }
  // точки на потолке
  const nightLights = []; const addGlow = (x, z, power, c) => { if (night && power > 0) nightLights.push([x, z, power, c]); };
  room.lights.forEach(l => {
    const p = by[l.id]; if (!p) return; const x = l.x, z = l.y; let g = new THREE.Group();
    if (p.look === 'VENT') { const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 32), new THREE.MeshStandardMaterial({ color: 0x111111 })); r.rotation.x = Math.PI / 2; g.add(r); addGlow(x, z, 0); }
    else {
      const par = Fx3D.params(p), key = Fx3D.pick(p, (opts.models || {})[p.id]), lc = Fx3D.lightColor(par.kelvin), ch = Fx3D.isChandelier(p);
      fixture(g, key, par, night, lc);
      addGlow(x, z, ch ? 3 : 1, lc);
    }
    g.position.set(x, H, z); g.userData.id = p.id; scene.add(g); picks.push(g);
  });
  // треки и линии
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.5 });
  (room.tracks || []).forEach(t => {
    const p = by[t.trackId]; if (!p || t.pts.length < 2) return;
    if (p.category === 'CURTAIN') return;
    const segs = Trk.segs(t), surface = p.look === 'TRACK_SURFACE';
    segs.forEach(([a, b]) => {
      if (p.look === 'LIGHT_LINE') { scene.add(boxAlong(a, b, 0.035, 0.01, H - 0.004, lamp(night ? 3 : 1))); addGlow((a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(b.x - a.x, b.y - a.y)); }
      else scene.add(boxAlong(a, b, surface ? 0.03 : 0.02, surface ? 0.04 : 0.012, H - (surface ? 0.02 : 0.006), black));
    });
    const lp = by[t.lampId]; if (!lp || p.look === 'LIGHT_LINE') return;
    Trk.lampPoints(t).forEach(([q, d]) => {
      const g = new THREE.Group();
      if (lp.look === 'LINEAR') { const m = boxAlong({ x: -d[0] * 0.15, y: -d[1] * 0.15 }, { x: d[0] * 0.15, y: d[1] * 0.15 }, 0.025, 0.02, -0.04, black); g.add(m); const e = boxAlong({ x: -d[0] * 0.14, y: -d[1] * 0.14 }, { x: d[0] * 0.14, y: d[1] * 0.14 }, 0.018, 0.004, -0.051, lamp(night ? 3 : 0.8)); g.add(e); }
      else { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 20), black); c.position.y = -0.08; g.add(c); const e = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.005, 20), lamp(night ? 3 : 0.8)); e.position.y = -0.142; g.add(e); }
      g.position.set(q.x, H, q.y); g.userData.id = lp.id; scene.add(g); picks.push(g); addGlow(q.x, q.y, 0.5);
    });
  });
  // подшторники и шторы
  const rails = [];
  (room.tracks || []).forEach(t => { const p = by[t.trackId]; if (p && p.category === 'CURTAIN') rails.push(t.pts); });
  walls.forEach((w, i) => { const c = room.wallCurtains[i]; if (!c || !by[c.id]) return; const f = clamp((c.length ?? R.wallLen(room, i)) / Math.max(R.wallLen(room, i), 1e-6), 0.05, 1), off = 0.12, half = w.len * f / 2 - (f >= 0.999 ? off : 0), dx = (w.b.x - w.a.x) / w.len, dy = (w.b.y - w.a.y) / w.len, m = { x: (w.a.x + w.b.x) / 2 + w.nx * off, y: (w.a.y + w.b.y) / 2 + w.nz * off }; rails.push([{ x: m.x - dx * half, y: m.y - dy * half }, { x: m.x + dx * half, y: m.y + dy * half }]); });
  const fabric = new THREE.MeshStandardMaterial({ color: 0xd9cbb3, roughness: 1, side: THREE.DoubleSide }), tulle = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  rails.forEach(pts => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b.x - a.x, b.y - a.y); if (len < 0.1) continue;
      scene.add(boxAlong(a, b, 0.06, 0.03, H - 0.015, new THREE.MeshStandardMaterial({ color: 0xf5f5f5 })));
      const geo = new THREE.PlaneGeometry(len, H - 0.1, Math.max(8, Math.round(len * 14)), 1); const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 26) * 0.03); geo.computeVertexNormals();
      for (const [mat, dz, part] of [[tulle, 0.02, 1], [fabric, -0.02, 0.22]]) {
        const pieces = part === 1 ? [[0, 1]] : [[0, part], [1 - part, 1]];
        pieces.forEach(([t0, t1]) => { const g2 = geo.clone(); const m = new THREE.Mesh(g2, mat); const sc = t1 - t0; m.scale.x = sc; const cx = a.x + (b.x - a.x) * (t0 + t1) / 2, cz = a.y + (b.y - a.y) * (t0 + t1) / 2; m.position.set(cx, (H - 0.1) / 2 + 0.02, cz); m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x); m.translateZ(dz); scene.add(m); });
      }
      // окно за шторами — светлый прямоугольник на ближайшей стене
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; let best = null, bd = 0.7;
      walls.forEach(w => { const d = Lights.distToEdges([w.a, w.b], mid); if (d < bd) { bd = d; best = w; } });
      if (best) { const ww = Math.min(len * 0.6, 2, best.len * 0.8), win = new THREE.Mesh(new THREE.PlaneGeometry(ww, 1.45), new THREE.MeshBasicMaterial({ color: night ? 0x1b2433 : 0xcfe6ff })); const t = clamp(((mid.x - best.a.x) * (best.b.x - best.a.x) + (mid.y - best.a.y) * (best.b.y - best.a.y)) / (best.len * best.len), 0.1, 0.9); const wx = best.a.x + (best.b.x - best.a.x) * t + best.nx * 0.005, wz = best.a.y + (best.b.y - best.a.y) * t + best.nz * 0.005; win.position.set(wx, 1.55, wz); win.lookAt(wx + best.nx, 1.55, wz + best.nz); scene.add(win); }
    }
  });
  // ночью — несколько настоящих источников света (не больше 10, чтобы iPhone не тормозил)
  if (night) {
    const L = nightLights.slice().sort((p, q) => q[2] - p[2]).slice(0, 10), tot = nightLights.reduce((s2, q) => s2 + q[2], 0) || 1;
    L.forEach(([x, z, pw, c]) => { const pl = new THREE.PointLight(c ?? 0xffe2b0, 2.2 * Math.min(3, pw) * Math.max(1, nightLights.length / L.length) * 0.7, 6, 1.6); pl.position.set(x, H - 0.25, z); scene.add(pl); });
    if (tot < 0.5) scene.add(new THREE.AmbientLight(0xffffff, 0.15));
  }
  return { scene, picks, walls };
}

function standPoint(shape) {
  const c = Lights.center(shape), [w, d] = Geo.bounds(shape), dir = w >= d ? { x: 1, y: 0 } : { x: 0, y: 1 }, ext = Math.abs(dir.x) * w + Math.abs(dir.y) * d;
  for (const k of [0.3, 0.22, 0.15, 0.08, 0]) { const e = { x: c.x - dir.x * ext * k, y: c.y - dir.y * ext * k }; if (Lights.inside(shape, e) && Lights.distToEdges(shape, e) >= Math.min(0.4, ext * 0.1)) return [e, dir]; }
  return [c, dir];
}

window.open3D = open3D; window.close3D = close3D;
export function open3D(host, room, prices, opts, onPick) {
  close3D();
  const W = host.clientWidth, Hh = host.clientHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(W, Hh); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.innerHTML = ''; host.appendChild(renderer.domElement);
  const cam = new THREE.PerspectiveCamera(opts.inside ? 70 : 50, W / Hh, 0.02, 100);
  const { scene, picks } = build(room, prices, opts); renderer.toneMappingExposure = opts.night ? 1 : 1.3;
  const controls = new OrbitControls(cam, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = 0.08;
  const [bw, bd] = Geo.bounds(room.shape), cx = Math.min(...room.shape.map(p => p.x)) + bw / 2, cz = Math.min(...room.shape.map(p => p.y)) + bd / 2;
  if (opts.inside) {
    const [e, dir] = standPoint(room.shape);
    cam.position.set(e.x, 1.55, e.y); controls.target.set(e.x + dir.x * 0.4, 1.75, e.y + dir.y * 0.4);
    controls.enablePan = false; controls.rotateSpeed = -0.35; controls.minDistance = 0.05; controls.maxDistance = 0.6;
  } else {
    const r = Math.max(bw, bd);
    cam.position.set(cx + r * 0.2, H + r * 1.1, cz + r * 1.3); controls.target.set(cx, H * 0.55, cz); controls.maxPolarAngle = Math.PI * 0.62;
  }
  controls.update();
  let raf = 0, alive = true;
  const loop = () => { if (!alive) return; controls.update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); }; loop();
  // нажатие на светильник
  const ray = new THREE.Raycaster(); let down = null;
  renderer.domElement.addEventListener('pointerdown', ev => { down = { x: ev.clientX, y: ev.clientY }; });
  renderer.domElement.addEventListener('pointerup', ev => {
    if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) return; const r = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), cam);
    const hit = ray.intersectObjects(picks, true)[0]; let o = hit && hit.object; while (o && !o.userData.id) o = o.parent; onPick && onPick(o ? o.userData.id : null);
  });
  const ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }); ro.observe(host);
  ctx = { stop() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); renderer.dispose(); scene.traverse(o => { o.geometry && o.geometry !== UNIT_BALL && o.geometry !== UNIT_ROD && o.geometry.dispose(); }); } };
}
export function close3D() { if (ctx) { ctx.stop(); ctx = null; } }
