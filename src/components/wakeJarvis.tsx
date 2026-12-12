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

  const stopRecognition = useCallback(() => {
    clearRestartTimer();
    try {
      recognitionRef.current?.stop();
    } catch {
      // Recognition may already be stopped.
    }
    setIsListening(false);
  }, [clearRestartTimer]);

  const startRecognition = useCallback(() => {
    if (!activeRef.current || processingRef.current || speakingRef.current) return;
    const recognition = recognitionRef.current;
    if (!recognition) return;

    try {
      recognition.start();
      setIsListening(true);
      setError("");
    } catch {
      // It may already be running; onend will restart it if needed.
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

    const recognition = new Recognition();
    recognition.lang = "hi-IN";
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) finalTranscript += result[0].transcript;
      }
      if (finalTranscript.trim()) void handleTranscript(finalTranscript);
    };

    recognition.onerror = (event) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        console.error("Jarvis STT error:", event.error);
        setError(`Voice recognition error: ${event.error}`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (activeRef.current && !processingRef.current && !speakingRef.current) {
        clearRestartTimer();
        restartTimerRef.current = setTimeout(startRecognition, 300);
      }
    };

    recognitionRef.current = recognition;
    activeRef.current = true;
    setIsActive(true);
    startRecognition();
  }, [clearRestartTimer, handleTranscript, startRecognition]);

  const stopJarvis = useCallback(() => {
    activeRef.current = false;
    processingRef.current = false;
    speakingRef.current = false;
    clearRestartTimer();

    try {
      recognitionRef.current?.abort();
    } catch {
      // Recognition may already be stopped.
    }

    recognitionRef.current = null;
    stopSpeech();
    setIsActive(false);
    setIsListening(false);
    setIsSpeaking(false);
    setIsProcessing(false);
    setError("");
  }, [clearRestartTimer, stopSpeech]);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      processingRef.current = false;
      speakingRef.current = false;
      clearRestartTimer();

      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors.
      }

      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, [clearRestartTimer]);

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
