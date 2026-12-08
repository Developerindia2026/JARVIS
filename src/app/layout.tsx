import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AGENT-AI-SYSTEM",
};

interface RootProp {
  children: React.ReactNode;
}

export default function RootLayout({ children }: RootProp) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
