/* =====================================================================
   Payment-receipt verification — shared by the app (browser) and the
   server (Node). Builds the prompt Claude reads the receipt image with,
   normalises what it returns, and compares it with what the marketer
   entered. Works as a plain <script> (window.ReceiptCore) and as a
   CommonJS module (require('./receipt-core')).
   ===================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ReceiptCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BANK_NAMES = {
    bok: 'Bank of Khartoum / Bankak (بنك الخرطوم / بنكك)',
    faisal: 'Faisal Islamic Bank (بنك فيصل الإسلامي / فوري)',
    omdurman: 'Omdurman National Bank (بنك أم درمان الوطني)',
    khartoumIslamic: 'Sudanese Islamic Bank (البنك الإسلامي السوداني)',
    blueNile: 'Blue Nile Mashreq Bank (بنك النيل الأزرق المشرق)',
    baraka: 'Al Baraka Bank Sudan (بنك البركة)',
    tadamon: 'Tadamon Islamic Bank (بنك التضامن الإسلامي)',
    sfb: 'Sudanese French Bank (البنك السوداني الفرنسي)',
    shamal: 'Al Shamal Islamic Bank (بنك الشمال الإسلامي)',
    saudiSudanese: 'Saudi Sudanese Bank (البنك السعودي السوداني)',
    animal: 'Animal Resources Bank (بنك الثروة الحيوانية)',
    farmers: 'Farmers Commercial Bank (بنك المزارع التجاري)',
    workers: 'Workers National Bank (بنك العمال الوطني)',
    savings: 'Savings and Social Development Bank (بنك الادخار)',
    agric: 'Agricultural Bank of Sudan (البنك الزراعي)',
    alnile: 'Al Nile Bank (بنك النيل)',
    mashreq: 'Mashreq Bank (بنك المشرق)'
  };

  const SYSTEM = 'You read photos and screenshots of Sudanese bank transfer receipts (mobile banking apps such as Bankak, Fawry, O-Cash, and printed or on-screen bank notices). ' +
    'You report only what is actually visible in the image. You never guess or complete a value that is cut off, blurred or missing: use null for it. ' +
    'Reply with a single JSON object and nothing else.';

  const INSTRUCTION = 'Read this payment receipt and return a JSON object with exactly these keys:\n' +
    '- "is_receipt": true only if the image is a bank/mobile-money transfer receipt or confirmation; false for anything else.\n' +
    '- "bank_key": the issuing bank as one of these keys, or "other" if it is a bank not listed, or null if it cannot be told: ' +
    Object.keys(BANK_NAMES).map(k => `"${k}" = ${BANK_NAMES[k]}`).join('; ') + '.\n' +
    '- "bank_name": the bank name exactly as printed, or null.\n' +
    '- "transaction_ref": the transaction / operation / reference number (رقم العملية، رقم المعاملة، الرقم المرجعي) exactly as printed, digits and letters only, or null. If several numbers appear, use the one labelled as the transaction or operation number, not an account number.\n' +
    '- "amount": the transferred amount as a plain number with Western digits and no thousands separators (e.g. 15000.5), or null.\n' +
    '- "currency": e.g. "SDG", or null.\n' +
    '- "date": the transfer date and time in ISO 8601 (YYYY-MM-DDTHH:MM), or just YYYY-MM-DD if no time is shown, or null.\n' +
    '- "sender_name", "sender_account", "recipient_name", "recipient_account": as printed (masked digits kept as *), or null.\n' +
    '- "status": "success", "failed", "pending" or null, as stated on the receipt.\n' +
    '- "edited_signs": true if the image shows visible signs of editing (mismatched fonts, overlapping or misaligned digits, pasted areas), else false.\n' +
    '- "notes": one short sentence on anything unclear, or "".\n' +
    'Convert Arabic-Indic digits (٠١٢٣٤٥٦٧٨٩) to Western digits.';

  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩', FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const westDigits = s => String(s ?? '').replace(/[٠-٩۰-۹]/g, ch => String(AR_DIGITS.indexOf(ch) >= 0 ? AR_DIGITS.indexOf(ch) : FA_DIGITS.indexOf(ch)));
  const normRef = r => westDigits(r).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const num = v => { if (v == null || v === '') return null; const n = +westDigits(v).replace(/[^\d.\-]/g, ''); return isFinite(n) ? n : null; };
  const strOrNull = (v, max = 120) => (v == null || v === '' ? null : String(v).slice(0, max));

  /* Pulls the JSON object out of the model's text and normalises it */
  function parse(text) {
    const s = String(text || '');
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('receiptUnreadable');
    let j;
    try { j = JSON.parse(s.slice(a, b + 1)); } catch { throw new Error('receiptUnreadable'); }
    const bank = j.bank_key && (BANK_NAMES[j.bank_key] || j.bank_key === 'other') ? j.bank_key : null;
    let date = null;
    if (j.date) { const d = new Date(westDigits(j.date)); if (isFinite(+d)) date = westDigits(j.date).slice(0, 16); }
    return {
      is_receipt: j.is_receipt === true,
      bank_key: bank, bank_name: strOrNull(j.bank_name),
      transaction_ref: j.transaction_ref ? normRef(j.transaction_ref).slice(0, 40) || null : null,
      amount: num(j.amount), currency: strOrNull(j.currency, 10), date,
      sender_name: strOrNull(j.sender_name), sender_account: strOrNull(j.sender_account, 40),
      recipient_name: strOrNull(j.recipient_name), recipient_account: strOrNull(j.recipient_account, 40),
      status: ['success', 'failed', 'pending'].includes(j.status) ? j.status : null,
      edited_signs: j.edited_signs === true, notes: strOrNull(j.notes, 300) || ''
    };
  }

  /* Same transaction number at the same bank (an unknown bank on either side counts as the same) */
  const sameBank = (a, b) => !a || !b || a === b;

  /**
   * Compares the extraction with the entered sale.
   * d: { transferRef, payBank, amount, transferAt }
   * opts: { accounts: 'company receiving accounts, comma separated', refTaken(ref, bank) }
   * Returns { status: 'match' | 'mismatch' | 'invalid', checks: [{ k, ok, got }] }
   *   invalid  = not a receipt / failed transfer / transaction number already used: never accepted
   *   mismatch = readable receipt whose values differ from the entered data: manual review only
   */
  function compare(ex, d, opts = {}) {
    const checks = [];
    const add = (k, ok, got = '', hard = false) => checks.push({ k, ok: !!ok, got: got == null ? '' : String(got), hard });
    add('r_isReceipt', ex.is_receipt && ex.status !== 'failed', ex.status === 'failed' ? 'failed' : '', true);
    if (!ex.is_receipt) return { status: 'invalid', checks };
    const ref = normRef(d.transferRef);
    add('r_ref', !!ex.transaction_ref && ex.transaction_ref === ref, ex.transaction_ref || '—');
    if (ex.transaction_ref && opts.refTaken) add('r_refDup', !opts.refTaken(ex.transaction_ref, ex.bank_key || d.payBank), ex.transaction_ref, true);
    if (ex.bank_key && ex.bank_key !== 'other' && d.payBank && d.payBank !== 'other') add('r_bank', ex.bank_key === d.payBank, ex.bank_key);
    else add('r_bank', !!ex.bank_key || !!ex.bank_name, ex.bank_key || ex.bank_name || '—');
    const amt = +d.amount || 0;
    add('r_amount', ex.amount != null && Math.abs(ex.amount - amt) < 0.01 + amt * 0.0001, ex.amount == null ? '—' : ex.amount);
    if (ex.date && d.transferAt) {
      const gap = Math.abs(+new Date(ex.date.length > 10 ? ex.date : ex.date + 'T12:00') - +new Date(d.transferAt));
      add('r_date', gap <= (ex.date.length > 10 ? 3 : 36) * 3600e3, ex.date);
    } else add('r_date', false, ex.date || '—');
    const accts = String(opts.accounts || '').split(/[,\n،]/).map(normRef).filter(x => x.length >= 4);
    if (accts.length) {
      const got = normRef(ex.recipient_account || '').replace(/[^0-9]/g, '');
      add('r_to', !!got && accts.some(a => { const tail = a.replace(/[^0-9]/g, '').slice(-4); return tail && (got.endsWith(tail) || a.endsWith(got)); }), ex.recipient_account || '—');
    }
    if (ex.edited_signs) add('r_edited', false, ex.notes || '', false);
    const hardFail = checks.some(c => c.hard && !c.ok);
    return { status: hardFail ? 'invalid' : checks.every(c => c.ok) ? 'match' : 'mismatch', checks };
  }

  return { BANK_NAMES, SYSTEM, INSTRUCTION, parse, compare, normRef, sameBank, westDigits };
});
