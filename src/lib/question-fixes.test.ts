/** Questions a client would find odd: a name they already gave, and a start date asked where the finish date is needed. */
import { describe, expect, it } from "vitest";
import { buildAnalysis, type AiResult } from "./engine/analyze";
import type { SourceDoc } from "./engine/types";
import { askIn } from "./phrasing";

const ref = new Date(2026, 11, 14);
const read = (text: string, ai: AiResult | null = null) => buildAnalysis([{ id: "typed", name: "typed", kind: "text", text }] as SourceDoc[], ai, {}, undefined, ref);
const ask = (text: string, key: string, ai: AiResult | null = null) => read(text, ai).questions.filter((q) => q.decisionKey === key);

describe("a logo client who gave the name", () => {
  it.each([
    ["Looking for a logo and menu card design for a South Indian tiffin place called Podi House. ₹9,000 all in.", "Podi House"],
    ["Need a new logo for my bakery Sweet Crumbs by 20 December, budget 8000.", "Sweet Crumbs"],
    ["We are Zest Foods and we need a logo.", "Zest Foods"],
  ])("is asked to confirm it, not to give it again: %s", (text, name) => {
    const q = ask(text, "content");
    expect(q.map((x) => x.text)).toEqual([`Should the logo show “${name}” exactly as written, and is there a tagline to add?`]);
    expect(askIn(q[0], "hinglish", "branding")).toBe(`Logo par “${name}” exactly aise hi likhna hai? Koi tagline bhi add karni hai?`);
  });

  it.each([
    "I need a logo for my bakery, something catchy and fun.",
    "I am from Pune and need a logo for my salon.",
    "Need a logo for Pune, budget 5000.",
    "We need a logo before Diwali for our clinic at Bandra.",
  ])("is still asked for it when there is none: %s", (text) => {
    expect(ask(text, "content").map((x) => x.text)).toEqual(["What name, and tagline if any, should the logo show, exactly as written?"]);
  });
});

describe("an unclear deadline", () => {
  const ai = (question: string, projectType: "website" | "content" = "website") =>
    ({ projectType, items: [{ status: "unclear", decisionKey: "deadline", title: "Flexible timeline", quote: "Timeline is flexible", why: "No date.", question }], tensions: [] }) as unknown as AiResult;
  const text = "We need a website for our furniture shop. Timeline is flexible.";

  it.each(["When would you like to start?", "When should we begin the project?"])("is asked as a finish date, not “%s”", (q) => {
    expect(ask(text, "deadline", ai(q)).map((x) => x.text)).toEqual(["By what date does the site need to be live?"]);
  });
  it.each(["When do you need the site live?", "When can we start, and when must it be ready?"])("keeps a question that asks for it: %s", (q) => {
    expect(ask(text, "deadline", ai(q)).map((x) => x.text)).toEqual([q]);
  });
  it("social posts keep their start date", () => {
    const q = "When should the posts start?";
    expect(ask("We need Instagram posts for our shop. Timeline is flexible.", "deadline", ai(q, "content")).map((x) => x.text)).toEqual([q]);
  });
});
