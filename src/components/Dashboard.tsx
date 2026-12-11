'use client';

// ============================================================
// 1. IMPORTS
// ============================================================

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { display } from '@/lib/fonts';
import axios from 'axios';

// ============================================================
// 2. STATIC DATA
// ============================================================

const USER_NAME = 'Deepanshu Arya';
const GREETING = 'Good afternoon';
const PLAN = 'Free plan';

// Temporary response until the real LLM API is connected.
const STATIC_REPLY =
  "Thanks for your message! This is a static reply for now – once the backend is connected, Jarvis's real answer will show up here.";

const REPLY_DELAY = 900;

const SUGGESTIONS = [
  {
    title: 'Explain a concept',
    prompt: "Explain machine learning like I'm 10 years old.",
  },
  {
    title: 'Write code',
    prompt: 'Write a JavaScript function to reverse a string.',
  },
  {
    title: 'Plan my day',
    prompt: 'Help me plan a productive day with 3 tasks.',
  },
  {
    title: 'Get ideas',
    prompt: 'Give me 5 creative project ideas for a portfolio.',
  },
];

// ============================================================
// 3. TYPES
// ============================================================

type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
};

// ============================================================
// 4. STYLING CONSTANTS
// ============================================================

const GREEN_GRADIENT =
  'bg-[radial-gradient(120%_120%_at_0%_0%,#22a77d_0%,#0b6a4f_50%,#05392b_100%)]';

const AVATAR_GRADIENT = 'bg-[radial-gradient(circle_at_30%_30%,#34d399,#0b6a4f_55%,#05392b)]';

// ============================================================
// 5. DASHBOARD COMPONENT
// ============================================================

