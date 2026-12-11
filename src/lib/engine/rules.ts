import * as chrono from "chrono-node";
import { resolveDeadline } from "./values";
import {
  BUDGET_PATTERN,
  CONTENT_OWNER_PATTERN,
  DELIVERABLE_TERMS,
  FEATURE_TERMS,
  PAGES_PATTERN,
  PLATFORM_PATTERN,
  HINGLISH_DEADLINE_PATTERN,
  STYLE_REF_PATTERN,
  TENSIONS,
  TYPE_TERMS,
  VAGUE_TERMS,
} from "./lexicon";
import { FESTIVAL_DEADLINE, festivalDate, formatFestival } from "./festivals";
import type { DecisionKey, Item, ProjectType, Receipt, SourceDoc, Tension } from "./types";

let counter = 0;
export const newId = (p: string) => `${p}_${Date.now().toString(36)}_${(counter++).toString(36)}`;

function receiptAt(doc: SourceDoc, start: number, end: number): Receipt {
  const page = doc.pages?.find((p) => start >= p.start && start < p.end)?.page;
  return { quote: doc.text.slice(start, end), sourceId: doc.id, start, end, page };
}

function firstMatch(sources: SourceDoc[], re: RegExp): Receipt | null {
  for (const doc of sources) {
    const flags = re.flags.includes("g") ? re.flags : re.flags + "g";
    const g = new RegExp(re.source, flags);
    const m = g.exec(doc.text);
    if (m) {
      const text = m[0].trim().replace(/[.,;:!?]+$/, "");
      const start = m.index + m[0].indexOf(text);
      return receiptAt(doc, start, start + text.length);
    }
  }
  return null;
}

function allMatches(sources: SourceDoc[], re: RegExp): Receipt[] {
  const out: Receipt[] = [];
  for (const doc of sources) {
    const flags = re.flags.includes("g") ? re.flags : re.flags + "g";
    const g = new RegExp(re.source, flags);
    let m: RegExpExecArray | null;
    while ((m = g.exec(doc.text))) {
      out.push(receiptAt(doc, m.index, m.index + m[0].length));
      if (m[0].length === 0) g.lastIndex++;
    }
  }
  return out;
}

export function detectProjectType(sources: SourceDoc[]): ProjectType {
  const all = sources.map((s) => s.text).join("\n");
  let best: ProjectType = "other";
  let bestIdx = Infinity;
  for (const { type, pattern } of TYPE_TERMS) {
    const m = new RegExp(pattern.source, pattern.flags.replace("g", "")).exec(all);
    if (m && m.index < bestIdx) {
      best = type;
      bestIdx = m.index;
    }
  }
  return best;
}

function item(status: Item["status"], decisionKey: DecisionKey, title: string, receipt: Receipt, extra: Partial<Item> = {}): Item {
  return { id: newId("r"), status, decisionKey, title, receipt, origin: "rules", ...extra };
}

/** Rule-based reading of the request. Runs in the browser with no AI, and also backs up the AI. */
export function rulesAnalysis(sources: SourceDoc[], type: ProjectType, refDate = new Date()): { items: Item[]; tensions: Tension[] } {
  const items: Item[] = [];

  // Prefer the most specific deliverable phrase ("portfolio website for my studio" over "site").
  const deliverable = allMatches(sources, DELIVERABLE_TERMS[type])
    .map((r) => ({ ...r, quote: r.quote.trim().replace(/[.,;:!?]+$/, "") }))
    .map((r) => ({ ...r, end: r.start + r.quote.length }))
    .sort((a, b) => b.quote.length - a.quote.length)[0];
  if (deliverable) items.push(item("confirmed", "deliverable", `Deliverable: ${deliverable.quote}`, deliverable));

  const seenFeatures = new Set<string>();
  for (const f of FEATURE_TERMS) {
    const r = firstMatch(sources, f.pattern);
    if (r && !seenFeatures.has(f.title)) {
      seenFeatures.add(f.title);
      items.push(item("confirmed", "features", `Feature: ${f.title}`, r));
    }
  }

  const pages = firstMatch(sources, PAGES_PATTERN);
  if (pages) items.push(item("confirmed", "scope", `Size: ${pages.quote}`, pages));

  const budget = firstMatch(sources, BUDGET_PATTERN);
  // "budget 15000 hai" reads "Budget: 15000", not "Budget: budget 15000"; the receipt keeps the client's words.
  const amount = budget?.quote.replace(/^(?:budget|बजट)(?:\s*(?:is|hai|of|around|का|है|लगभग|:))?\s*/i, "").trim();
  if (budget) items.push(item("confirmed", "budget", `Budget: ${amount || budget.quote}`, budget));

  const content = firstMatch(sources, CONTENT_OWNER_PATTERN);
  if (content) items.push(item("confirmed", "content", `Content: ${content.quote}`, content));

  const styleRef = firstMatch(sources, STYLE_REF_PATTERN);
  if (styleRef) items.push(item("confirmed", "style", `Reference: ${styleRef.quote}`, styleRef));

  const platform = firstMatch(sources, PLATFORM_PATTERN);
  if (platform) items.push(item("confirmed", "platform", `Platform: ${platform.quote}`, platform));

  // Festival deadlines ("Diwali se pehle") resolve to a real date; the receipt stays the client's words.
  const festival = firstMatch(sources, FESTIVAL_DEADLINE);
  const fd = festival ? festivalDate(festival.quote, refDate) : null;
  if (festival && fd) items.push(item("confirmed", "deadline", `Deadline: before ${fd.festival} (${formatFestival(fd)})`, festival));
  const hinglishDeadline = festival && fd ? null : firstMatch(sources, HINGLISH_DEADLINE_PATTERN);
  if (hinglishDeadline) {
    // "10 din me" → "Deadline: within 10 days, by Tue, 22 Dec 2026"; the receipt keeps the client's words.
    const real = resolveDeadline(hinglishDeadline.quote, refDate);
    items.push(item("confirmed", "deadline", real ? `Deadline: ${real.label.charAt(0).toLowerCase()}${real.label.slice(1)}` : `Time given: ${hinglishDeadline.quote}`, hinglishDeadline));
  }

  for (const doc of sources) {
    if (hinglishDeadline || (festival && fd)) break;
    const dates = chrono.parse(doc.text, refDate, { forwardDate: true });
    const d = dates.find((x) => x.start.isCertain("day") || x.start.isCertain("month") || x.start.isCertain("weekday") || x.text.match(/\b(week|month|days?)\b/i));
    if (d) {
      items.push(item("confirmed", "deadline", `Date mentioned: ${d.text}`, receiptAt(doc, d.index, d.index + d.text.length)));
      break;
    }
  }

  const seenVague = new Set<string>();
  for (const v of VAGUE_TERMS) {
    for (const r of allMatches(sources, v.pattern)) {
      const key = r.quote.toLowerCase();
      if (seenVague.has(key)) continue;
      // A concrete reference ("like Swiggy", a link) settles the look, so taste words beside it aren't flagged.
      if (v.decisionKey === "style" && styleRef) continue;
      seenVague.add(key);
      items.push(item("unclear", v.decisionKey, v.title, r, { why: v.why, question: v.question(r.quote) }));
    }
  }

  const tensions: Tension[] = [];
  for (const t of TENSIONS) {
    const a = firstMatch(sources, t.a);
    const b = firstMatch(sources, t.b);
    if (a && b && a.start !== b.start) {
      tensions.push({ id: newId("t"), a, b, why: t.why, question: t.question });
    }
  }

  return { items, tensions };
}
