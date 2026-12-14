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
import type { ProjectType, Question, SourceDoc } from "./engine/types";
import { englishCore, HINDI_RE as HINDI_WORDS_RE, isHinglish, youify } from "./phrasing";

export type ReplyStyle = "whatsapp" | "email";
export type ReplyLang = "english" | "hinglish";
export type ReplyTone = "friendly" | "formal" | "short";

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
  /** Friendly, formal or short: by default, how the client wrote. */
  tone?: ReplyTone;
  /** The client's business ("Sattva Yoga"), when the request names it. */
  clientBusiness?: string;
  /** What the client wants, from the brief only ("Website for Sattva Yoga, with class booking"). */
  goal?: string;
  /** Per question: its topic, whether it blocks the start, and a default the freelancer can offer. */
  plan?: { topic: string; blocker: boolean; fallback?: string }[];
  /**
   * The client's own words behind the brief ("before 15 Feb 2027", "Rs 50,000"): the AI may repeat
   * what the client wrote even where the brief words it differently ("By Sun, 14 Feb 2027").
   */
  said?: string[];
  /** Design work only (screens in Figma, a menu card, a logo): "so I design", never "build". */
  designOnly?: boolean;
}

/** What the AI is allowed to write. */
export interface AiReply {
  subject: string;
  opening: string;
  questions: string[];
  nextStep: string;
  /** One line restating what the client wants, from the brief. */
  goalLine?: string;
  /** Per question: the default offered if the client isn't sure ("" when none), in the reply's words. */
  defaults?: string[];
  /** Per thing the client asked: a short answer that promises no price, date or number. */
  answers?: string[];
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

/**
 * The recap as a person writes it: no raw "Feature: Pick their stylist" labels. What they need is
 * said once, the features are one list, and the rest (budget, deadline) keep their plain names.
 */
export function recapLines(confirmed: string[], lang: ReplyLang = "english"): string[] {
  const low = (t: string) => (/^[A-Z][a-z]/.test(t) && !/^[A-Z][a-z]+[A-Z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} ${lang === "hinglish" ? "aur" : "and"} ${xs[xs.length - 1]}`);
  const features = confirmed.filter((c) => /^Feature:\s*/.test(c)).map((c) => low(c.replace(/^Feature:\s*/, "").trim()));
  // What they need is one line, however many deliverables: "App" and "UI/UX design" are not two
  // "What you need" lines, and a name inside another ("App" in "App design") is said once.
  // "UI/UX design only" is what they need; "only" is how they said it.
  const made = confirmed.map((c) => /^(?:Deliverable|Kaam):\s*(.+)$/.exec(c)?.[1].trim().replace(/\s+only$/i, "")).filter((x): x is string => !!x);
  const needs = made.filter((x, i) => made.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i && !made.some((y) => y !== x && y.toLowerCase().includes(x.toLowerCase())));
  const out: string[] = [];
  let featuresAt = -1;
  let needAt = -1;
  for (const c of confirmed) {
    if (/^Feature:/.test(c)) {
      if (featuresAt < 0) featuresAt = out.push("") - 1;
      continue;
    }
    if (/^(?:Deliverable|Kaam):/.test(c)) {
      if (needAt < 0) needAt = out.push("") - 1;
      continue;
    }
    out.push(c);
  }
  if (needAt >= 0) out[needAt] = `${lang === "hinglish" ? "Kaam" : "What you need"}: ${needs.length > 1 ? [needs[0], ...needs.slice(1).map(low)].join(lang === "hinglish" ? " aur " : " and ") : needs[0]}`;
  if (featuresAt >= 0) out[featuresAt] = `${lang === "hinglish" ? "Zaroori features" : "It should include"}: ${list([...new Map(features.map((f) => [f.toLowerCase(), f])).values()])}`;
  // The recap never lists the same line twice.
  return [...new Map(out.map((l) => [l.toLowerCase(), l])).values()].map((l) => `- ${l}`);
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

/** The client's own name, when they give it: "I'm Kabir", "This is Meera", or a sign-off line. */
export function clientNameOf(sources: Pick<SourceDoc, "text" | "chatFrom">[]): string | undefined {
  // A WhatsApp chat says who sent it ("Simran: …"), the same as an email's sign-off.
  const from = sources.find((s) => s.chatFrom)?.chatFrom;
  if (from) return from;
  const text = sources.map((s) => s.text).join("\n");
  const NOT = /^(?:a|an|the|looking|planning|from|in|on|at|here|interested|sure|not|very|so|just|also|writing|reaching|starting|opening|running|trying|hoping|happy|glad|going|ok|okay|good|fine|available|free|new|your|our|my)$/i;
  const said = /\b(?:I'm|I’m|I am|this is|my name is|mera naam|main)\s+(\p{Lu}[\p{Ll}]+)(?:\s+(\p{Lu}[\p{Ll}]+))?/u.exec(text);
  if (said && !NOT.test(said[1])) return said[1];
  const sign = /(?:^|\n)\s*(?:regards|best regards|warm regards|kind regards|thanks|thank you|cheers|sincerely|dhanyavaad)[,.!]?\s*\n\s*(?:[-–]\s*)?(\p{Lu}[\p{Ll}]+)(?:\s+\p{Lu}[\p{Ll}]+)?\s*(?:\n|$)/iu.exec(text);
  if (sign && !NOT.test(sign[1])) return sign[1];
  return undefined;
}

/** Kept for callers: Short no longer drops questions, so this is only a ceiling for nothing. */
export const SHORT_MAX = Infinity;

/**
 * The questions a reply in this tone asks: every one, in every tone. Short is shorter in its
 * wording, intro and close, never by dropping a question (it used to drop brand colours).
 */
export function questionsForTone<T extends { priority: string }>(questions: T[], tone?: ReplyTone): T[] {
  void tone;
  return questions;
}

/** The tone a draft's reply uses: the user's pick, else formal for an email and how the client wrote for WhatsApp (Short only when picked). */
export function replyToneOf(state: { style?: ReplyStyle; tone?: ReplyTone } | undefined, sources: Pick<SourceDoc, "text" | "chatFrom">[]): ReplyTone {
  const style = state?.style ?? detectStyle(sources);
  const written = detectTone(sources);
  return state?.tone ?? (style === "email" ? "formal" : written === "short" ? "friendly" : written);
}

/** How the client wrote: formal ("Dear Sir… Regards"), short (a quick line), or friendly. */
export function detectTone(sources: Pick<SourceDoc, "text">[]): ReplyTone {
  const text = sources.map((s) => s.text).join("\n");
  if (/\b(?:dear|regards|sincerely|kindly|respected|we require|we would like|please find|greetings|yours (?:truly|faithfully))\b/i.test(text)) return "formal";
  const words = text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
  return words > 0 && words < 22 ? "short" : "friendly";
}

/** Where the client wrote from: an email (subject, "Dear", a sign-off) gets an email back. */
export function detectStyle(sources: Pick<SourceDoc, "text" | "chatFrom">[]): ReplyStyle {
  if (sources.some((s) => s.chatFrom)) return "whatsapp";
  const text = sources.map((s) => s.text).join("\n");
  return /^\s*subject\s*:|\b(?:dear (?:sir|madam|team|\p{Lu})|regards|sincerely|yours (?:truly|faithfully))\b/imu.test(text) ? "email" : "whatsapp";
}

type Topic = "scope" | "content" | "style" | "time" | "other" | "setup" | "devices" | "when" | "money";
const TOPIC_OF: Record<string, Topic> = { deliverable: "scope", scope: "scope", features: "scope", platform: "setup", content: "content", style: "style", deadline: "time", budget: "time", done: "other", other: "other" };
const TOPIC_NAME: Record<ReplyLang, Record<Topic, string>> = {
  english: { scope: "What it includes", content: "Content", style: "Look and feel", time: "Timing and budget", other: "Other details", setup: "Domain and hosting", devices: "Devices", when: "Timing", money: "Budget" },
  hinglish: { scope: "Kaam ke baare mein", content: "Text aur photos", style: "Design", time: "Time aur budget", other: "Kuch aur baatein", setup: "Domain aur hosting", devices: "Devices", when: "Time", money: "Budget" },
};

/**
 * A default the freelancer can offer when the client isn't sure, per kind of question. Fixed
 * text, so the AI never makes one up; it may only reword it.
 */
/** The pages a website for this kind of business usually has: a café's include its menu. */
export function defaultPages(about = ""): string[] {
  if (/\bcloud kitchen\b|\bdelivery only\b|\btiffin\b/i.test(about)) return ["Home", "Menu", "Order online", "About", "Contact"];
  if (/(?<!\p{L})(?:restaurant|cafe|café|bakery|dhaba|food|catering|sweets?|juice bar|pizza|biryani|tapri|chai)(?!\p{L})/iu.test(about)) return ["Home", "Menu", "About", "Gallery", "Contact"];
  // A gym's members look for plans and prices, and who will train them.
  if (/(?<!\p{L})(?:gym|fitness|crossfit|workout|zumba|yoga|pilates)(?!\p{L})/iu.test(about)) return ["Home", "Classes and timetable", "Membership plans", "Trainers", "Contact"];
  return ["Home", "About", "Services", "Gallery", "Contact"];
}

const listOf = (xs: string[], and: string) => `${xs.slice(0, -1).join(", ")} ${and} ${xs[xs.length - 1]}`;

function fallbackFor(q: Question, type: ProjectType, lang: ReplyLang, about = ""): string | undefined {
  // Only for the checklist's own questions: never under "what do you mean by simple".
  if (q.kind && q.kind !== "missing") return undefined;
  const t = `${q.original ?? q.text} ${q.point ?? ""}`.toLowerCase();
  const en = (() => {
    // The question already offers to set them up: saying it again right under it is no default.
    if (/domain|hosting/.test(t)) return /set (?:them|it) up/.test(t) ? undefined : "If you don’t have them yet, I can set them up for you.";
    if (type === "website" && /\bpages?\b/.test(t)) {
      const pages = defaultPages(about);
      return lang === "hinglish" ? `PAGES:${pages.length}:${listOf(pages, "aur")}` : `If you’re not sure, I’ll plan for ${pages.length} pages: ${listOf(pages, "and")}.`;
    }
    if (type === "mobile_app" && /android|iphone|ios|platform|devices/.test(t)) return "If you’re not sure, I’ll plan for Android first.";
    if (/file formats?|svg|png/.test(t)) return "If you’re not sure, I’ll send SVG, PNG and PDF files.";
    if (q.decisionKey === "content" || /text and photos|photos/.test(t)) return "If they aren’t ready, I’ll start with placeholder text and photos and swap yours in later.";
    if (q.decisionKey === "style" || /look you like|logos you like|examples of/.test(t)) return "If you don’t have examples, I’ll share 2–3 style options for you to pick from.";
    return undefined;
  })();
  if (!en || lang === "english") return en;
  const pagesHi = /^PAGES:(\d+):(.*)$/.exec(en);
  if (pagesHi) return `Agar pakka nahi hai, toh main ${pagesHi[1]} pages plan karunga: ${pagesHi[2]}.`;
  const hi: Record<string, string> = {
    "If you don’t have them yet, I can set them up for you.": "Agar abhi nahi hain, toh main set up kar dunga.",
    "If you’re not sure, I’ll plan for 5 pages: Home, About, Services, Gallery and Contact.": "Agar pakka nahi hai, toh main 5 pages plan karunga: Home, About, Services, Gallery aur Contact.",
    "If you’re not sure, I’ll plan for Android first.": "Agar pakka nahi hai, toh main pehle Android plan karunga.",
    "If you’re not sure, I’ll send SVG, PNG and PDF files.": "Agar pakka nahi hai, toh main SVG, PNG aur PDF files bhejunga.",
    "If they aren’t ready, I’ll start with placeholder text and photos and swap yours in later.": "Agar abhi ready nahi hain, toh main placeholder text aur photos se shuru karunga, aur baad mein aapke bheje hue text aur photos laga dunga.",
    "If you don’t have examples, I’ll share 2–3 style options for you to pick from.": "Agar examples nahi hain, toh main 2–3 style options bhejunga, aap unmein se ek choose kar lijiye.",
  };
  return hi[en];
}

/**
 * For each question in the reply: its topic, whether it blocks the start (at most two: blockers
 * first, else the most important one), and a default to offer.
 */
export function replyPlan(questions: Question[], type: ProjectType, lang: ReplyLang, about = ""): NonNullable<ReplyInput["plan"]> {
  const blockers = questions.map((q, i) => (q.priority === "blocker" ? i : -1)).filter((i) => i >= 0).slice(0, 2);
  if (!blockers.length) {
    const top = questions.findIndex((q) => q.priority === "important");
    if (top >= 0) blockers.push(top);
  }
  // Each heading says what is under it: "Timing and budget" only over both, "Domain and hosting"
  // over the domain question (an app's platform question is about devices).
  const has = (k: string) => questions.some((q) => q.decisionKey === k);
  const topicOf = (q: Question): Topic => {
    const t = TOPIC_OF[q.decisionKey] ?? "other";
    if (t === "setup") return type === "website" ? "setup" : "devices";
    if (t === "time") return has("deadline") && has("budget") ? "time" : q.decisionKey === "budget" ? "money" : "when";
    return t;
  };
  return questions.map((q, i) => ({
    topic: TOPIC_NAME[lang][topicOf(q)],
    blocker: blockers.includes(i),
    fallback: fallbackFor(q, type, lang, about),
  }));
}

/** Which lines of the AI's reply say something the template doesn't (shown highlighted). */
export function changedLines(ai: string, template: string): boolean[] {
  const flat = (l: string) => l.trim().toLowerCase().replace(/^\d+\.\s*/, "").replace(/\s+/g, " ");
  const known = new Set(template.split("\n").map(flat));
  return ai.split("\n").map((l) => !!l.trim() && !known.has(flat(l)));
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

/**
 * The email's subject, from the request: "Questions about the Kapoor Legal Associates website",
 * "Questions about your cloud kitchen website". Written by code so it is always specific.
 */
export function subjectFor(input: Pick<ReplyInput, "goal" | "clientBusiness" | "lang">): string | undefined {
  const m = /^(.+?)\s+for\s+(?:the\s+)?(.+)$/i.exec(input.goal?.trim() ?? "");
  const noun = (m?.[1] ?? input.goal ?? "").trim();
  if (!noun || /^(?:request|project)$/i.test(noun)) return undefined;
  const thing = /^[A-Z][a-z]/.test(noun) && !/^[A-Z]{2}/.test(noun) ? noun.charAt(0).toLowerCase() + noun.slice(1) : noun;
  const named = input.clientBusiness?.trim() || (m && /^\p{Lu}/u.test(m[2]) ? m[2] : "");
  const kind = !named && m ? m[2] : "";
  if (input.lang === "hinglish") return named ? `${named} ${thing} ke baare mein kuch sawaal` : kind ? `Aapke ${kind} ${thing} ke baare mein kuch sawaal` : `Aapke ${thing} ke baare mein kuch sawaal`;
  return named ? `Questions about the ${named} ${thing}` : kind ? `Questions about your ${kind} ${thing}` : `Questions about your ${thing}`;
}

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

/** The greeting, from the style and tone: a formal message never opens with "Hi!". */
export function greeting(input: Pick<ReplyInput, "style" | "lang" | "tone" | "clientName">): string {
  const name = input.clientName?.trim();
  const tone = input.tone ?? (input.style === "email" ? "formal" : "friendly");
  if (input.lang === "hinglish") return tone === "formal" ? `Namaste${name ? ` ${name}` : ""},` : `Hi${name ? ` ${name}` : ""}!`;
  if (tone === "formal") return name ? `Dear ${name},` : "Hello,";
  return tone === "short" ? `Hi${name ? ` ${name}` : ""},` : `Hi${name ? ` ${name}` : ""}!`;
}

const HEADS: Record<ReplyLang, { first: [string, string]; rest: string; asked: string }> = {
  english: { first: ["Before I can start, I need this answer:", "Before I can start, I need these answers:"], rest: "And a few more details:", asked: "You asked:" },
  hinglish: { first: ["Kaam shuru karne se pehle yeh jawab zaroori hai:", "Kaam shuru karne se pehle yeh jawab zaroori hain:"], rest: "Kuch aur sawaal:", asked: "Aapne poocha:" },
};

/**
 * The AI's version: the client's goal in one line, the questions that block the start first, the
 * rest grouped by topic, each with a default the freelancer can go with, and an answer to what
 * the client asked. Code still writes the greeting, the numbering, the recap and the sign-off.
 */
/** Short: a one-line hello, the questions, a one-line close. */
const SHORT: Record<ReplyLang, { opening: string; nextStep: string }> = {
  english: { opening: "A few quick questions before I start:", nextStep: "Once you reply, I’ll send the brief." },
  hinglish: { opening: "Shuru karne se pehle kuch quick sawaal:", nextStep: "Jawab milte hi brief bhej dunga." },
};
const firstSentence = (t: string) => (t.trim().match(/^[^.!?]*[.!?:]?/)?.[0] ?? t).trim();

/**
 * Short is clearly shorter: a one-line intro, at most 5 numbered questions with no headings,
 * defaults or recap, the client's own asks in one line, and a one-line close.
 */
function assembleShort(input: ReplyInput, parts: Pick<AiReply, "opening" | "nextStep" | "questions">, ai: boolean): Reply {
  const e = EMAIL[input.lang];
  const sign = signOff(input);
  const s = SHORT[input.lang];
  const intro = ai && parts.opening.trim() ? firstSentence(parts.opening) : s.opening;
  const close = ai && parts.nextStep.trim() ? firstSentence(parts.nextStep) : s.nextStep;
  const asks = (input.clientAsks ?? []).map((q) => q.trim()).filter(Boolean);
  const theirs = asks.length ? (input.lang === "hinglish" ? "Aapke sawaalon ka jawab brief ke saath dunga." : "I’ll answer your questions with the brief.") : "";
  const text = [
    greeting({ ...input, tone: "short" }),
    intro,
    numbered(parts.questions),
    theirs,
    close,
    `${input.style === "email" ? e.close : "Thanks!"}${sign ? `\n${sign}` : ""}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return input.style === "email" ? { subject: subjectFor(input) ?? e.subject, text } : { text };
}

function assembleAi(input: ReplyInput, parts: AiReply): Reply {
  if (input.tone === "short") return assembleShort(input, parts, true);
  const plan = input.plan ?? [];
  const tone = input.tone ?? (input.style === "email" ? "formal" : "friendly");
  const h = HEADS[input.lang];
  const idx = parts.questions.map((_, i) => i);
  // Questions keep the review's order, so "question 6" in the review and the plan is question 6
  // here too: the "first" block is only the blockers already at the top, and a topic heading only
  // groups questions that sit next to each other (never pulls a later one up).
  const lead = idx.findIndex((i) => !plan[i]?.blocker);
  const first = lead < 0 ? idx : idx.slice(0, lead);
  const rest = idx.slice(first.length);
  const runs: number[][] = [];
  for (const i of rest) {
    const last = runs[runs.length - 1];
    if (last && (plan[last[0]]?.topic ?? "") === (plan[i]?.topic ?? "")) last.push(i);
    else runs.push([i]);
  }
  let n = 0;
  const line = (i: number) => {
    n += 1;
    const d = parts.defaults?.[i]?.trim();
    return `${n}. ${parts.questions[i].trim()}${d ? `\n   ${d}` : ""}`;
  };
  const blocks: string[] = [];
  if (first.length) blocks.push(`${h.first[first.length === 1 ? 0 : 1]}\n${first.map(line).join("\n")}`);
  if (runs.length < 2) {
    if (rest.length) blocks.push(`${first.length ? `${h.rest}\n` : ""}${rest.map(line).join("\n")}`);
  } else {
    // A heading is used once: a later run of the same topic carries on the block before it.
    const used = new Set<string>();
    for (const mine of runs) {
      const t = plan[mine[0]]?.topic ?? "";
      if (t && used.has(t) && blocks.length) blocks[blocks.length - 1] += `\n${mine.map(line).join("\n")}`;
      else blocks.push(`${t ? `${t}:\n` : ""}${mine.map(line).join("\n")}`);
      used.add(t);
    }
  }
  const asks = (input.clientAsks ?? []).map((q) => q.trim()).filter(Boolean);
  const answered =
    asks.length && parts.answers?.length === asks.length
      ? asks.map((q, i) => `${h.asked} “${q}”\n${parts.answers![i].trim()}`).join("\n\n")
      : theirQuestions(input.clientAsks, input.lang);
  const sign = signOff(input);
  const e = EMAIL[input.lang];
  const recap = input.style === "email" && input.confirmed.length ? `${e.noted}\n${recapLines(input.confirmed, input.lang).join("\n")}` : "";
  const close = input.style === "email" || tone === "formal" ? e.close : "Thanks!";
  // A short thanks first, then one line on what they want: two whole sentences, never a run-on.
  const ended = (t: string) => (t && !/[.!?:]$/.test(t) ? `${t}.` : t);
  const intro = [ended(firstSentence(parts.opening)), ended(firstSentence(parts.goalLine ?? ""))].filter(Boolean).join(" ");
  // The close says once what happens next: not again right after the answer to their ask.
  const next = parts.nextStep.trim();
  const sections = [greeting(input), intro, recap, ...blocks, answered, answered && next && sameness(answered, next) > 0.35 ? "" : ended(next), `${close}${sign ? `\n${sign}` : ""}`];
  // No section twice, however the AI wrote it.
  const seen = new Set<string>();
  const text = sections
    .filter((x) => {
      const k = x.trim().toLowerCase().replace(/\s+/g, " ");
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .join("\n\n");
  return input.style === "email" ? { subject: subjectFor(input) ?? (parts.subject.trim() || e.subject), text } : { text };
}

export function assemble(input: ReplyInput, parts: AiReply): Reply {
  if (parts.goalLine !== undefined) return assembleAi(input, parts);
  if (input.tone === "short") return assembleShort(input, parts, false);
  const name = input.clientName?.trim();
  const theirs = theirQuestions(input.clientAsks, input.lang);
  const sign = signOff(input);
  if (input.style === "whatsapp") {
    const hi = input.tone ? greeting(input) : `Hi${name ? ` ${name}` : ""}!`;
    const thanks = input.lang === "hinglish" ? "Thanks!" : "Thanks!";
    const text = [hi, parts.opening.trim(), numbered(parts.questions), theirs, parts.nextStep.trim(), sign ? `${thanks}\n${sign}` : thanks]
      .filter(Boolean)
      .join("\n\n");
    return { text };
  }
  // Email: formal, in one language (English unless the user picks Hinglish).
  const e = EMAIL[input.lang];
  const recap = input.confirmed.length ? `${e.noted}\n${recapLines(input.confirmed, input.lang).join("\n")}` : "";
  const text = [
    input.tone ? greeting(input) : e.greet(name),
    parts.opening.trim(),
    recap,
    `${e.ask}\n\n${numbered(parts.questions)}`,
    theirs,
    parts.nextStep.trim(),
    `${e.close}${sign ? `\n${sign}` : ""}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: subjectFor(input) ?? (parts.subject.trim() || e.subject), text };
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
  // Design-only work is designed, not built: "so I design exactly what you need".
  const t = input.designOnly ? { ...TEMPLATE[input.lang], opening: TEMPLATE[input.lang].opening.replace("so I build", "so I design").replace("wahi banaun", "wahi design karun") } : TEMPLATE[input.lang];
  if (input.style === "email") {
    const e = EMAIL[input.lang];
    return assemble(input, { subject: e.subject, opening: e.opening, nextStep: e.nextStep, questions: input.questions });
  }
  return assemble(input, { ...t, questions: input.questions });
}

/* ---------------- The check ---------------- */

const MONTHS = "january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec";
const DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const FESTIVALS = "valentine|valentines|diwali|deepavali|holi|dussehra|rakhi|raksha bandhan|ganesh chaturthi|ganpati|eid|christmas|new year|republic day|independence day|navratri|pongal|onam";
const RELATIVE = "tomorrow|tonight|next week|next month|this week|this weekend|kal|parso|agle hafte|agle mahine";
const WORDS = new RegExp(`(?<![\\p{L}])(${MONTHS}|${DAYS}|${FESTIVALS}|${RELATIVE})(?![\\p{L}])`, "giu");

/**
 * Every claim in the AI's words that the brief and questions don't already contain:
 * numbers and amounts (₹15,000 = 15000 = 15k), months, weekdays, festivals and relative dates.
 */
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50, hundred: 100, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, das: 10 };
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * What the brief allows, said the other ways a formal reply may say it: "four pages" also allows
 * "4 pages", and "30 Jan" also allows "January".
 */
function allowedForms(allowed: string): string {
  const t = allowed.toLowerCase();
  const extra: string[] = [];
  for (const [w, n] of Object.entries(NUMBER_WORDS)) if (new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, "u").test(t)) extra.push(String(n));
  for (const m of MONTH_NAMES) if (new RegExp(`(?<![\\p{L}])${m.slice(0, 3)}`, "u").test(t)) extra.push(m);
  // "Sun, 14 Feb" also allows "Sunday, 14 February".
  for (const d of DAYS.split("|")) if (new RegExp(`(?<![\\p{L}])${d.slice(0, 3)}(?![\\p{L}])`, "u").test(t)) extra.push(d);
  return extra.length ? `${allowed}\n${extra.join(" ")}` : allowed;
}

export function unsupportedClaims(aiText: string, given: string): string[] {
  const allowed = allowedForms(given);
  const nums = (t: string) =>
    (t.match(/\d[\d,]*(?:\.\d+)?(?:[ \t]*(?:k|lakh|lac|thousand)(?![\p{L}]))?/giu) ?? []).map((n) => {
      const base = Number(n.replace(/[^\d.]/g, "").replace(/\.$/, ""));
      const mult = /k|thousand/i.test(n) ? 1000 : /lakh|lac/i.test(n) ? 100000 : 1;
      return String(base * mult);
    });
  const okNums = new Set(nums(allowed));
  const okText = allowed.toLowerCase();
  const out: string[] = [];
  for (const raw of aiText.match(/\d[\d,]*(?:\.\d+)?(?:[ \t]*(?:k|lakh|lac|thousand)(?![\p{L}]))?/giu) ?? []) {
    const [n] = nums(raw);
    if (!okNums.has(n)) out.push(raw.trim().replace(/[.,]+$/, ""));
  }
  for (const m of aiText.matchAll(WORDS)) {
    if (!okText.includes(m[1].toLowerCase())) out.push(m[1]);
  }
  return [...new Set(out)];
}

/** A line's leading numbering, bullets, quote markers (">", "»", "|") and stray punctuation. */
const LEAD = /^(?:[\s,;:.>»›|]|&gt;|\d+[.)](?=\s|>|$)|[-•*](?=\s|>|$))+/;
const lead = (line: string) => line.replace(LEAD, "");

/** Tidy what the AI returns: no numbering of its own (code numbers the questions), no stray spaces. */
export function cleanAiReply(ai: AiReply): AiReply {
  // No emoji in any tone: a client message to a business reads cleaner without them.
  const t = (s: string) => s.replace(/(?:\p{Extended_Pictographic}|\u{FE0F}|\u{200D})+/gu, "").replace(/[ \t]{2,}/g, " ").replace(/\s+\n/g, "\n").trim();
  return {
    subject: t(ai.subject),
    opening: t(ai.opening),
    nextStep: t(ai.nextStep),
    // Strips numbering, bullets and stray leading punctuation, e.g. "2. ", "- " or ",Aapke".
    // Also quote markers, in any order and any number: "2. >Will you…", "> 2) Will…", "» Will…".
    questions: ai.questions.map((q) => t(lead(q))),
    ...(ai.goalLine !== undefined ? { goalLine: t(ai.goalLine) } : {}),
    ...(ai.defaults ? { defaults: ai.defaults.map((d) => t(lead(d))) } : {}),
    ...(ai.answers ? { answers: ai.answers.map(t) } : {}),
  };
}

/**
 * Fits the AI's draft to what code gave it, only ever by taking things out: a default under a
 * question code offered none for is dropped, extra or missing answers are trimmed or left to the
 * template's line, and in a Hinglish reply a question the AI left in English is replaced by code's
 * own Hinglish wording. Nothing is added that code didn't write.
 */
export function fitAiReply(input: ReplyInput, ai: AiReply): AiReply {
  const fallbacks = (input.plan ?? []).map((p) => p.fallback ?? "");
  const n = input.questions.length;
  const out: AiReply = { ...ai };
  if (ai.defaults) out.defaults = Array.from({ length: n }, (_, i) => (fallbacks[i] ? (ai.defaults![i] ?? "").trim() : ""));
  const asks = input.clientAsks ?? [];
  if (ai.answers && ai.answers.length !== asks.length) out.answers = undefined;
  // An answer that names things nobody wrote ("Home, About, WhatsApp Order") is the AI planning for
  // the client: the template's line answers instead.
  const known = [...input.confirmed, ...input.questions, ...asks, ...fallbacks, input.goal ?? "", input.clientBusiness ?? "", input.clientName ?? ""].join("\n").toLowerCase();
  if (out.answers?.some((a) => (a.match(/(?<=\S\s+)\p{Lu}[\p{L}]+/gu) ?? []).some((w) => !known.includes(w.toLowerCase())))) out.answers = undefined;
  if (input.lang === "hinglish" && ai.questions.length === n) out.questions = ai.questions.map((q, i) => (isHinglish(q) ? q : input.questions[i]));
  if (input.lang === "hinglish") {
    // An English opening or closing in a Hinglish reply becomes code's own Hinglish line.
    const own = EMAIL.hinglish;
    const english = (t: string) => !isHinglish(t) && (t.match(/\b(?:the|a|an|to|of|and|just|few|things|you|your|please|we|will|for|with|this|that|is|are|once|send|clarify)\b/gi)?.length ?? 0) >= 2;
    if (english(ai.opening)) out.opening = own.opening;
    if (english(ai.nextStep)) out.nextStep = own.nextStep;
    if (ai.goalLine && english(ai.goalLine)) out.goalLine = "";
  }
  // The client's page names stay as they wrote them: the AI's "Your Lawyers" goes back to "Our Lawyers".
  const names = [...new Set(input.confirmed.join("\n").match(/\b(?:Our|My)(?:\s+\p{Lu}[\p{L}'’&-]*)+/gu) ?? [])];
  const theirs = (t: string) => names.reduce((acc, n) => acc.split(n.replace(/^(?:Our|My)/, "Your")).join(n), t);
  // Broken Hinglish ("aapke laga dunga": a possessive with no noun) is never sent: the line becomes
  // code's own wording, or goes.
  if (input.lang === "hinglish") {
    const broken = (t: string) => /(?<!\p{L})(?:aapke|aapki|aapka|apne|apni|apna|mere|meri|mera)\s+(?:laga|lagaa|bhej|kar|de|daal|dal|rakh|bana|dikha)\p{L}*/iu.test(t);
    out.questions = out.questions.map((q, i) => (broken(q) && input.questions[i] ? input.questions[i] : q));
    if (out.defaults) out.defaults = out.defaults.map((d, i) => (broken(d) ? fallbacks[i] ?? "" : d));
    if (broken(out.opening)) out.opening = EMAIL.hinglish.opening;
    if (broken(out.nextStep)) out.nextStep = EMAIL.hinglish.nextStep;
    if (out.goalLine && broken(out.goalLine)) out.goalLine = "";
    if (out.answers?.some(broken)) out.answers = undefined;
  }
  // Every question ends with a question mark (a formal draft dropped them all).
  out.questions = out.questions.map((q) => (/\?["”’)]?$/.test(q.trim()) ? q.trim() : `${q.trim().replace(/[.!,;:\s]+$/, "")}?`));
  // A lone "Taaki main … samajh sakun." goes back onto the sentence it belongs to.
  out.opening = joinFragments(out.opening);
  out.nextStep = joinFragments(out.nextStep);
  if (out.goalLine) out.goalLine = joinFragments(out.goalLine);
  out.questions = out.questions.map(joinFragments);
  if (out.defaults) out.defaults = out.defaults.map(joinFragments);
  // "raha/rahi", "karunga/karungi": one form, never both with a slash.
  const one = (t: string) => t.replace(/\b(\p{L}+)\/(\p{L}+)\b/gu, (m, a: string, b: string) => (/^(?:rah|kar|chah|bhej|d|l|j|ga|gi)/i.test(a) && a.slice(0, 3).toLowerCase() === b.slice(0, 3).toLowerCase() ? a : m));
  out.opening = one(out.opening);
  out.nextStep = one(out.nextStep);
  if (out.goalLine) out.goalLine = one(out.goalLine);
  out.questions = out.questions.map(one);
  if (names.length) {
    out.opening = theirs(out.opening);
    out.nextStep = theirs(out.nextStep);
    if (out.goalLine) out.goalLine = theirs(out.goalLine);
    out.questions = out.questions.map(theirs);
    if (out.defaults) out.defaults = out.defaults.map(theirs);
    if (out.answers) out.answers = out.answers.map(theirs);
  }
  return out;
}

/** A sentence that can't stand alone: it starts with "so that", "because" or their Hindi words. */
const FRAGMENT_START = /^(?:taaki|takki|jisse|jis se|jisme|kyunki|kyonki|ki|so that|so as to|because|in order to)\b/i;

/** The sentences of a line, each with its end mark. */
const sentencesOf = (t: string) => t.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];

/**
 * A fragment ("Taaki main aapki zaroorat samajh sakun.") joined back onto the sentence before it,
 * as it was meant: "Kuch sawaal hain, taaki main aapki zaroorat samajh sakun." One with no sentence
 * before it stays, and the checker turns the draft down.
 */
export function joinFragments(t: string): string {
  const out: string[] = [];
  for (const s of sentencesOf(t)) {
    if (FRAGMENT_START.test(s) && out.length) out[out.length - 1] = `${out[out.length - 1].replace(/[.!?]+$/, "")}, ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
    else out.push(s);
  }
  return out.length ? out.join(" ") : t;
}

/** The fragments left in a draft: sentences that start with "Taaki", "Kyunki", "So that"… */
export function fragmentsIn(lines: string[]): string[] {
  return lines.flatMap(sentencesOf).filter((s) => FRAGMENT_START.test(s));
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
  const fallbacks = (input.plan ?? []).map((p) => p.fallback ?? "");
  const allowed = [...input.confirmed, ...input.questions, ...(input.clientAsks ?? []), ...fallbacks, input.goal ?? "", input.clientBusiness ?? "", input.clientName ?? "", ...(input.said ?? [])].join("\n");
  const all = [ai.subject, ai.opening, ai.nextStep, ai.goalLine ?? "", ...ai.questions, ...(ai.defaults ?? []), ...(ai.answers ?? [])].join("\n");
  // A default only where code offered one: the AI never makes one up.
  if (ai.defaults && (ai.defaults.length !== input.questions.length || ai.defaults.some((d, i) => d.trim() && !fallbacks[i]))) problems.push("made-up default");
  if (ai.answers && ai.answers.length !== (input.clientAsks ?? []).length) problems.push("answer count changed");
  const claims = unsupportedClaims(all, allowed);
  if (claims.length) problems.push(`not in the brief: ${claims.join(", ")}`);
  const invented = inventedFacts(all, allowed);
  if (invented.length) problems.push(`invented: ${invented.join(", ")}`);
  // One language per reply: an email or English WhatsApp has no Hinglish the brief didn't have;
  // a Hinglish WhatsApp asks every question in Hinglish.
  const lang = input.lang;
  // Names are not Hindi: "Desai Ka Dhaba" in an English email is the business, not Hinglish. One
  // stray word ("sa", "ho") is not a Hindi sentence either.
  const names = [input.clientBusiness, input.clientName, input.goal].filter(Boolean) as string[];
  const hindiIn = (t: string) => {
    let rest = t;
    for (const n of names) rest = rest.split(n).join(" ");
    return /[\u0900-\u097F]/.test(rest) || (rest.match(HINDI_WORDS_RE)?.length ?? 0) >= 2;
  };
  if (lang === "english" && [ai.opening, ai.nextStep, ai.subject, ai.goalLine ?? ""].some(hindiIn)) problems.push("Hinglish in an English reply");
  if (lang === "hinglish" && ai.questions.some((q) => !isHinglish(q))) problems.push("English question in a Hinglish reply");
  // Grammar: no sentence fragments ("Taaki main … samajh sakun." on its own).
  const fragments = fragmentsIn([ai.opening, ai.nextStep, ai.goalLine ?? "", ...ai.questions, ...(ai.defaults ?? []), ...(ai.answers ?? [])]);
  if (fragments.length) problems.push(`sentence fragment: ${fragments.map((f) => `“${f}”`).join(", ")}`);
  return problems;
}

/**
 * How much of a rewrite repeats the version before, by its words (0 = nothing, 1 = the same
 * words). Swapping a few synonyms keeps it high; a real new version brings it well down.
 */
export function sameness(a: string, b: string): number {
  const words = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((w) => w.length > 2) ?? []);
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** Above this a rewrite is only the old version with synonyms swapped. */
export const TOO_SAME = 0.6;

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

/**
 * How much email text goes straight into the mail app: 1,800 characters of subject and body (a
 * full formal email with a recap and eight questions). Counted as text, not as the encoded link,
 * where every space and line break takes three characters and 1,800 meant only about 1,000.
 */
export const MAILTO_MAX = 1800;
/** Past this the encoded link itself is too long for Windows and some mail apps. */
const MAILTO_LINK_MAX = 8000;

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
  return sendable(`${reply.subject ?? ""}${reply.text}`).length <= MAILTO_MAX && mailtoLink(reply, to).length <= MAILTO_LINK_MAX;
}

/** A short fingerprint of what a draft was written from, so the screen can say when it is out of date. */
export function basisOf(input: ReplyInput): string {
  const s = JSON.stringify([input.style, input.lang, input.confirmed, input.questions, ...(input.clientAsks?.length ? [input.clientAsks] : []), ...(input.tone ? [input.tone] : [])]);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}
