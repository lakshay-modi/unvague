import { clientQuestions } from "./asks";
import { variantOf } from "./checklists";
import { findQuote } from "./normalize";
import type { Analysis, ProjectType, Question, Receipt, SourceDoc } from "./types";

/**
 * The Full brief: the Quick check's points, kept exactly as they are, plus extra checks that only
 * fit some requests (a gym site is asked about class timings, a logo never about hosting). Each
 * extra check is found in the message (with the client's words), assumed (a safe default, said
 * out loud), or to ask the client (it goes into the reply).
 */
export type DeepStatus = "found" | "assumed" | "ask";

export interface DeepCheck {
  id: string;
  label: string;
  status: DeepStatus;
  /** Found: what the client said, in a few words. Assumed: the assumption. Ask: why it matters. */
  note: string;
  /** For "ask": the question for the client. */
  question?: string;
  receipt?: Receipt;
  origin: "rules" | "ai";
  /** For "ask": whether its question goes in the reply. Only the most important few do by default; the rest are optional. */
  inReply?: boolean;
}

export interface Deep {
  checks: DeepCheck[];
  usedAI: boolean;
  /** Why the AI wasn't used, when it wasn't. */
  aiNote?: string;
  at: number;
}

export interface DeepDef {
  id: string;
  label: string;
  /** What the check looks for, in a line: also tells the AI what to look for. */
  hint: string;
  /** How much it matters (1 = most): only the most important open checks go in the reply. */
  rank: number;
  types: ProjectType[];
  /** Only for these businesses (gym, food…); all when absent. */
  business?: Business[];
  /** Only for printed pieces (brochures, flyers, menu cards), and never for anything else. */
  print?: boolean;
  /** Words in the request that settle it. */
  find?: RegExp;
  /** A safe default when the request says nothing. */
  assume?: (ctx: Ctx) => string | undefined;
  ask: (ctx: Ctx) => string;
}

type Business = "law" | "yoga" | "gym" | "food" | "salon" | "clinic" | "school" | "shop" | "hotel" | "property";

interface Ctx {
  type: ProjectType;
  text: string;
  thing: string;
  business?: Business;
}

const THING: Record<ProjectType, string> = { website: "site", mobile_app: "app", branding: "logo", content: "content", other: "work" };

const BUSINESS: [Business, RegExp][] = [
  // Law and accounts firms: people come for a consultation, not to "book, buy or visit".
  ["law", /\b(?:law firm|lawyers?|advocates?|legal|attorneys?|chartered accountants?|ca firm|tax consultants?)\b/i],
  // A yoga studio is never called a gym.
  ["yoga", /\b(?:yoga|pilates|meditation)\b/i],
  ["gym", /\b(?:gym|fitness|crossfit|zumba|workout)\b/i],
  ["food", /\b(?:restaurant|cafe|café|bakery|cloud kitchen|dhaba|food|catering|sweets? shop|juice bar|pizza|biryani)\b/i],
  ["salon", /\b(?:salon|spa|parlou?r|barber|nail studio|makeup artist)\b/i],
  ["clinic", /\b(?:clinic|dentist|dental|doctor|hospital|physio\w*|diagnostic|lab)\b/i],
  ["school", /\b(?:school|coaching|academy|institute|tuition|classes for|course|training centre)\b/i],
  ["hotel", /\b(?:hotel|homestay|resort|guest ?house|hostel|villa)\b/i],
  ["property", /\b(?:real estate|property|properties|builder|realtor|flats?|plots?)\b/i],
  ["shop", /\b(?:shop|store|boutique|kirana|ecommerce|e-commerce|online store|products?|catalogue|catalog)\b/i],
];

/** What a site or app for this business is mostly for, as the goal question's choices. */
const GOAL_CHOICES: Record<string, string> = {
  delivery: "order food, reorder their favourites, or track an order",
  food: "order online, book a table, see the menu or visit",
  gym: "join, book a trial or class, or visit",
  yoga: "join a class, book a trial, or see the timetable",
  salon: "book an appointment, see prices, or call you",
  clinic: "book an appointment, call you, or find the clinic",
  school: "enquire, enrol, or book a demo class",
  hotel: "book a stay, check prices, or call you",
  property: "enquire about a property, book a site visit, or call you",
  shop: "buy online, browse products, or visit the shop",
  law: "book a consultation, send an enquiry, or call you",
  app: "book, order, pay, or track something",
  any: "book, buy, call you or visit",
};

