'use strict';
/* =====================================================================
   Marketer updates feed: detects what the company changed for this
   marketer (approvals, rejections, codes, permissions, commission,
   payouts, sale rules), keeps a list with unread badge, and raises an
   Android notification when the app is in the background.
   Plus the "Marketer Pro" app flavor: branding, connect-to-company
   screen and the join link shared from the main app.
   ===================================================================== */
const IS_MARKETER_APP = window.FLAVOR === 'marketer';
const IS_SUPPLIER_APP = window.FLAVOR === 'supplier';
const IS_SHOP_APP = window.FLAVOR === 'shop';
/* the companion apps work only against the company server */
const IS_COMPANION = IS_MARKETER_APP || IS_SUPPLIER_APP || IS_SHOP_APP;

Object.assign(I18N.ar, {
  updates: 'التحديثات', noUpdates: 'لا توجد تحديثات بعد. ستظهر هنا قرارات الإدارة على طلباتك وأكوادك.', markAllRead: 'تعليم الكل كمقروء', latestUpdates: 'آخر التحديثات',
  ev_approved: 'تم اعتماد طلبك #{n} بمبلغ {amount}. عمولتك {commission}', ev_rejected: 'تم رفض طلبك #{n}: {reason}', ev_refunded: 'تم استرجاع الطلب #{n}',
  ev_reopened: 'أُعيد الطلب #{n} إلى المراجعة', ev_newOrder: 'طلب جديد بكودك #{n} بمبلغ {amount}', ev_orderRemoved: 'حُذف الطلب #{n}',
  ev_newCode: 'أُضيف لك كود خصم جديد: {code}', ev_codeChanged: 'تغيّر كودك من {from} إلى {to}', ev_discount: 'خصم الكود {code} أصبح {v}',
  ev_codeOff: 'تم إيقاف الكود {code}', ev_codeOn: 'تم تفعيل الكود {code}', ev_codeRemoved: 'حُذف الكود {code}',
  ev_rate: 'نسبة عمولتك أصبحت {v}', ev_payout: 'تم صرف {amount} لك', ev_rules: 'تغيّرت شروط قبول الطلبات',
  ev_permsOn: 'صلاحيات جديدة: {list}', ev_permsOff: 'أُوقفت صلاحيات: {list}', ev_receipt: 'تمت مراجعة إشعار الطلب #{n}: {st}',
  mApp: 'المسوق برو', mTag: 'تطبيق المسوقين المرتبط بشركتك',
  connectTitle: 'اربط التطبيق بشركتك', connectHint: 'أدخل عنوان خادم الشركة كما أرسله لك المدير، أو افتح رابط الدعوة الذي وصلك فيرتبط التطبيق تلقائياً.',
  notSetUp: 'لم يُجهّز المدير هذا الخادم بعد. اطلب منه إكمال الإعداد من تطبيق تسويق برو.', adminUseMain: 'هذا التطبيق للمسوقين فقط. استخدم تطبيق «تسويق برو» لحساب الإدارة.',
  inviteMarketers: 'دعوة المسوقين لتطبيق المسوق برو', inviteHint: 'أرسل رابط الدعوة للمسوقين. بعد تثبيت «المسوق برو» يفتح الرابط التطبيق ويربطه بخادم الشركة تلقائياً.',
  inviteText: 'انضم إلى فريق {company} على تطبيق «المسوق برو».\n1) ثبّت التطبيق.\n2) افتح رابط الربط: {link}\nأو أدخل عنوان الخادم يدوياً: {url}',
  connectLinkAsk: 'ربط التطبيق بخادم الشركة {url}؟', notifTitle: 'المسوق برو', linkedToCompany: 'مرتبط بـ', serverRequired: 'هذا التطبيق يحتاج خادم الشركة. لا يعمل بدون اتصال بالشركة.'
});
Object.assign(I18N.en, {
  updates: 'Updates', noUpdates: 'No updates yet. Company decisions on your orders and codes will appear here.', markAllRead: 'Mark all as read', latestUpdates: 'Latest updates',
  ev_approved: 'Your order #{n} for {amount} was approved. Your commission: {commission}', ev_rejected: 'Your order #{n} was rejected: {reason}', ev_refunded: 'Order #{n} was refunded',
  ev_reopened: 'Order #{n} is back under review', ev_newOrder: 'New order with your code #{n} for {amount}', ev_orderRemoved: 'Order #{n} was removed',
  ev_newCode: 'New discount code added for you: {code}', ev_codeChanged: 'Your code changed from {from} to {to}', ev_discount: 'Code {code} discount is now {v}',
  ev_codeOff: 'Code {code} was paused', ev_codeOn: 'Code {code} was activated', ev_codeRemoved: 'Code {code} was removed',
  ev_rate: 'Your commission rate is now {v}', ev_payout: '{amount} was paid out to you', ev_rules: 'The order acceptance rules changed',
  ev_permsOn: 'New permissions: {list}', ev_permsOff: 'Permissions removed: {list}', ev_receipt: 'Receipt of order #{n} reviewed: {st}',
  mApp: 'Marketer Pro', mTag: 'The marketers app linked to your company',
  connectTitle: 'Link the app to your company', connectHint: 'Enter the company server address your admin sent you, or open the invite link you received to link automatically.',
  notSetUp: 'The admin has not set up this server yet. Ask them to finish setup in the Marketing Pro app.', adminUseMain: 'This app is for marketers only. Use the Marketing Pro app for the admin account.',
  inviteMarketers: 'Invite marketers to Marketer Pro', inviteHint: 'Send the invite link to your marketers. Once Marketer Pro is installed, the link opens it and links it to the company server.',
  inviteText: 'Join the {company} team on the Marketer Pro app.\n1) Install the app.\n2) Open the link: {link}\nOr enter the server address manually: {url}',
  connectLinkAsk: 'Link the app to the company server {url}?', notifTitle: 'Marketer Pro', linkedToCompany: 'Linked to', serverRequired: 'This app needs the company server. It does not work without it.'
});
if (IS_MARKETER_APP) {
  for (const L of ['ar', 'en']) Object.assign(I18N[L], { appName: I18N[L].mApp, appTag: I18N[L].mTag });
  document.title = 'Marketer Pro';
}
if (IS_SUPPLIER_APP) {
  for (const L of ['ar', 'en']) Object.assign(I18N[L], {
    appName: L === 'ar' ? 'المورد برو' : 'Supplier Pro', appTag: L === 'ar' ? 'تطبيق الموردين المرتبط بالشركة' : 'The suppliers app linked to the company',
    notifTitle: L === 'ar' ? 'المورد برو' : 'Supplier Pro', adminUseMain: L === 'ar' ? 'هذا التطبيق للموردين فقط. استخدم تطبيق «تسويق برو» أو «المسوق برو».' : 'This app is for suppliers only. Use Marketing Pro or Marketer Pro.',
    noUpdates: L === 'ar' ? 'لا توجد تحديثات بعد. ستظهر هنا الطلبات والمبيعات وتنبيهات المخزون.' : 'No updates yet. Orders, sales and stock alerts will appear here.'
  });
  document.title = 'Supplier Pro';
}
if (IS_SHOP_APP) {
  for (const L of ['ar', 'en']) Object.assign(I18N[L], {
    appName: L === 'ar' ? 'متجر برو' : 'Shop Pro', appTag: L === 'ar' ? 'تسوّق كل المنتجات وادفع بسهولة' : 'Shop every product and pay with ease',
    notifTitle: L === 'ar' ? 'متجر برو' : 'Shop Pro', adminUseMain: L === 'ar' ? 'هذا التطبيق للمشترين. حسابك يعمل في تطبيق الشركة الخاص به.' : 'This app is for shoppers. Your account works in its own company app.',
    noUpdates: L === 'ar' ? 'لا توجد تحديثات بعد. ستظهر هنا حالة طلباتك.' : 'No updates yet. Your order status will appear here.',
    connectHint: L === 'ar' ? 'أدخل عنوان المتجر الذي وصلك، أو افتح رابط المتجر فيرتبط التطبيق تلقائياً.' : 'Enter the shop address you received, or open the shop link to connect automatically.',
    connectTitle: L === 'ar' ? 'اربط التطبيق بالمتجر' : 'Connect to the shop'
  });
  document.title = 'Shop Pro';
}
const BRAND_ICON = IS_MARKETER_APP ? 'megaphone' : IS_SUPPLIER_APP ? 'package' : IS_SHOP_APP ? 'bag' : 'seal';