export default function Dashboard() {
  // ----------------------------------------------------------
  // 5.1 STATE MANAGEMENT
  // ----------------------------------------------------------

  // INPUT: Text currently typed by the user.
  const [input, setInput] = useState('');

  // CHAT OUTPUT: Stores both user and assistant messages.
  const [messages, setMessages] = useState<Message[]>([]);

  // STATUS: True while Jarvis is preparing a response.
  const [isTyping, setIsTyping] = useState(false);

  // ----------------------------------------------------------
  // 5.2 REFS
  // ----------------------------------------------------------

  // Automatically scroll to the latest message.
  const bottomRef = useRef<HTMLDivElement>(null);

  // Stores the pending response timer.
  const replyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ----------------------------------------------------------
  // 5.3 DERIVED VALUES
  // ----------------------------------------------------------

  // Show greeting and suggestions when there are no messages.
  const isEmpty = messages.length === 0;

  // Enable send button only when input has text and Jarvis is idle.
  const canSend = input.trim().length > 0 && !isTyping;

  // ----------------------------------------------------------
  // 5.4 AUTO SCROLL
  // ----------------------------------------------------------

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    });
  }, [messages, isTyping]);

  // Clear pending timer when the component is removed.
  useEffect(() => {
    return () => {
      if (replyTimer.current) {
        clearTimeout(replyTimer.current);
      }
    };
  }, []);

  // ==========================================================
  // 6. CHAT FUNCTIONS
  // ==========================================================

  // ----------------------------------------------------------
  // 6.1 SEND MESSAGE
  // ----------------------------------------------------------

  function sendMessage(text: string) {
    const messageText = text.trim();

    // Do not send empty messages or multiple messages while typing.
    if (!messageText || isTyping) return;

    // INPUT: Add the user's message to the chat.
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      text: messageText,
    };

    setMessages((previousMessages) => [...previousMessages, userMessage]);

    // Clear the input field.
    setInput('');

    // Show Jarvis typing animation.
    setIsTyping(true);

    // --------------------------------------------------------
    // OUTPUT: Temporary static response.
    // Replace this timer with your LLM API call later.
    // --------------------------------------------------------

    replyTimer.current = setTimeout(() => {
      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: STATIC_REPLY,
      };

      setMessages((previousMessages) => [...previousMessages, assistantMessage]);

      setIsTyping(false);
      replyTimer.current = null;
    }, REPLY_DELAY);
  }

  // ----------------------------------------------------------
  // 6.2 FORM SUBMISSION
  // ----------------------------------------------------------

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    try {
      console.log(input);
      const response = await axios.post(`/api/integrationLLM`, {
        message: input,
      });
      console.log(response.data);
    } catch (error) {
      console.log(error);
      alert(`internal server error`);
    }

    console.log('User Input:', input);

    sendMessage(input);
  };

  // ----------------------------------------------------------
  // 6.3 KEYBOARD HANDLING
  // ----------------------------------------------------------

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();

      // Submit the form using Enter
      event.currentTarget.form?.requestSubmit();
    }
  }

  // ----------------------------------------------------------
  // 6.4 NEW CHAT
  // ----------------------------------------------------------

  function startNewChat() {
    // Cancel any pending response.
    if (replyTimer.current) {
      clearTimeout(replyTimer.current);
      replyTimer.current = null;
    }

    // Reset all chat-related states.
    setMessages([]);
    setInput('');
    setIsTyping(false);
  }

  // ==========================================================
  // 7. UI
  // ==========================================================

  return (
    <div className={`${display.variable} relative flex h-dvh overflow-hidden bg-[#03100b] lg:p-4`}>
      {/* =====================================================
          7.1 BACKGROUND
      ====================================================== */}

      <div className="pointer-events-none absolute inset-0 hidden lg:block">
        <div className="absolute -top-[40vmax] left-1/2 h-[80vmax] w-[80vmax] -translate-x-1/2 animate-drift rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.3),transparent_55%)]" />
      </div>

      {/* =====================================================
          7.2 MAIN CONTAINER
      ====================================================== */}

      <main className="relative flex min-w-0 flex-1 animate-fade-in flex-col overflow-hidden bg-white lg:rounded-[28px] lg:shadow-2xl lg:shadow-black/50">
        {/* Soft green background glow */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.08),transparent_70%)]" />

        {/* =================================================
            7.3 HEADER
        ================================================== */}

        <header className="relative z-20 flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 sm:px-6 sm:py-3">
          {/* Logo and Online status */}

          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg shadow-sm ${GREEN_GRADIENT}`}
            >
              <span className="absolute h-2.5 w-2.5 animate-pulse-ring rounded-full bg-white" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_10px_2px_rgba(255,255,255,0.8)]" />
            </span>

            <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900 sm:text-lg">
              Jarvis
            </h2>

            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/15 min-[400px]:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_1px_rgba(16,185,129,0.7)]" />
              Online
            </span>
          </div>

          {/* Header actions */}

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            {/* New Chat Button */}

            <button
              type="button"
              onClick={startNewChat}
              aria-label="New chat"
              className="group flex h-9 items-center justify-center gap-2 rounded-full bg-[#073d2e] px-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-950/15 transition duration-300 hover:-translate-y-0.5 hover:bg-[#0b6a4f] hover:shadow-lg sm:px-4"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90"
              >
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>

              <span className="hidden sm:inline">New chat</span>
            </button>

            <span className="hidden h-6 w-px bg-slate-200 sm:block" />

            {/* Profile Dropdown */}

            <details className="group relative">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full p-1 transition duration-200 hover:bg-slate-100 group-open:bg-slate-100 group-open:ring-1 group-open:ring-slate-200 sm:pr-3 [&::-webkit-details-marker]:hidden">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm ring-2 ring-white ${GREEN_GRADIENT}`}
                >
                  {USER_NAME.charAt(0)}
                </span>

                <span className="hidden max-w-32 truncate text-sm font-semibold text-slate-800 sm:block">
                  {USER_NAME}
                </span>

                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="hidden h-4 w-4 text-slate-400 transition-transform duration-200 group-open:rotate-180 sm:block"
                >
                  <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </summary>

              {/* Dropdown Content */}

              <div className="absolute right-0 z-50 mt-2 hidden w-[min(16rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-white shadow-xl shadow-emerald-950/10 ring-1 ring-slate-200 group-open:block">
                {/* User Information */}

                <div className={`relative overflow-hidden px-4 py-4 text-white ${GREEN_GRADIENT}`}>
                  <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:24px_24px]" />

                  <div className="relative flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-base font-bold text-[#073d2e]">
                      {USER_NAME.charAt(0)}
                    </span>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{USER_NAME}</p>

                      <p className="text-xs text-emerald-50/70">{PLAN}</p>
                    </div>
                  </div>
                </div>

                {/* Logout Placeholder: Connect your authentication logout function here. */}

                <div className="p-1.5">
                  <button
                    type="button"
                    className="group/logout flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-red-50 hover:text-red-600"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="h-4 w-4 transition-transform duration-200 group-hover/logout:translate-x-0.5"
                    >
                      <path
                        d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l5-5-5-5M15 12H4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Log out
                  </button>
                </div>
              </div>
            </details>
          </div>
        </header>

        {/* =================================================
            7.4 CHAT AREA
        ================================================== */}

        <div className="relative z-10 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6 sm:py-10">
            {/* Empty Chat: Greeting + Suggestions */}

            {isEmpty ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-10">
                {/* Greeting */}

                <div className="animate-fade-up text-center">
                  {/* Animated Orb */}

                  <div className="relative mx-auto mb-6 flex h-16 w-16 items-center justify-center">
                    <span className="absolute inset-0 animate-pulse-ring rounded-full bg-emerald-500/30" />

                    <span className="relative h-12 w-12 animate-float rounded-full bg-[radial-gradient(circle_at_30%_30%,#34d399,#0b6a4f_55%,#05392b)] shadow-[0_10px_40px_-5px_rgba(11,106,79,0.55)]" />
                  </div>

                  <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
                    {GREETING},{' '}
                    <span className="animate-shimmer bg-[linear-gradient(90deg,#0b6a4f,#22a77d,#0d9488,#0b6a4f)] bg-[length:200%_auto] bg-clip-text text-transparent">
                      {USER_NAME}
                    </span>
                  </h1>

                  <p className="mt-3 text-sm text-slate-500 sm:text-base">
                    How can I help you today?
                  </p>
                </div>

                {/* Suggestion Cards */}

                <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                  {SUGGESTIONS.map((suggestion, index) => (
                    <button
                      key={suggestion.title}
                      type="button"
                      onClick={() => sendMessage(suggestion.prompt)}
                      style={{ animationDelay: `${200 + index * 80}ms` }}
                      className="group flex animate-fade-up items-start gap-3 rounded-2xl bg-slate-50 p-4 text-left ring-1 ring-slate-200/70 transition duration-300 hover:-translate-y-0.5 hover:bg-white hover:shadow-lg hover:shadow-emerald-900/5 hover:ring-emerald-600/30"
                    >
                      {/* Suggestion Icon */}

                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#073d2e] text-white transition-transform duration-300 group-hover:scale-105">
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          className="h-4 w-4"
                        >
                          <path
                            d="M7 17L17 7M8 7h9v9"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>

                      {/* Suggestion Text */}

                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900">
                          {suggestion.title}
                        </span>

                        <span className="mt-0.5 line-clamp-2 block text-xs text-slate-500">
                          {suggestion.prompt}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* =================================================
                 CHAT MESSAGES: INPUT + OUTPUT
              ================================================== */

              <div className="space-y-5 sm:space-y-6">
                {messages.map((message) =>
                  message.role === 'user' ? (
                    // INPUT: User message (right side).

                    <div key={message.id} className="flex animate-fade-up justify-end">
                      <p className="max-w-[85%] rounded-2xl rounded-br-md bg-[#073d2e] px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-white shadow-md shadow-emerald-950/15 sm:max-w-[75%] sm:text-base">
                        {message.text}
                      </p>
                    </div>
                  ) : (
                    // OUTPUT: Jarvis response (left side).

                    <div
                      key={message.id}
                      className="flex animate-fade-up items-start gap-2.5 sm:gap-3"
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${AVATAR_GRADIENT} shadow-md shadow-emerald-900/20 sm:h-9 sm:w-9`}
                      >
                        <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.7)]" />
                      </span>

                      <p className="max-w-[85%] rounded-2xl rounded-tl-md bg-slate-100 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-800 sm:max-w-[75%] sm:text-base">
                        {message.text}
                      </p>
                    </div>
                  )
                )}

                {/* Jarvis Typing Animation */}

                {isTyping && (
                  <div className="flex animate-fade-up items-start gap-2.5 sm:gap-3">
                    <span
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${AVATAR_GRADIENT} shadow-md shadow-emerald-900/20 sm:h-9 sm:w-9`}
                    >
                      <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.7)]" />
                    </span>

                    <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-md bg-slate-100 px-4 py-3.5">
                      {[0, 150, 300].map((delay) => (
                        <span
                          key={delay}
                          style={{ animationDelay: `${delay}ms` }}
                          className="h-2 w-2 animate-bounce rounded-full bg-emerald-600/60"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Auto Scroll Target */}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* =================================================
            7.5 MESSAGE INPUT
        ================================================== */}

        <div className="relative z-10 px-3 pt-2 pb-3 sm:px-6 sm:pb-5">
          <form onSubmit={handleSubmit}>
            {/* Input Container */}

            <div className="flex items-end gap-2 rounded-2xl border border-transparent bg-slate-100 p-2 pl-4 transition duration-300 focus-within:border-emerald-600 focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(5,150,105,0.12)] hover:bg-slate-200/60">
              {/* USER INPUT */}

              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask Jarvis anything…"
                aria-label="Message Jarvis"
                className="field-sizing-content max-h-40 min-h-6 flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 sm:text-base"
              />

              {/* SEND BUTTON */}

              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#073d2e] text-white shadow-lg shadow-emerald-900/25 transition duration-200 hover:-translate-y-0.5 hover:bg-[#0a5240] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none disabled:hover:translate-y-0"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className="h-4 w-4"
                >
                  <path d="M7 17L17 7M8 7h9v9" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>

            {/* Disclaimer */}

            <p className="mt-2 text-center text-[11px] text-slate-400">
              Jarvis can make mistakes. Check important info.
            </p>
          </form>
        </div>
      </main>
    </div>
  );
}