export function businessOf(text: string): Business | undefined {
  return BUSINESS.find(([, re]) => re.test(text))?.[0];
}

const WEB: ProjectType[] = ["website", "mobile_app"];
const ALL: ProjectType[] = ["website", "mobile_app", "branding", "content", "other"];

/** Features a site or app may need, by name: the ones the request doesn't mention are asked about. */
const FEATURES: [string, RegExp][] = [
  ["online booking", /\b(?:book\w*|reservations?|appointments?|slots?)\b/i],
  ["online payments", /\b(?:pay\w*|upi|razorpay|paytm|stripe|checkout|gateway)\b/i],
  ["member or customer login", /\b(?:log ?in|sign ?in|sign ?up|accounts?|members? area|dashboard)\b/i],
  ["contact or enquiry form", /\b(?:forms?|enquir\w*|inquir\w*|contact us)\b/i],
  ["WhatsApp button", /\bwhats ?app\b/i],
  ["blog", /\b(?:blog|articles?|news)\b/i],
  ["photo gallery", /\b(?:gallery|photos?|pictures|portfolio)\b/i],
];

/** The printed piece named in the request: "brochure", "menu card", "flyer". */
const printed = (text: string) => /\b(menu cards?|visiting cards?|business cards?|brochures?|flyers?|leaflets?|pamphlets?|posters?|banners?|hoardings?|standees?|catalogues?|booklets?|menus?)\b/i.exec(text)?.[1].toLowerCase().replace(/s$/, "") ?? "print";

