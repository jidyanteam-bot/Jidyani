'use strict';
/* =====================================================================
   Marketing Pro — shared server
   Zero-dependency Node.js (>= 22.13) server: HTTP API + SQLite storage.
   Every rule that matters (login, roles, permissions, sale conditions,
   code uniqueness, order numbers) is enforced here, not on the device.
   ===================================================================== */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const ReceiptCore = require('./lib/receipt-core');
const StockCore = require('./lib/stock-core');
const { createPush } = require('./lib/push');

const VERSION = '1.4.0';
const PORT = +process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUBLIC_DIR = path.resolve(process.env.PUBLIC_DIR || path.join(__dirname, 'public'));
const SESSION_HOURS = +process.env.SESSION_HOURS || 12;
const ORIGINS = (process.env.CORS_ORIGINS || '*').split(',').map(s => s.trim()).filter(Boolean);
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const RECEIPT_MODEL = 'claude-opus-5-5';
const RECEIPT_AI = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const RECEIPT_MAX_BYTES = 6 * 1024 * 1024;
const RECEIPTS_PER_HOUR = +process.env.RECEIPTS_PER_HOUR || 30;

const STORES = ['users', 'coupons', 'customers', 'orders', 'payouts', 'campaigns', 'products', 'stockMoves'];
const PERMS = ['viewReports', 'exportReports', 'aiInsights', 'editCode', 'createCodes', 'recordSales', 'viewCustomers'];
const DEFAULT_PERMS = { viewReports: true, exportReports: true, aiInsights: true, editCode: true, createCodes: false, recordSales: true, viewCustomers: false };
const PAY_BANKS = ['bok', 'faisal', 'omdurman', 'khartoumIslamic', 'blueNile', 'baraka', 'tadamon', 'sfb', 'shamal', 'saudiSudanese', 'animal', 'farmers', 'workers', 'savings', 'agric', 'alnile', 'mashreq', 'other'];
const ORDER_STATUS = ['completed', 'pending', 'refunded', 'rejected'];
const CODE_RE = /^[A-Z0-9]{7}$/;
const USER_RE = /^[a-z0-9_.]{3,20}$/;
const MIN_PW = 6;
const ROLES_ALL = ['admin', 'marketer', 'supplier', 'buyer'];
const SHOP_PAY_DEFAULT = { bank: 'bok', bankName: 'بنك الخرطوم — بنكك', account: '2601284', holder: 'سامر عوض الماحي', branch: 'الكدرو', note: '' };
const PRODUCT_IMG_MAX = 6, PRODUCT_IMG_BYTES = 4 * 1024 * 1024;

/* ---------------- Storage ---------------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
// In containers a mounted disk is often owned by root: when started as root, hand the data
// folder to an unprivileged user (RUN_AS, default "node") and drop root before opening anything.
if (process.getuid && process.getuid() === 0 && process.env.RUN_AS !== 'root') {
  const name = process.env.RUN_AS || 'node';
  let ids = null;
  try { const line = fs.readFileSync('/etc/passwd', 'utf8').split('\n').find(l => l.startsWith(name + ':')); if (line) { const p = line.split(':'); ids = { uid: +p[2], gid: +p[3] }; } } catch { /* no passwd file */ }
  if (ids) {
    const own = d => { fs.chownSync(d, ids.uid, ids.gid); for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); e.isDirectory() ? own(f) : fs.chownSync(f, ids.uid, ids.gid); } };
    own(DATA_DIR);
    process.setgroups([ids.gid]); process.setgid(ids.gid); process.setuid(ids.uid);
  }
}
const db = new DatabaseSync(path.join(DATA_DIR, 'marketing.db'));
db.exec(`
  PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = OFF;
  CREATE TABLE IF NOT EXISTS records (store TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, data TEXT, PRIMARY KEY (store, id));
  CREATE INDEX IF NOT EXISTS records_rev ON records (rev);
  CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS secrets (user_id TEXT PRIMARY KEY, kind TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, ip TEXT);
  CREATE TABLE IF NOT EXISTS receipts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, order_id TEXT, mime TEXT NOT NULL, data BLOB NOT NULL, sha256 TEXT NOT NULL, extracted TEXT, ai_error TEXT, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS receipts_sha ON receipts (sha256);
  CREATE INDEX IF NOT EXISTS receipts_order ON receipts (order_id);
  CREATE TABLE IF NOT EXISTS product_images (id TEXT PRIMARY KEY, product_id TEXT NOT NULL, user_id TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS product_images_p ON product_images (product_id);
  CREATE TABLE IF NOT EXISTS push_tokens (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'ar', updated INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS push_user ON push_tokens (user_id);
  CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL, store TEXT, rec_id TEXT, ip TEXT, detail TEXT);
`);
const Q = {
  upsert: db.prepare('INSERT INTO records (store, id, rev, deleted, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT (store, id) DO UPDATE SET rev = excluded.rev, deleted = excluded.deleted, data = excluded.data'),
  since: db.prepare('SELECT store, id, deleted, data FROM records WHERE rev > ? ORDER BY rev'),
  kvGet: db.prepare('SELECT value FROM kv WHERE key = ?'),
  kvSet: db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
  secGet: db.prepare('SELECT * FROM secrets WHERE user_id = ?'),
  secSet: db.prepare('INSERT INTO secrets (user_id, kind, salt, hash) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO UPDATE SET kind = excluded.kind, salt = excluded.salt, hash = excluded.hash'),
  secDel: db.prepare('DELETE FROM secrets WHERE user_id = ?'),
  secAll: db.prepare('SELECT * FROM secrets'),
  sesNew: db.prepare('INSERT INTO sessions (token, user_id, created, expires, ip) VALUES (?, ?, ?, ?, ?)'),
  sesGet: db.prepare('SELECT * FROM sessions WHERE token = ?'),
  sesTouch: db.prepare('UPDATE sessions SET expires = ? WHERE token = ?'),
  sesDel: db.prepare('DELETE FROM sessions WHERE token = ?'),
  sesDelUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
  sesDelUserExcept: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?'),
  sesPurge: db.prepare('DELETE FROM sessions WHERE expires < ?'),
  rcNew: db.prepare('INSERT INTO receipts (id, user_id, order_id, mime, data, sha256, extracted, ai_error, created) VALUES (?, ?, NULL, ?, ?, ?, NULL, NULL, ?)'),
  rcGet: db.prepare('SELECT id, user_id, order_id, mime, sha256, extracted, ai_error, created FROM receipts WHERE id = ?'),
  rcImg: db.prepare('SELECT mime, data, user_id, order_id FROM receipts WHERE id = ?'),
  rcBySha: db.prepare('SELECT id, user_id, order_id, extracted, ai_error FROM receipts WHERE sha256 = ?'),
  rcSetEx: db.prepare('UPDATE receipts SET extracted = ?, ai_error = ? WHERE id = ?'),
  rcLink: db.prepare('UPDATE receipts SET order_id = ? WHERE id = ?'),
  rcDelOrder: db.prepare('DELETE FROM receipts WHERE order_id = ?'),
  rcDelAllLinked: db.prepare('DELETE FROM receipts WHERE order_id IS NOT NULL'),
  rcPurge: db.prepare('DELETE FROM receipts WHERE order_id IS NULL AND created < ?'),
  rcCountUser: db.prepare('SELECT COUNT(*) AS n FROM receipts WHERE user_id = ? AND created > ?'),
  ptSet: db.prepare('INSERT INTO push_tokens (token, user_id, lang, updated) VALUES (?, ?, ?, ?) ON CONFLICT (token) DO UPDATE SET user_id = excluded.user_id, lang = excluded.lang, updated = excluded.updated'),
  ptDel: db.prepare('DELETE FROM push_tokens WHERE token = ?'),
  ptDelUser: db.prepare('DELETE FROM push_tokens WHERE user_id = ?'),
  ptOf: db.prepare('SELECT token, lang FROM push_tokens WHERE user_id = ?'),
  piNew: db.prepare('INSERT INTO product_images (id, product_id, user_id, mime, data, created) VALUES (?, ?, ?, ?, ?, ?)'),
  piGet: db.prepare('SELECT product_id, mime, data FROM product_images WHERE id = ?'),
  piDel: db.prepare('DELETE FROM product_images WHERE id = ?'),
  piDelProduct: db.prepare('DELETE FROM product_images WHERE product_id = ?'),
  audit: db.prepare('INSERT INTO audit (ts, user_id, action, store, rec_id, ip, detail) VALUES (?, ?, ?, ?, ?, ?, ?)')
};
const kvGet = k => { const r = Q.kvGet.get(k); return r ? r.value : null; };
const kvSet = (k, v) => Q.kvSet.run(k, v);

const mem = Object.fromEntries(STORES.map(s => [s, new Map()]));
for (const r of db.prepare('SELECT store, id, data FROM records WHERE deleted = 0').all()) if (mem[r.store]) mem[r.store].set(r.id, JSON.parse(r.data));
const defaultMeta = () => ({ id: 'settings', company: '', currency: 'USD', defaultDiscount: 10, defaultCommission: 10, allowSignup: true, nextOrderNo: 10001, demo: false, saleRules: { minAmount: 0, maxAmount: 0, maxDays: 7, dailyLimit: 0, requireReceipt: true }, receiptAccounts: '', shopOpen: true, shopPay: { ...SHOP_PAY_DEFAULT } });
let meta = Object.assign(defaultMeta(), JSON.parse(kvGet('meta') || '{}'));
let rev = Math.max(db.prepare('SELECT MAX(rev) AS m FROM records').get().m || 0, +kvGet('rev') || 0);

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  const snapshot = { rev, meta: JSON.stringify(meta), touched: [] };
  try { const r = fn(snapshot); db.exec('COMMIT'); return r; }
  catch (e) {
    db.exec('ROLLBACK');
    // restore in-memory state touched during the failed transaction
    rev = snapshot.rev; meta = JSON.parse(snapshot.meta);
    for (const [store, id, prev] of snapshot.touched.reverse()) prev ? mem[store].set(id, prev) : mem[store].delete(id);
    throw e;
  }
}
let curTx = null;
function writeRec(store, rec) {
  rev++;
  touchStock(store, mem[store].get(rec.id), rec);
  if (curTx) curTx.touched.push([store, rec.id, mem[store].get(rec.id)]);
  Q.upsert.run(store, rec.id, rev, 0, JSON.stringify(rec));
  mem[store].set(rec.id, rec);
  kvSet('rev', String(rev));
  return rec;
}
function delRec(store, id) {
  if (!mem[store].has(id)) return;
  rev++;
  touchStock(store, mem[store].get(id), null);
  if (curTx) curTx.touched.push([store, id, mem[store].get(id)]);
  Q.upsert.run(store, id, rev, 1, null);
  mem[store].delete(id);
  kvSet('rev', String(rev));
}
function saveMeta() { rev++; meta.rev = rev; kvSet('meta', JSON.stringify(meta)); kvSet('rev', String(rev)); }
function inTx(fn) {
  let out;
  try { out = tx(s => { curTx = s; try { const r = fn(); flushStock(); return r; } finally { curTx = null; } }); }
  catch (e) { dirtyStock.clear(); stockNotes = []; throw e; }
  const notes = stockNotes; stockNotes = [];
  for (const n of notes) notifyUser(...n);
  return out;
}

