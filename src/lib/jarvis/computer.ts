/** Actions on this Windows computer. Safety checks live in policy.ts and tools.ts. */
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { MediaAction } from './commands';
import { isSecretPath } from './policy';

// ELECTRON_RUN_AS_NODE is set in the Windows app; with it other Electron programs would not open
const SECRET_ENV = /KEY|TOKEN|SECRET|PASSWORD|MONGODB|WEBSEARCH|THIRD_ACCOUNT|^ELECTRON_RUN_AS_NODE$/i;

/** Programs started by Jarvis must not inherit the app's API keys. */
export function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !SECRET_ENV.test(name)));
  return { ...clean, ...extra } as NodeJS.ProcessEnv;
}

export function system32(...parts: string[]): string {
  return path.join(/*turbopackIgnore: true*/ process.env.SystemRoot ?? 'C:\\Windows', ...parts);
}

/** Starts a program and does not wait for it to close. */
function launch(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', env: childEnv() });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

type CommandResult = { exitCode: number | null; output: string; timedOut: boolean };

/** Values go in through `vars` ($env:NAME), never into the script text. */
export function runPowerShell(
  script: string,
  {
    vars = {},
    timeoutMs = 15_000,
    cwd = os.homedir(),
    maxChars = 8_000,
  }: { vars?: Record<string, string>; timeoutMs?: number; cwd?: string; maxChars?: number } = {}
): Promise<CommandResult> {
  const source = `$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;\n${script}`;
  const encoded = Buffer.from(source, 'utf16le').toString('base64');

  return new Promise((resolve, reject) => {
    const child = spawn(
      system32('System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-EncodedCommand', encoded],
      { cwd, windowsHide: true, env: childEnv(vars), stdio: ['ignore', 'pipe', 'pipe'] }
    );
    let output = '';
    let timedOut = false;
    const collect = (chunk: string) => {
      if (output.length < maxChars) output += chunk;
    };
    child.stdout.setEncoding('utf8').on('data', collect);
    child.stderr.setEncoding('utf8').on('data', collect);

    const timer = setTimeout(() => {
      timedOut = true;
      // Also stops programs that the script started
      spawn(system32('System32', 'taskkill.exe'), ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, stdio: 'ignore' })
        .on('error', () => child.kill());
    }, timeoutMs);

    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, output: output.trim().slice(0, maxChars), timedOut });
    });
  });
}

/** Stops the Node.js program that listens on this port, if its command line matches. False: another program holds it. */
export async function stopNodeOnPort(port: number, commandLine: string): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const { output } = await runPowerShell(
    `$owner=(Get-NetTCPConnection -LocalPort $env:PORT_TO_FREE -State Listen | Select-Object -First 1).OwningProcess
$process=Get-CimInstance Win32_Process -Filter "ProcessId=$owner"
if($process.Name -in 'node.exe','Jarvis.exe' -and $process.CommandLine -match $env:COMMAND_LINE){Stop-Process -Id $owner -Force;'stopped'}`,
    { vars: { PORT_TO_FREE: String(port), COMMAND_LINE: commandLine } }
  );
  return output.includes('stopped');
}

async function runOrThrow(script: string, options?: Parameters<typeof runPowerShell>[1]): Promise<string> {
  const result = await runPowerShell(script, options);
  if (result.timedOut) throw new Error('Windows took too long to respond.');
  if (result.exitCode !== 0) throw new Error(result.output.slice(0, 400) || 'Windows reported an error.');
  return result.output;
}

/* ───────────── Opening things ───────────── */

/** Adds "https://" when it is missing; refuses anything that is not a web page. */
export function webUrl(url: string): string {
  const parsed = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https links can be opened.');
  }
  return parsed.href;
}

/** Always a new tab in the default browser. Use openSite (site.ts), which reuses tabs. */
export async function openUrl(url: string): Promise<void> {
  await launch(system32('System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', webUrl(url)]);
}

export async function openInExplorer(target: string): Promise<void> {
  await launch(system32('explorer.exe'), [target]);
}

type StartApp = { Name: string; AppID: string };
let startApps: Promise<StartApp[]> | null = null;

/** Installed apps from the Start menu. Loaded once, because it takes about a second. */
export function loadApps(): Promise<StartApp[]> {
  startApps ??= runOrThrow('Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress', { maxChars: 1_000_000 })
    .then((json) => [JSON.parse(json)].flat() as StartApp[])
    .catch((error) => {
      startApps = null;
      throw error;
    });
  return startApps;
}

