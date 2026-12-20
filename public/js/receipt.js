'use strict';
/* =====================================================================
   Payment receipt: upload by the marketer, reading by Claude (on the
   server in shared mode, with the device key in local mode), comparison
   with the entered sale, and the admin's review view.
   ===================================================================== */
Object.assign(I18N.ar, {
  receiptSec: 'إشعار الدفع', uploadReceipt: 'ارفع صورة إشعار الدفع', changeImage: 'تغيير الصورة',
  receiptHint: 'لقطة شاشة أو صورة واضحة لإشعار التحويل من تطبيق البنك (بنكك، فوري…). يقرأ النظام منها رقم العملية والبنك والمبلغ والتاريخ ويطابقها مع ما أدخلته.',
  receiptReading: 'جارٍ قراءة الإشعار…', receiptRead: 'تمت قراءة الإشعار بالذكاء الاصطناعي',
  receiptUnverified: 'تم رفع الإشعار. القراءة الآلية غير مفعّلة، لذا سيراجعه المدير يدوياً.',
  receiptAiFailed: 'تعذّرت القراءة الآلية ({k}). سيراجع المدير الإشعار يدوياً.',
  c_receipt: 'إشعار دفع صالح مرفوع', c_receiptWhy: 'ارفع صورة إشعار التحويل',
  c_receiptInvalid: 'الصورة ليست إشعار تحويل ناجح، أو رقم العملية فيها مستخدم سابقاً في نفس البنك',
  c_receiptMatch: 'بيانات الإشعار تطابق ما أدخلته', c_receiptMatchWhy: 'صحّح البيانات لتطابق الإشعار، أو أرسل الطلب للمراجعة اليدوية',
  r_isReceipt: 'إشعار تحويل ناجح', r_ref: 'رقم العملية', r_refDup: 'رقم العملية في الإشعار غير مكرر في نفس البنك', r_bank: 'البنك',
  r_amount: 'المبلغ', r_date: 'تاريخ التحويل', r_to: 'التحويل لأحد حسابات الشركة', r_edited: 'لا آثار تعديل ظاهرة على الصورة',
  inReceipt: 'في الإشعار', useReceiptValues: 'املأ الحقول من الإشعار', manualReview: 'أرسل الطلب للمراجعة اليدوية رغم عدم التطابق',
  receiptDup: 'صورة الإشعار هذه مستخدمة سابقاً في الطلب #{order}', receiptBadImage: 'الملف ليس صورة صالحة (JPG أو PNG أو WebP)',
  rc_match: 'الإشعار مطابق', rc_mismatch: 'الإشعار غير مطابق', rc_unverified: 'الإشعار غير مقروء آلياً', rc_invalid: 'الإشعار غير صالح', rc_none: 'بدون إشعار',
  rereadReceipt: 'أعد قراءة الإشعار', receiptAiOff: 'القراءة الآلية غير مفعّلة على الخادم (أضف ANTHROPIC_API_KEY)', receiptAiFailedShort: 'تعذّرت قراءة الإشعار',
  receiptConfirm: 'الإشعار غير مطابق أو لم يُقرأ آلياً. هل تحققت من وصول التحويل في كشف الحساب وتريد الاعتماد؟',
  requireReceipt: 'إلزام المسوق برفع صورة إشعار الدفع', receiptAccounts: 'حسابات الشركة المستلمة',
  receiptAccountsHint: 'أرقام الحسابات التي يُحوَّل إليها، مفصولة بفاصلة. عند تعبئتها يتحقق النظام أن الإشعار محوّل لأحدها.',
  receiptLocalHint: 'لتفعيل القراءة الآلية للإشعارات على هذا الجهاز أضف مفتاح Anthropic API.',
  rx_sender: 'المرسل', rx_recipient: 'المستلم', rx_notes: 'ملاحظة القراءة', rr_receipt: 'إشعار الدفع غير صحيح أو معدّل',
  ai_notConfigured: 'غير مفعّلة', ai_unreadable: 'لم تُفهم الصورة', ai_refusal: 'اعتذر النموذج', ai_auth: 'مفتاح غير صالح', ai_rate: 'تجاوز حد الطلبات', ai_network: 'لا اتصال', ai_api: 'خطأ من الخدمة', ai_unknown: 'خطأ غير متوقع', ai_permission: 'لا صلاحية', ai_bad: 'طلب غير صالح'
});
Object.assign(I18N.en, {
  receiptSec: 'Payment receipt', uploadReceipt: 'Upload the payment receipt image', changeImage: 'Change image',
  receiptHint: 'A clear screenshot or photo of the transfer notice from the bank app (Bankak, Fawry…). The system reads the transaction number, bank, amount and date from it and matches them with what you entered.',
  receiptReading: 'Reading the receipt…', receiptRead: 'Receipt read by AI',
  receiptUnverified: 'Receipt uploaded. Automatic reading is off, so the admin will check it manually.',
  receiptAiFailed: 'Automatic reading failed ({k}). The admin will check the receipt manually.',
  c_receipt: 'A valid payment receipt is uploaded', c_receiptWhy: 'Upload the transfer receipt image',
  c_receiptInvalid: 'The image is not a successful transfer receipt, or its transaction number is already used at the same bank',
  c_receiptMatch: 'Receipt details match what you entered', c_receiptMatchWhy: 'Correct the details to match the receipt, or send the order for manual review',
  r_isReceipt: 'Successful transfer receipt', r_ref: 'Transaction number', r_refDup: 'Receipt transaction number not used before at this bank', r_bank: 'Bank',
  r_amount: 'Amount', r_date: 'Transfer date', r_to: 'Paid to a company account', r_edited: 'No visible signs of editing',
  inReceipt: 'On receipt', useReceiptValues: 'Fill fields from the receipt', manualReview: 'Send for manual review despite the mismatch',
  receiptDup: 'This receipt image was already used for order #{order}', receiptBadImage: 'The file is not a valid image (JPG, PNG or WebP)',
  rc_match: 'Receipt matches', rc_mismatch: 'Receipt mismatch', rc_unverified: 'Receipt not machine-read', rc_invalid: 'Receipt invalid', rc_none: 'No receipt',
  rereadReceipt: 'Read receipt again', receiptAiOff: 'Automatic reading is off on the server (set ANTHROPIC_API_KEY)', receiptAiFailedShort: 'Could not read the receipt',
  receiptConfirm: 'The receipt does not match or was not machine-read. Have you confirmed the transfer on the statement and want to approve?',
  requireReceipt: 'Require marketers to upload the payment receipt', receiptAccounts: 'Company receiving accounts',
  receiptAccountsHint: 'Account numbers buyers transfer to, comma separated. When set, the system checks the receipt was paid to one of them.',
  receiptLocalHint: 'Add an Anthropic API key to read receipts automatically on this device.',
  rx_sender: 'Sender', rx_recipient: 'Recipient', rx_notes: 'Reading note', rr_receipt: 'Payment receipt is wrong or edited',
  ai_notConfigured: 'not enabled', ai_unreadable: 'image not understood', ai_refusal: 'model declined', ai_auth: 'invalid key', ai_rate: 'rate limited', ai_network: 'no connection', ai_api: 'service error', ai_unknown: 'unexpected error', ai_permission: 'no access', ai_bad: 'bad request'
});

