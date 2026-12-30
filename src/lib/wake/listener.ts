/**
 * Waits for a double clap or "Hey Jarvis" while voice mode is off.
 * Claps are found on this computer. For the words Chrome sends the sound to its speech service,
 * the same one that voice mode uses.
 */
import { createClapDetector } from './clap';
import { readWakePhrase } from './phrase';
import { speechRecognition, type SpeechRecognitionLike } from './recognition';

type Callbacks = {
  /** `command`: what was said right after "Hey Jarvis", or "" */
  onWake: (command: string) => void;
  /** The microphone is blocked, so nothing can wake Jarvis */
  onBlocked: () => void;
};

/** Reads the sound directly. An AudioContext would stay silent after a reload until the user clicks. */
type TrackProcessor = new (options: { track: MediaStreamTrack; maxBufferSize: number }) => { readable: ReadableStream<AudioData> };

/** Pieces of 10 ms. While the page is busy they wait here; a lost piece could be the clap. */
const SOUND_BUFFER = 200;
const RESTART_MS = 250;
const MAX_RETRY_MS = 60_000;
/** "Hey Jarvis" was heard: wait this long for the command after it. */
const COMMAND_WAIT_MS = 1_200;

export class WakeListener {
  private stopped = false;
  private stream: MediaStream | null = null;
  private recognition: SpeechRecognitionLike | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retryMs = RESTART_MS;

  constructor(private readonly callbacks: Callbacks) {}

  start(): void {
    void this.listenForClaps().catch((error) => {
      // "Hey Jarvis" may still work
      if (!this.stopped) console.warn('[wake] Claps are not heard:', error);
      if (error instanceof DOMException && error.name === 'NotAllowedError') this.blocked();
    });
    // Voice mode may have been stopped just now, and Chrome recognizes only one at a time
    this.timer = setTimeout(() => this.listenForWords(), RESTART_MS);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.recognition?.abort();
  }

  private blocked(): void {
    if (this.stopped) return;
    this.stop();
    this.callbacks.onBlocked();
  }

  /** Voice mode needs the speech service for itself, so it starts when this one has ended. */
  private wake(command: string): void {
    if (this.stopped) return;
    this.stop();
    let called = false;
    const go = () => {
      if (called) return;
      called = true;
      this.callbacks.onWake(command);
    };
    if (!this.recognition || !this.running) return go();
    this.recognition.onend = go;
    setTimeout(go, 400);
  }

  private async listenForClaps(): Promise<void> {
    const Processor = (window as Window & { MediaStreamTrackProcessor?: TrackProcessor }).MediaStreamTrackProcessor;
    if (!Processor) throw new Error('This browser has no MediaStreamTrackProcessor.');
    // Noise suppression would remove exactly the claps
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    });
    this.stream = stream;
    if (this.stopped) return stream.getTracks().forEach((track) => track.stop());

    const reader = new Processor({ track: stream.getAudioTracks()[0], maxBufferSize: SOUND_BUFFER }).readable.getReader();
    let hear: ReturnType<typeof createClapDetector> | null = null;
    while (!this.stopped) {
      const { done, value } = await reader.read();
      if (done) return;
      const samples = new Float32Array(value.numberOfFrames);
      value.copyTo(samples, { planeIndex: 0, format: 'f32-planar' });
      hear ??= createClapDetector(value.sampleRate);
      value.close();
      if (hear(samples)) this.wake('');
    }
  }

  private listenForWords(): void {
    const Recognition = speechRecognition();
    if (!Recognition || this.stopped) return;
    const recognition = new Recognition();
    this.recognition = recognition;
    recognition.lang = 'hi-IN';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      this.running = true;
    };
    recognition.onresult = (event) => {
      if (this.stopped) return;
      this.retryMs = RESTART_MS;
      let text = '';
      let final = true;
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        text += `${event.results[index][0]?.transcript ?? ''} `;
        final &&= event.results[index].isFinal;
      }
      const command = readWakePhrase(text);
      if (command === null) return;
      clearTimeout(this.timer);
      if (final) this.wake(command);
      else this.timer = setTimeout(() => this.wake(command), COMMAND_WAIT_MS);
    };
    recognition.onerror = ({ error }) => {
      if (error === 'not-allowed') this.blocked();
      // Offline or no speech service: try less and less often. Claps still work.
      else if (error !== 'no-speech' && error !== 'aborted') this.retryMs = Math.min(Math.max(this.retryMs, 2_500) * 2, MAX_RETRY_MS);
    };
    // Chrome ends every session after a while
    recognition.onend = () => {
      this.running = false;
      if (this.stopped) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.listenForWords(), this.retryMs);
    };
    try {
      recognition.start();
    } catch (error) {
      console.warn('[wake] Speech recognition did not start:', error);
      this.timer = setTimeout(() => this.listenForWords(), 2_500);
    }
  }
}
