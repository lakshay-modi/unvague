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

export type ReplyStyle = "whatsapp" | "email";
export type ReplyLang = "english" | "hinglish";

export interface ReplyInput {
  style: ReplyStyle;
  lang: ReplyLang;
  /** "Label: value" lines, only from confirmed (or user-set) brief points. */
  confirmed: string[];
  questions: string[];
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

export function confirmedLines(brief: Brief): string[] {
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const lines = brief.deliverables.map((d) => `Deliverable: ${cap(d.text)}`);
  for (const f of brief.fields) {
    if (f.status === "tbc" || !f.value.trim() || isInChecklist(brief, f)) continue;
    lines.push(`${f.label}: ${f.value.trim()}`);
  }
  return lines;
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

export function assemble(input: ReplyInput, parts: AiReply): Reply {
  const name = input.clientName?.trim();
  const sign = signOff(input);
  if (input.style === "whatsapp") {
    const hi = input.lang === "hinglish" ? `Hi${name ? ` ${name}` : ""}! 🙏` : `Hi${name ? ` ${name}` : ""}!`;
    const thanks = input.lang === "hinglish" ? "Thanks!" : "Thanks!";
    const text = [hi, parts.opening.trim(), numbered(parts.questions), parts.nextStep.trim(), sign ? `${thanks}\n${sign}` : thanks]
      .filter(Boolean)
      .join("\n\n");
    return { text };
  }
  // Email is always formal English, whatever language the client wrote in.
  const recap = input.confirmed.length ? `What I have confirmed so far:\n${input.confirmed.map((c) => `- ${c}`).join("\n")}` : "";
  const text = [
    name ? `Dear ${name},` : "Hello,",
    parts.opening.trim(),
    recap,
    `Could you help me with the following?\n\n${numbered(parts.questions)}`,
    parts.nextStep.trim(),
    `Best regards,${sign ? `\n${sign}` : ""}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: parts.subject.trim() || TEMPLATE.english.subject, text };
}

/** The clean version used when the AI is off, busy, or its draft fails the check. */
export function templateReply(input: ReplyInput): Reply {
  const lang = input.style === "email" ? "english" : input.lang;
  const t = TEMPLATE[lang];
  const opening = input.style === "email" ? "Thank you for sharing the project details. Before I begin, I would like to confirm a few points so the work matches what you have in mind." : t.opening;
  return assemble(input, { ...t, opening, questions: input.questions });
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

/** Checks an AI draft; returns the reasons it can't be used (empty = usable). */
export function checkAiReply(input: ReplyInput, ai: AiReply): string[] {
  const problems: string[] = [];
  if (ai.questions.length !== input.questions.length) problems.push("question count changed");
  if (ai.questions.some((q) => !q.trim())) problems.push("empty question");
  const allowed = [...input.confirmed, ...input.questions].join("\n");
  const claims = unsupportedClaims([ai.subject, ai.opening, ai.nextStep, ...ai.questions].join("\n"), allowed);
  if (claims.length) problems.push(`not in the brief: ${claims.join(", ")}`);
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

/** wa.me opens WhatsApp (app or web) with the message filled in; the user picks the chat. */
export function whatsappLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(sendable(text))}`;
}

/** Some mail apps and Windows refuse very long mailto links; past this the body is shortened. */
export const MAILTO_MAX = 1800;

/**
 * mailto with an encoded subject and body. Line breaks are CRLF (%0D%0A), as RFC 6068 asks and
 * Outlook needs. A body too long for a link is cut at a line, with a note to paste the full
 * text, which the button copies at the same time.
 */
export function mailtoLink(reply: Pick<Reply, "subject" | "text">): string {
  const subject = encodeURIComponent(sendable(reply.subject ?? "").replace(/\s*\n\s*/g, " "));
  const lines = sendable(reply.text).split("\n");
  const build = (ls: string[], cut: boolean) =>
    `mailto:?subject=${subject}&body=${encodeURIComponent((cut ? [...ls, "", "[The full message is copied: paste it here]"] : ls).join("\r\n"))}`;
  let url = build(lines, false);
  for (let n = lines.length - 1; url.length > MAILTO_MAX && n > 0; n--) url = build(lines.slice(0, n), true);
  return url;
}

/** A short fingerprint of what a draft was written from, so the screen can say when it is out of date. */
export function basisOf(input: ReplyInput): string {
  const s = JSON.stringify([input.style, input.lang, input.confirmed, input.questions]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}
