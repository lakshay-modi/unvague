/** Round 9 fixes. */
import { describe, expect, it } from "vitest";
import { splitRequests, titleOf } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("one client's email is one request", () => {
  it("a signed email that mentions the current site and a second job is not split", () => {
    const email = `Dear Sir,

Our current website is very old and hard to update. We are a law firm in Pune and need a new website for our law firm with 5 pages, budget Rs. 60,000. We also need a logo refresh for the firm, budget 10000, by 20 February.

Regards,
Anil Deshpande
Deshpande & Co.`;
    const parts = splitRequests(typed(email), ref);
    expect(parts).toHaveLength(1);
    expect(parts[0].label).not.toMatch(/current/i);
  });

  it("names the request after the firm the email speaks for", () => {
    const email = `Dear Sir/Madam,

I am writing on behalf of Kapoor Legal Associates, a law firm based in Delhi. Our current website was built in 2015. We would like a new website with four pages.

Warm regards,
Ritu Kapoor`;
    expect(titleOf(typed(email))).toBe("Website for Kapoor Legal Associates");
  });

  it("never names a request after the age of the old site", () => {
    expect(titleOf(typed("Our current website is outdated. Need a new website for my gym, 6 pages, budget 30k by March."))).toBe("Website for the gym");
    expect(titleOf(typed("Our old website is slow. We want a new one, 4 pages, 20k."))).not.toMatch(/old|current/i);
  });

  it("still splits two kinds of work a typed message asks for", () => {
    const parts = splitRequests(typed("Hi, I'm Meera from Sattva Yoga. We need a website for our studio and also Instagram posts, total 60k, before Navratri."), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Sattva Yoga", "Instagram posts for Sattva Yoga"]);
  });
});

describe("a formal AI draft is not refused for saying the same thing another way", async () => {
  const { checkAiReply } = await import("./reply");
  const { readFileSync } = await import("node:fs");
  const input = {
    style: "email" as const,
    lang: "english" as const,
    tone: "formal" as const,
    confirmed: ["Pages: four pages", "Deadline: By Sat, 30 Jan 2027", "Budget: ₹45,000"],
    questions: ["Will you provide the text and photos, or should I arrange them?"],
    clientAsks: ["Kindly send us a quotation along with an estimated timeline."],
    goal: "Website for Desai Ka Dhaba",
    clientBusiness: "Desai Ka Dhaba",
  };
  const draft = (opening: string, nextStep = "Once I have your answer, I will send the final brief and quotation.") => ({
    subject: "Questions about the Desai Ka Dhaba website",
    goalLine: "You would like a 4-page website for Desai Ka Dhaba, live by January, within ₹45,000.",
    opening,
    questions: ["Kindly let me know whether you will be providing the text and photographs, or whether I should arrange them."],
    nextStep,
  });

  it("numbers in figures, full month names and a business name with \"Ka\" pass", () => {
    expect(checkAiReply(input, draft("Thank you for your email regarding the four-page website."))).toEqual([]);
  });

  it("a new date, amount or Hindi sentence is still refused", () => {
    expect(checkAiReply(input, draft("We can deliver by 5 March."))).toContain("not in the brief: 5, March");
    expect(checkAiReply(input, draft("Thank you.", "Aapko site kab chahiye?"))).toContain("Hinglish in an English reply");
  });

  it("the server retries once with the checker's reasons and sends them back", () => {
    const route = readFileSync("src/app/api/reply/route.ts", "utf8");
    expect(route).toMatch(/round < 2/);
    expect(route).toMatch(/previous draft was rejected by the checker/);
    expect(route).toMatch(/reasons: \[\.\.\.new Set\(reasons\)\]/);
    expect(readFileSync("src/components/ReplyPanel.tsx", "utf8")).toMatch(/console\.warn\("\[Unvague\] AI draft rejected/);
  });
});

describe("titles never come from Hindi pronouns or connectors", () => {
  it("uses the kind of business when no real name is given", () => {
    expect(titleOf(typed("Humko apne cloud kitchen ke liye ek website chahiye. Menu dikhana hai aur WhatsApp pe order lena hai. Budget 25k hai."))).toBe("Website for the cloud kitchen");
    expect(titleOf(typed("Mujhe apni bakery ke liye logo chahiye."))).toBe("Logo for the bakery");
  });

  it("no title or business is a pronoun or connector", async () => {
    const { brandOf } = await import("./engine/requests");
    for (const text of ["Humko Aur Website chahiye.", "Hum Mera Apna salon chalate hain, website chahiye for the parlour.", "Mera Apna business hai, logo chahiye."]) {
      expect(titleOf(typed(text))).not.toMatch(/\bfor (?:the )?(?:humko|hum|aur|mera|apna|current)\b|\bfor the$/i);
      expect(brandOf(text) ?? "").not.toMatch(/\b(?:humko|hum|aur|mera|apna)\b/i);
    }
  });

  it("each part of one client's chat is named for their business", () => {
    const chat = "[12/12/26, 10:02 AM] Simran: Hi! Mujhe apne bakery ke liye website aur Instagram posts chahiye\n[12/12/26, 10:03 AM] Simran: 20k dono ke liye";
    expect(splitRequests(typed(chat), ref).map((p) => p.label)).toEqual(["Website for the bakery", "Instagram posts for the bakery"]);
  });
});

describe("a self-corrected festival uses the latest one everywhere", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { buildPlan, defaultSettings } = await import("./plan");
  const KITCHEN = "Humko apne cloud kitchen ke liye ek website chahiye. Menu dikhana hai aur WhatsApp pe order lena hai. Budget 25k hai aur Lohri se pehle chahiye, actually nahi, Holi se pehle chahiye.";

  it("review, brief, questions, plan and split chooser all say Holi", () => {
    const a = buildAnalysis(typed(KITCHEN), null, {}, undefined, ref);
    const deadline = a.items.find((i) => i.decisionKey === "deadline" && i.status === "confirmed");
    expect(deadline?.title).toMatch(/Updated by client: By Sun, 21 Mar 2027 \(Holi is 22 Mar 2027\)/i);
    expect(a.items.map((i) => i.title).join(" ")).not.toMatch(/Lohri is/);
    expect(a.questions.map((q) => q.text).join(" ")).not.toMatch(/Lohri/);
    const brief = buildBrief(a, ref);
    expect(JSON.stringify(brief)).not.toMatch(/Lohri is/);
    const plan = buildPlan(brief, a.questions, a.projectType, defaultSettings(ref), ref, a.variant);
    expect(plan.deadline?.toDateString()).toBe(new Date(2027, 2, 21).toDateString());
    expect(splitRequests(typed(KITCHEN), ref)[0].deadline).toBe("21 Mar 2027");
  });

  it("the chooser and the review agree on new corrected messages", () => {
    for (const text of [
      "Need a logo for my bakery before Diwali, no wait, before Navratri. Budget 8000.",
      "Website chahiye Lohri tak, nahi, Holi se pehle. Budget 30k.",
    ]) {
      const a = buildAnalysis(typed(text), null, {}, undefined, ref);
      const title = a.items.find((i) => i.decisionKey === "deadline" && i.status === "confirmed")?.title ?? "";
      const chooser = splitRequests(typed(text), ref)[0].deadline!;
      expect(title, text).toContain(chooser.replace(/^(\d+) (\w+) (\d+)$/, "$1 $2 $3"));
      expect(title, text).toMatch(/updated by client/i);
    }
  });

  it("\"nahi\" that isn't between two dates changes nothing", () => {
    const a = buildAnalysis(typed("Website chahiye Holi se pehle, nahi toh koi fayda nahi."), null, {}, undefined, ref);
    expect(a.items.find((i) => i.decisionKey === "deadline")?.title).toMatch(/^Deadline: by Sun, 21 Mar 2027/);
  });
});

describe("voice notes: misheard words are flagged, never turned into amounts", async () => {
  const { buildAnalysis, namesAmount } = await import("./engine/analyze");
  const { looksGarbled, shakySpeech } = await import("./transcript");
  const { readFileSync } = await import("node:fs");

  it("a budget the AI read from a misheard word becomes a question", () => {
    const text = "Mujhe apni dukaan ke liye website chahiye. Budget Hazaru hai. Design हाई quality.";
    const ai = {
      projectType: "website" as const,
      items: [
        { status: "confirmed" as const, decisionKey: "budget", title: "Budget of one thousand", quote: "Hazaru", why: "", question: "" },
        { status: "confirmed" as const, decisionKey: "budget", title: "Budget is high", quote: "हाई", why: "", question: "" },
      ],
      tensions: [],
    };
    const a = buildAnalysis([{ id: "v", name: "voice", kind: "audio", text }], ai as never, {}, undefined, ref);
    expect(a.items.filter((i) => i.decisionKey === "budget" && i.status === "confirmed")).toEqual([]);
    expect(a.questions.some((q) => /Hazaru/.test(q.text) && /budget in rupees/.test(q.text))).toBe(true);
  });

  it("real amounts in figures or number words still count", () => {
    for (const q of ["15000", "pandrah hazaar", "fifteen thousand", "Rs. 8,000", "das hazaar rupaye", "पंद्रह हज़ार"]) expect(namesAmount(q), q).toBe(true);
    for (const q of ["Hazaru", "हाई", "high", "hazaar", "kam"]) expect(namesAmount(q), q).toBe(false);
  });

  it("the service's own doubt or garbled text marks a transcript to check", () => {
    const seg = (logprob: number) => ({ start: 0, end: 4, text: "x", noSpeech: 0.01, logprob });
    expect(shakySpeech({ text: "x", segments: [seg(-0.7)], words: [], duration: 4 })).toBe(true);
    expect(shakySpeech({ text: "x", segments: [seg(-0.2)], words: [], duration: 4 })).toBe(false);
    expect(looksGarbled("Bdgt hzr pnch xx qq zz website")).toBe(true);
    expect(looksGarbled("Mujhe apni dukaan ke liye ek website chahiye, budget 15 hazaar hai.")).toBe(false);
    expect(looksGarbled("I need a website for my bakery before Diwali.")).toBe(false);
  });

  it("the check screen warns and the route flags doubtful speech; Hindi on Auto is romanised", () => {
    const confirm = readFileSync("src/components/ConfirmView.tsx", "utf8");
    expect(confirm).toMatch(/s\.doubtful \|\| looksGarbled\(s\.text\)/);
    expect(confirm).toMatch(/may be misheard/);
    const route = readFileSync("src/app/api/transcribe/route.ts", "utf8");
    expect(route).toMatch(/doubtful: true/);
    expect(route).toMatch(/a\.run\(file, "hi"\)/);
    expect(route).toMatch(/romanise\(/);
  });
});

describe("menu cards and other print jobs are print design", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { buildPlan, defaultSettings } = await import("./plan");
  const CHAI = "Hi, I run Chai Corner near the station. Need a menu card designed, A4 size, two-sided, print ready. About 30 items with prices. Budget 3000, needed by next Friday.";

  it("is titled for the piece and the business", () => {
    expect(titleOf(typed(CHAI))).toBe("Menu card for Chai Corner");
    expect(titleOf(typed("Need 500 flyers for my gym's new year offer, A5, double-sided."))).toMatch(/^Flyers? for the gym/);
  });

  it("keeps the stated size and asks nothing about a logo or file formats", () => {
    const a = buildAnalysis(typed(CHAI), null, {}, undefined, ref);
    expect(a.variant).toBe("print");
    const brief = JSON.stringify(buildBrief(a, ref));
    expect(brief).toMatch(/A4 size, two-sided/);
    const asked = a.questions.map((q) => q.text).join("\n");
    expect(asked).not.toMatch(/logo show|file formats|SVG|size should it be/i);
    expect(a.items.some((i) => i.title === "Feature: Menu")).toBe(false);
    const plan = buildPlan(buildBrief(a, ref), a.questions, a.projectType, defaultSettings(ref), ref, a.variant);
    expect(plan.rows.map((r) => r.label).join(" | ")).toMatch(/Print-ready files/);
    expect(plan.rows.map((r) => r.label).join(" | ")).not.toMatch(/Moodboard|Build:/);
  });

  it("a brochure website stays a website, and a logo with a menu card stays branding", () => {
    expect(buildAnalysis(typed("Need a brochure website for my clinic, 4 pages."), null, {}, undefined, ref).projectType).toBe("website");
    expect(buildAnalysis(typed("Need a logo and a menu card for my cafe."), null, {}, undefined, ref).variant).toBeUndefined();
  });
});

describe("saved drafts are worked out again with today's rules and date", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { ENGINE_VERSION } = await import("./drafts");
  const { isStale, refreshDraft, refreshableHere } = await import("./refresh-draft");
  const saved = new Date(2026, 10, 1).getTime();
  const text = "Need a logo for my bakery within 10 days. Budget 8000.";
  const draftFrom = (engine?: string) => {
    const analysis = buildAnalysis(typed(text), null, {}, undefined, new Date(saved));
    return { id: "d1", title: "Logo for the bakery", createdAt: saved, updatedAt: saved, sources: typed(text), analysis, brief: buildBrief(analysis, new Date(saved)), questions: analysis.questions, ...(engine ? { engine, readAt: saved } : {}) };
  };

  it("an old version or an earlier day is out of date; today's is not", () => {
    expect(isStale(draftFrom())).toBe(true);
    expect(isStale(draftFrom(ENGINE_VERSION), saved + 60_000)).toBe(false);
    expect(isStale(draftFrom(ENGINE_VERSION), saved + 3 * 86_400_000)).toBe(true);
    expect(refreshableHere(draftFrom())).toBe(true);
  });

  it("\"within 10 days\" counts from today, and the user's own brief value stays", () => {
    const old = draftFrom();
    expect(old.analysis.items.find((i) => i.decisionKey === "deadline")?.title).toMatch(/11 Nov 2026/);
    old.brief.fields = old.brief.fields.map((f) => (f.key === "budget" ? { ...f, status: "user" as const, value: "₹9,000" } : f));
    const now = new Date(2026, 11, 14, 10).getTime();
    const fresh = refreshDraft(old, now);
    expect(fresh.analysis.items.find((i) => i.decisionKey === "deadline")?.title).toMatch(/24 Dec 2026/);
    expect(fresh.brief.fields.find((f) => f.key === "budget")?.value).toBe("₹9,000");
    expect(fresh.engine).toBe(ENGINE_VERSION);
    expect(fresh.readAt).toBe(now);
    expect(fresh.id).toBe("d1");
  });
});

describe("the reply never renames the client's pages", async () => {
  const { youify } = await import("./phrasing");
  const { fitAiReply } = await import("./reply");

  it("keeps \"Our Lawyers\" and \"Contact Us\", and turns only plain pronouns", () => {
    expect(youify("Home, Practice Areas, Our Lawyers and Contact Us")).toBe("Home, Practice Areas, Our Lawyers and Contact Us");
    expect(youify("Pages “Our Story” and My Account")).toBe("Pages “Our Story” and My Account");
    expect(youify("Website for my gym")).toBe("Website for your gym");
    expect(youify("we need our logo")).toBe("you need your logo");
  });

  it("an AI draft that says \"Your Lawyers\" gets the client's page name back", () => {
    const input = { style: "email" as const, lang: "english" as const, confirmed: ["Pages: Home, Practice Areas, Our Lawyers and Contact Us"], questions: ["Will you provide the text?"] };
    const out = fitAiReply(input, { subject: "s", opening: "o", nextStep: "n", goalLine: "You'd like a site with Home, Practice Areas, Your Lawyers and Contact Us pages.", questions: ["Will you send the text for Your Lawyers?"] });
    expect(out.goalLine).toContain("Our Lawyers");
    expect(out.questions[0]).toContain("Our Lawyers");
  });
});

describe("plan phases are short, merged and sized", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { buildPlan, defaultSettings, phaseName } = await import("./plan");
  const rows = (text: string) => {
    const a = buildAnalysis(typed(text), null, {}, undefined, ref);
    return buildPlan(buildBrief(a, ref), a.questions, a.projectType, defaultSettings(ref), ref, a.variant).rows;
  };

  it("a Figma-only job gets one UI design row with a clean name", () => {
    const labels = rows("Hi! Only UI/UX in Figma please, no coding. I need an app design for my salon booking app, around 10 screens, and a clickable Figma prototype of the app. Budget 40k, in 3 weeks.").map((r) => r.label);
    expect(labels.filter((l) => /^UI design/.test(l))).toEqual(["UI design: 10 screens"]);
    expect(labels.join("|")).not.toMatch(/Only|Figma|“/);
  });

  it("a simple brochure site has a design phase, one setup phase and hours that fit its pages", () => {
    const r = rows("Need a simple brochure website for my dental clinic: Home, About, Services, Gallery, Contact. Budget 30k by end of January.");
    const labels = r.map((x) => x.label);
    expect(labels).toContain("Design: 5 pages");
    expect(labels).toContain("Tech setup");
    expect(labels).not.toContain("Framework and architecture");
    expect(labels).not.toContain("Tech stack and setup");
    expect(r.find((x) => x.label === "Build: Website")!.hours).toBeGreaterThanOrEqual(25);
  });

  it("a shop with payments and logins still gets its architecture phase", () => {
    expect(rows("Need an online store website for my saree boutique with payments and login, 8 pages. Budget 80k.").map((x) => x.label)).toContain("Framework and architecture");
  });

  it("names are the thing, not the client's sentence", () => {
    expect(phaseName("A logo for my bakery Sweet Crumbs")).toBe("Logo");
    expect(phaseName("Only UI/UX in Figma")).toBe("UI/UX");
    expect(phaseName("website for my dental clinic: Home")).toBe("Website");
    expect(phaseName("a menu card")).toBe("Menu card");
  });
});

