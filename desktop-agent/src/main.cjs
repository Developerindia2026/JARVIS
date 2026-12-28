const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');

let mainWindow;

const jarvisURL = 'http://localhost:3000';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Jarvis Desktop',
    backgroundColor: '#050505',

    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(jarvisURL);

  mainWindow.webContents.setWindowOpenHandler(() => ({
    action: 'deny',
  }));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('jarvis:ping', async () => ({
  success: true,
  message: 'Jarvis Desktop Agent Connected',
  platform: process.platform,
  version: app.getVersion(),
}));

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
