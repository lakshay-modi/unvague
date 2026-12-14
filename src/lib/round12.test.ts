/** Round 12 fixes. */
import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { splitRequests } from "./engine/requests";
import type { SourceDoc } from "./engine/types";

const ref = new Date(2026, 11, 14);
const typed = (text: string): SourceDoc[] => [{ id: "typed", name: "typed", kind: "text", text }];

describe("no stray quote markers in AI questions", () => {
  it("strips \">\" and similar before and after numbering, in the message and the mail link", async () => {
    const { assemble, cleanAiReply, mailtoLink } = await import("./reply");
    const raw = [">Will you provide the text and photos?", "2. >Do you already have a domain?", "> 3) Who will approve the site?", "» Any colours to use?", "&gt; Which pages do you need?"];
    const ai = cleanAiReply({ subject: "Q", goalLine: "", opening: "Thanks!", nextStep: "Next.", questions: raw, defaults: [">If not, I'll suggest some.", "", "", "", ""] });
    expect(ai.questions).toEqual(["Will you provide the text and photos?", "Do you already have a domain?", "Who will approve the site?", "Any colours to use?", "Which pages do you need?"]);
    expect(ai.defaults?.[0]).toBe("If not, I'll suggest some.");
    const reply = assemble({ style: "email", lang: "english", tone: "friendly", confirmed: [], questions: ai.questions }, ai);
    expect(reply.text).not.toMatch(/^\s*\d+\.\s*>/m);
    expect(decodeURIComponent(mailtoLink(reply))).not.toMatch(/\d+\. >/);
  });
});

