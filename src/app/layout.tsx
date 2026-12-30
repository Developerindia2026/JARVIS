import type { Metadata } from "next";
import DesktopMark from "@/components/DesktopMark";
import "./globals.css";

export const metadata: Metadata = {
  title: "Jarvis",
};

interface RootProp {
  children: React.ReactNode;
}

export default function RootLayout({ children }: RootProp) {
  return (
    <html lang="en">
      <body>
        <DesktopMark />
        {children}
      </body>
    </html>
  );
}
