import { decisionsFor } from "./checklists";
import type { Analysis, DecisionKey, Item, Priority, Question, Status, Tension } from "./types";

/**
 * The one source of truth for every count on screen. A "point" is one decision the work
 * depends on: the checklist's key decisions, plus anything the request raises outside them.
 * The score, the chips, the meter, the group headers, the questions and the plan all read
 * from here, so "4 of 9 settled", "4 + 1 + 4" and "5 questions" always agree.
 *
 * - Several quotes about one decision ("simple" and "premium") are one point, not two.
 * - A conflict between quotes ("simple" vs "premium") belongs to the point it is about and
 *   makes it unclear; its question replaces that point's question instead of adding one.
 * - Each open point has exactly one question.
 */
export interface Point {
  /** The decision key, or "other:<item id>" / "tension:<id>" for points outside the checklist. */
  key: string;
  decisionKey: DecisionKey;
  label: string;
  priority: Priority;
  status: Status;
  /** Every point the analysis made about this decision (for a missing point, its placeholder). */
  items: Item[];
  tensions: Tension[];
  /** The one question that settles it; empty when confirmed. */
  ask: string;
  /** What the question is about: the client's words, or "Not mentioned". */
  from: string;
}

export interface Counts {
  confirmed: number;
  unclear: number;
  missing: number;
  total: number;
  settled: number;
  open: number;
  /** 0–100, never outside. */
  pct: number;
}

const LABEL: Record<DecisionKey, string> = {
  deliverable: "Deliverable",
  scope: "Scope",
  features: "Features",
  content: "Content and assets",
  deadline: "Deadline",
  budget: "Budget",
  style: "Look and feel",
  platform: "Platform",
  done: "Definition of done",
  other: "Other",
};

const ORDER: Record<Priority, number> = { blocker: 0, important: 1, nice: 2 };

function overlaps(a?: { sourceId: string; start: number; end: number }, b?: { sourceId: string; start: number; end: number }) {
  return !!a && !!b && a.sourceId === b.sourceId && a.start < b.end && b.start < a.end;
}

const quoted = (items: Item[]) =>
  [...new Set(items.map((i) => i.receipt?.quote).filter(Boolean))].map((q) => `“${q}”`).join(" · ");

export function pointsOf(analysis: Pick<Analysis, "projectType" | "items" | "tensions">): Point[] {
  const decisions = decisionsFor(analysis.projectType);
  const known = new Set<string>(decisions.map((d) => d.key));
  const points: (Omit<Point, "status" | "ask" | "from"> & { question?: string })[] = decisions.map((d) => ({
    key: d.key,
    decisionKey: d.key,
    label: d.label,
    priority: d.priority,
    items: analysis.items.filter((i) => i.decisionKey === d.key),
    tensions: [],
    question: d.question,
  }));

  // Points the request raises outside the checklist: one per decision, or one per "other" item.
  for (const i of analysis.items) {
    if (i.status === "missing" || known.has(i.decisionKey)) continue;
    const key = i.decisionKey === "other" ? `other:${i.id}` : i.decisionKey;
    const p = points.find((x) => x.key === key);
    if (p) p.items.push(i);
    else
      points.push({
        key,
        decisionKey: i.decisionKey,
        label: i.decisionKey === "other" ? i.title : LABEL[i.decisionKey],
        priority: "important",
        items: [i],
        tensions: [],
      });
  }

  // A conflict belongs to the point its quotes are about: first one holding both quotes,
  // then one about look and feel (where taste words clash), then any open one.
  for (const t of analysis.tensions) {
    const has = (p: (typeof points)[number], r: Tension["a"]) => p.items.some((i) => i.status !== "missing" && overlaps(i.receipt, r));
    const hit = points.filter((p) => has(p, t.a) || has(p, t.b));
    const target =
      hit.find((p) => has(p, t.a) && has(p, t.b)) ??
      hit.find((p) => p.decisionKey === "style") ??
      hit.find((p) => p.items.some((i) => i.status === "unclear")) ??
      hit[0];
    if (target) target.tensions.push(t);
    else
      points.push({ key: `tension:${t.id}`, decisionKey: "scope", label: "Conflicting wishes", priority: "important", items: [], tensions: [t] });
  }

  return points.map((p) => {
    const real = p.items.filter((i) => i.status !== "missing");
    const unclear = real.filter((i) => i.status === "unclear");
    const status: Status = p.tensions.length || unclear.length ? "unclear" : real.some((i) => i.status === "confirmed") ? "confirmed" : "missing";
    const items = status === "missing" ? p.items : real;
    let ask = "";
    let from = "";
    if (p.tensions.length) {
      ask = p.tensions[0].question;
      from = `“${p.tensions[0].a.quote}” vs “${p.tensions[0].b.quote}”`;
    } else if (status === "unclear") {
      const first = unclear[0];
      ask = first.question || (first.receipt ? `What exactly do you mean by “${first.receipt.quote}”?` : `Can you confirm the ${first.title.toLowerCase()}?`);
      from = quoted(unclear);
    } else if (status === "missing") {
      ask = p.items.find((i) => i.question)?.question ?? p.question ?? `Can you confirm the ${p.label.toLowerCase()}?`;
      from = "Not mentioned";
    }
    return { key: p.key, decisionKey: p.decisionKey, label: p.label, priority: p.priority, status, items, tensions: p.tensions, ask, from };
  });
}

export function countsOf(points: Point[]): Counts {
  const n = (s: Status) => points.filter((p) => p.status === s).length;
  const confirmed = n("confirmed");
  const unclear = n("unclear");
  const missing = n("missing");
  const total = points.length;
  const pct = total ? Math.min(100, Math.max(0, Math.round((confirmed / total) * 100))) : 0;
  return { confirmed, unclear, missing, total, settled: confirmed, open: unclear + missing, pct };
}

/**
 * The open points in question order, used everywhere a number is shown (Review, Questions,
 * the reply, the plan): first what the client said that is unclear, then what they never
 * mentioned; within each, blockers first, then checklist order. Question n is open point n.
 */
export function openInOrder(points: Point[]): Point[] {
  const rank = (p: Point) => (p.status === "unclear" ? 0 : 1);
  return points
    .map((p, k) => ({ p, k }))
    .filter(({ p }) => p.status !== "confirmed")
    .sort((a, b) => rank(a.p) - rank(b.p) || ORDER[a.p.priority] - ORDER[b.p.priority] || a.k - b.k)
    .map(({ p }) => p);
}

/** One question per open point, in openInOrder's order. */
export function questionsOf(points: Point[], newId: (p: string) => string): Question[] {
  return openInOrder(points).map((p) => ({ id: newId("q"), text: p.ask, priority: p.priority, from: p.from, decisionKey: p.decisionKey, point: p.key }));
}