describe("Go deeper for design-only work", async () => {
  const { deepChecksFor } = await import("./engine/deep");
  const s = (t: string) => [{ text: t }];

  it("never offers launch updates, legal pages, class timings or membership prices", () => {
    for (const [type, text] of [
      ["website", "Need only the UI design in Figma for my gym website, no development. Membership plans and class timings pages."],
      ["mobile_app", "Only UI/UX in Figma for my yoga studio app, no coding."],
    ] as const) {
      const ids = deepChecksFor(type, s(text)).map((d) => d.id);
      for (const id of ["maintenance", "legal", "integrations", "gym-timings", "gym-plans"]) expect(ids, text).not.toContain(id);
      expect(ids).toContain("brand-colours");
    }
  });

  it("a gym website that is built still gets them", () => {
    const ids = deepChecksFor("website", s("Need a website for my gym with membership plans and class timings.")).map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(["maintenance", "legal", "gym-timings", "gym-plans"]));
  });
});

describe("no false flags, repeated asks or false conflicts", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const CAFE = "Hi! We need a modern website for our café in Indiranagar, quickly. Should have a menu, online booking and a gallery. Keep it simple but premium. Budget is ₹25,000.";
  const ai = {
    projectType: "website" as const,
    items: [{ status: "unclear" as const, decisionKey: "style", title: "and", quote: "and", why: "x", question: "What do you mean by this?" }],
    tensions: [
      { quoteA: "modern", quoteB: "simple", why: "Modern and simple may conflict.", question: "Which matters more?" },
      { quoteA: "premium", quoteB: "₹25,000", why: "Premium design may not fit ₹25,000.", question: "Is the budget flexible?" },
    ],
  };

  it("\"modern\" vs \"simple\" and \"premium\" vs the budget are not conflicts; a lone \"and\" is not a point", () => {
    const a = buildAnalysis(typed(CAFE), ai as never, {}, undefined, ref);
    expect(a.tensions).toEqual([]);
    expect(a.items.some((i) => i.receipt?.quote.trim() === "and")).toBe(false);
  });

  it("\"simple\" against \"premium\" is still asked about", () => {
    const a = buildAnalysis(typed(CAFE), { ...ai, tensions: [{ quoteA: "simple", quoteB: "premium", why: "pull apart", question: "Which matters more?" }] } as never, {}, undefined, ref);
    expect(a.tensions).toHaveLength(1);
  });

  it("a Figma job is never asked which tool to use", () => {
    const a = buildAnalysis(typed("Hello! I need only UI/UX design in Figma for a fitness tracking app, around 12 screens. No development needed."), null, {}, undefined, ref);
    expect(a.questions.map((q) => q.text).join("\n")).not.toMatch(/which tool|for example Figma/i);
  });
});

