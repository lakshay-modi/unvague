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
    // Round 11: the opening (thanks) comes first, then the one-line recap of what they want.
    expect(lines[2]).toMatch(/^A few things to pin down first\. You'd like a website for Kabir Weddings/);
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

describe("splitting by client, and sharing what the whole message says", async () => {
  const { splitRequests } = await import("./engine/requests");
  const { stripChatStamps } = await import("./whatsapp");
  const { buildAnalysis } = await import("./engine/analyze");
  const ref = new Date(2026, 11, 14);

  it("files from two clients are two requests, each with its own budget", () => {
    const meera = { id: "a", name: "sattva.pdf", kind: "pdf" as const, text: "Hello, I'm Meera from Sattva Yoga. We need a new website for our yoga studio with class schedules and online booking. Our budget is ₹35,000.\n\nRegards,\nMeera" };
    const neha = { id: "b", name: "chat.png", kind: "image" as const, text: "Hi this is Neha, I have a small florist shop Petal Story. Need a logo, pastel colours. Budget 8000." };
    const parts = splitRequests([meera, neha], ref);
    expect(parts.map((p) => [p.label, p.budget])).toEqual([
      ["Website for Sattva Yoga", "₹35,000"],
      ["Logo for Petal Story", "₹8,000"],
    ]);
  });

  it("a shared total and date go to every part, marked shared; social posts get social checks", () => {
    const chat = stripChatStamps(
      "[12/12, 9:41 PM] Ananya: Sorry for the late reply!\n[12/12, 9:42 PM] Ananya: Need a website for Sattva Yoga, with class booking.\n[12/12, 9:42 PM] Ananya: Also 3 Instagram posts a week for our page.\n[12/12, 9:43 PM] Ananya: 15k total.\n[12/12, 9:44 PM] Ananya: Before Navratri.",
    );
    expect(chat).not.toMatch(/12\/12|Ananya|PM/);
    const parts = splitRequests([{ id: "typed", name: "t", kind: "text", text: chat }], ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Sattva Yoga", "Instagram posts for Sattva Yoga"]);
    for (const p of parts) {
      expect(p.budget).toBe("₹15,000");
      expect(p.deadline).toBeTruthy();
      expect(p.sharedKeys).toEqual(["budget", "deadline"]);
    }
    const social = buildAnalysis(parts[1].sources, null, {}, undefined, ref);
    expect(social.variant).toBe("social");
    const asked = social.questions.map((q) => q.text).join("\n");
    expect(asked).toMatch(/photos and videos/);
    expect(asked).not.toMatch(/logo|pages|file formats/i);
  });

  it("two jobs with budgets of their own share nothing", () => {
    const text = "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Also, separately, my sister runs a small bakery and needs a logo. Budget about ₹8,000.";
    const parts = splitRequests([{ id: "typed", name: "t", kind: "text", text }], ref);
    expect(parts.map((p) => p.budget)).toEqual(["₹25,000", "About ₹8,000"]);
    expect(parts.every((p) => !p.shared)).toBe(true);
  });

  it("a single copied WhatsApp line loses its timestamp and name, so it is never a deadline", () => {
    const text = stripChatStamps("[12/12, 9:41 PM] Kabir: Need a logo for my studio.");
    expect(text).toBe("Need a logo for my studio.");
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text }], null, {}, undefined, ref);
    expect(a.items.some((i) => i.decisionKey === "deadline" && i.status === "confirmed")).toBe(false);
  });

  it("design-only work asks no build or app store questions", () => {
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text: "We need a redesign of our food delivery app. No development, only design. Budget 50,000 by 15 January." }], null, {}, undefined, ref);
    expect(a.variant).toBe("design");
    expect(a.questions.map((q) => q.text).join("\n")).not.toMatch(/app stores?|publish|build/i);
  });
});

