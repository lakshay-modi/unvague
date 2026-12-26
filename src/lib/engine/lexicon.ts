import type { DecisionKey, ProjectType } from "./types";

export interface VagueTerm {
  pattern: RegExp;
  decisionKey: DecisionKey;
  title: string;
  why: string;
  question: (q: string, type?: ProjectType) => string;
  /** Says nothing new once the client gives an amount ("a tight budget, ₹12,000"). */
  unlessAmount?: boolean;
}

/** What to ask for examples of: a logo client is asked for logos, not websites. */
export const EXAMPLES_OF: Record<ProjectType, string> = {
  website: "websites",
  mobile_app: "apps",
  branding: "logos or brands",
  content: "pieces of writing",
  other: "examples",
};
const EASY_THING: Record<ProjectType, string> = { website: "website", mobile_app: "app", branding: "brand", content: "piece of writing", other: "app or site" };

// Unicode-aware word boundaries, so words like "café" and Hindi words with vowel signs (\p{M}) are matched whole.
const w = (s: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])(${s})(?![\\p{L}\\p{M}\\p{N}_])`, "iu");

/**
 * Hindi in Devanagari, as a voice note set to Hindi is written out. Kept apart from the
 * English and Hinglish lists so English results (and the published accuracy) don't change.
 */
const HI = {
  soon: "जल्दी(?: से)?|जल्द से जल्द|जल्द|तुरंत|फ़ौरन|फौरन|अर्जेंट|जितना जल्दी हो सके",
  style: "मॉडर्न|मोडर्न|प्रीमियम|सुंदर|अच्छा सा|अच्छी सी|बढ़िया|स्टाइलिश|प्रोफेशनल|आकर्षक|क्लासी",
  simple: "सिंपल|सिम्पल|सादा|साधारण|बेसिक|छोटा सा|छोटी सी",
  cheap: "सस्ता|सस्ती|कम बजट|बजट कम|कम पैसे|पैसे (?:ज़्यादा|ज्यादा) नहीं(?: हैं| है)?",
  site: "वेबसाइट|वेब साइट|लैंडिंग पेज",
  app: "मोबाइल ऐप|एंड्रॉइड ऐप|ऐप|एप",
  brand: "लोगो|ब्रांडिंग|विज़िटिंग कार्ड|विजिटिंग कार्ड",
  /** "दुकान के लिए एक …" — the thing it is for, then the deliverable. */
  forA: "(?:[^\\s.,!?\u0964]+ (?:के लिए|की) (?:एक |नई |नया )?)?",
};

/** Vague terms that sound like requirements but settle nothing (QuARS-style weak words). */
export const VAGUE_TERMS: VagueTerm[] = [
  { pattern: w(`asap|as soon as possible|quickly|quick|urgent(?:ly)?|soon|right away|immediately|at the earliest|jaldi(?: se)?|turant|jitna jaldi ho sake|${HI.soon}`), decisionKey: "deadline", title: "Timeline", why: "No date is given, so each side can picture a different deadline.", question: (q) => `You said “${q}”. By what exact date do you need it?` },
  { pattern: w(`modern|clean|sleek|stylish|attractive|beautiful|nice[- ]looking|look nice|premium|professional(?:[- ]looking)?|elegant|catchy|fun|calm|natural|soothing|peaceful|serene|trustworthy|fresh|trendy|cool|eye[- ]catching|aesthetic|nice(?![- ]to[- ]have)|accha sa|achha sa|sundar|${HI.style}`), decisionKey: "style", title: "Look and feel", why: "Taste words mean different things to different people.", question: (q, t = "other") => `You said “${q}”. Can you share 2–3 ${EXAMPLES_OF[t]} that show what you mean?` },
  { pattern: w(`simple|basic|minimal|small|easy|lightweight|straightforward|${HI.simple}`), decisionKey: "scope", title: "Size of the project", why: "Could mean a simple design, few pages, or a small budget.", question: (q) => `When you say “${q}”, do you mean the design, the number of pages, or the budget?` },
  { pattern: w("user[- ]friendly|intuitive|easy to use|seamless|smooth|fast"), decisionKey: "done", title: "Ease of use", why: "No measure of what counts as easy enough.", question: (q, t = "other") => `What would make it feel “${q}” to you? Is there ${/^[aeiou]/i.test(EASY_THING[t]) ? "an" : "a"} ${EASY_THING[t]} you find easy to use?` },
  { pattern: w(`affordable|cheap|low[- ]cost|budget[- ]friendly|reasonable|not too expensive|budget (?:is )?flexible|flexible budget|budget not decided|paise zyada nahi(?: hain| hai)?|kam budget|budget kam|${HI.cheap}`), decisionKey: "budget", title: "Budget", why: "No amount is given.", question: () => "What budget range are you working with?" },
  // Not "can't spend a lot of time", nor an app that finds "the cheapest flights".
  { pattern: w("(?:can[’']?t|cannot|can not|don[’']?t want to|do not want to) spend (?:a lot|too much|much)(?! (?:more )?(?:of )?(?:my |our |the )?(?:time|energy|effort))|cheapest (?:option|quote|way) possible|cheapest (?:option|quote)|as cheap(?:ly)? as possible|(?:tight|limited|small|low) budget|zyada (?:paise|paisa|kharcha|kharch) nahi(?: hain| hai)?"), decisionKey: "budget", title: "Budget", why: "No amount is given.", question: () => "What budget range are you working with?", unlessAmount: true },
  { pattern: w("some pages|few pages|a few pages|couple of pages|some features|etc|and so on|and more|stuff like that|things like that|वगैरह|वग़ैरह"), decisionKey: "scope", title: "Open-ended list", why: "The list is left open, so the full scope is unknown.", question: (q) => `You wrote “${q}”. What is the complete list?` },
  { pattern: w("responsive|mobile[- ]friendly"), decisionKey: "platform", title: "Devices", why: "Which devices and screen sizes must be tested is not stated.", question: () => "Which devices must it work well on: phones, tablets, desktops?" },
  // "best", "top-notch" and "world-class" are how people sell, not a requirement: never asked about.
  { pattern: w("high[- ]quality|good quality"), decisionKey: "done", title: "Quality bar", why: "No measurable standard for “high quality”.", question: (q) => `How will we know it is “${q}”? What would you check before approving?` },
  { pattern: w("seo[- ]friendly|seo optimi[sz]ed|rank on google"), decisionKey: "features", title: "Search visibility", why: "Which search results or keywords matter is not stated.", question: () => "Which keywords or searches should people find you for?" },
];

/** Kinds of business: "small bakery", "new gym", "fresh juice bar". */
const BUSINESS_NOUN =
  /^(?:business|businesses|company|firm|shop|store|stores|outlet|brand|startup|start-up|bakery|bakeries|boutique|studio|agency|hotel|kirana|coaching|academy|restaurant|cafe|café|dhaba|salon|parlour|parlor|spa|gym|clinic|school|institute|team|town|city|village|family|venture|chain|NGO|nonprofit|charity|juice|bar|kitchen|cloud|catering|dukaan|dukan|practice|firm|office|workshop|factory|showroom|franchise)$/i;
const BUSINESS_LEAD = /^(?:local|family|home|home-based|online|neighbourhood|neighborhood|town|corner|tea|coffee|cake|sweet|sweets|ice-cream|pet|dental|yoga|dance|music|art|tuition|photo|photography|beauty|hair|nail|tailoring|print|printing)$/i;

export const isBusinessNoun = (word: string) => BUSINESS_NOUN.test(word);

/**
 * Whether a word describes the client's business rather than the work: "small" in "my sister runs a
 * small bakery" is context, not a size for the project. True when a kind of business follows
 * (a word like "local" or "cake" may stand between).
 */
export function describesBusiness(text: string, end: number): boolean {
  const next = text.slice(end, end + 40).match(/^[\s-]+([\p{L}-]+)(?:\s+([\p{L}-]+))?/u);
  if (!next) return false;
  return BUSINESS_NOUN.test(next[1]) || (BUSINESS_LEAD.test(next[1]) && !!next[2] && BUSINESS_NOUN.test(next[2]));
}

export interface FeatureTerm {
  pattern: RegExp;
  title: string;
}

/** Concrete features that count as Confirmed when they are named. */
export const FEATURE_TERMS: FeatureTerm[] = [
  // "book a consultation", "consultation booking": named for what is booked, so the plan says
  // "Build: Consultation booking".
  { pattern: w("(?:online |free )?consultation bookings?|book (?:a |an |your )?(?:free )?consultations?|consultations? (?:can be |to be )?booked(?: online)?|schedule (?:a )?consultations?"), title: "Consultation booking" },
  { pattern: w("online booking|bookings?|reservations?|appointments?|table booking|ऑनलाइन बुकिंग|बुकिंग|अपॉइंटमेंट"), title: "Booking" },
  { pattern: w("payments?|pay online|checkout|razorpay|stripe|upi payments?|ऑनलाइन पेमेंट|पेमेंट|भुगतान"), title: "Payments" },
  // Only words that ask for a feature: "flower shop" or "accounts and audit" are the business, not a feature.
  { pattern: w("login|log in|sign[- ]?up|sign[- ]?in|user accounts?|customer accounts?|member accounts?|लॉगिन|लॉग इन|साइन अप"), title: "User accounts" },
  { pattern: w("e-?commerce|online store|online shop|shop online|sell online|selling online|add to cart|shopping cart|cart|products? listing|product catalogue|catalogue|catalog|ऑनलाइन ऑर्डर|ऑनलाइन दुकान|ऑनलाइन शॉप|ऑनलाइन स्टोर"), title: "Online store" },
  { pattern: w("contact form|enquiry form|inquiry form|contact us|send (?:us )?(?:an )?(?:enquiry|inquiry|enquiries|inquiries)|कॉन्टैक्ट फॉर्म|संपर्क फॉर्म"), title: "Contact form" },
  { pattern: w("menu|मेनू|मेन्यू"), title: "Menu" },
  { pattern: w("gallery|portfolio|गैलरी|पोर्टफोलियो"), title: "Gallery or portfolio" },
  { pattern: w("blog|articles"), title: "Blog" },
  { pattern: w("admin panel|admin dashboard|dashboard|cms|content management"), title: "Admin or dashboard" },
  { pattern: w("live chat|chatbot|chat (?:option|feature|support|button)|whatsapp (?:button|chat)|व्हाट्सएप बटन|चैट"), title: "Chat" },
  { pattern: w("notifications?|push notifications?|reminders?"), title: "Notifications" },
  { pattern: w("search (?:bar|box|option|function|feature)|filters?"), title: "Search and filters" },
  { pattern: w("google maps?|maps?|location map|directions|लोकेशन|मैप"), title: "Map or location" },
  { pattern: w("customer reviews|reviews? section|testimonials?|ratings?|रिव्यू"), title: "Reviews" },
  { pattern: w("newsletter|email signup|subscribe"), title: "Newsletter signup" },
  { pattern: w("multi-?language|hindi and english|bilingual|translations?"), title: "Multiple languages" },
];

/** Printed pieces: designed for print, not a logo or a brand. "brochure website" is a website. */
export const PRINT_ITEMS =
  "menu cards?|menu card design|printed menus?|menu design|rate cards?|flyers?|brochures?(?!\\s+(?:web)?site)|posters?|pamphlets?|leaflets?|standees?|invitation cards?|wedding cards?|invites?|letterheads?|visiting cards?|business cards?|banners?|hoardings?|print design|print ad";
/** Print words: the job is a printed piece. */
export const PRINT_PATTERN = w(PRINT_ITEMS);
/** Size and sides of a printed piece: "A4", "two-sided", "5x7 inch". */
export const PRINT_SIZE_PATTERN = w("(?:a[3-6]|dl|letter)(?:\\s+size)?(?:,?\\s+(?:two|double|both|single|one)[- ]sided)?|(?:two|double|single|one)[- ]sided|front and back|\\d+(?:\\.\\d+)?\\s*(?:x|×|by)\\s*\\d+(?:\\.\\d+)?\\s*(?:inch(?:es)?|in|cm|mm)?");
/** The client wants files ready to print: no file-format question. */
export const PRINT_READY_PATTERN = w("print[- ]ready(?: (?:pdf|files?))?|ready (?:to|for) print(?:ing)?|press[- ]ready|print files?");

export const TYPE_TERMS: { type: ProjectType; pattern: RegExp }[] = [
  { type: "mobile_app", pattern: w(`mobile app|android app|ios app|iphone app|app for (?:android|ios)|play store|app store|\\bapp\\b|${HI.app}`) },
  { type: "website", pattern: w(`website|web site|webpage|web page|landing page|site|portal|web app|${HI.site}|साइट`) },
  { type: "branding", pattern: w(`logo|branding|brand identity|brand kit|visiting card|business card|${PRINT_ITEMS}|${HI.brand}`) },
  { type: "content", pattern: w("blog posts?|articles?|copywriting|content writing|captions|social media posts?|instagram|reels|write") },
];

/** Phrases that name a deliverable for each project type. */
export const DELIVERABLE_TERMS: Record<ProjectType, RegExp> = {
  website: w(`(?:new |a |an |our |my )?(?:website|web site|landing page|web app|site|portal)(?: for (?:(?! by | before | within | with | in \\d| tak| asap| quickly| urgently| soon| jaldi)[^.,:;!?\\n]){2,40})?|${HI.forA}(?:${HI.site})`),
  mobile_app: w(`(?:an? |our |my )?(?:mobile app|android app|ios app|iphone app|app)(?: for (?:(?! by | before | within | with | in \\d| tak| asap| quickly| urgently| soon| jaldi)[^.,:;!?\\n]){2,40})?|${HI.forA}(?:${HI.app})`),
  branding: w(`(?:a |our |my )?(?:logo|brand identity|branding|brand kit|business cards?|${PRINT_ITEMS})(?: for (?:(?! by | before | within | with | in \\d| tak| asap| quickly| urgently| soon| jaldi)[^.,:;!?\\n]){2,40})?|${HI.forA}(?:${HI.brand})`),
  content: w("(?:\\d+ )?(?:blog (?:posts?|articles?)|articles?|website copy|captions|social media posts?|instagram (?:posts?|reels?)|reels(?: aur posts)?|posts)"),
  other: /$^/,
};

export const BUDGET_PATTERN = /\b(?:ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|bees|tees|pachaas|pachas)\s+(?:hazaar|hazar|hajar|lakh)\b|\b\d[\d,.]*\s?(?:rupaye|rupaiye|rupay|rupees?|hazaar|hazar|hajar)\b|(?:₹|rs\.?|inr|\$|usd)\s?\d[\d,.]*\s?(?:k|lakh|lakhs|thousand)?|\b\d[\d,.]*\s?(?:k|lakh|lakhs|thousand|rupees|rs)\b|\bbudget(?: is| hai| of| around|:)?\s*\d[\d,.]{2,}(?:\s?(?:k|lakhs?|thousand)\b)?|\d[\d,.]*\s?(?:रुपये|रुपए|रूपये|हज़ार|हजार)|बजट(?: है| का| लगभग)?\s*\d[\d,.]{2,}/i;
export const PAGES_PATTERN = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)[- ]?(?:pages?|screens?|sections?|(?:blog )?articles|blog posts|(?:instagram |facebook |linkedin |social media )?(?:posts|reels)(?: (?:a|per|every) (?:week|day|month))?)\b|\d+\s?(?:पेज|पन्ने)/i;
export const CONTENT_OWNER_PATTERN = /\b(?:we(?:'ll| will)? (?:provide|send|share|give)|i(?:'ll| will)? (?:provide|send|share|give)|you (?:write|arrange|provide) (?:the )?(?:content|text|photos|images))[^.!?\n]{0,40}|\b(?:content|photos?|text|images?)(?: sab)? hum (?:denge|bhejenge|de denge)|(?:कंटेंट|फोटो|फ़ोटो|टेक्स्ट)(?: सब)? (?:हम|मैं) (?:देंगे|भेजेंगे|दे देंगे|दूंगा|भेज दूंगा)/i;
export const STYLE_REF_PATTERN = /\b(?:like|similar to|inspired by|reference:?)\s+(?:https?:\/\/[^\s)]+[^\s).,]|[\w.-]+\.(?:com|in|io|app|co)\b|[A-Z][\w]+(?: [A-Z][\w]+){0,3}(?:'s)?(?: (?:website|site|app))?)|\bjaisi [\w ]{2,20} ki hai/;
const COLOUR_WORD = "pastel|earthy|neutral|monochrome|red|blue|green|pink|purple|lavender|yellow|orange|brown|gold|golden|black|white|beige|cream|maroon|navy|teal|grey|gray|peach|mint|olive|silver";
/** Colours the client gave ("pastel colours", "black and gold theme", "colours: blue"): the look has a direction, so no reference-site question. */
export const COLOUR_PATTERN = new RegExp(
  `\\b(?:(?:light|dark|pale|bright|soft|deep|warm)\\s+)?(?:${COLOUR_WORD})(?:\\s*(?:,|and|aur|&|or)\\s*(?:(?:light|dark|pale|bright|soft|deep|warm)\\s+)?(?:${COLOUR_WORD}))*\\s+(?:colou?rs?|colou?r scheme|theme|palette|tones?|shades?|look|vibe)\\b|\\bcolou?rs?\\s*(?::|-|should be|like|in|mein)\\s*(?:${COLOUR_WORD})\\b`,
  "i",
);
/** Names a page goes by ("Home", "About Us", "Our Team", "Membership"). */
const PAGE_NAME = String.raw`(?:home|about(?: us)?|(?:our |my )?(?:services|team|story|work|clients|products|doctors|lawyers|advocates|partners|attorneys|faculty|trainers|classes|plans|courses|projects)|contact(?: us)?|gallery|menu|pricing|blog|portfolio|faq|shop|testimonials|careers|membership)`;
/** Pages named one by one ("Home, About, Services and Contact"): the size is known. */
export const PAGE_LIST_PATTERN = new RegExp(String.raw`\b${PAGE_NAME}\b(?:\s*(?:,|and|aur|&|\/)\s*(?:pages?\s*)?\b${PAGE_NAME}\b){2,}`, "i");
/** A page name on its own ("Contact Us"): a page, not a feature to build. */
export const PAGE_NAME_PATTERN = new RegExp(String.raw`^${PAGE_NAME}$`, "i");

/** Hinglish time spans like “10 din me”, “2 hafte mein”. */
export const HINGLISH_DEADLINE_PATTERN = /\b(?:\d+|ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|pandrah|bees) (?:din|dino|dinon|hafte|haftey|hafta|mahine|mahina) (?:me|mein|main|tak|ke andar)\b|\b(?:\d{1,2}(?:th|st|nd|rd)?|pehli|doosri|dusri|teesri|paanchvi|panchvi|dasvi|dasvin|daswi|daswin|pandrahvi|pandrahvin|beesvi|beesvin|teesvi|teesvin)(?: tarikh| tareekh| date)? (?:tak|se pehle)\b|\d+ (?:दिन|दिनों|हफ्ते|हफ़्ते|हफ्तों|महीने) (?:में|मे|तक)/i;
export const PLATFORM_PATTERN = /\b(android|ios|iphone|both platforms|play store|app store|godaddy|hostinger|our domain|have a domain|already have hosting)\b|एंड्रॉइड|आईफोन|प्ले स्टोर/i;

/** Pairs of phrases that pull in different directions. */
export const TENSIONS: { a: RegExp; b: RegExp; why: string; question: string }[] = [
  {
    a: w(`simple|basic|minimal|small|lightweight|${HI.simple}`),
    b: w("online booking|bookings?|payments?|login|sign[- ]?up|e-?commerce|online store|cart|admin panel|dashboard|chat|multi-?language|बुकिंग|पेमेंट|लॉगिन|ऑनलाइन ऑर्डर|ऑनलाइन दुकान|डैशबोर्ड"),
    why: "One phrase asks for something small; the other names a feature that needs real logic, data and testing.",
    question: "Which matters more: keeping it small, or having that feature working fully?",
  },
  {
    a: w("cheap|low[- ]cost|affordable|low budget|free|सस्ता|सस्ती|कम बजट"),
    b: w("custom|premium|unique|from scratch|high[- ]end|प्रीमियम|कस्टम"),
    why: "A low budget and a custom, premium result usually pull against each other.",
    question: "If budget and quality conflict, which should we protect first?",
  },
  {
    a: w(`asap|urgent(?:ly)?|quickly|immediately|in \\d+ days?|by tomorrow|${HI.soon}|\\d+ दिन में`),
    b: w("e-?commerce|online store|mobile app|admin panel|dashboard|payments?|ऑनलाइन दुकान|ऑनलाइन ऑर्डर|मोबाइल ऐप|पेमेंट"),
    why: "The deadline sounds very short for a feature that usually takes weeks.",
    question: "If the full version can't be ready in time, which part should go live first?",
  },
];