const APP_ALIASES: Record<string, string> = {
  vscode: 'visual studio code',
  'vs code': 'visual studio code',
  chrome: 'google chrome',
  browser: 'google chrome',
  calc: 'calculator',
  explorer: 'file explorer',
  'file manager': 'file explorer',
  cmd: 'command prompt',
  terminal: 'windows powershell',
  powershell: 'windows powershell',
};

/** Opens an installed app; returns its name, or null when there is no clear match. */
export async function openApp(name: string): Promise<string | null> {
  const typed = name.trim().toLowerCase();
  const wanted = Object.hasOwn(APP_ALIASES, typed) ? APP_ALIASES[typed] : typed;
  if (wanted.length < 2) return null;
  const apps = await loadApps();
  const app =
    apps.find((item) => item.Name.toLowerCase() === wanted) ??
    apps.find((item) => item.Name.toLowerCase().startsWith(wanted)) ??
    apps.find((item) => item.Name.toLowerCase().split(/\s+/).includes(wanted));
  if (!app || /uninstall/i.test(app.Name)) return null;
  await openInExplorer(`shell:AppsFolder\\${app.AppID}`);
  return app.Name;
}

/** First YouTube result for a search, or the results page when it cannot be read. */
export async function findYouTubeVideo(query: string): Promise<string> {
  const results = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  try {
    const response = await fetch(results, {
      headers: { 'accept-language': 'en-IN,en' },
      signal: AbortSignal.timeout(2_500),
    });
    const id = /"videoRenderer":\{"videoId":"([\w-]{11})"/.exec(await response.text())?.[1];
    return id ? `https://www.youtube.com/watch?v=${id}` : results;
  } catch {
    return results;
  }
}

/* ───────────── Media, screen, power, information ───────────── */

const MEDIA_KEYS: Record<MediaAction, [key: number, times: number]> = {
  mute: [173, 1],
  volume_down: [174, 5],
  volume_up: [175, 5],
  next: [176, 1],
  previous: [177, 1],
  play_pause: [179, 1],
};

export async function pressMediaKey(action: MediaAction): Promise<void> {
  const [key, times] = MEDIA_KEYS[action];
  await runOrThrow(`$s=New-Object -ComObject WScript.Shell;1..${times}|%{$s.SendKeys([char]${key})}`);
}

export async function takeScreenshot(): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(os.homedir(), 'Pictures', `jarvis-screenshot-${stamp}.png`);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await runOrThrow(
    `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Name Dpi -Namespace Jarvis -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Jarvis.Dpi]::SetProcessDPIAware()
$b=[Windows.Forms.SystemInformation]::VirtualScreen
$i=New-Object Drawing.Bitmap $b.Width,$b.Height
$g=[Drawing.Graphics]::FromImage($i)
$g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size)
$i.Save($env:JARVIS_FILE,[Drawing.Imaging.ImageFormat]::Png)`,
    { vars: { JARVIS_FILE: file } }
  );
  return file;
}

/** The screen with the mouse pointer, as a small JPEG in base64. The file is deleted at once. */
export async function captureScreen(): Promise<string> {
  const file = path.join(os.tmpdir(), `jarvis-screen-${process.pid}-${Date.now()}.jpg`);
  try {
    await runOrThrow(
      `$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -Name Dpi -Namespace Jarvis -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'
[void][Jarvis.Dpi]::SetProcessDPIAware()
$b=[Windows.Forms.Screen]::FromPoint([Windows.Forms.Cursor]::Position).Bounds
$i=New-Object Drawing.Bitmap $b.Width,$b.Height
$g=[Drawing.Graphics]::FromImage($i)
$g.CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size)
$scale=[Math]::Min(1,1600/$b.Width)
$small=New-Object Drawing.Bitmap ([int]($b.Width*$scale)),([int]($b.Height*$scale))
$d=[Drawing.Graphics]::FromImage($small);$d.InterpolationMode='HighQualityBicubic'
$d.DrawImage($i,0,0,$small.Width,$small.Height)
$small.Save($env:JARVIS_FILE,[Drawing.Imaging.ImageFormat]::Jpeg)`,
      { vars: { JARVIS_FILE: file } }
    );
    return await fs.readFile(file, 'base64');
  } finally {
    await fs.rm(file, { force: true });
  }
}

export type PowerAction = 'lock' | 'sleep' | 'shutdown' | 'restart';

export async function power(action: PowerAction): Promise<void> {
  if (action === 'lock') return launch(system32('System32', 'rundll32.exe'), ['user32.dll,LockWorkStation']);
  if (action === 'sleep') {
    return launch(system32('System32', 'rundll32.exe'), ['powrprof.dll,SetSuspendState', '0,1,0']);
  }
  // 15 seconds, so "shutdown /a" can still stop it
  return launch(system32('System32', 'shutdown.exe'), [action === 'shutdown' ? '/s' : '/r', '/t', '15']);
}

