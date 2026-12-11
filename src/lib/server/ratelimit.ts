/**
 * Best-effort per-instance rate limit, one bucket per route, so a burst of
 * voice notes cannot use up the review quota and the other way round.
 */
const buckets = new Map<string, Map<string, number[]>>();

export function rateLimited(bucket: string, ip: string, perMinute: number): boolean {
  let hits = buckets.get(bucket);
  if (!hits) buckets.set(bucket, (hits = new Map()));
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > perMinute;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Accept the documented name and the name used in the Vercel dashboard. */
export const groqKey = () => process.env.GROQ_API_KEY || process.env.Groq_API || process.env.GROQ_API || undefined;

export const cloudflareOn = () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
