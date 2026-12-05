import { decisionsFor } from "./checklists";
import { unmaskText } from "./mask";
import { findQuote } from "./normalize";
import { detectProjectType, newId, rulesAnalysis } from "./rules";
import type { Analysis, DecisionKey, Item, Priority, ProjectType, Question, Receipt, SourceDoc, Tension } from "./types";

export interface AiItem {
  status: "confirmed" | "unclear";
  decisionKey: string;
  title: string;
  quote: string;
  why: string;
  question: string;
}

export interface AiTension {
  quoteA: string;
  quoteB: string;
  why: string;
  question: string;
}

export interface AiResult {
  projectType: ProjectType;
  items: AiItem[];
  tensions: AiTension[];
}

const KEYS: DecisionKey[] = ["deliverable", "scope", "features", "content", "deadline", "budget", "style", "platform", "done", "other"];
const TYPES: ProjectType[] = ["website", "mobile_app", "branding", "content", "other"];
const PRIORITY_ORDER: Record<Priority, number> = { blocker: 0, important: 1, nice: 2 };

function contains(outer?: Receipt, inner?: Receipt): boolean {
  if (!outer || !inner || outer.sourceId !== inner.sourceId) return false;
  return outer.start <= inner.start && outer.end >= inner.end && outer.end - outer.start > inner.end - inner.start;
}

function overlaps(a?: Receipt, b?: Receipt): boolean {
  if (!a || !b || a.sourceId !== b.sourceId) return false;
  return a.start < b.end && b.start < a.end;
}

/**
 * Builds the final review. Every Confirmed or Unclear point must carry a receipt that the
 * quote checker found in the sources; AI points whose quote is not found are dropped.
 * Missing points come only from the checklist, never from the AI.
 */
export function buildAnalysis(
  sources: SourceDoc[],
  ai: AiResult | null,
  maskMap: Record<string, string> = {},
  aiNote?: string,
  refDate: Date = new Date(),
): Analysis {
  const projectType: ProjectType = ai && TYPES.includes(ai.projectType) ? ai.projectType : detectProjectType(sources);
  const rules = rulesAnalysis(sources, projectType, refDate);
  const decisions = decisionsFor(projectType);

  let droppedQuotes = 0;
  const items: Item[] = [];

  for (const a of ai?.items ?? []) {
    const receipt = findQuote(sources, unmaskText(a.quote, maskMap));
    if (!receipt) {
      droppedQuotes++;
      continue;
    }
    const decisionKey = (KEYS.includes(a.decisionKey as DecisionKey) ? a.decisionKey : "other") as DecisionKey;
    const dup = items.find((i) => i.status === a.status && i.decisionKey === decisionKey && overlaps(i.receipt, receipt));
    if (dup) continue;
    items.push({
      id: newId("a"),
      status: a.status,
      decisionKey,
      title: unmaskText(a.title, maskMap).trim() || receipt.quote,
      why: a.why ? unmaskText(a.why, maskMap) : undefined,
      question: a.question ? unmaskText(a.question, maskMap) : undefined,
      receipt,
      origin: "ai",
    });
  }

  for (const r of rules.items) {
    if (r.status === "unclear") {
      // Prefer the rule's tighter quote ("ASAP") over an AI quote of the whole sentence.
      const wide = items.find((i) => i.status === "unclear" && i.decisionKey === r.decisionKey && contains(i.receipt, r.receipt));
      if (wide && r.receipt) {
        wide.receipt = r.receipt;
        continue;
      }
      if (items.some((i) => i.status === "unclear" && overlaps(i.receipt, r.receipt))) continue;
      items.push(r);
    } else {
      // Only skip a rule point that repeats one already made about the same decision.
      if (items.some((i) => i.decisionKey === r.decisionKey && overlaps(i.receipt, r.receipt))) continue;
      if (items.some((i) => i.status === "confirmed" && i.decisionKey === r.decisionKey && i.title.toLowerCase() === r.title.toLowerCase())) continue;
      items.push(r);
    }
  }

  // A vague word inside a confirmed phrase makes that decision unclear, not confirmed.
  for (const c of items.filter((i) => i.status === "confirmed")) {
    const vague = items.find((u) => u.status === "unclear" && u.decisionKey === c.decisionKey && overlaps(u.receipt, c.receipt));
    if (vague) c.status = "unclear";
  }

  const tensions: Tension[] = [...rules.tensions];
  for (const t of ai?.tensions ?? []) {
    const a = findQuote(sources, unmaskText(t.quoteA, maskMap));
    const b = findQuote(sources, unmaskText(t.quoteB, maskMap));
    if (!a || !b) {
      droppedQuotes++;
      continue;
    }
    if (tensions.some((x) => (overlaps(x.a, a) && overlaps(x.b, b)) || (overlaps(x.a, b) && overlaps(x.b, a)))) continue;
    tensions.push({ id: newId("t"), a, b, why: t.why, question: t.question });
  }

  for (const d of decisions) {
    const covered = items.some((i) => i.decisionKey === d.key && i.status !== "missing");
    if (!covered) {
      items.push({ id: newId("m"), status: "missing", decisionKey: d.key, title: d.label, question: d.question, origin: "rules" });
    }
  }

  const settled = decisions.filter(
    (d) => items.some((i) => i.decisionKey === d.key && i.status === "confirmed") && !items.some((i) => i.decisionKey === d.key && i.status === "unclear"),
  ).length;

  const questions = buildQuestions(items, tensions, projectType);

  return {
    projectType,
    items,
    tensions,
    questions,
    clarity: { settled, total: decisions.length },
    usedAI: !!ai,
    aiNote,
    droppedQuotes,
  };
}