/* ---------- Feed ---------- */
const Feed = {
  k: s => 'mp_' + s + '_' + (Remote.on ? Remote.host() + '_' : '') + S.user.id,
  load(s, d) { try { return JSON.parse(localStorage.getItem(this.k(s))) ?? d; } catch { return d; } },
  store(s, v) { try { localStorage.setItem(this.k(s), JSON.stringify(v)); } catch { /* storage full */ } },
  items() { return S.user && !isAdmin() ? this.load('feed', []) : []; },
  unread() { return this.items().filter(x => !x.read).length; },
  snapshot() {
    const me = S.user.id, rules = S.meta.saleRules || {};
    return {
      orders: Object.fromEntries(S.data.orders.filter(o => o.marketerId === me).map(o => [o.id, [o.status, o.number, o.total, o.commission, o.createdBy === me ? 1 : 0, o.receiptCheck || '', o.rejectReason || '']])),
      coupons: Object.fromEntries(S.data.coupons.filter(c => c.marketerId === me).map(c => [c.id, [c.code, c.discountType, +c.discountValue, c.active ? 1 : 0]])),
      perms: Object.assign({}, DEFAULT_PERMS, S.user.perms),
      rate: +S.user.commissionRate || 0,
      payouts: S.data.payouts.filter(p => p.marketerId === me).map(p => p.id),
      rules: JSON.stringify([rules.minAmount, rules.maxAmount, rules.maxDays, rules.dailyLimit, rules.requireReceipt])
    };
  },
  /* compares the data with what this marketer saw last time and records the differences */
  check() {
    if (!S.user || isAdmin()) return;
    if (S.user.role === 'supplier') return SupplierFeed.check();
    if (S.user.role === 'buyer') return BuyerFeed.check();
    const cur = this.snapshot(), prev = this.load('snap', null);
    this.store('snap', cur);
    if (!prev) return;
    const ev = [], add = (k, p, ic, go) => ev.push({ id: uid(), ts: nowISO(), k, p, ic, go, read: false });
    const money = v => fmtMoney(+v || 0);
    for (const [id, o] of Object.entries(cur.orders)) {
      const [st, n, total, com, mine, rc, reason] = o, was = prev.orders[id];
      if (!was) { if (!mine) add('ev_newOrder', { n, amount: money(total) }, 'cart', 'order:' + id); continue; }
      if (was[0] !== st) {
        if (st === 'completed') add('ev_approved', { n, amount: money(total), commission: money(com) }, 'check', 'order:' + id);
        else if (st === 'rejected') add('ev_rejected', { n, reason: reason || '—' }, 'danger', 'order:' + id);
        else if (st === 'refunded') add('ev_refunded', { n }, 'refresh', 'order:' + id);
        else if (st === 'pending') add('ev_reopened', { n }, 'clock', 'order:' + id);
      } else if (was[5] !== rc && rc && was[5]) add('ev_receipt', { n, st: t('rc_' + rc) }, 'scan', 'order:' + id);
    }
    for (const [id, o] of Object.entries(prev.orders)) if (!cur.orders[id] && !(o[4] && o[0] === 'pending')) add('ev_orderRemoved', { n: o[1] }, 'trash', '#/mysales');
    const disc = c => c[1] === 'percent' ? fmtPct(c[2]) : money(c[2]);
    for (const [id, c] of Object.entries(cur.coupons)) {
      const was = prev.coupons[id];
      if (!was) { add('ev_newCode', { code: c[0] }, 'ticket', '#/mycodes'); continue; }
      if (was[0] !== c[0]) add('ev_codeChanged', { from: was[0], to: c[0] }, 'ticket', '#/mycodes');
      if (was[1] !== c[1] || was[2] !== c[2]) add('ev_discount', { code: c[0], v: disc(c) }, 'percent', '#/mycodes');
      if (was[3] !== c[3]) add(c[3] ? 'ev_codeOn' : 'ev_codeOff', { code: c[0] }, c[3] ? 'check' : 'lock', '#/mycodes');
    }
    for (const [id, c] of Object.entries(prev.coupons)) if (!cur.coupons[id]) add('ev_codeRemoved', { code: c[0] }, 'trash', '#/mycodes');
    const on = PERMS.filter(k => cur.perms[k] && !prev.perms[k]), off = PERMS.filter(k => !cur.perms[k] && prev.perms[k]);
    if (on.length) add('ev_permsOn', { list: on.map(k => t('perm_' + k)).join('، ') }, 'unlock', '#/more');
    if (off.length) add('ev_permsOff', { list: off.map(k => t('perm_' + k)).join('، ') }, 'lock', '#/more');
    if (cur.rate !== prev.rate) add('ev_rate', { v: fmtPct(cur.rate) }, 'coins', '#/earnings');
    for (const id of cur.payouts) if (!prev.payouts.includes(id)) { const p = byId('payouts', id); add('ev_payout', { amount: money(p && p.amount) }, 'wallet', '#/earnings'); }
    if (cur.rules !== prev.rules) add('ev_rules', {}, 'shield', '#/mysales');
    if (!ev.length) return;
    this.store('feed', ev.reverse().concat(this.load('feed', [])).slice(0, 150));
    this.announce(ev);
  },
  announce(ev) {
    paintBell();
    const text = ev.map(e => t(e.k, e.p));
    // with Firebase on, the server already sends this as a push notification: don't show it twice
    if (document.hidden && Native && window.AndroidBridge.notify && !Push.active) {
      try { AndroidBridge.notify(ev.length === 1 ? t('notifTitle') : t('notifTitle') + ' · ' + ev.length, text.join('\n')); } catch { /* old app */ }
    } else toast(text[0] + (ev.length > 1 ? ` (+${ev.length - 1})` : ''), ev[0].ic);
  },
  markRead() { this.store('feed', this.load('feed', []).map(x => ({ ...x, read: true }))); paintBell(); }
};

