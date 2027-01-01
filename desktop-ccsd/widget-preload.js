const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('widget', { onStatus: (fn) => { ipcRenderer.on('status', (_e, s) => fn(s)); ipcRenderer.send('widget', 'ready'); }, act: (a) => ipcRenderer.send('widget', a) });
