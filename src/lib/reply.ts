/**
 * Ready-to-send reply: the message that goes back to the client, in WhatsApp or email style.
 *
 * Who writes what, so the message never promises anything the client didn't ask for:
 *  - code writes the greeting, the recap of confirmed points (email), the numbering and the sign-off;
 *  - the AI may only write the opening line, the next step, the subject, and reword the listed questions;
 *  - code then checks every number, amount, date, month, weekday and festival in the AI's words
 *    against the brief and the questions. One unsupported claim and the template is used instead.
 * Kept free of browser and server imports.
 */
import { isInChecklist, type Brief } from "./engine/brief";
import type { SourceDoc } from "./engine/types";
import { englishCore, isHinglish, youify } from "./phrasing";

export type ReplyStyle = "whatsapp" | "email";
export type ReplyLang = "english" | "hinglish";

export interface ReplyInput {
  style: ReplyStyle;
  lang: ReplyLang;
  /** "Label: value" lines, only from confirmed (or user-set) brief points. */
  confirmed: string[];
  questions: string[];
  /** Questions the client asked us ("Can you also suggest colours?"): the reply says they'll be answered. */
  clientAsks?: string[];
  clientName?: string;
  userName?: string;
  business?: string;
}

/** What the AI is allowed to write. */
export interface AiReply {
  subject: string;
  opening: string;
  questions: string[];
  nextStep: string;
}

export interface Reply {
  subject?: string;
  text: string;
}

/* ---------------- Inputs from a draft ---------------- */

/**
 * The recap of what the request settled, said back in plain English: rephrased, never the
 * client's own words returned to them ("Website for my gym" → "Website for your gym"), and no
 * half-Hinglish phrases ("Online order wala feature" → "Online ordering feature").
 */
export function confirmedLines(brief: Brief, lang: ReplyLang = "english"): string[] {
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  // "Feature: Online order feature" says the word twice: the label already says what it is.
  const unlabel = (v: string, word: string) => v.replace(new RegExp(`^${word}s?\\s*:?\\s+|\\s+${word}s?$`, "gi"), "").trim() || v;
  const plain = (t: string) => {
    const v = youify(t.trim());
    return isHinglish(v) ? englishCore(v) : v;
  };
  const lines: string[] = [];
  for (const d of brief.deliverables) {
    const v = plain(d.summary ?? d.text);
    const label = d.key === "features" ? "Feature" : "Deliverable";
    if (v) lines.push(`${lang === "hinglish" && label === "Deliverable" ? "Kaam" : label}: ${cap(unlabel(v, label))}`);
  }
  for (const f of brief.fields) {
    if (f.status === "tbc" || !f.value.trim() || isInChecklist(brief, f)) continue;
    const v = plain(f.value);
    if (v) lines.push(`${f.label}: ${v}`);
  }
  return [...new Set(lines)];
}

const HINGLISH_WORDS =
  /(?<![\p{L}])(hai|hain|chahiye|mujhe|humein|hume|hum|aap|aapka|bhai|bhaiya|ji|kya|kab|kitna|kitne|karna|karo|kar|ke|ki|ka|ko|liye|wala|wali|sa|se|pehle|tak|mein|me|aur|bhi|nahi|nahin|accha|acha|jaldi|din|hafte|thoda|ekdum|dukaan|bana|banana|dena|chalega)(?![\p{L}])/giu;

/** Hinglish if a fair share of the client's words are common romanised Hindi words. */
export function detectLang(sources: Pick<SourceDoc, "text">[]): ReplyLang {
  const text = sources.map((s) => s.text).join(" ");
  if (/[ऀ-ॿ]/.test(text)) return "hinglish";
  const words = text.match(/\p{L}+/gu)?.length ?? 0;
  const hits = text.match(HINGLISH_WORDS)?.length ?? 0;
  return words > 0 && hits >= 3 && hits / words >= 0.12 ? "hinglish" : "english";
}

/* ---------------- Assembly ---------------- */

const numbered = (qs: string[]) => qs.map((q, i) => `${i + 1}. ${q.trim()}`).join("\n");

function signOff(input: ReplyInput): string {
  return [input.userName?.trim(), input.business?.trim()].filter(Boolean).join("\n");
}

