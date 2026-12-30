/**
 * Jarvis for Windows. It stays in the tray, starts with Windows, runs the PC agent (no Node.js needed)
 * and opens Jarvis in a window of its own. While that window is closed, a double clap opens it.
 *
 * The window belongs to Chrome ("app mode", without address bar), not to Electron: speech recognition
 * exists only in Chrome itself, and the Playwright Extension and the sign-in of the user are there too.
 */
const { app, BrowserWindow, Menu, Tray, dialog, ipcMain, nativeImage, session, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromePath, profileWithExtension, readSite } = require('./chrome.cjs');
const { pickGreeting } = require('./greeting.cjs');

const site = readSite(process.env.JARVIS_SITE || require('../package.json').jarvisSite);
const ICON = path.join(__dirname, '..', 'build', 'icon.png');
const AGENT_FOLDER = path.join(os.homedir(), '.jarvis', 'agent');
const SETTINGS = path.join(app.getPath('userData'), 'settings.json');

/** An agent that keeps stopping is not started forever, e.g. when another program uses its port. */
const MAX_STARTS = 4;
const STARTS_WITHIN_MS = 60_000;

let tray = null;
let agent = null;
let quitting = false;
let starts = [];
let fallbackWindow = null;

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
  } catch {
    return {};
  }
}
function saveSettings(change) {
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  fs.writeFileSync(SETTINGS, JSON.stringify({ ...readSettings(), ...change }));
}

/* ───────────── PC agent ───────────── */

function startAgent() {
  if (agent || quitting) return;
  starts = [...starts.filter((at) => at > Date.now() - STARTS_WITHIN_MS), Date.now()];
  if (starts.length > MAX_STARTS) return updateTray();

  // It updates its own file, so it cannot run from the program folder
  const bundled = app.isPackaged
    ? path.join(process.resourcesPath, 'jarvis-agent.cjs')
    : path.join(__dirname, '..', '..', 'public', 'jarvis-agent.cjs');
  const file = path.join(AGENT_FOLDER, 'jarvis-agent.cjs');
  fs.mkdirSync(AGENT_FOLDER, { recursive: true });
  fs.copyFileSync(bundled, file);

  const child = spawn(process.execPath, [file, site], {
    windowsHide: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      JARVIS_DESKTOP: '1',
      JARVIS_PLAYWRIGHT_CLI: path.join(__dirname, '..', 'node_modules', '@playwright', 'mcp', 'cli.js'),
    },
  });
  agent = child;
  let ended = false;
  const stopped = () => {
    if (ended) return;
    ended = true;
    if (agent === child) agent = null;
    updateTray();
    if (!quitting) setTimeout(startAgent, 2_000);
  };
  child.once('error', stopped).once('exit', stopped);
  updateTray();
}

/** Also stops what the agent started: an updated agent, and the browser connection. */
function stopAgent() {
  if (!agent) return;
  spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe'), ['/pid', String(agent.pid), '/t', '/f'], {
    windowsHide: true,
    stdio: 'ignore',
  });
}

/* ───────────── Window ───────────── */

/** "desktop" tells the page that the agent of this app is there, "desktop-wake" also that a clap opened it. */
function openJarvis(mark = 'desktop') {
  const chrome = chromePath();
  if (!chrome) return openFallback();
  console.log(`[app] Opening ${site}/#${mark}`);
  const profile = profileWithExtension();
  const child = spawn(
    chrome,
    // Read by src/components/DesktopMark.tsx
    [`--app=${site}/#${mark}`, ...(profile ? [`--profile-directory=${profile}`] : [])],
    { detached: true, stdio: 'ignore' }
  );
  child.once('error', openFallback);
  child.unref();
}

/** Without Chrome Jarvis can still chat, but it cannot listen or control tabs. */
function openFallback() {
  if (fallbackWindow) return fallbackWindow.focus();
  fallbackWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 480,
    minHeight: 600,
    title: 'Jarvis',
    icon: ICON,
    backgroundColor: '#02090d',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const { webContents } = fallbackWindow;
  const isJarvis = (url) => URL.canParse(url) && new URL(url).origin === site;
  webContents.session.setPermissionRequestHandler((_, permission, answer, details) =>
    answer(permission === 'media' && isJarvis(details.requestingUrl))
  );
  webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (event, url) => {
    if (!isJarvis(url)) event.preventDefault();
  });
  fallbackWindow.on('closed', () => (fallbackWindow = null));
  void fallbackWindow.loadURL(`${site}/#desktop`).catch(() => {});
  void dialog
    .showMessageBox(fallbackWindow, {
      type: 'info',
      title: 'Jarvis',
      message: 'Google Chrome nahi mila',
      detail: 'Voice aur browser control ke liye Jarvis ko Google Chrome chahiye. Install karke Jarvis dobara kholiye.',
      buttons: ['Chrome download karo', 'Baad mein'],
      cancelId: 1,
    })
    .then(({ response }) => {
      if (response === 0) void shell.openExternal('https://www.google.com/chrome/');
    });
}

