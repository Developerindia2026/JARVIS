import { Figtree } from "next/font/google";

/** The font of the whole app (self-hosted by Next.js, no request to Google while it runs). */
export const display = Figtree({
  subsets: ["latin"],
  variable: "--font-display",
});
