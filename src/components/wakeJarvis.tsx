'use client';

import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Ear, EarOff, Mic, PictureInPicture2, Square } from 'lucide-react';
import { QUIET_MS } from '@/lib/checkin';
import { takeWoken } from '@/lib/device/woken';
import { pickGreeting } from '@/lib/greeting';
import { createSentenceSplitter } from '@/lib/speech';
import { VoicePlayer } from '@/lib/voicePlayer';
import { speechRecognition, type SpeechRecognitionLike } from '@/lib/wake/recognition';
import JarvisWidget, { useJarvisWidget, type WidgetPhase } from './JarvisWidget';
import { useWake } from './useWake';

export type VoiceHandle = {
  /** Speaks a reminder, also while the microphone is off. False: the browser blocks sound. */
  announce: (text: string) => boolean;
  /** Opens the floating widget. Call it directly from a click or key press. */
  showWidget: () => void;
};

type VoiceProps = {
  ref?: Ref<VoiceHandle>;
  /** True while any request runs, also a typed one */
  busy: boolean;
  /** Current step, e.g. "File padh raha hoon" */
  taskStatus: string;
  /** The latest reply, for the widget while the microphone is off */
  lastReply: string;
  onPhaseChange: (phase: WidgetPhase) => void;
  /** Voice mode was turned on or off */
  onActiveChange: (active: boolean) => void;
  /** The user has been quiet; `count` check-ins were not answered. Resolves to what Jarvis says, or null. */
  onQuiet: (count: number, signal: AbortSignal) => Promise<string | null>;
  /** Jarvis said this without being asked */
  onCheckin: (text: string) => void;
  /** Calls onText with each piece of the reply; resolves when the reply is complete. */
  onSendMessage: (text: string, onText: (text: string) => void) => Promise<string | null>;
};

const RESTART_DELAY_MS = 250;
// Chrome has already waited for a pause before it marks a sentence as final
const TRANSCRIPT_PAUSE_MS = 500;

/** The pieces in which a finished text is spoken */
function toSentences(text: string): string[] {
  const splitter = createSentenceSplitter();
  return [...splitter.push(text), ...splitter.flush()];
}

const GREETING_AGE_MS = 30 * 60_000;
const GREETINGS_KEY = 'jarvis-greetings';
/** The last greetings, so that the next one is different, also after a reload. */
function recentGreetings(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(GREETINGS_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((text) => typeof text === 'string') : [];
  } catch {
    return [];
  }
}
function rememberGreeting(text: string): void {
  try {
    localStorage.setItem(GREETINGS_KEY, JSON.stringify([...recentGreetings(), text].slice(-3)));
  } catch {}
}

