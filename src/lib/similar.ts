/**
 * Whether two texts are the same request read twice: the same message as a PNG and a JPG, where
 * the text reader got one character different. Compared by pairs of letters (Dice), so one wrong
 * character costs a couple of pairs out of hundreds, while a different request shares few.
 */
const pairs = (t: string) => {
  const s = t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const out = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const p = s.slice(i, i + 2);
    out.set(p, (out.get(p) ?? 0) + 1);
  }
  return { out, n: Math.max(0, s.length - 1) };
};

export function textLikeness(a: string, b: string): number {
  const A = pairs(a);
  const B = pairs(b);
  if (!A.n || !B.n) return 0;
  let both = 0;
  for (const [p, k] of A.out) both += Math.min(k, B.out.get(p) ?? 0);
  return (2 * both) / (A.n + B.n);
}

/** Near enough to be one request: a few misread characters. */
export const NEAR_SAME = 0.93;

/** Every figure in order, separators ignored ("Rs.25,000" and "Rs 25000" agree). */
const figures = (t: string) => (t.match(/\d+/g) ?? []).join("");

/**
 * The same request: nearly every pair of letters alike, and the same figures. A changed date or
 * amount is never a misread copy, so both are kept and the review asks which one is right.
 */
export function nearSame(a: string, b: string): boolean {
  return !!a.trim() && !!b.trim() && figures(a) === figures(b) && textLikeness(a, b) >= NEAR_SAME;
}
