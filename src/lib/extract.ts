"use client";
import { modelLooksWhole } from "./ocr-cache";
import { cleanWhatsApp } from "./whatsapp";

import type { SourceDoc, SourceKind, SourcePage } from "./engine/types";
import { AUDIO_ACCEPT, isAudio, MAX_AUDIO_BYTES, readSegments } from "./transcript";
import { checkSpeech, SPEECH_MESSAGES, type SpeechCheck } from "./vad";

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ACCEPT = `.pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md,image/*,application/pdf,${AUDIO_ACCEPT}`;

export function kindOf(file: File): SourceKind | null {
  const n = file.name.toLowerCase();
  if (file.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/.test(n)) return "image";
  if (isAudio(n, file.type)) return "audio";
  if (n.endsWith(".docx")) return "docx";
  if (file.type.startsWith("text/") || /\.(txt|md|csv)$/.test(n)) return "txt";
  return null;
}

type Progress = (message: string) => void;

const OCR_LANGS = ["eng", "hin"];
/** Loading the reader (about 7 MB, once) on a slow connection, and reading one image. */
const OCR_LOAD_MS = 60_000;
const OCR_READ_MS = 60_000;
/** Longer sides are scaled down first: the same text for a fraction of the memory on a phone. */
const OCR_MAX_SIDE = 3000;

/** The text reader itself didn't load (its engine or language models): not the image's fault. */
class OcrLoadError extends Error {}

/** Drops a cached language model that was cut short, so it is downloaded again (see modelLooksWhole). */
async function dropBrokenModels(): Promise<void> {
  try {
    const { del, get } = await import("idb-keyval");
    await Promise.all(
      OCR_LANGS.map(async (lang) => {
        const key = `./${lang}.traineddata`;
        const data = await get(key);
        if (data !== undefined && !modelLooksWhole(data)) await del(key);
      }),
    );
  } catch {
    /* no storage here: nothing cached to check */
  }
}

function within<T>(work: Promise<T>, ms: number, late: () => Error): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(late()), ms);
    work.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function fitForOcr(image: Blob): Promise<Blob | HTMLCanvasElement> {
  if (typeof createImageBitmap !== "function") return image;
  try {
    const bmp = await createImageBitmap(image);
    const scale = OCR_MAX_SIDE / Math.max(bmp.width, bmp.height);
    if (scale >= 1) {
      bmp.close();
      return image;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return image;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return canvas;
  } catch {
    return image;
  }
}

async function ocrOnce(source: Blob | HTMLCanvasElement, onProgress: Progress | undefined, fresh: boolean): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const starting = createWorker(OCR_LANGS, 1, {
    // "refresh": download the models again instead of using the copy cached on this device.
    cacheMethod: fresh ? "refresh" : "write",
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(`Reading text ${Math.round(m.progress * 100)}%`);
    },
  });
  let worker: Awaited<typeof starting>;
  try {
    worker = await within(starting, OCR_LOAD_MS, () => new OcrLoadError("The text reader took too long to load."));
  } catch (e) {
    starting.then((w) => w.terminate()).catch(() => {});
    throw e instanceof OcrLoadError ? e : new OcrLoadError(String(e));
  }
  try {
    const { data } = await within(worker.recognize(source), OCR_READ_MS, () => new Error("Reading the image took too long."));
    return fixOcrText(data.text);
  } finally {
    await worker.terminate();
  }
}

