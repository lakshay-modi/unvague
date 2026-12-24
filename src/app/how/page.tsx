import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/ThemeToggle";
import aiResults from "@/data/eval-ai-results.json";
import results from "@/data/eval-results.json";

export const metadata: Metadata = {
  title: "How it works and its limits",
  description:
    "How Unvague reads a client request, how accurate it is on a labelled test set, and what it cannot do.",
};

const DECISION_LABEL: Record<string, string> = {
  deliverable: "What is being made",
  scope: "Size",
  features: "Features",
  content: "Who provides content",
  deadline: "Deadline",
  budget: "Budget",
  style: "Look and feel",
  platform: "Platform / hosting",
  done: "Definition of done",
};

type Miss = { id: string; key: string; expected: string; got: string };

/** "Budget: missing, read as unclear" for each decision the AI path got wrong, with how often. */
function missed(misses: Miss[]): string[] {
  const seen = new Map<string, number>();
  for (const m of misses) {
    if (m.key === "conflict") continue;
    const line = `${DECISION_LABEL[m.key] ?? m.key}: should be ${m.expected}, read as ${m.got}`;
    seen.set(line, (seen.get(line) ?? 0) + 1);
  }
  return [...seen].map(([line, n]) => (n > 1 ? `${line} (${n} times)` : line));
}

function Stat({
  value,
  label,
  note,
}: {
  value: string;
  label: string;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-line bg-white p-5">
      <span className="font-display text-4xl font-[750] tracking-tight">
        {value}
      </span>
      <span className="text-sm font-medium">{label}</span>
      {note && <span className="text-xs text-ink-3">{note}</span>}
    </div>
  );
}

