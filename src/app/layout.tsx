import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

// Atkinson Hyperlegible: built to tell look-alike characters apart (1/l/I, 0/O): bed numbers, MRNs, case IDs.
const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  variable: "--font-atkinson",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CareFlow (prototype)",
  description: "Discharge coordination prototype. Synthetic data only.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={atkinson.variable}>
      <body>{children}</body>
    </html>
  );
}
