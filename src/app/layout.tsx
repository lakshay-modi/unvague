import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Ambient } from "@/components/Ambient";
import { Spotlight } from "@/components/Spotlight";
import { THEME_SCRIPT } from "@/components/ThemeToggle";

const SITE_URL = "https://unvague.vercel.app";
const DESCRIPTION =
  "Paste a client request and get a draft brief where every line quotes the client's exact words. Unclear and missing decisions become questions to send back.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Unvague · Clear briefs. Zero guesswork.", template: "%s · Unvague" },
  applicationName: "Unvague",
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Unvague",
    title: "Unvague · Clear briefs. Zero guesswork.",
    description: DESCRIPTION,
    locale: "en_IN",
  },
  twitter: { card: "summary_large_image", title: "Unvague · Clear briefs. Zero guesswork.", description: DESCRIPTION },
  description: DESCRIPTION,
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0f12" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint, so the page never flashes the wrong colours. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Ambient />
        <Spotlight />
        {children}
      </body>
    </html>
  );
}
