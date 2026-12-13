/** Round 7 fixes: split-card budgets keep "about", the plan's content line, and the business name in a label. */
import { describe, expect, it } from "vitest";
import { splitRequests } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const src = (text: string): SourceDoc[] => [{ id: "typed", name: "Typed message", kind: "text", text }];
const ref = new Date(2026, 11, 13);
const MIXED = "Need a website for my gym, budget about Rs.25,000, by 15 Jan. Also, separately, a logo for my bakery Sweet Crumbs, budget around 8000, by 20 Dec.";

describe("split cards", () => {
  it("keep “about” on the budget", () => {
    const parts = splitRequests(src(MIXED), ref);
    expect(parts.map((p) => p.budget)).toEqual(["About ₹25,000", "About ₹8,000"]);
    expect(splitRequests(src("Website for my gym, budget up to Rs.30,000, by 15 Jan. Also, separately, a logo for my bakery, budget 8000."), ref)[0].budget).toBe("Up to ₹30,000");
  });

  it("don't take the business's name as part of its kind", () => {
    expect(splitRequests(src(MIXED), ref).map((p) => p.label)).toEqual(["Website for the gym", "Logo for Sweet Crumbs"]);
  });
});

describe("the plan's content line", () => {
  it("is never the business's name", async () => {
    const { buildAnalysis } = await import("./engine/analyze");
    const { buildBrief } = await import("./engine/brief");
    const text = "Need a website for my bakery Sweet Crumbs by 20 December, budget 20000. We will send the photos.";
    const ai = {
      projectType: "website" as const,
      items: [
        { status: "confirmed" as const, decisionKey: "content", title: "Business name: Sweet Crumbs", quote: "Sweet Crumbs", why: "", question: "" },
        { status: "confirmed" as const, decisionKey: "content", title: "Client sends the photos", quote: "We will send the photos", why: "", question: "" },
      ],
      tensions: [],
    };
    const a = buildAnalysis(src(text), ai, {}, undefined, ref);
    const content = buildBrief(a, ref).fields.find((f) => f.key === "content")!;
    expect(content.value).not.toMatch(/Sweet Crumbs/);
    expect(content.value).toMatch(/photos/i);
    // The name is still kept, as an other detail.
    expect(a.items.find((i) => i.receipt?.quote === "Sweet Crumbs")?.decisionKey).toBe("other");
  });
});
