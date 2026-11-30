import type { Metadata } from "next";
import "./globals.css";
import { DecisionLabProvider } from "@/components/DecisionLabContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "TharScale Decision Lab · Private Engineering & Commercial Workbench",
  description:
    "Private-stage TharScale Decision Lab integrated with validated tscl_engine FastAPI v1 contracts for Voice AI pilot sizing, thermal PUE/WUE power analysis, scenario comparison, and sensitivity stress-testing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <DecisionLabProvider>
          <AppShell>{children}</AppShell>
        </DecisionLabProvider>
      </body>
    </html>
  );
}
