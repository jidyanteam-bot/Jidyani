/* A certain typing slip is corrected by itself, a real shortage is not, and undoing teaches the app. */
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import seed from '../src/core/seed.json' with { type: 'json' };
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const here = new URL('.', import.meta.url).pathname, V3 = 'file://' + path.resolve(here, '../dist/index.html'), shots = process.env.SHOTS, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-q-'));
const ctx = await pw.chromium.launchPersistentContext(dir, { viewport: { width: 1440, height: 900 }, acceptDownloads: true, colorScheme: 'light' }), page = await ctx.newPage(), errors = []; page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.stack || e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const step = async (n, f) => { const t = Date.now(); await f(); console.log('✓', n, `${Date.now() - t}ms`); }, shot = (n, fullPage = false) => shots && page.screenshot({ path: `${shots}/${n}.png`, fullPage }).then(() => 0), btn = n => page.getByRole('button', { name: n }), cell = (r, c) => page.locator(`[data-cell="${r}:${c}"]`);
try {
  await page.goto(V3); await page.fill('[name=u]', 'samer'); await page.fill('[name=p]', 'pass1234'); await page.fill('[name=p2]', 'pass1234'); await page.click('[type=submit]'); await page.locator('.side nav').waitFor();
  const ds = await page.evaluate(() => [1, 0].map(n => { const d = new Date(Date.now() - n * 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); })), day = (date, data) => ({ date, data, ts: {}, updatedAt: Date.now() - 36e5, updatedBy: 'x' });
  const f = path.join(dir, 'b.json'); fs.writeFileSync(f, JSON.stringify({ app: 'ccsd_stock', v: 3, products: seed.products, days: [day(ds[0], { CC07: { bo: 1250, po: 1250 }, CC08: { bo: 900, po: 900 } }), day(ds[1], { CC07: { bo: 1250, po: 1520 }, CC08: { bo: 900, po: 873 } })] }));
  await page.keyboard.press('Control+0'); await btn('البيانات والنسخ').click(); await page.setInputFiles('input[type=file]', f); await page.locator('.modal .danger').click(); await page.getByText('استُعيد 2 يوم').waitFor();
  const val = c => page.evaluate(([d, c]) => window.flushSave().then(() => new Promise(r => { const q = indexedDB.open('ccsd_stock'); q.onsuccess = () => { const g = q.result.transaction('days').objectStore('days').get(d); g.onsuccess = () => { q.result.close(); r(g.result.data[c].po); }; }; })), [ds[1], c]);
  await step('the slip is corrected and announced; the real shortage is left alone', async () => { await page.keyboard.press('Control+4'); await btn('فحص الآن').click(); await page.locator('.toast', { hasText: 'صُحح تلقائياً' }).waitFor({ timeout: 25000 }); await shot('autofix'); assert.equal(await val('CC07'), 1250); assert.equal(await val('CC08'), 873); });
  await step('undo brings the figure back, and it is not corrected again', async () => { await page.locator('.toast', { hasText: 'صُحح تلقائياً' }).getByRole('button').click(); await page.waitForTimeout(500); assert.equal(await val('CC07'), 1520); await btn('فحص الآن').click(); await page.waitForTimeout(2500); assert.equal(await val('CC07'), 1520); });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e.message, '\npage errors:', errors); if (shots) await page.screenshot({ path: `${shots}/fail-a.png` }); process.exitCode = 1; }
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
