/** The scoring behind `npm run eval`, shared with the test that keeps eval-results.json current. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAnalysis } from "../src/lib/engine/analyze";
import type { DecisionKey, ProjectType, SourceDoc, Status } from "../src/lib/engine/types";

export type Case = {
  id: string;
  lang: "en" | "hinglish";
  type: ProjectType;
  text: string;
  expect: Partial<Record<DecisionKey, Status>>;
  expectTension?: boolean;
};

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const load = (f: string): Case[] => JSON.parse(readFileSync(join(root, "eval", f), "utf8"));
export const pct = (r: number, t: number) => (t ? Math.round((r / t) * 1000) / 10 : 0);
export const REF_DATE = new Date("2026-12-05T10:00:00+05:30");

let badReceipts = 0;

function score(cases: Case[]) {
  let receipts = 0;
  let receiptsValid = 0;
  let typeHits = 0;
  let tensionCases = 0;
  let tensionHits = 0;
  const byLang: Record<string, { right: number; total: number }> = {};
  const byKey: Record<string, { right: number; total: number }> = {};
  const misses: { id: string; key: string; expected: string; got: string }[] = [];

  for (const c of cases) {
    const sources: SourceDoc[] = [{ id: "s1", name: "Message", kind: "text", text: c.text }];
    const a = buildAnalysis(sources, null, {}, undefined, REF_DATE);
    if (a.projectType === c.type) typeHits++;

    for (const item of a.items) {
      if (!item.receipt) continue;
      receipts++;
      const span = c.text.slice(item.receipt.start, item.receipt.end);
      if (span === item.receipt.quote) receiptsValid++;
      else {
        badReceipts++;
        console.error(`✗ ${c.id}: receipt "${item.receipt.quote}" ≠ text span "${span}"`);
      }
    }

    for (const [key, expected] of Object.entries(c.expect)) {
      const items = a.items.filter((i) => i.decisionKey === key);
      const got: Status = items.some((i) => i.status === "unclear") ? "unclear" : items.some((i) => i.status === "confirmed") ? "confirmed" : "missing";
      (byLang[c.lang] ??= { right: 0, total: 0 }).total++;
      (byKey[key] ??= { right: 0, total: 0 }).total++;
      if (got === expected) {
        byLang[c.lang].right++;
        byKey[key].right++;
      } else misses.push({ id: c.id, key, expected, got });
    }

    if (c.expectTension) {
      tensionCases++;
      if (a.tensions.length > 0) tensionHits++;
    }
  }

  const right = Object.values(byLang).reduce((s, v) => s + v.right, 0);
  const total = Object.values(byLang).reduce((s, v) => s + v.total, 0);
  const withPct = (o: Record<string, { right: number; total: number }>) =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { ...v, pct: pct(v.right, v.total) }]));

  return {
    requests: cases.length,
    hinglishRequests: cases.filter((c) => c.lang === "hinglish").length,
    labels: total,
    receiptValidity: { valid: receiptsValid, total: receipts, pct: pct(receiptsValid, receipts) },
    decisionAccuracy: pct(right, total),
    byLanguage: withPct(byLang),
    byDecision: withPct(byKey),
    projectTypeAccuracy: pct(typeHits, cases.length),
    tensionRecall: { found: tensionHits, total: tensionCases, pct: pct(tensionHits, tensionCases) },
    misses,
  };
}


/** Scores both sets, rules only: the same numbers every run. */
export function runEval() {
  badReceipts = 0;
  const dev = score(load("requests.json"));
  const heldout = score(load("heldout.json"));
  return { mode: "rules only (no AI), deterministic", heldout, dev, badReceipts };
}
