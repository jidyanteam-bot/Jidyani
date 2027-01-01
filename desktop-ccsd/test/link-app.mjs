// Two real copies of the app on one machine: one is the PC, the other joins it like a phone does. Every change must travel by itself.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const require = createRequire(import.meta.url), { _electron } = (() => { try { return require('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const root = path.resolve(import.meta.dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-')), errors = [], shots = process.env.SHOTS, exe = process.env.APP_EXE;
const step = async (n, f) => { const t = Date.now(); await f(); console.log(`✓ ${n} ${Date.now() - t}ms`); };
const start = async who => { const app = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${path.join(tmp, who)}`], env: { ...process.env, CCSD_LINK_PORT: '47841' } }), page = await app.firstWindow(); page.on('pageerror', e => errors.push(`${who}: ${e.stack}`)); await app.evaluate(({ app }, d) => app.setPath('documents', d), tmp); return { app, page }; };
const entry = async p => { await p.keyboard.press('Control+2'); await p.waitForSelector('.chips'); if (!await p.locator('.gridwrap').count()) await p.locator('.bar .seg button').first().click(); await p.waitForSelector('.gridwrap'); };
const cell = (p, r, c) => p.locator(`[data-cell="${r}:${c}"]`), type = async (p, r, c, v) => { await cell(p, r, c).click(); await p.keyboard.type(v); await p.keyboard.press('Enter'); };
const sees = (p, r, c, v, ms = 6000) => p.waitForFunction(([k, x]) => document.querySelector(`[data-cell="${k}"]`)?.value === x, [`${r}:${c}`, v], { timeout: ms });
const settings = async p => { await p.keyboard.press('Control+7'); await p.locator('.subnav button').nth(1).click(); };
let pc, ph, code;
try {
  [pc, ph] = await Promise.all([start('pc'), start('phone')]);
  await step('PC: account, a value, start the link', async () => {
    await pc.page.fill('[name=u]', 'samer'); await pc.page.fill('[name=p]', 'pass1234'); await pc.page.fill('[name=p2]', 'pass1234'); await pc.page.click('[type=submit]'); await pc.page.waitForSelector('.shell');
    await entry(pc.page); await type(pc.page, 0, 0, '500'); await settings(pc.page); if (shots) await pc.page.screenshot({ path: `${shots}/link-before.png` });
    await pc.page.getByRole('button', { name: 'تشغيل الربط' }).click(); await pc.page.waitForSelector('.qr'); await pc.page.waitForTimeout(300); if (shots) await pc.page.screenshot({ path: `${shots}/link-pc.png`, fullPage: true });
    const { linkCode } = { linkCode: i => 'CCSD2:' + Buffer.from(JSON.stringify({ i: i.link.id, k: i.link.key, h: ['127.0.0.1', ...i.link.hosts], p: i.link.port, n: i.name })).toString('base64') }; code = linkCode(await pc.page.evaluate(() => window.desktop.linkHost('info')));
  });
  await step('phone: scan code, sign in with the PC account, data is there', async () => {
    await ph.page.getByText('ربط بالكمبيوتر أو بالسيرفر').click(); await ph.page.fill('[name=code]', code); await ph.page.click('[type=submit]'); await ph.page.fill('[name=u]', 'samer'); await ph.page.fill('[name=p]', 'pass1234'); await ph.page.click('[type=submit]'); await ph.page.waitForSelector('.shell');
    await entry(ph.page); await sees(ph.page, 0, 0, '500');
  });
  await entry(pc.page);
  await step('phone → PC by itself', async () => { await type(ph.page, 1, 1, '77'); await sees(pc.page, 1, 1, '77'); });
  await step('PC → phone by itself', async () => { await type(pc.page, 2, 1, '88'); await sees(ph.page, 2, 1, '88'); });
  await step('both type at once: nothing is lost', async () => { await Promise.all([type(ph.page, 3, 0, '31'), type(pc.page, 3, 1, '32')]); for (const p of [pc.page, ph.page]) { await sees(p, 3, 0, '31'); await sees(p, 3, 1, '32'); } });
  await step('then the link goes quiet (no endless traffic)', async () => { await pc.page.waitForTimeout(2500); const seq = () => pc.page.evaluate(async () => (await window.desktop.linkLocal({ op: 'wait', seen: -1 })).v), a = await seq(); await pc.page.waitForTimeout(3000); assert.equal(await seq(), a); });
  await step('"without internet" keeps the link working', async () => { await settings(ph.page); await ph.page.locator('.pick button').first().click(); if (shots) await ph.page.screenshot({ path: `${shots}/link-phone.png` }); await entry(ph.page); await type(ph.page, 4, 1, '44'); await sees(pc.page, 4, 1, '44'); });
  await step('PC closed: phone keeps working, then sends everything when it is back', async () => {
    await pc.app.close(); await type(ph.page, 5, 0, '55'); await ph.page.waitForSelector('.state.warn', { timeout: 15000 }); pc = await start('pc'); await pc.page.waitForSelector('.shell'); await entry(pc.page); await sees(pc.page, 5, 0, '55', 20000);
  });
  await step('a new code cuts the phone off', async () => { await pc.page.evaluate(() => window.desktop.linkHost('rotate')); await settings(ph.page); await ph.page.getByRole('button', { name: 'مزامنة الآن' }).last().click(); await ph.page.getByText('أُلغي رمز هذا الجهاز').waitFor({ timeout: 15000 }); });
  await step('background: closing the window leaves the link running', async () => {
    await pc.page.evaluate(() => window.desktop.linkBackground(true)); await pc.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()); await pc.page.waitForTimeout(500);
    assert.deepEqual(await pc.app.evaluate(({ BrowserWindow }) => [BrowserWindow.getAllWindows().length, BrowserWindow.getAllWindows()[0].isVisible()]), [1, false]); assert.equal(await pc.page.evaluate(async () => (await window.desktop.linkHost('info')).running), true); await pc.page.evaluate(() => window.desktop.linkBackground(false));
  });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e, errors); if (shots) for (const [n, x] of [['pc', pc], ['phone', ph]]) await x?.page.screenshot({ path: `${shots}/link-fail-${n}.png` }).catch(() => {}); process.exitCode = 1; }
await Promise.all([pc, ph].map(x => x?.app.close().catch(() => {}))); fs.rmSync(tmp, { recursive: true, force: true });
