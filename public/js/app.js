'use strict';
/* ================= Shell, router, auth, boot ================= */
const NAV = {
  admin: {
    bottom: [['dashboard', 'home'], ['marketers', 'users'], ['orders', 'cart'], ['products', 'package'], ['more', 'grid']],
    side: [['dashboard', 'home'], ['marketers', 'users'], ['coupons', 'ticket'], ['orders', 'cart'], ['products', 'package'], ['suppliers', 'truck'], ['customers', 'user'], ['campaigns', 'megaphone'], ['payouts', 'wallet'], ['reports', 'chart'], ['ai', 'ai'], ['settings', 'settings']]
  },
  marketer: {
    bottom: [['home', 'home'], ['catalog', 'package'], ['mysales', 'cart'], ['earnings', 'wallet'], ['more', 'grid']],
    side: [['home', 'home'], ['catalog', 'package'], ['mycodes', 'ticket'], ['mysales', 'cart'], ['earnings', 'wallet'], ['reports', 'chart', 'viewReports'], ['ai', 'ai', 'aiInsights'], ['settings', 'settings']]
  },
  supplier: {
    bottom: [['shome', 'home'], ['sproducts', 'package'], ['ssales', 'cart'], ['more', 'grid']],
    side: [['shome', 'home'], ['sproducts', 'package'], ['ssales', 'cart'], ['settings', 'settings']]
  },
  buyer: {
    bottom: [['shop', 'storefront'], ['cart', 'bag'], ['sorders', 'invoice'], ['more', 'user']],
    side: [['shop', 'storefront'], ['cart', 'bag'], ['sorders', 'invoice'], ['favorites', 'heart'], ['settings', 'settings']]
  }
};
const ROUTES = {
  admin: ['dashboard', 'marketers', 'marketer', 'coupons', 'orders', 'products', 'suppliers', 'customers', 'campaigns', 'payouts', 'reports', 'ai', 'settings', 'more'],
  marketer: ['home', 'catalog', 'mycodes', 'mysales', 'earnings', 'reports', 'ai', 'settings', 'more'],
  supplier: ['shome', 'sproducts', 'ssales', 'settings', 'more'],
  buyer: ['shop', 'cart', 'checkout', 'sorders', 'favorites', 'settings', 'more']
};
const homeRoute = () => ({ admin: 'dashboard', supplier: 'shome', buyer: 'shop' })[S.user.role] || 'home';
let shellBuilt = false, lastRoute = '';

