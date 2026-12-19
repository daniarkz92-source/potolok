'use strict';
// ---------- пароль на вход (PIN, Face ID) — перенос Security.kt ----------
// Хранится отдельно от проектов (ptlk.sec), в резервную копию не попадает.
const SK = 'ptlk.sec';
let SEC = {}; try { SEC = JSON.parse(localStorage.getItem(SK) || '{}'); } catch (e) { }
if (SEC.timeout == null) SEC.timeout = 300;
const saveSec = () => { try { localStorage.setItem(SK, JSON.stringify(SEC)); } catch (e) { } };
const SEC_TIMEOUTS = [[0, 'Сразу'], [30, '30 секунд'], [60, '1 минута'], [300, '5 минут'], [900, '15 минут'], [1800, '30 минут'], [3600, '1 час'], [-1, 'Только при новом запуске']];
const secTitle = t => (SEC_TIMEOUTS.find(x => x[0] === t) || [0, '5 минут'])[1];
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function pinHash(salt, pin) { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + pin))); }
const b64e = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let secWrong = 0, secBlocked = 0, secHiddenAt = 0;
const bioAvailable = () => !!(window.PublicKeyCredential && navigator.credentials && location.protocol === 'https:');

// ----- клавиатура PIN на весь экран -----
function pinPad({ title, sub, bio, cancel, extra, onPin }) {
  document.querySelector('.pinlock')?.remove();
  const d = document.createElement('div'); d.className = 'pinlock'; let v = '';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', bio ? 'bio' : '', '0', 'del'];
  d.innerHTML = `<div class="pl-top"><h1>${esc(title)}</h1><p class="sm pl-sub">${esc(sub || '')}</p><div class="dots">${'<i></i>'.repeat(4)}</div><p class="pl-err"></p></div>
  <div class="keys">${keys.map(k => k === '' ? '<span></span>' : `<button data-k="${k}" aria-label="${k === 'del' ? 'Стереть' : k === 'bio' ? 'Face ID' : k}">${k === 'del' ? '⌫' : k === 'bio' ? '<span style="font-size:15px;font-weight:700">Face&nbsp;ID</span>' : k}</button>`).join('')}</div>
  <div class="pl-bot">${extra ? `<button class="lnk" data-k="extra">${esc(extra)}</button>` : ''}${cancel ? '<button class="lnk" data-k="cancel">Отмена</button>' : ''}</div>`;
  const dots = () => d.querySelectorAll('.dots i').forEach((x, i) => x.classList.toggle('on', i < v.length));
  const err = t => { d.querySelector('.pl-err').textContent = t || ''; if (t) { d.querySelector('.dots').classList.remove('shake'); void d.offsetWidth; d.querySelector('.dots').classList.add('shake'); } };
  const ctl = { close: () => d.remove(), err, reset: () => { v = ''; dots(); }, sub: t => d.querySelector('.pl-sub').textContent = t, title: t => d.querySelector('h1').textContent = t };
  d.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
    if (k === 'cancel') { d.remove(); cancel && cancel(); return; }
    if (k === 'extra') { extra && onPin(null, ctl, 'extra'); return; }
    if (k === 'bio') { bio && bio(ctl); return; }
    if (k === 'del') { v = v.slice(0, -1); dots(); return; }
    if (v.length >= 4) return; v += k; dots(); err('');
    if (v.length === 4) { const p = v; setTimeout(() => onPin(p, ctl), 120); }
  });
  document.body.appendChild(d); return ctl;
}

