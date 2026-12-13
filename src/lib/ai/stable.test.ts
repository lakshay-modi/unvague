import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { answerCache } from "../server/answers";
import { runModel, SEED } from "./run";

describe("the same request gets the same answer", () => {
  it("asks the model at temperature 0 with a fixed seed", async () => {
    const seen: { temperature?: number; seed?: number }[] = [];
    const model = new MockLanguageModelV4({
      doGenerate: async (opts) => {
        seen.push({ temperature: opts.temperature, seed: opts.seed });
        return {
          content: [{ type: "text", text: JSON.stringify({ projectType: "website", items: [], tensions: [] }) }],
          finishReason: { unified: "stop", raw: undefined },
          usage: { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } },
          warnings: [],
        };
      },
    });
    await runModel(model, "x");
    expect(seen[0]).toEqual({ temperature: 0, seed: SEED });
  });

  it("serves a request asked again from memory, and forgets after its time", () => {
    const cache = answerCache<number>(50, 2);
    cache.set("gym request", 44);
    expect(cache.get("gym request")).toBe(44);
    expect(cache.get("another request")).toBeUndefined();
    cache.set("b", 1);
    cache.set("c", 2);
    expect(cache.get("gym request")).toBeUndefined(); // oldest dropped past the limit
    const now = Date.now();
    const real = Date.now;
    Date.now = () => now + 100;
    try {
      expect(cache.get("c")).toBeUndefined(); // past its time
    } finally {
      Date.now = real;
    }
  });
});
