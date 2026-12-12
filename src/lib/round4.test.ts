/**
 * Round 4 fixes: exact quotes in split requests, one draft per request, honest labels in the
 * plan and the reply, every quote cited in its question, and no word asked about twice.
 */
import { describe, expect, it } from "vitest";
import { scheduledLabel } from "../components/PlanTab";
import { buildAnalysis, type AiResult } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { notARequest } from "./engine/intent";
import { pointsOf } from "./engine/points";
import { splitRequests } from "./engine/requests";
import type { Question, SourceDoc } from "./engine/types";
import { requestKey, sameRequest, type Draft } from "./drafts";
import { askIn } from "./phrasing";
import { confirmedLines, templateReply } from "./reply";

const ref = new Date(2026, 11, 12);
const doc = (id: string, text: string): SourceDoc => ({ id, name: id, kind: "text", text });

describe("split requests keep the client's characters exactly", () => {
  const text =
    "Need a website for my gym, budget Rs.25,000, due 15 Jan. Mail ravi@gymfit.in for photos. Also a logo for my bakery, budget 2.5k, by 20 Dec.";
  const parts = splitRequests([doc("typed", text)], ref);

  it("doesn't break a sentence inside an email address, Rs.25,000 or 2.5k", () => {
    expect(parts).toHaveLength(2);
    expect(parts[0].excerpt).toContain("ravi@gymfit.in");
    expect(parts[0].excerpt).not.toContain("gymfit. in");
    expect(parts[0].excerpt).toContain("Rs.25,000");
    expect(parts[0].budget).toBe("₹25,000");
  });

  it("each part's text is a run of the original, character for character", () => {
    for (const p of parts) for (const s of p.sources) expect(text).toContain(s.text);
  });
});

describe("one draft per request", () => {
  const draft = (id: string, text: string, updatedAt: number) => ({ id, updatedAt, sources: [doc("typed", text)] }) as unknown as Draft;

  it("finds the saved draft of the same words, ignoring spacing and case", () => {
    const drafts = [draft("new", "Need a logo  for my bakery.", 2), draft("old", "Need a website", 1)];
    expect(sameRequest(drafts, [doc("typed", "need a logo for my bakery.")])?.id).toBe("new");
    expect(sameRequest(drafts, [doc("typed", "Need a logo for my salon.")])).toBeUndefined();
    expect(requestKey([doc("a", "  A  b ")])).toBe("a b");
  });
});

describe("labels that say what things are", () => {
  it("the plan names deliverables and features apart", () => {
    expect(scheduledLabel([{ key: "deliverable" }, { key: "features" }])).toBe("1 confirmed deliverable and 1 feature scheduled");
    expect(scheduledLabel([{ key: "deliverable" }, { key: "deliverable" }])).toBe("2 confirmed deliverables scheduled");
    expect(scheduledLabel([{ key: "features" }])).toBe("1 confirmed feature scheduled");
  });

  it("“Feature: Online order”, not “Feature: Online order feature”", () => {
    const ai: AiResult = {
      projectType: "website",
      tensions: [],
      items: [
        { status: "confirmed", decisionKey: "deliverable", title: "Website", quote: "website", why: "", question: "" },
        { status: "confirmed", decisionKey: "features", title: "Online order feature", quote: "Online order wala feature", why: "", question: "" },
      ],
    };
    const a = buildAnalysis([doc("s", "Bhai mujhe apni dukaan ke liye ek website chahiye. Online order wala feature bhi ho. Budget 15000 hai.")], ai, {}, undefined, ref);
    const lines = confirmedLines(buildBrief(a, ref));
    expect(lines.find((l) => l.startsWith("Feature:"))).toBe("Feature: Online order");
    expect(lines.join("\n")).not.toMatch(/feature\s*$/im);
  });

  it("an email in English or, when picked, all in Hinglish", () => {
    const input = { style: "email" as const, lang: "hinglish" as const, confirmed: ["Kaam: Website"], questions: ["Kaun se pages chahiye?"] };
    const hi = templateReply(input);
    expect(hi.text).toMatch(/^Namaste,/);
    expect(hi.text).toContain("Aapke message se maine yeh note kiya hai:");
    expect(hi.subject).toMatch(/sawaal/);
    expect(templateReply({ ...input, lang: "english" }).text).toMatch(/^Hello,/);
  });
});

describe("questions", () => {
  it("cite every word that feeds them, in the client's order", () => {
    const a = buildAnalysis([doc("s", "Can you design a nice logo for my bakery Sweet Crumbs? Something clean and fresh, I need it by 20 December.")], null, {}, undefined, ref);
    const style = pointsOf(a, ref).find((p) => p.decisionKey === "style")!;
    expect(style.ask).toBe("You said “nice” and “clean and fresh”. Can you share 2–3 logos or brands that show what you mean?");
    expect(style.quotes).toEqual(["nice", "clean and fresh"]);
    // Said in Hinglish too, with both words.
    const q = { id: "q", text: style.ask, kind: style.kind, term: style.term, quotes: style.quotes, decisionKey: "style" } as Question;
    expect(askIn(q, "hinglish", "branding")).toMatch(/^Aapne “nice” aur “clean and fresh” kaha\./);
  });

  const HINGLISH = "Bhai mujhe apni dukaan ke liye ek website chahiye, simple sa but premium lagna chahiye. Online order wala feature bhi ho. Budget 15000 hai aur 10 din me chahiye.";
  const asksAbout = (a: ReturnType<typeof buildAnalysis>, word: RegExp) => pointsOf(a, ref).filter((p) => p.status !== "confirmed" && word.test(p.ask));

  it("ask about “simple” once (rules only)", () => {
    const a = buildAnalysis([doc("s", HINGLISH)], null, {}, undefined, ref);
    expect(asksAbout(a, /simple/i)).toHaveLength(1);
  });

  it("…and when the AI names a simple-vs-premium clash, “simple” folds into the clash's question", () => {
    const ai: AiResult = {
      projectType: "website",
      items: [
        { status: "confirmed", decisionKey: "deliverable", title: "Website", quote: "website", why: "", question: "" },
        { status: "unclear", decisionKey: "style", title: "Premium", quote: "premium", why: "", question: "" },
      ],
      tensions: [{ quoteA: "simple", quoteB: "premium", why: "", question: "Simple or premium: which matters more?" }],
    };
    const a = buildAnalysis([doc("s", HINGLISH)], ai, {}, undefined, ref);
    expect(asksAbout(a, /simple/i)).toHaveLength(1);
  });

  it("the nonsense message says plainly what's wrong", () => {
    const m = notARequest("asdkjh qwe zzz xcvb")!;
    expect(m).toMatch(/doesn’t look like a client’s message/);
    expect(m).not.toMatch(/no words to work with/);
  });
});
