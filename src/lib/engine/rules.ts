import * as chrono from "chrono-node";
import { formatBudget, realDate, resolveDeadline, toISODate } from "./values";
import {
  BUDGET_PATTERN,
  CONTENT_OWNER_PATTERN,
  DELIVERABLE_TERMS,
  FEATURE_TERMS,
  COLOUR_PATTERN,
  PAGE_LIST_PATTERN,
  PAGES_PATTERN,
  PAGE_NAME_PATTERN,
  PLATFORM_PATTERN,
  PRINT_READY_PATTERN,
  PRINT_SIZE_PATTERN,
  HINGLISH_DEADLINE_PATTERN,
  STYLE_REF_PATTERN,
  TENSIONS,
  TYPE_TERMS,
  VAGUE_TERMS,
  describesBusiness,
} from "./lexicon";
import { variantOf } from "./checklists";
import { CORRECTION, FESTIVAL_DEADLINE, festivalDate, formatFestival } from "./festivals";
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

const textOf = (sources: SourceDoc[], r: Receipt) => sources.find((d) => d.id === r.sourceId)?.text ?? "";

/** The sentence (or line) around a span. */
function sentenceAt(text: string, start: number, end: number): string {
  const from = Math.max(...[".", "!", "?", "\n"].map((c) => text.lastIndexOf(c, start - 1))) + 1;
  const ends = [".", "!", "?", "\n"].map((c) => text.indexOf(c, end)).filter((i) => i >= 0);
  return text.slice(from, ends.length ? Math.min(...ends) : text.length);
}

