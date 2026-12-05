"use client";

import Link from "next/link";
import { useEffect } from "react";
import { AlertIcon } from "@/components/icons";

/** Shown if any screen crashes, instead of a blank page. Drafts are untouched. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Logs the error name only, never request text.
    console.error("Unvague screen error:", error.name, error.digest ?? "");
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center gap-6 px-5 py-16 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-warn-bg">
        <AlertIcon className="h-7 w-7 text-warn" />
      </span>
      <h1 className="font-display text-4xl font-[750] leading-tight tracking-tight">Something went wrong on this screen</h1>
      <p className="max-w-md text-[17px] leading-relaxed text-ink-2">
        Your drafts are safe in this browser. Try again, or start from the home page.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={reset} className="flex min-h-12 items-center rounded-2xl bg-ink px-6 font-semibold text-white transition-transform hover:-translate-y-px">
          Try again
        </button>
        <Link href="/" className="flex min-h-12 items-center rounded-2xl border border-line bg-white px-6 font-medium transition-colors hover:border-ink">
          Go to home page
        </Link>
      </div>
    </main>
  );
}