const TEMPLATE: Record<ReplyLang, Omit<AiReply, "questions">> = {
  english: {
    subject: "A few questions before I start",
    opening: "Thanks for sharing the project details. Before I start, a few quick questions so I build exactly what you need:",
    nextStep: "Once I have these, I’ll send you a final brief to approve.",
  },
  hinglish: {
    subject: "A few questions before I start",
    opening: "Project details ke liye thanks! Kaam shuru karne se pehle kuch quick sawaal, taaki main bilkul wahi banaun jo aapko chahiye:",
    nextStep: "Inke jawab milte hi main final brief bhej dunga approval ke liye.",
  },
};

/** Code-written: the client's own questions are acknowledged, never answered or dropped. */
export function theirQuestions(asks: string[] | undefined, lang: ReplyLang): string {
  const qs = (asks ?? []).map((q) => q.trim()).filter(Boolean);
  if (!qs.length) return "";
  if (lang === "hinglish")
    return qs.length === 1
      ? `Aapne yeh bhi poocha: “${qs[0]}” Iska jawab main final brief ke saath dunga.`
      : `Aapne yeh bhi poocha:\n${qs.map((q) => `- “${q}”`).join("\n")}\nInke jawab main final brief ke saath dunga.`;
  return qs.length === 1
    ? `You also asked: “${qs[0]}” I’ll answer that along with the final brief.`
    : `You also asked:\n${qs.map((q) => `- “${q}”`).join("\n")}\nI’ll answer these along with the final brief.`;
}