describe("a WhatsApp chat fills in the client's name", async () => {
  const { chatSender, stripChatStamps } = await import("./whatsapp");
  const { clientNameOf, detectStyle, greeting } = await import("./reply");
  const CHAT = "[12/12/26, 10:02 AM] Simran: Hi! Mujhe apne bakery ke liye website aur Instagram posts chahiye\n[12/12/26, 10:03 AM] Simran: 20k dono ke liye\n[12/12/26, 10:05 AM] You: Sure";

  it("reads the sender before the names come off, and greets them", () => {
    expect(chatSender(CHAT)).toBe("Simran");
    expect(chatSender("12/12/26, 10:02 am - Simran Kaur: Hi!\n12/12/26, 10:03 am - Rahul: sure\n12/12/26, 10:04 am - Simran Kaur: 20k")).toBe("Simran");
    expect(chatSender("[12/12, 9:41 PM] +91 98765 43210: hi")).toBeUndefined();
    const src = [{ text: stripChatStamps(CHAT), chatFrom: chatSender(CHAT) }];
    expect(src[0].text).not.toMatch(/Simran/);
    expect(clientNameOf(src)).toBe("Simran");
    expect(detectStyle(src)).toBe("whatsapp");
    expect(greeting({ style: "whatsapp", lang: "hinglish", tone: "friendly", clientName: clientNameOf(src) })).toMatch(/Simran/);
  });
});

