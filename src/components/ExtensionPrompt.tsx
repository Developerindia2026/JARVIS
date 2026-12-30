'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Download, ExternalLink, Puzzle, X } from 'lucide-react';
import {
  connectAgent,
  downloadAgent,
  hasAgentBrowserToken,
  hasDesktopApp,
  isAgentConnected,
  isAgentEnabled,
  isAgentOld,
  isAgentOutdated,
  isFullAccess,
  sendBrowserToken,
  setFullAccess,
  type ConnectResult,
} from '@/lib/device/client';
import { isCheckinOn, setCheckinOn } from '@/lib/checkin';
import { camera } from '@/lib/vision/camera';
import InstallApp from './InstallApp';
import { EXTENSION_STORE_URL, type ExtensionAnswer, type ExtensionState } from '@/lib/mcp/extension';

const LATER_KEY = 'jarvis-extension-later';

const STEPS = [
  ['Extension page kholo', 'Neeche wala button official Chrome Web Store kholega.'],
  ['"Add to Chrome" dabao', 'Phir "Add extension" se confirm karo.'],
  ['Yahan wapas aao', 'Jarvis isi page par aapka intezaar karega.'],
];

/** On a hosted site: the PC agent does the work on the user's computer. */
const HOSTED_STEPS = [
  ['Playwright Extension install karo', 'Chrome Web Store se. Isse Jarvis aapke Chrome tabs chalata hai.'],
  ['Jarvis PC Agent chalao', 'Windows app install karo to agent apne aap chalta hai. Ya phir file se: pehle download kar chuke ho to wahi file dobara kholo, naya download nahi chahiye. Uski window khuli rakho. Isme Node.js chahiye.'],
  ['"Connect karo" dabao', 'Chrome is computer ke apps se connect karne ki permission maange to Allow karo.'],
];

const CONNECT_PROBLEM: Partial<Record<ConnectResult, string>> = {
  missing:
    'Agent nahi mila. Dekho ki uski window khuli hai, aur Chrome ki site settings mein local network ya apps ki permission Allow hai. Phir dobara Connect dabao.',
  'other-site':
    'Is computer par jo agent chal raha hai wo kisi doosre address se download hua tha. Jarvis ko usi address par kholo, ya yahan se ek baar download karke chalao.',
};

