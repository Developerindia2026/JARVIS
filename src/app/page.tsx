'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import ChatInput from '@/components/chat/ChatInput';
import ChatMessage, { TypingIndicator } from '@/components/chat/ChatMessage';
import Greeting from '@/components/chat/Greeting';
import Sidebar from '@/components/chat/Sidebar';
import { display } from '@/lib/fonts';
import {
  SAMPLE_HISTORY,
  SAMPLE_MESSAGES,
  SUGGESTIONS,
  USER_NAME,
  createId,
  getAssistantReply,
  type Message,
} from '@/lib/chat';

/**
 * Main chat screen ( / )
 * ----------------------
 * Layout:  [ Sidebar ] [ Header / Messages / Input ]
 *
 * State lives here and is passed down to small components in
 * src/components/chat. The backend call lives in src/lib/chat.ts.
 */
export default function Home() {
  /* ───────────── State ───────────── */
  const [messages, setMessages] = useState<Message[]>(SAMPLE_MESSAGES); // all chat bubbles
  const [input, setInput] = useState(''); // text in the message box
  const [isLoading, setIsLoading] = useState(false); // waiting for Jarvis?
  const [isSidebarOpen, setIsSidebarOpen] = useState(false); // mobile drawer

  const router = useRouter(); // used to redirect after logout

  // Invisible div at the end of the list – we scroll to it on every new message
  const bottomRef = useRef<HTMLDivElement>(null);

  const isEmpty = messages.length === 0;

  /* ───────────── Effects ───────────── */

  // Auto-scroll to the newest message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isLoading]);

  /* ───────────── Handlers ───────────── */

  /** Adds one message to the end of the list. */
  function addMessage(message: Message) {
    setMessages((previous) => [...previous, message]);
  }

  /**
   * Sends a message and waits for Jarvis's reply.
   * @param text optional – used by suggestion cards; otherwise the input box text is sent
   */
  async function handleSend(text?: string) {
    const content = (text ?? input).trim();
    if (!content || isLoading) return;

    // 1. Show the user's message right away
    addMessage({ id: createId(), role: 'user', content });
    setInput('');
    setIsLoading(true);

    try {
      // 2. Ask the backend (mock for now – see getAssistantReply in src/lib/chat.ts)
      const reply = await getAssistantReply(content);
      addMessage({ id: createId(), role: 'assistant', content: reply });
    } catch (error) {
      // 3. Something went wrong – log it and show a red bubble
      console.error('[chat] failed to get reply:', error);
      addMessage({
        id: createId(),
        role: 'assistant',
        content: 'Sorry, something went wrong. Please try again.',
        isError: true,
      });
    } finally {
      setIsLoading(false);
    }
  }

  /**
   * Logs the user out and sends them to the login page.
   * 🔌 BACKEND: before redirecting, call your logout API / clear the token, e.g.
   *   await fetch("/api/auth/logout", { method: "POST" });
   */
  const handleLogout = async () => {
    try {
      const response = await axios.post(`api/auth/logout`);
      router.push('/auth/login');
    } catch (error) {
      console.log(error);
      alert(`somthing went wrong`);
    }
  };

  /** Clears the conversation and shows the greeting screen. */
  function handleNewChat() {
    setMessages([]);
    setInput('');
    setIsSidebarOpen(false);
  }

  /* ───────────── UI ───────────── */
  return (
    /* Dark glowing frame (desktop) – same look as the login/signup background */
    <div className={`${display.variable} relative flex h-dvh overflow-hidden bg-[#03100b] lg:p-4`}>
      <div className="pointer-events-none absolute inset-0 hidden lg:block">
        <div className="absolute -top-[40vmax] left-1/2 h-[80vmax] w-[80vmax] -translate-x-1/2 animate-drift rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.3),transparent_55%)]" />
      </div>

      {/* White card holding sidebar + chat (full screen on mobile) */}
      <div className="relative flex min-w-0 flex-1 animate-fade-in overflow-hidden bg-white lg:gap-2 lg:rounded-[28px] lg:p-2 lg:shadow-2xl lg:shadow-black/50">
        <Sidebar
          history={SAMPLE_HISTORY}
          activeId={isEmpty ? null : SAMPLE_HISTORY[0].id}
          userName={USER_NAME}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          onNewChat={handleNewChat}
          onLogout={handleLogout}
        />

        <main className="relative flex min-w-0 flex-1 flex-col">
          {/* Very soft green glow at the top of the chat area */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.08),transparent_70%)]" />

          {/* ── Header ── */}
          <header className="relative z-10 flex items-center justify-between border-b border-slate-100 px-3 py-3 sm:px-6">
            <div className="flex items-center gap-2">
              {/* Menu button – mobile only */}
              <button
                onClick={() => setIsSidebarOpen(true)}
                aria-label="Open sidebar"
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-5 w-5"
                >
                  <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
                </svg>
              </button>
              <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
                Jarvis
              </h2>
              <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-600/15">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_1px_rgba(16,185,129,0.7)]" />
                Online
              </span>
            </div>

            {/* New chat – mobile only (desktop has it in the sidebar) */}
            <button
              onClick={handleNewChat}
              aria-label="New chat"
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
            </button>
          </header>

          {/* ── Messages (scrollable) ── */}
          <div className="relative z-10 flex-1 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6 sm:py-10">
              {isEmpty ? (
                /* Empty chat → big greeting + suggestion cards */
                <div className="flex flex-1 flex-col items-center justify-center gap-10">
                  <Greeting name={USER_NAME} />

                  <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
                    {SUGGESTIONS.map((suggestion, index) => (
                      <button
                        key={suggestion.title}
                        onClick={() => handleSend(suggestion.prompt)}
                        style={{ animationDelay: `${200 + index * 80}ms` }}
                        className="group flex animate-fade-up items-start gap-3 rounded-2xl bg-slate-50 p-4 text-left ring-1 ring-slate-200/70 transition duration-300 hover:-translate-y-0.5 hover:bg-white hover:shadow-lg hover:shadow-emerald-900/5 hover:ring-emerald-600/30"
                      >
                        {/* white icon tile, like the auth feature list */}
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
                /* Ongoing chat → small greeting + messages */
                <>
                  <div className="mb-10">
                    <Greeting name={USER_NAME} compact />
                  </div>

                  <div className="space-y-6">
                    {messages.map((message) => (
                      <ChatMessage key={message.id} message={message} />
                    ))}
                    {isLoading && <TypingIndicator />}
                  </div>
                </>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* ── Input ── */}
          <div className="relative z-10 px-3 pt-2 pb-3 sm:px-6 sm:pb-5">
            <ChatInput
              value={input}
              onChange={setInput}
              onSend={() => handleSend()}
              isLoading={isLoading}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
