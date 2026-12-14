import { decisionsFor, PROJECT_TYPE_LABEL } from "./checklists";
import type { Deep } from "./deep";
import { pointsOf } from "./points";
import type { Item, Analysis, Contact, Question, Receipt, SourceDoc } from "./types";
import { distinctValues, formatBudget, resolveDeadline, toISODate } from "./values";
import { isHinglish } from "../phrasing";

export interface BriefField {
  key: string;
  label: string;
  value: string;
  receipts: Receipt[];
  status: "confirmed" | "tbc" | "user";
  /** What the brief said before any edit, and every receipt it started with. */
  original: string;
  sourceReceipts: Receipt[];
  /** Deadline only: the real date the words resolve to (yyyy-mm-dd), for the plan. */
  date?: string;
  /** The request gives two or more different values: each one, to be settled with the client. */
  conflict?: string[];
  /** Deadlines in conflict, as yyyy-mm-dd, so the plan can check against the earliest. */
  conflictDates?: string[];
}

export interface BriefDeliverable {
  id: string;
  /** Which decision this line comes from ("deliverable" or "features"). */
  key?: string;
  text: string;
  /** The same thing in plain English, for a reply ("Online ordering" for "Online order wala feature"). */
  summary?: string;
  receipt?: Receipt;
  done: boolean;
}

export interface Brief {
  title: string;
  fields: BriefField[];
  deliverables: BriefDeliverable[];
  /** Phone numbers and emails from the request: who to send the reply to, never a decision. */
  contacts?: Contact[];
  /** Questions the client asked: answered in the reply, listed so none is forgotten. */
  clientAsks?: Receipt[];
}

const stripPrefix = (t: string) => t.replace(/^(Deliverable|Feature|Size|Budget|Content|Reference|Platform|Print files|Pages|Colours|Date mentioned|Deadline|Time given):\s*/i, "");

/**
 * For a reply in English, a line in plain English: when the client wrote it in Hinglish
 * ("Online order wala feature"), the AI's English summary of it ("Online ordering feature").
 */
/**
 * The name a deliverable goes by in the brief, its copy and the plan: the plain-English name when
 * the client wrote in Hinglish ("Online ordering", not the quote "Online order wala feature"), else
 * their own words. A feature isn't called a feature twice, the same as in the reply.
 */
export function deliverableName(d: Pick<BriefDeliverable, "text" | "summary" | "key">): string {
  const name = (d.summary ?? d.text).trim();
  return sentenceCase(d.key === "features" ? name.replace(/^features?\s*:?\s+|\s+features?$/gi, "").trim() || name : name);
}

const COMMON = /^(?:a|an|the|and|or|for|with|of|to|in|on|website|site|web|page|pages|landing|feature|features|online|store|shop|booking|bookings|form|forms|gallery|menu|app|mobile|logo|design|designs|payment|payments|contact|blog|social|media|posts?|reels?|order|orders|ordering|login|accounts?|user|admin|panel|dashboard|section|redesign|new|simple|map|location|reviews?|chat|search|filters?|newsletter|signup|portfolio|catalogue|catalog|delivery|appointment|appointments|reservations?|table)$/i;

