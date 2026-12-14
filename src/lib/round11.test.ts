/** Round 11 fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { splitRequests } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("uploads from different clients are separate requests", () => {
  it("a coaching institute's PDF and a photographer's screenshot give two named requests", () => {
    const parts = splitRequests(
      [
        { id: "f1", name: "brochure.pdf", kind: "pdf", text: "Excel Coaching Institute\nWe are a coaching institute in Kota preparing students for JEE and NEET. We need a new website with course details and faculty profiles. Budget: Rs 60,000." },
        { id: "f2", name: "chat.png", kind: "image", text: "Priya Lens Photography\nHi! I am a wedding photographer. Need a portfolio website to show my work, around 4 pages. Budget 25k." },
      ] as SourceDoc[],
      ref,
    );
    expect(parts.map((p) => p.label)).toEqual(["Website for Excel Coaching Institute", "Website for Priya Lens Photography"]);
  });
  it("a chat screenshot from someone else is named for its sender, never a fragment", () => {
    const parts = splitRequests(
      [
        { id: "f1", name: "a.pdf", kind: "pdf", text: "Bright Future Academy - website requirements. 5 pages, online fee payment. Budget 80000." },
        { id: "f2", name: "b.jpg", kind: "image", text: "[10/12/26, 4:05 pm] Rahul Shoots: bhai mujhe ek logo chahiye apne photography business ke liye, budget 5000, next week tak" },
      ] as SourceDoc[],
      ref,
    );
    expect(parts.map((p) => p.label)).toEqual(["Website for Bright Future Academy", "Logo for Rahul Shoots"]);
    expect(splitRequests(typed("We coach students for JEE and NEET and need a website. Budget 50000."), ref)[0].label).not.toMatch(/jee/i);
  });
});

describe("print jobs get print questions only", () => {
  const text = "Need an a5 brochure for Sugar Bloom, our bakery. Budget 6000, need print files by 5 Jan.";
  it("Sugar Bloom's brochure: no domain, hosting, contact form or site questions, even if the AI says website", async () => {
    const { titleOf } = await import("./engine/requests");
    expect(titleOf(typed(text))).toBe("Brochure for Sugar Bloom");
    for (const ai of [null, { projectType: "website", items: [{ status: "confirmed", decisionKey: "features", title: "Contact form", quote: "Sugar Bloom", why: "", question: "" }] }]) {
      const a = buildAnalysis(typed(text), ai as never, {}, undefined, ref);
      expect(a.variant).toBe("print");
      const qs = a.questions.map((q) => q.text).join(" ");
      expect(qs).not.toMatch(/domain|hosting|contact form|devices|final site/i);
      const brief = buildBrief(a, ref);
      expect(brief.fields.find((f) => f.key === "scope")?.value).toMatch(/A5/);
      expect(brief.fields.map((f) => f.value).join(" ")).not.toMatch(/\ba5\b/);
    }
  });
});

export const LAW_EMAIL = `Subject: Website development for Kapoor & Bhatia Associates

Dear Sir/Madam,

Kapoor & Bhatia Associates is a law firm in Delhi with 12 advocates. We are looking for a professional website for our firm with these pages: Home, Practice Areas, About Us, Our Lawyers and Contact Us. Budget Rs 70,000. We would like it live by 31 January 2027.

Please send your quotation.

Regards,
Ritu Kapoor
Managing Partner
Kapoor & Bhatia Associates`;

describe("one formal email is one request", () => {
  it("the Kapoor & Bhatia email with a Subject line gives exactly one request", () => {
    const parts = splitRequests(typed(LAW_EMAIL), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Kapoor & Bhatia Associates"]);
  });
});

describe("the law firm email: no invented features, the right page count", () => {
  it("shows no contact form anywhere and designs 5 pages, with or without the AI", async () => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const { confirmedLines } = await import("./reply");
    const { askIn } = await import("./phrasing");
    const sources = splitRequests(typed(LAW_EMAIL), ref)[0].sources;
    for (const ai of [null, { projectType: "website", items: [{ status: "confirmed", decisionKey: "features", title: "Contact form", quote: "Contact Us", why: "", question: "" }] }]) {
      const a = buildAnalysis(sources, ai as never, {}, undefined, ref);
      const brief = buildBrief(a, ref);
      const plan = buildPlan(brief, a.questions, a.projectType, defaultSettings(ref), ref, a.variant);
      const all = [...confirmedLines(brief, "english"), ...plan.rows.map((r) => r.label), ...a.items.filter((i) => i.status === "confirmed").map((i) => i.title)].join("\n");
      expect(all).not.toMatch(/contact form/i);
      expect(plan.rows.map((r) => r.label)).toContain("Design: 5 pages");
      expect(a.questions.map((q) => askIn(q, "english", a.projectType)).join(" ")).not.toMatch(/^Which pages/m);
    }
  });
});

describe("the AI email on a formal law firm email", () => {
  it("every question ends with ?, thanks come first, no repeated section, and it passes the check", async () => {
    const { assemble, checkAiReply, confirmedLines, fitAiReply, replyPlan } = await import("./reply");
    const { askIn } = await import("./phrasing");
    const sources = splitRequests(typed(LAW_EMAIL), ref)[0].sources;
    const a = buildAnalysis(sources, null, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    const questions = a.questions.map((q) => askIn(q, "english", a.projectType));
    for (const tone of ["formal", "friendly", "short"] as const) {
      const input = { style: "email" as const, lang: "english" as const, tone, confirmed: confirmedLines(brief, "english"), questions, plan: replyPlan(a.questions, a.projectType, "english"), clientAsks: ["Please send your quotation."], goal: "Website for Kapoor & Bhatia Associates", clientBusiness: "Kapoor & Bhatia Associates", clientName: "Ritu", said: a.items.flatMap((i) => (i.status === "confirmed" && i.receipt ? [i.receipt.quote] : [])) };
      const ai = fitAiReply(input, {
        subject: "Website for Kapoor & Bhatia Associates",
        goalLine: "You need a website for Kapoor & Bhatia Associates with Home, Practice Areas, About Us, Our Lawyers and Contact Us, live by 31 January 2027",
        opening: "Thank you for your email and for considering me for the Kapoor & Bhatia Associates website I have gone through the details and have a few questions",
        nextStep: "I will send the quotation with the final brief.",
        questions: questions.map((q) => q.replace(/\?$/, "")),
        answers: ["I will send the quotation with the final brief."],
      });
      expect(checkAiReply(input, ai)).toEqual([]);
      const text = assemble(input, ai).text;
      expect(text.match(/^\d+\. .*$/gm)!.every((l) => l.endsWith("?"))).toBe(true);
      expect(text.match(/^\d+\. /gm)).toHaveLength(questions.length);
      const paragraphs = text.split("\n\n").map((p) => p.toLowerCase());
      expect(new Set(paragraphs).size).toBe(paragraphs.length);
      expect(text.match(/I will send the quotation with the final brief\./g)).toHaveLength(1);
      if (tone !== "short") expect(text.split("\n\n")[1]).toMatch(/^Thank you[^.]*\. You need a website/);
    }
  });
});

describe("the Hinglish yoga split", () => {
  const YOGA = "Namaste, mera yoga studio hai Shakti Yoga. Mujhe ek website chahiye, look calm aur natural hona chahiye. Aur Instagram reels bhi banwani hain, 8 reels a month. Total budget 35000.";
  it("names each part for its deliverable and business, keeps reels, and gives both parts the look", () => {
    const parts = splitRequests(typed(YOGA), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Shakti Yoga", "Instagram reels for Shakti Yoga"]);
    for (const p of parts) {
      const a = buildAnalysis(p.sources, null, {}, undefined, ref);
      expect(a.items.find((i) => i.decisionKey === "style")?.receipt?.quote).toBe("calm aur natural");
    }
  });
  it("Go deeper never calls a yoga studio a gym", async () => {
    const { buildDeep, businessOf } = await import("./engine/deep");
    expect(businessOf(YOGA)).toBe("yoga");
    const deep = buildDeep({ projectType: "website" }, typed(YOGA), null);
    expect(deep.checks.map((c) => `${c.label} ${c.question ?? ""}`).join(" ")).not.toMatch(/\bgym\b/i);
  });
});

describe("a rate-limited AI model doesn't cost a draft", () => {
  it("is put at the back for a while, and the next model gets an extra round", async () => {
    const { readFileSync } = await import("node:fs");
    const route = readFileSync("src/app/api/reply/route.ts", "utf8");
    expect(route).toMatch(/rateLimitedError\(e\)\) \{\s*cooling\.set\(a\.name, Date\.now\(\) \+ COOL_MS\);\s*spare\+\+;\s*break;/);
    expect(route).toMatch(/const rounds = 2 \+ \(spare > 0 \? 1 : 0\);/);
    expect(route).toMatch(/const order = \[\.\.\.ready, \.\.\.list\.filter/);
  });
});

describe("default pages by business", () => {
  it("yoga and gym, café, cloud kitchen", async () => {
    const { defaultPages } = await import("./reply");
    for (const t of ["website for my yoga studio", "website for my gym"]) expect(defaultPages(t)).toEqual(["Home", "Classes and timetable", "Membership plans", "Trainers", "Contact"]);
    expect(defaultPages("website for my cafe")).toContain("Menu");
    const ck = defaultPages("website for my cloud kitchen");
    expect(ck).toEqual(expect.arrayContaining(["Menu", "Order online"]));
    expect(ck).not.toEqual(expect.arrayContaining(["Gallery"]));
    expect(ck).not.toContain("Services");
  });
});

describe("Go deeper fits the business", () => {
  const checks = async (text: string, type: "website" | "mobile_app") => {
    const { buildDeep } = await import("./engine/deep");
    return buildDeep({ projectType: type }, typed(text), null).checks;
  };
  it("a law firm: consultation goals and client types, never book/buy or regulars", async () => {
    const c = await checks(LAW_EMAIL, "website");
    const text = c.map((x) => x.question ?? "").join(" ");
    expect(text).toMatch(/consultation/);
    expect(text).toMatch(/individuals, businesses/);
    expect(text).not.toMatch(/book, buy, call you or visit|regulars/);
  });
  it("a booking app: app goals, and devices never say computers", async () => {
    const c = await checks("Need an Android and iPhone app for booking salon appointments. Budget 1 lakh.", "mobile_app");
    expect(c.find((x) => x.id === "goal")?.question ?? "").not.toMatch(/visit\?/);
    expect(c.find((x) => x.id === "devices")?.note ?? "").not.toMatch(/computers/);
  });
});

describe("Hinglish voice notes: time spans are deadlines, not budgets", () => {
  const read = (text: string, ai: unknown = null) => {
    const a = buildAnalysis(typed(text), ai as never, {}, undefined, ref);
    const f = buildBrief(a, ref).fields;
    return { budget: f.find((x) => x.key === "budget"), deadline: f.find((x) => x.key === "deadline"), a };
  };
  it("das din and do hafte are deadlines", () => {
    expect(read("Mujhe apni bakery ke liye website chahiye, das din mein chahiye").deadline?.value).toMatch(/10 days/);
    expect(read("Logo chahiye do hafte mein").deadline?.value).toMatch(/2 weeks/);
    expect(read("Website chahiye, daswin tak ready ho jaye").a.items.some((i) => i.decisionKey === "budget" && i.status !== "missing")).toBe(false);
  });
  it("a budget needs a money word, and an AI budget that is a time span is dropped", () => {
    expect(read("Logo chahiye do hafte mein, budget paanch hazaar").budget?.value).toBe("₹5,000");
    expect(read("website banani hai das din me, 15000 rupaye budget hai").budget?.value).toBe("₹15,000");
    const r = read("Website chahiye das din mein", { items: [{ status: "confirmed", decisionKey: "budget", title: "Budget", quote: "das din", why: "", question: "" }] });
    expect(r.a.items.some((i) => i.decisionKey === "budget" && i.receipt?.quote === "das din")).toBe(false);
  });
});

describe("one count for Go deeper", () => {
  it("the blurb counts the checks the panel shows, with or without the AI", async () => {
    const { buildDeep } = await import("./engine/deep");
    const { readFileSync } = await import("node:fs");
    const src = typed("Need a website for my gym Iron Temple, budget 40000, premium look, online payments.");
    const a = buildAnalysis(src, null, {}, undefined, ref);
    const rules = buildDeep(a, src, null).checks.length;
    const withAi = buildDeep(a, src, [{ id: "goal", status: "found", quote: "premium look", note: "", question: "" }]).checks.length;
    expect(withAi).toBe(rules);
    const ui = readFileSync("src/components/FullBrief.tsx", "utf8");
    expect(ui).toMatch(/Go deeper checks \{planned\} more thing/);
    expect(ui).toMatch(/Full brief: \{deep\.checks\.length\} extra checks/);
  });
});

describe("the gym example: one premium card, and a budget heads-up", () => {
  it("drops a look quote inside a longer one, and flags premium + payments on ₹40,000", async () => {
    const text = "Need a website for my gym Iron Temple. Make it look premium like Gold's Gym, with online payments and class booking. Budget 40000.";
    const a = buildAnalysis(typed(text), { items: [{ status: "unclear", decisionKey: "style", title: "Look", quote: "premium", why: "vague", question: "What do you mean by premium?" }, { status: "confirmed", decisionKey: "style", title: "Look", quote: "look premium like Gold's Gym", why: "", question: "" }] } as never, {}, undefined, ref);
    expect(a.items.filter((i) => i.decisionKey === "style" && /premium/i.test(i.receipt?.quote ?? ""))).toHaveLength(1);
    expect(a.budgetNote).toMatch(/^Heads-up: a premium look.*online payments.*₹40,000/);
    expect(buildAnalysis(typed("Need a simple website for my bakery, 5 pages, budget 20000."), null, {}, undefined, ref).budgetNote).toBeUndefined();
  });
});

describe("no heading twice", () => {
  it("a topic that comes back later is not headed again", async () => {
    const { assemble } = await import("./reply");
    const questions = ["Kaun kaun se pages chahiye?", "Final site ka approval kaun dega?", "Text aur photos aap denge?", "Logo pehle se hai?"];
    const plan = [
      { topic: "Kaam ke baare mein", blocker: true },
      { topic: "Kuch aur baatein", blocker: false },
      { topic: "Text aur photos", blocker: false },
      { topic: "Kuch aur baatein", blocker: false },
    ];
    const text = assemble({ style: "whatsapp", lang: "hinglish", tone: "friendly", confirmed: [], questions, plan }, { subject: "", goalLine: "", opening: "Thanks!", nextStep: "Jawab bhej dijiye.", questions }).text;
    expect(text.match(/Kuch aur baatein:/g)).toHaveLength(1);
    questions.forEach((q, i) => expect(text).toContain(`${i + 1}. ${q}`));
  });
});

describe("design-only recap", () => {
  it("no bare \"app\" beside \"UI/UX design\", and never \"UI/UX design only and app\"", async () => {
    const { confirmedLines, recapLines } = await import("./reply");
    const text = "Hi, I'm Riya from Tiffin Express. We need UI/UX design only for our food delivery app, about 10 screens, in Figma. No development. Budget 40k.";
    const a = buildAnalysis(typed(text), { items: [{ status: "confirmed", decisionKey: "deliverable", title: "UI/UX design only", quote: "UI/UX design only", why: "", question: "" }] } as never, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    expect(brief.deliverables.map((d) => d.text)).toEqual(["UI/UX design only"]);
    const recap = recapLines(confirmedLines(brief, "english")).join("\n");
    expect(recap).toContain("- What you need: UI/UX design");
    expect(recap).not.toMatch(/only and app|What you need: App\b/);
  });
});

describe("saved drafts", () => {
  it("lists the same text once, the newest copy", async () => {
    const { uniqueDrafts } = await import("./drafts");
    const d = (id: string, text: string) => ({ id, sources: [{ text }] }) as never;
    const out = uniqueDrafts([d("new", "Need a menu card for Chai Corner"), d("old", "need a  menu card for chai corner"), d("x", "Logo for my bakery")]) as { id: string }[];
    expect(out.map((x) => x.id)).toEqual(["new", "x"]);
  });
});

describe("mail link limit", () => {
  it("a 1,700-character email opens in the mail app; a 2,500-character one is copied first", async () => {
    const { mailtoFits } = await import("./reply");
    const line = "1. Do you already have a domain name and hosting, or should I set them up?\n";
    expect(mailtoFits({ subject: "Questions", text: line.repeat(22).slice(0, 1700) })).toBe(true);
    expect(mailtoFits({ subject: "Questions", text: line.repeat(40).slice(0, 2500) })).toBe(false);
  });
});

describe("plan hours for a small brochure site", () => {
  it("setup is small next to the build, and only one setup phase", async () => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const a = buildAnalysis(typed("Need a simple 3 page website for my bakery: Home, Menu and Contact. Budget 15000."), null, {}, undefined, ref);
    const rows = buildPlan(buildBrief(a, ref), a.questions, "website", defaultSettings(ref), ref).rows;
    const setup = rows.filter((r) => /setup|framework/i.test(r.label));
    expect(setup.map((r) => r.label)).toEqual(["Tech setup"]);
    expect(setup[0].hours).toBeLessThanOrEqual(4);
    expect(rows.find((r) => r.label.startsWith("Build:"))!.hours).toBeGreaterThanOrEqual(12);
  });
});

describe("Contact Us in any page list", () => {
  it("is a page even when the other pages have unusual names", () => {
    const a = buildAnalysis(typed("Mehta & Rao Legal is a law firm in Jaipur. We need a website with these pages: Home, Practice Areas, About Us, Our Advocates and Contact Us. Budget Rs 65,000."), null, {}, undefined, ref);
    expect(a.items.some((i) => i.decisionKey === "features" && i.status === "confirmed")).toBe(false);
  });
});

describe("an uploaded chat from another client", () => {
  it("is its own request, named for its sender, with none of the other client's name", () => {
    const parts = splitRequests(
      [
        { id: "f1", name: "a.txt", kind: "txt", text: "Sunrise Coaching Classes\nWe are a coaching institute in Bhopal. We want a new website with courses and faculty. Budget: Rs 55,000." },
        { id: "f2", name: "chat.txt", kind: "txt", text: "hi, I'm a wedding photographer. need a portfolio website, 4 pages, budget 22k, before Feb", chatFrom: "Karan" },
      ] as SourceDoc[],
      ref,
    );
    expect(parts.map((p) => p.label)).toEqual(["Website for Sunrise Coaching Classes", "Website for Karan"]);
    expect(parts[1].sources.map((s) => s.text).join(" ")).toMatch(/portfolio website/);
  });
});

describe("different clients share nothing", () => {
  it("one client's timeline stays with that client", () => {
    const parts = splitRequests(
      [
        { id: "f1", name: "a.txt", kind: "txt", text: "Sunrise Coaching Classes\nWe are a coaching institute in Bhopal. We want a new website with courses and faculty. Budget: Rs 55,000. Timeline: 5 weeks." },
        { id: "f2", name: "chat.txt", kind: "txt", text: "hi, I'm a wedding photographer. need a portfolio website, 4 pages, budget 22k", chatFrom: "Karan" },
      ] as SourceDoc[],
      ref,
    );
    expect(parts[1].sources.map((s) => s.text).join(" ")).not.toMatch(/5 weeks/);
    expect(parts[1].shared).toBeUndefined();
  });
});
