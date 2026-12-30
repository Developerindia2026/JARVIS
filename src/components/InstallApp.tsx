'use client';

import { useState } from 'react';
import { MonitorDown } from 'lucide-react';

/** Downloads the Windows app. */
export default function InstallApp({ className, label, menuLabel }: { className: string; label?: string; /** Shown in the menu, only on large screens */ menuLabel?: string }) {
  const [state, setState] = useState<'idle' | 'checking' | 'started' | 'failed'>('idle');

  const install = async () => {
    setState('checking');
    const answer = await fetch('/api/desktop', { method: 'HEAD' }).catch(() => null);
    if (!answer?.ok) return setState('failed');
    const link = document.createElement('a');
    link.href = '/api/desktop';
    link.download = 'Jarvis-Setup.exe';
    link.click();
    setState('started');
  };

  const message = {
    idle: '',
    checking: '',
    started: 'Download shuru ho gaya. Jarvis-Setup.exe kholo; Jarvis khud install hokar chalu ho jayega.',
    failed: 'App abhi download ke liye available nahi hai. Thodi der baad try karo.',
  }[state];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void install()}
        disabled={state === 'checking'}
        aria-label="Jarvis ko PC par install karo"
        title="Jarvis ko PC par install karo"
        className={className}
      >
        <MonitorDown size={18} />
        {label}
        {menuLabel && <span className="nav-label">{menuLabel}</span>}
      </button>
      {message && (
        <p
          role={state === 'failed' ? 'alert' : 'status'}
          className={label ? 'mt-2 text-sm text-stone-200/80' : 'hud-frame absolute right-0 z-50 mt-2 w-64 p-3 text-sm lg:left-0 lg:right-auto'}
        >
          {message}
        </p>
      )}
    </div>
  );
}
