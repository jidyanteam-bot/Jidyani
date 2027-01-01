// The PC side of the direct link, for the Android test: prints the link code, then "GOT <value>" when the phone's value arrives.
const { Hub } = require('../../desktop-ccsd/link.js'), fs = require('fs'), os = require('os'), path = require('path');
(async () => {
  const hub = new Hub(fs.mkdtempSync(path.join(os.tmpdir(), 'hub-')), { onChange: () => { for (const [k, d] of hub.docs) if (k.startsWith('days/') && d.v.data?.CC01?.po != null) console.log(`GOT ${d.v.data.CC01.po}`); } });
  await hub.start();
  const date = new Date().toISOString().slice(0, 10), now = Date.now();
  await hub.call({ op: 'signUp', u: 'boss', p: 'pass1234' }, true);
  await hub.call({ op: 'put', c: 'users', id: 'boss', v: { username: 'boss', name: 'Boss', role: 'admin', updatedAt: now } }, true);
  await hub.call({ op: 'put', c: 'days', id: date, v: { date, data: { CC01: { bo: 5005 } }, ts: { CC01: { bo: now } }, updatedAt: now, updatedBy: 'boss' } }, true);
  const { link } = hub.info();
  console.log(`CODE CCSD2:${Buffer.from(JSON.stringify({ i: link.id, k: link.key, h: ['10.0.2.2'], p: link.port, n: 'PC' })).toString('base64')}`); // 10.0.2.2 is the emulator's name for this computer
})();
