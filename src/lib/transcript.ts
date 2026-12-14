/**
 * Voice-note transcripts: helpers shared by the server route, the browser and the tests.
 * Kept free of browser and server imports.
 */

/** One stretch of speech, as the speech-to-text service returns it (times in seconds). */
export interface Segment {
  start: number;
  end: number;
  text: string;
  /** Whisper's own doubts, when it reports them: chance there was no speech, average log-probability, repetitiveness. */
  noSpeech?: number;
  logprob?: number;
  compression?: number;
}

/** WhatsApp sends .opus/.ogg; phones record .m4a/.aac; browsers record .webm or .mp4. */
export const AUDIO_EXT = /\.(opus|ogg|oga|m4a|mp3|mpeg|mpga|wav|webm|aac|flac|mp4)$/i;
export const AUDIO_ACCEPT = ".opus,.ogg,.oga,.m4a,.mp3,.wav,.webm,.aac,.flac,audio/*";

/**
 * Hosting refuses request bodies over 4.5 MB, so voice notes stay under 4 MB.
 * That is about 30 minutes of a WhatsApp voice note, or 8 minutes recorded in the browser.
 */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const MAX_RECORD_SECONDS = 5 * 60;

export function isAudio(name: string, type = ""): boolean {
  return type.startsWith("audio/") || AUDIO_EXT.test(name);
}

