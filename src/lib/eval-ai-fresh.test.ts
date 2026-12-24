/** The committed AI scores (shown on /how, /trust and in the README) belong to today's prompts, labels and engine. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import saved from "@/data/eval-ai-results.json";
import { fingerprint } from "../../scripts/eval-ai-core";

describe("eval-ai-results.json is current", () => {
  it("was scored with the prompts, labels and engine in this commit (run `npm run eval:ai` and commit it if this fails)", () => {
    expect(saved.fingerprint).toBe(fingerprint());
  });

  it("scores the AI alone: every request is either answered or counted as a fallback", () => {
    for (const s of [saved.heldout, saved.dev]) {
      expect(s.answered).toBeGreaterThan(0);
      expect(s.answered + s.fellBack.total).toBe(s.requests);
    }
  });

  it("the README table shows the same numbers and date", () => {
    const readme = readFileSync(join(__dirname, "../../README.md"), "utf8");
    const row = (name: string) => readme.split("\n").find((l) => l.startsWith(`| ${name}`)) ?? "";
    for (const [name, s] of [["AI path, held-out", saved.heldout], ["AI path, development", saved.dev]] as const) {
      expect(row(name)).toContain(`| ${s.shown.decisions.pct}% |`);
      expect(row(name)).toContain(`${s.shown.quotesExact.right}/${s.shown.quotesExact.total}`);
    }
    expect(readme).toContain(`scored ${saved.generatedAt}`);
  });
});
