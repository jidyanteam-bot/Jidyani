'use strict';
/* ================= Core: state, helpers, UI primitives ================= */
const S = {
  user: null,
  data: { users: [], coupons: [], customers: [], orders: [], payouts: [], campaigns: [], products: [], stockMoves: [] },
  meta: { id: 'settings', company: '', currency: 'USD', defaultDiscount: 10, defaultCommission: 10, allowSignup: true, nextOrderNo: 10001 },
  prefs: JSON.parse(localStorage.getItem('mp_prefs') || '{}'),
  charts: [],
  sheets: [],
  ui: {} // per-view ephemeral state
};
S.prefs = Object.assign({ lang: 'ar', theme: 'system', accent: window.FLAVOR === 'marketer' ? 'green' : window.FLAVOR === 'supplier' ? 'gold' : window.FLAVOR === 'shop' ? 'teal' : 'violet', autoLock: 5 }, S.prefs);
delete S.prefs.session; // sessions are never persisted: closing the app signs out
const savePrefs = () => localStorage.setItem('mp_prefs', JSON.stringify(S.prefs));

const Native = window.AndroidBridge || null;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const nowISO = () => new Date().toISOString();
const sum = (arr, f) => arr.reduce((a, x) => a + (+(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
const round2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
const byId = (store, id) => S.data[store].find(x => x.id === id);
const isAdmin = () => S.user && S.user.role === 'admin';
const isRTL = () => S.prefs.lang === 'ar';

/* ---------- i18n ---------- */
function t(key, vars) {
  let s = (I18N[S.prefs.lang] && I18N[S.prefs.lang][key]) ?? I18N.en[key] ?? key;
  if (vars) for (const k in vars) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
}
const locale = () => (S.prefs.lang === 'ar' ? 'ar-u-nu-latn' : 'en-US');

/* ---------- Formatting ---------- */
const AR_CUR = { SAR: 'ر.س', AED: 'د.إ', SDG: 'ج.س', EGP: 'ج.م', KWD: 'د.ك', QAR: 'ر.ق', BHD: 'د.ب', OMR: 'ر.ع', JOD: 'د.أ', IQD: 'د.ع', MAD: 'د.م', LYD: 'د.ل', TRY: '₺', USD: '$', EUR: '€', GBP: '£' };
function fmtMoney(v, compact) {
  v = +v || 0;
  const cur = S.meta.currency || 'USD';
  const big = compact && Math.abs(v) >= 100000;
  const o = { notation: big ? 'compact' : 'standard', maximumFractionDigits: big ? 1 : (compact || Number.isInteger(v) ? 0 : 2), minimumFractionDigits: big || compact || Number.isInteger(v) ? 0 : 2 };
  try {
    if (S.prefs.lang === 'ar') return new Intl.NumberFormat(locale(), o).format(v) + '\u00a0' + (AR_CUR[cur] || cur);
    return new Intl.NumberFormat('en-US', { ...o, style: 'currency', currency: cur }).format(v);
  } catch (e) { return v.toFixed(2) + ' ' + cur; }
}
const fmtNum = (v, d = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: d }).format(+v || 0);
const fmtCompact = v => new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(+v || 0);
const fmtPct = (v, d = 1) => new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: d }).format((+v || 0) / 100);
const fmtDate = d => d ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium' }).format(new Date(d)) : '—';
const fmtDateTime = d => d ? new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '—';
const fmtMonth = d => new Intl.DateTimeFormat(locale(), { month: 'short', year: '2-digit' }).format(new Date(d));
const fmtDay = d => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(new Date(d));
const toDateInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const toDTInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

