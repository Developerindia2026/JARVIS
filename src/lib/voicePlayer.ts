/**
 * Plays sentences one after another in Jarvis's voice (/api/tts).
 * The next sentence is prepared while the current one plays. If the voice is
 * not available, the browser's built-in voice speaks instead.
 */
type Callbacks = { onStart?: () => void; onEnd?: () => void };
type Entry = Callbacks & { text: string; audio?: Promise<AudioBuffer | null> };

export class VoicePlayer {
  private context: AudioContext | null = null;
  private queue: Entry[] = [];
  private playing = false;
  private stopCurrent: (() => void) | null = null;
  private retryAt = 0;
  private prepared = new Map<string, Promise<AudioBuffer | null>>();

  /** Loads the voice on the server, so the first sentence does not wait for it. */
  warmUp(): void {
    void fetch('/api/tts', { method: 'POST', body: '{}' }).catch(() => {});
  }

  /** Loads sentences in advance, so that say() starts at once. Replaces what was prepared before. */
  prefetch(sentences: string[]): void {
    this.prepared = new Map(sentences.map((text) => [text, this.prepared.get(text) ?? this.load(text)]));
  }

  /** Call from a click: the browser allows sound only after one. */
  prepare(): void {
    this.context ??= new AudioContext();
    void this.context.resume();
  }

  /** Two short notes: Jarvis woke up and is listening. Silent while the browser blocks sound. */
  chime(): void {
    const context = this.context;
    if (context?.state !== 'running') return;
    [660, 990].forEach((frequency, index) => {
      const at = context.currentTime + index * 0.09;
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.12, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
      tone.connect(volume).connect(context.destination);
      tone.start(at);
      tone.stop(at + 0.13);
    });
  }

  /** onEnd is always called exactly once, also after cancel() or an error. */
  say(text: string, callbacks: Callbacks): void {
    const audio = this.prepared.get(text);
    this.prepared.delete(text);
    this.queue.push({ text, audio, ...callbacks });
    if (this.playing) this.prepareNext();
    else void this.run();
  }

  /**
   * Only one sentence ahead: the browser allows six connections per server, and
   * a long announcement would block every other request of the page.
   */
  private prepareNext(): void {
    const next = this.queue[0];
    if (next) next.audio ??= this.load(next.text);
  }

  cancel(): void {
    const dropped = this.queue.splice(0);
    this.stopCurrent?.();
    dropped.forEach((entry) => entry.onEnd?.());
  }

  private async load(text: string): Promise<AudioBuffer | null> {
    if (Date.now() < this.retryAt) return null;
    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(25_000),
      });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      this.context ??= new AudioContext();
      return await this.context.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn('Jarvis voice unavailable, using the browser voice:', error);
      this.retryAt = Date.now() + 60_000;
      return null;
    }
  }

  private async run(): Promise<void> {
    this.playing = true;
    for (let entry = this.queue.shift(); entry; entry = this.queue.shift()) {
      let cancelled = false;
      this.stopCurrent = () => (cancelled = true);
      entry.audio ??= this.load(entry.text);
      this.prepareNext();
      const audio = await entry.audio;
      if (!cancelled) {
        entry.onStart?.();
        await (audio && (await this.unlocked()) ? this.playAudio(audio) : this.playBrowserVoice(entry.text));
      }
      this.stopCurrent = null;
      entry.onEnd?.();
    }
    this.playing = false;
  }

  /** resume() can wait forever when the browser blocks sound. */
  private async unlocked(): Promise<boolean> {
    const context = this.context!;
    if (context.state !== 'running') {
      await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 1_500))]);
    }
    return context.state === 'running';
  }

  private playAudio(audio: AudioBuffer): Promise<void> {
    return new Promise((resolve) => {
      const source = this.context!.createBufferSource();
      source.buffer = audio;
      source.connect(this.context!.destination);
      source.onended = () => resolve();
      this.stopCurrent = () => source.stop();
      source.start();
    });
  }

  private playBrowserVoice(text: string): Promise<void> {
    return new Promise((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      const voices = window.speechSynthesis.getVoices();
      const voice = voices.find((item) => item.lang.toLowerCase().startsWith('hi')) ?? voices.find((item) => item.lang.toLowerCase() === 'en-in');
      const utterance = new SpeechSynthesisUtterance(text);
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? 'hi-IN';
      utterance.rate = 1.15;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      this.stopCurrent = () => {
        window.speechSynthesis.cancel();
        resolve();
      };
      window.speechSynthesis.speak(utterance);
    });
  }
}