/* ---------- Image helpers ---------- */
function compressImage(file, max = 1600, q = 0.85) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(Object.assign(new Error('receiptBadImage'), { code: 'receiptBadImage' }));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(Object.assign(new Error('receiptBadImage'), { code: 'receiptBadImage' })); };
    img.src = url;
  });
}
async function sha256Hex(dataUrl) {
  const bin = atob(dataUrl.split(',')[1]), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  const h = await crypto.subtle.digest('SHA-256', b);
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/* Local mode: Claude reads the image with this device's API key */
async function readReceiptLocal(dataUrl) {
  if (!window.ClaudeAI || !aiKey()) return { extracted: null, aiError: 'notConfigured' };
  try {
    const res = await ClaudeAI.run({
      apiKey: aiKey(), system: ReceiptCore.SYSTEM, onText: () => {},
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: dataUrl.split(',')[1] } },
        { type: 'text', text: ReceiptCore.INSTRUCTION }
      ] }]
    });
    if (res.stopReason === 'refusal') return { extracted: null, aiError: 'refusal' };
    return { extracted: ReceiptCore.parse(res.content.filter(b => b.type === 'text').map(b => b.text).join('')), aiError: '' };
  } catch (e) {
    return { extracted: null, aiError: e.message === 'receiptUnreadable' ? 'unreadable' : ClaudeAI.errorKind(e) };
  }
}

