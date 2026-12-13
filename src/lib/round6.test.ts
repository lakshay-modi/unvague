/** Round 6 fixes: no questions about whether the budget is enough, an honest brief, client questions, stable numbers. */
import { describe, expect, it } from "vitest";
import { buildAnalysis, labelCase, type AiResult } from "./engine/analyze";
import { clientQuestions } from "./engine/asks";
import { briefToText, buildBrief } from "./engine/brief";
import { countsOf, pointsOf } from "./engine/points";
import { confirmedLines, templateReply } from "./reply";
import { SAMPLE_PROJECTS } from "./samples";
import { nearSame } from "./similar";
import { buildPlan, isHoliday } from "./plan";
import { distinctTitle, upgrade, type Draft } from "./drafts";
import { splitRequests } from "./engine/requests";
import { notARequest } from "./engine/intent";
import type { SourceDoc } from "./engine/types";

const src = (text: string): SourceDoc[] => [{ id: "typed", name: "Typed message", kind: "text", text }];
const ref = new Date(2026, 11, 13);
const GYM = "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.";

describe("the client is never asked whether their budget is enough", () => {
  // What the AI answered on the tester's 33% run.
  const ai: AiResult = {
    projectType: "website",
    items: [
      { status: "confirmed", decisionKey: "deliverable", title: "Website", quote: "website", why: "", question: "" },
      { status: "confirmed", decisionKey: "deadline", title: "By 20 December", quote: "20 December", why: "", question: "" },
      { status: "confirmed", decisionKey: "budget", title: "Rs.25,000", quote: "Rs.25,000", why: "", question: "" },
      {
        status: "unclear",
        decisionKey: "features",
        title: "Rs.25,000 vs membership booking online",
        quote: "membership booking online",
        why: "The budget may not cover an online membership booking system.",
        question: "Is Rs.25,000 sufficient for online membership booking, or can the budget be increased?",
      },
    ],
    tensions: [{ quoteA: "Rs.25,000", quoteB: "membership booking online", why: "Online booking may cost more than the budget allows.", question: "Is Rs.25,000 enough to cover membership booking online?" }],
  };

  it("keeps the feature confirmed and asks nothing about the budget's size", () => {
    const a = buildAnalysis(src(GYM), ai, {}, undefined, ref);
    const features = pointsOf(a, ref).find((p) => p.key === "features")!;
    expect(features.status).toBe("confirmed");
    expect(a.tensions).toHaveLength(0);
    expect(a.questions.map((q) => q.text).join("\n")).not.toMatch(/sufficient|enough|Rs\.?25,000/i);
  });

  it("scores the same with or without the AI's doubt: 4 of 9", () => {
    const clean: AiResult = { ...ai, items: ai.items.map((i) => ({ ...i, status: "confirmed" as const, why: "", question: "" })), tensions: [] };
    const doubting = countsOf(pointsOf(buildAnalysis(src(GYM), ai, {}, undefined, ref), ref));
    const sure = countsOf(pointsOf(buildAnalysis(src(GYM), clean, {}, undefined, ref), ref));
    expect(doubting.pct).toBe(sure.pct);
    expect(doubting.pct).toBe(44);
  });

  it("still asks about a vague budget word", () => {
    const a = buildAnalysis(src("Need a website for my salon, budget should be affordable."), null, {}, undefined, ref);
    expect(pointsOf(a, ref).find((p) => p.key === "budget")!.status).toBe("unclear");
  });
});

describe("the brief holds only what the review shows as confirmed", () => {
  // The clash lands on Features, so the review shows it under Unclear and question 1 asks about it.
  const ai: AiResult = {
    projectType: "website",
    items: [
      { status: "confirmed", decisionKey: "deliverable", title: "Website", quote: "website", why: "", question: "" },
      { status: "confirmed", decisionKey: "features", title: "Membership booking online", quote: "membership booking online", why: "", question: "" },
      { status: "confirmed", decisionKey: "deadline", title: "By 20 December", quote: "20 December", why: "", question: "" },
    ],
    tensions: [{ quoteA: "membership booking online", quoteB: "20 December", why: "A booking system takes a while to build and test.", question: "Should online booking be live by 20 December, or can it follow after launch?" }],
  };
  const a = buildAnalysis(src(GYM), ai, {}, undefined, ref);
  const brief = buildBrief(a, ref);

  it("an unclear feature is not a deliverable and not a settled field", () => {
    expect(pointsOf(a, ref).find((p) => p.key === "features")!.status).toBe("unclear");
    expect(brief.deliverables.map((d) => d.text).join(" ")).not.toMatch(/booking/i);
    expect(brief.fields.find((f) => f.key === "features")!.status).toBe("tbc");
  });

  it("the email never recaps it as settled, while a question asks about it", () => {
    expect(confirmedLines(brief).join("\n")).not.toMatch(/booking/i);
    expect(a.questions[0].text).toMatch(/booking/i);
  });

  it("confirmed points still fill the brief", () => {
    expect(brief.deliverables.map((d) => d.text)).toContain("website");
    expect(brief.fields.find((f) => f.key === "deadline")!.status).toBe("confirmed");
  });
});