/** Storage can be blocked by the browser; then the popup simply appears again. */
function remember(key: string) {
  try {
    sessionStorage.setItem(key, '1');
  } catch {}
}
function remembers(key: string): boolean {
  try {
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** Asks for the Playwright Extension (and on a hosted site the PC agent) when it is missing. Afterwards a header button stays until it is installed. */
export default function ExtensionPrompt({ onDesktopApp }: { onDesktopApp: (installed: boolean) => void }) {
  const [state, setState] = useState<ExtensionState | null>(null);
  const [open, setOpen] = useState(false);
  const [storeOpened, setStoreOpened] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectResult, setConnectResult] = useState<ConnectResult | null>(null);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const [wrongBrowser, setWrongBrowser] = useState(false);
  const [hosted, setHosted] = useState(false);
  const [oldAgent, setOldAgent] = useState(false);
  const [hasToken, setHasToken] = useState(true);
  const [productionSite, setProductionSite] = useState<string>();
  const [fullAccess, setFullAccessState] = useState(true);
  const [checkin, setCheckinState] = useState(true);
  const [token, setToken] = useState('');
  const [tokenState, setTokenState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const installRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    // Phones cannot install Chrome extensions
    if (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) return;
    let stopped = false;
    let first = true;

    const check = async () => {
      try {
        const response = await fetch('/api/extension');
        if (!response.ok) return;
        const { state: answer, browserToken, productionSite } = (await response.json()) as ExtensionAnswer;
        const connected = answer === 'unknown' && (await isAgentConnected());
        if (stopped) return;
        setState(connected ? 'installed' : answer);
        setOutdated(isAgentOutdated());
        setHosted(answer === 'unknown');
        setOldAgent(connected && isAgentOld());
        onDesktopApp(hasDesktopApp());
        const tokenKnown = answer === 'unknown' ? hasAgentBrowserToken() : browserToken;
        setHasToken(tokenKnown);
        setProductionSite(productionSite);
        if (first) {
          first = false;
          setWrongBrowser(!/Chrome\//.test(navigator.userAgent) || /Edg\/|OPR\//.test(navigator.userAgent));
          setFullAccessState(isFullAccess());
          setCheckinState(isCheckinOn());
          const ready = (answer === 'installed' || connected) && tokenKnown;
          if (!ready && !remembers(LATER_KEY)) setOpen(true);
        }
      } catch {
        // Checked again when the user comes back to this page
      }
    };

    void check();
    // The user returns from the Web Store: look again without a reload
    const onReturn = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [onDesktopApp]);

  const installed = state === 'installed';
  // Chrome finishes writing the extension a moment after the user is back
  const waiting = open && storeOpened && state === 'missing';
  // Connected before: as soon as the user opens the agent file again, the popup notices it
  const watching = waiting || (open && hosted && !installed && !connecting && isAgentEnabled());
  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => window.dispatchEvent(new Event('focus')), 3_000);
    return () => clearInterval(timer);
  }, [watching]);

  useEffect(() => {
    if (!open || dialogRef.current?.open) return;
    dialogRef.current?.showModal();
    installRef.current?.focus();
  }, [open]);

  if (state === null) return null;

  const ready = installed && hasToken;
  const label = ready ? 'Jarvis ki permissions' : hosted ? 'Computer connect karo' : 'Browser extension install karo';
  const download = () => {
    setDownloadFailed(false);
    downloadAgent().catch((error) => {
      console.error('[device] Agent download failed:', error);
      setDownloadFailed(true);
    });
  };
  const connect = async () => {
    setConnecting(true);
    setConnectResult(null);
    const result = await connectAgent();
    setConnecting(false);
    setConnectResult(result);
    setOutdated(isAgentOutdated());
    if (result !== 'connected') return;
    setOldAgent(isAgentOld());
    setHasToken(hasAgentBrowserToken());
    setState('installed');
    // The first connection is the one moment to ask; a "no" changes nothing else
    void camera.askOnce();
  };
  const saveToken = async (event: FormEvent) => {
    event.preventDefault();
    setTokenState('saving');
    try {
      if (hosted) await sendBrowserToken(token);
      else {
        const response = await fetch('/api/extension', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        if (!response.ok) throw new Error(`Status ${response.status}`);
      }
      setToken('');
      setHasToken(true);
      setTokenState('idle');
    } catch (error) {
      console.error('[device] The token was not saved:', error);
      setTokenState('failed');
    }
  };
  const downloadButton = (
    <>
      <button
        type="button"
        onClick={download}
        className="flex min-h-11 w-full items-center justify-center gap-2 border border-white/20 px-4 text-sm font-semibold text-stone-200 transition hover:bg-white/5"
      >
        PC Agent download karo <Download size={15} />
      </button>
      {downloadFailed && (
        <p role="alert" className="border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
          Download nahi ho paya. Page reload karke dobara try karo.
        </p>
      )}
    </>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        className="nav-item"
      >
        <Puzzle size={18} /> <span className="nav-label">PC connection</span>
        {!ready && <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 lg:right-3 lg:top-3.5 rounded-full bg-amber-400" />}
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          onClose={() => {
            remember(LATER_KEY);
            setOpen(false);
          }}
          aria-labelledby="extension-title"
          className="hud-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(480px,calc(100vw-2rem))] max-w-none overflow-hidden bg-transparent text-stone-50"
        >
          <div className="hud-frame flex max-h-[inherit] flex-col overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <p className="hud-callout">{ready ? 'Ready' : installed ? 'Ek aakhri step' : 'Setup zaroori hai'}</p>
              <form method="dialog">
                <button aria-label="Close" className="hud-icon-button -mr-1 -mt-1">
                  <X size={18} />
                </button>
              </form>
            </div>

            <div className="mt-3 flex items-center gap-4" aria-live="polite">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center border ${installed ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-300' : 'border-white/20 bg-white/5 text-orange-400'}`}>
                {installed ? <Check size={24} /> : <Puzzle size={24} />}
              </span>
              <h2 id="extension-title" className="font-[family-name:var(--font-display)] text-xl font-bold leading-snug">
                {installed ? 'Jarvis connected hai' : hosted ? 'Apna computer connect karo' : 'Browser extension install karo'}
              </h2>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-stone-200/80">
              {installed
                ? hasToken
                  ? 'Chrome bhi bina "Allow" page ke connect hoga.'
                  : oldAgent
                    ? 'Aapki purani file chal rahi hai. Bina puche kaam karne ke liye ek baar naya agent download karke chalao; uske baad wahi file khud update hoti rahegi.'
                    : 'Playwright ka "Allow" page baar baar na aaye, iske liye uska token ek baar yahan paste karo. Token sirf isi computer par save hota hai.'
                : hosted
                  ? 'Websites aur gaane iske bina bhi khulte hain, bas is site ke liye pop-ups allow kar do. Click, typing, apps, files aur volume ke liye ye ek baar ka setup chahiye.'
                  : 'Tabs kholne, gaane chalane aur websites par kaam karne ke liye Jarvis ko Playwright Extension chahiye. Ye Microsoft ka free extension hai.'}
            </p>

            {installed && !hasToken && !oldAgent && (
              <form onSubmit={(event) => void saveToken(event)} className="mt-4 space-y-3">
                <p className="text-sm text-stone-200/80">
                  Chrome mein upar Extensions (puzzle) icon dabao, &quot;Playwright Extension&quot; kholo, aur &quot;Token&quot; ke saamne copy button dabao.
                </p>
                <label className="block text-sm font-semibold" htmlFor="extension-token">
                  Playwright Extension ka token
                </label>
                <input
                  id="extension-token"
                  type="password"
                  autoComplete="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  className="min-h-11 w-full border border-white/20 bg-transparent px-3 text-sm"
                />
                {tokenState === 'failed' && (
                  <p role="alert" className="border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                    Token save nahi hua. Extension se poora token dobara copy karo.
                  </p>
                )}
                <button
                  disabled={!token.trim() || tokenState === 'saving'}
                  className="min-h-11 w-full border border-white/20 px-4 text-sm font-semibold text-stone-200 transition hover:bg-white/5 disabled:opacity-60"
                >
                  {tokenState === 'saving' ? 'Save ho raha hai...' : 'Token save karo'}
                </button>
              </form>
            )}
            {installed && oldAgent && <div className="mt-4 space-y-2">{downloadButton}</div>}

            <label className="mt-4 flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={fullAccess}
                onChange={(event) => {
                  setFullAccess(event.target.checked);
                  setFullAccessState(isFullAccess());
                }}
                className="mt-1 h-4 w-4 accent-brand"
              />
              <span>
                <span className="font-semibold">Full access: bina puche kaam karo</span>
                <span className="block text-stone-200/70">
                  Jarvis files badalna, delete karna (Recycle Bin), commands aur shutdown bhi bina &quot;haan&quot; ke karega. Band karoge to pehle puchega.
                </span>
              </span>
            </label>

            <label className="mt-4 flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={checkin}
                onChange={(event) => {
                  setCheckinOn(event.target.checked);
                  setCheckinState(isCheckinOn());
                }}
                className="mt-1 h-4 w-4 accent-brand"
              />
              <span>
                <span className="font-semibold">Khud se haal-chaal poocho</span>
                <span className="block text-stone-200/70">
                  Voice mode mein aap chup ho to Jarvis khud baat shuru karega. Camera on ho to chehre ke haav-bhav dekhne ke liye ek photo AI provider ko jaati hai.
                </span>
              </span>
            </label>

            {!installed && (
              <>
                {productionSite && (
                  <p className="mt-4 border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                    Ye is deployment ka temporary address hai. Agent yahan se download mat karo; Jarvis ko{' '}
                    <a href={productionSite} className="underline">{productionSite.replace('https://', '')}</a> par kholo.
                  </p>
                )}
                {hosted && outdated && (
                  <p role="alert" className="mt-4 border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                    Aapka PC Agent purana hai. Neeche se naya download karke chalao; purana apne aap band ho jayega.
                  </p>
                )}
                {wrongBrowser && (
                  <p className="mt-4 border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                    Jarvis sirf Google Chrome control karta hai. Ye page Chrome mein kholo.
                  </p>
                )}
                <ol className="mt-5 space-y-3">
                  {(hosted ? HOSTED_STEPS : STEPS).map(([title, text], index) => (
                    <li key={title} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-white/20 font-mono text-xs text-orange-400">{index + 1}</span>
                      <div>
                        <p className="text-sm font-semibold">{title}</p>
                        <p className="text-sm text-stone-200/70">{text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                {hosted && (
                  <p className="mt-4 text-xs leading-relaxed text-stone-200/70">
                    Agent sirf Windows par chalta hai aur sirf is site ki baat maanta hai. Band karne ke liye uski window band kar do.
                  </p>
                )}
              </>
            )}

            <div className="mt-6 flex flex-col gap-2">
              {installed ? (
                <form method="dialog">
                  <button className="min-h-11 w-full bg-brand px-4 text-sm font-bold text-white transition hover:bg-brand-hi">Shuru karo</button>
                </form>
              ) : (
                <>
                  <a
                    ref={installRef}
                    href={EXTENSION_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setStoreOpened(true)}
                    className="flex min-h-11 items-center justify-center gap-2 bg-brand px-4 text-sm font-bold text-white transition hover:bg-brand-hi"
                  >
                    Extension install karo <ExternalLink size={15} />
                  </a>
                  {hosted && (
                    <>
                      <InstallApp
                        label="Windows app install karo (aasaan tareeka)"
                        className="flex min-h-11 w-full items-center justify-center gap-2 border border-white/20 px-4 text-sm font-semibold text-stone-200 transition hover:bg-white/5"
                      />
                      {downloadButton}
                      <button
                        type="button"
                        onClick={() => void connect()}
                        disabled={connecting}
                        className="min-h-11 border border-white/20 px-4 text-sm font-semibold text-stone-200 transition hover:bg-white/5 disabled:opacity-60"
                      >
                        {connecting ? 'Agent se connect ho raha hai...' : 'Connect karo'}
                      </button>
                      {connectResult && CONNECT_PROBLEM[connectResult] && !outdated && (
                        <p role="alert" className="border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                          {CONNECT_PROBLEM[connectResult]}
                        </p>
                      )}
                    </>
                  )}
                  {waiting && (
                    <p role="status" className="py-1 text-center text-sm text-stone-300">
                      Install hone ka intezaar hai...
                    </p>
                  )}
                  <form method="dialog">
                    <button className="min-h-10 w-full px-4 text-sm text-stone-200/70 transition hover:text-stone-50">Baad mein</button>
                  </form>
                </>
              )}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