/* ---------- Dates & periods ---------- */
const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const endOfDay = d => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
function periodRange(key, custom) {
  const now = new Date();
  let from, to = endOfDay(now);
  switch (key) {
    case 'today': from = startOfDay(now); break;
    case '7d': from = startOfDay(addDays(now, -6)); break;
    case '30d': from = startOfDay(addDays(now, -29)); break;
    case '90d': from = startOfDay(addDays(now, -89)); break;
    case 'month': from = new Date(now.getFullYear(), now.getMonth(), 1); break;
    case 'lastMonth': from = new Date(now.getFullYear(), now.getMonth() - 1, 1); to = endOfDay(new Date(now.getFullYear(), now.getMonth(), 0)); break;
    case 'year': from = new Date(now.getFullYear(), 0, 1); break;
    case '12m': from = startOfDay(addDays(now, -364)); break;
    case 'custom':
      from = custom && custom.from ? startOfDay(custom.from) : startOfDay(addDays(now, -29));
      to = custom && custom.to ? endOfDay(custom.to) : endOfDay(now);
      break;
    default: { // all
      const first = S.data.orders.reduce((m, o) => Math.min(m, +new Date(o.createdAt)), +now);
      from = startOfDay(first); key = 'all';
    }
  }
  return { key, from: +from, to: +to };
}
const prevRange = r => { const len = r.to - r.from; return { from: r.from - len - 1, to: r.from - 1 }; };
const inRange = (iso, r) => { const x = +new Date(iso); return x >= r.from && x <= r.to; };
const PERIODS = ['today', '7d', '30d', 'month', 'lastMonth', '90d', 'year', '12m', 'all', 'custom'];

