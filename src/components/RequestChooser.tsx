"use client";

import type { RequestPart } from "@/lib/engine/requests";
import { ArrowIcon } from "./icons";

/**
 * Shown when one message (or a set of files) holds separate jobs, such as a gym website and a
 * bakery logo. Read together they would make one brief that quietly keeps one budget and one
 * date, so the user picks which to review; reviewing them together flags every clash.
 */
export function RequestChooser({
  parts,
  onPick,
  onAll,
  onBack,
}: {
  parts: RequestPart[];
  onPick: (p: RequestPart) => void;
  onAll: () => void;
  onBack: () => void;
}) {
  const budgets = new Set(parts.map((p) => p.budget).filter(Boolean)).size > 1;
  const dates = new Set(parts.map((p) => p.deadline).filter(Boolean)).size > 1;
  const clash = [budgets && "budgets", dates && "deadlines"].filter(Boolean).join(" and ");
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-5 pb-16 pt-6 sm:px-8">
      <div>
        <h1 className="font-display text-4xl font-[750] tracking-tight">
          This looks like {parts.length} separate requests
        </h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          {clash
            ? `They give different ${clash}. Read as one, the brief would keep only one of each. `
            : "Read as one, their details would mix in a single brief. "}
          Pick the one to review now. {parts.length > 2 ? "The others are" : "The other is"} saved to your drafts on the home page, ready when you are.
        </p>
      </div>
      <ul className="grid gap-4 sm:grid-cols-2">
        {parts.map((p) => (
          <li key={p.id} className="flex flex-col gap-3 rounded-3xl border border-line bg-white p-5">
            <h2 className="font-display text-xl font-bold tracking-tight">{p.label}</h2>
            <div className="flex flex-wrap gap-1.5 text-[13px]">
              <span className="rounded-full bg-paper px-2.5 py-1 font-medium text-ink-2">{p.budget ? `Budget ${p.budget.replace(/^(About|Up to) /, (m) => m.toLowerCase())}${p.sharedKeys?.includes("budget") ? " · shared" : ""}` : "No budget given"}</span>
              <span className="rounded-full bg-paper px-2.5 py-1 font-medium text-ink-2">{p.deadline ? `Due ${p.deadline}${p.sharedKeys?.includes("deadline") ? " · shared" : ""}` : "No date given"}</span>
              {p.sources.length > 0 && p.sources.every((s) => !s.id.includes("~")) && (
                <span className="rounded-full bg-paper px-2.5 py-1 font-medium text-ink-2">{p.sources.map((s) => s.name).join(", ")}</span>
              )}
            </div>
            <p className="line-clamp-3 font-mono text-[13px] leading-relaxed text-ink-2">“{p.excerpt}”</p>
            <button
              onClick={() => onPick(p)}
              className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-ink px-5 font-semibold text-white"
            >
              Review this one
              <ArrowIcon className="h-[18px] w-[18px] text-lime" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={onBack} className="min-h-12 rounded-2xl border border-line bg-white px-5 font-medium">
          Back
        </button>
        <button
          onClick={onAll}
          className="min-h-12 rounded-2xl border border-line bg-white px-5 font-medium text-ink-2 hover:border-ink hover:text-ink"
        >
          Review them together{clash ? `, with the different ${clash} flagged` : ""}
        </button>
      </div>
    </main>
  );
}
