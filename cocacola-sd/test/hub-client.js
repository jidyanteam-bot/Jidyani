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
  await q({ op: 'put', c: 'days', id: 'done', v: { finished: true }, rev: null }); console.log('✓ phone as hub: accounts, documents, conflicts, waiting, wrong key');
})().catch((e) => { console.error(e); process.exit(1); });
