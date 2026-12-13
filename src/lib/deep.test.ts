/** Quick check / Full brief: which extra checks fit, how each is marked, and that Go deeper reuses the Quick check. */
import { describe, expect, it } from "vitest";
import { withDeepQuestions } from "../components/FullBrief";
import { buildAnalysis, type AiResult } from "./engine/analyze";
import { buildDeep, deeperContext, deepChecksFor, type AiDeepCheck } from "./engine/deep";
import type { SourceDoc } from "./engine/types";
import { templateReply } from "./reply";

const src = (text: string): SourceDoc[] => [{ id: "typed", name: "Typed message", kind: "text", text }];
const ref = new Date(2026, 11, 13);
const GYM = "Hi, I need a website for my gym by 20 December. Budget Rs.25,000. Need membership booking online.";
const LOGO = "My sister runs a small bakery and needs a logo. Budget about ₹8,000. Can you also suggest colours?";
const ids = (type: Parameters<typeof deepChecksFor>[0], text: string) => deepChecksFor(type, src(text)).map((d) => d.id);

describe("only the extra checks that fit the request", () => {
  it("a logo is never asked about hosting, pages, integrations, upkeep or legal pages", () => {
    const logo = ids("branding", LOGO);
    expect(logo).toEqual(["goal", "audience", "brand-colours", "brand-fonts"]);
  });

  it("a gym site gets class timings and membership plans", () => {
    const gym = ids("website", GYM);
    expect(gym).toEqual(expect.arrayContaining(["goal", "audience", "devices", "features-list", "logo", "brand-colours", "brand-fonts", "languages", "integrations", "maintenance", "legal", "gym-timings", "gym-plans"]));
    expect(gym).not.toContain("food-menu");
  });

  it("a bakery site gets its menu and orders, not gym checks", () => {
    const bakery = ids("website", "Need a website for my bakery Sweet Crumbs by 20 December, budget 20000.");
    expect(bakery).toEqual(expect.arrayContaining(["food-menu", "food-orders"]));
    expect(bakery.some((i) => i.startsWith("gym-"))).toBe(false);
  });

  it("pages, domain and hosting, and approvals are never extra checks: the Quick check has them", () => {
    for (const type of ["website", "mobile_app", "branding", "content", "other"] as const)
      expect(ids(type, GYM).filter((i) => /pages|domain|hosting|approv/.test(i))).toEqual([]);
  });
});

describe("each check is found, assumed or asked", () => {
  const a = buildAnalysis(src(GYM), null, {}, undefined, ref);
  const deep = buildDeep(a, src(GYM), null, "AI unavailable.", 0);
  const by = (id: string) => deep.checks.find((c) => c.id === id)!;

  it("found carries the client's own words", () => {
    const logo = buildDeep(buildAnalysis(src(LOGO), null, {}, undefined, ref), src(LOGO), null, undefined, 0);
    const colours = logo.checks.find((c) => c.id === "brand-colours")!;
    expect(colours.status).toBe("found");
    // Asked inside the client's question, so the whole question is shown.
    expect(colours.receipt!.quote).toBe("Can you also suggest colours?");
    // Fonts were never mentioned: they're asked about, not swept in with the colours.
    const fonts = logo.checks.find((c) => c.id === "brand-fonts")!;
    expect(fonts.status).toBe("ask");
    expect(fonts.question).toMatch(/lettering style/);
  });

  it("a safe default is assumed and said; the rest is asked", () => {
    expect(by("languages")).toMatchObject({ status: "assumed", note: "English only." });
    expect(by("devices").status).toBe("assumed");
    expect(by("audience").status).toBe("ask");
    expect(by("gym-timings").status).toBe("ask");
    expect(by("gym-timings").question).toMatch(/class timings/);
    // Booking is named, so the legal check is asked rather than assumed away.
    expect(by("legal").status).toBe("ask");
  });

  it("a named feature is found in the message, as the Quick check quotes it", () => {
    // Rules alone quote the feature word…
    expect(by("features-list")).toMatchObject({ status: "found" });
    expect(by("features-list").receipt!.quote).toMatch(/booking/);
    // …and when the AI confirmed "membership booking online", that is the quote.
    const ai: AiResult = {
      projectType: "website",
      items: [{ status: "confirmed", decisionKey: "features", title: "Membership booking online", quote: "membership booking online", why: "", question: "" }],
      tensions: [],
    };
    const withAi = buildAnalysis(src(GYM), ai, {}, undefined, ref);
    const features = buildDeep(withAi, src(GYM), null, undefined, 0).checks.find((c) => c.id === "features-list")!;
    expect(features.receipt!.quote).toBe("membership booking online");
  });

  it("only the 4 most important asks reach the reply, numbered after the Quick check; the rest are optional", () => {
    const questions = withDeepQuestions({ analysis: a, questions: a.questions }, deep);
    const asks = deep.checks.filter((c) => c.status === "ask");
    const top = asks.filter((c) => c.inReply);
    expect(top.map((c) => c.id).sort()).toEqual(["audience", "gym-plans", "gym-timings", "logo"]);
    expect(asks.length).toBeGreaterThan(4);
    expect(questions).toHaveLength(a.questions.length + 4);
    expect(questions.slice(a.questions.length).map((q) => q.n)).toEqual([1, 2, 3, 4].map((k) => a.questions.length + k));
    const reply = templateReply({ style: "email", lang: "english", confirmed: [], questions: questions.map((q) => q.text) });
    for (const c of top) expect(reply.text).toContain(c.question!);
    for (const c of asks.filter((x) => !x.inReply)) expect(reply.text).not.toContain(c.question!);
    // Ticking an optional one adds it.
    const optional = asks.find((x) => !x.inReply)!;
    const more = { ...deep, checks: deep.checks.map((c) => (c.id === optional.id ? { ...c, inReply: true } : c)) };
    const added = withDeepQuestions({ analysis: a, questions: a.questions }, more);
    expect(added).toHaveLength(a.questions.length + 5);
    expect(added.some((q) => q.text === optional.question)).toBe(true);
  });

  it("no repeats: payments asked once, photos and reference sites left to the Quick check", () => {
    const all = [...a.questions.map((q) => q.text), ...deep.checks.filter((c) => c.status === "ask").map((c) => c.question!)];
    expect(all.filter((q) => /\bpay/i.test(q))).toHaveLength(1);
    expect(all.filter((q) => /photos/i.test(q))).toHaveLength(1);
    expect(all.filter((q) => /websites whose look|style references|reference sites/i.test(q))).toHaveLength(1);
    // A cafe site (no gym plans) asks about payments with its features, still once.
    const cafe = "Need a website for my cafe by 20 December, budget 20000.";
    const ca = buildAnalysis(src(cafe), null, {}, undefined, ref);
    const cafeAsks = [...ca.questions.map((q) => q.text), ...buildDeep(ca, src(cafe), null, undefined, 0).checks.map((c) => c.question ?? "")];
    expect(cafeAsks.filter((q) => /\bpay/i.test(q))).toHaveLength(1);
  });
});

