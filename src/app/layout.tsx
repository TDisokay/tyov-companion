import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { TopNav } from "../client/TopNav";
import "./globals.css";
import "./runtime.css";
export const metadata: Metadata = {
  title: "Thousand Year Old Vampire — Chronicle",
  description: "A solo and shared chronicle companion.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TopNav />
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
