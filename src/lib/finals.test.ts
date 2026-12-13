import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { notARequest } from "./engine/intent";
import { countsOf, openInOrder, pointsOf } from "./engine/points";
import { formatBudget, resolveDeadline, toISODate } from "./engine/values";
import type { AiResult } from "./engine/analyze";
import { mailtoFits, mailtoLink, MAILTO_MAX, sendable, whatsappLink } from "./reply";
import { upgrade, type Draft } from "./drafts";

const ref = new Date(2026, 11, 12); // Saturday 12 Dec 2026
const HINGLISH =
  "Bhai mujhe apni dukaan ke liye ek website chahiye, simple sa but premium lagna chahiye. Online order wala feature bhi ho. Budget 15000 hai aur 10 din me chahiye.";
const src = { id: "s1", name: "m", kind: "text" as const, text: HINGLISH };

// What the AI returned live for the Hinglish example: "simple" and "premium" both about look and feel.
const AI: AiResult = {
  projectType: "website",
  items: [
    { status: "confirmed", decisionKey: "deliverable", title: "Deliverable is a website", quote: "website", why: "", question: "" },
    { status: "confirmed", decisionKey: "features", title: "Feature: online ordering", quote: "Online order wala feature", why: "", question: "" },
    { status: "confirmed", decisionKey: "budget", title: "Budget amount", quote: "15000", why: "", question: "" },
    { status: "confirmed", decisionKey: "deadline", title: "Deadline of 10 days", quote: "10 din", why: "", question: "" },
    { status: "unclear", decisionKey: "style", title: "Style should be simple", quote: "simple", why: "", question: "What does simple mean to you?" },
    { status: "unclear", decisionKey: "style", title: "Style should be premium", quote: "premium", why: "", question: "Which sites look premium to you?" },
  ],
  tensions: [{ quoteA: "simple", quoteB: "premium", why: "Both at once", question: "Simple and premium can pull apart: which matters more?" }],
};

describe("one source of truth for every count", () => {
  const a = buildAnalysis([src], AI, {}, undefined, ref);
  const points = pointsOf(a);
  const c = countsOf(points);

  it("counts look and feel once, however many quotes it has", () => {
    const style = points.filter((p) => p.decisionKey === "style");
    expect(style).toHaveLength(1);
    expect(style[0].items).toHaveLength(2);
    expect(style[0].status).toBe("unclear");
  });

  it("score, chips, open points and questions all agree", () => {
    expect(c.confirmed + c.unclear + c.missing).toBe(c.total);
    expect(a.clarity).toEqual({ settled: c.settled, total: c.total });
    expect(c).toMatchObject({ total: 9, confirmed: 4, unclear: 1, missing: 4, open: 5 });
    expect(a.questions).toHaveLength(c.open);
  });

  it("folds the conflict into the look-and-feel question instead of adding one", () => {
    const q = a.questions.find((x) => x.decisionKey === "style")!;
    expect(q.text).toMatch(/which matters more/);
    expect(a.questions.filter((x) => /simple/i.test(x.from))).toHaveLength(1);
  });

  it("numbers questions in the same order as the review: unclear, then missing", () => {
    expect(a.questions.map((q) => q.point)).toEqual(openInOrder(points).map((p) => p.key));
    expect(a.questions[0].decisionKey).toBe("style");
  });

  it("files a conflict under look and feel when its quotes are split across points", () => {
    const split: AiResult = {
      ...AI,
      items: AI.items.map((i) => (i.quote === "simple" ? { ...i, decisionKey: "scope" as const, title: "Number of pages" } : i)),
    };
    const pts = pointsOf(buildAnalysis([src], split, {}, undefined, ref));
    expect(pts.find((p) => p.decisionKey === "style")!.tensions).toHaveLength(1);
    expect(pts.find((p) => p.decisionKey === "scope")!.tensions).toHaveLength(0);
  });

  it("keeps the score between 0 and 100", () => {
    expect(c.pct).toBe(44);
    expect(countsOf([]).pct).toBe(0);
  });
});

