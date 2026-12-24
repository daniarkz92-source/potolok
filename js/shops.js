'use strict';
// ---------- магазины: прайсы поставщиков из Excel/CSV (перенос Shops.kt, Sheet.kt, ShopsUi.kt) ----------
const SHOP_KINDS = [
  ['SPOT', 'Софиты и светильники', 'на чертёж точкой'], ['LAMP', 'Светильники на трек', 'на трек'], ['TRACK', 'Треки', 'на чертёж линией'],
  ['LINE', 'Световые линии', 'на чертёж линией'], ['PROFILE', 'Профили', 'на стену'], ['CURTAIN', 'Подшторники', 'на стену или линией'], ['OTHER', 'Мелочи и комплектующие', 'списком в комнате'],
];
const kindTitle = k => (SHOP_KINDS.find(x => x[0] === k) || SHOP_KINDS[6])[1];
const kindPlace = k => (SHOP_KINDS.find(x => x[0] === k) || SHOP_KINDS[6])[2];
const SHOP_ORANGE = '#D68C28';
const shopsList = () => (S.shops = S.shops || []);

const Shops = {
  norm: s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]/gu, ''),
  key(si) { const a = Shops.norm(si.article); return a ? 'a:' + a : 'n:' + Shops.norm(si.name); },
  idOf: si => 's:' + Shops.key(si),
  W: {
    other: ['блок питания', 'блоки питания', 'драйвер', 'трансформатор', 'коннектор', 'соединител', 'заглушк', 'закладн', 'термокольц', 'кольцо', 'кольца', 'кронштейн', 'крепеж', 'подвес', 'провод', 'кабел', 'контроллер', 'пульт', 'диммер', 'выключател', 'клипс', 'гарпун', 'клей', 'саморез', 'дюбел', 'скоба', 'адаптер', 'ввод питания', 'токоподвод', 'платформ', 'лента', 'ленты', 'лампа', 'лампы', 'уголок', 'вставка', 'маскировоч', 'инструмент', 'пленка', 'полотно', 'насадк', 'тепловая пушка', 'газ', 'стремянк', 'лестниц', 'шпатель', 'нож', 'лампочк', ' угол', ' углы', 'крючок', 'крючк', 'диффузор', 'рассеиват', 'демпфер', 'сумка', 'перчатк'],
    curtain: ['подшторн', 'карниз', 'гардин'],
    line: ['световая линия', 'световые линии', 'световых линий', 'световой линии', 'линия света', 'световую линию'],
    track: ['трек', 'шинопровод', 'track'],
    lamp: ['светильник', 'софит', 'спот', 'даунлайт', 'downlight', 'люстр', 'прожектор', 'модуль ', 'плафон', 'колонк'],
    profile: ['профил', 'багет', 'галтел', 'плинтус', 'молдинг', 'парящ', 'тенев'],
    weak: ['gx53', 'gx-53', 'mr16', 'gu10', 'gu5.3', 'gu53'],
  },
  byText(t0) {
    const t = ' ' + String(t0 || '').toLowerCase().replace(/ё/g, 'е') + ' ', W = Shops.W;
    const first = ws => Math.min(...ws.map(w => { const i = t.indexOf(w); return i < 0 ? Infinity : i; }));
    const c = [['OTHER', first(W.other)], ['CURTAIN', first(W.curtain)], ['LINE', first(W.line)], ['TRACK', first(W.track)], ['SPOT', first(W.lamp)], ['PROFILE', first(W.profile)]].filter(x => x[1] !== Infinity);
    if (!c.length) return W.weak.some(w => t.includes(w)) ? 'SPOT' : null;
    const k = c.sort((a, b) => a[1] - b[1])[0][0];
    const lampy = W.lamp.some(w => t.includes(w)), tracky = t.includes(' трек') || t.includes('трековы') || t.includes('магнитн') || t.includes('шинопровод');
    if ((k === 'SPOT' || k === 'TRACK') && lampy && tracky) return 'LAMP';
    return k;
  },
  guessKind: (name, section) => Shops.byText(name) || Shops.byText(section) || 'OTHER',
  kindOf: (shop, si) => (shop.kinds || {})[Shops.key(si)] || Shops.guessKind(si.name, si.section),
  lookOf(kind, name) {
    const n = String(name).toLowerCase();
    if (kind === 'SPOT') return n.includes('люстр') ? 'CHANDELIER' : n.includes('квадрат') ? 'SPOT_SQUARE' : n.includes('двойн') ? 'SPOT_DOUBLE' : 'SPOT';
    if (kind === 'LAMP') return n.includes('линейн') ? 'LINEAR' : 'CUP';
    if (kind === 'TRACK') return n.includes('накладн') ? 'TRACK_SURFACE' : 'TRACK';
    if (kind === 'LINE') return 'LIGHT_LINE';
    if (kind === 'PROFILE') return n.includes('парящ') ? 'FLOATING' : n.includes('тенев') ? 'SHADOW' : 'STANDARD';
    return 'NONE';
  },
  category: k => ['SPOT', 'LAMP', 'TRACK', 'LINE'].includes(k) ? 'LIGHT' : k === 'PROFILE' ? 'PROFILE' : k === 'CURTAIN' ? 'CURTAIN' : 'EXTRA',
  kindOfItem: p => p.category === 'PROFILE' ? 'PROFILE' : p.category === 'CURTAIN' ? 'CURTAIN' : p.look === 'LIGHT_LINE' ? 'LINE' : Tracks.isTrack(p) ? 'TRACK' : Tracks.isLamp(p) ? 'LAMP' : Lights.placeable(p) ? 'SPOT' : 'OTHER',
  isMeterUnit(u0) { const u = String(u0 || '').toLowerCase().replace(/ /g, ''); return u === 'м' || u.startsWith('м.') || u.startsWith('мп') || u.startsWith('пог') || u.startsWith('метр') || u === 'm' || u === 'п.м' || u === 'пм' || u.startsWith('п.м'); },
  pieceLen(name) {
    for (const m of String(name).matchAll(/(\d+(?:[.,]\d+)?)\s*(мм|м|mm|m)(?![a-zа-я])/gi)) {
      const v = parseFloat(m[1].replace(',', '.')); if (isNaN(v)) continue; const u = m[2].toLowerCase(), mm = (u === 'мм' || u === 'mm') ? v / 1000 : v;
      if (mm >= 0.3 && mm <= 12) return mm;
    }
    return null;
  },
  calcPrice(si, kind) {
    const perM = ['TRACK', 'LINE', 'PROFILE', 'CURTAIN'].includes(kind);
    if (!perM || Shops.isMeterUnit(si.unit)) return [si.price, 0];
    const len = Shops.pieceLen(si.name); return len ? [si.price / len, len] : [si.price, 0];
  },
  factor: shop => 1 - clamp(+shop.discount || 0, 0, 100) / 100,
  r2: v => Math.round(v * 100) / 100,
  toPrice(shop, si, kind = Shops.kindOf(shop, si)) {
    const [base, piece] = Shops.calcPrice(si, kind), perMeter = kind === 'TRACK' || kind === 'LINE' || (kind === 'OTHER' && Shops.isMeterUnit(si.unit));
    const u = (si.unit || '').trim() || 'шт';
    return { id: Shops.idOf(si), category: Shops.category(kind), name: si.name, price: Shops.r2(base * Shops.factor(shop)), look: Shops.lookOf(kind, si.name), color: SHOP_ORANGE, perMeter,
      unitName: ['SPOT', 'LAMP', 'OTHER'].includes(kind) ? (Shops.isMeterUnit(u) ? 'м.п.' : u) : '', shop: shop.id, src: shop.name, article: si.article || '', base, piece, spec: si.spec || '', link: si.link || '' };
  },
  index(shop) {
    if (shop._ix && shop._ix.items === shop.items) return shop._ix;
    const a = new Map(), n = new Map();
    shop.items.forEach(si => { const k = Shops.norm(si.article); if (k && !a.has(k)) a.set(k, si); const m = Shops.norm(si.name); if (!n.has(m)) n.set(m, si); });
    Object.defineProperty(shop, '_ix', { value: { items: shop.items, a, n }, enumerable: false, configurable: true, writable: true }); return shop._ix;
  },
  find(shop, article, name) { const ix = Shops.index(shop), a = Shops.norm(article); return (a && ix.a.get(a)) || ix.n.get(Shops.norm(name)) || null; },
  resolve(snap, sel, shops) {
    const apply = (s, si) => { const [base, piece] = Shops.calcPrice(si, Shops.kindOfItem(snap)); return { ...snap, price: Shops.r2(base * Shops.factor(s)), base, piece, src: s.name, shop: s.id, article: si.article || snap.article, spec: si.spec || snap.spec, link: si.link || snap.link }; };
    const own = shops.find(s => s.id === snap.shop), target = sel || own;
    if (target) { const si = Shops.find(target, snap.article, snap.name); if (si) return { item: apply(target, si), missing: false, shop: target, src: si }; }
    if (own && own !== target) { const si = Shops.find(own, snap.article, snap.name); if (si) return { item: apply(own, si), missing: !!sel, shop: own, src: si }; }
    return { item: snap, missing: !!sel || !own, shop: own, src: null };
  },
  selOf: e => e && e.shopId ? shopsList().find(s => s.id === e.shopId) || null : null,
  resolveAll: (e, sel = Shops.selOf(e)) => (e.shopItems || []).map(it => Shops.resolve(it, sel, shopsList())),
  prices(my, e, sel = Shops.selOf(e)) {
    if (!e || !(e.shopItems || []).length) return my;
    const have = new Set(my.map(p => p.id)); return my.concat(Shops.resolveAll(e, sel).map(r => r.item).filter(p => !have.has(p.id)));
  },
  usage(e, sel = Shops.selOf(e)) {
    const res = new Map(Shops.resolveAll(e, sel).map(r => [r.item.id, r])); if (!res.size) return [];
    const prices = Shops.prices(S.prices, e, sel), qty = new Map(), sum = new Map();
    e.rooms.forEach(r => Calc.lines(r, prices).filter(l => res.has(l.id) && l.qty > 0).forEach(l => { const q = qty.get(l.id); qty.set(l.id, [(q ? q[0] : 0) + l.qty, l.unit]); sum.set(l.id, (sum.get(l.id) || 0) + l.sum); }));
    return [...qty].map(([id, q]) => { const r = res.get(id); return { item: r.item, qty: q[0], unit: q[1], sum: sum.get(id) || 0, missing: r.missing, src: r.src }; });
  },
  compare: e => shopsList().map(s => ({ shop: s, total: Calc.total(e, Shops.prices(S.prices, e, s)), missing: Shops.usage(e, s).filter(u => u.missing).length })).sort((a, b) => a.total - b.total),
  fmt: v => Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ','),
  orderText(e, shop) {
    const used = Shops.usage(e, shop), co = S.settings.company; let t = tp('Заказ в магазин «{0}»', shop.name) + (co ? (isTr() ? ` (${co})` : ' от ' + co) : '') + '\n', n = 0;
    used.filter(u => !u.missing).forEach(u => { n++; const nm = u.src?.name || u.item.name, art = u.src?.article || u.item.article; t += `${n}. ${nm}${art ? ' ' + tp('(арт. {0})', art) : ''} — ${Shops.fmt(u.qty)} ${tr(u.unit)}\n`; });
    const miss = used.filter(u => u.missing);
    if (miss.length) { t += '\n' + tr('Нет в вашем прайсе, подскажите замену:') + '\n'; miss.forEach(u => { t += `— ${u.item.name} — ${Shops.fmt(u.qty)} ${tr(u.unit)}\n`; }); }
    if (!n && !miss.length) t += tr('(товаров магазина в проекте нет)') + '\n';
    return t.trimEnd();
  },
  /** Номер для ссылки WhatsApp; короткий номер считается номером страны мастера. */
  waPhone(p, home) { const t = telParse(p, home); if (t) return t.d.length === t.c.len ? t.c.dial + t.d : null; const d = String(p || '').replace(/\D/g, ''); return d.length >= 11 && d.length <= 15 ? d : null; },
  // ---- разбор таблицы ----
  cn: s => String(s || '').toLowerCase().replace(/ё/g, 'е').trim(),
  headerRow(rows) {
    const top = rows.slice(0, 20); for (let i = 0; i < top.length; i++) { const g = Shops.guess(top[i], i); if (g.name >= 0 && g.price >= 0) return i; }
    return Math.max(0, top.findIndex(r => r.filter(c => String(c).trim()).length >= 2));
  },
  guess(header, row = 0) {
    const h = header.map(Shops.cn);
    const f = (ws, not = new Set()) => { let i = h.findIndex((x, j) => !not.has(j) && ws.some(w => x.startsWith(w) || x.includes(' ' + w))); if (i < 0) i = h.findIndex((x, j) => !not.has(j) && ws.some(w => x.includes(w))); return i; };
    const name = f(['назван', 'наимен', 'товар', 'номенклат', 'продукц', 'позиция']);
    const price = f(['цена', 'стоим', 'прайс', 'розниц', 'опт', 'price'], new Set(name >= 0 ? [name] : []));
    const used = new Set([name, price].filter(x => x >= 0)), unit = f(['ед', 'изм', 'unit'], used);
    const section = f(['раздел', 'категор', 'групп'], new Set([...used, unit])), article = f(['артик', 'код', 'sku', 'арт'], new Set([...used, unit, section]));
    const used2 = new Set([...used, unit, section, article].filter(x => x >= 0)), spec = f(['характер', 'описан', 'свойств', 'параметр'], used2);
    const link = f(['ссылк', 'фото', 'изображ', 'картин', 'url', 'link', 'image'], new Set([...used2, spec].filter(x => x >= 0)));
    return { header: row, name, price, unit, section, article, titles: header.map(String), spec, link };
  },
  remap(old, rows) {
    const hr = Shops.headerRow(rows), header = rows[hr]; if (!header) return null; const h = header.map(Shops.cn);
    const at = i => { const t = Shops.cn((old.titles || [])[i]); return i < 0 || !t ? -1 : h.indexOf(t); };
    const m = { header: hr, name: at(old.name), price: at(old.price), unit: at(old.unit), section: at(old.section), article: at(old.article), titles: header.map(String), spec: at(old.spec), link: at(old.link) };
    return m.name >= 0 && m.price >= 0 ? m : null;
  },
  parsePrice(s0) {
    const s = String(s0 ?? '').trim(); if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(s)) { const v = +s; return v > 0 ? v : null; }
    const m = s.match(/\d[\d\s\u00a0\u202f]*(?:[.,]\d+)?/); if (!m) return null;
    let t = m[0].replace(/[\s\u00a0\u202f]/g, '');
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, ''); else t = t.replace(',', '.');
    const v = parseFloat(t); return v > 0 ? v : null;
  },
  parse(rows, m) {
    const out = [], seen = new Set(); let skipped = 0; const g = (r, i) => i >= 0 ? String(r[i] ?? '').trim() : '';
    for (const r of rows.slice(m.header + 1)) {
      const name = g(r, m.name); if (!name) continue; const price = Shops.parsePrice(r[m.price]); if (price == null) { skipped++; continue; }
      let art = g(r, m.article); if (art.endsWith('.0')) art = art.slice(0, -2);
      const link = g(r, m.link);
      const si = { name: name.replace(/\s+/g, ' '), price, unit: g(r, m.unit), section: g(r, m.section), article: art, spec: g(r, m.spec).replace(/\s+/g, ' ').slice(0, 400), link: /^https?:\/\//.test(link) ? link : '' };
      const k = Shops.key(si); if (!seen.has(k)) { seen.add(k); out.push(si); }
    }
    return { items: out, skipped };
  },
};
// цены проекта (мой прайс + товары магазинов проекта)
function PX(e) { return e ? Shops.prices(S.prices, e) : S.prices; }
function curEst() { const s = top_(); if (!s) return null; if (s.t === 'plan') return PE ? est(PE.eid) : null; if (s.eid) return est(s.eid); if (s.t === 'est') return est(s.id); return null; }
function PXC() { if (typeof PE !== 'undefined' && PE && top_()?.t === 'plan') return PX(est(PE.eid)); return PX(curEst()); }

