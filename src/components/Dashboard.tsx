"use client";

// ============================================================
// 1. IMPORTS
// ============================================================

import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { display } from "@/lib/fonts";
import axios from "axios";
import { useRouter } from "next/navigation";
import JarvisVoice from "./wakeJarvis";
// ============================================================
// 2. STATIC DATA
// ============================================================

const USER_NAME = "Deepanshu Arya";
const GREETING = "Good afternoon";
const PLAN = "Free plan";

const SUGGESTIONS = [
  {
    title: "Explain a concept",
    prompt: "Explain machine learning like I'm 10 years old.",
  },
  {
    title: "Write code",
    prompt: "Write a JavaScript function to reverse a string.",
  },
  {
    title: "Plan my day",
    prompt: "Help me plan a productive day with 3 tasks.",
  },
  {
    title: "Get ideas",
    prompt: "Give me 5 creative project ideas for a portfolio.",
  },
];

// ============================================================
// 3. TYPES
// ============================================================

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
};

// Render common Markdown patterns without adding another package.
function renderInline(text: string): ReactNode[] {
  const tokenPattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  return text
    .split(tokenPattern)
    .filter(Boolean)
    .map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={index} className="font-semibold text-slate-900">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code
            key={index}
            className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[0.88em] text-emerald-900"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }
      return <Fragment key={index}>{part}</Fragment>;
    });
}

function FormattedMessage({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let code: string[] = [];
  let inCode = false;
  let codeLanguage = "";

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(
        <p key={`p-${blocks.length}`} className="mb-3 last:mb-0">
          {paragraph.map((line, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {renderInline(line)}
            </Fragment>
          ))}
        </p>,
      );
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list.length) {
      blocks.push(
        <ul
          key={`ul-${blocks.length}`}
          className="mb-3 list-disc space-y-1 pl-5 last:mb-0"
        >
          {list.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };

  lines.forEach((line) => {
    if (line.trim().startsWith("```")) {
      if (!inCode) {
        flushParagraph();
        flushList();
        inCode = true;
        codeLanguage = line.trim().slice(3).trim();
      } else {
        blocks.push(
          <div
            key={`code-${blocks.length}`}
            className="mb-3 min-w-0 overflow-hidden rounded-xl border border-slate-700/70 bg-[#0b1720] last:mb-0"
          >
            {codeLanguage && (
              <div className="border-b border-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {codeLanguage}
              </div>
            )}
            <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-6 text-emerald-50 sm:p-4 sm:text-[13px]">
              <code>{code.join("\n")}</code>
            </pre>
          </div>,
        );
        code = [];
        codeLanguage = "";
        inCode = false;
      }
      return;
    }
    if (inCode) {
      code.push(line);
      return;
    }
    if (!line.trim()) {
      flushParagraph();
      flushList();
      return;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const Tag =
        heading[1].length === 1 ? "h2" : heading[1].length === 2 ? "h3" : "h4";
      blocks.push(
        <Tag
          key={`h-${blocks.length}`}
          className="mb-2 mt-4 text-base font-bold text-slate-900 first:mt-0 sm:text-lg"
        >
          {renderInline(heading[2])}
        </Tag>,
      );
      return;
    }
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.+)$/);
    if (bullet) {
      flushParagraph();
      list.push(bullet[1]);
      return;
    }
    flushList();
    paragraph.push(line);
  });

  if (inCode) {
    blocks.push(
      <div
        key={`code-${blocks.length}`}
        className="mb-3 overflow-hidden rounded-xl bg-[#0b1720]"
      >
        <pre className="max-w-full overflow-x-auto p-3 text-[12px] leading-6 text-emerald-50 sm:p-4 sm:text-[13px]">
          <code>{code.join("\n")}</code>
        </pre>
      </div>,
    );
  }
  flushParagraph();
  flushList();
  return (
    <div className="min-w-0 text-sm leading-7 text-slate-700 [overflow-wrap:anywhere] sm:text-[15px]">
      {blocks}
    </div>
  );
}