describe("words about the business are context", () => {
  const LOGO = "My sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?";

  it("“small bakery” is not a size question, and where the logo is used is asked", () => {
    const a = buildAnalysis(src(LOGO), null, {}, undefined, ref);
    const asked = a.questions.map((q) => q.text).join("\n");
    expect(asked).not.toMatch(/“small”|number of pages/);
    expect(pointsOf(a, ref).find((p) => p.key === "scope")!.status).toBe("missing");
    expect(asked).toMatch(/Where will the brand be used/);
  });

  it("an AI quote of “small bakery” is dropped too", () => {
    const ai: AiResult = {
      projectType: "branding",
      items: [{ status: "unclear", decisionKey: "scope", title: "Size of the project", quote: "small bakery", why: "Small could mean anything.", question: "How small?" }],
      tensions: [],
    };
    const a = buildAnalysis(src(LOGO), ai, {}, undefined, ref);
    expect(a.items.some((i) => i.receipt?.quote.includes("small"))).toBe(false);
  });

  it("a small website is still asked about", () => {
    const a = buildAnalysis(src("Need a small website for my bakery by 20 December."), null, {}, undefined, ref);
    expect(a.questions.map((q) => q.text).join(" ")).toMatch(/“small”/);
  });

  it("every Unclear or Missing check has its own question about it", () => {
    for (const text of [GYM, LOGO, ...SAMPLE_PROJECTS.map((p) => p.text)]) {
      const a = buildAnalysis(src(text), null, {}, undefined, ref);
      const open = pointsOf(a, ref).filter((p) => p.status !== "confirmed");
      expect(a.questions.map((q) => q.point).sort()).toEqual(open.map((p) => p.key).sort());
      for (const q of a.questions) expect(q.text.trim().length).toBeGreaterThan(10);
    }
  });
});

