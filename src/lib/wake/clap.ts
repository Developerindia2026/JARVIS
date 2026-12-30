/**
 * Hears a double clap in microphone sound. A clap starts suddenly, is bright and is over at once;
 * speech, music and a closing door miss at least one of these. No imports, so it is easy to test.
 */
const BLOCK_S = 0.005;
/** Quieter sounds are never a clap (1 = as loud as the microphone can record). */
const MIN_PEAK = 0.06;
const OVER_NOISE = 10;
/** A clap echoes in the room, but a voice lasts longer than this. */
const LONGEST_CLAP_S = 0.13;
/** After a clap the room still sounds for a while, but clearly quieter than the clap. */
const ECHO_S = 0.25;
const ECHO_LEVEL = 0.4;
const MIN_GAP_S = 0.12;
const MAX_GAP_S = 0.8;
/** Silence before the first and after the second clap, so typing and applause do not count. */
const QUIET_BEFORE_S = 0.3;
const QUIET_AFTER_S = 0.25;
/** In a steady rhythm the third clap comes after one more gap. */
const RHYTHM = 1.3;
/** Share of fast changes in the sound, at 48 kHz: a voice is below, a clap above. */
const MIN_BRIGHTNESS = 0.04;

type Sound = { start: number; peak: number; loudest: number; energy: number; change: number; quietBlocks: number };

export function createClapDetector(sampleRate: number) {
  const blockSize = Math.round(sampleRate * BLOCK_S);
  const toStandardRate = (sampleRate / 48_000) ** 2;

  let filled = 0;
  let peak = 0;
  let energy = 0;
  let change = 0;
  let last = 0;

  let time = 0;
  let noise = 0.003;
  let before = [0, 0];
  let sound: Sound | null = null;
  let quietSince = 0;
  let echo = { until: 0, peak: 0 };
  let first: { at: number; peak: number } | null = null;
  /** The second clap, while waiting for the silence after it */
  let second: { at: number; quietFor: number } | null = null;

  const forget = () => {
    first = null;
    second = null;
  };

  function endOfSound(ended: Sound): void {
    const brightness = (ended.change / Math.max(ended.energy, 1e-9)) * toStandardRate;
    const quietBefore = ended.start - quietSince;
    quietSince = time;
    echo = { until: time + ECHO_S, peak: ended.peak * ECHO_LEVEL };
    // A third sound: not a double clap
    if (second !== null || brightness < MIN_BRIGHTNESS) return forget();

    const gap = first ? ended.start - first.at : Infinity;
    const ratio = first ? ended.peak / first.peak : 0;
    if (gap >= MIN_GAP_S && gap <= MAX_GAP_S && ratio > 0.25 && ratio < 4) second = { at: ended.start, quietFor: Math.max(QUIET_AFTER_S, gap * RHYTHM) };
    else first = quietBefore >= QUIET_BEFORE_S ? { at: ended.start, peak: ended.peak } : null;
  }

  function block(): boolean {
    time += BLOCK_S;
    const loudness = Math.sqrt(energy / blockSize);

    if (sound) {
      sound.peak = Math.max(sound.peak, peak);
      sound.loudest = Math.max(sound.loudest, loudness);
      sound.energy += energy;
      sound.change += change;
      sound.quietBlocks = loudness < sound.loudest * 0.2 ? sound.quietBlocks + 1 : 0;
      if (sound.quietBlocks >= 2) {
        const ended = sound;
        sound = null;
        endOfSound(ended);
      } else if (time - sound.start > LONGEST_CLAP_S) {
        // Speech or music. It ends when it is quiet, and is no clap
        forget();
        quietSince = time;
        noise += (loudness - noise) * 0.02;
        if (loudness < Math.max(MIN_PEAK / 3, noise * 2)) sound = null;
      }
    } else if (peak > Math.max(MIN_PEAK, noise * OVER_NOISE)) {
      if (Math.max(...before) < peak * 0.35) {
        sound = { start: time, peak, loudest: loudness, energy, change, quietBlocks: 0 };
      } else if (time > echo.until || peak > echo.peak) {
        // Grew slowly
        forget();
        quietSince = time;
      }
    } else {
      noise = Math.max(0.001, noise + (loudness - noise) * 0.01);
    }
    before = [before[1], peak];

    if (second !== null && !sound && time - second.at >= second.quietFor) {
      forget();
      return true;
    }
    return false;
  }

  /** Takes the next samples. True when a double clap was just completed. */
  return function hear(samples: Float32Array): boolean {
    let clapped = false;
    for (const value of samples) {
      peak = Math.max(peak, Math.abs(value));
      energy += value * value;
      change += (value - last) ** 2;
      last = value;
      filled += 1;
      if (filled < blockSize) continue;
      if (block()) clapped = true;
      filled = peak = energy = change = 0;
    }
    return clapped;
  };
}
