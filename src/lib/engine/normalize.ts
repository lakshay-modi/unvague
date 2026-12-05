import type { Receipt, SourceDoc } from "./types";

/** Character-level normalisation that keeps one output char per input char where possible. */
function normChar(ch: string): string {
  const map: Record<string, string> = {
    "‘": "'",
    "’": "'",
    "‚": "'",
    "‛": "'",
    "“": '"',
    "”": '"',
    "„": '"',
    "–": "-",
    "—": "-",
    "−": "-",
    " ": " ",
  };
  return (map[ch] ?? ch).toLowerCase();
}

export interface NormalizedText {
  text: string;
  /** map[i] = index in the original string of normalized char i */
  map: number[];
}

/** Lowercase, unify quotes and dashes, collapse whitespace. Keeps an index map back to the original. */
export function normalizeWithMap(input: string): NormalizedText {
  const src = input.normalize("NFC");
  let out = "";
  const map: number[] = [];
  let lastWasSpace = true;
  for (let i = 0; i < src.length; i++) {
    const c = normChar(src[i]);
    if (/\s/.test(c)) {
      if (lastWasSpace) continue;
      out += " ";
      map.push(i);
      lastWasSpace = true;
    } else {
      out += c;
      map.push(i);
      lastWasSpace = false;
    }
  }
  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    map.pop();
  }
  return { text: out, map };
}

export function normalize(input: string): string {
  return normalizeWithMap(input).text;
}

function trimQuote(q: string): string {
  return q
    .trim()
    .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "")
    .replace(/^[\s.,;:!?-]+|[\s.,;:!?-]+$/g, "")
    .trim();
}

function pageFor(doc: SourceDoc, start: number): number | undefined {
  if (!doc.pages) return undefined;
  return doc.pages.find((p) => start >= p.start && start < p.end)?.page;
}

/**
 * The quote checker: a quote is accepted only if it appears in one of the sources,
 * ignoring case, curly vs straight quotes and extra spaces. Quotes with "..." are
 * accepted only if every part appears, in order, within 300 characters.
 */
export function findQuote(sources: SourceDoc[], rawQuote: string): Receipt | null {
  const quote = trimQuote(rawQuote);
  if (quote.length < 2) return null;
  const parts = quote
    .split(/\.\.\.|…/)
    .map((p) => normalize(trimQuote(p)))
    .filter((p) => p.length > 0);
  if (parts.length === 0) return null;

  for (const doc of sources) {
    const n = normalizeWithMap(doc.text);
    let from = 0;
    let firstIdx = -1;
    let lastEnd = -1;
    let ok = true;
    for (const part of parts) {
      const idx = n.text.indexOf(part, from);
      if (idx === -1 || (firstIdx !== -1 && idx - lastEnd > 300)) {
        ok = false;
        break;
      }
      if (firstIdx === -1) firstIdx = idx;
      lastEnd = idx + part.length;
      from = lastEnd;
    }
    if (!ok || firstIdx === -1) continue;
    const start = n.map[firstIdx];
    const end = n.map[lastEnd - 1] + 1;
    return {
      quote: doc.text.slice(start, end),
      sourceId: doc.id,
      start,
      end,
      page: pageFor(doc, start),
    };
  }
  return null;
}