/* ---------------- Stock: products are recomputed after every write that touches them ---------------- */
const dirtyStock = new Set();
let stockNotes = [], flushing = false, quietStock = false;
function touchStock(store, prev, rec) {
  if (flushing) return;
  if (store === 'orders') {
    for (const id of StockCore.productIds(prev)) dirtyStock.add(id);
    const sold = rec && rec.status === 'completed' && (!prev || prev.status !== 'completed');
    for (const l of StockCore.linesOf(rec)) {
      dirtyStock.add(l.productId);
      const p = mem.products.get(l.productId);
      if (!quietStock && sold && p && p.supplierId) stockNotes.push([p.supplierId, 'sold', { name: p.name, q: l.qty, amount: fmtAmt(l.unitPrice * l.qty) }, 'product:' + p.id]);
    }
  } else if (store === 'stockMoves') { const m = rec || prev; if (m && m.productId) dirtyStock.add(m.productId); }
  else if (store === 'products' && rec) dirtyStock.add(rec.id);
}
function flushStock() {
  if (!dirtyStock.size) return;
  const ids = new Set(dirtyStock); dirtyStock.clear();
  const t = StockCore.tally([...mem.orders.values()].filter(o => StockCore.productIds(o).some(id => ids.has(id))), [...mem.stockMoves.values()].filter(m => ids.has(m.productId)));
  flushing = true;
  try {
    for (const id of ids) {
      const p = mem.products.get(id); if (!p) continue;
      const f = StockCore.fields(p, t.get(id));
      if (Object.keys(f).every(k => p[k] === f[k])) continue;
      writeRec('products', { ...p, ...f });
      if (!quietStock && p.supplierId && f.stockState !== p.stockState && (f.stockState === 'low' || f.stockState === 'out'))
        stockNotes.push([p.supplierId, f.stockState === 'out' ? 'outOfStock' : 'lowStock', { name: p.name, n: f.available, level: +p.reorderLevel || 0 }, 'product:' + p.id]);
    }
  } finally { flushing = false; }
}

/* ---------------- Passwords & sessions ---------------- */
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? rej(e) : res(k.toString('hex'))));
const legacyHash = (pw, salt) => crypto.createHash('sha256').update(salt + '::' + pw).digest('hex');
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
async function setPassword(userId, pw) { const salt = crypto.randomBytes(16).toString('hex'); Q.secSet.run(userId, 'scrypt', salt, await scrypt(pw, salt)); }
async function verifyPassword(userId, pw) {
  const s = Q.secGet.get(userId);
  if (!s) { await scrypt(pw, 'dummy-salt-for-timing'); return false; }
  if (s.kind === 'scrypt') return safeEq(await scrypt(pw, s.salt), s.hash);
  // legacy hashes from on-device data: accept once, then upgrade to scrypt
  if (safeEq(legacyHash(pw, s.salt), s.hash)) { await setPassword(userId, pw); return true; }
  return false;
}
const tokenHash = tk => crypto.createHash('sha256').update(tk).digest('hex');
function newSession(userId, ip) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  Q.sesNew.run(tokenHash(token), userId, now, now + SESSION_HOURS * 3600e3, ip);
  return token;
}
setInterval(() => Q.sesPurge.run(Date.now()), 3600e3).unref();

/* login throttling: 8 failures per username+ip in 15 minutes */
const fails = new Map();
const throttleKey = (ip, u) => ip + '|' + u;
function throttled(ip, u) { const f = fails.get(throttleKey(ip, u)); return f && f.n >= 8 && Date.now() - f.t < 15 * 60e3; }
function failed(ip, u) { const k = throttleKey(ip, u), f = fails.get(k); fails.set(k, f && Date.now() - f.t < 15 * 60e3 ? { n: f.n + 1, t: f.t } : { n: 1, t: Date.now() }); }
setInterval(() => { const now = Date.now(); for (const [k, f] of fails) if (now - f.t > 15 * 60e3) fails.delete(k); }, 600e3).unref();

/* ---------------- Setup code ---------------- */
const activeAdmins = () => [...mem.users.values()].filter(u => u.role === 'admin' && u.status !== 'suspended');
const hasAdmin = () => activeAdmins().length > 0;
let SETUP_CODE = process.env.SETUP_CODE || '';
function ensureSetupCode() {
  if (hasAdmin() || process.env.SETUP_CODE) return;
  const file = path.join(DATA_DIR, 'setup-code.txt');
  SETUP_CODE = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : crypto.randomBytes(5).toString('hex').toUpperCase();
  fs.writeFileSync(file, SETUP_CODE + '\n', { mode: 0o600 });
  console.log(`\n  ┌──────────────────────────────────────────┐\n  │  First-time setup code: ${SETUP_CODE.padEnd(17)}│\n  │  (also saved in ${'data/setup-code.txt'.padEnd(25)}│\n  └──────────────────────────────────────────┘\n`);
}

/* ---------------- Helpers ---------------- */
class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }
const E = (status, code, extra) => new HttpError(status, code, extra);
const nowISO = () => new Date().toISOString();
const round2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const normRef = r => String(r || '').toUpperCase().replace(/[\s\-_./]/g, '');
const str = (v, max = 500) => String(v ?? '').slice(0, max);
const uid = () => crypto.randomUUID();
const sanitizeUser = u => { if (!u) return u; const { password, salt, ...rest } = u; return rest; };
const permsOf = u => Object.assign({}, DEFAULT_PERMS, u.perms);
const can = (u, p) => u.role === 'admin' || (u.role === 'marketer' && !!permsOf(u)[p]);
const codeTaken = (code, exceptId) => [...mem.coupons.values()].some(c => c.code === code && c.id !== exceptId);
/* A transaction number is a duplicate only at the same bank: banks number their transfers independently */
const refTaken = (ref, bank, exceptId) => { ref = normRef(ref); return !!ref && [...mem.orders.values()].some(o => o.id !== exceptId && o.status !== 'rejected' && normRef(o.transferRef) === ref && ReceiptCore.sameBank(o.payBank, bank)); };
const audit = (user, action, store, id, ip, detail) => Q.audit.run(nowISO(), user ? user.id : null, action, store || null, id || null, ip || null, detail ? JSON.stringify(detail).slice(0, 2000) : null);

function couponState(c) {
  if (!c || !c.active) return 'inactive';
  const m = mem.users.get(c.marketerId);
  if (m && m.status !== 'active') return 'ownerSuspended';
  if (c.expiresAt && +new Date(c.expiresAt) < Date.now()) return 'expired';
  if (c.maxUses && [...mem.orders.values()].filter(o => o.couponId === c.id && o.status !== 'refunded' && o.status !== 'rejected').length >= c.maxUses) return 'exhausted';
  return 'active';
}
function priceFromPaid(paid, coupon) {
  paid = round2(+paid || 0);
  const sub = coupon.discountType === 'percent' ? (coupon.discountValue < 100 ? paid / (1 - coupon.discountValue / 100) : paid) : paid + (+coupon.discountValue || 0);
  const subtotal = round2(sub);
  const m = mem.users.get(coupon.marketerId);
  const rate = coupon.commissionRate !== '' && coupon.commissionRate != null ? +coupon.commissionRate : (m ? +m.commissionRate || 0 : 0);
  return { subtotal, total: paid, discount: round2(subtotal - paid), rate, commission: round2(paid * rate / 100) };
}

