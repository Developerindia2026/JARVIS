const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jarvisDesktop', {
  ping: () => ipcRenderer.invoke('jarvis:ping'),
});
