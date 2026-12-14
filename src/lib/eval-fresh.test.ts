/** The committed eval numbers (shown on /how and in the README) are what a fresh run gives. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runEval } from "../../scripts/eval-core";
import committed from "@/data/eval-results.json";

describe("eval-results.json is current", () => {
  it("matches a fresh rules-only eval run (run `npm run eval` and commit it if this fails)", () => {
    const { mode, heldout, dev, badReceipts } = runEval();
    expect(badReceipts).toBe(0);
    const { generatedAt: _date, ...saved } = committed as Record<string, unknown>;
    void _date;
    expect(JSON.parse(JSON.stringify({ mode, heldout, dev }))).toEqual(saved);
  });

  it("the README table shows the same numbers", () => {
    const readme = readFileSync(join(__dirname, "../../README.md"), "utf8");
    const row = (name: string) => readme.split("\n").find((l) => l.startsWith(`| ${name}`)) ?? "";
    const pct = (x: number) => `${Number.isInteger(x) ? x : x.toFixed(1)}%`;
    const { heldout, dev } = runEval();
    expect(row("Held-out")).toContain(pct(heldout.decisionAccuracy));
    expect(row("Held-out")).toContain(`${heldout.receiptValidity.valid}/${heldout.receiptValidity.total}`);
    expect(row("Development")).toContain(pct(dev.decisionAccuracy));
  });
});