/* ---------------- Data scope (who sees what) ---------------- */
function scopeFor(user) {
  if (user.role === 'admin') return { see: () => true, clean: (s, r) => s === 'users' ? sanitizeUser(r) : r };
  if (user.role === 'supplier') {
    const me = user.id, mine = new Set([...mem.products.values()].filter(p => p.supplierId === me).map(p => p.id));
    const see = (s, r) => s === 'users' ? r.id === me : s === 'products' ? r.supplierId === me : s === 'stockMoves' ? mine.has(r.productId) : s === 'orders' ? StockCore.productIds(r).some(id => mine.has(id)) : false;
    // a supplier sees how much of their stock moved (their own lines only), never the buyer, marketer or commission
    const clean = (s, r) => s === 'users' ? sanitizeUser(r)
      : s === 'orders' ? { id: r.id, number: r.number, lines: StockCore.linesOf(r).filter(l => mine.has(l.productId)).map(l => ({ productId: l.productId, qty: l.qty, unitPrice: l.unitPrice })), source: r.source === 'shop' ? 'shop' : 'marketer', status: r.status, createdAt: r.createdAt, submittedAt: r.submittedAt, updatedAt: r.updatedAt }
      : r;
    return { see, clean };
  }
  if (user.role === 'buyer') {
    const me = user.id;
    const see = (s, r) => s === 'users' ? r.id === me : s === 'products' ? productListed(r) : s === 'orders' ? r.buyerId === me : false;
    const clean = (s, r) => {
      if (s === 'users') return sanitizeUser(r);
      if (s === 'products') { const { cost, supplierNote, supplierId, received, reserved, soldValue, ...p } = r; return p; }
      if (s === 'orders') return buyerOrder(r);
      return r;
    };
    return { see, clean };
  }
  const me = user.id, full = can(user, 'viewCustomers');
  const myOrders = [...mem.orders.values()].filter(o => o.marketerId === me);
  const mine = new Set(myOrders.map(o => o.customerId));
  const entered = new Set(myOrders.filter(o => o.createdBy === me).map(o => o.customerId));
  const see = (s, r) => s === 'users' ? r.id === me
    : s === 'coupons' || s === 'orders' || s === 'payouts' ? r.marketerId === me
    : s === 'customers' ? mine.has(r.id) || r.marketerId === me
    : s === 'products' ? productListed(r)
    : false;
  const clean = (s, r) => {
    if (s === 'users') return sanitizeUser(r);
    if (s === 'products') { const { cost, supplierNote, ...p } = r; return p; }
    if (s === 'customers' && !full && !entered.has(r.id)) return { id: r.id, name: String(r.name || '').split(/\s+/)[0], marketerId: r.marketerId, createdAt: r.createdAt, updatedAt: r.updatedAt };
    if (s === 'orders' && r.createdBy !== me) { const { note, buyerAddress, ...o } = r; return o; }
    return r;
  };
  return { see, clean };
}
const publicMeta = () => ({ company: meta.company, currency: meta.currency, allowSignup: !!meta.allowSignup, demo: !!meta.demo });
/* what a buyer sees of an order: no marketer, commission or internal receipt checks */
function buyerOrder(r) {
  const keep = ['id', 'number', 'lines', 'items', 'subtotal', 'discount', 'total', 'couponCode', 'status', 'rejectReason', 'createdAt', 'submittedAt', 'updatedAt', 'verifiedAt', 'buyerId', 'buyerName', 'buyerPhone', 'buyerAddress', 'buyerCity', 'note', 'payBank', 'transferRef', 'transferAt', 'receiptId', 'source'];
  const o = Object.fromEntries(keep.filter(k => k in r).map(k => [k, r[k]]));
  if (Array.isArray(o.lines)) o.lines = o.lines.map(l => ({ productId: l.productId, name: l.name, qty: l.qty, unitPrice: l.unitPrice }));
  return o;
}
const shopPay = () => Object.assign({}, SHOP_PAY_DEFAULT, meta.shopPay);
function metaFor(user) {
  if (user.role === 'admin') return meta;
  if (user.role === 'buyer') { const R = meta.saleRules || {}; return { id: 'settings', company: meta.company, currency: meta.currency, demo: !!meta.demo, shopPay: shopPay(), saleRules: { maxDays: R.maxDays || 7, requireReceipt: R.requireReceipt !== false } }; }
  const { nextOrderNo, ...m } = meta; return m;
}
/* a product marketers can sell: active, and its supplier (if any) is active */
function productListed(p) {
  if (!p || p.active === false) return false;
  const s = p.supplierId && mem.users.get(p.supplierId);
  return !p.supplierId || !!(s && s.status === 'active');
}
/* anonymised daily totals so marketers can see their rank without seeing others */
function peersFor(user) {
  const act = new Set([...mem.users.values()].filter(u => u.role === 'marketer' && u.status === 'active').map(u => u.id));
  const alias = new Map([...act].map((id, i) => [id, id === user.id ? 'me' : 'p' + i]));
  const agg = new Map();
  for (const o of mem.orders.values()) {
    if (o.status !== 'completed' || !act.has(o.marketerId)) continue;
    const k = alias.get(o.marketerId) + '|' + String(o.createdAt).slice(0, 10);
    agg.set(k, (agg.get(k) || 0) + (+o.total || 0));
  }
  return { ids: [...alias.values()], days: [...agg].map(([k, n]) => { const [p, d] = k.split('|'); return [p, d, round2(n)]; }) };
}
function snapshot(user, since) {
  const { see, clean } = scopeFor(user);
  const data = {}, deleted = {};
  STORES.forEach(s => { data[s] = []; deleted[s] = []; });
  if (!since) {
    for (const s of STORES) for (const r of mem[s].values()) if (see(s, r)) data[s].push(clean(s, r));
  } else {
    for (const row of Q.since.all(since)) {
      if (!mem[row.store]) continue;
      const r = row.deleted ? null : JSON.parse(row.data);
      if (r && see(row.store, r)) data[row.store].push(clean(row.store, r));
      else deleted[row.store].push(row.id); // removed, or moved out of this user's scope
    }
  }
  return { rev, full: !since, data, deleted, meta: metaFor(user), me: sanitizeUser(mem.users.get(user.id)) };
}

/* ---------------- Record policy ---------------- */
const MARKETER_PROFILE_FIELDS = ['company', 'businessType', 'name', 'phone', 'email', 'whatsapp', 'age', 'gender', 'nationalId', 'nationality', 'city', 'address', 'platform', 'followers', 'handle', 'bankName', 'accountName', 'accountNumber', 'iban'];

async function adminPut(user, store, id, body) {
  const prev = mem[store].get(id);
  const rec = { ...body, id, updatedAt: nowISO(), createdAt: (prev && prev.createdAt) || body.createdAt || nowISO() };
  if (store === 'users') {
    rec.username = String(rec.username || '').trim().toLowerCase();
    if (!USER_RE.test(rec.username)) throw E(400, 'usernameInvalid');
    if ([...mem.users.values()].some(u => u.username === rec.username && u.id !== id)) throw E(409, 'usernameTaken');
    if (!ROLES_ALL.includes(rec.role)) throw E(400, 'invalid');
    rec.status = ['active', 'suspended'].includes(rec.status) ? rec.status : 'active';
    if (rec.role === 'marketer') rec.perms = Object.fromEntries(PERMS.map(p => [p, !!Object.assign({}, DEFAULT_PERMS, rec.perms)[p]]));
    if (id === user.id && (rec.role !== 'admin' || rec.status !== 'active')) throw E(400, 'cannotDemoteSelf');
    const legacy = rec.password && rec.salt ? { salt: String(rec.salt), hash: String(rec.password) } : null;
    const plain = typeof body.newPassword === 'string' ? body.newPassword : null;
    if (plain && DEMO_MODE) throw E(403, 'demoLocked');
    delete rec.password; delete rec.salt; delete rec.newPassword;
    if (!prev && !legacy && !plain) throw E(400, 'passwordRequired');
    if (plain && plain.length < MIN_PW) throw E(400, 'passwordShort');
    const r = inTx(() => {
      writeRec('users', rec);
      if (!activeAdmins().length) throw E(400, 'lastAdmin');
      if (prev && prev.role === 'supplier' && prev.status !== rec.status) for (const p of mem.products.values()) if (p.supplierId === id) writeRec('products', { ...p }); // re-sync to marketers
      if (prev && prev.role === 'supplier' && rec.role !== 'supplier' && [...mem.products.values()].some(p => p.supplierId === id)) throw E(409, 'supplierHasProducts');
      if (legacy) Q.secSet.run(id, 'legacy', legacy.salt, legacy.hash);
      if (rec.status === 'suspended' || (prev && legacy)) Q.sesDelUser.run(id);
      return rec;
    });
    if (plain) { await setPassword(id, plain); if (prev) Q.sesDelUser.run(id); }
    return sanitizeUser(r);
  }
  if (store === 'coupons') {
    rec.code = normCode(rec.code);
    if (!CODE_RE.test(rec.code)) throw E(400, 'codeRule');
    if (codeTaken(rec.code, id)) throw E(409, 'codeTaken');
  }
  if (store === 'products') return productPut(user, id, body);
  if (store === 'stockMoves') throw E(400, 'useStockRoute');
  if (store === 'orders') {
    if (!ORDER_STATUS.includes(rec.status)) throw E(400, 'invalid');
    if (Array.isArray(rec.lines) && rec.lines.length) { // a cart order from the shop: every line is checked
      delete rec.productId; delete rec.qty; delete rec.unitPrice;
      rec.lines = rec.lines.slice(0, 50).map(l => {
        const p = mem.products.get(String(l && l.productId));
        if (!p) throw E(400, 'c_product');
        return { productId: p.id, name: str(l.name || p.name, 200), qty: Math.max(1, Math.floor(+l.qty || 1)), unitPrice: l.unitPrice == null || l.unitPrice === '' ? +p.price || 0 : +l.unitPrice || 0, supplierId: p.supplierId || '' };
      });
      if (StockCore.effect(rec)) for (const id of StockCore.productIds(rec)) {
        const p = mem.products.get(id);
        if (!StockCore.canTake(p, StockCore.qtyFor(rec, id), prev)) throw E(409, 'c_stock', { available: p.available, name: p.name });
      }
    } else if (rec.productId) {
      delete rec.lines;
      const p = mem.products.get(rec.productId);
      if (!p) throw E(400, 'c_product');
      rec.qty = Math.max(1, Math.floor(+rec.qty || 1));
      if (rec.unitPrice == null || rec.unitPrice === '') rec.unitPrice = +p.price || 0;
      rec.supplierId = p.supplierId || '';
      if (StockCore.effect(rec) && !StockCore.canTake(p, rec.qty, prev)) throw E(409, 'c_stock', { available: p.available });
    } else { delete rec.qty; delete rec.unitPrice; delete rec.supplierId; delete rec.lines; }
    rec.transferRef = normRef(rec.transferRef);
    if (rec.transferRef && rec.status !== 'rejected' && refTaken(rec.transferRef, rec.payBank, id)) throw E(409, 'c_refDup');
    return inTx(() => {
      if (prev) rec.number = prev.number;
      else { rec.number = meta.nextOrderNo++; saveMeta(); }
      return writeRec('orders', rec);
    });
  }
  return inTx(() => writeRec(store, rec));
}

function marketerPut(user, store, id, body) {
  const prev = mem[store].get(id);
  if (store === 'users') {
    if (id !== user.id) throw E(403, 'noPermission');
    const rec = { ...prev, updatedAt: nowISO() };
    for (const k of MARKETER_PROFILE_FIELDS) if (k in body) rec[k] = k === 'age' || k === 'followers' ? (+body[k] || '') : str(body[k], 300);
    if (!String(rec.name || '').trim()) throw E(400, 'invalid');
    return inTx(() => sanitizeUser(writeRec('users', rec)));
  }
  if (store === 'products' && user.role === 'supplier') return productPut(user, id, body);
  if (store === 'coupons' && user.role === 'marketer') {
    const code = normCode(body.code);
    if (!CODE_RE.test(code)) throw E(400, 'codeRule');
    if (codeTaken(code, id)) throw E(409, 'codeTaken');
    if (prev) {
      if (prev.marketerId !== user.id || !can(user, 'editCode')) throw E(403, 'noPermission');
      return inTx(() => writeRec('coupons', { ...prev, code, updatedAt: nowISO() }));
    }
    if (!can(user, 'createCodes')) throw E(403, 'noPermission');
    return inTx(() => writeRec('coupons', { id, code, marketerId: user.id, discountType: 'percent', discountValue: +meta.defaultDiscount || 0, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true, createdAt: nowISO(), updatedAt: nowISO() }));
  }
  throw E(403, 'noPermission');
}

function removeRecord(user, store, id) {
  const prev = mem[store].get(id);
  if (!prev) return;
  if (store === 'products') return removeProduct(user, prev);
  if (user.role !== 'admin') {
    const own = store === 'orders' && prev.status === 'pending' && ((user.role === 'marketer' && prev.marketerId === user.id && prev.createdBy === user.id) || (user.role === 'buyer' && prev.buyerId === user.id));
    if (!own) throw E(403, 'noPermission');
    return inTx(() => { delRec(store, id); Q.rcDelOrder.run(id); });
  }
  if (store === 'users' && id === user.id) throw E(400, 'cannotDeleteSelf');
  if (store === 'users' && [...mem.products.values()].some(p => p.supplierId === id)) throw E(409, 'supplierHasProducts');
  inTx(() => {
    delRec(store, id);
    if (store === 'orders') Q.rcDelOrder.run(id);
    if (store === 'users') { if (!activeAdmins().length) throw E(400, 'lastAdmin'); Q.secDel.run(id); Q.sesDelUser.run(id); Q.ptDelUser.run(id); }
  });
}

