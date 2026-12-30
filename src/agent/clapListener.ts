/**
 * Runs in a hidden window of the Windows app: hears a double clap while no Jarvis page is open, and plays the
 * greeting. The sound is only looked at here; it is not stored or sent anywhere.
 */
import { createClapDetector } from '@/lib/wake/clap';

type Bridge = { clapped: () => void; onPlay: (play: (file: string) => void) => void };
type TrackProcessor = new (options: { track: MediaStreamTrack; maxBufferSize: number }) => { readable: ReadableStream<AudioData> };
const { jarvis, MediaStreamTrackProcessor: Processor } = window as unknown as { jarvis: Bridge; MediaStreamTrackProcessor: TrackProcessor };

const RETRY_MS = 15_000;

async function listen(): Promise<void> {
  // Noise suppression would remove exactly the claps
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
  });
  const reader = new Processor({ track: stream.getAudioTracks()[0], maxBufferSize: 200 }).readable.getReader();
  let hear: ReturnType<typeof createClapDetector> | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const samples = new Float32Array(value.numberOfFrames);
    value.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
    hear ??= createClapDetector(value.sampleRate);
    value.close();
    if (hear(samples)) jarvis.clapped();
  }
}

async function keepListening(): Promise<void> {
  for (;;) {
    // No microphone, or it was unplugged: try again later
    await listen().catch((error) => console.warn('Claps are not heard:', String(error)));
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}

jarvis.onPlay((file) => void new Audio(file).play().catch((error) => console.warn('No greeting:', String(error))));
void keepListening();
