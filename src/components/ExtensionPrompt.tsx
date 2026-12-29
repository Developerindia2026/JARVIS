'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Download, ExternalLink, Puzzle, X } from 'lucide-react';
import { connectAgent, downloadAgent, isAgentConnected, isAgentOutdated } from '@/lib/device/client';
import { EXTENSION_STORE_URL, type ExtensionState } from '@/lib/mcp/extension';

const LATER_KEY = 'jarvis-extension-later';

const STEPS = [
  ['Extension page kholo', 'Neeche wala button official Chrome Web Store kholega.'],
  ['"Add to Chrome" dabao', 'Phir "Add extension" se confirm karo.'],
  ['Yahan wapas aao', 'Jarvis isi page par aapka intezaar karega.'],
];

/** On a hosted site: the PC agent does the work on the user's computer. */
const HOSTED_STEPS = [
  ['Playwright Extension install karo', 'Chrome Web Store se. Isse Jarvis aapke Chrome tabs chalata hai.'],
  ['Jarvis PC Agent chalao', 'File download karke open karo aur uski window khuli rakho. Isme Node.js chahiye.'],
  ['"Connect karo" dabao', 'Chrome is computer ke apps se connect karne ki permission maange to Allow karo.'],
];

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
export default function ExtensionPrompt() {
  const [state, setState] = useState<ExtensionState | null>(null);
  const [open, setOpen] = useState(false);
  const [storeOpened, setStoreOpened] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectFailed, setConnectFailed] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [outdated, setOutdated] = useState(false);
  const [wrongBrowser, setWrongBrowser] = useState(false);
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
        const answer = ((await response.json()) as { state: ExtensionState }).state;
        const connected = answer === 'unknown' && (await isAgentConnected());
        if (stopped) return;
        setState(connected ? 'installed' : answer);
        setOutdated(isAgentOutdated());
        if (first) {
          first = false;
          setWrongBrowser(!/Chrome\//.test(navigator.userAgent) || /Edg\/|OPR\//.test(navigator.userAgent));
          if (answer !== 'installed' && !connected && !remembers(LATER_KEY)) setOpen(true);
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
  }, []);

  const installed = state === 'installed';
  // Chrome finishes writing the extension a moment after the user is back
  const waiting = open && storeOpened && state === 'missing';
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => window.dispatchEvent(new Event('focus')), 3_000);
    return () => clearInterval(timer);
  }, [waiting]);

  useEffect(() => {
    if (!open || dialogRef.current?.open) return;
    dialogRef.current?.showModal();
    installRef.current?.focus();
  }, [open]);

  if (state === null || (installed && !open)) return null;

  const hosted = state === 'unknown';
  const download = () => {
    setDownloadFailed(false);
    downloadAgent().catch((error) => {
      console.error('[device] Agent download failed:', error);
      setDownloadFailed(true);
    });
  };
  const connect = async () => {
    setConnecting(true);
    setConnectFailed(false);
    const connected = await connectAgent();
    setConnecting(false);
    setOutdated(isAgentOutdated());
    if (connected) setState('installed');
    else setConnectFailed(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={hosted ? 'Computer connect karo' : 'Browser extension install karo'}
        title={hosted ? 'Computer connect karo' : 'Browser extension install karo'}
        className="hud-icon-button relative"
      >
        <Puzzle size={18} />
        <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400" />
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          onClose={() => {
            remember(LATER_KEY);
            setOpen(false);
          }}
          aria-labelledby="extension-title"
          className="hud-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(480px,calc(100vw-2rem))] max-w-none overflow-hidden bg-transparent text-cyan-50"
        >
          <div className="hud-frame flex max-h-[inherit] flex-col overflow-y-auto p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <p className="hud-callout">{installed ? 'Ready' : 'Setup zaroori hai'}</p>
              <form method="dialog">
                <button aria-label="Close" className="hud-icon-button -mr-1 -mt-1">
                  <X size={18} />
                </button>
              </form>
            </div>

            <div className="mt-3 flex items-center gap-4" aria-live="polite">
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center border ${installed ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-300' : 'border-cyan-400/40 bg-cyan-400/10 text-cyan-300'}`}>
                {installed ? <Check size={24} /> : <Puzzle size={24} />}
              </span>
              <h2 id="extension-title" className="font-[family-name:var(--font-display)] text-xl font-bold leading-snug">
                {installed ? 'Jarvis connected hai' : hosted ? 'Apna computer connect karo' : 'Browser extension install karo'}
              </h2>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-cyan-100/80">
              {installed
                ? 'Pehli baar browser command dene par Chrome "Allow" puchega. Use allow kar dena.'
                : hosted
                  ? 'Websites aur gaane iske bina bhi khulte hain, bas is site ke liye pop-ups allow kar do. Click, typing, apps, files aur volume ke liye ye ek baar ka setup chahiye.'
                  : 'Tabs kholne, gaane chalane aur websites par kaam karne ke liye Jarvis ko Playwright Extension chahiye. Ye Microsoft ka free extension hai.'}
            </p>

            {!installed && (
              <>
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
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-cyan-400/40 font-mono text-xs text-cyan-300">{index + 1}</span>
                      <div>
                        <p className="text-sm font-semibold">{title}</p>
                        <p className="text-sm text-cyan-100/70">{text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                {hosted && (
                  <p className="mt-4 text-xs leading-relaxed text-cyan-100/70">
                    Agent sirf Windows par chalta hai aur sirf is site ki baat maanta hai. Delete ya command jaise kaam se pehle Jarvis aapse puchega. Band karne ke liye uski window band kar do.
                  </p>
                )}
              </>
            )}

            <div className="mt-6 flex flex-col gap-2">
              {installed ? (
                <form method="dialog">
                  <button className="min-h-11 w-full bg-cyan-400 px-4 text-sm font-bold text-[#02141b] transition hover:bg-cyan-300">Shuru karo</button>
                </form>
              ) : (
                <>
                  <a
                    ref={installRef}
                    href={EXTENSION_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setStoreOpened(true)}
                    className="flex min-h-11 items-center justify-center gap-2 bg-cyan-400 px-4 text-sm font-bold text-[#02141b] transition hover:bg-cyan-300"
                  >
                    Extension install karo <ExternalLink size={15} />
                  </a>
                  {hosted && (
                    <>
                      <button
                        type="button"
                        onClick={download}
                        className="flex min-h-11 items-center justify-center gap-2 border border-cyan-400/40 px-4 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/10"
                      >
                        PC Agent download karo <Download size={15} />
                      </button>
                      {downloadFailed && (
                        <p role="alert" className="border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                          Download nahi ho paya. Page reload karke dobara try karo.
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => void connect()}
                        disabled={connecting}
                        className="min-h-11 border border-cyan-400/40 px-4 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/10 disabled:opacity-60"
                      >
                        {connecting ? 'Connect ho raha hai...' : 'Connect karo'}
                      </button>
                      {connectFailed && !outdated && (
                        <p role="alert" className="border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                          Agent nahi mila. Dekho ki uski window khuli hai aur wo isi site se download hua hai, aur Chrome ki site settings mein local network ya apps ki permission Allow hai.
                        </p>
                      )}
                    </>
                  )}
                  {waiting && (
                    <p role="status" className="py-1 text-center text-sm text-cyan-200">
                      Install hone ka intezaar hai...
                    </p>
                  )}
                  <form method="dialog">
                    <button className="min-h-10 w-full px-4 text-sm text-cyan-100/70 transition hover:text-cyan-50">Baad mein</button>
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
