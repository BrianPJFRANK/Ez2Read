import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ez2Read",
  description: "本地優先的閱讀工作台",
  icons: { icon: "/icon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
