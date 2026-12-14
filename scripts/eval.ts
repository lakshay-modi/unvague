/**
 * Re-scores the labelled request sets with the rules engine (no AI, fully deterministic)
 * and writes src/data/eval-results.json, which the /how page displays.
 *
 *   eval/requests.json  – development set (the rules were tuned while looking at it)
 *   eval/heldout.json   – held-out set (written separately, never used for tuning)
 *
 * Run: npm run eval        (fails if any receipt is not an exact span of the request)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runEval } from "./eval-core";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { mode, heldout, dev, badReceipts } = runEval();
const results = { generatedAt: new Date().toISOString().slice(0, 10), mode, heldout, dev };

const out = join(root, "src/data/eval-results.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(results, null, 2) + "\n");

for (const [name, r] of [
  ["Held-out", heldout],
  ["Development", dev],
] as const) {
  console.log(`\n${name}: ${r.requests} requests (${r.hinglishRequests} Hinglish), ${r.labels} labels`);
  console.log(`  receipts exact: ${r.receiptValidity.valid}/${r.receiptValidity.total}`);
  console.log(`  decision accuracy ${r.decisionAccuracy}% · en ${r.byLanguage.en?.pct}% · hinglish ${r.byLanguage.hinglish?.pct}%`);
  console.log(`  type accuracy ${r.projectTypeAccuracy}% · tension recall ${r.tensionRecall.found}/${r.tensionRecall.total}`);
  for (const m of r.misses) console.log(`    miss ${m.id} ${m.key}: expected ${m.expected}, got ${m.got}`);
}

if (badReceipts) {
  console.error("\nFAIL: every receipt must be an exact span of the request.");
  process.exit(1);
}
