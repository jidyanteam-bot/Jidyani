// The phone is the hub here. Windows' own link code talks to it: node hub-client.js '<link json from the log>'
const { ask } = require('../../desktop-ccsd/link.js'), assert = require('assert/strict');
const link = { ...JSON.parse(process.argv[2]), hosts: ['127.0.0.1'], port: 47801 }; let tok;      // adb forward tcp:47801 tcp:<port>
const q = async (m, l = link) => { const r = JSON.parse(await ask(l, JSON.stringify({ d: 'test', now: Date.now(), t: tok, ...m }))); if (r.err) throw Object.assign(new Error(r.err), { code: r.err }); return r.v; };
const code = (c) => (e) => { assert.equal(e.code || e.message, c); return true; };
(async () => {
  await assert.rejects(q({ op: 'get', c: 'days', id: 'x' }), code('NO_TOKEN')); await assert.rejects(q({ op: 'signUp', u: 'intruder', p: 'pass1234' }), code('LINK_SIGNUP'));
  await assert.rejects(q({ op: 'signInWithPassword', u: 'boss', p: 'wrong' }), code('INVALID_LOGIN_CREDENTIALS')); await assert.rejects(q({ op: 'get', c: 'days', id: 'x' }, { ...link, key: Buffer.alloc(32).toString('base64url') }), code('LINK_KEY'));
  tok = (await q({ op: 'signInWithPassword', u: 'boss', p: 'pass1234' })).idToken;
  await q({ op: 'put', c: 'days', id: 'd1', v: { a: 1, t: 'عربي' }, rev: null }); const g = await q({ op: 'get', c: 'days', id: 'd1' }); assert.deepEqual(g.v, { a: 1, t: 'عربي' });
  await assert.rejects(q({ op: 'put', c: 'days', id: 'd1', v: { a: 2 }, rev: null }), code('FAILED_PRECONDITION')); await q({ op: 'put', c: 'days', id: 'd1', v: { a: 2 }, rev: g.rev });
  let n; for (let i = 0, seen = -1; i < 20 && !(n = await q({ op: 'get', c: 'days', id: 'fromPhone' })).v; i++) seen = await q({ op: 'wait', seen }); assert.equal(n.v.n, 7);
  const phone = (i) => { let t; return { ask: (m) => q({ d: 'SM-A54', i, t, ...m }), async join(join = true) { t = (await q({ op: 'signInWithPassword', u: 'boss', p: 'pass1234', d: 'SM-A54', i, join, t: undefined })).idToken; } }; }, [a, b] = [phone('p1'), phone('p2')], get = { op: 'get', c: 'days', id: 'd1' };
  await a.join(); await b.join(); await b.ask(get); const s0 = await b.ask({ op: 'wait', seen: -1 }); await b.ask({ op: 'wait', seen: s0 - 1 }); await a.ask({ op: 'changePw', p: 'pass1234' }); await b.ask(get);
  await q({ op: 'put', c: 'days', id: 'cut', v: { i: 'p2' }, rev: null });              // the phone unlinks p2 when it sees this
  let out; for (let i = 0; i < 20 && !out; i++) { out = await b.ask(get).then(() => null, (e) => e.code); await new Promise((r) => setTimeout(r, 500)); } assert.equal(out, 'UNLINKED'); await assert.rejects(b.join(false), code('UNLINKED')); await b.join(); await b.ask(get); await b.ask({ op: 'leave' }); await assert.rejects(b.ask(get), code('NO_TOKEN'));
  await q({ op: 'put', c: 'days', id: 'done', v: { finished: true }, rev: null }); console.log('✓ phone as hub: accounts, documents, conflicts, waiting, wrong key, several phones, ending one link');
})().catch((e) => { console.error(e); process.exit(1); });
