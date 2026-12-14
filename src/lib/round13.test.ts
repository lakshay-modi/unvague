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

describe("3. print jobs (Sugar Bloom a5 brochure)", () => {
  const INPUT = "Hi, need an a5 brochure for Sugar Bloom bakery. Budget 6000, need it by 10 January.";
  it("confirms only the size, and asks paper, sides and copies as missing", () => {
    const a = buildAnalysis(typed(INPUT), null, {}, undefined, ref);
    expect(a.items.filter((i) => i.decisionKey === "scope" && i.status === "confirmed").map((i) => i.title)).toEqual(["Size: A5"]);
    const asked = a.questions.map((q) => q.text).join("\n");
    expect(asked).toMatch(/paper/i);
    expect(asked).toMatch(/single or double sided/i);
    expect(asked).toMatch(/how many copies/i);
  });
  it("Go deeper asks brochure questions, never logo ones", async () => {
    const { buildDeep } = await import("./engine/deep");
    const sources = typed(INPUT);
    const deep = buildDeep(buildAnalysis(sources, null, {}, undefined, ref), sources, null).checks.map((c) => JSON.stringify(c)).join("\n");
    expect(deep).toMatch(/brochure/);
    expect(deep).not.toMatch(/logo/i);
  });
});

describe("4. Hinglish template (dukaan)", () => {
  it("asks about \"simple\" once, and never \"Aapne X kaha. Is baare mein thoda aur detail…\"", async () => {
    const { askAll, askIn } = await import("./phrasing");
    const qs = [
      { id: "1", kind: "vague", term: "Size of the project", decisionKey: "scope", text: "?", quotes: ["simple sa"] },
      { id: "2", kind: "ai", decisionKey: "style", text: "?", quotes: ["simple sa but premium lagna chahiye"] },
      { id: "3", kind: "missing", decisionKey: "content", text: "Will you provide the text and photos, or should I arrange them?" },
    ];
    // Two questions whose own text asks about the same phrase: only the first is sent.
    const twice = [qs[0], { ...qs[0], id: "1b" }, qs[2]];
    const out = askAll(twice as never, "hinglish", "website").map((x) => x.text);
    expect(out.filter((t) => /simple/.test(t))).toHaveLength(1);
    expect(out).toHaveLength(2);
    expect(askIn(qs[1] as never, "hinglish", "website")).not.toMatch(/Is baare mein thoda aur detail/);
    expect(askIn({ id: "4", kind: "ai", decisionKey: "other", text: "?", quotes: ["dukaan type"] } as never, "hinglish", "website")).not.toMatch(/Aapne .* kaha\. Is baare mein/);
  });
});

describe("5. WhatsApp chat export (Crumbs & Co)", () => {
  const CHAT = [
    "[12/12/26, 10:02:11 AM] Meher: Hi! I run Crumbs & Co, a small bakery in Pune.",
    "[12/12/26, 10:02:40 AM] Meher: Need a new logo and a menu card for the shop.",
    "[12/12/26, 10:05:03 AM] Lakshay: Sure, what style are you thinking? Also do you want Instagram posts or a website too?",
    "[12/12/26, 10:07:19 AM] Meher: Warm and cosy, pastel colours. Menu card A4, double sided, 200 copies.",
    "[12/12/26, 10:08:02 AM] Lakshay: Got it. What's your budget and when do you need it?",
    "[12/12/26, 10:09:45 AM] Meher: Budget 12000 for both, need it before 5 January.",
  ].join("\n");
  it("keeps only the client's lines, and titles and types it from the logo and menu card", async () => {
    const { stripChatStamps, chatSender } = await import("./whatsapp");
    const { titleOf } = await import("./engine/requests");
    const text = stripChatStamps(CHAT);
    expect(text).not.toMatch(/what style|Instagram|website|budget and when/i);
    expect(chatSender(CHAT)).toBe("Meher");
    const sources = typed(text);
    expect(titleOf(sources)).toBe("Logo and menu card for Crumbs & Co");
    expect(buildAnalysis(sources, null, {}, undefined, ref).projectType).toBe("branding");
  });
});

describe("final 1. the message sends every question on screen (dukaan)", () => {
  it("keeps the \"simple sa but premium\" look question even though the pages question quotes \"simple\"", async () => {
    const { askAll } = await import("./phrasing");
    const onScreen = [
      { id: "1", kind: "ai", decisionKey: "scope", text: "Which pages do you need?", quotes: ["simple sa"] },
      { id: "2", kind: "ai", decisionKey: "style", text: "Can you share 2–3 websites you like?", quotes: ["simple sa but premium lagna chahiye"] },
      { id: "3", kind: "missing", decisionKey: "content", text: "Will you provide the text and photos, or should I arrange them?" },
    ];
    for (const lang of ["hinglish", "english"] as const) {
      const sent = askAll(onScreen as never, lang, "website");
      expect(sent).toHaveLength(onScreen.length);
      expect(sent.map((x) => x.text).join("\n")).toMatch(/2–3 websites/);
      if (lang === "hinglish") expect(sent.map((x) => x.text).join("\n")).toMatch(/simple sa but premium/);
    }
  });
});

describe("final 5. polish", () => {
  it("a branding request never confirms \"Feature: Menu\"", () => {
    const a = buildAnalysis(typed("Need a logo and a menu card for Chai Corner, our cafe. Budget 8000."), null, {}, undefined, ref);
    expect(a.items.some((i) => i.title === "Feature: Menu")).toBe(false);
  });
  it("a consultation booking is one feature and the plan says \"Build: Consultation booking\"", async () => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const a = buildAnalysis(typed("Need a website for my clinic with consultation booking. Budget 50000."), null, {}, undefined, ref);
    expect(a.items.filter((i) => i.decisionKey === "features").map((i) => i.title)).toEqual(["Feature: Consultation booking"]);
    const rows = buildPlan(buildBrief(a, ref), a.questions, "website", defaultSettings(ref), ref).rows.map((r) => r.label);
    expect(rows).toContain("Build: Consultation booking");
    expect(rows).not.toContain("Build: Booking");
  });
});

describe("final 5. split part label", () => {
  it("a split part says \"this part of your message\", a whole message \"original · unedited\"", async () => {
    const { sourceTag } = await import("./source-tag");
    const parts = splitRequests(typed("Mujhe meri yoga studio ke liye website aur Instagram reels chahiye, calm aur natural look, budget 30000 total, 3 hafte mein."), ref);
    expect(parts.map((p) => sourceTag(p.sources[0]))).toEqual(["this part of your message", "this part of your message"]);
    expect(sourceTag(typed("Need a logo for my bakery.")[0])).toBe("original · unedited");
  });
});
