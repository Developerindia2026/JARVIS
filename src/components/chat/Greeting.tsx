"use client";

import { useSyncExternalStore } from "react";
import { getGreeting } from "@/lib/greeting";

/**
 * Calls `onTick` every minute so the greeting updates by itself
 * (e.g. "Good morning" → "Good afternoon" at 12:00).
 */
function subscribeToClock(onTick: () => void) {
  const timer = setInterval(onTick, 60_000);
  return () => clearInterval(timer);
}

/**
 * Reads the greeting from the user's clock.
 * - On the server we don't know the user's time, so we return `null`.
 * - In the browser it returns e.g. "Good morning".
 * This avoids hydration errors (server time ≠ user time).
 */
function useGreeting(): string | null {
  return useSyncExternalStore(
    subscribeToClock,
    () => getGreeting(), // browser value
    () => null, // server value
  );
}

interface GreetingProps {
  name: string;
  /** Smaller version used above an ongoing conversation */
  compact?: boolean;
}

export default function Greeting({ name, compact = false }: GreetingProps) {
  const greeting = useGreeting();

  return (
    <div className="animate-fade-up text-center">
      {/* Glowing orb (big version only) */}
      {!compact && (
        <div className="relative mx-auto mb-6 flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-emerald-500/30" />
          <span className="relative h-12 w-12 animate-float rounded-full bg-[radial-gradient(circle_at_30%_30%,#34d399,#0b6a4f_55%,#05392b)] shadow-[0_10px_40px_-5px_rgba(11,106,79,0.55)]" />
        </div>
      )}

      {/* Fades in once the browser knows the time */}
      <h1
        className={`font-[family-name:var(--font-display)] font-bold tracking-tight text-slate-900 transition-opacity duration-500 ${
          compact ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl lg:text-5xl"
        } ${greeting ? "opacity-100" : "opacity-0"}`}
      >
        {greeting ?? "Hello"},{" "}
        <span className="animate-shimmer bg-[linear-gradient(90deg,#0b6a4f,#22a77d,#0d9488,#0b6a4f)] bg-[length:200%_auto] bg-clip-text text-transparent">
          {name}
        </span>
      </h1>
      <p className="mt-3 text-sm text-slate-500 sm:text-base">How can I help you today?</p>
    </div>
  );
}
