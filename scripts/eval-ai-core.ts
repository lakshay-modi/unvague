/**
 * The scoring behind `npm run eval:ai`: the same labels as the rules eval, on reviews the AI answered.
 *
 *   shown – the review a user gets when the AI answers (its points, the quote check, the rules' help)
 *   model – the AI's own answer before any of that, so its misses aren't hidden by the rules
 *
 * A request the AI didn't answer is counted in `fellBack` and in no score. Nothing here returns or
 * prints request text: misses are named by case id and decision only.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAnalysis, labelCase, type AiResult } from "../src/lib/engine/analyze";
import { maskText, unmaskText } from "../src/lib/engine/mask";
import { findQuote } from "../src/lib/engine/normalize";
import type { DecisionKey, SourceDoc, Status } from "../src/lib/engine/types";
import { unsupportedClaims } from "../src/lib/reply";
import { pct, REF_DATE, type Case } from "./eval-core";

/** What asking the AI about one request gave: its answer and which model wrote it, or why there is none. */
export type Asked = { result: AiResult; provider: string; ms: number } | { fellBack: string; ms: number };
export type Ask = (sources: { id: string; name: string; text: string }[], n: number) => Promise<Asked>;

/** The app stops waiting for the AI after this long and uses the rules (AI_TIMEOUT_MS in App.tsx). */
export const TOO_SLOW_MS = 25_000;
const MAX_QUESTIONS = 7;

type Tally = { right: number; total: number };
const tally = (): Tally => ({ right: 0, total: 0 });
const add = (t: Tally, ok: boolean) => {
  t.total++;
  if (ok) t.right++;
};
const withPct = (t: Tally) => ({ ...t, pct: pct(t.right, t.total) });

function statusOf(items: { decisionKey: string; status: Status }[], key: string): Status {
  const hits = items.filter((i) => i.decisionKey === key);
  return hits.some((i) => i.status === "unclear") ? "unclear" : hits.some((i) => i.status === "confirmed") ? "confirmed" : "missing";
}

/** Names in the AI's words that the request doesn't contain: capitalised words that don't start a sentence. */
export function inventedNames(text: string, given: string): string[] {
  const known = given.toLowerCase();
  const out: string[] = [];
  for (const m of text.matchAll(/(?<=[\p{L}\p{N},;)] )\p{Lu}[\p{L}\p{N}]+/gu)) {
    // Short all-capital words (UI, SEO, FAQ) are terms, not names.
    if (/^\p{Lu}{2,4}$/u.test(m[0])) continue;
    if (!known.includes(m[0].toLowerCase())) out.push(m[0]);
  }
  return [...new Set(out)];
}

/** The numbers, dates and names one AI answer states that the request doesn't. */
export function inventedWords(ai: AiResult, text: string): string[] {
  const said = [...ai.items.flatMap((i) => [labelCase(i.title, text), i.why ?? ""]), ...ai.tensions.map((t) => t.why)];
  const asked = [...ai.items.map((i) => i.question ?? ""), ...ai.tensions.map((t) => t.question)];
  const claims = new Set([...said, ...asked].flatMap((t) => unsupportedClaims(t, text)));
  // labelCase puts a capital on a title's first word ("12 items" is shown as "12 Items"): not a name the AI wrote.
  const appCapitals = new Set(ai.items.flatMap((i) => /^\P{L}*(\p{Ll}[\p{L}\p{N}]*)/u.exec(i.title)?.[1] ?? []));
  for (const n of said.flatMap((t) => inventedNames(t, text))) if (!appCapitals.has(n.charAt(0).toLowerCase() + n.slice(1))) claims.add(n);
  return [...claims];
}

export const inventedIn = (ai: AiResult, text: string): number => inventedWords(ai, text).length;

const at = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)] : 0);