describe("one total for two jobs is shared, and each detail goes to its job", async () => {
  const { stripChatStamps } = await import("./whatsapp");
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const CHAT = stripChatStamps(
    "[12/12/26, 10:02 AM] Simran: Hi! Mujhe apne bakery ke liye website aur Instagram posts chahiye\n[12/12/26, 10:03 AM] Simran: 20k dono ke liye\n[12/12/26, 10:03 AM] Simran: Website pe couples combo cake ka section hona chahiye\n[12/12/26, 10:04 AM] Simran: Valentine's se pehle ho jaye toh best",
  );

  it("the couples combo is on the website, and both parts share the budget and date", () => {
    const parts = splitRequests(typed(CHAT), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for the bakery", "Instagram posts for the bakery"]);
    expect(parts[0].sources[0].text).toMatch(/couples combo/);
    expect(parts[1].sources[0].text).not.toMatch(/couples combo/);
    for (const p of parts) {
      expect(p.sharedKeys).toEqual(["budget", "deadline"]);
      expect(p.deadline).toBe("13 Feb 2027");
    }
  });

  it("the brief says the budget is a shared total, not the website's own", () => {
    const part = splitRequests(typed(CHAT), ref)[0];
    const a = buildAnalysis(part.sources, null, {}, undefined, ref);
    const budget = buildBrief(a, ref).fields.find((f) => f.key === "budget")!;
    expect(budget.value).toBe("₹20,000 total, shared with the other work (not this job's own budget)");
  });

  it("a budget for one job alone is not marked shared", () => {
    const a = buildAnalysis(typed("Need a website for my bakery, budget 20k."), null, {}, undefined, ref);
    expect(buildBrief(a, ref).fields.find((f) => f.key === "budget")!.value).toBe("₹20,000");
  });
});

describe("AI reply polish", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { cleanAiReply, defaultPages, greeting, questionsForTone, replyPlan, sameness, subjectFor, templateReply, TOO_SAME } = await import("./reply");
  const { readFileSync } = await import("node:fs");

  it("a café's default pages include Menu; other businesses keep the usual ones", () => {
    const cafe = "Hi! We need a modern website for our café, quickly. Should have a menu and online booking.";
    const a = buildAnalysis(typed(cafe), null, {}, undefined, ref);
    const fallbacks = replyPlan(a.questions, a.projectType, "english", cafe).map((p) => p.fallback).filter(Boolean).join("\n");
    expect(fallbacks).toMatch(/Home, Menu, About, Gallery and Contact/);
    expect(defaultPages("Need a website for my CA firm")).toEqual(["Home", "About", "Services", "Gallery", "Contact"]);
  });

  it("the Short tone asks five questions or fewer, blockers first", () => {
    const qs = Array.from({ length: 9 }, (_, i) => ({ id: `q${i}`, priority: i === 7 ? "blocker" : i % 2 ? "important" : "nice" }));
    const short = questionsForTone(qs, "short");
    expect(short).toHaveLength(5);
    expect(short.map((q) => q.id)).toContain("q7");
    expect(questionsForTone(qs, "friendly")).toHaveLength(9);
  });

  it("no emoji in Friendly, from code or the AI", () => {
    expect(greeting({ style: "whatsapp", lang: "hinglish", tone: "friendly", clientName: "Simran" })).toBe("Hi Simran!");
    const text = templateReply({ style: "whatsapp", lang: "hinglish", tone: "friendly", confirmed: [], questions: ["Kaun kaun se pages chahiye?"] }).text;
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(cleanAiReply({ subject: "", opening: "Thanks for reaching out! 😊🙏", nextStep: "Talk soon 👍", questions: ["Which pages? ✨"] }).opening).toBe("Thanks for reaching out!");
  });

  it("the email subject names the project", () => {
    expect(subjectFor({ goal: "Website for Kapoor Legal Associates", clientBusiness: "Kapoor Legal Associates", lang: "english" })).toBe("Questions about the Kapoor Legal Associates website");
    expect(subjectFor({ goal: "Website for the cloud kitchen", lang: "english" })).toBe("Questions about your cloud kitchen website");
    expect(templateReply({ style: "email", lang: "english", tone: "formal", confirmed: [], questions: ["Which pages?"], goal: "Menu card for Chai Corner", clientBusiness: "Chai Corner" }).subject).toBe("Questions about the Chai Corner menu card");
  });

  it("a synonym swap counts as the same version; a real rewrite does not", () => {
    const before = "You'd like a new website for Kapoor Legal Associates. To prepare an accurate quote, I need a few details. Could you share the exact date you need it by?";
    const swapped = "You would like a new website for Kapoor Legal Associates. To prepare a precise quote, I need a few details. Could you share the exact date you need it by?";
    const fresh = "Happy to build the Kapoor Legal Associates site. Three answers will let me price it properly. When must it go live?";
    expect(sameness(swapped, before)).toBeGreaterThan(TOO_SAME);
    expect(sameness(fresh, before)).toBeLessThan(TOO_SAME);
    expect(readFileSync("src/app/api/reply/route.ts", "utf8")).toMatch(/sameness\(now, d\.avoid\) > TOO_SAME/);
  });

  it("a new tone or channel is written by the AI again once the user used it", () => {
    const panel = readFileSync("src/components/ReplyPanel.tsx", "utf8");
    expect(panel).toMatch(/useAi: true/);
    expect(panel).toMatch(/void writeWithAi\(false\)/);
  });
});

