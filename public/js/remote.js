'use strict';
/* =====================================================================
   Shared-server mode. When a server URL is set, the same app talks to the
   company server: login, data, permissions and sale rules are enforced
   there, and changes sync between all devices. Without a URL the app keeps
   working fully offline on this device (IndexedDB).
   ===================================================================== */
const Remote = {
  url: (localStorage.getItem('mp_server') || '').replace(/\/+$/, ''),
  token: '', rev: 0, info: null, timer: null, peersAt: 0, busy: false, online: true,
  get on() { return !!this.url; },
  host() { try { return new URL(this.url).host; } catch (e) { return this.url; } },

  async call(method, path, body, { auth = true, timeout = 25000, base } = {}) {
    if (auth && typeof Offline !== 'undefined' && Offline.active) throw Object.assign(new Error('offlineMode'), { code: 'offlineMode' });
    const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      res = await fetch((base || this.url) + path, {
        method, cache: 'no-store', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', ...(auth && this.token ? { Authorization: 'Bearer ' + this.token } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch (e) {
      this.setOnline(false);
      throw Object.assign(new Error('offline'), { code: 'offline' });
    } finally { clearTimeout(tm); }
    this.setOnline(true);
    let j = {};
    try { j = await res.json(); } catch (e) { }
    if (!res.ok) {
      const err = Object.assign(new Error(j.error || 'http' + res.status), { code: j.error || 'serverError', status: res.status, data: j });
      if (res.status === 401 && auth && this.token && S.user) this.sessionLost(j.error);
      throw err;
    }
    return j;
  },
  setOnline(v) {
    if (this.online === v) return;
    this.online = v;
    document.body.dataset.off = t('offline');
    document.documentElement.classList.toggle('is-offline', !v);
  },

  /* Checks a server address; returns its public info */
  async probe(url) {
    url = normServerUrl(url);
    const j = await this.call('GET', '/api/status', undefined, { auth: false, base: url, timeout: 10000 });
    if (j.app !== 'marketing-pro') throw Object.assign(new Error('notServer'), { code: 'notServer' });
    return { url, info: j };
  },
  async refreshInfo(timeout) {
    this.info = await this.call('GET', '/api/status', undefined, { auth: false, timeout });
    Object.assign(S.meta, { company: this.info.company, currency: this.info.currency, allowSignup: this.info.allowSignup, demo: this.info.demo });
    return this.info;
  },
  connect(url) { localStorage.setItem('mp_server', url); location.replace(location.pathname + '#/'); location.reload(); },
  disconnect() { localStorage.removeItem('mp_server'); localStorage.setItem('mp_local', '1'); location.replace(location.pathname + '#/'); location.reload(); },

  /* ---------- auth ---------- */
  async session(j) {
    this.token = j.token; this.rev = 0; this.peersAt = 0;
    await this.pull(true);
    this.startSync();
    return S.data.users.find(u => u.id === j.user.id) || j.user;
  },
  /* authenticated binary download (receipt images) -> object URL */
  async blobUrl(path) {
    const res = await fetch(this.url + path, { cache: 'no-store', headers: this.token ? { Authorization: 'Bearer ' + this.token } : {} });
    if (!res.ok) throw Object.assign(new Error('http' + res.status), { code: res.status === 404 ? 'notFound' : 'serverError', status: res.status });
    return URL.createObjectURL(await res.blob());
  },
  async login(username, password) { return this.session(await this.call('POST', '/api/login', { username, password }, { auth: false })); },
  async register(f) { return this.session(await this.call('POST', '/api/register', f, { auth: false })); },
  async setup(body) { return this.call('POST', '/api/setup', body, { auth: false, timeout: 120000 }); },
  async logout() {
    const tk = this.token;
    this.token = ''; this.stopSync();
    for (const s of Object.keys(S.data)) S.data[s] = [];
    S.peers = null;
    if (tk) fetch(this.url + '/api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + tk } }).catch(() => { });
  },
  sessionLost(code) {
    this.token = ''; this.stopSync();
    if (S.user) { logout(); toast(t(code === 'accountSuspended' ? 'accountSuspended' : 'sessionExpired'), 'lock'); }
  },

  /* ---------- sync ---------- */
  async pull(full) {
    if (!this.token || this.busy) return false;
    this.busy = true;
    try {
      const wantPeers = S.user ? S.user.role !== 'admin' && Date.now() - this.peersAt > 300000 : !full;
      const j = await this.call('GET', `/api/sync?since=${full ? 0 : this.rev}${wantPeers ? '&peers=1' : ''}`);
      const changed = this.apply(j);
      if (j.peers) { S.peers = j.peers; this.peersAt = Date.now(); }
      return changed;
    } finally { this.busy = false; }
  },
  apply(j) {
    let changed = j.full;
    if (j.full) for (const s of Object.keys(S.data)) S.data[s] = j.data[s] || [];
    else for (const s of Object.keys(S.data)) {
      const del = new Set(j.deleted[s] || []), up = j.data[s] || [];
      if (del.size) { const n = S.data[s].length; S.data[s] = S.data[s].filter(x => !del.has(x.id)); changed = changed || n !== S.data[s].length; }
      for (const r of up) { const i = S.data[s].findIndex(x => x.id === r.id); if (i >= 0) S.data[s][i] = r; else S.data[s].push(r); changed = true; }
    }
    const metaRev = S.meta.rev;
    Object.assign(S.meta, j.meta || {});
    if (metaRev !== S.meta.rev) changed = true;
    let rebuild = false;
    if (j.me && S.user) {
      rebuild = JSON.stringify(S.user.perms || {}) !== JSON.stringify(j.me.perms || {}) || S.user.role !== j.me.role;
      const mine = S.data.users.find(u => u.id === j.me.id);
      S.user = mine || Object.assign(S.user, j.me);
    }
    this.rev = j.rev;
    if (rebuild) this.needRebuild = true;
    return changed || rebuild;
  },
  startSync() {
    this.stopSync();
    this.timer = setInterval(() => this.tick(), 15000);
  },
  stopSync() { clearInterval(this.timer); this.timer = null; },
  async tick() {
    if (!this.token) return;
    // in the background only the marketer app keeps checking (every minute) so it can notify
    if (document.hidden && (!IS_MARKETER_APP || Date.now() - (this.lastTick || 0) < 55000)) return;
    this.lastTick = Date.now();
    try {
      const changed = await this.pull(false);
      if (this.needRebuild) { this.needRebuild = false; await this.pull(true); }
      if (changed) { Feed.check(); if (!document.hidden) this.refreshView(); else this.pending = true; }
    } catch (e) { }
  },
  /* re-render only when the user is not in the middle of something */
  refreshView() {
    const busy = S.sheets.length || (document.activeElement && document.activeElement.matches('input, textarea, select'));
    if (busy) { this.pending = true; return; }
    this.pending = false;
    rerender(true);
  }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && Remote.on && Remote.token) { Remote.lastTick = 0; if (Remote.pending) Remote.refreshView(); Remote.tick(); } });
