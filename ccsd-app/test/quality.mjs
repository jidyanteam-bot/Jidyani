/* Quality, ISO and report pages on the built files, with 75 days of sample data. */
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
import { sample } from './sample.mjs';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const here = new URL('.', import.meta.url).pathname, V3 = 'file://' + path.resolve(here, '../dist/index.html'), shots = process.env.SHOTS, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-q-'));
const ctx = await pw.chromium.launchPersistentContext(dir, { viewport: { width: 1440, height: 900 }, acceptDownloads: true, colorScheme: 'light' }), page = await ctx.newPage(), errors = []; page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.stack || e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
const step = async (n, f) => { const t = Date.now(); await f(); console.log('✓', n, `${Date.now() - t}ms`); }, shot = (n, fullPage = false) => shots && page.screenshot({ path: `${shots}/${n}.png`, fullPage }).then(() => 0), btn = n => page.getByRole('button', { name: n }), cell = (r, c) => page.locator(`[data-cell="${r}:${c}"]`);
try {
  await page.goto(V3); await page.fill('[name=u]', 'samer'); await page.fill('[name=p]', 'pass1234'); await page.fill('[name=p2]', 'pass1234'); await page.click('[type=submit]'); await page.locator('.side nav').waitFor();
  await page.keyboard.press('Control+0'); await btn('البيانات والنسخ').click(); const today = await page.evaluate(() => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }), f = path.join(dir, 'b.json'); fs.writeFileSync(f, JSON.stringify(sample(today))); await page.setInputFiles('input[type=file]', f); await page.locator('.modal .danger').click(); await page.getByText('استُعيد 75 يوم').waitFor();
  await step('quality: gate, processes, an adopted action and an ISO certificate', async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.keyboard.press('Control+5'); await page.locator('.gates li').nth(6).waitFor(); await shot('gate'); await btn('إقفال اليوم').last().click(); const any = page.locator('.modal .danger, .modal .pri'); if (await any.count()) await any.last().click(); await page.getByText(/أقفله Boss|أقفله/).waitFor();
    await btn('العمليات').click(); await page.locator('.chart canvas').first().waitFor(); await page.waitForTimeout(600); await shot('processes', true);
    await btn('الإجراءات').click(); await btn('اعتماد').first().click(); await page.locator('.modal form .pri').click(); await page.getByText('حُفظ الإجراء').waitFor(); await btn('نُفذ').first().click(); await btn('إعادة فتح').first().waitFor(); await shot('actions', true);
    await page.locator('.seg').first().getByRole('button', { name: 'ISO', exact: true }).click(); await btn('إضافة شهادة').click(); await page.locator('.modal input').first().fill('QMS-123'); await page.locator('.modal form .pri').click(); await page.getByText('جهة الاعتماد غير مسجلة').waitFor(); await page.locator('.iso select').nth(0).selectOption('yes'); await page.locator('.iso select').nth(0).evaluate(e => { if (e.value !== 'yes') throw new Error('answer not kept'); }); await shot('iso', true);
  });
  await step('reports: every department, daily, monthly and yearly', async () => {
    await page.keyboard.press('Control+6'); const sel = page.locator('.repbar select'), ids = await sel.locator('option').evaluateAll(o => o.map(x => x.value)); assert.equal(ids.length, 16);
    for (const span of ['يومي', 'شهري', 'سنوي']) { await page.locator('.repbar').getByRole('button', { name: span, exact: true }).click(); for (const id of ids) { await sel.selectOption(id); await page.waitForTimeout(30); assert.ok(await page.locator('.tb.rep').count() > 0, `${span} ${id} is empty`); assert.ok(!/NaN|undefined|Infinity/.test(await page.locator('.page').innerText()), `${span} ${id}`); } await sel.selectOption('company'); await page.waitForTimeout(shots ? 600 : 50); await shot('report-' + { يومي: 'day', شهري: 'month', سنوي: 'year' }[span], true); }
    const [d] = await Promise.all([page.waitForEvent('download'), btn('كل الأقسام في ملف').click()]); assert.match(d.suggestedFilename(), /Departments_\d{4}\.xlsx$/); await d.saveAs(path.join(dir, 'all.xlsx')); assert.ok(fs.statSync(path.join(dir, 'all.xlsx')).size > 30000);
    if (shots) { await page.evaluate(() => { document.getElementById('print')?.remove(); window.print = () => {}; }); await page.locator('.repbar').getByRole('button', { name: 'PDF' }).click(); await page.waitForFunction(() => document.querySelector('#print table')); fs.writeFileSync(`${shots}/company.pdf`, await page.pdf({ preferCSSPageSize: true, printBackground: true })); }
  });
  await step('a slip in the count is questioned at once', async () => {
    await page.keyboard.press('Control+2'); await cell(7, 0).click(); await page.keyboard.type('1250'); await page.keyboard.press('Enter'); await cell(7, 1).click(); await page.keyboard.type('1520'); await page.keyboard.press('Enter'); await page.locator('.toast', { hasText: 'هل تقصد' }).last().getByRole('button').click(); assert.equal(await cell(7, 1).inputValue(), '1250');
  });
  await step('no page is wider than a phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); const wide = async t => { const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 1, `${t} overflows by ${o}px`); };
    await page.keyboard.press('Control+5'); for (const t of ['إقفال اليوم', 'العمليات', 'الإجراءات', 'ISO']) { await page.locator('.seg').first().getByRole('button', { name: t, exact: true }).click(); await page.waitForTimeout(shots ? 500 : 50); await wide(t); await shot('phone-' + { 'إقفال اليوم': 'gate', العمليات: 'proc', الإجراءات: 'act', ISO: 'iso' }[t], true); }
    await page.keyboard.press('Control+6'); await page.locator('.repbar select').selectOption('stock'); await page.locator('.repbar').getByRole('button', { name: 'شهري' }).click(); await page.waitForTimeout(shots ? 500 : 50); await wide('reports'); await shot('phone-report', true);
  });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e.message, '\npage errors:', errors); if (shots) await page.screenshot({ path: `${shots}/fail-q.png` }); process.exitCode = 1; }
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
