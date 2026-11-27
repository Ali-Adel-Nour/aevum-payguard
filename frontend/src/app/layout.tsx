import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aevum PayGuard | Scoped Agent Vault & ERC-8004 tUSD8 Escrow",
  description:
    "Dual-firewall autonomous agent treasury, scoped session keys, prompt-injection defense, and AI-judged tUSD8 escrow on QDay Aevum Testnet.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-cyan-500/30 selection:text-cyan-200">
        {children}
      </body>
    </html>
  );
}

