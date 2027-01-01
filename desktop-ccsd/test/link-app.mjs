// Two real copies of the app on one machine: one is the PC, the other joins it like a phone does. Every change must travel by itself.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const require = createRequire(import.meta.url), { _electron } = (() => { try { return require('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const root = path.resolve(import.meta.dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-')), errors = [], shots = process.env.SHOTS, exe = process.env.APP_EXE;
const step = async (n, f) => { const t = Date.now(); await f(); console.log(`✓ ${n} ${Date.now() - t}ms`); };
const start = async who => { const app = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${path.join(tmp, who)}`], env: { ...process.env, CCSD_LINK_PORT: '47841' } }), page = await app.firstWindow(); page.on('pageerror', e => errors.push(`${who}: ${e.stack}`)); await app.evaluate(({ app }, d) => app.setPath('documents', d), tmp); return { app, page }; };
const entry = async p => { await p.keyboard.press('Control+2'); await p.waitForSelector('.chips'); if (!await p.locator('.gridwrap').count()) await p.locator('.bar .seg button').first().click(); await p.waitForSelector('.gridwrap'); };
const cell = (p, r, c) => p.locator(`[data-cell="${r}:${c}"]`), type = async (p, r, c, v) => { await cell(p, r, c).click(); await p.keyboard.type(v); await p.keyboard.press('Enter'); };
const sees = (p, r, c, v, ms = 6000) => p.waitForFunction(([k, x]) => document.querySelector(`[data-cell="${k}"]`)?.value === x, [`${r}:${c}`, v], { timeout: ms });
const settings = async p => { await p.keyboard.press('Control+0'); await p.locator('.subnav').getByRole('button', { name: 'المزامنة', exact: true }).click(); };
let pc, ph, ph2, code;
try {
  [pc, ph] = await Promise.all([start('pc'), start('phone')]);
  await step('PC: account, a value, start the link', async () => {
    await pc.page.fill('[name=u]', 'samer'); await pc.page.fill('[name=p]', 'pass1234'); await pc.page.fill('[name=p2]', 'pass1234'); await pc.page.click('[type=submit]'); await pc.page.waitForSelector('.shell');
    await entry(pc.page); await type(pc.page, 0, 0, '500');
    await pc.page.getByRole('button', { name: 'ربط جهاز' }).click(); await pc.page.waitForSelector('.pair .qr'); await pc.page.waitForTimeout(300); if (shots) await pc.page.screenshot({ path: `${shots}/link-qr.png` });
    const seen = (await pc.page.evaluate(async b => window.desktop.codes(Uint8Array.from(atob(b), c => c.charCodeAt(0))), (await pc.page.locator('.pair .qr').getAttribute('src')).split(',')[1]))[0]; assert.match(seen, /^CCSD2:/); assert.equal(JSON.parse(Buffer.from(seen.slice(6), 'base64').toString()).u, 'samer');
    assert.equal(await pc.page.evaluate(() => window.desktop.linkBackground()), true, 'stays linked after the window is closed'); await pc.page.evaluate(() => window.desktop.linkBackground(false));
    const { linkCode } = { linkCode: i => 'CCSD2:' + Buffer.from(JSON.stringify({ i: i.link.id, k: i.link.key, h: ['127.0.0.1', ...i.link.hosts], p: i.link.port, n: i.name })).toString('base64') }; code = linkCode(await pc.page.evaluate(() => window.desktop.linkHost('info')));
  });
  await step('phone: scan code, sign in with the PC account, data is there', async () => {
    await ph.page.getByText('ربط بجهاز آخر أو بالسيرفر').click(); await ph.page.fill('[name=code]', code); await ph.page.click('[type=submit]'); await ph.page.fill('[name=u]', 'samer'); await ph.page.fill('[name=p]', 'pass1234'); await ph.page.click('[type=submit]'); await ph.page.waitForSelector('.shell');
    await entry(ph.page); await sees(ph.page, 0, 0, '500');
  });
  await step('a second phone with the same code', async () => {
    await pc.page.locator('.pair .note.ok').waitFor();
    // another PC: the picture of the code is saved here and uploaded there; then the link file; the code carries the username
    await pc.app.evaluate(({ dialog }, d) => { dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: d + '/' + o.defaultPath.split(/[\\/]/).pop() }); }, tmp); await pc.page.getByRole('button', { name: 'حفظ الرمز كصورة' }).click(); await pc.page.getByText('حُفظ الملف').first().waitFor(); await pc.page.getByRole('button', { name: 'حفظ ملف ربط' }).click(); await pc.page.waitForTimeout(500);
    const saved = fs.readdirSync(tmp), png = path.join(tmp, saved.find(f => f.endsWith('.png'))), file = path.join(tmp, saved.find(f => f.endsWith('.ccsdlink'))), text = fs.readFileSync(file, 'utf8'); assert.match(text, /^ccsd:\/\/link\/CCSD2:/);
    const real = JSON.parse(Buffer.from(text.split('CCSD2:')[1], 'base64').toString()), here = code; if (!real.h.length) { real.h = ['127.0.0.1']; } const local = path.join(tmp, 'local.ccsdlink'); fs.writeFileSync(local, 'ccsd://link/CCSD2:' + Buffer.from(JSON.stringify({ ...real, h: ['127.0.0.1', ...real.h] })).toString('base64'));
    ph2 = await start('phone2'); const p = ph2.page; await p.getByText('ربط بجهاز آخر أو بالسيرفر').click(); await p.locator('input[type=file]').first().setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('nothing') }); await p.getByText('لا يوجد رمز ربط واضح').waitFor(); if (shots) await p.screenshot({ path: `${shots}/link-upload.png` });
    await p.locator('input[type=file]').first().setInputFiles(png); await p.locator('[name=u]').waitFor(); assert.equal(await p.inputValue('[name=u]'), 'samer'); await p.getByRole('button', { name: 'إلغاء الربط' }).click(); // the picture is read; the test machine may have no network address in it
    await p.getByText('ربط بجهاز آخر أو بالسيرفر').click(); await p.locator('input[type=file]').first().setInputFiles(local); await p.locator('[name=u]').waitFor(); code = here; await p.fill('[name=p]', 'pass1234'); await p.click('[type=submit]'); await p.waitForSelector('.shell'); await entry(p); await sees(p, 0, 0, '500');
    await pc.page.waitForFunction(() => document.querySelectorAll('.devs li').length === 2); if (shots) await pc.page.screenshot({ path: `${shots}/link-two.png` });
  });
  await step('a change on any device shows on all the others at once', async () => {
    await pc.page.getByRole('button', { name: 'إغلاق' }).click(); await entry(pc.page); await entry(ph.page); const all = [pc.page, ph.page, ph2.page], took = [];
    for (const [n, from] of [0, 1, 2, 0, 1, 2].entries()) { const v = String(700 + n); await cell(all[from], 8 + n, 0).click(); await all[from].keyboard.type(v); const t = Date.now(); await Promise.all(all.filter((_, i) => i !== from).map(p => sees(p, 8 + n, 0, v))); took.push(Date.now() - t); }
    console.log('  ms from the last key to all screens:', took.join(', ')); assert.ok(Math.max(...took) < 2500, String(took)); await pc.page.getByRole('button', { name: 'ربط جهاز' }).click(); await pc.page.waitForSelector('.devs');
  });
  await step('the PC unlinks one phone: it is told and keeps its data, the other stays', async () => {
    await pc.page.getByRole('button', { name: 'إلغاء ربط ' }).last().click(); await pc.page.getByRole('button', { name: 'إلغاء الربط', exact: true }).last().click(); await ph2.page.getByText('ألغى الجهاز الرئيسي الربط').waitFor({ timeout: 15000 }); await sees(ph2.page, 0, 0, '500'); await pc.page.waitForFunction(() => document.querySelectorAll('.devs li').length === 1);
  });
  await step('it links again from inside the app, then ends the link itself', async () => {
    const p = ph2.page; await settings(p); await p.getByRole('button', { name: 'الانضمام إلى جهاز آخر' }).click(); await p.locator('.modal input[type=file]').setInputFiles(path.join(tmp, 'local.ccsdlink')); await p.waitForFunction(() => document.querySelector('[name=as]')?.value === 'samer' && document.querySelector('[name=cfg]').value.startsWith('ccsd:')); await p.fill('[name=pw]', 'pass1234'); await p.locator('.modal [type=submit]').click(); await pc.page.waitForFunction(() => document.querySelectorAll('.devs li').length === 2, null, { timeout: 15000 });
    await p.getByRole('button', { name: 'إلغاء الربط' }).click(); await p.getByRole('button', { name: 'فصل', exact: true }).click(); await pc.page.waitForFunction(() => document.querySelectorAll('.devs li').length === 1, null, { timeout: 15000 }); await ph2.app.close(); ph2 = null; await pc.page.getByRole('button', { name: 'إغلاق' }).click();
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
  await step('opening a link file starts the app with the code filled in', async () => {
    const app = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${path.join(tmp, 'opened')}`, path.join(tmp, 'local.ccsdlink')] }), p = await app.firstWindow(); await p.waitForFunction(() => document.querySelector('[name=u]')?.value === 'samer'); await app.close();
  });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e, errors); if (shots) for (const [n, x] of [['pc', pc], ['phone', ph], ['phone2', ph2]]) await x?.page.screenshot({ path: `${shots}/link-fail-${n}.png` }).catch(() => {}); process.exitCode = 1; }
await Promise.all([pc, ph, ph2].map(x => x?.app.close().catch(() => {}))); fs.rmSync(tmp, { recursive: true, force: true });
