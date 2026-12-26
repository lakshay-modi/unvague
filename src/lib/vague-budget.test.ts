/** Vague money words are an unclear budget, not a missing one. */
import { describe, expect, it } from "vitest";
import { buildAnalysis, type AiResult } from "./engine/analyze";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const read = (text: string, ai: AiResult | null = null) => buildAnalysis([{ id: "typed", name: "typed", kind: "text", text }] as SourceDoc[], ai, {}, undefined, ref);
const budget = (text: string) => read(text).items.filter((i) => i.decisionKey === "budget").map((i) => [i.status, i.receipt?.quote]);

describe("vague budget words", () => {
  it.each([
    ["Need a website for my salon. We can't spend a lot right now.", "can't spend a lot"],
    ["Need a website for my salon. We can’t spend much.", "can’t spend much"],
    ["Need a logo for my shop, I don't want to spend too much.", "don't want to spend too much"],
    ["Need a website for my salon. Looking for the cheapest option.", "cheapest option"],
    ["Need an app for my gym, as cheap as possible.", "as cheap as possible"],
    ["Need a website for my salon. We are on a tight budget.", "tight budget"],
    ["Mere salon ke liye website chahiye, zyada kharcha nahi karna.", "zyada kharcha nahi"],
    ["Mere salon ke liye website chahiye, zyada paise nahi hain.", "zyada paise nahi hain"],
  ])("%s", (text, quote) => {
    expect(budget(text)).toEqual([["unclear", quote]]);
    expect(read(text).questions.filter((q) => q.decisionKey === "budget")).toHaveLength(1);
  });

  it.each([
    "Need a website for my salon. We can't spend a lot of time on calls.",
    "Need a website for my salon. I can't spend much time on this.",
    "Build an app that finds the cheapest flights for students.",
    "Build an app that lets shoppers compare the cheapest options nearby.",
  ])("isn't about the budget: %s", (text) => {
    expect(budget(text)).toEqual([["missing", undefined]]);
  });

  it("a stated amount stays confirmed beside them", () => {
    expect(budget("Need a website for my salon. We are on a tight budget, ₹12,000.")).toEqual([["confirmed", "₹12,000"]]);
    expect(budget("Need a website for my salon. We can't spend a lot, budget is ₹12,000.").map((b) => b[0])).toEqual(["confirmed"]);
  });
});

describe("money words the AI filed under another decision", () => {
  const text = "Need a website for my shop. It has to look rich, but we want the cheapest option.";
  const filed = (quote: string) => read(text, { items: [{ status: "unclear", decisionKey: "style", title: "Look", quote, why: "Vague.", question: "Which matters more, the look or the cost?" }], tensions: [] } as unknown as AiResult);

  it("become the budget when they are the whole quote", () => {
    const a = filed("cheapest option");
    expect(a.items.find((i) => i.decisionKey === "budget")?.status).toBe("unclear");
    expect(a.items.some((i) => i.decisionKey === "style" && i.receipt?.quote === "cheapest option")).toBe(false);
  });
  it("count beside a wider quote, which keeps its own point", () => {
    const a = filed("look rich, but we want the cheapest option");
    expect(a.items.find((i) => i.decisionKey === "budget")?.status).toBe("unclear");
    expect(a.items.find((i) => i.decisionKey === "style")?.status).toBe("unclear");
  });
});