export const DEEP_CHECKS: DeepDef[] = [
  {
    id: "print-pages",
    label: "Pages or folds",
    hint: "how many pages, panels or folds",
    rank: 1,
    types: ["branding"],
    print: true,
    find: /\b\d+\s?(?:pages?|panels?|folds?)\b|\b(?:bi|tri)[- ]?fold\b|\bsingle[- ]page\b/i,
    ask: ({ text }) => /brochure|booklet|catalogue|menu/.test(printed(text)) ? `How many pages or folds should the ${printed(text)} have, for example a tri-fold or 8 pages?` : `What should go on the front, and what on the back, of the ${printed(text)}?`,
  },
  {
    id: "print-use",
    label: "Where it is used",
    hint: "where the piece is handed out or shown",
    rank: 4,
    types: ["branding"],
    print: true,
    find: /\b(?:hand(?:ed)? out|distribut\w*|at the (?:counter|shop|store|event)|in-store|for (?:the )?(?:event|exhibition|expo|launch))\b/i,
    ask: ({ text }) => `Where will the ${printed(text)} be used: handed out at the shop, at an event, or sent with orders?`,
  },
  {
    id: "goal",
    label: "Main goal",
    hint: "what the work should mainly achieve (more bookings, enquiries, sales)",
    rank: 4,
    types: ALL,
    // Booking or ordering online already says what people should do there: no "book, buy, call or visit?".
    find: /\b(?:so that|to get more|more (?:customers|members|clients|bookings|orders|sales|leads|enquiries|footfall)|increase \w+|grow (?:my|our|the)|generate leads|goal is|online booking|book(?:ings?)? online|(?:can|could|should|to) book|book (?:a |an |their )?(?:table|slot|appointment|class|session|shoot|room|stay|trial)|order online|online orders?|buy online|sell online)\b/i,
    // Plain words a small business can answer: no "success measures" (a bakery doesn't measure a logo).
    // The choices fit the business: a food delivery app is for ordering, a clinic's site for appointments.
    ask: ({ thing, type, business, text }) =>
      type === "branding"
        ? "What should people feel when they see the logo: homely, premium, fun, or something else?"
        : type === "content"
          ? "What should the content mainly do: bring in customers, explain your work, or something else?"
          : `What should the ${thing} mainly get people to do: ${GOAL_CHOICES[business === "food" && /\b(?:delivery|cloud kitchen|tiffin|takeaway|order)\b/i.test(text) ? "delivery" : business ?? (type === "mobile_app" ? "app" : "any")]}?`,
  },
  {
    id: "audience",
    label: "Audience",
    hint: "who it is for",
    rank: 5,
    types: ALL,
    find: /\b(?:for (?:young|working|college|local|new|existing|regular) [\p{L}]+|(?:students|parents|women|men|kids|tourists|professionals|families|seniors|members|customers|patients|clients) (?:who|in|from|near|aged)|target(?:ing)? (?:audience|customers)|audience is [^.!?\n]{1,40})/iu,
    ask: ({ thing, type, business }) =>
      type === "branding"
        ? "Who are your main customers: who should the logo appeal to?"
        : business === "law"
          ? `Who is the ${thing} mainly for: individuals, businesses, or both, and for which kinds of cases or services?`
          : `Who is the ${thing} mainly for: new customers, regulars, or someone else?`,
  },
  {
    id: "devices",
    label: "Devices",
    hint: "whether people will use it on phones, computers or both",
    rank: 12,
    types: WEB,
    find: /\b(?:mobile[- ]friendly|responsive|on (?:phones?|mobiles?|desktops?|laptops?|tablets?)|android|iphone|ios)\b/i,
    // An app runs on phones: no "checked on computers too".
    assume: ({ type }) => (type === "mobile_app" ? "It’s an app, so it’s designed for phones." : "Most people will use phones, so it’s designed for phones first and checked on computers too."),
    ask: ({ thing }) => `Will people use the ${thing} mostly on phones, computers, or both?`,
  },
  {
    id: "features-list",
    label: "Features",
    hint: "which of these are needed: booking, payments, login, forms, WhatsApp, blog, gallery",
    rank: 3,
    types: WEB,
    // Any of them named in the request ("membership booking online") is found there.
    find: new RegExp(FEATURES.map(([, re]) => re.source).join("|"), "i"),
    ask: ({ text, thing, business }) => {
      // A gym's payments are asked about with its membership plans, so they're asked once.
      const open = FEATURES.filter(([name, re]) => !re.test(text) && !((business === "gym" || business === "yoga") && name === "online payments")).map(([name]) => name);
      return `Which of these should the ${thing} have: ${open.join(", ")}?`;
    },
  },
  {
    id: "logo",
    label: "Logo",
    // Photos are the Quick check's "text and photos" question: only the logo is asked here.
    hint: "whether a logo exists already",
    rank: 6,
    types: WEB,
    find: /\b(?:(?:our|my|existing|have a|have the)\s+logo|logo (?:is ready|already))\b/i,
    ask: ({ thing }) => `Do you already have a logo to use on the ${thing}?`,
  },
  // Reference sites are the Quick check's look-and-feel question: these ask only about colours and fonts.
  // Colours and fonts are two checks: a client who mentions colours hasn't said anything about fonts.
  {
    id: "brand-colours",
    label: "Brand colours",
    hint: "brand colours to use or avoid",
    rank: 10,
    types: ["website", "mobile_app", "branding", "content"],
    find: /\b(?:colou?rs?|palette|red|blue|green|pink|brown|gold|black|white|pastel|brand guide\w*)\b/i,
    ask: ({ type, text }) => (type === "branding" && variantOf(type, text) === "print" ? `Do you have brand colours the ${printed(text)} should use?` : type === "branding" ? "Any colours you’d like the logo to use, or to avoid?" : "Do you have brand colours the design should use?"),
  },
  {
    id: "brand-fonts",
    label: "Fonts",
    hint: "fonts or lettering style",
    rank: 11,
    types: ["website", "mobile_app", "branding", "content"],
    find: /\b(?:fonts?|typefaces?|typography|lettering|handwritten|script style|serif|sans[- ]serif)\b/i,
    ask: ({ type }) => (type === "branding" ? "Any lettering style you like for the name, for example classic, handwritten or modern?" : "Do you have brand fonts the design should use?"),
  },
  {
    id: "languages",
    label: "Languages",
    hint: "which languages the work must be in",
    rank: 13,
    types: ["website", "mobile_app", "content", "other"],
    find: /\b(?:english|hindi|hinglish|marathi|tamil|telugu|kannada|malayalam|bengali|bangla|gujarati|punjabi|urdu|odia|bilingual|two languages|multi-?lingual)\b/i,
    assume: () => "English only.",
    ask: ({ thing }) => `Should the ${thing} be in English only, or also in Hindi or another language?`,
  },
  {
    id: "integrations",
    label: "Links to other services",
    hint: "Google Maps, Instagram, email sign-ups",
    rank: 7,
    types: WEB,
    find: /\b(?:google maps?|maps?|instagram|facebook|youtube|razorpay|paytm|stripe|payment gateway|newsletter|mailchimp|email (?:sign ?ups?|list)|google (?:reviews|business))\b/i,
    // Payments are asked about once, with the features (or a gym's plans), not again here.
    ask: ({ thing }) => `Should the ${thing} link to Google Maps, Instagram or an email sign-up?`,
  },
  {
    id: "maintenance",
    label: "Updates after launch",
    hint: "who updates it after launch, and whether ongoing maintenance is wanted",
    rank: 8,
    types: ["website", "mobile_app", "other"],
    find: /\b(?:maintenance|maintain (?:it|the (?:site|app|website))|after (?:the )?launch|amc|annual maintenance|keep (?:it|the (?:site|app|website)) updated|update (?:it|the (?:site|app|website)) (?:ourselves|myself))\b/i,
    ask: ({ thing }) => `After launch, who will keep the ${thing} updated, and would you like a monthly maintenance plan?`,
  },
  {
    id: "legal",
    label: "Privacy policy and terms",
    hint: "privacy policy and terms of use",
    rank: 9,
    types: WEB,
    // Only words that answer it: "GST services" or "insurance policy" is the business, not its legal pages.
    find: /\b(?:privacy policy|privacy page|terms (?:and|&) conditions|terms of (?:use|service)|t&c|refund policy|cancellation policy)\b/i,
    assume: ({ text }) =>
      /\b(?:pay\w*|book\w*|log ?in|sign ?up|forms?|orders?|enquir\w*)\b/i.test(text) ? undefined : "No payments or sign-ups, so a short privacy page is enough.",
    // GST on invoices is the freelancer's and accountant's business, not a question for the brief.
    ask: ({ thing }) => `Do you have a privacy policy and terms for the ${thing}, or should simple ones be added?`,
  },
  // By business: what a site or app for this kind of business needs to show.
  {
    id: "gym-timings",
    label: "Class timings",
    hint: "class or batch timings to show",
    rank: 2,
    types: WEB,
    business: ["gym", "yoga"],
    find: /\b(?:timings?|schedule|batch(?:es)?|classes? at|opening hours|morning (?:and|&) evening (?:batches|classes|slots))\b/i,
    ask: ({ thing }) => `Should the ${thing} show class timings, and who will keep them up to date?`,
  },
  {
    id: "gym-plans",
    label: "Membership plans and prices",
    hint: "membership plans, prices and whether members pay online",
    rank: 1,
    types: WEB,
    business: ["gym", "yoga"],
    find: /\b(?:(?:monthly|quarterly|yearly|annual) (?:plan|membership)|plans? and prices?|membership (?:fees?|plans?|prices?)|₹\s?\d[\d,]*\s?(?:\/|per)\s?month)\b/i,
    ask: ({ text }) =>
      /\b(?:pay\w*|upi|razorpay|paytm|checkout)\b/i.test(text)
        ? "Which membership plans and prices should the site list?"
        : "Which membership plans and prices should the site list, and should members pay online when they join?",
  },
  {
    id: "food-menu",
    label: "Menu and prices",
    hint: "the menu, prices and how often they change",
    rank: 1,
    types: WEB,
    business: ["food"],
    find: /\b(?:menu|price list|rate list)\b/i,
    ask: () => "Can you share the menu with prices, and how often does it change?",
  },
  {
    id: "food-orders",
    label: "Orders and delivery",
    hint: "online orders, delivery area, Swiggy/Zomato",
    rank: 2,
    types: WEB,
    business: ["food"],
    find: /\b(?:delivery|deliver|swiggy|zomato|takeaway|pickup|pick-up|online orders?|order online)\b/i,
    ask: () => "Should customers order online for delivery or pickup, and which areas do you deliver to?",
  },
  {
    id: "service-list",
    label: "Services and prices",
    hint: "the list of services with prices",
    rank: 1,
    types: WEB,
    business: ["salon", "clinic"],
    find: /\b(?:services? (?:list|menu)|price list|rate card|treatments?)\b/i,
    ask: () => "Can you share the list of services with prices to show?",
  },
  {
    id: "courses",
    label: "Courses, fees and batches",
    hint: "courses, fees, batch timings and admissions",
    rank: 1,
    types: WEB,
    business: ["school"],
    find: /\b(?:fees?|batch(?:es)?|admissions?|syllabus|courses? (?:list|offered))\b/i,
    ask: () => "Which courses, fees and batch timings should be listed, and how should students enquire or enrol?",
  },
  {
    id: "rooms",
    label: "Rooms and rates",
    hint: "room types, rates and booking",
    rank: 1,
    types: WEB,
    business: ["hotel"],
    find: /\b(?:room (?:types?|rates?)|tariff|check-?in)\b/i,
    ask: () => "Which room types and rates should be shown, and should guests book directly?",
  },
  {
    id: "listings",
    label: "Property listings",
    hint: "how many listings and who adds them",
    rank: 1,
    types: WEB,
    business: ["property"],
    find: /\b(?:\d+\s+(?:listings|properties|projects)|listings? (?:added|updated) by)\b/i,
    ask: () => "About how many properties will be listed, and who will add and update them?",
  },
  {
    id: "catalogue",
    label: "Products and shipping",
    hint: "how many products, and shipping areas and charges",
    rank: 1,
    types: WEB,
    business: ["shop"],
    find: /\b(?:\d+\s+products|shipping|ship to|pan[- ]india|cod|cash on delivery)\b/i,
    ask: () => "About how many products will you sell online, and where do you ship and at what charge?",
  },
];