function buckets(r) {
  const days = Math.ceil((r.to - r.from) / 864e5);
  const out = [];
  if (days <= 62) {
    for (let d = startOfDay(r.from); +d <= r.to; d = addDays(d, 1)) out.push({ from: +d, to: +endOfDay(d), label: fmtDay(d), key: toDateInput(d) });
  } else {
    let d = new Date(new Date(r.from).getFullYear(), new Date(r.from).getMonth(), 1);
    while (+d <= r.to) {
      const e = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      out.push({ from: +d, to: +e, label: fmtMonth(d), key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') });
      d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    }
  }
  return out;
}

/* ---------- Business logic ---------- */
function stats(orders) {
  orders = orders.filter(o => o.status !== 'rejected');
  const done = orders.filter(o => o.status === 'completed');
  const refunded = orders.filter(o => o.status === 'refunded');
  const pending = orders.filter(o => o.status === 'pending');
  const gross = sum(done, 'subtotal'), discount = sum(done, 'discount'), net = sum(done, 'total'), commission = sum(done, 'commission');
  const customers = new Set(done.map(o => o.customerId).filter(Boolean)).size;
  return {
    count: done.length, all: orders.length, gross, discount, net, commission,
    profit: net - commission, aov: done.length ? net / done.length : 0, customers,
    refunded: refunded.length, refundedAmount: sum(refunded, 'total'),
    refundRate: orders.length ? refunded.length / orders.length * 100 : 0,
    pending: pending.length, pendingAmount: sum(pending, 'total'),
    couponOrders: done.filter(o => o.couponId).length,
    couponShare: net ? sum(done.filter(o => o.couponId), 'total') / net * 100 : 0
  };
}
const delta = (cur, prev) => (prev ? (cur - prev) / Math.abs(prev) * 100 : (cur ? 100 : 0));
const ordersOf = (filter = {}) => S.data.orders.filter(o =>
  (!filter.range || inRange(o.createdAt, filter.range)) &&
  (!filter.marketerId || o.marketerId === filter.marketerId) &&
  (!filter.couponId || o.couponId === filter.couponId));
const couponUses = c => S.data.orders.filter(o => o.couponId === c.id && o.status !== 'refunded').length;
function marketerBalance(mid) {
  const earned = sum(S.data.orders.filter(o => o.marketerId === mid && o.status === 'completed'), 'commission');
  const paid = sum(S.data.payouts.filter(p => p.marketerId === mid), 'amount');
  const pending = sum(S.data.orders.filter(o => o.marketerId === mid && o.status === 'pending'), 'commission');
  return { earned: round2(earned), paid: round2(paid), balance: round2(earned - paid), pending: round2(pending) };
}
const marketers = () => S.data.users.filter(u => u.role === 'marketer');
function couponStatus(c) {
  const m = byId('users', c.marketerId);
  if (!c.active) return { k: 'inactive', cls: '' };
  if (m && m.status !== 'active') return { k: 'ownerSuspended', cls: 'warn' };
  if (c.expiresAt && +new Date(c.expiresAt) < Date.now()) return { k: 'expired', cls: 'bad' };
  if (c.maxUses && couponUses(c) >= c.maxUses) return { k: 'exhausted', cls: 'bad' };
  return { k: 'active', cls: 'ok' };
}
function validateCoupon(code, subtotal, excludeOrderId) {
  code = String(code || '').trim().toUpperCase();
  if (!code) return { ok: true, none: true };
  const c = S.data.coupons.find(x => x.code === code);
  if (!c) return { ok: false, reason: t('couponNotFound') };
  const st = couponStatus(c);
  if (st.k !== 'active') {
    // an existing order may keep its own coupon even if it's now exhausted
    const own = excludeOrderId && S.data.orders.find(o => o.id === excludeOrderId && o.couponId === c.id);
    if (!(own && st.k === 'exhausted')) return { ok: false, reason: t('st_' + st.k), coupon: c };
  }
  if (c.minOrder && subtotal < c.minOrder) return { ok: false, reason: t('minOrderIs', { v: fmtMoney(c.minOrder) }), coupon: c };
  const m = byId('users', c.marketerId);
  return { ok: true, coupon: c, marketer: m };
}
function computeOrder(subtotal, coupon) {
  subtotal = +subtotal || 0;
  if (!coupon) return { subtotal, discount: 0, total: subtotal, commission: 0, rate: 0 };
  let discount = coupon.discountType === 'fixed' ? +coupon.discountValue : subtotal * (+coupon.discountValue / 100);
  discount = Math.min(round2(discount), subtotal);
  const total = round2(subtotal - discount);
  const m = byId('users', coupon.marketerId);
  const rate = coupon.commissionRate !== '' && coupon.commissionRate != null ? +coupon.commissionRate : (m ? +m.commissionRate : 0);
  return { subtotal, discount, total, commission: round2(total * rate / 100), rate };
}

/* ---------- Persistence ---------- */
async function save(store, obj) {
  obj.updatedAt = nowISO();
  if (!obj.createdAt) obj.createdAt = obj.updatedAt;
  let r;
  try { r = await DB.put(store, obj); } catch (e) { resyncAfterRefusal(e); throw e; }
  if (r && typeof r === 'object' && r !== obj) { // server mode: the server's copy is the truth
    for (const k of Object.keys(obj)) if (!(k in r)) delete obj[k];
    Object.assign(obj, r);
  }
  const arr = S.data[store];
  const i = arr.findIndex(x => x.id === obj.id);
  if (i >= 0) arr[i] = obj; else arr.push(obj);
  if (store === 'orders' && obj.productId) stockSync();
  return obj;
}
/* server mode: an order linked to a product changed the product's stock on the server: fetch it now */
function stockSync() {
  if (typeof Remote !== 'undefined' && Remote.on && Remote.token) setTimeout(() => Remote.pull(false).then(c => c && Remote.refreshView()).catch(() => { }), 60);
}
/* server mode: a refused change must not stay on screen */
function resyncAfterRefusal(e) {
  if (typeof Remote !== 'undefined' && Remote.on && Remote.token && e && e.code !== 'offline') Remote.pull(true).then(() => Remote.refreshView()).catch(() => { });
}
async function remove(store, id) {
  const linked = store === 'orders' && (byId('orders', id) || {}).productId;
  try { await DB.del(store, id); } catch (e) { resyncAfterRefusal(e); throw e; }
  S.data[store] = S.data[store].filter(x => x.id !== id);
  if (linked) stockSync();
}
async function saveMeta() { const r = await DB.put('meta', S.meta); if (r && typeof r === 'object' && r !== S.meta) Object.assign(S.meta, r); }
async function loadAll() {
  if (typeof Remote !== 'undefined' && Remote.on) { if (Remote.token) await Remote.pull(true); return; }
  for (const s of Object.keys(S.data)) S.data[s] = await DB.all(s);
  const m = await DB.get('meta', 'settings');
  if (m) Object.assign(S.meta, m);
}
/* Sets a password on a user record: hashed on the device, or sent once over HTTPS to be hashed by the server */
async function setPw(u, pw) {
  if (typeof Remote !== 'undefined' && Remote.on) { u.newPassword = pw; delete u.password; delete u.salt; }
  else { u.salt = uid(); u.password = await hashPw(pw, u.salt); delete u.newPassword; }
  return u;
}
async function hashPw(pw, salt) {
  const str = salt + '::' + pw;
  if (crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16);
}

/* ---------- Icons (Phosphor duotone / fill, see icons.js) ---------- */
const ic = (n, cls = '', fill) => `<svg class="i ${cls}" viewBox="0 0 256 256" aria-hidden="true">${(ICONS[n] || ICONS.info)[fill ? 1 : 0]}</svg>`;

const PLATFORMS = {
  instagram: '#e1306c', tiktok: '#14b8a6', snapchat: '#eab308', youtube: '#ef4444',
  x: '#64748b', facebook: '#3b82f6', website: '#8b5cf6', other: '#94a3b8'
};
const PALETTE = ['#5b4bff', '#10b981', '#f59e0b', '#0ea5e9', '#ef4444', '#a855f7', '#14b8a6', '#f97316', '#64748b', '#ec4899', '#84cc16', '#06b6d4'];
const CURRENCIES = ['USD', 'SAR', 'AED', 'SDG', 'EGP', 'KWD', 'QAR', 'BHD', 'OMR', 'JOD', 'IQD', 'MAD', 'LYD', 'TRY', 'EUR', 'GBP'];
function avatarColor(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; }
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avatar = (u, lg) => `<div class="avatar ${lg ? 'lg' : ''}" style="background:${avatarColor(u?.username || u?.name)}">${esc(initials(u?.name))}</div>`;
const platformChip = p => p ? `<span class="chip"><span class="dot" style="background:${PLATFORMS[p] || '#999'}"></span>${t('pf_' + p)}</span>` : '';
const statusChip = s => `<span class="chip ${{ completed: 'ok', pending: 'warn', refunded: 'bad', rejected: 'bad', active: 'ok', suspended: 'bad', inactive: '' }[s] || ''}">${t('st_' + s)}</span>`;

/* ---------- Toast ---------- */
function toast(msg, icon = 'check') {
  let w = $('.toast-wrap');
  if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; document.body.appendChild(w); }
  const el = document.createElement('div');
  el.className = 'toast'; el.innerHTML = ic(icon) + `<span>${esc(msg)}</span>`;
  w.appendChild(el);
  if (Native && Native.haptic) try { Native.haptic(); } catch (e) {}
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2400);
}

