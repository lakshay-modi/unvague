/**
 * Voice-note transcripts: helpers shared by the server route, the browser and the tests.
 * Kept free of browser and server imports.
 */

/** One stretch of speech, as the speech-to-text service returns it (times in seconds). */
export interface Segment {
  start: number;
  end: number;
  text: string;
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
type RawSegment = { start?: unknown; end?: unknown; text?: unknown; words?: unknown };

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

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
  const out: Segment[] = [{ start: seg.start, end: seg.end, text: parts[0] }];
  consume(parts[0]);
  for (const part of parts.slice(1)) {
    const prev = out[out.length - 1];
    const first = tokens(part)[0];
    const j = first ? find(first) : -1;
    if (j < 0 || inSeg[j].start <= prev.start) {
      prev.text = `${prev.text} ${part}`;
    } else {
      prev.end = inSeg[j].start;
      out.push({ start: inSeg[j].start, end: seg.end, text: part });
    }
    consume(part);
  }
  return out;
}

/** Whisper's verbose answer (Groq and Cloudflare both use this shape) → our segments. */
export function readSegments(raw: unknown): { text: string; segments: Segment[]; duration?: number } {
  const r = (raw ?? {}) as { text?: unknown; segments?: unknown; words?: unknown; duration?: unknown; transcription_info?: { duration?: unknown } };
  const rawSegs: RawSegment[] = Array.isArray(r.segments) ? r.segments : [];
  // Groq puts word timings at the top level; Cloudflare puts them inside each segment.
  const rawWords: RawWord[] = Array.isArray(r.words) ? r.words : rawSegs.flatMap((x) => (Array.isArray(x.words) ? x.words : []));
  const words = rawWords
    .map((w) => ({ word: typeof w.word === "string" ? w.word : "", start: Number(w.start) }))
    .filter((w) => w.word.trim() && Number.isFinite(w.start));
  const segments: Segment[] = rawSegs
    .map((x) => ({
      start: Number(x.start) || 0,
      end: Number(x.end) || 0,
      text: typeof x.text === "string" ? x.text.replace(/\s+/g, " ").trim() : "",
    }))
    .filter((x) => x.text)
    .flatMap((x) => splitSentences(x, words));
  const whole = typeof r.text === "string" ? r.text.trim() : "";
  const duration = Number(r.duration ?? r.transcription_info?.duration) || undefined;
  if (segments.length === 0 && whole) return { text: whole, segments: [{ start: 0, end: duration ?? 0, text: whole }], duration };
  return { text: segmentsToText(segments), segments, duration };
}