/** Recompute missing points, clarity and questions after the user changes a label. */
export function refreshAnalysis(analysis: Analysis): Analysis {
  const decisions = decisionsFor(analysis.projectType);
  const items = analysis.items.filter((i) => i.status !== "missing");
  for (const d of decisions) {
    if (!items.some((i) => i.decisionKey === d.key)) {
      items.push({ id: newId("m"), status: "missing", decisionKey: d.key, title: d.label, question: d.question, origin: "rules" });
    }
  }
  const settled = decisions.filter(
    (d) => items.some((i) => i.decisionKey === d.key && i.status === "confirmed") && !items.some((i) => i.decisionKey === d.key && i.status === "unclear"),
  ).length;
  return {
    ...analysis,
    items,
    clarity: { settled, total: decisions.length },
    questions: buildQuestions(items, analysis.tensions, analysis.projectType),
  };
}

export function buildQuestions(items: Item[], tensions: Tension[], type: ProjectType, max = 7): Question[] {
  const decisions = decisionsFor(type);
  const prio = (k: DecisionKey): Priority => decisions.find((d) => d.key === k)?.priority ?? "important";
  const byKey = new Map<string, Question>();

  for (const i of items) {
    if (i.status === "confirmed") continue;
    const key = i.decisionKey === "other" ? `other:${i.id}` : i.decisionKey;
    if (byKey.has(key)) continue;
    const quote = i.receipt?.quote;
    byKey.set(key, {
      id: newId("q"),
      text: i.question || (quote ? `What exactly do you mean by “${quote}”?` : `Can you confirm the ${i.title.toLowerCase()}?`),
      priority: prio(i.decisionKey),
      from: quote ? `“${quote}”` : "Not mentioned",
      decisionKey: i.decisionKey,
    });
  }

  const list = [...byKey.values()];
  for (const t of tensions) {
    list.push({ id: newId("q"), text: t.question, priority: "important", from: `“${t.a.quote}” vs “${t.b.quote}”`, decisionKey: "scope" });
  }
  return list.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]).slice(0, max);
}
