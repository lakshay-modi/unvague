import { decisionsFor } from "./checklists";
import type { Analysis, AskKind, DecisionKey, Item, Priority, Question, Status, Tension } from "./types";
import { distinctValues } from "./values";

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
  /** How the question is built, so a reply can say it in the client's language. */
  kind?: AskKind;
  /** For a vague word: which kind of vague word ("Timeline", "Look and feel"…). */
  term?: string;
  /** The client's words the question is about. */
  quotes?: string[];
  /** Two different budgets or deadlines in one request: each value, as the brief would show it. */
  conflict?: string[];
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

/** The print point for paper, sides and copies (see analyze.ts). */
export const PRINT_SPECS = "Paper, sides and copies";

const ORDER: Record<Priority, number> = { blocker: 0, important: 1, nice: 2 };

function overlaps(a?: { sourceId: string; start: number; end: number }, b?: { sourceId: string; start: number; end: number }) {
  return !!a && !!b && a.sourceId === b.sourceId && a.start < b.end && b.start < a.end;
}

const andList = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

const quoted = (items: Item[]) =>
  [...new Set(items.map((i) => i.receipt?.quote).filter(Boolean))].map((q) => `“${q}”`).join(" · ");

const CONFLICT_NAME: Partial<Record<DecisionKey, string>> = { budget: "budgets", deadline: "deadlines" };