/** "Online Store Feature" → "Online store feature"; names stay as written ("Website for Sweet Crumbs"). */
export function sentenceCase(t: string): string {
  const words = t.trim().split(/(\s+)/);
  const out = words.map((w, k) => (k > 0 && COMMON.test(w) && /^[A-Z][a-z]+$/.test(w) ? w.toLowerCase() : w)).join("");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

function summaryOf(i: Item): string | undefined {
  if (i.origin !== "ai" || !i.receipt || !isHinglish(i.receipt.quote)) return undefined;
  const t = stripPrefix(i.title).replace(/^(?:deliverable|the deliverable|feature|project)\s+(?:is|are)\s+(?:an?\s+)?/i, "").trim();
  return t && !isHinglish(t) ? t : undefined;
}

/** The brief is filled ONLY from Confirmed points; everything else reads "To be confirmed". */
/**
 * The words a brief line shows for a confirmed point. AI titles are summaries ("Budget amount"),
 * so AI points use the client's exact quote; rule points use their value ("Platform: Android" → "Android").
 */
function pointText(i: Item): string {
  // "send us an enquiry" is the enquiry form they asked for, not a feature named "send you an enquiry".
  if (i.decisionKey === "features" && /\b(?:send|submit|make)\s+(?:us\s+)?(?:an?\s+)?(?:enquir|inquir)/i.test(i.receipt?.quote ?? "")) return "Enquiry form";
  if (i.origin === "ai" && i.receipt) return i.receipt.quote;
  return stripPrefix(i.title);
}

/** Drop repeats and values already contained in a longer one ("app" inside "Android app"). */
function distinct(values: string[]): string[] {
  const out: string[] = [];
  for (const v of [...values].sort((a, b) => b.length - a.length)) {
    if (!out.some((o) => o.toLowerCase().includes(v.toLowerCase()))) out.push(v);
  }
  return values.filter((v) => out.includes(v)).filter((v, k, arr) => arr.indexOf(v) === k);
}

/** What a confirmed deadline or budget means in real terms: a date, or an amount in ₹. */
export function resolvedValue(key: string, words: string[], ref: Date): { value: string; date?: string } | null {
  for (const w of words) {
    if (key === "deadline") {
      const d = resolveDeadline(w, ref);
      if (d) return { value: d.label, date: toISODate(d.date) };
    } else if (key === "budget") {
      const b = formatBudget(w);
      if (b) return { value: b };
    }
  }
  return null;
}

/** `ref` is when the request was read: "10 din me" counts from then. */
export function buildBrief(analysis: Analysis, ref: Date = new Date()): Brief {
  // Settled means what the review shows as Confirmed: a point that is Unclear there (a vague word,
  // or a clash such as "simple" vs "online booking") is open here too, whatever its parts say.
  const open = new Set(pointsOf(analysis, ref).filter((p) => p.status !== "confirmed").map((p) => p.key));
  const confirmed = analysis.items.filter((i) => i.status === "confirmed" && !open.has(i.decisionKey));
  const fields: BriefField[] = decisionsFor(analysis.projectType, analysis.variant).map((d) => {
    // Two budgets or two deadlines: show both, keep neither until the client says which.
    if (d.key === "budget" || d.key === "deadline") {
      const hits = analysis.items.filter((i) => i.status === "confirmed" && i.decisionKey === d.key);
      const values = distinctValues(d.key, hits.map((h) => ({ quote: h.receipt?.quote, title: h.title })), ref);
      if (values.length > 1) {
        const receipts = hits.map((h) => h.receipt!).filter(Boolean);
        return {
          key: d.key,
          label: d.label,
          value: "",
          receipts,
          status: "tbc",
          original: "",
          sourceReceipts: receipts,
          conflict: values.map((v) => v.value),
          ...(d.key === "deadline" ? { conflictDates: values.map((v) => v.date!).filter(Boolean) } : {}),
        };
      }
    }
    const hits = confirmed.filter((i) => i.decisionKey === d.key);
    if (hits.length === 0 || open.has(d.key)) {
      return { key: d.key, label: d.label, value: "", receipts: [], status: "tbc", original: "", sourceReceipts: [] };
    }
    const words = hits.flatMap((h) => [h.receipt?.quote ?? "", stripPrefix(h.title)]).filter(Boolean);
    const real = resolvedValue(d.key, words, ref);
    // One total for several jobs is never shown as this job's own budget.
    const shared = d.key === "budget" && hits.some((h) => /\(shared total/.test(h.title)) ? " total, shared with the other work (not this job's own budget)" : "";
    const value = (real?.value ?? distinct(hits.map(pointText)).join("; ")) + (real ? shared : "");
    const receipts = hits.map((h) => h.receipt!).filter(Boolean);
    return { key: d.key, label: d.label, value, receipts, status: "confirmed", original: value, sourceReceipts: receipts, ...(real?.date ? { date: real.date } : {}) };
  });

  const lineItems = confirmed.filter((i) => i.decisionKey === "deliverable" || i.decisionKey === "features");
  const keep = distinct(lineItems.map(pointText));
  // Design only: "UI/UX design" already says what is made, so a bare "app" beside it is the same
  // thing said twice.
  const designed = analysis.variant === "design" && lineItems.some((i) => i.decisionKey === "deliverable" && /\bdesign\b/i.test(pointText(i)));
  const bare = (i: Item) => i.decisionKey === "deliverable" && /^(?:an?\s+|the\s+)?(?:mobile\s+|android\s+|ios\s+)?(?:app|application|website|site)$/i.test(pointText(i).trim());
  // One thing said two ways ("complete redesign of our firm's website" and "new website") is one
  // deliverable: one build phase in the plan, one line in the recap. The plainest wording stays.
  const KIND = /\b(web ?sites?|sites?|redesign|landing pages?|mobile apps?|apps?|application|logos?|brochures?|menu cards?|flyers?|posters?)\b/i;
  const kindOf = (i: Item) => (i.decisionKey === "deliverable" ? KIND.exec(pointText(i))?.[1].toLowerCase().replace(/^web ?sites?$|^sites?$|^redesign$/, "website").replace(/^(?:mobile )?apps?$|^application$/, "app").replace(/s$/, "") : undefined);
  const sameAs = (i: Item, j: Item) => !!kindOf(i) && kindOf(i) === kindOf(j);
  const plainest = (i: Item) => !lineItems.some((j) => j !== i && sameAs(i, j) && (pointText(j).length < pointText(i).length || (pointText(j).length === pointText(i).length && lineItems.indexOf(j) < lineItems.indexOf(i))));
  // A page from the page list ("Services (Audit, Taxation, GST Advisory)") is a page, never a
  // deliverable or a build phase of its own.
  const pagesQuote = confirmed.find((i) => i.decisionKey === "scope")?.receipt;
  const isPage = (i: Item) => i.decisionKey === "deliverable" && (/\([^)]*,[^)]*\)/.test(pointText(i)) || (!!pagesQuote && !!i.receipt && i.receipt.sourceId === pagesQuote.sourceId && i.receipt.start >= pagesQuote.start && i.receipt.end <= pagesQuote.end));
  const deliverables: BriefDeliverable[] = lineItems
    .filter((i) => !isPage(i))
    .filter((i) => !(designed && bare(i)))
    .filter(plainest)
    .filter((i, k, arr) => keep.includes(pointText(i)) && arr.findIndex((j) => pointText(j) === pointText(i)) === k)
    .map((i) => {
      const summary = summaryOf(i);
      return { id: i.id, key: i.decisionKey, text: pointText(i), ...(summary ? { summary } : {}), receipt: i.receipt, done: false };
    });

  // Paper sizes as printers write them: "A4", never "a4".
  const sized = fields.map((f) => (f.status === "confirmed" && /\b[ab][3-6]\b/.test(f.value) ? { ...f, value: f.value.replace(/\b([ab])([3-6])\b/g, (_, l: string, n: string) => `${l.toUpperCase()}${n}`), original: f.original.replace(/\b([ab])([3-6])\b/g, (_, l: string, n: string) => `${l.toUpperCase()}${n}`) } : f));
  // "Print ready files by 20 Dec": one deadline card that says what is due, not the same words
  // again as a separate Print files card.
  const dl = sized.find((f) => f.key === "deadline" && f.status === "confirmed");
  const pf = sized.find((f) => f.key === "platform" && f.status === "confirmed");
  const together = analysis.variant === "print" && dl && pf && pf.receipts.some((r) => dl.receipts.some((d) => d.sourceId === r.sourceId && d.start - r.end >= 0 && d.start - r.end < 40));
  const shown = together
    ? sized
        .filter((f) => f !== pf)
        .map((f) => (f === dl ? { ...f, value: `Print-ready files ${f.value.charAt(0).toLowerCase()}${f.value.slice(1)}`, original: f.original === f.value ? `Print-ready files ${f.value.charAt(0).toLowerCase()}${f.value.slice(1)}` : f.original, sourceReceipts: [...pf.sourceReceipts, ...f.sourceReceipts] } : f))
    : sized;
  return { title: `${PROJECT_TYPE_LABEL[analysis.projectType]} brief`, fields: shown, deliverables, contacts: analysis.contacts ?? [], clientAsks: analysis.clientAsks ?? [] };
}

