import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import aiResults from "@/data/eval-ai-results.json";
import results from "@/data/eval-results.json";

export const metadata: Metadata = {
  title: "Trust: privacy, security and terms",
  description: "What Unvague stores, what it sends to the AI, how it is secured, and the terms of use, in plain words.",
};

const SECTIONS: { id: string; title: string; points: string[] }[] = [
  {
    id: "privacy",
    title: "Privacy",
    points: [
      "There is no account and no database. Nothing is stored on disk or in a database on the server. The AI’s answer is held in server memory for up to an hour, so the same request gives the same result if it is read again; then it is gone.",
      "Drafts are saved only in your own browser (IndexedDB). Clearing site data deletes them; nobody else can see them.",
      "Files you attach are read inside your browser, including on-device OCR for screenshots. The files never leave your device.",
      "Voice notes are the one exception: the recording is sent to a speech-to-text service (Whisper on Groq, with Cloudflare Workers AI as fallback) only to be written out, and is never stored on a server. The recording stays in your browser so you can replay it; the transcript is masked like any other text before the AI reads it.",
      "Before any text is sent for AI reading, emails, phone numbers and UPI IDs are replaced with placeholders such as [EMAIL_1]. They are put back only on your screen.",
      "The server keeps no log of request text. Error logs record only the kind of failure, never the message.",
      "No analytics, advertising or tracking scripts are loaded.",
    ],
  },
  {
    id: "ai",
    title: "How the AI is used",
    points: [
      "The masked text goes to an open-weight model on Groq’s free tier, with Cloudflare Workers AI as an optional fallback. Their own terms apply to that processing.",
      "The AI only proposes points. Code checks that every quote appears word for word in the original message; points that fail are dropped and counted on screen.",
      `Measured on ${results.heldout.requests} test requests never used for tuning: the rules alone label ${results.heldout.decisionAccuracy}% of decisions correctly, and the AI path ${aiResults.heldout.shown.decisions.pct}% (scored ${aiResults.generatedAt}). The test set is small and written by us; the How it works page lists what is still missed.`,
      "The brief is built only from confirmed points, using the client’s own words. If the AI is unavailable or slow (25 seconds), built-in rules produce the review instead, and the screen says so.",
      "Work plans are computed in your browser from your own hours; they are labelled as your estimate, never as something the client said.",
      "Ready-to-send replies: the AI only writes the opening line, the next step and the wording of the listed questions. Code adds the greeting, the recap of confirmed points and your sign-off, then checks that every price, date and number in the AI's words is already in the brief or the questions. If not, a plain template is used and the screen says so. Your name and business are never sent to the AI.",
    ],
  },
  {
    id: "security",
    title: "Security",
    points: [
      "Served over HTTPS only (HSTS), with headers that block framing, content sniffing, the camera and location. The microphone is allowed only for this site, and only when you press Record.",
      "Every endpoint validates its input and rate-limits use of the AI: text is capped at 15,000 characters and voice notes at 4 MB.",
      "Dependencies are audited automatically on every change, and Dependabot proposes updates weekly.",
      "Every change runs type checks, unit tests, an accuracy evaluation, and browser tests with accessibility checks before it is deployed.",
    ],
  },
  {
    id: "terms",
    title: "Terms of use",
    points: [
      "Unvague is a free tool provided as is, without warranty. Check its output before you rely on it.",
      "It helps you read a request; it is not legal, financial or contractual advice, and it does not replace a written agreement with your client.",
      "You keep all rights to the text you paste and to the briefs, questions and plans you create.",
      "Don’t use it to process information you are not allowed to share with an AI service, even in masked form.",
    ],
  },
];

export default function TrustPage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-10 px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between">
        <Link href="/" className="flex w-fit items-center gap-2.5 rounded-xl">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime">
            <ReceiptIcon className="h-5 w-5 text-ink" />
          </span>
          <span className="font-display text-[22px] font-bold tracking-tight">Unvague</span>
        </Link>
        <ThemeToggle />
      </div>

      <header className="rise flex flex-col gap-3">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-ink-3">Trust</span>
        <h1 className="font-display text-4xl font-[750] leading-tight tracking-tight sm:text-5xl">What happens to your client’s message</h1>
        <p className="text-lg leading-relaxed text-ink-2">Privacy, AI use, security and terms, in plain words. Last updated 8 December 2026.</p>
        <nav aria-label="On this page" className="flex flex-wrap gap-2 pt-2">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="min-h-10 rounded-full border border-line bg-white px-4 py-2 text-sm font-medium transition-colors hover:border-ink">
              {s.title}
            </a>
          ))}
        </nav>
      </header>

      {SECTIONS.map((s, k) => (
        <section key={s.id} id={s.id} className="reveal scroll-mt-6 rounded-[26px] border border-line bg-white p-6 sm:p-8" aria-labelledby={`${s.id}-h`}>
          <span className="font-mono text-xs text-ink-3">{String(k + 1).padStart(2, "0")}</span>
          <h2 id={`${s.id}-h`} className="mb-4 font-display text-2xl font-bold tracking-tight">
            {s.title}
          </h2>
          <ul className="flex flex-col gap-3">
            {s.points.map((p) => (
              <li key={p} className="flex gap-3 text-[15px] leading-relaxed text-ink-2">
                <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink" />
                {p}
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="flex flex-wrap gap-2">
        <Link href="/" className="flex min-h-12 items-center rounded-2xl bg-ink px-6 font-semibold text-white transition-transform hover:-translate-y-px">
          Paste a request
        </Link>
        <Link href="/how" className="flex min-h-12 items-center rounded-2xl border border-line bg-white px-6 font-medium transition-colors hover:border-ink">
          How it works and its limits
        </Link>
      </div>
    </main>
  );
}
