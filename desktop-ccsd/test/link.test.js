// node --test test/link.test.js
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { Hub, ask, isPrivate, lastHost } = require('../link.js');
const hubAddresses = () => Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal && isPrivate(x.address));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-')); let hub, link, tok;
const q = async (m, l = link) => { const r = JSON.parse(await ask(l, JSON.stringify({ d: 'test', now: Date.now(), t: tok, ...m }))); if (r.err) throw Object.assign(new Error(r.err), { code: r.err }); return r.v; };
const code = (c) => (e) => e.code === c;
before(async () => { hub = new Hub(dir, { port: 47811 }); await hub.start(); link = { ...hub.info().link, hosts: ['127.0.0.1'] }; });
after(async () => { await hub.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('only an enrolled account gets in', async () => {
  await assert.rejects(q({ op: 'get', c: 'days', id: 'x' }), code('NO_TOKEN'));
  await assert.rejects(q({ op: 'signUp', u: 'intruder', p: 'pass1234' }), code('LINK_SIGNUP'));
  await hub.call({ op: 'signUp', u: 'boss', p: 'pass1234' }, true); await hub.call({ op: 'put', c: 'users', id: 'boss', v: { username: 'boss', role: 'admin' } }, true);
  await assert.rejects(q({ op: 'signInWithPassword', u: 'boss', p: 'wrong' }), code('INVALID_LOGIN_CREDENTIALS'));
  await assert.rejects(q({ op: 'signInWithPassword', u: '__proto__', p: 'wrong' }), code('INVALID_LOGIN_CREDENTIALS'));
  tok = (await q({ op: 'signInWithPassword', u: 'boss', p: 'pass1234' })).idToken;
  await assert.rejects(q({ op: 'get', c: 'days', id: 'x' }, { ...link, key: Buffer.alloc(32).toString('base64url') }), code('LINK_KEY'));
});
test('documents: conflict detection, upload-time query with a wrong phone clock, disk', async () => {
  await q({ op: 'put', c: 'days', id: 'd1', v: { a: 1 }, rev: null }); const g = await q({ op: 'get', c: 'days', id: 'd1' });
  await assert.rejects(q({ op: 'put', c: 'days', id: 'd1', v: { a: 2 }, rev: null }), code('FAILED_PRECONDITION'));
  await q({ op: 'put', c: 'days', id: 'd1', v: { a: 2 }, rev: g.rev }); await assert.rejects(q({ op: 'put', c: 'days', id: 'd1', v: {}, rev: g.rev }), code('FAILED_PRECONDITION'));
  const skew = -3 * 36e5, now = Date.now() + skew; assert.equal((await q({ op: 'since', c: 'days', ts: now - 6e4, now })).length, 1); assert.equal((await q({ op: 'since', c: 'days', ts: now + 6e4, now })).length, 0);
  const again = new Hub(dir, { port: 47821 }); again.meta.port = 47821; await again.start(); assert.deepEqual(again.docs.get('days/d1').v, { a: 2 }); await again.close();
});
test('a waiting device hears about a change at once', async () => {
  const seen = await q({ op: 'wait', seen: -1 }), t = Date.now(), w = q({ op: 'wait', seen }); setTimeout(() => void hub.call({ op: 'put', c: 'days', id: 'd2', v: {} }, true), 150);
  assert.notEqual(await w, seen); assert.ok(Date.now() - t < 1500);
});
test('a normal user cannot promote himself or change products; a disabled one is locked out', async () => {
  await q({ op: 'signUp', u: 'worker', p: 'pass1234' }); await q({ op: 'put', c: 'users', id: 'worker', v: { username: 'worker', role: 'user' } });
  const boss = tok; tok = (await q({ op: 'signInWithPassword', u: 'worker', p: 'pass1234' })).idToken; const mine = tok;
  await q({ op: 'put', c: 'users', id: 'worker', v: { username: 'worker', role: 'admin' } }); assert.equal(hub.role('worker').role, 'user'); await assert.rejects(q({ op: 'signUp', u: 'another', p: 'pass1234' }), code('LINK_SIGNUP'));
  tok = boss; await q({ op: 'put', c: 'users', id: 'worker', v: { username: 'worker', role: 'user', disabled: true } }); tok = mine; await assert.rejects(q({ op: 'get', c: 'days', id: 'd1' }), code('USER_DISABLED')); tok = boss;
});
test('nothing readable on the wire, and a replayed message is refused', async () => {
  let raw; const spy = http.createServer((a, b) => { const p = []; a.on('data', (x) => p.push(x)).on('end', () => { raw = Buffer.concat(p); b.writeHead(500).end(); }); }).listen(47831); await new Promise((r) => spy.once('listening', r));
  await assert.rejects(ask({ ...link, id: 'spy', port: 47831 }, JSON.stringify({ op: 'put', c: 'days', id: 'd9', secret: 'SECRET-WORD', now: Date.now(), t: tok, v: {} })), code('OFFLINE')); spy.close(); spy.closeAllConnections();
  assert.ok(!raw.toString('latin1').includes('SECRET-WORD'));
  const send = () => fetch(`http://127.0.0.1:${link.port}/ccsd`, { method: 'POST', body: raw }).then((r) => r.status); assert.equal(await send(), 200); assert.equal(await send(), 409);
});
test('finds the PC again when its address changed', { skip: !hubAddresses().length && 'no private network here' }, async () => { lastHost.clear(); assert.equal((await q({ op: 'get', c: 'days', id: 'd1' }, { ...link, hosts: ['127.0.0.9'], port: 1 })).v.a, 2); });
test('many phones: each has its own place, and a link ends only when one side ends it', async () => {
  const phone = (i) => { let t; const ask1 = async (m) => { const k = tok; tok = t; try { return await q({ d: 'SM-A54', i, ...m }); } finally { tok = k; } }; return { ask: ask1, join: async (join = true) => { t = (await ask1({ op: 'signInWithPassword', u: 'boss', p: 'pass1234', join })).idToken; } }; }, get = { op: 'get', c: 'days', id: 'd1' }, all = [];
  for (let n = 0; n < 30; n++) { const p = phone(`phone-${n}`); await p.join(); all.push(p); }
  for (const p of all) assert.equal((await p.ask(get)).v.a, 2);                                     // 30 phones of one model and one account
  const ids = () => hub.info().devices.filter((d) => d.id.startsWith('phone-')).map((d) => d.id); assert.equal(ids().length, 30);
  await all[0].join(); await all[0].ask({ op: 'changePw', p: 'pass1234' }); assert.equal(ids().length, 30); assert.equal((await all[1].ask(get)).v.a, 2); // signing in again or a new password cuts nobody off
  const seen = await all[3].ask({ op: 'wait', seen: -1 }), waiting = assert.rejects(all[3].ask({ op: 'wait', seen }), code('UNLINKED')); await new Promise((r) => setTimeout(r, 100));
  await hub.call({ op: 'unlink', i: 'phone-3' }, true); await waiting; await assert.rejects(all[3].ask(get), code('UNLINKED')); await assert.rejects(all[3].join(false), code('UNLINKED')); assert.equal((await all[4].ask(get)).v.a, 2);
  await all[3].join(); assert.equal((await all[3].ask(get)).v.a, 2);                                // the code was scanned again
  await all[5].ask({ op: 'leave' }); assert.ok(!ids().includes('phone-5')); assert.equal(ids().length, 29);
  fs.writeFileSync(path.join(dir, 'link.json'), '{broken'); const again = new Hub(dir, { port: 47841 }); assert.equal(again.meta.id, link.id); assert.equal(again.info().devices.length, hub.info().devices.length); hub.saveMeta(); // a damaged file, a restart
});
test('a new key disconnects everyone; public addresses are refused', async () => { hub.rotate(); await assert.rejects(q({ op: 'get', c: 'days', id: 'd1' }), code('LINK_KEY')); assert.deepEqual(['8.8.8.8', '192.168.1.5', '172.32.0.1', '100.100.1.1', 'x'].map(isPrivate), [false, true, false, true, false]); });
