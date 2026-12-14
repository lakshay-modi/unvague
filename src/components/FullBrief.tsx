"use client";

import { useState } from "react";
import { PROJECT_TYPE_LABEL } from "@/lib/engine/checklists";
import { businessOf, buildDeep, deeperContext, deepChecksFor,
  newChecksFor, deepQuestions, type AiDeepCheck, type Deep, type DeepCheck } from "@/lib/engine/deep";
import { maskText, unmaskText } from "@/lib/engine/mask";
import { openInOrder, pointsOf } from "@/lib/engine/points";
import type { Draft } from "@/lib/drafts";
import { ArrowIcon } from "./icons";

const STATUS: Record<DeepCheck["status"], [string, string]> = {
  found: ["Found in the message", "bg-ok-bg text-ok"],
  assumed: ["Assumed", "bg-paper text-ink-2 ring-1 ring-line"],
  ask: ["Ask the client", "bg-warn-bg text-warn"],
};

/** The Quick check's confirmed points, as the brief shows them: context for Go deeper, never redone. */
function confirmedOf(draft: Draft): { label: string; value: string }[] {
  return [
    ...draft.brief.deliverables.map((d) => ({ label: d.key === "features" ? "Feature" : "Deliverable", value: d.summary ?? d.text })),
    ...draft.brief.fields.filter((f) => f.status !== "tbc" && f.value.trim()).map((f) => ({ label: f.label, value: f.value })),
  ];
}

/**
 * Go deeper: the Quick check's results are kept as they are and sent as context; only the extra
 * checks are made (by the AI when it can, by rules always). Their questions join the reply.
 */
export async function goDeeper(draft: Draft): Promise<Draft> {
  const defs = deepChecksFor(draft.analysis.projectType, draft.sources);
  let map: Record<string, string> = {};
  const sources = draft.sources.map((s) => {
    const m = maskText(s.text, map);
    map = m.map;
    return { id: s.id, name: s.name, text: m.text };
  });
  let ai: AiDeepCheck[] | null = null;
  let note: string | undefined;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = await fetch("/api/deeper", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sources, ...deeperContext(draft.analysis, confirmedOf(draft).map((c) => ({ label: c.label, value: maskText(c.value, map).text })), defs) }),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.checks))
      ai = (data.checks as AiDeepCheck[]).map((c) => ({ ...c, quote: unmaskText(c.quote, map), note: unmaskText(c.note, map), question: unmaskText(c.question, map) }));
    else note = data.message || "AI unavailable. Extra checks read by rules only.";
  } catch {
    note = ctrl.signal.aborted ? "The AI took too long, so the extra checks were read by rules only." : "Couldn’t reach the AI. Extra checks read by rules only.";
  } finally {
    clearTimeout(timer);
  }
  const deep = buildDeep(draft.analysis, draft.sources, ai, note);
  return { ...draft, deep, questions: withDeepQuestions(draft, deep) };
}

/** The Quick check's questions as they are (edits and removals kept), then the extra checks' questions. */
export function withDeepQuestions(draft: Pick<Draft, "analysis" | "questions">, deep: Deep | undefined, quick = draft.questions.filter((q) => !q.point?.startsWith("deep:"))): Draft["questions"] {
  const extra = deepQuestions(deep, openInOrder(pointsOf(draft.analysis)).length);
  // Design only: once the logo or brand questions are asked, "Will you share … brand files?" asks
  // the same thing again, so it goes, and the questions are numbered without a gap.
  const brand = extra.some((q) => /^deep:(?:logo|brand-colours|brand-fonts)$/.test(q.point ?? ""));
  if (draft.analysis.variant === "design" && brand && quick.some((q) => q.decisionKey === "content")) {
    return [...quick.filter((q) => q.decisionKey !== "content"), ...extra].map((q, i) => ({ ...q, n: i + 1 }));
  }
  return [...quick, ...extra];
}

