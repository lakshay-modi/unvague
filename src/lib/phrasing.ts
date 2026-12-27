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
export const HINDI_RE = new RegExp(`(?<![\\p{L}])(?:${HINDI_WORDS})(?![\\p{L}])`, "giu");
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
  // The client's own names stay as written: a page called "Our Lawyers" or "My Account", and
  // anything in quotes, is a name, not a pronoun to turn round.
  const quoted: [number, number][] = [...text.matchAll(/“[^”]*”|"[^"]*"|‘[^’]*’/g)].map((m) => [m.index!, m.index! + m[0].length]);
  return text.replace(/\b(my|our|mine|ours|i|we|me|us|myself|ourselves)\b/gi, (w, _g, at: number) => {
    if (quoted.some(([a, b]) => at > a && at < b)) return w;
    // A capitalised pronoun beside another capitalised word is part of a name: "Our Lawyers", "Contact Us".
    if (w !== "I" && /^\p{Lu}/u.test(w) && (/^\s+\p{Lu}/u.test(text.slice(at + w.length)) || /\p{Lu}[\p{L}'’]*\s+$/u.test(text.slice(0, at)))) return w;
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
    content: "Text aur photos aap denge, ya main arrange karun?",
    deadline: "Site kis date tak live honi chahiye?",
    budget: BUDGET_HI,
    style: "Aisi 2–3 websites share kar sakte hain jinka look aapko pasand hai?",
    platform: "Domain aur hosting pehle se hai, ya main set up karun?",
    done: "Final site ka approval kaun dega?",
  },
  mobile_app: {
    deliverable: "Exactly kya banana hai: naya app, update, ya prototype?",
    platform: "App Android, iPhone ya dono par chahiye?",
    scope: "App mein kaun se main screens chahiye?",
    features: "Kaun se features zaroori hain? Jaise login, payments, notifications ya chat?",
    content: "Text, images aur data aap denge, ya main arrange karun?",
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
    content: "Aap kya denge, aur mujhe kya arrange karna hai?",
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
  "Which printed items do you need, and how many different designs?": "Kaun kaun si printed cheezein chahiye, aur kitne alag designs?",
  "What size should it be (for example A4 or A5), how many pages or sides, which paper and finish, and how many copies?": "Size kya hona chahiye (jaise A4 ya A5), kitne pages ya sides, kaunsa paper aur finish, aur kitni copies chahiye?",
  "Will you send the final text, prices and photos to use, and your logo?": "Final text, prices aur photos aap bhejenge? Logo bhi bhej dijiye.",
  "Will you send the final list of items and prices, and any photos or logo to use?": "Items aur prices ki final list aap bhejenge? Koi photos ya logo bhi use karna hai?",
  "Can you share 2–3 designs you like, or colours and fonts to follow?": "Aisi 2–3 designs share kar sakte hain jo aapko pasand hain, ya colours aur fonts jo follow karne hain?",
  "By what date do you need the final design?": "Final design aapko kis date tak chahiye?",
  "Do you need only the print-ready PDF files, or should I also get it printed?": "Aapko sirf print-ready PDF files chahiye, ya printing bhi main karwa doon?",
  "Who will approve the final design before it is printed?": "Print se pehle final design kaun approve karega?",
};

const THING_HI: Record<ProjectType, string> = { website: "site", mobile_app: "app", branding: "logo", content: "content", other: "kaam" };

/** Go deeper's questions in natural Hinglish, by check id, so a Hinglish reply never switches to English halfway. */
const DEEP_HI: Record<string, (thing: string, type: ProjectType, en: string) => string> = {
  goal: (t, type, en) =>
    type !== "branding" && type !== "content" && !/book, buy, call you or visit/.test(en) && /:\s*(.+?)\?$/.test(en)
      ? `${t} par aane wale log mainly kya karein: ${/:\s*(.+?)\?$/.exec(en)![1].replace(/\bcall you\b/, "aapko call karein").replace(/, or /g, ", ya ").replace(/ or /g, " ya ")}?`
      : type === "branding"
      ? "Logo dekh kar logon ko kaisa feel hona chahiye: homely, premium, fun, ya kuch aur?"
      : type === "content"
        ? "Content ka main kaam kya hai: customers laana, aapka kaam samjhana, ya kuch aur?"
        : `${t} par aane wale log mainly kya karein: book karein, kharidein, call karein ya visit karein?`,
  audience: (t, type, en) =>
    type === "branding"
      ? "Aapke main customers kaun hain, logo kinhe pasand aana chahiye?"
      : /individuals, businesses/.test(en)
        ? `${t} mainly kiske liye hai: individuals, businesses, ya dono? Aur kis tarah ke cases ya services ke liye?`
        : `${t} mainly kiske liye hai: naye customers, regular customers, ya koi aur?`,
  devices: (t) => `Log ${t} zyada phone par dekhenge, computer par, ya dono par?`,
  "features-list": (t, _type, en) => `${t} mein inme se kya kya chahiye: ${en.split(": ").slice(1).join(": ").replace(/\?$/, "").replace(/, or |, and | or /g, ", ")}?`,
  logo: (t) => `Kya aapke paas pehle se logo hai jo ${t} par use karna hai?`,
  // Printed pieces: the English question names the piece ("brochure"); the Hinglish one keeps it.
  "print-pages": (_t, _type, en) => { const x = /the (\w+(?: card)?)/.exec(en)?.[1] ?? "brochure"; return /pages or folds/.test(en) ? `${x} mein kitne pages ya folds chahiye, jaise tri-fold ya 8 pages?` : `${x} ke front par kya aayega, aur back par kya?`; },
  "print-use": (_t, _type, en) => `${/the (\w+(?: card)?) be used/.exec(en)?.[1] ?? "Yeh"} kahan use hoga: dukaan par dene ke liye, kisi event mein, ya orders ke saath bhejne ke liye?`,
  "brand-colours": (_t, type, en) => (/should use\?$/.test(en) && type === "branding" && !/logo/.test(en) ? "Kya aapke brand colours hain jo isme use karne hain?" : type === "branding" ? "Logo mein koi colours chahiye, ya koi colours avoid karne hain?" : "Kya aapke brand colours hain jo design mein use karne hain?"),
  "brand-fonts": (_t, type) => (type === "branding" ? "Naam ke liye kaisa lettering style pasand hai: classic, handwritten ya modern?" : "Kya aapke brand fonts hain jo design mein use karne hain?"),
  languages: (t) => `${t} sirf English mein chahiye, ya Hindi ya kisi aur language mein bhi?`,
  integrations: (t) => `Kya ${t} par Google Maps, Instagram ya email sign-up ka link chahiye?`,
  maintenance: (t) => `Launch ke baad ${t} ko update kaun karega, aur kya aapko monthly maintenance plan chahiye?`,
  legal: (t) => `Kya ${t} ke liye aapke paas privacy policy aur terms hain, ya simple wale main add kar dun?`,
  "gym-timings": (t) => `Kya ${t} par class timings dikhani hain, aur unhe update kaun karega?`,
  "gym-plans": (_t, _type, en) => (/pay online/.test(en) ? "Site par kaun se membership plans aur prices dikhane hain, aur kya members join karte waqt online pay karenge?" : "Site par kaun se membership plans aur prices dikhane hain?"),
  "food-menu": () => "Kya aap prices ke saath menu share kar sakte hain, aur woh kitni baar badalta hai?",
  "food-orders": () => "Kya customers delivery ya pickup ke liye online order karenge, aur aap kin areas mein deliver karte hain?",
  "service-list": () => "Kya aap services ki list prices ke saath share kar sakte hain?",
  courses: () => "Kaun se courses, fees aur batch timings dikhane hain, aur students enquiry ya admission kaise karenge?",
  rooms: () => "Kaun se room types aur rates dikhane hain, aur kya guests direct book karenge?",
  listings: () => "Lagbhag kitni properties list hongi, aur unhe add aur update kaun karega?",
  catalogue: () => "Lagbhag kitne products online bechne hain, aur aap kahan ship karte hain, kitne charge par?",
};

function hinglishAsk(q: Question, type: ProjectType): string {
  const deep = q.point?.startsWith("deep:") ? DEEP_HI[q.point.slice(5)] : undefined;
  if (deep) {
    const out = deep(THING_HI[type], type, (q.original ?? q.text).trim());
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  const logoName = q.kind === "missing" ? /^Should the logo show “(.+)” exactly as written/.exec((q.original ?? q.text).trim())?.[1] : undefined;
  if (logoName) return `Logo par “${logoName}” exactly aise hi likhna hai? Koi tagline bhi add karni hai?`;
  if (q.kind === "missing" && VARIANT_HI[(q.original ?? q.text).trim()]) return VARIANT_HI[(q.original ?? q.text).trim()];
  if (q.kind === "missing" && (q.original ?? q.text).trim() === "Which pages do you need? For example Home, Menu, About, Contact.") return "Kaun kaun se pages chahiye? Jaise Home, Menu, About, Contact.";
  if ((q.original ?? q.text).trim() === "Which pages do you need? For example Home, Classes and timetable, Membership plans, Trainers, Contact.") return "Kaun kaun se pages chahiye? Jaise Home, Classes aur timetable, Membership plans, Trainers, Contact.";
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
      // A point about pages or content is asked as the checklist asks it, never "what do you mean by" a clear sentence.
      // So is hosting and domain, and any point whose only quote is a bare word like "website": never
      // "Aapne “website” kaha. Is baare mein…".
      if ((q.decisionKey === "scope" || q.decisionKey === "content" || q.decisionKey === "platform" || !(q.quotes ?? []).some((x) => !GENERIC_QUOTE.test(x.trim()))) && (MISSING_HI[type]?.[q.decisionKey] ?? MISSING_HI.other[q.decisionKey])) return (MISSING_HI[type]?.[q.decisionKey] ?? MISSING_HI.other[q.decisionKey])!;
      if (!(q.quotes ?? []).some((x) => !GENERIC_QUOTE.test(x.trim()))) return "Is baare mein thoda detail mein bata sakte hain?";
      // Never "Iska exact matlab kya hai?" about a sentence the client wrote plainly: ask what it needs.
      if (a && q.decisionKey === "features") return `Aapne ${said} kaha. Ismein kya kya dikhana ya karna hai, thoda detail mein bata dijiye?`;
      // One concrete question, never "Aapne X kaha. Is baare mein thoda aur detail…".
      if (a && q.decisionKey === "style") return `${said} se aapka matlab kya hai? Aisi 2–3 ${EXAMPLES_HI[type]} share kar sakte hain jo aapko pasand hain?`;
      if (MISSING_HI[type]?.[q.decisionKey] ?? MISSING_HI.other[q.decisionKey]) return (MISSING_HI[type]?.[q.decisionKey] ?? MISSING_HI.other[q.decisionKey])!;
      return a ? `${said} se aapka exact matlab kya hai?` : "Is baare mein thoda detail mein bata sakte hain?";
  }
  return q.text.trim();
}

/** A quote that names only the thing being made ("website", "our new app"), too bare to ask about. */
const GENERIC_QUOTE = /^(?:(?:i|we|need|needs|want|wants|a|an|the|our|my|new|ek|naya|nayi|apni|apna|hamari|hamara|mobile|android|ios|business|company|firm's?)\s+)*(?:web ?sites?|sites?|apps?|application|logo|brochure|page|pages|project|kaam)(?:\s+(?:chahiye|chahie|chaiye|chahiye\s+tha|banwana|banwani|banana|banani|bhi|hai|hain|needed|wanted|required|please|pls))*[.!]?$/i;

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
        return `What would make it feel easy to use for you? Is there ${/^[aeiou]/i.test(EASY_EN[type]) ? "an" : "a"} ${EASY_EN[type]} you find easy to use?`;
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
/** The phrases a question's own text asks about: the words it quotes (“simple sa”). */
const askedAbout = (text: string) => [...text.matchAll(/“([^”]+)”/g)].map((m) => m[1].toLowerCase().replace(/\s+/g, " ").trim());

/**
 * Every question as sent, in order. One is left out only when its own text asks about the same
 * quoted phrase as an earlier question's text, or is the same question word for word; words its
 * quotes happen to share with another question never drop it.
 */
export function askAll(qs: Question[], lang: Lang, type: ProjectType): { q: Question; text: string }[] {
  const phrases = new Set<string>();
  const texts = new Set<string>();
  const out: { q: Question; text: string }[] = [];
  for (const q of qs) {
    const text = askIn(q, lang, type);
    if (!text) continue;
    const mine = askedAbout(text);
    const key = text.toLowerCase().replace(/\s+/g, " ").trim();
    if (texts.has(key) || (mine.length && mine.every((p) => phrases.has(p)))) continue;
    texts.add(key);
    mine.forEach((p) => phrases.add(p));
    out.push({ q, text });
  }
  return out;
}

export function askIn(q: Question, lang: Lang, type: ProjectType): string {
  const edited = q.original !== undefined && q.text.trim() !== q.original.trim();
  if (edited) return q.text.trim();
  if (!q.kind) return lang === "hinglish" && q.point?.startsWith("deep:") ? hinglishAsk(q, type) : q.text.trim();
  return lang === "hinglish" ? hinglishAsk(q, type) : englishAsk(q, type);
}