// ---- чтение Excel (.xlsx) и CSV ----
const Sheet = {
  async read(file) {
    const b = new Uint8Array(await file.arrayBuffer());
    if (b[0] === 0x50 && b[1] === 0x4b) return Sheet.xlsx(b);
    if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('Это старый формат Excel (.xls). Откройте файл в Excel и сохраните как .xlsx, затем загрузите снова.');
    let body = b; if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) body = b.slice(3);
    let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(body); } catch (e) { t = new TextDecoder('windows-1251').decode(body); }
    return Sheet.csv(t);
  },
  csv(t) {
    const first = t.split('\n')[0] || '', sep = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\r') { } else if (c === '\n') { row.push(cell); cell = ''; rows.push(row); row = []; } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  },
  async unzip(b, want) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Файл повреждён');
    const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const out = {};
    for (let k = 0; k < n; k++) {
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)).replace(/^\//, ''); p += 46 + nl + xl + cl;
      if (!want(name)) continue;
      const lnl = dv.getUint16(off + 26, true), lxl = dv.getUint16(off + 28, true), data = b.subarray(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
      if (method === 0) out[name] = new TextDecoder().decode(data);
      else if (method === 8) out[name] = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    return out;
  },
  async xlsx(b) {
    const f = await Sheet.unzip(b, n => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || (n.startsWith('xl/worksheets/') && n.endsWith('.xml')));
    const X = s => new DOMParser().parseFromString(s, 'application/xml');
    let path = null;
    if (f['xl/workbook.xml'] && f['xl/_rels/workbook.xml.rels']) {
      const sh = X(f['xl/workbook.xml']).getElementsByTagName('sheet')[0], rid = sh && (sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'));
      const rel = [...X(f['xl/_rels/workbook.xml.rels']).getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid);
      if (rel) { const t = rel.getAttribute('Target'); path = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
    }
    if (!path || !f[path]) path = Object.keys(f).filter(n => n.startsWith('xl/worksheets/') && !n.includes('/_rels/')).sort((a, c) => (parseInt(a.replace(/\D/g, '')) || 999) - (parseInt(c.replace(/\D/g, '')) || 999))[0];
    if (!path) throw new Error('В файле нет листов с таблицей');
    const shared = f['xl/sharedStrings.xml'] ? [...X(f['xl/sharedStrings.xml']).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
    const col = ref => { let n = 0; for (const ch of ref.replace(/\d/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    const rows = [];
    for (const r of X(f[path]).getElementsByTagName('row')) {
      const row = []; let auto = 0;
      for (const c of r.getElementsByTagName('c')) {
        const ref = c.getAttribute('r'), ci = ref ? col(ref) : auto; auto = ci + 1; const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        let s = t === 's' ? (shared[+v] ?? '') : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
        while (row.length < ci) row.push(''); row[ci] = s;
      }
      const ri = +(r.getAttribute('r') || rows.length + 1) - 1; while (rows.length < ri) rows.push([]); rows[ri] = row;
    }
    return rows;
  },
};

// ---------- экраны ----------
function shopsCard() {
  const list = shopsList();
  return `<div class="card col" style="gap:8px"><span class="b">Магазины</span><span class="sm">Каждый магазин — свой Excel-файл и своя скидка. Товары магазинов появятся в чертеже и в комнатах, а в проекте можно выбрать, по какому магазину считать.</span>
  ${list.map(s => `<div class="ln tap" data-shopid="${esc(s.id)}"><span class="f1"><b>${esc(s.name)}</b><br><span class="sm">${s.items.length} товаров · файл загружен ${new Date(s.updated).toLocaleDateString('ru-RU')}${s.discount ? ` · скидка ${num(s.discount)} %` : ''}</span></span><span class="sm">›</span></div>`).join('')}
  <label class="btn t" style="cursor:pointer">${I.plus}Добавить магазин (Excel)<input type="file" id="shopFile" accept=".xlsx,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden></label>
  ${list.length ? '<button class="btn o" data-a="goods">Товары всех магазинов</button>' : ''}</div>`;
}
let IMP = null;
async function shopFilePicked(file, shopId) {
  try {
    const rows = (await Sheet.read(file)).filter(r => r.some(c => String(c).trim()));
    const shop = shopId ? shopsList().find(s => s.id === shopId) : null;
    if (shop) { const m = Shops.remap(shop.cols || {}, rows); if (m) { const p = Shops.parse(rows, m); Object.assign(shop, { items: p.items, cols: m, updated: Date.now(), file: file.name }); saveLocal(); render(); toast(`«${shop.name}» обновлён: ${p.items.length} товаров` + (p.skipped ? `, без цены пропущено ${p.skipped}` : '')); return; } }
    const hr = Shops.headerRow(rows), m = Shops.guess(rows[hr] || [], hr);
    IMP = { rows, m, shopId, name: shop?.name || file.name.replace(/\.[^.]+$/, ''), file: file.name };
    importSheet();
  } catch (e) { console.error(e); sheet(`<h3>Не получилось загрузить</h3><p style="margin:0">${esc(e.message || 'Файл не прочитался')}</p><button class="btn p" data-s="x">Понятно</button>`, (k, close) => close()); }
}
function importSheet() {
  const { rows, m } = IMP, header = rows[m.header] || [], ncol = Math.max(...rows.slice(m.header, m.header + 30).map(r => r.length), header.length);
  const colName = i => `${String.fromCharCode(65 + i % 26)}: ${String(header[i] || '').slice(0, 24) || '—'}`;
  const pick = (k, label, req) => `<label class="fld">${label}<span class="selwrap"><select data-col="${k}">${req ? '' : '<option value="-1">—</option>'}${Array.from({ length: ncol }, (_, i) => `<option value="${i}" ${m[k] === i ? 'selected' : ''}>${esc(colName(i))}</option>`).join('')}</select></span></label>`;
  const p = m.name >= 0 && m.price >= 0 ? Shops.parse(rows, m) : { items: [], skipped: 0 };
  const mm = document.querySelector('.mask.imp'); if (mm) mm.remove();
  const sh = sheet(`<h3>${IMP.shopId ? 'Обновить файл' : 'Новый магазин'}</h3>
  <label class="fld">Название магазина<input class="in" id="impName" value="${esc(IMP.name)}"></label>
  <span class="b">Что в какой колонке</span>
  ${pick('name', 'Название товара', 1)}${pick('price', 'Цена', 1)}${pick('unit', 'Ед. изм.')}${pick('article', 'Артикул')}${pick('section', 'Раздел')}${pick('spec', 'Характеристики')}${pick('link', 'Ссылка на товар или фото')}
  <span class="b">Как будет загружено:</span>
  <div class="sm">${p.items.slice(0, 5).map(si => `${esc(si.name)} — ${num(si.price)}${si.unit ? ' / ' + esc(si.unit) : ''}`).join('<br>') || '—'}</div>
  <span class="b" style="color:var(--pri)">✓ найдено ${p.items.length} товаров${p.skipped ? ` (без цены — ${p.skipped})` : ''}</span>
  <span class="sm">Приложение запомнит колонки — потом просто «Обновить файл».</span>
  <button class="btn p" data-s="ok" ${p.items.length ? '' : 'disabled'}>${IMP.shopId ? 'Обновить' : 'Добавить магазин'}</button><button class="btn o" data-s="x">Отмена</button>`, (k, close) => {
    if (k === 'x') { IMP = null; return close(); }
    if (k === 'ok') {
      const name = document.getElementById('impName').value.trim() || 'Магазин', pp = Shops.parse(IMP.rows, IMP.m);
      let s = IMP.shopId && shopsList().find(x => x.id === IMP.shopId);
      if (s) Object.assign(s, { name, items: pp.items, cols: IMP.m, updated: Date.now(), file: IMP.file });
      else { s = { id: uid(), name, discount: 0, phone: '', items: pp.items, updated: Date.now(), file: IMP.file, cols: IMP.m, kinds: {} }; shopsList().push(s); }
      saveLocal(); IMP = null; close(); render(); toast(`«${name}»: загружено ${pp.items.length} товаров` + (pp.skipped ? `, без цены пропущено ${pp.skipped}` : ''));
    }
  });
  sh.classList.add('imp');
  sh.addEventListener('change', ev => { const c = ev.target.dataset.col; if (c) { IMP.name = document.getElementById('impName').value; IMP.m = { ...IMP.m, [c]: +ev.target.value }; importSheet(); } });
}
function shopSheet(id) {
  const s = shopsList().find(x => x.id === id); if (!s) return;
  sheet(`<h3>${esc(s.name)}</h3><span class="sm">${s.items.length} товаров · ${esc(s.file || '')}</span>
  <label class="fld">Название магазина<input class="in" id="shN" value="${esc(s.name)}"></label>
  <label class="fld">Моя скидка в этом магазине, %<input class="in" id="shD" inputmode="decimal" value="${numTxt(s.discount || 0)}"></label>
  <label class="fld">Телефон магазина для WhatsApp (необязательно)<input class="in" id="shP" type="tel" value="${esc(s.phone || '')}"></label>
  <span class="sm">Скидки видите только вы — клиенту в PDF их нет. Если у магазина для вас свой личный прайс, загрузите его вместо общего и поставьте скидку 0 %.</span>
  <button class="btn p" data-s="save">Сохранить</button>
  <button class="btn t" data-s="goods">Товары магазина</button>
  <label class="btn o" style="cursor:pointer">Обновить файл<input type="file" id="shopUpd" data-shop="${esc(s.id)}" accept=".xlsx,.csv,.txt" hidden></label>
  <button class="btn r" data-s="del">Удалить магазин</button>`, (k, close) => {
    if (k === 'save') { s.name = document.getElementById('shN').value.trim() || s.name; s.discount = clamp(parseNum(document.getElementById('shD').value) || 0, 0, 100); s.phone = document.getElementById('shP').value.trim(); saveLocal(); close(); render(); }
    else if (k === 'goods') { close(); push({ t: 'goods', shop: s.id }); }
    else if (k === 'del') { close(); confirmS(`Удалить магазин «${s.name}»?`, 'Его товары пропадут из списков. В проектах уже выбранные товары останутся с последней ценой.', 'Да', () => { S.shops = shopsList().filter(x => x !== s); S.estimates.forEach(e => { if (e.shopId === s.id) e.shopId = null; }); saveLocal(); render(); }); }
  });
}
document.addEventListener('change', ev => {
  if (ev.target.id === 'shopFile' && ev.target.files[0]) { shopFilePicked(ev.target.files[0], null); ev.target.value = ''; }
  if (ev.target.id === 'shopUpd' && ev.target.files[0]) { document.querySelector('.mask')?.remove(); shopFilePicked(ev.target.files[0], ev.target.dataset.shop); }
});

// ----- товары (поиск, разделы, «+» в комнату) -----
let GQ = { q: '', kind: null };
function useShopItem(e, item) {
  e.shopItems = e.shopItems || [];
  if (!e.shopItems.some(x => x.id === item.id)) e.shopItems.push(item);
  if (!e.shopId && item.shop) e.shopId = item.shop;
  touchEst(e);
}
function addToRoom(e, r, item) {
  useShopItem(e, item); const prices = PX(e), p = prices.find(x => x.id === item.id); if (!p) return '';
  const kind = Shops.kindOfItem(p); let msg = `Добавлено в «${r.name}»: ${p.name}`;
  if (R.hasShape(r) && Lights.placeable(p)) { r.lights = Lights.relayout(r, p.id, r.lights.filter(l => l.id === p.id).length + 1); Object.assign(r, withLights(r, r.lights, prices)); }
  else if (R.hasShape(r) && kind !== 'OTHER') msg = `«${p.name}» есть в списке чертежа «${r.name}»: ` + (kind === 'PROFILE' ? 'нажмите на стену и выберите профиль' : kind === 'CURTAIN' ? 'вкладка «Подшторник»' : kind === 'LAMP' ? 'вкладка «Треки», светильники на треке' : 'вкладка «Треки», проведите линию');
  else r.quantities[p.id] = (r.quantities[p.id] || 0) + 1;
  touchEst(e); return msg;
}
function vGoods(s) {
  const e = s.eid ? est(s.eid) : null, rooms = e ? e.rooms : [], room = rooms.find(r => r.id === s.rid) || rooms[0];
  hd.innerHTML = HB('Товары', room ? `<button class="stbtn" data-a="goodsRoom">${esc(room.name)} ▾</button>` : '');
  if (!shopsList().length) { mn.innerHTML = '<p>Магазинов пока нет. Добавьте магазин: «Цены» → «Магазины» → «Добавить магазин (Excel)».</p>'; return; }
  const all = shopsList().flatMap(sh => sh.items.map(si => ({ sh, si, kind: Shops.kindOf(sh, si), text: Shops.norm(si.name + ' ' + si.article + ' ' + si.section) })));
  const q = Shops.norm(GQ.q), inShop = g => !s.shop || g.sh.id === s.shop;
  const shown = all.filter(g => inShop(g) && (!GQ.kind || g.kind === GQ.kind) && (!q || g.text.includes(q)));
  const chips = shopsList().length > 1 ? `<div class="chips">${['', ...shopsList().map(x => x.id)].map(id => `<button class="chip ${(s.shop || '') === id ? 'on' : ''}" data-gshop="${id}">${id ? esc(shopsList().find(x => x.id === id).name) : 'Все магазины'}</button>`).join('')}</div>` : '';
  const kchips = `<div class="chips"><button class="chip ${GQ.kind ? '' : 'on'}" data-gkind="">Все разделы</button>${SHOP_KINDS.map(([k, t]) => { const n = all.filter(g => inShop(g) && g.kind === k).length; return n ? `<button class="chip ${GQ.kind === k ? 'on' : ''}" data-gkind="${k}">${t} (${n})</button>` : ''; }).join('')}</div>`;
  mn.innerHTML = `<input class="in" id="goodsQ" placeholder="Поиск: название или артикул" value="${esc(GQ.q)}" autocomplete="off">${chips}${kchips}
  <span class="sm">${room ? '«+» — положить в комнату. ' : ''}Нажмите на название, чтобы перенести товар в другой раздел.</span>
  <div class="card" style="padding:4px 12px">${shown.slice(0, 300).map((g, i) => { const u = g.si.unit || 'шт', f = Shops.factor(g.sh);
    return `<div class="ln good"><span class="f1 tap" data-gmove="${i}"><span>${esc(g.si.name)}</span><br><span class="sm">${esc(g.sh.name)}${g.si.article ? ' · арт. ' + esc(g.si.article) : ''} · ${kindTitle(g.kind).toLowerCase()}</span>${g.kind !== 'OTHER' ? `<br><span class="sm" style="color:${SHOP_ORANGE};font-weight:700">${kindPlace(g.kind)}</span>` : ''}</span>
    <span class="col" style="align-items:flex-end">${f < 1 ? `<s class="sm">${esc(money(g.si.price))}</s><b style="color:#2e7d32">${esc(money(Shops.r2(g.si.price * f)))} / ${esc(u)}</b>` : `<b>${esc(money(g.si.price))} / ${esc(u)}</b>`}</span>
    ${room ? `<button class="qb" data-gplus="${i}" aria-label="Добавить в комнату">${I.plus}</button>` : ''}</div>`; }).join('') || '<p>Ничего не нашлось.</p>'}</div>
  ${shown.length > 300 ? `<p class="sm">Показаны первые 300 из ${shown.length}. Уточните поиск.</p>` : ''}`;
  GOODS = shown.slice(0, 300);
  const qi = document.getElementById('goodsQ'); qi.addEventListener('input', () => { clearTimeout(qi._t); qi._t = setTimeout(() => { GQ.q = qi.value; const pos = qi.selectionStart; render(); const n = document.getElementById('goodsQ'); n.focus(); n.setSelectionRange(pos, pos); }, 250); });
}
let GOODS = [];
document.addEventListener('click', ev => {
  const s = top_(); if (!s || s.t !== 'goods') return; let el;
  if ((el = ev.target.closest('[data-gshop]'))) { s.shop = el.dataset.gshop || null; GQ.kind = null; render(); }
  else if ((el = ev.target.closest('[data-gkind]'))) { GQ.kind = el.dataset.gkind || null; render(); }
  else if ((el = ev.target.closest('[data-gplus]'))) { const g = GOODS[+el.dataset.gplus], e = est(s.eid), r = e.rooms.find(x => x.id === s.rid) || e.rooms[0]; toast('✓ ' + addToRoom(e, r, Shops.toPrice(g.sh, g.si, g.kind))); }
  else if ((el = ev.target.closest('[data-gmove]'))) {
    const g = GOODS[+el.dataset.gmove];
    sheet(`<h3>Перенести в раздел</h3><p class="sm" style="margin:0">${esc(g.si.name)}</p>${SHOP_KINDS.map(([k, t, pl]) => `<div class="ch ${k === g.kind ? 'on' : ''}" data-s="${k}"><span class="rad"></span><span class="f1">${t}</span><span class="sm">${pl}</span></div>`).join('')}<span class="sm">Приложение запомнит это и после «Обновить файл».</span><button class="btn o" data-s="x">Отмена</button>`,
      (k, close) => { close(); if (k === 'x') return; g.sh.kinds = { ...(g.sh.kinds || {}), [Shops.key(g.si)]: k }; saveLocal(); render(); });
  }
  else if (ev.target.closest('[data-a=goodsRoom]')) { const e = est(s.eid); sheet(`<h3>В какую комнату?</h3>${e.rooms.map(r => `<div class="ch ${r.id === s.rid ? 'on' : ''}" data-s="${esc(r.id)}"><span class="rad"></span>${esc(r.name)}</div>`).join('')}`, (k, close) => { s.rid = k; close(); render(); }); }
});

// ----- выбор товара магазина в чертеже -----
function shopPickSheet(e, kinds, onPick) {
  const sel = Shops.selOf(e), shops = sel ? [sel] : shopsList();
  if (!shops.length) return toast('Магазинов пока нет: «Цены» → «Магазины»');
  const all = shops.flatMap(sh => sh.items.map(si => ({ sh, si, kind: Shops.kindOf(sh, si) }))).filter(g => kinds.includes(g.kind));
  let q = '';
  const list = () => all.filter(g => !q || Shops.norm(g.si.name + ' ' + g.si.article).includes(q)).slice(0, 150);
  const m = sheet(`<h3>Товары ${sel ? '«' + esc(sel.name) + '»' : 'магазинов'}</h3><input class="in" id="spQ" placeholder="Поиск: название или артикул" autocomplete="off"><div id="spL" class="col" style="gap:0;max-height:52vh;overflow:auto"></div><button class="btn o" data-s="x">Отмена</button>`,
    (k, close) => { close(); if (k === 'x') return; const g = cur[+k]; const p = Shops.toPrice(g.sh, g.si, g.kind); useShopItem(e, p); onPick(p); });
  let cur = [];
  const draw = () => { cur = list(); m.querySelector('#spL').innerHTML = cur.map((g, i) => `<div class="ln tap" data-s="${i}"><span class="f1">${esc(g.si.name)}<br><span class="sm">${esc(g.sh.name)} · ${esc(money(Shops.r2(g.si.price * Shops.factor(g.sh))))}${g.si.unit ? ' / ' + esc(g.si.unit) : ''}</span></span></div>`).join('') || '<p class="sm">Ничего не нашлось.</p>'; };
  m.querySelector('#spQ').addEventListener('input', ev => { q = Shops.norm(ev.target.value); draw(); }); draw();
}

// ----- карточка магазина в проекте -----
function projectShopCard(e) {
  if (!shopsList().length) return '';
  const sel = Shops.selOf(e), used = Shops.usage(e);
  return `<div class="card col" style="gap:8px"><span class="b">Товары магазина</span>
  <div class="row"><span class="f1">Магазин:</span><button class="stbtn" data-a="shopSel">${sel ? esc(sel.name) : 'не выбран'} ▾</button></div>
  ${sel ? `<span class="sm">${sel.discount ? `скидка ${num(sel.discount)} %` : 'без скидки'}</span>` : '<span class="sm">Не выбран — каждый товар по своему магазину</span>'}
  ${used.length ? used.map(u => `<div class="ln"><span class="f1 sm">${esc(u.item.name)}<br>${Shops.fmt(u.qty)} ${esc(u.unit)}${u.missing ? `<br><span style="color:var(--red)">${sel ? `⚠ нет в «${esc(sel.name)}» — цена из «${esc(u.item.src || 'мой прайс')}»` : `⚠ магазина «${esc(u.item.src)}» больше нет — последняя цена`}</span>` : ''}</span>${sumS(u.sum)}</div>`).join('') : '<span class="sm">Товаров магазина в проекте пока нет. Добавьте их на чертеже (в списках пункт «＋ Товары магазинов…») или кнопкой «Товары магазинов».</span>'}
  <button class="btn t" data-a="goodsP">Товары магазинов</button>
  ${shopsList().length > 1 && used.length ? '<button class="btn o" data-a="shopCmp">Сравнить магазины</button>' : ''}
  ${used.length ? '<button class="btn o" data-a="shopOrder">Отправить заказ в магазин (WhatsApp)</button>' : ''}</div>`;
}
function shopAction(a, e) {
  if (a === 'goods') push({ t: 'goods' });
  else if (a === 'goodsP') push({ t: 'goods', eid: e.id, rid: e.rooms[0]?.id });
  else if (a === 'shopSel') sheet(`<h3>Магазин проекта</h3><div class="ch ${e.shopId ? '' : 'on'}" data-s=""><span class="rad"></span>Не выбран — каждый товар по своему магазину</div>${shopsList().map(s => `<div class="ch ${e.shopId === s.id ? 'on' : ''}" data-s="${esc(s.id)}"><span class="rad"></span>${esc(s.name)}</div>`).join('')}`, (k, close) => { e.shopId = k || null; touchEst(e); close(); render(); });
  else if (a === 'shopCmp') {
    const rows = Shops.compare(e), best = rows[0];
    sheet(`<h3>Итог этого проекта в каждом магазине</h3>${rows.map((r, i) => `<div class="ch" data-s="${esc(r.shop.id)}"><span class="f1"><b>${esc(r.shop.name)}</b>${r.shop.discount ? ` (скидка ${num(r.shop.discount)} %)` : ''}<br><span class="sm">${i === 0 ? 'дешевле всех' : ''}${r.missing ? ` ⚠ нет ${r.missing} тов.` : ''}</span></span>${sumS(r.total)}</div>`).join('')}
    ${rows.length > 1 ? `<span class="sm">Разница: ${esc(money(rows[rows.length - 1].total - best.total))} на этом проекте</span>` : ''}<span class="sm">Товары, которых нет в магазине, берутся по цене того магазина, где их выбрали, и помечаются ⚠. Нажмите на магазин, чтобы считать по нему.</span><button class="btn o" data-s="x">Закрыть</button>`,
      (k, close) => { close(); if (k !== 'x') { e.shopId = k; touchEst(e); render(); } });
  }
  else if (a === 'shopOrder') {
    const go = s => { const text = Shops.orderText(e, s), ph = Shops.waPhone(s.phone); if (ph) location.href = `https://wa.me/${ph}?text=${encodeURIComponent(text)}`; else if (navigator.share) navigator.share({ text }).catch(() => { }); else navigator.clipboard?.writeText(text).then(() => toast('Текст заказа скопирован')); };
    const sel = Shops.selOf(e); if (sel) return go(sel);
    sheet(`<h3>В какой магазин?</h3>${shopsList().map(s => `<div class="ch" data-s="${esc(s.id)}">${esc(s.name)}</div>`).join('')}<button class="btn o" data-s="x">Отмена</button>`, (k, close) => { close(); if (k !== 'x') go(shopsList().find(s => s.id === k)); });
  }
}
