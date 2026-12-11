import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptIcon } from "@/components/icons";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="rise mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-6 px-5 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-lime">
        <ReceiptIcon className="h-7 w-7 text-ink" />
      </span>
      <p className="font-mono text-sm text-ink-3">404</p>
      <h1 className="font-display text-4xl font-[750] leading-tight tracking-tight sm:text-5xl">
        This page is{" "}
        <span className="mark-unclear rounded-lg bg-warn-mark px-1.5">unclear</span>.
      </h1>
      <p className="max-w-md text-[17px] leading-relaxed text-ink-2">
        We couldn’t find it in the request, so we won’t guess. The link may be mistyped or the page may have moved.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href="/" className="flex min-h-12 items-center rounded-2xl bg-ink px-6 font-semibold text-white transition-transform hover:-translate-y-px">
          Paste a request
        </Link>
        <Link href="/how" className="flex min-h-12 items-center rounded-2xl border border-line bg-white px-6 font-medium transition-colors hover:border-ink">
          How it works
        </Link>
      </div>
    </main>
  );
}