function parseHash() { const p = location.hash.replace(/^#\/?/, '').split('/'); return [p[0] || '', decodeURIComponent(p[1] || '')]; }
function go(path) { if (location.hash === path) render(); else location.hash = path; }

function buildShell() {
  const role = S.user.role;
  const navBtn = ([r, i, perm]) => perm && !can(perm) ? '' : `<button data-go="#/${r}" data-r="${r}">${ic(i, 'o')}${ic(i, 'f', true)}<span>${t('nav_' + r)}</span></button>`;
  $('#app').innerHTML = `
    <aside class="side">
      <div class="brand"><div class="logo">${ic(BRAND_ICON, '', true)}</div><div><h1>${esc(S.meta.company || t('appName'))}</h1><p>${t('appTag')}</p></div></div>
      <nav>${NAV[role].side.map(navBtn).join('')}</nav>
      <div style="flex:1"></div>
      <button class="btn ghost block" data-act="logout">${ic('logout', 'flip')}${t('logout')}</button>
    </aside>
    <div class="main">
      <header class="appbar" id="appbar">
        <button class="icon-btn hidden" id="backBtn">${ic('back', 'flip')}</button>
        <h1 id="title"></h1>
        ${role !== 'admin' ? `<button class="icon-btn bell" data-act="feed" title="${t('updates')}">${ic('bell')}<span class="badge" id="bellBadge" hidden></span></button>` : ''}
        <button class="icon-btn" data-act="toggleLang" title="${t('language')}"><span style="font-weight:700;font-size:13px">${S.prefs.lang === 'ar' ? 'EN' : 'ع'}</span></button>
        <button class="icon-btn" data-act="toggleTheme" title="${t('theme')}">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
      </header>
      <main class="content" id="content"></main>
    </div>
    <nav class="bottom-nav" id="bottomNav">${NAV[role].bottom.map(([r, i]) => `<button data-go="#/${r}" data-r="${r}"><span class="pill">${ic(i, 'o')}${ic(i, 'f', true)}</span><span>${t('nav_' + r)}</span></button>`).join('')}</nav>
    <div id="fabSlot"></div>`;
  $('#backBtn').onclick = () => history.length > 1 ? history.back() : go('#/');
  window.addEventListener('scroll', onScroll, { passive: true });
  shellBuilt = true;
}
function onScroll() { const b = $('#appbar'); if (b) b.classList.toggle('scrolled', window.scrollY > 4); }

function render() {
  if (!S.user) return renderAuth();
  if (!shellBuilt) buildShell();
  let [name, param] = parseHash();
  const role = S.user.role;
  if (!ROUTES[role].includes(name) || (name === 'reports' && !can('viewReports')) || (name === 'ai' && !can('aiInsights'))) { name = homeRoute(); history.replaceState(null, '', '#/' + name); }
  destroyCharts();
  const v = VIEWS[name](param) || {};
  const routeKey = name + '/' + param;
  const keepScroll = routeKey === lastRoute ? window.scrollY : 0;
  $('#title').textContent = v.title || t('nav_' + name);
  $('#backBtn').classList.toggle('hidden', !v.back);
  $('#content').innerHTML = `<div class="view">${v.html || ''}</div>`;
  $('#fabSlot').innerHTML = v.fab && (!Offline.active || (v.fab === 'addOrder' && Outbox.ready())) ? `<button class="fab" data-act="${v.fab}">${ic('plus')}</button>` : '';
  const activeTab = v.tab || name;
  $$('[data-r]').forEach(b => b.classList.toggle('active', b.dataset.r === activeTab));
  v.mount && v.mount($('#content'));
  window.scrollTo(0, keepScroll);
  lastRoute = routeKey;
  onScroll();
  paintBell();
  if (role === 'buyer') Cart.paint();
}
function rerender(full) { if (full || !S.user) shellBuilt = false; render(); }

/* ---------- Event delegation ---------- */
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); closeAllSheets(); go(g.dataset.go); return; }
  const a = e.target.closest('[data-act]');
  if (a && ACTIONS[a.dataset.act]) { e.preventDefault(); ACTIONS[a.dataset.act](a.dataset.id, a, e); }
});
window.addEventListener('hashchange', render);

/* Android hardware back button */
window.__onBack = function () {
  if (S.sheets.length) { S.sheets[S.sheets.length - 1].close(); return true; }
  if (!S.user) return false;
  const [name] = parseHash();
  const home = homeRoute();
  if (name && name !== home) { if (history.length > 1) history.back(); else go('#/' + home); return true; }
  return false;
};

/* ================= Auth ================= */
function authTop() {
  return `<div class="top-actions">
    <button class="icon-btn" data-act="toggleLang"><span style="font-weight:700;font-size:13px">${S.prefs.lang === 'ar' ? 'EN' : 'ع'}</span></button>
    <button class="icon-btn" data-act="toggleTheme">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button></div>`;
}
const brandHTML = () => `<div class="brand"><div class="logo">${ic(BRAND_ICON, '', true)}</div><div><h1>${esc(S.meta.company || t('appName'))}</h1><p>${t('appTag')}</p></div></div>`;