describe("dates the client really meant", async () => {
  const { resolveDeadline } = await import("./engine/values");
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const ref = new Date(2026, 11, 14);
  const deadlineOf = (text: string) => {
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text }], null, {}, undefined, ref);
    return { a, field: buildBrief(a, ref).fields.find((f) => f.key === "deadline")! };
  };

  it("“Couples” and a chat time are never deadlines", () => {
    expect(deadlineOf("Couples should be able to see their photos online. Message sent 9:41 PM.").field.status).toBe("tbc");
  });

  it("“before” is the day before; festivals show their date", () => {
    expect(resolveDeadline("before 9 January", ref)?.label).toBe("By Fri, 8 Jan 2027");
    expect(resolveDeadline("before November", ref)?.label).toBe("By Sun, 31 Oct 2027");
    expect(resolveDeadline("before Lohri", ref)?.label).toMatch(/^By Tue, 12 Jan 2027 \(Lohri is 13 Jan 2027\)$/);
    expect(resolveDeadline("by Holi", ref)?.label).toMatch(/Holi is 22 Mar 2027/);
  });

  it("a client correcting their own date uses the latest, marked updated, never a clash", () => {
    const { a, field } = deadlineOf("Need a website for my yoga studio. Before Diwali, actually Navratri. Budget 20000.");
    expect(field.value).toMatch(/^Updated by client: By Wed, 29 Sept? 2027 \(Navratri is 30 Sept? 2027\)$/);
    expect(a.questions.some((q) => /Diwali/.test(q.text))).toBe(false);
  });
});

describe("sensible questions", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const ref = new Date(2026, 11, 14);
  const CA = "Dear Sir, We are Mehta & Associates, a CA firm in Pune. We require a one-page landing page for our GST and audit services. It should be the best in the city. Kindly share your quote.\nRegards,\nR. Mehta";

  it("never questions a clear sentence or a selling word, asks each category once, and at most 7", () => {
    const ai = {
      projectType: "website" as const,
      items: [
        { status: "unclear" as const, decisionKey: "scope", title: "Landing page", quote: "We require a one-page landing page", why: "", question: "" },
        { status: "unclear" as const, decisionKey: "done", title: "Best", quote: "the best", why: "", question: "How will we know it is the best?" },
        { status: "unclear" as const, decisionKey: "other", title: "Content", quote: "GST and audit services", why: "", question: "" },
      ],
      tensions: [],
    };
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text: CA }], ai, {}, undefined, ref);
    const qs = a.questions.map((q) => q.text);
    expect(qs.join("\n")).not.toMatch(/What exactly do you mean by “We require|best/);
    expect(qs.length).toBeLessThanOrEqual(7);
    expect(new Set(a.questions.map((q) => q.point)).size).toBe(a.questions.length);
  });

  it("a very vague request gets 7 questions: the least important one waits, and its point stays open", () => {
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text: "Hello, we want something nice for our business. Please tell." }], null, {}, undefined, ref);
    expect(a.clarity.total - a.clarity.settled).toBe(8);
    expect(a.questions).toHaveLength(7);
    expect(a.questions.some((q) => q.priority === "nice")).toBe(false);
    expect(a.questions.filter((q) => q.priority === "blocker")).toHaveLength(4);
    expect(a.items.some((i) => i.decisionKey === "done" && i.status === "missing")).toBe(true);
  });
});

describe("no false conflicts", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const ref = new Date(2026, 11, 14);
  const read = (text: string, tensions: { quoteA: string; quoteB: string }[], items: { status: "confirmed"; decisionKey: string; title: string; quote: string }[] = []) =>
    buildAnalysis([{ id: "typed", name: "t", kind: "text", text }], { projectType: "website", items: items.map((i) => ({ ...i, why: "", question: "" })), tensions: tensions.map((t) => ({ ...t, why: "", question: "Which matters more?" })) }, {}, undefined, ref);

  it("the old site described is not set against the new one; the business is not set against a feature", () => {
    const a = read("Our current website is outdated and confusing. We want a new one that is modern and user-friendly, with online payment for our small boutique.", [
      { quoteA: "outdated and confusing", quoteB: "modern and user-friendly" },
      { quoteA: "small boutique", quoteB: "online payment" },
    ]);
    expect(a.tensions).toEqual([]);
  });

  it("a date the client corrected keeps only the latest, marked updated", () => {
    const a = read("Need a website for my yoga studio, before 10 January, actually 20 January.", [], [
      { status: "confirmed", decisionKey: "deadline", title: "Deadline: before 10 January", quote: "before 10 January" },
      { status: "confirmed", decisionKey: "deadline", title: "Deadline: 20 January", quote: "20 January" },
    ]);
    const deadlines = a.items.filter((i) => i.decisionKey === "deadline" && i.status === "confirmed");
    expect(deadlines.map((i) => i.title).join(" | ")).toMatch(/updated by client/);
    expect(deadlines.some((i) => i.receipt?.quote === "before 10 January")).toBe(false);
    expect(a.questions.some((q) => q.kind === "conflict")).toBe(false);
  });
});

