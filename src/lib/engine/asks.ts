import { TYPE_TERMS } from "./lexicon";
import type { Receipt, SourceDoc } from "./types";

/**
 * Questions the client asks the freelancer ("Can you also suggest colours?"). They aren't
 * decisions to settle: they need an answer, so the brief and the reply list them. A question that
 * only asks for the work itself ("Can you make a website for my gym?") is the request, not one of these.
 */
// Also requests aimed at the freelancer: "send me a quotation", "Kindly share your quote",
// "Aap hi colours suggest kar do", "you decide".
const ASKING = /\b(?:send|share|give|mail)\s+(?:me\s+|us\s+)?(?:a\s+|the\s+|your\s+)?(?:quote|quotation|estimate|rate card|pricing|price list)\b|\b(?:quote|quotation|estimate)\s+(?:bhejo|bhej do|bhejiye|bhej dijiye|share karo|share kijiye|de do|dijiye)\b|\b(?:aap|tum|you)\s+(?:hi\s+|yourself\s+)?(?:suggest|recommend|decide|choose|pick|dekh|bata(?:o|do|dijiye|iye|ye|na)?)\w*|\b(?:suggest|recommend)\s+(?:kar|karo|kar do|kijiye|karein|karna)\b|\b(?:your call|you decide|up to you|aapki marzi)\b|\?\s*$|^(?:can|could|will|would|do|does|did|is|are|should|shall)\s+(?:you|it|there|we|i)\b[^.!]*$|^(?:how much|what(?:'s| is| will)|when can|kya aap|aap\b[^.!]*\b(?:sakte|sakti|sakenge|karoge|karenge)\b)/i;
const ASKS_FOR_THE_WORK = /\b(?:make|build|create|design|develop|need|want|bana\w*)\b/i;

export function clientQuestions(sources: SourceDoc[]): Receipt[] {
  const out: Receipt[] = [];
  for (const doc of sources) {
    const t = doc.text;
    // Sentences end at . ! ? । or a line break; "Rs.25,000" and "2.5" stay whole.
    const stop = /[.!?।]+(?=\s|$)|\n+/g;
    let from = 0;
    let m: RegExpExecArray | null;
    const take = (start: number, end: number) => {
      const raw = t.slice(start, end);
      const lead = raw.length - raw.trimStart().length;
      const quote = raw.trim();
      if (quote.length < 6 || !ASKING.test(quote)) return;
      const work = TYPE_TERMS.some(({ pattern }) => new RegExp(pattern.source, pattern.flags.replace("g", "")).test(quote));
      if (work && ASKS_FOR_THE_WORK.test(quote)) return;
      if (out.some((o) => o.quote.toLowerCase() === quote.toLowerCase())) return;
      const at = start + lead;
      const page = doc.pages?.find((p) => at >= p.start && at < p.end)?.page;
      out.push({ quote, sourceId: doc.id, start: at, end: at + quote.length, page });
    };
    while ((m = stop.exec(t))) {
      take(from, m.index + m[0].length);
      from = m.index + m[0].length;
    }
    if (from < t.length) take(from, t.length);
  }
  return out.slice(0, 6);
}