/* ---------------- Products (suppliers and admin) ---------------- */
const num = (v, min = 0, max = 1e9) => Math.min(max, Math.max(min, +v || 0));
const int = (v, min = 0, max = 1e9) => Math.floor(num(v, min, max));
function productPut(user, id, body) {
  const prev = mem.products.get(id);
  if (user.role === 'supplier' && prev && prev.supplierId !== user.id) throw E(403, 'noPermission');
  if (user.role !== 'admin' && user.role !== 'supplier') throw E(403, 'noPermission');
  let supplierId = user.role === 'supplier' ? user.id : (body.supplierId === undefined && prev ? prev.supplierId : String(body.supplierId || ''));
  if (supplierId) { const su = mem.users.get(supplierId); if (!su || su.role !== 'supplier') throw E(400, 'invalid'); }
  const name = str(body.name, 120).trim();
  if (name.length < 2) throw E(400, 'p_nameWhy');
  const specs = (Array.isArray(body.specs) ? body.specs : []).slice(0, 30).map(x => [str(x && x[0], 60).trim(), str(x && x[1], 200).trim()]).filter(x => x[0] && x[1]);
  const t = nowISO();
  const rec = {
    ...(prev || { received: 0, reserved: 0, sold: 0, soldValue: 0, available: 0, stockState: 'out', images: [] }),
    id, supplierId, name, sku: str(body.sku, 40).trim(), category: str(body.category, 60).trim(),
    kind: body.kind === 'service' ? 'service' : 'product', unit: str(body.unit, 20).trim(),
    price: Math.round(num(body.price) * 100) / 100, cost: Math.round(num(body.cost) * 100) / 100, compareAt: num(body.compareAt) > num(body.price) ? Math.round(num(body.compareAt) * 100) / 100 : 0,
    description: str(body.description, 2000), specs,
    reorderLevel: int(body.reorderLevel, 0, 1e6), reorderQty: int(body.reorderQty, 0, 1e6),
    trackStock: body.trackStock !== false, active: body.active !== false,
    createdAt: (prev && prev.createdAt) || t, updatedAt: t
  };
  const initial = !prev ? int(body.initialStock, 0, 1e6) : 0;
  return inTx(() => {
    writeRec('products', rec);
    if (initial && rec.trackStock) writeRec('stockMoves', { id: uid(), productId: id, supplierId, type: 'restock', qty: initial, note: '', by: user.id, byName: user.name, at: t, createdAt: t, updatedAt: t });
    return rec;
  }) && mem.products.get(id);
}
function removeProduct(user, p) {
  if (user.role !== 'admin' && !(user.role === 'supplier' && p.supplierId === user.id)) throw E(403, 'noPermission');
  if ([...mem.orders.values()].some(o => StockCore.productIds(o).includes(p.id))) throw E(409, 'productInUse');
  inTx(() => { for (const m of [...mem.stockMoves.values()]) if (m.productId === p.id) delRec('stockMoves', m.id); delRec('products', p.id); Q.piDelProduct.run(p.id); });
}
const ownsProduct = (user, p) => p && (user.role === 'admin' || (user.role === 'supplier' && p.supplierId === user.id));

/* ---------------- Sale conditions (server-side, authoritative) ---------------- */
function checkSale(user, d) {
  const R = Object.assign({ minAmount: 0, maxAmount: 0, maxDays: 7, dailyLimit: 0, requireReceipt: true }, meta.saleRules);
  const fail = [];
  if (user.status !== 'active' || !can(user, 'recordSales')) fail.push('c_account');
  const coupon = [...mem.coupons.values()].find(c => c.code === normCode(d.code) && c.marketerId === user.id);
  if (!coupon || couponState(coupon) !== 'active') fail.push('c_code');
  if (!/^\S{2,}(\s+\S{2,})+$/.test(String(d.buyerName || '').trim())) fail.push('c_buyer');
  if (String(d.buyerAddress || '').trim().length < 8) fail.push('c_address');
  // with a catalog, the sale must name one of its products; stock and price are then checked
  let product = null, qty = 0;
  if (d.productId) {
    product = mem.products.get(String(d.productId));
    if (!productListed(product)) { product = null; fail.push('c_product'); }
  } else if ([...mem.products.values()].some(productListed)) fail.push('c_product');
  else if (String(d.product || '').trim().length < 2) fail.push('c_product');
  if (product) {
    qty = Math.floor(+d.qty || 0);
    if (!(qty >= 1 && qty <= 100000)) fail.push('c_qty');
    else if (!StockCore.canTake(product, qty)) fail.push('c_stock');
  }
  const amt = round2(+d.amount || 0);
  const calc = coupon ? priceFromPaid(amt, coupon) : null;
  if (product && calc && +product.price > 0 && qty >= 1) {
    const expected = round2(product.price * qty);
    if (Math.abs(calc.subtotal - expected) > Math.max(1, expected * 0.01)) fail.push('c_price');
  }
  if (!(amt > 0) || (R.minAmount && amt < R.minAmount) || (R.maxAmount && amt > R.maxAmount) || (coupon && coupon.minOrder && calc.subtotal < coupon.minOrder)) fail.push('c_amount');
  if (!PAY_BANKS.includes(d.payBank)) fail.push('c_bank');
  const ref = normRef(d.transferRef);
  if (!/^[A-Z0-9]{6,24}$/.test(ref) || refTaken(ref, d.payBank)) fail.push('c_ref');
  const at = +new Date(d.transferAt);
  if (!isFinite(at) || at > Date.now() + 5 * 60e3 || Date.now() - at > R.maxDays * 864e5) fail.push('c_date');
  if (R.dailyLimit) {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const n = [...mem.orders.values()].filter(o => o.createdBy === user.id && +new Date(o.submittedAt || o.createdAt) >= +start).length;
    if (n >= R.dailyLimit) fail.push('c_daily');
  }
  return { fail, coupon, calc, ref, at, R, product, qty };
}

