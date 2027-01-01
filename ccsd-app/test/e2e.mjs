/* End-to-end check on the built files, opened from file:// exactly as both apps do.
   It starts with the v1 page, so it also proves that an upgrade keeps accounts and data. */
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const here = new URL('.', import.meta.url).pathname, V1 = 'file://' + here + 'v1.html', V3 = 'file://' + path.resolve(here, '../dist/index.html'), shots = process.env.SHOTS;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-')), ctx = await pw.chromium.launchPersistentContext(dir, { viewport: { width: 1440, height: 900 }, acceptDownloads: true, colorScheme: 'light' });
const page = await ctx.newPage(), errors = []; page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.stack || e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const step = async (n, f) => { const t = Date.now(); await f(); console.log('✓', n, `${Date.now() - t}ms`); }, shot = n => shots && page.screenshot({ path: `${shots}/${n}.png` }).then(() => 0);
const btn = n => page.getByRole('button', { name: n }), cell = (r, c) => page.locator(`[data-cell="${r}:${c}"]`), today = await page.evaluate(() => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
try {
  await step('v1: create admin and enter a day', async () => {
    await page.goto(V1); await page.fill('#au', 'samer'); await page.fill('#ap', 'pass1234'); await page.fill('#ap2', 'pass1234'); await page.click('#ago'); await page.waitForSelector('#fab');
    await page.click('#fab'); await page.fill('[data-c=CC01][data-f=bo]', '500'); await page.fill('[data-c=CC01][data-f=po]', '480'); await page.waitForTimeout(900);
  });
  await step('v3 opens the same database: session and figures are there', async () => {
    errors.length = 0; await page.goto(V3); await page.waitForSelector('.hero'); assert.match(await page.locator('.hero strong').innerText(), /480/); await shot('migrated');
  });
  await step('sign out and back in with the v1 password', async () => {
    await page.getByRole('button', { name: /الإعدادات/ }).first().click(); await btn('خروج').click(); await page.fill('[name=u]', 'samer'); await page.fill('[name=p]', 'wrong999'); await page.click('[type=submit]'); await page.getByRole('alert').waitFor(); await shot('login');
    await page.fill('[name=p]', 'pass1234'); await page.click('[type=submit]'); await page.waitForSelector('.hero');
  });
  await step('grid: typing, sums, Arabic digits, arrows, undo', async () => {
    await page.keyboard.press('Control+2'); await cell(0, 1).click(); await page.keyboard.type('٣٠٠+20'); await page.keyboard.press('Enter'); await page.keyboard.type('77'); await page.keyboard.press('ArrowUp');
    assert.equal(await cell(0, 1).inputValue(), '320'); assert.equal(await cell(1, 1).inputValue(), '77');
    await page.keyboard.press('Control+z'); assert.equal(await cell(1, 1).inputValue(), ''); await page.keyboard.press('Control+y'); assert.equal(await cell(1, 1).inputValue(), '77');
    await cell(2, 1).click(); await page.keyboard.type('12x'); await page.keyboard.press('Enter'); assert.equal(await cell(2, 1).inputValue(), '');
  });
  await step('paste a block from Excel, undo in one step', async () => {
    await cell(3, 0).click(); await cell(3, 0).evaluate(el => { const d = new DataTransfer(); d.setData('text', '10\t11\r\n1,200\t21-\r\n'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
    await page.waitForFunction(() => document.querySelector('[data-cell="4:0"]').value === '1200'); assert.equal(await cell(3, 1).inputValue(), '11'); assert.equal(await cell(4, 1).inputValue(), '-21'); assert.match(await page.locator('.sheet thead').innerText(), /SAP ERP/); await btn('تراجع').first().click(); await page.waitForFunction(() => document.querySelector('[data-cell="4:0"]').value === '');
  });
  await step('edits survive an immediate reload', async () => { await cell(5, 0).click(); await page.keyboard.type('9'); await page.evaluate(() => window.flushSave()); await page.reload(); await page.waitForSelector('.hero'); await page.keyboard.press('Control+2'); assert.equal(await cell(5, 0).inputValue(), '9'); assert.equal(await cell(0, 1).inputValue(), '320'); });
  await step('restore a 75-day backup', async () => {
    await page.getByRole('button', { name: /الإعدادات/ }).first().click(); await btn('البيانات والنسخ').click(); const f = path.join(dir, 'b.json'); fs.writeFileSync(f, JSON.stringify(sample(today))); await page.setInputFiles('input[type=file]', f); await page.locator('.modal .danger').click(); await page.getByText('استُعيد 75 يوم').waitFor();
    await page.keyboard.press('Control+2'); assert.equal(await cell(0, 1).inputValue(), '320', 'the newer local value must win');
  });
  await step('Excel, CSV and template downloads', async () => {
    for (const [n, re] of [['Excel', /\.xlsx$/], ['CSV', /\.csv$/]]) { await page.keyboard.press('Control+e'); const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.modal').getByRole('button', { name: n, exact: true }).click()]); assert.match(d.suggestedFilename(), re); const p = path.join(dir, d.suggestedFilename()); await d.saveAs(p); assert.ok(fs.statSync(p).size > 2000); if (shots) fs.copyFileSync(p, `${shots}/${d.suggestedFilename()}`); }
  });
  await step('PDF layout', async () => {
    await page.evaluate(() => { window.print = () => {}; }); await page.keyboard.press('Control+e'); await page.locator('.modal').getByRole('button', { name: 'PDF' }).click(); await page.waitForFunction(() => document.querySelector('#print table')); const b = await page.pdf({ preferCSSPageSize: true, printBackground: true }); assert.ok(b.length > 20000); if (shots) fs.writeFileSync(`${shots}/report.pdf`, b);
  });
  await step('command palette', async () => { await page.keyboard.press('Control+k'); await page.keyboard.type('sprite 300'); await shot('palette'); await page.keyboard.press('Enter'); await page.waitForSelector('.skuhead'); });
  await step('every page renders in Arabic, English, dark and phone size', async () => {
    const wide = async tag => { const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 1, `${tag} overflows by ${o}px`); };
    for (const [lang, dark, w, h, tag] of [['ar', 'light', 1440, 900, 'ar'], ['en', 'dark', 1280, 800, 'en-dark'], ['ar', 'light', 390, 844, 'phone'], ['ar', 'dark', 360, 740, 'phone-dark']]) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate(([l, t]) => { localStorage.ccsd_lang = l; localStorage.ccsd_theme = t; localStorage.removeItem('ccsd_entry'); }, [lang, dark]); await page.reload(); await page.waitForSelector('.hero');
      for (const [i, v] of ['home', 'entry', 'returns', 'causes', 'quality', 'reports', 'analytics', 'products', 'archive', 'settings'].entries()) { await page.keyboard.press('Control+' + (i + 1) % 10); await page.waitForSelector('.p-' + v); await page.waitForTimeout(shots ? 600 : 60); await wide(`${tag}/${v}`); if (shots) await page.screenshot({ path: `${shots}/${tag}-${v}.png`, fullPage: ['home', 'analytics', 'causes', 'quality', 'reports'].includes(v) }); }
      if (tag === 'ar' || tag === 'phone') { await page.keyboard.press('Control+8'); await page.locator('.tb tbody tr').nth(8).click(); await page.waitForSelector('.skuhead'); await page.waitForTimeout(shots ? 600 : 60); await wide(tag + '/product'); if (shots) await page.screenshot({ path: `${shots}/${tag}-product.png`, fullPage: true }); }
    }
  });
  await step('figures typed very fast into two cells are not taken for a barcode scan', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.keyboard.press('Control+2'); await cell(6, 1).waitFor(); await page.evaluate(() => { const put = (c, v) => { const e = document.querySelector(`[data-cell="${c}"]`); e.focus(); for (const k of v) e.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); return e; }; put('6:0', '1520'); const e = put('6:1', '1250'), k = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); e.dispatchEvent(k); });
    await page.waitForTimeout(150); assert.equal(await page.locator('.modal').count(), 0); assert.equal(await page.locator('.toast', { hasText: '15201250' }).count(), 0);
  });
  await step('root causes: a swapped digit is explained, corrected with one tap, and undone', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.keyboard.press('Control+2'); await cell(6, 0).click(); await page.keyboard.type('1520'); await cell(6, 1).click(); await page.keyboard.type('1250'); await page.keyboard.press('Enter');
    await page.keyboard.press('Control+4'); await page.locator('.probs button', { hasText: 'تبديل رقمين' }).first().click(); await page.locator('.whys .root').first().waitFor(); await btn('هيكل السمكة').click(); await page.locator('.bone.hit').waitFor(); await shot('fishbone');
    const it = (await page.locator('.probs .on b').innerText()) + ' ' + (await page.locator('.spine strong').innerText()), there = () => page.evaluate(() => [...document.querySelectorAll('.probs button .grow')].map(x => x.innerText.split('\n')[0])).then(l => l.includes(it)); assert.ok(await there(), it);
    const until = async v => { for (let i = 0; i < 40; i++) { if (await there() === v) return; await page.waitForTimeout(100); } assert.fail(`${it} expected ${v}`); };
    await btn('تطبيق التصحيح').click(); await until(false); await page.locator('.toast button').last().click(); await until(true);
    await btn('فحص الآن').click(); await page.getByText('كل الفحوص سليمة').first().waitFor({ timeout: 15000 });
  });
  await step('self-repair: damaged values and a wrong summary are fixed and logged', async () => {
    await page.evaluate(() => window.flushSave()); await page.evaluate(d => new Promise((res, rej) => { const r = indexedDB.open('ccsd_stock'); r.onsuccess = () => { const db = r.result, t = db.transaction('days', 'readwrite'), s = t.objectStore('days'), g = s.get(d); g.onsuccess = () => { const x = g.result, c = Object.keys(x.data)[0]; x.data[c].bo = '500'; x.data[c].iH = 'abc'; s.put(x); }; t.oncomplete = () => { db.close(); res(); }; t.onerror = rej; }; }), today);
    await page.reload(); await page.waitForSelector('.hero'); await page.keyboard.press('Control+4'); await page.locator('.heal', { hasText: 'قيم تالفة' }).waitFor({ timeout: 25000 }); assert.equal(await page.locator('.heal .bad').count(), 0); await shot('health');
  });
  await step('speed with 75 days: typing stays fluid', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.keyboard.press('Control+2'); await page.waitForSelector('.gridwrap'); await cell(0, 0).click();
    const ms = await page.evaluate(async () => { const el = document.querySelector('[data-cell="0:0"]'), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set, t = performance.now(); for (let i = 0; i < 30; i++) { set.call(el, String(i)); el.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => setTimeout(r)); } return (performance.now() - t) / 30; }); console.log(`  ${ms.toFixed(1)}ms per keystroke`); assert.ok(ms < 60);
  });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e.message, '\npage errors:', errors); if (shots) await page.screenshot({ path: `${shots}/fail.png` }); process.exitCode = 1; }
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