/* ---------- Bottom sheet ---------- */
function openSheet({ title, body, foot = '', onMount, onClose, wide }) {
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const sh = document.createElement('div'); sh.className = 'sheet';
  if (wide) sh.style.width = 'min(760px,100%)';
  sh.innerHTML = `<div class="grab"></div><div class="head"><h2>${title}</h2><button class="icon-btn" data-close>${ic('x')}</button></div>
    <div class="body">${body}</div>${foot ? `<div class="foot">${foot}</div>` : ''}`;
  document.body.append(scrim, sh);
  requestAnimationFrame(() => { scrim.classList.add('show'); sh.classList.add('show'); });
  const api = {
    el: sh,
    close() {
      const i = S.sheets.indexOf(api); if (i >= 0) S.sheets.splice(i, 1);
      scrim.classList.remove('show'); sh.classList.remove('show');
      setTimeout(() => { scrim.remove(); sh.remove(); }, 380);
      onClose && onClose();
    }
  };
  scrim.onclick = api.close;
  sh.querySelector('[data-close]').onclick = api.close;
  // drag-to-dismiss on the grab handle
  let y0 = null;
  sh.querySelector('.grab').addEventListener('touchstart', e => { y0 = e.touches[0].clientY; sh.style.transition = 'none'; }, { passive: true });
  sh.addEventListener('touchmove', e => { if (y0 == null) return; const dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sh.addEventListener('touchend', e => {
    if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
    sh.style.transition = ''; sh.style.transform = '';
    if (dy > 120) api.close();
  });
  S.sheets.push(api);
  onMount && onMount(sh, api);
  return api;
}
function closeAllSheets() { [...S.sheets].forEach(s => s.close()); }
function confirmDlg(msg, { danger = true, ok } = {}) {
  return new Promise(res => {
    let done = false;
    const s = openSheet({
      title: t('confirm'),
      body: `<p style="margin:4px 0 8px;font-size:15px">${esc(msg)}</p>`,
      foot: `<button class="btn ghost" data-no>${t('cancel')}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${ok || t('yes')}</button>`,
      onClose: () => { if (!done) res(false); }
    });
    s.el.querySelector('[data-no]').onclick = () => s.close();
    s.el.querySelector('[data-yes]').onclick = () => { done = true; res(true); s.close(); };
  });
}

/* ---------- Native bridges (Android) with web fallbacks ---------- */
const Platform = {
  saveFile(name, mime, text, share) {
    if (Native && Native.saveFile) {
      const b64 = btoa(unescape(encodeURIComponent(text)));
      const r = Native.saveFile(name, mime, b64);
      toast(r && r !== 'error' ? t('savedTo', { p: r }) : t('saveFailed'), r && r !== 'error' ? 'download' : 'x');
      if (share && r && r !== 'error' && Native.shareFile) setTimeout(() => Native.shareFile(name, mime, b64), 600);
      return;
    }
    const blob = new Blob([text], { type: mime });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast(t('downloaded'), 'download');
  },
  share(text, title) {
    if (Native && Native.shareText) return Native.shareText(title || '', text);
    if (navigator.share) return navigator.share({ title, text }).catch(() => {});
    this.copy(text);
  },
  copy(text) {
    if (Native && Native.copyText) { Native.copyText(text); toast(t('copied'), 'copy'); return; }
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(t('copied'), 'copy')).catch(() => {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(t('copied'), 'copy');
    });
  },
  /* binary (base64) file: Excel etc. */
  saveBase64(name, mime, b64, share) {
    if (Native && Native.saveFile) {
      const r = Native.saveFile(name, mime, b64);
      toast(r && r !== 'error' ? t('savedTo', { p: r }) : t('saveFailed'), r && r !== 'error' ? 'download' : 'x');
      if (share && r && r !== 'error' && Native.shareFile) setTimeout(() => Native.shareFile(name, mime, b64), 600);
      return;
    }
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u], { type: mime })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast(t('downloaded'), 'download');
  },
  /* Renders #print-area straight to a PDF file (Android) or opens the print dialog (web) */
  pdf(name) {
    if (Native && Native.savePdf) { toast(t('creatingPdf'), 'pdf'); Native.savePdf(name.replace(/[^\w\-\u0600-\u06FF]+/g, '_') + '.pdf'); }
    else window.print();
  },
  print(title) {
    if (Native && Native.printPage) Native.printPage(title || 'Report'); else window.print();
  },
  systemBars() {
    if (!Native || !Native.setSystemBars) return;
    Native.setSystemBars(cssVar('--bg'), cssVar('--surface'), document.documentElement.dataset.theme === 'dark');
  }
};