describe("nothing made up", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildDeep } = await import("./engine/deep");
  const ref = new Date(2026, 11, 14);
  const src = (text: string) => [{ id: "typed", name: "t", kind: "text" as const, text }];

  it("a flower shop or a CA firm's accounts are not features", () => {
    const a = buildAnalysis(src("Hi, I have a small flower shop in Pune. Need a website to show our bouquets."), null, {}, undefined, ref);
    expect(a.items.some((i) => /Online store/.test(i.title))).toBe(false);
    const ca = buildAnalysis(src("We are a CA firm handling GST, audit and accounts. We require a one-page landing page."), null, {}, undefined, ref);
    expect(ca.items.some((i) => /User accounts/.test(i.title))).toBe(false);
  });

  it("“GST” never marks the privacy policy found, from the rules or the AI", () => {
    const text = "We are a CA firm handling GST, audit and accounts. We require a one-page landing page.";
    const a = buildAnalysis(src(text), null, {}, undefined, ref);
    const deep = buildDeep(a, src(text), [{ id: "legal", status: "found", quote: "GST", note: "GST", question: "" }], undefined, 0);
    expect(deep.checks.find((c) => c.id === "legal")?.status).not.toBe("found");
  });
});

describe("fresh Hinglish and email requests", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { titleOf } = await import("./engine/requests");
  const { replyPlan } = await import("./reply");
  const ref = new Date(2026, 11, 14);
  const src = (text: string) => [{ id: "typed", name: "t", kind: "text" as const, text }];
  const ROHIT = "Bhai main Rohit, meri chai ki tapri hai Chai Adda. Ek simple website chahiye jisme menu aur location ho. Budget 12000 hai, 2 hafte mein chahiye. Aap hi colours suggest kar do.";

  it("“you suggest” and a quote request are things the client asked, not questions back", () => {
    const a = buildAnalysis(src(ROHIT), { projectType: "website", items: [{ status: "unclear", decisionKey: "features", title: "Menu", quote: "menu", why: "", question: "" }, { status: "unclear", decisionKey: "style", title: "Colours", quote: "Aap hi colours suggest kar do", why: "", question: "" }], tensions: [] }, {}, undefined, ref);
    expect(a.clientAsks?.map((r) => r.quote)).toEqual(["Aap hi colours suggest kar do."]);
    expect(a.questions.map((q) => q.text).join("\n")).not.toMatch(/mean by|matlab kya hai|“menu”|suggest kar do/);
    const ca = buildAnalysis(src("Dear Sir, We require a one-page landing page. Kindly share your quote.\nRegards,\nR. Mehta"), null, {}, undefined, ref);
    expect(ca.clientAsks?.map((r) => r.quote)).toEqual(["Kindly share your quote."]);
  });

  it("names the tapri, and offers defaults only under checklist questions", () => {
    expect(titleOf(src(ROHIT))).toBe("Website for Chai Adda");
    const a = buildAnalysis(src(ROHIT), null, {}, undefined, ref);
    const plan = replyPlan(a.questions, a.projectType, "hinglish");
    a.questions.forEach((q, i) => {
      if (q.kind !== "missing") expect(plan[i].fallback).toBeUndefined();
    });
  });
});

