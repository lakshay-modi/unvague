/** Round 6 fixes: no questions about whether the budget is enough, an honest brief, client questions, stable numbers. */
import { describe, expect, it } from "vitest";
import { buildAnalysis, type AiResult } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { countsOf, pointsOf } from "./engine/points";
import { confirmedLines } from "./reply";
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
