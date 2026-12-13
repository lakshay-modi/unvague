/** Round 8 fixes. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_LINES } from "./demo-lines";
import { faithfulRomanisation } from "./romanize";
import { echoesDemo, keepHeard, unclearSpeech, type Transcript } from "./transcript";

const heard = (text: string, logprob = -0.3): Transcript => ({ text, segments: [{ start: 0, end: 4, text, noSpeech: 0.01, logprob }], words: [], duration: 4 });

describe("voice notes never show demo text", () => {
  it("no example or prompt is ever sent with the audio", () => {
    const route = readFileSync("src/app/api/transcribe/route.ts", "utf8");
    expect(route).not.toMatch(/"prompt"|initial_prompt|HINTS/);
    expect(route).not.toMatch(/before Diwali|website for my shop/);
  });

  it("a transcript that repeats any demo or sample line is refused", () => {
    for (const line of DEMO_LINES) {
      expect(keepHeard(heard(line), DEMO_LINES), line).toBeNull();
      // Most of a longer line, cut off, is refused too.
      const words = line.split(" ");
      if (words.length >= 12) expect(echoesDemo(words.slice(0, Math.ceil(words.length * 0.8)).join(" "), DEMO_LINES), line).toBe(true);
    }
    // The echo the retest saw.
    expect(keepHeard(heard("I need a website for my shop, before Diwali."), DEMO_LINES)).toBeNull();
  });

  it("real requests that share a few words with a demo line are kept", () => {
    for (const said of [
      "Mujhe apni bakery ke liye ek logo chahiye, das din mein. Budget aath hazaar rupaye hai.",
      "I need a website for my yoga studio with class booking, budget 30000.",
      "Need a logo for my florist shop by Friday.",
    ])
      expect(keepHeard(heard(said), DEMO_LINES)?.text).toBe(said);
  });

  it("speech the service itself is unsure of is not shown", () => {
    expect(unclearSpeech(heard("Need a website for my shop", -1.4))).toBe(true);
    expect(unclearSpeech(heard("Need a logo for my bakery", -0.4))).toBe(false);
  });

  it("Hinglish in English letters must keep every number and about the same words", () => {
    const hi = "मुझे अपनी बेकरी के लिए एक लोगो चाहिए, 10 दिन में। बजट 8000 रुपये है।";
    expect(faithfulRomanisation(hi, "Mujhe apni bakery ke liye ek logo chahiye, 10 din mein. Budget 8000 rupaye hai.")).toBe(true);
    // A changed number, an invented line or leftover Devanagari is refused.
    expect(faithfulRomanisation(hi, "Mujhe apni bakery ke liye ek logo chahiye, 10 din mein. Budget 15000 rupaye hai.")).toBe(false);
    expect(faithfulRomanisation(hi, "I need a website for my shop, before Diwali.")).toBe(false);
    expect(faithfulRomanisation(hi, "Mujhe apni बेकरी ke liye ek logo chahiye, 10 din mein. Budget 8000 rupaye hai.")).toBe(false);
  });
});

describe("short titles from the job and the business", () => {
  it("names the job and who it's for, from typed, Hinglish and email wording", async () => {
    const { titleOf } = await import("./engine/requests");
    const t = (text: string) => titleOf([{ id: "typed", name: "t", kind: "text", text }]);
    expect(t("Hi, I'm Meera from Sattva Yoga. We need a website for our studio with class booking. Budget 35,000.")).toBe("Website for Sattva Yoga");
    expect(t("Mujhe apni bakery ke liye ek logo chahiye, das din mein. Budget aath hazaar rupaye hai.")).toBe("Logo for the bakery");
    expect(t("Dear Sir, We are Mehta & Associates, a CA firm. We require a one-page landing page.")).toBe("Landing page for Mehta & Associates");
    // Never the whole message.
    expect(t("can u make something nice for my business, something that really works for us and looks good").length).toBeLessThanOrEqual(49);
  });
});

describe("the AI reply is more than the template reworded", async () => {
  const { assemble, changedLines, checkAiReply, clientNameOf, detectStyle, detectTone, replyPlan, templateReply } = await import("./reply");
  const { buildAnalysis } = await import("./engine/analyze");
  const KABIR = "Hi, I'm Kabir. I run Kabir Weddings, a photography studio. Need a website with couple galleries and online booking. Budget 40,000, needed by 20 January. Can you send a quotation?";
  const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text: KABIR }], null, {}, undefined, new Date(2026, 11, 14));
  const plan = replyPlan(a.questions, a.projectType, "english");
  const input = {
    style: "whatsapp" as const,
    lang: "english" as const,
    tone: "friendly" as const,
    confirmed: ["Deliverable: Website", "Budget: ₹40,000"],
    questions: a.questions.map((q) => q.text),
    plan,
    clientAsks: ["Can you send a quotation?"],
    goal: "Website for Kabir Weddings",
    clientBusiness: "Kabir Weddings",
    clientName: "Kabir",
  };
  const ai = {
    subject: "",
    goalLine: "You'd like a website for Kabir Weddings where couples can see galleries and book you online.",
    opening: "A few things to pin down first.",
    questions: a.questions.map((q) => q.text.replace(/\?$/, ", please?")),
    defaults: plan.map((p) => (p.fallback ? p.fallback.replace("If you’re not sure", "Not sure? No problem") : "")),
    answers: ["Yes, I'll send a quotation along with the final brief."],
    nextStep: "Once you reply, I'll share the final brief.",
  };

  it("takes the client's name, channel and tone from how they wrote", () => {
    const doc = (text: string) => [{ text }];
    expect(clientNameOf(doc(KABIR))).toBe("Kabir");
    expect(clientNameOf(doc("Please help with our logo.\n\nRegards,\nNeha Sharma"))).toBe("Neha");
    expect(detectStyle(doc("Dear Sir,\nWe require a landing page.\nRegards,\nCA Mehta"))).toBe("email");
    expect(detectTone(doc("Dear Sir,\nWe require a landing page.\nRegards,\nCA Mehta"))).toBe("formal");
    expect(detectTone(doc("need logo, 8k, 10 days"))).toBe("short");
    expect(detectStyle(doc(KABIR))).toBe("whatsapp");
  });

  it("opens with the name and the goal, puts what blocks the start first, groups the rest, offers defaults and answers the ask", () => {
    expect(checkAiReply(input, ai)).toEqual([]);
    const text = assemble(input, ai).text;
    const lines = text.split("\n");
    expect(lines[0]).toBe("Hi Kabir!");
    expect(lines[2]).toMatch(/^You'd like a website for Kabir Weddings/);
    expect(text).toMatch(/Before I can start, I need th(is|ese) answers?:\n1\./);
    expect(text).toMatch(/You asked: “Can you send a quotation\?”\nYes, I'll send a quotation/);
    expect(text).toMatch(/Not sure\? No problem, I’ll plan for 5 pages/);
    // Most lines differ from the template, and they are marked.
    const marks = changedLines(text, templateReply(input).text);
    expect(marks.filter(Boolean).length).toBeGreaterThan(lines.filter((l) => l.trim()).length / 2);
  });

  it("still refuses a made-up default, price or date", () => {
    expect(checkAiReply(input, { ...ai, defaults: ai.defaults.map(() => "I'll plan for 3 rounds of changes.") })).not.toEqual([]);
    expect(checkAiReply(input, { ...ai, answers: ["The quotation will be ₹35,000."] })).not.toEqual([]);
    expect(checkAiReply(input, { ...ai, goalLine: "You'd like the website live before Diwali." })).not.toEqual([]);
  });

  it("a formal or short tone changes the greeting and layout", () => {
    expect(assemble({ ...input, tone: "formal" }, ai).text.split("\n")[0]).toBe("Dear Kabir,");
    expect(assemble({ ...input, tone: "short" }, ai).text).not.toMatch(/Look and feel:/);
  });
});

describe("business names from \"I run …\"", () => {
  it("names the draft after the business the client runs", async () => {
    const { titleOf } = await import("./engine/requests");
    expect(titleOf([{ id: "typed", name: "t", kind: "text", text: "Hi, I'm Kabir. I run Kabir Weddings, a photography studio. Need a website with couple galleries." }])).toBe("Website for Kabir Weddings");
  });
});
