import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Unvague · Clear briefs. Zero guesswork.",
  description:
    "Paste a client request and get a draft brief where every line quotes the client's exact words. Unclear and missing decisions become questions to send back.",
};

export const viewport: Viewport = { themeColor: "#f5f5f2" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
