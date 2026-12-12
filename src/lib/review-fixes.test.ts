/**
 * The fixes from the blunt review of the live site: never invent speech, one request at a time,
 * no gibberish projects, honest overrun maths, merged vague phrases, contact details kept apart,
 * one language per reply, and a plan that only waits on what will be asked.
 */
import { describe, expect, it } from "vitest";
import { buildAnalysis, type AiResult } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { notARequest } from "./engine/intent";
import { pointsOf } from "./engine/points";
import { splitRequests } from "./engine/requests";
import type { Question, SourceDoc } from "./engine/types";
import { buildPlan, workingDaysAfter } from "./plan";
import { askIn, englishCore, isHinglish } from "./phrasing";
import { checkAiReply, confirmedLines, templateReply, waNumber, whatsappLink, mailtoLink } from "./reply";
import { SAMPLE_PROJECTS } from "./samples";
import { keepHeard, type Transcript } from "./transcript";
import { checkSpeech } from "./vad";
import requests from "../../eval/requests.json";
import heldout from "../../eval/heldout.json";

const ref = new Date(2026, 11, 12); // Saturday 12 Dec 2026
const doc = (id: string, text: string): SourceDoc => ({ id, name: id, kind: "text", text });
const RATE = 16000;
const tone = (hz: number, s = 3) => new Float32Array(RATE * s).map((_, i) => 0.4 * Math.sin((2 * Math.PI * hz * i) / RATE));

/** Speech-like sound: syllables at ~4 a second, each a voiced vowel with a moving pitch, with breathy consonants between. */
function speechLike(s = 3): Float32Array {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const out = new Float32Array(RATE * s);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const syl = (t * 4.2) % 1;
    const f0 = 120 + 60 * Math.sin(t * 2.3) + 25 * Math.sin(t * 7.1);
    phase += (2 * Math.PI * f0) / RATE;
    const vowel = syl < 0.6 ? Math.sin((Math.PI * syl) / 0.6) : 0;
    const voiced = (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.3 * Math.sin(3 * phase + 1)) * 0.25 * vowel * (0.6 + 0.4 * Math.sin(t * 1.7));
    const fric = syl > 0.7 && syl < 0.85 ? rand() * 0.12 : 0;
    out[i] = voiced + fric + rand() * 0.002;
  }
  return out;
}

describe("voice notes: never write down words nobody said", () => {
  it("hears speech in speech, and nothing in silence, beeps, hums or hiss", () => {
    expect(checkSpeech(speechLike(), RATE).verdict).toBe("speech");
    expect(checkSpeech(new Float32Array(RATE * 3), RATE).verdict).toBe("silent");
    expect(checkSpeech(tone(1000), RATE).verdict).toBe("tone");
    const beeps = tone(880).map((v, i) => ((i / RATE) % 0.5 < 0.2 ? v : 0));
    expect(checkSpeech(beeps, RATE).verdict).toBe("tone");
    expect(checkSpeech(tone(50).map((v) => v * 0.5), RATE).verdict).toBe("tone");
    let seed = 3;
    const hiss = new Float32Array(RATE * 3).map(() => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.4);
    expect(checkSpeech(hiss, RATE).verdict).toBe("tone");
    expect(checkSpeech(tone(440, 0.3), RATE).verdict).toBe("short");
  });

  const HINT = "Hello, I need a website for my shop. Budget 15000, needed in 10 days, before Diwali.";
  const t = (text: string, seg: Partial<Transcript["segments"][number]> = {}): Transcript => ({
    text,
    segments: [{ start: 0, end: 3, text, ...seg }],
    words: [],
    duration: 3,
  });

  it("refuses a beep transcribed as the hint (“BUDGET 15000”), stock subtitle lines and doubted stretches", () => {
    expect(keepHeard(t("BUDGET 15000"), HINT)).toBeNull();
    expect(keepHeard(t("Thank you."), HINT)).toBeNull();
    expect(keepHeard(t("Need a logo by Friday", { noSpeech: 0.92, logprob: -0.3 }), HINT)).toBeNull();
    expect(keepHeard(t("Need a logo by Friday", { noSpeech: 0.7, logprob: -1.1 }), HINT)).toBeNull();
    expect(keepHeard(t("budget budget budget budget", { compression: 3.1 }), HINT)).toBeNull();
  });

  it("keeps real speech, dropping only the doubted part", () => {
    const real: Transcript = {
      text: "Need a logo for my bakery.\nThank you for watching",
      segments: [
        { start: 0, end: 2, text: "Need a logo for my bakery.", noSpeech: 0.02, logprob: -0.2 },
        { start: 2, end: 4, text: "Thank you for watching", noSpeech: 0.95, logprob: -1.4 },
      ],
      words: [{ word: "Need", start: 0.1 }, { word: "Thank", start: 2.1 }],
      duration: 4,
    };
    const kept = keepHeard(real, HINT)!;
    expect(kept.text).toBe("Need a logo for my bakery.");
    expect(kept.words.map((w) => w.word)).toEqual(["Need"]);
  });
});

