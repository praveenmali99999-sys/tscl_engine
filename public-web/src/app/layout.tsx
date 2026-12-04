import type { Metadata } from "next";
import React from "react";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { COMPANY_CONFIG } from "@/lib/companyConfig";

export const metadata: Metadata = {
  title: {
    default: `${COMPANY_CONFIG.brandName} | ${COMPANY_CONFIG.brandTagline}`,
    template: `%s | ${COMPANY_CONFIG.brandName} — ${COMPANY_CONFIG.shortEntity}`,
  },
  description:
    "TharScale by Thar Sovereign Compute Labs (Proposed): Vendor-neutral AI compute economics, deterministic workload sizing, and thermal-aware infrastructure engineering for India.",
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
