import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { buildPrompt, runModel } from "@/lib/ai/run";
import { MAX_TOTAL_CHARS, requestSchema } from "@/lib/ai/schema";
import type { AiResult } from "@/lib/engine/analyze";
import { answerCache } from "@/lib/server/answers";
import { clientIp, cloudflareOn, groqKey, rateLimited } from "@/lib/server/ratelimit";
import { errorInfo } from "@/lib/server/errors";

export const maxDuration = 60;

const answers = answerCache<{ result: AiResult; provider: string }>();

type Attempt = { name: string; run: () => Promise<AiResult> };

function attempts(prompt: string): Attempt[] {
  const list: Attempt[] = [];
  if (groqKey()) {
    const groq = createGroq({ apiKey: groqKey() });
    const models = (process.env.GROQ_MODELS ?? "openai/gpt-oss-120b,openai/gpt-oss-20b")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    for (const m of models) {
      list.push({ name: `groq:${m}`, run: () => runModel(groq(m), prompt, { groq: { structuredOutputs: true, reasoningEffort: "low" } }) });
    }
  }
  if (cloudflareOn()) {
    const cf = createOpenAICompatible({
      name: "cloudflare",
      baseURL: `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1`,
      apiKey: process.env.CLOUDFLARE_API_TOKEN,
      supportsStructuredOutputs: true,
    });
    const model = process.env.CLOUDFLARE_MODEL ?? "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    list.push({ name: `cloudflare:${model}`, run: () => runModel(cf(model), prompt) });
  }
  return list;
}

export async function GET() {
  // Lets the app show whether AI is switched on, without exposing any key.
  // Names only, so each fallback can be health-checked.
  const providers = [
    ...(groqKey() ? ["groq"] : []),
    ...(cloudflareOn() ? ["cloudflare"] : []),
  ];
  return Response.json({ ai: providers.length > 0, providers });
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "bad_request" }, { status: 400 });
  const total = parsed.data.sources.reduce((n, s) => n + s.text.length, 0);
  if (total > MAX_TOTAL_CHARS) return Response.json({ error: "too_long" }, { status: 413 });

  // Optional health check of one link in the chain (Groq → Cloudflare → rules).
  const only = req.headers.get("x-unvague-provider");
  const prompt = buildPrompt(parsed.data.sources);
  // The same request read again gets the answer it got before, so its score doesn't change.
  const known = only ? undefined : answers.get(prompt);
  if (known) return Response.json(known);
  const list = attempts(prompt).filter(
    (a) => !only || a.name.startsWith(`${only}:`),
  );
  if (list.length === 0) {
    return Response.json({ error: "no_ai", message: "AI is not switched on yet. Read by rules only." }, { status: 503 });
  }

  // Only requests that will actually use the free AI quota count toward the per-minute limit.
  // Best-effort per-instance rate limit: 8 reviews per minute per IP.
  if (rateLimited("analyze", clientIp(req), 8)) {
    return Response.json({ error: "rate_limited", message: "Too many reviews in a minute. Read by rules only for now." }, { status: 429 });
  }

  const errors: string[] = [];
  for (const a of list) {
    try {
      const result = await a.run();
      if (!only) answers.set(prompt, { result, provider: a.name });
      return Response.json({ result, provider: a.name });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${a.name}: ${msg.slice(0, 200)}`);
      // Never log request text, only the failure reason.
      console.error("AI attempt failed", a.name, errorInfo(e));
    }
  }
  const limited = errors.some((e) => /429|rate.?limit/i.test(e));
  return Response.json(
    {
      error: limited ? "ai_rate_limited" : "ai_failed",
      message: limited ? "The free AI limit was reached. Read by rules only for now." : "The AI could not answer. Read by rules only.",
    },
    { status: 503 },
  );
}
