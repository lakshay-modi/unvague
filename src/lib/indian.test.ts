import { describe, expect, it } from "vitest";
import { buildAnalysis } from "./engine/analyze";
import { buildBrief } from "./engine/brief";
import { FESTIVAL_DEADLINE, festivalDate, formatFestival } from "./engine/festivals";
import { cleanWhatsApp } from "./whatsapp";

const REF = new Date("2026-12-08T10:00:00+05:30");

describe("festival deadlines", () => {
  it("finds Hinglish and English festival deadlines", () => {
    for (const t of ["Diwali se pehle chahiye", "need it before Holi", "Christmas tak ho jaye", "by Raksha Bandhan please"]) {
      expect(FESTIVAL_DEADLINE.test(t)).toBe(true);
    }
    expect(FESTIVAL_DEADLINE.test("we sell diwali lamps")).toBe(false);
  });

  it("resolves to the next real date", () => {
    expect(formatFestival(festivalDate("Diwali se pehle", REF)!)).toBe("29 Oct 2027");
    expect(formatFestival(festivalDate("before Christmas", REF)!)).toBe("25 Dec 2026");
    expect(formatFestival(festivalDate("by New Year", REF)!)).toBe("1 Jan 2027");
    expect(festivalDate("Eid tak", REF)!.approx).toBe(true);
  });

  it("becomes a confirmed deadline with the client's words as the receipt", () => {
    const src = { id: "s1", name: "m", kind: "text" as const, text: "Bhai dukaan ki website chahiye, Diwali se pehle." };
    const a = buildAnalysis([src], null, {}, undefined, REF);
    const d = a.items.find((i) => i.decisionKey === "deadline")!;
    expect(d.status).toBe("confirmed");
    expect(d.receipt?.quote).toBe("Diwali se pehle");
    expect(buildBrief(a).fields.find((f) => f.key === "deadline")?.value).toBe("By Thu, 28 Oct 2027 (Diwali is 29 Oct 2027)");
  });
});

describe("WhatsApp chat cleanup", () => {
  it("strips timestamps, names and system lines from an Android export", () => {
    const chat = [
      "05/12/26, 10:41 am - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.",
      "05/12/26, 10:42 am - Ravi Kumar: Bhai website chahiye dukaan ke liye",
      "05/12/26, 10:43 am - Ravi Kumar: <Media omitted>",
      "05/12/26, 10:44 am - Me: Sure, what do you need?",
      "05/12/26, 10:45 am - Ravi Kumar: Online order wala feature",
      "aur budget 15000 hai",
    ].join("\n");
    const c = cleanWhatsApp(chat)!;
    expect(c.messages).toBe(3);
    expect(c.text).toBe("Bhai website chahiye dukaan ke liye\nSure, what do you need?\nOnline order wala feature\naur budget 15000 hai");
    expect(c.text).not.toMatch(/Ravi|10:4|Media/);
  });

  it("handles iPhone exports and leaves ordinary text alone", () => {
    const ios = "[05/12/26, 10:42:13 AM] Ravi: Need a logo\n[05/12/26, 10:43:01 AM] Ravi: by 20 December";
    expect(cleanWhatsApp(ios)?.text).toBe("Need a logo\nby 20 December");
    expect(cleanWhatsApp("Need a website for my café.\nBudget 20k.")).toBeNull();
  });
});