/**
 * The extra checks that fit this request: its project type and its business. Pages, domain and
 * hosting, and who approves are Quick check points already (see checklists.ts), so they are never
 * extra checks: the Full brief shows them from the Quick check, as they are.
 */
export function deepChecksFor(type: ProjectType, sources: Pick<SourceDoc, "text">[]): DeepDef[] {
  const text = sources.map((s) => s.text).join("\n");
  const business = businessOf(text);
  // Design only or a printed piece: nothing about running a live site (updates after launch,
  // privacy policy and terms, integrations) or the business's own lists (class timings, prices).
  const designOnly = !!variantOf(type, text) && variantOf(type, text) !== "social";
  // A printed piece is asked about paper, sides, copies and use, and its brand colours: never
  // what people should feel about a logo.
  if (variantOf(type, text) === "print") return DEEP_CHECKS.filter((d) => d.print || d.id === "brand-colours");
  return DEEP_CHECKS.filter((d) => !d.print && d.types.includes(type) && (!d.business || (!!business && d.business.includes(business))) && (!designOnly || DESIGN_CHECKS.has(d.id)));
}

/** The checks that still matter when only the design is made. */
const DESIGN_CHECKS = new Set(["goal", "audience", "devices", "features-list", "logo", "brand-colours", "brand-fonts", "languages"]);

