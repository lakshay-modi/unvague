import { clientIp, cloudflareOn, groqKey, rateLimited } from "@/lib/server/ratelimit";
import { DEMO_LINES } from "@/lib/demo-lines";
import { DEVANAGARI } from "@/lib/romanize";
import { isHinglish } from "@/lib/phrasing";
import { romanise } from "@/lib/server/romanize";
import { ARABIC_SCRIPT, isAudio, keepHeard, looksGarbled, MAX_AUDIO_BYTES, preferHindi, readSegments, segmentsToText, shakySpeech, unclearSpeech, type Transcript } from "@/lib/transcript";
import { errorInfo } from "@/lib/server/errors";

export const maxDuration = 60;

/** "auto" lets Whisper decide; "hi" and "en" fix the language of the transcript. */
type Lang = "auto" | "hi" | "en";
type Attempt = { name: string; run: (file: File, lang: Lang) => Promise<Transcript> };

/*
 * No prompt is ever sent with the audio. An example sentence used to steer Whisper's spelling, and
 * on unclear Hinglish it wrote that example back instead of what was said. Whatever comes back is also checked against every demo line.
 */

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
        run: async (file, lang) => {
          const form = new FormData();
          form.append("file", file, file.name);
          form.append("model", model);
          if (lang !== "auto") form.append("language", lang);
          form.append("response_format", "verbose_json");
          // Word timings let long segments be split into sentences, each with its own time.
          form.append("timestamp_granularities[]", "word");
          form.append("timestamp_granularities[]", "segment");
          form.append("temperature", "0");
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
      run: async (file, lang) => {
        const audio = Buffer.from(await file.arrayBuffer()).toString("base64");
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
          body: JSON.stringify({ audio, ...(lang !== "auto" ? { language: lang } : {}) }),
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
  let lang: Lang = "auto";
  try {
    const form = await req.formData();
    file = form.get("file");
    const l = form.get("language");
    if (l === "hi" || l === "en") lang = l;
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
      let result = await a.run(file, lang);
      // Auto's own Latin reading, kept in case the Hindi one can't be put in English letters.
      let rough: typeof result | null = null;
      // Whisper often hears Hindi as Urdu and writes it in Arabic script. Spoken Hindi and Urdu
      // are nearly the same, and Unvague's clients write Hindi, so read it again as Hindi.
      if (lang === "auto" && (result.language === "ur" || ARABIC_SCRIPT.test(result.text))) {
        result = await a.run(file, "hi");
      } else if (lang === "auto" && !DEVANAGARI.test(result.text)) {
        // Hindi heard on Auto comes back in rough Latin spelling ("Website Chai" for "website
        // chahiye"), or is taken for English. Unless Whisper is sure it was English, it is read
        // again as Hindi, and the surer reading is kept (then put in English letters below).
        const saysHindi = /^(?:hi|hindi)$/i.test(result.language ?? "") || isHinglish(result.text);
        if (saysHindi || shakySpeech(result) || looksGarbled(result.text)) {
          const asHindi = await a.run(file, "hi").catch(() => null);
          if (asHindi && preferHindi(result, asHindi, saysHindi)) {
            rough = result;
            result = asHindi;
          }
        }
      }
      // Never pass on words nobody said: Whisper fills silence and beeps with invented lines, and
      // a transcript it isn't sure of is not shown as if it were.
      const heard = keepHeard(result, DEMO_LINES);
      if (!heard || unclearSpeech(heard)) {
        return fail(422, "unclear", "I couldn’t understand that clearly, so nothing was written down. Try again, or choose Hindi if it was in Hindi.");
      }
      // Hindi is shown in English letters (Hinglish, as clients type it), on Auto and in Hindi mode
      // alike. If the script can't be changed safely, the Devanagari stays: never a guess.
      let out: Transcript = heard;
      if (DEVANAGARI.test(heard.text)) {
        const latin = await romanise(heard.segments.length ? heard.segments.map((x) => x.text) : [heard.text]);
        if (latin) {
          const segs = heard.segments.map((x, i) => ({ ...x, text: latin[i] }));
          out = { ...heard, text: segs.length ? segmentsToText(segs) : latin[0], segments: segs, words: [], language: "hi-en" };
        } else if (rough) {
          out = keepHeard(rough, DEMO_LINES) ?? heard;
        }
      }
      const { segments, ...rest } = out;
      // Whisper's confidence numbers stay on the server.
      // Heard, but the service isn't sure of the words: the user is asked to check them.
      const doubtful = shakySpeech(heard) || looksGarbled(out.text);
      return Response.json({ ...rest, segments: segments.map(({ start, end, text }) => ({ start, end, text })), provider: a.name, ...(doubtful ? { doubtful: true } : {}) });
    } catch (e) {
      console.error("Transcription attempt failed", a.name, errorInfo(e));
    }
  }
  return fail(503, "ai_failed", "The speech services could not read this voice note right now. Type or paste the message instead.");
}
