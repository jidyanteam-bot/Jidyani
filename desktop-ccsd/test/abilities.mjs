// The abilities the Windows app shares with the phone, with the real engines and models: speech, paper, PDF, barcodes; and what it does around its window.
// APP_EXE tests a packaged build. The microphone and the camera are files played by Chromium.
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const require = createRequire(import.meta.url), { _electron } = (() => { try { return require('playwright'); } catch { return createRequire('/opt/node22/lib/node_modules/')('playwright'); } })();
const root = path.resolve(import.meta.dirname, '..'), fx = path.join(import.meta.dirname, 'fixtures'), wav = path.join(root, '..', 'cocacola-sd', 'app', 'src', 'androidTest', 'assets', 'n1.wav'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ccsd-')), errors = [], shots = process.env.SHOTS, exe = process.env.APP_EXE;
const truth = JSON.parse(fs.readFileSync(path.join(fx, 'truth.json'))), step = async (n, f) => { const t = Date.now(); await f(); console.log(`✓ ${n} ${Date.now() - t}ms`); };
// 1 s of silence, the recording, 20 s of silence
const a = fs.readFileSync(wav), at = a.indexOf('data') + 8, rate = a.readUInt32LE(24), pcm = Buffer.concat([Buffer.alloc(rate * 2), a.subarray(at), Buffer.alloc(rate * 40)]), head = Buffer.from(a.subarray(0, at)); head.writeUInt32LE(pcm.length, at - 4); head.writeUInt32LE(at + pcm.length - 8, 4); const mic = path.join(tmp, 'mic.wav'); fs.writeFileSync(mic, Buffer.concat([head, pcm]));
const app = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [root]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${path.join(tmp, 'data')}`, '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${mic}%noloop`] }), page = await app.firstWindow();
app.process().stderr?.on('data', d => { const t = String(d); if (/vision|speech/.test(t)) console.log('  engine:', t.trim().slice(0, 300)); });
page.on('pageerror', e => errors.push(e.stack)); page.setDefaultTimeout(40000);
const shot = async n => { if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/${n}.png` }); } }, btn = n => page.getByRole('button', { name: n }), day = () => page.evaluate(async () => { await window.flushSave?.(); return new Promise(res => { const q = indexedDB.open('ccsd_stock'); q.onsuccess = () => { const g = q.result.transaction('days').objectStore('days').getAll(); g.onsuccess = () => { q.result.close(); res(g.result.at(-1)?.data ?? {}); }; }; }); });
const reader = async () => { await btn('قراءة تقرير مطبوع').click(); await page.locator('.dropbox').waitFor(); }, close = () => page.getByRole('button', { name: 'إغلاق' }).click();
/** Every line that was matched must carry the printed figures; a doubtful one has to be marked. */
const check = async (want, min) => {
  await page.locator('.read li').first().waitFor(); const got = await page.locator('.read li').evaluateAll(l => l.map(x => [x.querySelector('select').value, x.querySelector('input').value, !!x.querySelector('.tag')])), m = got.filter(g => g[0]); let ok = 0;
  for (const [c, v, doubt] of m) if (v === String(want[c][0])) ok++; else assert.ok(doubt, `${c}: read ${v}, printed ${want[c][0]}, not marked`); assert.ok(ok >= min, `${ok} correct lines`); return ok;
};
try {
  await page.fill('[name=u]', 'samer'); await page.fill('[name=p]', 'pass1234'); await page.fill('[name=p2]', 'pass1234'); await page.click('[type=submit]'); await page.waitForSelector('.shell'); await page.keyboard.press('Control+2'); await page.waitForSelector('.chips');
  await step('speech: a spoken number reaches the right SKU, without internet', async () => {
    await btn('بالصوت').click(); await page.locator('.voice .note.ok').waitFor(); await shot('pc-voice'); assert.match(await page.locator('.voice .note.ok').innerText(), /1,250/); await close(); assert.equal((await day()).CC01.bo, 1250);
    assert.equal(await app.evaluate(({ app }) => app.getAppMetrics().filter(p => /speech/.test(p.name ?? '') || /speech/.test(p.serviceName ?? '')).length), 1, 'speech has its own process');
  });
  await step('a photo taken at an angle', async () => { await reader(); await shot('pc-reader'); await page.locator('input[type=file]').last().setInputFiles(path.join(fx, 'photo.jpg')); console.log('  lines:', await check(truth.photo, 33)); await shot('pc-photo'); await close(); });
  await step('a PDF from SAP is exact, and is saved', async () => {
    await reader(); await page.locator('input[type=file]').last().setInputFiles(path.join(fx, 'report.pdf')); assert.equal(await check(truth.photo, 35), 35); await shot('pc-pdf'); await btn(/^حفظ 35/).click(); await page.getByText('سُجلت 35 قيمة').waitFor().catch(() => {}); const d = await day(); for (const [c, [q]] of Object.entries(truth.photo)) assert.equal(d[c].bo, q, c);
  });
  await step('a pasted screenshot with table lines', async () => {
    await reader(); await page.evaluate(b => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 's.png', { type: 'image/png' })); dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, fs.readFileSync(path.join(fx, 'screen.png')).toString('base64')); console.log('  lines:', await check(truth.screen, 33)); await shot('pc-screenshot'); await close();
  });
  await step('open windows are offered for reading', async () => { await reader(); await btn('قراءة نافذة مفتوحة مثل SAP').click(); await page.locator('.wins').waitFor(); const n = await page.locator('.wins button').count(); console.log('  windows:', n); await shot('pc-windows'); if (n) { const g = await page.evaluate(async () => (await window.desktop.grab((await window.desktop.screens()).at(-1).id)).slice(0, 4).join()); assert.equal(g, '137,80,78,71'); } await close(); });
  await step('barcode: picture, and a USB scanner typing into a cell', async () => {
    const b = fs.readFileSync(path.join(fx, 'ean.png')).toString('base64'); assert.deepEqual(await page.evaluate(b => window.desktop.codes(Uint8Array.from(atob(b), c => c.charCodeAt(0))), b), ['6291001000012']);
    if (!await page.locator('.gridwrap').count()) await page.locator('.bar .seg button').first().click(); const cell = page.locator('[data-cell="2:0"]'), was = await cell.inputValue(); await cell.click(); await page.keyboard.type('6291001000012'); await page.keyboard.press('Enter'); await page.getByText('باركود غير مسجل').waitFor(); await shot('pc-usb'); await page.locator('.modal select').selectOption('CC09').catch(() => page.locator('select').last().selectOption('CC09')); await btn('حفظ ومتابعة').click(); await page.waitForTimeout(400);
    assert.equal(await page.locator('.bar .search input').inputValue(), 'CC 300ml'); assert.equal((await day()).CC03.bo, Number(was)); await btn('مسح البحث').click();
    await page.locator('[data-cell="1:0"]').click(); await page.keyboard.type('6291001000012'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); assert.equal(await page.locator('.bar .search input').inputValue(), 'CC 300ml'); assert.equal((await day()).CC02.bo, truth.photo.CC02[0]); await btn('مسح البحث').click();
  });
  await step('settings: small window, reminder, staying near the clock', async () => {
    await page.keyboard.press('Control+0'); await page.getByText('على سطح المكتب').waitFor(); await page.waitForTimeout(1800);
    const [w] = await Promise.all([app.waitForEvent('window'), page.getByText('نافذة صغيرة برصيد اليوم').click()]); await w.waitForFunction(() => document.getElementById('left').textContent); assert.match(await w.locator('#left').innerText(), /صنف|اكتمل/); assert.equal(await w.evaluate(() => typeof window.desktop), 'undefined'); if (shots) await w.screenshot({ path: `${shots}/pc-widget.png` });
    await page.getByText('تنبيه يومي إذا لم تكتمل').click(); await page.locator('.timein').waitFor(); const s = await page.evaluate(() => window.desktop.native()); assert.deepEqual(s, { reminder: '20:00', background: true, widget: true }); assert.equal((await page.evaluate(() => window.desktop.native({ reminder: '99:99' }))).reminder, ''); await shot('pc-settings');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => x.getTitle() !== 'CocaCola SD' || x.getBounds().width > 300).close()); await page.waitForTimeout(600); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(x => x.getBounds().width > 300 && !x.isVisible())), true, 'hidden, not closed');
    await w.locator('#open').click(); await page.waitForTimeout(400); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(x => x.getBounds().width > 300 && x.isVisible())), true);
  });
  await step('Windows Hello answers, and refuses when it is not set up', async () => { const r = await page.evaluate(async () => [await window.desktop.helloReady()]); assert.equal(typeof r[0], 'boolean'); if (!r[0]) assert.equal(await page.evaluate(() => window.desktop.hello('CocaCola SD')), false); });
  assert.deepEqual(errors, []);
} catch (e) { console.error(e, errors); await page.screenshot({ path: path.join(shots || tmp, 'abilities-fail.png') }).catch(() => {}); process.exitCode = 1; }
await app.evaluate(({ app }) => app.exit()).catch(() => {}); await app.close().catch(() => {}); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
