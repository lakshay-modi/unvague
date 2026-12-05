import type { DecisionKey, ProjectType } from "./types";

export interface VagueTerm {
  pattern: RegExp;
  decisionKey: DecisionKey;
  title: string;
  why: string;
  question: (q: string) => string;
}

// Unicode-aware word boundaries, so words like "café" are matched whole.
const w = (s: string) => new RegExp(`(?<![\\p{L}\\p{N}_])(${s})(?![\\p{L}\\p{N}_])`, "iu");

/** Vague terms that sound like requirements but settle nothing (QuARS-style weak words). */
export const VAGUE_TERMS: VagueTerm[] = [
  { pattern: w("asap|as soon as possible|quickly|quick|urgent(?:ly)?|soon|right away|immediately|at the earliest|jaldi(?: se)?|turant|jitna jaldi ho sake"), decisionKey: "deadline", title: "Timeline", why: "No date is given, so each side can picture a different deadline.", question: (q) => `You said “${q}”. By what exact date do you need it?` },
  { pattern: w("modern|clean|sleek|stylish|attractive|beautiful|nice[- ]looking|look nice|premium|professional(?:[- ]looking)?|elegant|catchy|fun|calm|trustworthy|fresh|trendy|cool|eye[- ]catching|aesthetic|accha sa|achha sa|sundar"), decisionKey: "style", title: "Look and feel", why: "Taste words mean different things to different people.", question: (q) => `You said “${q}”. Can you share 2–3 examples that match what you mean?` },
  { pattern: w("simple|basic|minimal|small|easy|lightweight|straightforward"), decisionKey: "scope", title: "Size of the project", why: "Could mean a simple design, few pages, or a small budget.", question: (q) => `When you say “${q}”, do you mean the design, the number of pages, or the budget?` },
  { pattern: w("user[- ]friendly|intuitive|easy to use|seamless|smooth|fast"), decisionKey: "done", title: "Ease of use", why: "No measure of what counts as easy enough.", question: (q) => `What would make it feel “${q}” to you? Any app or site you find easy to use?` },
  { pattern: w("affordable|cheap|low[- ]cost|budget[- ]friendly|reasonable|not too expensive|budget (?:is )?flexible|flexible budget|budget not decided|paise zyada nahi(?: hain| hai)?|kam budget|budget kam"), decisionKey: "budget", title: "Budget", why: "No amount is given.", question: () => "What budget range are you working with?" },
  { pattern: w("some pages|few pages|a few pages|couple of pages|some features|etc|and so on|and more|stuff like that|things like that"), decisionKey: "scope", title: "Open-ended list", why: "The list is left open, so the full scope is unknown.", question: (q) => `You wrote “${q}”. What is the complete list?` },
  { pattern: w("responsive|mobile[- ]friendly"), decisionKey: "platform", title: "Devices", why: "Which devices and screen sizes must be tested is not stated.", question: () => "Which devices must it work well on: phones, tablets, desktops?" },
  { pattern: w("best|top[- ]notch|world[- ]class|high[- ]quality|good quality"), decisionKey: "done", title: "Quality bar", why: "No measurable standard for “best” or “high quality”.", question: (q) => `How will we know it is “${q}”? What would you check before approving?` },
  { pattern: w("seo[- ]friendly|seo optimi[sz]ed|rank on google"), decisionKey: "features", title: "Search visibility", why: "Which search results or keywords matter is not stated.", question: () => "Which keywords or searches should people find you for?" },
];

export interface FeatureTerm {
  pattern: RegExp;
  title: string;
}

/** Concrete features that count as Confirmed when they are named. */
export const FEATURE_TERMS: FeatureTerm[] = [
  { pattern: w("online booking|bookings?|reservations?|appointments?|table booking"), title: "Booking" },
  { pattern: w("payments?|pay online|checkout|razorpay|stripe|upi payments?"), title: "Payments" },
  { pattern: w("login|log in|sign[- ]?up|sign[- ]?in|user accounts?|accounts"), title: "User accounts" },
  { pattern: w("e-?commerce|online store|online shop|shop|cart|products? listing|catalogue|catalog"), title: "Online store" },
  { pattern: w("contact form|enquiry form|inquiry form|contact us"), title: "Contact form" },
  { pattern: w("menu"), title: "Menu" },
  { pattern: w("gallery|portfolio"), title: "Gallery or portfolio" },
  { pattern: w("blog|articles"), title: "Blog" },
  { pattern: w("admin panel|admin dashboard|dashboard|cms|content management"), title: "Admin or dashboard" },
  { pattern: w("chat|live chat|chatbot|whatsapp button"), title: "Chat" },
  { pattern: w("notifications?|push notifications?|reminders?"), title: "Notifications" },
  { pattern: w("search|filters?"), title: "Search and filters" },
  { pattern: w("maps?|location|directions"), title: "Map or location" },
  { pattern: w("reviews?|testimonials?|ratings?"), title: "Reviews" },
  { pattern: w("newsletter|email signup|subscribe"), title: "Newsletter signup" },
  { pattern: w("multi-?language|hindi and english|bilingual|translations?"), title: "Multiple languages" },
];

