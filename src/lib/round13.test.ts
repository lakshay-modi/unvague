/** Round 13 live-test fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { splitRequests } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("1. plan duplicates (Mehta & Associates)", () => {
  it("one build phase, Design: 6 pages, Services is not a deliverable", async () => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const text = "Dear Sir,\n\nWe are Mehta & Associates, Chartered Accountants. We would like a complete redesign of our existing website. The new site should have: Home, About the Firm, Our Partners, Services (Audit, Taxation, GST Advisory), Insights, Contact Us. Budget Rs 90,000.\n\nRegards,\nR. Mehta";
    const ai = { items: [
      { status: "confirmed", decisionKey: "deliverable", title: "Complete redesign", quote: "complete redesign of our existing website", why: "", question: "" },
      { status: "confirmed", decisionKey: "deliverable", title: "Site", quote: "new site", why: "", question: "" },
      { status: "confirmed", decisionKey: "deliverable", title: "Services", quote: "Services (Audit, Taxation, GST Advisory)", why: "", question: "" },
    ] };
    for (const r of [null, ai]) {
      const a = buildAnalysis(typed(text), r as never, {}, undefined, ref);
      const brief = buildBrief(a, ref);
      expect(brief.deliverables.map((d) => d.text).join(" ")).not.toMatch(/Services|Contact form/);
      const rows = buildPlan(brief, a.questions, "website", defaultSettings(ref), ref).rows;
      expect(rows.filter((x) => x.label.startsWith("Build:"))).toHaveLength(1);
      expect(rows.map((x) => x.label)).toContain("Design: 6 pages");
    }
  });
});

describe("2. one budget and date for both parts", () => {
  const INPUT = "Mujhe meri yoga studio ke liye website aur Instagram reels chahiye, calm aur natural look, budget 30000 total, 3 hafte mein.";
  it("shows ₹30,000 and the date on every part as shared", () => {
    const parts = splitRequests(typed(INPUT), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for the yoga studio", "Instagram reels for the yoga studio"]);
    for (const p of parts) {
      expect(p.budget).toBe("₹30,000");
      expect(p.deadline).toBeTruthy();
      expect(p.sharedKeys).toEqual(["budget", "deadline"]);
    }
  });
  it("never stitches words that weren't next to each other into one quote", async () => {
    const { findQuote } = await import("./engine/normalize");
    const site = splitRequests(typed(INPUT), ref)[0].sources;
    expect(findQuote(site, "Mujhe meri yoga studio ke liye website calm aur natural look")).toBeNull();
  });
});