/** Confirmed fields already shown as checklist lines, so the brief doesn't say them twice. */
export function isInChecklist(brief: Brief, f: BriefField): boolean {
  if (f.status !== "confirmed") return false;
  return brief.deliverables.some((d) => (d.key ?? f.key) === f.key) && (f.key === "deliverable" || f.key === "features");
}

export function sourceLabel(sources: SourceDoc[], r: Receipt): string {
  const s = sources.find((x) => x.id === r.sourceId);
  if (!s) return "";
  return r.page ? `${s.name}, page ${r.page}` : s.name;
}

/**
 * Plain-text brief for pasting into Notepad, WhatsApp or email.
 * Fields still To be confirmed carry the question to ask, so the copy is useful on its own.
 */
export function briefToText(brief: Brief, sources: SourceDoc[], withReceipts = true, asks: Record<string, string> = {}, deep?: Deep): string {
  const many = sources.length > 1;
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const lines: string[] = [brief.title.toUpperCase(), ""];
  if (brief.deliverables.length) {
    lines.push("Deliverables:");
    for (const d of brief.deliverables) {
      lines.push(`- ${cap(deliverableName(d))}${withReceipts && d.receipt ? `  (client: “${d.receipt.quote}”)` : ""}`);
    }
    lines.push("");
  }
  for (const f of brief.fields) {
    if (isInChecklist(brief, f)) continue;
    const value = f.value.trim() || "To be confirmed";
    const proof =
      withReceipts && f.receipts.length
        ? `  (client: ${f.receipts.map((r) => `“${r.quote}”${many ? ` – ${sourceLabel(sources, r)}` : ""}`).join("; ")})`
        : "";
    const two = !f.value.trim() && f.conflict?.length ? `To be confirmed (the message gives ${f.conflict.join(" and ")})` : value;
    lines.push(`${f.label}: ${two}${f.status === "user" ? " (set by you)" : ""}${proof}`);
    if (!f.value.trim() && asks[f.key]) lines.push(`   Ask: ${asks[f.key]}`);
  }
  if (deep?.checks.length) {
    const known = deep.checks.filter((c) => c.status !== "assumed");
    if (known.length) {
      lines.push("", "Full brief, extra checks:");
      for (const c of known)
        lines.push(`${c.label}: ${c.status === "found" ? `found in the message${withReceipts && c.receipt ? ` (client: “${c.receipt.quote}”)` : `, ${c.note}`}` : `ask the client: ${c.question}`}`);
    }
    // Defaults, not the client's words: under their own heading.
    const assumed = deep.checks.filter((c) => c.status === "assumed");
    if (assumed.length) {
      lines.push("", "Assumed, check with the client:");
      for (const c of assumed) lines.push(`- ${c.label}: ${c.note}`);
    }
  }
  if (brief.clientAsks?.length) {
    lines.push("", "The client asked (answer in your reply):");
    for (const q of brief.clientAsks) lines.push(`- “${q.quote}”`);
  }
  if (brief.contacts?.length) {
    lines.push("", "Contact details:");
    for (const c of brief.contacts) lines.push(`- ${c.kind === "phone" ? "Phone" : c.kind === "email" ? "Email" : "UPI"}: ${c.value}`);
  }
  return lines.join("\n");
}

