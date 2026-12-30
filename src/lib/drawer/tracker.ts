/** Hand tracking for the camera drawer: in a worker, or on the page where a worker cannot do it. */
import type { Vec } from './gestures.ts';

/** `find` takes one picture at a time: wait for the answer before the next one. */
export type HandTracker = { find: (video: HTMLVideoElement) => Promise<Vec[][]>; graphics: boolean };
type Answer = { type: 'ready'; graphics: boolean } | { type: 'hands'; hands: Vec[][] } | { type: 'failed' | 'error'; error: string };

/** More does not help the model, which looks at about 200 pixels */
const PICTURE_WIDTH = 640;
/** Unloaded this long after the drawer was closed: the model needs much memory */
const KEEP_MS = 60_000;

function inWorker(): Promise<{ tracker: HandTracker; stop: () => void }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./handWorker.ts', import.meta.url));
    let waiting: { resolve: (hands: Vec[][]) => void; reject: (error: Error) => void } | null = null;
    const stop = () => {
      worker.terminate();
      waiting?.reject(new Error('Hand tracking was stopped.'));
      waiting = null;
    };
    const fail = (error: Error) => {
      stop();
      reject(error);
    };
    worker.onerror = (event) => fail(new Error(event.message || 'The hand tracking worker could not start.'));
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      if (data.type === 'failed') return fail(new Error(data.error));
      if (data.type === 'ready') return resolve({ tracker: { find, graphics: data.graphics }, stop });
      const asked = waiting;
      waiting = null;
      if (data.type === 'hands') asked?.resolve(data.hands);
      else asked?.reject(new Error(data.error));
    };
    const find = async (video: HTMLVideoElement) => {
      const small = video.videoWidth > PICTURE_WIDTH ? { resizeWidth: PICTURE_WIDTH } : undefined;
      const picture = await createImageBitmap(video, small);
      return new Promise<Vec[][]>((done, failed) => {
        waiting = { resolve: done, reject: failed };
        worker.postMessage(picture, [picture]);
      });
    };
  });
}

let loaded: ReturnType<typeof inWorker> | null = null;
let unload: ReturnType<typeof setTimeout> | undefined;

/** Kept for a while after releaseTracker(), so that opening the drawer again is quick. */
export function loadTracker(): Promise<HandTracker> {
  clearTimeout(unload);
  loaded ??= inWorker()
    .catch(async (error) => {
      console.warn('[drawer] No worker, hands are followed on the page:', error);
      const { createEngine } = await import('./engine');
      const engine = await createEngine();
      return { tracker: { find: async (video: HTMLVideoElement) => engine.find(video), graphics: engine.graphics }, stop: () => {} };
    })
    .catch((error) => {
      loaded = null;
      throw error;
    });
  return loaded.then(({ tracker }) => tracker);
}

export function releaseTracker(): void {
  clearTimeout(unload);
  unload = setTimeout(() => {
    void loaded?.then(({ stop }) => stop(), () => {});
    loaded = null;
  }, KEEP_MS);
}