function feedItemHTML(x) {
  return `<button class="item${x.read ? '' : ' unread'}" data-act="feedOpen" data-id="${x.id}">
    <div class="avatar" style="background:${/rejected|Off|Removed|permsOff|orderRemoved|sOut|bRejected/.test(x.k) ? 'var(--danger)' : /sLow|sNew|bReview/.test(x.k) ? 'var(--warn)' : /approved|payout|newOrder|permsOn|codeOn|sSold|sOn|bConfirmed/.test(x.k) ? 'var(--accent)' : 'var(--primary)'}">${ic(x.ic || 'info')}</div>
    <div class="body"><div class="t" style="white-space:normal">${esc(t(x.k, x.p))}</div><div class="s">${fmtDateTime(x.ts)}</div></div></button>`;
}
/* card on the marketer's home screen */
function feedCard() {
  const items = Feed.items().slice(0, 3);
  if (!items.length) return '';
  return `<div class="section-title"><span>${ic('bell', '', true)} ${t('latestUpdates')}</span><button data-act="feed">${t('viewAll')}</button></div>
    <div class="list" style="margin-bottom:14px">${items.map(feedItemHTML).join('')}</div>`;
}
function paintBell() {
  const b = document.getElementById('bellBadge'); if (!b) return;
  const n = Feed.unread(); b.textContent = n > 99 ? '99+' : n; b.hidden = !n;
}
ACTIONS.feed = () => {
  const items = Feed.items();
  openSheet({
    title: t('updates'),
    body: items.length ? `<div class="list">${items.map(feedItemHTML).join('')}</div>` : `<div class="empty">${ic('bell', '', true)}<p>${t('noUpdates')}</p></div>`,
    foot: items.some(x => !x.read) ? `<button class="btn ghost block" data-act="feedReadAll">${ic('check')}${t('markAllRead')}</button>` : ''
  });
};
ACTIONS.feedReadAll = () => { Feed.markRead(); closeAllSheets(); render(); };
ACTIONS.feedOpen = id => {
  const all = Feed.load('feed', []), x = all.find(e => e.id === id); if (!x) return;
  x.read = true; Feed.store('feed', all); paintBell();
  closeAllSheets();
  const go = x.go || '';
  if (go.startsWith('sorder:')) { const oid = go.slice(7); if (byId('orders', oid)) setTimeout(() => ACTIONS.sorderSheet(oid), 250); else location.hash = '#/sorders'; }
  else if (go.startsWith('product:')) { const pid = go.slice(8); if (byId('products', pid)) setTimeout(() => ACTIONS.productSheet(pid), 250); else location.hash = '#/sproducts'; }
  else if (go.startsWith('order:')) { const oid = go.slice(6); if (byId('orders', oid)) setTimeout(() => ACTIONS.mySaleSheet(oid), 250); else location.hash = '#/mysales'; }
  else if (go) location.hash = go;
};