/* Upload + read; rc is the form's receipt state, changed in place */
async function loadReceipt(file, rc, onChange) {
  const ticket = (rc.ticket || 0) + 1;
  Object.assign(rc, { ticket, state: 'reading', error: '', extracted: null, aiError: '', receiptId: '' });
  onChange();
  const stale = () => rc.ticket !== ticket;
  try {
    rc.dataUrl = await compressImage(file);
    if (stale()) return; onChange();
    rc.hash = await sha256Hex(rc.dataUrl);
    if (Remote.on) {
      let j = null;
      rc.queued = false;
      if (Offline.active) rc.queued = true;
      else try { j = await Remote.call('POST', '/api/receipts', { image: rc.dataUrl }, { timeout: 180000 }); }
      catch (e) { if (e.code === 'offline' && Outbox.ready()) rc.queued = true; else throw e; }
      if (stale()) return;
      if (rc.queued) {
        if (Outbox.items.some(x => x.hash === rc.hash)) throw Object.assign(new Error('outboxDupImage'), { code: 'outboxDupImage' });
      } else Object.assign(rc, { receiptId: j.receiptId, extracted: j.extracted, aiError: j.aiError || '' });
    } else {
      const used = S.data.orders.find(o => o.receiptHash === rc.hash);
      if (used) throw Object.assign(new Error('receiptDup'), { code: 'receiptDup', data: { order: used.number } });
      const r = await readReceiptLocal(rc.dataUrl);
      if (stale()) return;
      Object.assign(rc, r);
    }
    rc.state = 'ready';
  } catch (e) {
    if (stale()) return;
    Object.assign(rc, { state: 'error', error: e.code ? errText(e) : t('receiptBadImage') });
  }
  onChange();
}

const rcGot = (k, v) => {
  if (v === '' || v == null || v === '—') return '—';
  if (k === 'r_bank') return I18N.en['bk_' + v] ? t('bk_' + v) : esc(v);
  if (k === 'r_amount') return fmtMoney(+v);
  if (k === 'r_date') return v.length > 10 ? fmtDateTime(v) : fmtDate(v + 'T12:00');
  if (k === 'r_isReceipt') return v === 'failed' ? '✗' : '';
  return esc(v);
};
const rcChecksHTML = checks => (checks || []).map(x => `<div class="chk ${x.ok ? 'ok' : 'bad'}">${ic(x.ok ? 'check' : 'x', '', true)}<div><b>${t(x.k)}</b>${x.got && rcGot(x.k, x.got) ? `<small>${t('inReceipt')}: ${/^r_(ref|refDup|to)$/.test(x.k) ? `<span class="ltr-inline">${rcGot(x.k, x.got)}</span>` : rcGot(x.k, x.got)}</small>` : ''}</div></div>`).join('');