/* ---------------- Payment receipts: storage + reading by Claude ---------------- */
let anthropic = null;
function claude() {
  if (!anthropic) { const Anthropic = require('@anthropic-ai/sdk'); anthropic = new Anthropic({ maxRetries: 2, timeout: 120e3 }); }
  return anthropic;
}
/* Reads the receipt image with Claude and returns the normalised fields */
async function readReceipt(mime, buf) {
  const msg = await claude().beta.messages.create({
    model: RECEIPT_MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high' },
    system: ReceiptCore.SYSTEM,
    messages: [{ role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: mime, data: buf.toString('base64') } },
      { type: 'text', text: ReceiptCore.INSTRUCTION }
    ] }]
  });
  if (msg.stop_reason === 'refusal') throw Object.assign(new Error('refusal'), { kind: 'refusal' });
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  return ReceiptCore.parse(text);
}
function aiErrorKind(e) {
  if (e && e.kind) return e.kind;
  try {
    const A = require('@anthropic-ai/sdk');
    if (e instanceof A.AuthenticationError) return 'auth';
    if (e instanceof A.PermissionDeniedError) return 'permission';
    if (e instanceof A.RateLimitError) return 'rate';
    if (e instanceof A.APIConnectionError) return 'network';
    if (e instanceof A.APIError) return 'api';
  } catch { /* SDK missing */ }
  return e && e.message === 'receiptUnreadable' ? 'unreadable' : 'unknown';
}
function sniffImage(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
const receiptAccounts = () => [meta.receiptAccounts, shopPay().account].filter(Boolean).join(',');
const receiptOpts = (exceptId) => ({ accounts: receiptAccounts(), refTaken: (ref, bank) => refTaken(ref, bank, exceptId) });
setInterval(() => Q.rcPurge.run(Date.now() - 24 * 3600e3), 3600e3).unref();

/* ---------------- Push notifications to marketers (Marketer Pro app) ---------------- */
const push = createPush({ onDeadToken: tk => Q.ptDel.run(tk) });
const PUSH_TEXT = {
  ar: {
    title: 'المسوق برو', approved: 'تم اعتماد طلبك #{n} بمبلغ {amount}. عمولتك {commission}', rejected: 'تم رفض طلبك #{n}: {reason}', refunded: 'تم استرجاع الطلب #{n}',
    reopened: 'أُعيد الطلب #{n} إلى المراجعة', newOrder: 'طلب جديد بكودك #{n} بمبلغ {amount}', orderRemoved: 'حُذف الطلب #{n}',
    newCode: 'أُضيف لك كود خصم جديد: {code}', codeChanged: 'تغيّر كودك من {from} إلى {to}', discount: 'خصم الكود {code} أصبح {v}',
    codeOff: 'تم إيقاف الكود {code}', codeOn: 'تم تفعيل الكود {code}', codeRemoved: 'حُذف الكود {code}', rate: 'نسبة عمولتك أصبحت {v}%',
    payout: 'تم صرف {amount} لك', rules: 'تغيّرت شروط قبول الطلبات', perms: 'تغيّرت صلاحياتك في التطبيق', receipt: 'تمت مراجعة إشعار الطلب #{n}',
    suspended: 'تم إيقاف حسابك مؤقتاً', activated: 'تم تفعيل حسابك',
    titleS: 'المورد برو', sold: 'بيع {q} من «{name}» بقيمة {amount}', lowStock: 'المخزون شارف على النهاية: «{name}» بقي منه {n} (حد إعادة الطلب {level}). زوّد الكمية.',
    outOfStock: 'نفد المخزون: «{name}». زوّد الكمية ليعود متاحاً للبيع.', productOff: 'أوقفت الإدارة عرض «{name}»', productOn: 'أعادت الإدارة عرض «{name}»',
    titleB: 'متجر برو', bConfirmed: 'تم تأكيد طلبك #{n} بقيمة {amount}. شكراً لتسوقك معنا!', bRejected: 'تعذّر تأكيد طلبك #{n}: {reason}', bRefunded: 'تم استرجاع مبلغ طلبك #{n}', bReview: 'طلبك #{n} قيد المراجعة من جديد'
  },
  en: {
    title: 'Marketer Pro', approved: 'Your order #{n} for {amount} was approved. Your commission: {commission}', rejected: 'Your order #{n} was rejected: {reason}', refunded: 'Order #{n} was refunded',
    reopened: 'Order #{n} is back under review', newOrder: 'New order with your code #{n} for {amount}', orderRemoved: 'Order #{n} was removed',
    newCode: 'New discount code added for you: {code}', codeChanged: 'Your code changed from {from} to {to}', discount: 'Code {code} discount is now {v}',
    codeOff: 'Code {code} was paused', codeOn: 'Code {code} was activated', codeRemoved: 'Code {code} was removed', rate: 'Your commission rate is now {v}%',
    payout: '{amount} was paid out to you', rules: 'The order acceptance rules changed', perms: 'Your app permissions changed', receipt: 'Receipt of order #{n} reviewed',
    suspended: 'Your account was suspended', activated: 'Your account was activated',
    titleS: 'Supplier Pro', sold: '{q} of "{name}" sold for {amount}', lowStock: 'Running low: "{name}" has {n} left (reorder level {level}). Restock it.',
    outOfStock: 'Out of stock: "{name}". Restock it to make it sellable again.', productOff: 'The company stopped listing "{name}"', productOn: 'The company listed "{name}" again',
    titleB: 'Shop Pro', bConfirmed: 'Your order #{n} for {amount} is confirmed. Thank you for shopping with us!', bRejected: 'Your order #{n} could not be confirmed: {reason}', bRefunded: 'Order #{n} was refunded', bReview: 'Your order #{n} is under review again'
  }
};
const fmtAmt = v => `${(Math.round((+v || 0) * 100) / 100).toLocaleString('en-US')} ${meta.currency || ''}`.trim();
function notifyUser(userId, key, p = {}, go = '') {
  if (!push.enabled || !userId) return;
  const byLang = {};
  for (const r of Q.ptOf.all(userId)) (byLang[r.lang === 'en' ? 'en' : 'ar'] ||= []).push(r.token);
  for (const [lang, tokens] of Object.entries(byLang)) {
    const T = PUSH_TEXT[lang], u = mem.users.get(userId);
    push.send(tokens, u && u.role === 'supplier' ? T.titleS : u && u.role === 'buyer' ? T.titleB : T.title, T[key].replace(/\{(\w+)\}/g, (_, k) => p[k] ?? ''), { go });
  }
}
/* what changed for a marketer after an admin write: mirrors the in-app updates feed */
function pushForChange(store, prev, rec) {
  if (!push.enabled) return;
  if (store === 'orders') {
    const o = rec || prev;
    if (o && o.buyerId && prev && rec && prev.status !== rec.status) { // the shopper who placed it
      const k = { completed: 'bConfirmed', rejected: 'bRejected', refunded: 'bRefunded', pending: 'bReview' }[rec.status];
      if (k) notifyUser(o.buyerId, k, { n: String(rec.number || ''), amount: fmtAmt(rec.total), reason: rec.rejectReason || '—' }, 'sorder:' + o.id);
    }
    const mid = o && o.marketerId; if (!mid) return;
    const n = String(o.number || ''), go = 'order:' + o.id;
    if (!rec) { if (!(prev.createdBy === mid && prev.status === 'pending')) notifyUser(mid, 'orderRemoved', { n }, '#/mysales'); return; }
    if (!prev || prev.marketerId !== mid) { if (rec.createdBy !== mid) notifyUser(mid, 'newOrder', { n, amount: fmtAmt(rec.total) }, go); return; }
    if (prev.status !== rec.status) {
      const k = { completed: 'approved', rejected: 'rejected', refunded: 'refunded', pending: 'reopened' }[rec.status];
      if (k) notifyUser(mid, k, { n, amount: fmtAmt(rec.total), commission: fmtAmt(rec.commission), reason: rec.rejectReason || '—' }, go);
    } else if (prev.receiptCheck && rec.receiptCheck && prev.receiptCheck !== rec.receiptCheck) notifyUser(mid, 'receipt', { n }, go);
  } else if (store === 'coupons') {
    const c = rec || prev, mid = c.marketerId; if (!mid) return;
    if (!rec) return notifyUser(mid, 'codeRemoved', { code: prev.code }, '#/mycodes');
    if (!prev || prev.marketerId !== mid) return notifyUser(mid, 'newCode', { code: rec.code }, '#/mycodes');
    if (prev.code !== rec.code) notifyUser(mid, 'codeChanged', { from: prev.code, to: rec.code }, '#/mycodes');
    if (prev.discountType !== rec.discountType || +prev.discountValue !== +rec.discountValue) notifyUser(mid, 'discount', { code: rec.code, v: rec.discountType === 'percent' ? rec.discountValue + '%' : fmtAmt(rec.discountValue) }, '#/mycodes');
    if (!!prev.active !== !!rec.active) notifyUser(mid, rec.active ? 'codeOn' : 'codeOff', { code: rec.code }, '#/mycodes');
  } else if (store === 'users') {
    if (!prev || !rec || rec.role !== 'marketer') return;
    if (prev.status !== rec.status) notifyUser(rec.id, rec.status === 'active' ? 'activated' : 'suspended');
    if (+prev.commissionRate !== +rec.commissionRate) notifyUser(rec.id, 'rate', { v: +rec.commissionRate || 0 }, '#/earnings');
    if (JSON.stringify(permsOf(prev)) !== JSON.stringify(permsOf(rec))) notifyUser(rec.id, 'perms', {}, '#/more');
  } else if (store === 'products') {
    if (prev && rec && rec.supplierId && !!prev.active !== !!rec.active) notifyUser(rec.supplierId, rec.active ? 'productOn' : 'productOff', { name: rec.name }, 'product:' + rec.id);
  } else if (store === 'payouts') {
    if (!prev && rec && rec.marketerId) notifyUser(rec.marketerId, 'payout', { amount: fmtAmt(rec.amount) }, '#/earnings');
  }
}

/* ---------------- Bulk apply (demo data, restore, wipe) ---------------- */
async function applyBulk(user, body) {
  const clear = (body.clear || []).filter(s => STORES.includes(s));
  const keep = new Set(body.keep || []);
  const put = body.put || {};
  const secrets = Array.isArray(body.secrets) ? body.secrets : [];
  const plain = [];
  quietStock = true;
  try { inTx(() => {
    for (const s of clear) for (const id of [...mem[s].keys()]) if (!keep.has(id)) { delRec(s, id); if (s === 'users') { Q.secDel.run(id); Q.sesDelUser.run(id); } if (s === 'orders') Q.rcDelOrder.run(id); if (s === 'products') Q.piDelProduct.run(id); }
    for (const s of STORES) {
      if (!Array.isArray(put[s])) continue;
      for (const r0 of put[s]) {
        if (!r0 || !r0.id) continue;
        const r = { ...r0 };
        if (s === 'users') {
          r.username = String(r.username || '').toLowerCase();
          if (!USER_RE.test(r.username)) throw E(400, 'usernameInvalid');
          if ([...mem.users.values()].some(u => u.username === r.username && u.id !== r.id)) throw E(409, 'usernameTaken');
          if (r.password && r.salt) Q.secSet.run(r.id, 'legacy', String(r.salt), String(r.password));
          if (typeof r.newPassword === 'string') plain.push([r.id, r.newPassword]);
          delete r.password; delete r.salt; delete r.newPassword;
        }
        if (s === 'orders' && typeof r.receiptImage === 'string') { // on-device receipt images move into the receipts table
          const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(r.receiptImage);
          if (m) { const buf = Buffer.from(m[2], 'base64'), rid = r.receiptId || uid(); Q.rcNew.run(rid, r.createdBy || user.id, m[1], buf, r.receiptHash || crypto.createHash('sha256').update(buf).digest('hex'), Date.now()); Q.rcLink.run(r.id, rid); if (r.receiptData) Q.rcSetEx.run(JSON.stringify(r.receiptData), null, rid); r.receiptId = rid; }
          delete r.receiptImage;
        }
        if (s === 'products' && r.imageData && typeof r.imageData === 'object') { // on-device product pictures move into their own table
          for (const [pid, url] of Object.entries(r.imageData)) {
            const m = typeof url === 'string' && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(url);
            if (m && (r.images || []).includes(pid)) { Q.piDel.run(pid); Q.piNew.run(pid, r.id, r.supplierId || user.id, m[1], Buffer.from(m[2], 'base64'), Date.now()); }
          }
          delete r.imageData;
        }
        if (s === 'coupons') { r.code = normCode(r.code); if (!CODE_RE.test(r.code) || codeTaken(r.code, r.id)) throw E(409, 'codeTaken', { code: r.code }); }
        writeRec(s, r);
      }
    }
    for (const sc of secrets) if (sc && sc.user_id && mem.users.has(sc.user_id) && ['scrypt', 'legacy'].includes(sc.kind)) Q.secSet.run(sc.user_id, sc.kind, String(sc.salt), String(sc.hash));
    if (body.meta && typeof body.meta === 'object') { const { rev: _r, ...m } = body.meta; meta = Object.assign(defaultMeta(), meta, m, { id: 'settings' }); }
    const maxNo = Math.max(0, ...[...mem.orders.values()].map(o => +o.number || 0));
    if (meta.nextOrderNo <= maxNo) meta.nextOrderNo = maxNo + 1;
    saveMeta();
    if (!activeAdmins().length) throw E(400, 'lastAdmin');
    const missing = activeAdmins().filter(a => !Q.secGet.get(a.id) && !plain.some(p => p[0] === a.id));
    if (missing.length === activeAdmins().length) throw E(400, 'passwordRequired');
    for (const id of mem.products.keys()) dirtyStock.add(id);
  }); } finally { quietStock = false; }
  for (const [id, pw] of plain) await setPassword(id, pw);
  audit(user, 'apply', null, null, null, { clear, put: Object.fromEntries(Object.entries(put).map(([k, v]) => [k, (v || []).length])) });
}

/* ---------------- HTTP ---------------- */
function clientIp(req) { return (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || ''; }
function cors(req, res) {
  const o = req.headers.origin;
  if (!o) return;
  if (ORIGINS.includes('*')) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (ORIGINS.includes(o)) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '600');
}
function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(E(413, 'tooLarge')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!size) return resolve({}); try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(E(400, 'badJson')); } });
    req.on('error', reject);
  });
}
function authUser(req) {
  const m = /^Bearer\s+(\S+)$/.exec(req.headers.authorization || '');
  if (!m) throw E(401, 'sessionExpired');
  const th = tokenHash(m[1]);
  const s = Q.sesGet.get(th);
  if (!s || s.expires < Date.now()) { if (s) Q.sesDel.run(th); throw E(401, 'sessionExpired'); }
  const u = mem.users.get(s.user_id);
  if (!u || u.status !== 'active') { Q.sesDel.run(th); throw E(401, u ? 'accountSuspended' : 'sessionExpired'); }
  if (s.expires - Date.now() < SESSION_HOURS * 1800e3) Q.sesTouch.run(Date.now() + SESSION_HOURS * 3600e3, th);
  return { user: u, token: th };
}
const adminOnly = u => { if (u.role !== 'admin') throw E(403, 'noPermission'); };

const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, opts });

route('GET', '/api/status', () => ({ app: 'marketing-pro', version: VERSION, hasAdmin: hasAdmin(), receiptAI: RECEIPT_AI, push: push.clientConfig, pushApps: push.clientConfigs, demoServer: DEMO_MODE, ...publicMeta() }), { public: true });

