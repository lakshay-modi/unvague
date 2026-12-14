/** Round 10 fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import type { SourceDoc } from "./engine/types";
import { checkAiReply, confirmedLines, type ReplyInput } from "./reply";
import { askIn } from "./phrasing";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

export const CA_EMAIL = `Dear Sir/Madam,

We are Mehra & Sons Chartered Accountants, a CA firm in Indore serving small businesses for over twenty years. We would like a professional website with five pages: Home, Services, About Us, Our Team and Contact Us.

The site should look trustworthy and modern, and clients should be able to send us an enquiry. Our budget is Rs 50,000 and we need the website live before 15 Feb 2027.

Kindly share your quotation and timeline.

Regards,
Suresh Mehra
Partner, Mehra & Sons Chartered Accountants`;

describe("the AI email for a long formal CA-firm email passes the check", () => {
  const a = buildAnalysis(typed(CA_EMAIL), null, {}, undefined, ref);
  const brief = buildBrief(a, ref);
  const questions = a.questions.map((q) => askIn(q, "english", a.projectType));
  const input: ReplyInput = {
    style: "email",
    lang: "english",
    tone: "formal",
    confirmed: confirmedLines(brief, "english"),
    questions,
    clientAsks: ["Kindly share your quotation and timeline."],
    goal: "Website for Mehra & Sons Chartered Accountants",
    clientBusiness: "Mehra & Sons Chartered Accountants",
    clientName: "Suresh",
    said: a.items.flatMap((i) => (i.status === "confirmed" && i.receipt ? [i.receipt.quote] : [])),
  };
  const draft = (opening: string) => ({ subject: "Questions about the Mehra & Sons Chartered Accountants website", goalLine: "", opening, nextStep: "I will share the quotation and timeline with the final brief.", questions });

  it.each([
    "We note the website must be live before 15 Feb 2027.",
    "Your budget of Rs 50,000 is noted.",
    "The five pages are Home, Services, About Us, Our Team and Contact Us.",
    "The site should be live by Sunday, 14 February 2027.",
  ])("accepts: %s", (opening) => {
    expect(checkAiReply(input, draft(opening))).toEqual([]);
  });

  it("still rejects a date and an amount nobody wrote", () => {
    const problems = checkAiReply(input, draft("We can go live by 20 March for Rs 75,000."));
    expect(problems.join(" ")).toMatch(/20|75/);
  });
});

describe("review titles are never numbered", () => {
  it("a second gym website keeps its name, or takes the business name, never \"(2)\"", async () => {
    const { distinctTitle, plainTitle, upgrade } = await import("./drafts");
    const saved = [{ id: "a", title: "Website for the gym" }];
    expect(distinctTitle("Website for the gym", saved)).toBe("Website for the gym");
    expect(distinctTitle("Website for the gym", saved, undefined, "Website for Iron Temple Fitness")).toBe("Website for Iron Temple Fitness");
    expect(plainTitle("Website for the gym (2)")).toBe("Website for the gym");
    const old = upgrade({ id: "b", title: "Website for the gym (2)", brief: { fields: [], deliverables: [] }, questions: [] } as never);
    expect(old.title).toBe("Website for the gym");
  });
});

describe("voice notes: Hinglish is detected on Auto and written in English letters", () => {
  const t = (text: string, logprob: number) => ({ text, language: "en", segments: [{ start: 0, end: 4, text, logprob }], words: [] });
  it("keeps the Hindi reading when Whisper is surer of it than of the English one", async () => {
    const { preferHindi } = await import("./transcript");
    expect(preferHindi(t("Mujhe gym ki website chahiye", -0.4), t("मुझे जिम की वेबसाइट चाहिए", -0.3), true)).toBe(true);
    expect(preferHindi(t("Muje gem key website chai", -0.9), t("मुझे जिम की वेबसाइट चाहिए", -0.35), false)).toBe(true);
  });
  it("real English stays English", async () => {
    const { preferHindi } = await import("./transcript");
    expect(preferHindi(t("I need a website for my gym", -0.2), t("आई नीड अ वेबसाइट फॉर माय जिम", -0.7), false)).toBe(false);
    expect(preferHindi(t("I need a website", -0.2), t("I need a website", -0.2), false)).toBe(false);
  });
  it("Hindi mode is romanised like Auto, and the misheard-words warning stays", async () => {
    const { readFileSync } = await import("node:fs");
    const route = readFileSync("src/app/api/transcribe/route.ts", "utf8");
    expect(route).toMatch(/if \(DEVANAGARI\.test\(heard\.text\)\) \{/);
    expect(route).not.toMatch(/lang === "auto" && DEVANAGARI\.test\(heard\.text\)/);
    expect(route).toMatch(/doubtful = shakySpeech\(heard\)/);
  });
});

describe("plan phases: one setup phase, never both", () => {
  const rows = async (text: string, type: "website" | "mobile_app" = "website") => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const a = buildAnalysis(typed(text), null, {}, undefined, ref);
    const b = buildBrief(a, ref);
    return buildPlan(b, a.questions, type, defaultSettings(ref), ref, a.variant).rows.map((r) => r.label);
  };
  it("a simple brochure site keeps only Tech setup", async () => {
    const labels = await rows(CA_EMAIL);
    expect(labels).toContain("Tech setup");
    expect(labels).not.toContain("Framework and architecture");
  });
  it("a shop site has Framework and architecture and no separate Tech setup", async () => {
    const labels = await rows("Need an online store website for my saree boutique with payments and login, 8 pages. Budget 80k.");
    expect(labels).toContain("Framework and architecture");
    expect(labels).not.toContain("Tech setup");
  });
  it("an app has one framework phase too", async () => {
    const labels = await rows("Need an Android app for my gym with member login. Budget 1.5 lakh.", "mobile_app");
    expect(labels.filter((l) => /framework|setup/i.test(l))).toEqual(["Framework and architecture"]);
  });
});

describe("page names are pages, not features", () => {
  it("\"Contact Us\" in the page list is not a contact form; the enquiry sentence is", () => {
    const a = buildAnalysis(typed("We are Mehra & Sons Chartered Accountants. We need a website with these pages: Home, Services, About Us, Our Team and Contact Us. Budget Rs 50,000."), null, {}, undefined, ref);
    expect(a.items.some((i) => i.decisionKey === "features" && i.receipt?.quote === "Contact Us")).toBe(false);
    const b = buildAnalysis(typed(CA_EMAIL), null, {}, undefined, ref);
    expect(b.items.find((i) => i.decisionKey === "features")?.receipt?.quote).toBe("send us an enquiry");
  });
  it("the plan designs exactly the pages listed", async () => {
    const { buildPlan, defaultSettings, pagesIn } = await import("./plan");
    for (const text of [CA_EMAIL, "Mehra & Sons needs a website. Pages: Home, About Us, Services, Our Team, Contact Us. Budget Rs 50,000."]) {
      const a = buildAnalysis(typed(text), null, {}, undefined, ref);
      const brief = buildBrief(a, ref);
      expect(pagesIn(brief)).toBe(5);
      expect(buildPlan(brief, a.questions, "website", defaultSettings(ref), ref).rows.map((r) => r.label)).toContain("Design: 5 pages");
    }
  });
  it("an AI \"Contact Us\" feature is dropped, a page list never counts a form as a page", async () => {
    const { pagesIn } = await import("./plan");
    const a = buildAnalysis(typed(CA_EMAIL), { items: [{ status: "confirmed", decisionKey: "features", title: "Contact form", quote: "Contact Us", why: "", question: "" }] } as never, {}, undefined, ref);
    expect(a.items.some((i) => i.origin === "ai" && i.decisionKey === "features")).toBe(false);
    expect(pagesIn({ fields: [{ key: "scope", status: "confirmed", value: "Home, Services, About Us, Our Team, Contact Us, contact form, booking" }] } as never)).toBe(5);
  });
});

describe("waiting-on-the-client labels point at the right question", () => {
  it("Domain and hosting names the domain question, not the Go deeper devices question", async () => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const a = buildAnalysis(typed(CA_EMAIL), null, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    const devices = { id: "d", text: "Which devices will your clients mostly use?", decisionKey: "platform", point: "deep:devices", n: 2 };
    const domain = a.questions.find((q) => q.decisionKey === "platform")!;
    const questions = [a.questions[0], devices, ...a.questions.slice(1).map((q, i) => ({ ...q, n: i + 3 }))] as typeof a.questions;
    const plan = buildPlan(brief, questions, "website", defaultSettings(ref), ref);
    const b = plan.blocked.find((x) => /domain/i.test(x.label))!;
    expect(b.ask).toBe(domain.text);
    expect(b.question).not.toBe(2);
  });
});

describe("a refreshed draft gets today's title", () => {
  const sources = typed("Need a menu card for Chai Corner, A4 size, print ready files by 20 Dec. Budget 3000.");
  it("\"Request for Chai Corner\" becomes \"Menu card for Chai Corner\"", async () => {
    const { freshTitle } = await import("./engine/requests");
    expect(freshTitle("Request for Chai Corner", sources)).toBe("Menu card for Chai Corner");
    expect(freshTitle("Website for the gym", typed("Website bhi chahiye, budget 20000"))).toBe("Website for the gym");
  });
  it("refreshDraft recomputes the title", async () => {
    const { refreshDraft } = await import("./refresh-draft");
    const analysis = buildAnalysis(sources, null, {}, undefined, ref);
    const old = { id: "x", title: "Request for Chai Corner", createdAt: 0, updatedAt: 0, sources, analysis, brief: buildBrief(analysis, ref), questions: analysis.questions, engine: "9.1" };
    expect(refreshDraft(old as never, ref.getTime()).title).toBe("Menu card for Chai Corner");
  });
});

describe("the AI email numbers questions as the review does", () => {
  it("never pulls a later question up beside an earlier one of the same topic", async () => {
    const { assemble } = await import("./reply");
    const questions = ["Which pages do you need?", "By what date?", "Will you provide the text?", "Do you already have a domain name and hosting?", "Who will approve the final site?"];
    const plan = [
      { topic: "What it includes", blocker: true },
      { topic: "Timing", blocker: false },
      { topic: "Content", blocker: false },
      { topic: "What it includes", blocker: false },
      { topic: "Other details", blocker: false },
    ];
    const text = assemble({ style: "email", lang: "english", tone: "formal", confirmed: [], questions, plan }, { subject: "", goalLine: "", opening: "Thanks.", nextStep: "Next.", questions }).text;
    questions.forEach((q, i) => expect(text).toContain(`${i + 1}. ${q}`));
  });
});

const DESIGN_ONLY = "Hi, I'm Riya from Tiffin Express, a food delivery startup. We need UI/UX design only for our food delivery app, about 10 screens, designed in Figma. No development. Budget 40k, need it in 3 weeks.";

describe("design-only jobs", () => {
  it("are titled App design for the business", async () => {
    const { titleOf } = await import("./engine/requests");
    expect(titleOf(typed(DESIGN_ONLY))).toBe("App design for Tiffin Express");
    expect(titleOf(typed("Need website UI design only in Figma for my bakery, 6 pages, no development."))).toMatch(/^Website design for/);
  });
});

describe("the email recap lists what they need once", () => {
  it("joins several deliverables into one line and drops a name inside another", async () => {
    const { recapLines } = await import("./reply");
    const lines = recapLines(["Deliverable: App", "Deliverable: UI/UX design", "Deliverable: App design", "Budget: ₹40,000"]);
    expect(lines.filter((l) => l.startsWith("- What you need"))).toEqual(["- What you need: UI/UX design and app design"]);
    expect(lines).toContain("- Budget: ₹40,000");
  });
});

describe("Figma is a tool, not a platform", () => {
  it("an AI \"platform: Figma\" becomes the design tool and the platform is still asked", () => {
    const a = buildAnalysis(typed(DESIGN_ONLY), { items: [{ status: "confirmed", decisionKey: "platform", title: "Platform: Figma", quote: "Figma", why: "", question: "" }] } as never, {}, undefined, ref);
    expect(a.items.some((i) => i.decisionKey === "platform" && i.status === "confirmed")).toBe(false);
    expect(a.items.find((i) => i.title.startsWith("Design tool"))?.title).toBe("Design tool: Figma");
    expect(a.questions.some((q) => q.decisionKey === "platform")).toBe(true);
  });
});

describe("design-only replies say design", () => {
  it("the template says \"so I design exactly what you need\"", async () => {
    const { templateReply } = await import("./reply");
    const base = { style: "whatsapp" as const, lang: "english" as const, confirmed: [], questions: ["Should the designs be for Android, iPhone, or both?"] };
    expect(templateReply({ ...base, designOnly: true }).text).toContain("so I design exactly what you need");
    expect(templateReply({ ...base, designOnly: true }).text).not.toMatch(/\bbuild\b/);
    expect(templateReply(base).text).toContain("so I build exactly what you need");
  });
});

describe("the goal question fits the business", () => {
  const goal = async (text: string, type: "website" | "mobile_app") => {
    const { buildDeep } = await import("./engine/deep");
    return buildDeep({ projectType: type }, typed(text), null).checks.find((c) => c.id === "goal")?.question ?? "";
  };
  it("food delivery asks about ordering, not \"book, buy, call you or visit\"", async () => {
    const q = await goal(DESIGN_ONLY, "mobile_app");
    expect(q).toMatch(/order/);
    expect(q).not.toMatch(/book, buy, call you or visit/);
  });
  it("a clinic asks about appointments; an unknown business keeps the general choices", async () => {
    expect(await goal("Need a website for my dental clinic in Pune.", "website")).toMatch(/appointment/);
    expect(await goal("Need a website for my company.", "website")).toMatch(/book, buy, call you or visit/);
  });
});

describe("design-only questions don't ask about brand files twice", () => {
  it("drops the content question when Go deeper asks about the logo, numbered without a gap", async () => {
    const { buildDeep } = await import("./engine/deep");
    const { withDeepQuestions } = await import("@/components/FullBrief");
    const a = buildAnalysis(typed(DESIGN_ONLY), null, {}, undefined, ref);
    const deep = buildDeep(a, typed(DESIGN_ONLY), null);
    for (const c of deep.checks) if (c.status === "ask") c.inReply = true;
    const qs = withDeepQuestions({ analysis: a, questions: a.questions }, deep);
    expect(qs.some((q) => q.point === "deep:logo")).toBe(true);
    expect(qs.some((q) => q.decisionKey === "content")).toBe(false);
    expect(qs.map((q) => q.n)).toEqual(qs.map((_, i) => i + 1));
  });
});

describe("a shared budget names the job it is shared with", () => {
  it("the gym website's budget card says it is shared with the Instagram job", async () => {
    const { splitRequests } = await import("./engine/requests");
    const { nameSharedBudget } = await import("./engine/brief");
    const parts = splitRequests(typed("Bhai mere gym Iron Temple Fitness ke liye ek website banani hai, aur Instagram bhi handle karna hai alag se. Dono ka total budget 25000 hai."), ref);
    expect(parts).toHaveLength(2);
    const site = parts[0];
    expect(site.sharedKeys).toContain("budget");
    const others = parts.filter((p) => p !== site).map((p) => p.label);
    const a = buildAnalysis(site.sources, null, {}, undefined, ref);
    const budget = nameSharedBudget(buildBrief(a, ref), others).fields.find((f) => f.key === "budget")!;
    expect(budget.value).toBe(`₹25,000 shared with ${others[0]}`);
    expect(budget.value).not.toMatch(/other work/);
  });
});

describe("Hinglish AI replies: whole sentences, natural headings", () => {
  const input: ReplyInput = { style: "whatsapp", lang: "hinglish", tone: "friendly", confirmed: [], questions: ["Kaun kaun se pages chahiye?", "Site kis date tak live honi chahiye?"] };
  it("joins a lone \"Taaki …\" onto the sentence before it", async () => {
    const { fitAiReply } = await import("./reply");
    const fixed = fitAiReply(input, { subject: "", goalLine: "", opening: "Kuch sawaal hain. Taaki main aapki zaroorat samajh sakun.", nextStep: "Jawab bhej dijiye.", questions: input.questions });
    expect(fixed.opening).toBe("Kuch sawaal hain, taaki main aapki zaroorat samajh sakun.");
  });
  it("the grammar check rejects a fragment that stands alone", () => {
    const problems = checkAiReply(input, { subject: "", goalLine: "", opening: "Taaki main aapki zaroorat samajh sakun.", nextStep: "Jawab bhej dijiye.", questions: input.questions });
    expect(problems.join(" ")).toMatch(/sentence fragment/);
    expect(checkAiReply(input, { subject: "", goalLine: "", opening: "Kuch sawaal hain.", nextStep: "Jawab bhej dijiye.", questions: input.questions })).toEqual([]);
  });
  it("Hinglish headings read naturally", async () => {
    const { replyPlan } = await import("./reply");
    const a = buildAnalysis(typed("Bhai mere gym ke liye website banani hai, budget 20000."), null, {}, undefined, ref);
    const topics = replyPlan(a.questions, "website", "hinglish").map((p) => p.topic);
    expect(topics).not.toContain("Kaam mein kya hoga");
    expect(topics).not.toContain("Look aur feel");
  });
});

describe("AI email headings match their questions", () => {
  it("the domain question has its own heading, budget alone is \"Budget\", no repeated set-up offer", async () => {
    const { replyPlan } = await import("./reply");
    const a = buildAnalysis(typed(CA_EMAIL.replace("Our budget is Rs 50,000 and we", "We")), null, {}, undefined, ref);
    const plan = replyPlan(a.questions, "website", "english");
    const at = (k: string) => plan[a.questions.findIndex((q) => q.decisionKey === k)];
    expect(at("platform").topic).toBe("Domain and hosting");
    expect(at("platform").fallback).toBeUndefined();
    expect(at("budget").topic).toBe("Budget");
    expect(plan.map((p) => p.topic)).not.toContain("Timing and budget");
  });
});

describe("Short is clearly shorter", () => {
  const a = buildAnalysis(typed(CA_EMAIL), null, {}, undefined, ref);
  const brief = buildBrief(a, ref);
  const make = async (tone: "short" | "formal", ai: boolean) => {
    const { assemble, replyPlan, templateReply } = await import("./reply");
    const questions = [...a.questions.map((q) => askIn(q, "english", a.projectType)), "Who will update the site after launch?", "Do you need a blog?"];
    const input: ReplyInput = { style: "email", lang: "english", tone, confirmed: confirmedLines(brief, "english"), questions, plan: replyPlan(a.questions, "website", "english"), clientAsks: ["Kindly share your quotation and timeline."], goal: "Website for Mehra & Sons Chartered Accountants" };
    if (!ai) return templateReply(input).text;
    return assemble(input, { subject: "", goalLine: "You need a five-page website.", opening: "Thank you for the details. I have a few questions so the work matches your needs.", nextStep: "Once you reply, I will send the brief. After that we can start.", questions, defaults: questions.map(() => "If you are not sure, I will suggest options.") }).text;
  };
  it.each([false, true])("ai=%s: one-line intro and close, every question, no recap or explanation lines", async (ai) => {
    const text = await make("short", ai);
    expect(text).not.toMatch(/From your message|I have noted|If you are not sure|Before I can start/);
    // Round 11: Short keeps every question.
    expect(text.match(/^\d+\. /gm)?.length ?? 0).toBe(a.questions.length + 2);
    const paragraphs = text.split("\n\n");
    expect(paragraphs[1].split("\n")).toHaveLength(1);
    expect(paragraphs[1].match(/[.!?:](\s|$)/g)?.length ?? 1).toBe(1);
    expect(text.length).toBeLessThan((await make("formal", ai)).length * 0.8);
  });
});

describe("print labels", () => {
  const brief = buildBrief(buildAnalysis(typed("Need a menu card for Chai Corner, a4 size, print ready files by 20 Dec. Budget 3000."), null, {}, undefined, ref), ref);
  it("capitalises paper sizes", () => {
    expect(brief.fields.find((f) => f.key === "scope")?.value).toBe("A4 size");
  });
  it("shows the print-ready deadline once, not also as a Print files card", () => {
    expect(brief.fields.some((f) => f.key === "platform")).toBe(false);
    expect(brief.fields.find((f) => f.key === "deadline")?.value).toBe("Print-ready files by Sun, 20 Dec 2026");
  });
});

describe("gym sites list membership plans and trainers", () => {
  it("in the default pages, the pages question and its Hinglish", async () => {
    const { defaultPages } = await import("./reply");
    expect(defaultPages("Need a website for my gym")).toEqual(expect.arrayContaining(["Membership plans", "Trainers"]));
    const a = buildAnalysis(typed("Bhai mere gym ke liye website banani hai, budget 20000."), null, {}, undefined, ref);
    const q = a.questions.find((x) => x.decisionKey === "scope")!;
    expect(askIn(q, "english", "website")).toMatch(/Classes and timetable, Membership plans, Trainers/);
    expect(askIn(q, "hinglish", "website")).toMatch(/^Kaun kaun se pages chahiye\? Jaise Home, Classes aur timetable, Membership plans, Trainers/);
  });
});

describe("the enquiry feature reads as a feature", () => {
  it("\"send us an enquiry\" is \"Enquiry form\", from the rules or the AI", () => {
    for (const ai of [null, { items: [{ status: "confirmed", decisionKey: "features", title: "Enquiry", quote: "send us an enquiry", why: "", question: "" }] }]) {
      const brief = buildBrief(buildAnalysis(typed(CA_EMAIL), ai as never, {}, undefined, ref), ref);
      const lines = confirmedLines(brief, "english").join("\n");
      expect(lines).toMatch(/Enquiry form/);
      expect(lines).not.toMatch(/send (?:us|you) an enquiry/i);
    }
  });
});

describe("a menu card stays a print job when the AI says other", () => {
  it("keeps the print questions and drops an AI Menu feature", () => {
    const text = "Need a menu card for Tapri Junction, a5 size, print ready files by 28 Dec. Budget 2500.";
    const a = buildAnalysis(typed(text), { projectType: "other", items: [{ status: "confirmed", decisionKey: "features", title: "Menu", quote: "menu", why: "", question: "" }] } as never, {}, undefined, ref);
    expect(a.projectType).toBe("branding");
    expect(a.variant).toBe("print");
    expect(a.items.some((i) => i.decisionKey === "features")).toBe(false);
    expect(a.questions.map((q) => q.text).join(" ")).toMatch(/items and prices/);
  });
});
