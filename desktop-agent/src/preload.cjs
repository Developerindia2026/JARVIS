/** The only two things the hidden window may do with the app. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jarvis', {
  clapped: () => ipcRenderer.send('clapped'),
  onPlay: (play) => ipcRenderer.on('play', (_, file) => play(String(file))),
});
