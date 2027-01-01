// CocaCola SD for Windows: native window, files, PDF and automatic backups around the page built in ../ccsd-app.
// Data stays in the app's own storage (IndexedDB under %APPDATA%\CocaCola SD) and survives updates.
const { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, session, shell } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { pathToFileURL } = require('url');

const PAGE = path.join(__dirname, 'app', 'index.html');
const PAGE_URL = pathToFileURL(PAGE).href;
const KEEP_BACKUPS = 30;
const BAR = 36;
const colors = (dark) => (dark ? { color: '#111214', symbolColor: '#f1f0ef' } : { color: '#f6f5f4', symbolColor: '#1a1a1d' });

let win = null;
let closing = false;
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
    const { screen } = require('electron');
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
  win.once('ready-to-show', () => { if (s.max) win.maximize(); win.show(); });
  wc.once('did-finish-load', () => { if (s.zoom) wc.setZoomLevel(s.zoom); });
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
    closing = true;
    saveState();
    flush().finally(() => win.destroy());
  });
  win.on('closed', () => { win = null; });
  wc.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && !closing) wc.reload(); });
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
handle('setDark', (d) => { isDark = !!d; win.setTitleBarOverlay?.({ ...colors(isDark), height: BAR }); win.setBackgroundColor(colors(isDark).color); });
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

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // The camera is used only to scan a connection QR code. Everything else is refused.
  const ok = (wc, p, d) => wc === win?.webContents && ((p === 'media' && !(d?.mediaTypes || []).includes('audio') && d?.mediaType !== 'audio') || p === 'clipboard-sanitized-write');
  session.defaultSession.setPermissionRequestHandler((wc, p, cb, d) => cb(ok(wc, p, d)));
  session.defaultSession.setPermissionCheckHandler((wc, p, _o, d) => ok(wc, p, d));
  createWindow();
});