function getAssistantText(data: unknown): string {
  if (typeof data === "string" && data.trim()) return data.trim();

  if (data && typeof data === "object") {
    const value = data as Record<string, unknown>;

    // Prefer fields that contain generated AI output.
    // Check "message" last because it may only contain a status message.
    const contentKeys = [
      "text",
      "answer",
      "content",
      "output",
      "response",
      "result",
      "datas",
      "data",
      "message",
    ];

    for (const key of contentKeys) {
      const candidate = value[key];

      if (typeof candidate === "string" && candidate.trim()) {
        const normalized = candidate.trim();

        if (
          key === "message" &&
          /^(success(fully)?( done)?|ok|done|request successful)$/i.test(
            normalized,
          )
        ) {
          continue;
        }

        return normalized;
      }

      if (candidate && typeof candidate === "object") {
        const nested = getAssistantText(candidate);
        if (nested) return nested;
      }
    }
  }

  return "The API returned a response, but no AI text was found. Check the response structure in your browser console.";
}

// ============================================================
// 4. STYLING CONSTANTS
// ============================================================

const GREEN_GRADIENT =
  "bg-[radial-gradient(120%_120%_at_0%_0%,#22a77d_0%,#0b6a4f_50%,#05392b_100%)]";

const AVATAR_GRADIENT =
  "bg-[radial-gradient(circle_at_30%_30%,#34d399,#0b6a4f_55%,#05392b)]";

// ============================================================
// 5. DASHBOARD COMPONENT
// ============================================================

