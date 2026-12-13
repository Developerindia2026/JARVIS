"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

export default function JarvisVoice({ onSendMessage }: VoiceProps) {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeRef = useRef(false);
  const processingRef = useRef(false);
  const speakingRef = useRef(false);
  const currentUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptBufferRef = useRef("");
  const sessionIdRef = useRef(0);
  const recognitionStartingRef = useRef(false);
  const recognitionRunningRef = useRef(false);

  const [isActive, setIsActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const clearTranscriptTimer = useCallback(() => {
    if (transcriptTimerRef.current) {
      clearTimeout(transcriptTimerRef.current);
      transcriptTimerRef.current = null;
    }
  }, []);

  const stopRecognition = useCallback(() => {
    clearRestartTimer();
    const recognition = recognitionRef.current;
    if (!recognition) return;

    try {
      recognition.stop();
    } catch {
      // It may already be stopped or in the process of stopping.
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
    ) return;

    const recognition = recognitionRef.current;
    if (!recognition) return;

    try {
      recognitionStartingRef.current = true;
      recognition.start();
      recognitionRunningRef.current = true;
      // onstart is not exposed in the local browser type, so release the
      // start lock shortly after start() succeeds. onend resets both locks.
      window.setTimeout(() => {
        recognitionStartingRef.current = false;
      }, 250);
      setIsListening(true);
      setError("");
    } catch (err) {
      recognitionStartingRef.current = false;
      // InvalidStateError means Chrome is already starting/listening.
      if (err instanceof DOMException && err.name === "InvalidStateError") {
        recognitionRunningRef.current = true;
        return;
      }
      console.warn("Jarvis recognition start skipped:", err);
    }
  }, []);

  const stopSpeech = useCallback(() => {
    speakingRef.current = false;
    currentUtteranceRef.current = null;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, []);

  const speak = useCallback((text: string) => {
    const cleanText = text.trim();

    if (!cleanText || !activeRef.current) {
      processingRef.current = false;
      setIsProcessing(false);
      startRecognition();
      return;
    }

    if (!("speechSynthesis" in window)) {
      setError("Is browser mein voice output supported nahi hai.");
      processingRef.current = false;
      setIsProcessing(false);
      startRecognition();
      return;
    }

    const synthesis = window.speechSynthesis;
    synthesis.cancel();
    synthesis.resume();

    const utterance = new SpeechSynthesisUtterance(cleanText);
    const voices = synthesis.getVoices();

    let savedVoiceURI = "";
    try {
      savedVoiceURI = localStorage.getItem("jarvis-voice-uri") || "";
    } catch {
      // Use the browser's default voice.
    }

    const preferredVoice = voices.find(v => v.voiceURI === savedVoiceURI);
    const hindiVoice = voices.find(v => v.lang.toLowerCase().startsWith("hi"));
    const indianEnglishVoice = voices.find(v => v.lang.toLowerCase() === "en-in");
    const selectedVoice = preferredVoice || hindiVoice || indianEnglishVoice || voices[0];

    if (selectedVoice) {
      utterance.voice = selectedVoice;
      utterance.lang = selectedVoice.lang;
    } else {
      utterance.lang = "hi-IN";
    }

    utterance.rate = 1;
    utterance.pitch = 0.9;
    utterance.volume = 1;

    currentUtteranceRef.current = utterance;
    speakingRef.current = true;
    setIsSpeaking(true);
    setError("");

    let finished = false;
    const finish = () => {
      if (finished || currentUtteranceRef.current !== utterance) return;
      finished = true;
      currentUtteranceRef.current = null;
      speakingRef.current = false;
      processingRef.current = false;
      setIsSpeaking(false);
      setIsProcessing(false);
      startRecognition();
    };

    utterance.onstart = () => console.log("Jarvis TTS started");
    utterance.onend = finish;
    utterance.onerror = (event) => {
      console.error("Jarvis TTS error:", event.error);
      setError(`Voice output error: ${event.error}`);
      finish();
    };

    synthesis.speak(utterance);
    if (synthesis.paused) synthesis.resume();
  }, [startRecognition]);

  const handleTranscript = useCallback(async (transcript: string) => {
    const message = transcript.trim();
    if (!message || !activeRef.current || processingRef.current) return;

    processingRef.current = true;
    setIsProcessing(true);
    setIsListening(false);
    stopRecognition();

    try {
      const answer = await onSendMessage(message);
      if (answer?.trim() && activeRef.current) {
        speak(answer);
      } else {
        processingRef.current = false;
        setIsProcessing(false);
        startRecognition();
      }
    } catch (err) {
      console.error("JARVIS request failed:", err);
      processingRef.current = false;
      setIsProcessing(false);
      setError(err instanceof Error ? err.message : "Jarvis response nahi de paya.");
      startRecognition();
    }
  }, [onSendMessage, speak, startRecognition, stopRecognition]);

  const startJarvis = useCallback(() => {
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      setError("SpeechRecognition supported nahi hai. Latest Chrome use karo.");
      return;
    }
    if (!("speechSynthesis" in window)) {
      setError("Is browser mein SpeechSynthesis supported nahi hai.");
      return;
    }

    setError("");
    window.speechSynthesis.getVoices();

    // Ignore duplicate start taps while a session is already active.
    if (activeRef.current) return;

    const sessionId = ++sessionIdRef.current;
    const recognition = new Recognition();
    recognition.lang = "hi-IN";
    recognition.continuous = true;
    recognition.interimResults = true;

    // Start each voice session with a clean transcript buffer.
    transcriptBufferRef.current = "";
    clearTranscriptTimer();

    recognition.onresult = (event) => {
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;
      let receivedFinalText = "";

      // Only process results that changed in this event. Keep every final
      // segment instead of submitting as soon as the first word is recognized.
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const part = result[0]?.transcript?.trim();
          if (part) receivedFinalText += `${part} `;
        }
      }

      if (receivedFinalText.trim()) {
        transcriptBufferRef.current = [
          transcriptBufferRef.current.trim(),
          receivedFinalText.trim(),
        ]
          .filter(Boolean)
          .join(" ");
      }

      // Wait until the speaker pauses before sending the complete sentence.
      // Interim events also reset the timer so we don't cut off a long sentence.
      clearTranscriptTimer();
      transcriptTimerRef.current = setTimeout(() => {
        const completeTranscript = transcriptBufferRef.current.trim();
        if (!completeTranscript) return;

        transcriptBufferRef.current = "";
        transcriptTimerRef.current = null;
        void handleTranscript(completeTranscript);
      }, 1400);
    };

    recognition.onerror = (event) => {
      // Chrome can emit a delayed `aborted`/`no-speech` event when the user
      // stops the mic. Ignore events from old sessions and expected shutdowns.
      if (sessionId !== sessionIdRef.current || !activeRef.current) return;
      if (event.error === "no-speech" || event.error === "aborted") return;

      console.error("Jarvis STT error:", event.error);
      const friendlyErrors: Record<string, string> = {
        "not-allowed": "Microphone permission blocked hai. Chrome site settings mein microphone allow karo.",
        "service-not-allowed": "Speech service available nahi hai. Internet connection check karke dobara try karo.",
        "audio-capture": "Microphone access nahi mil raha. Check karo ki mic kisi aur app mein use na ho raha ho.",
        network: "Voice recognition network error. Internet check karke dobara try karo.",
      };
      setError(friendlyErrors[event.error] || `Voice recognition error: ${event.error}`);
      recognitionRunningRef.current = false;
      recognitionStartingRef.current = false;
      setIsListening(false);
    };

    recognition.onend = () => {
      if (sessionId !== sessionIdRef.current) return;
      recognitionRunningRef.current = false;
      recognitionStartingRef.current = false;
      setIsListening(false);
      if (activeRef.current && !processingRef.current && !speakingRef.current) {
        clearRestartTimer();
        restartTimerRef.current = setTimeout(startRecognition, 500);
      }
    };

    recognitionRef.current = recognition;
    activeRef.current = true;
    setIsActive(true);
    startRecognition();
  }, [clearRestartTimer, clearTranscriptTimer, handleTranscript, startRecognition]);

  const stopJarvis = useCallback(() => {
    // Invalidate callbacks before abort(): Chrome may dispatch onerror/onend
    // asynchronously after the user has already stopped the voice session.
    sessionIdRef.current += 1;
    activeRef.current = false;
    processingRef.current = false;
    speakingRef.current = false;
    clearRestartTimer();
    clearTranscriptTimer();
    transcriptBufferRef.current = "";

    try {
      recognitionRef.current?.abort();
    } catch {
      // Recognition may already be stopped.
    }

    recognitionRef.current = null;
    recognitionStartingRef.current = false;
    recognitionRunningRef.current = false;
    stopSpeech();
    setIsActive(false);
    setIsListening(false);
    setIsSpeaking(false);
    setIsProcessing(false);
    setError("");
  }, [clearRestartTimer, clearTranscriptTimer, stopSpeech]);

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
      transcriptBufferRef.current = "";

      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors.
      }

      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, [clearRestartTimer, clearTranscriptTimer]);

  const status = isSpeaking
    ? "Jarvis is speaking"
    : isProcessing
      ? "Jarvis is thinking..."
      : isListening
        ? "Listening..."
        : "Voice is off";

  return (
    <div className="relative flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={isActive ? stopJarvis : startJarvis}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white shadow-md transition ${
          isActive ? "bg-red-600 hover:bg-red-700" : "bg-[#073d2e] hover:bg-[#0a5240]"
        }`}
        aria-label={isActive ? "Stop Jarvis voice" : "Start Jarvis voice"}
        title={isActive ? "Stop voice" : "Start voice"}
      >
        {isActive ? "■" : "🎙️"}
      </button>

      <span className="sr-only" aria-live="polite">{status}</span>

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
