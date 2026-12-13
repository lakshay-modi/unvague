/**
 * One language per reply. The questions on screen are the freelancer's working list, in
 * English and quoting the client's own words. What goes to the client is said again in the
 * reply's language: Hinglish replies ask in Hinglish, English replies never carry half a
 * Hinglish phrase ("Online order wala feature"). A question the user edited is sent as typed.
 * Kept free of browser and server imports.
 */
import { EXAMPLES_OF } from "./engine/lexicon";
import type { DecisionKey, ProjectType, Question } from "./engine/types";

export type Lang = "english" | "hinglish";

/** Romanised Hindi words that never appear in English sentences (so "me" and "do" are left out). */
const HINDI_WORDS =
  "hai|hain|tha|thi|chahiye|chaiye|mujhe|humein|hume|aap|aapka|aapki|aapko|apna|apni|mera|meri|hamara|bhai|bhaiya|kya|kab|kitna|kitne|karna|karo|kardo|karke|ke|ki|ka|ko|liye|wala|wali|wale|sa|si|se|pehle|tak|mein|aur|bhi|nahi|nahin|accha|acha|achha|jaldi|din|dino|hafte|mahine|thoda|ekdum|dukaan|dukan|bana|banana|banwana|dena|chalega|lagna|lagta|lage|hona|ho|ek|jaisa|jaisi|jaise|sab|kuch|abhi|baad|matlab";
const HINDI_RE = new RegExp(`(?<![\\p{L}])(?:${HINDI_WORDS})(?![\\p{L}])`, "giu");
const DEVANAGARI = /[\u0900-\u097F]/;

/** True when the words are (partly) Hindi or Hinglish. */
export function isHinglish(text: string): boolean {
  return DEVANAGARI.test(text) || (text.match(HINDI_RE)?.length ?? 0) > 0;
}

/** The English words of a Hinglish phrase: "simple sa" → "simple", "Online order wala feature" → "Online order feature". Empty when none are left. */
export function englishCore(text: string): string {
  const out = text
    .replace(/[\u0900-\u097F]+/g, " ")
    .replace(HINDI_RE, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, "")
    .trim();
  return /\p{L}/u.test(out) ? out : "";
}

/** "my gym" → "your gym": the client's words, said back to them. */
export function youify(text: string): string {
  const map: Record<string, string> = { my: "your", our: "your", mine: "yours", ours: "yours", i: "you", we: "you", me: "you", us: "you", myself: "yourself", ourselves: "yourselves" };
  return text.replace(/\b(my|our|mine|ours|i|we|me|us|myself|ourselves)\b/gi, (w) => {
    const r = map[w.toLowerCase()];
    return w[0] === w[0].toUpperCase() && w !== "I" ? r[0].toUpperCase() + r.slice(1) : r;
  });
}

const EXAMPLES_HI: Record<ProjectType, string> = {
  website: "websites",
  mobile_app: "apps",
  branding: "logos ya brands",
  content: "posts ya articles",
  other: "examples",
};
const EASY_HI: Record<ProjectType, string> = { website: "website", mobile_app: "app", branding: "brand", content: "article", other: "app ya site" };

