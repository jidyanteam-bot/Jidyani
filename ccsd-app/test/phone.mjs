/* The phone's own abilities as the page uses them. The native side is replaced by a stand-in with the same calls;
   the real one is tested on an emulator by cocacola-sd/app/src/androidTest. */
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert/strict';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright'); }
const here = new URL('.', import.meta.url).pathname, URL3 = 'file://' + path.resolve(here, '../dist/index.html'), shots = process.env.SHOTS, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-p-'));
const ctx = await pw.chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 }, colorScheme: 'light', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }), page = await ctx.newPage(), errors = [];
page.on('pageerror', e => errors.push(e.stack || e.message));
await page.addInitScript(() => {
  const answers = new Map(), T = window.T = { status: null, voice: false, time: '', codes: [], words: [], hub: { running: false }, docs: 0, bg: false };
  const info = () => ({ link: { id: 'abc', key: 'k'.repeat(43), hosts: ['192.168.1.5'], port: 47800 }, name: 'Pixel', running: T.hub.running, devices: [] });
  const base = { version: () => '3.1.0', link() {}, linkTake: id => answers.get(id), status: j => { T.status = JSON.parse(j); }, reminder: () => T.time, setReminder: t => { T.time = t; }, allowBackground: () => { T.bg = true; }, backgroundAllowed: () => T.bg,
    voice: on => { T.voice = on; if (on) setTimeout(() => window.__voice('ready', ''), 30); },
    call: (id, op, arg) => { let v = null; if (op === 'read') v = T.words; if (op === 'codes') v = T.codes; if (op === 'hubStart') { T.hub.running = true; v = info(); } if (op === 'hubStop') T.hub.running = false; if (op === 'hubInfo' || op === 'hubRotate') v = info(); answers.set(id, JSON.stringify({ v })); setTimeout(() => window.__link(id), 5); } };
  window.AndroidBridge = new Proxy(base, { get: (o, k) => o[k] ?? (() => '') });
});
const step = async (n, f) => { await f(); console.log('✓', n); }, shot = n => shots && page.waitForTimeout(250).then(() => page.screenshot({ path: `${shots}/${n}.png` })), btn = n => page.getByRole('button', { name: n }), say = (...r) => page.evaluate(r => window.__voice('text', JSON.stringify(r)), r), val = (c, f) => page.evaluate(([c, f]) => new Promise(res => { const q = indexedDB.open('ccsd_stock'); q.onsuccess = () => { const g = q.result.transaction('days').objectStore('days').getAll(); g.onsuccess = () => { q.result.close(); res(g.result.at(-1)?.data[c]?.[f] ?? null); }; }; }), [c, f]), saved = () => page.evaluate(() => window.flushSave());
try {
  await page.goto(URL3); await page.fill('[name=u]', 'samer'); await page.fill('[name=p]', 'pass1234'); await page.fill('[name=p2]', 'pass1234'); await page.click('[type=submit]'); await page.locator('.tabs').waitFor();
  await page.locator('.tabs button').nth(1).click();
  await step('voice: numbers land on the right SKU, unclear speech is refused, commands work', async () => {
    await btn('بالصوت').click(); await page.getByText('تكلم الآن').waitFor(); await page.evaluate(() => window.__voice('level', '60')); await shot('voice');
    await say('ألف ومئتان وخمسون'); await page.locator('.voice .note.ok').waitFor(); await say('', 'شد', 'لا'); await page.locator('.voice .note.bad').waitFor(); await say('', 'ستة'); await say('التالي'); await say('مئة'); await shot('voice-2'); await say('تراجع'); await say('تسعون'); await say('توقف'); await page.locator('.voice').waitFor({ state: 'detached' });
    await saved(); assert.deepEqual([await val('CC01', 'bo'), await val('CC02', 'bo'), await val('CC03', 'bo'), await val('CC04', 'bo')], [1250, 6, null, 90]); assert.equal(await page.evaluate(() => T.voice), false);
  });
  await step('photo of a report: matched, checked, saved, and the learned name is kept', async () => {
    await page.evaluate(() => { const r = [['Description', 'Unrestricted', 'Blocked'], ['SAFIA 330 ML', '1,300', '4'], ['SAFIA 600ML', '82', '0'], ['Sprite 300ml', '45', '1'], ['WTR BULK ODD', '77', '0']]; T.words = r.flatMap((l, y) => l.flatMap((c, k) => c.split(' ').map((t, j) => ({ t, x: 30 + k * 260 + j * 75, y: 20 + y * 42, w: 65, h: 22, a: 0 })))); });
    await btn('قراءة تقرير مطبوع').click(); await page.waitForFunction(() => document.querySelector('.scan')?.videoWidth); await btn('التقاط').click(); await page.locator('.read li').first().waitFor(); await page.locator('.read li').last().locator('select').selectOption('CC05'); await shot('report'); await btn('حفظ 4 قيمة').click(); await page.getByText('سُجلت 4 قيمة').waitFor();
    await saved(); assert.deepEqual([await val('CC01', 'bo'), await val('CC02', 'bo'), await val('CC13', 'bo'), await val('CC05', 'bo')], [1300, 82, 45, 77]);
    await btn('قراءة تقرير مطبوع').click(); await page.waitForFunction(() => document.querySelector('.scan')?.videoWidth); await btn('التقاط').click(); await page.locator('.read li').last().waitFor(); assert.equal(await page.locator('.read li').last().locator('select').inputValue(), 'CC05'); await page.getByRole('button', { name: 'إغلاق' }).click();
  });
  await step('barcode: unknown is assigned once, then opens the SKU', async () => {
    await page.evaluate(() => { T.codes = ['6281001234567']; }); await btn('مسح باركود').click(); await page.getByText('باركود غير مسجل').waitFor(); await page.locator('.modal select').selectOption('CC09'); await btn('حفظ ومتابعة').click(); await page.waitForFunction(() => document.activeElement?.dataset.cell === '0:0');
    await page.fill('.search input', ''); await btn('مسح باركود').click(); await page.waitForFunction(() => document.querySelectorAll('.sku').length === 1 && document.activeElement?.dataset.cell === '0:0'); assert.match(await page.locator('.sku').innerText(), /CC 300ml/); await page.fill('.search input', '');
  });
  await step('reminder, widget figures, credits', async () => {
    const more = async n => { await page.locator('.tabs button').last().click(); await page.locator('.menu').getByRole('button', { name: n }).click(); }; await more('الإعدادات'); await page.getByText('تنبيه إذا لم تكتمل').click(); await page.fill('.timein', '19:30'); assert.equal(await page.evaluate(() => T.time), '19:30'); await page.getByText('FastConformer').waitFor(); await shot('settings-phone');
    await page.waitForFunction(() => T.status?.left?.includes('بقي')); const s = await page.evaluate(() => T.status); assert.ok(s.title && s.text && s.big);
  });
  await step('this phone becomes the link hub', async () => {
    await page.getByRole('button', { name: 'المزامنة' }).click(); await btn('تشغيل الربط').click(); await page.locator('.qr').waitFor(); await page.getByText('ربط الأجهزة بهذا الهاتف').waitFor(); assert.equal(await page.getByText('جدار الحماية').count(), 0); await btn('السماح بالعمل في الخلفية').click(); await page.getByText('والشاشة مطفأة').first().waitFor(); await shot('hub-phone');
    await page.locator('.tabs button').nth(3).click(); await page.waitForSelector('.p-causes'); await shot('causes-phone'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e.message, '\npage errors:', errors); if (shots) await page.screenshot({ path: `${shots}/fail-phone.png` }); process.exitCode = 1; }
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
