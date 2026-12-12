import type { Metadata } from "next";
import { ViewTransition } from "react";
import { FilmGrain } from "@/components/site/FilmGrain";
import { AnchorScroll } from "@/components/site/AnchorScroll";
import "./globals.css";

const baseUrl = process.env.BASE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: "波波陈列室",
    template: "%s · 波波陈列室",
  },
  description: "把群聊里的表情与梗图当博物馆标本裱起来的地方。",
  icons: {
    icon: [{ url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' fill='%230b0a09'/%3E%3Crect x='7.5' y='7.5' width='17' height='17' fill='none' stroke='%23f2ede4'/%3E%3C/svg%3E", type: "image/svg+xml" }],
  },
  openGraph: {
    type: "website",
    siteName: "波波陈列室",
    locale: "zh_CN",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh bg-ink text-bone"><FilmGrain /><AnchorScroll /><ViewTransition enter="page-fade" exit="page-fade" default="none">{children}</ViewTransition></body>
    </html>
  );
}
