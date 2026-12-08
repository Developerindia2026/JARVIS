"use client";

import type { FormEvent, KeyboardEvent } from "react";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** true while waiting for a reply – blocks sending again */
  isLoading: boolean;
}

/** Message box at the bottom. Enter = send, Shift + Enter = new line. */
export default function ChatInput({ value, onChange, onSend, isLoading }: ChatInputProps) {
  const canSend = value.trim().length > 0 && !isLoading;

  function handleSubmit(event: FormEvent) {
    event.preventDefault(); // stop the page from reloading
    if (canSend) onSend();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) onSend();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl">
      {/* Soft grey box like the auth inputs – turns white with a green ring on focus */}
      <div className="flex items-end gap-2 rounded-2xl border border-transparent bg-slate-100 p-2 pl-4 transition duration-300 hover:bg-slate-200/60 focus-within:border-emerald-600 focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(5,150,105,0.12)]">
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder="Ask Jarvis anything…"
          aria-label="Message Jarvis"
          className="field-sizing-content max-h-40 min-h-6 flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 sm:text-base"
        />

        {/* Dark green round button, same as the auth "Sign in" button */}
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className="group flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#073d2e] text-white shadow-lg shadow-emerald-900/25 transition duration-200 hover:-translate-y-0.5 hover:bg-[#0a5240] active:translate-y-0 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none disabled:hover:translate-y-0"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4 transition-transform duration-300 group-enabled:group-hover:translate-x-0.5 group-enabled:group-hover:-translate-y-0.5">
            <path d="M7 17L17 7M8 7h9v9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <p className="mt-2 text-center text-[11px] text-slate-400">Jarvis can make mistakes. Check important info.</p>
    </form>
  );
}