export async function systemInfo() {
  const drives = await runOrThrow(
    "Get-PSDrive -PSProvider FileSystem | ?{$_.Used} | %{\"$($_.Name): $([math]::Round($_.Free/1GB,1)) GB free of $([math]::Round(($_.Free+$_.Used)/1GB,1)) GB\"}; $b=Get-CimInstance Win32_Battery -EA SilentlyContinue; if($b){\"Battery: $($b.EstimatedChargeRemaining)%\"}; exit 0"
  ).catch(() => 'unavailable');
  const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return {
    computer: os.hostname(),
    windows: `${os.version()} (${os.release()})`,
    cpu: os.cpus()[0]?.model,
    memory: `${gb(os.freemem())} free of ${gb(os.totalmem())}`,
    uptimeHours: Math.round(os.uptime() / 3600),
    drivesAndBattery: drives,
  };
}

/* ───────────── Files ───────────── */

/** Backups live in the user folder, so they survive changes to the project itself. */
const BACKUP_FOLDER = path.join(os.homedir(), '.jarvis', 'backups');

/**
 * Saves the old version first, then swaps the new file in. The new content is
 * complete on disk before the original is touched, so a full disk cannot damage it.
 */
export async function writeTextFile(file: string, content: string): Promise<string | null> {
  let backup: string | null = null;
  try {
    const old = await fs.readFile(file);
    backup = path.join(BACKUP_FOLDER, `${Date.now()}-${path.basename(file)}`);
    await fs.mkdir(BACKUP_FOLDER, { recursive: true });
    await fs.writeFile(backup, old);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    await fs.mkdir(path.dirname(file), { recursive: true });
  }

  const temporary = `${file}.jarvis-${process.pid}-${Date.now()}.tmp`;
  try {
    await fs.writeFile(temporary, content, 'utf8');
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return backup;
}

export async function moveToRecycleBin(target: string): Promise<void> {
  await runOrThrow(
    `$ErrorActionPreference='Stop'
Add-Type -AssemblyName Microsoft.VisualBasic
$p=$env:JARVIS_PATH
if(Test-Path -LiteralPath $p -PathType Container){[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p,'OnlyErrorDialogs','SendToRecycleBin')}
else{[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p,'OnlyErrorDialogs','SendToRecycleBin')}`,
    { vars: { JARVIS_PATH: target }, timeoutMs: 60_000 }
  );
}

const SKIP_FOLDER = /^(?:node_modules|\.git|\.next|\$recycle\.bin|system volume information|appdata|windows|program files.*|programdata|\.pnpm-store|dist|build)$/i;
const TEXT_FILE = /\.(?:txt|md|mdx|js|jsx|mjs|cjs|ts|tsx|json|css|scss|html|liquid|py|java|c|cpp|h|cs|go|rs|php|rb|sql|csv|xml|ya?ml|toml|ini|log|sh)$/i;

/** Breadth-first search by name or by text inside files. Stops after 6 seconds. */
export async function searchFiles(root: string, query: string, inside: boolean) {
  const deadline = Date.now() + 6_000;
  const needle = query.toLowerCase();
  const matches: string[] = [];
  const queue = [root];

  while (queue.length && matches.length < 40 && Date.now() < deadline) {
    const batch = queue.splice(0, 16);
    await Promise.all(
      batch.map(async (folder) => {
        const entries = await fs.readdir(folder, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          const full = path.join(folder, entry.name);
          if (matches.length >= 40 || Date.now() > deadline) return;
          if (entry.isSymbolicLink() || isSecretPath(full)) continue;
          if (!inside && entry.name.toLowerCase().includes(needle)) matches.push(full);
          if (entry.isDirectory()) {
            if (!SKIP_FOLDER.test(entry.name)) queue.push(full);
          } else if (inside && TEXT_FILE.test(entry.name)) {
            const info = await fs.stat(full).catch(() => null);
            if (!info || info.size > 1_000_000) continue;
            const lines = (await fs.readFile(full, 'utf8').catch(() => '')).split('\n');
            const line = lines.findIndex((value) => value.toLowerCase().includes(needle));
            if (line >= 0) matches.push(`${full}:${line + 1}: ${lines[line].trim().slice(0, 160)}`);
          }
        }
      })
    );
  }
  return { matches, complete: queue.length === 0 };
}
