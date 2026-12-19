// Потолок — модели светильников для 3D (перенос Fixtures3D.kt из Android 3.29).
// Координаты модели: x, y — по потолку, z — вниз отрицательный, метры, от точки крепления.
const Fx3D = (() => {
  const models = [
    ['c_arms', 'Рожки с шарами', 1], ['c_sputnik', 'Спутник', 1], ['c_ring', 'LED-кольцо', 1], ['c_rings3', 'Каскад из колец', 1],
    ['c_dish', 'Тарелка', 1], ['c_square', 'Квадратная LED', 1], ['c_classic', 'Классика с плафонами', 1], ['c_candle', 'Свечи', 1],
    ['c_crystal', 'Хрустальная', 1], ['c_drum', 'Абажур-барабан', 1], ['c_cone', 'Подвес-конус', 1], ['c_dome', 'Подвес-купол', 1],
    ['c_globe', 'Шар-подвес', 1], ['c_trio', 'Три подвеса', 1], ['c_loft', 'Лофт: лампы на шнурах', 1], ['c_linear', 'Линейный подвес', 1],
    ['ph_classic1', 'Абажуры с подвесками', 1], ['ph_classic2', 'Абажуры с чашей', 1], ['ph_crystal', 'Свечи с хрусталём', 1],
    ['ph_lantern', 'Люстра-фонарь', 1], ['ph_modern', 'Стеклянный шар-подвес', 1],
    ['s_round', 'Круглый встраиваемый', 0], ['s_square', 'Квадратный встраиваемый', 0], ['s_double', 'Двойной', 0],
    ['s_bh10', 'Узкая чёрная рамка (BH10)', 0], ['s_gimbal', 'Поворотный', 0], ['s_surface', 'Накладной цилиндр', 0],
    ['s_cube', 'Накладной квадрат', 0], ['s_pendant', 'Подвесной цилиндр', 0], ['s_crystal', 'С кристаллами', 0],
    ['s_panel', 'LED-панель', 0], ['s_star', 'Мини-точка', 0],
  ].map(([key, ru, ch]) => ({ key, ru, chandelier: !!ch }));
  const info = k => models.find(m => m.key === k) || null;
  const norm = s => ' ' + String(s || '').toLowerCase().replace(/ё/g, 'е') + ' ';
  const txt = p => (p.name || '') + ' ' + (p.spec || '');

  function isChandelier(p) {
    if (p.look === 'CHANDELIER') return true;
    const t = norm(txt(p)), tube = ['цилиндр', 'тубус', 'трубк'].some(w => t.includes(w));
    return (t.includes('подвесн') || t.includes('люстр')) && !tube;
  }
  function pick(p, override) {
    const ch = isChandelier(p);
    if (override) { const i = info(override); if (i && i.chandelier === ch) return i.key; }
    const t = norm(txt(p)), has = (...w) => w.some(x => t.includes(x));
    if (ch) {
      if (has('каскад') || (has('кольц') && has('2 кольц', '3 кольц', '4 кольц', 'двойн', 'тройн', ' кольца'))) return 'c_rings3';
      if (has('кольц', ' ring', 'обруч', 'круглая led', 'овал')) return 'c_ring';
      if (has('спутник', 'sputnik', 'молекул', 'ежик', 'одуванч')) return 'c_sputnik';
      if (has('хрустал', 'crystal', 'кристал')) return 'c_crystal';
      if (has('свеч', 'candle', 'канделябр')) return 'c_candle';
      if (has('абажур', 'барабан', 'ткан', ' drum')) return 'c_drum';
      if (has('лофт', 'loft', 'эдисон', 'edison', 'ретро', 'паук')) return 'c_loft';
      if (has('линейн', 'linear')) return 'c_linear';
      if (has('рожк', 'ветк')) return 'c_arms';
      if (has('три подвес', '3 подвес', 'тройн', 'на 3 ')) return 'c_trio';
      if (has('конус', ' cone')) return 'c_cone';
      if (has('купол', 'колокол', ' dome')) return 'c_dome';
      if (has(' шар', 'сфер', 'globe', ' ball')) return 'c_globe';
      if (has('тарел', 'плоск', 'накладн', 'потолочн')) return 'c_dish';
      if (has('квадрат', 'square', 'прямоуг')) return 'c_square';
      if (has('классик', 'плафон', 'тюльпан')) return 'c_classic';
      if (has('подвес')) return 'c_dome';
      return 'c_arms';
    }
    if (has('панел', 'армстронг', 'panel')) return 's_panel';
    if (has('поворот', 'карданн', 'gimbal', 'наклон')) return 's_gimbal';
    if (has('кристал', 'хрустал', 'crystal', 'страз')) return 's_crystal';
    if (p.look === 'SPOT_DOUBLE' || has('двойн')) return 's_double';
    if (p.look === 'BH10' || has('bh10', 'bh-10', 'bh 10', 'бх10')) return 's_bh10';
    if (has('подвесн')) return 's_pendant';
    if (has('накладн') && has('квадрат', ' куб')) return 's_cube';
    if (has('накладн', 'цилиндр', 'тубус')) return 's_surface';
    if (has('мини', 'звезд')) return 's_star';
    if (p.look === 'SPOT_SQUARE' || has('квадрат')) return 's_square';
    return 's_round';
  }

  const diamRe = /(?:[øØфФ⌀]|диаметр[a-zа-яё]*|d\s*=)\s*[:\-]?\s*(\d+(?:[.,]\d+)?)\s*(мм|mm|см|cm|м)?(?![a-zа-яё])/i;
  const kRe = /(\d{4})\s*[kк](?![a-zа-яё])/i;
  const COLORS = [
    [['черн', 'black', 'bk', 'блэк'], 0x1E1F22, 'чёрный'], [['бел', 'white', 'wh'], 0xF2F2F0, 'белый'],
    [['золот', 'gold', 'латун', 'brass', 'gd'], 0xC9A55A, 'золото'], [['хром', 'chrome', 'серебр', 'silver', 'никел', 'стал', 'ch'], 0xC5CAD1, 'хром'],
    [['бронз', 'медн', 'медь', 'copper'], 0xA8693C, 'бронза'], [['сер', 'grey', 'gray', 'графит'], 0x6E7176, 'серый'],
  ];
  function params(p) {
    const text = txt(p), ch = isChandelier(p);
    let diam = null; const m = diamRe.exec(text);
    if (m) {
      const v = parseFloat(m[1].replace(',', '.')), u = (m[2] || '').toLowerCase();
      if (!isNaN(v)) {
        const meters = u === 'мм' || u === 'mm' ? v / 1000 : u === 'см' || u === 'cm' ? v / 100 : u === 'м' ? v : ch && v < 200 ? v / 100 : v / 1000;
        diam = ch ? Math.min(2, Math.max(0.12, meters)) : Math.min(0.6, Math.max(0.02, meters));
      }
    }
    const t = norm(text), words = t.split(/[^a-zа-я0-9]+/).filter(Boolean);
    let body = null;
    outer: for (const w of words) for (const [keys, c, n] of COLORS) {
      const ok = keys.some(k => k.length <= 2 ? w === k : w.startsWith(k) && !(k === 'сер' && (w.startsWith('серебр') || w.startsWith('сери'))) && !(k === 'бел' && w.startsWith('белорус')));
      if (ok) { body = [c, n]; break outer; }
    }
    let kelvin = null; const km = kRe.exec(text); if (km) { const k = +km[1]; if (k >= 1800 && k <= 8000) kelvin = k; }
    if (kelvin == null) kelvin = t.includes('тепл') ? 3000 : t.includes('нейтрал') || t.includes('дневн') ? 4000 : t.includes('холодн') ? 6000 : null;
    return { diam, body: body ? body[0] : null, bodyName: body ? body[1] : null, kelvin };
  }
  const lightColor = k => k == null ? 0xFFE6B8 : k <= 3000 ? 0xFFD9A0 : k <= 3500 ? 0xFFE6BE : k <= 4200 ? 0xFFF2DE : k <= 5200 ? 0xFFF8F0 : 0xE8F0FF;
  function facts(p) {
    const par = params(p), ch = isChandelier(p);
    return [par.diam != null ? (ch ? 'Ø ' + Math.round(par.diam * 100) + ' см' : 'Ø ' + Math.round(par.diam * 1000) + ' мм') : null, par.bodyName, par.kelvin ? par.kelvin + ' K' : null].filter(Boolean).join(' · ');
  }

  // ---------- модели: детали ----------
  // Детали: {f:[[x,y,z]...]} грань, {r:[a,b,w]} стержень, {b:[c,r]} шар; c — цвет (null = цвет корпуса), m — материал.
  const PI = Math.PI, cos = Math.cos, sin = Math.sin, v = (x, y, z) => [x, y, z];
  function lathe(out, prof, n, c, m, cx = 0, cy = 0) {
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, z0] = prof[j], [r1, z1] = prof[j + 1];
      for (let i = 0; i < n; i++) {
        const a0 = 2 * PI * i / n, a1 = 2 * PI * (i + 1) / n;
        const pts = [v(cx + r0 * cos(a0), cy + r0 * sin(a0), z0), v(cx + r0 * cos(a1), cy + r0 * sin(a1), z0), v(cx + r1 * cos(a1), cy + r1 * sin(a1), z1), v(cx + r1 * cos(a0), cy + r1 * sin(a0), z1)];
        out.push({ f: r0 < 1e-6 ? pts.slice(1) : r1 < 1e-6 ? pts.slice(0, 3) : pts, c, m });
      }
    }
  }
  const disc = (out, r, z, n, c, m, cx = 0, cy = 0) => out.push({ f: Array.from({ length: n }, (_, i) => { const a = 2 * PI * i / n; return v(cx + r * cos(a), cy + r * sin(a), z); }), c, m });
  const rect = (out, w, h, z, c, m, cx = 0, cy = 0) => out.push({ f: [v(cx - w / 2, cy - h / 2, z), v(cx + w / 2, cy - h / 2, z), v(cx + w / 2, cy + h / 2, z), v(cx - w / 2, cy + h / 2, z)], c, m });
  function box(out, cx, cy, z0, z1, w, h, c, m, bm = m, bc = c) {
    const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
    out.push({ f: [v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)], c, m }, { f: [v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1)], c, m },
      { f: [v(x1, y1, z0), v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1)], c, m }, { f: [v(x0, y1, z0), v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1)], c, m },
      { f: [v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], c: bc, m: bm });
  }
  function ringBand(out, r, z, w, h, n) {
    lathe(out, [[r - w / 2, z + h / 2], [r + w / 2, z + h / 2]], n, null, 'SOLID');
    lathe(out, [[r + w / 2, z + h / 2], [r + w / 2, z - h / 2]], n, null, 'SOLID');
    lathe(out, [[r - w / 2, z - h / 2], [r - w / 2, z + h / 2]], n, null, 'SOLID');
    lathe(out, [[r + w / 2, z - h / 2], [r - w / 2, z - h / 2]], n, null, 'EMIT');
  }
  const canopy = (out, r = 0.06) => { lathe(out, [[r, 0], [r, -0.02], [r * 0.6, -0.03]], 14, null, 'METAL'); disc(out, r * 0.6, -0.03, 14, null, 'METAL'); };
  const rod = (out, a, b, w, c, m) => out.push({ r: [a, b, w], c, m });
  const ball = (out, cc, r, c, m) => out.push({ b: [cc, r], c, m });
  const cable = (out, a, b) => rod(out, a, b, 0.004, 0x5A5D62, 'SOLID');

  /** Модель: детали, свечение [[x,y,z], радиус], корпус, исходный диаметр d0. Для ph_* детали берутся из файла (ph: true). */
  function mesh(key) {
    const out = [], glows = []; let body = 0xF2F2F0, d0 = 0.09;
    switch (key) {
      case 'c_arms': body = 0x9C8558; d0 = 0.72; canopy(out); rod(out, v(0, 0, -0.03), v(0, 0, -0.42), 0.012, null, 'METAL'); ball(out, v(0, 0, -0.43), 0.03, null, 'METAL');
        for (let i = 0; i < 6; i++) { const a = 2 * PI * i / 6 + 0.3, p = v(0.33 * cos(a), 0.33 * sin(a), -0.45); rod(out, v(0, 0, -0.43), p, 0.012, null, 'METAL'); rod(out, p, v(p[0], p[1], -0.39), 0.01, null, 'METAL'); ball(out, v(p[0], p[1], -0.34), 0.055, 0xFFF4DA, 'EMIT'); glows.push([v(p[0], p[1], -0.34), 0.4]); }
        break;
      case 'c_sputnik': { body = 0xC9A55A; d0 = 0.8; canopy(out); rod(out, v(0, 0, -0.03), v(0, 0, -0.45), 0.012, null, 'METAL'); const c = v(0, 0, -0.5); ball(out, c, 0.05, null, 'METAL');
        const n = 18; for (let i = 0; i < n; i++) { const zz = 1 - 2 * (i + 0.5) / n, rr = Math.sqrt(1 - zz * zz), a = PI * (3 - Math.sqrt(5)) * i; if (zz > 0.85) continue; const e = v(c[0] + 0.36 * rr * cos(a), c[1] + 0.36 * rr * sin(a), c[2] + 0.36 * zz); rod(out, c, e, 0.008, null, 'METAL'); ball(out, e, 0.028, 0xFFF6E2, 'EMIT'); glows.push([e, 0.25]); }
        break; }
      case 'c_ring': body = 0xF2F2F0; d0 = 0.62; canopy(out, 0.07); for (let i = 0; i < 3; i++) { const a = 2 * PI * i / 3; cable(out, v(0, 0, -0.02), v(0.3 * cos(a), 0.3 * sin(a), -0.5)); }
        ringBand(out, 0.3, -0.5, 0.03, 0.025, 40); for (let i = 0; i < 8; i++) { const a = 2 * PI * i / 8; glows.push([v(0.3 * cos(a), 0.3 * sin(a), -0.52), 0.35]); } break;
      case 'c_rings3': body = 0xF2F2F0; d0 = 0.82; canopy(out, 0.08);
        [[0.4, -0.35], [0.29, -0.5], [0.18, -0.65]].forEach(([r, z]) => { for (let i = 0; i < 3; i++) { const a = 2 * PI * i / 3 + r * 3; cable(out, v(0.04 * cos(a), 0.04 * sin(a), -0.02), v(r * cos(a), r * sin(a), z)); } ringBand(out, r, z, 0.025, 0.022, 40); for (let i = 0; i < 6; i++) { const a = 2 * PI * i / 6; glows.push([v(r * cos(a), r * sin(a), z - 0.02), 0.3]); } });
        break;
      case 'c_dish': body = 0xF2F2F0; d0 = 0.5; lathe(out, [[0.25, 0], [0.25, -0.05]], 36, null, 'SOLID'); lathe(out, [[0.25, -0.05], [0.2, -0.075], [0, -0.085]], 36, 0xFAFAF7, 'EMIT'); glows.push([v(0, 0, -0.08), 0.9]); break;
      case 'c_square': body = 0xF2F2F0; d0 = 0.6; box(out, 0, 0, 0, -0.06, 0.6, 0.6, null, 'SOLID', 'EMIT', 0xFAFAF7); glows.push([v(0, 0, -0.06), 0.9]); break;
      case 'c_classic': case 'c_candle': { const candle = key === 'c_candle'; body = 0xC9A55A; d0 = 0.72; canopy(out); rod(out, v(0, 0, -0.03), v(0, 0, -0.4), 0.014, null, 'METAL'); ball(out, v(0, 0, -0.2), 0.03, null, 'METAL');
        lathe(out, [[0, -0.4], [0.07, -0.43], [0.05, -0.5], [0, -0.53]], 16, null, 'METAL');
        const n = candle ? 8 : 5; for (let i = 0; i < n; i++) { const a = 2 * PI * i / n, m = v(0.2 * cos(a), 0.2 * sin(a), -0.52), e = v(0.33 * cos(a), 0.33 * sin(a), -0.44); rod(out, v(0, 0, -0.45), m, 0.012, null, 'METAL'); rod(out, m, e, 0.012, null, 'METAL');
          if (candle) { rod(out, v(e[0], e[1], -0.44), v(e[0], e[1], -0.34), 0.024, 0xF4F1EA, 'SOLID'); ball(out, v(e[0], e[1], -0.315), 0.02, 0xFFF0C8, 'EMIT'); glows.push([v(e[0], e[1], -0.315), 0.25]); }
          else { lathe(out, [[0.02, -0.44], [0.075, -0.34], [0.08, -0.32]], 14, 0xF6F0E2, 'GLASS', e[0], e[1]); ball(out, v(e[0], e[1], -0.38), 0.03, 0xFFF2D2, 'EMIT'); glows.push([v(e[0], e[1], -0.36), 0.35]); } }
        break; }
      case 'c_crystal': body = 0xC5CAD1; d0 = 0.6; canopy(out, 0.08);
        [[0.3, -0.25], [0.22, -0.42], [0.12, -0.56]].forEach(([r, z], j) => { const n = 28 - j * 6; for (let i = 0; i < 3; i++) { const a = 2 * PI * i / 3; cable(out, v(0.05 * cos(a), 0.05 * sin(a), -0.02), v(r * cos(a), r * sin(a), z)); }
          for (let i = 0; i < n; i++) { const a0 = 2 * PI * i / n, a1 = 2 * PI * (i + 1) / n; rod(out, v(r * cos(a0), r * sin(a0), z), v(r * cos(a1), r * sin(a1), z), 0.008, null, 'METAL'); for (let k = 1; k <= 3; k++) ball(out, v(r * cos(a0), r * sin(a0), z - 0.035 * k), 0.012, 0xF2F7FF, 'GLASS'); } });
        ball(out, v(0, 0, -0.35), 0.04, 0xFFF4DA, 'EMIT'); glows.push([v(0, 0, -0.35), 0.8]); break;
      case 'c_drum': body = 0xC9A55A; d0 = 0.6; canopy(out); for (let i = 0; i < 3; i++) { const a = 2 * PI * i / 3; cable(out, v(0, 0, -0.02), v(0.29 * cos(a), 0.29 * sin(a), -0.35)); }
        lathe(out, [[0.3, -0.35], [0.3, -0.6]], 32, 0xE9DFCB, 'FABRIC'); disc(out, 0.29, -0.58, 32, 0xFAF6EE, 'EMIT'); glows.push([v(0, 0, -0.5), 0.8]); break;
      case 'c_cone': body = 0x1E1F22; d0 = 0.32; canopy(out, 0.05); cable(out, v(0, 0, -0.02), v(0, 0, -0.7)); lathe(out, [[0.02, -0.7], [0.16, -0.95]], 24, null, 'METAL'); ball(out, v(0, 0, -0.9), 0.04, 0xFFF2D2, 'EMIT'); glows.push([v(0, 0, -0.93), 0.45]); break;
      case 'c_dome': body = 0x1E1F22; d0 = 0.4; canopy(out, 0.05); cable(out, v(0, 0, -0.02), v(0, 0, -0.6));
        lathe(out, Array.from({ length: 7 }, (_, i) => { const a = PI / 2 * i / 6; return [0.03 + 0.17 * sin(a), -0.6 - 0.2 * (1 - cos(a))]; }), 24, null, 'METAL'); ball(out, v(0, 0, -0.74), 0.045, 0xFFF2D2, 'EMIT'); glows.push([v(0, 0, -0.78), 0.5]); break;
      case 'c_globe': body = 0xC9A55A; d0 = 0.3; canopy(out, 0.05); cable(out, v(0, 0, -0.02), v(0, 0, -0.55)); lathe(out, [[0.03, -0.55], [0.045, -0.58]], 14, null, 'METAL'); ball(out, v(0, 0, -0.72), 0.15, 0xF8F5EE, 'EMIT'); glows.push([v(0, 0, -0.72), 0.6]); break;
      case 'c_trio': body = 0x1E1F22; d0 = 0.9; box(out, 0, 0, 0, -0.03, 0.8, 0.07, null, 'METAL');
        for (const x of [-0.3, 0, 0.3]) { cable(out, v(x, 0, -0.03), v(x, 0, -0.6)); lathe(out, Array.from({ length: 6 }, (_, i) => { const a = PI / 2 * i / 5; return [0.02 + 0.1 * sin(a), -0.6 - 0.12 * (1 - cos(a))]; }), 20, null, 'METAL', x); ball(out, v(x, 0, -0.69), 0.03, 0xFFF2D2, 'EMIT'); glows.push([v(x, 0, -0.72), 0.35]); }
        break;
      case 'c_loft': body = 0x1E1F22; d0 = 0.5; canopy(out, 0.1);
        [[0, 0, 0.85], [0.15, 0.05, 0.6], [-0.12, 0.11, 0.7], [-0.05, -0.15, 0.5], [0.09, -0.12, 0.78]].forEach(([x, y, l]) => { cable(out, v(x * 0.5, y * 0.5, -0.03), v(x, y, -l)); rod(out, v(x, y, -l), v(x, y, -l - 0.05), 0.03, null, 'METAL'); ball(out, v(x, y, -l - 0.1), 0.05, 0xFFE9C4, 'EMIT'); glows.push([v(x, y, -l - 0.1), 0.35]); });
        break;
      case 'c_linear': body = 0x1E1F22; d0 = 1.2; for (const x of [-0.5, 0.5]) cable(out, v(x, 0, 0), v(x, 0, -0.6)); box(out, 0, 0, -0.6, -0.65, 1.2, 0.06, null, 'SOLID', 'EMIT', 0xFAFAF7); for (const x of [-0.45, -0.15, 0.15, 0.45]) glows.push([v(x, 0, -0.65), 0.45]); break;
      case 's_square': body = 0xD9DCE0; d0 = 0.1; rect(out, 0.1, 0.1, -0.001, null, 'SOLID'); rect(out, 0.068, 0.068, -0.002, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.002), 0.32]); break;
      case 's_double': body = 0xD9DCE0; d0 = 0.22; rect(out, 0.22, 0.11, -0.001, null, 'SOLID'); for (const x of [-0.055, 0.055]) { disc(out, 0.034, -0.002, 16, 0xF4F5F7, 'EMIT', x); glows.push([v(x, 0, -0.002), 0.3]); } break;
      case 's_bh10': body = 0x2E2F33; d0 = 0.096; disc(out, 0.048, -0.001, 20, null, 'SOLID'); disc(out, 0.028, -0.002, 20, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.002), 0.32]); break;
      case 's_gimbal': { body = 0xD9DCE0; d0 = 0.1; disc(out, 0.05, -0.001, 20, null, 'SOLID'); disc(out, 0.036, -0.002, 20, 0x2E2F33, 'SOLID'); const t = 0.35;
        out.push({ f: Array.from({ length: 16 }, (_, i) => { const a = 2 * PI * i / 16; return v(0.028 * cos(a), 0.028 * sin(a) * cos(t), -0.012 - 0.028 * sin(a) * sin(t)); }), c: 0xF4F5F7, m: 'EMIT' }); glows.push([v(0, 0, -0.01), 0.3]); break; }
      case 's_surface': body = 0xF2F2F0; d0 = 0.09; lathe(out, [[0.045, 0], [0.045, -0.11]], 20, null, 'SOLID'); disc(out, 0.045, -0.11, 20, null, 'SOLID'); disc(out, 0.03, -0.112, 20, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.11), 0.32]); break;
      case 's_cube': body = 0xF2F2F0; d0 = 0.09; box(out, 0, 0, 0, -0.09, 0.09, 0.09, null, 'SOLID'); rect(out, 0.06, 0.06, -0.092, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.09), 0.32]); break;
      case 's_pendant': body = 0x1E1F22; d0 = 0.07; canopy(out, 0.035); cable(out, v(0, 0, -0.02), v(0, 0, -0.45)); lathe(out, [[0.035, -0.45], [0.035, -0.65]], 18, null, 'SOLID'); disc(out, 0.035, -0.45, 18, null, 'SOLID'); disc(out, 0.026, -0.652, 18, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.65), 0.35]); break;
      case 's_crystal': body = 0xC5CAD1; d0 = 0.1; disc(out, 0.05, -0.001, 20, null, 'METAL'); disc(out, 0.024, -0.002, 16, 0xF4F5F7, 'EMIT'); for (let i = 0; i < 10; i++) { const a = 2 * PI * i / 10; ball(out, v(0.037 * cos(a), 0.037 * sin(a), -0.006), 0.008, 0xF2F7FF, 'GLASS'); } glows.push([v(0, 0, -0.002), 0.32]); break;
      case 's_panel': body = 0xF2F2F0; d0 = 0.3; rect(out, 0.3, 0.3, -0.001, null, 'SOLID'); rect(out, 0.28, 0.28, -0.002, 0xFAFAF7, 'EMIT'); glows.push([v(0, 0, -0.002), 0.6]); break;
      case 's_star': body = 0xD9DCE0; d0 = 0.025; disc(out, 0.0125, -0.001, 12, null, 'SOLID'); disc(out, 0.007, -0.002, 12, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.002), 0.12]); break;
      case 'ph_classic1': case 'ph_classic2': case 'ph_crystal': case 'ph_lantern': case 'ph_modern': return { prims: [], glows: [], body: 0xC9A55A, d0: 0, ph: true };
      default: body = 0xD9DCE0; d0 = 0.1; disc(out, 0.05, -0.001, 20, null, 'SOLID'); disc(out, 0.034, -0.002, 20, 0xF4F5F7, 'EMIT'); glows.push([v(0, 0, -0.002), 0.32]);
    }
    return { prims: out, glows, body, d0, ph: false };
  }

  /** Модель Poly Haven (CC0) из файла models3d/<ключ>.bin, формат PM3D (как DataInputStream: big-endian). */
  const phCache = {};
  const MATS = ['SOLID', 'METAL', 'GLASS', 'FABRIC', 'EMIT'];
  function parsePM3D(buf) {
    const d = new DataView(buf); let o = 0;
    if (String.fromCharCode(d.getUint8(0), d.getUint8(1), d.getUint8(2), d.getUint8(3)) !== 'PM3D' || d.getInt8(4) !== 1) return null; o = 5;
    const q = d.getFloat32(o); o += 4; const diam = d.getFloat32(o); o += 4; const nv = d.getInt32(o); o += 4;
    const pos = new Float32Array(nv * 3); for (let i = 0; i < nv * 3; i++) { pos[i] = d.getInt16(o) * q; o += 2; }
    const nf = d.getInt32(o); o += 4; const tri = new Uint16Array(nf * 3), col = new Uint8Array(nf * 3), mat = new Uint8Array(nf);
    for (let i = 0; i < nf; i++) { for (let k = 0; k < 3; k++) { const x = d.getUint16(o); o += 2; if (x >= nv) return null; tri[i * 3 + k] = x; } for (let k = 0; k < 3; k++) col[i * 3 + k] = d.getUint8(o++); mat[i] = Math.min(4, d.getUint8(o++)); }
    const ng = d.getInt32(o); o += 4; const glows = [];
    for (let i = 0; i < ng; i++) { const x = d.getFloat32(o), y = d.getFloat32(o + 4), z = d.getFloat32(o + 8), r = d.getFloat32(o + 12); o += 16; glows.push([[x, y, z], Math.min(0.9, Math.max(0.25, r * 8))]); }
    return { pos, tri, col, mat, glows, diam, MATS };
  }
  function loadPH(key) {
    if (!phCache[key]) phCache[key] = fetch('models3d/' + key + '.bin').then(r => r.ok ? r.arrayBuffer() : null).then(b => b && parsePM3D(b)).catch(() => null);
    return phCache[key];
  }

  return { models, info, isChandelier, pick, params, lightColor, facts, mesh, loadPH, MATS };
})();
