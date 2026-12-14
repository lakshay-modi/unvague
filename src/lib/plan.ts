import { deliverableName, sentenceCase, type Brief } from "./engine/brief";
import { resolveDeadline } from "./engine/values";
import type { ProjectType, Question, Variant } from "./engine/types";

/**
 * Build Timeline: turns the confirmed brief into a phase-by-phase work plan.
 * Rules that keep the "nothing guessed" promise:
 *  - only confirmed deliverables are scheduled; open decisions are listed as blockers;
 *  - without a confirmed deadline there is no fit check, only durations and dates from the start day;
 *  - hours are the builder's estimate, editable, never presented as the client's words.
 */

export interface PlanSettings {
  start: string; // yyyy-mm-dd
  hoursPerWeek: number;
  hours: Record<string, number>; // row id → hours the builder set
}

export interface PlanRow {
  id: string;
  label: string;
  hours: number;
  start: Date;
  end: Date;
  build: boolean;
}

export interface PlanResult {
  rows: PlanRow[];
  totalHours: number;
  end: Date;
  deadline: Date | null;
  /** The request gives several deadlines: all of them. The plan checks against the earliest until the client says which. */
  deadlines?: Date[];
  fit: { ok: boolean; days: number; neededHoursPerWeek: number } | null;
  /** Rows that finish after the deadline: the overrun, phase by phase. */
  late: string[];
  /** Waiting on the client, in question order. */
  blocked: { label: string; question: number | null; ask: string }[];
}

type Template = { phases: [string, string, number][]; deliverable: number; feature: number; after: [string, string, number][] };

const T = (names: [string, string, string, string, string], h: [number, number, number, number, number, number, number]): Template => ({
  // No third name: the setup is part of the framework phase, never a second phase beside it.
  phases: names[2]
    ? [
        ["scope", names[0], h[0]],
        ["frame", names[1], h[1]],
        ["setup", names[2], h[2]],
      ]
    : [
        ["scope", names[0], h[0]],
        ["frame", names[1], h[1] + h[2]],
      ],
  deliverable: h[3],
  feature: h[4],
  after: [
    ["test", names[3], h[5]],
    ["handover", names[4], h[6]],
  ],
});

const TEMPLATES: Record<ProjectType, Template> = {
  website: T(["Outline and scope sign-off", "Framework and architecture", "", "Testing and client review", "Hosting and handover"], [4, 6, 4, 12, 8, 6, 3]),
  mobile_app: T(["Outline and scope sign-off", "Framework and architecture", "", "Testing and client review", "Store release and handover"], [6, 10, 6, 24, 12, 12, 6]),
  branding: T(["Outline and scope sign-off", "Research and direction", "Moodboard and tools", "Revisions and client review", "Final files and handover"], [3, 6, 2, 10, 6, 6, 2]),
  content: T(["Outline and scope sign-off", "Content plan and calendar", "Templates and setup", "Client review", "Delivery and handover"], [2, 4, 2, 6, 4, 3, 1]),
  other: T(["Outline and scope sign-off", "Framework and approach", "Tools and setup", "Testing and client review", "Handover"], [4, 6, 4, 10, 6, 6, 3]),
};

/** Design only ("no development, only design"): research, wireframes, UI and handoff, never a build or release. */
const DESIGN_ONLY: Template = {
  phases: [
    ["scope", "Outline and scope sign-off", 3],
    ["research", "Research", 6],
    ["wireframes", "Wireframes", 10],
  ],
  deliverable: 16,
  feature: 6,
  after: [
    ["review", "Client review and revisions", 6],
    ["handoff", "Design handoff", 3],
  ],
};

/** A printed piece: layout, design, proofing and print-ready files. */
const PRINT: Template = {
  phases: [
    ["scope", "Outline and scope sign-off", 2],
    ["layout", "Layout and content", 3],
  ],
  deliverable: 6,
  feature: 2,
  after: [
    ["review", "Proofing and client review", 3],
    ["files", "Print-ready files", 1],
  ],
};

/** Below this share of points the client said something about, there is too little to plan: ask first. */
export const PLAN_MIN_CLARITY = 0.25;

