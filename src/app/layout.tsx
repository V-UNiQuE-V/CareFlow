import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "CareFlow (prototype)",
  description: "Discharge coordination prototype. Synthetic data only.",
};

// Minimal shell for P1. Styling (globals.css, tokens) and the visible role switcher land in P3
// once the CareFlow design system replaces the placeholder (Q-24).
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
