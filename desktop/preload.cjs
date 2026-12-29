const { contextBridge, ipcRenderer } = require('electron');
let full = ipcRenderer.sendSync('is-full'); ipcRenderer.on('full', (_e, on) => { full = on; });
contextBridge.exposeInMainWorld('deeplineApp', { isFull: () => full, setFull: (on) => ipcRenderer.invoke('full', on), quit: () => ipcRenderer.send('quit') });
