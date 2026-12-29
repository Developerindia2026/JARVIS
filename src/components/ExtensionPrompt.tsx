'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Puzzle, X } from 'lucide-react';
import { EXTENSION_STORE_URL, type ExtensionState } from '@/lib/mcp/extension';

const CONFIRMED_KEY = 'jarvis-extension-confirmed';
const LATER_KEY = 'jarvis-extension-later';

const STEPS = [
  ['Extension page kholo', 'Neeche wala button official Chrome Web Store kholega.'],
  ['"Add to Chrome" dabao', 'Phir "Add extension" se confirm karo.'],
  ['Yahan wapas aao', 'Jarvis isi page par aapka intezaar karega.'],
];

/** Storage can be blocked by the browser; then the popup simply appears again. */
function remember(storage: 'localStorage' | 'sessionStorage', key: string) {
  try {
    window[storage].setItem(key, '1');
  } catch {}
}
function remembers(storage: 'localStorage' | 'sessionStorage', key: string): boolean {
  try {
    return window[storage].getItem(key) === '1';
  } catch {
    return false;
  }
}

/** Asks for the Playwright Extension when it is missing. Afterwards a header button stays until it is installed. */
export default function ExtensionPrompt() {
  const [state, setState] = useState<ExtensionState | null>(null);
  const [open, setOpen] = useState(false);
  const [storeOpened, setStoreOpened] = useState(false);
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
        if (stopped) return;
        const confirmed = answer === 'unknown' && remembers('localStorage', CONFIRMED_KEY);
        setState(confirmed ? 'installed' : answer);
        if (first) {
          first = false;
          setWrongBrowser(!/Chrome\//.test(navigator.userAgent) || /Edg\/|OPR\//.test(navigator.userAgent));
          if (answer !== 'installed' && !confirmed && !remembers('sessionStorage', LATER_KEY)) setOpen(true);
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

  const confirmInstalled = () => {
    remember('localStorage', CONFIRMED_KEY);
    setState('installed');
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Browser extension install karo"
        title="Browser extension install karo"
        className="hud-icon-button relative"
      >
        <Puzzle size={18} />
        <span aria-hidden className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400" />
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          onClose={() => {
            remember('sessionStorage', LATER_KEY);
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
                {installed ? 'Extension install ho gaya' : 'Browser extension install karo'}
              </h2>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-cyan-100/80">
              {installed
                ? 'Pehli baar browser command dene par Chrome "Allow" puchega. Use allow kar dena.'
                : 'Tabs kholne, gaane chalane aur websites par kaam karne ke liye Jarvis ko Playwright Extension chahiye. Ye Microsoft ka free extension hai.'}
            </p>

            {!installed && (
              <>
                {wrongBrowser && (
                  <p className="mt-4 border-l-2 border-amber-400 bg-amber-400/10 p-3 text-sm text-amber-100">
                    Jarvis sirf Google Chrome control karta hai. Ye page Chrome mein kholo.
                  </p>
                )}
                <ol className="mt-5 space-y-3">
                  {STEPS.map(([title, text], index) => (
                    <li key={title} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-cyan-400/40 font-mono text-xs text-cyan-300">{index + 1}</span>
                      <div>
                        <p className="text-sm font-semibold">{title}</p>
                        <p className="text-sm text-cyan-100/70">{text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                {state === 'unknown' && (
                  <p className="mt-4 text-xs leading-relaxed text-cyan-100/70">
                    Dhyan do: browser control tabhi chalta hai jab Jarvis aapke apne Windows PC par chal raha ho.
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
                  {state === 'unknown' && (
                    <button type="button" onClick={confirmInstalled} className="min-h-11 border border-cyan-400/40 px-4 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-400/10">
                      Maine install kar liya
                    </button>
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
