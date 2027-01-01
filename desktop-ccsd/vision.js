// Reads printed reports, pictures of the SAP screen, PDF files and barcodes. Runs in its own process, without any network.
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, 'ai');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const ort = require('onnxruntime-node');
const threads = Math.max(2, Math.min(8, Math.ceil(require('os').cpus().length / 2)));
const open = (f) => ort.InferenceSession.create(path.join(dir, f), { intraOpNumThreads: threads, graphOptimizationLevel: 'all', logSeverityLevel: 3 });
let ready;
const load = () => ready ??= (async () => {
  const yml = fs.readFileSync(path.join(dir, 'rec.yml'), 'utf8'), at = yml.split(/character_dict:\r?\n/)[1].split(/\r?\n/), dict = [''];
  for (const l of at) { const m = /^\s*- (.*)$/.exec(l); if (!m) break; const s = m[1]; dict.push(/^'.*'$/.test(s) ? s.slice(1, -1).replace(/''/g, "'") : /^".*"$/.test(s) ? JSON.parse(s) : s); }
  dict.push(' ');
  return { det: await open('det.onnx'), rec: await open('rec.onnx'), dict };
})().catch((e) => { ready = undefined; throw e; });

/** Pixels as the models expect them: blue, green, red, one plane after the other. */
function planes(cv, mean, std) {
  const { width: w, height: h } = cv, p = cv.getContext('2d').getImageData(0, 0, w, h).data, n = w * h, out = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 4) { out[i] = (p[j + 2] / 255 - mean[0]) / std[0]; out[n + i] = (p[j + 1] / 255 - mean[1]) / std[1]; out[2 * n + i] = (p[j] / 255 - mean[2]) / std[2]; }
  return new ort.Tensor('float32', out, [1, 3, h, w]);
}
const LIMIT = 1920;
/** Where there is text: boxes in the picture's own pixels, with the slope of each line. */
async function detect(det, src) {
  const k = Math.min(1, LIMIT / Math.max(src.width, src.height)), w = Math.max(32, Math.round(src.width * k / 32) * 32), h = Math.max(32, Math.round(src.height * k / 32) * 32), cv = createCanvas(w, h), g = cv.getContext('2d');
  g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
  const m = Object.values(await det.run({ [det.inputNames[0]]: planes(cv, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) }))[0].data, seen = new Uint8Array(w * h), stack = new Int32Array(w * h), out = [], sx = src.width / w, sy = src.height / h;
  for (let s = 0; s < m.length; s++) {
    if (seen[s] || m[s] <= 0.3) continue;
    let n = 0, top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, sum = 0, mx = 0, my = 0, xx = 0, xy = 0; stack[top++] = s; seen[s] = 1;
    while (top) {
      const i = stack[--top], x = i % w, y = (i / w) | 0; n++; sum += m[i]; mx += x; my += y; xx += x * x; xy += x * y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= w || b >= h) continue; const j = b * w + a; if (!seen[j] && m[j] > 0.3) { seen[j] = 1; stack[top++] = j; } }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (n < 12 || bh < 3 || sum / n < 0.55) continue;
    const d = n * 1.5 / (2 * (bw + bh)) + 0.5, v = xx / n - (mx / n) ** 2;
    out.push({ x: (x0 - d) * sx, y: (y0 - d) * sy, w: (bw + 2 * d) * sx, h: (bh + 2 * d) * sy, slope: v > 0 ? (xy / n - mx * my / n / n) / v : 0, long: Math.sqrt(v * 12) / Math.sqrt(Math.max(1, n / Math.sqrt(Math.max(1, v * 12)))) ** 2 });
  }
  return out;
}
/** Table lines are easily read as the digit 1, so they are painted over before reading. */
function unrule(cv, h) {
  const { width: w, height: H } = cv, g = cv.getContext('2d'), im = g.getImageData(0, 0, w, H), d = im.data, L = new Uint8Array(w * H), mark = new Uint8Array(w * H);
  for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = (d[j] * 3 + d[j + 1] * 6 + d[j + 2]) / 10;
  // crossing lines interrupt each other for a few pixels, which does not end a line
  const run = (n, m, at, side, min) => { for (let a = 4; a < n - 4; a++) { let s = -1, end = -1; for (let b = 0; b <= m; b++) { const i = at(a, b); if (b < m && L[i] < Math.min(L[i - 4 * side], L[i + 4 * side]) - 18) { if (s < 0) s = b; end = b; } else if (s >= 0 && (b === m || b - end > 9 || L[i] > L[at(a, end)] + 60)) { if (end - s >= min) for (let c = s; c <= end; c++) mark[at(a, c)] = 1; s = -1; } } } };
  run(w, H, (x, y) => y * w + x, 1, h * 1.8); run(H, w, (y, x) => y * w + x, w, h * 5);
  const near = [-4, 4, -4 * w, 4 * w, -4 * w - 4, -4 * w + 4, 4 * w - 4, 4 * w + 4];
  for (let i = 0; i < mark.length; i++) if (mark[i]) { let n = i; for (const o of near) if (L[i + o] > L[n]) n = i + o; for (let c = 0; c < 3; c++) d[i * 4 + c] = d[n * 4 + c]; }
  g.putImageData(im, 0, 0);
}
/** One line to characters. Returns words with their place and the certainty of their weakest character. */
async function look({ rec, dict }, src, x0, y0, x1, y1) {
  const x = Math.max(0, x0), y = Math.max(0, y0), bw = Math.min(src.width, x1) - x, bh = Math.min(src.height, y1) - y; if (bw < 3 || bh < 5) return [];
  const w = Math.max(48, Math.min(3200, Math.ceil(48 * bw / bh))), cv = createCanvas(w, 48), g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, bw, bh, 0, 0, w, 48);
  const t = Object.values(await rec.run({ [rec.inputNames[0]]: planes(cv, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) }))[0], [, T, C] = t.dims, ch = []; let last = 0;
  for (let i = 0; i < T; i++) { let best = 0, p = -1; for (let c = 0; c < C; c++) { const v = t.data[i * C + c]; if (v > p) { p = v; best = c; } } if (best && best !== last) ch.push({ t: dict[best] ?? '', i, p }); last = best; }
  const px = bw / T, words = []; let cur = null;
  for (const c of ch) {
    if (c.t === ' ' || !c.t) { cur = null; continue; }
    if (cur && (c.i - cur.end) * px > bh * 1.3) cur = null;                  // two columns read as one line
    if (!cur) words.push(cur = { t: '', from: c.i, end: c.i, c: 1 });
    cur.t += c.t; cur.end = c.i; cur.c = Math.min(cur.c, c.p);
  }
  return words.map((q) => ({ t: q.t, x: x + Math.max(0, q.from - 0.7) * px, y, w: (q.end - q.from + 1.7) * px, h: bh, c: Math.round(q.c * 1000) / 1000 }));
}
/** Every line is read twice with different margins. Where the two readings differ, the figure is marked as uncertain. */
async function recognise(s, src, b, all) {
  let l = b.x - b.h * 0.7, r = b.x + b.w + b.h * 0.7; const cy = b.y + b.h / 2;
  for (const o of all) if (o !== b && Math.abs(o.y + o.h / 2 - cy) < (o.h + b.h) * 0.35) { if (o.x + o.w / 2 < b.x) l = Math.max(l, Math.min(b.x, (o.x + o.w + b.x) / 2)); else if (o.x + o.w / 2 > b.x + b.w) r = Math.min(r, Math.max(b.x + b.w, (o.x + b.x + b.w) / 2)); }
  const one = await look(s, src, (l + b.x) / 2, b.y, (r + b.x + b.w) / 2, b.y + b.h); if (!one.some((w) => /\d|^[oO]$/.test(w.t)) && one.length) return one;
  const two = await look(s, src, l, b.y - b.h * 0.08, r, b.y + b.h * 1.08), str = (q) => q.map((w) => w.t).join(' '); if (str(one) === str(two)) return one;
  const sure = (q) => (q.length ? q.reduce((t, w) => t + w.c, 0) / q.length : 0), best = sure(two) > sure(one) ? two : one, other = new Set((best === one ? two : one).map((w) => w.t));
  return best.map((w) => (other.has(w.t) ? w : { ...w, c: Math.min(w.c, 0.5) }));
}
async function read(bytes) {
  const s = await load(); let img = await loadImage(Buffer.from(bytes)), W = img.width, H = img.height, up = 1;
  if (Math.max(W, H) < 1900) up = Math.min(2, 2600 / Math.max(W, H));       // letters on a screen are small
  let cv = createCanvas(Math.round(W * up), Math.round(H * up)), g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, cv.width, cv.height);
  let boxes = await detect(s.det, cv), a = 0; const sl = boxes.filter((b) => b.long > 4).map((b) => b.slope).sort((x, y) => x - y), tilt = sl.length ? Math.atan(sl[sl.length >> 1]) : 0;
  if (Math.abs(tilt) > 0.006) {                                              // photographed at an angle: straighten it and look again
    a = tilt; const r = createCanvas(Math.ceil(cv.width * Math.cos(a) + cv.height * Math.abs(Math.sin(a))), Math.ceil(cv.height * Math.cos(a) + cv.width * Math.abs(Math.sin(a)))), q = r.getContext('2d');
    q.fillStyle = '#fff'; q.fillRect(0, 0, r.width, r.height); q.translate(r.width / 2, r.height / 2); q.rotate(-a); q.drawImage(cv, -cv.width / 2, -cv.height / 2); const old = cv; cv = r; boxes = await detect(s.det, cv); cv.old = old;
  }
  const hs = boxes.map((b) => b.h).sort((x, y) => x - y); unrule(cv, hs[hs.length >> 1] || 20);
  const out = []; for (const b of boxes) for (const w of await recognise(s, cv, b, boxes)) out.push({ ...w, s: b.long > 4 ? Math.atan(b.slope) : null });
  return out.map((o) => {
    let cx = o.x + o.w / 2, cy = o.y + o.h / 2; if (a) { const dx = cx - cv.width / 2, dy = cy - cv.height / 2; cx = dx * Math.cos(a) - dy * Math.sin(a) + cv.old.width / 2; cy = dx * Math.sin(a) + dy * Math.cos(a) + cv.old.height / 2; }
    return { t: o.t, x: Math.round((cx - o.w / 2) / up), y: Math.round((cy - o.h / 2) / up), w: Math.round(o.w / up), h: Math.round(o.h / up), a: o.s == null ? undefined : Math.round((a + o.s) * 18000 / Math.PI) / 100, c: o.c };
  });
}

