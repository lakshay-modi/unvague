import { createGroq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { buildPrompt, runModel } from "@/lib/ai/run";
import { MAX_TOTAL_CHARS, requestSchema } from "@/lib/ai/schema";
import type { AiResult } from "@/lib/engine/analyze";

/** Accept the documented name and the name used in the Vercel dashboard. */
const groqKey = () => process.env.GROQ_API_KEY || process.env.Groq_API || process.env.GROQ_API || undefined;

export const maxDuration = 60;

// Best-effort per-instance rate limit: 8 reviews per minute per IP.
const hits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 8;
}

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
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN) {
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
    ...(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN ? ["cloudflare"] : []),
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
  const list = attempts(buildPrompt(parsed.data.sources)).filter(
    (a) => !only || a.name.startsWith(`${only}:`),
  );
  if (list.length === 0) {
    return Response.json({ error: "no_ai", message: "AI is not switched on yet. Read by rules only." }, { status: 503 });
  }

  // Only requests that will actually use the free AI quota count toward the per-minute limit.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return Response.json({ error: "rate_limited", message: "Too many reviews in a minute. Read by rules only for now." }, { status: 429 });
  }

  const errors: string[] = [];
  for (const a of list) {
    try {
      const result = await a.run();
      return Response.json({ result, provider: a.name });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`${a.name}: ${msg.slice(0, 200)}`);
      // Never log request text, only the failure reason.
      console.error("AI attempt failed", a.name, msg.slice(0, 200));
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