/** The checks Go deeper would add that the client's words don't already settle: what the blurb lists. */
export function newChecksFor(analysis: Pick<Analysis, "projectType"> & Partial<Pick<Analysis, "items">>, sources: SourceDoc[]): DeepDef[] {
  const quickAsksFeatures = !!analysis.items && !analysis.items.some((i) => i.status === "confirmed" && i.decisionKey === "features");
  return deepChecksFor(analysis.projectType, sources).filter((def) => def.id !== "features-list" && !(quickAsksFeatures && def.id === "features-list") && !found(def, sources));
}

/** The client's words that settle a check, as a receipt on the source. */
function found(def: DeepDef, sources: SourceDoc[]): Receipt | null {
  if (!def.find) return null;
  for (const doc of sources) {
    const m = new RegExp(def.find.source, def.find.flags.replace("g", "")).exec(doc.text);
    if (m) {
      const quote = m[0].trim();
      const start = m.index + m[0].indexOf(quote);
      const page = doc.pages?.find((p) => start >= p.start && start < p.end)?.page;
      return { quote, sourceId: doc.id, start, end: start + quote.length, page };
    }
  }
  return null;
}

/** What the AI may add for an extra check: never more than its id, a status, a quote and a question. */
export interface AiDeepCheck {
  id: string;
  status: "found" | "ask";
  quote: string;
  note: string;
  question: string;
}

/**
 * The extra checks for this request. Rules first: the client's words, else a safe assumption,
 * else a question. The AI (when it answered) may find words the rules missed; a quote the checker
 * can't find in the request is not used.
 */
