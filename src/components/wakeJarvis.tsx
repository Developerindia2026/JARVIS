'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type VoiceProps = {
  onSendMessage: (text: string) => Promise<string | null>;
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

const RESTART_DELAY_MS = 700;
const TRANSCRIPT_PAUSE_MS = 1200;

export default function JarvisVoice({ onSendMessage }: VoiceProps) {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeRef = useRef(false);
  const processingRef = useRef(false);
  const speakingRef = useRef(false);
  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptBufferRef = useRef('');
  const sessionIdRef = useRef(0);
  const recognitionStartingRef = useRef(false);
  const recognitionRunningRef = useRef(false);
  const manuallyStoppingRef = useRef(false);

  const [isActive, setIsActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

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

    manuallyStoppingRef.current = true;
    try {
      recognition.stop();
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
      recognitionStartingRef.current ||
      recognitionRunningRef.current
    ) {
      return;
    }

    const recognition = recognitionRef.current;
    if (!recognition) return;

    clearRestartTimer();
    manuallyStoppingRef.current = false;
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
    currentUtteranceRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string, sessionId: number) => {
      const cleanText = text.trim();

      if (!activeRef.current || sessionId !== sessionIdRef.current) {
        processingRef.current = false;
        setIsProcessing(false);
        return;
      }

      if (!cleanText) {
        processingRef.current = false;
        setIsProcessing(false);
        startRecognition();
        return;
      }

      if (!('speechSynthesis' in window)) {
        setError('Is browser mein voice output supported nahi hai.');
        processingRef.current = false;
        setIsProcessing(false);
        startRecognition();
        return;
      }

      const synthesis = window.speechSynthesis;
      synthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(cleanText);
      const voices = synthesis.getVoices();
      let savedVoiceURI = '';

      try {
        savedVoiceURI = window.localStorage.getItem('jarvis-voice-uri') || '';
      } catch {
        // Browser storage may be unavailable; use the best available voice.
      }

      const preferredVoice = voices.find((voice) => voice.voiceURI === savedVoiceURI);
      const hindiVoice = voices.find((voice) => voice.lang.toLowerCase().startsWith('hi'));
      const indianEnglishVoice = voices.find((voice) => voice.lang.toLowerCase() === 'en-in');
      const selectedVoice = preferredVoice || hindiVoice || indianEnglishVoice || voices[0];

      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
      } else {
        utterance.lang = 'hi-IN';
      }

      utterance.rate = 1;
      utterance.pitch = 0.9;
      utterance.volume = 1;

      currentUtteranceRef.current = utterance;
      speakingRef.current = true;
      setIsSpeaking(true);
      setError('');

      let finished = false;
      const finish = () => {
        if (
          finished ||
          currentUtteranceRef.current !== utterance ||
          sessionId !== sessionIdRef.current
        ) {
          return;
        }

        finished = true;
        currentUtteranceRef.current = null;
        speakingRef.current = false;
        processingRef.current = false;
        setIsSpeaking(false);
        setIsProcessing(false);
        startRecognition();
      };

      utterance.onend = finish;
      utterance.onerror = (event) => {
        if (sessionId !== sessionIdRef.current) return;
        console.error('Jarvis TTS error:', event.error);
        setError(`Voice output error: ${event.error}`);
        finish();
      };

      synthesis.speak(utterance);
      if (synthesis.paused) synthesis.resume();
    },
    [startRecognition]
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
      setIsListening(false);
      clearTranscriptTimer();
      stopRecognition();

      try {
        const answer = await onSendMessage(message);
        if (!activeRef.current || sessionId !== sessionIdRef.current) return;

        if (answer?.trim()) {
          speak(answer, sessionId);
        } else {
          processingRef.current = false;
          setIsProcessing(false);
          startRecognition();
        }
      } catch (err) {
        if (sessionId !== sessionIdRef.current) return;
        console.error('JARVIS request failed:', err);
        processingRef.current = false;
        setIsProcessing(false);
        setError(err instanceof Error ? err.message : 'Jarvis response nahi de paya.');
        startRecognition();
      }
    },
    [clearTranscriptTimer, onSendMessage, speak, startRecognition, stopRecognition]
  );

  const stopJarvis = useCallback(() => {
    // Invalidate async callbacks before aborting recognition or TTS.
    sessionIdRef.current += 1;
    activeRef.current = false;
    processingRef.current = false;
    speakingRef.current = false;
    manuallyStoppingRef.current = true;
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

    if (!('speechSynthesis' in window)) {
      setError('Is browser mein SpeechSynthesis supported nahi hai.');
      return;
    }

    clearRestartTimer();
    clearTranscriptTimer();
    setError('');
    window.speechSynthesis.getVoices();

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
    manuallyStoppingRef.current = false;
    recognitionRef.current = recognition;
    activeRef.current = true;
    setIsActive(true);
    setIsListening(false);

    recognition.onstart = () => {
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;
      recognitionStartingRef.current = false;
      recognitionRunningRef.current = true;
      manuallyStoppingRef.current = false;
      setIsListening(true);
      setError('');
    };

    recognition.onresult = (event) => {
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;

      let receivedFinalText = '';
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result.isFinal) {
          const part = result[0]?.transcript?.trim();
          if (part) receivedFinalText += `${part} `;
        }
      }

      if (receivedFinalText.trim()) {
        transcriptBufferRef.current = [transcriptBufferRef.current.trim(), receivedFinalText.trim()]
          .filter(Boolean)
          .join(' ');
      }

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
        !speakingRef.current &&
        !manuallyStoppingRef.current
      ) {
        clearRestartTimer();
        restartTimerRef.current = setTimeout(() => {
          restartTimerRef.current = null;
          if (sessionId === sessionIdRef.current) startRecognition();
        }, RESTART_DELAY_MS);
      }
    };

    startRecognition();
  }, [clearRestartTimer, clearTranscriptTimer, handleTranscript, startRecognition]);

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      activeRef.current = false;
      processingRef.current = false;
      speakingRef.current = false;
      recognitionStartingRef.current = false;
      recognitionRunningRef.current = false;
      manuallyStoppingRef.current = true;
      clearRestartTimer();
      clearTranscriptTimer();
      transcriptBufferRef.current = '';

      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors.
      }

      recognitionRef.current = null;
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [clearRestartTimer, clearTranscriptTimer]);

  const status = isSpeaking
    ? 'Jarvis is speaking'
    : isProcessing
      ? 'Jarvis is thinking...'
      : isListening
        ? 'Listening...'
        : 'Voice is off';

  return (
    <div className="relative flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={isActive ? stopJarvis : startJarvis}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-md transition ${
          isActive ? 'bg-red-600 hover:bg-red-700' : 'bg-[#073d2e] hover:bg-[#0a5240]'
        }`}
        aria-label={isActive ? 'Stop Jarvis voice' : 'Start Jarvis voice'}
        title={isActive ? 'Stop voice' : 'Start voice'}
      >
        {isActive ? '■' : '🎙️'}
      </button>

      <span className="sr-only" aria-live="polite">
        {status}
      </span>

      {error && (
        <span
          role="alert"
          className="absolute bottom-12 right-0 z-50 w-max max-w-xs rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 shadow"
        >
          {error}
        </span>
      )}
    </div>
  );
}