describe("real values from the client's words", () => {
  it("turns 10 din, weeks and Hindi into dates", () => {
    expect(toISODate(resolveDeadline("10 din me chahiye", ref)!.date)).toBe("2026-12-22");
    expect(toISODate(resolveDeadline("15 दिन में", ref)!.date)).toBe("2026-12-27");
    expect(toISODate(resolveDeadline("2 hafte", ref)!.date)).toBe("2026-12-26");
    expect(resolveDeadline("by 20 December", ref)!.label).toBe("By Sun, 20 Dec 2026");
    expect(resolveDeadline("ASAP", ref)).toBeNull();
  });

  it("writes budgets in rupees, ranges and lakhs included", () => {
    expect(formatBudget("Budget 15000 hai")).toBe("₹15,000");
    expect(formatBudget("15-20k")).toBe("₹15,000–₹20,000");
    expect(formatBudget("2-3 lakh")).toBe("₹2,00,000–₹3,00,000");
    expect(formatBudget("around 40k")).toBe("About ₹40,000");
    expect(formatBudget("$500")).toBe("$500");
    expect(formatBudget("budget flexible hai")).toBeNull();
    expect(formatBudget("2 pages")).toBeNull();
  });

  it("fills the brief with ₹ and the date, keeping the client's words as receipts", () => {
    const a = buildAnalysis([src], AI, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    const budget = brief.fields.find((f) => f.key === "budget")!;
    const deadline = brief.fields.find((f) => f.key === "deadline")!;
    expect(budget.value).toBe("₹15,000");
    expect(budget.receipts[0].quote).toBe("15000");
    expect(deadline.value).toBe("Within 10 days, by Tue, 22 Dec 2026");
    expect(deadline.date).toBe("2026-12-22");
    expect(deadline.receipts[0].quote).toBe("10 din");
  });
});

describe("greetings are not projects", () => {
  it("stops small talk and lets real requests through", () => {
    for (const t of ["hi", "Hii!!", "hello bhai", "namaste ji 🙏", "ok thanks", "test", "नमस्ते", "   "]) expect(notARequest(t)).not.toBeNull();
    for (const t of ["hi, need a logo", "Build a modern website quickly.", HINGLISH, "website chahiye"]) expect(notARequest(t)).toBeNull();
  });
});

describe("WhatsApp and email links", () => {
  const text = "Hi Priya! 🙏\n\nKuch quick sawaal:\n1. “Simple” matlab kya?\n2. Budget ₹15,000 theek hai?\n\nThanks & regards";

  it("wa.me carries Hinglish, emoji, quotes, & and line breaks exactly", () => {
    const url = whatsappLink(text);
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    // No raw spaces or "&" that could cut the text short.
    expect(url).not.toMatch(/\s/);
    expect(url.slice("https://wa.me/?text=".length)).not.toContain("&");
    expect(decodeURIComponent(url.slice("https://wa.me/?text=".length))).toBe(text);
    expect(url).toContain("%0A");
  });

  it("mailto uses CRLF line breaks and an encoded subject and body", () => {
    const url = mailtoLink({ subject: "Questions: café website & budget", text });
    const [, query] = url.split("?");
    const params = Object.fromEntries(query.split("&").map((kv) => kv.split("=").map(decodeURIComponent)));
    expect(params.subject).toBe("Questions: café website & budget");
    expect(params.body).toBe(text.replace(/\n/g, "\r\n"));
    expect(url).toContain("%0D%0A");
  });

  it("never throws on a broken emoji, and never cuts a body too long for a link", () => {
    expect(() => whatsappLink("Hi \uD83D")).not.toThrow();
    expect(sendable("Hi \uD83D there")).toBe("Hi  there");
    const long = Array.from({ length: 80 }, (_, i) => `${i + 1}. Kya aap is point ko confirm kar sakte hain?`).join("\n");
    // Too long: it doesn't fit, and the link for pasting into carries no half body.
    expect(mailtoFits({ subject: "Long", text: long })).toBe(false);
    expect(mailtoLink({ subject: "Long", text: long }, "a@b.in", true)).toBe("mailto:a@b.in?subject=Long");
    // Whatever fits goes in whole, never with a "paste here" note.
    const short = "Hi,\n\n1. Which pages do you need?\n\nBest regards,";
    expect(mailtoFits({ subject: "Q", text: short })).toBe(true);
    expect(decodeURIComponent(mailtoLink({ subject: "Q", text: short }).split("&body=")[1])).toBe(short.split("\n").join("\r\n"));
    expect(MAILTO_MAX).toBeGreaterThan(1000);
  });
});

describe("drafts saved before this version", () => {
  it("get one question per open point, keeping the user's edited wording", () => {
    const a = buildAnalysis([src], AI, {}, undefined, ref);
    // An old draft: a separate conflict question, no point keys, an edited question.
    const oldQuestions = [
      { id: "q1", text: "Simple ya premium, kya zyada zaroori hai?", priority: "blocker" as const, from: a.questions[0].from, decisionKey: "style" as const },
      { id: "q2", text: "What does simple mean to you?", priority: "important" as const, from: "“simple”", decisionKey: "style" as const },
      ...a.questions.slice(1).map((q) => ({ ...q, point: undefined })),
    ];
    const old = { id: "d1", title: "t", createdAt: 0, updatedAt: 0, sources: [src], analysis: { ...a, questions: oldQuestions, clarity: { settled: 4, total: 10 } }, brief: buildBrief(a, ref), questions: oldQuestions } as unknown as Draft;
    const up = upgrade(old);
    expect(up.questions).toHaveLength(a.questions.length);
    expect(up.questions.every((q) => q.point)).toBe(true);
    expect(up.questions[0].text).toBe("Simple ya premium, kya zyada zaroori hai?");
    expect(up.analysis.clarity).toEqual(a.clarity);
    // Already-upgraded drafts are left alone.
    expect(upgrade(up).questions).toBe(up.questions);
  });
});
