import type { Metadata } from "next";
import localFont from "next/font/local";
import { IBM_Plex_Mono, Instrument_Serif } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import type { ReactNode } from "react";
import "./globals.css";

/* Same type system as NiryatIQ. Allo (Josh Puckett, 2026, SIL OFL 1.1, see src/fonts/Allo-OFL.txt). */
const allo = localFont({ src: "../fonts/AlloVariable.woff2", variable: "--font-allo", weight: "100 900", display: "swap" });
const display = Instrument_Serif({ subsets: ["latin"], variable: "--font-display-face", display: "swap", weight: "400", style: ["normal", "italic"] });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: "CareFlow (prototype)",
  description: "Discharge coordination prototype. Synthetic data only.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${allo.variable} ${display.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col overflow-x-clip">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
          <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
            Skip to content
          </a>
          {children}
          <Toaster position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