/* this device wants push notifications for the signed-in marketer (kept after the session ends, removed on sign-out) */
route('POST', '/api/me/push', ({ auth, body }) => {
  const token = String(body.token || '');
  if (!push.enabled) throw E(400, 'pushOff');
  if (!/^[\w:.\-]{20,4096}$/.test(token)) throw E(400, 'invalid');
  Q.ptSet.run(token, auth.user.id, body.lang === 'en' ? 'en' : 'ar', Date.now());
  return { ok: true };
});
route('DELETE', '/api/me/push', ({ auth, url }) => {
  const r = Q.ptDel.run.bind(Q.ptDel);
  const token = url.searchParams.get('token') || '';
  const row = token && db.prepare('SELECT user_id FROM push_tokens WHERE token = ?').get(token);
  if (row && row.user_id === auth.user.id) r(token);
  return { ok: true };
});

route('POST', '/api/setup', async ({ body, ip }) => {
  if (hasAdmin()) throw E(409, 'alreadySetup');
  if (!SETUP_CODE || !safeEq(String(body.setupCode || '').trim().toUpperCase(), SETUP_CODE.toUpperCase())) throw E(403, 'badSetupCode');
  const sys = { id: 'setup', role: 'admin' };
  if (body.data && body.data.data) {
    const d = body.data.data;
    await applyBulk(sys, { clear: STORES, put: d, secrets: body.data.secrets, meta: Array.isArray(d.meta) ? d.meta.find(m => m.id === 'settings') || d.meta[0] : d.meta });
    audit(null, 'setup-import', null, null, ip);
    fs.rmSync(path.join(DATA_DIR, 'setup-code.txt'), { force: true });
    return { ok: true, imported: true };
  }
  const a = body.admin || {};
  const username = String(a.username || '').trim().toLowerCase();
  if (!USER_RE.test(username)) throw E(400, 'usernameInvalid');
  if (String(a.password || '').length < MIN_PW) throw E(400, 'passwordShort');
  if (!String(a.name || '').trim()) throw E(400, 'invalid');
  const admin = { id: uid(), role: 'admin', name: str(a.name, 120).trim(), username, status: 'active', createdAt: nowISO(), updatedAt: nowISO() };
  inTx(() => {
    writeRec('users', admin);
    meta.company = str(body.company, 120).trim(); meta.currency = str(body.currency || 'USD', 8); saveMeta();
  });
  await setPassword(admin.id, String(a.password));
  fs.rmSync(path.join(DATA_DIR, 'setup-code.txt'), { force: true });
  audit(admin, 'setup', null, null, ip);
  return { token: newSession(admin.id, ip), user: sanitizeUser(admin) };
}, { public: true, limit: 40e6 });

route('POST', '/api/login', async ({ body, ip }) => {
  const username = String(body.username || '').trim().toLowerCase();
  if (throttled(ip, username)) throw E(429, 'tooManyAttempts');
  const u = [...mem.users.values()].find(x => x.username === username);
  const ok = await verifyPassword(u ? u.id : '-', String(body.password || ''));
  if (!u || !ok) { failed(ip, username); audit(null, 'login-failed', 'users', u && u.id, ip, { username }); throw E(401, 'badLogin'); }
  if (u.status !== 'active') throw E(403, 'accountSuspended');
  fails.delete(throttleKey(ip, username));
  audit(u, 'login', null, null, ip);
  return { token: newSession(u.id, ip), user: sanitizeUser(u) };
}, { public: true });

route('POST', '/api/logout', ({ auth }) => { Q.sesDel.run(auth.token); return { ok: true }; });

route('POST', '/api/register', async ({ body, ip }) => {
  if (!meta.allowSignup) throw E(403, 'signupClosed');
  if (throttled(ip, '#register')) throw E(429, 'tooManyAttempts');
  failed(ip, '#register');
  const username = String(body.username || '').trim().toLowerCase();
  if (!USER_RE.test(username)) throw E(400, 'usernameInvalid');
  if ([...mem.users.values()].some(u => u.username === username)) throw E(409, 'usernameTaken');
  if (String(body.password || '').length < MIN_PW) throw E(400, 'passwordShort');
  const code = normCode(body.code);
  if (!CODE_RE.test(code)) throw E(400, 'codeRule');
  if (codeTaken(code)) throw E(409, 'codeTaken');
  const t = nowISO();
  const u = {
    id: uid(), role: 'marketer', name: str(body.name, 120).trim() || username, username, status: 'active', type: 'influencer',
    email: str(body.email, 120), phone: str(body.phone, 40), platform: str(body.platform || 'instagram', 20), handle: '', followers: +body.followers || 0,
    commissionRate: +meta.defaultCommission || 0, age: +body.age || '', gender: ['m', 'f'].includes(body.gender) ? body.gender : '',
    perms: { ...DEFAULT_PERMS }, createdAt: t, updatedAt: t
  };
  inTx(() => {
    writeRec('users', u);
    writeRec('coupons', { id: uid(), code, marketerId: u.id, discountType: 'percent', discountValue: +meta.defaultDiscount || 0, commissionRate: '', maxUses: 0, minOrder: 0, expiresAt: '', campaignId: '', active: true, createdAt: t, updatedAt: t });
  });
  await setPassword(u.id, String(body.password));
  audit(u, 'register', 'users', u.id, ip);
  return { token: newSession(u.id, ip), user: sanitizeUser(u) };
}, { public: true });

route('GET', '/api/sync', ({ auth, url }) => {
  const out = snapshot(auth.user, +url.searchParams.get('since') || 0);
  if (auth.user.role === 'marketer' && (out.full || url.searchParams.get('peers'))) out.peers = peersFor(auth.user);
  return out;
});

route('PUT', '/api/data/:store/:id', async ({ auth, body, params, ip }) => {
  if (!STORES.includes(params.store)) throw E(404, 'notFound');
  const id = decodeURIComponent(params.id);
  // ids end up in HTML attributes on every device: letters, digits and - _ . : only
  if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(id)) throw E(400, 'invalid');
  const before = mem[params.store].get(id);
  const r = auth.user.role === 'admin' ? await adminPut(auth.user, params.store, id, body) : marketerPut(auth.user, params.store, id, body);
  audit(auth.user, 'put', params.store, id, ip);
  if (auth.user.role === 'admin') pushForChange(params.store, before, mem[params.store].get(id));
  return { record: r, rev };
});

route('DELETE', '/api/data/:store/:id', ({ auth, params, ip }) => {
  if (!STORES.includes(params.store)) throw E(404, 'notFound');
  const before = mem[params.store].get(decodeURIComponent(params.id));
  removeRecord(auth.user, params.store, decodeURIComponent(params.id));
  audit(auth.user, 'delete', params.store, params.id, ip);
  if (auth.user.role === 'admin' && before) pushForChange(params.store, before, null);
  return { ok: true, rev };
});

route('PUT', '/api/meta', ({ auth, body, ip }) => {
  adminOnly(auth.user);
  const { nextOrderNo, rev: _r, id, ...m } = body;
  if (m.saleRules) m.saleRules = { minAmount: Math.max(0, +m.saleRules.minAmount || 0), maxAmount: Math.max(0, +m.saleRules.maxAmount || 0), maxDays: Math.min(90, Math.max(1, +m.saleRules.maxDays || 7)), dailyLimit: Math.max(0, +m.saleRules.dailyLimit || 0), requireReceipt: m.saleRules.requireReceipt !== false };
  if ('receiptAccounts' in m) m.receiptAccounts = str(m.receiptAccounts, 500);
  if (m.shopPay) m.shopPay = { bank: PAY_BANKS.includes(m.shopPay.bank) ? m.shopPay.bank : 'bok', bankName: str(m.shopPay.bankName, 80), account: str(m.shopPay.account, 40).trim(), holder: str(m.shopPay.holder, 120).trim(), branch: str(m.shopPay.branch, 80).trim(), note: str(m.shopPay.note, 300) };
  if ('shopOpen' in m) m.shopOpen = m.shopOpen !== false;
  const rulesBefore = JSON.stringify(meta.saleRules || {});
  inTx(() => { meta = Object.assign(meta, m, { id: 'settings' }); saveMeta(); });
  audit(auth.user, 'meta', null, null, ip);
  if (push.enabled && JSON.stringify(meta.saleRules || {}) !== rulesBefore)
    for (const u of mem.users.values()) if (u.role === 'marketer' && u.status === 'active') notifyUser(u.id, 'rules', {}, '#/mysales');
  return { meta, rev };
});

/* Upload a payment receipt: stored, checked for reuse, then read by Claude */
route('POST', '/api/receipts', async ({ auth, body, ip }) => {
  const u = auth.user;
  if (u.role !== 'admin' && u.role !== 'buyer' && !can(u, 'recordSales')) throw E(403, 'noPermission');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
  if (!m) throw E(400, 'receiptBadImage');
  const buf = Buffer.from(m[2], 'base64');
  const mime = sniffImage(buf);
  if (!mime || buf.length < 1000) throw E(400, 'receiptBadImage');
  if (buf.length > RECEIPT_MAX_BYTES) throw E(413, 'tooLarge');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  // the same image file can back only one order
  const same = Q.rcBySha.all(sha);
  const used = same.find(x => x.order_id && mem.orders.has(x.order_id));
  if (used) { audit(u, 'receiptDup', 'receipts', used.id, ip); throw E(409, 'receiptDup', { order: mem.orders.get(used.order_id).number }); }
  const mine = same.find(x => !x.order_id && x.user_id === u.id && x.extracted);
  if (mine) return { receiptId: mine.id, extracted: JSON.parse(mine.extracted), ai: true, sha256: sha };
  if (Q.rcCountUser.get(u.id, Date.now() - 3600e3).n >= RECEIPTS_PER_HOUR) throw E(429, 'tooManyAttempts');
  const id = uid();
  Q.rcNew.run(id, u.id, mime, buf, sha, Date.now());
  let extracted = null, aiError = RECEIPT_AI ? null : 'notConfigured';
  if (RECEIPT_AI) {
    try { extracted = await readReceipt(mime, buf); }
    catch (e) { aiError = aiErrorKind(e); console.error(nowISO(), 'receipt read failed:', aiError, e && e.message); }
    Q.rcSetEx.run(extracted ? JSON.stringify(extracted) : null, aiError, id);
  }
  audit(u, 'receipt', 'receipts', id, ip, { ai: !!extracted, aiError, ref: extracted && extracted.transaction_ref });
  return { receiptId: id, extracted, ai: !!extracted, aiError, sha256: sha };
}, { limit: 12e6 });

route('GET', '/api/receipts/:id/image', ({ auth, params }) => {
  const r = Q.rcImg.get(decodeURIComponent(params.id));
  if (!r) throw E(404, 'notFound');
  const o = r.order_id && mem.orders.get(r.order_id);
  if (auth.user.role !== 'admin' && r.user_id !== auth.user.id && !(o && o.marketerId === auth.user.id)) throw E(403, 'noPermission');
  return { raw: Buffer.from(r.data), type: r.mime };
});

