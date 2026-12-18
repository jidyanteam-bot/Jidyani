'use strict';
/* =====================================================================
   Offline sign-in for the Marketer Pro app.
   After each online sign-in the marketer's own data (exactly what the
   server sent to this account) is kept on the phone, encrypted with
   AES-GCM under a key derived from their password (PBKDF2). Without the
   password the copy cannot be read, and a wrong password simply fails to
   decrypt it. Offline the app is read-only; it keeps trying the server
   and switches back to a live session as soon as it is reachable.
   ===================================================================== */
Object.assign(I18N.ar, {
  offlineLogin: 'الدخول بدون إنترنت', offlineLoginSet: 'الدخول بدون إنترنت على هذا الجهاز',
  offlineLoginHint: 'تُحفظ نسخة مشفرة من بياناتك على هذا الهاتف، ولا تُفتح إلا بكلمة مرورك. تبقى صالحة {d} يوماً من آخر اتصال. بدون إنترنت تستطيع عرض أكوادك وطلباتك وأرباحك، وتسجيل مبيعات تُرسل عند عودة الاتصال.',
  offlineAvail: 'لا يوجد اتصال بالخادم. يمكنك الدخول بآخر بيانات محفوظة على هذا الجهاز.',
  offlineSince: 'بدون اتصال · آخر تحديث {time}', offlineIn: 'دخلت بدون اتصال. ستتحدث البيانات تلقائياً عند عودة الاتصال.',
  offlineMode: 'هذه العملية تحتاج اتصالاً بخادم الشركة', backOnline: 'عاد الاتصال وتم تحديث بياناتك',
  noOfflineData: 'لا توجد بيانات محفوظة لهذا الحساب على هذا الجهاز. سجّل الدخول مرة واحدة مع اتصال بالإنترنت.',
  offlineExpired: 'انتهت صلاحية البيانات المحفوظة (أكثر من {d} يوماً بلا اتصال). سجّل الدخول مع اتصال بالإنترنت.',
  offlinePwChanged: 'تغيّرت كلمة مرورك على الخادم. سجّل الدخول بكلمة المرور الجديدة.', offlineRemoved: 'حُذفت البيانات المحفوظة من هذا الجهاز',
  offlineSaved: 'سيُحفظ نسخة عند الدخول القادم مع اتصال'
});
Object.assign(I18N.en, {
  offlineLogin: 'Sign in offline', offlineLoginSet: 'Offline sign-in on this device',
  offlineLoginHint: 'An encrypted copy of your data is kept on this phone and opens only with your password. It stays valid for {d} days after the last connection. Offline you can view your codes, orders and earnings, and record sales that are sent when the connection is back.',
  offlineAvail: 'The server cannot be reached. You can sign in with the last data saved on this device.',
  offlineSince: 'Offline · last updated {time}', offlineIn: 'Signed in offline. Your data will update automatically when the connection is back.',
  offlineMode: 'This needs a connection to the company server', backOnline: 'Back online, your data is up to date',
  noOfflineData: 'No saved data for this account on this device. Sign in once with an internet connection.',
  offlineExpired: 'The saved data has expired (more than {d} days without a connection). Sign in with an internet connection.',
  offlinePwChanged: 'Your password was changed on the server. Sign in with the new password.', offlineRemoved: 'Saved data was removed from this device',
  offlineSaved: 'A copy will be saved at your next online sign-in'
});