describe("gibberish is not a project", () => {
  it("refuses keyboard mashing and filler text like “hi”", () => {
    for (const t of ["asdkjh qwe zzz lorem ipsum", "lorem ipsum dolor sit amet", "qwerty asdf", "xyz", "sdfgh jkl"]) expect(notARequest(t)).not.toBeNull();
  });
  it("lets every real request through, short or long, English, Hinglish or Hindi", () => {
    const good = ["Need a logo for my bakery", "logo pls", "Café website, quickly", "tshirt designs", "Photoshoot", "Can u make smthng for my biz", "जल्दी चाहिए वेबसाइट", ...SAMPLE_PROJECTS.map((p) => p.text), ...[...requests, ...heldout].map((r) => r.text)];
    for (const t of good) expect([t, notARequest(t)]).toEqual([t, null]);
  });
});

describe("separate requests are not merged", () => {
  it("splits a gym website and a bakery logo, in two files or one message", () => {
    const files = splitRequests([doc("gym.txt", "Need a website for my gym. Budget Rs25,000, due 15 Jan."), doc("bakery.txt", "Bakery logo, budget 8000, due 20 Dec.")], ref);
    expect(files.map((p) => [p.label, p.budget, p.deadline])).toEqual([
      ["Website for the gym", "₹25,000", "15 Jan 2027"],
      ["Logo for the bakery", "₹8,000", "20 Dec 2026"],
    ]);
    const one = splitRequests([doc("typed", "Need a website for my gym, budget Rs25,000, due 15 Jan. Also a logo for my bakery, budget 8000, by 20 Dec.")], ref);
    expect(one).toHaveLength(2);
    expect(one[1].sources[0].text).toBe("Also a logo for my bakery, budget 8000, by 20 Dec.");
  });

  it("never splits one request: every sample and eval request stays whole", () => {
    for (const t of [...SAMPLE_PROJECTS.map((p) => p.text), ...[...requests, ...heldout].map((r) => r.text)]) {
      expect([t.slice(0, 50), splitRequests([doc("typed", t)], ref).length]).toEqual([t.slice(0, 50), 1]);
    }
    expect(splitRequests([doc("typed", "Need a website for my cafe, budget 20k by 5 Jan. It should feel like a booking app.")], ref)).toHaveLength(1);
    expect(splitRequests([doc("typed", "Website for my gym please"), doc("shot.png", "Budget 25000, need it by 15 Jan")], ref)).toHaveLength(1);
  });

  it("read together, two budgets and two deadlines are flagged, never one picked; the plan checks the earlier date", () => {
    const sources = [doc("typed", "Need a website for my gym, budget Rs25,000, due 15 Jan. Also a logo for my bakery, budget 8000, by 20 Dec.")];
    const a = buildAnalysis(sources, null, {}, undefined, ref);
    const points = pointsOf(a, ref);
    const budget = points.find((p) => p.decisionKey === "budget")!;
    const deadline = points.find((p) => p.decisionKey === "deadline")!;
    expect(budget.status).toBe("unclear");
    expect(budget.conflict).toEqual(["₹25,000", "₹8,000"]);
    expect(budget.ask).toMatch(/2 different budgets: ₹25,000 and ₹8,000/);
    expect(deadline.status).toBe("unclear");
    const brief = buildBrief(a, ref);
    expect(brief.fields.find((f) => f.key === "budget")).toMatchObject({ status: "tbc", value: "", conflict: ["₹25,000", "₹8,000"] });
    const plan = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-14", hoursPerWeek: 20, hours: {} }, ref);
    expect(plan.deadlines).toHaveLength(2);
    expect(plan.deadline?.getDate()).toBe(20);
    expect(plan.fit?.ok).toBe(false);
  });
});