export default function JarvisVoice({ ref, busy, taskStatus, lastReply, onPhaseChange, onActiveChange, onQuiet, onCheckin, onSendMessage }: VoiceProps) {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeRef = useRef(false);
  const processingRef = useRef(false);
  const speakingRef = useRef(false);
  // Reminders being spoken; the microphone must not hear them
  const announcingRef = useRef(0);
  const [player] = useState(() => new VoicePlayer());
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptBufferRef = useRef('');
  const sessionIdRef = useRef(0);
  const recognitionStartingRef = useRef(false);
  const recognitionRunningRef = useRef(false);

  const [isActive, setIsActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  // Shown in the floating widget
  const [isAnnouncing, setIsAnnouncing] = useState(false);
  const [heard, setHeard] = useState('');
  const [saying, setSaying] = useState('');
  const [needsClick, setNeedsClick] = useState(false);
  const [quietRound, setQuietRound] = useState(0);
  const widget = useJarvisWidget();

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearTranscriptTimer = useCallback(() => {
    if (transcriptTimerRef.current !== null) {
      clearTimeout(transcriptTimerRef.current);
      transcriptTimerRef.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    clearRestartTimer();
    const recognition = recognitionRef.current;
    if (!recognition) return;

    try {
      // abort() frees the microphone at once; the text was already received
      recognition.abort();
    } catch {
      // The recognition service may already be stopped.
      recognitionRunningRef.current = false;
      recognitionStartingRef.current = false;
    }
    setIsListening(false);
  }, [clearRestartTimer]);

  const startRecognition = useCallback(() => {
    if (
      !activeRef.current ||
      processingRef.current ||
      speakingRef.current ||
      announcingRef.current > 0 ||
      recognitionStartingRef.current ||
      recognitionRunningRef.current
    ) {
      return;
    }

    const recognition = recognitionRef.current;
    if (!recognition) return;

    clearRestartTimer();
    recognitionStartingRef.current = true;

    try {
      recognition.start();
      // The running flag is set in onstart, not here. This prevents the UI
      // from claiming that the microphone is listening before Chrome starts.
    } catch (err) {
      recognitionStartingRef.current = false;

      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        // Chrome is already starting or listening. Wait for its lifecycle event.
        recognitionRunningRef.current = true;
        return;
      }

      console.error('Jarvis could not start speech recognition:', err);
      setIsListening(false);
      setError('Microphone start nahi ho paya. Chrome mein microphone permission check karo.');
    }
  }, [clearRestartTimer]);

  const stopSpeech = useCallback(() => {
    speakingRef.current = false;
    player.cancel();
    setIsSpeaking(false);
  }, [player]);

  /** Speaks sentences one after another while the reply is still arriving. */
  const createSpeaker = useCallback(
    (sessionId: number) => {
      const splitter = createSentenceSplitter();
      let waiting = 0;
      let replyComplete = false;
      let finished = false;

      // Listen again only when the reply is complete and everything was spoken
      const finishIfDone = () => {
        if (finished || !replyComplete || waiting > 0 || sessionId !== sessionIdRef.current) return;
        finished = true;
        speakingRef.current = false;
        processingRef.current = false;
        setIsSpeaking(false);
        setIsProcessing(false);
        setHeard('');
        startRecognition();
      };

      const say = (sentence: string) => {
        if (!activeRef.current || sessionId !== sessionIdRef.current) return;

        waiting += 1;
        speakingRef.current = true;
        setIsSpeaking(true);
        player.say(sentence, {
          onStart: () => {
            if (sessionId === sessionIdRef.current) setSaying(sentence);
          },
          onEnd: () => {
            waiting -= 1;
            finishIfDone();
          },
        });
      };

      return {
        push: (text: string) => splitter.push(text).forEach(say),
        end: () => {
          splitter.flush().forEach(say);
          replyComplete = true;
          finishIfDone();
        },
      };
    },
    [player, startRecognition]
  );

  const handleTranscript = useCallback(
    async (transcript: string, sessionId: number) => {
      const message = transcript.trim();
      if (
        !message ||
        !activeRef.current ||
        processingRef.current ||
        sessionId !== sessionIdRef.current
      ) {
        return;
      }

      processingRef.current = true;
      setIsProcessing(true);
      setHeard(message);
      setSaying('');
      setError('');
      clearTranscriptTimer();
      stopRecognition();

      // A hosted server may have dropped the voice: load it while the AI model is still thinking
      player.warmUp();
      const speaker = createSpeaker(sessionId);
      try {
        const answer = await onSendMessage(message, speaker.push);
        if (answer === null && sessionId === sessionIdRef.current) {
          setError('Jarvis jawab nahi de paya. Dobara boliye.');
        }
      } catch (err) {
        console.error('JARVIS request failed:', err);
        if (sessionId === sessionIdRef.current) {
          setError(err instanceof Error ? err.message : 'Jarvis response nahi de paya.');
        }
      } finally {
        speaker.end();
      }
    },
    [clearTranscriptTimer, createSpeaker, onSendMessage, player, stopRecognition]
  );

  const announce = useCallback(
    (text: string): boolean => {
      // Chrome stays silent until the user has clicked somewhere on the page
      if (navigator.userActivation?.hasBeenActive === false) return false;
      const sentences = toSentences(text);
      if (!sentences.length) return true;

      announcingRef.current += 1;
      stopRecognition();
      setIsAnnouncing(true);

      let left = sentences.length;
      sentences.forEach((sentence) =>
        // Waits for a reply that is being spoken
        player.say(sentence, {
          onStart: () => setSaying(sentence),
          onEnd: () => {
            left -= 1;
            if (left > 0) return;
            announcingRef.current -= 1;
            if (announcingRef.current > 0) return;
            setIsAnnouncing(false);
            startRecognition();
          },
        })
      );
      return true;
    },
    [player, startRecognition, stopRecognition]
  );

  // Loading takes a few seconds, so start before the first word is needed
  useEffect(() => player.warmUp(), [player]);

  const { open: openWidget } = widget;
  useImperativeHandle(ref, () => ({ announce, showWidget: () => void openWidget() }), [announce, openWidget]);

  const stopJarvis = useCallback(() => {
    // Invalidate async callbacks before aborting recognition or TTS.
    sessionIdRef.current += 1;
    activeRef.current = false;
    processingRef.current = false;
    speakingRef.current = false;
    clearRestartTimer();
    clearTranscriptTimer();
    transcriptBufferRef.current = '';

    try {
      recognitionRef.current?.abort();
    } catch {
      // Recognition may already have ended.
    }

    recognitionRef.current = null;
    recognitionStartingRef.current = false;
    recognitionRunningRef.current = false;
    stopSpeech();
    setIsActive(false);
    setIsListening(false);
    setIsSpeaking(false);
    setIsProcessing(false);
    setHeard('');
    setError('');
  }, [clearRestartTimer, clearTranscriptTimer, stopSpeech]);

  /** `command`: already said ("Hey Jarvis, YouTube kholo"), so it runs first and Jarvis listens after it. */
  const startJarvis = useCallback((command = '') => {
    if (activeRef.current) return;

    const Recognition = speechRecognition();

    if (!Recognition) {
      setError('SpeechRecognition supported nahi hai. Latest Google Chrome use karo.');
      return;
    }

    clearRestartTimer();
    clearTranscriptTimer();
    setError('');
    player.prepare();

    const sessionId = ++sessionIdRef.current;
    let recognition: SpeechRecognitionLike;

    try {
      recognition = new Recognition();
    } catch (err) {
      console.error('Jarvis recognition initialization failed:', err);
      setError('Voice recognition initialize nahi ho paya. Browser restart karke try karo.');
      return;
    }

    recognition.lang = 'hi-IN';
    recognition.continuous = true;
    recognition.interimResults = true;

    transcriptBufferRef.current = '';
    recognitionStartingRef.current = false;
    recognitionRunningRef.current = false;
    recognitionRef.current = recognition;
    activeRef.current = true;
    setIsActive(true);
    setIsListening(false);

    recognition.onstart = () => {
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;
      recognitionStartingRef.current = false;
      recognitionRunningRef.current = true;
      setIsListening(true);
      setError('');
    };

    recognition.onresult = (event) => {
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;

      let receivedFinalText = '';
      let unfinishedText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          const part = result[0]?.transcript?.trim();
          if (part) receivedFinalText += `${part} `;
        } else {
          unfinishedText += result[0]?.transcript ?? '';
        }
      }

      if (receivedFinalText.trim()) {
        transcriptBufferRef.current = [transcriptBufferRef.current.trim(), receivedFinalText.trim()]
          .filter(Boolean)
          .join(' ');
      }

      setHeard(`${transcriptBufferRef.current} ${unfinishedText}`.trim());

      // Submit only after a pause, so one sentence is not split into many calls.
      clearTranscriptTimer();
      if (!transcriptBufferRef.current.trim()) return;

      transcriptTimerRef.current = setTimeout(() => {
        transcriptTimerRef.current = null;
        const completeTranscript = transcriptBufferRef.current.trim();
        transcriptBufferRef.current = '';
        if (completeTranscript) void handleTranscript(completeTranscript, sessionId);
      }, TRANSCRIPT_PAUSE_MS);
    };

    recognition.onerror = (event) => {
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;
      if (event.error === 'no-speech' || event.error === 'aborted') return;

      console.error('Jarvis STT error:', event.error, event.message || '');
      recognitionStartingRef.current = false;
      recognitionRunningRef.current = false;
      setIsListening(false);

      const friendlyErrors: Record<string, string> = {
        'not-allowed':
          'Microphone permission blocked hai. Chrome site settings mein microphone allow karo.',
        'service-not-allowed':
          'Speech recognition service blocked hai. Chrome permissions aur internet connection check karo.',
        'audio-capture':
          'Microphone nahi mil raha. Check karo ki mic connected ho aur kisi doosri app mein occupied na ho.',
        network:
          'Chrome Speech Recognition service network se connect nahi ho pa rahi. Internet/VPN/proxy check karo. Is error par auto-retry nahi hoga; mic button se dobara start karo.',
      };

      const message = friendlyErrors[event.error] || `Voice recognition error: ${event.error}`;
      setError(message);

      // A network/permission/service failure will commonly repeat forever if
      // onend blindly restarts Chrome's remote speech service. End this session
      // and require a deliberate user retry instead.
      if (
        event.error === 'network' ||
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed' ||
        event.error === 'audio-capture'
      ) {
        activeRef.current = false;
        processingRef.current = false;
        speakingRef.current = false;
        clearRestartTimer();
        clearTranscriptTimer();
        transcriptBufferRef.current = '';
        setIsActive(false);
        setIsProcessing(false);
        try {
          recognition.abort();
        } catch {
          // Ignore a service that has already stopped.
        }
      }
    };

    recognition.onend = () => {
      if (sessionId !== sessionIdRef.current) return;
      recognitionStartingRef.current = false;
      recognitionRunningRef.current = false;
      setIsListening(false);
      // Words that never became a sentence
      if (!processingRef.current && !transcriptBufferRef.current) setHeard('');

      if (
        activeRef.current &&
        !processingRef.current &&
        !speakingRef.current
      ) {
        clearRestartTimer();
        restartTimerRef.current = setTimeout(() => {
          restartTimerRef.current = null;
          if (sessionId === sessionIdRef.current) startRecognition();
        }, RESTART_DELAY_MS);
      }
    };

    if (command) void handleTranscript(command, sessionId);
    else startRecognition();
  }, [clearRestartTimer, clearTranscriptTimer, handleTranscript, player, startRecognition]);

  // The next greeting is chosen and loaded while Jarvis waits, so it is heard right after the clap
  const greetingRef = useRef<string | null>(null);
  const unheardRef = useRef<string | null>(null);
  const prepareGreeting = useCallback(() => {
    greetingRef.current ??= pickGreeting(new Date(), recentGreetings());
    player.prefetch(toSentences(greetingRef.current));
  }, [player]);
  const greet = () => {
    const text = greetingRef.current ?? pickGreeting(new Date(), recentGreetings());
    greetingRef.current = null;
    rememberGreeting(text);
    onCheckin(text);
    unheardRef.current = announce(text) ? null : text;
  };

  // The Windows app heard the clap while no Jarvis page was open. It has greeted already.
  const startWoken = useEffectEvent(() => {
    if (takeWoken()) startJarvis();
  });
  useEffect(() => {
    const timer = setTimeout(() => startWoken(), 0);
    return () => clearTimeout(timer);
  }, []);

  const wake = useWake({
    paused: isActive || isAnnouncing,
    onWake: (command) => {
      // A command gets its answer at once; without one Jarvis greets
      if (!command) greet();
      startJarvis(command);
      player.chime();
      // After a reload Chrome plays no sound until the first click
      setNeedsClick(navigator.userActivation?.hasBeenActive === false);
    },
    onBlocked: () => setError('Microphone permission blocked hai. Chrome site settings mein microphone allow karo.'),
  });
  const { listening: isWaiting } = wake;
  useEffect(() => {
    if (!isWaiting) return;
    prepareGreeting();
    // "Good morning" must not be said in the afternoon
    const timer = setInterval(() => {
      greetingRef.current = null;
      prepareGreeting();
    }, GREETING_AGE_MS);
    return () => clearInterval(timer);
  }, [isWaiting, prepareGreeting]);
  const announceUnheard = useEffectEvent((text: string) => void announce(text));
  useEffect(() => {
    if (!needsClick) return;
    const clicked = () => {
      setNeedsClick(false);
      const text = unheardRef.current;
      unheardRef.current = null;
      if (text) announceUnheard(text);
    };
    window.addEventListener('pointerdown', clicked, { once: true });
    return () => window.removeEventListener('pointerdown', clicked);
  }, [needsClick]);
  const notice = error || (needsClick ? 'Jarvis sun raha hai. Uski awaaz ke liye page par ek baar click karo.' : '');

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      activeRef.current = false;
      processingRef.current = false;
      speakingRef.current = false;
      recognitionStartingRef.current = false;
      recognitionRunningRef.current = false;
      clearRestartTimer();
      clearTranscriptTimer();
      transcriptBufferRef.current = '';

      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors.
      }

      recognitionRef.current = null;
      player.cancel();
    };
  }, [clearRestartTimer, clearTranscriptTimer, player]);

  const status = isSpeaking
    ? 'Jarvis is speaking'
    : isProcessing
      ? 'Jarvis is thinking...'
      : isListening
        ? 'Listening...'
        : wake.listening
          ? 'Waiting for a double clap or Hey Jarvis'
          : 'Voice is off';

  const phase: WidgetPhase = isSpeaking || isAnnouncing
    ? 'speaking'
    : isProcessing || busy
      ? 'processing'
      : isActive
        ? 'listening'
        : 'off';
  useEffect(() => onPhaseChange(phase), [onPhaseChange, phase]);
  useEffect(() => onActiveChange(isActive), [isActive, onActiveChange]);

  // Check-ins: any word, request or reminder ends the quiet time and cancels one that is being prepared
  const unansweredRef = useRef(0);
  useEffect(() => {
    if (heard || busy || !isActive) unansweredRef.current = 0;
  }, [heard, busy, isActive]);
  const checkIn = useEffectEvent(async (signal: AbortSignal) => {
    const text = await onQuiet(unansweredRef.current, signal);
    if (signal.aborted) return;
    unansweredRef.current += 1;
    if (text && announce(text)) onCheckin(text);
    // Nothing was said, so nothing else starts the next quiet time
    else setQuietRound((round) => round + 1);
  });
  const isQuiet = phase === 'listening' && !heard;
  useEffect(() => {
    const wait = QUIET_MS[unansweredRef.current];
    if (!isQuiet || wait === undefined) return;
    const stopped = new AbortController();
    const timer = setTimeout(() => void checkIn(stopped.signal), wait);
    return () => {
      clearTimeout(timer);
      stopped.abort();
    };
  }, [isQuiet, quietRound]);

  const widgetText = {
    off: lastReply || (wake.listening ? 'Do taali bajaiye ya "Hey Jarvis" boliye.' : 'Mic button dabao aur boliye.'),
    listening: heard || 'Boliye, Sir...',
    processing: [heard && `"${heard}"`, taskStatus].filter(Boolean).join(' · '),
    speaking: saying || 'Jawab de raha hoon...',
  }[phase];

  // The browser opens the widget only during a click, so do it here
  const toggleFromPage = () => {
    if (isActive) {
      stopJarvis();
      widget.close();
    } else {
      void widget.open();
      startJarvis();
    }
  };

  return (
    <div className="relative flex items-center gap-1">
      <JarvisWidget
        target={widget.target}
        phase={phase}
        text={widgetText}
        error={error}
        active={isActive}
        onToggle={() => (isActive ? stopJarvis() : startJarvis())}
      />

      {!widget.target && (
        <button
          type="button"
          onClick={() => void widget.open()}
          className="hidden h-10 w-10 shrink-0 items-center justify-center sm:flex rounded text-stone-400 transition hover:bg-white/5"
          aria-label="Show Jarvis widget"
          title="Floating widget dikhao"
        >
          <PictureInPicture2 size={18} />
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          setError('');
          // The floating window can only open during a click, so it is ready before Jarvis wakes up
          if (!wake.enabled) void widget.open();
          wake.toggle();
        }}
        aria-pressed={wake.enabled}
        aria-label="Wake with a double clap or Hey Jarvis"
        title={
          wake.enabled
            ? 'Do taali ya "Hey Jarvis" se jagta hai. Band karne ke liye dabao'
            : 'Do taali ya "Hey Jarvis" se jagana chalu karo (mic sunta rahega)'
        }
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded transition hover:bg-white/5 ${
          wake.enabled ? 'text-orange-400' : 'text-stone-400'
        }`}
      >
        {wake.enabled ? <Ear size={18} /> : <EarOff size={18} />}
      </button>

      <button
        type="button"
        onClick={toggleFromPage}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded text-white shadow-md transition ${
          isActive ? 'bg-red-600 hover:bg-red-700' : 'bg-brand hover:bg-brand-hi'
        }`}
        aria-label={isActive ? 'Stop Jarvis voice' : 'Start Jarvis voice'}
        title={isActive ? 'Stop voice' : 'Start voice'}
      >
        {isActive ? <Square size={15} fill="currentColor" /> : <Mic size={18} />}
      </button>

      <span className="sr-only" aria-live="polite">
        {status}
      </span>

      {notice && (
        <span
          role="alert"
          className="absolute bottom-12 right-0 z-50 w-max max-w-xs rounded-lg bg-[#2a0d10] px-3 py-2 text-xs text-red-300 shadow"
        >
          {notice}
        </span>
      )}
    </div>
  );
}
