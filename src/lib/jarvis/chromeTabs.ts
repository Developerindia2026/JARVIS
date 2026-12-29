/**
 * Finds the tab that already shows a site, through Windows accessibility (UI Automation).
 * Unlike the Playwright Extension this sees every tab, also those the user opened and those
 * Chrome took away from the extension (a page with a frame of another extension).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { childEnv, system32 } from './computer';

/** `none`: no tab shows this site. `stuck`: the tab is in front, but the address could not be entered. */
export type ReuseResult = 'focused' | 'reused' | 'none' | 'stuck';

/** Stays open and answers one line of JSON with one word, because starting PowerShell takes seconds on a busy computer. */
const SCRIPT = `$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$ae=[Windows.Automation.AutomationElement];$under=[Windows.Automation.TreeScope]::Descendants
function ByClass($name){New-Object Windows.Automation.PropertyCondition($ae::ClassNameProperty,$name)}
$selection=[Windows.Automation.SelectionItemPattern]::Pattern;$value=[Windows.Automation.ValuePattern]::Pattern
function SiteOf($bar){
  $text=$bar.GetCurrentPattern($value).Current.Value -replace '^[a-z]+://',''
  # The same exceptions as siteOf in tabs.ts
  if($text -match '^(www\\.)?google\\.com/maps(/|$)'){return 'maps.google.com'}
  if($text -match '^docs\\.google\\.com/spreadsheets(/|$)'){return 'sheets.google.com'}
  ($text -split '[/?#]')[0].ToLower() -replace '^(www|m)\\.',''
}
Add-Type -Name Win -Namespace Jarvis -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);[DllImport("user32.dll")] public static extern void keybd_event(byte k,byte s,uint f,System.UIntPtr e);'
$walker=[Windows.Automation.TreeWalker]::RawViewWalker
function Find-Tab($ask){
  $found=@()
  foreach($window in $ae::RootElement.FindAll([Windows.Automation.TreeScope]::Children,(ByClass 'Chrome_WidgetWin_1'))){
    $id=$window.Current.ProcessId
    if($ask.pid -and $ask.pid -ne $id){continue}
    if((Get-Process -Id $id -ErrorAction SilentlyContinue).ProcessName -notmatch '^(chrome|msedge|brave|vivaldi)$'){continue}
    $bar=$window.FindFirst($under,(ByClass 'OmniboxViewViews'))
    if(!$bar){continue}
    $first=$window.FindFirst($under,(ByClass 'Tab'))
    if(!$first){continue}
    # Only the tab strip: a large page below it takes long to search
    $tabs=@($walker.GetParent($first).FindAll($under,(ByClass 'Tab')))
    $front=$tabs|Where-Object{$_.GetCurrentPattern($selection).Current.IsSelected}|Select-Object -First 1
    if($front -and (SiteOf $bar) -eq $ask.site){$found=,@{window=$window;bar=$bar;tab=$front;front=$front}+$found}
    foreach($tab in $tabs){
      if($tab -ne $front -and $tab.Current.Name -match $ask.title){$found+=@{window=$window;bar=$bar;tab=$tab;front=$front}}
    }
  }
  foreach($item in ($found|Select-Object -First 5)){
    $isFront=$item.tab -eq $item.front
    if(!$isFront){$item.tab.GetCurrentPattern($selection).Select()}
    # The title is only a hint; the address bar decides
    $match=$false
    for($i=0;$i -lt 8 -and !$match;$i++){ $match=(SiteOf $item.bar) -eq $ask.site; if(!$match){Start-Sleep -Milliseconds 50} }
    if(!$match){ if($item.front -and !$isFront){$item.front.GetCurrentPattern($selection).Select()}; continue }

    $frame=$item.window.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
    if($frame.Current.WindowVisualState -eq 'Minimized'){$frame.SetWindowVisualState('Normal')}
    $ready=$false
    for($i=0;$i -lt 6 -and !$ready;$i++){
      if($i -eq 2){
        # Windows lets a background program raise a window only right after a key press
        [Jarvis.Win]::keybd_event(0x12,0,0,[UIntPtr]::Zero)
        [void][Jarvis.Win]::SetForegroundWindow([IntPtr]$item.window.Current.NativeWindowHandle)
        [Jarvis.Win]::keybd_event(0x12,0,2,[UIntPtr]::Zero)
      }
      try{$item.bar.SetFocus()}catch{}
      Start-Sleep -Milliseconds 60
      # Never type into anything but this address bar
      $ready=$ae::FocusedElement -eq $item.bar
    }
    if(!$ask.url){return 'focused'}
    if(!$ready){return 'stuck'}
    $item.bar.GetCurrentPattern($value).SetValue($ask.url)
    if($ae::FocusedElement -ne $item.bar){return 'stuck'}
    # Delete removes an ending that Chrome may have completed by itself
    [Windows.Forms.SendKeys]::SendWait('{DELETE}{ENTER}')
    return 'reused'
  }
  return 'none'
}
[Console]::Out.WriteLine('ready')
while($null -ne ($line=[Console]::In.ReadLine())){
  try{ $answer=Find-Tab (ConvertFrom-Json $line) }catch{ $answer='error '+($_.Exception.Message -replace '\\s+',' ') }
  [Console]::Out.WriteLine($answer)
}`;


const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Helper = { child: ChildProcess; ask: (line: string) => Promise<string>; ready: Promise<string> };
const shared = globalThis as typeof globalThis & { _jarvisTabHelper?: Helper | null };

function startHelper(): Helper {
  const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
  const child = spawn(
    system32('System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-EncodedCommand', encoded],
    { windowsHide: true, env: childEnv(), stdio: ['pipe', 'pipe', 'ignore'] }
  );
  const waiting: { resolve: (line: string) => void; reject: (error: Error) => void }[] = [];
  const next = () => new Promise<string>((resolve, reject) => waiting.push({ resolve, reject }));

  let buffer = '';
  child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) waiting.shift()?.resolve(line);
  });
  const stop = () => {
    if (shared._jarvisTabHelper === helper) shared._jarvisTabHelper = null;
    waiting.splice(0).forEach(({ reject }) => reject(new Error('The tab helper stopped.')));
  };
  child.once('error', stop).once('close', stop);
  child.stdin!.on('error', () => {});

  const helper: Helper = {
    child,
    ready: next(),
    ask: (line) => {
      const answer = next();
      child.stdin!.write(`${line}\n`);
      return answer;
    },
  };
  helper.ready.catch(() => {});
  return helper;
}

/** Starts the helper early, so the first command does not wait for it. */
export function prepareTabs(): void {
  if (process.platform === 'win32') shared._jarvisTabHelper ??= startHelper();
}

/** `url: null` only shows the tab. `names` are words expected in the tab title. */
export async function reuseTab(site: string, names: string[], url: string | null, onlyPid?: number): Promise<ReuseResult> {
  prepareTabs();
  const helper = shared._jarvisTabHelper;
  if (!helper) return 'none';
  const title = `(^|\\W)(${names.map(escapeRegex).join('|')})(\\W|$)`;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      // Stopped, so it cannot type into the address bar later
      helper.child.kill();
      reject(new Error('Looking for the tab took too long.'));
    }, 15_000);
  });
  try {
    const answer = await Promise.race([
      helper.ready.then(() => helper.ask(JSON.stringify({ site, title, url, pid: onlyPid ?? null }))),
      tooLong,
    ]);
    if (answer === 'focused' || answer === 'reused' || answer === 'none' || answer === 'stuck') return answer;
    throw new Error(answer);
  } finally {
    clearTimeout(timer);
  }
}
