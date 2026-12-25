/** The AI eval's scoring, checked with made-up answers: no key and no network. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fingerprint, inventedIn, scoreAi, TOO_SLOW_MS, type Ask } from "../../scripts/eval-ai-core";
import type { Case } from "../../scripts/eval-core";
import type { AiResult } from "./engine/analyze";

const TEXT = "Website for my cafe. Simple but premium look. Budget is ₹25,000.";
const cafe: Case = { id: "t-1", lang: "en", type: "website", text: TEXT, expect: { deliverable: "confirmed", style: "unclear", budget: "confirmed", content: "missing" }, expectTension: true };
const point = (status: "confirmed" | "unclear", decisionKey: AiResult["items"][number]["decisionKey"], quote: string, title: string, question = "") => ({ status, decisionKey, quote, title, why: "", question });
const good: AiResult = {
  projectType: "website",
  items: [point("confirmed", "deliverable", "Website", "Website for a cafe"), point("unclear", "style", "premium", "Premium look", "Which sites look premium to you?"), point("confirmed", "budget", "₹25,000", "Budget of ₹25,000")],
  tensions: [{ quoteA: "Simple", quoteB: "premium", why: "Plain against rich", question: "Which matters more?" }],
};
const answer = (result: AiResult, ms = 100): Ask => async () => ({ result, provider: "test:model", ms });

afterEach(() => vi.restoreAllMocks());

describe("eval:ai scoring", () => {
  it("gives full marks to a right answer", async () => {
    const r = await scoreAi([cafe], answer(good));
    for (const v of [r.shown, r.model]) {
      expect(v.decisions).toMatchObject({ right: 4, total: 4 });
      expect(v.quotesExact.pct).toBe(100);
      expect(v.unclearFound).toMatchObject({ right: 1, total: 1 });
      expect(v.missingFound).toMatchObject({ right: 1, total: 1 });
      expect(v.conflictsFound).toMatchObject({ right: 1, total: 1 });
    }
    expect(r.invented.count).toBe(0);
    expect(r.questions.overSeven).toBe(0);
    expect(r.questions.in).toEqual([]);
  });

  it("names the requests whose project type is wrong", async () => {
    const r = await scoreAi([cafe, { ...cafe, id: "t-2", type: "branding" }], answer(good));
    expect(r.projectType).toMatchObject({ right: 1, total: 2, misses: ["t-2"] });
  });

  it("shows what the model itself missed, even where the rules fill it in", async () => {
    const r = await scoreAi([cafe], answer({ projectType: "website", items: [], tensions: [] }));
    expect(r.model.decisions.right).toBe(1); // only "content is missing"
    expect(r.model.conflictsFound.right).toBe(0);
    expect(r.shown.decisions.right).toBeGreaterThan(r.model.decisions.right);
  });

  it("counts a quote the client didn't write as wrong", async () => {
    const r = await scoreAi([cafe], answer({ ...good, items: [...good.items, point("confirmed", "features", "online ordering", "Online ordering")] }));
    expect(r.model.quotesExact).toMatchObject({ right: 5, total: 6 });
    expect(r.shown.quotesExact.pct).toBe(100);
  });

  it("counts invented numbers, dates and names, and nothing the client said", () => {
    expect(inventedIn(good, TEXT)).toBe(0);
    expect(inventedIn({ ...good, items: [point("confirmed", "scope", "Website", "Website with 5 pages")] }, TEXT)).toBe(1);
    expect(inventedIn({ ...good, items: [point("confirmed", "deadline", "Website", "Needed by Diwali")] }, TEXT)).toBeGreaterThan(0);
    expect(inventedIn({ ...good, items: [point("confirmed", "platform", "Website", "Built with Shopify")] }, TEXT)).toBe(1);
  });

  it("doesn't take the app's own capital on a title's first word for a name", () => {
    const titled = (title: string) => inventedIn({ ...good, items: [point("confirmed", "scope", "Website", title)] }, `${TEXT} 12 a month.`);
    expect(titled("12 items per month")).toBe(0);
    // Capitals the AI wrote itself, and names later in the title, still count.
    expect(titled("12 Shopify pages")).toBe(1);
    expect(titled("12 items on shopify")).toBe(1);
  });

  it("keeps a request that fell back, or came too late, out of every score", async () => {
    const asks: Ask = async (_s, n) => (n === 0 ? { result: good, provider: "test:model", ms: 100 } : n === 1 ? { fellBack: "ai_rate_limited", ms: 90_000 - 80_000 } : { result: good, provider: "test:model", ms: TOO_SLOW_MS + 1 });
    const r = await scoreAi([cafe, { ...cafe, id: "t-2" }, { ...cafe, id: "t-3" }], asks);
    expect(r).toMatchObject({ requests: 3, answered: 1, fellBack: { total: 2, reasons: { ai_rate_limited: 1, too_slow: 1 } }, byModel: { "test:model": 1 }, ms: { median: 100, slowest5pct: 100 } });
    expect(r.shown.decisions.total).toBe(4);
  });

  it("sends personal details masked, and neither prints nor returns request text", async () => {
    const spies = (["log", "error", "warn", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    let sent = "";
    const r = await scoreAi([{ ...cafe, text: `${TEXT} Call 9876543210.` }], async (s) => ((sent = s[0].text), { result: { ...good, items: [] }, provider: "test:model", ms: 1 }));
    expect(sent).not.toContain("9876543210");
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    expect(JSON.stringify(r)).not.toMatch(/cafe|premium|25,000/i);
  });

  it("has one fingerprint for the same files", () => {
    expect(fingerprint()).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint()).toBe(fingerprint());
  });
});