document.addEventListener('focusout', () => setTimeout(() => { if (Remote.pending && !S.sheets.length) Remote.refreshView(); }, 400));

function normServerUrl(u) {
  u = String(u || '').trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u;
}

/* IndexedDB replacement used in server mode: same interface as DB */
const RemoteDB = {
  STORES: DB.STORES,
  async open() { },
  async all() { return []; },
  async get() { return null; },
  async put(store, obj) {
    if (store === 'meta') { if (!isAdmin()) return; const r = await Remote.call('PUT', '/api/meta', obj); return r.meta; }
    const r = await Remote.call('PUT', `/api/data/${store}/${encodeURIComponent(obj.id)}`, obj);
    return r.record;
  },
  async del(store, id) { await Remote.call('DELETE', `/api/data/${store}/${encodeURIComponent(id)}`); },
  async clear(store) { await Remote.call('POST', '/api/apply', { clear: [store], keep: [S.user.id] }); },
  async bulkPut(store, arr) {
    for (let i = 0; i < arr.length; i += 1000) await Remote.call('POST', '/api/apply', { put: { [store]: arr.slice(i, i + 1000) } }, { timeout: 120000 });
  },
  async clearAll() { await Remote.call('POST', '/api/apply', { clear: DB.STORES.filter(s => s !== 'meta'), keep: [S.user.id] }); },
  async exportAll() { return Remote.call('GET', '/api/backup'); },
  async importAll(json) {
    if (!json || !json.data || json.app !== 'marketing-pro') throw new Error('invalid');
    const { meta, ...data } = json.data;
    await Remote.call('POST', '/api/apply', { clear: DB.STORES.filter(s => s !== 'meta'), put: data, secrets: json.secrets, meta: Array.isArray(meta) ? meta.find(m => m.id === 'settings') || meta[0] : meta }, { timeout: 180000 });
  }
};

/* Turns server error codes into readable messages */
function errText(e) {
  if (!e) return t('serverError');
  if (!e.code && e.message) return t('serverError') + ': ' + e.message;
  if (e.code === 'conditionsNotMet' && e.data && e.data.failed) return t('conditionsNotMet') + ': ' + e.data.failed.map(k => t(k)).join('، ');
  const k = e.code || '';
  return I18N[S.prefs.lang][k] || I18N.en[k] ? t(k, e.data || {}) : t('serverError') + (k ? ` (${k})` : '');
}
window.addEventListener('unhandledrejection', ev => {
  const e = ev.reason;
  if (!e || !(e.code || e.status)) return;
  ev.preventDefault();
  toast(errText(e), e.code === 'offline' ? 'globe' : 'x');
});