/* ---------- Push notifications (Firebase) — reach the marketer even when the app is closed ---------- */
const Push = {
  active: false, token: '',
  /* after sign-in: hand the server's Firebase settings to Android and register this device */
  setup() {
    this.active = false;
    const cfg = Remote.on && Remote.info && (IS_SUPPLIER_APP ? (Remote.info.pushApps || {}).supplier : IS_SHOP_APP ? (Remote.info.pushApps || {}).shop : Remote.info.push);
    if (!IS_COMPANION || !cfg || !Native || !window.AndroidBridge.pushConfigure) return;
    try {
      const r = AndroidBridge.pushConfigure(JSON.stringify(cfg));
      if (r === 'ok') AndroidBridge.requestPushToken();
    } catch { /* older app build */ }
  },
  /* explicit sign-out only: closing the app keeps notifications coming */
  signOut() {
    if (!this.token) return;
    Remote.call('DELETE', '/api/me/push?token=' + encodeURIComponent(this.token)).catch(() => {});
    try { AndroidBridge.pushUnregister(); } catch { /* older app build */ }
    this.token = ''; this.active = false;
  }
};
window.__onPushToken = async tok => {
  if (!tok || !Remote.token || !S.user) return;
  try { await Remote.call('POST', '/api/me/push', { token: tok, lang: S.prefs.lang }); Push.token = tok; Push.active = true; } catch { /* push stays off */ }
};

