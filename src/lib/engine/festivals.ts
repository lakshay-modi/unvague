/**
 * Festival deadlines ("Diwali se pehle", "before Holi", "Christmas tak") resolved to real dates.
 * Lunar-calendar dates come from the Hindu Panchang for New Delhi (Astrosage 2027); add a year
 * when it is published. Eid depends on the moon, so it is marked approximate.
 */
type Festival = { name: string; pattern: string; dates: string[] | ((year: number) => string); approx?: boolean };

const FESTIVALS: Festival[] = [
  { name: "Diwali", pattern: "diwali|deepavali|dipawali|दिवाली|दीवाली|दीपावली", dates: ["2027-10-29"] },
  { name: "Holi", pattern: "holi|होली", dates: ["2027-03-22"] },
  // Sharad Navratri starts nine days before Dussehra.
  { name: "Navratri", pattern: "navratri|navaratri|navratra|नवरात्रि|नवरात्र", dates: ["2027-09-30"] },
  { name: "Lohri", pattern: "lohri|लोहड़ी", dates: (y) => `${y}-01-13` },
  { name: "Makar Sankranti", pattern: "makar\\s?sankranti|sankranti|pongal|मकर संक्रांति", dates: (y) => `${y}-01-14` },
  { name: "Dussehra", pattern: "dussehra|dussera|dasara|vijayadashami|दशहरा|दशहरे|विजयादशमी", dates: ["2027-10-09"] },
  { name: "Raksha Bandhan", pattern: "raksha\\s?bandhan|rakhi|रक्षाबंधन|रक्षा बंधन|राखी", dates: ["2027-08-17"] },
  { name: "Ganesh Chaturthi", pattern: "ganesh\\s?chaturthi|ganpati|गणेश चतुर्थी|गणपति", dates: ["2027-09-04"] },
  { name: "Eid", pattern: "eid|ईद", dates: ["2027-03-10"], approx: true },
  { name: "Valentine's Day", pattern: "valentine['’]?s?(?:\\s+day)?|वैलेंटाइन", dates: (y) => `${y}-02-14` },
  { name: "Christmas", pattern: "christmas|xmas|क्रिसमस", dates: (y) => `${y}-12-25` },
  { name: "New Year", pattern: "new\\s?year|नया साल|नए साल", dates: (y) => `${y}-01-01` },
  { name: "Republic Day", pattern: "republic\\s?day|गणतंत्र दिवस", dates: (y) => `${y}-01-26` },
  { name: "Independence Day", pattern: "independence\\s?day|स्वतंत्रता दिवस", dates: (y) => `${y}-08-15` },
];

const NAMES = FESTIVALS.map((f) => f.pattern).join("|");
/** "before Diwali", "by Holi", "Diwali se pehle", "Holi tak", "Christmas ke pehle". */
/** "actually", "I mean", "sorry": the client correcting what they just said. */
export const CORRECTION = "actually|i mean|sorry|no wait|wait|correction|rather|or rather|make (?:it|that)|change (?:it|that) to|scratch that|matlab|nahi nahi|nahi|nahin|no";
export const FESTIVAL_DEADLINE = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(?:(?:before|by|till|until|in time for|for)\\s+(?:${NAMES})|(?:${NAMES})\\s+(?:se\\s+pehle|se\\s+pahle|ke\\s+pehle|ke\\s+pahle|tak|se\\s+pehele|से\\s+पहले|से\\s+पेहले|के\\s+पहले|तक))(?:(?:\\s+(?:chahiye|chaiye|hai|hona|ho jaye|please|pls|ready|needed|done))?,?\\s*(?:(?:${CORRECTION}),?\\s*)+(?:(?:before|by|till|until)\\s+)?(?:${NAMES})(?:\\s+(?:se\\s+pehle|se\\s+pahle|ke\\s+pehle|ke\\s+pahle|tak|se\\s+pehele))?)?(?![\\p{L}\\p{M}\\p{N}])`,
  "iu",
);

export interface FestivalDate {
  festival: string;
  date: Date;
  approx: boolean;
  /** "before Diwali, actually Navratri": the client changed it; this is the latest. */
  updated?: boolean;
}

/** Next date of the festival named in `phrase`, on or after `ref`; null when unknown. */
export function festivalDate(phrase: string, ref: Date): FestivalDate | null {
  // The festival named first, unless the client corrected it ("…, actually Navratri"): then the last.
  const named = FESTIVALS.map((x) => ({ x, at: new RegExp(`(?<![\\p{L}\\p{M}])(?:${x.pattern})(?![\\p{L}\\p{M}])`, "iu").exec(phrase)?.index ?? -1 }))
    .filter((n) => n.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (!named.length) return null;
  const updated = named.length > 1 && new RegExp(`\\b(?:${CORRECTION})\\b`, "i").test(phrase.slice(named[0].at, named[named.length - 1].at));
  const f = (updated ? named[named.length - 1] : named[0]).x;
  const day = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const candidates =
    typeof f.dates === "function" ? [f.dates(ref.getFullYear()), f.dates(ref.getFullYear() + 1)] : f.dates;
  for (const iso of candidates) {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    if (date >= day) return { festival: f.name, date, approx: !!f.approx, ...(updated ? { updated } : {}) };
  }
  return null;
}

export function formatFestival(fd: FestivalDate): string {
  const d = fd.date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return fd.approx ? `around ${d}, depends on the moon` : d;
}
