/** Round 5 fixes: edited vs new requests, cut-off OCR models, English names for Hinglish deliverables. */
import { describe, expect, it } from "vitest";
import { likeness } from "./drafts";
import { buildAnalysis, labelCase, type AiResult } from "./engine/analyze";
import { briefToText, buildBrief, deliverableName } from "./engine/brief";
import { buildPlan } from "./plan";
import { modelLooksWhole } from "./ocr-cache";

describe("an edited request vs a new one", () => {
  const original = "Need a logo for my bakery Sweet Crumbs by 20 December, budget 8000.";

  it("an edit (a date or budget changed, a line added) stays above half alike", () => {
    expect(likeness(original, "Need a logo for my bakery Sweet Crumbs by 24 December, budget 10000.")).toBeGreaterThanOrEqual(0.5);
    expect(likeness(original, original + " Colours: pink and brown.")).toBeGreaterThanOrEqual(0.5);
  });

  it("another client's request is far below", () => {
    expect(likeness(original, "Website for my gym with class booking, ₹25,000, by 15 Jan.")).toBeLessThan(0.2);
    expect(likeness(original, "")).toBe(0);
  });
});

describe("a cached language model cut short is spotted", () => {
  // A model file: how many parts, where each begins (-1: not present), then the parts.
  const model = (size: number, starts: number[]) => {
    const data = new Uint8Array(size);
    const view = new DataView(data.buffer);
    view.setInt32(0, starts.length, true);
    starts.forEach((at, i) => view.setBigInt64(4 + i * 8, BigInt(at), true));
    return data;
  };
  const starts = [196, -1, -1, 5000, -1, 90000];

  it("a whole model passes", () => {
    expect(modelLooksWhole(model(100_000, starts))).toBe(true);
  });

  it("the same model cut off passes no more, nor does anything that isn't a model", () => {
    expect(modelLooksWhole(model(100_000, starts).slice(0, 50_000))).toBe(false);
    expect(modelLooksWhole(new Uint8Array(8))).toBe(false);
    expect(modelLooksWhole("eng.traineddata")).toBe(false);
    expect(modelLooksWhole(undefined)).toBe(false);
  });
});

describe("a Hinglish request's deliverables go by their English name", () => {
  const text = "Bhai mujhe apni dukaan ke liye ek website chahiye. Online order wala feature bhi ho. Budget 15000 hai.";
  const ai: AiResult = {
    projectType: "website",
    tensions: [],
    items: [
      { status: "confirmed", decisionKey: "deliverable", title: "Website", quote: "website", why: "", question: "" },
      { status: "confirmed", decisionKey: "features", title: "Online ordering feature", quote: "Online order wala feature", why: "", question: "" },
    ],
  };
  const ref = new Date(2026, 11, 12);
  const analysis = buildAnalysis([{ id: "s", name: "s", kind: "text", text }], ai, {}, undefined, ref);
  const brief = buildBrief(analysis, ref);
  const feature = brief.deliverables.find((d) => d.key === "features")!;

  it("in the brief: “Online ordering”, with the quote kept as its receipt", () => {
    expect(deliverableName(feature)).toBe("Online ordering");
    expect(feature.receipt?.quote).toBe("Online order wala feature");
  });

  it("in Copy brief and in the plan", () => {
    expect(briefToText(brief, [])).toContain("- Online ordering");
    expect(briefToText(brief, [])).not.toMatch(/^- Online order wala feature/m);
    const plan = buildPlan(brief, analysis.questions, "website", { start: "2026-12-14", hoursPerWeek: 30, hours: {} }, ref);
    expect(plan.rows.map((r) => r.label)).toContain("Build: Online ordering");
  });
});

describe("the AI's labels have one capitalisation style", () => {
  const client = "Hi! I need a website for my bakery Sweet Crumbs with online orders and SEO, before Diwali. Use android.";

  it("the same label reads the same however the AI cased it", () => {
    for (const run of ["Online Ordering Feature", "online ordering feature", "ONLINE ORDERING FEATURE"]) expect(labelCase(run, client)).toBe("Online ordering feature");
  });

  it("acronyms, inner capitals, known names and the client's own names keep their capitals", () => {
    expect(labelCase("SEO Optimisation", client)).toBe("SEO optimisation");
    expect(labelCase("Logo For Sweet Crumbs", client)).toBe("Logo for Sweet Crumbs");
    expect(labelCase("WhatsApp Integration", client)).toBe("WhatsApp integration");
    expect(labelCase("android app", client)).toBe("Android app");
    expect(labelCase("launch before diwali", client)).toBe("Launch before Diwali");
    expect(labelCase("UI DESIGN", client)).toBe("UI design");
  });

  it("is applied to the AI's points", () => {
    const ai: AiResult = {
      projectType: "website",
      tensions: [],
      items: [{ status: "confirmed", decisionKey: "features", title: "Online Ordering Feature", quote: "online orders", why: "", question: "" }],
    };
    const a = buildAnalysis([{ id: "s", name: "s", kind: "text", text: client }], ai, {}, undefined, new Date(2026, 11, 12));
    expect(a.items.find((i) => i.origin === "ai")?.title).toBe("Online ordering feature");
  });
});