describe("Go deeper reuses the Quick check", () => {
  const a = buildAnalysis(src(GYM), null, {}, undefined, ref);

  it("sends the Quick check's results as context and asks only for the new checks", () => {
    const defs = deepChecksFor(a.projectType, src(GYM));
    const body = deeperContext(a, [{ label: "Deadline", value: "By Sun, 20 Dec 2026" }], defs);
    expect(body.quick.confirmed).toEqual([{ label: "Deadline", value: "By Sun, 20 Dec 2026" }]);
    expect(body.quick.asked).toEqual(a.questions.map((q) => q.text));
    expect(body.checks.map((c) => c.id)).toEqual(defs.map((d) => d.id));
    // Nothing of the Quick check's own checklist is asked for again.
    expect(body.checks.map((c) => c.id)).not.toEqual(expect.arrayContaining(["deadline", "budget", "scope", "features"]));
  });

  it("the Quick check's questions are kept as edited; removed ones stay removed", () => {
    const edited = a.questions.slice(1).map((q, k) => (k === 0 ? { ...q, text: "My own wording?" } : q));
    const deep = buildDeep(a, src(GYM), null, undefined, 0);
    const out = withDeepQuestions({ analysis: a, questions: edited }, deep);
    expect(out.slice(0, edited.length)).toEqual(edited);
    // Going deeper twice doesn't add the extra questions twice.
    expect(withDeepQuestions({ analysis: a, questions: out }, deep)).toEqual(out);
  });

  it("an AI quote that isn't in the request is never used as found", () => {
    const ai: AiDeepCheck[] = [
      { id: "gym-timings", status: "found", quote: "open 6am to 10pm", note: "Open 6am to 10pm", question: "" },
      { id: "goal", status: "found", quote: "membership booking online", note: "Members book online", question: "" },
      { id: "audience", status: "ask", quote: "", note: "", question: "Do members pay online, and is the site for new members or regulars?" },
    ];
    const deep = buildDeep(a, src(GYM), ai, undefined, 0);
    const by = (id: string) => deep.checks.find((c) => c.id === id)!;
    expect(by("gym-timings").status).toBe("ask");
    expect(by("goal")).toMatchObject({ status: "found", origin: "rules" });
    expect(by("goal").receipt!.quote).toMatch(/booking online/);
    // The app words its own questions: an AI rewording can repeat what another check asks (payments).
    expect(by("audience")).toMatchObject({ status: "ask", origin: "rules" });
    expect(by("audience").question).not.toMatch(/pay/);
  });
});

describe("no questions that are the freelancer's call or odd for a small business", () => {
  it("no GST, rounds of changes or success measures, in the Quick check or the Full brief", () => {
    for (const [type, text] of [
      ["website", GYM],
      ["branding", LOGO],
      ["content", "Need 10 blog posts for my bakery's website by 20 December, budget 8000."],
    ] as const) {
      const a = buildAnalysis(src(text), null, {}, undefined, ref);
      expect(a.projectType).toBe(type);
      const all = [...a.questions.map((q) => q.text), ...buildDeep(a, src(text), null, undefined, 0).checks.map((c) => c.question ?? "")].join("\n");
      expect(all).not.toMatch(/GST|rounds of (?:changes|edits)|measure|success/i);
    }
  });
});

describe("the brief keeps assumptions apart", () => {
  it("its copy lists them under their own heading, never as extra checks found or asked", async () => {
    const { briefToText, buildBrief } = await import("./engine/brief");
    const a = buildAnalysis(src(GYM), null, {}, undefined, ref);
    const deep = buildDeep(a, src(GYM), null, undefined, 0);
    const text = briefToText(buildBrief(a, ref), src(GYM), true, {}, deep);
    const [extra, assumed] = text.split("Assumed, check with the client:");
    expect(assumed).toMatch(/- Devices: Most people will use phones/);
    expect(assumed).toMatch(/- Languages: English only\./);
    expect(extra).not.toMatch(/Devices|Languages/);
  });
});
