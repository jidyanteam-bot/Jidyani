// CocaCola SD for Windows: native window, files, PDF and automatic backups around the page built in ../ccsd-app.
// Data stays in the app's own storage (IndexedDB under %APPDATA%\CocaCola SD) and survives updates.
const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, Menu, nativeTheme, screen, session, shell } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const { Hub, ask, PORT } = require('./link');
const { Engine } = require('./engines');
const { Native } = require('./native');
const hello = require('./hello');

const PAGE = path.join(__dirname, 'app', 'index.html');
const PAGE_URL = pathToFileURL(PAGE).href;
const KEEP_BACKUPS = 30;
const BAR = 36;
const colors = (dark) => (dark ? { color: '#111214', symbolColor: '#f1f0ef' } : { color: '#f6f5f4', symbolColor: '#1a1a1d' });

let win = null;
let closing = false;
let native = null;
let hub = null;
const startHidden = process.argv.includes('--hidden');
const savedPaths = new Set(); // only files this app wrote can be revealed

if (!app.requestSingleInstanceLock()) app.exit();

const stateFile = () => path.join(app.getPath('userData'), 'window.json');
const backupDir = () => path.join(app.getPath('documents'), 'CocaCola SD Backups');
const isHttps = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
const safeName = (n) => path.basename(String(n)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
const isBackup = (n) => n === path.basename(n) && n.endsWith('.json');

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const a = screen.getDisplayMatching(s).workArea; // the saved monitor may be gone
    const on = s.x < a.x + a.width - 80 && s.x + s.width > a.x + 80 && s.y >= a.y - 10 && s.y < a.y + a.height - 60;
    return { width: s.width, height: s.height, ...(on ? { x: s.x, y: s.y } : {}), max: s.max, dark: s.dark, zoom: s.zoom };
  } catch { return { width: 1360, height: 860, max: false, dark: nativeTheme.shouldUseDarkColors, zoom: 0 }; }
}
let isDark = false;
function saveState() {
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized(), dark: isDark, zoom: win.webContents.getZoomLevel() })); } catch { /* not worth blocking exit */ }
}

