"use client";

import Link from "next/link";
import type { ChatHistoryItem } from "@/lib/chat";

interface SidebarProps {
  history: ChatHistoryItem[];
  activeId: string | null;
  userName: string;
  /** Mobile only: whether the drawer is open */
  isOpen: boolean;
  onClose: () => void;
  onNewChat: () => void;
  onLogout: () => void;
}

/**
 * Green gradient sidebar (same style as the login/signup panel).
 * - Desktop (lg+): always visible inside the white card.
 * - Mobile/tablet: slides in from the left as a drawer.
 */
export default function Sidebar({ history, activeId, userName, isOpen, onClose, onNewChat, onLogout }: SidebarProps) {
  return (
    <>
      {/* Dark overlay behind the drawer (mobile only) */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={`fixed inset-0 z-30 bg-black/50 backdrop-blur-sm transition-opacity duration-300 lg:hidden ${
          isOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col overflow-hidden bg-[radial-gradient(120%_70%_at_0%_0%,#22a77d_0%,#0b6a4f_45%,#05392b_100%)] text-white transition-transform duration-300 ease-out lg:static lg:w-68 lg:translate-x-0 lg:rounded-[22px] ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* faint grid texture */}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_at_top_left,black_15%,transparent_60%)]" />

        {/* Logo + close button */}
        <div className="relative flex items-center justify-between px-5 pt-6 pb-5">
          <Link href="/" className="group flex items-center gap-2.5">
            <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25 transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110">
              <span className="absolute h-2.5 w-2.5 animate-pulse-ring rounded-full bg-white" />
              <span className="relative h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_10px_2px_rgba(255,255,255,0.8)]" />
            </span>
            <span className="font-[family-name:var(--font-display)] text-lg font-medium">Jarvis</span>
          </Link>
          <button
            onClick={onClose}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-white/70 transition hover:bg-white/10 hover:text-white lg:hidden"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {/* New chat – white pill like the auth feature tiles */}
        <div className="relative px-4">
          <button
            onClick={onNewChat}
            className="group flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-[#073d2e] shadow-lg shadow-black/15 transition duration-300 hover:-translate-y-0.5 hover:shadow-xl"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            New chat
          </button>
        </div>

        {/* History */}
        <nav className="relative mt-7 flex-1 overflow-y-auto px-3">
          <p className="px-2 pb-2 text-[11px] font-semibold tracking-wider text-emerald-50/60 uppercase">Recent chats</p>
          <ul className="space-y-0.5">
            {history.map((chat, index) => (
              <li key={chat.id} className="animate-fade-up" style={{ animationDelay: `${150 + index * 50}ms` }}>
                <button
                  onClick={onClose}
                  className={`flex w-full items-center gap-2.5 truncate rounded-xl px-3 py-2 text-left text-sm transition duration-200 ${
                    chat.id === activeId
                      ? "bg-white/15 font-medium text-white ring-1 ring-white/15"
                      : "text-emerald-50/75 hover:translate-x-0.5 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 shrink-0 opacity-70">
                    <path d="M4 5h16v11H8l-4 4V5z" strokeLinejoin="round" />
                  </svg>
                  <span className="truncate">{chat.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {/* User */}
        <div className="relative p-3">
          <div className="flex items-center gap-3 rounded-2xl bg-black/15 px-3 py-2.5 ring-1 ring-white/10">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sm font-bold text-[#073d2e]">
              {userName.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{userName}</p>
              <p className="text-xs text-emerald-50/60">Free plan</p>
            </div>

            {/* Logout */}
            <button
              onClick={onLogout}
              aria-label="Log out"
              title="Log out"
              className="group flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-emerald-50/70 transition duration-200 hover:bg-red-500/20 hover:text-red-200 active:scale-95"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-0.5">
                <path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l5-5-5-5M15 12H4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
