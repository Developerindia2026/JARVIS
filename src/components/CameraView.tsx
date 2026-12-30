'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Video, VideoOff, X } from 'lucide-react';
import { camera } from '@/lib/vision/camera';

const useCameraState = () => useSyncExternalStore(camera.subscribe, camera.state, () => 'off' as const);

export function CameraButton() {
  const state = useCameraState();
  const on = state === 'on';
  const label = on
    ? 'Camera band karo'
    : state === 'blocked'
      ? 'Camera blocked hai: address bar ke icon se Allow karo'
      : 'Camera chalu karo';
  return (
    <button type="button" onClick={() => void camera.toggle()} aria-pressed={on} aria-label={label} title={label} className="nav-item">
      {on ? <Video size={18} /> : <VideoOff size={18} />} <span className="nav-label">Camera</span>
    </button>
  );
}

/** What Jarvis can see. Always visible while the camera is on. */
export function CameraPreview() {
  const state = useCameraState();
  const videoRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = state === 'on' ? camera.stream() : null;
  }, [state]);

  if (state !== 'on') return null;
  return (
    <div className="absolute right-3 top-3 z-20 w-32 border border-white/20 bg-[#0a0b0c] sm:w-44">
      <video ref={videoRef} autoPlay muted playsInline aria-label="Aapka camera" className="block aspect-video w-full -scale-x-100 object-cover" />
      <button
        type="button"
        onClick={() => void camera.toggle()}
        aria-label="Camera band karo"
        className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center bg-black/60 text-white hover:bg-black"
      >
        <X size={14} />
      </button>
    </div>
  );
}