const Offline = {
  MAX_DAYS: 30, ITER: 150000,
  key: null, salt: null, username: '', pw: null, active: false, at: 0, timer: null, saveT: null, trying: false,

  enabled() { return IS_MARKETER_APP && Remote.on && S.prefs.offlineLogin !== false; },
  slot() { return 'mp_off_' + Remote.host(); },
  store() { try { return JSON.parse(localStorage.getItem(this.slot()) || '{}') || {}; } catch (e) { return {}; } },
  fresh(rec) { return rec && Date.now() - rec.at < this.MAX_DAYS * 864e5; },
  accounts() { if (!this.enabled()) return []; return Object.entries(this.store()).filter(([, v]) => this.fresh(v)).map(([u, v]) => ({ username: u, name: v.name, company: v.company })); },
  has(username) { return this.enabled() && !!this.store()[username]; },

  async derive(pw, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: this.ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },

  /* after a successful online sign-in */
  saltFor(username) {
    const k = 'mp_salt_' + Remote.host() + '_' + username;
    let s = localStorage.getItem(k);
    if (!s) { s = b64(crypto.getRandomValues(new Uint8Array(16))); localStorage.setItem(k, s); }
    return unb64(s);
  },
  async remember(username, pw) {
    if (!IS_MARKETER_APP || !Remote.on || !crypto.subtle) return;
    this.username = username;
    this.salt = this.saltFor(username);
    this.key = await this.derive(pw, this.salt);
    this.schedule(300);
  },
  schedule(ms = 2000) { clearTimeout(this.saveT); this.saveT = setTimeout(() => this.save().catch(() => { }), ms); },
  async save() {
    if (!this.key || this.active || !S.user || S.user.role === 'admin' || !Remote.token || !this.enabled()) return;
    const payload = JSON.stringify({ v: 1, userId: S.user.id, data: S.data, meta: S.meta, peers: S.peers || null, info: Remote.info, rev: Remote.rev });
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(payload)));
    const st = this.store();
    st[this.username] = { salt: b64(this.salt), iv: b64(iv), ct: b64(ct), name: S.user.name, company: S.meta.company || '', at: Date.now() };
    try { localStorage.setItem(this.slot(), JSON.stringify(st)); } catch (e) { /* storage full: keep the previous copy */ }
  },
  forget(username) { const st = this.store(); delete st[username]; localStorage.setItem(this.slot(), JSON.stringify(st)); },

  async open(username, pw) {
    const rec = this.store()[username];
    if (!rec) throw Object.assign(new Error('noOfflineData'), { code: 'noOfflineData' });
    if (!this.fresh(rec)) throw Object.assign(new Error('offlineExpired'), { code: 'offlineExpired', data: { d: this.MAX_DAYS } });
    const salt = unb64(rec.salt), key = await this.derive(pw, salt);
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, key, unb64(rec.ct)); }
    catch (e) { throw Object.assign(new Error('badLogin'), { code: 'badLogin' }); }
    return { p: JSON.parse(new TextDecoder().decode(plain)), rec, key, salt };
  },

  /* sign in from the saved copy */
  async login(username, pw) {
    const { p, rec, key, salt } = await this.open(username, pw);
    const u = (p.data.users || []).find(x => x.id === p.userId);
    if (!u) throw Object.assign(new Error('noOfflineData'), { code: 'noOfflineData' });
    if (u.status === 'suspended') throw Object.assign(new Error('accountSuspended'), { code: 'accountSuspended' });
    for (const s of Object.keys(S.data)) S.data[s] = p.data[s] || [];
    Object.assign(S.meta, p.meta || {});
    S.peers = p.peers;
    Remote.info = Object.assign({}, p.info || {}, { hasAdmin: true });
    Remote.token = ''; Remote.stopSync();
    Object.assign(this, { active: true, username, pw, key, salt, at: rec.at });
    this.banner();
    login(u);
    toast(t('offlineIn'), 'globe');
    this.startReconnect();
  },
  banner() {
    Remote.setOnline(false);
    document.body.dataset.off = t('offlineSince', { time: fmtDateTime(new Date(this.at).toISOString()) });
  },
  startReconnect() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tryReconnect(), 20000);
  },
  async tryReconnect() {
    if (!this.active || this.trying) return;
    this.trying = true;
    try {
      try { await Remote.refreshInfo(); } catch (e) { this.banner(); return; }
      const un = this.username, pw = this.pw;
      this.active = false; // lets the new session's sync calls through
      try {
        const u = await Remote.login(un, pw);
        this.pw = null; clearInterval(this.timer);
        S.user = u;
        await this.remember(un, pw);
        Feed.check();
        rerender(true);
        toast(t('backOnline'), 'check');
        Push.setup();
        Outbox.flush();
      } catch (e) {
        if (S.user && Remote.token === '') { this.active = true; this.banner(); }
        if (e.code === 'badLogin' || e.code === 'accountSuspended') {
          if (e.code === 'accountSuspended') this.forget(un);
          logout();
          toast(t(e.code === 'badLogin' ? 'offlinePwChanged' : 'accountSuspended'), 'lock');
        }
      }
    } finally { this.trying = false; }
  },
  end() { Outbox.items = []; clearInterval(this.timer); clearTimeout(this.saveT); Object.assign(this, { key: null, salt: null, pw: null, active: false, username: '' }); }
};

