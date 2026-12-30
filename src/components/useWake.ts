import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { isAgentEnabled } from '@/lib/device/client';
import { WakeListener } from '@/lib/wake/listener';

const ENABLED_KEY = 'jarvis-wake';

function remember(on: boolean) {
  try {
    localStorage.setItem(ENABLED_KEY, on ? '1' : '0');
  } catch {}
}

/** After a reload it continues only if that does not open Chrome's microphone question. */
async function wasEnabled(): Promise<boolean> {
  try {
    const choice = localStorage.getItem(ENABLED_KEY);
    // With the Windows app it is on until the user turns it off
    if (choice === null ? !isAgentEnabled() : choice !== '1') return false;
    return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'granted';
  } catch {
    return false;
  }
}

/**
 * Double clap or "Hey Jarvis" starts voice mode. The user turns it on once.
 * `paused`: voice mode is on or Jarvis is speaking, so nothing has to wake it.
 */
export function useWake({ paused, onWake, onBlocked }: { paused: boolean; onWake: (command: string) => void; onBlocked: () => void }) {
  const [enabled, setEnabled] = useState(false);
  // With several Jarvis tabs open only one may answer
  const [isMyTurn, setIsMyTurn] = useState(false);

  useEffect(() => {
    let left = false;
    void wasEnabled().then((on) => {
      if (on && !left) setEnabled(true);
    });
    return () => {
      left = true;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const waiting = new AbortController();
    let release = () => {};
    navigator.locks
      .request('jarvis-wake', { signal: waiting.signal }, () => {
        if (waiting.signal.aborted) return;
        setIsMyTurn(true);
        return new Promise<void>((resolve) => (release = resolve));
      })
      .catch(() => {});
    return () => {
      waiting.abort();
      release();
      setIsMyTurn(false);
    };
  }, [enabled]);

  const woken = useEffectEvent(onWake);
  const blocked = useEffectEvent(() => {
    remember(false);
    setEnabled(false);
    onBlocked();
  });

  const listening = enabled && isMyTurn && !paused;
  useEffect(() => {
    if (!listening) return;
    const listener = new WakeListener({ onWake: (command) => woken(command), onBlocked: () => blocked() });
    listener.start();
    return () => listener.stop();
  }, [listening]);

  const toggle = useCallback(() => {
    remember(!enabled);
    setEnabled(!enabled);
  }, [enabled]);

  return { enabled, listening, toggle };
}