describe("the client's own questions are kept", () => {
  const LOGO = "My sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?";

  it("finds what the client asked, not the request itself", () => {
    expect(clientQuestions(src(LOGO)).map((r) => r.quote)).toEqual(["Can you also suggest colours?"]);
    expect(clientQuestions(src("Can you make a website for my gym? Budget 20k."))).toEqual([]);
    expect(clientQuestions(src("Need an app. How much will hosting cost? Kya aap Hindi version bhi bana sakte ho"))).toHaveLength(2);
  });

  it("lists it in the brief, its copy and both replies", () => {
    const a = buildAnalysis(src(LOGO), null, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    expect(brief.clientAsks!.map((r) => r.quote)).toEqual(["Can you also suggest colours?"]);
    expect(briefToText(brief, src(LOGO))).toContain("“Can you also suggest colours?”");
    for (const style of ["email", "whatsapp"] as const) {
      const r = templateReply({ style, lang: "english", confirmed: confirmedLines(brief), questions: a.questions.map((q) => q.text), clientAsks: ["Can you also suggest colours?"] });
      expect(r.text).toContain("You also asked: “Can you also suggest colours?”");
    }
  });
});

describe("a near-duplicate upload is one request", () => {
  it("one misread character is the same request", () => {
    expect(nearSame(GYM, GYM.replace("membership", "rnembership"))).toBe(true);
    expect(nearSame(GYM, GYM.replace("Budget", "Budgct").replace("online", "onIine"))).toBe(true);
    expect(nearSame(GYM, `${GYM}\n`)).toBe(true);
  });

  it("a changed date or amount, or another request, is not", () => {
    expect(nearSame(GYM, GYM.replace("20 December", "24 December"))).toBe(false);
    expect(nearSame(GYM, GYM.replace("25,000", "35,000"))).toBe(false);
    expect(nearSame(GYM, "Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.")).toBe(false);
    expect(nearSame("", "")).toBe(false);
  });
});

describe("split drafts are named cleanly", () => {
  const BOTH = `${GYM} Also, separately, my sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?`;

  it("the logo is its own request, named for what it is", () => {
    const parts = splitRequests(src(BOTH), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for the gym", "Logo for the bakery"]);
    expect(parts[0].budget).toBe("₹25,000");
    expect(parts[1].budget).toBe("About ₹8,000");
    expect(parts[1].sources[0].text.startsWith("Also, separately")).toBe(true);
  });

  it("one request with a logo beside the site is not split", () => {
    expect(splitRequests(src("Need a website and a logo for my cafe by 20 December, budget 30000."), ref)).toHaveLength(1);
  });

  it("no two drafts share a title", () => {
    const drafts = [{ id: "a", title: "Website for the gym" }, { id: "b", title: "Website for the gym (2)" }];
    expect(distinctTitle("Website for the gym", drafts)).toBe("Website for the gym (3)");
    expect(distinctTitle("Logo for the bakery", drafts)).toBe("Logo for the bakery");
    expect(distinctTitle("Website for the gym", drafts, "a")).toBe("Website for the gym");
  });
});

describe("near-gibberish is not reviewed", () => {
  it("warns when most words can't be read", () => {
    expect(notARequest("hjkl bnmq website wxyz plz asap kthx")).toMatch(/most of it isn’t real words/);
  });

  it("real requests with acronyms, brand names or texting shorthand still go through", () => {
    for (const t of [GYM, "pls mjhe wbsite chhiye jldi", "SEO, PPC, CRO and GMB for my gym", "Need CRM + ERP sync for my shop", "Logo for Sweet Crumbs bakery, 8000", ...SAMPLE_PROJECTS.map((p) => p.text)])
      expect(notARequest(t)).toBeNull();
  });
});

describe("question numbers stay as in the review", () => {
  const a = buildAnalysis(src(GYM), null, {}, undefined, ref);

  it("each question carries its review number", () => {
    expect(a.questions.map((q) => q.n)).toEqual(a.questions.map((_, k) => k + 1));
  });

  it("an older draft with a question removed keeps the others' review numbers", () => {
    const kept = a.questions.filter((_, k) => k !== 1).map((q) => ({ ...q, n: undefined }));
    const old = { id: "d", title: "t", createdAt: 0, updatedAt: 0, sources: src(GYM), analysis: a, brief: buildBrief(a, ref), questions: kept } as unknown as Draft;
    expect(upgrade(old).questions.map((q) => q.n)).toEqual(a.questions.map((_, k) => k + 1).filter((k) => k !== 2));
  });
});

describe("months keep their capital in labels", () => {
  it("“30 december” reads “30 December”, and “may” stays a verb unless it's a date", () => {
    expect(labelCase("Delivery by 30 december")).toBe("Delivery by 30 December");
    expect(labelCase("launch on monday, 4 jan")).toBe("Launch on Monday, 4 Jan");
    expect(labelCase("Delivery may slip")).toBe("Delivery may slip");
    expect(labelCase("Launch in may")).toBe("Launch in May");
  });
});

describe("no work is planned on 25 December", () => {
  it("Christmas and the fixed national holidays are days off", () => {
    expect(isHoliday(new Date(2026, 11, 25))).toBe(true);
    expect(isHoliday(new Date(2027, 0, 26))).toBe(true);
    expect(isHoliday(new Date(2026, 11, 24))).toBe(false);
  });

  it("no phase starts or ends on 25 Dec, and a start on it moves to the next working day", () => {
    const a = buildAnalysis(src(GYM), null, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    for (const start of ["2026-12-14", "2026-12-21", "2026-12-25"]) {
      const plan = buildPlan(brief, a.questions, a.projectType, { start, hoursPerWeek: 30, hours: {} }, ref);
      for (const r of plan.rows) {
        expect(isHoliday(r.start)).toBe(false);
        expect(isHoliday(r.end)).toBe(false);
      }
      if (start === "2026-12-25") expect(plan.rows[0].start.getDate()).toBe(28);
    }
  });
});

describe("a logo client is asked only what's theirs to answer", () => {
  it("no question about concepts, revisions or an existing logo", () => {
    const a = buildAnalysis(src("Need a new logo for my bakery Sweet Crumbs by 20 December, budget 8000."), null, {}, undefined, ref);
    const asked = a.questions.map((q) => q.text).join("\n");
    expect(asked).not.toMatch(/concepts|rounds of changes|existing logo/i);
    expect(asked).toMatch(/Who will give the final approval/);
    expect(asked).toMatch(/What name, and tagline if any, should the logo show/);
  });
});

describe("a choice the client hands over isn't asked back", () => {
  const LOGO = "My sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?";

  it("“Can you also suggest colours?” is listed, not scored or asked back", () => {
    for (const status of ["unclear", "confirmed"] as const) {
      const ai: AiResult = {
        projectType: "branding",
        items: [{ status, decisionKey: "style", title: "Colour preferences", quote: "colours", why: "No colours given.", question: "Do you have any preferred colours in mind?" }],
        tensions: [],
      };
      const a = buildAnalysis(src(LOGO), ai, {}, undefined, ref);
      expect(a.questions.map((q) => q.text).join(" ")).not.toMatch(/preferred colours/);
      expect(pointsOf(a, ref).find((p) => p.key === "style")!.status).toBe("missing");
      expect(a.clientAsks!.map((q) => q.quote)).toEqual(["Can you also suggest colours?"]);
    }
  });

  it("a vague word in a question that asks for the work is still asked about", () => {
    const a = buildAnalysis(src("Need a website for my salon. Can you make it look modern?"), null, {}, undefined, ref);
    expect(a.questions.map((q) => q.text).join(" ")).toMatch(/“modern”/);
  });
});