export function buildDeep(analysis: Pick<Analysis, "projectType"> & Partial<Pick<Analysis, "items">>, sources: SourceDoc[], ai: AiDeepCheck[] | null, aiNote?: string, at = Date.now()): Deep {
  const text = sources.map((s) => s.text).join("\n");
  const ctx: Ctx = { type: analysis.projectType, text, thing: THING[analysis.projectType], business: businessOf(text) };
  const theirQuestions = clientQuestions(sources);
  // With no feature confirmed, the Quick check already asks which features are needed: the features
  // check is only shown when it can say what was found, so the reply never asks about features twice.
  const quickAsksFeatures = !!analysis.items && !analysis.items.some((i) => i.status === "confirmed" && i.decisionKey === "features");
  const checks = deepChecksFor(analysis.projectType, sources)
    .filter((def) => !(def.id === "features-list" && quickAsksFeatures))
    .map((def): DeepCheck => {
    const base = { id: def.id, label: def.label };
    // A feature the Quick check confirmed is found in the client's own words, as the review quotes it.
    const quick = def.id === "features-list" ? analysis.items?.find((i) => i.status === "confirmed" && i.decisionKey === "features" && i.receipt)?.receipt : undefined;
    const hit = quick ?? found(def, sources);
    // Words inside a question the client asked ("Can you also suggest colours?") are shown as that
    // whole question: they asked for help with it, which the bare word "colours" would hide.
    const r = hit && (theirQuestions.find((q) => q.sourceId === hit.sourceId && q.start <= hit.start && q.end >= hit.end) ?? hit);
    if (r) return { ...base, status: "found", note: r.quote, receipt: r, origin: "rules" };
    const a = ai?.find((x) => x.id === def.id);
    // The AI's quote counts only if its words answer this check: the check's own words, or a word of
    // what it looks for. "GST" never answers privacy pages.
    const q0 = a?.status === "found" && a.quote ? findQuote(sources, a.quote) : null;
    const hintWords = def.hint.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
    const answers = (t: string) => (def.find ? new RegExp(def.find.source, def.find.flags.replace("g", "")).test(t) : false) || hintWords.some((w) => t.toLowerCase().includes(w.slice(0, 5)));
    const q = q0 && answers(q0.quote) ? q0 : null;
    if (q) return { ...base, status: "found", note: a!.note.trim() || q.quote, receipt: q, origin: "ai" };
    const assumed = def.assume?.(ctx);
    if (assumed) return { ...base, status: "assumed", note: assumed, origin: "rules" };
    // Questions are always ours: the AI's rewording repeated points other checks already ask (payments three times).
    return { ...base, status: "ask", note: def.hint, question: def.ask(ctx), origin: "rules" };
  });
  // Only the most important few open checks go in the reply; the rest stay optional, one tick away.
  const rank = new Map(deepChecksFor(analysis.projectType, sources).map((d) => [d.id, d.rank]));
  const top = new Set(
    checks
      .filter((c) => c.status === "ask")
      .sort((x, y) => rank.get(x.id)! - rank.get(y.id)!)
      .slice(0, IN_REPLY)
      .map((c) => c.id),
  );
  for (const c of checks) if (c.status === "ask") c.inReply = top.has(c.id);
  return { checks, usedAI: !!ai, ...(aiNote ? { aiNote } : {}), at };
}

/** How many extra questions go in the reply unless the user adds more. */
export const IN_REPLY = 4;

/** The extra checks to ask about that go in the reply, as questions numbered on from the Quick check's. */
export function deepQuestions(deep: Deep | undefined, after: number): Question[] {
  return (deep?.checks ?? [])
    .filter((c) => c.status === "ask" && c.question && c.inReply !== false)
    .map((c, k) => ({
      id: `deep_${c.id}`,
      n: after + k + 1,
      text: c.question!,
      original: c.question!,
      priority: "nice" as const,
      from: "Full brief",
      decisionKey: "other" as const,
      point: `deep:${c.id}`,
    }));
}

/** What Go deeper sends the AI: the Quick check as it stands (not to be redone) and the checks to fill. */
export function deeperContext(analysis: Pick<Analysis, "projectType" | "questions">, confirmed: { label: string; value: string }[], defs: DeepDef[]) {
  return {
    projectType: analysis.projectType,
    quick: {
      confirmed: confirmed.slice(0, 20),
      asked: analysis.questions.map((q) => q.text).slice(0, 20),
    },
    checks: defs.map((d) => ({ id: d.id, label: d.label, hint: d.hint })),
  };
}