// ----- блокировка -----
function secLock() {
  if (!SEC.enabled || document.querySelector('.pinlock.locked')) return;
  const ctl = pinPad({
    title: 'Потолок', sub: 'Введите PIN-код', extra: 'Забыли PIN?', bio: SEC.bio && SEC.credId ? bioUnlock : null,
    onPin: async (pin, c, kind) => {
      if (kind === 'extra') return pinResetSheet();
      if (Date.now() < secBlocked) { c.reset(); return c.err('Много ошибок. Подождите 30 секунд.'); }
      if (await pinHash(SEC.salt, pin) === SEC.pin) { secWrong = 0; c.close(); return; }
      c.reset(); if (++secWrong >= 5) { secWrong = 0; secBlocked = Date.now() + 30000; c.err('Много ошибок. Подождите 30 секунд.'); } else c.err('Неверный PIN');
    },
  });
  document.querySelector('.pinlock').classList.add('locked');
  if (SEC.bio && SEC.credId) setTimeout(() => bioUnlock(ctl), 350);
}
async function bioUnlock(ctl) {
  try {
    await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(16)), allowCredentials: [{ type: 'public-key', id: b64u(SEC.credId) }], userVerification: 'required', timeout: 60000 } });
    secWrong = 0; ctl.close();
  } catch (e) { /* отменили — остаётся PIN */ }
}
async function bioEnable() {
  try {
    const c = await navigator.credentials.create({ publicKey: { rp: { name: 'Потолок' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'potolok', displayName: 'Потолок' }, challenge: crypto.getRandomValues(new Uint8Array(16)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' }, timeout: 60000, attestation: 'none' } });
    SEC.credId = b64e(c.rawId); SEC.bio = true; saveSec(); toast('Вход по Face ID включён'); return true;
  } catch (e) { toast('Face ID не включился на этом телефоне'); return false; }
}
function setPinFlow(done) {
  let first = null;
  pinPad({
    title: 'Новый PIN-код', sub: 'Придумайте 4 цифры', cancel: () => done && done(false),
    onPin: async (pin, c) => {
      if (!first) { first = pin; c.reset(); c.title('Повторите PIN-код'); c.sub('Введите те же 4 цифры'); return; }
      if (pin !== first) { first = null; c.reset(); c.title('Новый PIN-код'); c.sub('Придумайте 4 цифры'); return c.err('PIN не совпал, введите заново'); }
      SEC.salt = hex(crypto.getRandomValues(new Uint8Array(8))); SEC.pin = await pinHash(SEC.salt, pin); SEC.enabled = true; saveSec(); c.close(); toast('PIN-код сохранён'); done && done(true);
    },
  });
}
function secDisable() { SEC = { timeout: SEC.timeout, nonce: SEC.nonce }; saveSec(); }

// ----- сброс PIN кодом от владельца -----
const pinReq = () => { if (!SEC.nonce) { SEC.nonce = [...crypto.getRandomValues(new Uint8Array(4))].map(x => LABC[x & 31]).join(''); saveSec(); } return LIC.dev.slice(0, 4) + '-' + LIC.dev.slice(4) + '-' + SEC.nonce; };
async function checkPinReset(code) {
  const m = String(code || '').replace(/\s/g, '').match(/^R-([A-Za-z0-9_-]{80,90})$/i); if (!m) return false;
  try { const k = await crypto.subtle.importKey('jwk', PUBK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, b64u(m[1]), new TextEncoder().encode('PTLK-PIN1|' + LIC.dev + '|' + SEC.nonce)); } catch (e) { return false; }
}
function pinResetSheet() {
  const req = pinReq();
  sheet(`<h3>Сброс PIN-кода</h3><p class="sm" style="margin:0">Отправьте этот код владельцу приложения. Он пришлёт ответный код. Проекты при сбросе не удаляются.</p>
  <span class="b">Код запроса</span><div class="devc">${req}</div><button class="btn t" data-s="copy">${I.copy}Скопировать</button>
  <span class="b">Ответный код</span><textarea class="in" id="pinAns" rows="3" placeholder="R-…" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
  <button class="btn p" data-s="go">Сбросить PIN</button><div class="sm" id="pinErr" style="min-height:1.3em;color:var(--red)"></div><button class="btn o" data-s="x">Назад</button>`,
    async (k, close) => {
      if (k === 'x') return close();
      if (k === 'copy') { try { await navigator.clipboard.writeText(req); toast('Код скопирован'); } catch (_) { toast('Код: ' + req); } return; }
      if (k === 'go') {
        const ok = await checkPinReset(document.getElementById('pinAns').value);
        if (!ok) { document.getElementById('pinErr').textContent = 'Код не подходит. Проверьте и попробуйте ещё раз.'; return; }
        delete SEC.nonce; secWrong = 0; secBlocked = 0; saveSec(); close(); document.querySelector('.pinlock')?.remove();
        setPinFlow(ok2 => { if (!ok2) secLock(); });
      }
    });
  const m = document.querySelector('.mask'); if (m) m.style.zIndex = 60;
}

// ----- настройки -----
function secSettingsHtml() {
  if (!SEC.enabled) return `<div class="card col" style="gap:8px"><span class="b">Пароль на вход</span><span class="sm">PIN-код из 4 цифр при открытии приложения. Выключен.</span><button class="btn t" data-a="secOn">Включить PIN-код</button></div>`;
  return `<div class="card col" style="gap:8px"><span class="b">Пароль на вход</span><span class="sm">PIN-код включён.</span>
  <label class="fld">Спрашивать снова через<span class="selwrap"><select id="secTimeout">${SEC_TIMEOUTS.map(([v, t]) => `<option value="${v}" ${SEC.timeout === v ? 'selected' : ''}>${t}</option>`).join('')}</select></span></label>
  ${bioAvailable() ? `<label class="chk"><input type="checkbox" data-a="secBio" ${SEC.bio ? 'checked' : ''}>Входить по Face ID</label>` : ''}
  <button class="btn o" data-a="secChange">Сменить PIN-код</button><button class="btn r" data-a="secOff">Выключить пароль</button></div>`;
}
function secAction(a, el) {
  if (a === 'secOn') setPinFlow(ok => ok && render());
  else if (a === 'secChange') setPinFlow(() => render());
  else if (a === 'secOff') confirmS('Выключить пароль?', 'Приложение будет открываться без PIN-кода.', 'Да', () => { secDisable(); render(); });
  else if (a === 'secBio') { if (el.checked) bioEnable().then(ok => { if (!ok) { el.checked = false; } }); else { SEC.bio = false; saveSec(); } }
}
document.addEventListener('change', ev => { if (ev.target.id === 'secTimeout') { SEC.timeout = +ev.target.value; saveSec(); } });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { secHiddenAt = Date.now(); return; }
  if (SEC.enabled && secHiddenAt && SEC.timeout >= 0 && Date.now() - secHiddenAt >= SEC.timeout * 1000) secLock();
});
if (SEC.enabled) secLock();
