/**
 * Festival deadlines ("Diwali se pehle", "before Holi", "Christmas tak") resolved to real dates.
 * Lunar-calendar dates come from the Hindu Panchang for New Delhi (Astrosage 2027); add a year
 * when it is published. Eid depends on the moon, so it is marked approximate.
 */
type Festival = { name: string; pattern: string; dates: string[] | ((year: number) => string); approx?: boolean };

const FESTIVALS: Festival[] = [
  { name: "Diwali", pattern: "diwali|deepavali|dipawali", dates: ["2027-10-29"] },
  { name: "Holi", pattern: "holi", dates: ["2027-03-22"] },
  { name: "Dussehra", pattern: "dussehra|dussera|dasara|vijayadashami", dates: ["2027-10-09"] },
  { name: "Raksha Bandhan", pattern: "raksha\\s?bandhan|rakhi", dates: ["2027-08-17"] },
  { name: "Ganesh Chaturthi", pattern: "ganesh\\s?chaturthi|ganpati", dates: ["2027-09-04"] },
  { name: "Eid", pattern: "eid", dates: ["2027-03-10"], approx: true },
  { name: "Christmas", pattern: "christmas|xmas", dates: (y) => `${y}-12-25` },
  { name: "New Year", pattern: "new\\s?year", dates: (y) => `${y}-01-01` },
  { name: "Republic Day", pattern: "republic\\s?day", dates: (y) => `${y}-01-26` },
  { name: "Independence Day", pattern: "independence\\s?day", dates: (y) => `${y}-08-15` },
];

const NAMES = FESTIVALS.map((f) => f.pattern).join("|");
/** "before Diwali", "by Holi", "Diwali se pehle", "Holi tak", "Christmas ke pehle". */
export const FESTIVAL_DEADLINE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:(?:before|by|till|until|in time for|for)\\s+(?:${NAMES})|(?:${NAMES})\\s+(?:se\\s+pehle|se\\s+pahle|ke\\s+pehle|ke\\s+pahle|tak|se\\s+pehele))(?![\\p{L}\\p{N}])`,
  "iu",
);

export interface FestivalDate {
  festival: string;
  date: Date;
  approx: boolean;
}

/** Next date of the festival named in `phrase`, on or after `ref`; null when unknown. */
export function festivalDate(phrase: string, ref: Date): FestivalDate | null {
  const f = FESTIVALS.find((x) => new RegExp(`(?<![\\p{L}])(?:${x.pattern})(?![\\p{L}])`, "iu").test(phrase));
  if (!f) return null;
  const day = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const candidates =
    typeof f.dates === "function" ? [f.dates(ref.getFullYear()), f.dates(ref.getFullYear() + 1)] : f.dates;
  for (const iso of candidates) {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    if (date >= day) return { festival: f.name, date, approx: !!f.approx };
  }
  return null;
}

export function formatFestival(fd: FestivalDate): string {
  const d = fd.date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return fd.approx ? `around ${d}, depends on the moon` : d;
}