export function FullBrief({ draft, onChange, onQuestions }: { draft: Draft; onChange: (d: Draft) => void; onQuestions: () => void }) {
  const [busy, setBusy] = useState(false);
  const type = draft.analysis.projectType;
  const defs = deepChecksFor(type, draft.sources);
  if (!defs.length) return null;
  const deep = draft.deep;
  const business = businessOf(draft.sources.map((s) => s.text).join("\n"));
  // What is being made, as the title says it ("Website for Chai Adda", "App design for FitPro"), and
  // only the checks the client's words don't already answer.
  const variant = draft.analysis.variant;
  const made = variant === "design" ? "design work" : variant === "social" ? "social media posts" : PROJECT_TYPE_LABEL[type].toLowerCase();
  const name = / for (.+)$/.exec(draft.title)?.[1];
  const thing = name ? `the ${made} for ${name}` : `this ${made}${business ? ` (${business === "food" ? "food business" : business})` : ""}`;
  const fresh = newChecksFor(draft.analysis, draft.sources);
  // One number on both screens: the checks Go deeper will show, the same ones the panel counts.
  const planned = buildDeep(draft.analysis, draft.sources, null).checks.length;

  if (!deep)
    return (
      <section aria-labelledby="deeper-title" className="flex flex-col gap-3 rounded-[26px] border border-line bg-white p-6">
        <h2 id="deeper-title" className="font-display text-xl font-bold tracking-tight">
          Quick check done. Want the full brief?
        </h2>
        <p data-deeper-blurb className="text-[15px] leading-relaxed text-ink-2">
          Go deeper checks {planned} more thing{planned === 1 ? "" : "s"} for {thing}
          {fresh.length ? `, including ${fresh.map((d) => d.label.toLowerCase()).join(", ")}` : ""}. The Quick check above stays as it is.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              onChange(await goDeeper(draft));
            } finally {
              setBusy(false);
            }
          }}
          className="group flex min-h-12 items-center justify-center gap-2 self-start rounded-2xl bg-ink px-6 font-semibold text-white disabled:opacity-70"
        >
          {busy ? "Going deeper…" : "Go deeper"}
          <ArrowIcon className="h-[18px] w-[18px] text-lime" />
        </button>
      </section>
    );

  const asks = deep.checks.filter((c) => c.status === "ask");
  const inReply = asks.filter((c) => c.inReply !== false).length;
  /** Adds an optional question to the reply, or takes one out. */
  const toggle = (id: string, on: boolean) => {
    const next = { ...deep, checks: deep.checks.map((c) => (c.id === id ? { ...c, inReply: on } : c)) };
    onChange({ ...draft, deep: next, questions: withDeepQuestions(draft, next) });
  };
  return (
    <section aria-labelledby="full-title" data-full-brief className="flex flex-col gap-3 rounded-[26px] border border-line bg-white p-6">
      <div>
        <h2 id="full-title" className="font-display text-xl font-bold tracking-tight">
          Full brief: {deep.checks.length} extra checks
        </h2>
        <p className="mt-1 text-sm text-ink-3">
          Every Quick check point above, plus these. {deep.usedAI ? "Read by AI and rules; every quote checked by code." : deep.aiNote ?? "Read by rules only."}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {deep.checks.map((c) => (
          <li key={c.id} data-check={c.id} data-status={c.status} className="flex flex-col gap-1 rounded-2xl border border-line-2 px-4 py-3 sm:flex-row sm:items-start sm:gap-3">
            <span className={`shrink-0 self-start rounded-lg px-2 py-0.5 text-xs font-semibold sm:w-[9.5rem] sm:text-center ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span>
            <span className="min-w-0">
              <span className="block font-semibold">{c.label}</span>
              <span className="block text-sm text-ink-2">
                {c.status === "found" ? (c.receipt ? <span className="receipt-chip">“{c.receipt.quote}”</span> : c.note) : c.status === "assumed" ? c.note : `Ask: ${c.question}`}
              </span>
              {c.status === "ask" && (
                <label className="mt-1.5 flex min-h-9 w-fit items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={c.inReply !== false} onChange={(e) => toggle(c.id, e.target.checked)} className="h-4 w-4 accent-ink" />
                  {c.inReply !== false ? "In the reply" : "Optional: tick to add to the reply"}
                </label>
              )}
            </span>
          </li>
        ))}
      </ul>
      {asks.length > 0 && (
        <p className="text-sm text-ink-2">
          {inReply === 0
            ? "None of these is in the reply; tick one to add it."
            : `The ${inReply === 1 ? "most important one goes" : `${inReply} most important go`} in the reply, after the Quick check’s questions${asks.length > inReply ? `; the other ${asks.length - inReply} ${asks.length - inReply === 1 ? "is" : "are"} optional` : ""}.`}{" "}
          <button type="button" onClick={onQuestions} className="font-semibold text-ink underline underline-offset-2">
            See the questions
          </button>
        </p>
      )}
    </section>
  );
}