describe("plans that fit the request", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildBrief } = await import("./engine/brief");
  const { buildPlan, canPlan, defaultSettings } = await import("./plan");
  const ref = new Date(2026, 11, 14);
  const read = (text: string) => buildAnalysis([{ id: "typed", name: "t", kind: "text", text }], null, {}, undefined, ref);

  it("design-only work gets design phases only: no build, no store release", () => {
    const a = read("We need a redesign of our fitness app, only UI/UX design in Figma, no development. Budget 60000, by 15 February.");
    expect(a.variant).toBe("design");
    const plan = buildPlan(buildBrief(a, ref), a.questions, a.projectType, defaultSettings(ref), ref, a.variant);
    const labels = plan.rows.map((r) => r.label).join(" | ");
    expect(labels).toMatch(/Research/);
    expect(labels).toMatch(/Wireframes/);
    expect(labels).toMatch(/Design handoff/);
    expect(labels).not.toMatch(/Build:|Store release|Tech stack/);
    expect(new Set(plan.rows.map((r) => r.label.toLowerCase())).size).toBe(plan.rows.length);
  });

  it("a request with almost nothing clear gets no plan", () => {
    expect(canPlan(read("can u make something nice for my business"))).toBe(false);
    expect(canPlan(read("Website for my bakery Sweet Crumbs with a menu page and online orders. Budget 25000, by 20 January. We will give photos."))).toBe(true);
    // Two jobs with clashing budgets and dates still say enough to plan; the plan flags the clash.
    expect(canPlan(read("Need a website for my gym, budget Rs25,000, due 15 Jan. Also a logo for my bakery, budget 8000, by 20 Dec."))).toBe(true);
  });
});

describe("Go deeper lists only what is new", async () => {
  const { newChecksFor, deepChecksFor } = await import("./engine/deep");
  it("a check the client already answered (colours, timings) is not listed again", () => {
    const sources = [{ id: "typed", name: "t", kind: "text" as const, text: "Website for my gym Iron Den. Morning and evening batches, timings 6 to 10. Colours black and red." }];
    const all = deepChecksFor("website", sources).map((d) => d.id);
    const fresh = newChecksFor({ projectType: "website" }, sources).map((d) => d.id);
    expect(all).toEqual(expect.arrayContaining(["brand-colours", "gym-timings"]));
    expect(fresh).not.toContain("brand-colours");
    expect(fresh).not.toContain("gym-timings");
    expect(fresh.length).toBeGreaterThan(0);
  });
});

describe("Hinglish all the way through", async () => {
  const { askIn } = await import("./phrasing");
  const { DEEP_CHECKS } = await import("./engine/deep");
  it("every Go deeper question has a Hinglish version, with no English sentence left", () => {
    for (const def of DEEP_CHECKS) {
      const en = def.ask({ type: "website", text: "", thing: "site", business: undefined } as never);
      const hi = askIn({ id: `deep_${def.id}`, n: 9, text: en, original: en, priority: "nice", from: "Full brief", decisionKey: "other", point: `deep:${def.id}` }, "hinglish", "website");
      expect(hi, def.id).not.toBe(en);
      expect(hi, def.id).toMatch(/\b(?:kya|hai|hain|chahiye|karenge|karein|kaun|kitni|kitne|kaise|mein|ke|ki|dikhane|par|dekhenge|aur)\b/);
    }
  });
});

describe("never asks what the client said", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { buildDeep } = await import("./engine/deep");
  const ref = new Date(2026, 11, 14);
  const TEXT = "Need a simple website for my salon Glow Studio: Home, Services, Gallery and Contact. Clients should be able to book a slot online. Pastel colours please. Budget 30000.";
  it("no goal question after booking, no reference-site question after pastel, no size question with pages named", () => {
    const sources = [{ id: "typed", name: "t", kind: "text" as const, text: TEXT }];
    const a = buildAnalysis(sources, { projectType: "website", items: [{ status: "unclear", decisionKey: "style", title: "Look", quote: "Pastel colours", why: "", question: "" }, { status: "unclear", decisionKey: "scope", title: "Simple", quote: "simple", why: "", question: "" }], tensions: [] }, {}, undefined, ref);
    const qs = a.questions.map((q) => q.text).join("\n");
    expect(qs).not.toMatch(/websites whose look|“simple”|“Pastel/);
    const deep = buildDeep(a, sources, null, undefined, 0);
    expect(deep.checks.find((c) => c.id === "goal")?.status).toBe("found");
  });
});