/**
 * Enough to plan: the client named what to make, and said something about at least a quarter of
 * the points. Two clashing budgets still count as said (the plan flags the clash); "something nice
 * for my business" does not.
 */
export function canPlan(analysis: { clarity: { total: number }; items: { status: string; decisionKey: string }[] }): boolean {
  const said = new Set(analysis.items.filter((i) => i.status === "confirmed").map((i) => i.decisionKey));
  const total = Math.max(analysis.clarity.total, 1);
  return said.has("deliverable") && said.size / total >= PLAN_MIN_CLARITY;
}

export function defaultSettings(today = new Date()): PlanSettings {
  return { start: toISO(today), hoursPerWeek: 20, hours: {} };
}

/**
 * A short, clean name for a plan row: the thing, not the client's sentence. "A logo for my bakery
 * Sweet Crumbs" → "Logo", "Only UI/UX in Figma" → "UI/UX", "website for my dental clinic: Home" → "Website".
 */
export function phaseName(raw: string): string {
  let t = raw.trim().replace(/[“”"']/g, "");
  t = t.replace(/:.*$/, "");
  t = t.replace(/\s+(?:for|with|of|in|on|by|before|within|that|which|where|so|to)\b.*$/i, "");
  t = t.replace(/\b(?:only|just|please|pls|simple|basic|new|a|an|the|my|our|your|some|clickable)\b\s*/gi, "");
  t = t.replace(/\s+/g, " ").trim();
  return t ? sentenceCase(t) : sentenceCase(raw.trim());
}

/** How many pages the brief gives ("5 pages", "four pages", or a list "Home, About, Contact"); null when unknown. */
export function pagesIn(brief: Brief): number | null {
  const v = brief.fields.find((f) => f.key === "scope" && f.status !== "tbc")?.value ?? "";
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
  const n = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)[- ]?(?:pages?|screens?|sections?)\b/i.exec(v);
  if (n) return Number(n[1]) || words[n[1].toLowerCase()] || null;
  // Only the pages named, never a feature written beside them ("Contact Us, contact form").
  // Items in brackets are parts of one page: "Services (Audit, Taxation, GST Advisory)" is one page.
  let flat = v;
  while (/\([^()]*\)|\[[^[\]]*\]/.test(flat)) flat = flat.replace(/\s*(?:\([^()]*\)|\[[^[\]]*\])/g, "");
  const list = flat.split(/\s*(?:,|\band\b|\baur\b|&|\/)\s*/i).filter((x) => /\p{L}/u.test(x) && !/\b(?:form|booking|payments?|login|chat|whatsapp|button|map|integration)\b/i.test(x));
  return list.length >= 2 ? list.length : null;
}

/** Work that needs a real architecture: shops, payments, logins, bookings, dashboards. A brochure site doesn't. */
const COMPLEX = /\b(?:online store|e-?commerce|payments?|checkout|login|user accounts?|sign ?up|booking|bookings|appointments?|admin|dashboard|membership|subscriptions?|cart|inventory|multi-?vendor|api|integration)\b/i;

export function buildPlan(brief: Brief, questions: Question[], type: ProjectType, settings: PlanSettings, refDate = new Date(), variant?: Variant): PlanResult {
  const design = variant === "design";
  const print = variant === "print";
  const t = design ? DESIGN_ONLY : print ? PRINT : (TEMPLATES[type] ?? TEMPLATES.other);
  // One row per deliverable, with a short clean name, never the same one twice ("Website" and "website").
  const seen = new Set<string>();
  const made = brief.deliverables
    .map((d) => ({ d, name: phaseName(deliverableName(d)) }))
    .filter(({ name }) => {
      const k = name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  const pages = pagesIn(brief);
  // Only what the client asked for: an example in an open question ("booking, payments?") is not.
  const everything = [...brief.deliverables.map((d) => d.summary ?? d.text), ...brief.fields.filter((f) => f.status !== "tbc").map((f) => f.value)].join("\n");
  const complex = COMPLEX.test(everything);
  // A website: a design phase before the build, then ONE setup phase: "Tech setup" for a brochure
  // site, "Framework and architecture" (which includes the setup) when it has a shop, logins or
  // bookings. Never both. Build hours grow with the pages.
  const website = type === "website" && !design;
  const phases = website
    ? [
        ["scope", "Outline and scope sign-off", 4] as [string, string, number],
        ["design", pages ? `Design: ${pages} pages` : "Design: key pages", pages ? Math.max(6, 2 + pages * 2) : 8] as [string, string, number],
        complex ? (["frame", "Framework and architecture", 10] as [string, string, number]) : (["setup", "Tech setup", 4] as [string, string, number]),
      ]
    : t.phases;
  const buildHours = website && pages ? Math.max(t.deliverable, pages * 5) : t.deliverable;
  const builds = design
    ? // Design only: the screens are designed once, not once per name the client used for them.
      [{ id: "build-design", label: pages ? `UI design: ${pages} screens` : "UI design: all screens", hours: t.deliverable + Math.max(0, (pages ?? 0) - 8) * 1.5 + made.filter(({ d }) => d.key === "features").length * 3, build: true }]
    : made.map(({ d, name }) => ({
        id: `build-${d.id}`,
        label: `${print || type === "branding" ? "Design" : "Build"}: ${name}`,
        hours: d.key === "features" ? t.feature : buildHours,
        build: true,
      }));
  const base: { id: string; label: string; hours: number; build: boolean }[] = [
    ...phases.map(([id, label, h]) => ({ id, label, hours: h, build: false })),
    ...builds,
    ...t.after.map(([id, label, h]) => ({ id, label, hours: h, build: false })),
  ];

  const hpw = Math.max(1, settings.hoursPerWeek || 1);
  const perDay = hpw / 5;
  const start = fromISO(settings.start) ?? refDate;
  let cum = 0;
  const rows: PlanRow[] = base.map((r) => {
    const hours = Math.max(0, settings.hours[r.id] ?? r.hours);
    const s = addWorkingDays(start, Math.floor(cum / perDay));
    cum += hours;
    const e = addWorkingDays(start, Math.max(0, Math.ceil(cum / perDay) - 1));
    return { ...r, hours, start: s, end: e < s ? s : e };
  });
  const end = rows.length ? rows[rows.length - 1].end : start;

  // The confirmed deadline as a real date: from the brief ("10 din me" → 22 Dec), or from the
  // words the user typed into the brief themselves.
  const dl = brief.fields.find((f) => f.key === "deadline");
  // Two deadlines in one request ("15 Jan" for one job, "20 Dec" for another): never report a fit
  // against the later one. Check against the earliest until the client says which applies.
  const several = (dl?.conflictDates ?? []).map(fromISO).filter((d): d is Date => !!d).sort((a, b) => +a - +b);
  const deadline =
    several.length > 1
      ? several[0]
      : !dl || dl.status === "tbc" || !dl.value.trim()
        ? null
        : (dl.status === "confirmed" && dl.date ? fromISO(dl.date) : null) ?? resolveDeadline(dl.value, refDate)?.date ?? null;

  let fit: PlanResult["fit"] = null;
  if (deadline) {
    const available = workingDaysBetween(start, deadline);
    const ok = end <= deadline;
    // Working days strictly after one date, up to and including the other: due Sun 20 Dec,
    // done Tue 22 Dec is late by Mon and Tue, 2 working days.
    const days = ok ? workingDaysAfter(end, deadline) : workingDaysAfter(deadline, end);
    fit = { ok, days, neededHoursPerWeek: available > 0 ? Math.ceil((cum / available) * 5) : Infinity };
  }

  const late = deadline ? rows.filter((r) => r.end > deadline).map((r) => r.id) : [];

  // Waiting on the client: open topics that still have a question to send. A question the user
  // removed means they chose not to ask, so its topic isn't waited on either.
  const blocked = brief.fields
    .filter((f) => f.status === "tbc" && f.key !== "deadline")
    .map((f) => {
      // The question about this very point: "Domain and hosting" is never the Go deeper devices
      // question that shares its decision ("platform").
      const own = questions.findIndex((q) => (q.point ?? q.decisionKey) === f.key);
      const i = own >= 0 ? own : questions.findIndex((q) => q.decisionKey === f.key && !q.point?.startsWith("deep:"));
      return { label: f.label, question: i >= 0 ? (questions[i].n ?? i + 1) : null, ask: i >= 0 ? questions[i].text : "" };
    })
    .filter((b) => b.question !== null)
    .sort((a, b) => (a.question ?? 99) - (b.question ?? 99));

  return { rows, totalHours: cum, end, deadline, ...(several.length > 1 ? { deadlines: several } : {}), fit, late, blocked };
}

/* ---------------- Exports ---------------- */

export function planToText(title: string, p: PlanResult): string {
  const f = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(p.rows[0] && d.getFullYear() !== p.rows[0].start.getFullYear() ? { year: "numeric" } : {}) });
  const lines = [`WORK PLAN · ${title}`, "(My estimate, not the client's words)", ""];
  for (const r of p.rows) lines.push(`${f(r.start)} – ${f(r.end)}  ${r.label}  (${r.hours} h)`);
  lines.push("", `Total: ${p.totalHours} h · finishes ${f(p.end)}`);
  if (p.deadline && p.fit) lines.push(p.fit.ok ? `Fits the deadline (${f(p.deadline)}) with ${p.fit.days} working days to spare.` : `Misses the deadline (${f(p.deadline)}) by ${p.fit.days} working days.`);
  if (!p.deadline) lines.push("Deadline not confirmed yet, so there is no fit check.");
  if (p.blocked.length) {
    lines.push("", "Waiting on the client:");
    for (const b of p.blocked) lines.push(`- ${b.label}${b.question ? ` (question ${b.question})` : ""}`);
  }
  return lines.join("\n");
}

/** A standard .ics calendar file: one all-day event per phase. Opens in Google Calendar, Outlook and Apple Calendar. */
export function planToIcs(title: string, p: PlanResult): string {
  const d = (x: Date) => toISO(x).replace(/-/g, "");
  const next = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1);
  const esc = (s: string) => s.replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const events = p.rows.map(
    (r, i) =>
      `BEGIN:VEVENT\r\nUID:${stamp}-${i}@unvague\r\nDTSTAMP:${stamp}\r\nDTSTART;VALUE=DATE:${d(r.start)}\r\nDTEND;VALUE=DATE:${d(next(r.end))}\r\nSUMMARY:${esc(`${r.label} (${r.hours} h)`)}\r\nDESCRIPTION:${esc(`${title} · planned with Unvague`)}\r\nEND:VEVENT`,
  );
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Unvague//Work plan//EN\r\nCALSCALE:GREGORIAN\r\n${events.join("\r\n")}\r\nEND:VCALENDAR\r\n`;
}

