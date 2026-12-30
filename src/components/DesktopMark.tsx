'use client';

import { useEffect } from 'react';
import { enableAgent } from '@/lib/device/client';
import { markWoken } from '@/lib/device/woken';

/** The Windows app opens the site with "#desktop": its PC agent already runs, so connect without a click. */
export default function DesktopMark() {
  useEffect(() => {
    if (location.hash === '#desktop-wake') markWoken();
    else if (location.hash !== '#desktop') return;
    enableAgent();
    history.replaceState(null, '', location.pathname + location.search);
  }, []);
  return null;
}