/* ---------- Theme & language ---------- */
const mq = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const dark = S.prefs.theme === 'dark' || (S.prefs.theme === 'system' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.accent = S.prefs.accent || 'violet';
  const meta = $('meta[name=theme-color]'); if (meta && document.body) meta.content = cssVar('--bg');
  Platform.systemBars();
}
mq.addEventListener && mq.addEventListener('change', () => { if (S.prefs.theme === 'system') { applyTheme(); rerender(); } });
function applyLang() {
  document.documentElement.lang = S.prefs.lang;
  document.documentElement.dir = isRTL() ? 'rtl' : 'ltr';
  document.title = t('appName');
}
function toggleTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  S.prefs.theme = dark ? 'light' : 'dark'; savePrefs(); applyTheme(); rerender();
}
function toggleLang() { S.prefs.lang = S.prefs.lang === 'ar' ? 'en' : 'ar'; savePrefs(); applyLang(); rerender(true); }

/* ---------- Charts ---------- */
function destroyCharts() { S.charts.forEach(c => c.destroy()); S.charts = []; }
const _colorCache = {};
/* Resolves a CSS variable (which may use color-mix) to a #rrggbb hex usable by Chart.js / Android */
function cssVar(n) {
  const key = n + '|' + document.documentElement.dataset.theme + '|' + document.documentElement.dataset.accent;
  if (_colorCache[key]) return _colorCache[key];
  const el = document.createElement('i'); el.style.cssText = `position:absolute;visibility:hidden;color:var(${n})`;
  document.body.appendChild(el); const c = getComputedStyle(el).color; el.remove();
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d');
  x.fillStyle = c; x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return (_colorCache[key] = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join(''));
}
function mkChart(canvas, type, data, opts = {}) {
  if (!window.Chart || !canvas) return null;
  const muted = cssVar('--muted'), border = cssVar('--border'), text = cssVar('--text');
  Chart.defaults.font.family = 'Plex, system-ui, sans-serif';
  Chart.defaults.color = muted;
  const rtl = isRTL();
  const horizontal = opts.indexAxis === 'y';
  const base = {
    responsive: true, maintainAspectRatio: false,
    animation: { duration: 700, easing: 'easeOutQuart' },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: !!opts.legend, rtl, position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14, color: text } },
      tooltip: {
        rtl, textDirection: rtl ? 'rtl' : 'ltr', backgroundColor: cssVar('--text'), titleColor: cssVar('--bg'), bodyColor: cssVar('--bg'),
        padding: 10, cornerRadius: 10, boxPadding: 4, usePointStyle: true,
        callbacks: opts.money !== false ? { label: c => ' ' + (c.dataset.label ? c.dataset.label + ': ' : '') + (opts.fmt || fmtMoney)(c.parsed[horizontal ? 'x' : 'y'] ?? c.parsed) } : {}
      }
    }
  };
  if (type !== 'doughnut') {
    const compactTicks = { callback: v => fmtCompact(v) };
    base.scales = {
      x: { reverse: rtl, grid: { display: horizontal, color: border }, border: { display: false }, ticks: Object.assign({ maxRotation: 0, autoSkipPadding: 12 }, horizontal ? compactTicks : {}) },
      y: { position: rtl ? 'right' : 'left', beginAtZero: true, grid: { display: !horizontal, color: border }, border: { display: false }, ticks: horizontal ? {} : compactTicks }
    };
    if (opts.stacked) { base.scales.x.stacked = true; base.scales.y.stacked = true; }
  } else {
    base.cutout = '68%';
    base.plugins.legend.display = true;
    base.plugins.legend.position = 'bottom';
    base.interaction = {};
  }
  const cfg = { type, data, options: Object.assign(base, opts.options || {}) };
  if (opts.indexAxis) cfg.options.indexAxis = opts.indexAxis;
  const ch = new Chart(canvas.getContext('2d'), cfg);
  S.charts.push(ch);
  return ch;
}
function gradient(canvas, color) {
  const ctx = canvas.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, canvas.parentElement.clientHeight || 230);
  g.addColorStop(0, color + '55'); g.addColorStop(1, color + '00');
  return g;
}
function lineDS(label, data, color, canvas, fill = true) {
  return { label, data, borderColor: color, backgroundColor: fill ? gradient(canvas, color) : color, fill, tension: .35, cubicInterpolationMode: 'monotone', borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 5, pointBackgroundColor: color };
}

