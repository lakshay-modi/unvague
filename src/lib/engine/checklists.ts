import { PRINT_PATTERN } from "./lexicon";
import type { DecisionKey, Priority, ProjectType, Variant } from "./types";

export interface Decision {
  key: DecisionKey;
  label: string;
  priority: Priority;
  question: string;
}

const common = {
  features: (q: string): Decision => ({ key: "features", label: "Features", priority: "blocker", question: q }),
  content: (q: string): Decision => ({ key: "content", label: "Content and assets", priority: "important", question: q }),
  deadline: (q: string): Decision => ({ key: "deadline", label: "Deadline", priority: "blocker", question: q }),
  budget: (): Decision => ({ key: "budget", label: "Budget", priority: "important", question: "What budget range are you working with?" }),
  style: (q: string): Decision => ({ key: "style", label: "Look and feel", priority: "important", question: q }),
  done: (q: string): Decision => ({ key: "done", label: "Definition of done", priority: "nice", question: q }),
};

export const CHECKLISTS: Record<ProjectType, Decision[]> = {
  website: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly should I build: a new website, a redesign, or a single landing page?" },
    { key: "scope", label: "Pages", priority: "blocker", question: "Which pages do you need? For example Home, About, Services, Contact." },
    common.features("Which features must the site have, for example a contact form, booking, payments or a blog?"),
    common.content("Will you provide the text and photos, or should I arrange them?"),
    common.deadline("By what date does the site need to be live?"),
    common.budget(),
    common.style("Can you share 2–3 websites whose look you like?"),
    { key: "platform", label: "Domain and hosting", priority: "nice", question: "Do you already have a domain name and hosting, or should I set them up?" },
    common.done("Who will approve the final site?"),
  ],
  mobile_app: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly should I build: a new app, an update, or a prototype?" },
    { key: "platform", label: "Platforms", priority: "blocker", question: "Should the app run on Android, iPhone, or both?" },
    { key: "scope", label: "Screens", priority: "blocker", question: "Which main screens does the app need?" },
    common.features("Which features must the app have, for example login, payments, notifications or chat?"),
    common.content("Will you provide the text, images and data, or should I arrange them?"),
    common.deadline("By what date does the app need to be ready?"),
    common.budget(),
    common.style("Can you share 2–3 apps whose look you like?"),
    common.done("Who approves the final app, and does it need to be published on the app stores?"),
  ],
  branding: [
    { key: "deliverable", label: "Deliverables", priority: "blocker", question: "Which items do you need: a logo only, or also colours, fonts, business cards or social media kits?" },
    { key: "scope", label: "Where it will be used", priority: "important", question: "Where will the brand be used: website, print, packaging, social media?" },
    common.style("Can you share examples of brands or logos you like, and any you dislike?"),
    // A logo client usually wants a new logo, so this asks for the words it shows, not an "existing logo".
    common.content("What name, and tagline if any, should the logo show, exactly as written?"),
    common.deadline("By what date do you need the final files?"),
    common.budget(),
    { key: "platform", label: "File formats", priority: "nice", question: "Which file formats do you need, for example SVG, PNG and PDF?" },
    // How many concepts and rounds are included is the freelancer's offer, not the client's to answer.
    common.done("Who will give the final approval on the design?"),
  ],
  content: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly should I write: blog posts, website copy, social posts or something else?" },
    { key: "scope", label: "Length and quantity", priority: "blocker", question: "How many pieces do you need, and roughly how long should each be?" },
    { key: "features", label: "Topic and audience", priority: "blocker", question: "Who is the audience, and which topics should I cover?" },
    common.style("What tone should it have, for example formal, friendly or playful? Any examples you like?"),
    common.content("Will you share source material, keywords or brand guidelines?"),
    common.deadline("By what date do you need the content?"),
    common.budget(),
    common.done("Who will approve the final content?"),
  ],
  other: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly is the final thing you want delivered?" },
    { key: "scope", label: "Scope", priority: "blocker", question: "What should be included, and what is out of scope?" },
    common.features("Which features or parts are must-haves?"),
    common.content("What will you provide, and what should I arrange?"),
    common.deadline("By what date do you need it?"),
    common.budget(),
    common.done("Who approves the final result, and what counts as done?"),
  ],
};