/** Join segments into the transcript text, one line per segment, so the user can check it line by line. */
export function segmentsToText(segments: Segment[]): string {
  return segments
    .map((s) => s.text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * The moment in the recording where the character at `index` was said.
 * Segments are found in the text in order, so a transcript the user corrected still lines up
 * wherever a segment survives unchanged; where it doesn't, there is no time rather than a guess.
 */
export function timeAt(text: string, segments: Segment[] | undefined, index: number): number | null {
  if (!segments?.length) return null;
  const hay = text.toLowerCase();
  let from = 0;
  for (const s of segments) {
    const needle = s.text.replace(/\s+/g, " ").trim().toLowerCase();
    if (!needle) continue;
    const at = hay.indexOf(needle, from);
    if (at < 0) continue;
    if (index >= at && index < at + needle.length) return s.start;
    if (at > index) return null;
    from = at + needle.length;
  }
  return null;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

type RawWord = { word?: unknown; start?: unknown };
type RawSegment = { start?: unknown; end?: unknown; text?: unknown; words?: unknown; no_speech_prob?: unknown; avg_logprob?: unknown; compression_ratio?: unknown };

/** Letters, Hindi vowel signs (\p{M}) and digits only, lowercased: "15,000" → "15000", "चाहिए।" → "चाहिए". */
const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/**
 * Whisper often returns one segment for 20-30 seconds of speech, so every quote would replay from
 * the same moment. When word timings are available, split each segment into sentences and start
 * each sentence at the word it begins with. A sentence whose first word can't be found stays with
 * the sentence before it: a coarser time, never a guessed one.
 */
function splitSentences(seg: Segment, words: { word: string; start: number }[]): Segment[] {
  const parts = seg.text.trim().split(/(?<=[.?!\u0964])\s+/).filter(Boolean);
  if (parts.length < 2 || words.length === 0) return [seg];
  const inSeg = words.filter((w) => w.start >= seg.start - 0.05 && w.start <= seg.end + 0.05);
  const tokens = (t: string) => t.split(/\s+/).map(norm).filter(Boolean);
  // Walk the words in order alongside the text; a word the speech service spelled differently is skipped.
  let p = 0;
  const find = (tok: string) => {
    for (let j = p; j < Math.min(inSeg.length, p + 4); j++) if (norm(inSeg[j].word) === tok) return j;
    return -1;
  };
  const consume = (part: string) => {
    for (const t of tokens(part)) {
      const j = find(t);
      if (j >= 0) p = j + 1;
    }
  };
  const out: Segment[] = [{ ...seg, text: parts[0] }];
  consume(parts[0]);
  for (const part of parts.slice(1)) {
    const prev = out[out.length - 1];
    const first = tokens(part)[0];
    const j = first ? find(first) : -1;
    if (j < 0 || inSeg[j].start <= prev.start) {
      prev.text = `${prev.text} ${part}`;
    } else {
      prev.end = inSeg[j].start;
      out.push({ ...seg, start: inSeg[j].start, text: part });
    }
    consume(part);
  }
  return out;
}

/** Whisper names languages ("Hindi", "urdu") or codes them ("hi", "ur"); we keep the code. */
const LANG_CODES: Record<string, string> = { english: "en", hindi: "hi", urdu: "ur", punjabi: "pa", arabic: "ar", persian: "fa", marathi: "mr", bengali: "bn", gujarati: "gu", tamil: "ta", telugu: "te", nepali: "ne" };
export function langCode(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  const l = raw.trim().toLowerCase();
  return LANG_CODES[l] ?? l.slice(0, 5);
}

/** Text in Arabic script: how Whisper writes Hindi speech it has mistaken for Urdu. */
export const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

export interface Word {
  start: number;
  word: string;
}

export interface Transcript {
  text: string;
  segments: Segment[];
  words: Word[];
  duration?: number;
  language?: string;
}

/** Whisper's verbose answer (Groq and Cloudflare both use this shape) → our transcript. */
export function readSegments(raw: unknown): Transcript {
  const r = (raw ?? {}) as {
    text?: unknown;
    segments?: unknown;
    words?: unknown;
    duration?: unknown;
    language?: unknown;
    transcription_info?: { duration?: unknown; language?: unknown };
  };
  const rawSegs: RawSegment[] = Array.isArray(r.segments) ? r.segments : [];
  // Groq puts word timings at the top level; Cloudflare puts them inside each segment.
  const rawWords: RawWord[] = Array.isArray(r.words) ? r.words : rawSegs.flatMap((x) => (Array.isArray(x.words) ? x.words : []));
  const words = rawWords
    .map((w) => ({ word: typeof w.word === "string" ? w.word : "", start: Number(w.start) }))
    .filter((w) => w.word.trim() && Number.isFinite(w.start));
  const segments: Segment[] = rawSegs
    .map((x) => {
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
      const q = { noSpeech: num(x.no_speech_prob), logprob: num(x.avg_logprob), compression: num(x.compression_ratio) };
      return {
        start: Number(x.start) || 0,
        end: Number(x.end) || 0,
        text: typeof x.text === "string" ? x.text.replace(/\s+/g, " ").trim() : "",
        ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)),
      } as Segment;
    })
    .filter((x) => x.text)
    .flatMap((x) => splitSentences(x, words));
  const whole = typeof r.text === "string" ? r.text.trim() : "";
  const duration = Number(r.duration ?? r.transcription_info?.duration) || undefined;
  const language = langCode(r.language ?? r.transcription_info?.language);
  if (segments.length === 0 && whole) return { text: whole, segments: [{ start: 0, end: duration ?? 0, text: whole }], words, duration, language };
  return { text: segmentsToText(segments), segments, words, duration, language };
}

/**
 * Where each timed word sits in the transcript. Words are found in order; a word the user has
 * since corrected is simply skipped, so later words still line up.
 */
export function alignWords(text: string, words: Word[]): { from: number; to: number; start: number }[] {
  let stream = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i].toLowerCase();
    if (/[\p{L}\p{M}\p{N}]/u.test(c)) {
      stream += c;
      at.push(i);
    }
  }
  const out: { from: number; to: number; start: number }[] = [];
  let cursor = 0;
  for (const w of words) {
    const n = norm(w.word);
    if (!n) continue;
    const k = stream.indexOf(n, cursor);
    // A match far ahead means this word was edited away; don't jump over the text between.
    if (k < 0 || k - cursor > 80) continue;
    out.push({ from: at[k], to: at[k + n.length - 1] + 1, start: w.start });
    cursor = k + n.length;
  }
  return out;
}

