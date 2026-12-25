/**
 * Scores the AI path on the labelled requests, through the real /api/analyze route
 * (Groq 120b, then 20b, then Cloudflare), and writes src/data/eval-ai-results.json for /how.
 *
 *   npm run eval:ai             both sets, and writes the results
 *   npm run eval:ai -- --dev    development set only, prints and writes nothing: for tuning prompts,
 *                               so the held-out set stays untouched
 *   npm run eval:ai -- --only en-04,hi-05   these development requests only, prints and writes nothing
 *   npm run eval:ai -- --gap 8  seconds between requests (default 4), to stay inside the free limits
 *
 * Uses the free AI quota: one call per request. Never prints request text.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { POST } from "../src/app/api/analyze/route";
import { fingerprint, scoreAi, type AiScore, type Ask } from "./eval-ai-core";
import { load } from "./eval-core";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : undefined;
const devOnly = args.includes("--dev") || !!only;
const gapMs = (args.includes("--gap") ? Number(args[args.indexOf("--gap") + 1]) : 4) * 1000;

const ask: Ask = async (sources, n) => {
  const started = performance.now();
  // Each request comes from its own address, so the route's per-person limit doesn't stop the run.
  const res = await POST(new Request("http://localhost/api/analyze", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": `eval-${n}` }, body: JSON.stringify({ sources }) }));
  const ms = Math.round(performance.now() - started);
  const data = await res.json();
  return res.ok ? { result: data.result, provider: data.provider, ms } : { fellBack: String(data.error), ms };
};

function print(name: string, r: AiScore) {
  const n = (t: { right: number; total: number; pct: number }) => `${t.right}/${t.total} (${t.pct}%)`;
  console.log(`\n${name}: ${r.answered} of ${r.requests} answered by the AI, ${r.fellBack.total} fell back ${JSON.stringify(r.fellBack.reasons)} · ${JSON.stringify(r.byModel)}`);
  for (const k of ["shown", "model"] as const) {
    const v = r[k];
    console.log(`  ${k}: decisions ${n(v.decisions)} · en ${v.byLanguage.en.pct}% · hinglish ${v.byLanguage.hinglish.pct}% · quotes exact ${n(v.quotesExact)}`);
    console.log(`         unclear ${n(v.unclearFound)} · missing ${n(v.missingFound)} · conflicts ${n(v.conflictsFound)}`);
    for (const m of v.misses) console.log(`         miss ${m.id} ${m.key}: expected ${m.expected}, got ${m.got}`);
  }
  console.log(`  type ${n(r.projectType)} ${r.projectType.misses.join(" ")} · invented ${r.invented.count} ${r.invented.in.join(" ")} ${JSON.stringify(r.invented.what)} · most questions ${r.questions.most}, over 7: ${r.questions.in.join(" ") || "none"} · median ${r.ms.median} ms, slowest 5% ${r.ms.slowest5pct} ms`);
}

const dev = load("requests.json").filter((c) => !only || only.includes(c.id));
const heldoutCases = devOnly ? [] : load("heldout.json");
const [d, h] = await Promise.all([
  scoreAi(dev, ask, gapMs),
  (async () => {
    // One steady queue: the held-out requests start after the last development one.
    if (heldoutCases.length && gapMs) await new Promise((r) => setTimeout(r, dev.length * gapMs));
    return scoreAi(heldoutCases, ask, gapMs, dev.length);
  })(),
]);

print("Development", d);
if (!devOnly) print("Held-out", h);

if (d.answered + h.answered === 0) {
  console.error("\nFAIL: the AI answered nothing. Are the keys in .env.local, and is there quota left today? Nothing was written.");
  process.exit(1);
}
if (!devOnly) {
  const out = join(dirname(fileURLToPath(import.meta.url)), "../src/data/eval-ai-results.json");
  writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), mode: "AI path, real models", fingerprint: fingerprint(), heldout: h, dev: d }, null, 2) + "\n");
  console.log("\nWritten to src/data/eval-ai-results.json");
}