export function pointsOf(analysis: Pick<Analysis, "projectType" | "items" | "tensions" | "variant">, ref: Date = new Date()): Point[] {
  const decisions = decisionsFor(analysis.projectType, analysis.variant);
  const known = new Set<string>(decisions.map((d) => d.key));
  const points: (Omit<Point, "status" | "ask" | "from"> & { question?: string })[] = decisions.map((d) => ({
    key: d.key,
    decisionKey: d.key,
    label: d.label,
    priority: d.priority,
    items: analysis.items.filter((i) => i.decisionKey === d.key && i.title !== PRINT_SPECS),
    tensions: [],
    question: d.question,
  }));
  // A printed piece whose size is given but not its paper, sides or copies: those are a point of
  // their own, asked as missing, beside the confirmed size.
  const specs = analysis.variant === "print" ? analysis.items.find((i) => i.title === PRINT_SPECS) : undefined;
  if (specs) {
    const at = points.findIndex((p) => p.key === "scope");
    points.splice(at + 1, 0, { key: "print-specs", decisionKey: "scope", label: PRINT_SPECS, priority: "blocker", items: [specs], tensions: [], question: specs.question });
  }

  // Points the request raises outside the checklist: one per decision, or one per "other" item.
  for (const i of analysis.items) {
    if (i.status === "missing" || known.has(i.decisionKey)) continue;
    // An "other" point named like a checklist one ("Content", "Budget") is that one, asked once.
    const same = i.decisionKey === "other" ? points.find((x) => x.label.toLowerCase() === i.title.trim().toLowerCase() || x.label.toLowerCase().startsWith(`${i.title.trim().toLowerCase()} `)) : undefined;
    if (same) {
      same.items.push(i);
      continue;
    }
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
    if (target) {
      target.tensions.push(t);
      // A word that is part of this clash is asked about once, in the clash's question: another
      // point that only holds that word ("simple" under scope) folds into this one.
      for (const p of hit) {
        if (p === target || p.tensions.length) continue;
        const inClash = p.items.filter((i) => i.status === "unclear" && (overlaps(i.receipt, t.a) || overlaps(i.receipt, t.b)));
        if (inClash.length && inClash.length === p.items.filter((i) => i.status === "unclear").length && !p.items.some((i) => i.status === "confirmed")) {
          p.items = p.items.filter((i) => !inClash.includes(i));
          target.items.push(...inClash);
        }
      }
    } else
      points.push({ key: `tension:${t.id}`, decisionKey: "scope", label: "Conflicting wishes", priority: "important", items: [], tensions: [t] });
  }

  return points.map((p) => {
    const real = p.items.filter((i) => i.status !== "missing");
    const unclear = real.filter((i) => i.status === "unclear");
    // Two different budgets or deadlines: neither is settled until the client says which.
    const named = CONFLICT_NAME[p.decisionKey];
    const values = named ? distinctValues(p.decisionKey, real.filter((i) => i.status === "confirmed").map((i) => ({ quote: i.receipt?.quote, title: i.title })), ref) : [];
    const conflict = values.length > 1 ? values : null;
    const status: Status = p.tensions.length || unclear.length || conflict ? "unclear" : real.some((i) => i.status === "confirmed") ? "confirmed" : "missing";
    const items = status === "missing" ? p.items : real;
    let ask = "";
    let from = "";
    let kind: AskKind | undefined;
    let term: string | undefined;
    let quotes: string[] | undefined;
    if (conflict) {
      const list = conflict.map((v) => v.value.replace(/^By /, ""));
      ask = `Your message gives ${list.length} different ${named}: ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}. Which one is right for this project?`;
      from = conflict.map((v) => `“${v.quote}”`).join(" vs ");
      kind = "conflict";
      quotes = conflict.map((v) => v.quote);
    } else if (p.tensions.length) {
      ask = p.tensions[0].question;
      from = `“${p.tensions[0].a.quote}” vs “${p.tensions[0].b.quote}”`;
      kind = "tension";
      quotes = [p.tensions[0].a.quote, p.tensions[0].b.quote];
    } else if (status === "unclear") {
      // In the order the client wrote them, so the question cites every word that feeds it.
      const inOrder = [...unclear].sort((a, b) => (a.receipt?.start ?? 0) - (b.receipt?.start ?? 0));
      const first = inOrder[0];
      ask = first.question || (first.receipt ? `What exactly do you mean by “${first.receipt.quote}”?` : `Can you confirm the ${first.title.toLowerCase()}?`);
      const said = [...new Set(inOrder.map((i) => i.receipt?.quote).filter((q): q is string => !!q))];
      // "You said “nice”." → "You said “nice” and “clean and fresh”." when both feed this point.
      if (said.length > 1 && first.receipt && ask.includes(`“${first.receipt.quote}”`)) ask = ask.replace(`“${first.receipt.quote}”`, andList(said.map((q) => `“${q}”`)));
      from = quoted(unclear);
      kind = first.term ? "vague" : "ai";
      term = first.term;
      quotes = said.length > 1 ? said : first.receipt ? [first.receipt.quote] : [];
    } else if (status === "missing") {
      ask = p.items.find((i) => i.question)?.question ?? p.question ?? `Can you confirm the ${p.label.toLowerCase()}?`;
      from = "Not mentioned";
      kind = "missing";
    }
    return {
      key: p.key,
      decisionKey: p.decisionKey,
      label: p.label,
      priority: p.priority,
      status,
      items,
      tensions: p.tensions,
      ask,
      from,
      ...(kind ? { kind } : {}),
      ...(term ? { term } : {}),
      ...(quotes ? { quotes } : {}),
      ...(conflict ? { conflict: conflict.map((v) => v.value) } : {}),
    };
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

/** The number a question goes by: its place in the review, which removing another doesn't change. */
export const questionNumber = (q: Pick<Question, "n">, at: number) => q.n ?? at + 1;

/** The Quick check asks at most this many: the most important first. The rest wait for Go deeper. */
export const MAX_QUICK = 8;

/** One question per open point, in openInOrder's order, at most MAX_QUICK of them. */
export function questionsOf(points: Point[], newId: (p: string) => string): Question[] {
  const open = openInOrder(points);
  const keep = new Set(
    open
      .map((p, k) => ({ p, k }))
      .sort((a, b) => ORDER[a.p.priority] - ORDER[b.p.priority] || a.k - b.k)
      .slice(0, MAX_QUICK)
      .map(({ p }) => p),
  );
  // Numbers stay as in the review, so a point left for later leaves a gap rather than renumbering.
  return open.filter((p) => keep.has(p)).map((p) => ({
    id: newId("q"),
    n: open.indexOf(p) + 1,
    text: p.ask,
    original: p.ask,
    priority: p.priority,
    from: p.from,
    decisionKey: p.decisionKey,
    point: p.key,
    ...(p.kind ? { kind: p.kind } : {}),
    ...(p.term ? { term: p.term } : {}),
    ...(p.quotes ? { quotes: p.quotes } : {}),
  }));
}
