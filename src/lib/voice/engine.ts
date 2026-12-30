/**
 * Jarvis's voice: a Hindi male voice (Piper "Rohan") that runs on this computer.
 * Free, no account, works offline. The model is fetched by scripts/download-tts-model.mjs.
 */
import path from 'node:path';
import { toSpeakable } from './hinglish';

type Audio = { samples: Float32Array; sampleRate: number };
type Engine = { generateAsync: (request: { text: string; sid: number; speed: number; enableExternalBuffer: boolean }) => Promise<Audio> };

/** Above 1 = brighter and younger, below 1 = deeper. Does not change the pace. */
const PITCH = 1.05;
/** 1 = the natural pace of the voice. A little faster keeps the listener awake and is still clear. */
const PACE = 1.15;
/** Silence kept around a piece. The voice adds more, which sounds like hesitating between pieces. */
const LEAD_S = 0.03;
const TAIL_S = 0.12;
const SILENCE = 0.01;
const CACHE_SIZE = 80;

const shared = globalThis as typeof globalThis & {
  _jarvisVoice?: { engine: Promise<Engine> | null; queue: Promise<unknown>; cache: Map<string, Buffer> };
};
const state = (shared._jarvisVoice ??= { engine: null, queue: Promise.resolve(), cache: new Map() });

async function load(): Promise<Engine> {
  const voice = (process.env.JARVIS_TTS_VOICE || 'rohan').trim();
  const folder = path.join(/*turbopackIgnore: true*/ process.cwd(), 'models', 'tts', `vits-piper-hi_IN-${voice}-medium-int8`);
  const sherpa = await import('sherpa-onnx-node');
  return (sherpa.default ?? sherpa).OfflineTts.createAsync({
    model: {
      vits: {
        model: path.join(folder, `hi_IN-${voice}-medium.onnx`),
        tokens: path.join(folder, 'tokens.txt'),
        dataDir: path.join(folder, 'espeak-ng-data'),
        // Variation in melody and rhythm: less than this sounds flat and bored
        noiseScale: 0.667,
        noiseScaleW: 0.8,
        lengthScale: 1,
      },
      numThreads: 2,
      provider: 'cpu',
    },
    maxNumSentences: 1,
  });
}

export function loadVoice(): Promise<Engine> {
  state.engine ??= load().catch((error) => {
    state.engine = null;
    throw error;
  });
  return state.engine;
}

function toWav({ samples, sampleRate }: Audio): Buffer {
  const rate = Math.round(sampleRate * PITCH);
  const isSound = (value: number) => Math.abs(value) > SILENCE;
  const first = Math.max(0, samples.findIndex(isSound) - Math.round(rate * LEAD_S));
  const mixed = samples.subarray(first, samples.findLastIndex(isSound) + 1 + Math.round(rate * TAIL_S));
  const peak = mixed.reduce((max, value) => Math.max(max, Math.abs(value)), 0.01);

  const wav = Buffer.alloc(44 + mixed.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + mixed.length * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(mixed.length * 2, 40);
  mixed.forEach((value, i) => wav.writeInt16LE(Math.round((value / peak) * 0.89 * 32767), 44 + i * 2));
  return wav;
}

/** Text → WAV. Repeated sentences come from memory. */
export async function speakToWav(text: string): Promise<Buffer> {
  const spoken = toSpeakable(text);
  const cached = state.cache.get(spoken);
  if (cached) return cached;

  const engine = await loadVoice();
  // One at a time, in order: the first sentence of a reply must be ready first
  const job = state.queue.then(() =>
    engine.generateAsync({ text: spoken, sid: 0, speed: PACE / PITCH, enableExternalBuffer: false })
  );
  state.queue = job.catch(() => {});
  const wav = toWav(await job);

  state.cache.set(spoken, wav);
  if (state.cache.size > CACHE_SIZE) state.cache.delete(state.cache.keys().next().value!);
  return wav;
}