describe("Hinglish reply grammar", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { fitAiReply, replyPlan } = await import("./reply");

  it("no \"aapke laga dunga\", and a cloud kitchen isn't given Services and Gallery pages", () => {
    const text = "Humko apne cloud kitchen ke liye ek website chahiye. Menu dikhana hai aur WhatsApp pe order lena hai.";
    const a = buildAnalysis(typed(text), null, {}, undefined, ref);
    const fallbacks = replyPlan(a.questions, a.projectType, "hinglish", text).map((p) => p.fallback ?? "");
    const all = fallbacks.join("\n");
    expect(all).not.toMatch(/aapke laga|kar lena/);
    expect(all).toMatch(/Home, Menu, How to order, About aur Contact/);
    expect(all).not.toMatch(/Services, Gallery/);
  });

  it("an AI line with a possessive and no noun is replaced", () => {
    const input = { style: "whatsapp" as const, lang: "hinglish" as const, confirmed: [], questions: ["Text aur photos aap denge, ya main arrange karun?"], plan: [{ topic: "Content", blocker: false, fallback: "Agar abhi ready nahi hain, toh main placeholder se shuru karunga." }] };
    const out = fitAiReply(input, { subject: "", goalLine: "", opening: "Thanks ji!", nextStep: "Jawab milte hi brief bhejunga.", questions: ["Photos aap denge ya main aapke laga dunga?"], defaults: ["Baad mein aapke laga dunga."] });
    expect(out.questions[0]).toBe(input.questions[0]);
    expect(out.defaults![0]).toBe(input.plan[0].fallback);
  });
});