/**
 * The moment the words at `index` were said: the exact word when word timings exist, otherwise
 * the sentence. Null when that part of the transcript was rewritten by the user.
 */
export function momentAt(source: { text: string; segments?: Segment[]; words?: Word[] }, index: number): number | null {
  if (source.words?.length) {
    const anchors = alignWords(source.text, source.words);
    const hit = anchors.find((a) => a.to > index);
    // The quote starts at this word, or a quote mark or space before it.
    if (hit && hit.from - index <= 3) return hit.start;
  }
  return timeAt(source.text, source.segments, index);
}

/* ---------------- Never write down words nobody said ---------------- */

/**
 * What Whisper writes for silence, music or a beep. It was trained on subtitles, so it fills
 * gaps with their stock lines; and it can repeat the hint it was given ("Budget 15000…").
 */
const STOCK_LINES = [
  "thank you", "thanks", "thank you for watching", "thanks for watching", "please subscribe", "subscribe",
  "like and subscribe", "bye", "bye bye", "you", "okay", "ok", "hmm", "music", "applause", "silence", "beep",
  "subtitles by the amaraorg community", "subtitles by", "transcribed by", "धन्यवाद", "शुक्रिया", "उपशीर्षक", "सब्सक्राइब",
].map((t) => norm(t));

/** A stretch Whisper itself doubts: probably no speech, or a repeating loop. */
function doubtful(s: Segment): boolean {
  const ns = s.noSpeech ?? 0;
  if (ns > 0.85) return true;
  if (ns > 0.5 && (s.logprob ?? 0) < -0.5) return true;
  if ((s.compression ?? 0) > 2.4) return true;
  return false;
}

/** Lowercase words and numbers, for comparing a transcript with text it may only be repeating. */
const wordsOf = (t: string) => t.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/**
 * Whether a transcript only repeats a demo or sample line (the site's own example request, a
 * sample project) instead of what was said. Whisper can echo text it has seen in its prompt; any
 * transcript that is mostly made of such a line is refused, so demo text never becomes a request.
 */
export function echoesDemo(text: string, demo: readonly string[]): boolean {
  const w = wordsOf(text);
  if (!w.length) return false;
  for (const line of demo) {
    const d = wordsOf(line);
    if (!d.length) continue;
    const flatD = ` ${d.join(" ")} `;
    if (w.length < 4) {
      if (flatD.includes(` ${w.join(" ")} `)) return true;
      continue;
    }
    // Share of the transcript's three-word runs that also occur in the demo line.
    const grams = new Set(d.slice(0, -2).map((_, i) => d.slice(i, i + 3).join(" ")));
    const runs = w.slice(0, -2).map((_, i) => w.slice(i, i + 3).join(" "));
    if (runs.filter((g) => grams.has(g)).length / runs.length >= 0.7) return true;
  }
  return false;
}

/** Whisper's own average confidence over the speech it kept is too low to trust the words. */
export function unclearSpeech(t: Transcript): boolean {
  const scored = t.segments.filter((s) => typeof s.logprob === "number");
  if (!scored.length) return false;
  const span = (s: Segment) => Math.max(0.1, s.end - s.start);
  const mean = scored.reduce((n, s) => n + s.logprob! * span(s), 0) / scored.reduce((n, s) => n + span(s), 0);
  return mean < -1;
}

/**
 * Speech the service heard but isn't sure of: good enough to show, not to trust. Its words may be
 * misheard ("Hazaru", "da wali si peli"), so the user is asked to check them.
 */