export const TYPE_TERMS: { type: ProjectType; pattern: RegExp }[] = [
  { type: "mobile_app", pattern: w("mobile app|android app|ios app|iphone app|app for (?:android|ios)|play store|app store|\\bapp\\b") },
  { type: "website", pattern: w("website|web site|webpage|web page|landing page|site|portal|web app") },
  { type: "branding", pattern: w("logo|branding|brand identity|brand kit|visiting card|business card") },
  { type: "content", pattern: w("blog posts?|articles?|copywriting|content writing|captions|social media posts?|instagram|reels|write") },
];

/** Phrases that name a deliverable for each project type. */
export const DELIVERABLE_TERMS: Record<ProjectType, RegExp> = {
  website: w("(?:new |a |an |our |my )?(?:website|web site|landing page|web app|site|portal)(?: for (?:(?! by | before | within | in \\d| tak| asap| quickly| urgently| soon| jaldi)[^.,!?\\n]){2,40})?"),
  mobile_app: w("(?:an? |our |my )?(?:mobile app|android app|ios app|iphone app|app)(?: for (?:(?! by | before | within | in \\d| tak| asap| quickly| urgently| soon| jaldi)[^.,!?\\n]){2,40})?"),
  branding: w("(?:a |our |my )?(?:logo|brand identity|branding|brand kit|business cards?)(?: for (?:(?! by | before | within | in \\d| tak| asap| quickly| urgently| soon| jaldi)[^.,!?\\n]){2,40})?"),
  content: w("(?:\\d+ )?(?:blog (?:posts?|articles?)|articles?|website copy|captions|social media posts?|instagram (?:posts?|reels?)|reels(?: aur posts)?|posts)"),
  other: /$^/,
};

export const BUDGET_PATTERN = /(?:₹|rs\.?|inr|\$|usd)\s?\d[\d,.]*\s?(?:k|lakh|lakhs|thousand)?|\b\d[\d,.]*\s?(?:k|lakh|lakhs|thousand|rupees|rs)\b|\bbudget(?: is| hai| of| around|:)?\s*\d[\d,.]{2,}/i;
export const PAGES_PATTERN = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)[- ]?(?:pages?|screens?|sections?|(?:blog )?articles|blog posts)\b/i;
export const CONTENT_OWNER_PATTERN = /\b(?:we(?:'ll| will)? (?:provide|send|share|give)|i(?:'ll| will)? (?:provide|send|share|give)|you (?:write|arrange|provide) (?:the )?(?:content|text|photos|images))[^.!?\n]{0,40}|\b(?:content|photos?|text|images?)(?: sab)? hum (?:denge|bhejenge|de denge)/i;
export const STYLE_REF_PATTERN = /\b(?:like|similar to|inspired by|reference:?)\s+(?:https?:\/\/[^\s)]+[^\s).,]|[\w.-]+\.(?:com|in|io|app|co)\b|[A-Z][\w]+(?: [A-Z][\w]+){0,3}(?:'s)?(?: (?:website|site|app))?)|\bjaisi [\w ]{2,20} ki hai/;
/** Hinglish time spans like “10 din me”, “2 hafte mein”. */
export const HINGLISH_DEADLINE_PATTERN = /\b\d+ (?:din|dino|hafte|haftey|mahine) (?:me|mein|main|tak)\b/i;
export const PLATFORM_PATTERN = /\b(android|ios|iphone|both platforms|play store|app store|godaddy|hostinger|our domain|have a domain|already have hosting)\b/i;

/** Pairs of phrases that pull in different directions. */
export const TENSIONS: { a: RegExp; b: RegExp; why: string; question: string }[] = [
  {
    a: w("simple|basic|minimal|small|lightweight"),
    b: w("online booking|bookings?|payments?|login|sign[- ]?up|e-?commerce|online store|cart|admin panel|dashboard|chat|multi-?language"),
    why: "One phrase asks for something small; the other names a feature that needs real logic, data and testing.",
    question: "Which matters more: keeping it small, or having that feature working fully?",
  },
  {
    a: w("cheap|low[- ]cost|affordable|low budget|free"),
    b: w("custom|premium|unique|from scratch|high[- ]end"),
    why: "A low budget and a custom, premium result usually pull against each other.",
    question: "If budget and quality conflict, which should we protect first?",
  },
  {
    a: w("asap|urgent(?:ly)?|quickly|immediately|in \\d+ days?|by tomorrow"),
    b: w("e-?commerce|online store|mobile app|admin panel|dashboard|payments?"),
    why: "The deadline sounds very short for a feature that usually takes weeks.",
    question: "If the full version can't be ready in time, which part should go live first?",
  },
];