/* ---------- Marketer Pro: connect screen and join links ---------- */
function renderConnect(msg) {
  $('#app').innerHTML = `<div class="auth">${authTop()}${brandHTML()}
    <h2>${t('connectTitle')}</h2><p class="muted" style="margin:0 0 18px">${t('connectHint')}</p>
    <form id="connForm" autocomplete="off">
      ${fld(t('serverUrl'), `<input class="input ltr" name="url" required inputmode="url" autocapitalize="off" placeholder="https://marketing-pro.onrender.com" value="${esc(localStorage.getItem('mp_server') || '')}">`)}
      <div class="hint bad" id="connErr">${msg ? esc(msg) : ''}</div>
      <button class="btn primary block" style="margin-top:8px">${ic('globe')}${t('connect')}</button>
    </form>
    <div class="demo-note">${ic('info')} ${t('serverRequired')}</div></div>`;
  $('#connForm').onsubmit = async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    const err = $('#connErr'); err.textContent = t('checking');
    try {
      const url = normServerUrl(e.target.url.value);
      if (Native && /^http:/i.test(url) && !/^http:\/\/(localhost|127\.)/.test(url)) throw Object.assign(new Error(), { code: 'httpsRequired' });
      const r = await Remote.probe(url);
      Remote.connect(r.url);
    } catch (ex) { err.textContent = ex.code === 'offline' ? t('serverUnreachable') : errText(ex); btn.disabled = false; }
  };
}
/* mpro://connect?server=https://… (opened from the invite page) */
function serverFromLink(link) {
  try { const u = new URL(link); const s = u.searchParams.get('server'); return s && /^https?:\/\//i.test(s) ? normServerUrl(s) : ''; } catch { return ''; }
}
window.__onLaunchLink = async link => {
  const url = serverFromLink(link); if (!url || url === Remote.url) return;
  if (S.user && !await confirmDlg(t('connectLinkAsk', { url }), { danger: false })) return;
  try { await Remote.probe(url); Remote.connect(url); } catch (e) { toast(e.code === 'offline' ? t('serverUnreachable') : errText(e), 'x'); }
};
/* called at boot: a link that launched the app sets the server before anything else */
function takeLaunchLink() {
  try {
    const link = Native && window.AndroidBridge.getLaunchLink ? AndroidBridge.getLaunchLink() : '';
    const url = serverFromLink(link);
    if (url && url !== Remote.url) { localStorage.setItem('mp_server', url); localStorage.removeItem('mp_local'); Remote.url = url; }
  } catch { /* old app */ }
}
/* main app (admin): share the invite for Marketer Pro */
ACTIONS.inviteMarketers = () => {
  if (!Remote.on) return toast(t('serverRequired'), 'info');
  const link = Remote.url + '/join.html', text = t('inviteText', { company: S.meta.company || t('appName'), link, url: Remote.url });
  openSheet({
    title: t('inviteMarketers'),
    body: `<p class="small muted" style="margin-top:0">${t('inviteHint')}</p>
      <div class="qr-box" id="invQr" style="display:grid;place-items:center;margin:8px 0 12px"></div>
      <div class="card"><b class="ltr" style="display:block;word-break:break-all">${esc(link)}</b></div>`,
    foot: `<button class="btn" data-act="copyText" data-id="${esc(text)}">${ic('copy')}${t('copy')}</button><button class="btn primary" data-act="shareInvite">${ic('share')}${t('share')}</button>`
  });
  try { const q = qrcode(0, 'M'); q.addData(link); q.make(); $('#invQr').innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); $('#invQr svg').style.cssText = 'width:200px;height:200px;background:#fff;border-radius:12px'; } catch { /* no qr lib */ }
  ACTIONS.shareInvite = () => {
    if (Native && AndroidBridge.shareText) AndroidBridge.shareText(t('inviteMarketers'), text);
    else if (navigator.share) navigator.share({ text }).catch(() => {});
    else ACTIONS.copyText(text);
  };
};
