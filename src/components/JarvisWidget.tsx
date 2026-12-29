'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Small always-on-top window that shows what Jarvis is doing while another
 * tab or app is in front. Uses Chrome's Document Picture-in-Picture, which
 * may only be opened by a click, so it opens together with the microphone.
 */
type PictureInPicture = {
  window: Window | null;
  requestWindow: (options: { width: number; height: number }) => Promise<Window>;
};

export type WidgetPhase = 'off' | 'listening' | 'processing' | 'speaking';

type WidgetProps = {
  /** The floating window from useJarvisWidget(), or null while it is closed */
  target: Window | null;
  phase: WidgetPhase;
  /** What the user said, what Jarvis is doing, or what it is saying */
  text: string;
  error: string;
  /** The microphone is on */
  active: boolean;
  onToggle: () => void;
};

const LABEL: Record<WidgetPhase, string> = {
  off: 'Taiyaar hoon',
  listening: 'Sun raha hoon',
  processing: 'Kaam kar raha hoon',
  speaking: 'Bol raha hoon',
};

// The window is a separate document, so the app's stylesheet does not reach it.
const STYLES = `
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; overflow: hidden; background: #02090d; color: #ecfeff; font: 13px/1.4 system-ui, "Segoe UI", sans-serif; }
  .w { --c: #64748b; display: flex; align-items: center; gap: 12px; height: 100vh; padding: 10px 12px; }
  .listening { --c: #22d3ee; } .processing { --c: #fb923c; } .speaking { --c: #a5f3fc; }
  .orb { position: relative; flex: none; width: 48px; height: 48px; border-radius: 50%; display: flex; align-items: center; justify-content: center; gap: 3px; border: 2px solid var(--c); background: #06222c; }
  .orb b { color: var(--c); font-size: 20px; }
  .orb i { width: 4px; height: 8px; border-radius: 2px; background: var(--c); }
  .listening .orb::after { content: ""; position: absolute; inset: -2px; border-radius: 50%; border: 2px solid var(--c); animation: ring 1.6s ease-out infinite; }
  .processing .orb { border-color: #fb923c33; border-top-color: var(--c); animation: spin .9s linear infinite; }
  .processing .orb b { animation: spin .9s linear infinite reverse; }
  .speaking .orb i { animation: bar .8s ease-in-out infinite alternate; }
  .speaking .orb i:nth-child(2) { animation-delay: -.5s; } .speaking .orb i:nth-child(3) { animation-delay: -.25s; }
  .t { flex: 1; min-width: 0; }
  .t strong { display: block; color: var(--c); font-size: 14px; }
  .t span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; color: #cffafe; }
  .t .e { color: #fca5a5; }
  button { flex: none; width: 34px; height: 34px; border: 0; border-radius: 50%; color: #fff; background: #0e7490; cursor: pointer; font-size: 14px; }
  button.on { background: #dc2626; }
  button:focus-visible { outline: 2px solid #fff; }
  @keyframes ring { to { transform: scale(1.35); opacity: 0; } }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes bar { to { height: 24px; } }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
`;

export default function JarvisWidget({ target, phase, text, error, active, onToggle }: WidgetProps) {
  if (!target) return null;
  const isOn = active;
  return createPortal(
    <>
      <style>{STYLES}</style>
      <div className={`w ${phase}`}>
        <div className="orb" aria-hidden="true">
          {phase === 'speaking' ? (
            <>
              <i />
              <i />
              <i />
            </>
          ) : (
            <b>J</b>
          )}
        </div>
        <div className="t" role="status">
          <strong>{LABEL[phase]}</strong>
          <span className={error ? 'e' : ''}>{error || text}</span>
        </div>
        <button
          type="button"
          className={isOn ? 'on' : ''}
          onClick={onToggle}
          aria-label={isOn ? 'Stop Jarvis' : 'Start Jarvis'}
          title={isOn ? 'Band karo' : 'Mic chalu karo'}
        >
          {isOn ? '■' : '🎙️'}
        </button>
      </div>
    </>,
    target.document.body
  );
}

/** `open` must be called directly from a click handler. */
export function useJarvisWidget() {
  const [target, setTarget] = useState<Window | null>(null);

  const open = useCallback(async () => {
    const api = (window as Window & { documentPictureInPicture?: PictureInPicture })
      .documentPictureInPicture;
    if (!api || api.window) return;
    try {
      const opened = await api.requestWindow({ width: 340, height: 100 });
      opened.document.title = 'Jarvis';
      opened.addEventListener('pagehide', () => setTarget(null), { once: true });
      setTarget(opened);
    } catch (error) {
      // Voice also works without the window
      console.warn('Jarvis widget could not open:', error);
    }
  }, []);

  const close = useCallback(() => target?.close(), [target]);

  // Do not leave an empty window behind
  useEffect(() => () => target?.close(), [target]);

  return { target, open, close };
}
