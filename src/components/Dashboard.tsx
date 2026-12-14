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
import JarvisVoice from "./wakeJarvis";
import FileUpload from "./fileUpload";
import { getGreeting } from "@/lib/greeting";
// ============================================================
// 2. STATIC DATA
// ============================================================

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

// Animated Jarvis core: pure CSS, spins faster while busy.
function JarvisCore({
  className = "",
  busy = false,
}: {
  className?: string;
  busy?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`jv-core ${busy ? "jv-busy" : ""} ${className}`}
    >
      <i />
      <i />
      <i />
    </span>
  );
}

// ============================================================
// 5. DASHBOARD COMPONENT
// ============================================================

export default function Dashboard() {
  // ----------------------------------------------------------
  // 5.1 STATE MANAGEMENT
  // ----------------------------------------------------------

  // INPUT: Text currently typed by the user.
  const [input, setInput] = useState("");

  // USER: Name of the signed-in user, loaded from MongoDB via /api/greet.
  const [userName, setUserName] = useState("");
  // GREETING: Based on the user's local time, so it is set in the browser.
  const [greeting, setGreeting] = useState("Hello");

  useEffect(() => {
    const controller = new AbortController();

    axios
      .get<{ data?: string }>("/api/greet", { signal: controller.signal })
      .then((response) => {
        setGreeting(getGreeting());
        setUserName(response.data.data ?? "");
      })
      .catch((error) => {
        if (axios.isCancel(error)) return;
        setGreeting(getGreeting());
        // Token missing, expired or user deleted: go back to login
        if (axios.isAxiosError(error) && [401, 404].includes(error.response?.status ?? 0)) {
          window.location.replace("/auth/login");
          return;
        }
        console.error("[greet] could not load the user name:", error);
      });

    return () => controller.abort();
  }, []);

  // THEME: Remember the user's selected theme between visits.
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    // Read the saved theme after hydration (localStorage does not exist on the server)
    const frame = window.requestAnimationFrame(() => {
      setIsDark(window.localStorage.getItem("jarvis-theme") === "dark");
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // CHAT OUTPUT: Stores both user and assistant messages.
  const [messages, setMessages] = useState<Message[]>([]);

  // STATUS: True while Jarvis is preparing a response.
  const [isTyping, setIsTyping] = useState(false);

  //file upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // ----------------------------------------------------------
  // 5.2 REFS
  // ----------------------------------------------------------

  // Automatically scroll to the latest message.
  const bottomRef = useRef<HTMLDivElement>(null);

  // Prevent duplicate requests and keep the voice callback stable.
  const isTypingRef = useRef(false);

  // Lets "New chat" discard a reply that is still on its way.
  const chatIdRef = useRef(0);

  // ----------------------------------------------------------
  // 5.3 DERIVED VALUES
  // ----------------------------------------------------------

  // Show greeting and suggestions when there are no messages.
  const isEmpty = messages.length === 0;

  // Enable send button only when input has text and Jarvis is idle.
  const canSend =
    (input.trim().length > 0 || selectedFile !== null) && !isTyping;

  // ----------------------------------------------------------
  // 5.4 AUTO SCROLL
  // ----------------------------------------------------------

  useEffect(() => {
    if (messages.length === 0) return;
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
    async (text: string, attachment?: File | null): Promise<string | null> => {
      const messageText = text.trim();

      if ((!messageText && !attachment) || isTypingRef.current) {
        return null;
      }

      isTypingRef.current = true;
      const chatId = chatIdRef.current;

      setMessages((previous) => [
        ...previous,
        {
          id: crypto.randomUUID(),
          role: "user",
          text: attachment
            ? `${messageText || "Please analyse this document"}\n\n📎 ${attachment.name}`
            : messageText,
        },
      ]);

      setInput("");
      setIsTyping(true);

      try {
        let documentId: string | undefined;

        // Upload document first
        if (attachment) {
          const formData = new FormData();
          formData.append("file", attachment);

          const uploadResponse = await axios.post("/api/rag/upload", formData);

          documentId = uploadResponse.data.documentId;
        }

        // Send question to existing JARVIS API
        const response = await axios.post("/api/integrationLLM", {
          message: messageText || "Analyse the uploaded document.",
          documentId,
        });

        const assistantMessage = {
          id: crypto.randomUUID(),
          role: "assistant" as const,
          text: getAssistantText(response.data),
        };

        if (chatId !== chatIdRef.current) return null;
        setMessages((previous) => [...previous, assistantMessage]);
        setSelectedFile(null);

        return assistantMessage.text;
      } catch (error) {
        console.error("JARVIS API error:", error);
        if (chatId !== chatIdRef.current) return null;

        const errorMessage = axios.isAxiosError(error)
          ? error.response?.data?.message || error.message
          : "Something went wrong.";

        setMessages((previous) => [
          ...previous,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            text: `Sorry, I couldn't process your request.\n\nError: ${errorMessage}`,
          },
        ]);

        return null;
      } finally {
        if (chatId === chatIdRef.current) {
          isTypingRef.current = false;
          setIsTyping(false);
        }
      }
    },
    [],
  );

  // ----------------------------------------------------------
  // 6.2 FORM SUBMISSION
  // ----------------------------------------------------------

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(input, selectedFile);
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
    chatIdRef.current += 1;
    isTypingRef.current = false;
    setSelectedFile(null);
    setMessages([]);
    setInput("");
    setIsTyping(false);
  }

  const handleLogout = async () => {
    try {
      await axios.post(`/api/auth/logout`);
      // Full navigation so the proxy sees the cleared cookie (a cached
      // client-side route could otherwise bounce back to the dashboard).
      window.location.replace(`/auth/login`);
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
        <div className="jv-aurora -left-[20vmax] -top-[30vmax]" />
        <div className="jv-aurora jv-aurora-2 -bottom-[30vmax] -right-[20vmax]" />
      </div>

      {/* =====================================================
          7.2 MAIN CONTAINER
      ====================================================== */}

      <main className="relative flex min-w-0 flex-1 jv-fade flex-col overflow-hidden bg-white lg:rounded-[28px] lg:shadow-2xl lg:shadow-black/50">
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
                  window.localStorage.setItem(
                    "jarvis-theme",
                    nextTheme ? "dark" : "light",
                  );
                  return nextTheme;
                });
              }}
              aria-label={
                isDark ? "Switch to light theme" : "Switch to dark theme"
              }
              aria-pressed={isDark}
              title={isDark ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-600/20 bg-emerald-50 text-emerald-800 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-emerald-100 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              {isDark ? (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  className="h-[18px] w-[18px]"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path
                    d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  className="h-[18px] w-[18px]"
                >
                  <path
                    d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.6 8.6 0 1 0 20.5 14.2Z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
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
                  {userName.charAt(0).toUpperCase()}
                </span>

                <span className="hidden max-w-32 truncate text-sm font-semibold text-slate-800 sm:block">
                  {userName}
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
                      {userName.charAt(0).toUpperCase()}
                    </span>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {userName}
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

        <div className="relative z-10 h-0.5 shrink-0 overflow-hidden">
          {isTyping && <div className="jv-scan" />}
        </div>

        {/* =================================================
            7.4 CHAT AREA
        ================================================== */}

        <div className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-3 py-5 sm:px-6 sm:py-8 xl:max-w-4xl 2xl:max-w-5xl">
            {/* Empty Chat: Greeting + Suggestions */}

            {isEmpty ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-7 py-6 sm:gap-10">
                {/* Greeting */}

                <div className="jv-in text-center">
                  <JarvisCore className="jv-hero mx-auto mb-6" />

                  <h1 className="font-[family-name:var(--font-display)] break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
                    {greeting}{userName ? "," : ""}{" "}
                    <span className="jv-shimmer bg-[linear-gradient(90deg,#0b6a4f,#22a77d,#0d9488,#0b6a4f)] bg-[length:200%_auto] bg-clip-text text-transparent">
                      {userName}
                    </span>
                  </h1>

                  <p className="mt-3 text-sm text-slate-500 sm:text-base">
                    How can I help you today?
                  </p>
                </div>

                {/* Suggestion Cards */}

                <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {SUGGESTIONS.map((suggestion, index) => (
                    <button
                      key={suggestion.title}
                      type="button"
                      onClick={() => sendMessage(suggestion.prompt)}
                      style={{ animationDelay: `${200 + index * 80}ms` }}
                      className="jv-in jv-card group flex items-start gap-3 xl:flex-col rounded-2xl bg-slate-50 p-4 text-left ring-1 ring-slate-200/70 transition duration-300 hover:-translate-y-0.5 hover:bg-white hover:shadow-lg hover:shadow-emerald-900/5 hover:ring-emerald-600/30"
                    >
                      {/* Suggestion Icon */}

                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#073d2e] text-white transition-transform duration-300 group-hover:rotate-45 group-hover:scale-110">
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
                      className="jv-in jv-from-right flex justify-end"
                    >
                      <p className="max-w-[88%] min-w-0 rounded-2xl rounded-br-md bg-[#073d2e] px-4 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap text-white shadow-md shadow-emerald-950/15 sm:max-w-[78%] sm:text-base">
                        {message.text}
                      </p>
                    </div>
                  ) : (
                    // OUTPUT: Jarvis response (left side).

                    <div
                      key={message.id}
                      className="jv-in jv-from-left flex items-start gap-2.5 sm:gap-3"
                    >
                      <JarvisCore className="mt-0.5 h-8 w-8 sm:h-9 sm:w-9" />

                      <div className="min-w-0 max-w-[calc(100%-2.75rem)] rounded-2xl rounded-tl-md bg-slate-50 px-4 py-3 ring-1 ring-slate-200/80 shadow-sm sm:max-w-[82%] sm:px-5 sm:py-4">
                        <FormattedMessage text={message.text} />
                      </div>
                    </div>
                  ),
                )}

                {/* Jarvis Typing Animation */}

                {isTyping && (
                  <div role="status" className="jv-in flex items-center gap-3">
                    <JarvisCore busy className="h-9 w-9" />
                    <div className="flex h-10 items-center gap-1 rounded-2xl bg-slate-100 px-4">
                      {[0, 1, 2, 3, 4].map((bar) => (
                        <span
                          key={bar}
                          style={{ animationDelay: `${bar * 110}ms` }}
                          className="jv-bar"
                        />
                      ))}
                      <span className="ml-2 text-xs text-slate-500">
                        Thinking
                      </span>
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
          <form
            onSubmit={handleSubmit}
            className="mx-auto w-full max-w-3xl xl:max-w-4xl 2xl:max-w-5xl"
          >
            <div className="relative flex w-full min-w-0 items-end gap-1.5 rounded-2xl border border-transparent bg-slate-100 p-2 pl-2 transition duration-300 hover:bg-slate-200/60 focus-within:border-emerald-600 focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(5,150,105,0.12)] sm:gap-2 sm:pl-4">
              {/* FILE UPLOAD */}
              <div className="relative shrink-0">
                <FileUpload
                  file={selectedFile}
                  onFileChange={setSelectedFile}
                />
              </div>

              {/* USER INPUT */}
              <textarea
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask Jarvis anything..."
                aria-label="Message Jarvis"
                className="field-sizing-content max-h-40 min-h-6 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 sm:text-base"
              />

              {/* SEND BUTTON */}
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                className="jv-send flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#073d2e] text-white shadow-lg shadow-emerald-900/25 transition duration-200 hover:-translate-y-0.5 hover:bg-[#0a5240] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none disabled:hover:translate-y-0"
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

              {/* VOICE BUTTON */}
              <div className="shrink-0">
                <JarvisVoice onSendMessage={sendMessage} />
              </div>
            </div>

            {/* DISCLAIMER */}
            <p className="mt-2 text-center text-[11px] text-slate-400">
              Jarvis can make mistakes. Check important info.
            </p>
          </form>
        </div>
      </main>
</div>
  );
}
