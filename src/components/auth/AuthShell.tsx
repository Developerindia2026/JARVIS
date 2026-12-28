import Link from "next/link";
import type { ReactNode } from "react";

import { display } from "@/lib/fonts";

/** Features listed on the green panel. Edit the text here. */
const FEATURES = [
  {
    title: "Chat naturally",
    text: "Ask anything and get clear, human-like answers in seconds.",
    icon: <path d="M4 5h16v11H8l-4 4V5z" strokeLinejoin="round" />,
  },
  {
    title: "Remembers context",
    text: "Jarvis keeps track of your chats so you never repeat yourself.",
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="M8 9h8M8 13h5" strokeLinecap="round" />
      </>
    ),
  },
  {
    title: "Works with you",
    text: "Write, plan, learn and code — all from one simple chat.",
    icon: <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" strokeLinejoin="round" />,
  },
];

interface AuthShellProps {
  /** Big uppercase text on the green panel, e.g. "WELCOME BACK." */
  panelTitle: string;
  /** Small line under the panel title */
  panelSubtitle: string;
  /** Form side heading, e.g. "Welcome back to Jarvis" */
  heading: string;
  /** The form + links for the page */
  children: ReactNode;
}

/**
 * Shared layout for the login & signup pages:
 * dark glowing background → white card → [green feature panel | form].
 */
export default function AuthShell({ panelTitle, panelSubtitle, heading, children }: AuthShellProps) {
  return (
    <main
      className={`${display.variable} relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#02090d] p-3 sm:p-6 lg:p-10`}
    >
      {/* ── Background glows (radial gradients → no heavy blur filters) ── */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-[40vmax] left-1/2 h-[80vmax] w-[80vmax] -translate-x-1/2 animate-drift rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.35),transparent_55%)]" />
        <div className="absolute -bottom-[30vmax] -right-[20vmax] h-[60vmax] w-[60vmax] animate-drift-slow rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.15),transparent_60%)]" />
      </div>

      {/* ── Card ── */}
      <div className="relative grid w-full max-w-5xl animate-fade-up grid-cols-1 gap-2 rounded-[28px] bg-[#06131a] p-2 shadow-2xl shadow-black/50 lg:grid-cols-2 lg:gap-0">
        {/* ── Left: green feature panel ── */}
        <section className="relative overflow-hidden rounded-[22px] bg-[radial-gradient(120%_90%_at_0%_0%,#0e7490_0%,#0e7490_45%,#041018_100%)] px-6 py-7 text-white sm:px-10 sm:py-10 lg:flex lg:flex-col lg:justify-center lg:py-14">
          {/* faint grid texture */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_at_top_left,black_20%,transparent_70%)]" />

          <div className="relative">
            {/* Logo */}
            <Link href="/" className="group inline-flex animate-fade-up items-center gap-2.5 [animation-delay:100ms]">
              <span className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25 transition-transform duration-300 group-hover:rotate-6 group-hover:scale-110">
                <span className="absolute h-2.5 w-2.5 animate-pulse-ring rounded-full bg-[#06131a]" />
                <span className="relative h-2.5 w-2.5 rounded-full bg-[#06131a] shadow-[0_0_10px_2px_rgba(255,255,255,0.8)]" />
              </span>
              <span className="font-[family-name:var(--font-display)] text-lg font-medium">Jarvis</span>
            </Link>

            {/* Title */}
            <h2 className="mt-8 animate-fade-up font-[family-name:var(--font-display)] text-3xl leading-[1.05] font-bold tracking-tight [animation-delay:180ms] sm:text-4xl lg:mt-12 lg:text-[2.75rem]">
              {panelTitle}
            </h2>
            <p className="mt-3 animate-fade-up text-sm text-cyan-50/75 [animation-delay:240ms]">{panelSubtitle}</p>

            {/* Features (hidden on phones to keep the form above the fold) */}
            <ul className="mt-10 hidden space-y-5 sm:block">
              {FEATURES.map((feature, index) => (
                <li
                  key={feature.title}
                  style={{ animationDelay: `${320 + index * 90}ms` }}
                  className="group flex animate-fade-up items-start gap-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300 shadow-lg shadow-black/10 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
                      {feature.icon}
                    </svg>
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{feature.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-cyan-50/70">{feature.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Right: form ── */}
        <section className="flex items-center justify-center px-5 py-8 sm:px-10 sm:py-12 lg:px-14">
          <div className="w-full max-w-sm">
            <h1 className="animate-fade-up text-center font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-cyan-50 [animation-delay:200ms] sm:text-3xl">
              {heading}
            </h1>
            <div className="mt-8">{children}</div>
          </div>
        </section>
      </div>
    </main>
  );
}
