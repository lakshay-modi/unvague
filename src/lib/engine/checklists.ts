import type { DecisionKey, Priority, ProjectType } from "./types";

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
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly should we build: a new website, a redesign, or a single landing page?" },
    { key: "scope", label: "Pages", priority: "blocker", question: "Which pages do you need? For example Home, About, Services, Contact." },
    common.features("Which features must the site have, for example a contact form, booking, payments or a blog?"),
    common.content("Will you provide the text and photos, or should we arrange them?"),
    common.deadline("By what date does the site need to be live?"),
    common.budget(),
    common.style("Can you share 2–3 websites whose look you like?"),
    { key: "platform", label: "Domain and hosting", priority: "nice", question: "Do you already have a domain name and hosting, or should we set them up?" },
    common.done("Who approves the final site, and how many rounds of changes are included?"),
  ],
  mobile_app: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly should we build: a new app, an update, or a prototype?" },
    { key: "platform", label: "Platforms", priority: "blocker", question: "Should the app run on Android, iPhone, or both?" },
    { key: "scope", label: "Screens", priority: "blocker", question: "Which main screens does the app need?" },
    common.features("Which features must the app have, for example login, payments, notifications or chat?"),
    common.content("Will you provide the text, images and data, or should we arrange them?"),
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
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly should we write: blog posts, website copy, social posts or something else?" },
    { key: "scope", label: "Length and quantity", priority: "blocker", question: "How many pieces do you need, and roughly how long should each be?" },
    { key: "features", label: "Topic and audience", priority: "blocker", question: "Who is the audience, and which topics should we cover?" },
    common.style("What tone should it have, for example formal, friendly or playful? Any examples you like?"),
    common.content("Will you share source material, keywords or brand guidelines?"),
    common.deadline("By what date do you need the content?"),
    common.budget(),
    common.done("Who approves the final content, and how many rounds of edits are included?"),
  ],
  other: [
    { key: "deliverable", label: "Deliverable", priority: "blocker", question: "What exactly is the final thing you want delivered?" },
    { key: "scope", label: "Scope", priority: "blocker", question: "What should be included, and what is out of scope?" },
    common.features("Which features or parts are must-haves?"),
    common.content("What will you provide, and what should we arrange?"),
    common.deadline("By what date do you need it?"),
    common.budget(),
    common.done("Who approves the final result, and what counts as done?"),
  ],
};

export function decisionsFor(type: ProjectType): Decision[] {
  return CHECKLISTS[type];
}

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  website: "Website",
  mobile_app: "Mobile app",
  branding: "Branding",
  content: "Content",
  other: "Project",
};