function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/* keep the saved copy current while signed in online */
{
  const apply = Remote.apply.bind(Remote);
  Remote.apply = j => { const changed = apply(j); if (Offline.key && !Offline.active && (changed || j.full)) Offline.schedule(); return changed; };
}

/* actions that need the server are refused up front while offline */
for (const a of ['myNewCode', 'editProfile', 'changePassword', 'viewReceipt', 'rereadReceipt']) {
  const fn = ACTIONS[a];
  if (fn) ACTIONS[a] = (...args) => Offline.active ? toast(t('offlineMode'), 'globe') : fn(...args);
}

function offlineSettingHTML() {
  if (!IS_MARKETER_APP || !Remote.on) return '';
  return `<div class="card" style="margin-top:10px"><label class="check" style="justify-content:space-between;margin:0"><span>${t('offlineLoginSet')}<br><span class="small muted">${t('offlineLoginHint', { d: Offline.MAX_DAYS })}</span></span><span class="switch"><input type="checkbox" id="offlineLogin" ${S.prefs.offlineLogin !== false ? 'checked' : ''}><span></span></span></label></div>`;
}
document.addEventListener('change', e => {
  if (e.target.id !== 'offlineLogin') return;
  S.prefs.offlineLogin = e.target.checked; savePrefs();
  if (!e.target.checked) { Offline.forget(S.user.username); clearTimeout(Offline.saveT); toast(t('offlineRemoved'), 'trash'); }
  else if (Offline.key) { Offline.username = S.user.username; Offline.schedule(100); toast(t('saved')); }
  else toast(t('offlineSaved'), 'info');
});
window.addEventListener('online', () => Offline.tryReconnect());
document.addEventListener('visibilitychange', () => { if (!document.hidden) Offline.tryReconnect(); });

/* =====================================================================
   Outbox: sales recorded without a connection.
   Each sale (form fields + receipt image) is kept encrypted in IndexedDB
   under the same password-derived key, and is sent when the server can be
   reached. The server then runs every check as usual (receipt reading,
   duplicate transaction number at the same bank, limits); a sale it does
   not accept stays in the list with the reason, so the marketer can send
   it for manual review or delete it.
   ===================================================================== */
Object.assign(I18N.ar, {
  outbox: 'بانتظار الإرسال', outboxQueued: 'حُفظ البيع على الهاتف، وسيُرسل تلقائياً عند عودة الاتصال',
  outboxSent: 'أُرسل {n} من المبيعات المحفوظة، وهي الآن بانتظار اعتماد الإدارة', outboxSendNow: 'أرسل الآن',
  ob_wait: 'بانتظار الاتصال', ob_sending: 'جارٍ الإرسال…', ob_failed: 'لم يقبلها الخادم', ob_locked: 'لا يمكن فتحها (تغيّرت كلمة المرور)',
  outboxManual: 'أرسل للمراجعة اليدوية', outboxDelConfirm: 'حذف هذا البيع المحفوظ نهائياً من الهاتف؟',
  outboxDupImage: 'صورة الإشعار هذه مستخدمة في بيع آخر بانتظار الإرسال', outboxDupRef: 'رقم العملية هذا مستخدم في بيع آخر بانتظار الإرسال في نفس البنك',
  receiptQueued: 'لا يوجد اتصال الآن. سيُرفع الإشعار ويُقرأ ويُطابَق عند الإرسال.', outboxHint: 'تُرسل تلقائياً عند عودة الاتصال، ثم يتحقق منها الخادم كالمعتاد.'
});
Object.assign(I18N.en, {
  outbox: 'Waiting to send', outboxQueued: 'Sale saved on the phone. It will be sent automatically when the connection is back',
  outboxSent: '{n} saved sale(s) sent, now waiting for approval', outboxSendNow: 'Send now',
  ob_wait: 'Waiting for connection', ob_sending: 'Sending…', ob_failed: 'Not accepted by the server', ob_locked: 'Cannot be opened (password changed)',
  outboxManual: 'Send for manual review', outboxDelConfirm: 'Delete this saved sale from the phone for good?',
  outboxDupImage: 'This receipt image is used in another sale waiting to be sent', outboxDupRef: 'This transaction number is used in another sale waiting to be sent at the same bank',
  receiptQueued: 'No connection right now. The receipt will be uploaded, read and matched when the sale is sent.', outboxHint: 'Sent automatically when the connection is back, then checked by the server as usual.'
});