function createWindow() {
  const s = readState();
  isDark = !!s.dark;
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width, height: s.height, minWidth: 400, minHeight: 560,
    title: 'CocaCola SD',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: colors(isDark).color,
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...colors(isDark), height: BAR },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  const wc = win.webContents;
  win.once('ready-to-show', () => { if (startHidden && keepRunning()) return toTray(); if (s.max) win.maximize(); win.show(); });
  wc.on('did-start-loading', () => hear(false));
  wc.once('did-finish-load', () => { const v = goal(process.argv); if (v) go(v); if (s.zoom) wc.setZoomLevel(s.zoom); });
  win.loadFile(PAGE);

  // The window never leaves the app; websites open in the normal browser.
  wc.setWindowOpenHandler(({ url }) => { if (isHttps(url)) shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (url.split(/[?#]/)[0] !== PAGE_URL) e.preventDefault(); });

  const zoom = (d) => wc.setZoomLevel(d === 0 ? 0 : Math.max(-3, Math.min(4, wc.getZoomLevel() + d)));
  wc.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    const k = i.key.toLowerCase();
    let hit = true;
    if (k === 'f5' || (i.control && k === 'r')) flush().then(() => wc.reload());
    else if (k === 'f11') win.setFullScreen(!win.isFullScreen());
    else if (i.control && (k === '=' || k === '+')) zoom(0.5);
    else if (i.control && k === '-') zoom(-0.5);
    else if (i.control && k === '0') zoom(0);
    else hit = false;
    if (hit) e.preventDefault();
  });

  // Right-click: cut, copy, paste in text fields.
  wc.on('context-menu', (_e, p) => {
    if (p.isEditable) Menu.buildFromTemplate([{ role: 'undo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }]).popup();
    else if (p.selectionText) Menu.buildFromTemplate([{ role: 'copy' }]).popup();
  });

  // Wait until the page confirms that the last typed value is stored, then close.
  win.on('close', (e) => {
    if (closing) return;
    e.preventDefault();
    saveState();
    if (keepRunning()) { flush(); return toTray(); }
    closing = true;
    flush().finally(() => { native?.stop(); win.destroy(); });
  });
  win.on('closed', () => { win = null; });
  wc.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && !closing) wc.reload(); });
}

/* ---------- direct link with phones ---------- */
const keepRunning = () => !!(native?.p.background || (hub?.enabled && hub.meta.background));
function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
/** The window closes, the link and the reminder go on; the icon near the clock brings it back. */
function toTray() { hear(false); win.hide(); }
function quit() { closing = true; flush().finally(() => { native?.stop(); win?.destroy(); app.quit(); }); }
const VIEWS = ['link', 'home', 'entry', 'returns', 'causes', 'quality', 'reports', 'analytics', 'products', 'archive', 'settings'];
const goal = (argv) => { const v = argv.find((a) => a.startsWith('--go='))?.slice(5); return VIEWS.includes(v) ? v : ''; };
const go = (v) => win?.webContents.send('go', v);
function setBackground(on) {
  hub.meta.background = !!on; hub.saveMeta();
  native.login();
}
/** Allows the link's port, from the local network only. Windows shows its own administrator question first. */
function firewall() {
  if (process.platform !== 'win32') return false;
  const exe = process.execPath.replace(/'/g, "''"), port = hub.meta.port;
  const inner = `Get-NetFirewallApplicationFilter -Program '${exe}' -ErrorAction SilentlyContinue | Get-NetFirewallRule | Where-Object { $_.Direction -eq 'Inbound' -and $_.Action -eq 'Block' } | Remove-NetFirewallRule
Remove-NetFirewallRule -DisplayName 'CocaCola SD link' -ErrorAction SilentlyContinue
New-NetFirewallRule -DisplayName 'CocaCola SD link' -Direction Inbound -Action Allow -Protocol TCP -LocalPort ${port} -RemoteAddress LocalSubnet -ErrorAction Stop
New-NetFirewallRule -DisplayName 'CocaCola SD link' -Direction Inbound -Action Allow -Protocol UDP -LocalPort ${PORT} -RemoteAddress LocalSubnet -ErrorAction Stop`;
  const b64 = Buffer.from(inner, 'utf16le').toString('base64');
  const outer = `$p = Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-EncodedCommand','${b64}'; exit $p.ExitCode`;
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-Command', outer], { windowsHide: true }, (e) => res(!e)));
}

let flushSeq = 0;
/** Resolves when the page has written everything, or after 4 s if it is stuck. */
function flush() {
  return new Promise((resolve) => {
    if (!win || win.webContents.isCrashed()) return resolve();
    const id = ++flushSeq;
    const done = () => { clearTimeout(t); ipcMain.removeListener('flushed', on); resolve(); };
    const on = (_e, got) => { if (got === id) done(); };
    const t = setTimeout(done, 4000);
    ipcMain.on('flushed', on);
    win.webContents.send('flush', id);
  });
}

/** Writes beside the target first, so a crash can never leave half a file. */
async function writeSafe(file, data) {
  const tmp = `${file}.tmp`;
  await fsp.writeFile(tmp, data);
  await fsp.rename(tmp, file);
}
async function askAndWrite(name, data) {
  const file = safeName(name), ext = path.extname(file).slice(1);
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('downloads'), file),
    filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  await writeSafe(r.filePath, data);
  savedPaths.add(r.filePath);
  return r.filePath;
}

// Every call is accepted only from the app's own page.
const mine = (e) => e.senderFrame === win?.webContents.mainFrame && e.senderFrame.url.split(/[?#]/)[0] === PAGE_URL;
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!mine(e)) throw new Error('blocked'); return fn(...a); });

handle('saveFile', (name, bytes) => askAndWrite(name, Buffer.from(bytes)));
handle('pdf', async (name, landscape) => {
  const data = await win.webContents.printToPDF({ landscape: !!landscape, pageSize: 'A4', printBackground: true, preferCSSPageSize: true });
  return askAndWrite(/\.pdf$/i.test(name) ? name : `${name}.pdf`, data);
});
handle('reveal', (p) => { if (savedPaths.has(p)) shell.showItemInFolder(p); });
handle('openUrl', (u) => { if (isHttps(u)) return shell.openExternal(u); });
handle('setDark', (d) => { isDark = !!d; native?.paint(); win.setTitleBarOverlay?.({ ...colors(isDark), height: BAR }); win.setBackgroundColor(colors(isDark).color); });
handle('autoBackup', async (name, text) => {
  const n = safeName(name);
  if (!isBackup(n)) return false;
  const dir = backupDir();
  await fsp.mkdir(dir, { recursive: true });
  await writeSafe(path.join(dir, n), String(text));
  const old = (await backups()).slice(KEEP_BACKUPS);
  // prune only files with this app's own automatic-backup name
  const auto = n.replace(/[\d-]+\.json$/, '');
  for (const b of old) if (auto && b.name.startsWith(auto)) await fsp.unlink(path.join(dir, b.name)).catch(() => {});
  return true;
});
async function backups() {
  const dir = backupDir(), names = await fsp.readdir(dir).catch(() => []);
  const list = await Promise.all(names.filter(isBackup).map(async (name) => { const s = await fsp.stat(path.join(dir, name)); return { name, size: s.size, at: s.mtimeMs }; }));
  return list.sort((a, b) => b.at - a.at);
}
handle('listBackups', backups);
handle('readBackup', (name) => { if (!isBackup(String(name))) throw new Error('name'); return fsp.readFile(path.join(backupDir(), name), 'utf8'); });
handle('openBackups', async () => { await fsp.mkdir(backupDir(), { recursive: true }); return shell.openPath(backupDir()); });

handle('linkHost', async (action) => {
  if (action === 'start') { const first = !hub.enabled; await hub.start(); if (first) setBackground(true); } // the link lasts until someone ends it, also after the window is closed
  else if (action === 'rotate') hub.rotate();
  else if (action === 'stop') { if (hub.enabled) setBackground(false); await hub.stop(); }
  return hub.info();
});
// answers, never exceptions: the page treats both sides of the link the same way
handle('linkLocal', async (m) => { if (!hub.server) return { err: 'OFFLINE' }; try { return { v: await hub.call(m, true) }; } catch (e) { return { err: e.code || 'HTTP500' }; } });
handle('linkAsk', async (link, text) => { try { return await ask(link, String(text)); } catch (e) { return JSON.stringify({ err: e.code || 'OFFLINE' }); } });
handle('linkBackground', (on) => { if (on !== undefined && hub.enabled) setBackground(on); return keepRunning(); });
handle('firewall', firewall);
/* ---------- recognition: speech, paper, screens, barcodes ---------- */
const AI = app.isPackaged ? path.join(process.resourcesPath, 'ai') : path.join(__dirname, 'ai');
const speech = new Engine('speech.js', AI, (m) => { if (speech.busy || m.type === 'error') win?.webContents.send('heard', m.type, m.value); });
const vision = new Engine('vision.js', AI);
function hear(on) { if (!on && !speech.busy) return; speech.busy = !!on; if (on) speech.send({ op: 'start' }); else if (speech.child) speech.send({ op: 'stop' }); }
handle('hear', hear);
ipcMain.on('sound', (e, samples) => { if (mine(e) && speech.busy && samples instanceof Float32Array && samples.length <= 65536) speech.send({ op: 'sound', samples }); });
const small = (b) => { if (!(b instanceof Uint8Array) || b.length > 80e6) throw new Error('size'); return b; };
handle('read', (b) => vision.ask('read', small(b)));
handle('readPdf', (b) => vision.ask('pdf', small(b)));
handle('codes', (b) => vision.ask('codes', small(b)));
// Open windows, so that a report in SAP GUI can be read from the screen without printing it. Only after the user asks.
handle('screens', async () => (await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 400, height: 250 } })).filter((s) => s.id !== win.getMediaSourceId() && s.name !== 'CocaCola SD' && !s.thumbnail.isEmpty()).map((s) => ({ id: s.id, name: s.name, image: s.thumbnail.toDataURL() })));
handle('grab', async (id) => {
  const d = screen.getAllDisplays(), size = { width: Math.max(...d.map((x) => Math.round(x.size.width * x.scaleFactor))), height: Math.max(...d.map((x) => Math.round(x.size.height * x.scaleFactor))) }, whole = String(id).startsWith('screen:');
  if (whole) { win.hide(); await new Promise((r) => setTimeout(r, 350)); }
  try { const s = (await desktopCapturer.getSources({ types: [whole ? 'screen' : 'window'], thumbnailSize: size })).find((x) => x.id === id); if (!s || s.thumbnail.isEmpty()) throw new Error('gone'); return new Uint8Array(s.thumbnail.toPNG()); } finally { if (whole) win.show(); }
});
handle('status', (json) => native.status(String(json)));
handle('native', (x) => (x ? native.set(x) : native.view()));
// "ccsd://link/…" or a .ccsdlink file opens the join form with the code filled in. Joining still needs the person and a password.
let invite = '';
function invited(argv) {
  const a = argv.slice(1).find((x) => /^ccsd:\/\//i.test(x) || /\.ccsdlink$/i.test(x)); if (!a) return;
  try { invite = /^ccsd:/i.test(a) ? a.slice(0, 4000) : fs.statSync(a).size < 20000 ? fs.readFileSync(a, 'utf8') : ''; } catch { invite = ''; }
  if (invite) win?.webContents.send('invite');
}
handle('invite', () => { const t = invite; invite = ''; return t; });
handle('helloReady', () => hello.ready());
handle('hello', (t) => hello.verify(t));
ipcMain.on('deviceName', (e) => { e.returnValue = os.hostname(); });

app.setAppUserModelId('com.ccsd.stock.desktop'); // notifications carry the app's name and icon
app.on('second-instance', (_e, argv) => { showWindow(); invited(argv); const v = goal(argv); if (v) go(v); });
if (app.isPackaged) app.setAsDefaultProtocolClient('ccsd', process.env.PORTABLE_EXECUTABLE_FILE || process.execPath);
app.on('window-all-closed', () => app.quit());
app.whenReady().then(async () => {
  hub = new Hub(path.join(app.getPath('userData'), 'link'), { port: +process.env.CCSD_LINK_PORT || PORT, onChange: () => win?.webContents.send('link') });
  const serve = () => (hub.enabled && !hub.server ? hub.start().catch((e) => console.error('link:', e.message)) : null); // the app itself must open in any case
  await serve(); setInterval(serve, 30000); // a port that was busy when Windows started is free a little later
  Menu.setApplicationMenu(null);
  // The camera reads codes and paper, the microphone takes figures; both stay on this computer. Everything else is refused.
  const ok = (wc, p) => wc === win?.webContents && (p === 'media' || p === 'clipboard-sanitized-write');
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(ok(wc, p)));
  session.defaultSession.setPermissionCheckHandler((wc, p) => ok(wc, p));
  native = new Native(path.join(app.getPath('userData'), 'native.json'), { window: () => win, show: showWindow, go, quit, dark: () => isDark, linked: () => !!(hub.enabled && hub.meta.background), changed: () => win?.webContents.send('native') });
  invited(process.argv); createWindow();
  try { native.start(); } catch (e) { console.error('native:', e.message); }
});
app.on('will-quit', () => { speech.stop(); vision.stop(); });
