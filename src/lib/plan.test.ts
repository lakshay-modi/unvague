import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { buildPlan, planToIcs, planToText, toISO } from "./plan";

const ref = new Date(2026, 11, 7); // Monday 7 Dec 2026
const make = (text: string) => {
  const a = buildAnalysis([{ id: "s1", name: "m", kind: "text", text }], null, {}, undefined, ref);
  return { a, brief: buildBrief(a, ref) };
};

describe("build timeline", () => {
  it("schedules only confirmed deliverables and lists open decisions as blockers", () => {
    const { a, brief } = make("Need a logo for my bakery by 20 December.");
    const p = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-07", hoursPerWeek: 20, hours: {} }, ref);
    expect(p.rows.filter((r) => r.build).map((r) => r.label)).toEqual(["Build: A logo for my bakery"]);
    expect(p.blocked.map((b) => b.label)).toContain("Budget");
    expect(p.blocked.every((b) => b.question === null || b.question > 0)).toBe(true);
  });

  it("checks fit against a confirmed deadline, skipping weekends", () => {
    const { a, brief } = make("Need a logo for my bakery by 20 December.");
    const p = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-07", hoursPerWeek: 20, hours: {} }, ref);
    // branding: 3+6+2+10+6+2 = 29 h at 4 h/day → 8 working days → Wed 16 Dec
    expect(p.totalHours).toBe(29);
    expect(toISO(p.end)).toBe("2026-12-16");
    expect(p.fit?.ok).toBe(true);
    expect(p.rows.every((r) => r.start.getDay() !== 0 && r.start.getDay() !== 6)).toBe(true);
  });

  it("warns when the hours don't fit and says how many are needed", () => {
    const { a, brief } = make("Need a logo for my bakery by 9 December.");
    const p = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-07", hoursPerWeek: 10, hours: {} }, ref);
    expect(p.fit?.ok).toBe(false);
    expect(p.fit!.neededHoursPerWeek).toBeGreaterThan(10);
  });

  it("gives no fit check without a confirmed deadline, and honours edited hours", () => {
    const { a, brief } = make("Need a modern website for our café, quickly.");
    const p = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-07", hoursPerWeek: 20, hours: { scope: 1 } }, ref);
    expect(p.deadline).toBeNull();
    expect(p.fit).toBeNull();
    expect(p.rows[0].hours).toBe(1);
    expect(planToText("Café", p)).toContain("Deadline not confirmed");
  });

  it("reads a Hinglish deadline as a real date and flags the phases that overrun it", () => {
    const { a, brief } = make("Bhai mujhe apni dukaan ke liye ek website chahiye. Budget 15000 hai aur 10 din me chahiye.");
    const dl = brief.fields.find((f) => f.key === "deadline")!;
    expect(dl.status).toBe("confirmed");
    expect(dl.date).toBe("2026-12-17");
    expect(dl.value).toBe("Within 10 days, by Thu, 17 Dec 2026");
    expect(brief.fields.find((f) => f.key === "budget")!.value).toBe("₹15,000");
    const p = buildPlan(brief, a.questions, a.projectType, { start: "2026-12-07", hoursPerWeek: 15, hours: {} }, ref);
    expect(toISO(p.deadline!)).toBe("2026-12-17");
    expect(p.fit?.ok).toBe(false);
    expect(p.late.length).toBeGreaterThan(0);
    expect(p.late).toContain(p.rows[p.rows.length - 1].id);
    expect(p.blocked.map((b) => b.question)).toEqual([...p.blocked.map((b) => b.question)].sort((x, y) => (x ?? 99) - (y ?? 99)));
  });

  it("exports a valid calendar file", () => {
    const { a, brief } = make("Need a logo for my bakery by 20 December.");
    const ics = planToIcs("Bakery", buildPlan(brief, a.questions, a.projectType, { start: "2026-12-07", hoursPerWeek: 20, hours: {} }, ref));
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(6);
    expect(ics).toContain("DTSTART;VALUE=DATE:20261207");
  });
});
