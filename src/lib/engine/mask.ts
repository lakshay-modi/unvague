export interface MaskResult {
  text: string;
  map: Record<string, string>;
}

const PATTERNS: { label: string; re: RegExp }[] = [
  { label: "EMAIL", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // UPI IDs like name@okaxis (checked after emails, which need a dot in the domain)
  { label: "UPI", re: /\b[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}\b/g },
  // Indian and international phone numbers
  { label: "PHONE", re: /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}\b/g },
];

/** Replace emails, UPI IDs and phone numbers with placeholders before text leaves the browser. */
export function maskText(input: string, existing: Record<string, string> = {}): MaskResult {
  const map: Record<string, string> = { ...existing };
  const reverse = new Map(Object.entries(map).map(([k, v]) => [v, k]));
  const counters: Record<string, number> = {};
  for (const key of Object.keys(map)) {
    const m = key.match(/^\[(\w+)_(\d+)\]$/);
    if (m) counters[m[1]] = Math.max(counters[m[1]] ?? 0, Number(m[2]));
  }
  let text = input;
  for (const { label, re } of PATTERNS) {
    text = text.replace(re, (match) => {
      const digits = match.replace(/\D/g, "");
      if (label === "PHONE" && (digits.length < 10 || digits.length > 13)) return match;
      if (/^\[\w+_\d+\]$/.test(match)) return match;
      const known = reverse.get(match);
      if (known) return known;
      counters[label] = (counters[label] ?? 0) + 1;
      const ph = `[${label}_${counters[label]}]`;
      map[ph] = match;
      reverse.set(match, ph);
      return ph;
    });
  }
  return { text, map };
}

export function unmaskText(input: string, map: Record<string, string>): string {
  return input.replace(/\[(EMAIL|UPI|PHONE)_\d+\]/g, (ph) => map[ph] ?? ph);
}
