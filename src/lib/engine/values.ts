import * as chrono from "chrono-node";
import { CORRECTION, festivalDate, formatFestival } from "./festivals";

/**
 * Turns the client's words into values code can use: "10 din me" → a real date,
 * "Budget 15000" → "₹15,000". The receipt keeps the client's exact words; these are what
 * the brief and the plan show and compute with. Nothing here guesses: no number, no value.
 */

const NUM: Record<string, number> = {
  a: 1, an: 1, one: 1, ek: 1, एक: 1,
  two: 2, do: 2, दो: 2,
  three: 3, teen: 3, तीन: 3,
  four: 4, char: 4, chaar: 4, चार: 4,
  five: 5, paanch: 5, panch: 5, पांच: 5, पाँच: 5,
  six: 6, chhe: 6, छह: 6,
  seven: 7, saat: 7, सात: 7,
  eight: 8, aath: 8, आठ: 8,
  nine: 9, nau: 9, नौ: 9,
  ten: 10, das: 10, दस: 10,
  fifteen: 15, pandrah: 15, पंद्रह: 15,
  twenty: 20, bees: 20, बीस: 20,
  thirty: 30, tees: 30, तीस: 30,
};

const UNITS: { re: string; days: number; months: number; en: string }[] = [
  { re: "din|dino|dinon|days?|दिन|दिनों", days: 1, months: 0, en: "day" },
  { re: "hafte|haftey|hafta|weeks?|हफ्ते|हफ़्ते|हफ्ता|हफ़्ता|हफ्तों|सप्ताह", days: 7, months: 0, en: "week" },
  { re: "mahine|mahina|months?|महीने|महीना|महीनों", days: 0, months: 1, en: "month" },
];

