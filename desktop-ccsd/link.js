// Direct link: this PC is the meeting point for the phones on the same network. No internet and no account needed.
// It stores the same documents as the cloud version, so the page's sync and merge code is identical in both.
// Every message is sealed with AES-256-GCM using the key inside the QR code; nothing readable crosses the Wi-Fi.
const crypto = require('crypto');
const dgram = require('dgram');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const PORT = 47800, MAX = 64 * 1024 * 1024, DAY = 864e5;
const COLS = ['days', 'months', 'products', 'config', 'users', 'quality'], ADMIN_ONLY = new Set(['products', 'config', 'users']);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hashPw = (pw, salt) => { let h = sha(`${salt}:${pw}`); for (let i = 0; i < 3000; i++) h = sha(h + salt); return h; }; // same format as the app's accounts
const fail = (code) => Object.assign(new Error(code), { code });

/** Home and office networks, plus 100.64/10 which private VPNs such as Tailscale use. */
function isPrivate(ip) {
  const p = String(ip).replace(/^::ffff:/, '').split('.').map(Number);
  return p.length === 4 && (p[0] === 10 || p[0] === 127 || (p[0] === 192 && p[1] === 168) || (p[0] === 172 && p[1] >= 16 && p[1] < 32) || (p[0] === 169 && p[1] === 254) || (p[0] === 100 && p[1] >= 64 && p[1] < 128));
}
function addresses() {
  const virtual = /virtual|vmware|vethernet|wsl|docker|hyper-v|loopback/i;
  return Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.filter((x) => x.family === 'IPv4' && !x.internal && isPrivate(x.address)).map((x) => ({ n, ip: x.address })))
    .sort((a, b) => virtual.test(a.n) - virtual.test(b.n)).map((x) => x.ip);
}
function seal(key, text, aad) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]);
}
function open(key, buf, aad) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12), { authTagLength: 16 });
  d.setAAD(aad); d.setAuthTag(buf.subarray(-16));
  return Buffer.concat([d.update(buf.subarray(12, -16)), d.final()]).toString('utf8');
}
const ASK = Buffer.from('ask');
function writeSafe(file, text) { fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); }

class Hub {
  constructor(dir, { port = PORT, onChange = () => {} } = {}) {
    Object.assign(this, { dir, wantPort: port, onChange, docs: new Map(), waiters: new Set(), seen: new Set(), bad: new Map(), seq: 0, server: null });
    // a link ends only when a person ends it, so its keys are kept twice
    this.meta = null; for (const f of [this.metaFile(), `${this.metaFile()}.bak`]) try { const m = JSON.parse(fs.readFileSync(f, 'utf8')); if (m.id && m.key) { this.meta = m; break; } } catch { /* the other copy, or not linked */ }
  }
  metaFile() { return path.join(this.dir, 'link.json'); }
  file(c, id) { return path.join(this.dir, c, `${sha(id).slice(0, 32)}.json`); }
  saveMeta() { const t = JSON.stringify(this.meta); writeSafe(this.metaFile(), t); writeSafe(`${this.metaFile()}.bak`, t); }
  get key() { return Buffer.from(this.meta.key, 'base64url'); }
  get enabled() { return !!this.meta; }