/* Admin: read an order's receipt again (e.g. after adding the API key) and store the result on the order */
route('POST', '/api/receipts/:id/read', async ({ auth, params, ip }) => {
  adminOnly(auth.user);
  if (!RECEIPT_AI) throw E(400, 'receiptAiOff');
  const r = Q.rcImg.get(decodeURIComponent(params.id));
  if (!r) throw E(404, 'notFound');
  let extracted;
  try { extracted = await readReceipt(r.mime, Buffer.from(r.data)); }
  catch (e) { const k = aiErrorKind(e); Q.rcSetEx.run(null, k, params.id); throw E(502, 'receiptAiFailed', { kind: k }); }
  Q.rcSetEx.run(JSON.stringify(extracted), null, params.id);
  const o = r.order_id && mem.orders.get(r.order_id);
  let order = null;
  if (o) {
    const cmp = ReceiptCore.compare(extracted, { transferRef: o.transferRef, payBank: o.payBank, amount: o.total, transferAt: o.transferAt || o.createdAt }, receiptOpts(o.id));
    order = inTx(() => writeRec('orders', { ...o, receiptData: extracted, receiptCheck: cmp.status, receiptChecks: cmp.checks, receiptAiError: '', updatedAt: nowISO() }));
    pushForChange('orders', o, order);
  }
  audit(auth.user, 'receiptRead', 'receipts', params.id, ip);
  return { extracted, order, rev };
});

route('POST', '/api/sales', ({ auth, body, ip }) => {
  const u = auth.user;
  if (u.role !== 'marketer') throw E(400, 'invalid');
  const r = checkSale(u, body);
  // payment receipt: must be this marketer's own, unused upload; its reading is compared here again
  let rc = null, cmp = null;
  if (body.receiptId) {
    rc = Q.rcGet.get(String(body.receiptId));
    if (!rc || rc.user_id !== u.id || (rc.order_id && mem.orders.has(rc.order_id))) r.fail.push('c_receipt');
    else if (Q.rcBySha.all(rc.sha256).some(x => x.id !== rc.id && x.order_id && mem.orders.has(x.order_id))) r.fail.push('c_receipt');
    else if (rc.extracted) {
      cmp = ReceiptCore.compare(JSON.parse(rc.extracted), { ...body, transferAt: r.at }, receiptOpts());
      if (cmp.status === 'invalid') r.fail.push('c_receipt');
      else if (cmp.status === 'mismatch' && !body.manualReview) r.fail.push('c_receiptMatch');
    }
  } else if (r.R.requireReceipt) r.fail.push('c_receipt');
  if (r.fail.length) throw E(422, 'conditionsNotMet', { failed: r.fail, receiptChecks: cmp ? cmp.checks : undefined });
  const t = nowISO(), at = new Date(r.at).toISOString();
  const name = String(body.buyerName).trim().replace(/\s+/g, ' ').slice(0, 120);
  const address = str(body.buyerAddress, 300).trim();
  const customer = { id: uid(), name, phone: str(body.buyerPhone, 40), email: '', city: '', address, marketerId: u.id, createdAt: at, updatedAt: t };
  const order = {
    id: uid(), customerId: customer.id, couponId: r.coupon.id, marketerId: u.id, subtotal: r.calc.subtotal, discount: r.calc.discount, total: r.calc.total,
    commission: r.calc.commission, commissionRate: r.calc.rate, status: 'pending', createdAt: at, submittedAt: t, updatedAt: t, channel: 'online',
    items: r.product ? `${r.product.name} × ${r.qty}` : str(body.product, 200).trim(), note: '', createdBy: u.id, source: 'marketer', buyerName: name, buyerAddress: address,
    payBank: body.payBank, transferRef: r.ref, transferAt: at
  };
  if (r.product) Object.assign(order, { productId: r.product.id, qty: r.qty, unitPrice: +r.product.price || 0, supplierId: r.product.supplierId || '' });
  if (rc) Object.assign(order, {
    receiptId: rc.id, receiptHash: rc.sha256,
    receiptCheck: cmp ? cmp.status : 'unverified', receiptChecks: cmp ? cmp.checks : [],
    receiptData: rc.extracted ? JSON.parse(rc.extracted) : null, receiptAiError: rc.ai_error || ''
  });
  inTx(() => { order.number = meta.nextOrderNo++; saveMeta(); writeRec('customers', customer); writeRec('orders', order); if (rc) Q.rcLink.run(order.id, rc.id); });
  audit(u, 'sale', 'orders', order.id, ip, { ref: r.ref, amount: order.total, receipt: order.receiptCheck || 'none' });
  return { order, customer, rev };
});

/* ---------------- Shop Pro: buyers order straight from the catalog ---------------- */
function orderTotals(subtotal, coupon) {
  subtotal = round2(subtotal);
  if (!coupon) return { subtotal, discount: 0, total: subtotal, commission: 0, rate: 0 };
  const discount = Math.min(round2(coupon.discountType === 'fixed' ? +coupon.discountValue : subtotal * (+coupon.discountValue / 100)), subtotal);
  const total = round2(subtotal - discount), m = mem.users.get(coupon.marketerId);
  const rate = coupon.commissionRate !== '' && coupon.commissionRate != null ? +coupon.commissionRate : (m ? +m.commissionRate || 0 : 0);
  return { subtotal, discount, total, commission: round2(total * rate / 100), rate };
}
/* a discount code as the buyer may use it: active, and the order is above its minimum */
function shopCoupon(code, subtotal) {
  code = normCode(code);
  if (!code) return { coupon: null };
  const c = [...mem.coupons.values()].find(x => x.code === code);
  if (!c) return { error: 'couponNotFound' };
  const st = couponState(c);
  if (st !== 'active') return { error: st === 'expired' ? 'couponExpired' : st === 'exhausted' ? 'couponExhausted' : 'couponInactive' };
  if (c.minOrder && subtotal < c.minOrder) return { error: 'couponMin', data: { v: fmtAmt(c.minOrder) } };
  return { coupon: c };
}
/* cart lines: each product listed, quantities valid and in stock */
function shopLines(raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 30) throw E(400, 'cartEmpty');
  const merged = new Map();
  for (const l of raw) {
    const id = String(l && l.productId || ''), q = Math.floor(+(l && l.qty) || 0);
    if (!(q >= 1 && q <= 1000)) throw E(400, 'c_qty');
    merged.set(id, (merged.get(id) || 0) + q);
  }
  return [...merged].map(([id, qty]) => {
    const p = mem.products.get(id);
    if (!productListed(p)) throw E(409, 'productGone', { name: p ? p.name : '' });
    if (!StockCore.canTake(p, qty)) throw E(409, 'c_stock', { name: p.name, n: Math.max(0, p.available || 0) });
    return { productId: p.id, name: p.name, qty, unitPrice: +p.price || 0, supplierId: p.supplierId || '' };
  });
}

route('POST', '/api/shop/register', async ({ body, ip }) => {
  if (meta.shopOpen === false) throw E(403, 'signupClosed');
  if (throttled(ip, '#shopreg')) throw E(429, 'tooManyAttempts');
  failed(ip, '#shopreg');
  const phone = String(body.phone || '').replace(/[^\d+]/g, '');
  const username = String(body.username || phone.replace(/\D/g, '')).trim().toLowerCase();
  if (!USER_RE.test(username)) throw E(400, 'usernameInvalid');
  if ([...mem.users.values()].some(u => u.username === username)) throw E(409, 'usernameTaken');
  if (String(body.password || '').length < MIN_PW) throw E(400, 'passwordShort');
  const name = str(body.name, 120).trim().replace(/\s+/g, ' ');
  if (name.length < 2) throw E(400, 'invalid');
  const t = nowISO();
  const u = { id: uid(), role: 'buyer', name, username, phone: str(phone, 40), email: str(body.email, 120), city: str(body.city, 80), address: str(body.address, 300), status: 'active', createdAt: t, updatedAt: t };
  inTx(() => writeRec('users', u));
  await setPassword(u.id, String(body.password));
  audit(u, 'register', 'users', u.id, ip, { role: 'buyer' });
  return { token: newSession(u.id, ip), user: sanitizeUser(u) };
}, { public: true });

/* check a discount code against the cart: wrong guesses count like failed sign-ins */
route('POST', '/api/shop/coupon', ({ auth, body, ip }) => {
  if (auth.user.role !== 'buyer') throw E(403, 'noPermission');
  if (throttled(ip, '#coupon:' + auth.user.id)) throw E(429, 'tooManyAttempts');
  const lines = shopLines(body.lines);
  const sub = lines.reduce((n, l) => n + l.unitPrice * l.qty, 0);
  const r = shopCoupon(body.code, sub);
  if (r.error) { failed(ip, '#coupon:' + auth.user.id); throw E(r.error === 'couponNotFound' ? 404 : 409, r.error, r.data); }
  if (!r.coupon) throw E(400, 'couponNotFound');
  const tt = orderTotals(sub, r.coupon);
  return { code: r.coupon.code, discountType: r.coupon.discountType, discountValue: +r.coupon.discountValue, subtotal: tt.subtotal, discount: tt.discount, total: tt.total };
});