export default function Dashboard() {
  const router = useRouter();
  // ----------------------------------------------------------
  // 5.1 STATE MANAGEMENT
  // ----------------------------------------------------------

  // INPUT: Text currently typed by the user.
  const [input, setInput] = useState("");

  // THEME: Remember the user's selected theme between visits.
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("jarvis-theme");
    setIsDark(savedTheme === "dark");
  }, []);

  // CHAT OUTPUT: Stores both user and assistant messages.
  const [messages, setMessages] = useState<Message[]>([]);

  // STATUS: True while Jarvis is preparing a response.
  const [isTyping, setIsTyping] = useState(false);

  // ----------------------------------------------------------
  // 5.2 REFS
  // ----------------------------------------------------------

  // Automatically scroll to the latest message.
  const bottomRef = useRef<HTMLDivElement>(null);

  // Prevent duplicate requests and keep the voice callback stable.
  const isTypingRef = useRef(false);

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
      behavior: "smooth",
      block: "end",
    });
  }, [messages, isTyping]);

  // ==========================================================
  // 6. CHAT FUNCTIONS
  // ==========================================================

  // ----------------------------------------------------------
  // 6.1 SEND MESSAGE + API RESPONSE
  // ----------------------------------------------------------

  const sendMessage = useCallback(
    async (text: string): Promise<string | null> => {
      const messageText = text.trim();

      // The ref prevents overlapping typed and voice requests without
      // changing the callback identity on every render.
      if (!messageText || isTypingRef.current) return null;

      isTypingRef.current = true;

      const userMessage: Message = {
        id: crypto.randomUUID(),
        role: "user",
        text: messageText,
      };

      setMessages((previousMessages) => [...previousMessages, userMessage]);
      setInput("");
      setIsTyping(true);

      try {
        const response = await axios.post("/api/integrationLLM", {
          message: messageText,
        });

        const assistantMessage: Message = {
          id: crypto.randomUUID(),
          role: "assistant",
          text: getAssistantText(response.data),
        };

        setMessages((previousMessages) => [
          ...previousMessages,
          assistantMessage,
        ]);

        // Return the actual LLM response so JarvisVoice can speak it.
        return assistantMessage.text;
      } catch (error) {
        console.error("Jarvis API error:", error);

        const errorMessage = axios.isAxiosError(error)
          ? error.response?.data?.error?.message ||
            error.response?.data?.message ||
            error.message
          : "Something went wrong. Please try again.";

        setMessages((previousMessages) => [
          ...previousMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: `Sorry, I couldn't complete that request.\n\n**Error:** ${errorMessage}`,
          },
        ]);

        return null;
      } finally {
        isTypingRef.current = false;
        setIsTyping(false);
      }
    },
    [],
  );

  // ----------------------------------------------------------
  // 6.2 FORM SUBMISSION
  // ----------------------------------------------------------

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(input);
  };

  // ----------------------------------------------------------
  // 6.3 KEYBOARD HANDLING
  // ----------------------------------------------------------

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();

      // Submit the form using Enter
      event.currentTarget.form?.requestSubmit();
    }
  }

  // ----------------------------------------------------------
  // 6.4 NEW CHAT
  // ----------------------------------------------------------

  function startNewChat() {
    // Reset all chat-related states.
    setMessages([]);
    setInput("");
    setIsTyping(false);
  }

  const handleLogout = async () => {
    try {
      const response = await axios.post(`/api/auth/logout`);
      router.push(`/auth/login`);
    } catch (error) {
      console.log(error);
      alert(`internal server errror`);
    }
  };

  // ==========================================================
  // 7. UI
  // ==========================================================

  return (
    <div
      className={`${display.variable} ${isDark ? "jarvis-dark" : ""} relative flex h-[100dvh] min-h-0 overflow-hidden bg-[#03100b] lg:p-4`}
    >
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

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={() => {
                setIsDark((current) => {
                  const nextTheme = !current;
                  window.localStorage.setItem("jarvis-theme", nextTheme ? "dark" : "light");
                  return nextTheme;
                });
              }}
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              aria-pressed={isDark}
              title={isDark ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-600/20 bg-emerald-50 text-emerald-800 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-emerald-100 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              {isDark ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="h-[18px] w-[18px]">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" strokeLinecap="round" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="h-[18px] w-[18px]">
                  <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.6 8.6 0 1 0 20.5 14.2Z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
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
                  <path
                    d="M6 9l6 6 6-6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </summary>

              {/* Dropdown Content */}

              <div className="absolute right-0 z-50 mt-2 hidden w-[min(16rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl bg-white shadow-xl shadow-emerald-950/10 ring-1 ring-slate-200 group-open:block">
                {/* User Information */}

                <div
                  className={`relative overflow-hidden px-4 py-4 text-white ${GREEN_GRADIENT}`}
                >
                  <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:24px_24px]" />

                  <div className="relative flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-base font-bold text-[#073d2e]">
                      {USER_NAME.charAt(0)}
                    </span>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {USER_NAME}
                      </p>

                      <p className="text-xs text-emerald-50/70">{PLAN}</p>
                    </div>
                  </div>
                </div>

                {/* Logout Placeholder: Connect your authentication logout function here. */}

                <div className="p-1.5">
                  <button
                    type="button"
                    className="group/logout flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-red-50 hover:text-red-600"
                    onClick={handleLogout}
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

        <div className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-3 py-5 sm:px-6 sm:py-10">
            {/* Empty Chat: Greeting + Suggestions */}

            {isEmpty ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-7 py-6 sm:gap-10">
                {/* Greeting */}

                <div className="animate-fade-up text-center">
                  {/* Animated Orb */}

                  <div className="relative mx-auto mb-6 flex h-16 w-16 items-center justify-center">
                    <span className="absolute inset-0 animate-pulse-ring rounded-full bg-emerald-500/30" />

                    <span className="relative h-12 w-12 animate-float rounded-full bg-[radial-gradient(circle_at_30%_30%,#34d399,#0b6a4f_55%,#05392b)] shadow-[0_10px_40px_-5px_rgba(11,106,79,0.55)]" />
                  </div>

                  <h1 className="font-[family-name:var(--font-display)] break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
                    {GREETING},{" "}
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
                  message.role === "user" ? (
                    // INPUT: User message (right side).

                    <div
                      key={message.id}
                      className="flex animate-fade-up justify-end"
                    >
                      <p className="max-w-[88%] min-w-0 rounded-2xl rounded-br-md bg-[#073d2e] px-4 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-white shadow-md shadow-emerald-950/15 sm:max-w-[78%] sm:text-base">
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

                      <div className="min-w-0 max-w-[calc(100%-2.75rem)] rounded-2xl rounded-tl-md bg-slate-50 px-4 py-3 ring-1 ring-slate-200/80 shadow-sm sm:max-w-[82%] sm:px-5 sm:py-4">
                        <FormattedMessage text={message.text} />
                      </div>
                    </div>
                  ),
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

        <div className="relative z-10 shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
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
                className="field-sizing-content max-h-40 min-h-6 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 sm:text-base"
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
                  <path
                    d="M7 17L17 7M8 7h9v9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <JarvisVoice onSendMessage={sendMessage} />
            </div>

            {/* Disclaimer */}

            <p className="mt-2 text-center text-[11px] text-slate-400">
              Jarvis can make mistakes. Check important info.
            </p>
          </form>
        </div>
      </main>

      {/* Dark theme overrides: preserves the existing layout and component styling. */}
      <style jsx global>{`
        .jarvis-dark {
          color-scheme: dark;
        }

        .jarvis-dark main {
          background: #070b09 !important;
          color: #e5eee9;
          box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55);
        }

        .jarvis-dark main > div[class*="radial-gradient"] {
          opacity: 0.55;
        }

        .jarvis-dark header {
          background: #090f0c;
          border-color: #1b3027 !important;
        }

        .jarvis-dark .text-slate-900,
        .jarvis-dark .text-slate-800,
        .jarvis-dark .text-slate-700 {
          color: #e4eee8 !important;
        }

        .jarvis-dark .text-slate-500,
        .jarvis-dark .text-slate-400 {
          color: #91a69a !important;
        }

        .jarvis-dark [class~="bg-white"],
        .jarvis-dark [class~="bg-slate-50"] {
          background-color: #101a14 !important;
        }

        .jarvis-dark [class~="bg-slate-100"],
        .jarvis-dark [class*="bg-slate-200/"] {
          background-color: #17231b !important;
        }

        .jarvis-dark [class*="border-slate-"] {
          border-color: #263b2e !important;
        }

        .jarvis-dark [class*="ring-slate-"] {
          --tw-ring-color: #263b2e !important;
        }

        .jarvis-dark [class*="hover:bg-slate-"]:hover,
        .jarvis-dark [class*="group-open:bg-slate-"] {
          background-color: #1b2b21 !important;
        }

        .jarvis-dark [class*="focus-within:bg-white"]:focus-within {
          background-color: #111c15 !important;
        }

        .jarvis-dark textarea {
          color: #edf7f0 !important;
          caret-color: #34d399;
        }

        .jarvis-dark textarea::placeholder {
          color: #71877a !important;
        }

        .jarvis-dark .jarvis-theme-toggle {
          background: #10271b;
          color: #6ee7b7;
          border-color: rgba(52, 211, 153, 0.35);
        }

        .jarvis-dark button[aria-label="Switch to light theme"] {
          background: #10271b !important;
          color: #6ee7b7 !important;
          border-color: rgba(52, 211, 153, 0.35) !important;
        }

        .jarvis-dark button[aria-label="Switch to light theme"]:hover {
          background: #183b29 !important;
        }

        .jarvis-dark strong {
          color: #f0fff5;
        }

        .jarvis-dark code:not(pre code) {
          background: #193426 !important;
          color: #86efac !important;
        }

        .jarvis-dark input,
        .jarvis-dark textarea {
          color-scheme: dark;
        }

        .jarvis-dark [class*="shadow-"] {
          --tw-shadow-color: rgba(0, 0, 0, 0.35);
        }
      `}</style>
    </div>
  );
}