describe("reply style", async () => {
  const { templateReply, recapLines, detectStyle, clientNameOf } = await import("./reply");
  const { buildAnalysis } = await import("./engine/analyze");
  const { askIn } = await import("./phrasing");
  const ref = new Date(2026, 11, 14);
  it("no raw Feature labels in the recap", () => {
    const lines = recapLines(["Deliverable: Website for your salon", "Feature: Online booking", "Feature: Pick their stylist", "Budget: ₹30,000"]);
    expect(lines).toEqual(["- What you need: Website for your salon", "- It should include: online booking and pick their stylist", "- Budget: ₹30,000"]);
    const r = templateReply({ style: "email", lang: "english", confirmed: ["Feature: Pick their stylist"], questions: ["Which pages do you need?"] });
    expect(r.text).not.toMatch(/Feature:/);
  });
  it("speaks as I throughout, in English and Hinglish, and picks channel and name from the message", () => {
    const text = "Hi, I'm Kabir. Need a website for my studio, budget 30000.";
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text }], null, {}, undefined, ref);
    for (const lang of ["english", "hinglish"] as const) {
      const qs = a.questions.map((q) => askIn(q, lang, a.projectType)).join("\n");
      expect(qs).not.toMatch(/\bwe\b|\bhum\b|\bhume\b/i);
    }
    expect(clientNameOf([{ text }])).toBe("Kabir");
    expect(detectStyle([{ text: "Dear Sir,\nWe require a website.\nRegards,\nAnita" }])).toBe("email");
    expect(clientNameOf([{ text: "Dear Sir,\nWe require a website.\nRegards,\nAnita Rao" }])).toMatch(/^Anita/);
  });
});

describe("UPI is payment info", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  it("a UPI line is never a feature, and no UPI ID shows in any quote", () => {
    const text = "Need a website for my bakery Sweet Crumbs with a menu. Budget 20000, advance 5000 via UPI sweetcrumbs@okaxis.\nPayment: UPI sweetcrumbs@okaxis";
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text }], { projectType: "website", items: [{ status: "confirmed", decisionKey: "features", title: "UPI payments", quote: "Payment: UPI sweetcrumbs@okaxis", why: "", question: "" }, { status: "confirmed", decisionKey: "budget", title: "Advance", quote: "advance 5000 via UPI sweetcrumbs@okaxis", why: "", question: "" }], tensions: [] }, {}, undefined, new Date(2026, 11, 14));
    expect(a.items.some((i) => i.decisionKey === "features" && /pay|upi/i.test(i.title))).toBe(false);
    expect(a.items.map((i) => i.receipt?.quote ?? "").join("\n")).not.toMatch(/okaxis/);
    expect(a.items.find((i) => i.title === "Advance")?.receipt?.quote).toBe("advance 5000");
  });
});

describe("polish", async () => {
  const { sentenceCase } = await import("./engine/brief");
  const { fixOcrText } = await import("./extract");
  it("sentence case keeps names; OCR's lone | is I", () => {
    expect(sentenceCase("Online Store Feature")).toBe("Online store feature");
    expect(sentenceCase("website for Sweet Crumbs")).toBe("Website for Sweet Crumbs");
    expect(fixOcrText("| need a website. | want it by Diwali.\nPrice | 20000")).toBe("I need a website. I want it by Diwali.\nPrice | 20000");
  });
});