/* ---------------- Dates (local, Monday–Friday) ---------------- */

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fromISO(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}

/**
 * Fixed-date public holidays no work is planned on: Republic Day, Independence Day, Gandhi
 * Jayanti and Christmas. (Festivals whose date moves each year, like Diwali, aren't guessed.)
 */
const HOLIDAYS = ["01-26", "08-15", "10-02", "12-25"];

export function isHoliday(d: Date): boolean {
  return HOLIDAYS.includes(`${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
}

/** A day off: a weekend or a public holiday. */
function isWeekend(d: Date) {
  return d.getDay() === 0 || d.getDay() === 6 || isHoliday(d);
}

/** The n-th working day counting the start day as day 0 (a start on a day off rolls to the next working day). */
function addWorkingDays(start: Date, n: number): Date {
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (isWeekend(d)) d.setDate(d.getDate() + 1);
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    if (!isWeekend(d)) left--;
  }
  return d;
}

/** Working days after a, up to and including b (0 when b is not after a). */
export function workingDaysAfter(a: Date, b: Date): number {
  const d = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const end = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  let n = 0;
  d.setDate(d.getDate() + 1);
  while (d <= end) {
    if (!isWeekend(d)) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}

/** Working days from a to b, counting both ends. */
function workingDaysBetween(a: Date, b: Date): number {
  const d = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const end = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  let n = 0;
  while (d <= end) {
    if (!isWeekend(d)) n++;
    d.setDate(d.getDate() + 1);
  }
  return n;
}