/* ───────────── Double clap while no Jarvis page is open ───────────── */

const VOICE_FOLDER = path.join(__dirname, '..', 'voice');
const AGENT_PORT = Number(process.env.JARVIS_AGENT_PORT) || 47615;
/** A page that was just opened needs a moment before it reports itself. */
const WAKE_PAUSE_MS = 20_000;

let listener = null;
let wokenAt = 0;

const hearsClaps = () => readSettings().clap !== false;

function startListener() {
  if (listener || !hearsClaps()) return;
  // A session of its own: only this window may use the microphone here
  const own = session.fromPartition('jarvis-listener');
  own.setPermissionRequestHandler((_, permission, answer) => answer(permission === 'media'));
  listener = new BrowserWindow({
    show: false,
    webPreferences: {
      session: own,
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  listener.webContents.on('console-message', ({ message }) => console.log(`[clap] ${message}`));
  listener.on('closed', () => (listener = null));
  void listener.loadFile(path.join(__dirname, 'listener.html'));
}

function stopListener() {
  listener?.destroy();
  listener = null;
}

/** An open page listens itself and greets itself; it reports to the agent (reportPage in src/lib/device/client.ts). */
async function isPageOpen() {
  try {
    const response = await fetch(`http://127.0.0.1:${AGENT_PORT}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: site },
      body: JSON.stringify({ op: 'page', payload: {} }),
      signal: AbortSignal.timeout(2_000),
    });
    return (await response.json()).value?.open === true;
  } catch {
    return false;
  }
}

async function wake() {
  if (Date.now() - wokenAt < WAKE_PAUSE_MS || fallbackWindow) return;
  wokenAt = Date.now();
  if (await isPageOpen()) {
    wokenAt = 0;
    return;
  }
  const recent = readSettings().greetings ?? [];
  const greeting = pickGreeting(VOICE_FOLDER, new Date(), recent);
  if (greeting) {
    console.log(`[app] Greeting ${greeting}`);
    saveSettings({ greetings: [...recent, greeting].slice(-3) });
    listener?.webContents.send('play', pathToFileURL(path.join(VOICE_FOLDER, greeting)).href);
  }
  openJarvis('desktop-wake');
}

/* ───────────── Tray and start with Windows ───────────── */

const startsWithWindows = () => app.getLoginItemSettings().openAtLogin;

function updateTray() {
  if (!tray || quitting) return;
  tray.setToolTip(agent ? 'Jarvis chal raha hai' : 'Jarvis: PC agent band hai');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Jarvis kholo', click: () => openJarvis() },
      { type: 'separator' },
      { label: agent ? 'PC agent: chal raha hai' : 'PC agent: band hai', enabled: false },
      {
        label: 'PC agent dobara shuru karo',
        click: () => {
          starts = [];
          if (agent) stopAgent();
          else startAgent();
        },
      },
      {
        label: 'Do taali se jagao (mic sunta rahega)',
        type: 'checkbox',
        checked: hearsClaps(),
        click: ({ checked }) => {
          saveSettings({ clap: checked });
          if (checked) startListener();
          else stopListener();
        },
      },
      {
        label: 'Windows ke saath shuru karo',
        type: 'checkbox',
        checked: startsWithWindows(),
        enabled: app.isPackaged,
        click: ({ checked }) => app.setLoginItemSettings({ openAtLogin: checked }),
      },
      { type: 'separator' },
      { label: 'Jarvis band karo', click: () => app.quit() },
    ])
  );
}

/** On at first; after that the choice of the user counts. */
function startWithWindowsOnce() {
  if (!app.isPackaged || readSettings().startWithWindowsSet) return;
  app.setLoginItemSettings({ openAtLogin: true });
  saveSettings({ startWithWindowsSet: true });
}

if (!site) {
  dialog.showErrorBox('Jarvis', 'The address of Jarvis is not valid (jarvisSite in package.json).');
  app.exit(1);
} else if (!app.requestSingleInstanceLock()) {
  // The running app opens the window
  app.quit();
} else {
  app.setAppUserModelId('io.tiwaa.jarvis');
  app.on('second-instance', () => openJarvis());
  ipcMain.on('clapped', () => void wake());
  // Closing the window leaves Jarvis in the tray
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => {
    quitting = true;
    stopAgent();
  });
  void app.whenReady().then(() => {
    startWithWindowsOnce();
    tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
    tray.on('click', () => openJarvis());
    startAgent();
    startListener();
    updateTray();
    openJarvis();
  });
}
