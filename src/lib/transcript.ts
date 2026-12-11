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

/** Whisper's verbose answer (Groq and Cloudflare both use this shape) → our segments. */
export function readSegments(raw: unknown): { text: string; segments: Segment[]; duration?: number } {
  const r = (raw ?? {}) as { text?: unknown; segments?: unknown; duration?: unknown; transcription_info?: { duration?: unknown } };
  const segments: Segment[] = Array.isArray(r.segments)
    ? r.segments
        .map((s: { start?: unknown; end?: unknown; text?: unknown }) => ({
          start: Number(s.start) || 0,
          end: Number(s.end) || 0,
          text: typeof s.text === "string" ? s.text : "",
        }))
        .filter((s) => s.text.trim())
    : [];
  const whole = typeof r.text === "string" ? r.text.trim() : "";
  const duration = Number(r.duration ?? r.transcription_info?.duration) || undefined;
  if (segments.length === 0 && whole) return { text: whole, segments: [{ start: 0, end: duration ?? 0, text: whole }], duration };
  return { text: segmentsToText(segments), segments, duration };
}