describe("live-found: a menu card read with the AI", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { buildPlan, defaultSettings } = await import("./plan");
  it("has no feature rows and one clean Print files value", () => {
    const t = "Hello, I run Masala Express. Need a takeaway menu card designed, A5 size, double-sided, print ready, around 40 dishes. Budget 2500.";
    const ai = { projectType: "branding" as const, tensions: [], items: [
      { status: "confirmed" as const, decisionKey: "deliverable", title: "Menu card design", quote: "menu card", why: "", question: "" },
      { status: "confirmed" as const, decisionKey: "features", title: "Print readiness", quote: "print ready", why: "", question: "" },
    ] };
    const a = buildAnalysis(typed(t), ai as never, {}, undefined, ref);
    const b = buildBrief(a, ref);
    expect(b.fields.find((f) => f.key === "platform")?.value).toBe("print ready");
    expect(buildPlan(b, a.questions, a.projectType, defaultSettings(ref), ref, a.variant).rows.map((r) => r.label)).not.toContain("Design: Print ready");
  });
});

describe("live-found: \"small\" before one item", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  it("is never asked about as the project's size", () => {
    const t = "Dear Sir,\n\nWe need a new website for our law firm. We also want a small logo refresh for the firm. Budget Rs. 50,000.\n\nRegards,\nVikram";
    const ai = { projectType: "website" as const, tensions: [], items: [{ status: "unclear" as const, decisionKey: "scope", title: "Size of the project", quote: "small", why: "x", question: "When you say “small”, do you mean the design, the number of pages, or the budget?" }] };
    for (const a of [buildAnalysis(typed(t), null, {}, undefined, ref), buildAnalysis(typed(t), ai as never, {}, undefined, ref)])
      expect(a.questions.map((q) => q.text).join("\n")).not.toMatch(/“small”/);
    // "a small website" is still asked about.
    expect(buildAnalysis(typed("Need a small website for my shop."), null, {}, undefined, ref).questions.map((q) => q.text).join("\n")).toMatch(/small/);
  });
});

