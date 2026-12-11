import { clientIp, cloudflareOn, groqKey, rateLimited } from "@/lib/server/ratelimit";
import { isAudio, MAX_AUDIO_BYTES, readSegments, type Segment } from "@/lib/transcript";

export const maxDuration = 60;

type Result = { text: string; segments: Segment[]; duration?: number };
type Attempt = { name: string; run: (file: File) => Promise<Result> };

/**
 * Whisper reads Hindi and English. A short prompt in romanised Hinglish nudges it to keep
 * mixed speech in Latin script, which is how clients type and what the rules engine reads.
 */
const HINT = "Hello, I need a website. Mujhe ek website chahiye, budget 15000, 10 din me chahiye, Diwali se pehle.";

function attempts(): Attempt[] {
  const list: Attempt[] = [];
  const key = groqKey();
  if (key) {
    const models = (process.env.GROQ_WHISPER_MODELS ?? "whisper-large-v3,whisper-large-v3-turbo")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean);
    for (const model of models) {
      list.push({
        name: `groq:${model}`,
        run: async (file) => {
          const form = new FormData();
          form.append("file", file, file.name);
          form.append("model", model);
          form.append("response_format", "verbose_json");
          // Word timings let long segments be split into sentences, each with its own time.
          form.append("timestamp_granularities[]", "word");
          form.append("timestamp_granularities[]", "segment");
          form.append("temperature", "0");
          form.append("prompt", HINT);
          const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${key}` },
            body: form,
          });
          if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
          return readSegments(await res.json());
        },
      });
    }
  }
  if (cloudflareOn()) {
    const model = process.env.CLOUDFLARE_WHISPER_MODEL ?? "@cf/openai/whisper-large-v3-turbo";
    list.push({
      name: `cloudflare:${model}`,
      run: async (file) => {
        const audio = Buffer.from(await file.arrayBuffer()).toString("base64");
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ audio, initial_prompt: HINT }),
        });
        if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
        const data = (await res.json()) as { result?: unknown };
        return readSegments(data.result);
      },
    });
  }
  return list;
}

export async function GET() {
  // Names only, so each fallback can be health-checked; never a key.
  const providers = [...(groqKey() ? ["groq"] : []), ...(cloudflareOn() ? ["cloudflare"] : [])];
  return Response.json({ ai: providers.length > 0, providers });
}

const fail = (status: number, error: string, message: string) => Response.json({ error, message }, { status });

export async function POST(req: Request) {
  let file: FormDataEntryValue | null = null;
  try {
    file = (await req.formData()).get("file");
  } catch {
    return fail(400, "bad_request", "Send the voice note as a file.");
  }
  if (!(file instanceof File) || file.size === 0) return fail(400, "bad_request", "Send the voice note as a file.");
  if (!isAudio(file.name, file.type)) return fail(415, "not_audio", "This is not an audio file.");
  if (file.size > MAX_AUDIO_BYTES) return fail(413, "too_long", "Voice notes can be up to 4 MB.");

  const only = req.headers.get("x-unvague-provider");
  const list = attempts().filter((a) => !only || a.name.startsWith(`${only}:`));
  if (list.length === 0) {
    return fail(503, "no_ai", "Voice notes need the speech service, which is not switched on. Type or paste the message instead.");
  }
  // 6 voice notes a minute per visitor, counted apart from reviews.
  if (rateLimited("transcribe", clientIp(req), 6)) {
    return fail(429, "rate_limited", "Too many voice notes in a minute. Wait a moment, or type the message instead.");
  }

  // The audio is passed straight through and never stored or logged.
  for (const a of list) {
    try {
      const result = await a.run(file);
      if (!result.text.trim()) return fail(422, "no_speech", "No speech was found in this recording.");
      return Response.json({ ...result, provider: a.name });
    } catch (e) {
      console.error("Transcription attempt failed", a.name, (e instanceof Error ? e.message : String(e)).slice(0, 200));
    }
  }
  return fail(503, "ai_failed", "The speech services could not read this voice note right now. Type or paste the message instead.");
}