route('POST', '/api/shop/orders', ({ auth, body, ip }) => {
  const u = auth.user;
  if (u.role !== 'buyer') throw E(403, 'noPermission');
  const R = Object.assign({ maxDays: 7, requireReceipt: true }, meta.saleRules), pay = shopPay();
  const lines = shopLines(body.lines);
  const sub = lines.reduce((n, l) => n + l.unitPrice * l.qty, 0);
  const cr = shopCoupon(body.code, sub);
  if (cr.error) throw E(409, cr.error, cr.data);
  const tt = orderTotals(sub, cr.coupon);
  const fail = [];
  const name = str(body.name, 120).trim().replace(/\s+/g, ' '), address = str(body.address, 300).trim(), phone = str(body.phone, 40).trim();
  if (name.length < 2) fail.push('c_buyer');
  if (address.length < 8) fail.push('c_address');
  if (phone.replace(/\D/g, '').length < 7) fail.push('c_phone');
  const bank = PAY_BANKS.includes(body.payBank) ? body.payBank : pay.bank;
  const ref = normRef(body.transferRef);
  if (!/^[A-Z0-9]{6,24}$/.test(ref) || refTaken(ref, bank)) fail.push('c_ref');
  const at = +new Date(body.transferAt);
  if (!isFinite(at) || at > Date.now() + 5 * 60e3 || Date.now() - at > R.maxDays * 864e5) fail.push('c_date');
  let rc = null, cmp = null;
  if (body.receiptId) {
    rc = Q.rcGet.get(String(body.receiptId));
    if (!rc || rc.user_id !== u.id || (rc.order_id && mem.orders.has(rc.order_id))) fail.push('c_receipt');
    else if (Q.rcBySha.all(rc.sha256).some(x => x.id !== rc.id && x.order_id && mem.orders.has(x.order_id))) fail.push('c_receipt');
    else if (rc.extracted) {
      cmp = ReceiptCore.compare(JSON.parse(rc.extracted), { transferRef: ref, payBank: bank, amount: tt.total, transferAt: new Date(at).toISOString() }, receiptOpts());
      if (cmp.status === 'invalid') fail.push('c_receipt');
      else if (cmp.status === 'mismatch' && !body.manualReview) fail.push('c_receiptMatch');
    }
  } else if (R.requireReceipt) fail.push('c_receipt');
  if (fail.length) throw E(422, 'conditionsNotMet', { failed: fail, receiptChecks: cmp ? cmp.checks : undefined });
  const t = nowISO(), when = new Date(at).toISOString();
  // one customer record per buyer: first discount code used decides which marketer brought them
  let customer = [...mem.customers.values()].find(c => c.userId === u.id);
  customer = { ...(customer || { id: uid(), userId: u.id, createdAt: t, marketerId: cr.coupon ? cr.coupon.marketerId : '' }), name, phone, city: str(body.city, 80), address, email: u.email || '', updatedAt: t };
  const c = cr.coupon;
  const order = {
    id: uid(), source: 'shop', channel: 'app', buyerId: u.id, createdBy: u.id, customerId: customer.id,
    couponId: c ? c.id : '', couponCode: c ? c.code : '', marketerId: c ? c.marketerId : '',
    lines, items: lines.map(l => `${l.name} × ${l.qty}`).join('، '),
    subtotal: tt.subtotal, discount: tt.discount, total: tt.total, commission: tt.commission, commissionRate: tt.rate,
    status: 'pending', createdAt: t, submittedAt: t, updatedAt: t, note: str(body.note, 300),
    buyerName: name, buyerPhone: phone, buyerAddress: address, buyerCity: str(body.city, 80),
    payBank: bank, transferRef: ref, transferAt: when
  };
  if (rc) Object.assign(order, {
    receiptId: rc.id, receiptHash: rc.sha256, receiptCheck: cmp ? cmp.status : 'unverified', receiptChecks: cmp ? cmp.checks : [],
    receiptData: rc.extracted ? JSON.parse(rc.extracted) : null, receiptAiError: rc.ai_error || ''
  });
  inTx(() => { order.number = meta.nextOrderNo++; saveMeta(); writeRec('customers', customer); writeRec('orders', order); if (rc) Q.rcLink.run(order.id, rc.id); });
  pushForChange('orders', null, order); // the marketer whose code was used
  audit(u, 'shopOrder', 'orders', order.id, ip, { ref, amount: order.total, lines: lines.length, code: order.couponCode });
  return { order: buyerOrder(order), rev };
});

/* Stock movement: a restock (+) or a correction (+/-) by the product's supplier or the admin */
route('POST', '/api/products/:id/stock', ({ auth, body, params, ip }) => {
  const p = mem.products.get(decodeURIComponent(params.id));
  if (!p) throw E(404, 'notFound');
  if (!ownsProduct(auth.user, p)) throw E(403, 'noPermission');
  if (p.trackStock === false) throw E(400, 'noStockTracking');
  const type = body.type === 'adjust' ? 'adjust' : 'restock';
  const qty = Math.trunc(+body.qty || 0);
  if (type === 'restock' ? !(qty >= 1 && qty <= 1e6) : !(qty !== 0 && Math.abs(qty) <= 1e6)) throw E(400, 'badQty');
  if (qty < 0 && -qty > (+p.available || 0)) throw E(400, 'c_stock', { available: p.available });
  const t = nowISO();
  const move = { id: uid(), productId: p.id, supplierId: p.supplierId || '', type, qty, note: str(body.note, 200), by: auth.user.id, byName: auth.user.name, at: t, createdAt: t, updatedAt: t };
  inTx(() => writeRec('stockMoves', move));
  audit(auth.user, 'stock', 'products', p.id, ip, { type, qty });
  return { move, product: mem.products.get(p.id), rev };
});

/* Product pictures: stored apart from the record, served to every signed-in user */
route('POST', '/api/products/:id/images', ({ auth, body, params, ip }) => {
  const p = mem.products.get(decodeURIComponent(params.id));
  if (!p) throw E(404, 'notFound');
  if (!ownsProduct(auth.user, p)) throw E(403, 'noPermission');
  if ((p.images || []).length >= PRODUCT_IMG_MAX) throw E(400, 'tooManyImages', { n: PRODUCT_IMG_MAX });
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image || ''));
  if (!m) throw E(400, 'receiptBadImage');
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > PRODUCT_IMG_BYTES || sniffImage(buf) !== m[1]) throw E(400, 'receiptBadImage');
  const imgId = uid();
  Q.piNew.run(imgId, p.id, auth.user.id, m[1], buf, Date.now());
  const rec = inTx(() => writeRec('products', { ...p, images: [...(p.images || []), imgId], updatedAt: nowISO() }));
  audit(auth.user, 'productImage', 'products', p.id, ip);
  return { imageId: imgId, product: rec, rev };
}, { limit: 8e6 });
route('DELETE', '/api/products/:id/images/:img', ({ auth, params }) => {
  const p = mem.products.get(decodeURIComponent(params.id)), img = decodeURIComponent(params.img);
  if (!p) throw E(404, 'notFound');
  if (!ownsProduct(auth.user, p)) throw E(403, 'noPermission');
  Q.piDel.run(img);
  const rec = inTx(() => writeRec('products', { ...p, images: (p.images || []).filter(x => x !== img), updatedAt: nowISO() }));
  return { product: rec, rev };
});
route('GET', '/api/product-images/:id', ({ params }) => {
  const r = Q.piGet.get(decodeURIComponent(params.id));
  if (!r) throw E(404, 'notFound');
  return { raw: Buffer.from(r.data), type: r.mime, cache: true };
});

route('POST', '/api/me/password', async ({ auth, body, ip }) => {
  if (DEMO_MODE) throw E(403, 'demoLocked');
  if (!await verifyPassword(auth.user.id, String(body.current || ''))) throw E(400, 'wrongPassword');
  if (String(body.next || '').length < MIN_PW) throw E(400, 'passwordShort');
  await setPassword(auth.user.id, String(body.next));
  Q.sesDelUserExcept.run(auth.user.id, auth.token);
  audit(auth.user, 'password', 'users', auth.user.id, ip);
  return { ok: true };
});

route('POST', '/api/apply', async ({ auth, body }) => { adminOnly(auth.user); await applyBulk(auth.user, body); return { ok: true, rev }; }, { limit: 40e6 });

route('GET', '/api/backup', ({ auth, ip }) => {
  adminOnly(auth.user);
  audit(auth.user, 'backup', null, null, ip);
  const data = Object.fromEntries(STORES.map(s => [s, [...mem[s].values()]]));
  data.meta = [meta];
  return { app: 'marketing-pro', version: 1, server: VERSION, exportedAt: nowISO(), data, secrets: Q.secAll.all().map(r => ({ ...r })) };
});

route('GET', '/api/audit', ({ auth, url }) => {
  adminOnly(auth.user);
  const limit = Math.min(500, +url.searchParams.get('limit') || 100);
  return { items: db.prepare('SELECT ts, user_id, action, store, rec_id, ip, detail FROM audit ORDER BY id DESC LIMIT ?').all(limit).map(r => ({ ...r })) };
});

/* ---------------- Static web app ---------------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.apk': 'application/vnd.android.package-archive' };
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.anthropic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p === '/' || p === '') p = '/index.html';
  const file = path.resolve(PUBLIC_DIR, '.' + p);
  if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  const ext = path.extname(file);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = clientIp(req);
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') throw E(405, 'methodNotAllowed');
      return serveStatic(req, res, url.pathname);
    }
    cors(req, res);
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    const r = routes.find(x => x.method === req.method && x.re.test(url.pathname));
    if (!r) throw E(404, 'notFound');
    const params = url.pathname.match(r.re).groups || {};
    const auth = r.opts.public ? null : authUser(req);
    const body = req.method === 'POST' || req.method === 'PUT' ? await readBody(req, r.opts.limit || 2e6) : {};
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw E(400, 'badJson');
    const out = await r.handler({ req, url, params, body, auth, ip });
    if (out && out.raw) {
      res.writeHead(200, { 'Content-Type': out.type, 'Content-Length': out.raw.length, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
      return res.end(out.raw);
    }
    send(res, 200, out);
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.code, ...(e.extra || {}) });
    console.error(new Date().toISOString(), req.method, url.pathname, e);
    send(res, 500, { error: 'serverError' });
  }
});

/* ---------------- Demo server (DEMO_MODE=1) ----------------
   An empty database is filled with a sample company, so the server can be
   tried at once without a setup code. On hosts without a persistent disk
   (e.g. Render's free plan) it simply starts fresh after every restart. */
const DEMO_MODE = /^(1|true|yes)$/i.test(process.env.DEMO_MODE || '');
async function seedDemoServer() {
  if (!DEMO_MODE || hasAdmin()) return;
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', 'demo-data.json'), 'utf8'));
  const shift = Date.now() - Date.parse(j.exportedAt), days = Math.round(shift / 864e5) * 864e5;
  const move = v => typeof v !== 'string' ? v
    : /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v) ? new Date(Date.parse(v) + shift).toISOString()
    : /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(Date.parse(v) + days).toISOString().slice(0, 10) : v;
  for (const s of Object.keys(j.data)) for (const r of j.data[s]) for (const k of Object.keys(r)) r[k] = move(r[k]);
  const m = Object.assign(j.data.meta[0], { demo: true });
  await applyBulk({ id: 'setup', role: 'admin' }, { clear: STORES, put: j.data, meta: m });
  console.log('Demo mode: sample company loaded. Admin: admin / admin123 · marketers: sara_ahmed, mo_ali · suppliers: amal_supply, tech_zone · buyer: hiba_shop / 123456');
}

(async () => {
  try { await seedDemoServer(); } catch (e) { console.error('Demo data could not be loaded:', e); }
  ensureSetupCode();
  console.log(push.enabled ? `Push notifications: on (Firebase project ${Object.values(push.clientConfigs)[0].projectId}; apps: ${Object.keys(push.clientConfigs).join(', ')})` : 'Push notifications: off (set FCM_SERVICE_ACCOUNT and FCM_GOOGLE_SERVICES to enable)');
  server.listen(PORT, HOST, () => console.log(`Marketing Pro server ${VERSION} on http://${HOST}:${PORT}  (data: ${DATA_DIR})${DEMO_MODE ? '  [DEMO]' : ''}`));
})();
const shutdown = () => { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
