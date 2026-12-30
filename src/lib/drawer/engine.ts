/**
 * Finds hands in a picture with MediaPipe. Runs in the browser: no picture leaves the computer for it.
 * The library itself sends usage and speed figures (no pictures, no hand positions) to Google; see its README.
 */
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { Vec } from './gestures.ts';

/** The folder has the version of the library in its name, so browsers may keep the files (next.config.ts). */
const FILES = `/hand-tracking/${process.env.NEXT_PUBLIC_HAND_TRACKING}`;
/** Only when the file is missing on the site (scripts/prepare-hand-tracking.mjs) */
const FALLBACK_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

type Delegate = 'GPU' | 'CPU';
export type HandEngine = {
  find: (picture: ImageBitmap | HTMLVideoElement) => Vec[][];
  /** The computer has a graphics card that works */
  graphics: boolean;
};

/** Slower than this with the graphics card means it is only imitated by the processor. */
const SLOW_MS = 90;
const WARM_UP_PICTURES = 1;
const MEASURED_PICTURES = 2;

async function create(delegate: Delegate): Promise<HandLandmarker> {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
  const files = await FilesetResolver.forVisionTasks(FILES);
  let problem: unknown;
  for (const modelAssetPath of [`${FILES}/hand_landmarker.task`, FALLBACK_MODEL]) {
    try {
      return await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    } catch (error) {
      console.warn(`[drawer] Hand tracking (${delegate}) could not start:`, error);
      problem = error;
    }
  }
  throw problem;
}

/** Without one the browser imitates it with the processor, which is far slower than the CPU version of the model. */
function hasGraphicsCard(): boolean {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(gl) && !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

export async function createEngine(): Promise<HandEngine> {
  const graphics = hasGraphicsCard();
  let delegate: Delegate = graphics ? 'GPU' : 'CPU';
  let current = await create(delegate).catch(() => {
    delegate = 'CPU';
    return create('CPU');
  });
  let lastTime = 0;
  let pictures = 0;
  let spent = 0;

  return {
    graphics,
    find(picture) {
      // MediaPipe needs growing times, also after the drawer was closed and opened again
      const start = performance.now();
      lastTime = Math.max(lastTime + 1, start);
      const { landmarks } = current.detectForVideo(picture, lastTime);

      pictures += 1;
      if (delegate === 'GPU' && pictures > WARM_UP_PICTURES) spent += performance.now() - start;
      if (delegate === 'GPU' && pictures === WARM_UP_PICTURES + MEASURED_PICTURES && spent / MEASURED_PICTURES > SLOW_MS) {
        delegate = 'CPU';
        // The slow one keeps working until the other is ready
        void create('CPU').then(
          (faster) => {
            current.close();
            current = faster;
            lastTime = 0;
          },
          () => {}
        );
      }
      return landmarks;
    },
  };
}