describe("one deliverable said two ways", () => {
  it("\"complete redesign of our firm's website\" and \"new website\" give one build phase and one recap line", async () => {
    const { buildPlan, defaultSettings } = await import("./plan");
    const { confirmedLines, recapLines } = await import("./reply");
    const text = "We are Sharma Gupta & Co., Chartered Accountants. We are planning a complete redesign of our firm's website. The new website should have these pages: Home, About the Firm, Insights, Contact Us. Budget Rs 90,000.";
    const ai = { items: [
      { status: "confirmed", decisionKey: "deliverable", title: "Website redesign", quote: "complete redesign of our firm's website", why: "", question: "" },
      { status: "confirmed", decisionKey: "deliverable", title: "New website", quote: "new website", why: "", question: "" },
    ] };
    const a = buildAnalysis(typed(text), ai as never, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    expect(brief.deliverables.filter((d) => d.key === "deliverable")).toHaveLength(1);
    const rows = buildPlan(brief, a.questions, "website", defaultSettings(ref), ref).rows;
    expect(rows.filter((r) => r.label.startsWith("Build:"))).toHaveLength(1);
    expect(recapLines(confirmedLines(brief)).filter((l) => l.startsWith("- What you need"))).toHaveLength(1);
  });
});

describe("no Hinglish question about a bare quote", () => {
  it("hosting asks the hosting question; a bare \"website\" quote is never repeated back", async () => {
    const { askIn } = await import("./phrasing");
    const q = (decisionKey: string, quotes: string[]) => ({ id: "x", kind: "ai", decisionKey, text: "Tell me more?", quotes }) as never;
    expect(askIn(q("platform", ["website"]), "hinglish", "website")).toBe("Domain aur hosting pehle se hai, ya main set up karun?");
    for (const k of ["done", "features", "style"]) expect(askIn(q(k, ["our new website"]), "hinglish", "website")).not.toMatch(/website”|Aapne/);
    expect(askIn(q("features", ["online class booking"]), "hinglish", "website")).toMatch(/online class booking/);
  });
});

describe("pages", () => {
  it("counts 6 pages when one page lists its parts in brackets", async () => {
    const { pagesIn } = await import("./plan");
    const a = buildAnalysis(typed("We need a new website with these pages: Home, About the Firm, Our Partners, Services (Audit, Taxation, GST Advisory), Insights, Contact Us. Budget Rs 90,000."), null, {}, undefined, ref);
    expect(pagesIn(buildBrief(a, ref))).toBe(6);
  });

  it("a studio's pages question suggests classes, plans and trainers, even when the AI wrote it", async () => {
    const { refreshAnalysis } = await import("./engine/analyze");
    const { askIn } = await import("./phrasing");
    const ai = { items: [{ status: "unclear", decisionKey: "scope", title: "Pages", quote: "Website chahiye", why: "", question: "Which pages do you need, for example Home, About, Services, Contact?" }] };
    for (const [text, r] of [["Namaste, mera Pranav Yoga Studio hai. Website chahiye.", ai], ["Need a website for my dance studio Nritya Kala, budget 30000.", null]] as const) {
      const a = buildAnalysis(typed(text), r as never, {}, undefined, ref);
      for (const x of [a, refreshAnalysis(a)]) {
        const q = x.questions.find((q) => q.decisionKey === "scope")!;
        expect(q.text).toMatch(/Classes and timetable, Membership plans, Trainers/);
        expect(askIn(q, "hinglish", "website")).toMatch(/Classes aur timetable, Membership plans, Trainers/);
      }
    }
  });
});

describe("split and upload titles", () => {
  const labels = (docs: SourceDoc[]) => splitRequests(docs, ref).map((p) => p.label);
  const one = (text: string) => [{ id: "typed", name: "t", kind: "text", text }] as SourceDoc[];

  it("names both parts for the business, in English and Hinglish", () => {
    expect(labels(one("Namaste, mera Pranav Yoga Studio hai. Website chahiye, earthy colours mein. Saath mein Instagram reels bhi banwani hain, 10 reels a month. Total budget 40000."))).toEqual(["Website for Pranav Yoga Studio", "Instagram reels for Pranav Yoga Studio"]);
    expect(labels(one("Hi! I run Pranav Yoga Studio in Pune. Need a website with class timetable, earthy colours. Budget 35k. Also want Instagram reels for the studio, energetic and bright look, 12k a month."))).toEqual(["Website for Pranav Yoga Studio", "Instagram reels for Pranav Yoga Studio"]);
  });

  it("never reads \"for about\" as a business", () => {
    expect(labels(one("Hi, need a website for about 2 weeks of work, simple one. Budget 15000."))).toEqual(["Website"]);
    expect(labels([
      { id: "f1", name: "a.txt", kind: "txt", text: "Website needed for about 3 pages, for BrightPath Coaching. Budget 40000." },
      { id: "f2", name: "b.txt", kind: "txt", text: "Need a website for Rahul Photography for about a month launch. Budget 20000." },
    ] as SourceDoc[])).toEqual(["Website for BrightPath Coaching", "Website for Rahul Photography"]);
  });

  it("keeps each look note in its own part, earthy colours with the website", () => {
    const parts = splitRequests(one("Mera Pranav Yoga Studio hai. Website chahiye. Instagram reels bhi chahiye, 10 a month. Website ke colours earthy hone chahiye. Budget 40000."), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Pranav Yoga Studio", "Instagram reels for Pranav Yoga Studio"]);
    expect(parts[0].sources.map((s) => s.text).join(" ")).toMatch(/earthy/);
    expect(parts[1].sources.map((s) => s.text).join(" ")).not.toMatch(/earthy/);
    const files = splitRequests([
      { id: "f1", name: "a.txt", kind: "txt", text: "BrightPath Coaching\nWe need a website for our coaching centre. Clean blue look. Budget 50,000." },
      { id: "f2", name: "b.txt", kind: "txt", text: "Hi this is Rahul from Rahul Photography. I need a portfolio website, dark and moody look, budget 25k." },
    ] as SourceDoc[], ref);
    expect(files[0].sources.map((s) => s.text).join(" ")).not.toMatch(/moody/);
    expect(files[1].sources.map((s) => s.text).join(" ")).not.toMatch(/blue/);
  });
});

describe("each part keeps its own look", () => {
  it("earthy colours stay with the website, bright look with the reels, and the website part is not the whole message", async () => {
    const { askIn } = await import("./phrasing");
    const text = "Namaste, mera Shanti Flow Yoga Studio hai Nashik mein. Website chahiye, earthy colours mein, class timetable ke saath. Saath mein Instagram reels bhi banwani hain, 8 reels a month, bright look. Total budget 45000.";
    const [site, reels] = splitRequests([{ id: "typed", name: "t", kind: "text", text }] as SourceDoc[], ref);
    const s = site.sources.map((x) => x.text).join(" ");
    expect(s).toMatch(/earthy/);
    expect(s).not.toMatch(/reels|bright/);
    expect(reels.sources.map((x) => x.text).join(" ")).not.toMatch(/earthy/);
    expect(askIn({ id: "x", kind: "ai", decisionKey: "deliverable", text: "?", quotes: ["Website chahiye"] } as never, "hinglish", "website")).not.toMatch(/Aapne/);
  });
});