/** A line about paying the freelancer ("advance on UPI", "UPI: name@okaxis"), not about customers paying online. */
export function paysTheFreelancer(sentence: string): boolean {
  if (/\b(?:online payments?|accept (?:online )?payments?|customers? (?:can |should |will )?pay|payment gateway|pay online|checkout|razorpay|stripe)\b/i.test(sentence)) return false;
  return /\bupi\b|@[a-z]{2,}\b|\b(?:advance|gpay|google pay|phonepe|paytm|bank transfer|neft|imps|pay you|payment to you|your payment|invoice)\b/i.test(sentence);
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

/** What may sit between two vague words that are one wish: "clean and fresh", "modern, clean". */
const JOIN_GAP = /^[\s,/&+-]*(?:(?:and|or|but|yet|aur|ya|lekin|par|plus|also|as well as|n)[\s,]*)?$/i;

/**
 * "clean and fresh" is one wish, not three points (and never "and" on its own): vague words of
 * the same kind joined only by "and", "or" or a comma become one point quoting the whole phrase.
 */
export function mergeJoined(items: Item[], sources: SourceDoc[], type: ProjectType): void {
  const unclear = items
    .filter((i) => i.status === "unclear" && i.receipt)
    .sort((a, b) => (a.receipt!.sourceId === b.receipt!.sourceId ? a.receipt!.start - b.receipt!.start : a.receipt!.sourceId < b.receipt!.sourceId ? -1 : 1));
  for (let k = 0; k < unclear.length - 1; k++) {
    const a = unclear[k];
    const b = unclear[k + 1];
    const ra = a.receipt!;
    const rb = b.receipt!;
    if (a.decisionKey !== b.decisionKey || ra.sourceId !== rb.sourceId || rb.start < ra.end) continue;
    const doc = sources.find((d) => d.id === ra.sourceId);
    if (!doc || !JOIN_GAP.test(doc.text.slice(ra.end, rb.start))) continue;
    const quote = doc.text.slice(ra.start, rb.end);
    a.receipt = { ...ra, end: rb.end, quote };
    const v = VAGUE_TERMS.find((t) => t.title === (a.term ?? (a.decisionKey === "style" ? "Look and feel" : undefined)));
    if (v) a.question = v.question(quote, type);
    else if (a.question?.includes(`“${ra.quote}”`)) a.question = a.question.split(`“${ra.quote}”`).join(`“${quote}”`);
    else a.question = `What exactly do you mean by “${quote}”?`;
    items.splice(items.indexOf(b), 1);
    unclear.splice(k + 1, 1);
    k--;
  }
}

/** Words after "small" that name one small item, not the project. */
export const SMALL_ITEM = /^[\s-]+(?:logo|refresh|changes?|tweaks?|updates?|edits?|fix(?:es)?|banners?|icons?|animations?|revamp|touch-?ups?|corrections?)\b/i;

/** Rule-based reading of the request. Runs in the browser with no AI, and also backs up the AI. */
export function rulesAnalysis(sources: SourceDoc[], type: ProjectType, refDate = new Date()): { items: Item[]; tensions: Tension[] } {
  const items: Item[] = [];

  // Prefer the most specific deliverable phrase ("portfolio website for my studio" over "site").
  const deliverable = allMatches(sources, DELIVERABLE_TERMS[type])
    .map((r) => ({ ...r, quote: r.quote.trim().replace(/[.,;:!?]+$/, "") }))
    .map((r) => ({ ...r, end: r.start + r.quote.length }))
    .sort((a, b) => b.quote.length - a.quote.length)[0];
  if (deliverable) items.push(item("confirmed", "deliverable", `Deliverable: ${deliverable.quote}`, deliverable));

  // A printed piece has a size and print files, not site features ("menu" on a menu card is the job).
  const print = variantOf(type, sources.map((s) => s.text).join("\n")) === "print";
  if (print) {
    const size = firstMatch(sources, PRINT_SIZE_PATTERN);
    if (size) items.push(item("confirmed", "scope", `Size: ${size.quote.replace(/\b([ab])([3-6])\b/gi, (_, l: string, n: string) => `${l.toUpperCase()}${n}`)}`, size));
    const ready = firstMatch(sources, PRINT_READY_PATTERN);
    if (ready) items.push(item("confirmed", "platform", `Print files: ${ready.quote}`, ready));
  }
  const seenFeatures = new Set<string>();
  // A logo or menu card's "menu" is the thing printed, never a site feature to build.
  for (const f of print ? [] : FEATURE_TERMS.filter((t) => !(type === "branding" && t.title === "Menu"))) {
    // "Advance on UPI", "Payment: UPI name@okaxis" is how the client pays you, not a feature to build.
    const r =
      allMatches(sources, f.pattern).find(
        (m) =>
          // "consultation booking" is one feature, not also a plain "Booking".
          !items.some((i) => i.decisionKey === "features" && !!i.receipt && i.receipt.sourceId === m.sourceId && i.receipt.start < m.end && m.start < i.receipt.end) &&
          !(f.title === "Payments" && paysTheFreelancer(sentenceAt(textOf(sources, m), m.start, m.end))) &&
          // "Contact Us" in a list of pages is a page, not a contact form to build.
          !(PAGE_NAME_PATTERN.test(m.quote.trim()) && /\bpages?\b|,/i.test(sentenceAt(textOf(sources, m), m.start, m.end)) && (PAGE_LIST_PATTERN.test(sentenceAt(textOf(sources, m), m.start, m.end)) || /\bpages?\b[^:.\n]{0,25}:|\b(?:have|include|includes|contain|with)\b[^:.\n]{0,15}:\s*Home\b/i.test(sentenceAt(textOf(sources, m), m.start, m.end)))),
      ) ?? null;
    if (r && !seenFeatures.has(f.title)) {
      seenFeatures.add(f.title);
      items.push(item("confirmed", "features", `Feature: ${f.title}`, r));
    }
  }

  const pages = print ? null : firstMatch(sources, PAGES_PATTERN);
  if (pages) items.push(item("confirmed", "scope", `Size: ${pages.quote}`, pages));
  // Pages named one by one ("Home, About, Services, Gallery, Contact") settle which pages are needed.
  // "these pages: Home, Practice Areas, About Us, Our Lawyers and Contact Us": the whole list after
  // the colon, whatever the pages are called, so the plan designs exactly that many.
  const colon = print || pages || type !== "website" ? null : (firstMatch(sources, /(?<=\bpages?\b[^:.\n]{0,25}:[ \t]*)[^.\n]+/i) ?? firstMatch(sources, /(?<=\b(?:have|include|includes|contain|with)\b[^:.\n]{0,15}:[ \t]*)Home\b[^.\n]+/i));
  const listed = colon && colon.quote.split(/\s*(?:,|\band\b|\baur\b)\s*/i).filter((x) => /\p{L}/u.test(x) && x.split(/\s+/).length <= 4).length >= 2 ? colon : null;
  const pageList = print || pages || type !== "website" ? null : listed ?? firstMatch(sources, PAGE_LIST_PATTERN);
  if (pageList) items.push(item("confirmed", "scope", `Pages: ${pageList.quote}`, pageList));

  // Every budget the request gives: two different amounts must be asked about, not one picked.
  const seenBudgets = new Set<string>();
  for (const budget of allMatches(sources, BUDGET_PATTERN)) {
    const quote = budget.quote.trim().replace(/[.,;:!?]+$/, "");
    const r = { ...budget, quote, end: budget.start + quote.length };
    // "budget 15000 hai" reads "Budget: 15000", not "Budget: budget 15000"; the receipt keeps the client's words.
    const amount = quote.replace(/^(?:budget|बजट)(?:\s*(?:is|hai|of|around|का|है|लगभग|:))?\s*/i, "").trim();
    const key = formatBudget(quote) ?? amount;
    if (seenBudgets.has(key)) continue;
    seenBudgets.add(key);
    // "20k dono ke liye", "15k total for both": one amount for all the jobs, said so wherever it shows.
    const forAll = /\b(?:dono|donon|both|total|overall|combined|altogether|in all|for all|sab ke liye|milake|together)\b/i.test(sentenceAt(textOf(sources, r), r.start, r.end));
    items.push(item("confirmed", "budget", `Budget: ${amount || quote}${forAll ? " (shared total for all the work)" : ""}`, r));
  }

  const content = firstMatch(sources, CONTENT_OWNER_PATTERN);
  if (content) items.push(item("confirmed", "content", `Content: ${content.quote}`, content));

  const styleRef = firstMatch(sources, STYLE_REF_PATTERN);
  if (styleRef) items.push(item("confirmed", "style", `Reference: ${styleRef.quote}`, styleRef));
  // Colours the client chose ("pastel colours") give the look a direction: no reference-site question.
  const colours = firstMatch(sources, COLOUR_PATTERN);
  if (colours) items.push(item("confirmed", "style", `Colours: ${colours.quote}`, colours));
  // Pages counted or named one by one: "simple" there isn't a question about size.
  const pagesKnown = !!firstMatch(sources, PAGES_PATTERN) || !!firstMatch(sources, PAGE_LIST_PATTERN);

  const platform = firstMatch(sources, PLATFORM_PATTERN);
  if (platform) items.push(item("confirmed", "platform", `Platform: ${platform.quote}`, platform));

  // Festival deadlines ("Diwali se pehle") resolve to a real date; the receipt stays the client's words.
  const festival = firstMatch(sources, FESTIVAL_DEADLINE);
  const fd = festival ? festivalDate(festival.quote, refDate) : null;
  const fdLabel = festival && fd ? resolveDeadline(festival.quote, refDate)?.label : undefined;
  if (festival && fd) items.push(item("confirmed", "deadline", fdLabel ? `Deadline: ${fdLabel.charAt(0).toLowerCase()}${fdLabel.slice(1)}` : `Deadline: before ${fd.festival} (${formatFestival(fd)})`, festival));
  const hinglishDeadline = festival && fd ? null : firstMatch(sources, HINGLISH_DEADLINE_PATTERN);
  if (hinglishDeadline) {
    // "10 din me" → "Deadline: within 10 days, by Tue, 22 Dec 2026"; the receipt keeps the client's words.
    const real = resolveDeadline(hinglishDeadline.quote, refDate);
    items.push(item("confirmed", "deadline", real ? `Deadline: ${real.label.charAt(0).toLowerCase()}${real.label.slice(1)}` : `Time given: ${hinglishDeadline.quote}`, hinglishDeadline));
  }

  // The first date, and any other date given as a deadline ("due", "by", "before"…): two
  // different deadlines must be asked about, not one picked.
  const seenDates = new Set<string>();
  for (const doc of sources) {
    if (hinglishDeadline || (festival && fd)) break;
    const dates = chrono.parse(doc.text, refDate, { forwardDate: true });
    let last: Item | undefined;
    for (const d of dates) {
      // Only real date words: "Couples" or a chat's "9:41 PM" is never a deadline.
      if (!realDate(d.text)) continue;
      // "[12/12/26, 9:41 PM] Ananya:" is when a chat message was sent, not a deadline.
      const lineStart = doc.text.lastIndexOf("\n", d.index - 1) + 1;
      if (/^\s*\[?\s*$/.test(doc.text.slice(lineStart, d.index)) && /^[\d/.,: apmAPM-]*\]?\s*(?:-\s*)?[^:\n]{1,40}:/.test(doc.text.slice(d.index + d.text.length))) continue;
      if (!(d.start.isCertain("day") || d.start.isCertain("month") || d.start.isCertain("weekday") || d.text.match(/\b(week|month|days?)\b/i))) continue;
      const lead = doc.text.slice(Math.max(0, d.index - 24), d.index);
      // "by 10 Jan, actually 15 Jan": the client corrected the date, so the new one replaces it.
      const corrected = !!last && new RegExp(`\\b(?:${CORRECTION})\\b[^.!?\\n]*$`, "i").test(lead);
      if (seenDates.size > 0 && !corrected && !/\b(?:by|due|before|deadline|till|until|within|in|latest|live|ready|deliver\w*|launch\w*|tak)\b[^.!?\n]*$/i.test(lead)) continue;
      const day = toISODate(d.start.date());
      if (seenDates.has(day)) continue;
      seenDates.add(day);
      // The receipt keeps "before", so "before 9 January" is read as by 8 January.
      const before = /\bbefore\s+$/i.exec(lead);
      const start = before ? d.index - before[0].length : d.index;
      const quote = doc.text.slice(start, d.index + d.text.length);
      const real = resolveDeadline(quote, refDate);
      const title = real ? `Deadline: ${corrected ? "updated by client: " : ""}${real.label.charAt(0).toLowerCase()}${real.label.slice(1)}` : `Date mentioned: ${d.text}`;
      if (corrected && last) items.splice(items.indexOf(last), 1);
      last = item("confirmed", "deadline", title, receiptAt(doc, start, d.index + d.text.length));
      items.push(last);
      if (seenDates.size >= 3) break;
    }
  }

  const seenVague = new Set<string>();
  for (const v of VAGUE_TERMS) {
    for (const r of allMatches(sources, v.pattern)) {
      const key = r.quote.toLowerCase();
      if (seenVague.has(key)) continue;
      // A concrete reference ("like Swiggy", a link) settles the look, so taste words beside it aren't flagged.
      if (v.decisionKey === "style" && (styleRef || colours)) continue;
      if (v.unlessAmount && items.some((i) => i.status === "confirmed" && i.decisionKey === "budget")) continue;
      if (v.title === "Size of the project" && pagesKnown && type !== "branding") continue;
      // "a small bakery", "a modern gym": words about the client's business are context, not a wish for the work.
      if (describesBusiness(textOf(sources, r), r.end)) continue;
      // "a small logo refresh": the size of that one extra item, not of the whole project.
      if (v.title === "Size of the project" && SMALL_ITEM.test(textOf(sources, r).slice(r.end, r.end + 30))) continue;
      seenVague.add(key);
      // For a logo, "simple" or "minimal" is about the look: a logo has no pages to count.
      const look = type === "branding" && v.title === "Size of the project" ? VAGUE_TERMS.find((t) => t.decisionKey === "style")! : v;
      items.push(item("unclear", look.decisionKey, look.title, r, { why: look.why, question: look.question(r.quote, type), term: look.title }));
    }
  }
  mergeJoined(items, sources, type);

  const tensions: Tension[] = [];
  for (const t of TENSIONS) {
    const a = allMatches(sources, t.a).find((r) => !describesBusiness(textOf(sources, r), r.end)) ?? null;
    const b = firstMatch(sources, t.b);
    if (a && b && a.start !== b.start) {
      tensions.push({ id: newId("t"), a, b, why: t.why, question: t.question });
    }
  }

  return { items, tensions };
}