/** Sends every request, `gapMs` apart and without waiting for the one before, then scores the answers. */
export async function scoreAi(cases: Case[], ask: Ask, gapMs = 0, from = 0) {
  const answers = await Promise.all(
    cases.map(async (c, i) => {
      if (gapMs) await new Promise((r) => setTimeout(r, i * gapMs));
      const masked = maskText(c.text);
      const got = await ask([{ id: "s1", name: "Message", text: masked.text }], from + i);
      return { c, map: masked.map, got: got.ms > TOO_SLOW_MS ? { fellBack: "too_slow", ms: got.ms } : got };
    }),
  );

  const view = () => ({ decisions: tally(), en: tally(), hinglish: tally(), unclear: tally(), missing: tally(), conflicts: tally(), byKey: {} as Record<string, Tally>, misses: [] as { id: string; key: string; expected: string; got: string }[] });
  const views = { shown: view(), model: view() };
  const modelQuotes = tally();
  const shownQuotes = tally();
  const type = tally();
  const typeMisses: string[] = [];
  const fellBack: Record<string, number> = {};
  const byModel: Record<string, number> = {};
  const inventedAt: string[] = [];
  const inventedWhat: string[] = [];
  let mostQuestions = 0;
  const overSeven: string[] = [];
  const times: number[] = [];

  for (const { c, map, got } of answers) {
    if (!("result" in got)) {
      fellBack[got.fellBack] = (fellBack[got.fellBack] ?? 0) + 1;
      continue;
    }
    byModel[got.provider] = (byModel[got.provider] ?? 0) + 1;
    times.push(got.ms);
    const ai = got.result;
    const sources: SourceDoc[] = [{ id: "s1", name: "Message", kind: "text", text: c.text }];
    const real = (q: string) => unmaskText(q, map);

    // Copied character for character: stricter than the app's check, which forgives case and spacing.
    for (const q of [...ai.items.map((i) => i.quote), ...ai.tensions.flatMap((t) => [t.quoteA, t.quoteB])]) add(modelQuotes, !!q.trim() && c.text.includes(real(q)));

    const words = inventedWords({ ...ai, items: ai.items.map((i) => ({ ...i, title: real(i.title), why: real(i.why ?? ""), question: real(i.question ?? "") })) }, c.text);
    inventedWhat.push(...words);
    if (words.length) inventedAt.push(c.id);

    const a = buildAnalysis(sources, ai, map, undefined, REF_DATE);
    add(type, a.projectType === c.type);
    if (a.projectType !== c.type) typeMisses.push(c.id);
    for (const i of a.items) if (i.receipt) add(shownQuotes, c.text.slice(i.receipt.start, i.receipt.end) === i.receipt.quote);
    mostQuestions = Math.max(mostQuestions, a.questions.length);
    if (a.questions.length > MAX_QUESTIONS) overSeven.push(c.id);

    const quoted = ai.items.filter((i) => findQuote(sources, real(i.quote)));
    const clash = ai.tensions.some((t) => findQuote(sources, real(t.quoteA)) && findQuote(sources, real(t.quoteB)));
    for (const [name, items, conflict] of [
      ["shown", a.items, a.tensions.length > 0],
      ["model", quoted, clash],
    ] as const) {
      const v = views[name];
      for (const [key, expected] of Object.entries(c.expect) as [DecisionKey, Status][]) {
        const is = statusOf(items as { decisionKey: string; status: Status }[], key);
        const ok = is === expected;
        add(v.decisions, ok);
        add(v[c.lang], ok);
        add((v.byKey[key] ??= tally()), ok);
        if (expected !== "confirmed") add(v[expected], ok);
        if (!ok) v.misses.push({ id: c.id, key, expected, got: is });
      }
      if (c.expectTension) {
        add(v.conflicts, conflict);
        if (!conflict) v.misses.push({ id: c.id, key: "conflict", expected: "found", got: "missed" });
      }
    }
  }

  times.sort((x, y) => x - y);
  const report = (v: ReturnType<typeof view>, quotes: Tally) => ({
    quotesExact: withPct(quotes),
    decisions: withPct(v.decisions),
    byLanguage: { en: withPct(v.en), hinglish: withPct(v.hinglish) },
    unclearFound: withPct(v.unclear),
    missingFound: withPct(v.missing),
    conflictsFound: withPct(v.conflicts),
    byDecision: Object.fromEntries(Object.entries(v.byKey).map(([k, t]) => [k, withPct(t)])),
    misses: v.misses,
  });
  return {
    requests: cases.length,
    answered: times.length,
    fellBack: { total: cases.length - times.length, reasons: fellBack },
    byModel,
    shown: report(views.shown, shownQuotes),
    model: report(views.model, modelQuotes),
    projectType: { ...withPct(type), misses: typeMisses },
    invented: { count: inventedWhat.length, in: inventedAt, what: inventedWhat },
    questions: { most: mostQuestions, overSeven: overSeven.length, in: overSeven },
    ms: { median: at(times, 0.5), slowest5pct: at(times, 0.95) },
  };
}

export type AiScore = Awaited<ReturnType<typeof scoreAi>>;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Everything the AI scores depend on. When one of these files changes, the saved scores are stale. */
export function fingerprint(): string {
  const engine = readdirSync(join(root, "src/lib/engine")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).sort();
  const files = ["eval/heldout.json", "eval/requests.json", "scripts/eval-ai-core.ts", "src/app/api/analyze/route.ts", "src/lib/ai/run.ts", "src/lib/ai/schema.ts", ...engine.map((f) => `src/lib/engine/${f}`)];
  const hash = createHash("sha256");
  // Line endings differ between Windows and CI; the content is what counts.
  for (const f of files) hash.update(f).update(readFileSync(join(root, f), "utf8").replace(/\r\n/g, "\n"));
  return hash.digest("hex").slice(0, 16);
}
