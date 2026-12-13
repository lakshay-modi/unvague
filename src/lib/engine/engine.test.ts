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

  it("“simple” (the size) and “booking” (a feature) are not a clash", () => {
    expect(a.tensions.some((t) => /simple/i.test(t.a.quote + t.b.quote) && /book/i.test(t.a.quote + t.b.quote))).toBe(false);
  });

  it("asks one question per open point: unclear first, then missing, blockers first in each", () => {
    const open = a.items.filter((i) => i.status !== "confirmed");
    expect(a.questions.length).toBeLessThanOrEqual(open.length);
    expect(a.questions.length).toBe(a.clarity.total - a.clarity.settled);
    const rank = { blocker: 0, important: 1, nice: 2 };
    const missingFrom = a.questions.findIndex((q) => q.from === "Not mentioned");
    const groups = [a.questions.slice(0, missingFrom), a.questions.slice(missingFrom)];
    for (const g of groups) for (let k = 1; k < g.length; k++) expect(rank[g[k].priority]).toBeGreaterThanOrEqual(rank[g[k - 1].priority]);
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

describe("language rules (English and Hinglish)", () => {
  const run = (text: string) => buildAnalysis([{ id: "s1", name: "m", kind: "text", text }], null, {}, undefined, new Date("2026-12-05T10:00:00+05:30"));
  const status = (a: ReturnType<typeof run>, key: string) => {
    const items = a.items.filter((i) => i.decisionKey === key);
    return items.some((i) => i.status === "unclear") ? "unclear" : items.some((i) => i.status === "confirmed") ? "confirmed" : "missing";
  };
  const quote = (a: ReturnType<typeof run>, key: string) => a.items.find((i) => i.decisionKey === key && i.receipt)?.receipt?.quote;

  it("stops the deliverable before a deadline or a vague time word", () => {
    expect(quote(run("Need a logo for my bakery by 20 December."), "deliverable")).toBe("a logo for my bakery");
    expect(quote(run("Need an app for my gym ASAP."), "deliverable")).toBe("an app for my gym");
  });

  it("reads Hinglish budgets, deadlines and content owners", () => {
    const a = run("Bhai website chahiye. Budget 15000 hai aur 10 din me chahiye. Photos hum bhejenge.");
    expect(status(a, "budget")).toBe("confirmed");
    expect(status(a, "deadline")).toBe("confirmed");
    expect(status(a, "content")).toBe("confirmed");
  });

  it("flags 'jaldi' and a flexible budget as unclear", () => {
    const a = run("Website chahiye jaldi. Budget flexible hai.");
    expect(status(a, "deadline")).toBe("unclear");
    expect(status(a, "budget")).toBe("unclear");
  });

  it("treats a concrete reference as settling the look", () => {
    expect(status(run("Make a clean app like Nike Training Club."), "style")).toBe("confirmed");
  });

  it("every receipt is an exact span of the request", () => {
    const text = "Hi! We need a modern website for our café, quickly. Budget ₹25,000 – ₹30,000. Deadline 15 January.";
    for (const i of run(text).items) if (i.receipt) expect(text.slice(i.receipt.start, i.receipt.end)).toBe(i.receipt.quote);
  });
});

describe("copied brief", () => {
  it("puts the question to ask under every field still to be confirmed", async () => {
    const { briefToText } = await import("./brief");
    const { decisionsFor } = await import("./checklists");
    const src: SourceDoc = { id: "s1", name: "m", kind: "text", text: "Can you design a nice logo for my bakery? Something clean." };
    const a = buildAnalysis([src], null);
    const asks = Object.fromEntries(decisionsFor(a.projectType).map((d) => [d.key, d.question]));
    const text = briefToText(buildBrief(a), [src], true, asks);
    const lines = text.split("\n");
    for (const [i, line] of lines.entries()) {
      if (line.endsWith("To be confirmed")) expect(lines[i + 1]).toMatch(/^ {3}Ask: .+\?$/);
    }
    expect(text).not.toContain("– m"); // single source: no source label noise
  });
});

describe("brief built with AI points", () => {
  it("uses the client's words, not the AI's summary titles", () => {
    const src: SourceDoc = { id: "s1", name: "m", kind: "text", text: "Need an Android app for my gym. Budget Rs 50,000. Make it look premium, ASAP please." };
    const ai: AiResult = {
      projectType: "mobile_app",
      tensions: [],
      items: [
        { status: "confirmed", decisionKey: "deliverable", title: "App platform", quote: "Android app", why: "", question: "" },
        { status: "confirmed", decisionKey: "budget", title: "Budget amount", quote: "Rs 50,000", why: "", question: "" },
      ],
    };
    const brief = buildBrief(buildAnalysis([src], ai));
    // The value is in ₹; the receipt keeps the client's exact words.
    expect(brief.fields.find((f) => f.key === "budget")?.value).toBe("₹50,000");
    expect(brief.fields.find((f) => f.key === "budget")?.receipts[0].quote).toBe("Rs 50,000");
    expect(brief.deliverables.map((d) => d.text)).toContain("Android app");
    expect(JSON.stringify(brief)).not.toMatch(/Budget amount|App platform/);
  });
});