export function assemble(input: ReplyInput, parts: AiReply): Reply {
  const name = input.clientName?.trim();
  const theirs = theirQuestions(input.clientAsks, input.lang);
  const sign = signOff(input);
  if (input.style === "whatsapp") {
    const hi = input.lang === "hinglish" ? `Hi${name ? ` ${name}` : ""}! 🙏` : `Hi${name ? ` ${name}` : ""}!`;
    const thanks = input.lang === "hinglish" ? "Thanks!" : "Thanks!";
    const text = [hi, parts.opening.trim(), numbered(parts.questions), theirs, parts.nextStep.trim(), sign ? `${thanks}\n${sign}` : thanks]
      .filter(Boolean)
      .join("\n\n");
    return { text };
  }
  // Email: formal, in one language (English unless the user picks Hinglish).
  const e = EMAIL[input.lang];
  const recap = input.confirmed.length ? `${e.noted}\n${input.confirmed.map((c) => `- ${c}`).join("\n")}` : "";
  const text = [
    e.greet(name),
    parts.opening.trim(),
    recap,
    `${e.ask}\n\n${numbered(parts.questions)}`,
    theirs,
    parts.nextStep.trim(),
    `${e.close}${sign ? `\n${sign}` : ""}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: parts.subject.trim() || e.subject, text };
}

/** The fixed parts of an email, per language. */
const EMAIL: Record<ReplyLang, { greet: (name?: string) => string; opening: string; noted: string; ask: string; nextStep: string; close: string; subject: string }> = {
  english: {
    greet: (n) => (n ? `Dear ${n},` : "Hello,"),
    opening: "Thank you for sharing the project details. Before I begin, I would like to confirm a few points so the work matches what you have in mind.",
    noted: "From your message, I have noted:",
    ask: "Could you help me with the following?",
    nextStep: "Once I have these, I’ll send you a final brief to approve.",
    close: "Best regards,",
    subject: "A few questions before I start",
  },
  hinglish: {
    greet: (n) => (n ? `Namaste ${n},` : "Namaste,"),
    opening: "Project details share karne ke liye dhanyavaad. Kaam shuru karne se pehle main kuch points confirm karna chahta hoon, taaki kaam bilkul aapki soch ke hisaab se ho.",
    noted: "Aapke message se maine yeh note kiya hai:",
    ask: "Kya aap in sawaalon mein madad kar sakte hain?",
    nextStep: "Inke jawab milte hi main final brief approval ke liye bhej dunga.",
    close: "Dhanyavaad,",
    subject: "Kaam shuru karne se pehle kuch sawaal",
  },
};

/** The clean version used when the AI is off, busy, or its draft fails the check. */
export function templateReply(input: ReplyInput): Reply {
  const t = TEMPLATE[input.lang];
  if (input.style === "email") {
    const e = EMAIL[input.lang];
    return assemble(input, { subject: e.subject, opening: e.opening, nextStep: e.nextStep, questions: input.questions });
  }
  return assemble(input, { ...t, questions: input.questions });
}

/* ---------------- The check ---------------- */

const MONTHS = "january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
const DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const FESTIVALS = "diwali|deepavali|holi|dussehra|rakhi|raksha bandhan|ganesh chaturthi|ganpati|eid|christmas|new year|republic day|independence day|navratri|pongal|onam";
const RELATIVE = "tomorrow|tonight|next week|next month|this week|this weekend|kal|parso|agle hafte|agle mahine";
const WORDS = new RegExp(`(?<![\\p{L}])(${MONTHS}|${DAYS}|${FESTIVALS}|${RELATIVE})(?![\\p{L}])`, "giu");

/**
 * Every claim in the AI's words that the brief and questions don't already contain:
 * numbers and amounts (₹15,000 = 15000 = 15k), months, weekdays, festivals and relative dates.
 */
export function unsupportedClaims(aiText: string, allowed: string): string[] {
  const nums = (t: string) =>
    (t.match(/\d[\d,.]*\s*(?:k|lakh|lac|thousand)?/gi) ?? []).map((n) => {
      const base = Number(n.replace(/[^\d.]/g, "").replace(/\.$/, ""));
      const mult = /k|thousand/i.test(n) ? 1000 : /lakh|lac/i.test(n) ? 100000 : 1;
      return String(base * mult);
    });
  const okNums = new Set(nums(allowed));
  const okText = allowed.toLowerCase();
  const out: string[] = [];
  for (const raw of aiText.match(/\d[\d,.]*\s*(?:k|lakh|lac|thousand)?/gi) ?? []) {
    const [n] = nums(raw);
    if (!okNums.has(n)) out.push(raw.trim().replace(/[.,]+$/, ""));
  }
  for (const m of aiText.matchAll(WORDS)) {
    if (!okText.includes(m[1].toLowerCase())) out.push(m[1]);
  }
  return [...new Set(out)];
}

/** Tidy what the AI returns: no numbering of its own (code numbers the questions), no stray spaces. */
export function cleanAiReply(ai: AiReply): AiReply {
  const t = (s: string) => s.replace(/\s+\n/g, "\n").trim();
  return {
    subject: t(ai.subject),
    opening: t(ai.opening),
    nextStep: t(ai.nextStep),
    // Strips numbering, bullets and stray leading punctuation, e.g. "2. ", "- " or ",Aapke".
    questions: ai.questions.map((q) => t(q.replace(/^[\s,;:.]*(?:\d+[.)]|[-•*])?[\s,;:]*/, ""))),
  };
}

/**
 * Things the client never said: that they "confirmed" or "agreed" to anything (they only wrote
 * a message), or work they never asked for (a logo in a website reply).
 */
const SAID_FOR_THEM =
  /\b(?:(?:you|you've|you have|you had|aap(?:ne)?)\b[^.?!\n]{0,40}\b(?:confirmed|agreed|approved|finali[sz]ed|decided|signed off|confirm kar (?:diya|chuke)|confirm kiya|tay kar)|as (?:discussed|agreed|confirmed|per our (?:call|chat|discussion))|thanks? (?:you )?for (?:confirming|agreeing|approving)|(?:already |been )(?:confirmed|agreed|approved|finali[sz]ed))/i;
const WORK_WORDS =
  /\b(?:web ?sites?|sites?|landing pages?|apps?|logos?|branding|business cards?|blog|seo|e-?commerce|online store|shop|booking|payments?|login|hosting|domain|gallery|menu|newsletter|chatbot|dashboard|admin panel|videos?|reels?|social media)\b/gi;

export function inventedFacts(aiText: string, allowed: string): string[] {
  const out: string[] = [];
  const said = SAID_FOR_THEM.exec(aiText);
  if (said) out.push(`“${said[0].trim()}”`);
  const ok = allowed.toLowerCase();
  for (const m of aiText.matchAll(WORK_WORDS)) {
    const w = m[0].toLowerCase();
    const stem = w.replace(/s$/, "").replace(/\s+/g, "");
    if (!ok.replace(/\s+/g, "").includes(stem)) out.push(m[0]);
  }
  return [...new Set(out)];
}

/** Checks an AI draft; returns the reasons it can't be used (empty = usable). */
export function checkAiReply(input: ReplyInput, ai: AiReply): string[] {
  const problems: string[] = [];
  if (ai.questions.length !== input.questions.length) problems.push("question count changed");
  if (ai.questions.some((q) => !q.trim())) problems.push("empty question");
  const allowed = [...input.confirmed, ...input.questions, ...(input.clientAsks ?? [])].join("\n");
  const all = [ai.subject, ai.opening, ai.nextStep, ...ai.questions].join("\n");
  const claims = unsupportedClaims(all, allowed);
  if (claims.length) problems.push(`not in the brief: ${claims.join(", ")}`);
  const invented = inventedFacts(all, allowed);
  if (invented.length) problems.push(`invented: ${invented.join(", ")}`);
  // One language per reply: an email or English WhatsApp has no Hinglish the brief didn't have;
  // a Hinglish WhatsApp asks every question in Hinglish.
  const lang = input.lang;
  if (lang === "english" && [ai.opening, ai.nextStep, ai.subject].some(isHinglish)) problems.push("Hinglish in an English reply");
  if (lang === "hinglish" && ai.questions.some((q) => !isHinglish(q))) problems.push("English question in a Hinglish reply");
  return problems;
}

/* ---------------- Sending ---------------- */

/**
 * Text a link can carry safely: one kind of line break, and no half emoji (a lone surrogate
 * makes encodeURIComponent throw, which used to break the button).
 */
export function sendable(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "")
    .trim();
}

/**
 * A phone number as wa.me wants it: country code and number, digits only. Indian mobile
 * numbers written without a code get 91. Null when it can't be a WhatsApp number.
 */
export function waNumber(raw: string): string | null {
  const plus = raw.trim().startsWith("+") || raw.trim().startsWith("00");
  let d = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("00")) d = d.slice(2);
  if (!plus) {
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length === 10 && /^[6-9]/.test(d)) d = `91${d}`;
  }
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** wa.me opens WhatsApp (app or web) with the message filled in, to the client's number when the request gave one. */
export function whatsappLink(text: string, phone?: string | null): string {
  const to = phone ? waNumber(phone) : null;
  return `https://wa.me/${to ?? ""}?text=${encodeURIComponent(sendable(text))}`;
}

/** Some mail apps and Windows refuse very long mailto links; past this the body can't go in the link. */
export const MAILTO_MAX = 1800;

/**
 * mailto with an encoded subject and body. Line breaks are CRLF (%0D%0A), as RFC 6068 asks and
 * Outlook needs. A body too long for a link is never cut short (the client would get half an
 * email): with `bodyless` the link carries the address and subject only, for the user to paste
 * the copied email into; see mailtoFits.
 */
export function mailtoLink(reply: Pick<Reply, "subject" | "text">, to?: string | null, bodyless = false): string {
  const subject = encodeURIComponent(sendable(reply.subject ?? "").replace(/\s*\n\s*/g, " "));
  const addr = to && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim()) ? encodeURIComponent(to.trim()).replace(/%40/g, "@") : "";
  const head = `mailto:${addr}?subject=${subject}`;
  return bodyless ? head : `${head}&body=${encodeURIComponent(sendable(reply.text).split("\n").join("\r\n"))}`;
}

/** Whether the whole email fits in a mailto link. When it doesn't, the user copies it and pastes it in. */
export function mailtoFits(reply: Pick<Reply, "subject" | "text">, to?: string | null): boolean {
  return mailtoLink(reply, to).length <= MAILTO_MAX;
}

/** A short fingerprint of what a draft was written from, so the screen can say when it is out of date. */
export function basisOf(input: ReplyInput): string {
  const s = JSON.stringify([input.style, input.lang, input.confirmed, input.questions, ...(input.clientAsks?.length ? [input.clientAsks] : [])]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}