describe("live-found: fresh requests from the hackathon check", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { titleOf } = await import("./engine/requests");
  const { resolveDeadline } = await import("./engine/values");
  const { fitAiReply, checkAiReply } = await import("./reply");
  const ref = new Date(2026, 11, 14);
  const src = (text: string) => [{ id: "typed", name: "t", kind: "text" as const, text }];

  it("“Before Diwali, actually make it before Navratri” uses Navratri, marked updated", () => {
    expect(resolveDeadline("Before Diwali, actually make it before Navratri.", ref)?.label).toMatch(/^Updated by client: .*Navratri/);
  });

  it("a request with no job named is titled by who it is from", () => {
    expect(titleOf(src("Hi! We're a wedding planning studio, Vows & Petals. Couples should be able to see past weddings."))).toMatch(/^Request (?:for|from) Vows & Petals$/);
  });

  it("“Aap hi bata do kitne pages” is the client's ask, never a what-do-you-mean question", () => {
    const text = "Namaste, main Pooja. Meri boutique hai Rang Mahal. Ek website chahiye. Aap hi bata do kitne pages chahiye.";
    const a = buildAnalysis(src(text), { projectType: "website", items: [{ status: "unclear", decisionKey: "scope", title: "Pages", quote: "kitne pages", why: "", question: "" }], tensions: [] }, {}, undefined, ref);
    expect(a.clientAsks?.map((r) => r.quote)).toEqual(["Aap hi bata do kitne pages chahiye."]);
    expect(a.questions.some((q) => /kitne pages/.test(q.text))).toBe(false);
  });

  it("“simple website” and “book a slot” are not a conflict", () => {
    const text = "Need a simple website for my salon. Clients should be able to book a slot online.";
    const a = buildAnalysis(src(text), { projectType: "website", items: [], tensions: [{ quoteA: "simple website", quoteB: "book a slot online", why: "", question: "Minimal or detailed?" }] }, {}, undefined, ref);
    expect(a.tensions).toEqual([]);
  });

  it("an AI draft that slips only on defaults, answers or one English line is fitted, not thrown away", () => {
    const input = { style: "whatsapp" as const, lang: "hinglish" as const, confirmed: [], questions: ["Text aur photos aap denge?", "Kya aapke paas logo hai?"], plan: [{ topic: "Content", blocker: false, fallback: "Agar abhi ready nahi hain, toh main placeholder se shuru karunga." }, { topic: "", blocker: false }], clientAsks: [], goal: "Website for Rang Mahal" };
    const ai = { subject: "", opening: "Thoda aur details chahiye.", nextStep: "Jawab milte hi brief bhej dunga.", goalLine: "Aapko website chahiye.", questions: ["Text aur photos aap denge?", "Do you have a logo?"], defaults: ["Agar abhi ready nahi hain, toh main placeholder se shuru karunga.", "I will design a logo for you."], answers: ["Sure"] };
    expect(checkAiReply(input, ai).length).toBeGreaterThan(0);
    const fitted = fitAiReply(input, ai);
    expect(checkAiReply(input, fitted)).toEqual([]);
    expect(fitted.questions[1]).toBe("Kya aapke paas logo hai?");
    expect(fitted.defaults![1]).toBe("");
  });
});

describe("live-found, second pass", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const { splitRequests } = await import("./engine/requests");
  const { resolveDeadline } = await import("./engine/values");
  const ref = new Date(2026, 11, 14);
  const src = (text: string) => [{ id: "typed", name: "t", kind: "text" as const, text }];

  it("one sentence with a website and Instagram posts splits, both named for the studio, sharing the total and date", () => {
    const parts = splitRequests(src("Hi, Meera here from Sattva Yoga. I need a website for the studio and also Instagram posts, 3 posts a week. Total budget 60k for both. Before Navratri. Calm earthy colours."), ref);
    expect(parts.map((p) => p.label)).toEqual(["Website for Sattva Yoga", "Instagram posts for Sattva Yoga"]);
    for (const p of parts) expect(p.sharedKeys).toEqual(expect.arrayContaining(["budget", "deadline"]));
    expect(parts.every((p) => p.deadline === "29 Sept 2027" || /29 Sep/.test(p.deadline ?? ""))).toBe(true);
  });

  it("“3 posts a week” is never a deadline", () => {
    expect(resolveDeadline("Instagram posts, 3 posts a week.", ref)).toBeNull();
  });

  it("a chat stamp is never a deadline, even unstripped; the AI can't hide “updated by client”", () => {
    const chat = "[12/12/26, 9:41 PM] Ananya Rao: Need a website.\n[12/12/26, 9:44 PM] Ananya Rao: Budget around 35k. Need it before 9 January.";
    const a = buildAnalysis(src(chat), null, {}, undefined, ref);
    expect(a.items.filter((i) => i.decisionKey === "deadline").map((i) => i.receipt?.quote)).toEqual(["before 9 January"]);
    const text = "Website for my flower shop. Before Diwali, actually make it before Navratri.";
    const b = buildAnalysis(src(text), { projectType: "website", items: [{ status: "confirmed", decisionKey: "deadline", title: "Deadline: before Navratri", quote: "before Navratri", why: "", question: "" }], tensions: [] }, {}, undefined, ref);
    expect(b.items.filter((i) => i.decisionKey === "deadline").map((i) => i.title)).toEqual([expect.stringMatching(/updated by client/i)]);
  });
});

