// The only bridge between the page and Windows. The page gets these functions and nothing else.
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('desktop', {
  ...Object.fromEntries(['saveFile', 'pdf', 'reveal', 'openUrl', 'setDark', 'autoBackup', 'listBackups', 'readBackup', 'openBackups', 'linkHost', 'linkLocal', 'linkAsk', 'linkBackground', 'firewall'].map((c) => [c, call(c)])),
  onFlush: (fn) => ipcRenderer.on('flush', async (_e, id) => { try { await fn(); } finally { ipcRenderer.send('flushed', id); } }),
  onLink: (fn) => ipcRenderer.on('link', () => fn()),
  deviceName: ipcRenderer.sendSync('deviceName'),
  version: process.versions.electron,
});
