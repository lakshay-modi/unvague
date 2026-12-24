import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aiResultSchema, EXAMPLES, SYSTEM_PROMPT } from "./schema";

const evalText = ["eval/heldout.json", "eval/requests.json"]
  .flatMap((f) => (JSON.parse(readFileSync(f, "utf8")) as { text: string }[]).map((c) => c.text))
  .map((t) => ` ${words(t).join(" ")} `);

function words(t: string) {
  return t.toLowerCase().match(/[\p{L}\p{N}₹]+/gu) ?? [];
}

describe("worked examples in the AI prompt", () => {
  it("has 2 or 3, and the prompt shows each one", () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(2);
    expect(EXAMPLES.length).toBeLessThanOrEqual(3);
    for (const e of EXAMPLES) expect(SYSTEM_PROMPT).toContain(e.request);
  });

  it("only shows answers the app would accept, with every quote copied exactly", () => {
    for (const e of EXAMPLES) {
      expect(aiResultSchema.safeParse(e.answer).success).toBe(true);
      for (const q of [...e.answer.items.map((i) => i.quote), ...e.answer.tensions.flatMap((t) => [t.quoteA, t.quoteB])]) expect(e.request).toContain(q);
      for (const i of e.answer.items) expect(i.question !== "").toBe(i.status === "unclear");
    }
  });

  it("shares no run of five words with the eval sets, so the scores stay fair", () => {
    for (const e of EXAMPLES) {
      const w = words(e.request);
      for (let i = 0; i + 5 <= w.length; i++) {
        const run = ` ${w.slice(i, i + 5).join(" ")} `;
        expect(evalText.some((t) => t.includes(run))).toBe(false);
      }
    }
  });
});
