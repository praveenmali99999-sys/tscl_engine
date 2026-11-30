import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TharScale Engineering Dashboard (Private Prototype)",
  description:
    "Variable-driven compute economics, Voice AI pilot sizing, and L2/L4 commercial analysis powered by tscl_engine.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