describe("live-found: café, Figma and gym chat", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { buildPlan, defaultSettings } = await import("./plan");
  const { askIn } = await import("./phrasing");

  it("\"simple but warm\" is not a conflict", () => {
    const ai = { projectType: "website" as const, items: [], tensions: [{ quoteA: "simple", quoteB: "warm", why: "Simple suggests minimalism while warm suggests a cozy feel.", question: "Which do you prefer?" }] };
    expect(buildAnalysis(typed("We want a modern website for our coffee café Brew Lane. Keep it simple but warm. Budget is ₹30,000."), ai as never, {}, undefined, ref).tensions).toEqual([]);
  });

  it("\"around 14 screens\" is not asked back, the plan row is clean, and the question says \"an app\"", () => {
    const t = "Hello! I need only the UI/UX design in Figma for my yoga studio app Prana, around 14 screens. No development. Should look clean and modern and user-friendly. Budget 45k, within 4 weeks.";
    const ai = { projectType: "mobile_app" as const, tensions: [], items: [{ status: "unclear" as const, decisionKey: "scope", title: "Number of screens", quote: "around 14 screens", why: "approximate", question: "How many exact screens are needed?" }] };
    const a = buildAnalysis(typed(t), ai as never, {}, undefined, ref);
    const asked = a.questions.map((q) => q.text).join("\n");
    expect(asked).not.toMatch(/exact screens/);
    expect(asked).not.toMatch(/a app/);
    const rows = buildPlan(buildBrief(a, ref), a.questions, a.projectType, defaultSettings(ref), ref, a.variant).rows.map((r) => r.label);
    expect(rows.filter((l) => /^UI design/.test(l))).toHaveLength(1);
    expect(rows.join("|")).not.toMatch(/UI design: UI\/UX/);
  });

  it("a clear Hinglish sentence the AI marked unclear is asked as the checklist asks it", () => {
    const t = "Hello, mujhe apne gym ke liye website chahiye. membership plans aur class timings dikhane hain. budget 35k, Holi se pehle";
    const ai = { projectType: "website" as const, tensions: [], items: [{ status: "unclear" as const, decisionKey: "scope", title: "Number of pages", quote: "membership plans aur class timings dikhane", why: "x", question: "How many pages do you need?" }] };
    const a = buildAnalysis(typed(t), ai as never, {}, undefined, ref);
    const hi = a.questions.map((q) => askIn(q, "hinglish", a.projectType)).join("\n");
    expect(hi).not.toMatch(/exact matlab kya hai/);
  });
});

describe("live-found: a Hinglish features point", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { askIn } = await import("./phrasing");
  it("asks what to show, never what the sentence means", () => {
    const t = "Hello, mujhe apne gym ke liye website chahiye. membership plans aur class timings dikhane hain. budget 35k, Holi se pehle";
    const ai = { projectType: "website" as const, tensions: [], items: [{ status: "unclear" as const, decisionKey: "features", title: "What to show", quote: "membership plans aur class timings dikhane", why: "x", question: "What details should the membership plans and class timings show?" }] };
    const a = buildAnalysis(typed(t), ai as never, {}, undefined, ref);
    const hi = a.questions.map((q) => askIn(q, "hinglish", a.projectType)).join("\n");
    expect(hi).not.toMatch(/matlab kya hai/);
    expect(hi).toMatch(/kya kya dikhana/);
  });
});