describe("overrun maths", () => {
  it("due Sun 20 Dec, done Tue 22 Dec is 2 working days late; due Fri, done Mon is 1", () => {
    expect(workingDaysAfter(new Date(2026, 11, 20), new Date(2026, 11, 22))).toBe(2);
    expect(workingDaysAfter(new Date(2026, 11, 18), new Date(2026, 11, 21))).toBe(1);
    expect(workingDaysAfter(new Date(2026, 11, 22), new Date(2026, 11, 22))).toBe(0);
  });
  it("the plan reports the same", () => {
    const a = buildAnalysis([doc("s", "Can you design a nice logo for my bakery Sweet Crumbs? Something clean and fresh, I need it by 20 December.")], null, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    // 29 h at 4 h a day from Mon 14 Dec ends Wed 23 Dec; due Sun 20 Dec → Mon, Tue, Wed: 3 days late.
    const p = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-14", hoursPerWeek: 20, hours: {} }, ref);
    expect(p.fit).toMatchObject({ ok: false, days: workingDaysAfter(p.deadline!, p.end) });
    expect(p.fit!.days).toBe(3);
  });
});

describe("vague words", () => {
  const a = buildAnalysis([doc("s", "Can you design a nice logo for my bakery Sweet Crumbs? Something clean and fresh, I need it by 20 December.")], null, {}, undefined, ref);
  const style = a.items.filter((i) => i.decisionKey === "style" && i.status === "unclear");

  it("“clean and fresh” is one point, and “nice” is flagged", () => {
    expect(style.map((i) => i.receipt!.quote).sort()).toEqual(["clean and fresh", "nice"]);
  });
  it("never flags a joining word on its own", () => {
    for (const i of a.items) if (i.receipt) expect(i.receipt.quote).not.toMatch(/^(?:and|or|but|aur)$/i);
  });
  it("merges an AI split too, and trims joining words off AI quotes", () => {
    const ai: AiResult = {
      projectType: "branding",
      tensions: [],
      items: [
        { status: "unclear", decisionKey: "style", title: "Clean", quote: "clean and", why: "", question: "What does clean mean to you?" },
        { status: "unclear", decisionKey: "style", title: "Fresh", quote: "fresh", why: "", question: "" },
      ],
    };
    const b = buildAnalysis([doc("s", "A logo for my bakery. Something clean and fresh.")], ai, {}, undefined, ref);
    expect(b.items.filter((i) => i.decisionKey === "style" && i.status === "unclear").map((i) => i.receipt!.quote)).toEqual(["clean and fresh"]);
  });
  it("one card when the AI calls a vague phrase confirmed: “clean and fresh look” around “clean and fresh”", () => {
    const ai: AiResult = {
      projectType: "website",
      tensions: [],
      items: [{ status: "confirmed", decisionKey: "style", title: "Clean and fresh look", quote: "clean and fresh look", why: "", question: "" }],
    };
    const b = buildAnalysis([doc("s", "Need a website for my salon, clean and fresh look, nice and modern. Budget 20000 by 10 Jan.")], ai, {}, undefined, ref);
    expect(b.items.filter((i) => i.decisionKey === "style").map((i) => [i.status, i.receipt!.quote])).toEqual([
      ["unclear", "clean and fresh"],
      ["unclear", "nice and modern"],
    ]);
    // The AI quoting one word of the phrase doesn't drop the other.
    const one = buildAnalysis([doc("s", "Need a website for my salon, clean and fresh look, nice and modern. Budget 20000 by 10 Jan.")], { projectType: "website", tensions: [], items: [{ status: "unclear", decisionKey: "style", title: "Desired look", quote: "clean", why: "", question: "What does clean mean?" }] }, {}, undefined, ref);
    expect(one.items.filter((i) => i.decisionKey === "style").map((i) => i.receipt!.quote)).toEqual(["clean and fresh", "nice and modern"]);
    expect(one.questions.find((q) => q.decisionKey === "style")!.text).toMatch(/clean and fresh/);
    // A confirmed phrase that says more than the vague words is kept (and marked unclear).
    const c = buildAnalysis([doc("s", "A logo for my salon, black and gold, premium.")], { projectType: "branding", tensions: [], items: [{ status: "confirmed", decisionKey: "style", title: "Colours", quote: "black and gold, premium", why: "", question: "" }] }, {}, undefined, ref);
    expect(c.items.filter((i) => i.decisionKey === "style").map((i) => i.receipt!.quote)).toContain("black and gold, premium");
  });

  it("asks a logo client for logos, not websites", () => {
    expect(a.questions.find((q) => q.decisionKey === "style")!.text).toMatch(/logos or brands/);
    expect(a.questions.map((q) => q.text).join(" ")).not.toMatch(/websites/i);
    const ai: AiResult = {
      projectType: "branding",
      tensions: [],
      items: [{ status: "unclear", decisionKey: "style", title: "Style", quote: "modern", why: "", question: "Which websites do you like the look of?" }],
    };
    const b = buildAnalysis([doc("s", "A modern logo for my salon.")], ai, {}, undefined, ref);
    expect(b.questions.find((q) => q.decisionKey === "style")!.text).toMatch(/logos or brands/);
  });
});

describe("contact details", () => {
  const text = "Logo for my bakery, budget 8000 by 20 Dec. Call me on 98765 43210 or mail priya@sweetcrumbs.in";
  const ai: AiResult = {
    projectType: "branding",
    tensions: [],
    items: [
      { status: "confirmed", decisionKey: "content", title: "Contact number", quote: "Call me on [PHONE_1]", why: "", question: "" },
      { status: "confirmed", decisionKey: "other", title: "Email", quote: "[EMAIL_1]", why: "", question: "" },
    ],
  };
  const a = buildAnalysis([doc("s", text)], ai, { "[PHONE_1]": "98765 43210", "[EMAIL_1]": "priya@sweetcrumbs.in" }, undefined, ref);

  it("are kept as contact details, never filed as content or asked about", () => {
    expect(a.contacts!.map((c) => [c.kind, c.value])).toEqual([
      ["phone", "98765 43210"],
      ["email", "priya@sweetcrumbs.in"],
    ]);
    expect(a.items.some((i) => /98765|priya@/.test(i.receipt?.quote ?? ""))).toBe(false);
    const brief = buildBrief(a, ref);
    expect(brief.contacts).toHaveLength(2);
    expect(confirmedLines(brief).join(" ")).not.toMatch(/98765|priya@/);
  });

  it("address the reply: WhatsApp to the number, email to the address", () => {
    expect(waNumber("98765 43210")).toBe("919876543210");
    expect(waNumber("+44 7700 900123")).toBe("447700900123");
    expect(waNumber("098765 43210")).toBe("919876543210");
    expect(waNumber("12345")).toBeNull();
    expect(whatsappLink("Hi!\nOk", "98765 43210")).toBe("https://wa.me/919876543210?text=Hi!%0AOk");
    expect(mailtoLink({ subject: "Hi", text: "Hello" }, "priya@sweetcrumbs.in")).toBe("mailto:priya@sweetcrumbs.in?subject=Hi&body=Hello");
  });
});

describe("one language per reply", () => {
  const HINGLISH = "Bhai mujhe apni dukaan ke liye ek website chahiye, simple sa but premium lagna chahiye. Online order wala feature bhi ho. Budget 15000 hai aur 10 din me chahiye.";
  const ai: AiResult = {
    projectType: "website",
    tensions: [{ quoteA: "simple sa", quoteB: "premium", why: "", question: "Simple and premium can pull apart: which matters more?" }],
    items: [
      { status: "confirmed", decisionKey: "deliverable", title: "Website for the shop", quote: "website", why: "", question: "" },
      { status: "confirmed", decisionKey: "features", title: "Online ordering feature", quote: "Online order wala feature", why: "", question: "" },
      { status: "confirmed", decisionKey: "budget", title: "Budget", quote: "Budget 15000", why: "", question: "" },
      { status: "unclear", decisionKey: "style", title: "Premium", quote: "premium", why: "", question: "" },
    ],
  };
  const a = buildAnalysis([doc("s", HINGLISH)], ai, {}, undefined, ref);
  const brief = buildBrief(a, ref);

  it("a Hinglish WhatsApp asks every question in Hinglish", () => {
    const qs = a.questions.map((q) => askIn(q, "hinglish", a.projectType));
    expect(qs.length).toBeGreaterThan(3);
    for (const q of qs) expect([q, isHinglish(q)]).toEqual([q, true]);
  });

  it("an English email recaps in plain English: no “wala”, no client words said back as theirs", () => {
    const lines = confirmedLines(brief);
    expect(lines.join("\n")).not.toMatch(/wala|chahiye|\bmy\b/i);
    // The label already says it is a feature: the word isn't repeated.
    expect(lines).toContain("Feature: Online ordering");
    const qs = a.questions.map((q) => askIn(q, "english", a.projectType));
    for (const q of qs) expect([q, isHinglish(q)]).toEqual([q, false]);
    const mail = templateReply({ style: "email", lang: "english", confirmed: lines, questions: qs });
    expect(mail.text).not.toMatch(/confirmed so far/);
    expect(isHinglish(mail.text)).toBe(false);
  });

  it("rephrases the client's words: “Website for my gym” → “Website for your gym”", () => {
    const g = buildAnalysis([doc("s", "Website for my gym, budget 25000 by 15 Jan.")], null, {}, undefined, ref);
    expect(confirmedLines(buildBrief(g, ref))).toContain("Deliverable: Website for your gym");
  });

  it("an edited question is sent as typed", () => {
    const q: Question = { ...a.questions[0], text: "My own words?" };
    expect(askIn(q, "hinglish", a.projectType)).toBe("My own words?");
  });

  it("English cores of Hinglish quotes", () => {
    expect(englishCore("simple sa")).toBe("simple");
    expect(englishCore("Online order wala feature")).toBe("Online order feature");
    expect(englishCore("jaldi se")).toBe("");
  });
});

describe("the AI draft never invents facts", () => {
  const input = { style: "whatsapp" as const, lang: "english" as const, confirmed: ["Deliverable: Website for your gym", "Budget: ₹25,000"], questions: ["Which pages do you need?", "By what date do you need it?"] };
  const ok = { subject: "", opening: "Thanks for your message about the gym website.", questions: ["Which pages would you like?", "By when do you need it?"], nextStep: "Once you reply, I’ll send the final brief." };

  it("passes a faithful draft", () => {
    expect(checkAiReply(input, ok)).toEqual([]);
  });
  it("rejects “you confirmed”, “as discussed”, invented work and the wrong language", () => {
    expect(checkAiReply(input, { ...ok, opening: "Thanks! You have confirmed the budget." }).join()).toMatch(/invented/);
    expect(checkAiReply(input, { ...ok, opening: "As discussed, here are my questions." }).join()).toMatch(/invented/);
    expect(checkAiReply(input, { ...ok, nextStep: "I’ll also design your logo." }).join()).toMatch(/invented: logo/);
    expect(checkAiReply(input, { ...ok, opening: "Details ke liye thanks!" }).join()).toMatch(/Hinglish in an English reply/);
    expect(checkAiReply({ ...input, lang: "hinglish" }, ok).join()).toMatch(/English question in a Hinglish reply/);
  });
});

describe("the plan waits only on what will be asked", () => {
  it("drops a topic from Waiting on the client when its question is removed", () => {
    const a = buildAnalysis([doc("s", "Need a logo for my bakery by 20 December.")], null, {}, undefined, ref);
    const brief = buildBrief(a, ref);
    const settings = { start: "2026-12-14", hoursPerWeek: 20, hours: {} };
    const before = buildPlan(brief, a.questions, a.projectType, settings, ref);
    expect(before.blocked.map((b) => b.label)).toContain("Budget");
    const after = buildPlan(brief, a.questions.filter((q) => q.decisionKey !== "budget"), a.projectType, settings, ref);
    expect(after.blocked.map((b) => b.label)).not.toContain("Budget");
    expect(after.blocked.map((b) => b.question)).toEqual(after.blocked.map((_, i) => after.blocked[i].question).sort((x, y) => x! - y!));
  });
});
