import Link from "next/link";
import type { ReactNode } from "react";
import Globe from "@/components/hud/Globe";

interface AuthShellProps {
  /** Large text beside the form */
  panelTitle: string;
  /** Small line under it */
  panelSubtitle: string;
  /** Form side heading, e.g. "Welcome back to Jarvis" */
  heading: string;
  /** The form + links for the page */
  children: ReactNode;
}

/** Shared layout of the login and signup pages: the globe and the form. */
export default function AuthShell({ panelTitle, panelSubtitle, heading, children }: AuthShellProps) {
  return (
    <main className="hud flex min-h-dvh text-stone-50">
      <section className="hidden flex-1 flex-col justify-between p-10 lg:flex">
        <Link href="/" className="text-lg tracking-wide">JARVIS</Link>
        <Globe phase="off" className="mx-auto w-[min(56dvh,38vw)]" />
        <div>
          <h2 className="text-3xl">{panelTitle}</h2>
          <p className="mt-2 text-sm text-stone-300">{panelSubtitle}</p>
        </div>
      </section>
      <section className="side flex flex-1 flex-col items-center justify-center px-5 py-8 sm:px-10 lg:my-3 lg:mr-3 lg:max-w-xl">
        <div className="w-full max-w-sm">
          <p className="mb-8 text-center text-lg tracking-wide lg:hidden">JARVIS</p>
          <h1 className="text-center text-2xl sm:text-3xl">{heading}</h1>
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </main>
  );
}