const Outbox = {
  items: [], db: null, busy: false,
  owner() { return Remote.host() + '|' + (S.user ? S.user.username : ''); },
  ready() { return IS_MARKETER_APP && Remote.on && !!Offline.key && !!S.user && !!window.indexedDB; },
  idb() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('mp_outbox', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
      r.onsuccess = () => res(this.db = r.result); r.onerror = () => rej(r.error);
    });
  },
  async op(mode, fn) {
    const db = await this.idb();
    return new Promise((res, rej) => { const tx = db.transaction('items', mode), req = fn(tx.objectStore('items')); tx.oncomplete = () => res(req && req.result); tx.onerror = () => rej(tx.error); });
  },
  async persist(it) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = new TextEncoder().encode(JSON.stringify({ f: it.f, image: it.image, hash: it.hash }));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, Offline.key, plain));
    const rec = { id: it.id, owner: this.owner(), at: it.at, status: it.status === 'sending' ? 'wait' : it.status, err: it.err || null, manual: !!it.manual, iv: b64(iv), ct: b64(ct) };
    await this.op('readwrite', st => st.put(rec));
  },
  async load() {
    this.items = [];
    if (!this.ready()) return;
    const all = (await this.op('readonly', st => st.getAll())) || [];
    for (const r of all.filter(x => x.owner === this.owner())) {
      try {
        const p = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(r.iv) }, Offline.key, unb64(r.ct))));
        this.items.push({ ...p, id: r.id, at: r.at, status: r.status, err: r.err, manual: r.manual });
      } catch (e) { this.items.push({ id: r.id, at: r.at, locked: true, status: 'failed' }); }
    }
    this.items.sort((a, b) => a.at.localeCompare(b.at));
  },
  async add(f, transferAt, rc) {
    const ref = normRef(f.transferRef);
    const live = this.items.filter(x => !x.locked);
    if (live.some(x => normRef(x.f.transferRef) === ref && sameBank(x.f.payBank, f.payBank))) throw Object.assign(new Error('outboxDupRef'), { code: 'outboxDupRef' });
    if (rc && rc.hash && live.some(x => x.hash === rc.hash)) throw Object.assign(new Error('outboxDupImage'), { code: 'outboxDupImage' });
    const { manualReview, ...fields } = f;
    const it = { id: uid(), at: nowISO(), f: { ...fields, transferAt }, image: rc && rc.state === 'ready' ? rc.dataUrl : '', hash: rc && rc.hash || '', status: 'wait', manual: !!manualReview };
    await this.persist(it);
    this.items.push(it);
    return it;
  },
  async remove(id) { await this.op('readwrite', st => st.delete(id)); this.items = this.items.filter(x => x.id !== id); },
  canManual(it) { return it.status === 'failed' && it.err && it.err.code === 'conditionsNotMet' && it.err.data && (it.err.data.failed || []).join() === 'c_receiptMatch'; },

  async flush() {
    if (this.busy || !Remote.token || Offline.active || !this.items.some(x => x.status === 'wait')) return;
    this.busy = true;
    let sent = 0;
    try {
      for (const it of this.items.filter(x => x.status === 'wait')) {
        it.status = 'sending'; this.paint();
        try {
          let receiptId;
          // the server reuses this user's own not-yet-linked upload of the same image, so a retry does not read it twice
          if (it.image) receiptId = (await Remote.call('POST', '/api/receipts', { image: it.image }, { timeout: 180000 })).receiptId;
          const j = await Remote.call('POST', '/api/sales', { ...it.f, receiptId, manualReview: !!it.manual });
          if (!S.data.customers.some(x => x.id === j.customer.id)) S.data.customers.push(j.customer);
          if (!S.data.orders.some(x => x.id === j.order.id)) { S.data.orders.push(j.order); if (j.order.productId) stockSync(); }
          await this.remove(it.id);
          sent++;
        } catch (e) {
          if (e.code === 'offline' || e.code === 'offlineMode' || !e.status || e.status >= 500 || e.status === 429 || e.status === 401) { it.status = 'wait'; break; }
          it.status = 'failed';
          it.err = { code: e.code, data: e.data ? { failed: e.data.failed, order: e.data.order } : null };
          await this.persist(it);
        }
      }
    } finally { this.busy = false; }
    if (sent) { Feed.check(); toast(t('outboxSent', { n: sent }), 'check'); }
    this.paint();
  },
  paint() { if (S.user && !S.sheets.length) Remote.refreshView(); }
};