/** OCR's usual slips: a lone "|" between words is the word "I" ("| need a website"). */
export function fixOcrText(text: string): string {
  return text
    .replace(/(^|[\s"“(])\|(?=\s+[A-Za-z])/gm, "$1I")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Reads the text in an image on this device. A cut-off cached model used to hang or fail every
 * read until the browser's storage was cleared; now such a model is dropped first, each attempt
 * has a time limit, and a failed attempt is retried once with the models downloaded afresh.
 */
async function ocrImage(source: Blob | HTMLCanvasElement, onProgress?: Progress): Promise<string> {
  await dropBrokenModels();
  const input = source instanceof Blob ? await fitForOcr(source) : source;
  try {
    return await ocrOnce(input, onProgress, false);
  } catch {
    onProgress?.("Trying again");
    return await ocrOnce(input, onProgress, true);
  }
}

async function extractPdf(file: File, onProgress?: Progress): Promise<{ text: string; pages: SourcePage[] }> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  let text = "";
  const pages: SourcePage[] = [];
  const maxPages = Math.min(doc.numPages, 30);
  for (let p = 1; p <= maxPages; p++) {
    onProgress?.(`Reading page ${p} of ${maxPages}`);
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let pageText = "";
    for (const it of content.items as { str?: string; hasEOL?: boolean }[]) {
      if (typeof it.str !== "string") continue;
      pageText += it.str + (it.hasEOL ? "\n" : " ");
    }
    pageText = pageText.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim();

    if (pageText.length < 20 && p <= 3) {
      // Scanned page: render it and read it with OCR.
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
      pageText = await ocrImage(canvas, onProgress);
    }
    const start = text.length;
    text += pageText + "\n\n";
    pages.push({ page: p, start, end: text.length });
  }
  return { text: text.trim(), pages };
}

async function extractDocx(file: File): Promise<string> {
  // @ts-expect-error - mammoth's browser build has no type declarations
  const mammoth = await import("mammoth/mammoth.browser");
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return String(result.value).replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Voice note → transcript with timings. The audio goes to our server only to be passed to the
 * speech service; it is never stored there. The recording stays in this browser for replay.
 */
export type SpokenLanguage = "auto" | "hi" | "en";

async function transcribe(file: File, language: SpokenLanguage, onProgress?: Progress): Promise<Pick<SourceDoc, "text" | "segments" | "words" | "duration" | "language" | "doubtful">> {
  onProgress?.("Listening to the voice note");
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("language", language);
  let res: Response;
  try {
    res = await fetch("/api/transcribe", { method: "POST", body: form });
  } catch {
    throw new Error("Couldn’t reach the speech service. Type or paste the message instead.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Couldn’t read this voice note. Type or paste the message instead.");
  const { text, segments, words, duration, language: heard } = readSegments(data);
  return { text, segments, words, duration, language: heard, ...(data.doubtful ? { doubtful: true } : {}) };
}

/** Recordings past this size are long enough to be real speech; decoding them all would cost a lot of memory. */
const CHECK_UP_TO_BYTES = 1.5 * 1024 * 1024;

/**
 * Listens for speech before anything is sent: a silent clip, a beep or a hum is stopped here,
 * because the speech service can invent words for it. Null when the browser can't decode the
 * file; the server then makes its own checks.
 */
export async function speechIn(file: Blob): Promise<SpeechCheck | null> {
  if (file.size > CHECK_UP_TO_BYTES) return null;
  try {
    const w = window as Window & { webkitOfflineAudioContext?: typeof OfflineAudioContext };
    const Ctx = window.OfflineAudioContext ?? w.webkitOfflineAudioContext;
    if (!Ctx) return null;
    // Decoding into a 16 kHz context resamples the note: plenty for speech, light on memory.
    const audio = await new Ctx(1, 1, 16000).decodeAudioData(await file.arrayBuffer());
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const ch = audio.getChannelData(c);
      for (let i = 0; i < ch.length; i++) mono[i] += ch[i] / audio.numberOfChannels;
    }
    return checkSpeech(mono, audio.sampleRate);
  } catch {
    return null;
  }
}

export async function extractFile(file: File, id: string, onProgress?: Progress, language: SpokenLanguage = "auto"): Promise<SourceDoc> {
  const kind = kindOf(file);
  if (!kind) throw new Error("This file type is not supported. Use PDF, image, Word (.docx), text or audio files.");
  if (kind === "audio") {
    if (file.size > MAX_AUDIO_BYTES) throw new Error("Voice notes can be up to 4 MB.");
    onProgress?.("Listening for speech");
    const heard = await speechIn(file);
    if (heard && heard.verdict !== "speech") throw new Error(SPEECH_MESSAGES[heard.verdict]);
    return { id, name: file.name, kind, audio: file, ...(await transcribe(file, language, onProgress)) };
  }
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is larger than 10 MB.");
  // A library's own error ("Invalid PDF structure.") means nothing to the user: say what to do instead.
  try {
    if (kind === "pdf") {
      const { text, pages } = await extractPdf(file, onProgress);
      return { id, name: file.name, kind, text, pages };
    }
    if (kind === "image") {
      onProgress?.("Reading text from the image");
      return { id, name: file.name, kind, text: await ocrImage(file, onProgress) };
    }
    if (kind === "docx") return { id, name: file.name, kind, text: await extractDocx(file) };
  } catch (e) {
    const locked = e instanceof Error && /password/i.test(e.message);
    throw new Error(
      kind === "pdf"
        ? locked
          ? "This PDF is password-protected. Save a copy without the password, or paste its text."
          : "Couldn’t open this PDF. It may be damaged. Export it again, or paste its text."
        : kind === "docx"
          ? "Couldn’t open this Word file. Save it again as .docx, or paste its text."
          : e instanceof OcrLoadError
            ? "Couldn’t load the text reader (a one-time download of about 7 MB). Check your connection and try again, or paste the text."
            : "Couldn’t read text from this image. Try a clearer screenshot, or paste the text.",
    );
  }
  const raw = (await file.text()).trim();
  // Exported WhatsApp chats (.txt): keep the messages, drop timestamps, names and system lines.
  return { id, name: file.name, kind, text: cleanWhatsApp(raw)?.text ?? raw };
}
