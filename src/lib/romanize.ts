/**
 * Hindi speech on Auto is shown in English letters (Hinglish), the way clients type it. The AI
 * only changes the script; these checks make sure it didn't change what was said.
 */

export const DEVANAGARI = /[\u0900-\u097F]/;

const DIGITS: Record<string, string> = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };
const numbersIn = (t: string) => (t.replace(/[०-९]/g, (d) => DIGITS[d]).replace(/(\d),(\d)/g, "$1$2").match(/\d+/g) ?? []).join(" ");
const wordCount = (t: string) => (t.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).length;

/** True when `latin` is a faithful romanisation of `hindi`: same numbers, about the same words, no Devanagari left. */
export function faithfulRomanisation(hindi: string, latin: string): boolean {
  if (!latin.trim() || DEVANAGARI.test(latin)) return false;
  if (numbersIn(hindi) !== numbersIn(latin)) return false;
  const a = wordCount(hindi);
  const b = wordCount(latin);
  return b >= Math.floor(a * 0.6) && b <= Math.ceil(a * 1.6) + 1;
}
