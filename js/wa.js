// Потолок — «Смета в WhatsApp»: короткая смета текстом (помещения, суммы, итог) на номер клиента.
const waMoney = v => nf0.format(Math.round(v)) + ' ' + (S.settings.currency || '₸');
/** Текст сметы: приветствие, помещения с площадью и суммой, итог, оплачено/остаток, мастер. */
function waText(e) {
  const prices = PX(e), st = S.settings, out = [], tot = Calc.total(e, prices);
  out.push(e.client ? tr('Здравствуйте') + ', ' + e.client + '!' : tr('Здравствуйте!'));
  out.push(tr('Стоимость натяжных потолков') + (e.address ? ' (' + e.address + ')' : '') + ':');
  for (const r of e.rooms) out.push(`• ${r.name} — ${num(R.area(r))} м² — ${waMoney(Calc.roomTotal(r, prices))}`);
  out.push(tr('Итого') + ': ' + waMoney(tot));
  const paid = (e.payments || []).reduce((a, p) => a + p.amount, 0);
  if (paid > 0) out.push(tr('Оплачено') + ': ' + waMoney(paid) + ', ' + tr('остаток') + ': ' + waMoney(Math.max(0, tot - paid)));
  const who = [st.company, st.companyPhone ? phoneTxt(st.companyPhone) : ''].filter(Boolean).join(', ');
  if (who) out.push('', who);
  return out.join('\n');
}
/** Номер клиента для wa.me: 7XXXXXXXXXX (Казахстан); иначе пусто — WhatsApp сам предложит выбрать чат. */
function waPhone(e) {
  const raw = String(e.phone || ''), d = phoneDigits(raw, raw.trim().startsWith('+7'));
  if (d.length === 10) return '7' + d;
  const all = raw.replace(/\D/g, ''); return all.length >= 10 && raw.trim().startsWith('+') ? all : '';
}
function waSend(e) {
  const a = document.createElement('a'); a.href = 'https://wa.me/' + waPhone(e) + '?text=' + encodeURIComponent(waText(e)); a.target = '_blank'; a.rel = 'noopener'; a.click();
}