const NUM_RE = `\\d+(?:\\.\\d+)?|${Object.keys(NUM).sort((a, b) => b.length - a.length).join("|")}`;
const RELATIVE = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(${NUM_RE})\\s*(${UNITS.map((u) => u.re).join("|")})(?![\\p{L}\\p{M}])`,
  "iu",
);

export const formatDay = (d: Date) =>
  d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

export const toISODate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface Deadline {
  date: Date;
  /** What the brief shows, e.g. "Within 10 days, by Tue, 22 Dec 2026". */
  label: string;
}

/** A real date for a deadline in English, Hinglish or Hindi; null when the words don't fix one. */
export function resolveDeadline(text: string, ref: Date): Deadline | null {
  const day = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());

  const fd = festivalDate(text, day);
  if (fd) {
    // "before Navratri" is the day before it; "by Diwali" or "Diwali tak" is the day itself.
    // A corrected date keeps its own word: "Lohri tak, nahi, Holi se pehle" is the day before Holi.
    const BEFORE = /\bbefore\b|pehle|pahle|पहले|पेहले/i;
    const BY = /\b(?:by|till|until|tak)\b|तक/i;
    const tail = fd.updated ? text.split(new RegExp(`\\b(?:${CORRECTION})\\b`, "i")).pop() ?? "" : "";
    const before = fd.updated && (BEFORE.test(tail) || BY.test(tail)) ? BEFORE.test(tail) : BEFORE.test(text);
    const date = new Date(fd.date);
    if (before) date.setDate(date.getDate() - 1);
    const label = `${fd.updated ? "Updated by client: " : ""}By ${formatDay(date)} (${fd.festival} is ${formatFestival(fd)})`;
    return { date, label };
  }

  const m = text.match(RELATIVE);
  // "3 posts a week", "twice a month", "every week": how often, not when it is due.
  const often = m && /\b(?:posts?|reels?|stories|videos?|blogs?|articles?|times|classes|sessions|twice|once|every|per)\s*$/i.test(text.slice(0, m.index ?? 0));
  if (m && !often) {
    const raw = m[1].toLowerCase();
    const n = Number.isFinite(Number(raw)) ? Number(raw) : NUM[raw] ?? NUM[m[1]];
    const unit = UNITS.find((u) => new RegExp(`^(?:${u.re})$`, "iu").test(m[2]));
    if (n && unit && n > 0 && n < 1000) {
      const date = new Date(day);
      if (unit.months) date.setMonth(date.getMonth() + Math.round(n * unit.months));
      else date.setDate(date.getDate() + Math.round(n * unit.days));
      return { date, label: `Within ${n} ${unit.en}${n === 1 ? "" : "s"}, by ${formatDay(date)}` };
    }
  }

  // Only real date words make a deadline: "Couples" or a lone number never does.
  const all = chrono.parse(text, day, { forwardDate: true }).filter(
    (p) =>
      realDate(p.text) &&
      (p.start.isCertain("day") || p.start.isCertain("weekday") || p.start.isCertain("month")) &&
      !/\b(?:posts?|reels?|stories|videos?|blogs?|articles?|times|classes|sessions|twice|once|every|per)\s*$/i.test(text.slice(0, p.index)),
  );
  // "10 Jan, actually 15 Jan": the client corrected it, so the last date counts.
  const updated = all.length > 1 && new RegExp(`\\b(?:${CORRECTION})\\b`, "i").test(text.slice(all[0].index, all[all.length - 1].index));
  const parsed = updated ? all[all.length - 1] : all[0];
  if (parsed) {
    const d = parsed.start.date();
    let date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const lead = text.slice(Math.max(0, parsed.index - 12), parsed.index);
    // "before 9 January" is by 8 January; "before November" is by 31 October.
    if (/\b(?:before|pehle)\s*$/i.test(lead) || /^\s*(?:se|ke)\s+(?:pehle|pahle)\b/i.test(text.slice(parsed.index + parsed.text.length))) {
      date = parsed.start.isCertain("day") ? new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1) : new Date(date.getFullYear(), date.getMonth(), 0);
    }
    return { date, label: `${updated ? "Updated by client: " : ""}By ${formatDay(date)}` };
  }
  return null;
}

/** Words that really name a date or day, so chrono's guesses from other words are ignored. */
export function realDate(t: string): boolean {
  return /\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day)?\b|\b(?:today|tomorrow|tonight|next|this|coming|end of)\b/i.test(t) && !/^\s*\d{1,2}[:.]\d{2}\s*(?:am|pm)?\s*$/i.test(t);
}

/* ---------------- Money ---------------- */

const SCALE: { re: RegExp; x: number }[] = [
  { re: /^(?:k|thousand|hazaar|hazar|hajar|हज़ार|हजार)$/iu, x: 1_000 },
  { re: /^(?:l|lakh|lakhs|lac|lacs|लाख)$/iu, x: 100_000 },
  { re: /^(?:cr|crore|crores|करोड़|करोड)$/iu, x: 10_000_000 },
];
// Not inside another number ("1,25,000", "2.5"), but "Rs.25,000" is fine: a dot after letters isn't a decimal point.
const AMOUNT = /(?<![\d,])(?<!\d\.)(\d[\d,]*(?:\.\d+)?)(?![\d,])\s*(?:(k|thousand|hazaar|hazar|hajar|हज़ार|हजार|lakhs?|lacs?|l|लाख|crores?|cr|करोड़|करोड)(?![\p{L}\p{M}]))?/giu;

function currencyOf(text: string): { sym: string; locale: string } {
  if (/\$|\busd\b|dollars?/i.test(text)) return { sym: "$", locale: "en-US" };
  if (/€|\beur\b|euros?/i.test(text)) return { sym: "€", locale: "en-IE" };
  if (/£|\bgbp\b|pounds?/i.test(text)) return { sym: "£", locale: "en-GB" };
  return { sym: "₹", locale: "en-IN" };
}

/** "Budget 15000 hai" → "₹15,000"; "15-20k" → "₹15,000–₹20,000"; "around 2 lakh" → "About ₹2,00,000". Null without a number. */
export function formatBudget(raw: string): string | null {
  // "paanch hazaar" is 5 hazaar: number words before a scale word become digits.
  const text = raw.replace(new RegExp(`(?<![\\p{L}])(${Object.keys(NUM).filter((k) => k.length > 2).join("|")})\\s+(?=(?:hazaar|hazar|hajar|thousand|lakhs?|हज़ार|हजार|लाख)(?![\\p{L}]))`, "giu"), (_, w: string) => `${NUM[w.toLowerCase()] ?? w} `);
  const found = [...text.matchAll(AMOUNT)].map((m) => ({ n: Number(m[1].replace(/,/g, "")), unit: m[2] ?? "", at: m.index ?? 0, len: m[0].length }));
  if (!found.length || !found.every((f) => Number.isFinite(f.n))) return null;
  const { sym, locale } = currencyOf(text);
  const value = (n: number, unit: string) => n * (SCALE.find((s) => s.re.test(unit))?.x ?? 1);
  const money = (v: number) => `${sym}${Math.round(v).toLocaleString(locale)}`;

  const [a, b] = found;
  const between = b ? text.slice(a.at + a.len, b.at) : "";
  if (b && /^\s*(?:-|–|—|to|se|or|se\s+lekar)\s*$/iu.test(between)) {
    const unitA = a.unit || b.unit;
    return `${money(value(a.n, unitA))}–${money(value(b.n, b.unit))}`;
  }
  const v = value(a.n, a.unit);
  if (v < 100) return null; // "2 pages", "3 options": not money
  const prefix = /\b(?:around|approx\w*|about|roughly|lagbhag)\b|लगभग/iu.test(text)
    ? "About "
    : /\b(?:max(?:imum)?|up\s?to|upto|under|within|below|tak)\b|तक|से कम/iu.test(text)
      ? "Up to "
      : "";
  return `${prefix}${money(v)}`;
}

/* ---------------- Two values for one decision ---------------- */

export interface ValueHit {
  /** What the brief would show: "₹25,000", "By Fri, 15 Jan 2027". */
  value: string;
  /** Deadlines: yyyy-mm-dd. */
  date?: string;
  /** The client's words it came from. */
  quote: string;
}

/**
 * The different budgets or deadlines a request gives. "₹25,000" and "Rs 25000" are one;
 * "₹25,000" and "8000" are two, and then neither may be picked silently.
 */
export function distinctValues(key: string, words: { quote?: string; title?: string }[], ref: Date): ValueHit[] {
  const out: ValueHit[] = [];
  for (const w of words) {
    for (const t of [w.quote, w.title?.replace(/^[^:]{0,24}:\s*/, "")]) {
      if (!t) continue;
      let hit: ValueHit | null = null;
      if (key === "deadline") {
        const d = resolveDeadline(t, ref);
        if (d) hit = { value: d.label, date: toISODate(d.date), quote: w.quote ?? t };
      } else if (key === "budget") {
        const b = formatBudget(t);
        if (b) hit = { value: b, quote: w.quote ?? t };
      }
      if (hit) {
        const same = out.some((o) => (key === "deadline" ? o.date === hit.date : o.value.replace(/^(?:About|Up to) /, "") === hit.value.replace(/^(?:About|Up to) /, "")));
        if (!same) out.push(hit);
        break;
      }
    }
  }
  return out;
}