export default function HowPage() {
  const h = results.heldout;
  const ai = aiResults.heldout;
  const aiDev = aiResults.dev;
  const aiByDecision = ai.shown.byDecision as Record<string, { right: number; total: number; pct: number }>;
  const aiMisses = missed([...ai.shown.misses, ...aiDev.shown.misses]);
  const conflicts = {
    right: ai.shown.conflictsFound.right + aiDev.shown.conflictsFound.right,
    total: ai.shown.conflictsFound.total + aiDev.shown.conflictsFound.total,
  };
  const inventedWords: string[] = [...ai.invented.what, ...aiDev.invented.what];
  const fellBack = ai.fellBack.total + aiDev.fellBack.total;
  const d = results.dev;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-10 px-5 py-8 sm:px-8">
      <div className="flex items-center justify-between">
        <Link href="/" className="flex w-fit items-center gap-2.5 rounded-xl">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-lime">
            <ReceiptIcon className="h-5 w-5 text-ink" />
          </span>
          <span className="font-display text-[22px] font-bold tracking-tight">
            Unvague
          </span>
        </Link>
        <ThemeToggle />
      </div>

      <header className="rise flex flex-col gap-3">
        <h1 className="font-display text-4xl font-[750] leading-tight tracking-tight sm:text-5xl">
          How it works, and where it falls short
        </h1>
        <p className="text-lg leading-relaxed text-ink-2">
          Unvague reads a client request and sorts each key decision into
          Confirmed, Unclear or Missing. Every point it shows carries a receipt:
          the client’s exact words, found in the original text by code.
        </p>
      </header>

      <section className="reveal flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold tracking-tight">
          The pipeline
        </h2>
        <ol className="flex flex-col gap-3">
          {[
            [
              "Read",
              "Pasted text is used as is. Screenshots go through on-device OCR (English and Hindi); PDFs and Word files are read in the browser. Voice notes are written out by Whisper, with the time of every line. You can fix the extracted text before review.",
            ],
            [
              "Mask",
              "Emails, phone numbers and UPI IDs are replaced with placeholders such as [EMAIL_1] before anything leaves the browser.",
            ],
            [
              "Analyse",
              "An open-weight model on Groq’s free tier (fallback: Cloudflare Workers AI) proposes points, each with a quote. A rules engine runs alongside and also works alone when no AI is available.",
            ],
            [
              "Check every quote",
              "Code searches the original request for each quote. A point whose quote is not found is dropped, and the screen says how many were dropped.",
            ],
            [
              "Sort",
              "Each decision for the project type is marked Confirmed, Unclear or Missing. A vague word inside a confirmed phrase makes that point Unclear.",
            ],
            [
              "Build",
              "The brief is filled only from Confirmed points. Everything else becomes To be confirmed, and the open points become ranked questions, drafted as a ready-to-send WhatsApp message or formal email. Confirmed deliverables become a dated work plan.",
            ],
          ].map(([t, body], i) => (
            <li
              key={t}
              className="flex gap-4 rounded-2xl border border-line bg-white p-4"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink text-sm font-bold text-lime">
                {i + 1}
              </span>
              <div>
                <div className="font-semibold">{t}</div>
                <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="reveal flex flex-col gap-4">
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Measured accuracy
        </h2>
        <p className="text-[15px] leading-relaxed text-ink-2">
          Scored by scripts in the repository. The rules-only numbers use the
          rules engine alone (no AI) and re-run on every change, so they are
          reproducible and are the floor you get when the AI is down. The
          held-out set was written separately and never used to tune the rules
          or the AI’s instructions.
        </p>
        <h3 className="mt-2 text-lg font-semibold">
          Rules only, scored {results.generatedAt}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            value={`${h.receiptValidity.pct}%`}
            label="Receipts that are exact quotes"
            note={`${h.receiptValidity.valid} of ${h.receiptValidity.total} on held-out; required to be 100%`}
          />
          <Stat
            value={`${h.decisionAccuracy}%`}
            label="Decisions labelled correctly"
            note={`${h.labels} labels across ${h.requests} held-out requests`}
          />
          <Stat
            value={`${h.byLanguage.hinglish?.pct ?? 0}%`}
            label="On Hinglish requests"
            note={`${h.hinglishRequests} held-out requests in Hinglish`}
          />
        </div>
        <h3 className="mt-2 text-lg font-semibold">
          AI path, scored {aiResults.generatedAt}
        </h3>
        <p className="text-[15px] leading-relaxed text-ink-2">
          The same requests and labels, answered by the real AI models. This is
          the review you get when the AI is available. It is one dated run, not
          repeated on every change, and a model can answer a little differently
          next time.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            value={`${ai.shown.quotesExact.pct}%`}
            label="AI path: receipts that are exact quotes"
            note={`${ai.shown.quotesExact.right} of ${ai.shown.quotesExact.total} on held-out`}
          />
          <Stat
            value={`${ai.shown.decisions.pct}%`}
            label="AI path: decisions labelled correctly"
            note={`${ai.shown.decisions.total} labels across ${ai.answered} held-out requests; ${ai.model.decisions.pct}% before the rules add their checks`}
          />
          <Stat
            value={`${ai.shown.byLanguage.hinglish.pct}%`}
            label="AI path: on Hinglish requests"
            note={`${ai.shown.byLanguage.hinglish.total} held-out labels in Hinglish`}
          />
        </div>
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Accuracy by decision on the held-out set, rules only and AI path
            </caption>
            <thead className="border-b border-line text-xs uppercase tracking-[0.05em] text-ink-3">
              <tr>
                <th className="px-4 py-3 font-semibold">Decision</th>
                <th className="px-4 py-3 font-semibold">Rules only</th>
                <th className="px-4 py-3 font-semibold">AI path</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(h.byDecision).map(([k, v]) => (
                <tr key={k} className="border-b border-line-2 last:border-0">
                  <td className="px-4 py-2.5">{DECISION_LABEL[k] ?? k}</td>
                  <td className="px-4 py-2.5 font-mono">
                    {v.right}/{v.total} ({v.pct}%)
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    {aiByDecision[k]
                      ? `${aiByDecision[k].right}/${aiByDecision[k].total} (${aiByDecision[k].pct}%)`
                      : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-3">
          Rules only. Development set (used while writing the rules): {d.decisionAccuracy}%
          over {d.labels} labels in {d.requests} requests. Project type detected
          correctly: {h.projectTypeAccuracy}% held-out. Conflicting phrases
          found: {h.tensionRecall.found} of {h.tensionRecall.total}. Last scored{" "}
          {results.generatedAt}.
        </p>
        <p className="text-xs text-ink-3">
          AI path. Development set (used while writing the AI’s instructions):{" "}
          {aiDev.shown.decisions.pct}% over {aiDev.shown.decisions.total} labels
          in {aiDev.answered} requests. Project type detected correctly:{" "}
          {ai.projectType.pct}% held-out. Typical answer time{" "}
          {(ai.ms.median / 1000).toFixed(1)} seconds, slowest 5%{" "}
          {(ai.ms.slowest5pct / 1000).toFixed(1)} seconds. Requests the AI did
          not answer, left out of its score: {fellBack}.
        </p>
        <h3 className="mt-2 text-lg font-semibold">
          Where the AI path still misses
        </h3>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>
            Conflicting phrases: {conflicts.right} of {conflicts.total} shown
            across both sets. The app leaves out pairs like “simple” against a
            list of features on purpose, and the labels count those as misses.
          </li>
          {aiMisses.map((m) => (
            <li key={m}>{m}.</li>
          ))}
          <li>
            Numbers or names in the AI’s wording that the client didn’t write:{" "}
            {inventedWords.length} across {ai.answered + aiDev.answered} answers
            {inventedWords.length > 0 && ` (${inventedWords.map((w) => `“${w}”`).join(", ")})`}. The aim is 0.
          </li>
          <li>
            Most questions on one review:{" "}
            {Math.max(ai.questions.most, aiDev.questions.most)}. The aim is 7 or
            fewer; {ai.questions.overSeven + aiDev.questions.overSeven} went
            over.
          </li>
        </ul>
      </section>

      <section className="reveal flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Honest limits
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>
            It finds what the client said and what they left out. It cannot know
            what the client meant but never wrote.
          </li>
          <li>
            The test sets are small and written by us. Real messages are
            messier, so expect lower accuracy on unusual wording.
          </li>
          <li>
            The rules miss taste words they have not seen (for example “earthy”
            or “make it pop”). The AI usually catches these, but it is not
            always available on the free tier.
          </li>
          <li>
            OCR on blurry or handwritten screenshots can misread words. Check
            the extracted text on the confirm screen before review.
          </li>
          <li>
            Only the first 30 pages of a PDF are read, and only the first 3
            scanned pages are OCR’d.
          </li>
          <li>
            The total text sent for analysis is capped at 15,000 characters;
            longer requests must be trimmed on the confirm screen first.
          </li>
          <li>
            Hindi in Devanagari is read by OCR, but the rules are tuned for
            English and Romanised Hinglish.
          </li>
          <li>
            Free AI tiers have rate limits. When they are hit, Unvague falls
            back to rules only and says so.
          </li>
        </ul>
      </section>

      <section className="reveal flex flex-col gap-3">
        <h2 className="font-display text-2xl font-bold tracking-tight">
          Privacy
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>
            No account, no database. Drafts are saved only in your browser.
          </li>
          <li>
            Only masked text reaches the AI provider. The server never logs
            request text, and nothing is stored on disk or in a database. The
            AI’s answer is held in server memory for up to an hour, so the same
            request gives the same result.
          </li>
          <li>
            Files never leave your device; only the text read from them is
            analysed.
          </li>
        </ul>
      </section>

      <Link
        href="/"
        className="flex min-h-12 w-fit items-center rounded-2xl bg-ink px-6 font-semibold text-white"
      >
        Try it on a request
      </Link>
      <Link
        href="/trust"
        className="w-fit text-sm font-medium text-ink-2 underline underline-offset-2 hover:text-ink"
      >
        Privacy, security and terms
      </Link>
    </main>
  );
}
