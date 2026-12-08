import { Space_Grotesk } from "next/font/google";

/**
 * Display font for headings (self-hosted by Next.js – no external request at runtime).
 * Add `display.variable` to a wrapper, then use `font-[family-name:var(--font-display)]`.
 */
export const display = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-display",
});