/* ---------- QR ---------- */
function qrSVG(text, size = 200) {
  if (!window.qrcode) return '';
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: Math.max(2, Math.floor(size / (q.getModuleCount() + 4))), margin: 2, scalable: true });
}

/* ---------- CSV ---------- */
function toCSV(rows) {
  return '\ufeff' + rows.map(r => r.map(v => {
    v = v == null ? '' : String(v);
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(',')).join('\r\n');
}

window.__pdfDone = r => toast(r && r !== 'error' ? t('savedTo', { p: r }) : t('saveFailed'), r && r !== 'error' ? 'pdf' : 'x');

/* ---------- Discount codes: exactly 7 letters/digits ---------- */
const CODE_LEN = 7;
const CODE_RE = /^[A-Z0-9]{7}$/;
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function genCode(seed, suffix) {
  let letters = normCode(seed).replace(/[0-9]/g, '') || 'CODE';
  suffix = normCode(suffix || '');
  let base = (letters.slice(0, CODE_LEN - Math.max(2, suffix.length)) + suffix);
  let c = (base + 'XXXXXXX').slice(0, CODE_LEN), i = 0;
  while (S.data.coupons.some(x => x.code === c) && i < 500) {
    const n = String(Math.floor(Math.random() * 100)).padStart(2, '0');
    c = (letters.slice(0, CODE_LEN - 2) + 'XXXXX').slice(0, CODE_LEN - 2) + n; i++;
  }
  return c;
}

/* ---------- Marketer permissions ---------- */
const PERMS = ['viewReports', 'exportReports', 'aiInsights', 'editCode', 'createCodes', 'recordSales', 'viewCustomers'];
/* Role-based access control (least privilege): standard role templates */
const ROLES = {
  viewer: { viewReports: true, exportReports: false, aiInsights: true, editCode: false, createCodes: false, recordSales: false, viewCustomers: false },
  sales: { viewReports: true, exportReports: true, aiInsights: true, editCode: true, createCodes: false, recordSales: true, viewCustomers: false },
  senior: { viewReports: true, exportReports: true, aiInsights: true, editCode: true, createCodes: true, recordSales: true, viewCustomers: true }
};
const DEFAULT_PERMS = { ...ROLES.sales };
const roleOf = perms => { const p = Object.assign({}, DEFAULT_PERMS, perms); return Object.keys(ROLES).find(r => PERMS.every(k => !!ROLES[r][k] === !!p[k])) || 'custom'; };
const can = p => isAdmin() || !!(S.user && S.user.role === 'marketer' && Object.assign({}, DEFAULT_PERMS, S.user.perms)[p]);
const isSupplier = () => !!(S.user && S.user.role === 'supplier');
const bankStr = m => [m.bankName && t('bk_' + m.bankName) !== 'bk_' + m.bankName ? t('bk_' + m.bankName) : m.bankName, m.accountName, m.accountNumber, m.iban].filter(Boolean).join(' · ') || m.payoutInfo || '';
const BANKS = ['bok', 'faisal', 'omdurman', 'khartoumIslamic', 'blueNile', 'baraka', 'tadamon', 'sfb', 'shamal', 'saudiSudanese', 'animal', 'farmers', 'workers', 'savings', 'agric', 'alnile', 'mashreq', 'wallet', 'other'];
const PAY_BANKS = BANKS.filter(b => b !== 'wallet');

/* ---------- Sale conditions (marketer-recorded orders) ---------- */
const saleRules = () => Object.assign({ minAmount: 0, maxAmount: 0, maxDays: 7, dailyLimit: 0, requireReceipt: true }, S.meta.saleRules || {});
const normRef = r => String(r || '').toUpperCase().replace(/[\s\-_.\/]/g, '');
/* duplicate = same transaction number at the same bank (rejected orders do not count) */
const sameBank = (a, b) => !a || !b || a === b;
const refUsed = (ref, bank, exceptId) => { const n = normRef(ref); return !!n && S.data.orders.some(o => o.id !== exceptId && o.status !== 'rejected' && normRef(o.transferRef) === n && sameBank(o.payBank, bank)); };
/* Turns the transferred amount into subtotal/discount using the code */
function fromPaid(paid, coupon) {
  paid = +paid || 0;
  if (!coupon) return computeOrder(paid, null);
  const sub = coupon.discountType === 'percent' ? (coupon.discountValue < 100 ? paid / (1 - coupon.discountValue / 100) : paid) : paid + (+coupon.discountValue || 0);
  const r = computeOrder(round2(sub), coupon);
  // the transferred amount is the source of truth: keep it exact
  r.total = round2(paid); r.discount = round2(r.subtotal - r.total); r.commission = round2(r.total * r.rate / 100);
  return r;
}
/* Returns [{k, ok, why}] — the order is accepted only when every condition is met */
function checkSale(d, exceptId, rc) {
  const R = saleRules(), me = S.user, out = [];
  const add = (k, ok, why = '') => out.push({ k, ok: !!ok, why });
  add('c_account', me && me.status === 'active' && can('recordSales'));
  const c = S.data.coupons.find(x => x.code === d.code && x.marketerId === me.id);
  add('c_code', c && couponStatus(c).k === 'active');
  add('c_buyer', /^\S{2,}(\s+\S{2,})+$/.test(String(d.buyerName || '').trim()), t('c_buyerWhy'));
  add('c_address', String(d.buyerAddress || '').trim().length >= 8, t('c_addressWhy'));
  // with a catalog the sale names one of its products: quantity, stock and price are checked too
  const prod = d.productId ? byId('products', d.productId) : null, catalog = typeof Supply !== 'undefined' && Supply.sellable().length > 0;
  const qty = Math.floor(+d.qty || 0);
  if (d.productId || catalog) add('c_product', !!(prod && Supply.listed(prod)), t('chooseProduct'));
  else add('c_product', String(d.product || '').trim().length >= 2);
  if (prod) {
    add('c_qty', qty >= 1 && qty <= 100000, t('c_qtyWhy'));
    const st = Supply.stock(prod), mine = exceptId ? byId('orders', exceptId) : null;
    if (st.stockState !== 'service') add('c_stock', StockCore.canTake(st, qty, mine), t('c_stockWhy', { n: fmtNum(Math.max(0, st.available || 0)) }));
  }
  const amt = +d.amount || 0, calc = fromPaid(amt, c);
  if (prod && +prod.price > 0 && qty >= 1 && amt > 0) {
    const exp = round2(prod.price * qty);
    add('c_price', Math.abs(calc.subtotal - exp) <= Math.max(1, exp * 0.01), t('c_priceWhy', { v: fmtMoney(computeOrder(exp, c).total) }));
  }
  let aw = '';
  if (amt <= 0) aw = t('c_amountPos');
  else if (R.minAmount && amt < R.minAmount) aw = t('c_amountMin', { v: fmtMoney(R.minAmount) });
  else if (R.maxAmount && amt > R.maxAmount) aw = t('c_amountMax', { v: fmtMoney(R.maxAmount) });
  else if (c && c.minOrder && calc.subtotal < c.minOrder) aw = t('c_amountMinOrder', { v: fmtMoney(c.minOrder) });
  add('c_amount', !aw, aw);
  add('c_bank', PAY_BANKS.includes(d.payBank));
  const ref = normRef(d.transferRef);
  const dupRef = /^[A-Z0-9]{6,24}$/.test(ref) && refUsed(ref, d.payBank, exceptId);
  add('c_ref', /^[A-Z0-9]{6,24}$/.test(ref) && !dupRef, dupRef ? t('c_refDup') : t('c_refWhy'));
  const at = d.transferAt ? +new Date(d.transferAt) : NaN;
  add('c_date', isFinite(at) && at <= Date.now() + 5 * 60000 && Date.now() - at <= R.maxDays * 864e5, t('c_dateWhy', { n: R.maxDays }));
  if (R.dailyLimit) {
    const today = startOfDay(new Date());
    const n = S.data.orders.filter(o => o.createdBy === me.id && o.id !== exceptId && +new Date(o.submittedAt || o.createdAt) >= +today).length;
    add('c_daily', n < R.dailyLimit, t('c_dailyWhy', { n: R.dailyLimit }));
  }
  // payment receipt image: uploaded, not reused, and (when read by AI) consistent with the data above
  let cmp = null;
  if (rc && rc.state === 'ready' && rc.extracted) cmp = ReceiptCore.compare(rc.extracted, d, { accounts: S.meta.receiptAccounts, refTaken: (r, b) => refUsed(r, b, exceptId) });
  if (R.requireReceipt || (rc && rc.state !== 'none')) {
    const why = !rc || rc.state === 'none' ? t('c_receiptWhy') : rc.state === 'reading' ? t('receiptReading') : rc.state === 'error' ? rc.error : cmp && cmp.status === 'invalid' ? t('c_receiptInvalid') : '';
    add('c_receipt', rc && rc.state === 'ready' && (!cmp || cmp.status !== 'invalid'), why);
  }
  if (cmp && cmp.status !== 'invalid') add('c_receiptMatch', cmp.status === 'match' || !!d.manualReview, t('c_receiptMatchWhy'));
  return { checks: out, ok: out.every(x => x.ok), coupon: c, calc, cmp, product: prod, qty };
}

/* ---------- Auto sign-out: on close (session in memory only) and after time in background ---------- */
let _hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { _hiddenAt = Date.now(); return; }
  const lim = +S.prefs.autoLock;
  if (S.user && _hiddenAt && lim > 0 && Date.now() - _hiddenAt > lim * 60000) { logout(); toast(t('autoLocked'), 'lock'); }
  _hiddenAt = 0;
});