/* The receipt panel inside the marketer's sale form */
function receiptPanelHTML(rc) {
  const up = `<label for="rcFile" class="btn ${rc.state === 'none' ? 'primary' : 'ghost'} block" style="cursor:pointer">${ic(rc.state === 'none' ? 'upload' : 'image')}${rc.state === 'none' ? t('uploadReceipt') : t('changeImage')}</label>`;
  if (rc.state === 'none') return `<div class="hint" style="margin:0 0 8px">${t('receiptHint')}</div>${up}${!Remote.on && !aiKey() ? `<div class="hint">${ic('info')} ${t('receiptLocalHint')}</div>` : ''}`;
  const thumb = rc.dataUrl ? `<img class="rc-thumb" src="${rc.dataUrl}" alt="">` : '';
  let status = '';
  if (rc.state === 'reading') status = `<div class="rc-status"><span class="spin"></span>${t('receiptReading')}</div>`;
  else if (rc.state === 'error') status = `<div class="rc-status bad">${ic('x')} ${esc(rc.error)}</div>`;
  else if (rc.extracted && !rc.extracted.is_receipt) status = `<div class="rc-status bad">${ic('x')} ${t('c_receiptInvalid')}</div>${rc.extracted.notes ? `<div class="small muted">${esc(rc.extracted.notes)}</div>` : ''}`;
  else if (rc.extracted) status = `<div class="rc-status ok">${ic('sparkles')} ${t('receiptRead')}</div><button type="button" class="btn ghost sm" id="rcFill">${ic('magic')}${t('useReceiptValues')}</button>`;
  else if (rc.queued) status = `<div class="rc-status warn">${ic('clock')} ${t('receiptQueued')}</div>`;
  else status = `<div class="rc-status warn">${ic('info')} ${rc.aiError && rc.aiError !== 'notConfigured' ? t('receiptAiFailed', { k: t('ai_' + rc.aiError) }) : t('receiptUnverified')}</div>`;
  return `<div class="rc-box">${thumb}<div class="rc-side">${status}</div></div>
    <div class="checks" id="rcChecks"></div>
    <label class="check" id="rcManual" style="justify-content:space-between;display:none;margin-top:8px"><span>${t('manualReview')}</span><span class="switch"><input type="checkbox" name="manualReview"><span></span></span></label>
    ${rc.state === 'reading' ? '' : up}`;
}

