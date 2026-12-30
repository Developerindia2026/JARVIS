/** Browser side: gets the picture that belongs to a message. */
import { agentScreen } from '@/lib/device/client';
import { camera, readFrame } from './camera';
import { mayPointAtSomething, readLook, type Look } from './intent';

export type LookProblem = 'camera-blocked' | 'camera-missing' | 'screen-unavailable';
export type Vision = {
  /** What the user clearly asked to look at */
  look?: Look;
  /** JPEG, base64 */
  image?: string;
  problem?: LookProblem;
};

const SCREEN_WIDTH = 1600;

/** Chrome asks which window to share. Only possible right after a click or key press. */
async function sharedScreen(): Promise<string | null> {
  if (!navigator.userActivation?.isActive) return null;
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    try {
      return await readFrame(stream.getVideoTracks()[0], SCREEN_WIDTH);
    } finally {
      stream.getTracks().forEach((track) => track.stop());
    }
  } catch {
    return null;
  }
}

export async function lookFor(message: string): Promise<Vision> {
  const look = readLook(message);
  if (look === 'screen') {
    // A server on this computer takes the picture itself
    if (/^(?:localhost|127\.0\.0\.1)$/.test(location.hostname)) return { look };
    const image = (await agentScreen()) ?? (await sharedScreen());
    return image ? { look, image } : { look, problem: 'screen-unavailable' };
  }
  if (look === 'camera') {
    const image = await camera.takePicture();
    return image ? { look, image } : { look, problem: camera.state() === 'blocked' ? 'camera-blocked' : 'camera-missing' };
  }
  if (camera.state() === 'on' && mayPointAtSomething(message)) return { image: (await camera.takePicture()) ?? undefined };
  return {};
}
