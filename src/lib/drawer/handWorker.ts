/** Hand tracking in a thread of its own, so that a slow computer still draws and reacts smoothly. */
import { createEngine } from './engine';

const thread = self as unknown as { onmessage: (event: MessageEvent<ImageBitmap>) => void; postMessage: (message: object) => void };

const engine = createEngine();
engine.then(
  ({ graphics }) => thread.postMessage({ type: 'ready', graphics }),
  (error) => thread.postMessage({ type: 'failed', error: String(error) })
);

thread.onmessage = async ({ data: picture }) => {
  try {
    thread.postMessage({ type: 'hands', hands: (await engine).find(picture) });
  } catch (error) {
    thread.postMessage({ type: 'error', error: String(error) });
  } finally {
    picture.close();
  }
};