/* ---------- Admin / marketer view of a stored receipt ---------- */
function receiptEval(o) {
  if (!o.receiptData) return { status: o.receiptId || o.receiptImage ? (o.receiptCheck === 'invalid' ? 'invalid' : 'unverified') : 'none', checks: o.receiptChecks || [] };
  return ReceiptCore.compare(o.receiptData, { transferRef: o.transferRef, payBank: o.payBank, amount: o.total, transferAt: o.transferAt || o.createdAt },
    { accounts: [S.meta.receiptAccounts, (S.meta.shopPay || {}).account].filter(Boolean).join(','), refTaken: (r, b) => refUsed(r, b, o.id) });
}
const rcChip = st => `<span class="chip ${st === 'match' ? 'ok' : st === 'unverified' || st === 'none' ? 'warn' : 'bad'}">${ic(st === 'match' ? 'check' : st === 'unverified' || st === 'none' ? 'info' : 'warn', '', true)}${t('rc_' + st)}</span>`;
function receiptBlock(o) {
  if (!o.receiptId && !o.receiptImage) return (o.source === 'marketer' || o.source === 'shop') && isAdmin() ? `<div class="hint">${ic('info')} ${t('rc_none')}</div>` : '';
  const ev = receiptEval(o), x = o.receiptData;
  setTimeout(() => hydrateReceiptImg(o), 0);
  return `<div class="form-sec">${ic('scan', '', true)}${t('receiptSec')} <span style="margin-inline-start:auto">${rcChip(ev.status)}</span></div>
    <div class="rc-box"><img class="rc-thumb" id="rcImg-${o.id}" alt="" data-act="viewReceipt" data-id="${o.id}">
      <div class="rc-side small">
        ${x ? `${x.sender_name ? `<div><span class="muted">${t('rx_sender')}:</span> ${esc(x.sender_name)}${x.sender_account ? ` <span class="ltr-inline muted">${esc(x.sender_account)}</span>` : ''}</div>` : ''}
          ${x.recipient_name || x.recipient_account ? `<div><span class="muted">${t('rx_recipient')}:</span> ${esc(x.recipient_name || '')} <span class="ltr-inline muted">${esc(x.recipient_account || '')}</span></div>` : ''}
          ${x.notes ? `<div><span class="muted">${t('rx_notes')}:</span> ${esc(x.notes)}</div>` : ''}`
        : `<div class="muted">${o.receiptAiError && o.receiptAiError !== 'notConfigured' ? t('receiptAiFailed', { k: t('ai_' + o.receiptAiError) }) : t('receiptUnverified')}</div>`}
        ${isAdmin() ? `<button class="btn ghost sm" data-act="rereadReceipt" data-id="${o.id}">${ic('refresh')}${t('rereadReceipt')}</button>` : ''}
      </div></div>
    ${ev.checks.length ? `<div class="checks">${rcChecksHTML(ev.checks)}</div>` : ''}`;
}
const _rcUrls = new Map();
async function hydrateReceiptImg(o) {
  const el = document.getElementById('rcImg-' + o.id); if (!el) return;
  try {
    let src = o.receiptImage || _rcUrls.get(o.receiptId);
    if (!src && Remote.on && o.receiptId) { src = await Remote.blobUrl('/api/receipts/' + encodeURIComponent(o.receiptId) + '/image'); _rcUrls.set(o.receiptId, src); }
    if (src) el.src = src;
  } catch (e) { el.replaceWith(Object.assign(document.createElement('div'), { className: 'muted small', textContent: errText(e) })); }
}
ACTIONS.viewReceipt = id => {
  const o = byId('orders', id); if (!o) return;
  const src = o.receiptImage || _rcUrls.get(o.receiptId); if (!src) return;
  openSheet({ title: t('receiptSec') + ' #' + o.number, body: `<img src="${src}" alt="" style="width:100%;border-radius:12px;display:block">` });
};
ACTIONS.rereadReceipt = async id => {
  if (!isAdmin()) return;
  const o = byId('orders', id); if (!o) return;
  toast(t('receiptReading'), 'sparkles');
  try {
    if (Remote.on) {
      if (Remote.info && Remote.info.receiptAI === false) { toast(t('receiptAiOff'), 'info'); return; }
      const j = await Remote.call('POST', '/api/receipts/' + encodeURIComponent(o.receiptId) + '/read', {}, { timeout: 180000 });
      if (j.order) Object.assign(o, j.order);
    } else {
      if (!aiKey()) { toast(t('receiptLocalHint'), 'info'); return; }
      const r = await readReceiptLocal(o.receiptImage);
      if (!r.extracted) { toast(t('receiptAiFailedShort') + ' (' + t('ai_' + r.aiError) + ')', 'x'); return; }
      const ev = ReceiptCore.compare(r.extracted, { transferRef: o.transferRef, payBank: o.payBank, amount: o.total, transferAt: o.transferAt || o.createdAt }, { accounts: S.meta.receiptAccounts, refTaken: (rf, b) => refUsed(rf, b, o.id) });
      Object.assign(o, { receiptData: r.extracted, receiptCheck: ev.status, receiptChecks: ev.checks, receiptAiError: '' });
      await save('orders', o);
    }
    closeAllSheets(); toast(t('saved')); render();
    setTimeout(() => ACTIONS.orderSheet && ACTIONS.orderSheet(o.id), 250);
  } catch (e) { toast(e.code === 'receiptAiFailed' ? t('receiptAiFailedShort') + ' (' + t('ai_' + (e.data && e.data.kind || 'unknown')) + ')' : errText(e), 'x'); }
};
