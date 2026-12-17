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
  offlineLoginHint: 'تُحفظ نسخة مشفرة من بياناتك على هذا الهاتف، ولا تُفتح إلا بكلمة مرورك. تبقى صالحة {d} يوماً من آخر اتصال. بدون إنترنت تستطيع عرض أكوادك وطلباتك وأرباحك فقط.',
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
  offlineLoginHint: 'An encrypted copy of your data is kept on this phone and opens only with your password. It stays valid for {d} days after the last connection. Offline you can only view your codes, orders and earnings.',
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
  async remember(username, pw) {
    if (!this.enabled() || !crypto.subtle) return;
    this.username = username;
    this.salt = crypto.getRandomValues(new Uint8Array(16));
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
  end() { clearInterval(this.timer); clearTimeout(this.saveT); Object.assign(this, { key: null, salt: null, pw: null, active: false, username: '' }); }
};

function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

/* keep the saved copy current while signed in online */
{
  const apply = Remote.apply.bind(Remote);
  Remote.apply = j => { const changed = apply(j); if (Offline.key && !Offline.active && (changed || j.full)) Offline.schedule(); return changed; };
}

/* actions that need the server are refused up front while offline */
for (const a of ['addOrder', 'myNewCode', 'editProfile', 'changePassword', 'viewReceipt', 'rereadReceipt']) {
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