const BUDGET_HI = "Aapka budget range kya hai?";
const MISSING_HI: Record<ProjectType, Partial<Record<DecisionKey, string>>> = {
  website: {
    deliverable: "Exactly kya banana hai: nayi website, redesign, ya ek landing page?",
    scope: "Kaun kaun se pages chahiye? Jaise Home, About, Services, Contact.",
    features: "Site mein kaun se features chahiye? Jaise contact form, booking, payments ya blog?",
    content: "Text aur photos aap denge, ya hum arrange karein?",
    deadline: "Site kis date tak live honi chahiye?",
    budget: BUDGET_HI,
    style: "Aisi 2–3 websites share kar sakte hain jinka look aapko pasand hai?",
    platform: "Domain aur hosting pehle se hai, ya hum set up karein?",
    done: "Final site ka approval kaun dega?",
  },
  mobile_app: {
    deliverable: "Exactly kya banana hai: naya app, update, ya prototype?",
    platform: "App Android, iPhone ya dono par chahiye?",
    scope: "App mein kaun se main screens chahiye?",
    features: "Kaun se features zaroori hain? Jaise login, payments, notifications ya chat?",
    content: "Text, images aur data aap denge, ya hum arrange karein?",
    deadline: "App kis date tak ready chahiye?",
    budget: BUDGET_HI,
    style: "Aise 2–3 apps share kar sakte hain jinka look aapko pasand hai?",
    done: "Final approval kaun dega, aur kya app store par publish karna hai?",
  },
  branding: {
    deliverable: "Kya kya chahiye: sirf logo, ya colours, fonts, business cards ya social media kit bhi?",
    scope: "Brand kahan use hoga: website, print, packaging, social media?",
    style: "Aapko kaun se logos ya brands pasand hain, aur kaun se nahi?",
    content: "Logo par kaun sa naam, aur tagline ho to woh bhi, exactly kaise likha jaye?",
    deadline: "Final files kis date tak chahiye?",
    budget: BUDGET_HI,
    platform: "Kaun se file formats chahiye? Jaise SVG, PNG aur PDF?",
    done: "Design ka final approval kaun dega?",
  },
  content: {
    deliverable: "Exactly kya likhna hai: blog posts, website copy, social posts ya kuch aur?",
    scope: "Kitne pieces chahiye, aur har ek kitna lamba?",
    features: "Audience kaun hai, aur kin topics par likhna hai?",
    style: "Tone kaisa chahiye: formal, friendly ya playful? Koi example jo pasand ho?",
    content: "Koi source material, keywords ya brand guidelines share karenge?",
    deadline: "Content kis date tak chahiye?",
    budget: BUDGET_HI,
    done: "Final content ka approval kaun dega?",
  },
  other: {
    deliverable: "Final mein exactly kya deliver karna hai?",
    scope: "Kya kya include hai, aur kya scope se bahar hai?",
    features: "Kaun se features ya parts must-have hain?",
    content: "Aap kya denge, aur hume kya arrange karna hai?",
    deadline: "Kis date tak chahiye?",
    budget: BUDGET_HI,
    done: "Final approval kaun dega, aur kab kaam done maana jayega?",
  },
};

/** Hinglish for the social-posts and design-only checklists, by their English question. */
const VARIANT_HI: Record<string, string> = {
  "Which platforms are the posts for: Instagram, Facebook, LinkedIn or others?": "Posts kin platforms ke liye hain: Instagram, Facebook, LinkedIn ya koi aur?",
  "How many posts or reels a week, and for how many weeks or months?": "Hafte mein kitne posts ya reels chahiye, aur kitne hafte ya mahine tak?",
  "Who will supply the photos and videos for the posts?": "Posts ke liye photos aur videos kaun dega?",
  "Any accounts whose posts you like, or brand colours and fonts to follow?": "Koi accounts jinke posts aapko pasand hain, ya brand colours aur fonts jo follow karne hain?",
  "From what date should the posts start?": "Posts kis date se shuru hone chahiye?",
  "Who will approve each post before it goes out?": "Har post jaane se pehle use approve kaun karega?",
  "Is this a full redesign of every screen, or only some screens?": "Kya saari screens ka poora redesign hai, ya sirf kuch screens ka?",
  "Should the designs be for Android, iPhone, or both?": "Designs Android ke liye chahiye, iPhone ke liye, ya dono?",
  "Which screens need designing?": "Kaun kaun si screens design karni hain?",
  "Will you share the current app, its screens or brand files?": "Kya aap abhi ka app, uski screens ya brand files share karenge?",
  "By what date do you need the designs?": "Designs aapko kis date tak chahiye?",
  "Who approves the final designs, and which tool should they be handed over in, for example Figma?": "Final designs kaun approve karega, aur unhe kis tool mein dena hai, jaise Figma?",
  "Is this a full redesign of the site, or only some pages?": "Kya poori site ka redesign hai, ya sirf kuch pages ka?",
  "Which pages need designing?": "Kaun kaun se pages design karne hain?",
  "Will you share the current site, its text or brand files?": "Kya aap abhi ki site, uska text ya brand files share karenge?",
};

