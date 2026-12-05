import { describe, expect, it } from "vitest";
import { buildAnalysis, type AiResult } from "./analyze";
import { buildBrief } from "./brief";
import { maskText, unmaskText } from "./mask";
import { findQuote } from "./normalize";
import type { SourceDoc } from "./types";

const cafe: SourceDoc = {
  id: "s1",
  name: "Typed request",
  kind: "text",
  text: "Hi! We need a modern website for our café, quickly. Should have a menu and online booking. Keep it simple.",
};

describe("quote checker", () => {
  it("finds exact quotes and returns original offsets", () => {
    const r = findQuote([cafe], "website for our café");
    expect(r).not.toBeNull();
    expect(cafe.text.slice(r!.start, r!.end)).toBe("website for our café");
  });

  it("ignores case, curly quotes and extra spaces", () => {
    expect(findQuote([cafe], "“Online   Booking”")).not.toBeNull();
  });

  it("rejects quotes that are not in the request", () => {
    expect(findQuote([cafe], "five pages and a blog")).toBeNull();
  });

  it("accepts ellipsis quotes only when parts appear in order", () => {
    expect(findQuote([cafe], "We need a … website")).not.toBeNull();
    expect(findQuote([cafe], "simple … We need")).toBeNull();
  });

  it("reports the page for PDF sources", () => {
    const pdf: SourceDoc = { id: "p", name: "brief.pdf", kind: "pdf", text: "Page one text. Deadline is 20 January.", pages: [{ page: 1, start: 0, end: 15 }, { page: 2, start: 15, end: 38 }] };
    expect(findQuote([pdf], "Deadline is 20 January")?.page).toBe(2);
  });
});

describe("masking", () => {
  it("masks emails, phones and UPI IDs and restores them", () => {
    const input = "Mail rohit@example.com or call +91 98765 43210, pay rohit@okaxis";
    const m = maskText(input);
    expect(m.text).not.toContain("rohit@example.com");
    expect(m.text).not.toContain("98765");
    expect(m.text).not.toContain("okaxis");
    expect(unmaskText(m.text, m.map)).toBe(input);
  });

  it("leaves short numbers and prices alone", () => {
    expect(maskText("5 pages for Rs 20000").text).toBe("5 pages for Rs 20000");
  });
});

describe("analysis without AI", () => {
  const a = buildAnalysis([cafe], null);

  it("detects a website and confirms stated features with receipts", () => {
    expect(a.projectType).toBe("website");
    const confirmed = a.items.filter((i) => i.status === "confirmed");
    expect(confirmed.some((i) => i.title.includes("Booking"))).toBe(true);
    expect(confirmed.some((i) => i.title.includes("Menu"))).toBe(true);
    for (const i of confirmed) expect(i.receipt).toBeDefined();
  });

  it("flags vague words as unclear", () => {
    const unclear = a.items.filter((i) => i.status === "unclear").map((i) => i.receipt?.quote.toLowerCase());
    expect(unclear).toEqual(expect.arrayContaining(["modern", "quickly", "simple"]));
  });

  it("lists missing decisions without receipts", () => {
    const missing = a.items.filter((i) => i.status === "missing");
    expect(missing.map((m) => m.decisionKey)).toEqual(expect.arrayContaining(["budget", "content"]));
    for (const m of missing) expect(m.receipt).toBeUndefined();
  });

  it("spots the simple vs booking tension", () => {
    expect(a.tensions.length).toBeGreaterThan(0);
  });

  it("puts blockers first in questions and caps them at 7", () => {
    expect(a.questions.length).toBeLessThanOrEqual(7);
    expect(a.questions[0].priority).toBe("blocker");
  });

  it("builds the brief only from confirmed points", () => {
    const brief = buildBrief(a);
    expect(brief.fields.find((f) => f.key === "deadline")?.status).toBe("tbc");
    expect(brief.fields.find((f) => f.key === "budget")?.value).toBe("");
    expect(brief.deliverables.length).toBeGreaterThan(0);
  });
});

describe("analysis with AI", () => {
  it("drops AI points whose quotes are not in the request", () => {
    const ai: AiResult = {
      projectType: "website",
      tensions: [],
      items: [
        { status: "confirmed", decisionKey: "scope", title: "5 pages", quote: "five pages with a blog", why: "", question: "" },
        { status: "confirmed", decisionKey: "features", title: "Menu", quote: "a menu", why: "", question: "" },
      ],
    };
    const a = buildAnalysis([cafe], ai);
    expect(a.droppedQuotes).toBe(1);
    expect(a.items.some((i) => i.title === "5 pages")).toBe(false);
    expect(a.items.some((i) => i.origin === "ai" && i.title === "Menu")).toBe(true);
  });

  it("restores masked details in quotes before checking them", () => {
    const src: SourceDoc = { id: "x", name: "chat", kind: "text", text: "Call me on 9876543210 for the app." };
    const m = maskText(src.text);
    const ai: AiResult = {
      projectType: "mobile_app",
      tensions: [],
      items: [{ status: "confirmed", decisionKey: "other", title: "Contact", quote: m.text.slice(0, 20), why: "", question: "" }],
    };
    const a = buildAnalysis([src], ai, m.map);
    expect(a.droppedQuotes).toBe(0);
  });
});

describe("unicode", () => {
  it("keeps accented words whole in receipts", () => {
    const a = buildAnalysis([cafe], null);
    const d = a.items.find((i) => i.decisionKey === "deliverable");
    expect(d?.receipt?.quote).toBe("website for our café");
  });
});