  async start() {
    fs.mkdirSync(this.dir, { recursive: true });
    for (const c of COLS) {
      fs.mkdirSync(path.join(this.dir, c), { recursive: true });
      for (const f of fs.readdirSync(path.join(this.dir, c))) {
        if (!f.endsWith('.json')) continue;
        try { const d = JSON.parse(fs.readFileSync(path.join(this.dir, c, f), 'utf8')); this.docs.set(`${c}/${d.id}`, d); this.seq = Math.max(this.seq, d.rev); } catch { /* a damaged copy is uploaded again by the next device */ }
      }
    }
    if (!this.meta) { this.meta = { id: crypto.randomBytes(9).toString('base64url'), key: crypto.randomBytes(32).toString('base64url'), accounts: {}, tokens: {} }; this.saveMeta(); }
    if (this.server) return;
    for (let p = this.meta.port || this.wantPort, n = 0; ; p++, n++) {
      try { await this.listen(p); if (this.meta.port !== p) { this.meta.port = p; this.saveMeta(); } break; } catch (e) { if (e.code !== 'EADDRINUSE' || n > 8) throw e; }
    }
    // a phone that lost the PC's address shouts the link id; only this PC answers
    this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.udp.on('message', (m, r) => { if (isPrivate(r.address) && m.toString() === `CCSD?${this.meta.id}`) this.udp.send(`CCSD!${this.meta.id}:${this.meta.port}`, r.port, r.address); });
    this.udp.on('error', () => {});
    this.udp.bind(PORT);
  }
  listen(port) {
    return new Promise((res, rej) => {
      const s = http.createServer((q, r) => this.http(q, r));
      s.headersTimeout = 10000; s.requestTimeout = 120000; s.maxConnections = 200;
      s.once('error', rej); s.listen(port, '0.0.0.0', () => { s.off('error', rej); s.on('error', () => {}); this.server = s; res(); });
    });
  }
  /** Stops and forgets the link. The data itself stays in the app's own database on every device. */
  async stop() {
    if (this.server) { this.ending = true; for (const w of [...this.waiters]) w(); await new Promise((r) => setTimeout(r, 600)); } // devices that are listening are told
    await this.close(); this.ending = false;
    for (const c of COLS) fs.rmSync(path.join(this.dir, c), { recursive: true, force: true });
    for (const f of [this.metaFile(), `${this.metaFile()}.bak`]) fs.rmSync(f, { force: true });
    this.meta = null; this.docs.clear();
  }
  async close() {
    for (const w of this.waiters) w();
    try { this.udp?.close(); } catch { /* already closed */ }
    const s = this.server; this.server = this.udp = null;
    if (s) await new Promise((r) => { s.close(r); s.closeAllConnections(); });
  }
  /** New key: every linked phone must scan the code again. */
  rotate() { this.meta.key = crypto.randomBytes(32).toString('base64url'); this.meta.tokens = {}; this.saveMeta(); }
  /** Cuts off one device. It is told so the next time it asks, and must scan the code again to come back. */
  unlink(i) {
    for (const [k, x] of Object.entries(this.meta.tokens)) if ((x.i || k) === i) delete this.meta.tokens[k];
    (this.meta.gone ??= {})[i] = Date.now(); this.saveMeta(); this.changed();
  }
  info() {
    const m = this.meta, devices = m && Object.entries(m.tokens).filter(([, x]) => x.d).map(([k, x]) => ({ id: x.i || k, name: x.d, user: x.u, at: x.at, pc: !!x.pc }));                 // in the order they joined: a list that moves invites a wrong click
    return m && { link: { id: m.id, key: m.key, hosts: addresses().slice(0, 4), port: m.port }, name: os.hostname(), running: !!this.server, devices };
  }

