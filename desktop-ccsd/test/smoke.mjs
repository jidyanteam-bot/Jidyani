// Starts the real Windows app shell and checks the native parts: window, files, PDF, backups, flush on close, upgrade.
// APP_EXE tests a packaged build. OLD_ELECTRON (+ OLD_APP, + SETUP to install over it) first create data with the previous version, to prove that an update keeps it.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url), { _electron } = (() => { try { return require('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const root = path.resolve(import.meta.dirname, '..'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-')), data = path.join(tmp, 'data'), out = path.join(tmp, 'out');
fs.mkdirSync(data); fs.mkdirSync(out);
const sw = process.platform === 'linux' ? ['--no-sandbox'] : [];
const step = async (n, f) => { const t = Date.now(); await f(); console.log(`✓ ${n} ${Date.now() - t}ms`); };
const exe = process.env.APP_EXE;
let app, page; const errors = [];
const start = async () => {
  app = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [root]), ...sw, `--user-data-dir=${data}`] });
  page = await app.firstWindow(); page.on('pageerror', e => errors.push(e.message));
  await app.evaluate(({ app, dialog }, d) => { app.setPath('documents', d); dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: d + '/' + o.defaultPath.split(/[\\/]/).pop() }); }, out);
};
const signup = async () => { await page.waitForSelector('input'); const n = await page.locator('input:visible').count(); for (let i = 0; i < n; i++) { const el = page.locator('input:visible').nth(i), ty = await el.getAttribute('type'); if (ty === 'password') await el.fill('pass1234'); else if (ty !== 'checkbox') await el.fill('samer'); } await page.locator('form button.pri, form button[type=submit]').first().click(); await page.waitForSelector('.shell'); };
try {
  if (process.env.OLD_ELECTRON) await step('previous version creates an account and a day', async () => {
    const old = await _electron.launch({ executablePath: process.env.OLD_ELECTRON, args: [...(process.env.OLD_APP ? [process.env.OLD_APP] : []), ...sw, `--user-data-dir=${data}`] }), p = await old.firstWindow();
    await p.fill('#au', 'samer'); await p.fill('#ap', 'pass1234'); await p.fill('#ap2', 'pass1234'); await p.click('#ago'); await p.click('#fab'); await p.fill('[data-c=CC01][data-f=bo]', '500'); await p.fill('[data-c=CC01][data-f=po]', '480'); await p.waitForTimeout(900); await old.close();
  });
  if (process.env.SETUP) await step('new installer updates the installed app', async () => execFileSync(process.env.SETUP, ['/S'], { timeout: 180000 }));
  await step('starts', async () => { await start(); if (process.env.OLD_ELECTRON) { await page.waitForSelector('.hero', { timeout: 15000 }); assert.match(await page.locator('.hero strong').innerText(), /480/); } else await signup(); });
  await step('isolated: no Node in the page, bridge present', async () => assert.deepEqual(await page.evaluate(() => [typeof require, typeof process, typeof window.desktop.saveFile, location.protocol, !!document.querySelector('.titlebar')]), ['undefined', 'undefined', 'function', 'file:', true]));
  const cell = () => page.locator('[data-cell="0:0"]');
  await step('a value typed right before closing is kept', async () => {
    await page.keyboard.press('Control+2'); await page.waitForSelector('.chips'); if (!await cell().count()) await page.locator('.bar .seg button').first().click();
    await cell().click(); await page.keyboard.type('4321'); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {}); await app.waitForEvent('close', { timeout: 8000 }).catch(() => {});
    await start(); await page.waitForSelector('.shell'); await page.keyboard.press('Control+2'); await cell().waitFor(); assert.equal(await cell().inputValue(), '4321');
  });
  await step('PDF, Excel file and backups reach the disk', async () => {
    const r = await page.evaluate(async () => { const d = window.desktop; return [await d.pdf('t', true), await d.saveFile('a.xlsx', new Uint8Array([80, 75, 3, 4])), await d.saveFile('../../evil.csv', new Uint8Array([65])), await d.autoBackup('CCSD_Auto_2027-01-01.json', '{"a":1}'), await d.readBackup('CCSD_Auto_2027-01-01.json'), (await d.listBackups()).length, await d.readBackup('../data/window.json').catch(() => 'blocked')]; });
    assert.equal(fs.readFileSync(r[0]).subarray(0, 5).toString(), '%PDF-'); assert.equal(fs.statSync(r[1]).size, 4); assert.equal(path.dirname(r[2]), path.dirname(r[1])); assert.equal(r[3], true); assert.equal(r[4], '{"a":1}'); assert.ok(r[5] >= 1); assert.equal(r[6], 'blocked');
  });
  await step('old automatic backups are pruned to 30, other files stay', async () => {
    fs.writeFileSync(path.join(out, 'CocaCola SD Backups', 'mine.json'), '{}'); fs.utimesSync(path.join(out, 'CocaCola SD Backups', 'mine.json'), 1, 1);
    await page.evaluate(async () => { for (let i = 1; i <= 40; i++) await window.desktop.autoBackup(`CCSD_Auto_2026-${String(1 + i / 28 | 0).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}.json`, '{}'); });
    const f = fs.readdirSync(path.join(out, 'CocaCola SD Backups')); assert.ok(f.includes('mine.json')); assert.ok(f.length <= 32, f.length);
  });
  await step('the page cannot leave the app', async () => { await page.evaluate(() => { location.href = 'https://example.com/'; }); await page.waitForTimeout(400); assert.ok(page.url().startsWith('file:')); });
  if (process.env.SHOTS) { await page.keyboard.press('Control+1'); await page.waitForTimeout(700); await page.screenshot({ path: process.env.SHOTS + '/windows.png' }); }
  assert.deepEqual(errors, []);
} catch (e) { console.error(e, errors); if (process.env.SHOTS) await page?.screenshot({ path: process.env.SHOTS + '/win-fail.png' }).catch(() => {}); process.exitCode = 1; }
await app?.close().catch(() => {}); fs.rmSync(tmp, { recursive: true, force: true });
