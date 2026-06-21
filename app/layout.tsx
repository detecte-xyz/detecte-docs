import "./globals.css";
import type { Metadata } from "next";
import Script from "next/script";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Sidebar } from "@/components/Sidebar";
import Link from "next/link";

export const metadata: Metadata = {
  title: { default: "Docs — Detecte", template: "%s — Detecte Docs" },
  description: "Runtime security for AI agents. Verify before deploy, monitor every action.",
  metadataBase: new URL("https://docs.detecte.xyz"),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="font-sans antialiased">
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink/80 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1320px] items-center justify-between px-6 py-3.5">
            <Link href="/" className="flex items-center gap-2 text-[15px] font-medium tracking-tight text-white">
              <span className="font-mono text-mint">●</span> Detecte
              <span className="text-white/30">/</span>
              <span className="text-white/60">docs</span>
            </Link>
            <nav className="flex items-center gap-6 text-[13px] text-white/60">
              <Link href="/quickstart" className="hover:text-white">Quickstart</Link>
              <Link href="/sdk/install" className="hover:text-white">SDK</Link>
              <Link href="/api" className="hover:text-white">API</Link>
              <Link href="https://detecte.xyz" className="hover:text-white">↗ Site</Link>
            </nav>
          </div>
        </header>
        <div className="mx-auto grid max-w-[1320px] grid-cols-1 gap-12 px-6 py-10 md:grid-cols-[220px_1fr]">
          <aside className="md:sticky md:top-[68px] md:h-[calc(100vh-100px)] md:overflow-y-auto">
            <Sidebar />
          </aside>
          <main className="min-w-0 max-w-3xl">{children}</main>
        </div>
        <Script id="crisp-chat" strategy="afterInteractive">
          {`window.$crisp=[];window.CRISP_WEBSITE_ID="1f541968-761d-4c39-9275-9496168bd1d0";(function(){var d=document;var s=d.createElement("script");s.src="https://client.crisp.chat/l.js";s.async=1;d.getElementsByTagName("head")[0].appendChild(s);})();`}
        </Script>
      </body>
    </html>
  );
}
