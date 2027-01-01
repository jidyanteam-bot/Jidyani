// CocaCola SD for Windows — the same app as the Android version, in its own window.
// Data lives in the app's own storage (IndexedDB under %APPDATA%\CocaCola SD) and survives updates.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');

if (!app.requestSingleInstanceLock()) app.quit();

let win;
let closing = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 380,
    minHeight: 600,
    title: 'CocaCola SD',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#f3f5fb',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));

  // Links to websites open in the normal browser; the app window never leaves the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });

  // Ctrl+R / F5 reload, Ctrl+= / Ctrl+- zoom
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const k = input.key.toLowerCase();
    if (k === 'f5' || (input.control && k === 'r')) { win.reload(); e.preventDefault(); }
    if (input.control && (k === '=' || k === '+')) { win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); e.preventDefault(); }
    if (input.control && k === '-') { win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); e.preventDefault(); }
    if (input.control && k === '0') { win.webContents.setZoomLevel(0); e.preventDefault(); }
  });

  // Save the last typed value before the window closes.
  win.on('close', (e) => {
    if (closing) return;
    e.preventDefault();
    closing = true;
    win.webContents
      .executeJavaScript('window.flushSave && window.flushSave(); true', true)
      .catch(() => {})
      .finally(() => setTimeout(() => win.destroy(), 600));
  });
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
