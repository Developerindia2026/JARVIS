'use client';

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Mic, PictureInPicture2, Square } from 'lucide-react';
import { createSentenceSplitter } from '@/lib/speech';
import { VoicePlayer } from '@/lib/voicePlayer';
import JarvisWidget, { useJarvisWidget, type WidgetPhase } from './JarvisWidget';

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
  /** Calls onText with each piece of the reply; resolves when the reply is complete. */
  onSendMessage: (text: string, onText: (text: string) => void) => Promise<string | null>;
};

type SpeechRecognitionAlternativeLike = { transcript: string };
type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
};
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};
type SpeechRecognitionErrorLike = {
  error: string;
  message?: string;
};
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const RESTART_DELAY_MS = 250;
// Chrome has already waited for a pause before it marks a sentence as final
const TRANSCRIPT_PAUSE_MS = 500;

export default function JarvisVoice({ ref, busy, taskStatus, lastReply, onPhaseChange, onSendMessage }: VoiceProps) {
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
    [clearTranscriptTimer, createSpeaker, onSendMessage, stopRecognition]
  );

  const announce = useCallback(
    (text: string): boolean => {
      // Chrome stays silent until the user has clicked somewhere on the page
      if (navigator.userActivation?.hasBeenActive === false) return false;
      const splitter = createSentenceSplitter();
      const sentences = [...splitter.push(text), ...splitter.flush()];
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

  const startJarvis = useCallback(() => {
    if (activeRef.current) return;

    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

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

    startRecognition();
  }, [clearRestartTimer, clearTranscriptTimer, handleTranscript, player, startRecognition]);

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
        : 'Voice is off';

  const phase: WidgetPhase = isSpeaking || isAnnouncing
    ? 'speaking'
    : isProcessing || busy
      ? 'processing'
      : isActive
        ? 'listening'
        : 'off';
  useEffect(() => onPhaseChange(phase), [onPhaseChange, phase]);

  const widgetText = {
    off: lastReply || 'Mic button dabao aur boliye.',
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
        onToggle={isActive ? stopJarvis : startJarvis}
      />

      {!widget.target && (
        <button
          type="button"
          onClick={() => void widget.open()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-cyan-200/60 transition hover:bg-cyan-400/10"
          aria-label="Show Jarvis widget"
          title="Floating widget dikhao"
        >
          <PictureInPicture2 size={18} />
        </button>
      )}

      <button
        type="button"
        onClick={toggleFromPage}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-md transition ${
          isActive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#0e7490] hover:bg-[#155e75]'
        }`}
        aria-label={isActive ? 'Stop Jarvis voice' : 'Start Jarvis voice'}
        title={isActive ? 'Stop voice' : 'Start voice'}
      >
        {isActive ? <Square size={15} fill="currentColor" /> : <Mic size={18} />}
      </button>

      <span className="sr-only" aria-live="polite">
        {status}
      </span>

      {error && (
        <span
          role="alert"
          className="absolute bottom-12 right-0 z-50 w-max max-w-xs rounded-lg bg-[#2a0d10] px-3 py-2 text-xs text-red-300 shadow"
        >
          {error}
        </span>
      )}
    </div>
  );
}
