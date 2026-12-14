"use client";

import type { SourceDoc } from "@/lib/engine/types";
import { formatTime, looksGarbled } from "@/lib/transcript";
import { ArrowIcon } from "./icons";
import { VoicePlayer } from "./VoicePlayer";

export function ConfirmView({
  sources,
  onChange,
  onBack,
  onContinue,
  totalLimit,
  error,
}: {
  sources: SourceDoc[];
  onChange: (id: string, text: string) => void;
  onBack: () => void;
  onContinue: () => void;
  totalLimit: number;
  /** The text doesn't read as a request (a greeting, filler or keyboard mashing). */
  error?: string;
}) {
  const total = sources.reduce((n, s) => n + s.text.length, 0);
  const over = total > totalLimit;
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-5 pb-16 pt-6 sm:px-8">
      <div>
        <h1 className="font-display text-4xl font-[750] tracking-tight">
          Check the text we read
        </h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          Reading screenshots, scans and voice notes can make mistakes. Fix
          anything that looks wrong: every quote will be checked against this
          text.
        </p>
      </div>
      {sources.map((s) => (
        <section
          key={s.id}
          className="rounded-3xl border border-line bg-white p-5"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <label htmlFor={`src-${s.id}`} className="font-semibold">
              {s.name}
            </label>
            <span className="font-mono text-xs text-ink-3">
              {s.kind === "audio"
                ? `transcript${s.duration ? ` · ${formatTime(s.duration)}` : ""}`
                : `${s.text.length} chars`}
            </span>
          </div>
          {s.kind === "audio" && (
            <>
              <VoicePlayer source={s} className="mb-2" />
              <p className="mb-2 text-sm text-ink-2">
                Written out by a speech service
                {s.language === "hi" ? " in Hindi" : s.language === "hi-en" ? " in Hindi, written in English letters" : s.language === "en" ? " in English" : ""}. Play
                it back and fix any word it misheard. Wrong language? Go back,
                set “Voice in” to Hindi or English, and attach it again.
              </p>
            </>
          )}
          {s.kind === "audio" && s.text.trim() && (s.doubtful || looksGarbled(s.text)) && (
            <p role="alert" data-voice-doubt className="mb-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100">
              Some of these words may be misheard. Play it back and fix them below, especially amounts and dates, or go back and attach it again with “Voice in” set to Hindi or English.
            </p>
          )}
          <textarea
            id={`src-${s.id}`}
            value={s.text}
            onChange={(e) => onChange(s.id, e.target.value)}
            className="min-h-[140px] w-full resize-y rounded-2xl border border-line-2 bg-paper p-3 text-[15px] leading-relaxed outline-none"
          />
          {s.text.trim().length === 0 && (
            <p className="mt-2 text-sm text-warn">
              {s.kind === "audio"
                ? "No speech was found. Type what the client said, or remove it."
                : "No text was found in this file. Type what it says, or remove it."}
            </p>
          )}
        </section>
      ))}
      {over && (
        <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
          Together these sources have {total.toLocaleString()} characters. The
          limit is {totalLimit.toLocaleString()} so the free AI can read them.
          Shorten or remove some text.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-3">
        <button
          onClick={onBack}
          className="min-h-12 rounded-2xl border border-line bg-white px-5 font-medium"
        >
          Back
        </button>
        <button
          onClick={onContinue}
          disabled={over || total === 0}
          className="flex min-h-12 items-center gap-2.5 rounded-2xl bg-ink px-6 font-semibold text-white disabled:opacity-40"
        >
          Looks right, review it
          <ArrowIcon className="h-[18px] w-[18px] text-lime" />
        </button>
      </div>
    </main>
  );
}
