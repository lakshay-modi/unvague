import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Ambient } from "@/components/Ambient";
import { Spotlight } from "@/components/Spotlight";
import { THEME_SCRIPT } from "@/components/ThemeToggle";
import { INTRO_SCRIPT } from "@/components/Intro";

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
  // No themeColor here: THEME_SCRIPT adds the browser-bar colour before first paint, in the
  // visitor's theme, and the theme button updates it. A tag rendered here would be matched by its
  // content when React hydrates, so after the script changed it React added a second, dark one.
  colorScheme: "dark light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark h-full antialiased" suppressHydrationWarning>
      <head>
        {/* Applies the saved theme before first paint, so the page never flashes the wrong colours. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Decides before first paint whether the opening screen plays (once per visit, plain home loads only). */}
        <script dangerouslySetInnerHTML={{ __html: INTRO_SCRIPT }} />
      </head>
      <body className="min-h-full">
        <Ambient />
        <Spotlight />
        {children}
      </body>
    </html>
  );
}