function hinglishAsk(q: Question, type: ProjectType): string {
  if (q.kind === "missing" && VARIANT_HI[(q.original ?? q.text).trim()]) return VARIANT_HI[(q.original ?? q.text).trim()];
  const [a, b] = q.quotes ?? [];
  // Every word the client used for this point: “nice” aur “clean and fresh”.
  const said = (q.quotes ?? []).map((x) => `“${x}”`).join(" aur ");
  switch (q.kind) {
    case "missing":
      return MISSING_HI[type]?.[q.decisionKey] ?? MISSING_HI.other[q.decisionKey] ?? "Is baare mein thoda detail mein bata sakte hain?";
    case "conflict":
      return `Message mein do alag ${q.decisionKey === "budget" ? "budget" : "deadlines"} likhe hain (“${a}” aur “${b}”). Is project ke liye kaunsa sahi hai?`;
    case "tension":
      return `Aapne “${a}” aur “${b}” dono kaha. Agar dono saath mein na ho paaye, toh kya zyada zaroori hai?`;
    case "vague":
      switch (q.term) {
        case "Timeline":
          return `Aapne ${said} kaha. Exact kis date tak chahiye?`;
        case "Look and feel":
          return `Aapne ${said} kaha. Aisi 2–3 ${EXAMPLES_HI[type]} share kar sakte hain jo aapko pasand hain?`;
        case "Size of the project":
          return `“${a}” se aapka matlab kya hai: simple design, kam pages, ya kam budget?`;
        case "Ease of use":
          return `Aapke hisaab se “${a}” ka matlab kya hai? Koi ${EASY_HI[type]} jo aapko use karne mein easy lagta ho?`;
        case "Budget":
          return BUDGET_HI;
        case "Open-ended list":
          return `Aapne “${a}” likha. Poori list kya hai?`;
        case "Devices":
          return "Kin devices par achha chalna chahiye: phone, tablet ya desktop?";
        case "Quality bar":
          return `“${a}” ke liye approve karne se pehle aap kya check karenge?`;
        case "Search visibility":
          return "Google par log aapko kin keywords se dhoondhein?";
      }
      return `“${a}” se aapka exact matlab kya hai?`;
    case "ai":
      return a ? `Aapne ${said} kaha. Iska exact matlab kya hai? Thoda detail mein bata dijiye.` : "Is baare mein thoda detail mein bata sakte hain?";
  }
  return q.text.trim();
}

const EASY_EN: Record<ProjectType, string> = { website: "website", mobile_app: "app", branding: "brand", content: "piece of writing", other: "app or site" };

const andQuotes = (xs: string[]) => {
  const q = xs.filter(Boolean).map((x) => `“${x}”`);
  return q.length < 2 ? q.join("") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
};

function englishAsk(q: Question, type: ProjectType): string {
  const text = q.text.trim();
  if (q.kind === "missing" || q.kind === "conflict") return text;
  const [a, b] = (q.quotes ?? []).map(englishCore);
  const anyHindi = (q.quotes ?? []).some(isHinglish) || isHinglish(text);
  if (!anyHindi) return text;
  if (q.kind === "tension") {
    return a && b
      ? `You asked for “${a}” and “${b}”, which can pull in different directions. If both can’t be done, which matters more?`
      : "Two of your wishes can pull in different directions. If both can’t be done, which matters more?";
  }
  if (q.kind === "vague") {
    switch (q.term) {
      case "Timeline":
        return "By what exact date do you need it?";
      case "Look and feel":
        return `${a ? `You said ${andQuotes((q.quotes ?? []).map(englishCore))}. ` : ""}Can you share 2–3 ${EXAMPLES_OF[type]} that show the look you want?`;
      case "Size of the project":
        return `${a ? `When you say “${a}”, do` : "Do"} you mean a simple design, a small number of pages, or a small budget?`;
      case "Ease of use":
        return `What would make it feel easy to use for you? Is there a ${EASY_EN[type]} you find easy to use?`;
      case "Open-ended list":
        return "What is the complete list?";
      case "Budget":
        return "What budget range are you working with?";
    }
  }
  // An AI question that quotes Hinglish words: keep the question, quote only the English words.
  return text.replace(/“([^”]+)”/g, (_, inner: string) => {
    const core = englishCore(inner);
    return core ? `“${core}”` : "this";
  });
}

/** The question as it goes to the client, in the reply's language. */
export function askIn(q: Question, lang: Lang, type: ProjectType): string {
  const edited = q.original !== undefined && q.text.trim() !== q.original.trim();
  if (edited || !q.kind) return q.text.trim();
  return lang === "hinglish" ? hinglishAsk(q, type) : englishAsk(q, type);
}
