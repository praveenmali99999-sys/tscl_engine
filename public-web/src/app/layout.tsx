import type { Metadata } from "next";
import React from "react";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: {
    default: "TharScale | Sovereign AI Infrastructure Engineering — TSCL",
    template: "%s | TharScale — TSCL",
  },
  description:
    "TharScale by Thar Sovereign Compute Labs Pvt. Ltd. (TSCL): Variable-driven GPU feasibility screening, thermal-aware AI infrastructure sizing, and sovereign compute intelligence for India.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <div className="site-shell">
          <SiteHeader />
          <main id="main-content" className="site-main">
            {children}
          </main>
          <SiteFooter />
        </div>
      </body>
    </html>
  );
}