describe("Hinglish AI drafts stay Hinglish", async () => {
  const { fitAiReply, checkAiReply } = await import("./reply");
  it("an English opening becomes code's Hinglish one; raha/rahi becomes one form", () => {
    const input = { style: "whatsapp" as const, lang: "hinglish" as const, confirmed: [], questions: ["Text aur photos aap denge?"], plan: [{ topic: "", blocker: false }], clientAsks: [], goal: "Website for Rang Mahal" };
    const ai = { subject: "", opening: "Hey, just to clarify a few things", nextStep: "Jawab milte hi main brief bhej raha/rahi hoon.", goalLine: "", questions: ["Text aur photos aap denge?"], defaults: [""], answers: [] };
    const fitted = fitAiReply(input, ai);
    expect(fitted.opening).toMatch(/dhanyavaad/);
    expect(fitted.nextStep).toBe("Jawab milte hi main brief bhej raha hoon.");
    expect(checkAiReply(input, fitted)).toEqual([]);
  });
});

describe("rule-read dates win", async () => {
  const { buildAnalysis } = await import("./engine/analyze");
  const ref = new Date(2026, 11, 14);
  it("“before 9 January” stays by 8 Jan over the AI's “9 January”; no exact-date question for “Before Navratri”", () => {
    const a = buildAnalysis([{ id: "typed", name: "t", kind: "text", text: "Need a website for my studio. Need it before 9 January." }], { projectType: "website", items: [{ status: "confirmed", decisionKey: "deadline", title: "Deadline: 9 January", quote: "9 January", why: "", question: "" }], tensions: [] }, {}, undefined, ref);
    expect(a.items.filter((i) => i.decisionKey === "deadline").map((i) => i.title)).toEqual(["Deadline: by Fri, 8 Jan 2027"]);
    const b = buildAnalysis([{ id: "typed", name: "t", kind: "text", text: "Instagram posts for my yoga studio, 3 a week. Before Navratri." }], { projectType: "content", items: [{ status: "unclear", decisionKey: "deadline", title: "Timeline", quote: "Before Navratri", why: "", question: "What exact date should the project be completed by?" }], tensions: [] }, {}, undefined, ref);
    expect(b.questions.some((q) => /exact date/i.test(q.text))).toBe(false);
  });
});

describe("Hindi on Auto", () => {
  it("the route re-reads Hindi heard in Latin letters as Hindi, never with a prompt", async () => {
    const { readFileSync } = await import("node:fs");
    const route = readFileSync("src/app/api/transcribe/route.ts", "utf8");
    expect(route).toMatch(/isHinglish\(result\.text\)/);
    expect(route).toMatch(/a\.run\(file, "hi"\)/);
    expect(route).not.toMatch(/form\.append\("prompt"|initial_prompt:/);
  });
});

describe("AI answers plan nothing of their own", async () => {
  const { fitAiReply } = await import("./reply");
  it("an answer listing pages nobody wrote falls back to the template's line", () => {
    const input = { style: "whatsapp" as const, lang: "hinglish" as const, confirmed: [], questions: ["Kaun kaun se pages chahiye?"], plan: [{ topic: "", blocker: true, fallback: "Agar pakka nahi hai, toh main 5 pages plan karunga: Home, About, Services, Gallery aur Contact." }], clientAsks: ["Aap hi bata do kitne pages chahiye."], goal: "Website for Rang Mahal" };
    const base = { subject: "", opening: "Thoda detail chahiye.", nextStep: "Jawab milte hi brief bhej dunga.", goalLine: "", questions: ["Kaun kaun se pages chahiye?"], defaults: [""] };
    expect(fitAiReply(input, { ...base, answers: ["Main 5 pages ka plan rakhta hoon: Home, About, Gallery, WhatsApp Order, Contact."] }).answers).toBeUndefined();
    expect(fitAiReply(input, { ...base, answers: ["Main upar wale 5 pages se shuru karunga, aap badal sakte hain."] }).answers).toHaveLength(1);
  });
});