  http(q, r) {
    const end = (code, body) => { r.writeHead(code, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(body); };
    if (!isPrivate(q.socket.remoteAddress)) return q.socket.destroy();
    if (q.method !== 'POST' || q.url !== '/ccsd') return end(404);
    const parts = []; let size = 0;
    q.on('data', (b) => { size += b.length; if (size > MAX) q.destroy(); else parts.push(b); });
    q.on('error', () => {});
    q.on('end', async () => {
      const raw = Buffer.concat(parts), key = this.meta && this.key; let msg;
      try { msg = JSON.parse(open(key, raw, ASK)); } catch { return end(403); }
      const iv = raw.subarray(0, 12), id = iv.toString('base64');
      if (this.seen.has(id)) return end(409);               // a recorded message played again
      this.seen.add(id); if (this.seen.size > 50000) this.seen.delete(this.seen.values().next().value);
      let out;
      try { out = { v: await this.call(msg, false, q) }; } catch (e) { out = { err: e.code || 'HTTP500' }; if (!e.code) console.error(e); }
      if (!r.destroyed) end(200, seal(key, JSON.stringify(out), iv)); // bound to the question, so answers cannot be swapped
    });
  }

  bump() { this.seq = Math.max(this.seq + 1, Date.now()); return this.seq; }
  changed() { for (const w of [...this.waiters]) w(); this.onChange(); }
  role(u) { return this.docs.get(`users/${u}`)?.v; }
  /** One token per device. Signing in again replaces the device's own token and never pushes another device out. */
  token(u, m, local) {
    const t = crypto.randomBytes(32).toString('base64url'), i = local ? 'here' : String(m.i || '').slice(0, 40);
    if (i) for (const [k, x] of Object.entries(this.meta.tokens)) if (x.i === i) delete this.meta.tokens[k];
    this.meta.tokens[sha(t)] = { u, at: Date.now(), ...(i && { i }), ...(!local && { d: String(m.d || '?').slice(0, 60) }) }; if (i && this.meta.gone) delete this.meta.gone[i]; this.saveMeta(); setImmediate(this.onChange);
    return { idToken: t, refreshToken: '-', expiresIn: String(3650 * 86400) };
  }
  account(u, p) {
    if (!/^[a-z0-9_.-]{3,24}$/.test(u) || typeof p !== 'string' || p.length < 4) throw fail('WEAK_PASSWORD');
    const salt = crypto.randomBytes(16).toString('hex'); this.meta.accounts[u] = { salt, hash: hashPw(p, salt) }; this.saveMeta();
  }

  /** One question from a device. "local" is this PC's own window. */
  async call(m, local, req) {
    const A = this.meta.accounts;
    if (!local && !(Math.abs(Date.now() - m.now) < DAY)) throw fail('CLOCK');
    if (this.ending) throw fail('UNLINKED');
    const th = sha(String(m.t || '')), tok = local ? null : this.meta.tokens[th], who = tok?.u, me = who && this.role(who), admin = local || me?.role === 'admin';
    if (me?.disabled) throw fail('USER_DISABLED');
    if (tok) { const old = Date.now() - tok.at > 6e5 || !tok.d || (m.i && !tok.i); tok.at = Date.now(); tok.d = String(m.d || '?').slice(0, 60); if (m.pc) tok.pc = true; if (m.i) tok.i ??= String(m.i).slice(0, 40); if (old) this.saveMeta(); }
    else if (!local && this.meta.gone?.[m.i] && !(m.join && m.op === 'signInWithPassword')) throw fail('UNLINKED'); // only scanning the code brings it back

    if (m.op === 'signInWithPassword') {
      const a = Object.hasOwn(A, m.u) ? A[m.u] : null, b = this.bad.get(m.u);
      if (b && b.n >= 8 && Date.now() - b.at < 3e5) throw fail('TOO_MANY_ATTEMPTS');
      const h = Buffer.from(hashPw(String(m.p), a?.salt || '-')), ok = a && crypto.timingSafeEqual(h, Buffer.from(a.hash));
      if (!ok) { this.bad.set(m.u, { n: (b && Date.now() - b.at < 3e5 ? b.n : 0) + 1, at: Date.now() }); throw fail('INVALID_LOGIN_CREDENTIALS'); }
      this.bad.delete(m.u);
      if (this.role(m.u)?.disabled) throw fail('USER_DISABLED');
      return this.token(m.u, m);
    }
    if (m.op === 'signUp') {
      if (Object.hasOwn(A, m.u)) throw fail('EMAIL_EXISTS');
      if (!admin) throw fail('LINK_SIGNUP');
      this.account(m.u, m.p); return m.keep ? this.token(m.u, m, local) : {};
    }
    if (local && m.op === 'enrol') {       // accounts that already exist on this PC keep their passwords
      for (const u of m.users) if (u.hash && u.salt) A[u.username] = { salt: u.salt, hash: u.hash };
      this.saveMeta(); return this.token(m.u, m, true);
    }
    if (!local && !who) throw fail('NO_TOKEN');
    if (m.op === 'changePw') { const u = local ? m.u : who; this.account(u, m.p); return this.token(u, m, local); } // the other devices stay linked
    if (m.op === 'leave') { if (tok) { delete this.meta.tokens[th]; this.saveMeta(); this.changed(); } return null; }
    if (local && m.op === 'unlink') { this.unlink(String(m.i)); return null; }
    if (m.op === 'wait') {
      if (m.seen === this.seq) await new Promise((r) => { const done = () => { clearTimeout(t); this.waiters.delete(done); r(); }, t = setTimeout(done, 25000); this.waiters.add(done); req?.socket.once('close', done); });
      if (this.ending || (!local && !this.meta?.tokens[th])) throw fail('UNLINKED');
      return this.seq;
    }
    if (!COLS.includes(m.c)) throw fail('HTTP404');
    const k = `${m.c}/${m.id}`, d = this.docs.get(k);
    if (m.op === 'get') return d ? { v: d.v, rev: String(d.rev) } : { v: null, rev: null };
    // cut-off in the asking device's clock, translated to this PC's clock
    if (m.op === 'since') { const ts = m.ts > 0 ? m.ts + (Date.now() - m.now) : 0; return [...this.docs].filter(([x, y]) => x.startsWith(`${m.c}/`) && y.at >= ts).map(([, y]) => y.v); }
    if (typeof m.id !== 'string' || !m.id || m.id.length > 200) throw fail('HTTP400');
    if (!admin && ADMIN_ONLY.has(m.c)) return null;            // a normal user's copy never overrules the admin
    if (m.op === 'put') {
      if (m.rev !== undefined && (m.rev === null ? d : String(d?.rev) !== m.rev)) throw fail('FAILED_PRECONDITION');
      const n = { id: m.id, v: m.v, at: Date.now(), rev: this.bump() };
      writeSafe(this.file(m.c, m.id), JSON.stringify(n)); this.docs.set(k, n); this.changed(); return null;
    }
    if (m.op === 'del') { if (d) { fs.rmSync(this.file(m.c, m.id), { force: true }); this.docs.delete(k); this.bump(); this.changed(); } return null; }
    throw fail('HTTP400');
  }
}

/* ---------- the other side: a second PC joining the link ---------- */
const lastHost = new Map();
function post(host, port, body, wait) {
  return new Promise((res, rej) => {
    const q = http.request({ host, port, path: '/ccsd', method: 'POST', agent: false, headers: { 'Content-Length': body.length } }, (r) => { const p = []; r.on('data', (b) => p.push(b)); r.on('end', () => { clearTimeout(t); res({ status: r.statusCode, body: Buffer.concat(p) }); }); r.on('error', rej); });
    let t = setTimeout(() => q.destroy(new Error('timeout')), 3000);
    q.on('socket', (s) => s.once('connect', () => { clearTimeout(t); t = setTimeout(() => q.destroy(new Error('timeout')), wait); }));
    q.on('error', (e) => { clearTimeout(t); rej(e); }); q.end(body);
  });
}
function find(id) {
  return new Promise((res) => {
    const s = dgram.createSocket('udp4'), end = (v) => { clearTimeout(t); try { s.close(); } catch { /* closed */ } res(v); }, t = setTimeout(() => end(null), 1500);
    s.on('error', () => end(null));
    s.on('message', (m, r) => { const x = /^CCSD!(.+):(\d+)$/.exec(m.toString()); if (x && x[1] === id && isPrivate(r.address)) end({ host: r.address, port: +x[2] }); });
    s.bind(() => {
      s.setBroadcast(true);
      const nets = Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal).map((x) => { const m = x.netmask.split('.'); return x.address.split('.').map((b, i) => (b & m[i]) | (~m[i] & 255)).join('.'); });
      for (const to of new Set(['255.255.255.255', ...nets])) s.send(`CCSD?${id}`, PORT, to, () => {});   // some networks refuse one or the other
    });
  });
}
/** Sends one question to the PC and returns its answer as text; throws OFFLINE when it cannot be reached. */
async function ask(link, text) {
  const key = Buffer.from(link.key, 'base64url'), known = lastHost.get(link.id);
  const list = [...(known ? [known] : []), ...link.hosts.map((host) => ({ host, port: link.port }))].filter((h) => isPrivate(h.host));
  const go = async (h) => {
    const body = seal(key, text, ASK), r = await post(h.host, h.port, body, 45000);
    if (r.status === 403) throw fail('LINK_KEY');
    if (r.status !== 200) throw new Error(`HTTP${r.status}`);
    const out = open(key, r.body, body.subarray(0, 12)); lastHost.set(link.id, h); return out;
  };
  let denied = null;
  for (const h of list) { try { return await go(h); } catch (e) { if (e.code === 'LINK_KEY') denied = e; } }
  const h = await find(link.id);
  if (h) try { return await go(h); } catch (e) { if (e.code === 'LINK_KEY') denied = e; }
  throw denied || fail('OFFLINE');
}
module.exports = { Hub, ask, lastHost, hashPw, isPrivate, PORT };