export function shakySpeech(t: Transcript): boolean {
  const scored = t.segments.filter((s) => typeof s.logprob === "number");
  if (!scored.length) return false;
  const span = (s: Segment) => Math.max(0.1, s.end - s.start);
  const total = scored.reduce((n, s) => n + span(s), 0);
  const mean = scored.reduce((n, s) => n + s.logprob! * span(s), 0) / total;
  const unsure = scored.filter((s) => s.logprob! < -0.8).reduce((n, s) => n + span(s), 0) / total;
  return mean < -0.55 || unsure >= 0.3;
}

/** Whisper's average log-probability over the speech, by time; null when it gave none. */
export function meanLogprob(t: Transcript): number | null {
  const scored = t.segments.filter((s) => typeof s.logprob === "number");
  if (!scored.length) return null;
  const span = (s: Segment) => Math.max(0.1, s.end - s.start);
  return scored.reduce((n, s) => n + s.logprob! * span(s), 0) / scored.reduce((n, s) => n + span(s), 0);
}

/**
 * On Auto, whether the Hindi reading of a voice note is the right one. Whisper often takes Hinglish
 * for English and writes rough English words for it; read as Hindi, it is written in Devanagari.
 * The Hindi reading wins when the Auto one already had Hindi words in it, or when Whisper is
 * clearly surer of the Hindi words than of the English ones. Real English read as Hindi scores
 * lower, so it stays English.
 */
export function preferHindi(auto: Transcript, hindi: Transcript, saysHindi: boolean): boolean {
  const letters = hindi.text.match(/\p{L}/gu)?.length ?? 0;
  const deva = hindi.text.match(/[\u0900-\u097F]/g)?.length ?? 0;
  if (!letters || deva / letters < 0.5) return false;
  if (saysHindi) return true;
  const a = meanLogprob(auto);
  const h = meanLogprob(hindi);
  return a !== null && h !== null && h > a + 0.1;
}

const COMMON_SHORT = /^(?:a|i|o|an|am|as|at|be|by|do|go|he|hi|if|in|is|it|me|my|no|of|ok|on|or|so|to|up|us|we|ya|ye|yo|ka|ki|ke|ko|se|hai|ho|na|ne|ji|bhi|ek|do|par|pe|toh|to|aur|kya|kab|tak|mein|main|hum|aap|yeh|woh|sab|jo|ab|kal|din|rs|k)$/i;

/**
 * Text that doesn't read like English or Hinglish: many words with no vowel, runs of one letter,
 * or mostly one- and two-letter fragments ("pandr heja ar", "da wali si peli" is not caught; the
 * service's own doubt is the main signal, see shakySpeech).
 */
export function looksGarbled(text: string): boolean {
  const words = text.match(/\p{L}+/gu) ?? [];
  if (words.length < 4) return false;
  const odd = words.filter((w) => (w.length >= 3 && !/[aeiouyAEIOUY\u0900-\u097F]/.test(w)) || /(\p{L})\1\1/u.test(w) || (w.length <= 2 && !COMMON_SHORT.test(w)));
  return odd.length / words.length >= 0.3;
}

/**
 * Keeps only what was really heard. Drops stretches Whisper doubts, and returns null when
 * nothing real is left: the whole text is a stock subtitle line, or only repeats a demo line.
 * Better to ask the user to try again than to fill a brief with invented words.
 */
export function keepHeard(t: Transcript, demo: readonly string[] | string = []): Transcript | null {
  const segments = t.segments.filter((s) => !doubtful(s));
  if (t.segments.length && segments.length === 0) return null;
  const text = t.segments.length ? segmentsToText(segments) : t.text.trim();
  const flat = norm(text);
  if (!flat) return null;
  if (STOCK_LINES.includes(flat)) return null;
  if (echoesDemo(text, typeof demo === "string" ? [demo] : demo)) return null;
  const keptWords = segments.length === t.segments.length ? t.words : t.words.filter((w) => segments.some((s) => w.start >= s.start - 0.05 && w.start <= s.end + 0.05));
  return { ...t, text, segments, words: keptWords };
}