export function questionsToText(questions: Question[], style: "whatsapp" | "email"): string {
  const list = questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n");
  if (style === "whatsapp") {
    return `Hi! Before I start, a few quick questions so I build exactly what you need:\n\n${list}\n\nThanks!`;
  }
  return `Hi,\n\nThanks for sharing the project details. Before I start, could you help me confirm a few points so the work matches what you have in mind?\n\n${list}\n\nOnce I have these, I'll send a final brief for your approval.\n\nBest regards`;
}

/**
 * One budget for several split jobs: the budget card names the other jobs it is shared with
 * ("₹25,000 shared with Instagram posts for the gym"), never reads as this job's own budget.
 */
export function nameSharedBudget(brief: Brief, jobs: string[] | undefined): Brief {
  const others = (jobs ?? []).map((j) => j.trim()).filter(Boolean);
  if (!others.length) return brief;
  const list = others.length < 2 ? others[0] : `${others.slice(0, -1).join(", ")} and ${others[others.length - 1]}`;
  return {
    ...brief,
    fields: brief.fields.map((f) => {
      if (f.key !== "budget" || f.status !== "confirmed" || !f.value.trim()) return f;
      const amount = f.value.replace(/\s*total, shared with the other work \(not this job's own budget\)$/, "").replace(/\s*shared with .+$/, "");
      const value = `${amount} shared with ${list}`;
      return { ...f, value, original: f.original === f.value ? value : f.original };
    }),
  };
}