/** Social media posts: platforms, how often, who supplies photos. Never logo or page checks. */
const SOCIAL: Decision[] = [
  { key: "deliverable", label: "Platforms", priority: "blocker", question: "Which platforms are the posts for: Instagram, Facebook, LinkedIn or others?" },
  { key: "scope", label: "Posts per week", priority: "blocker", question: "How many posts or reels a week, and for how many weeks or months?" },
  common.content("Who will supply the photos and videos for the posts?"),
  common.style("Any accounts whose posts you like, or brand colours and fonts to follow?"),
  common.deadline("From what date should the posts start?"),
  common.budget(),
  common.done("Who will approve each post before it goes out?"),
];

/** A printed piece (menu card, flyer): size, content and print files. Never what a logo shows. */
const PRINT: Decision[] = [
  { key: "deliverable", label: "Printed items", priority: "blocker", question: "Which printed items do you need, and how many different designs?" },
  { key: "scope", label: "Size, paper and copies", priority: "blocker", question: "What size should it be (for example A4 or A5), how many pages or sides, which paper and finish, and how many copies?" },
  common.content("Will you send the final text, prices and photos to use, and your logo?"),
  common.style("Can you share 2–3 designs you like, or colours and fonts to follow?"),
  common.deadline("By what date do you need the final design?"),
  common.budget(),
  { key: "platform", label: "Print files", priority: "nice", question: "Do you need only the print-ready PDF files, or should I also get it printed?" },
  common.done("Who will approve the final design before it is printed?"),
];

/** Design only ("no development, only design"): screens and handoff, no build or app store. */
const DESIGN_ONLY: Partial<Record<ProjectType, Decision[]>> = {
  mobile_app: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "Is this a full redesign of every screen, or only some screens?" },
    { key: "platform", label: "Platforms", priority: "important", question: "Should the designs be for Android, iPhone, or both?" },
    { key: "scope", label: "Screens", priority: "blocker", question: "Which screens need designing?" },
    common.content("Will you share the current app, its screens or brand files?"),
    common.deadline("By what date do you need the designs?"),
    common.budget(),
    common.style("Can you share 2–3 apps whose look you like?"),
    { key: "done", label: "Handoff", priority: "nice", question: "Who approves the final designs, and which tool should they be handed over in, for example Figma?" },
  ],
  website: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "Is this a full redesign of the site, or only some pages?" },
    { key: "scope", label: "Pages", priority: "blocker", question: "Which pages need designing?" },
    common.content("Will you share the current site, its text or brand files?"),
    common.deadline("By what date do you need the designs?"),
    common.budget(),
    common.style("Can you share 2–3 websites whose look you like?"),
    { key: "done", label: "Handoff", priority: "nice", question: "Who approves the final designs, and which tool should they be handed over in, for example Figma?" },
  ],
};

export function decisionsFor(type: ProjectType, variant?: Variant): Decision[] {
  if (variant === "social" && type === "content") return SOCIAL;
  if (variant === "print" && type === "branding") return PRINT;
  if (variant === "design" && DESIGN_ONLY[type]) return DESIGN_ONLY[type]!;
  return CHECKLISTS[type];
}

/** Social posts, or design with no build, from the client's words. */
export function variantOf(type: ProjectType, text: string): Variant | undefined {
  // "Menu card, A4, print ready": a printed piece unless a logo or brand is asked for as well.
  if (type === "branding" && PRINT_PATTERN.test(text) && !/\b(?:logo|branding|brand identity|brand kit)\b/i.test(text)) return "print";
  if (type === "content" && /\b(?:instagram|facebook|linkedin|social media|reels?|posts? (?:a|per|every) (?:week|day|month))\b/i.test(text)) return "social";
  if ((type === "mobile_app" || type === "website") && /\b(?:only (?:the )?(?:design|ui|ux|figma)|design only|just (?:the )?(?:design|ui)|no (?:development|coding|code|build)|(?:ui|ux|ui\/ux) (?:design|redesign) only|without (?:development|coding))\b/i.test(text)) return "design";
  return undefined;
}

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  website: "Website",
  mobile_app: "Mobile app",
  branding: "Branding",
  content: "Content",
  other: "Project",
};
