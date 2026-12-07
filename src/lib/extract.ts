"use client";
import { cleanWhatsApp } from "./whatsapp";

import type { SourceDoc, SourceKind, SourcePage } from "./engine/types";

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.docx,.txt,.md,image/*,application/pdf";

export function kindOf(file: File): SourceKind | null {
  const n = file.name.toLowerCase();
  if (file.type === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/.test(n)) return "image";
  if (n.endsWith(".docx")) return "docx";
  if (file.type.startsWith("text/") || /\.(txt|md|csv)$/.test(n)) return "txt";
  return null;
}

type Progress = (message: string) => void;

async function ocrImage(source: Blob | HTMLCanvasElement, onProgress?: Progress): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(["eng", "hin"], 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(`Reading text ${Math.round(m.progress * 100)}%`);
    },
  });
  try {
    const { data } = await worker.recognize(source);
    return data.text.replace(/\n{3,}/g, "\n\n").trim();
  } finally {
    await worker.terminate();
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

export async function extractFile(file: File, id: string, onProgress?: Progress): Promise<SourceDoc> {
  const kind = kindOf(file);
  if (!kind) throw new Error("This file type is not supported. Use PDF, image, Word (.docx) or text files.");
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is larger than 10 MB.");
  if (kind === "pdf") {
    const { text, pages } = await extractPdf(file, onProgress);
    return { id, name: file.name, kind, text, pages };
  }
  if (kind === "image") {
    onProgress?.("Reading text from the image");
    return { id, name: file.name, kind, text: await ocrImage(file, onProgress) };
  }
  if (kind === "docx") return { id, name: file.name, kind, text: await extractDocx(file) };
  const raw = (await file.text()).trim();
  // Exported WhatsApp chats (.txt): keep the messages, drop timestamps, names and system lines.
  return { id, name: file.name, kind, text: cleanWhatsApp(raw)?.text ?? raw };
}