function outboxHTML() {
  if (!IS_MARKETER_APP || !Outbox.items.length) return '';
  const canSend = !!Remote.token && !Offline.active && !Outbox.busy;
  const row = it => {
    if (it.locked) return `<div class="item"><div class="avatar" style="background:var(--danger)">${ic('lock')}</div><div class="body"><div class="t">${t('ob_locked')}</div><div class="s">${fmtDateTime(it.at)}</div></div><button class="icon-btn" data-act="outboxDel" data-id="${it.id}" style="color:var(--danger)">${ic('trash')}</button></div>`;
    const st = it.status, color = st === 'failed' ? 'var(--danger)' : st === 'sending' ? 'var(--primary)' : 'var(--warn)';
    return `<div class="item" style="align-items:flex-start"><div class="avatar" style="background:${color}">${ic(st === 'failed' ? 'x' : st === 'sending' ? 'upload' : 'clock')}</div>
      <div class="body"><div class="t">${esc(it.f.buyerName)} · <span class="num">${fmtMoney(+it.f.amount)}</span></div>
        <div class="s">${esc(it.f.productId ? ((byId("products", it.f.productId) || {}).name || "—") + " × " + (it.f.qty || 1) : it.f.product)} · ${t('bk_' + it.f.payBank)} <span class="ltr-inline">${esc(normRef(it.f.transferRef))}</span></div>
        <div class="s">${fmtDateTime(it.at)} · <b style="color:${color}">${t('ob_' + st)}</b></div>
        ${st === 'failed' && it.err ? `<div class="small" style="color:var(--danger);margin-top:4px">${esc(errText(it.err))}</div>` : ''}
        ${Outbox.canManual(it) ? `<button class="btn sm ghost" style="margin-top:6px" data-act="outboxManual" data-id="${it.id}">${ic('send')}${t('outboxManual')}</button>` : ''}
      </div>${st !== 'sending' ? `<button class="icon-btn" data-act="outboxDel" data-id="${it.id}" style="color:var(--danger)">${ic('trash')}</button>` : ''}</div>`;
  };
  return `<div class="section-title" style="margin-top:4px"><span>${ic('clock', '', true)} ${t('outbox')} (${fmtNum(Outbox.items.length)})</span>${canSend && Outbox.items.some(x => x.status === 'wait') ? `<button data-act="outboxSend">${t('outboxSendNow')}</button>` : ''}</div>
    <div class="small muted" style="margin:0 2px 8px">${t('outboxHint')}</div>
    <div class="list" style="margin-bottom:14px">${Outbox.items.map(row).join('')}</div>`;
}
ACTIONS.outboxSend = () => Outbox.flush();
ACTIONS.outboxDel = async id => { if (await confirmDlg(t('outboxDelConfirm'))) { await Outbox.remove(id); Outbox.paint(); } };
ACTIONS.outboxManual = async id => {
  const it = Outbox.items.find(x => x.id === id); if (!it) return;
  Object.assign(it, { manual: true, status: 'wait', err: null });
  await Outbox.persist(it);
  Outbox.paint(); Outbox.flush();
};
setInterval(() => Outbox.flush(), 30000);
window.addEventListener('online', () => setTimeout(() => Outbox.flush(), 3000));