function renderAuth(mode) {
  shellBuilt = false; destroyCharts(); $('#fabSlot') && ($('#fabSlot').innerHTML = '');
  const hasAdmin = Remote.on ? !!(Remote.info && Remote.info.hasAdmin) : S.data.users.some(u => u.role === 'admin');
  mode = !hasAdmin ? 'setup' : (mode || S.ui.authMode || 'login');
  S.ui.authMode = mode;
  let html = '';
  if (IS_COMPANION && mode === 'setup') {
    html = `<div class="empty">${ic('clock', '', true)}<p>${t('notSetUp')}</p></div><button class="btn primary block" data-act="retryServer">${ic('refresh')}${t('retry')}</button>`;
    $('#app').innerHTML = `<div class="auth">${authTop()}${brandHTML()}${html}${serverChip()}</div>`;
    return;
  }
  if (mode === 'setup') {
    html = `<h2>${t('welcomeSetup')}</h2><p class="muted" style="margin:0 0 20px">${t('setupHint')}</p>
      <form id="authForm" autocomplete="off">
        <div class="field"><label>${t('companyName')}</label><input class="input" name="company" required placeholder="${t('companyPh')}"></div>
        <div class="field"><label>${t('fullName')}</label><input class="input" name="name" required></div>
        <div class="row2">
          <div class="field"><label>${t('username')}</label><input class="input ltr" name="username" required value="admin" autocapitalize="off"></div>
          <div class="field"><label>${t('password')}</label><input class="input ltr" name="password" type="password" required minlength="6"></div>
        </div>
        <div class="field"><label>${t('currency')}</label><select class="input" name="currency">${CURRENCIES.map(c => `<option ${c === 'USD' ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        ${Remote.on ? `<div class="field"><label>${t('setupCode')}</label><input class="input ltr code" name="setupCode" required autocomplete="off" autocapitalize="characters"><div class="hint">${t('setupCodeHint')}</div></div>` : ''}
        <label class="check"><input type="checkbox" name="demo" ${Remote.on ? '' : 'checked'}> <span>${t('loadDemo')}<br><span class="small muted">${t('loadDemoHint')}</span></span></label>
        <div class="hint bad" id="authErr"></div>
        <button class="btn primary block" style="margin-top:10px">${t('startNow')}</button>
      </form>
      ${Remote.on ? '' : `<div class="card" style="margin-top:16px;display:flex;gap:12px;align-items:center"><span class="ico" style="width:42px;height:42px;border-radius:14px;display:grid;place-items:center;background:var(--primary-soft);color:var(--primary-text)">${ic('globe', '', true)}</span><div style="flex:1"><b>${t('joinCompany')}</b><div class="small muted">${t('joinCompanyHint')}</div></div><button class="btn sm primary" data-act="serverSheet">${t('connect')}</button></div>`}`;
  } else if (mode === 'login') {
    const offAcc = IS_MARKETER_APP ? Offline.accounts() : [];
    html = `<h2>${t('welcomeBack')}</h2><p class="muted" style="margin:0 0 22px">${t('loginHint')}</p>
      ${offAcc.length && !Remote.online ? `<div class="card" style="margin:0 0 16px;display:flex;gap:10px;align-items:center">${ic('globe', '', true)}<span class="small">${t('offlineAvail')}</span></div>` : ''}
      <form id="authForm" autocomplete="on">
        <div class="field"><label>${t('username')}</label><input class="input ltr" name="username" required autocapitalize="off" autocomplete="username" value="${offAcc.length === 1 ? esc(offAcc[0].username) : ''}"></div>
        <div class="field"><label>${t('password')}</label><input class="input ltr" name="password" type="password" required autocomplete="current-password"></div>
        <div class="hint bad" id="authErr"></div>
        <button class="btn primary block" style="margin-top:8px">${t('login')}</button>
        ${IS_MARKETER_APP && Offline.accounts().length ? `<button type="button" class="btn ghost block" style="margin-top:10px" data-offline>${ic('globe')}${t('offlineLogin')}</button>` : ''}
      </form>
      ${IS_SHOP_APP ? `<div class="switch-link">${t('noAccount')} <button data-act="shopRegister">${t('shopRegister')}</button></div>` : ''}${S.meta.allowSignup && !IS_SUPPLIER_APP && !IS_SHOP_APP ? `<div class="switch-link">${t('noAccount')} <button data-act="authMode" data-id="register">${t('registerMarketer')}</button></div>` : ''}
      ${S.meta.demo ? `<div class="demo-note">${ic('info')} ${Remote.on && Remote.info && Remote.info.demoServer && !IS_COMPANION ? t('demoAdminCreds') + '<br>' : ''}${IS_SHOP_APP ? t('shopDemoCreds') : IS_SUPPLIER_APP ? t('supDemoCreds') : t('demoCreds') + (IS_MARKETER_APP ? '' : '<br>' + t('supDemoCreds') + '<br>' + t('shopDemoCreds'))}</div>` : ''}`;
  } else {
    html = `<h2>${t('joinAsMarketer')}</h2><p class="muted" style="margin:0 0 20px">${t('registerHint')}</p>
      <form id="authForm" autocomplete="off">
        <div class="field"><label>${t('fullName')}</label><input class="input" name="name" required></div>
        <div class="row2">
          <div class="field"><label>${t('username')}</label><input class="input ltr" name="username" required pattern="[A-Za-z0-9_.]{3,20}" autocapitalize="off"></div>
          <div class="field"><label>${t('password')}</label><input class="input ltr" name="password" type="password" required minlength="6"></div>
        </div>
        <div class="hint" style="margin:-8px 0 12px">${t('usernameHint')}</div>
        <div class="field"><label>${t('chooseCode')}</label><input class="input code ltr" name="code" required maxlength="7" minlength="7" pattern="[A-Za-z0-9]{7}" autocapitalize="characters" placeholder="ABCD123"><div class="hint">${t('codeRule')}</div></div>
        <div class="row2">
          <div class="field"><label>${t('age')}</label><input class="input ltr" name="age" type="number" min="13" max="100" inputmode="numeric"></div>
          <div class="field"><label>${t('gender')}</label><select class="input" name="gender"><option value="">—</option><option value="m">${t('male')}</option><option value="f">${t('female')}</option></select></div>
        </div>
        <div class="row2">
          <div class="field"><label>${t('platform')}</label><select class="input" name="platform">${Object.keys(PLATFORMS).map(p => `<option value="${p}">${t('pf_' + p)}</option>`).join('')}</select></div>
          <div class="field"><label>${t('followers')}</label><input class="input ltr" name="followers" type="number" min="0" inputmode="numeric"></div>
        </div>
        <div class="row2">
          <div class="field"><label>${t('phone')}</label><input class="input ltr" name="phone" type="tel"></div>
          <div class="field"><label>${t('email')}</label><input class="input ltr" name="email" type="email"></div>
        </div>
        <div class="hint bad" id="authErr"></div>
        <button class="btn primary block" style="margin-top:8px">${t('createAccount')}</button>
      </form>
      <div class="switch-link">${t('haveAccount')} <button data-act="authMode" data-id="login">${t('login')}</button></div>`;
  }
  $('#app').innerHTML = `<div class="auth">${authTop()}${brandHTML()}${html}${serverChip()}</div>`;
  $('#bottomNav')?.remove();
  const offBtn = $('#authForm [data-offline]');
  if (offBtn) offBtn.onclick = () => { const fm = $('#authForm'); fm.dataset.offline = '1'; fm.requestSubmit(); };
  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (e.target.dataset.offline) { f.offline = 1; delete e.target.dataset.offline; }
    const err = m => { const el = $('#authErr'); if (el) el.textContent = m; else toast(m, 'x'); };
    const btn = e.target.querySelector('button.primary'); if (btn) btn.disabled = true;
    try { await submitAuth(mode, f, err); } catch (ex) { err(errText(ex)); } finally { if (btn) btn.disabled = false; }
  };
}
async function submitAuth(mode, f, err) {
    if (Remote.on) {
      if (mode === 'setup') {
        await Remote.setup({ setupCode: f.setupCode, company: f.company, currency: f.currency, admin: { name: f.name, username: f.username, password: f.password } });
        await Remote.refreshInfo();
        const u = await Remote.login(f.username.trim().toLowerCase(), f.password);
        S.user = u;
        if (f.demo) { toast(t('generating'), 'sparkles'); await seedDemo(); S.meta.demo = true; await saveMeta(); await Remote.pull(true); }
        S.user = null;
        return login(u);
      }
      if (mode === 'login') {
        const un = f.username.trim().toLowerCase();
        if (f.offline) return Offline.login(un, f.password);
        let u;
        try { u = await Remote.login(un, f.password); }
        catch (e) { if (e.code === 'offline' && Offline.has(un)) return Offline.login(un, f.password); throw e; }
        if (u.role !== 'admin') await Offline.remember(un, f.password).catch(() => { });
        return login(u);
      }
      const code = normCode(f.code);
      if (!CODE_RE.test(code)) return err(t('codeRule'));
      const u = await Remote.register({ ...f, username: f.username.trim().toLowerCase(), code });
      toast(t('accountCreated'));
      await Offline.remember(u.username, f.password).catch(() => { });
      return login(u);
    }
    if (mode === 'setup') {
      S.meta.company = f.company.trim(); S.meta.currency = f.currency;
      const salt = uid();
      const admin = await setPw({ id: uid(), role: 'admin', name: f.name.trim(), username: f.username.trim().toLowerCase(), status: 'active' }, f.password);
      await save('users', admin);
      if (f.demo) await seedDemo();
      await saveMeta();
      login(admin);
    } else if (mode === 'login') {
      const u = S.data.users.find(x => x.username === f.username.trim().toLowerCase());
      if (!u || u.password !== await hashPw(f.password, u.salt)) return err(t('badLogin'));
      if (u.status === 'suspended') return err(t('accountSuspended'));
      login(u);
    } else {
      const username = f.username.trim().toLowerCase();
      if (S.data.users.some(x => x.username === username)) return err(t('usernameTaken'));
      const code = normCode(f.code);
      if (!CODE_RE.test(code)) return err(t('codeRule'));
      if (S.data.coupons.some(c => c.code === code)) return err(t('codeTaken'));
      const u = await createMarketer({ ...f, username, commissionRate: S.meta.defaultCommission, type: 'influencer' }, true, undefined, code);
      toast(t('accountCreated'));
      login(u);
    }
}
function login(u) {
  if ((IS_MARKETER_APP && u.role !== 'marketer') || (IS_SUPPLIER_APP && u.role !== 'supplier') || (IS_SHOP_APP && u.role !== 'buyer')) { if (Remote.on) Remote.logout(); toast(t('adminUseMain'), 'lock'); return renderAuth('login'); }
  S.user = u; // kept in memory only — closing the app signs the user out
  shellBuilt = false;
  Feed.check();
  location.hash = '#/' + (({ admin: 'dashboard', supplier: 'shome', buyer: 'shop' })[u.role] || 'home');
  render();
  if (IS_COMPANION && Native && AndroidBridge.askNotifications) try { AndroidBridge.askNotifications(); } catch { /* old app */ }
  Push.setup();
  if (IS_MARKETER_APP) Outbox.load().then(() => { Outbox.paint(); Outbox.flush(); }).catch(() => { });
}
function logout() { Offline.end(); if (Remote.on) Remote.logout(); S.user = null; S.ui = {}; closeAllSheets(); history.replaceState(null, '', '#/'); renderAuth('login'); }

/* Creates a marketer + their personal coupon code derived from the username */
async function createMarketer(f, withCoupon, discount, code) {
  const u = {
    id: uid(), role: 'marketer', name: f.name.trim(), username: f.username,
    email: f.email || '', phone: f.phone || '', platform: f.platform || 'instagram', handle: f.handle || '',
    followers: +f.followers || 0, type: f.type || 'influencer', commissionRate: +f.commissionRate || 0,
    status: f.status || 'active', payoutInfo: f.payoutInfo || '',
    age: +f.age || '', gender: f.gender || '', nationalId: f.nationalId || '', nationality: f.nationality || '', city: f.city || '', address: f.address || '', whatsapp: f.whatsapp || '',
    bankName: f.bankName || '', accountName: f.accountName || '', accountNumber: f.accountNumber || '', iban: f.iban || '', notes: f.notes || '',
    perms: f.perms || { ...DEFAULT_PERMS }
  };
  await setPw(u, f.password);
  await save('users', u);
  if (withCoupon) {
    const d = discount ?? S.meta.defaultDiscount;
    await save('coupons', { id: uid(), code: code || genCode(u.username, String(d).padStart(2, '0')), marketerId: u.id, discountType: 'percent', discountValue: +d, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true });
  }
  return u;
}
function uniqueCode(base) {
  base = (base || 'CODE').toUpperCase();
  let c = base, i = 2;
  while (S.data.coupons.some(x => x.code === c)) c = base + '_' + i++;
  return c;
}

/* ================= Boot ================= */
(async function boot() {
  applyLang(); applyTheme();
  if (IS_COMPANION) takeLaunchLink();
  try {
    // served by the company server itself (web version)? use it automatically
    if (!Remote.on && !localStorage.getItem('mp_local') && /^https?:$/.test(location.protocol) && location.hostname !== 'appassets.androidplatform.net') {
      try { const r = await Remote.probe(location.origin); Remote.url = r.url; } catch (e) { }
    }
    if (IS_COMPANION && !Remote.on) { hideSplash(); return renderConnect(); }
    if (Remote.on) {
      Object.assign(DB, RemoteDB);
      const slow = setTimeout(() => { const sp = $('#splash'); if (sp) sp.insertAdjacentHTML('beforeend', `<p class="small muted" style="position:absolute;bottom:18%;width:100%;text-align:center;padding:0 24px">${t('wakingServer')}</p>`); }, 5000);
      try { await Remote.refreshInfo(60000); clearTimeout(slow); }
      catch (e) {
        clearTimeout(slow);
        hideSplash();
        const acc = IS_MARKETER_APP ? Offline.accounts() : [];
        if (!acc.length) return renderOffline();
        Remote.info = { hasAdmin: true };
        S.meta.company = acc[0].company || S.meta.company;
        Remote.setOnline(false);
        applyLang();
        return renderAuth('login');
      }
    } else {
      await DB.open();
      await loadAll();
    }
  } catch (e) {
    document.body.innerHTML = `<div class="empty">${ic('database')}<p>Database error: ${esc(e.message)}</p></div>`;
    return;
  }
  applyLang();
  render();
  hideSplash();
})();
function hideSplash() { const sp = $('#splash'); if (sp) { sp.style.opacity = 0; setTimeout(() => sp.remove(), 400); } }

/* ---------- Server connection UI ---------- */
function serverChip() {
  return `<div class="server-chip"><button data-act="serverSheet">${ic(Remote.on ? 'globe' : 'database', '', true)}<span>${Remote.on ? t('connectedTo') + ' <b class="ltr">' + esc(Remote.host()) + '</b>' : t('localMode')}</span>${ic('chevron', 'flip')}</button></div>`;
}
function renderOffline() {
  $('#app').innerHTML = `<div class="auth">${authTop()}${brandHTML()}
    <div class="empty">${ic('globe', '', true)}<h3>${t('serverUnreachable')}</h3><p class="muted ltr">${esc(Remote.url)}</p></div>
    <button class="btn primary block" data-act="retryServer">${ic('refresh')}${t('retry')}</button>
    <button class="btn ghost block" style="margin-top:10px" data-act="serverSheet">${ic('settings')}${t('changeServer')}</button></div>`;
}
ACTIONS.retryServer = () => location.reload();
ACTIONS.serverSheet = () => {
  const localAdmin = !Remote.on && S.user && isAdmin();
  const hasLocal = !Remote.on && S.data.users.some(u => u.role === 'admin');
  let probed = null;
  formSheet(t('serverMode'), `
    <p class="small muted" style="margin-top:0">${t('serverHint')}</p>
    ${Remote.on ? `<div class="card" style="margin-bottom:12px"><div class="small muted">${t('connectedTo')}</div><b class="ltr" style="display:block">${esc(Remote.url)}</b>${S.user ? `<div class="small muted" style="margin-top:4px">${t('syncNote')}</div>` : ''}</div>` : ''}
    ${fld(t('serverUrl'), `<input class="input ltr" name="url" required inputmode="url" autocapitalize="off" autocomplete="off" placeholder="https://app.example.com" value="${esc(Remote.url)}">`, t('serverUrlHint'))}
    <button type="button" class="btn sm" data-test>${ic('refresh')}${t('testConnection')}</button>
    <div id="probe" class="small" style="margin:10px 0"></div>
    <div id="mig" class="hidden">
      ${localAdmin || hasLocal ? `<label class="check"><input type="checkbox" name="migrate" ${localAdmin ? 'checked' : ''}> <span>${t('migrateData')}<br><span class="small muted">${t('migrateHint')}</span></span></label>` : ''}
      ${fld(t('setupCode'), `<input class="input ltr code" name="setupCode" autocomplete="off" autocapitalize="characters">`, t('setupCodeHint'))}
    </div>
    <div class="hint bad" id="fErr"></div>`, async (f, form) => {
    const errEl = form.querySelector('#fErr');
    try {
      const url = normServerUrl(f.url);
      if (Native && /^http:/i.test(url) && !/^http:\/\/(localhost|127\.)/.test(url)) { errEl.textContent = t('httpsRequired'); return false; }
      const r = probed && probed.url === url ? probed : await Remote.probe(url);
      if (!r.info.hasAdmin && f.migrate) {
        if (!f.setupCode) { errEl.textContent = t('setupCodeHint'); return false; }
        toast(t('uploading'), 'upload');
        const data = await DB.exportAll();
        await Remote.call('POST', '/api/setup', { setupCode: f.setupCode, data }, { auth: false, base: r.url, timeout: 180000 });
        toast(t('migrated'), 'check');
      }
      localStorage.removeItem('mp_local');
      Remote.connect(r.url);
    } catch (e) { errEl.textContent = e.code === 'offline' ? t('serverUnreachable') : errText(e); return false; }
  }, {
    submitLabel: t('connect'),
    extraFoot: Remote.on && !IS_COMPANION ? `<button class="btn ghost" data-act="useLocal">${t('useLocal')}</button>` : '',
    onMount(el, form) {
      const test = async () => {
        const p = el.querySelector('#probe');
        p.innerHTML = `<span class="muted">${t('checking')}</span>`;
        try {
          probed = await Remote.probe(form.url.value);
          p.innerHTML = `<span class="up">${ic('check', '', true)} ${t('serverOk')}: <b>${esc(probed.info.company || '—')}</b> · v${esc(probed.info.version)}</span>${probed.info.hasAdmin ? '' : `<br><span class="muted">${t('serverEmpty')}</span>`}`;
          el.querySelector('#mig').classList.toggle('hidden', !!probed.info.hasAdmin);
        } catch (e) { probed = null; p.innerHTML = `<span class="down">${ic('x', '', true)} ${e.code === 'offline' ? t('serverUnreachable') : errText(e)}</span>`; }
      };
      el.querySelector('[data-test]').onclick = test;
      if (form.url.value) test();
    }
  });
};
ACTIONS.useLocal = async () => { if (await confirmDlg(t('disconnectConfirm'), { danger: false })) Remote.disconnect(); };