/** A PDF made by a program holds its text exactly; only a scanned one has to be looked at. */
async function pdf(bytes) {
  if (process.type) Object.defineProperty(process, 'type', { value: 'browser', configurable: true }); // pdf.js takes any other Electron process for a web page
  const lib = await import('pdfjs-dist/legacy/build/pdf.mjs'), root = path.dirname(require.resolve('pdfjs-dist/package.json')), doc = await lib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, standardFontDataUrl: path.join(root, 'standard_fonts') + path.sep, cMapUrl: path.join(root, 'cmaps') + path.sep, cMapPacked: true, verbosity: 0 }).promise, pages = [];
  for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
    const pg = await doc.getPage(n), v = pg.getViewport({ scale: 1 }), words = [];
    for (const it of (await pg.getTextContent()).items) {
      if (!it.str?.trim()) continue; const m = lib.Util.transform(v.transform, it.transform), h = Math.hypot(m[2], m[3]) || 10, each = it.width / it.str.length; let i = 0;
      for (const part of it.str.split(/(\s+)/)) { if (part.trim()) words.push({ t: part, x: m[4] + i * each, y: m[5] - h, w: part.length * each, h, a: 0 }); i += part.length; }
    }
    if (words.length > 5) { pages.push({ words }); continue; }
    const z = Math.min(3, 2600 / Math.max(v.width, v.height)), big = pg.getViewport({ scale: z }), cv = createCanvas(Math.ceil(big.width), Math.ceil(big.height)); await pg.render({ canvas: cv, canvasContext: cv.getContext('2d'), viewport: big }).promise;
    const png = cv.toBuffer('image/jpeg', 92); pages.push({ words: await read(png), image: `data:image/jpeg;base64,${png.toString('base64')}`, w: cv.width, h: cv.height });
  }
  await doc.loadingTask?.destroy?.(); return pages;
}
let zx;
async function codes(bytes) {
  zx ??= (async () => { const z = await import('zxing-wasm/reader'), f = path.join(path.dirname(require.resolve('zxing-wasm/reader')), '..', '..', 'reader', 'zxing_reader.wasm'); await z.prepareZXingModule({ overrides: { wasmBinary: fs.readFileSync(f).buffer }, fireImmediately: true }); return z; })();
  return [...new Set((await (await zx).readBarcodes(new Uint8Array(bytes), { tryHarder: true, maxNumberOfSymbols: 4 })).filter((r) => r.isValid).map((r) => r.text))];
}
const ops = { read, pdf, codes };
if (process.parentPort) process.parentPort.on('message', async ({ data: { id, op, bytes } }) => { try { process.parentPort.postMessage({ id, v: await ops[op](bytes) }); } catch (e) { process.parentPort.postMessage({ id, err: String(e?.message ?? e) }); } });
else module.exports = ops;
