import { clientQuestions } from "./asks";
import { decisionsFor, variantOf } from "./checklists";
import { CORRECTION } from "./festivals";
import { describesBusiness, EXAMPLES_OF, PAGE_LIST_PATTERN, PAGE_NAME_PATTERN, PAGES_PATTERN } from "./lexicon";
import { contactSpans, unmaskText } from "./mask";
import { findQuote } from "./normalize";
import { formatBudget } from "./values";
import { countsOf, pointsOf, questionsOf } from "./points";
import { nameForLogo } from "./requests";
import { detectProjectType, mergeJoined, newId, rulesAnalysis, SMALL_ITEM } from "./rules";
import type { Analysis, Contact, DecisionKey, Item, ProjectType, Receipt, SourceDoc, Tension } from "./types";

/** Names written their own way in a label, however the AI or the client typed them: brands, festivals, languages, months and days. */
const NAMES = ["Android", "iOS", "iPhone", "iPad", "WhatsApp", "Instagram", "Facebook", "YouTube", "Google", "Shopify", "WordPress", "Razorpay", "Paytm", "UPI", "Diwali", "Holi", "Eid", "Christmas", "English", "Hindi", "Hinglish",
  "January", "February", "March", "April", "June", "July", "August", "September", "October", "November", "December",
  "Jan", "Feb", "Mar", "Apr", "Jun", "Jul", "Aug", "Sep", "Sept", "Oct", "Nov", "Dec",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * One style for the AI's labels: sentence case. It wrote "Online Ordering Feature" one run and
 * "online ordering feature" the next. Acronyms (SEO, UI) and words with inner capitals keep theirs,
 * and names are spelt their own way (Diwali, WhatsApp), including names the client wrote with
 * capitals ("Sweet Crumbs").
 */
export function labelCase(label: string, sourceText = ""): string {
  const names = new Map(NAMES.map((n) => [n.toLowerCase(), n]));
  // Capitalised words the client wrote mid-sentence are names (a sentence's first word may not be).
  for (const w of sourceText.match(/(?<![.!?]\s{0,3}|^)\b\p{Lu}[\p{Ll}\p{M}]+/gmu) ?? []) if (!names.has(w.toLowerCase())) names.set(w.toLowerCase(), w);
  // A label written all in capitals is shouting, not a row of acronyms: only short words (SEO, UI) stay.
  const shouting = !/\p{Ll}/u.test(label) && /\s/.test(label.trim());
  const acronym = shouting ? /^\p{Lu}{2,4}$/u : /^\p{Lu}{2,}$/u;
  let first = true;
  const cased = label.replace(/[\p{L}\p{M}][\p{L}\p{M}'’]*/gu, (w) => {
    const isFirst = first;
    first = false;
    const name = names.get(w.toLowerCase());
    if (name) return name;
    if (acronym.test(w) || /\p{Ll}\p{Lu}/u.test(w)) return w;
    const lower = w.toLowerCase();
    return isFirst ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  });
  // "may" is a month only beside a day or after "in", "by"…: "by 5 May", not "delivery may slip".
  return cased.replace(/(\d{1,2}(?:st|nd|rd|th)?\s+|\b(?:in|by|before|till|until|of|mid|early|late|end)\s+)may\b|\bmay(?=\s+\d)/gi, (m) => m.replace(/may$/i, "May").replace(/^may/i, "May"));
}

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

function contains(outer?: Receipt, inner?: Receipt): boolean {
  if (!outer || !inner || outer.sourceId !== inner.sourceId) return false;
  return outer.start <= inner.start && outer.end >= inner.end && outer.end - outer.start > inner.end - inner.start;
}

function overlaps(a?: Receipt, b?: Receipt): boolean {
  if (!a || !b || a.sourceId !== b.sourceId) return false;
  return a.start < b.end && b.start < a.end;
}

/** Words that only name the topic around a vague word: "clean look", "premium feel", "modern design". */
const LOOK_FILLER = /^(?:look|looks|feel|feeling|style|styling|design|vibe|vibes|theme|aesthetic|type|kind|one|something|lagna|lage|dikhe|chahiye|hona|ho)$/i;

/** Words that only join others. A quote never starts or ends on one, and is never only one. */
const JOINERS = /^(?:and|or|but|yet|so|also|the|a|an|to|of|with|aur|ya|lekin|par|sa|si|se|wala|wali|wale|hai|hain|bhi|ki|ka|ke|&|\+|,|-)$/i;

/** Trims joining words off the ends of a quote; null when nothing else is left. */
function tidy(r: Receipt | null, sources: SourceDoc[]): Receipt | null {
  if (!r) return null;
  const doc = sources.find((d) => d.id === r.sourceId);
  if (!doc) return r;
  let { start, end } = r;
  for (let guard = 0; guard < 6; guard++) {
    const text = doc.text.slice(start, end);
    const lead = /^\s*([^\s]+)\s+/.exec(text);
    const trail = /\s+([^\s]+)\s*$/.exec(text);
    if (lead && JOINERS.test(lead[1].replace(/[.,;:!?]+$/, ""))) start += lead[0].length;
    else if (trail && JOINERS.test(trail[1].replace(/[.,;:!?]+$/, ""))) end -= trail[0].length;
    else break;
  }
  const quote = doc.text.slice(start, end).trim();
  if (!quote || quote.split(/\s+/).every((w) => JOINERS.test(w.replace(/[.,;:!?]+$/, "")))) return null;
  const at = doc.text.indexOf(quote, start);
  return { ...r, quote, start: at, end: at + quote.length };
}

/** Phone numbers, emails and UPI IDs in the request, kept apart as contact details. */
export function findContacts(sources: SourceDoc[]): Contact[] {
  const out: Contact[] = [];
  for (const doc of sources) {
    for (const c of contactSpans(doc.text)) {
      if (out.some((o) => o.value.replace(/\D/g, "") === c.value.replace(/\D/g, "") && o.kind === c.kind && c.kind === "phone")) continue;
      if (out.some((o) => o.value.toLowerCase() === c.value.toLowerCase())) continue;
      const page = doc.pages?.find((p) => c.start >= p.start && c.start < p.end)?.page;
      out.push({ kind: c.kind, value: c.value, receipt: { quote: c.value, sourceId: doc.id, start: c.start, end: c.end, page } });
    }
  }
  return out;
}

const CONTACT_FILLER =
  /\b(?:call|calls|me|on|at|mail|email|e-mail|whatsapp|wa|contact|contacts|phone|number|no|mob|mobile|my|is|or|and|reach|ping|message|msg|par|pe|karo|kar|do|mera|meri|hai|us|here|this|anytime|for|details|more|info|text|dm|id|upi|pay|via|to|the|you|can|also|please|pls)\b/gi;

/** A point that is only someone's phone number or email ("Call me on 98…") is contact details, not a decision. */
function onlyContact(r: Receipt | undefined, contacts: Contact[]): boolean {
  if (!r) return false;
  const inside = contacts.filter((c) => c.receipt.sourceId === r.sourceId && c.receipt.start < r.end && r.start < c.receipt.end);
  if (!inside.length) return false;
  let rest = r.quote;
  for (const c of inside) rest = rest.split(c.value).join(" ");
  return rest.replace(/\[(?:PHONE|EMAIL|UPI)_\d+\]/g, " ").replace(CONTACT_FILLER, " ").replace(/[^\p{L}\p{N}]+/gu, "").length === 0;
}

const KIND_NOUNS: Partial<Record<ProjectType, RegExp>> = {
  website: /\b(?:web ?sites?|sites|web pages?|landing pages?)\b/i,
  mobile_app: /\b(?:apps|mobile apps?)\b/i,
  branding: /\b(?:logos|brands)\b/i,
};

/**
 * An AI question that asks about the wrong kind of work ("which websites do you like?" to a
 * client who wants a logo) is replaced by one made for this project.
 */
function fitsProject(question: string, type: ProjectType, sources: SourceDoc[]): boolean {
  const all = sources.map((s) => s.text).join(" ");
  return Object.entries(KIND_NOUNS).every(([t, re]) => t === type || !re!.test(question) || re!.test(all));
}

/** A one- or two-word quote that only describes the client's business: "small", "small bakery". */
/** The words are about what the client has now ("our current site is outdated"), not what they want. */
function aboutTheOld(r: Receipt, sources: SourceDoc[]): boolean {
  const text = sources.find((d) => d.id === r.sourceId)?.text ?? "";
  const from = Math.max(text.lastIndexOf(".", r.start - 1), text.lastIndexOf("\n", r.start - 1), text.lastIndexOf("!", r.start - 1), text.lastIndexOf("?", r.start - 1)) + 1;
  const ends = [".", "\n", "!", "?"].map((c) => text.indexOf(c, r.end)).filter((i) => i >= 0);
  const sentence = text.slice(from, ends.length ? Math.min(...ends) : text.length);
  return /\b(?:current|existing|old|present|outdated|right now|currently|at the moment|abhi wali|purani|purana)\b/i.test(sentence) && !/\b(?:new|redesign(?:ed)?|want|need|should|must|naya|nayi)\b/i.test(sentence.slice(0, Math.max(0, r.start - from)));
}

function aboutTheBusiness(r: Receipt, sources: SourceDoc[]): boolean {
  const doc = sources.find((d) => d.id === r.sourceId);
  const words = r.quote.trim().split(/\s+/);
  if (!doc || words.length > 3) return false;
  return (words.length === 1 && describesBusiness(doc.text, r.end)) || (words.length > 1 && describesBusiness(r.quote, words[0].length));
}

/**
 * Whether the client's budget or time is enough is the freelancer's judgment, never a question for
 * the client ("Is Rs.25,000 sufficient for membership booking?"). An AI point or clash that weighs
 * money or time against the work says nothing about what the client meant.
 */
const JUDGES_ENOUGH =
  /\b(?:sufficient|insufficient|enough|adequate|realistic|unrealistic|feasible|achievable|afford\w*|cover(?:s|ed)?\s+(?:the|all|this|that|it)|fit(?:s)?\s+(?:within|in)|within\s+(?:the|your|this|that)\s+(?:budget|price|timeline|time)|(?:tight|low|small|limited)\s+(?:budget|timeline|deadline)|budget\s+(?:vs|versus|against)|(?:vs|versus)\.?\s+(?:the\s+)?budget)\b/i;
const MONEY_OR_TIME = /\b(?:budget|cost|price|rs\.?|inr|₹|rupees?|lakh|amount|money|deadline|timeline|time|days?|weeks?|date)\b|₹|\d/i;

/** Words that say something about the content or assets: text, photos, a logo, a menu, who writes or sends them. */
const CONTENT_WORDS =
  /\b(?:content|text|copy|copies|words?|photos?|pictures?|images?|pics?|videos?|logos?|menus?|brochures?|catalogues?|price ?lists?|articles?|posts?|blogs?|captions?|write|writing|written|provide|send|share|give|ready|arrange|assets?|files?|drive|folder|denge|bhejenge)\b|फोटो|फ़ोटो|कंटेंट|टेक्स्ट/i;

const MARKETING = /^(?:the\s+|our\s+|a\s+)?(?:best|top|top[- ]notch|world[- ]class|amazing|awesome|great|excellent|outstanding|perfect|superb|fantastic|number one|no\.? ?1)(?:\s+(?:one|quality|service|website|site|app|design|work|in (?:town|the city|class)))?[.!]?$/i;

export function judgesEnough(...texts: (string | undefined)[]): boolean {
  const t = texts.filter(Boolean).join(" ");
  return JUDGES_ENOUGH.test(t) && MONEY_OR_TIME.test(t);
}

/**
 * Builds the final review. Every Confirmed or Unclear point must carry a receipt that the
 * quote checker found in the sources; AI points whose quote is not found are dropped.
 * Missing points come only from the checklist, never from the AI.
 */
/** Count words that really say an amount ("pandrah hazaar", "fifteen thousand"); a scale word alone ("hazaar") does not. */
const NUMBER_WORD =
  /(?<![\p{L}\p{M}])(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|ek|do|teen|char|chaar|paanch|panch|chhe|che|saat|aath|nau|das|gyarah|barah|baarah|terah|chaudah|pandrah|pandra|solah|satrah|atharah|unnis|bees|pachchees|pacchees|tees|chalis|chaalis|pachas|pachaas|saath|sattar|assi|sau|dedh|dhai|ढाई|डेढ़|एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस|बीस|पंद्रह|पच्चीस|तीस|पचास|सौ)(?![\p{L}\p{M}])/iu;

/**
 * Whether the client's words give an amount: digits, or number words. A misheard word in a voice
 * note ("Hazaru", "हाई") is never read as an amount.
 */
/** A gym's site lists its membership plans and trainers, so the pages question says so. */
/** Businesses whose site is classes, timetables, plans and trainers: gyms and yoga, dance or fitness studios. */
const CLASS_STUDIO = /(?<!\p{L})(?:gym|fitness|crossfit|workout|zumba|yoga|pilates|meditation|dance (?:studio|academy|class(?:es)?)|martial arts|karate|kickboxing|boxing club|aerobics)(?!\p{L})/iu;
export const GYM_PAGES_QUESTION = "Which pages do you need? For example Home, Classes and timetable, Membership plans, Trainers, Contact.";

/**
 * A gentle heads-up, never a conflict: a premium look, payments, bookings or logins on a small
 * budget ("a premium look, online payments and booking usually cost more than ₹40,000").
 */
export function budgetFit(items: Item[], type: ProjectType, variant?: string): string | undefined {
  if ((type !== "website" && type !== "mobile_app") || variant) return undefined;
  const budget = items.find((i) => i.decisionKey === "budget" && i.status === "confirmed");
  const value = budget ? formatBudget(`${budget.receipt?.quote ?? ""} ${budget.title}`) : null;
  const amount = value ? Number(value.replace(/[^\d]/g, "")) : 0;
  if (!amount || /–/.test(value ?? "")) return undefined;
  const rich = items.some((i) => i.decisionKey === "style" && /\b(?:premium|luxury|luxurious|high[- ]end|world[- ]class|like (?:nike|apple|zomato|swiggy|airbnb|cred|uber))\b/i.test(`${i.receipt?.quote ?? ""} ${i.title}`));
  const heavy = [...new Set(items.filter((i) => i.decisionKey === "features" && i.status === "confirmed").map((i) => i.title.replace(/^Feature:\s*/, "")).filter((t) => /payment|booking|login|account|e-?commerce|store|membership|dashboard/i.test(t)))];
  const limit = type === "mobile_app" ? (rich ? 150_000 : 100_000) : rich ? 50_000 : 30_000;
  if (amount >= limit || (!rich && heavy.length < (type === "mobile_app" ? 1 : 2)) || (rich && !heavy.length && type === "website")) return undefined;
  const names = [...(rich ? ["a premium look"] : []), ...heavy.map((h) => (/payment/i.test(h) ? "online payments" : h.toLowerCase()))];
  const list = names.length < 2 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `Heads-up: ${list} usually cost more than ${value}. Worth agreeing what goes in the first version before you quote.`;
}

export function namesAmount(quote: string): boolean {
  return /[\d०-९]/.test(quote) || NUMBER_WORD.test(quote);
}

/** Words that only join others: never a point of their own. */
const ONLY_JOINERS = /^[\s,.;:/&+-]*(?:(?:and|or|but|yet|also|aur|ya|lekin|par|with|the|a|an|n)[\s,.;:/&+-]*)+$/i;

/** Taste words: two of them describe one look ("modern" and "simple", "simple but premium"), never a clash. */
const TASTE = /^(?:warm|cozy|cosy|inviting|friendly|vibrant|colou?rful|fun|playful|calm|natural|soothing|peaceful|serene|soft|earthy|rustic|cheerful|bright|simple|simpler|basic|clean|minimal|minimalist|modern|premium|elegant|sleek|classy|luxury|luxurious|fresh|bold|professional|stylish|trendy|cool|beautiful|attractive|nice|good|user[- ]friendly|easy|use|to|high[- ]end|look(?:ing)?|feel|design|sa|si|lagna|chahiye|and|but|yet|aur|par|lekin|very|keep|it|a|an|the|nice|and|should|be|look|website|site|app)$/i;
const tasteOnly = (q: string) => {
  const words = q.toLowerCase().split(/[\s,.!?;:/&-]+/).filter(Boolean);
  return words.length > 0 && words.every((w) => TASTE.test(w)) && words.some((w) => !/^(?:and|but|yet|aur|par|lekin|very|keep|it|a|an|the|should|be|look|website|site|app|to|use|sa|si|lagna|chahiye|feel|design|looking)$/.test(w));
};
/** A deadline question about when work begins, and one that also asks when it is due. */
const ASKS_START = /\b(?:start|begin|commence|kick[- ]?off)\b/i;
const ASKS_FINISH = /\b(?:finish\w*|ready|deliver\w*|complet\w*|done|live|launch\w*|need\w*|due|deadline|by (?:when|what))\b/i;
/** A price or amount: set against a taste word it is the freelancer's judgment, not the client's clash. */
const MONEY_QUOTE = /₹|\brs\.?|\binr\b|\bbudget\b|\d\s*(?:k|lakh|thousand)\b|\d{4,}|\d{1,3}(?:,\d{2,3})+/i;

export function buildAnalysis(
  sources: SourceDoc[],
  ai: AiResult | null,
  maskMap: Record<string, string> = {},
  aiNote?: string,
  refDate: Date = new Date(),
): Analysis {
  // The AI's type, unless it says "other" where the rules know the job (a menu card is a printed
  // design job, not a general project).
  const ruled = detectProjectType(sources);
  // A printed piece the rules can see ("a5 brochure", "menu card, print ready") is a print job
  // whatever the AI calls it: never website questions about domains and hosting.
  const printed = ruled === "branding" && variantOf("branding", sources.map((s) => s.text).join("\n")) === "print";
  const projectType: ProjectType = ai && TYPES.includes(ai.projectType) && !printed && !(ai.projectType === "other" && ruled !== "other") ? ai.projectType : ruled;
  const rules = rulesAnalysis(sources, projectType, refDate);
  const variant = variantOf(projectType, sources.map((s) => s.text).join("\n"));
  const decisions = decisionsFor(projectType, variant);

  let droppedQuotes = 0;
  const items: Item[] = [];

  const contacts = findContacts(sources);

  for (const raw of ai?.items ?? []) {
    // A point whose only doubt is whether the money or time is enough: the client's words are clear.
    const a = raw.status === "unclear" && judgesEnough(raw.why, raw.question, raw.title) ? { ...raw, status: "confirmed" as const, title: raw.quote, why: "", question: "" } : raw;
    const found = findQuote(sources, unmaskText(a.quote, maskMap));
    if (!found) {
      droppedQuotes++;
      continue;
    }
    const receipt = tidy(found, sources);
    if (!receipt || onlyContact(receipt, contacts)) continue;
    // A quote of only punctuation (",") or a joining word ("and" in "modern and user-friendly") points at nothing.
    if (!/[\p{L}\p{N}]/u.test(receipt.quote) || ONLY_JOINERS.test(receipt.quote)) continue;
    // "small" in "a small bakery" (or the quote "small bakery") describes the business, not the work.
    if (a.status === "unclear" && aboutTheBusiness(receipt, sources)) continue;
    // "around 14 screens" is a count to plan with, not a vague word to ask about.
    if (a.status === "unclear" && /^(?:around|about|approx(?:imately)?|roughly|lagbhag|~)\s*\d+\s*\p{L}+$/iu.test(receipt.quote.trim())) continue;
    // "small" in "a small logo refresh" sizes that item, not the project.
    if (a.status === "unclear" && /^(?:small|tiny|little|minor|quick)$/i.test(receipt.quote.trim()) && SMALL_ITEM.test((sources.find((d) => d.id === receipt.sourceId)?.text ?? "").slice(receipt.end, receipt.end + 30))) continue;
    // Figma (or Adobe XD, Canva…) is the tool the designs are made in, not a platform the app runs
    // on: it never settles "Android, iPhone or both?". It is kept as a confirmed design tool.
    if (/^(?:in |on |using |via )?(?:figma|adobe xd|xd|sketch|canva|photoshop|illustrator)(?: (?:file|files|designs?|prototype))?$/i.test(receipt.quote.trim()) && a.decisionKey !== "other") {
      if (!items.some((i) => overlaps(i.receipt, receipt))) items.push({ id: newId("a"), status: "confirmed", decisionKey: "other", title: `Design tool: ${receipt.quote.trim().replace(/^(?:in|on|using|via)\s+/i, "")}`, why: "", question: "", receipt, origin: "ai" });
      continue;
    }
    // A page's name ("Contact Us", "Our Team") is a page to design, not a feature to build. A
    // "Menu" or "Gallery" can be either, so those stay.
    if (a.decisionKey === "features" && PAGE_NAME_PATTERN.test(receipt.quote.trim().replace(/ pages?$/i, "")) && /^(?:home|about(?: us)?|contact(?: us)?|(?:our|my) \p{L}+)(?: pages?)?$/iu.test(receipt.quote.trim())) continue;
    // Selling words ("the best", "world-class") aren't requirements to question.
    if (a.status === "unclear" && MARKETING.test(receipt.quote.trim())) continue;
    // A budget is confirmed only when the quote says an amount: "Hazaru" or "हाई" heard in a voice
    // note is not "a budget of one thousand" or "budget is high". It becomes a question instead.
    // "das din", "do hafte", "daswin tak" say when, never how much: not a budget.
    if (a.decisionKey === "budget" && /(?<![\p{L}])(?:din|dino|dinon|hafte|haftey|hafta|mahine|mahina|days?|weeks?|months?|tarikh|tareekh|daswin|dasvi|dasvin|tak)(?![\p{L}])/iu.test(receipt.quote) && !/(?:₹|rs\.?|rupaye|rupees?|hazaar|hazar|budget|\d\s?k\b|lakh)/i.test(receipt.quote)) continue;
    if (a.decisionKey === "budget" && a.status === "confirmed" && !namesAmount(receipt.quote)) {
      if (items.some((i) => i.decisionKey === "budget" && overlaps(i.receipt, receipt))) continue;
      items.push({ id: newId("a"), status: "unclear", decisionKey: "budget", title: "Budget not clear", why: "The words don’t give an amount.", question: `You said “${receipt.quote}”. What is the budget in rupees?`, receipt, origin: "ai" });
      continue;
    }
    const wrote = a.question ? unmaskText(a.question, maskMap) : undefined;
    // "When would you like to start?" doesn't say when the work is due: a vague deadline is asked
    // as the checklist asks it. Social posts do have a start date.
    const asked = wrote && a.decisionKey === "deadline" && variant !== "social" && ASKS_START.test(wrote) && !ASKS_FINISH.test(wrote) ? decisions.find((d) => d.key === "deadline")?.question ?? wrote : wrote;
    // Never "What exactly do you mean by …?": a clear sentence ("We require a one-page landing
    // page") or a plain feature ("menu") isn't questioned. An unclear point the AI can't ask a
    // real question about is dropped (taste words still get the examples question below).
    if (a.status === "unclear" && a.decisionKey !== "style" && !(asked && fitsProject(asked, projectType, sources))) continue;
    const question =
      asked && fitsProject(asked, projectType, sources)
        ? asked
        : a.decisionKey === "style"
          ? `You said “${receipt.quote}”. Can you share 2–3 ${EXAMPLES_OF[projectType]} that show what you mean?`
          : asked
            ? `What exactly do you mean by “${receipt.quote}”?`
            : undefined;
    const key = (KEYS.includes(a.decisionKey as DecisionKey) ? a.decisionKey : "other") as DecisionKey;
    // A printed piece has no features to build: "print ready" or "double-sided" is its size or files.
    if (variant === "print" && (key === "features" || (key === "deliverable" && /\bprint|sided|\ba\d\b/i.test(receipt.quote)))) continue;
    // "Content and assets" is who provides the text, photos and the like: a quote naming none of
    // them (the business's name, "Sweet Crumbs") says something else, so it isn't filed there.
    const decisionKey = key === "content" && !CONTENT_WORDS.test(receipt.quote) ? "other" : key;
    const dup = items.find((i) => i.status === a.status && i.decisionKey === decisionKey && overlaps(i.receipt, receipt));
    if (dup) continue;
    items.push({
      id: newId("a"),
      status: a.status,
      decisionKey,
      title: labelCase(unmaskText(a.title, maskMap).trim(), sources.map((d) => d.text).join("\n")) || receipt.quote,
      why: a.why ? unmaskText(a.why, maskMap) : undefined,
      question,
      receipt,
      origin: "ai",
    });
  }

  for (const r of rules.items) {
    if (onlyContact(r.receipt, contacts)) continue;
    if (r.status === "unclear") {
      // Prefer the rule's tighter quote ("ASAP") over an AI quote of the whole sentence.
      const wide = items.find((i) => i.status === "unclear" && i.decisionKey === r.decisionKey && contains(i.receipt, r.receipt));
      if (wide && r.receipt) {
        wide.receipt = r.receipt;
        continue;
      }
      // And the rule's joined vague phrase ("clean and fresh") over an AI quote of one word of it ("clean").
      const part = items.find((i) => i.status === "unclear" && i.decisionKey === r.decisionKey && contains(r.receipt, i.receipt));
      if (part && r.receipt) {
        part.receipt = r.receipt;
        part.term = r.term ?? part.term;
        part.question = r.question;
        continue;
      }
      // "cheapest option" is about money even where the AI filed it under the look: the budget is
      // unclear, not missing. A card whose whole quote is those words is that same point.
      if (r.decisionKey === "budget" && !items.some((i) => i.decisionKey === "budget")) {
        const misfiled = items.findIndex((i) => i.status === "unclear" && overlaps(i.receipt, r.receipt) && i.receipt!.start >= r.receipt!.start && i.receipt!.end <= r.receipt!.end);
        if (misfiled >= 0) items.splice(misfiled, 1);
        items.push(r);
        continue;
      }
      if (items.some((i) => i.status === "unclear" && overlaps(i.receipt, r.receipt))) continue;
      items.push(r);
    } else {
      // A date the rules resolved fully wins over the AI's reading of the same words: "before 9
      // January" (by 8 January) over the AI's "9 January", "Before Navratri" (a real date) over an AI
      // "unclear", and a corrected date keeps "updated by client".
      if (r.decisionKey === "deadline" && r.receipt && (/updated by client/i.test(r.title) || /^(?:before|by)\b/i.test(r.receipt.quote) || /\(\p{L}+ is \d/u.test(r.title))) {
        for (const i of items.filter((x) => x.decisionKey === "deadline" && overlaps(x.receipt, r.receipt))) items.splice(items.indexOf(i), 1);
      }
      // Colours or a reference the client gave are settled, even where the AI called them unclear.
      if (r.decisionKey === "style" && /^(?:Reference|Colours):/.test(r.title)) {
        for (const i of items.filter((x) => x.status === "unclear" && x.decisionKey === "style" && overlaps(x.receipt, r.receipt))) items.splice(items.indexOf(i), 1);
      }
      // Only skip a rule point that repeats one already made about the same decision.
      if (items.some((i) => i.decisionKey === r.decisionKey && overlaps(i.receipt, r.receipt))) continue;
      if (items.some((i) => i.status === "confirmed" && i.decisionKey === r.decisionKey && i.title.toLowerCase() === r.title.toLowerCase())) continue;
      items.push(r);
    }
  }

  // "clean" and "fresh" from the AI, or one from each side, become one point: "clean and fresh".
  mergeJoined(items, sources, projectType);

  // An unclear quote inside another on the same decision ("fresh" inside "clean and fresh") is the same point.
  for (const u of items.filter((i) => i.status === "unclear")) {
    const inside = items.some(
      (o) =>
        o !== u &&
        o.status === "unclear" &&
        o.decisionKey === u.decisionKey &&
        (contains(o.receipt, u.receipt) ||
          (!!o.receipt && !!u.receipt && o.receipt.sourceId === u.receipt.sourceId && o.receipt.start === u.receipt.start && o.receipt.end === u.receipt.end && items.indexOf(o) < items.indexOf(u))),
    );
    if (inside) items.splice(items.indexOf(u), 1);
  }

  // A vague word inside a confirmed phrase makes that decision unclear, not confirmed. When the
  // phrase adds nothing but filler ("clean and fresh look" around "clean and fresh"), it is the
  // same point: keep the one card, not two for the same words.
  for (const c of items.filter((i) => i.status === "confirmed")) {
    const vague = items.find((u) => u.status === "unclear" && u.decisionKey === c.decisionKey && overlaps(u.receipt, c.receipt));
    if (!vague) continue;
    const rest = c.receipt && vague.receipt ? (c.receipt.quote.slice(0, Math.max(0, vague.receipt.start - c.receipt.start)) + " " + c.receipt.quote.slice(Math.max(0, vague.receipt.end - c.receipt.start))).split(/[\s,.!?;:]+/).filter((w) => w && !JOINERS.test(w) && !LOOK_FILLER.test(w)) : ["?"];
    if (rest.length === 0) items.splice(items.indexOf(c), 1);
    else c.status = "unclear";
  }

  // "Can you also suggest colours?" hands a choice to the freelancer: it is listed as the client's
  // question (and answered in the reply), not scored as a point or asked back ("Any colours in mind?").
  const clientAsks = clientQuestions(sources);
  const handedOver = clientAsks.filter((q) => /\b(?:suggest\w*|recommend\w*|advi[sc]e|propose|help (?:me |us )?(?:choose|pick|decide)|you decide|your call|up to you|aapki marzi|(?:aap|you) (?:hi )?(?:decide|choose|pick|dekh|bata\w*))\b/i.test(q.quote));
  for (const i of [...items]) {
    const r = i.receipt;
    if (r && handedOver.some((q) => q.sourceId === r.sourceId && q.start <= r.start && q.end >= r.end)) items.splice(items.indexOf(i), 1);
  }

  // A phone number, email or UPI ID never shows in a quote, and a UPI line is how the client pays
  // you, never a feature: the quote stops before the contact, or the point goes.
  for (const i of [...items]) {
    const r = i.receipt;
    if (!r) continue;
    const hit = contacts.filter((c) => c.receipt.sourceId === r.sourceId && c.receipt.start < r.end && r.start < c.receipt.end);
    if (!hit.length && !(i.decisionKey === "features" && /\bupi\b/i.test(r.quote))) continue;
    if (i.decisionKey === "features" && (hit.some((c) => c.kind === "upi") || /\bupi\b/i.test(r.quote))) {
      items.splice(items.indexOf(i), 1);
      continue;
    }
    const text = sources.find((d) => d.id === r.sourceId)?.text ?? "";
    const cut = Math.min(...hit.map((c) => c.receipt.start));
    const kept = text.slice(r.start, cut).replace(/(?:[\s:,.(-]*\b(?:on|via|to|at|upi|id|number|no|call|whatsapp|mail|email)\b)*[\s:,.(-]*$/i, "").trimEnd();
    if (cut > r.start && /\p{L}{3,}/u.test(kept)) i.receipt = { ...r, quote: kept, end: r.start + kept.length };
    else items.splice(items.indexOf(i), 1);
  }

  // What the client already said settles it: colours or a reference settle the look, pages counted
  // or named settle the size, so the AI's taste-word or "simple" questions about them go.
  const lookSettled = items.some((i) => i.status === "confirmed" && i.decisionKey === "style" && /^(?:Reference|Colours):/.test(i.title));
  const sizeSettled = projectType !== "branding" && sources.some((d) => PAGES_PATTERN.test(d.text) || PAGE_LIST_PATTERN.test(d.text));
  for (const i of [...items]) {
    if (i.status !== "unclear") continue;
    if (lookSettled && i.decisionKey === "style") items.splice(items.indexOf(i), 1);
    else if (sizeSettled && (i.term === "Size of the project" || /^(?:simple|basic|minimal|small|sada|saadi)$/i.test(i.receipt?.quote.trim() ?? ""))) items.splice(items.indexOf(i), 1);
  }

  // A client correcting themselves ("before Diwali, actually Navratri", "20k… sorry, 25k") gave one
  // value, the latest: the earlier one goes, and the later one says it was updated.
  for (const key of ["deadline", "budget"] as const) {
    const hits = items.filter((i) => i.decisionKey === key && i.status === "confirmed" && i.receipt).sort((x, y) => x.receipt!.start - y.receipt!.start);
    for (let k = hits.length - 1; k > 0; k--) {
      const [x, y] = [hits[k - 1].receipt!, hits[k].receipt!];
      const doc = sources.find((d) => d.id === x.sourceId);
      if (!doc || x.sourceId !== y.sourceId) continue;
      if (!new RegExp(`\\b(?:${CORRECTION})\\b`, "i").test(doc.text.slice(x.start, y.end))) continue;
      items.splice(items.indexOf(hits[k - 1]), 1);
      if (!/updated by client/i.test(hits[k].title)) hits[k].title = `${hits[k].title} (updated by client)`;
    }
  }

  const tensions: Tension[] = [...rules.tensions];
  for (const t of ai?.tensions ?? []) {
    if (judgesEnough(t.why, t.question)) continue;
    const a = tidy(findQuote(sources, unmaskText(t.quoteA, maskMap)), sources);
    const b = tidy(findQuote(sources, unmaskText(t.quoteB, maskMap)), sources);
    if (!a || !b) {
      droppedQuotes++;
      continue;
    }
    if (tensions.some((x) => (overlaps(x.a, a) && overlaps(x.b, b)) || (overlaps(x.a, b) && overlaps(x.b, a)))) continue;
    tensions.push({ id: newId("t"), a, b, why: t.why, question: t.question });
  }
  // Not conflicts: words about the old site set against the new one ("outdated and confusing" vs
  // "modern"), words about the business ("small boutique" vs "payment"), and a date the client
  // corrected themselves.
  for (const t of [...tensions]) {
    const old = [t.a, t.b].map((r) => aboutTheOld(r, sources));
    const business = [t.a, t.b].some((r) => aboutTheBusiness(r, sources) || describesBusiness(sources.find((d) => d.id === r.sourceId)?.text ?? "", r.end));
    const corrected = t.a.sourceId === t.b.sourceId && new RegExp(`\\b(?:${CORRECTION})\\b`, "i").test(sources.find((d) => d.id === t.a.sourceId)?.text.slice(Math.min(t.a.start, t.b.start), Math.max(t.a.end, t.b.end)) ?? "");
    // "simple" or "small" (how big the work is) set against a feature ("booking") is no clash.
    const SIZE = /^(?:(?:a|an|the|very|keep it|nice and)\s+)?(?:simple|basic|small|minimal|clean|lightweight|sada|saadi)(?:\s+(?:website|site|app|design|page|one))?$/i;
    const FEATURE = /\b(?:book\w*|payments?|pay|login|sign[- ]?up|orders?|ordering|cart|shop|store|gallery|blog|chat|whatsapp|menu|form|map|reviews?|notifications?|admin|dashboard|e-?commerce)\b/i;
    const sizeVsFeature = (SIZE.test(t.a.quote.trim()) && FEATURE.test(t.b.quote)) || (SIZE.test(t.b.quote.trim()) && FEATURE.test(t.a.quote));
    // "modern" and "simple" are one look; "premium" against "₹40,000" is a judgment of the budget.
    // Only "simple" set against "premium" (plain against rich) can pull apart; "modern" and "simple" can't.
    const LUX = /\b(?:premium|luxury|luxurious|high[- ]end|classy|rich)\b/i;
    const PLAIN = /\b(?:simple|simpler|basic|minimal|minimalist|sada|saadi)\b/i;
    const plainVsRich = (LUX.test(t.a.quote) && PLAIN.test(t.b.quote)) || (LUX.test(t.b.quote) && PLAIN.test(t.a.quote));
    const twoTastes = tasteOnly(t.a.quote) && tasteOnly(t.b.quote) && !plainVsRich;
    const priceVsTaste = (MONEY_QUOTE.test(t.a.quote) && tasteOnly(t.b.quote)) || (MONEY_QUOTE.test(t.b.quote) && tasteOnly(t.a.quote));
    if (old[0] !== old[1] || business || corrected || sizeVsFeature || twoTastes || priceVsTaste) tensions.splice(tensions.indexOf(t), 1);
  }

  for (const d of decisions) {
    const covered = items.some((i) => i.decisionKey === d.key && i.status !== "missing");
    if (!covered) {
      // Never ask what the client already said: "in Figma" names the tool the designs go in.
      const tool = /\b(figma|adobe xd|sketch|canva|photoshop|illustrator)\b/i.exec(sources.map((s) => s.text).join("\n"))?.[1];
      const food = projectType === "website" && d.key === "scope" && variant !== "design" && /(?<!\p{L})(?:restaurant|cafe|café|bakery|cloud kitchen|dhaba|food|catering|tiffin|pizza|biryani|chai)(?!\p{L})/iu.test(sources.map((s) => s.text).join("\n"));
      const gym = projectType === "website" && d.key === "scope" && variant !== "design" && CLASS_STUDIO.test(sources.map((s) => s.text).join("\n"));
      // A menu card's content is its items and prices.
      const menu = variant === "print" && d.key === "content" && /\bmenu\b/i.test(sources.map((s) => s.text).join("\n"));
      // A logo client who wrote the name confirms its spelling, never gives it again.
      const logoName = projectType === "branding" && variant !== "print" && d.key === "content" ? nameForLogo(sources.map((s) => s.text).join("\n")) : undefined;
      const question = logoName ? `Should the logo show “${logoName}” exactly as written, and is there a tagline to add?` : menu ? "Will you send the final list of items and prices, and any photos or logo to use?" : d.key === "done" && variant === "design" && tool ? "Who will approve the final designs?" : food ? "Which pages do you need? For example Home, Menu, About, Contact." : gym ? GYM_PAGES_QUESTION : d.question;
      items.push({ id: newId("m"), status: "missing", decisionKey: d.key, title: d.label, question, origin: "rules" });
    }
  }

  // One look, one card: "premium" inside "look premium like Nike Training Club" is the same wish.
  for (const i of [...items]) {
    if (i.decisionKey !== "style" || !i.receipt) continue;
    const wider = items.find((o) => o !== i && o.decisionKey === "style" && o.receipt && o.receipt.sourceId === i.receipt!.sourceId && o.receipt.start <= i.receipt!.start && o.receipt.end >= i.receipt!.end && (o.receipt.end - o.receipt.start > i.receipt!.end - i.receipt!.start));
    if (wider && !tensions.some((t) => overlaps(t.a, i.receipt) || overlaps(t.b, i.receipt))) items.splice(items.indexOf(i), 1);
  }
  const budgetNote = budgetFit(items, projectType, variant);
  // A printed piece: "A5" settles the size only. Paper, sides and copies the client didn't give are
  // still asked, as missing.
  if (variant === "print" && projectType === "branding") {
    const all = sources.map((d) => d.text).join("\n");
    const gaps = [
      !/\b(?:matte|matt|gloss\w*|textured|art paper|card ?stock|\d{2,3}\s?gsm|paper)\b/i.test(all) && "which paper and finish",
      !/\b(?:single|double|one|two|both)[- ]sided\b|\bboth sides\b|\bfront and back\b|\b(?:bi|tri)[- ]?fold\b/i.test(all) && "single or double sided",
      !/\b\d[\d,]*\s*(?:copies|pieces|pcs|nos|prints|units)\b|\b(?:quantity|qty)\b/i.test(all) && "how many copies",
    ].filter((x): x is string => !!x);
    if (gaps.length && items.some((i) => i.decisionKey === "scope" && i.status === "confirmed")) {
      const list = gaps.length < 2 ? gaps[0] : `${gaps.slice(0, -1).join(", ")} and ${gaps[gaps.length - 1]}`;
      items.push({ id: newId("m"), status: "missing", decisionKey: "scope", title: "Paper, sides and copies", question: `${list.charAt(0).toUpperCase() + list.slice(1)}?`, origin: "rules" });
    }
  }
  // A studio's pages question, whoever wrote it (rules or AI), suggests its real pages, never
  // "Home, About, Services, Contact".
  if (projectType === "website" && variant !== "design" && CLASS_STUDIO.test(sources.map((s) => s.text).join("\n")))
    for (const i of items) if (i.decisionKey === "scope" && i.status !== "confirmed" && (i.status === "missing" || !i.receipt || /\bpages?\b/i.test(i.question ?? "")) && !/Classes and timetable/.test(i.question ?? "")) i.question = GYM_PAGES_QUESTION;

  const points = pointsOf({ projectType, items, tensions, variant }, refDate);
  const counts = countsOf(points);

  return {
    projectType,
    ...(variant ? { variant } : {}),
    items,
    tensions,
    questions: questionsOf(points, newId),
    clarity: { settled: counts.settled, total: counts.total },
    usedAI: !!ai,
    aiNote,
    ...(budgetNote ? { budgetNote } : {}),
    droppedQuotes,
    contacts,
    clientAsks,
  };
}

/** Recompute missing points, clarity and questions after the user changes a label. */
export function refreshAnalysis(analysis: Analysis): Analysis {
  const decisions = decisionsFor(analysis.projectType, analysis.variant);
  const items = analysis.items.filter((i) => i.status !== "missing");
  for (const d of decisions) {
    if (!items.some((i) => i.decisionKey === d.key)) {
      // Keep a business-fitted question ("Classes and timetable…") the first read chose.
      const before = analysis.items.find((i) => i.status === "missing" && i.decisionKey === d.key)?.question;
      items.push({ id: newId("m"), status: "missing", decisionKey: d.key, title: d.label, question: before ?? d.question, origin: "rules" });
    }
  }
  const points = pointsOf({ projectType: analysis.projectType, items, tensions: analysis.tensions, variant: analysis.variant });
  const counts = countsOf(points);
  return {
    ...analysis,
    items,
    clarity: { settled: counts.settled, total: counts.total },
    questions: questionsOf(points, newId),
  };
}
