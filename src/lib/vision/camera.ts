/**
 * The camera of the user. It is on while voice mode is on, and the page always shows its picture.
 * Nothing is recorded: one still picture is sent with a question about it, or for a check-in (lib/checkin.ts).
 */
export type CameraState = 'off' | 'starting' | 'on' | 'blocked' | 'missing';

const ASKED_KEY = 'jarvis-camera-asked';
const OFF_KEY = 'jarvis-camera-off';
const MAX_WIDTH = 1024;
/** A camera that was just turned on is too dark for a moment. */
const EXPOSURE_MS = 800;

let state: CameraState = 'off';
let stream: MediaStream | null = null;
let starting: Promise<CameraState> | null = null;
let startedAt = 0;
/** Voice mode wants the camera on; otherwise it is turned off after one picture. */
let wanted = false;
const listeners = new Set<() => void>();

function setState(next: CameraState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

const flag = {
  has(key: string): boolean {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  },
  set(key: string, on: boolean): void {
    try {
      if (on) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
    } catch {}
  },
};

async function permission(): Promise<PermissionState> {
  try {
    return (await navigator.permissions.query({ name: 'camera' as PermissionName })).state;
  } catch {
    return 'prompt';
  }
}

/** Opens the camera. Chrome asks the user first, unless they answered before. */
function open(): Promise<CameraState> {
  if (state === 'on') return Promise.resolve(state);
  starting ??= (async () => {
    setState('starting');
    flag.set(ASKED_KEY, true);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      startedAt = Date.now();
      // Unplugged, or permission taken back
      stream.getVideoTracks()[0].addEventListener('ended', close);
      setState('on');
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      console.warn('[camera] Not available:', error);
      setState(name === 'NotAllowedError' ? 'blocked' : 'missing');
    }
    starting = null;
    return state;
  })();
  return starting;
}

function close(): void {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  setState('off');
}

export const camera = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  state: () => state,
  stream: () => stream,

  /** Voice mode started: turn the camera on, but ask for permission by itself only the first time. */
  async begin(): Promise<void> {
    wanted = true;
    if (flag.has(OFF_KEY)) return;
    const allowed = await permission();
    if (allowed === 'granted' || (allowed === 'prompt' && !flag.has(ASKED_KEY))) await open();
    if (!wanted) close();
  },
  end(): void {
    wanted = false;
    if (state !== 'starting') close();
  },

  /** The first connection: ask now, so that no question interrupts the user later. */
  async askOnce(): Promise<void> {
    if (flag.has(ASKED_KEY) || flag.has(OFF_KEY) || (await permission()) !== 'prompt') return;
    await open();
    if (!wanted) close();
  },

  /** The button of the user. Off stays off, also in the next voice session. */
  async toggle(): Promise<void> {
    if (state === 'on') {
      wanted = false;
      flag.set(OFF_KEY, true);
      return close();
    }
    wanted = true;
    flag.set(OFF_KEY, false);
    await open();
  },

  /** One picture (JPEG, base64). Turns the camera on for it when needed. */
  async takePicture(): Promise<string | null> {
    if ((await open()) !== 'on' || !stream) return null;
    try {
      const wait = startedAt + EXPOSURE_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      return await readFrame(stream.getVideoTracks()[0]);
    } catch (error) {
      console.warn('[camera] No picture:', error);
      return null;
    } finally {
      if (!wanted) close();
    }
  },
};

type FrameGrabber = new (track: MediaStreamTrack) => { grabFrame: () => Promise<ImageBitmap> };

/** Also works while another tab is in front, where a <video> element stands still. */
export async function readFrame(track: MediaStreamTrack, maxWidth = MAX_WIDTH): Promise<string> {
  const Grabber = (window as unknown as { ImageCapture: FrameGrabber }).ImageCapture;
  const frame = await new Grabber(track).grabFrame();
  const scale = Math.min(1, maxWidth / frame.width);
  const canvas = new OffscreenCanvas(Math.round(frame.width * scale), Math.round(frame.height * scale));
  canvas.getContext('2d')!.drawImage(frame, 0, 0, canvas.width, canvas.height);
  frame.close();
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32_768) binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(binary);
}
